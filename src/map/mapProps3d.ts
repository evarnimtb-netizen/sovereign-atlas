/**
 * 100% True 3D Sculpted Instanced Regional Props (ZERO 2D Sprites / Billboards!).
 *
 * Every European countryside landmark is genuine solid 3D geometry sharing the CITY_VS/CITY_FS
 * architectural trim-sheet PBR shader & casting real shadows into the 2048x2048 directional shadow map:
 *   1. `windmill`:   Octagonal tapered stone/plaster tower + conical wooden cap + 4 3D timber-and-canvas sails
 *                    (animated smoothly in the vertex shader via `part = 5.0`!)
 *   2. `watchtower`: Tapered ashlar border keep + overhanging crenellated parapet + pitched slate cap + finial
 *   3. `boulder`:    Multi-faceted 3D sculpted alpine granite boulder & scree outcrop cluster
 *   4. `abbey`:      Ruined gothic stone abbey nave + twin stone arches + broken bell tower
 *
 * Uses the EXACT same 7-float vertex layout (`pos(3), normal(3), part(1)`) and 14-float instance
 * layout (`lonLat(2), scale(3), orient(3), wallRgb(3), roofRgb(3)`) as `dioramaMeshes.ts`!
 */

import type { UnitMeshData } from './dioramaMeshes.ts';
import type { TerrainPackData } from './pickBuffer.ts';
import type { PolylineSdfGrid, SpatialOccupancyGrid } from './proceduralWorldGraph.ts';

const DEG2RAD = Math.PI / 180;
const CITY_UNIT_FLOATS = 7;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class PropMeshBuilder {
  private readonly out: number[] = [];

  tri(
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    cx: number, cy: number, cz: number,
    part: number,
  ): void {
    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cx - ax, vy = cy - ay, vz = cz - az;
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    this.out.push(
      ax, ay, az, nx, ny, nz, part,
      bx, by, bz, nx, ny, nz, part,
      cx, cy, cz, nx, ny, nz, part,
    );
  }

  quad(
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    cx: number, cy: number, cz: number,
    dx: number, dy: number, dz: number,
    part: number,
  ): void {
    this.tri(ax, ay, az, bx, by, bz, cx, cy, cz, part);
    this.tri(ax, ay, az, cx, cy, cz, dx, dy, dz, part);
  }

  box(cx: number, cy: number, z0: number, w: number, d: number, h: number, part: number): void {
    const x0 = cx - w * 0.5, x1 = cx + w * 0.5;
    const y0 = cy - d * 0.5, y1 = cy + d * 0.5;
    const z1 = z0 + h;
    this.quad(x0, y0, z0, x1, y0, z0, x1, y0, z1, x0, y0, z1, part);
    this.quad(x1, y0, z0, x1, y1, z0, x1, y1, z1, x1, y0, z1, part);
    this.quad(x1, y1, z0, x0, y1, z0, x0, y1, z1, x1, y1, z1, part);
    this.quad(x0, y1, z0, x0, y0, z0, x0, y0, z1, x0, y1, z1, part);
    this.quad(x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1, part);
  }

  frustum(
    cx: number, cy: number, z0: number, z1: number,
    rBot: number, rTop: number, sides: number, part: number,
  ): void {
    for (let i = 0; i < sides; i++) {
      const a0 = (i / sides) * Math.PI * 2;
      const a1 = ((i + 1) / sides) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0);
      const c1 = Math.cos(a1), s1 = Math.sin(a1);
      if (rTop > 1e-4) {
        this.quad(
          cx + c0 * rBot, cy + s0 * rBot, z0,
          cx + c1 * rBot, cy + s1 * rBot, z0,
          cx + c1 * rTop, cy + s1 * rTop, z1,
          cx + c0 * rTop, cy + s0 * rTop, z1,
          part,
        );
      } else {
        this.tri(
          cx + c0 * rBot, cy + s0 * rBot, z0,
          cx + c1 * rBot, cy + s1 * rBot, z0,
          cx, cy, z1,
          part,
        );
      }
    }
  }

  finish(): UnitMeshData {
    return {
      data: new Float32Array(this.out),
      vertCount: this.out.length / CITY_UNIT_FLOATS,
    };
  }
}

