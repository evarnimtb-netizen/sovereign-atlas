/**
 * Roadside 3D Props, Avenue Poplars, Dusk Carriage Lanterns & Ground-Synced 3D Wagons.
 *
 * Uses the exact 7-float vertex layout & 14-float instance layout of CITY_VS / CITY_FS
 * so mileposts and 3D wagons share the unified golden NW sun, directional shadow map,
 * and ACES Filmic tone mapping at near-zero CPU/GPU cost.
 */

import type { UnitMeshData } from './dioramaMeshes.ts';
import type { TerrainPackData } from './pickBuffer.ts';
import type { PolylineSdfGrid, SpatialOccupancyGrid } from './proceduralWorldGraph.ts';
import type { GroundRoadPolylineLike, RoadJunctionNode, UnifiedRiverCrossing } from './roadMeshBuilder.ts';
import { ROAD_HALF_WIDTHS_RAD, type RoadEraStage } from './roadConfig.ts';

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const EARTH_KM = 6371;

export const ROAD_PROP_UNIT_FLOATS = 7;
export const ROAD_PROP_INST_FLOATS = 14;
export const LANTERN_FLOATS_PER_INST = 5; // lon, lat, elevFactor, phase, intensity

export interface DuskLanternInput {
  lon: number;
  lat: number;
  elevFactor: number;
  phase: number;
  intensity: number;
}

export interface WagonTrack3d {
  pts: Array<[number, number]>;
  elevs: number[];
  phase: number;
  speed: number;
  tier: 0 | 1 | 2 | 4;
  isMerchant: boolean;
}

function hash01(n: number): number {
  let x = (n | 0) ^ 0x9e3779b9;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967295;
}

function pushTri(
  out: number[],
  ax: number, ay: number, az: number,
  bx: number, by: number, bz: number,
  cx: number, cy: number, cz: number,
  part: number,
): void {
  const ux = bx - ax;
  const uy = by - ay;
  const uz = bz - az;
  const vx = cx - ax;
  const vy = cy - ay;
  const vz = cz - az;
  let nx = uy * vz - uz * vy;
  let ny = uz * vx - ux * vz;
  let nz = ux * vy - uy * vx;
  const len = Math.hypot(nx, ny, nz);
  if (len < 1e-9) return;
  nx /= len;
  ny /= len;
  nz /= len;
  out.push(
    ax, ay, az, nx, ny, nz, part,
    bx, by, bz, nx, ny, nz, part,
    cx, cy, cz, nx, ny, nz, part,
  );
}

function pushBox(
  out: number[],
  x0: number, y0: number, x1: number, y1: number,
  z0: number, z1: number,
  part: number,
  withTop = true,
): void {
  const q = (
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    cx: number, cy: number, cz: number,
    dx: number, dy: number, dz: number,
  ) => {
    pushTri(out, ax, ay, az, bx, by, bz, cx, cy, cz, part);
    pushTri(out, ax, ay, az, cx, cy, cz, dx, dy, dz, part);
  };
  q(x0, y0, z0, x1, y0, z0, x1, y0, z1, x0, y0, z1);
  q(x1, y0, z0, x1, y1, z0, x1, y1, z1, x1, y0, z1);
  q(x1, y1, z0, x0, y1, z0, x0, y1, z1, x1, y1, z1);
  q(x0, y1, z0, x0, y0, z0, x0, y0, z1, x0, y1, z1);
  if (withTop) q(x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1);
}

/**
 * Low-poly carved limestone roadside milepost / royal boundary obelisk (24 tris, grounded z = -0.30).
 */
export function buildMilepost3dMesh(): UnitMeshData {
  const out: number[] = [];
  // Stone plinth footing (grounds into sloped verges)
  pushBox(out, -0.34, -0.34, 0.34, 0.34, -0.30, 0.14, 2, true);
  // Tapered shaft
  const b = 0.22;
  const t = 0.16;
  const z0 = 0.14;
  const z1 = 0.88;
  const q = (
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    cx: number, cy: number, cz: number,
    dx: number, dy: number, dz: number,
    part: number,
  ) => {
    pushTri(out, ax, ay, az, bx, by, bz, cx, cy, cz, part);
    pushTri(out, ax, ay, az, cx, cy, cz, dx, dy, dz, part);
  };
  q(-b, -b, z0, b, -b, z0, t, -t, z1, -t, -t, z1, 2);
  q(b, -b, z0, b, b, z0, t, t, z1, t, -t, z1, 2);
  q(b, b, z0, -b, b, z0, -t, t, z1, t, t, z1, 2);
  q(-b, b, z0, -b, -b, z0, -t, -t, z1, -t, t, z1, 2);
  // Pyramidion cap (part=1 takes warm capstone roofRgb)
  pushTri(out, -t, -t, z1, t, -t, z1, 0, 0, 1.12, 1);
  pushTri(out, t, -t, z1, t, t, z1, 0, 0, 1.12, 1);
  pushTri(out, t, t, z1, -t, t, z1, 0, 0, 1.12, 1);
  pushTri(out, -t, t, z1, -t, -t, z1, 0, 0, 1.12, 1);
  return { data: new Float32Array(out), vertCount: out.length / ROAD_PROP_UNIT_FLOATS };
}

