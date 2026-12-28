/**
 * 100% True 3D Sculpted Instanced Regional Props (ZERO 2D Sprites / Billboards!).
 *
 * Every European countryside landmark is genuine solid 3D geometry sharing the CITY_VS/CITY_FS
 * architectural trim-sheet PBR shader & casting real shadows into the 2048x2048 directional shadow map:
 *   1. `windmill`:   Octagonal tapered stone/plaster tower + timber gallery + conical cap + tail-pole
 *                    + 4 3D timber-and-canvas sails (animated smoothly in CITY_VS via `part = 5.0`!)
 *   2. `watchtower`: Battered ashlar border keep + stair buttress + crenellated machicolations
 *                    + pitched slate spire + iron beacon finial
 *   3. `boulder`:    Multi-faceted 3D sculpted alpine granite boulder & scree outcrop cluster
 *   4. `abbey`:      Ruined gothic stone abbey nave + freestanding stone nave arches + bell tower
 *
 * Uses the EXACT same 7-float vertex layout (`pos(3), normal(3), part(1)`) and 14-float instance
 * layout (`lonLat(2), scale(3), orient(3), wallRgb(3), roofRgb(3)`) as `dioramaMeshes.ts`!
 * All props feature deep downward stone foundations (`z = -0.45`, `part = 2`) for zero floating corners.
 */

import type { UnitMeshData } from './dioramaMeshes.ts';
import type { TerrainPackData } from './pickBuffer.ts';
import type { PolylineSdfGrid, SpatialOccupancyGrid } from './proceduralWorldGraph.ts';

const DEG2RAD = Math.PI / 180;
const CITY_UNIT_FLOATS = 7;

function cellHash01(ix: number, iy: number, salt: number): number {
  let h = (Math.imul(ix | 0, 374761393) ^ Math.imul(iy | 0, 668265263) ^ Math.imul(salt | 0, 1442695041)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 3266489917) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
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
    rotOffset = 0,
  ): void {
    for (let i = 0; i < sides; i++) {
      const a0 = rotOffset + (i / sides) * Math.PI * 2;
      const a1 = rotOffset + ((i + 1) / sides) * Math.PI * 2;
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
  // Deep battered stone retaining plinth (`z = -0.45..0.16`)
  b.frustum(0, 0, -0.45, 0.16, 0.60, 0.52, 8, 2);
  // Projecting miller's stone entrance porch on opposite side (-Y)
  b.box(0, -0.48, -0.45, 0.28, 0.24, 0.72, 2);
  // Tapered whitewashed plaster/stone mill tower
  b.frustum(0, 0, 0.16, 1.04, 0.48, 0.30, 8, 0);
  // Weathered timber maintenance gallery collar wrapping waist
  b.frustum(0, 0, 0.26, 0.34, 0.54, 0.54, 8, 2);
  // Conical weathered timber cap roof + finial peg
  b.frustum(0, 0, 1.02, 1.52, 0.36, 0.0, 8, 1);
  // Rear timber tail-pole counterweight spar (-Y)
  b.box(0, -0.42, 0.76, 0.07, 0.44, 0.08, 2);
  // Timber sail hub projecting forward along +Y at z = 1.00
  b.box(0, 0.36, 0.93, 0.15, 0.24, 0.15, 2);

  // 4 sweeping 3D timber-and-canvas sails centered strictly at (0, 0.46, 1.00) -> rotated smoothly in CITY_VS!
  const hubY = 0.46;
  const hubZ = 1.00;
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + 0.35;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const px = -sa;
    const pz = ca;
    const len = 0.90;
    const r0 = 0.12;
    const wSpar = 0.045;
    const wSail = 0.22;

    // Timber stock arm from hub to tip
    const sx0 = ca * 0.03, sz0 = hubZ + sa * 0.03;
    const sx1 = ca * len, sz1 = hubZ + sa * len;
    b.quad(
      sx0 - px * wSpar, hubY + 0.015, sz0 - pz * wSpar,
      sx1 - px * wSpar, hubY + 0.015, sz1 - pz * wSpar,
      sx1 + px * wSpar, hubY + 0.015, sz1 + pz * wSpar,
      sx0 + px * wSpar, hubY + 0.015, sz0 + pz * wSpar,
      5,
    );

    // Front & back tapered canvas blade faces (double-sided so crisp from every camera angle!)
    const x0 = ca * r0, z0 = hubZ + sa * r0;
    const x1 = ca * len, z1 = hubZ + sa * len;
    const x2 = x1 + px * wSail, z2 = z1 + pz * wSail;
    const x3 = x0 + px * (wSail * 0.85), z3 = z0 + pz * (wSail * 0.85);
    b.quad(x0, hubY + 0.025, z0, x1, hubY + 0.025, z1, x2, hubY + 0.025, z2, x3, hubY + 0.025, z3, 5);
    b.quad(x3, hubY - 0.025, z3, x2, hubY - 0.025, z2, x1, hubY - 0.025, z1, x0, hubY - 0.025, z0, 5);
  }
  return b.finish();
}