/** 1. True 3D European Windmill with vertex-shader spinning 4-blade canvas sails (`part = 5.0`)! */
export function buildWindmill3dMesh(): UnitMeshData {
  const b = new PropMeshBuilder();
  // Deep stone plinth foundation
  b.frustum(0, 0, -0.35, 0.14, 0.56, 0.52, 8, 2);
  // Tapered whitewashed plaster/stone mill tower
  b.frustum(0, 0, 0.14, 1.04, 0.48, 0.30, 8, 0);
  // Conical weathered timber cap roof
  b.frustum(0, 0, 1.02, 1.48, 0.35, 0.0, 8, 1);
  // Timber sail hub projecting forward along +Y at z = 1.00
  b.box(0, 0.36, 0.94, 0.14, 0.22, 0.14, 2);

  // 4 sweeping 3D timber-and-canvas sails centered at (0, 0.46, 1.00) -> rotated smoothly in CITY_VS!
  const hubY = 0.46;
  const hubZ = 1.00;
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + 0.35;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const px = -sa;
    const pz = ca;
    const len = 0.86;
    const r0 = 0.12;
    const wSail = 0.20;

    // Front & back canvas blade face (double-sided so visible from all camera angles!)
    const x0 = ca * r0, z0 = hubZ + sa * r0;
    const x1 = ca * len, z1 = hubZ + sa * len;
    const x2 = x1 + px * wSail, z2 = z1 + pz * wSail;
    const x3 = x0 + px * wSail, z3 = z0 + pz * wSail;
    b.quad(x0, hubY + 0.02, z0, x1, hubY + 0.02, z1, x2, hubY + 0.02, z2, x3, hubY + 0.02, z3, 5);
    b.quad(x3, hubY - 0.02, z3, x2, hubY - 0.02, z2, x1, hubY - 0.02, z1, x0, hubY - 0.02, z0, 5);
  }
  return b.finish();
}

/** 2. True 3D Border Stone Watchtower / Hilltop Keep with crenellated machicolations & slate spire! */
export function buildWatchtower3dMesh(): UnitMeshData {
  const b = new PropMeshBuilder();
  // Heavy battered stone plinth
  b.box(0, 0, -0.40, 0.82, 0.82, 0.55, 2);
  // Tall square ashlar masonry shaft
  b.box(0, 0, 0.15, 0.64, 0.64, 1.02, 2);
  // Overhanging stone machicolation collar
  b.box(0, 0, 1.15, 0.78, 0.78, 0.16, 2);
  // 4 corner crenellated merlons
  for (const sx of [-0.30, 0.30]) {
    for (const sy of [-0.30, 0.30]) {
      b.box(sx, sy, 1.31, 0.18, 0.18, 0.14, 2);
    }
  }
  // Steep pyramidal slate turret cap + iron finial
  b.frustum(0, 0, 1.31, 1.88, 0.36, 0.0, 4, 1);
  b.frustum(0, 0, 1.84, 2.08, 0.04, 0.0, 4, 3);
  return b.finish();
}

/** 3. True 3D Sculpted Multi-Faceted Alpine Granite Boulder & Cliff Outcrop Cluster! */
export function buildBoulder3dMesh(): UnitMeshData {
  const b = new PropMeshBuilder();
  // Main jagged angular granite crag
  b.frustum(-0.08, -0.04, -0.35, 0.42, 0.68, 0.44, 6, 2);
  b.frustum(-0.08, -0.04, 0.42, 0.86, 0.44, 0.0, 6, 2);
  // Secondary leaning shoulder crag
  b.frustum(0.46, 0.24, -0.35, 0.28, 0.48, 0.30, 5, 2);
  b.frustum(0.46, 0.24, 0.28, 0.56, 0.30, 0.0, 5, 2);
  // Low talus boulder on flank
  b.frustum(-0.46, 0.32, -0.35, 0.18, 0.36, 0.22, 5, 2);
  b.frustum(-0.46, 0.32, 0.18, 0.34, 0.22, 0.0, 5, 2);
  return b.finish();
}

/** 4. True 3D Ruined Gothic Abbey & Countryside Stone Priory! */
export function buildRuinedAbbey3dMesh(): UnitMeshData {
  const b = new PropMeshBuilder();
  // Stone base terrace
  b.box(0, 0, -0.35, 1.16, 0.78, 0.42, 2);
  // Broken west bell tower
  b.box(-0.38, 0, 0.07, 0.34, 0.38, 1.08, 2);
  b.frustum(-0.38, 0, 1.14, 1.48, 0.24, 0.0, 4, 1);
  // Two standing gothic nave walls + broken gable choir
  b.box(0.14, -0.26, 0.07, 0.72, 0.12, 0.64, 0);
  b.box(0.14,  0.26, 0.07, 0.72, 0.12, 0.52, 0);
  b.box(0.46,  0.00, 0.07, 0.14, 0.64, 0.78, 2);
  // Remaining east chapel pitched roof section
  b.frustum(0.28, 0, 0.68, 1.06, 0.32, 0.0, 4, 1);
  return b.finish();
}