/**
 * Low-poly arched canvas-covered European farm wagon / mail coach (66 tris, grounded wheels at z = -0.04).
 */
export function buildWagon3dMesh(): UnitMeshData {
  const out: number[] = [];
  // Oak chassis bed (part=2 dark timber/stone undercarriage)
  pushBox(out, -0.58, -0.28, 0.58, 0.28, 0.14, 0.34, 2, true);
  // Arched canvas canopy tilt (part=1 takes warm linen/gold roofRgb)
  pushBox(out, -0.54, -0.30, 0.54, 0.30, 0.34, 0.62, 1, false);
  // Gabled ridge top
  pushTri(out, -0.54, -0.30, 0.62, 0.54, -0.30, 0.62, 0.54, 0.0, 0.78, 1);
  pushTri(out, -0.54, -0.30, 0.62, 0.54, 0.0, 0.78, -0.54, 0.0, 0.78, 1);
  pushTri(out, 0.54, 0.30, 0.62, -0.54, 0.30, 0.62, -0.54, 0.0, 0.78, 1);
  pushTri(out, 0.54, 0.30, 0.62, -0.54, 0.0, 0.78, 0.54, 0.0, 0.78, 1);
  pushTri(out, -0.54, -0.30, 0.62, -0.54, 0.0, 0.78, -0.54, 0.30, 0.62, 1);
  pushTri(out, 0.54, 0.30, 0.62, 0.54, 0.0, 0.78, 0.54, -0.30, 0.62, 1);
  // Draft horse / engine hood silhouette at +X front
  pushBox(out, 0.62, -0.14, 0.96, 0.14, 0.06, 0.36, 0, true);
  // Two pairs of compact wheels grounding into terrain (-0.04)
  pushBox(out, -0.44, -0.34, -0.22, -0.26, -0.04, 0.22, 2, false);
  pushBox(out, -0.44, 0.26, -0.22, 0.34, -0.04, 0.22, 2, false);
  pushBox(out, 0.22, -0.34, 0.44, -0.26, -0.04, 0.22, 2, false);
  pushBox(out, 0.22, 0.26, 0.44, 0.34, -0.04, 0.22, 2, false);
  return { data: new Float32Array(out), vertCount: out.length / ROAD_PROP_UNIT_FLOATS };
}

function sampleElevNorm(ter: TerrainPackData | null | undefined, lon: number, lat: number): { elevNorm: number; water: boolean } {
  if (!ter) return { elevNorm: 0.05, water: false };
  if (lon < ter.minLon || lon > ter.maxLon || lat < ter.minLat || lat > ter.maxLat) {
    return { elevNorm: 0, water: true };
  }
  const px = Math.min(ter.width - 1, Math.max(0, Math.floor(((lon - ter.minLon) / (ter.maxLon - ter.minLon)) * ter.width)));
  const py = Math.min(ter.height - 1, Math.max(0, Math.floor(((ter.maxLat - lat) / (ter.maxLat - ter.minLat)) * ter.height)));
  const h = ter.rgba[(py * ter.width + px) * 4];
  if (h <= ter.seaLevel) return { elevNorm: 0, water: true };
  return { elevNorm: (h - ter.seaLevel) / Math.max(1, 255 - ter.seaLevel), water: false };
}

/**
 * Generates instanced roadside stone mileposts & boundary obelisks along Tier 1, 2, and 4 roads.
 * Denser in Stage 2+ Macadam Turnpike era (1800+).
 */