/** 2. True 3D Border Stone Watchtower / Hilltop Pass Keep with machicolations, buttress & slate spire! */
export function buildWatchtower3dMesh(): UnitMeshData {
  const b = new PropMeshBuilder();
  // Deep battered stone retaining plinth (`z = -0.45..0.18`)
  b.frustum(0, 0, -0.45, 0.18, 0.64, 0.56, 4, 2, Math.PI * 0.25);
  // Flanking stone entry stair buttress anchoring into pass slopes
  b.box(0.38, 0.0, -0.45, 0.26, 0.42, 0.82, 2);
  // Tall square ashlar masonry shaft
  b.box(0, 0, 0.16, 0.64, 0.64, 1.02, 2);
  // Overhanging stone machicolation collar
  b.box(0, 0, 1.16, 0.80, 0.80, 0.16, 2);
  // 4 corner crenellated merlons
  for (const sx of [-0.31, 0.31]) {
    for (const sy of [-0.31, 0.31]) {
      b.box(sx, sy, 1.32, 0.18, 0.18, 0.15, 2);
    }
  }
  // Steep pyramidal slate turret cap + iron beacon finial
  b.frustum(0, 0, 1.32, 1.94, 0.38, 0.0, 4, 1, Math.PI * 0.25);
  b.frustum(0, 0, 1.88, 2.14, 0.045, 0.0, 4, 3, Math.PI * 0.25);
  return b.finish();
}

/** 3. True 3D Sculpted Multi-Faceted Alpine Granite Boulder & Cliff Outcrop Cluster! */
export function buildBoulder3dMesh(): UnitMeshData {
  const b = new PropMeshBuilder();
  // Main jagged angular granite crag anchored deep at z = -0.45
  b.frustum(-0.08, -0.04, -0.45, 0.40, 0.72, 0.46, 6, 2, 0.20);
  b.frustum(-0.08, -0.04, 0.40, 0.88, 0.46, 0.0, 6, 2, 0.35);
  // Secondary leaning shoulder crag
  b.frustum(0.46, 0.24, -0.45, 0.28, 0.50, 0.32, 5, 2, 0.75);
  b.frustum(0.46, 0.24, 0.28, 0.58, 0.32, 0.0, 5, 2, 0.90);
  // Low flanking talus boulder
  b.frustum(-0.46, 0.32, -0.45, 0.18, 0.40, 0.24, 5, 2, 1.40);
  b.frustum(-0.46, 0.32, 0.18, 0.36, 0.24, 0.0, 5, 2, 1.55);
  // Foreground scree slab grounding the cluster
  b.frustum(0.08, -0.46, -0.45, 0.14, 0.38, 0.20, 5, 2, 2.10);
  return b.finish();
}

/** 4. True 3D Ruined Gothic Abbey & Countryside Stone Priory with freestanding stone arches! */
export function buildRuinedAbbey3dMesh(): UnitMeshData {
  const b = new PropMeshBuilder();
  // Deep stone retaining terrace (`z = -0.45..0.08`)
  b.box(0, 0, -0.45, 1.22, 0.84, 0.53, 2);
  // Standing west bell tower + steep pitched slate cap + gilded cross finial
  b.box(-0.40, 0, 0.08, 0.36, 0.40, 1.10, 2);
  b.frustum(-0.40, 0, 1.16, 1.54, 0.27, 0.0, 4, 1, Math.PI * 0.25);
  b.frustum(-0.40, 0, 1.50, 1.72, 0.035, 0.0, 4, 3, Math.PI * 0.25);
  // Standing broken gothic nave walls (asymmetric ruined heights)
  b.box(0.12, -0.28, 0.08, 0.72, 0.12, 0.66, 0);
  b.box(0.12,  0.28, 0.08, 0.72, 0.12, 0.50, 0);
  // Two freestanding gothic stone transverse arches spanning the ruined nave
  b.box(-0.04, 0.0, 0.60, 0.10, 0.64, 0.14, 2);
  b.box( 0.22, 0.0, 0.58, 0.10, 0.64, 0.13, 2);
  // Broken east choir gable wall + remaining vaulted chapel roof section
  b.box(0.48, 0.00, 0.08, 0.16, 0.68, 0.82, 2);
  b.frustum(0.32, 0, 0.70, 1.12, 0.34, 0.0, 4, 1, Math.PI * 0.25);
  return b.finish();
}