/** 5. True 3D Sculpted Jagged Alpine Mountain Crag & Peak Cluster (Total War: Warhammer / Rome II Skyline!) */
export function buildAlpineCrag3dMesh(): UnitMeshData {
  const b = new PropMeshBuilder();
  // Broad rooted granite apron plunging cleanly into terrain slope (zero floating mountain bottoms!)
  b.frustum(0.00, 0.00, -0.55, 0.14, 0.98, 0.66, 6, 2);
  // Central dramatic sharp knife-edge alpine spire (asymmetric tilted peak)
  b.frustum(-0.06, 0.04, 0.10, 0.62, 0.62, 0.28, 5, 2);
  b.frustum(-0.10, 0.06, 0.58, 1.24, 0.30, 0.0, 5, 1); // Snow-dusted sharp summit ridge (part=1)
  // Secondary flanking serrated rock peak to the east-southeast
  b.frustum(0.42, -0.18, -0.45, 0.34, 0.54, 0.28, 5, 2);
  b.frustum(0.46, -0.22, 0.30, 0.88, 0.29, 0.0, 5, 1);
  // Third lower jagged shoulder ridge to the west-northwest
  b.frustum(-0.44, -0.14, -0.45, 0.26, 0.48, 0.24, 5, 2);
  b.frustum(-0.48, -0.16, 0.24, 0.68, 0.25, 0.0, 5, 2);
  // Sharp low foreground rock tooth
  b.frustum(0.12, 0.44, -0.42, 0.22, 0.40, 0.16, 4, 2);
  b.frustum(0.14, 0.46, 0.20, 0.50, 0.17, 0.0, 4, 2);
  return b.finish();
}

export interface Prop3dBatches {
  windmills: Float32Array;
  windmillCount: number;
  watchtowers: Float32Array;
  watchtowerCount: number;
  boulders: Float32Array;
  boulderCount: number;
  abbeys: Float32Array;
  abbeyCount: number;
  alpineCrags: Float32Array;
  alpineCragCount: number;
}

/**
 * Procedurally scatters ~2,100 TRUE 3D European countryside landmarks (windmills, hilltop watchtowers,
 * granite mountain rock outcrops, ruined abbeys) strictly respecting Houdini occupancy, roads & rivers.
 */