export function buildMilepostInstances(
  roads: readonly GroundRoadPolylineLike[],
  eraStage: RoadEraStage,
  terrain?: TerrainPackData | null,
  riverSdf?: PolylineSdfGrid | null,
  occupancy?: SpatialOccupancyGrid | null,
  isInsideLakeFn?: ((lon: number, lat: number) => boolean) | null,
  maxCount = 520,
): Float32Array {
  const out: number[] = [];
  const spacingKm = eraStage >= 2 ? 38.0 : 62.0;

  for (let ri = 0; ri < roads.length && out.length / ROAD_PROP_INST_FLOATS < maxCount; ri++) {
    const rd = roads[ri];
    if (rd.tier === 0 || rd.tier === 3 || rd.points.length < 3) continue;
    const pts = rd.points;
    const halfW = ROAD_HALF_WIDTHS_RAD[rd.tier] ?? 0.00023;
    const latOffsetRad = halfW * 1.48;
    let distKm = 18.0 + hash01(ri * 97 + 13) * 14.0;
    let accKm = 0;

    for (let i = 1; i < pts.length && out.length / ROAD_PROP_INST_FLOATS < maxCount; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      const cosL = Math.max(0.28, Math.cos(0.5 * (a[1] + b[1]) * DEG2RAD));
      const dLon = (b[0] - a[0]) * cosL;
      const dLat = b[1] - a[1];
      const segKm = Math.hypot(dLon, dLat) * DEG2RAD * EARTH_KM;
      if (segKm < 0.05) continue;

      while (accKm + segKm >= distKm && out.length / ROAD_PROP_INST_FLOATS < maxCount) {
        const t = (distKm - accKm) / segKm;
        const mLon = a[0] + (b[0] - a[0]) * t;
        const mLat = a[1] + (b[1] - a[1]) * t;
        const lenD = Math.hypot(dLon, dLat) || 1;
        const side = ((Math.floor(distKm / spacingKm) + ri) & 1) === 0 ? 1 : -1;
        const pLon = mLon + ((-dLat / lenD) * side * latOffsetRad * RAD2DEG) / cosL;
        const pLat = mLat + ((dLon / lenD) * side * latOffsetRad * RAD2DEG);

        const el = sampleElevNorm(terrain, pLon, pLat);
        if (
          !el.water &&
          el.elevNorm < 0.36 &&
          !(isInsideLakeFn && isInsideLakeFn(pLon, pLat)) &&
          (!riverSdf || riverSdf.signedDistanceRad(pLon, pLat) > 0.00045) &&
          (!occupancy || occupancy.canPlaceBuilding(pLon, pLat, 0.00022))
        ) {
          if (occupancy) occupancy.addDisk(pLon, pLat, 0.00022, 'building');
          const warm = pLat < 45.0;
          const sc = rd.tier >= 2 ? 0.00018 : 0.00014;
          out.push(
            pLon,
            pLat,
            sc,
            sc,
            sc * 1.45,
            Math.atan2(dLat, dLon),
            3.0, // roofMode=3 solid limestone capstone
            0.0,
            warm ? 0.88 : 0.81,
            warm ? 0.83 : 0.77,
            warm ? 0.72 : 0.68,
            rd.tier === 4 ? 0.76 : 0.68,
            rd.tier === 4 ? 0.74 : 0.62,
            rd.tier === 4 ? 0.69 : 0.50,
          );
        }
        distKm += spacingKm + hash01(ri * 31 + Math.floor(distKm)) * 12.0;
      }
      accKm += segKm;
    }
  }

  return new Float32Array(out);
}

/**
 * Generates warm amber dusk/night lantern glow positions at town gate approaches,
 * major stone river bridges, and busy crossroads inns (1 additive billboard draw call).
 */
export function buildDuskLanternInstances(
  junctions: readonly RoadJunctionNode[],
  crossings: readonly UnifiedRiverCrossing[],
  elevProbe?: ((lon: number, lat: number) => number) | null,
  maxCount = 900,
): Float32Array {
  const out: number[] = [];
  const push = (lon: number, lat: number, seed: number, intensity: number) => {
    if (out.length / LANTERN_FLOATS_PER_INST >= maxCount) return;
    out.push(lon, lat, elevProbe ? elevProbe(lon, lat) : 0.05, hash01(seed) * Math.PI * 2, intensity);
  };

  for (let i = 0; i < junctions.length; i++) {
    const j = junctions[i];
    if (j.maxTier === 3) continue;
    push(j.lon, j.lat, i * 17 + 3, j.degree >= 3 ? 1.0 : 0.78);
  }
  for (let i = 0; i < crossings.length; i++) {
    const cr = crossings[i];
    if (cr.kind === 'ford_causeway') continue;
    // Subtle paired lantern posts flanking stone bridge & viaduct abutments
    const cosL = Math.max(0.28, Math.cos(cr.lat * DEG2RAD));
    const halfSpanDeg = cr.spanWidth * 0.44 * RAD2DEG;
    const dx = (Math.cos(cr.yaw) * halfSpanDeg) / cosL;
    const dy = Math.sin(cr.yaw) * halfSpanDeg;
    push(cr.lon - dx, cr.lat - dy, i * 53 + 11, cr.kind === 'rail_viaduct' ? 0.65 : 0.92);
    push(cr.lon + dx, cr.lat + dy, i * 53 + 29, cr.kind === 'rail_viaduct' ? 0.65 : 0.92);
  }

  return new Float32Array(out);
}

