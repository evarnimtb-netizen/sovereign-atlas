import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import type { EuropeGraphData, StateNode } from '../src/types/map.ts';
import { RiverRenderer } from '../src/map/riverRenderer.ts';
import { resolveVerifiedRealCityCoord } from '../src/map/realCityCoords.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const MAPS_DIR = path.join(ROOT, 'public', 'maps');

const DEG2RAD = Math.PI / 180;
const EARTH_RADIUS_KM = 6371;

// High-resolution routing grid aligned 1:1 in X and 1:2 in Y with ETM1 (1024x1024)
const GW = 1024;
const GH = 512;

/**
 * Strict impassable mountain plateau threshold (normalized ETM1 land elevation in [0..1]).
 * Tightly aligned with LOCATIONS_FS impassable snow-mountain wasteland (0.30..0.38) and
 * the 11 explicit carved historic mountain passes (0.07..0.38) so ZERO roads climb snowy Alpine peaks.
 */
export const IMPASSABLE_ELEV_THRESHOLD = 0.41;

// Civil-engineering A* cost parameters (Section 4: Civil-Engineering A* Roads)
const DIR_SLOPE_SQ_WEIGHT = 48.0;    // Quadratic directional road grade S(u,v)^2 -> contour hugging & switchbacks
const TERRAIN_GRAD_SQ_WEIGHT = 165.0; // Local 3x3 heightfield roughness -> valley floors over choppy ridges
const ELEV_LINEAR_WEIGHT = 1.6;      // Smooth elevation bias -> stay inside carved valleys/passes
const ELEV_EXCESS_WEIGHT = 28.0;     // Soft quadratic upland penalty above 0.14
const ALPINE_APPROACH_WEIGHT = 135.0; // Steep ramp above 0.26 approaching snow-plateau barrier (0.41)
const CITY_CORE_AVOID_PENALTY = 900.0; // Strictly bypass non-endpoint city walls/citadels (~10 km core)
const CITY_HALO_AVOID_PENALTY = 48.0;  // Softly sweep around neighboring town outskirts (~15 km halo)
const CURVATURE_WEIGHT = 4.2;        // Turn-angle penalty w_k * (1 - t_uv . t_prev)^2 -> sweeping curves
const TRUNK_REUSE_FACTOR = 0.45;     // Shared arterial highway reuse -> clean imperial trunks & Y-junctions
const BRIDGE_REUSE_FACTOR = 0.25;    // Reuse existing river bridge cells -> funnel crossings into one bridge

// River crossing & 2-cell riverbank exclusion parameters (ZERO riverbank grazing / double-dips!)
const RIVER_CROSS_BASE_T3 = 62.0;    // Major rivers (prevent unnecessary loops while allowing genuine perpendicular bridges!)
const RIVER_CROSS_BASE_T2 = 42.0;    // Regional rivers (Oder, Meuse, Tagus, Ebro, Sava, Tisza, Garonne, Adige, etc.)
const RIVER_CROSS_BASE_T1 = 15.0;    // Minor streams & creeks
const RIVER_OBLIQUE_WEIGHT = 18.0;   // Very strong |t_road . t_river|^2 penalty -> 70-90 deg crossings
const RIVER_SHALLOW_WALL = 420.0;    // Extra barrier when crossing shallower than ~50 deg (|dot| > 0.64)
const RIVER_DOUBLE_DIP_WALL = 720.0; // Massive un-discounted penalty for crossing the same river twice within ~130 km
const RIVER_WADE_PENALTY_T23 = 520.0; // Strictly prohibit wading along river channels
const RIVER_WADE_PENALTY_T1 = 120.0;
const BANK_DIST1_BASE_T3 = 6.2;      // Keep valley roads cleanly off immediate riverbank (dist 1)
const BANK_DIST1_BASE_T2 = 4.0;
const BANK_DIST1_PAR_T3 = 11.5;      // Extra parallel-to-river penalty on dist 1 (drops to 0 when perpendicular!)
const BANK_DIST1_PAR_T2 = 7.5;
const BANK_DIST2_PAR_T3 = 3.6;       // Gentle 2-cell terrace setback when running parallel along major rivers
const BANK_DIST2_PAR_T2 = 2.2;

// Reject continent-wrapping detours caused by an impassable mountain wall separating adjacent states
const MAX_CORRIDOR_DETOUR = 2.75;

// Minimum allowed crossing angle against Tier 2/3 rivers during simplification & smoothing
const MIN_SAFE_CROSS_ANGLE_DEG = 46.0;
const MAX_SAFE_CROSS_ABSDOT = Math.cos(MIN_SAFE_CROSS_ANGLE_DEG * DEG2RAD);

/**
 * Authentic 1667–1836 European Historical Trunk Highways & Passes.
 * Waypoints are dynamically matched to the closest passable state in `europe-graph.json`,
 * routed FIRST so the 0.45x trunk-reuse discount naturally coalesces regional roads onto them!
 */
interface HistoricalTrunkSpec {
  name: string;
  waypoints: ReadonlyArray<readonly [number, number, string]>;
}

const HISTORICAL_TRUNK_ROUTES: readonly HistoricalTrunkSpec[] = [
  // ---- France: Routes Royales ----
  {
    name: 'Route Royale de Bordeaux',
    waypoints: [
      [2.35, 48.86, 'Paris'],
      [1.90, 47.90, 'Orleans'],
      [0.69, 47.39, 'Tours'],
      [0.34, 46.58, 'Poitiers'],
      [-0.58, 44.84, 'Bordeaux'],
    ],
  },
  {
    name: 'Route Royale du Centre',
    waypoints: [
      [2.35, 48.86, 'Paris'],
      [1.90, 47.90, 'Orleans'],
      [2.40, 47.08, 'Bourges'],
      [3.08, 45.78, 'Clermont'],
      [3.88, 43.61, 'Montpellier'],
    ],
  },
  {
    name: 'Route Royale du Midi',
    waypoints: [
      [2.35, 48.86, 'Paris'],
      [5.04, 47.32, 'Dijon'],
      [4.83, 45.76, 'Lyon'],
      [4.81, 43.95, 'Avignon'],
      [5.37, 43.30, 'Marseille'],
    ],
  },
  {
    name: 'Route Royale d Alsace',
    waypoints: [
      [2.35, 48.86, 'Paris'],
      [4.03, 49.26, 'Reims'],
      [6.18, 49.12, 'Metz'],
      [7.75, 48.58, 'Strasbourg'],
    ],
  },
  {
    name: 'Route Royale de Normandie-Calais',
    waypoints: [
      [2.35, 48.86, 'Paris'],
      [1.10, 49.44, 'Rouen'],
      [1.86, 50.95, 'Calais'],
    ],
  },
  {
    name: 'Route Royale des Flandres',
    waypoints: [
      [2.35, 48.86, 'Paris'],
      [3.06, 50.63, 'Lille'],
      [4.35, 50.85, 'Brussels'],
      [4.40, 51.22, 'Antwerp'],
      [4.90, 52.37, 'Amsterdam'],
    ],
  },

  // ---- Italy & Alpine Passes ----
  {
    name: 'Via Francigena',
    waypoints: [
      [7.69, 45.07, 'Turin'],
      [9.19, 45.46, 'Milan'],
      [11.34, 44.49, 'Bologna'],
      [11.25, 43.77, 'Florence'],
      [12.50, 41.90, 'Rome'],
      [14.27, 40.85, 'Naples'],
    ],
  },
  {
    name: 'Via Emilia',
    waypoints: [
      [9.19, 45.46, 'Milan'],
      [10.33, 44.80, 'Parma'],
      [11.34, 44.49, 'Bologna'],
      [12.57, 44.06, 'Rimini'],
    ],
  },
  {
    name: 'Brenner-Veneto Corridor',
    waypoints: [
      [11.40, 47.27, 'Innsbruck'],
      [11.35, 46.50, 'Bolzano'],
      [10.99, 45.44, 'Verona'],
      [12.33, 45.44, 'Venice'],
    ],
  },
  {
    name: 'Gotthard-Simplon Alpine Pass',
    waypoints: [
      [7.59, 47.56, 'Basel'],
      [8.54, 47.37, 'Zurich'],
      [9.02, 46.19, 'Bellinzona'],
      [9.19, 45.46, 'Milan'],
    ],
  },
  {
    name: 'Great St Bernard Pass',
    waypoints: [
      [6.14, 46.20, 'Geneva'],
      [6.63, 46.52, 'Lausanne'],
      [7.69, 45.07, 'Turin'],
    ],
  },
  {
    name: 'Mont Cenis Pass',
    waypoints: [
      [4.83, 45.76, 'Lyon'],
      [5.92, 45.57, 'Chambery'],
      [7.69, 45.07, 'Turin'],
    ],
  },
  {
    name: 'Semmering-Tarvisio Corridor',
    waypoints: [
      [16.37, 48.21, 'Vienna'],
      [15.44, 47.07, 'Graz'],
      [13.78, 45.65, 'Trieste'],
      [12.33, 45.44, 'Venice'],
    ],
  },

  // ---- HRE / Central Europe ----
  {
    name: 'Via Regia',
    waypoints: [
      [8.68, 50.11, 'Frankfurt'],
      [12.37, 51.34, 'Leipzig'],
      [13.74, 51.05, 'Dresden'],
      [17.04, 51.11, 'Breslau'],
      [19.94, 50.06, 'Krakow'],
      [24.03, 49.84, 'Lviv'],
    ],
  },
  {
    name: 'Via Imperii',
    waypoints: [
      [10.69, 53.87, 'Lubeck'],
      [9.99, 53.55, 'Hamburg'],
      [12.37, 51.34, 'Leipzig'],
      [11.08, 49.45, 'Nuremberg'],
      [10.90, 48.37, 'Augsburg'],
      [11.58, 48.14, 'Munich'],
      [11.40, 47.27, 'Innsbruck'],
    ],
  },
  {
    name: 'Rhine Imperial Corridor',
    waypoints: [
      [7.59, 47.56, 'Basel'],
      [7.75, 48.58, 'Strasbourg'],
      [8.25, 50.00, 'Mainz'],
      [6.96, 50.94, 'Cologne'],
      [4.90, 52.37, 'Amsterdam'],
    ],
  },
  {
    name: 'Danube-Iron Gates Corridor',
    waypoints: [
      [9.99, 48.40, 'Ulm'],
      [12.10, 49.02, 'Regensburg'],
      [16.37, 48.21, 'Vienna'],
      [19.04, 47.50, 'Buda'],
      [20.46, 44.81, 'Belgrade'],
      [26.10, 44.43, 'Bucharest'],
    ],
  },
  {
    name: 'Carpathian Dukla Pass',
    waypoints: [
      [19.94, 50.06, 'Krakow'],
      [21.26, 48.72, 'Kosice'],
      [19.04, 47.50, 'Buda'],
    ],
  },
  {
    name: 'Predeal Transylvanian Pass',
    waypoints: [
      [23.60, 46.77, 'Cluj'],
      [24.15, 45.80, 'Sibiu'],
      [26.10, 44.43, 'Bucharest'],
    ],
  },
  {
    name: 'Shipka Balkan Pass',
    waypoints: [
      [26.10, 44.43, 'Bucharest'],
      [24.75, 42.14, 'Plovdiv'],
      [26.56, 41.67, 'Adrianople'],
    ],
  },

  // ---- Iberia ----
  {
    name: 'Camino Real del Norte',
    waypoints: [
      [-3.70, 40.42, 'Madrid'],
      [-3.70, 42.34, 'Burgos'],
      [-2.93, 43.26, 'Bilbao'],
      [-1.47, 43.49, 'Bayonne'],
      [-0.58, 44.84, 'Bordeaux'],
    ],
  },
  {
    name: 'Roncesvalles-Somport Pass',
    waypoints: [
      [-0.58, 44.84, 'Bordeaux'],
      [-0.37, 43.30, 'Pau'],
      [-1.64, 42.81, 'Pamplona'],
      [-0.88, 41.65, 'Zaragoza'],
    ],
  },
  {
    name: 'Camino de Aragon',
    waypoints: [
      [-3.70, 40.42, 'Madrid'],
      [-0.88, 41.65, 'Zaragoza'],
      [2.17, 41.39, 'Barcelona'],
      [5.37, 43.30, 'Marseille'],
    ],
  },
  {
    name: 'Camino de Andalucia',
    waypoints: [
      [-3.70, 40.42, 'Madrid'],
      [-4.02, 39.86, 'Toledo'],
      [-5.98, 37.39, 'Seville'],
    ],
  },
  {
    name: 'Camino de Portugal',
    waypoints: [
      [-3.70, 40.42, 'Madrid'],
      [-6.97, 38.88, 'Badajoz'],
      [-9.14, 38.72, 'Lisbon'],
    ],
  },

  // ---- Britain ----
  {
    name: 'Great North Road',
    waypoints: [
      [-0.13, 51.51, 'London'],
      [-1.08, 53.96, 'York'],
      [-3.19, 55.95, 'Edinburgh'],
    ],
  },
  {
    name: 'Watling Street',
    waypoints: [
      [1.31, 51.13, 'Dover'],
      [-0.13, 51.51, 'London'],
      [-1.90, 52.49, 'Birmingham'],
      [-2.89, 53.19, 'Chester'],
    ],
  },
  {
    name: 'Great West Road',
    waypoints: [
      [-0.13, 51.51, 'London'],
      [-2.59, 51.45, 'Bristol'],
    ],
  },

  // ---- Eastern / Northern / Ottoman Europe ----
  {
    name: 'Moscow-Warsaw Royal Road',
    waypoints: [
      [37.62, 55.75, 'Moscow'],
      [32.04, 54.78, 'Smolensk'],
      [27.57, 53.90, 'Minsk'],
      [25.28, 54.69, 'Vilnius'],
      [21.01, 52.23, 'Warsaw'],
    ],
  },
  {
    name: 'Moscow-St Petersburg Highway',
    waypoints: [
      [37.62, 55.75, 'Moscow'],
      [31.27, 58.52, 'Novgorod'],
      [30.32, 59.93, 'St Petersburg'],
    ],
  },
  {
    name: 'Imperial North-South Axis',
    waypoints: [
      [16.37, 48.21, 'Vienna'],
      [14.44, 50.08, 'Prague'],
      [13.74, 51.05, 'Dresden'],
      [13.40, 52.52, 'Berlin'],
      [18.65, 54.35, 'Danzig'],
    ],
  },
  {
    name: 'Via Militaris',
    waypoints: [
      [28.98, 41.01, 'Constantinople'],
      [26.56, 41.67, 'Adrianople'],
      [23.32, 42.70, 'Sofia'],
      [20.46, 44.81, 'Belgrade'],
    ],
  },
  {
    name: 'Nordic Royal Road',
    waypoints: [
      [13.00, 55.60, 'Malmo'],
      [14.16, 57.78, 'Jonkoping'],
      [18.07, 59.33, 'Stockholm'],
    ],
  },
  {
    name: 'Gudbrandsdalen-Dovrefjell Pass',
    waypoints: [
      [10.75, 59.91, 'Oslo'],
      [10.39, 63.43, 'Trondheim'],
    ],
  },
];