/** 5. Grounded Multi-Tiered Alpine Rock Ridge Outcrop (broad talus skirt blends seamlessly into terrain!) */
export function buildAlpineCrag3dMesh(): UnitMeshData {
  const b = new PropMeshBuilder();
  // Wide gently sloped basal talus apron (z = -0.52..0.16) so terrain-to-mesh blending hides base seam 100%!
  b.frustum(0.00, 0.00, -0.52, 0.16, 1.18, 0.72, 7, 2);
  // Central sculpted granite ridge crest
  b.frustum(-0.08, 0.04, 0.12, 0.56, 0.68, 0.30, 6, 2);
  b.frustum(-0.12, 0.06, 0.52, 0.94, 0.31, 0.0, 6, 1);
  // Secondary flanking stepped limestone shoulder
  b.frustum(0.46, -0.18, -0.46, 0.28, 0.58, 0.28, 6, 2);
  b.frustum(0.50, -0.22, 0.24, 0.68, 0.29, 0.0, 5, 1);
  // Opposite broad rocky spur
  b.frustum(-0.48, -0.16, -0.46, 0.22, 0.54, 0.26, 6, 2);
  b.frustum(-0.52, -0.18, 0.20, 0.54, 0.27, 0.0, 5, 2);
  // Foreground weathered talus shoulder
  b.frustum(0.14, 0.44, -0.44, 0.18, 0.46, 0.20, 5, 2);
  b.frustum(0.16, 0.46, 0.16, 0.40, 0.21, 0.0, 5, 2);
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
 * Preserves stateless 2D `cellHash01` determinism so props NEVER respawn or shift across ticks!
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

  const windmills: number[] = [];
  const watchtowers: number[] = [];
  const boulders: number[] = [];
  const abbeys: number[] = [];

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
  let cellIy = 0;
  for (let baseLat = minLat + 0.25; baseLat < maxLat - 0.25; baseLat += stepLat, cellIy++) {
    const cosL = Math.max(0.28, Math.cos(baseLat * DEG2RAD));
    const stepLon = stepLat / cosL;
    let cellIx = 0;
    for (let baseLon = minLon + 0.25; baseLon < maxLon - 0.25; baseLon += stepLon, cellIx++) {
      const lon = baseLon + (cellHash01(cellIx, cellIy, 1) - 0.5) * stepLon * 0.85;
      const lat = baseLat + (cellHash01(cellIx, cellIy, 2) - 0.5) * stepLat * 0.85;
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

      const yaw = cellHash01(cellIx, cellIy, 3) * Math.PI * 2;
      const phase = cellHash01(cellIx, cellIy, 4);

      if (landNorm >= 0.20 && landNorm <= 0.56 && slope >= 0.16) {
        // Alpine & Pyrenees steep mountain cliffs -> 3D Sculpted Granite Boulders + Mountain Pass Watchtowers!
        const r = cellHash01(cellIx, cellIy, 5);
        if (r < 0.22 && boulders.length < 700 * 14) {
          const sc = 0.00088 + cellHash01(cellIx, cellIy, 6) * 0.00068;
          const granite: [number, number, number] =
            landNorm > 0.38 ? [0.54, 0.55, 0.57] : [0.49, 0.47, 0.44];
          pushInst(boulders, lon, lat, sc * 1.15, sc, sc * 0.88, yaw, phase, granite, granite);
        } else if (r < 0.27 && slope < 0.28 && landNorm < 0.42 && rdClear < 0.018 && watchtowers.length < 240 * 14) {
          // Strategic watchtowers guard mountain roads & passes rather than scattering randomly
          const sc = 0.00066 + cellHash01(cellIx, cellIy, 7) * 0.00018;
          const stone: [number, number, number] = lat < 44.5 ? [0.76, 0.70, 0.59] : [0.64, 0.62, 0.58];
          const roof: [number, number, number] = lat < 44.5 ? [0.70, 0.34, 0.22] : [0.30, 0.34, 0.40];
          pushInst(watchtowers, lon, lat, sc, sc, sc * 1.48, yaw, phase, stone, roof);
        }
      } else if (landNorm >= 0.01 && landNorm < 0.15 && bio < 88 && slope < 0.10 && lat < 56.5) {
        // Open lowland agricultural plains -> 3D Spinning Windmills near farmland/roads & sparse Hilltop Abbeys
        const r = cellHash01(cellIx, cellIy, 8);
        const inWindmillBelt =
          (lon >= -5.5 && lon <= 20.0 && lat >= 46.5 && lat <= 55.0) ||
          (lon >= -6.5 && lon <= 0.5 && lat >= 38.0 && lat <= 42.5);
        if (inWindmillBelt && rdClear < 0.025 && r < 0.14 && windmills.length < 320 * 14) {
          const sc = 0.00068 + cellHash01(cellIx, cellIy, 9) * 0.00020;
          const wall: [number, number, number] = lat < 44.5 ? [0.92, 0.88, 0.80] : [0.85, 0.80, 0.70];
          pushInst(windmills, lon, lat, sc, sc, sc * 1.42, yaw, phase, wall, [0.38, 0.27, 0.19]);
        } else if (r < 0.18 && landNorm > 0.045 && abbeys.length < 180 * 14) {
          const sc = 0.00076 + cellHash01(cellIx, cellIy, 10) * 0.00022;
          const stone: [number, number, number] = lat < 44.5 ? [0.80, 0.74, 0.62] : [0.68, 0.65, 0.58];
          const roof: [number, number, number] = lat < 44.5 ? [0.68, 0.35, 0.23] : [0.33, 0.36, 0.40];
          pushInst(abbeys, lon, lat, sc * 1.12, sc * 0.92, sc * 1.12, yaw, phase, stone, roof);
        }
      }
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
    alpineCrags: new Float32Array(0),
    alpineCragCount: 0,
  };
}