/**
 * Generates compact 3D ground-synced wagon tracks along non-rail roads (zero floating height mismatch!).
 */
export function buildWagonTracks3d(
  roads: readonly GroundRoadPolylineLike[],
  terrain: TerrainPackData | null | undefined,
  elevProbe: ((lon: number, lat: number) => number) | null,
  isInsideLakeFn?: ((lon: number, lat: number) => boolean) | null,
  maxTracks = 240,
): WagonTrack3d[] {
  const tracks: WagonTrack3d[] = [];
  for (let ri = 0; ri < roads.length && tracks.length < maxTracks; ri++) {
    const rd = roads[ri];
    if (rd.tier === 3 || rd.points.length < 4) continue;
    const pts = rd.points;
    const cum = new Float64Array(pts.length);
    for (let i = 1; i < pts.length; i++) {
      const cosL = Math.max(0.28, Math.cos(0.5 * (pts[i - 1][1] + pts[i][1]) * DEG2RAD));
      cum[i] = cum[i - 1] + Math.hypot((pts[i][0] - pts[i - 1][0]) * cosL, pts[i][1] - pts[i - 1][1]) * DEG2RAD * EARTH_KM;
    }
    const total = cum[pts.length - 1];
    if (total < 28) continue;

    // Sample up to 10 points along a smooth dry middle sub-run
    const startKm = Math.min(total * 0.14, 14.0);
    const endKm = Math.min(total * 0.86, startKm + 65.0);
    if (endKm - startKm < 14.0) continue;
    const steps = 9;
    const sPts: Array<[number, number]> = [];
    const sElevs: number[] = [];
    let wet = false;
    let seg = 0;
    for (let k = 0; k <= steps; k++) {
      const d = startKm + ((endKm - startKm) * k) / steps;
      while (seg < pts.length - 2 && cum[seg + 1] < d) seg++;
      const span = Math.max(1e-5, cum[seg + 1] - cum[seg]);
      const f = Math.max(0, Math.min(1, (d - cum[seg]) / span));
      const lo = pts[seg][0] + (pts[seg + 1][0] - pts[seg][0]) * f;
      const la = pts[seg][1] + (pts[seg + 1][1] - pts[seg][1]) * f;
      if ((isInsideLakeFn && isInsideLakeFn(lo, la)) || sampleElevNorm(terrain, lo, la).water) {
        wet = true;
        break;
      }
      sPts.push([lo, la]);
      sElevs.push(elevProbe ? elevProbe(lo, la) : 0.05);
    }
    if (wet || sPts.length < 3) continue;

    const seed = hash01(ri * 313 + 17);
    tracks.push({
      pts: sPts,
      elevs: sElevs,
      phase: seed * Math.PI * 2,
      speed: rd.tier === 4 ? 0.13 + seed * 0.06 : rd.tier === 2 ? 0.085 + seed * 0.04 : 0.055 + seed * 0.03,
      tier: rd.tier,
      isMerchant: rd.tier >= 2 || seed > 0.52,
    });
  }
  return tracks;
}

/**
 * Evaluates live animated 3D wagon instance buffer into a caller-owned Float32Array (zero per-frame GC).
 * Returns emitted instance count.
 */