export interface RoadCorridorJson {
  from: number;
  to: number;
  lengthKm: number;
  points: Array<[number, number]>;
}

export interface EuropeRoadsData {
  version: 1;
  corridors: RoadCorridorJson[];
}

function haversineKm(lon1: number, lat1: number, lon2: number, lat2: number): number {
  const dLat = (lat2 - lat1) * DEG2RAD;
  const dLon = (lon2 - lon1) * DEG2RAD;
  const a =
    Math.sin(dLat * 0.5) ** 2 +
    Math.cos(lat1 * DEG2RAD) * Math.cos(lat2 * DEG2RAD) * Math.sin(dLon * 0.5) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function hash2D(ix: number, iy: number): number {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function smoothNoise2D(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const a = hash2D(ix, iy);
  const b = hash2D(ix + 1, iy);
  const c = hash2D(ix, iy + 1);
  const d = hash2D(ix + 1, iy + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm2D(x: number, y: number): number {
  return (
    smoothNoise2D(x, y) * 0.62 +
    smoothNoise2D(x * 2.03 + 11.7, y * 2.03 - 5.3) * 0.38
  );
}

interface TerrainGrid {
  w: number;
  h: number;
  seaLevel: number;
  elevDenom: number;
  lonMin: number;
  lonMax: number;
  latMin: number;
  latMax: number;
  rgba: Uint8Array;
}

function loadEuropeTerrain(): TerrainGrid {
  const buf = fs.readFileSync(path.join(MAPS_DIR, 'europe-terrain.bin'));
  const magic = buf.toString('ascii', 0, 4);
  if (magic !== 'ETM1' && magic !== 'ETZ1') {
    throw new Error(`Expected ETM1/ETZ1 magic, got ${magic}`);
  }
  const w = buf.readUInt16LE(4);
  const h = buf.readUInt16LE(6);
  const seaLevel = buf[8];
  const lonMin = buf.readFloatLE(16);
  const lonMax = buf.readFloatLE(20);
  const latMin = buf.readFloatLE(24);
  const latMax = buf.readFloatLE(28);
  let rgba: Uint8Array;
  if (magic === 'ETM1') {
    rgba = new Uint8Array(buf.buffer, buf.byteOffset + 32, w * h * 4);
  } else {
    const pxCount = w * h;
    const planar = zlib.inflateSync(buf.subarray(32));
    rgba = new Uint8Array(pxCount * 4);
    for (let c = 0; c < 4; c++) {
      const planeOff = c * pxCount;
      for (let y = 0; y < h; y++) {
        const rowOff = planeOff + y * w;
        const dstRow = y * w * 4 + c;
        let prev = 0;
        for (let x = 0; x < w; x++) {
          const val = (planar[rowOff + x] + prev) & 0xff;
          rgba[dstRow + x * 4] = val;
          prev = val;
        }
      }
    }
  }
  return {
    w,
    h,
    seaLevel,
    elevDenom: Math.max(1, 255 - seaLevel),
    lonMin,
    lonMax,
    latMin,
    latMax,
    rgba,
  };
}

function sampleEtmPixel(etm: TerrainGrid, lon: number, lat: number): {
  h: number;
  elevNorm: number;
  tx: number;
  ty: number;
} {
  const u = (lon - etm.lonMin) / (etm.lonMax - etm.lonMin);
  const v = (etm.latMax - lat) / (etm.latMax - etm.latMin);
  const tx = clamp(Math.floor(u * etm.w), 0, etm.w - 1);
  const ty = clamp(Math.floor(v * etm.h), 0, etm.h - 1);
  const h = etm.rgba[(ty * etm.w + tx) * 4];
  return {
    h,
    elevNorm: h < etm.seaLevel ? 0 : (h - etm.seaLevel) / etm.elevDenom,
    tx,
    ty,
  };
}

let activeLakeProbe: ((lon: number, lat: number) => boolean) | null = null;

function isEtmWaterAt(etm: TerrainGrid, lon: number, lat: number): boolean {
  if (lon < etm.lonMin || lon > etm.lonMax || lat < etm.latMin || lat > etm.latMax) return true;
  if (activeLakeProbe && activeLakeProbe(lon, lat)) return true;
  return sampleEtmPixel(etm, lon, lat).h < etm.seaLevel;
}

function isCoordBlocked(etm: TerrainGrid, lon: number, lat: number): boolean {
  if (lon < etm.lonMin || lon > etm.lonMax || lat < etm.latMin || lat > etm.latMax) return true;
  if (activeLakeProbe && activeLakeProbe(lon, lat)) return true;
  const s = sampleEtmPixel(etm, lon, lat);
  return s.h < etm.seaLevel || s.elevNorm >= IMPASSABLE_ELEV_THRESHOLD;
}

function isRoutingCellWater(etm: TerrainGrid, tx: number, ty0: number, ty1: number): boolean {
  const h0 = etm.rgba[(ty0 * etm.w + tx) * 4];
  const h1 = etm.rgba[(ty1 * etm.w + tx) * 4];
  if (h0 < etm.seaLevel || h1 < etm.seaLevel) return true;

  let waterCount = 0;
  for (let dy = -1; dy <= 1; dy++) {
    const ny = ty0 + dy;
    if (ny < 0 || ny >= etm.h) continue;
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      const nx = tx + dx;
      if (nx < 0 || nx >= etm.w) continue;
      if (etm.rgba[(ny * etm.w + nx) * 4] < etm.seaLevel) waterCount++;
    }
  }
  return waterCount >= 3;
}

function perpDistDeg(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy;
  if (l2 < 1e-12) return Math.hypot(px - ax, py - ay);
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / l2, 0, 1);
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function segmentTouchesBlocked(
  etm: TerrainGrid,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  minSamples = 8,
): boolean {
  const dxPx = ((x1 - x0) / (etm.lonMax - etm.lonMin)) * etm.w;
  const dyPx = ((y1 - y0) / (etm.latMax - etm.latMin)) * etm.h;
  const samples = Math.max(minSamples, Math.ceil(Math.hypot(dxPx, dyPx) * 2.0));
  for (let s = 1; s <= samples; s++) {
    const t = s / (samples + 1);
    if (isCoordBlocked(etm, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t)) return true;
  }
  return false;
}

function segmentTouchesWater(
  etm: TerrainGrid,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  minSamples = 8,
): boolean {
  const dxPx = ((x1 - x0) / (etm.lonMax - etm.lonMin)) * etm.w;
  const dyPx = ((y1 - y0) / (etm.latMax - etm.latMin)) * etm.h;
  const samples = Math.max(minSamples, Math.ceil(Math.hypot(dxPx, dyPx) * 2.0));
  for (let s = 1; s <= samples; s++) {
    const t = s / (samples + 1);
    if (isEtmWaterAt(etm, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t)) return true;
  }
  return false;
}

interface RiverSegEntry {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  tier: 1 | 2 | 3;
  polyIdx: number;
  segIdx: number;
}

interface SegHit {
  absDot: number;
  tier: 1 | 2 | 3;
  lon: number;
  lat: number;
  polyIdx: number;
}

function segIntersectRiver(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  dx: number,
  dy: number,
  tier: 1 | 2 | 3,
  polyIdx: number,
): SegHit | null {
  const rx = bx - ax;
  const ry = by - ay;
  const sx = dx - cx;
  const sy = dy - cy;
  const denom = rx * sy - ry * sx;
  if (Math.abs(denom) < 1e-12) return null;
  const u = ((cx - ax) * ry - (cy - ay) * rx) / denom;
  const t = ((cx - ax) * sy - (cy - ay) * sx) / denom;
  if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
    const cosLat = Math.max(0.25, Math.cos(((ay + by) * 0.5) * DEG2RAD));
    const rmx = rx * cosLat;
    const smx = sx * cosLat;
    const rl = Math.hypot(rmx, ry) || 1;
    const sl = Math.hypot(smx, sy) || 1;
    const absDot = Math.abs((rmx * smx + ry * sy) / (rl * sl));
    return { absDot, tier, lon: ax + t * rx, lat: ay + t * ry, polyIdx };
  }
  return null;
}

/** Fast 0.5-degree spatial grid over Tier 2 & 3 river segments for exact crossing checks during A* & smoothing. */
class RiverSegmentIndex {
  private readonly cellSize = 0.5;
  private readonly buckets = new Map<number, RiverSegEntry[]>();
  private readonly visitedStamp = new Int32Array(32768);
  private stamp = 0;

  constructor(
    riverPolys: ReadonlyArray<{ tier: 1 | 2 | 3; points: Array<[number, number]> }>,
  ) {
    let segGlobal = 0;
    for (let pi = 0; pi < riverPolys.length; pi++) {
      const poly = riverPolys[pi];
      if (poly.tier < 2) continue;
      const pts = poly.points;
      for (let i = 0; i < pts.length - 1; i++) {
        const [ax, ay] = pts[i];
        const [bx, by] = pts[i + 1];
        const entry: RiverSegEntry = {
          ax,
          ay,
          bx,
          by,
          tier: poly.tier,
          polyIdx: pi,
          segIdx: segGlobal++,
        };
        const minCx = Math.floor(Math.min(ax, bx) / this.cellSize);
        const maxCx = Math.floor(Math.max(ax, bx) / this.cellSize);
        const minCy = Math.floor(Math.min(ay, by) / this.cellSize);
        const maxCy = Math.floor(Math.max(ay, by) / this.cellSize);
        for (let cy = minCy; cy <= maxCy; cy++) {
          for (let cx = minCx; cx <= maxCx; cx++) {
            const key = ((cx + 512) << 12) | (cy + 512);
            let b = this.buckets.get(key);
            if (!b) {
              b = [];
              this.buckets.set(key, b);
            }
            b.push(entry);
          }
        }
      }
    }
  }

  querySegment(ax: number, ay: number, bx: number, by: number): SegHit[] {
    const hits: SegHit[] = [];
    const minX = Math.min(ax, bx);
    const maxX = Math.max(ax, bx);
    const minY = Math.min(ay, by);
    const maxY = Math.max(ay, by);
    const minCx = Math.floor(minX / this.cellSize);
    const maxCx = Math.floor(maxX / this.cellSize);
    const minCy = Math.floor(minY / this.cellSize);
    const maxCy = Math.floor(maxY / this.cellSize);
    this.stamp++;
    for (let cy = minCy; cy <= maxCy; cy++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const b = this.buckets.get(((cx + 512) << 12) | (cy + 512));
        if (!b) continue;
        for (let i = 0; i < b.length; i++) {
          const e = b[i];
          if (e.segIdx < this.visitedStamp.length) {
            if (this.visitedStamp[e.segIdx] === this.stamp) continue;
            this.visitedStamp[e.segIdx] = this.stamp;
          }
          if (
            Math.max(e.ax, e.bx) < minX ||
            Math.min(e.ax, e.bx) > maxX ||
            Math.max(e.ay, e.by) < minY ||
            Math.min(e.ay, e.by) > maxY
          ) {
            continue;
          }
          const h = segIntersectRiver(ax, ay, bx, by, e.ax, e.ay, e.bx, e.by, e.tier, e.polyIdx);
          if (h) hits.push(h);
        }
      }
    }
    return hits;
  }

  /** Evaluates all Tier 2/3 crossings along a sub-polyline [lo..hi]. */
  countSubchain(pts: ReadonlyArray<readonly [number, number]>, lo: number, hi: number): {
    count: number;
    maxAbsDot: number;
  } {
    let count = 0;
    let maxAbsDot = 0;
    for (let i = lo; i < hi; i++) {
      const hits = this.querySegment(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
      count += hits.length;
      for (const h of hits) {
        if (h.absDot > maxAbsDot) maxAbsDot = h.absDot;
      }
    }
    return { count, maxAbsDot };
  }
}

function douglasPeuckerSafe(
  pts: Array<[number, number]>,
  tolDeg: number,
  etm: TerrainGrid,
  isRiverPoint: (lon: number, lat: number) => boolean,
  riverIdx: RiverSegmentIndex,
  touchesNonEndpointCity?: (ax: number, ay: number, bx: number, by: number) => boolean,
): Array<[number, number]> {
  if (pts.length <= 2) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = 1;
  keep[pts.length - 1] = 1;

  // Pin river-crossing vertices & bank approaches so bridges remain strictly perpendicular
  for (let i = 1; i < pts.length - 1; i++) {
    if (isRiverPoint(pts[i][0], pts[i][1])) {
      keep[i] = 1;
      keep[i - 1] = 1;
      keep[i + 1] = 1;
    }
  }
  for (let i = 0; i < pts.length - 1; i++) {
    if (riverIdx.querySegment(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]).length > 0) {
      keep[i] = 1;
      keep[i + 1] = 1;
      if (i > 0) keep[i - 1] = 1;
      if (i + 2 < pts.length) keep[i + 2] = 1;
    }
  }

  const stack: Array<[number, number]> = [[0, pts.length - 1]];
  while (stack.length > 0) {
    const [lo, hi] = stack.pop()!;
    if (hi <= lo + 1) continue;
    const [ax, ay] = pts[lo];
    const [bx, by] = pts[hi];
    let maxD = -1;
    let maxIdx = -1;
    for (let i = lo + 1; i < hi; i++) {
      const d = perpDistDeg(pts[i][0], pts[i][1], ax, ay, bx, by);
      if (d > maxD) {
        maxD = d;
        maxIdx = i;
      }
    }
    const segLenDeg = Math.hypot(bx - ax, by - ay);
    const segSamples = Math.min(20, Math.max(8, (hi - lo) * 2));
    // Cap max simplified chord length to 0.28 deg (~28 km) so runtime city warping never swings a long chord into lakes!
    const cityHit = touchesNonEndpointCity ? touchesNonEndpointCity(ax, ay, bx, by) : false;
    let mustSplit =
      maxD > tolDeg ||
      segLenDeg > 0.28 ||
      cityHit ||
      segmentTouchesBlocked(etm, ax, ay, bx, by, segSamples);

    // NEVER let Douglas-Peucker simplify a dry curve into a chord that grazes/dips into a Tier 2/3 river!
    if (!mustSplit) {
      const chordHits = riverIdx.querySegment(ax, ay, bx, by);
      if (chordHits.length > 0) {
        const orig = riverIdx.countSubchain(pts, lo, hi);
        if (
          chordHits.length > orig.count ||
          chordHits.some((h) => h.absDot > Math.max(orig.maxAbsDot + 0.04, MAX_SAFE_CROSS_ABSDOT))
        ) {
          mustSplit = true;
        }
      }
    }

    const splitByLenOnly = maxD <= tolDeg && segLenDeg > 0.28 && !segmentTouchesBlocked(etm, ax, ay, bx, by, segSamples);
    const splitIdx = splitByLenOnly ? (lo + hi) >> 1 : maxIdx;
    if (mustSplit && splitIdx > lo && splitIdx < hi) {
      keep[splitIdx] = 1;
      stack.push([lo, splitIdx], [splitIdx, hi]);
    }
  }

  const out: Array<[number, number]> = [];
  for (let i = 0; i < pts.length; i++) {
    if (keep[i]) out.push(pts[i]);
  }
  return out;
}

function chaikinSmoothSafe(
  pts: Array<[number, number]>,
  etm: TerrainGrid,
  isRiverPoint: (lon: number, lat: number) => boolean,
  riverIdx: RiverSegmentIndex,
  passes = 2,
): Array<[number, number]> {
  let cur = pts;
  for (let pass = 0; pass < passes; pass++) {
    if (cur.length < 3) break;

    // Identify vertices adjacent to any Tier 2/3 river crossing so smoothing never smears perpendicular bridges
    const pinned = new Uint8Array(cur.length);
    pinned[0] = 1;
    pinned[cur.length - 1] = 1;
    for (let i = 1; i < cur.length - 1; i++) {
      if (isRiverPoint(cur[i][0], cur[i][1])) {
        pinned[i] = 1;
        pinned[i - 1] = 1;
        pinned[i + 1] = 1;
      }
    }
    for (let i = 0; i < cur.length - 1; i++) {
      if (riverIdx.querySegment(cur[i][0], cur[i][1], cur[i + 1][0], cur[i + 1][1]).length > 0) {
        pinned[i] = 1;
        pinned[i + 1] = 1;
      }
    }

    const next: Array<[number, number]> = [cur[0]];
    const tryPush = (cand: [number, number], fallback: [number, number]) => {
      const prev = next[next.length - 1];
      if (
        !isCoordBlocked(etm, cand[0], cand[1]) &&
        !segmentTouchesBlocked(etm, prev[0], prev[1], cand[0], cand[1], 6) &&
        riverIdx.querySegment(prev[0], prev[1], cand[0], cand[1]).length === 0
      ) {
        next.push(cand);
      } else {
        next.push(fallback);
      }
    };

    for (let i = 0; i < cur.length - 1; i++) {
      const p = cur[i];
      const q = cur[i + 1];
      if (pinned[i] || pinned[i + 1]) {
        if (i > 0) next.push(p);
        continue;
      }
      if (i > 0) {
        tryPush([0.75 * p[0] + 0.25 * q[0], 0.75 * p[1] + 0.25 * q[1]], p);
      }
      if (i < cur.length - 2) {
        tryPush([0.25 * p[0] + 0.75 * q[0], 0.25 * p[1] + 0.75 * q[1]], q);
      }
    }

    const last = cur[cur.length - 1];
    const beforeLast = next[next.length - 1];
    if (
      segmentTouchesBlocked(etm, beforeLast[0], beforeLast[1], last[0], last[1], 6) ||
      (riverIdx.querySegment(beforeLast[0], beforeLast[1], last[0], last[1]).length > 0 &&
        riverIdx.querySegment(cur[cur.length - 2][0], cur[cur.length - 2][1], last[0], last[1]).length === 0)
    ) {
      next.push(cur[cur.length - 2]);
    }
    next.push(last);
    cur = next;
  }
  return cur;
}

/**
 * Rounds sharp angular kinks (> 72 deg bends) into clean smooth fillets while preserving
 * dry/passable invariants and never introducing new or shallow river crossings!
 */
function smoothAcuteKinks(
  pts: Array<[number, number]>,
  etm: TerrainGrid,
  riverIdx: RiverSegmentIndex,
): Array<[number, number]> {
  let cur = pts;
  for (let pass = 0; pass < 4; pass++) {
    if (cur.length < 3) break;
    const out: Array<[number, number]> = [cur[0]];
    let changed = false;

    for (let i = 1; i < cur.length - 1; i++) {
      const a = out[out.length - 1];
      const b = cur[i];
      const c = cur[i + 1];
      const cosLat = Math.max(0.25, Math.cos(b[1] * DEG2RAD));
      const v1x = (b[0] - a[0]) * cosLat;
      const v1y = b[1] - a[1];
      const v2x = (c[0] - b[0]) * cosLat;
      const v2y = c[1] - b[1];
      const l1 = Math.hypot(v1x, v1y);
      const l2 = Math.hypot(v2x, v2y);

      if (l1 > 1e-4 && l2 > 1e-4) {
        const cosAng = (v1x * v2x + v1y * v2y) / (l1 * l2);
        // cosAng < 0.64 means turn sharper than ~50 degrees (sweeping organic curves, zero hairpins!)
        if (cosAng < 0.64) {
          const origHits =
            riverIdx.querySegment(a[0], a[1], b[0], b[1]).length +
            riverIdx.querySegment(b[0], b[1], c[0], c[1]).length;

          // First try dropping a tiny acute spike completely if direct chord a->c is clean
          const chordClean =
            !segmentTouchesBlocked(etm, a[0], a[1], c[0], c[1], 8) &&
            riverIdx.querySegment(a[0], a[1], c[0], c[1]).length <= origHits &&
            riverIdx.querySegment(a[0], a[1], c[0], c[1]).every((h) => h.absDot <= MAX_SAFE_CROSS_ABSDOT);
          if (chordClean && (l1 < 0.12 || l2 < 0.12 || cosAng < -0.15)) {
            changed = true;
            continue;
          }

          // Otherwise insert a smooth quadratic fillet around the acute corner
          const p1: [number, number] = [0.65 * b[0] + 0.35 * a[0], 0.65 * b[1] + 0.35 * a[1]];
          const p2: [number, number] = [0.65 * b[0] + 0.35 * c[0], 0.65 * b[1] + 0.35 * c[1]];
          if (
            !isCoordBlocked(etm, p1[0], p1[1]) &&
            !isCoordBlocked(etm, p2[0], p2[1]) &&
            !segmentTouchesBlocked(etm, a[0], a[1], p1[0], p1[1], 10) &&
            !segmentTouchesBlocked(etm, p1[0], p1[1], p2[0], p2[1], 10) &&
            !segmentTouchesBlocked(etm, p2[0], p2[1], c[0], c[1], 10)
          ) {
            const fHits1 = riverIdx.querySegment(a[0], a[1], p1[0], p1[1]);
            const fHits2 = riverIdx.querySegment(p1[0], p1[1], p2[0], p2[1]);
            const fHits3 = riverIdx.querySegment(p2[0], p2[1], c[0], c[1]);
            const totalFHits = fHits1.length + fHits2.length + fHits3.length;
            const allSteep = [...fHits1, ...fHits2, ...fHits3].every(
              (h) => h.absDot <= MAX_SAFE_CROSS_ABSDOT,
            );
            if (totalFHits <= origHits && allSteep) {
              out.push(p1, p2);
              changed = true;
              continue;
            }
          }
        }
      }
      out.push(b);
    }

    out.push(cur[cur.length - 1]);
    cur = out;
    if (!changed) break;
  }
  return cur;
}

function polylineLengthKm(pts: ReadonlyArray<readonly [number, number]>): number {
  let sum = 0;
  for (let i = 1; i < pts.length; i++) {
    sum += haversineKm(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]);
  }
  return sum;
}