export function buildMapProp3dInstances(
  terrain: TerrainPackData,
  occupancy?: SpatialOccupancyGrid | null,
  riverSdf?: PolylineSdfGrid | null,
  roadSdf?: PolylineSdfGrid | null,
  isInsideLakeFn?: (lon: number, lat: number) => boolean,
): Prop3dBatches {
  const { width, height, seaLevel, minLon, maxLon, minLat, maxLat, rgba } = terrain;
  const lonSpan = maxLon - minLon;
  const latSpan = maxLat - minLat;
  const landSpan = Math.max(1, 255 - seaLevel);
  const rand = mulberry32(0x7a2f19d3);

  const windmills: number[] = [];
  const watchtowers: number[] = [];
  const boulders: number[] = [];
  const abbeys: number[] = [];
  const alpineCrags: number[] = [];

  const pushInst = (
    arr: number[],
    lon: number,
    lat: number,
    w: number,
    d: number,
    h: number,
    yaw: number,
    phase: number,
    wall: readonly [number, number, number],
    roof: readonly [number, number, number],
  ) => {
    arr.push(
      lon, lat,
      w, d, h,
      yaw, phase, 0,
      wall[0], wall[1], wall[2],
      roof[0], roof[1], roof[2],
    );
  };

  const stepLat = 0.30;
  for (let baseLat = minLat + 0.25; baseLat < maxLat - 0.25; baseLat += stepLat) {
    const cosL = Math.max(0.28, Math.cos(baseLat * DEG2RAD));
    const stepLon = stepLat / cosL;
    for (let baseLon = minLon + 0.25; baseLon < maxLon - 0.25; baseLon += stepLon) {
      const lon = baseLon + (rand() - 0.5) * stepLon * 0.85;
      const lat = baseLat + (rand() - 0.5) * stepLat * 0.85;
      if (lon <= minLon || lon >= maxLon || lat <= minLat || lat >= maxLat) continue;
      if (isInsideLakeFn && isInsideLakeFn(lon, lat)) continue;

      const px = Math.min(width - 1, Math.max(0, Math.floor(((lon - minLon) / lonSpan) * width)));
      const py = Math.min(height - 1, Math.max(0, Math.floor(((maxLat - lat) / latSpan) * height)));
      const off = (py * width + px) * 4;
      const elev = rgba[off];
      const bio = rgba[off + 3];
      if (elev <= seaLevel + 1) continue;

      const nx = rgba[off + 1] / 127.5 - 1.0;
      const ny = -(rgba[off + 2] / 127.5 - 1.0);
      const slope = Math.hypot(nx, ny);
      const landNorm = (elev - seaLevel) / landSpan;

      const rdClear = roadSdf ? roadSdf.signedDistanceRad(lon, lat) : 1.0;
      const rvClear = riverSdf ? riverSdf.signedDistanceRad(lon, lat) : 1.0;
      if (rdClear < 0.0020 || rvClear < 0.0012) continue;
      if (occupancy && occupancy.clearanceFromUrbanRad(lon, lat) < 0.0026) continue;

      const yaw = rand() * Math.PI * 2;
      const phase = rand();

      if (landNorm >= 0.20 && landNorm <= 0.56 && slope >= 0.16) {
        // Alpine & Pyrenees steep mountain cliffs -> 3D Sculpted Granite Boulders + Mountain Pass Watchtowers!
        const r = rand();
        if (r < 0.22 && boulders.length < 700 * 14) {
          const sc = 0.00088 + rand() * 0.00068;
          const granite: [number, number, number] =
            landNorm > 0.38 ? [0.54, 0.55, 0.57] : [0.49, 0.47, 0.44];
          pushInst(boulders, lon, lat, sc * 1.15, sc, sc * 0.88, yaw, phase, granite, granite);
        } else if (r < 0.27 && slope < 0.28 && landNorm < 0.42 && rdClear < 0.018 && watchtowers.length < 240 * 14) {
          // Strategic watchtowers guard mountain roads & passes rather than scattering randomly
          const sc = 0.00066 + rand() * 0.00018;
          const stone: [number, number, number] = lat < 44.5 ? [0.76, 0.70, 0.59] : [0.64, 0.62, 0.58];
          const roof: [number, number, number] = lat < 44.5 ? [0.70, 0.34, 0.22] : [0.30, 0.34, 0.40];
          pushInst(watchtowers, lon, lat, sc, sc, sc * 1.48, yaw, phase, stone, roof);
        }
      } else if (landNorm >= 0.01 && landNorm < 0.15 && bio < 88 && slope < 0.10 && lat < 56.5) {
        // Open lowland agricultural plains -> 3D Spinning Windmills near farmland/roads & sparse Hilltop Abbeys
        const r = rand();
        const inWindmillBelt =
          (lon >= -5.5 && lon <= 20.0 && lat >= 46.5 && lat <= 55.0) ||
          (lon >= -6.5 && lon <= 0.5 && lat >= 38.0 && lat <= 42.5);
        if (inWindmillBelt && rdClear < 0.025 && r < 0.14 && windmills.length < 320 * 14) {
          const sc = 0.00068 + rand() * 0.00020;
          const wall: [number, number, number] = lat < 44.5 ? [0.92, 0.88, 0.80] : [0.85, 0.80, 0.70];
          pushInst(windmills, lon, lat, sc, sc, sc * 1.42, yaw, phase, wall, [0.38, 0.27, 0.19]);
        } else if (r < 0.18 && landNorm > 0.045 && abbeys.length < 180 * 14) {
          const sc = 0.00076 + rand() * 0.00022;
          const stone: [number, number, number] = lat < 44.5 ? [0.80, 0.74, 0.62] : [0.68, 0.65, 0.58];
          const roof: [number, number, number] = lat < 44.5 ? [0.68, 0.35, 0.23] : [0.33, 0.36, 0.40];
          pushInst(abbeys, lon, lat, sc * 1.12, sc * 0.92, sc * 1.12, yaw, phase, stone, roof);
        }
      }
    }
  }

  // Dedicated High-Resolution Alpine Ridge Crag Pass (Total War: Warhammer II / Rome II sculpted 3D mountain peaks!)
  const cragStepLat = 0.175;
  for (let baseLat = minLat + 0.22; baseLat < maxLat - 0.22; baseLat += cragStepLat) {
    const cosL = Math.max(0.28, Math.cos(baseLat * DEG2RAD));
    const cragStepLon = cragStepLat / cosL;
    for (let baseLon = minLon + 0.22; baseLon < maxLon - 0.22; baseLon += cragStepLon) {
      if (alpineCrags.length >= 2100 * 14) break;
      const lon = baseLon + (rand() - 0.5) * cragStepLon * 0.78;
      const lat = baseLat + (rand() - 0.5) * cragStepLat * 0.78;
      if (lon <= minLon || lon >= maxLon || lat <= minLat || lat >= maxLat) continue;
      if (isInsideLakeFn && isInsideLakeFn(lon, lat)) continue;

      const px = Math.min(width - 1, Math.max(0, Math.floor(((lon - minLon) / lonSpan) * width)));
      const py = Math.min(height - 1, Math.max(0, Math.floor(((maxLat - lat) / latSpan) * height)));
      const off = (py * width + px) * 4;
      const elev = rgba[off];
      if (elev <= seaLevel + 1) continue;
      const landNorm = (elev - seaLevel) / landSpan;
      const nx = rgba[off + 1] / 127.5 - 1.0;
      const ny = -(rgba[off + 2] / 127.5 - 1.0);
      const slope = Math.hypot(nx, ny);

      // Strictly on true alpine & highland mountain ridges (Alps, Pyrenees, Carpathians, Apennines, Norway, Balkans, Caucasus)
      if (landNorm < 0.23 || (slope < 0.13 && landNorm < 0.36)) continue;

      const rdClear = roadSdf ? roadSdf.signedDistanceRad(lon, lat) : 1.0;
      const rvClear = riverSdf ? riverSdf.signedDistanceRad(lon, lat) : 1.0;
      if (rdClear < 0.0028 || rvClear < 0.0020) continue;
      if (occupancy && occupancy.clearanceFromUrbanRad(lon, lat) < 0.0036) continue;

      // Higher peaks spawn denser, taller sculpted crag spires; lower mountain flanks keep dramatic outcrops
      const keepP = landNorm >= 0.36 ? 0.68 : 0.42;
      if (rand() > keepP) continue;

      const elevGain = Math.min(1.55, 0.76 + (landNorm - 0.22) * 1.45);
      const scW = (0.0020 + rand() * 0.0014) * elevGain;
      const scD = scW * (0.78 + rand() * 0.36);
      const scH = scW * (0.72 + rand() * 0.48) * (landNorm >= 0.38 ? 1.18 : 0.92);
      const yaw = rand() * Math.PI * 2;
      const latSnowT = Math.max(0, Math.min(1, (Math.abs(lat) - 37.0) / 29.0));
      const snowLine = 0.54 + (0.24 - 0.54) * (latSnowT * latSnowT * (3 - 2 * latSnowT));
      // Pack snow-cap intensity into `phase` (aInstOrient.y -> vRoofMode) so CITY_FS dusts snowy peaks naturally!
      const snowAmt = Math.max(0, Math.min(1, (landNorm - (snowLine - 0.16)) / 0.22));
      // Regional alpine rock tint: Mediterranean pale limestone vs Alpine blue-grey granite vs Nordic dark slate
      const rockCol: [number, number, number] =
        lat < 43.8
          ? [0.64, 0.59, 0.51]
          : lat > 57.5
            ? [0.46, 0.49, 0.54]
            : [0.55, 0.54, 0.52];
      const snowTint: [number, number, number] = [0.95, 0.95, 0.93];
      pushInst(alpineCrags, lon, lat, scW, scD, scH, yaw, snowAmt, rockCol, snowTint);
    }
  }

  return {
    windmills: new Float32Array(windmills),
    windmillCount: windmills.length / 14,
    watchtowers: new Float32Array(watchtowers),
    watchtowerCount: watchtowers.length / 14,
    boulders: new Float32Array(boulders),
    boulderCount: boulders.length / 14,
    abbeys: new Float32Array(abbeys),
    abbeyCount: abbeys.length / 14,
    alpineCrags: new Float32Array(alpineCrags),
    alpineCragCount: alpineCrags.length / 14,
  };
}