export function fillWagonInstances3d(
  tracks: readonly WagonTrack3d[],
  timeSec: number,
  outBuf: Float32Array,
  maxInstances: number,
  eraStage: RoadEraStage,
): number {
  let count = 0;
  const limit = Math.min(tracks.length, maxInstances);
  for (let i = 0; i < limit; i++) {
    const tr = tracks[i];
    const osc = timeSec * tr.speed + tr.phase;
    const u = 0.5 + 0.46 * Math.sin(osc);
    const dir = Math.cos(osc) >= 0 ? 1 : -1;
    const last = tr.pts.length - 1;
    const fIdx = Math.max(0, Math.min(last - 1e-4, u * last));
    const seg = Math.floor(fIdx);
    const frac = fIdx - seg;
    const p0 = tr.pts[seg];
    const p1 = tr.pts[seg + 1];
    const lo = p0[0] + (p1[0] - p0[0]) * frac;
    const la = p0[1] + (p1[1] - p0[1]) * frac;
    const cosL = Math.max(0.28, Math.cos(la * DEG2RAD));
    const yaw = Math.atan2((p1[1] - p0[1]) * dir, (p1[0] - p0[0]) * cosL * dir);
    const isMotorcar = eraStage >= 4 && tr.tier === 4;
    const sc = isMotorcar ? 0.00024 : tr.isMerchant ? 0.00026 : 0.00021;

    const o = count * ROAD_PROP_INST_FLOATS;
    outBuf[o] = lo;
    outBuf[o + 1] = la;
    outBuf[o + 2] = sc * (isMotorcar ? 1.15 : 1.0);
    outBuf[o + 3] = sc * 0.92;
    outBuf[o + 4] = sc * (isMotorcar ? 0.85 : 1.0);
    outBuf[o + 5] = yaw;
    outBuf[o + 6] = 3.0; // roofMode=3 disables tiled house texture on linen tilt/coach roof
    outBuf[o + 7] = 0.0;
    // Draft horse / engine hood color
    outBuf[o + 8] = isMotorcar ? 0.16 : 0.42;
    outBuf[o + 9] = isMotorcar ? 0.22 : 0.27;
    outBuf[o + 10] = isMotorcar ? 0.28 : 0.17;
    // Canopy / coach body color
    outBuf[o + 11] = isMotorcar ? 0.24 : tr.isMerchant ? 0.92 : 0.95;
    outBuf[o + 12] = isMotorcar ? 0.28 : tr.isMerchant ? 0.82 : 0.91;
    outBuf[o + 13] = isMotorcar ? 0.32 : tr.isMerchant ? 0.56 : 0.80;
    count++;
  }
  return count;
}

/**
 * Generates Europe-style double-row avenue Lombardy poplars / plane trees flanking flat
 * lowland Imperial Highways & Routes Royales (fed directly into forest instance buffer = 0 draw calls!).
 */
export function collectAvenuePoplarSpots(
  roads: readonly GroundRoadPolylineLike[],
  terrain: TerrainPackData | null | undefined,
  riverSdf: PolylineSdfGrid | null,
  isInsideLakeFn?: ((lon: number, lat: number) => boolean) | null,
  maxTrees = 900,
): Array<{ lon: number; lat: number; isCypress: boolean }> {
  const spots: Array<{ lon: number; lat: number; isCypress: boolean }> = [];
  for (let ri = 0; ri < roads.length && spots.length < maxTrees; ri++) {
    const rd = roads[ri];
    if ((rd.tier !== 2 && rd.tier !== 4) || rd.points.length < 4) continue;
    const pts = rd.points;
    const halfW = ROAD_HALF_WIDTHS_RAD[rd.tier] ?? 0.00029;
    const sideOffRad = halfW * 1.65;
    let nextKm = 24.0;
    let accKm = 0;
    const stepKm = 22.0;

    for (let i = 1; i < pts.length && spots.length < maxTrees; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      const cosL = Math.max(0.28, Math.cos(0.5 * (a[1] + b[1]) * DEG2RAD));
      const dLon = (b[0] - a[0]) * cosL;
      const dLat = b[1] - a[1];
      const segKm = Math.hypot(dLon, dLat) * DEG2RAD * EARTH_KM;
      if (segKm < 0.05) continue;

      while (accKm + segKm >= nextKm && spots.length < maxTrees) {
        const t = (nextKm - accKm) / segKm;
        const mLon = a[0] + (b[0] - a[0]) * t;
        const mLat = a[1] + (b[1] - a[1]) * t;
        const lenD = Math.hypot(dLon, dLat) || 1;
        const nx = -dLat / lenD;
        const ny = dLon / lenD;
        const el = sampleElevNorm(terrain, mLon, mLat);
        if (!el.water && el.elevNorm < 0.17) {
          for (const side of [-1, 1]) {
            if (spots.length >= maxTrees) break;
            const tLon = mLon + (nx * side * sideOffRad * RAD2DEG) / cosL;
            const tLat = mLat + ny * side * sideOffRad * RAD2DEG;
            if (isInsideLakeFn && isInsideLakeFn(tLon, tLat)) continue;
            if (riverSdf && riverSdf.signedDistanceRad(tLon, tLat) < 0.00045) continue;
            spots.push({ lon: tLon, lat: tLat, isCypress: tLat < 45.5 });
          }
        }
        nextKm += stepKm;
      }
      accKm += segKm;
    }
  }
  return spots;
}