function main() {
  const t0 = Date.now();
  const etm = loadEuropeTerrain();
  const graph: EuropeGraphData = JSON.parse(
    fs.readFileSync(path.join(MAPS_DIR, 'europe-graph.json'), 'utf8'),
  );

  const states = graph.states;
  const edges = graph.edges;
  const stateById = new Map<number, StateNode>();
  let maxStateId = 0;
  for (const s of states) {
    stateById.set(s.id, s);
    if (s.id > maxStateId) maxStateId = s.id;
  }

  // ---- 1. Initialize River & Lake Hydrology FIRST so ALL 40 European lakes are strictly blocked ----
  const riverRenderer = new RiverRenderer(graph.rivers ?? []);
  riverRenderer.setOceanProbe((lon, lat) => {
    if (lon < etm.lonMin || lon > etm.lonMax || lat < etm.latMin || lat > etm.latMax) return true;
    return sampleEtmPixel(etm, lon, lat).h < etm.seaLevel;
  });
  activeLakeProbe = (lon, lat) => riverRenderer.isInsideLake(lon, lat);
  const riverPolys = riverRenderer.getGroundRiverPolylines();
  const riverSegIndex = new RiverSegmentIndex(riverPolys);

  // ---- 1a. Build 1024x512 Civil-Engineering Terrain + River + Lake Routing Grid ----
  const nCells = GW * GH;
  const cellCost = new Float32Array(nCells);
  const cellWater = new Uint8Array(nCells);
  const cellLake = new Uint8Array(nCells);
  const cellImpassable = new Uint8Array(nCells);
  const cellElev = new Float32Array(nCells);

  // River field rasters (channel tier, parent poly id, metric flow tangent, local width, 2-cell bank buffer)
  const riverTier = new Uint8Array(nCells);
  const riverPolyId = new Int16Array(nCells);
  riverPolyId.fill(-1);
  const riverTanX = new Float32Array(nCells);
  const riverTanY = new Float32Array(nCells);
  const riverWidth = new Float32Array(nCells);
  const bankDist = new Uint8Array(nCells);
  bankDist.fill(255);
  const bankTier = new Uint8Array(nCells);
  const bankTanX = new Float32Array(nCells);
  const bankTanY = new Float32Array(nCells);

  // Trunk highway usage counter (enables 0.45x arterial reuse + Y-junction merging)
  const roadUsage = new Uint16Array(nCells);

  const lonSpan = etm.lonMax - etm.lonMin;
  const latSpan = etm.latMax - etm.latMin;
  const cellLonToDeg = (gx: number) => etm.lonMin + ((gx + 0.5) / GW) * lonSpan;
  const cellLatToDeg = (gy: number) => etm.latMax - ((gy + 0.5) / GH) * latSpan;
  const lonToGx = (lon: number) => clamp(Math.floor(((lon - etm.lonMin) / lonSpan) * GW), 0, GW - 1);
  const latToGy = (lat: number) => clamp(Math.floor(((etm.latMax - lat) / latSpan) * GH), 0, GH - 1);

  const dLatKm = (latSpan / GH) * 111.132;
  const rowDxKm = new Float32Array(GH);
  for (let gy = 0; gy < GH; gy++) {
    const lat = cellLatToDeg(gy);
    rowDxKm[gy] = (lonSpan / GW) * 111.32 * Math.max(0.25, Math.cos(lat * DEG2RAD));
  }

  for (let gy = 0; gy < GH; gy++) {
    const lat = cellLatToDeg(gy);
    const ty0 = clamp(Math.floor((gy * etm.h) / GH), 0, etm.h - 1);
    const ty1 = clamp(Math.floor(((gy + 1) * etm.h) / GH) - 1, ty0, etm.h - 1);
    const row = gy * GW;
    for (let gx = 0; gx < GW; gx++) {
      const lon = cellLonToDeg(gx);
      const tx = clamp(Math.floor((gx * etm.w) / GW), 0, etm.w - 1);
      const idx = row + gx;
      const inLake = riverRenderer.isInsideLake(lon, lat);
      if (inLake) cellLake[idx] = 1;
      if (inLake || isRoutingCellWater(etm, tx, ty0, ty1)) {
        cellWater[idx] = 1;
        cellElev[idx] = 0;
        cellCost[idx] = 1e6;
        continue;
      }

      const h0 = etm.rgba[(ty0 * etm.w + tx) * 4];
      const h1 = etm.rgba[(ty1 * etm.w + tx) * 4];
      const maxH = h0 > h1 ? h0 : h1;
      const avgH = 0.5 * (h0 + h1);
      const maxElevNorm = Math.max(0, (maxH - etm.seaLevel) / etm.elevDenom);
      const elevNorm = Math.max(0, (avgH - etm.seaLevel) / etm.elevDenom);
      cellElev[idx] = elevNorm;

      // Strict impassable mountain plateau barrier across BOTH sub-rows (ZERO Alpine/Pyrenees snow climbs!)
      if (maxElevNorm >= IMPASSABLE_ELEV_THRESHOLD) {
        cellImpassable[idx] = 1;
        cellCost[idx] = 1e6;
        continue;
      }

      const txL = Math.max(0, tx - 1);
      const txR = Math.min(etm.w - 1, tx + 1);
      const tyU = Math.max(0, ty0 - 1);
      const tyD = Math.min(etm.h - 1, ty1 + 1);
      const hL = Math.max(etm.seaLevel, etm.rgba[(ty0 * etm.w + txL) * 4]);
      const hR = Math.max(etm.seaLevel, etm.rgba[(ty0 * etm.w + txR) * 4]);
      const hU = Math.max(etm.seaLevel, etm.rgba[(tyU * etm.w + tx) * 4]);
      const hD = Math.max(etm.seaLevel, etm.rgba[(tyD * etm.w + tx) * 4]);
      const gxElev = (hR - hL) / (2 * etm.elevDenom);
      const gyElev = (hD - hU) / (2 * etm.elevDenom);
      const gradSq = gxElev * gxElev + gyElev * gyElev;

      let cost = 1.0 + gradSq * TERRAIN_GRAD_SQ_WEIGHT + elevNorm * ELEV_LINEAR_WEIGHT;
      const altExcess = Math.max(0, elevNorm - 0.14);
      cost += altExcess * altExcess * ELEV_EXCESS_WEIGHT;
      const highApproach = Math.max(0, elevNorm - 0.26);
      cost += highApproach * highApproach * ALPINE_APPROACH_WEIGHT;

      if (elevNorm >= 0.01 && elevNorm <= 0.15 && gradSq < 0.0012) {
        cost *= 0.85;
      }

      const meander = fbm2D(gx * 0.075 + 3.1, gy * 0.075 - 7.4);
      cost *= 0.92 + 0.17 * meander;

      cellCost[idx] = cost;
    }
  }

  // Stamp a 3-cell (~18 km) lakeside setback buffer around every carved European lake (Neusiedl, Balaton, Geneva,
  // Constance, Ladoga, etc.) so roads sweep comfortably around lakeshores even after runtime city anchor warping!
  for (let gy = 0; gy < GH; gy++) {
    const row = gy * GW;
    for (let gx = 0; gx < GW; gx++) {
      if (!cellLake[row + gx]) continue;
      for (let dy = -3; dy <= 3; dy++) {
        const ny = gy + dy;
        if (ny < 0 || ny >= GH) continue;
        for (let dx = -3; dx <= 3; dx++) {
          const nx = gx + dx;
          if (nx < 0 || nx >= GW) continue;
          const nIdx = ny * GW + nx;
          if (cellWater[nIdx] || cellImpassable[nIdx]) continue;
          const d = Math.max(Math.abs(dx), Math.abs(dy));
          const setback = d === 1 ? 18.0 : d === 2 ? 8.5 : 3.5;
          if (cellCost[nIdx] < setback + 1.0) {
            cellCost[nIdx] += setback;
          }
        }
      }
    }
  }

  // ---- 1b. Rasterize River Polylines + Unit Flow Tangents + 2-Cell Bank Exclusion Buffer ----

  const stampRiverCell = (
    gx: number,
    gy: number,
    tier: 1 | 2 | 3,
    polyIdx: number,
    tx: number,
    ty: number,
    wFactor: number,
  ) => {
    if (gx < 0 || gx >= GW || gy < 0 || gy >= GH) return;
    const idx = gy * GW + gx;
    if (cellWater[idx]) return;
    if (tier > riverTier[idx] || (tier === riverTier[idx] && wFactor > riverWidth[idx])) {
      riverTier[idx] = tier;
      riverPolyId[idx] = polyIdx;
      riverTanX[idx] = tx;
      riverTanY[idx] = ty;
      riverWidth[idx] = wFactor;
      bankDist[idx] = 0;
    }
  };

  let rasterizedRiverCells = 0;
  for (let pi = 0; pi < riverPolys.length; pi++) {
    const poly = riverPolys[pi];
    const pts = poly.points;
    const ws = poly.widths;
    const tierBaseW = poly.tier === 3 ? 1.45 : poly.tier === 2 ? 0.92 : 0.46;

    for (let i = 0; i < pts.length - 1; i++) {
      const [lon0, lat0] = pts[i];
      const [lon1, lat1] = pts[i + 1];
      const midLat = 0.5 * (lat0 + lat1);
      const cosLat = Math.max(0.25, Math.cos(midLat * DEG2RAD));
      const dxKm = (lon1 - lon0) * 111.32 * cosLat;
      const dyKm = -(lat1 - lat0) * 111.132;
      const segLenKm = Math.hypot(dxKm, dyKm);
      if (segLenKm < 1e-4) continue;
      const tx = dxKm / segLenKm;
      const ty = dyKm / segLenKm;

      const x0f = ((lon0 - etm.lonMin) / lonSpan) * GW;
      const y0f = ((etm.latMax - lat0) / latSpan) * GH;
      const x1f = ((lon1 - etm.lonMin) / lonSpan) * GW;
      const y1f = ((etm.latMax - lat1) / latSpan) * GH;

      const steps = Math.max(2, Math.ceil(Math.hypot(x1f - x0f, y1f - y0f) * 3.0));
      let prevGx = -1;
      let prevGy = -1;
      const w0 = ws[i] ?? 1.0;
      const w1 = ws[i + 1] ?? w0;

      for (let s = 0; s <= steps; s++) {
        const f = s / steps;
        const gx = clamp(Math.floor(x0f + (x1f - x0f) * f), 0, GW - 1);
        const gy = clamp(Math.floor(y0f + (y1f - y0f) * f), 0, GH - 1);
        const wFactor = tierBaseW * clamp(w0 + (w1 - w0) * f, 0.52, 2.2);

        if (prevGx >= 0 && gx !== prevGx && gy !== prevGy) {
          stampRiverCell(gx, prevGy, poly.tier, pi, tx, ty, wFactor);
        }
        stampRiverCell(gx, gy, poly.tier, pi, tx, ty, wFactor);
        prevGx = gx;
        prevGy = gy;
      }
    }
  }

  // Stamp 2-cell riverbank setback buffer around all Tier 2 & 3 rivers (prevents Loire-style grazing!)
  for (let gy = 0; gy < GH; gy++) {
    const row = gy * GW;
    for (let gx = 0; gx < GW; gx++) {
      const idx = row + gx;
      const rt = riverTier[idx];
      if (rt > 0) rasterizedRiverCells++;
      if (rt < 2) continue;
      const tx = riverTanX[idx];
      const ty = riverTanY[idx];
      for (let dy = -2; dy <= 2; dy++) {
        const ny = gy + dy;
        if (ny < 0 || ny >= GH) continue;
        for (let dx = -2; dx <= 2; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = gx + dx;
          if (nx < 0 || nx >= GW) continue;
          const nIdx = ny * GW + nx;
          if (riverTier[nIdx] > 0 || cellWater[nIdx] || cellImpassable[nIdx]) continue;
          const dist = Math.max(Math.abs(dx), Math.abs(dy));
          if (dist < bankDist[nIdx] || (dist === bankDist[nIdx] && rt > bankTier[nIdx])) {
            bankDist[nIdx] = dist;
            bankTier[nIdx] = rt;
            bankTanX[nIdx] = tx;
            bankTanY[nIdx] = ty;
          }
        }
      }
    }
  }

  // ---- 2. Compute Exact Traversable Land Components & Resolve Passable City Anchors ----
  const DIRS8: ReadonlyArray<readonly [number, number]> = [
    [1, 0], [-1, 0], [0, 1], [0, -1],
    [1, 1], [1, -1], [-1, 1], [-1, -1],
  ];
  const gridComp = new Int32Array(nCells);
  gridComp.fill(-1);
  const compSizes: number[] = [];
  const bfsQueue = new Int32Array(nCells);

  for (let startIdx = 0; startIdx < nCells; startIdx++) {
    if (gridComp[startIdx] >= 0 || cellWater[startIdx] || cellImpassable[startIdx]) continue;
    const compId = compSizes.length;
    gridComp[startIdx] = compId;
    let qHead = 0;
    let qTail = 0;
    bfsQueue[qTail++] = startIdx;
    while (qHead < qTail) {
      const u = bfsQueue[qHead++];
      const uy = Math.floor(u / GW);
      const ux = u - uy * GW;
      const uLon = cellLonToDeg(ux);
      const uLat = cellLatToDeg(uy);
      for (let d = 0; d < 8; d++) {
        const dgx = DIRS8[d][0];
        const dgy = DIRS8[d][1];
        const vx = ux + dgx;
        const vy = uy + dgy;
        if (vx < 0 || vx >= GW || vy < 0 || vy >= GH) continue;
        const v = vy * GW + vx;
        if (gridComp[v] >= 0 || cellWater[v] || cellImpassable[v]) continue;
        const vLon = cellLonToDeg(vx);
        const vLat = cellLatToDeg(vy);
        if (dgx !== 0 && dgy !== 0) {
          const c1 = uy * GW + vx;
          const c2 = vy * GW + ux;
          if ((cellWater[c1] && cellWater[c2]) || (cellImpassable[c1] && cellImpassable[c2])) continue;
          if (segmentTouchesBlocked(etm, uLon, uLat, vLon, vLat, 3)) continue;
        } else {
          if (isCoordBlocked(etm, 0.5 * (uLon + vLon), 0.5 * (uLat + vLat))) continue;
        }
        gridComp[v] = compId;
        bfsQueue[qTail++] = v;
      }
    }
    compSizes.push(qTail);
  }

  const snapToPassableCell = (
    lon: number,
    lat: number,
    maxRadius = 7,
    minCompCells = 12,
  ): [number, number] | null => {
    const gx0 = lonToGx(lon);
    const gy0 = latToGy(lat);
    const idx0 = gy0 * GW + gx0;
    if (
      !cellWater[idx0] &&
      !cellImpassable[idx0] &&
      gridComp[idx0] >= 0 &&
      compSizes[gridComp[idx0]] >= minCompCells
    ) {
      return [gx0, gy0];
    }
    for (let r = 1; r <= maxRadius; r++) {
      let bestGx = -1;
      let bestGy = -1;
      let bestScore = Infinity;
      for (let dy = -r; dy <= r; dy++) {
        const gy = gy0 + dy;
        if (gy < 0 || gy >= GH) continue;
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
          const gx = gx0 + dx;
          if (gx < 0 || gx >= GW) continue;
          const idx = gy * GW + gx;
          if (
            !cellWater[idx] &&
            !cellImpassable[idx] &&
            gridComp[idx] >= 0 &&
            compSizes[gridComp[idx]] >= minCompCells
          ) {
            const score = dx * dx + dy * dy + cellElev[idx] * 4.5 + (riverTier[idx] > 0 ? 2.5 : 0);
            if (score < bestScore) {
              bestScore = score;
              bestGx = gx;
              bestGy = gy;
            }
          }
        }
      }
      if (bestGx >= 0) return [bestGx, bestGy];
    }
    return null;
  };

  interface ResolvedAnchor {
    lon: number;
    lat: number;
    gx: number;
    gy: number;
    snapped: boolean;
  }

  const stateAnchor = new Map<number, ResolvedAnchor>();
  const peakOrSeaLockedStates: string[] = [];

  for (const s of states) {
    const realCoord = resolveVerifiedRealCityCoord(s.name, s.lon, s.lat, 4.5);
    let baseLon = s.lon;
    let baseLat = s.lat;
    if (realCoord && !isCoordBlocked(etm, realCoord[0], realCoord[1])) {
      baseLon = realCoord[0];
      baseLat = realCoord[1];
    }

    const gx0 = lonToGx(baseLon);
    const gy0 = latToGy(baseLat);
    const idx0 = gy0 * GW + gx0;
    if (
      !cellWater[idx0] &&
      !cellImpassable[idx0] &&
      !isCoordBlocked(etm, baseLon, baseLat) &&
      gridComp[idx0] >= 0 &&
      compSizes[gridComp[idx0]] >= 12
    ) {
      stateAnchor.set(s.id, { lon: baseLon, lat: baseLat, gx: gx0, gy: gy0, snapped: false });
      continue;
    }

    const snappedCell =
      snapToPassableCell(baseLon, baseLat, 7, 12) ?? snapToPassableCell(baseLon, baseLat, 5, 1);
    if (snappedCell) {
      const [sgx, sgy] = snappedCell;
      stateAnchor.set(s.id, {
        lon: cellLonToDeg(sgx),
        lat: cellLatToDeg(sgy),
        gx: sgx,
        gy: sgy,
        snapped: true,
      });
    } else {
      peakOrSeaLockedStates.push(s.name);
    }
  }

  // Rasterize non-endpoint settlement footprints (both resolved anchor and raw hub centroid) so highways bypass intermediate cities!
  const cellCityCore = new Int16Array(nCells);
  cellCityCore.fill(-1);
  const cellCityHalo = new Int16Array(nCells);
  cellCityHalo.fill(-1);
  const stampCityFootprint = (sid: number, cx: number, cy: number) => {
    for (let dy = -3; dy <= 3; dy++) {
      const ny = cy + dy;
      if (ny < 0 || ny >= GH) continue;
      for (let dx = -3; dx <= 3; dx++) {
        const nx = cx + dx;
        if (nx < 0 || nx >= GW) continue;
        const d2 = dx * dx + dy * dy;
        const nIdx = ny * GW + nx;
        if (d2 <= 3) {
          cellCityCore[nIdx] = sid;
        } else if (d2 <= 8 && cellCityHalo[nIdx] < 0) {
          cellCityHalo[nIdx] = sid;
        }
      }
    }
  };
  for (const [sid, anc] of stateAnchor) {
    stampCityFootprint(sid, anc.gx, anc.gy);
    const st = stateById.get(sid);
    if (st) stampCityFootprint(sid, lonToGx(st.lon), latToGy(st.lat));
  }

  const initialDev = new Float32Array(maxStateId + 1);
  for (const s of states) {
    let base = 0.16;
    if (s.isCityState) base += 0.58;
    if (s.coastal) base += s.harborQuality * 0.28;
    if (s.riverId) base += 0.18;
    if (s.terrain === 'plains') base += 0.12;
    else if (s.terrain === 'mountains' || s.terrain === 'marsh' || s.terrain === 'steppe') {
      base -= 0.1;
    }
    initialDev[s.id] = clamp(base, 0, 1);
  }

  const countDirectBarriers = (a: ResolvedAnchor, b: ResolvedAnchor): number => {
    let blocked = 0;
    const samples = 14;
    for (let s = 1; s < samples; s++) {
      const f = s / samples;
      const lon = a.lon + (b.lon - a.lon) * f;
      const lat = a.lat + (b.lat - a.lat) * f;
      if (isCoordBlocked(etm, lon, lat)) blocked++;
    }
    return blocked;
  };

  interface CandidateEdge {
    lo: number;
    hi: number;
    anchorA: ResolvedAnchor;
    anchorB: ResolvedAnchor;
    weight: number;
    hubScore: number;
    barrierHits: number;
    isHistoricalTrunk: boolean;
  }

  // ---- 2b. Resolve Iconic Historical European Trunk Corridors (routed FIRST!) ----
  const findNearestAnchorState = (lon: number, lat: number, maxKm = 165): number | null => {
    let bestId: number | null = null;
    let bestKm = maxKm;
    for (const [sid, anc] of stateAnchor) {
      const d = haversineKm(lon, lat, anc.lon, anc.lat);
      if (d < bestKm) {
        bestKm = d;
        bestId = sid;
      }
    }
    return bestId;
  };

  const historicalPairKeys = new Set<number>();
  const historicalEdges: CandidateEdge[] = [];
  for (const route of HISTORICAL_TRUNK_ROUTES) {
    const matchedIds: number[] = [];
    for (const [wLon, wLat] of route.waypoints) {
      const sid = findNearestAnchorState(wLon, wLat, 165);
      if (sid === null) continue;
      if (matchedIds.length === 0 || matchedIds[matchedIds.length - 1] !== sid) {
        matchedIds.push(sid);
      }
    }
    for (let i = 0; i < matchedIds.length - 1; i++) {
      const a = matchedIds[i];
      const b = matchedIds[i + 1];
      if (a === b) continue;
      const lo = a < b ? a : b;
      const hi = a < b ? b : a;
      const key = (lo << 12) | hi;
      if (historicalPairKeys.has(key)) continue;

      const anchorA = stateAnchor.get(lo)!;
      const anchorB = stateAnchor.get(hi)!;
      // Only link waypoints on the same passable landmass within reasonable inter-hub distance.
      // Do NOT reject by straight-line barrierHits here so A* can thread through carved curved mountain passes
      // (Brenner, Gotthard, Simplon, Mont Cenis, Semmering, Roncesvalles, Le Perthus, Iron Gates, Dukla, Shipka)!
      if (gridComp[anchorA.gy * GW + anchorA.gx] !== gridComp[anchorB.gy * GW + anchorB.gx]) continue;
      const distKm = haversineKm(anchorA.lon, anchorA.lat, anchorB.lon, anchorB.lat);
      if (distKm < 15 || distKm > 460) continue;
      const barrierHits = countDirectBarriers(anchorA, anchorB);

      historicalPairKeys.add(key);
      historicalEdges.push({
        lo,
        hi,
        anchorA,
        anchorB,
        weight: distKm * (1.0 + barrierHits * 0.25),
        hubScore: 2.5 + initialDev[lo] + initialDev[hi],
        barrierHits,
        isHistoricalTrunk: true,
      });
    }
  }

  // ---- 2c. Build Candidate Graph (Historical Trunks + Kruskal MST + Regional Trade Loops) ----
  const seenPairs = new Set<number>(historicalPairKeys);
  const candidates: CandidateEdge[] = [...historicalEdges];

  for (const e of edges) {
    if (e.kind !== 'land' && e.kind !== 'river') continue;
    if (e.from === e.to) continue;
    const lo = Math.min(e.from, e.to);
    const hi = Math.max(e.from, e.to);
    const key = (lo << 12) | hi;
    if (seenPairs.has(key)) continue;
    seenPairs.add(key);

    const sA = stateById.get(lo);
    const sB = stateById.get(hi);
    const anchorA = stateAnchor.get(lo);
    const anchorB = stateAnchor.get(hi);
    if (!sA || !sB || !anchorA || !anchorB) continue;

    const terrainPenalty = 1.0 + Math.max(0, (e.terrainMultiplier || 1) - 1) * 0.55;
    const distKm = Math.max(10, haversineKm(anchorA.lon, anchorA.lat, anchorB.lon, anchorB.lat));
    const barrierHits = countDirectBarriers(anchorA, anchorB);
    const barrierMult = 1.0 + barrierHits * 0.95;
    const weight = distKm * terrainPenalty * barrierMult;
    const hubScore =
      initialDev[lo] +
      initialDev[hi] +
      (sA.isCityState || sB.isCityState ? 0.35 : 0) +
      (sA.riverId && sB.riverId ? 0.14 : 0);

    candidates.push({
      lo,
      hi,
      anchorA,
      anchorB,
      weight,
      hubScore,
      barrierHits,
      isHistoricalTrunk: false,
    });
  }

  // Seed DSU with historical trunks first (skipping tiny redundant loops), then finish Kruskal MST
  const dsu = new Int32Array(maxStateId + 1);
  for (let i = 0; i <= maxStateId; i++) dsu[i] = i;
  const find = (x: number): number => {
    let r = x;
    while (dsu[r] !== r) r = dsu[r];
    let cur = x;
    while (dsu[cur] !== r) {
      const nxt = dsu[cur];
      dsu[cur] = r;
      cur = nxt;
    }
    return r;
  };

  const chosen: CandidateEdge[] = [];
  const leftover: CandidateEdge[] = [];
  const adj = new Map<number, number[]>();
  const addAdj = (u: number, v: number) => {
    let lu = adj.get(u);
    if (!lu) { lu = []; adj.set(u, lu); }
    lu.push(v);
    let lv = adj.get(v);
    if (!lv) { lv = []; adj.set(v, lv); }
    lv.push(u);
  };
  const hasShortPath = (start: number, goal: number): boolean => {
    const n1 = adj.get(start);
    if (!n1) return false;
    for (const u of n1) {
      if (u === goal) return true;
      const n2 = adj.get(u);
      if (!n2) continue;
      for (const v of n2) {
        if (v === goal) return true;
      }
    }
    return false;
  };

  // 1) Add historical trunk highway segments first
  historicalEdges.sort((a, b) => a.weight - b.weight);
  for (const c of historicalEdges) {
    const ra = find(c.lo);
    const rb = find(c.hi);
    if (ra !== rb) {
      dsu[ra] = rb;
      chosen.push(c);
      addAdj(c.lo, c.hi);
    } else if (!hasShortPath(c.lo, c.hi)) {
      chosen.push(c);
      addAdj(c.lo, c.hi);
    }
  }

  // 2) Finish Kruskal MST across all remaining graph edges
  const nonHist = candidates.filter((c) => !c.isHistoricalTrunk);
  nonHist.sort((a, b) => a.weight - b.weight);
  for (const c of nonHist) {
    const ra = find(c.lo);
    const rb = find(c.hi);
    if (ra !== rb) {
      dsu[ra] = rb;
      chosen.push(c);
      addAdj(c.lo, c.hi);
    } else {
      leftover.push(c);
    }
  }

  // 3) Add up to 34 regional trade loops where hop distance >= 3 (zero tight triangles)
  leftover.sort((a, b) => b.hubScore - a.hubScore || a.weight - b.weight);
  let extraLoops = 0;
  for (const c of leftover) {
    if (extraLoops >= 34) break;
    if (c.hubScore < 0.58) break;
    if (c.barrierHits >= 3) continue;
    if (hasShortPath(c.lo, c.hi)) continue;
    chosen.push(c);
    addAdj(c.lo, c.hi);
    extraLoops++;
  }

  // Route ALL historical trunk corridors FIRST, then high-hub corridors -> clean Y-junction merging!
  chosen.sort(
    (a, b) =>
      Number(b.isHistoricalTrunk) - Number(a.isHistoricalTrunk) ||
      b.hubScore - a.hubScore ||
      a.weight - b.weight,
  );

  // ---- 3. Civil-Engineering 16-Connected A* Search ----
  const gScore = new Float32Array(nCells);
  const cameFrom = new Int32Array(nCells);
  const visitedStamp = new Uint32Array(nCells);
  const closedStamp = new Uint32Array(nCells);
  let curStamp = 0;

  let heapNodes = new Int32Array(32768);
  let heapF = new Float32Array(32768);
  let heapSize = 0;

  const heapPush = (node: number, f: number) => {
    if (heapSize >= heapNodes.length) {
      const nextCap = heapNodes.length * 2;
      const nn = new Int32Array(nextCap);
      const nf = new Float32Array(nextCap);
      nn.set(heapNodes);
      nf.set(heapF);
      heapNodes = nn;
      heapF = nf;
    }
    let idx = heapSize++;
    heapNodes[idx] = node;
    heapF[idx] = f;
    while (idx > 0) {
      const parent = (idx - 1) >> 1;
      if (heapF[parent] <= f) break;
      heapNodes[idx] = heapNodes[parent];
      heapF[idx] = heapF[parent];
      heapNodes[parent] = node;
      heapF[parent] = f;
      idx = parent;
    }
  };

  const heapPop = (): number => {
    const top = heapNodes[0];
    heapSize--;
    if (heapSize > 0) {
      const lastNode = heapNodes[heapSize];
      const lastF = heapF[heapSize];
      let idx = 0;
      const half = heapSize >> 1;
      while (idx < half) {
        let child = (idx << 1) + 1;
        const right = child + 1;
        if (right < heapSize && heapF[right] < heapF[child]) child = right;
        if (lastF <= heapF[child]) break;
        heapNodes[idx] = heapNodes[child];
        heapF[idx] = heapF[child];
        idx = child;
      }
      heapNodes[idx] = lastNode;
      heapF[idx] = lastF;
    }
    return top;
  };

  const DIRS16: ReadonlyArray<readonly [number, number]> = [
    [1, 0], [-1, 0], [0, 1], [0, -1],
    [1, 1], [1, -1], [-1, 1], [-1, -1],
    [2, 1], [2, -1], [-2, 1], [-2, -1],
    [1, 2], [-1, 2], [1, -2], [-1, -2],
  ];

  // Admissible heuristic floor accounting for trunk reuse discount (0.45 * minLandCost ~0.35)
  const HEUR_MIN_COST = 0.34;

  // Checks if the recent ancestor chain already crossed `polyId` within the last `maxSteps` steps
  const recentlyCrossedSameRiver = (u: number, polyId: number, maxSteps = 26): boolean => {
    if (polyId < 0) return false;
    let cur = u;
    let exitedRiver = false;
    for (let s = 0; s < maxSteps && cur >= 0; s++) {
      const rp = riverPolyId[cur];
      if (rp !== polyId) {
        exitedRiver = true;
      } else if (exitedRiver) {
        return true;
      }
      cur = cameFrom[cur];
    }
    return false;
  };

  function routeAStar(
    anchorA: ResolvedAnchor,
    anchorB: ResolvedAnchor,
    stateIdA: number,
    stateIdB: number,
    padMult = 1.0,
    noBridgeDiscount = false,
    extraPolyPenaltyId = -1,
    allowOneCrossingOfDip = false,
  ): { pts: Array<[number, number]>; cells: number[] } | null {
    const sx = anchorA.gx;
    const sy = anchorA.gy;
    const tx = anchorB.gx;
    const ty = anchorB.gy;
    const startIdx = sy * GW + sx;
    const goalIdx = ty * GW + tx;
    if (startIdx === goalIdx) {
      return { pts: [[anchorA.lon, anchorA.lat], [anchorB.lon, anchorB.lat]], cells: [startIdx] };
    }

    const spanX = Math.round(Math.max(46, Math.abs(tx - sx) + 48) * padMult);
    const spanY = Math.round(Math.max(38, Math.abs(ty - sy) + 40) * padMult);
    const minX = Math.max(0, Math.min(sx, tx) - spanX);
    const maxX = Math.min(GW - 1, Math.max(sx, tx) + spanX);
    const minY = Math.max(0, Math.min(sy, ty) - spanY);
    const maxY = Math.min(GH - 1, Math.max(sy, ty) + spanY);

    curStamp++;
    heapSize = 0;

    visitedStamp[startIdx] = curStamp;
    gScore[startIdx] = 0;
    cameFrom[startIdx] = -1;
    const avgDxKm = 0.5 * (rowDxKm[sy] + rowDxKm[ty]);
    const h0 = Math.hypot((tx - sx) * avgDxKm, (ty - sy) * dLatKm) * HEUR_MIN_COST;
    heapPush(startIdx, h0);

    let found = false;
    while (heapSize > 0) {
      const u = heapPop();
      if (closedStamp[u] === curStamp) continue;
      if (u === goalIdx) {
        found = true;
        break;
      }
      closedStamp[u] = curStamp;

      const uy = Math.floor(u / GW);
      const ux = u - uy * GW;
      const gU = gScore[u];
      const cU = cellCost[u];
      const eU = cellElev[u];
      const dxKm = rowDxKm[uy];
      const uRiver = riverTier[u];
      const uLon = cellLonToDeg(ux);
      const uLat = cellLatToDeg(uy);

      const prev = cameFrom[u];
      let hasPrev = false;
      let prevTx = 0;
      let prevTy = 0;
      if (prev >= 0) {
        const py = Math.floor(prev / GW);
        const px = prev - py * GW;
        const pdx = (ux - px) * dxKm;
        const pdy = (uy - py) * dLatKm;
        const plen = Math.hypot(pdx, pdy);
        if (plen > 1e-6) {
          hasPrev = true;
          prevTx = pdx / plen;
          prevTy = pdy / plen;
        }
      }

      for (let d = 0; d < 16; d++) {
        const dgx = DIRS16[d][0];
        const dgy = DIRS16[d][1];
        const vx = ux + dgx;
        const vy = uy + dgy;
        if (vx < minX || vx > maxX || vy < minY || vy > maxY) continue;
        const v = vy * GW + vx;
        if (closedStamp[v] === curStamp) continue;

        if (cellWater[v] || cellImpassable[v]) continue;

        const absDx = dgx < 0 ? -dgx : dgx;
        const absDy = dgy < 0 ? -dgy : dgy;
        const vLon = cellLonToDeg(vx);
        const vLat = cellLatToDeg(vy);

        let cornerCrossRiverCell = -1;
        if (absDx === 1 && absDy === 1) {
          const c1 = uy * GW + vx;
          const c2 = vy * GW + ux;
          if ((cellWater[c1] && cellWater[c2]) || (cellImpassable[c1] && cellImpassable[c2])) continue;
          if (segmentTouchesBlocked(etm, uLon, uLat, vLon, vLat, 3)) continue;
          if (uRiver === 0 && riverTier[v] === 0 && riverTier[c1] > 0 && riverTier[c2] > 0) {
            cornerCrossRiverCell = riverTier[c1] >= riverTier[c2] ? c1 : c2;
          }
        } else if (absDx === 2 || absDy === 2) {
          const mx = ux + (dgx > 0 ? 1 : -1);
          const my = uy + (dgy > 0 ? 1 : -1);
          const c1 = absDx === 2 ? uy * GW + mx : my * GW + ux;
          const c2 = absDx === 2 ? vy * GW + mx : my * GW + vx;
          if (cellWater[c1] || cellWater[c2] || cellImpassable[c1] || cellImpassable[c2]) continue;
          if (riverTier[c1] > 0 || riverTier[c2] > 0) continue;
          if (segmentTouchesBlocked(etm, uLon, uLat, vLon, vLat, 4)) continue;
        } else {
          if (isCoordBlocked(etm, 0.5 * (uLon + vLon), 0.5 * (uLat + vLat))) continue;
        }

        const stepDxKm = dgx * 0.5 * (dxKm + rowDxKm[vy]);
        const stepDyKm = dgy * dLatKm;
        const stepKm = Math.hypot(stepDxKm, stepDyKm);
        const stepTx = stepDxKm / stepKm;
        const stepTy = stepDyKm / stepKm;

        // Directional civil-engineering grade S(u,v)^2
        const dElev = cellElev[v] - eU;
        const dirGrade = dElev / Math.max(2.0, stepKm * 0.045);
        let baseEdgeCost = 0.5 * (cU + cellCost[v]) + DIR_SLOPE_SQ_WEIGHT * dirGrade * dirGrade;

        // Curvature / turn-angle penalty: w_k * (1 - t_uv . t_prev)^2
        if (hasPrev) {
          const dot = clamp(stepTx * prevTx + stepTy * prevTy, -1, 1);
          const oneMinusDot = 1.0 - dot;
          baseEdgeCost += CURVATURE_WEIGHT * oneMinusDot * oneMinusDot;
        }

        // 2-Cell Riverbank Setback Exclusion Penalty (keeps Loire/Rhine/Danube valley roads cleanly on ONE dry bank!)
        const vRiver = riverTier[v];
        if (vRiver === 0 && bankDist[v] <= 2) {
          const align = Math.abs(stepTx * bankTanX[v] + stepTy * bankTanY[v]);
          const isT3 = bankTier[v] >= 3;
          if (bankDist[v] === 1) {
            // Immediate bank cell: penalize grazing; drops to near 0 when crossing cleanly perpendicular!
            if (align > 0.35) {
              const parT = (align - 0.35) / 0.65;
              baseEdgeCost +=
                (isT3 ? BANK_DIST1_BASE_T3 : BANK_DIST1_BASE_T2) +
                (isT3 ? BANK_DIST1_PAR_T3 : BANK_DIST1_PAR_T2) * parT * parT;
            }
          } else {
            // 2-cell terrace setback when running parallel along major river valley
            if (align > 0.55) {
              const parT = (align - 0.55) / 0.45;
              baseEdgeCost += (isT3 ? BANK_DIST2_PAR_T3 : BANK_DIST2_PAR_T2) * parT * parT;
            }
          }
        }

        // Trunk highway reuse discount (~0.45x on already-routed arterial cells -> clean Y-junctions)
        if (roadUsage[v] > 0) {
          baseEdgeCost *= TRUNK_REUSE_FACTOR;
        }

        let stepCost = stepKm * baseEdgeCost;

        // Avoid slicing through non-endpoint intermediate cities' walls & central districts
        const coreCity = cellCityCore[v];
        if (coreCity >= 0 && coreCity !== stateIdA && coreCity !== stateIdB) {
          stepCost += CITY_CORE_AVOID_PENALTY;
        } else {
          const haloCity = cellCityHalo[v];
          if (haloCity >= 0 && haloCity !== stateIdA && haloCity !== stateIdB) {
            stepCost += CITY_HALO_AVOID_PENALTY;
          }
        }

        // River crossing, shallow-graze ban, double-dip guard & channel-wading prohibition
        if (vRiver > 0 || cornerCrossRiverCell >= 0) {
          const rIdx = vRiver > 0 ? v : cornerCrossRiverCell;
          const rt = riverTier[rIdx];
          if (uRiver > 0 && vRiver > 0) {
            // Wading along river channel (river -> river): massive penalty forces immediate perpendicular exit!
            const wadeP = rt >= 2 ? RIVER_WADE_PENALTY_T23 : RIVER_WADE_PENALTY_T1;
            const align = Math.abs(stepTx * riverTanX[rIdx] + stepTy * riverTanY[rIdx]);
            stepCost += stepKm * wadeP * (0.55 + 1.8 * align * align);
          } else {
            const pBase =
              rt >= 3 ? RIVER_CROSS_BASE_T3 : rt === 2 ? RIVER_CROSS_BASE_T2 : RIVER_CROSS_BASE_T1;
            const dotRiver = Math.abs(stepTx * riverTanX[rIdx] + stepTy * riverTanY[rIdx]);
            const obliqueMult = 1.0 + RIVER_OBLIQUE_WEIGHT * dotRiver * dotRiver;
            const wNorm = Math.max(0.45, riverWidth[rIdx]);
            const chokeMult = Math.pow(wNorm, 1.5);
            const bridgeDiscount = !noBridgeDiscount && roadUsage[rIdx] > 0 ? BRIDGE_REUSE_FACTOR : 1.0;
            stepCost += pBase * obliqueMult * chokeMult * bridgeDiscount;
            if (extraPolyPenaltyId >= 0) {
              const hitsDip =
                riverPolyId[rIdx] === extraPolyPenaltyId ||
                riverSegIndex
                  .querySegment(uLon, uLat, vLon, vLat)
                  .some((h) => h.polyIdx === extraPolyPenaltyId);
              if (hitsDip && u !== startIdx && v !== goalIdx) {
                if (!allowOneCrossingOfDip || recentlyCrossedSameRiver(u, extraPolyPenaltyId, 400)) {
                  continue;
                }
              }
            }

            // Strongly ban shallow/parallel crossings (< ~50 deg) on Tier 2/3 rivers
            if (rt >= 2 && dotRiver > 0.64) {
              const shallowExcess = (dotRiver - 0.64) / 0.36;
              stepCost += RIVER_SHALLOW_WALL * (0.4 + shallowExcess * shallowExcess);
            }
            // Strongly ban dipping back and forth across the SAME river within ~130 km (never discounted!)
            if (rt >= 2 && recentlyCrossedSameRiver(u, riverPolyId[rIdx], 26)) {
              stepCost += RIVER_DOUBLE_DIP_WALL;
            }
          }
        }

        const candG = gU + stepCost;
        if (visitedStamp[v] !== curStamp || candG < gScore[v]) {
          visitedStamp[v] = curStamp;
          gScore[v] = candG;
          cameFrom[v] = u;
          const h =
            Math.hypot((tx - vx) * rowDxKm[vy], (ty - vy) * dLatKm) * HEUR_MIN_COST;
          heapPush(v, candG + h);
        }
      }
    }

    if (!found) return null;

    const cells: number[] = [];
    let cur = goalIdx;
    while (cur >= 0) {
      cells.push(cur);
      cur = cameFrom[cur];
    }
    cells.reverse();

    const pts: Array<[number, number]> = [];
    const sLon = cellLonToDeg(sx);
    const sLat = cellLatToDeg(sy);
    const gLon = cellLonToDeg(tx);
    const gLat = cellLatToDeg(ty);

    const c1y = Math.floor(cells[1] / GW);
    const c1x = cells[1] - c1y * GW;
    const c1Lon = cellLonToDeg(c1x);
    const c1Lat = cellLatToDeg(c1y);
    if (
      !segmentTouchesBlocked(etm, anchorA.lon, anchorA.lat, c1Lon, c1Lat, 8) &&
      riverSegIndex.querySegment(anchorA.lon, anchorA.lat, c1Lon, c1Lat).every(
        (h) => h.absDot <= MAX_SAFE_CROSS_ABSDOT,
      )
    ) {
      pts.push([anchorA.lon, anchorA.lat]);
    } else {
      pts.push([sLon, sLat]);
    }

    for (let i = 1; i < cells.length - 1; i++) {
      const idx = cells[i];
      const gy = Math.floor(idx / GW);
      const gx = idx - gy * GW;
      pts.push([cellLonToDeg(gx), cellLatToDeg(gy)]);
    }

    const cn2 = cells[cells.length - 2];
    const c2y = Math.floor(cn2 / GW);
    const c2x = cn2 - c2y * GW;
    const c2Lon = cellLonToDeg(c2x);
    const c2Lat = cellLatToDeg(c2y);
    if (
      !segmentTouchesBlocked(etm, c2Lon, c2Lat, anchorB.lon, anchorB.lat, 8) &&
      riverSegIndex.querySegment(c2Lon, c2Lat, anchorB.lon, anchorB.lat).every(
        (h) => h.absDot <= MAX_SAFE_CROSS_ABSDOT,
      )
    ) {
      pts.push([anchorB.lon, anchorB.lat]);
    } else {
      pts.push([gLon, gLat]);
    }
    return { pts, cells };
  }

  // ---- 4. Route All Curated Corridors + Strict Connectivity Repair Pass ----
  const isRiverCoord = (lon: number, lat: number): boolean => {
    const gx = lonToGx(lon);
    const gy = latToGy(lat);
    return riverTier[gy * GW + gx] >= 2;
  };

  const corridors: RoadCorridorJson[] = [];
  const routedPairSet = new Set<number>();
  let totalRatio = 0;
  let waterCrossingCorridors = 0;
  let totalWaterVertices = 0;
  let skippedWallOrSea = 0;
  let totalCellSteps = 0;
  let trunkReusedSteps = 0;
  let historicalTrunksRouted = 0;

  /** Detects if a polyline dips across the same Tier 2/3 river polyline twice within 90 km. */
  const findDoubleDipPoly = (pts: ReadonlyArray<readonly [number, number]>): number => {
    const perPoly = new Map<number, Array<[number, number]>>();
    for (let i = 0; i < pts.length - 1; i++) {
      const hits = riverSegIndex.querySegment(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
      for (const h of hits) {
        if (h.tier < 2) continue;
        let list = perPoly.get(h.polyIdx);
        if (!list) {
          list = [];
          perPoly.set(h.polyIdx, list);
        }
        list.push([h.lon, h.lat]);
      }
    }
    for (const [pi, list] of perPoly) {
      if (list.length >= 2) {
        for (let a = 0; a < list.length - 1; a++) {
          const sep = haversineKm(list[a][0], list[a][1], list[a + 1][0], list[a + 1][1]);
          if (sep >= 2.0 && sep <= 90.0) return pi;
        }
      }
    }
    return -1;
  };

  const routeClean = (
    anchorA: ResolvedAnchor,
    anchorB: ResolvedAnchor,
    stateIdA: number,
    stateIdB: number,
    padMult = 1.2,
  ): { pts: Array<[number, number]>; cells: number[] } | null => {
    let routed = routeAStar(anchorA, anchorB, stateIdA, stateIdB, padMult);
    if (!routed) return null;
    const dipPoly = findDoubleDipPoly(routed.pts);
    if (dipPoly >= 0) {
      // Retry 1: stay strictly on ONE dry bank of `dipPoly` (0 crossings)
      const retry0 = routeAStar(anchorA, anchorB, stateIdA, stateIdB, Math.max(padMult, 3.0), true, dipPoly, false);
      if (retry0 && findDoubleDipPoly(retry0.pts) < 0) {
        routed = retry0;
      } else {
        // Retry 2: allow at most 1 clean crossing of `dipPoly` (forbid 2nd crossing)
        const retry1 = routeAStar(anchorA, anchorB, stateIdA, stateIdB, Math.max(padMult, 3.0), true, dipPoly, true);
        if (retry1 && findDoubleDipPoly(retry1.pts) < 0) {
          routed = retry1;
        }
      }
    }
    return routed;
  };

  const commitCorridor = (c: CandidateEdge, routed: { pts: Array<[number, number]>; cells: number[] }) => {
    if (c.isHistoricalTrunk) historicalTrunksRouted++;
    for (let i = 1; i < routed.cells.length - 1; i++) {
      const idx = routed.cells[i];
      totalCellSteps++;
      if (roadUsage[idx] > 0) trunkReusedSteps++;
    }
    for (const idx of routed.cells) {
      if (roadUsage[idx] < 65535) roadUsage[idx]++;
    }

    const touchesOtherCityCore = (ax: number, ay: number, bx: number, by: number): boolean => {
      for (let s = 1; s <= 5; s++) {
        const f = s / 6;
        const gx = lonToGx(ax + (bx - ax) * f);
        const gy = latToGy(ay + (by - ay) * f);
        const cid = cellCityCore[gy * GW + gx];
        if (cid >= 0 && cid !== c.lo && cid !== c.hi) return true;
      }
      return false;
    };

    const smoothed = chaikinSmoothSafe(routed.pts, etm, isRiverCoord, riverSegIndex, 2);
    const simplified = douglasPeuckerSafe(smoothed, 0.013, etm, isRiverCoord, riverSegIndex, touchesOtherCityCore);
    const filleted = smoothAcuteKinks(simplified, etm, riverSegIndex);

    const hasBlockedSeg = (arr: ReadonlyArray<readonly [number, number]>): boolean => {
      for (let i = 0; i < arr.length; i++) {
        if (isCoordBlocked(etm, arr[i][0], arr[i][1])) return true;
      }
      for (let i = 0; i < arr.length - 1; i++) {
        if (segmentTouchesBlocked(etm, arr[i][0], arr[i][1], arr[i + 1][0], arr[i + 1][1], 10)) {
          return true;
        }
      }
      return false;
    };

    const bestPolyline =
      !hasBlockedSeg(filleted) && findDoubleDipPoly(filleted) < 0
        ? filleted
        : !hasBlockedSeg(simplified) && findDoubleDipPoly(simplified) < 0
          ? simplified
          : routed.pts;

    const rounded: Array<[number, number]> = bestPolyline.map(([lon, lat]) => {
      const rLon = Number(lon.toFixed(3));
      const rLat = Number(lat.toFixed(3));
      if (!isCoordBlocked(etm, rLon, rLat)) return [rLon, rLat];
      return [Number(lon.toFixed(4)), Number(lat.toFixed(4))];
    });

    const safePts: Array<[number, number]> = [rounded[0]];
    for (let i = 1; i < rounded.length; i++) {
      const prev = safePts[safePts.length - 1];
      const cur = rounded[i];
      if (segmentTouchesBlocked(etm, prev[0], prev[1], cur[0], cur[1], 10)) {
        const fPrev: [number, number] = [
          Number(bestPolyline[i - 1][0].toFixed(4)),
          Number(bestPolyline[i - 1][1].toFixed(4)),
        ];
        const fCur: [number, number] = [
          Number(bestPolyline[i][0].toFixed(4)),
          Number(bestPolyline[i][1].toFixed(4)),
        ];
        safePts[safePts.length - 1] = fPrev;
        safePts.push(fCur);
      } else {
        safePts.push(cur);
      }
    }

    let waterPts = 0;
    for (let i = 1; i < safePts.length - 1; i++) {
      if (isEtmWaterAt(etm, safePts[i][0], safePts[i][1])) waterPts++;
    }
    for (let i = 0; i < safePts.length - 1; i++) {
      if (segmentTouchesWater(etm, safePts[i][0], safePts[i][1], safePts[i + 1][0], safePts[i + 1][1], 6)) {
        waterPts++;
      }
    }
    if (waterPts > 0) waterCrossingCorridors++;
    totalWaterVertices += waterPts;

    const lengthKm = Math.max(10, Math.round(polylineLengthKm(safePts)));
    const directKm = Math.max(1, haversineKm(c.anchorA.lon, c.anchorA.lat, c.anchorB.lon, c.anchorB.lat));
    totalRatio += lengthKm / directKm;

    routedPairSet.add((c.lo << 12) | c.hi);
    corridors.push({
      from: c.lo,
      to: c.hi,
      lengthKm,
      points: safePts,
    });
  };

  for (const c of chosen) {
    const routed = routeClean(c.anchorA, c.anchorB, c.lo, c.hi, c.isHistoricalTrunk ? 1.8 : 1.2);
    if (!routed) {
      skippedWallOrSea++;
      continue;
    }
    const directKm = Math.max(1, haversineKm(c.anchorA.lon, c.anchorA.lat, c.anchorB.lon, c.anchorB.lat));
    const pathKm = polylineLengthKm(routed.pts);
    if ((directKm > 55 && pathKm / directKm > MAX_CORRIDOR_DETOUR) || findDoubleDipPoly(routed.pts) >= 0) {
      skippedWallOrSea++;
      continue;
    }
    commitCorridor(c, routed);
  }

  // ---- 4b. Connectivity Repair Pass (ensure 100% of grid-reachable land states stay connected!) ----
  const roadDsu = new Int32Array(maxStateId + 1);
  for (let i = 0; i <= maxStateId; i++) roadDsu[i] = i;
  const findRoad = (x: number): number => {
    let r = x;
    while (roadDsu[r] !== r) r = roadDsu[r];
    let cur = x;
    while (roadDsu[cur] !== r) {
      const nxt = roadDsu[cur];
      roadDsu[cur] = r;
      cur = nxt;
    }
    return r;
  };
  for (const cor of corridors) {
    const ra = findRoad(cor.from);
    const rb = findRoad(cor.to);
    if (ra !== rb) roadDsu[ra] = rb;
  }

  let repairedEdges = 0;
  const repairCandidates = [...candidates].sort((a, b) => a.weight - b.weight);
  for (let allowDip = 0; allowDip <= 1; allowDip++) {
    for (const c of repairCandidates) {
      const key = (c.lo << 12) | c.hi;
      if (routedPairSet.has(key)) continue;
      const gA = gridComp[c.anchorA.gy * GW + c.anchorA.gx];
      const gB = gridComp[c.anchorB.gy * GW + c.anchorB.gx];
      if (gA !== gB) continue;
      if (findRoad(c.lo) === findRoad(c.hi)) continue;
      const routed = routeClean(c.anchorA, c.anchorB, c.lo, c.hi, allowDip ? 3.2 : 2.2);
      if (!routed) continue;
      if (!allowDip && findDoubleDipPoly(routed.pts) >= 0) continue;
      if (allowDip && findDoubleDipPoly(routed.pts) >= 0) continue;
      const directKm = Math.max(1, haversineKm(c.anchorA.lon, c.anchorA.lat, c.anchorB.lon, c.anchorB.lat));
      const pathKm = polylineLengthKm(routed.pts);
      if (directKm > 60 && pathKm / directKm > 3.2) continue;
      commitCorridor(c, routed);
      roadDsu[findRoad(c.lo)] = findRoad(c.hi);
      repairedEdges++;
    }
  }

  const statesByTerrainComp = new Map<number, number[]>();
  for (const [sid, anc] of stateAnchor) {
    const gc = gridComp[anc.gy * GW + anc.gx];
    let list = statesByTerrainComp.get(gc);
    if (!list) { list = []; statesByTerrainComp.set(gc, list); }
    list.push(sid);
  }

  for (const [, sids] of statesByTerrainComp) {
    if (sids.length <= 1) continue;
    const triedPairs = new Set<number>();
    let progress = true;
    while (progress) {
      progress = false;
      const compCounts = new Map<number, number>();
      let mainRoot = findRoad(sids[0]);
      let mainCount = 0;
      for (const sid of sids) {
        const r = findRoad(sid);
        const cnt = (compCounts.get(r) ?? 0) + 1;
        compCounts.set(r, cnt);
        if (cnt > mainCount) {
          mainCount = cnt;
          mainRoot = r;
        }
      }
      if (compCounts.size <= 1) break;

      const bridgePairs: Array<[number, number, number]> = [];
      for (const b of sids) {
        if (findRoad(b) === mainRoot) continue;
        const ancB = stateAnchor.get(b)!;
        let bestA = -1;
        let bestScore = Infinity;
        for (const a of sids) {
          if (findRoad(a) !== mainRoot) continue;
          const lo = a < b ? a : b;
          const hi = a < b ? b : a;
          if (triedPairs.has((lo << 12) | hi)) continue;
          const ancA = stateAnchor.get(a)!;
          const bar = countDirectBarriers(ancA, ancB);
          const score = haversineKm(ancA.lon, ancA.lat, ancB.lon, ancB.lat) * (1.0 + bar * 0.65);
          if (score < bestScore) {
            bestScore = score;
            bestA = a;
          }
        }
        if (bestA >= 0) {
          const lo = bestA < b ? bestA : b;
          const hi = bestA < b ? b : bestA;
          bridgePairs.push([lo, hi, bestScore]);
        }
      }
      bridgePairs.sort((x, y) => x[2] - y[2]);
      for (const [lo, hi, score] of bridgePairs) {
        const pk = (lo << 12) | hi;
        if (triedPairs.has(pk)) continue;
        triedPairs.add(pk);
        const ancA = stateAnchor.get(lo)!;
        const ancB = stateAnchor.get(hi)!;
        const routed = routeClean(ancA, ancB, lo, hi, 4.0);
        if (routed && findDoubleDipPoly(routed.pts) < 0) {
          commitCorridor(
            {
              lo,
              hi,
              anchorA: ancA,
              anchorB: ancB,
              weight: score,
              hubScore: 0.5,
              barrierHits: 0,
              isHistoricalTrunk: false,
            },
            routed,
          );
          roadDsu[findRoad(lo)] = findRoad(hi);
          repairedEdges++;
          progress = true;
          break;
        }
      }
    }
  }

  corridors.sort((a, b) => a.from - b.from || a.to - b.to);

  const payload: EuropeRoadsData = { version: 1, corridors };
  const outPath = path.join(MAPS_DIR, 'europe-roads.json');
  fs.writeFileSync(outPath, JSON.stringify(payload));

  // ---- 5. Civil-Engineering Geometric & Hydrological Audit Report ----
  const outBytes = fs.statSync(outPath).size;
  const mapFiles = fs.readdirSync(MAPS_DIR).filter((f) => !f.startsWith('.'));
  let totalMapsBytes = 0;
  for (const f of mapFiles) totalMapsBytes += fs.statSync(path.join(MAPS_DIR, f)).size;

  let maxPeakElev = 0;
  let impassableTraversals = 0;
  let totalCrossAll = 0;
  let totalCrossT23 = 0;
  let obliqueCrossT23 = 0;
  let shallowGrazeLt35 = 0;
  let doubleDipCorridors = 0;
  let sumAbsDotT23 = 0;
  const uniqueBridges: Array<[number, number]> = [];
  const COS_35 = Math.cos(35 * DEG2RAD); // ~0.8192

  for (const cor of corridors) {
    const pts = cor.points;
    const perPolyHits = new Map<number, Array<[number, number]>>();
    for (let i = 0; i < pts.length; i++) {
      const e = sampleEtmPixel(etm, pts[i][0], pts[i][1]).elevNorm;
      if (e > maxPeakElev) maxPeakElev = e;
      if (e >= IMPASSABLE_ELEV_THRESHOLD) impassableTraversals++;
    }
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, ay] = pts[i];
      const [bx, by] = pts[i + 1];
      for (let s = 1; s <= 6; s++) {
        const f = s / 7;
        const e = sampleEtmPixel(etm, ax + (bx - ax) * f, ay + (by - ay) * f).elevNorm;
        if (e > maxPeakElev) maxPeakElev = e;
        if (e >= IMPASSABLE_ELEV_THRESHOLD) impassableTraversals++;
      }
      const minX = Math.min(ax, bx);
      const maxX = Math.max(ax, bx);
      const minY = Math.min(ay, by);
      const maxY = Math.max(ay, by);
      for (let pi = 0; pi < riverPolys.length; pi++) {
        const rv = riverPolys[pi];
        const rpts = rv.points;
        for (let j = 0; j < rpts.length - 1; j++) {
          const [cx, cy] = rpts[j];
          const [dx, dy] = rpts[j + 1];
          if (
            Math.max(cx, dx) < minX ||
            Math.min(cx, dx) > maxX ||
            Math.max(cy, dy) < minY ||
            Math.min(cy, dy) > maxY
          ) {
            continue;
          }
          const hit = segIntersectRiver(ax, ay, bx, by, cx, cy, dx, dy, rv.tier, pi);
          if (hit) {
            totalCrossAll++;
            if (hit.tier >= 2) {
              totalCrossT23++;
              sumAbsDotT23 += hit.absDot;
              if (hit.absDot > 0.5) obliqueCrossT23++;
              if (hit.absDot > COS_35) shallowGrazeLt35++;
              if (!uniqueBridges.some((b) => haversineKm(b[0], b[1], hit.lon, hit.lat) < 20)) {
                uniqueBridges.push([hit.lon, hit.lat]);
              }
              let list = perPolyHits.get(pi);
              if (!list) {
                list = [];
                perPolyHits.set(pi, list);
              }
              list.push([hit.lon, hit.lat]);
            }
          }
        }
      }
    }
    let hasDip = false;
    for (const [, list] of perPolyHits) {
      if (list.length >= 2) {
        for (let a = 0; a < list.length - 1; a++) {
          const sepKm = haversineKm(list[a][0], list[a][1], list[a + 1][0], list[a + 1][1]);
          // Distinct crossings of the exact same river polyline within 90 km (ignoring same-vertex micro-hits < 2 km)
          if (sepKm >= 2.0 && sepKm <= 90.0) {
            hasDip = true;
            break;
          }
        }
      }
      if (hasDip) break;
    }
    if (hasDip) doubleDipCorridors++;
  }

  let sharedTrunkCells = 0;
  let sharedBridgeCells = 0;
  let totalOccupiedCells = 0;
  for (let i = 0; i < nCells; i++) {
    if (roadUsage[i] > 0) {
      totalOccupiedCells++;
      if (roadUsage[i] >= 2) {
        sharedTrunkCells++;
        if (riverTier[i] >= 2) sharedBridgeCells++;
      }
    }
  }

  let fullyConnectedComponents = 0;
  let totalMultiStateTerrainComps = 0;
  let largestCompSize = 0;
  for (const [, sids] of statesByTerrainComp) {
    if (sids.length > largestCompSize) largestCompSize = sids.length;
    if (sids.length <= 1) continue;
    totalMultiStateTerrainComps++;
    const roots = new Set(sids.map((id) => findRoad(id)));
    if (roots.size === 1) fullyConnectedComponents++;
  }

  const avgDetour = corridors.length > 0 ? totalRatio / corridors.length : 1;
  const avgPts =
    corridors.reduce((s, c) => s + c.points.length, 0) / Math.max(1, corridors.length);
  const meanCrossAngleDeg =
    totalCrossT23 > 0 ? (Math.acos(clamp(sumAbsDotT23 / totalCrossT23, 0, 1)) * 180) / Math.PI : 90;

  console.log(`Built Historical Civil-Engineering A* Road Network (${Date.now() - t0} ms, grid ${GW}x${GH}):`);
  console.log(
    `  Corridors routed: ${corridors.length} (historicalTrunks=${historicalTrunksRouted}/${historicalEdges.length}, repaired=${repairedEdges}, skippedWallOrSea=${skippedWallOrSea}, peakOrSeaLocked=${peakOrSeaLockedStates.length} [${peakOrSeaLockedStates.join(', ')}])`,
  );
  console.log(
    `  Reachable connectivity: ${fullyConnectedComponents}/${totalMultiStateTerrainComps} multi-state land components 100% connected (mainland=${largestCompSize} states)`,
  );
  console.log(
    `  Mountain barrier (elev < ${IMPASSABLE_ELEV_THRESHOLD.toFixed(2)}): maxPeakElev=${maxPeakElev.toFixed(3)}, impassableTraversals=${impassableTraversals}`,
  );
  console.log(
    `  Rivers (${riverPolys.length} polylines, ${rasterizedRiverCells} cells): crossings=${totalCrossAll} total (${totalCrossT23} Tier2/3, ${uniqueBridges.length} unique bridge sites), oblique(|dot|>0.5)=${obliqueCrossT23}, shallow(<35deg)=${shallowGrazeLt35}, doubleDipCorridors=${doubleDipCorridors}, meanAngle=${meanCrossAngleDeg.toFixed(1)} deg`,
  );
  console.log(
    `  Trunk reuse (0.45x): ${sharedTrunkCells}/${totalOccupiedCells} cells shared (${((100 * sharedTrunkCells) / Math.max(1, totalOccupiedCells)).toFixed(1)}%), ${trunkReusedSteps}/${totalCellSteps} routed steps (${((100 * trunkReusedSteps) / Math.max(1, totalCellSteps)).toFixed(1)}%), sharedBridges=${sharedBridgeCells}`,
  );
  console.log(
    `  Avg winding detour ratio: ${avgDetour.toFixed(3)}x | Avg vertices/corridor: ${avgPts.toFixed(1)}`,
  );
  console.log(
    `  Water crossings: ${waterCrossingCorridors} corridors (${totalWaterVertices} interior water vertices)`,
  );
  console.log(
    `  europe-roads.json: ${(outBytes / 1024).toFixed(1)} KB (${outBytes} B) | Total public/maps/: ${(totalMapsBytes / (1024 * 1024)).toFixed(2)} MB`,
  );

  if (totalMapsBytes > 12 * 1024 * 1024) {
    throw new Error(`public/maps/ exceeds 12 MB budget (${totalMapsBytes} bytes)`);
  }
}

main();
