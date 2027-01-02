/**
 * Offline Global Map Pack Baker for Meridian 1667.
 *
 * Reads `node_modules/world-atlas/countries-10m.json` (real 10m Natural Earth coastlines!)
 * plus read-only `public/maps/europe-graph.json` and `public/maps/asia-graph.json` (for
 * cross-continent stitch edge resolution) and bakes ALL 5 new regional packs:
 *
 *   1. public/maps/africa-{globe-mesh.bin,graph.json,locations.json,roads.json}     (218 states)
 *   2. public/maps/namerica-{globe-mesh.bin,graph.json,locations.json,roads.json}   (183 states)
 *   3. public/maps/samerica-{globe-mesh.bin,graph.json,locations.json,roads.json}   (118 states)
 *   4. public/maps/oceania-{globe-mesh.bin,graph.json,locations.json,roads.json}    (79 states)
 *   5. public/maps/antarctica-{globe-mesh.bin,graph.json,locations.json,roads.json} (18 unclaimed polar states)
 *
 * Does NOT modify or overwrite `europe-*`, `asia-*`, `world-terrain.bin`, or `world-context-mesh.bin`.
 *
 * Run via: `npx tsx scripts/build-world-packs.ts`
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import * as topojsonClient from 'topojson-client';
import { presimplify, simplify } from 'topojson-simplify';
import { Delaunay } from 'd3-delaunay';
import earcut from 'earcut';
import polygonClipping from 'polygon-clipping';
import type {
  EdgeKind,
  GraphEdge,
  LocationNode,
  StateNode,
  StateResourceCaps,
  TerrainKind,
} from '../src/types/map.ts';
import {
  ANTARCTICA_UNCLAIMED_OWNER,
  WORLD_STATE_SEEDS_BY_PACK,
  type WorldStateSeed,
} from '../src/data/worldStateSeeds.ts';
import { WORLD_POLITIES } from '../src/data/worldPolities.ts';
import type { RegionPackId, StateNodeWithOwner, WorldStitchEdgeSpec } from '../src/map/worldMerge.ts';

const require = createRequire(import.meta.url);
const OUT_DIR = path.resolve('public/maps');

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const EARTH_R_KM = 6371;
const WORLD_COUNTRY_START_ID = 93; // 28 Europe + 65 Asia = 93

type Pt = [number, number];
type Ring = Pt[];
type Poly = Ring[];
type MultiPolygon = Poly[];
type WorkingPack = 'africa' | 'namerica' | 'samerica' | 'oceania' | 'antarctica';

interface IndexedPoly {
  poly: Poly;
  bbox: [number, number, number, number];
}

interface WorldRiverPath {
  id: string;
  coords: Array<[number, number]>;
}

interface RoadCorridor {
  from: number;
  to: number;
  lengthKm: number;
  tier: 1 | 2;
  points: Array<[number, number]>;
}

interface StitchDef {
  stateName: string;
  targetPack: RegionPackId;
  targetStateName: string;
  kind: EdgeKind;
  label: string;
}

// ── Math & Geometry Helpers ──
function align4(n: number): number {
  return (n + 3) & ~3;
}

function normalizeLon(lon: number): number {
  let x = lon;
  while (x > 180) x -= 360;
  while (x < -180) x += 360;
  return x;
}

/** Shifts Oceania longitudes into a continuous [60..420) band so ±180° never splits islands. */
function toPacificLon(lon: number): number {
  return lon < 60 ? lon + 360 : lon;
}

/** South Polar Stereographic projection: maps South Pole (lat=-90) cleanly to (0, 0). */
function toSouthStereo(lonDeg: number, latDeg: number): Pt {
  const clampedLat = Math.max(-89.9999, Math.min(89.0, latDeg));
  const r = 2 * Math.tan((90 + clampedLat) * DEG2RAD * 0.5);
  const lr = lonDeg * DEG2RAD;
  return [r * Math.sin(lr), r * Math.cos(lr)];
}

function fromSouthStereo(x: number, y: number): Pt {
  const r = Math.hypot(x, y);
  const lat = 2 * Math.atan(r * 0.5) * RAD2DEG - 90;
  const lon = r < 1e-12 ? 0 : Math.atan2(x, y) * RAD2DEG;
  return [normalizeLon(lon), Math.max(-90, Math.min(90, lat))];
}

function lonLatToUnit3D(lonDeg: number, latDeg: number): [number, number, number] {
  const lr = lonDeg * DEG2RAD;
  const ar = latDeg * DEG2RAD;
  const cl = Math.cos(ar);
  return [cl * Math.cos(lr), cl * Math.sin(lr), Math.sin(ar)];
}

function haversineKm(lon1: number, lat1: number, lon2: number, lat2: number): number {
  const dLat = (lat2 - lat1) * DEG2RAD;
  const dLon = (lon2 - lon1) * DEG2RAD;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * DEG2RAD) * Math.cos(lat2 * DEG2RAD) * Math.sin(dLon / 2) ** 2;
  return EARTH_R_KM * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
}

function ringAreaSigned(ring: Ring): number {
  let s = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    s += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
  }
  return s * 0.5;
}

function polyBbox(ring: Ring): [number, number, number, number] {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (let i = 0; i < ring.length; i++) {
    const x = ring[i][0];
    const y = ring[i][1];
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  return [x0, y0, x1, y1];
}

function pointInRing(x: number, y: number, ring: Ring): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-15) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function pointInPoly(x: number, y: number, poly: Poly): boolean {
  if (!poly.length || !pointInRing(x, y, poly[0])) return false;
  for (let h = 1; h < poly.length; h++) {
    if (pointInRing(x, y, poly[h])) return false;
  }
  return true;
}

function isPointOnLand(x: number, y: number, indexed: readonly IndexedPoly[]): boolean {
  for (let i = 0; i < indexed.length; i++) {
    const bb = indexed[i].bbox;
    if (x < bb[0] || x > bb[2] || y < bb[1] || y > bb[3]) continue;
    if (pointInPoly(x, y, indexed[i].poly)) return true;
  }
  return false;
}

function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy;
  if (l2 < 1e-14) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function closeRing(ring: Ring): Ring {
  if (ring.length < 3) return ring;
  const f = ring[0];
  const l = ring[ring.length - 1];
  if (f[0] === l[0] && f[1] === l[1]) return ring;
  return [...ring, [f[0], f[1]]];
}

function dedupeRing(ring: Ring): Ring {
  if (ring.length < 2) return ring;
  const out: Ring = [ring[0]];
  for (let i = 1; i < ring.length; i++) {
    const p = ring[i];
    const prev = out[out.length - 1];
    if (Math.abs(p[0] - prev[0]) > 1e-9 || Math.abs(p[1] - prev[1]) > 1e-9) {
      out.push(p);
    }
  }
  return closeRing(out);
}

/** Iterative Ramer-Douglas-Peucker simplification for closed rings in uniform metric space (e.g. stereographic). */
function simplifyClosedRingRDP(ring: Ring, epsilon: number): Ring {
  const isClosed =
    ring.length > 1 &&
    ring[0][0] === ring[ring.length - 1][0] &&
    ring[0][1] === ring[ring.length - 1][1];
  const pts = isClosed ? ring.slice(0, -1) : ring.slice();
  if (pts.length <= 6) return closeRing(pts);

  // Split closed ring at point farthest from index 0
  let farIdx = 1;
  let farD = -1;
  for (let i = 1; i < pts.length; i++) {
    const d = (pts[i][0] - pts[0][0]) ** 2 + (pts[i][1] - pts[0][1]) ** 2;
    if (d > farD) {
      farD = d;
      farIdx = i;
    }
  }

  const keep = new Uint8Array(pts.length);
  keep[0] = 1;
  keep[farIdx] = 1;

  const simplifyChain = (indices: number[]) => {
    const stack: Array<[number, number]> = [[0, indices.length - 1]];
    while (stack.length > 0) {
      const [s, e] = stack.pop()!;
      if (e - s <= 1) continue;
      const ax = pts[indices[s]][0];
      const ay = pts[indices[s]][1];
      const bx = pts[indices[e]][0];
      const by = pts[indices[e]][1];
      let maxD = -1;
      let maxK = -1;
      for (let k = s + 1; k < e; k++) {
        const idx = indices[k];
        const d = distToSegment(pts[idx][0], pts[idx][1], ax, ay, bx, by);
        if (d > maxD) {
          maxD = d;
          maxK = k;
        }
      }
      if (maxD > epsilon && maxK >= 0) {
        keep[indices[maxK]] = 1;
        stack.push([s, maxK], [maxK, e]);
      }
    }
  };

  const c1: number[] = [];
  for (let i = 0; i <= farIdx; i++) c1.push(i);
  const c2: number[] = [];
  for (let i = farIdx; i < pts.length; i++) c2.push(i);
  c2.push(0);

  simplifyChain(c1);
  simplifyChain(c2);

  const out: Ring = [];
  for (let i = 0; i < pts.length; i++) {
    if (keep[i]) out.push(pts[i]);
  }
  if (out.length < 3) return closeRing(pts);
  return closeRing(out);
}

/** Unwraps antimeridian-crossing rings (e.g. Fiji, Tonga, Kiribati) into continuous [60..420) Pacific coords. */
function unwrapRingToPacific(ring: Ring): Ring {
  let hasJump = false;
  for (let i = 1; i < ring.length; i++) {
    if (Math.abs(ring[i][0] - ring[i - 1][0]) > 180) {
      hasJump = true;
      break;
    }
  }
  if (!hasJump) {
    // Shift whole ring together by +360 if its mean lon is < 60
    let sum = 0;
    for (let i = 0; i < ring.length; i++) sum += ring[i][0];
    const mean = sum / ring.length;
    if (mean < 60) return ring.map(([x, y]) => [x + 360, y]);
    return ring.map(([x, y]) => [x, y]);
  }
  const out: Ring = [];
  let offset = 0;
  let prevX = ring[0][0];
  out.push([prevX, ring[0][1]]);
  for (let i = 1; i < ring.length; i++) {
    const rawX = ring[i][0];
    const diff = rawX - prevX;
    if (diff > 180) offset -= 360;
    else if (diff < -180) offset += 360;
    prevX = rawX;
    out.push([rawX + offset, ring[i][1]]);
  }
  let sum = 0;
  for (let i = 0; i < out.length; i++) sum += out[i][0];
  const mean = sum / out.length;
  const shift = mean < 60 ? 360 : mean >= 420 ? -360 : 0;
  return shift === 0 ? out : out.map(([x, y]) => [x + shift, y]);
}

function unprojectPolyFromPacific(poly: Poly): Poly {
  return poly.map((r) => r.map(([x, y]) => [normalizeLon(x), y]));
}

function rectRing(x0: number, y0: number, x1: number, y1: number): Ring {
  return [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
    [x0, y0],
  ];
}

// ── Feature Partition Sets (Zero Overlap With Europe, Asia, or Sibling Packs!) ──
const AFRICA_COUNTRIES = new Set([
  'Algeria', 'Angola', 'Benin', 'Botswana', 'Burkina Faso', 'Burundi', 'Cabo Verde',
  'Cameroon', 'Central African Rep.', 'Chad', 'Comoros', 'Congo', "Côte d'Ivoire",
  'Dem. Rep. Congo', 'Djibouti', 'Egypt', 'Eq. Guinea', 'Eritrea', 'eSwatini',
  'Ethiopia', 'Gabon', 'Gambia', 'Ghana', 'Guinea', 'Guinea-Bissau', 'Kenya',
  'Lesotho', 'Liberia', 'Libya', 'Madagascar', 'Malawi', 'Mali', 'Mauritania',
  'Mauritius', 'Morocco', 'Mozambique', 'Namibia', 'Niger', 'Nigeria', 'Rwanda',
  'Saint Helena', 'São Tomé and Principe', 'Senegal', 'Seychelles', 'Sierra Leone',
  'Somalia', 'Somaliland', 'South Africa', 'S. Sudan', 'Sudan', 'Tanzania', 'Togo',
  'Tunisia', 'Uganda', 'W. Sahara', 'Zambia', 'Zimbabwe',
]);

const NAMERICA_COUNTRIES = new Set([
  'Anguilla', 'Antigua and Barb.', 'Aruba', 'Bahamas', 'Bajo Nuevo Bank', 'Barbados',
  'Belize', 'Bermuda', 'British Virgin Is.', 'Canada', 'Cayman Is.', 'Costa Rica',
  'Cuba', 'Curaçao', 'Dominica', 'Dominican Rep.', 'El Salvador', 'Greenland',
  'Grenada', 'Guatemala', 'Haiti', 'Honduras', 'Jamaica', 'Mexico', 'Montserrat',
  'Nicaragua', 'Panama', 'Puerto Rico', 'Saint Lucia', 'Serranilla Bank',
  'Sint Maarten', 'St-Barthélemy', 'St-Martin', 'St. Kitts and Nevis',
  'St. Pierre and Miquelon', 'St. Vin. and Gren.', 'Trinidad and Tobago',
  'Turks and Caicos Is.', 'U.S. Virgin Is.', 'USNB Guantanamo Bay',
  'United States of America',
]);

const SAMERICA_COUNTRIES = new Set([
  'Argentina', 'Bolivia', 'Brazil', 'Chile', 'Colombia', 'Ecuador', 'Falkland Is.',
  'Guyana', 'Paraguay', 'Peru', 'Suriname', 'Uruguay', 'Venezuela',
]);

const OCEANIA_COUNTRIES = new Set([
  'American Samoa', 'Ashmore and Cartier Is.', 'Australia', 'Clipperton I.',
  'Cook Is.', 'Coral Sea Is.', 'Fiji', 'Fr. Polynesia', 'Guam', 'Kiribati',
  'Marshall Is.', 'Micronesia', 'N. Mariana Is.', 'Nauru', 'New Caledonia',
  'New Zealand', 'Niue', 'Norfolk Island', 'Palau', 'Papua New Guinea',
  'Pitcairn Is.', 'Samoa', 'Solomon Is.', 'Tonga', 'Tuvalu',
  'U.S. Minor Outlying Is.', 'Vanuatu', 'Wallis and Futuna Is.',
]);

const ANTARCTICA_COUNTRIES = new Set([
  'Antarctica', 'S. Geo. and the Is.',
]);

// Named small-island states whose full-res polygons we rescue if simplification drops them
const RESCUE_ISLAND_COUNTRIES = new Set([
  'Cabo Verde', 'Comoros', 'Mauritius', 'Saint Helena', 'São Tomé and Principe', 'Seychelles',
  'Anguilla', 'Antigua and Barb.', 'Aruba', 'Barbados', 'Bermuda', 'British Virgin Is.',
  'Cayman Is.', 'Curaçao', 'Dominica', 'Grenada', 'Montserrat', 'Saint Lucia',
  'Sint Maarten', 'St-Barthélemy', 'St-Martin', 'St. Kitts and Nevis',
  'St. Pierre and Miquelon', 'St. Vin. and Gren.', 'Turks and Caicos Is.', 'U.S. Virgin Is.',
  'American Samoa', 'Clipperton I.', 'Cook Is.', 'Coral Sea Is.', 'Fr. Polynesia', 'Guam',
  'Kiribati', 'Marshall Is.', 'Micronesia', 'N. Mariana Is.', 'Nauru', 'Niue',
  'Norfolk Island', 'Palau', 'Pitcairn Is.', 'Samoa', 'Tonga', 'Tuvalu',
  'U.S. Minor Outlying Is.', 'Wallis and Futuna Is.', 'Ashmore and Cartier Is.',
  'S. Geo. and the Is.',
]);

// ── Real World Rivers (baked into graph.json rivers[]) ──
const PACK_RIVERS: Readonly<Record<WorkingPack, readonly WorldRiverPath[]>> = {
  africa: [
    { id: 'Nile', coords: [[32.56, 0.42], [31.59, 4.85], [31.65, 9.53], [32.56, 15.50], [33.98, 17.70], [31.80, 18.02], [30.48, 19.17], [32.90, 24.09], [32.64, 25.69], [31.18, 27.18], [31.24, 30.04], [30.40, 31.30]] },
    { id: 'Congo', coords: [[27.47, -11.66], [26.20, -5.00], [25.20, 0.52], [22.10, 2.15], [18.26, 0.05], [16.23, -2.16], [15.27, -4.32], [12.37, -6.13]] },
    { id: 'Niger', coords: [[-10.40, 9.10], [-8.00, 12.64], [-6.27, 13.43], [-4.56, 13.91], [-3.01, 16.77], [-0.04, 16.27], [2.11, 13.51], [4.51, 9.89], [6.01, 9.08], [6.78, 7.80], [6.25, 4.55]] },
    { id: 'Zambezi', coords: [[24.30, -11.35], [23.15, -15.30], [25.86, -17.92], [28.76, -16.52], [33.59, -16.16], [36.45, -18.85]] },
    { id: 'Orange', coords: [[28.90, -29.00], [26.00, -30.50], [24.40, -29.60], [21.24, -28.46], [16.46, -28.64]] },
    { id: 'Limpopo', coords: [[26.50, -24.10], [29.10, -22.20], [31.40, -22.40], [33.10, -24.30], [33.65, -25.18]] },
    { id: 'Senegal', coords: [[-11.44, 14.45], [-12.24, 14.90], [-14.96, 16.65], [-16.50, 16.02]] },
    { id: 'Volta', coords: [[-1.53, 12.37], [-1.00, 9.50], [-0.05, 7.20], [0.64, 5.78]] },
  ],
  namerica: [
    { id: 'Mississippi', coords: [[-95.20, 47.20], [-93.26, 44.98], [-90.58, 41.52], [-90.20, 38.63], [-89.18, 37.00], [-90.05, 35.15], [-91.40, 31.56], [-90.07, 29.95], [-89.15, 29.15]] },
    { id: 'Missouri', coords: [[-111.50, 45.92], [-108.50, 47.50], [-103.62, 48.10], [-100.89, 46.81], [-97.40, 42.87], [-95.93, 41.26], [-94.58, 39.10], [-90.20, 38.63]] },
    { id: 'Ohio', coords: [[-79.99, 40.44], [-81.55, 39.26], [-84.51, 39.10], [-85.76, 38.25], [-87.57, 37.97], [-89.18, 37.00]] },
    { id: 'StLawrence', coords: [[-76.50, 44.23], [-74.73, 45.02], [-73.57, 45.50], [-72.55, 46.34], [-71.21, 46.81], [-69.72, 48.14], [-64.48, 48.83]] },
    { id: 'RioGrande', coords: [[-107.50, 37.80], [-106.65, 35.08], [-106.49, 31.76], [-104.37, 29.56], [-101.40, 29.36], [-99.51, 27.51], [-97.15, 25.96]] },
    { id: 'Colorado', coords: [[-105.82, 40.47], [-108.55, 39.06], [-110.90, 37.50], [-112.14, 36.10], [-114.62, 35.00], [-114.80, 31.90]] },
    { id: 'Columbia', coords: [[-116.00, 50.20], [-118.20, 51.00], [-117.65, 49.00], [-119.12, 46.21], [-122.68, 45.52], [-124.05, 46.25]] },
    { id: 'Mackenzie', coords: [[-115.80, 60.90], [-118.00, 62.50], [-123.35, 61.86], [-126.83, 65.28], [-133.72, 68.36]] },
    { id: 'Yukon', coords: [[-135.05, 60.72], [-139.43, 64.06], [-145.27, 66.57], [-152.08, 65.17], [-160.18, 63.17], [-164.60, 62.60]] },
  ],
  samerica: [
    { id: 'Amazon', coords: [[-75.50, -4.50], [-73.25, -3.75], [-69.94, -4.22], [-64.72, -3.35], [-60.02, -3.12], [-54.71, -2.44], [-51.07, 0.03], [-48.50, -1.45]] },
    { id: 'Parana', coords: [[-47.93, -20.00], [-51.10, -20.80], [-54.60, -25.51], [-55.87, -27.33], [-58.83, -27.47], [-60.70, -31.63], [-60.64, -32.95], [-58.38, -34.60]] },
    { id: 'Orinoco', coords: [[-64.50, 2.20], [-67.00, 3.10], [-67.62, 5.66], [-66.95, 7.62], [-63.55, 8.13], [-62.05, 9.06], [-60.75, 9.45]] },
    { id: 'SaoFrancisco', coords: [[-46.40, -20.20], [-44.95, -17.35], [-43.20, -14.27], [-40.50, -9.40], [-38.25, -9.40], [-36.40, -10.50]] },
    { id: 'Magdalena', coords: [[-76.25, 1.95], [-75.29, 2.93], [-74.80, 5.20], [-74.66, 7.06], [-74.43, 9.24], [-74.80, 11.00]] },
    { id: 'Tocantins', coords: [[-48.95, -15.40], [-48.33, -10.18], [-47.48, -5.53], [-49.12, -5.37], [-49.68, -3.77], [-48.50, -1.45]] },
  ],
  oceania: [
    { id: 'MurrayDarling', coords: [[148.10, -36.50], [146.92, -36.08], [144.75, -36.12], [142.16, -34.18], [140.55, -34.18], [138.88, -35.56]] },
    { id: 'Sepik', coords: [[141.55, -4.90], [142.20, -4.25], [143.63, -4.25], [144.45, -3.88]] },
    { id: 'Fly', coords: [[141.28, -5.20], [141.02, -6.12], [141.60, -7.60], [143.15, -8.50]] },
    { id: 'Waikato', coords: [[175.85, -38.95], [175.95, -38.68], [175.28, -37.78], [174.72, -37.38]] },
  ],
  antarctica: [],
};

// ── Cross-Continent Stitch Definitions (resolved cleanly in worldMerge.ts) ──
const PACK_STITCHES: Readonly<Record<WorkingPack, readonly StitchDef[]>> = {
  africa: [
    { stateName: 'Tangier-Tetouan', targetPack: 'europe', targetStateName: 'Western Andalusia', kind: 'strait', label: 'Strait of Gibraltar' },
    { stateName: 'Tunis', targetPack: 'europe', targetStateName: 'Western Sicily', kind: 'sea', label: 'Strait of Sicily' },
    { stateName: 'Tripoli', targetPack: 'europe', targetStateName: 'Malta', kind: 'sea', label: 'Maltese Channel' },
    { stateName: 'Suez', targetPack: 'asia', targetStateName: 'Sinai', kind: 'strait', label: 'Isthmus of Suez' },
    { stateName: 'Cairo', targetPack: 'asia', targetStateName: 'Sinai', kind: 'land', label: 'Sinai Caravan Road' },
    { stateName: 'Zeila', targetPack: 'asia', targetStateName: 'Aden', kind: 'strait', label: 'Bab-el-Mandeb' },
    { stateName: 'Berbera', targetPack: 'asia', targetStateName: 'Aden', kind: 'sea', label: 'Gulf of Aden' },
    { stateName: 'Zanzibar', targetPack: 'asia', targetStateName: 'Muscat', kind: 'sea', label: 'Indian Ocean Monsoon' },
  ],
  namerica: [
    { stateName: 'Nuuk', targetPack: 'europe', targetStateName: 'Iceland', kind: 'sea', label: 'North Atlantic Lane' },
    { stateName: 'Tasiilaq', targetPack: 'europe', targetStateName: 'Iceland', kind: 'sea', label: 'Denmark Strait' },
    { stateName: 'St. George', targetPack: 'europe', targetStateName: 'Lisbon', kind: 'sea', label: 'North Atlantic Crossing' },
    { stateName: 'Nome-Bering', targetPack: 'asia', targetStateName: 'Okhotsk', kind: 'sea', label: 'Bering & Okhotsk Lane' },
    { stateName: 'Nome-Bering', targetPack: 'asia', targetStateName: 'Vladivostok', kind: 'sea', label: 'North Pacific Lane' },
  ],
  samerica: [
    { stateName: 'Cartagena de Indias', targetPack: 'namerica', targetStateName: 'Darien', kind: 'land', label: 'Darien Gap' },
    { stateName: 'Cartagena de Indias', targetPack: 'namerica', targetStateName: 'Panama City', kind: 'sea', label: 'Panama Bay Lane' },
    { stateName: 'Cumana', targetPack: 'namerica', targetStateName: 'Port of Spain', kind: 'strait', label: 'Gulf of Paria' },
    { stateName: 'Caracas', targetPack: 'namerica', targetStateName: 'Port of Spain', kind: 'sea', label: 'Caribbean Leeward Lane' },
  ],
  oceania: [
    { stateName: 'Port Moresby', targetPack: 'asia', targetStateName: 'Ambon', kind: 'sea', label: 'Arafura & Banda Sea' },
    { stateName: 'Sepik', targetPack: 'asia', targetStateName: 'Ternate', kind: 'sea', label: 'Halmahera & Seram Sea' },
    { stateName: 'Garramilla', targetPack: 'asia', targetStateName: 'Makassar', kind: 'sea', label: 'Timor Sea' },
    { stateName: 'Garramilla', targetPack: 'asia', targetStateName: 'Batavia', kind: 'sea', label: 'Sunda–Timor Trade Lane' },
  ],
  antarctica: [
    { stateName: 'Antarctic Peninsula', targetPack: 'samerica', targetStateName: 'Ushuaia', kind: 'sea', label: 'Drake Passage' },
    { stateName: 'South Shetland Islands', targetPack: 'samerica', targetStateName: 'Ushuaia', kind: 'sea', label: 'Drake Passage' },
    { stateName: 'South Georgia', targetPack: 'samerica', targetStateName: 'Port Stanley', kind: 'sea', label: 'Scotia Sea' },
    { stateName: 'Victoria Land', targetPack: 'oceania', targetStateName: 'Hobart', kind: 'sea', label: 'Southern Ocean Lane' },
    { stateName: 'McMurdo Sound', targetPack: 'oceania', targetStateName: 'Southland-Fiord', kind: 'sea', label: 'Ross Sea Lane' },
    { stateName: 'Queen Maud Land', targetPack: 'africa', targetStateName: 'Cape Town', kind: 'sea', label: 'South Atlantic Polar Lane' },
  ],
};

// ── Curated Historic Road Trunks (tier 2) ──
const PACK_TRUNKS: Readonly<Record<WorkingPack, ReadonlyArray<string[]>>> = {
  africa: [
    ['Rabat-Sale', 'Fez', 'Tlemcen', 'Oran', 'Algiers', 'Bejaia', 'Constantine', 'Tunis', 'Kairouan', 'Sfax', 'Gabes', 'Tripoli', 'Misrata', 'Benghazi', 'Derna', 'Alexandria', 'Cairo'],
    ['Alexandria', 'Cairo', 'Asyut', 'Luxor-Qena', 'Aswan', 'Dongola', 'Khartoum-Alwa', 'Sennar'],
    ['Tangier-Tetouan', 'Fez', 'Marrakesh', 'Tafilalt', 'Araouane', 'Timbuktu', 'Gao', 'Agadez', 'Bilma Salt', 'Murzuq Fezzan', 'Tripoli'],
    ['Bamako', 'Koulikoro', 'Segou', 'Djenne', 'Timbuktu', 'Gao', 'Niamey', 'Sokoto', 'Katsina', 'Kano', 'Ngazargamu'],
    ['Kano', 'Bauchi', 'Yola', 'Garoua', 'Chari River', 'Abeche', 'El Fasher', 'Kordofan', 'Khartoum-Alwa'],
    ['Cape Town', 'Stellenbosch', 'Karoo', 'Algoa Bay', 'Durban-Natal'],
    ['Kilwa' /* resolved if present */, 'Bagamoyo', 'Mombasa', 'Malindi', 'Lamu', 'Kismayo', 'Barawa', 'Mogadishu'],
  ],
  namerica: [
    ['Mexico City', 'Puebla', 'Veracruz'],
    ['Mexico City', 'Guadalajara', 'Zacatecas', 'Durango', 'Chihuahua', 'El Paso', 'Albuquerque', 'Santa Fe'],
    ['Quebec City', 'Trois-Rivieres', 'Montreal', 'Albany-Beverwijck', 'New York', 'Philadelphia', 'Baltimore', 'Annapolis', 'Williamsburg', 'Norfolk', 'New Bern', 'Wilmington', 'Charleston', 'Savannah'],
    ['Boston', 'Plymouth', 'New Haven', 'New York'],
    ['St. Louis', 'Kansas River', 'Omaha', 'Mandan'],
    ['Kansas River', 'Denver-Front Range', 'Great Salt Lake', 'Boise', 'Willamette'],
    ['San Diego', 'Los Angeles', 'San Francisco Bay'],
    ['St. Louis', 'Natchez', 'New Orleans', 'Mobile Bay', 'Pensacola'],
  ],
  samerica: [
    ['Quito', 'Cuenca', 'Trujillo Peru', 'Lima', 'Ayacucho', 'Cusco', 'Puno-Titicaca', 'La Paz', 'Cochabamba', 'Potosi', 'Salta', 'San Miguel Tucuman', 'Cordoba', 'Mendoza', 'Santiago'],
    ['Belem', 'Sao Luis', 'Fortaleza', 'Recife', 'Olinda', 'Maceio-Alagoas', 'Aracaju-Sergipe', 'Salvador', 'Ilheus', 'Vitoria Espirito', 'Rio de Janeiro', 'Santos', 'Sao Paulo', 'Curitiba', 'Porto Alegre', 'Rio Grande do Sul', 'Montevideo', 'Buenos Aires'],
    ['Buenos Aires', 'Rosario', 'Santa Fe Plata', 'Corrientes', 'Encarnacion', 'Asuncion'],
    ['Cartagena de Indias', 'Medellin-Antioquia', 'Cali-Cauca', 'Popayan', 'Quito'],
    ['Santiago', 'Valparaiso', 'Concepcion Chile', 'Valdivia', 'Puerto Montt'],
  ],
  oceania: [
    ['Cairns-Yidinji', 'Townsville', 'Moreton-Brisbane', 'Newcastle Hunter', 'Sydney', 'Wollongong', 'Canberra-Monaro', 'Melbourne', 'Geelong', 'Adelaide', 'Port Augusta', 'Nullarbor', 'Albany-Menang', 'Perth', 'Fremantle'],
    ['Auckland-Tamaki', 'Hawke Bay', 'Wellington-Poneke'],
    ['Otago-Dunedin', 'Southland-Fiord'],
  ],
  antarctica: [],
};

// ── Terrain & Resource Classification ──
function classifyTerrain(pack: WorkingPack, lon: number, lat: number, biomeHint?: string): TerrainKind {
  if (pack === 'antarctica') return 'mountains';
  const b = biomeHint ?? '';
  if (b === 'alpine' || b === 'highland') return 'mountains';
  if (b === 'rainforest' || b === 'boreal') return 'forest';
  if (b === 'steppe' || b === 'desert' || b === 'tundra' || b === 'ice_sheet' || b === 'sahel') return 'steppe';
  if (b === 'savanna') return 'plains';
  if (b === 'tropical' && Math.abs(lat) < 12) return 'forest';
  if (b === 'mediterranean' && Math.abs(lat) > 30) return 'hills';
  // Mild latitude fallback
  if (pack === 'samerica' && lon < -67 && lat > -50 && lat < 10) return 'mountains';
  if (pack === 'namerica' && lon < -104 && lon > -130 && lat > 25 && lat < 60) return 'mountains';
  if (pack === 'africa' && lat > 16 && lat < 31) return 'steppe';
  return 'plains';
}

function buildStateResources(
  pack: WorkingPack,
  terrain: TerrainKind,
  coastal: boolean,
  river: boolean,
  lon: number,
  lat: number,
): StateResourceCaps {
  if (pack === 'antarctica') {
    return { grainCap: 0, woodCap: 0, coalCap: 0, ironCap: 0, fiberCap: 0, oilCap: 0 };
  }
  const fert = (river ? 2 : 0) + (terrain === 'plains' ? 2 : terrain === 'hills' ? 1 : 0);
  const tropical = Math.abs(lat) < 23;
  const grainCap = Math.max(1, Math.min(8, 2 + fert + (tropical && terrain !== 'steppe' ? 1 : 0)));
  const woodCap = Math.max(0, Math.min(8, terrain === 'forest' ? 6 : terrain === 'hills' ? 3 : terrain === 'steppe' ? 1 : 2));
  let coalCap = Math.max(0, Math.min(8, terrain === 'mountains' || terrain === 'hills' ? 3 : 1));
  if (pack === 'namerica' && lon > -88 && lon < -76 && lat > 35 && lat < 43) coalCap = Math.min(8, coalCap + 3);
  if (pack === 'oceania' && lon > 147 && lon < 154 && lat > -36 && lat < -26) coalCap = Math.min(8, coalCap + 3);
  if (pack === 'africa' && lat < -24 && lon > 24 && lon < 32) coalCap = Math.min(8, coalCap + 3);
  const ironCap = Math.max(0, Math.min(8, terrain === 'mountains' ? 4 : terrain === 'hills' ? 3 : 1));
  const fiberCap = Math.max(1, Math.min(8, terrain === 'plains' || terrain === 'steppe' ? 3 : 2));
  let oilCap = 0;
  if (pack === 'africa' && ((lon > -2 && lon < 20 && lat > 24 && lat < 35) || (lon > 3 && lon < 12 && lat > 0 && lat < 7))) oilCap = 3;
  if (pack === 'namerica' && ((lon > -104 && lon < -91 && lat > 26 && lat < 36) || (lon > -122 && lon < -114 && lat > 33 && lat < 38))) oilCap = 3;
  if (pack === 'samerica' && lon > -73 && lon < -61 && lat > 7 && lat < 12) oilCap = 4;
  if (coastal && oilCap === 0) oilCap = 0;
  return { grainCap, woodCap, coalCap, ironCap, fiberCap, oilCap };
}

// ── Land Polygon Loader (10m Natural Earth, zero overlap) ──
function loadAllPackPolygons(): Record<WorkingPack, IndexedPoly[]> {
  const raw10 = require('world-atlas/countries-10m.json');
  const rawFc = topojsonClient.feature(raw10, raw10.objects.countries) as any;

  // Topology-preserving gentle simplification keeps borders crisp & combined pack size compact
  const pre = presimplify(structuredClone(raw10));
  const topo = simplify(pre, 0.0003) as any;
  const fc = topojsonClient.feature(topo, topo.objects.countries) as any;

  const rawByName = new Map<string, any>();
  for (const f of rawFc.features) {
    const nm = f.properties?.name as string | undefined;
    if (nm) rawByName.set(nm, f);
  }

  const out: Record<WorkingPack, IndexedPoly[]> = {
    africa: [],
    namerica: [],
    samerica: [],
    oceania: [],
    antarctica: [],
  };

  const sinaiExclude = [[rectRing(32.55, 27.4, 36.5, 32.2)]];
  const icelandExclude = [[rectRing(-25.5, 62.5, -12.5, 67.2)]];
  const hawaiiBox = (lon: number, lat: number) => lon > -162 && lon < -153 && lat > 18 && lat < 23;
  const rapaNuiBox = (lon: number, lat: number) => lon > -111 && lon < -107 && lat > -28.5 && lat < -26;

  const pushIndexed = (pack: WorkingPack, poly: Poly, minArea: number) => {
    if (!poly[0] || poly[0].length < 4) return;
    const cleanPoly: Poly = [];
    for (let r = 0; r < poly.length; r++) {
      const dr = dedupeRing(poly[r]);
      if (dr.length < 4) continue;
      cleanPoly.push(dr);
    }
    if (!cleanPoly.length) return;
    const area = Math.abs(ringAreaSigned(cleanPoly[0]));
    if (area < minArea) return;
    out[pack].push({ poly: cleanPoly, bbox: polyBbox(cleanPoly[0]) });
  };

  const routeFeaturePolys = (name: string, feat: any, isRescue: boolean) => {
    const g = feat.geometry;
    if (!g) return;
    const polys: Poly[] = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
    const minArea = isRescue ? 0.0001 : 0.002;

    if (AFRICA_COUNTRIES.has(name)) {
      for (const p of polys) {
        if (!p[0] || p[0].length < 4) continue;
        if (name === 'Egypt') {
          const bb = polyBbox(p[0]);
          if (bb[2] > 32.55 && bb[3] > 27.4) {
            try {
              const diff = polygonClipping.difference([p] as any, sinaiExclude as any) as MultiPolygon;
              for (const dp of diff) pushIndexed('africa', dp, minArea);
              continue;
            } catch {
              // fallback: drop Sinai-only rings
              if (bb[0] >= 32.55 && bb[1] >= 27.4) continue;
            }
          }
        }
        pushIndexed('africa', p, minArea);
      }
      return;
    }

    if (NAMERICA_COUNTRIES.has(name)) {
      for (const p of polys) {
        if (!p[0] || p[0].length < 4) continue;
        const bb = polyBbox(p[0]);
        const cx = (bb[0] + bb[2]) * 0.5;
        const cy = (bb[1] + bb[3]) * 0.5;
        if (name === 'United States of America') {
          // Route Hawaii rings to Oceania cleanly (zero overlap!)
          if (hawaiiBox(cx, cy)) {
            const shifted = p.map((r) => unwrapRingToPacific(r));
            pushIndexed('oceania', shifted, 0.0005);
            continue;
          }
          // Skip tiny far-west Aleutians/outlying beyond -179.9
          if (bb[2] < -179.9 || bb[0] > 170) continue;
        }
        if (name === 'Greenland') {
          // Guarantee zero overlap with Europe's Iceland bbox
          if (bb[2] > -25.5 && bb[0] < -12.5 && bb[3] > 62.5 && bb[1] < 67.2) {
            try {
              const diff = polygonClipping.difference([p] as any, icelandExclude as any) as MultiPolygon;
              for (const dp of diff) pushIndexed('namerica', dp, minArea);
              continue;
            } catch {
              if (cx > -25.5 && cx < -12.5 && cy > 62.5 && cy < 67.2) continue;
            }
          }
        }
        pushIndexed('namerica', p, minArea);
      }
      return;
    }

    if (SAMERICA_COUNTRIES.has(name)) {
      for (const p of polys) {
        if (!p[0] || p[0].length < 4) continue;
        const bb = polyBbox(p[0]);
        const cx = (bb[0] + bb[2]) * 0.5;
        const cy = (bb[1] + bb[3]) * 0.5;
        // Route Rapa Nui (Easter Island) to Oceania cleanly!
        if (name === 'Chile' && rapaNuiBox(cx, cy)) {
          const shifted = p.map((r) => unwrapRingToPacific(r));
          pushIndexed('oceania', shifted, 0.0002);
          continue;
        }
        pushIndexed('samerica', p, minArea);
      }
      return;
    }

    if (OCEANIA_COUNTRIES.has(name)) {
      for (const p of polys) {
        if (!p[0] || p[0].length < 4) continue;
        const shifted = p.map((r) => unwrapRingToPacific(r));
        const bb = polyBbox(shifted[0]);
        const cx = normalizeLon((bb[0] + bb[2]) * 0.5);
        const cy = (bb[1] + bb[3]) * 0.5;
        // Keep strictly lat < -11 or lon > 141, EXCEPT isolated Pacific rings (Palau/Yap/Guam/Mariana)
        const isMicronesia = cx >= 133.5 && cx <= 141.5 && cy >= 5.0 && cy <= 21.0;
        const isWestAustralia = cx >= 110.0 && cx <= 141.5 && cy <= -11.0;
        const isEastPacific = cx > 141.0 || cx < -90.0;
        if (!isMicronesia && !isWestAustralia && !isEastPacific) continue;
        pushIndexed('oceania', shifted, isRescue ? 0.00005 : 0.0008);
      }
      return;
    }

    if (ANTARCTICA_COUNTRIES.has(name) || feat.id === '010') {
      // Handle Antarctica directly in South Polar Stereographic space with uniform RDP simplification!
      const eps = name === 'S. Geo. and the Is.' ? 0.0004 : 0.0007;
      const minStereoArea = name === 'S. Geo. and the Is.' ? 2e-6 : 3e-6;
      for (const p of polys) {
        if (!p[0] || p[0].length < 4) continue;
        const stereoPoly: Poly = [];
        for (let rIdx = 0; rIdx < p.length; rIdx++) {
          const sr: Ring = p[rIdx].map(([lon, lat]) => toSouthStereo(lon, lat));
          const simp = dedupeRing(simplifyClosedRingRDP(sr, eps));
          if (simp.length < 4) continue;
          stereoPoly.push(simp);
        }
        if (!stereoPoly.length) continue;
        const area = Math.abs(ringAreaSigned(stereoPoly[0]));
        if (area < minStereoArea) continue;
        out.antarctica.push({ poly: stereoPoly, bbox: polyBbox(stereoPoly[0]) });
      }
    }
  };

  // Route overseas territories embedded in European country MultiPolygons (ZERO Europe overlap!)
  const routeEuropeanOverseas = (name: string, feat: any) => {
    const g = feat.geometry;
    if (!g) return;
    const polys: Poly[] = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
    for (const p of polys) {
      if (!p[0] || p[0].length < 4) continue;
      const bb = polyBbox(p[0]);
      const cx = (bb[0] + bb[2]) * 0.5;
      const cy = (bb[1] + bb[3]) * 0.5;
      // Only route rings strictly outside Europe's rendered bounds (EU minLat=34.57, west of -12 only Iceland 63..67N)
      if (name === 'France') {
        if (cx > -56 && cx < -50 && cy > 1 && cy < 7) {
          pushIndexed('samerica', p, 0.0005); // French Guiana!
        } else if (cx > -63 && cx < -59 && cy > 13.5 && cy < 17.5) {
          pushIndexed('namerica', p, 0.0001); // Martinique & Guadeloupe!
        } else if ((cx > 54.5 && cx < 56.5 && cy > -22 && cy < -20) || (cx > 44.5 && cx < 46 && cy > -13.5 && cy < -12)) {
          pushIndexed('africa', p, 0.0001); // Réunion & Mayotte!
        }
      } else if (name === 'Netherlands') {
        if (cx > -70 && cx < -62 && cy > 11 && cy < 18.5) {
          pushIndexed('namerica', p, 0.0001); // Bonaire, Saba, Sint Eustatius!
        }
      } else if (name === 'Spain') {
        if (cx > -19 && cx < -12.5 && cy > 27 && cy < 30) {
          pushIndexed('africa', p, 0.0001); // Canary Islands!
        }
      } else if (name === 'Portugal') {
        if (cx > -18 && cx < -15.5 && cy > 30 && cy < 33.5) {
          pushIndexed('africa', p, 0.0001); // Madeira & Savage Islands!
        }
      }
    }
  };

  // Track which rescued island countries actually got polygons after simplification
  const simplifiedCountsByName = new Map<string, number>();
  for (const feat of fc.features) {
    const nm = feat.properties?.name as string | undefined;
    if (!nm) continue;
    if (ANTARCTICA_COUNTRIES.has(nm) || feat.id === '010') continue; // use raw10 + stereo RDP for Antarctica!
    if (nm === 'France' || nm === 'Netherlands' || nm === 'Spain' || nm === 'Portugal') {
      routeEuropeanOverseas(nm, feat);
      continue;
    }
    const before =
      out.africa.length + out.namerica.length + out.samerica.length + out.oceania.length;
    routeFeaturePolys(nm, feat, false);
    const after =
      out.africa.length + out.namerica.length + out.samerica.length + out.oceania.length;
    simplifiedCountsByName.set(nm, after - before);
  }

  // Load Antarctica + South Georgia from full-resolution raw10 directly in stereographic space
  for (const nm of ANTARCTICA_COUNTRIES) {
    const f = rawByName.get(nm);
    if (f) routeFeaturePolys(nm, f, true);
  }

  // Rescue any small named island state that disappeared during planar simplification
  for (const nm of RESCUE_ISLAND_COUNTRIES) {
    if (ANTARCTICA_COUNTRIES.has(nm)) continue;
    if ((simplifiedCountsByName.get(nm) ?? 0) > 0) continue;
    const rawF = rawByName.get(nm);
    if (!rawF) continue;
    routeFeaturePolys(nm, rawF, true);
  }

  return out;
}

// ── Seed Projection & Dry-Land Nudging ──
function seedToWorkXY(pack: WorkingPack, lon: number, lat: number): Pt {
  if (pack === 'antarctica') return toSouthStereo(lon, lat);
  if (pack === 'oceania') return [toPacificLon(lon), lat];
  return [lon, lat];
}

function workXYToLonLat(pack: WorkingPack, x: number, y: number): Pt {
  if (pack === 'antarctica') return fromSouthStereo(x, y);
  if (pack === 'oceania') return [normalizeLon(x), y];
  return [x, y];
}

function nudgeToDryLand(
  pack: WorkingPack,
  sx: number,
  sy: number,
  indexed: readonly IndexedPoly[],
): { x: number; y: number; nudged: boolean } {
  if (isPointOnLand(sx, sy, indexed)) return { x: sx, y: sy, nudged: false };
  const isStereo = pack === 'antarctica';
  const baseStep = isStereo ? 0.004 : 0.04;
  const maxRings = isStereo ? 30 : 35;
  const cosScale = isStereo ? 1.0 : Math.max(0.28, Math.cos(sy * DEG2RAD));
  for (let r = 1; r <= maxRings; r++) {
    const step = r * baseStep;
    const dirs = Math.max(12, Math.min(36, r * 4));
    for (let d = 0; d < dirs; d++) {
      const ang = (d / dirs) * Math.PI * 2;
      const cx = sx + (Math.cos(ang) * step) / cosScale;
      const cy = sy + Math.sin(ang) * step;
      if (isPointOnLand(cx, cy, indexed)) return { x: cx, y: cy, nudged: true };
    }
  }
  return { x: sx, y: sy, nudged: false };
}

/** Ensures outward CCW winding on the unit sphere for every emitted triangle. */
function orientTriangleOutward(
  vertices: readonly number[],
  i0: number,
  i1: number,
  i2: number,
): [number, number, number] {
  const x0 = vertices[i0 * 3], y0 = vertices[i0 * 3 + 1], z0 = vertices[i0 * 3 + 2];
  const x1 = vertices[i1 * 3], y1 = vertices[i1 * 3 + 1], z1 = vertices[i1 * 3 + 2];
  const x2 = vertices[i2 * 3], y2 = vertices[i2 * 3 + 1], z2 = vertices[i2 * 3 + 2];
  const ax = x1 - x0, ay = y1 - y0, az = z1 - z0;
  const bx = x2 - x0, by = y2 - y0, bz = z2 - z0;
  const nx = ay * bz - az * by;
  const ny = az * bx - ax * bz;
  const nz = ax * by - ay * bx;
  const mx = x0 + x1 + x2;
  const my = y0 + y1 + y2;
  const mz = z0 + z1 + z2;
  return nx * mx + ny * my + nz * mz >= 0 ? [i0, i1, i2] : [i0, i2, i1];
}

// ── Per-Pack Baker ──
function bakePack(
  pack: WorkingPack,
  indexed: readonly IndexedPoly[],
  polityIdxByKey: ReadonlyMap<string, number>,
  externalStateLookup: ReadonlyMap<string, { lon: number; lat: number }>,
): void {
  const t0 = performance.now();
  const rawSeeds: readonly WorldStateSeed[] = WORLD_STATE_SEEDS_BY_PACK[pack];
  const n = rawSeeds.length;

  const isStereo = pack === 'antarctica';
  const isPacific = pack === 'oceania';
  const minAreaPoly = isStereo ? 2e-6 : isPacific ? 0.00005 : 0.0002;
  const cellEdgeEps = isStereo ? 0.0015 : 0.025;
  const neighborProbe = isStereo ? 0.04 : 0.04;

  // Voronoi bounding box in working coordinates
  const vorBounds: [number, number, number, number] =
    pack === 'africa'
      ? [-28, -38, 62, 40]
      : pack === 'namerica'
        ? [-179, 5, -8, 86]
        : pack === 'samerica'
          ? [-95, -58, -28, 15]
          : pack === 'oceania'
            ? [106, -52, 264, 28]
            : [-1.1, -1.1, 1.1, 1.1];

  // Resolve dry-land seeds in working coordinate space (with collision-free separation!)
  const workPts: Pt[] = [];
  const resolvedLonLat: Pt[] = [];
  const minSep = isStereo ? 0.008 : 0.08;
  const isTooClose = (x: number, y: number): boolean => {
    for (let k = 0; k < workPts.length; k++) {
      if (Math.hypot(x - workPts[k][0], y - workPts[k][1]) < minSep) return true;
    }
    return false;
  };
  let nudged = 0;
  let stillWet = 0;
  for (let i = 0; i < n; i++) {
    const s = rawSeeds[i];
    const [sx, sy] = seedToWorkXY(pack, s.lon, s.lat);
    let rx = sx;
    let ry = sy;
    let didNudge = false;
    if (!isPointOnLand(sx, sy, indexed) || isTooClose(sx, sy)) {
      const cosScale = isStereo ? 1.0 : Math.max(0.28, Math.cos(sy * DEG2RAD));
      const baseStep = isStereo ? 0.004 : 0.05;
      const maxRings = isStereo ? 30 : 35;
      let found = false;
      for (let r = 1; r <= maxRings && !found; r++) {
        const step = r * baseStep;
        const dirs = Math.max(12, Math.min(36, r * 4));
        for (let d = 0; d < dirs; d++) {
          const ang = (d / dirs) * Math.PI * 2;
          const cx = sx + (Math.cos(ang) * step) / cosScale;
          const cy = sy + Math.sin(ang) * step;
          if (isPointOnLand(cx, cy, indexed) && !isTooClose(cx, cy)) {
            rx = cx;
            ry = cy;
            didNudge = true;
            found = true;
            break;
          }
        }
      }
      if (!found) {
        const res = nudgeToDryLand(pack, sx, sy, indexed);
        rx = res.x;
        ry = res.y;
        didNudge = res.nudged;
        if (isTooClose(rx, ry)) {
          // Deterministic micro-offset so Delaunay/Voronoi never drops a duplicate coordinate
          rx += minSep * 0.6;
          ry += minSep * 0.4;
          didNudge = true;
        }
      }
    }
    if (didNudge) nudged++;
    if (!isPointOnLand(rx, ry, indexed)) {
      stillWet++;
      console.log(`  [wet] ${pack}: ${s.name} (${s.lon}, ${s.lat})`);
    }
    workPts.push([rx, ry]);
    const [llLon, llLat] = workXYToLonLat(pack, rx, ry);
    resolvedLonLat.push([Number(llLon.toFixed(3)), Number(llLat.toFixed(3))]);
  }

  const delaunay = Delaunay.from(workPts);
  const voronoi = delaunay.voronoi(vorBounds);

  const vertices: number[] = [];
  const lonLat: number[] = [];
  const vertexLocId: number[] = [];
  const vertexStateId: number[] = [];
  const triIndices: number[] = [];
  const stateBorders: number[] = [];
  const stateBorderPairs: number[] = [];
  const coastBorders: number[] = [];
  const locBorders: number[] = [];

  const states: StateNodeWithOwner[] = [];
  const locations: LocationNode[] = [];
  const stateCoastal = new Uint8Array(n);
  let fallbackPatches = 0;

interface WarpedEdgeMeta {
  a: Pt;
  b: Pt;
  origMidX: number;
  origMidY: number;
  origNx: number;
  origNy: number;
  isWarped: boolean;
}

/**
 * Deterministically warps interior Voronoi cell edges into natural, organic river/ridge frontiers
 * while pinning EVERY triple-junction endpoint exact and guaranteeing bit-identical shared curves
 * between adjacent cells (zero gaps, zero overlaps, zero self-intersection!).
 */
function warpVoronoiCellRing(
  rawRing: Ring,
  enableWarp: boolean,
): { ring: Ring; metas: WarpedEdgeMeta[] } {
  const metas: WarpedEdgeMeta[] = [];
  if (!enableWarp) {
    for (let c = 0; c < rawRing.length - 1; c++) {
      const a = rawRing[c];
      const b = rawRing[c + 1];
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const len = Math.hypot(dx, dy);
      metas.push({
        a,
        b,
        origMidX: (a[0] + b[0]) * 0.5,
        origMidY: (a[1] + b[1]) * 0.5,
        origNx: len > 1e-9 ? -dy / len : 0,
        origNy: len > 1e-9 ? dx / len : 0,
        isWarped: false,
      });
    }
    return { ring: rawRing, metas };
  }

  const out: Ring = [];
  const edgeCache = new Map<string, Pt[]>();
  const keyPt = (p: Pt) => `${Math.round(p[0] * 1e5)},${Math.round(p[1] * 1e5)}`;

  for (let c = 0; c < rawRing.length - 1; c++) {
    const a = rawRing[c];
    const b = rawRing[c + 1];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy);
    if (len < 0.45) {
      if (out.length === 0) out.push([a[0], a[1]]);
      out.push([b[0], b[1]]);
      metas.push({
        a,
        b,
        origMidX: (a[0] + b[0]) * 0.5,
        origMidY: (a[1] + b[1]) * 0.5,
        origNx: len > 1e-9 ? -dy / len : 0,
        origNy: len > 1e-9 ? dx / len : 0,
        isWarped: false,
      });
      continue;
    }

    const ka = keyPt(a);
    const kb = keyPt(b);
    const reversed = ka > kb;
    const p0: Pt = reversed ? b : a;
    const p1: Pt = reversed ? a : b;
    const cacheKey = reversed ? `${kb}|${ka}` : `${ka}|${kb}`;

    let pts = edgeCache.get(cacheKey);
    if (!pts) {
      const cdx = p1[0] - p0[0];
      const cdy = p1[1] - p0[1];
      const clen = Math.hypot(cdx, cdy);
      const nx = -cdy / clen;
      const ny = cdx / clen;
      const segs = Math.max(3, Math.min(10, Math.ceil(clen / 0.85)));
      const edgeHash2 = (ix: number, iy: number): number => {
        let n = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263);
        n = Math.imul(n ^ (n >>> 13), 1274126177);
        return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
      };
      const seedA = edgeHash2(Math.round(p0[0] * 100), Math.round(p0[1] * 100));
      const seedB = edgeHash2(Math.round(p1[0] * 100), Math.round(p1[1] * 100));
      const phase1 = (seedA * 6.28318) + (seedB * 3.14159);
      const phase2 = (seedB * 6.28318) - (seedA * 4.71239);
      const sign1 = seedA > 0.5 ? 1 : -1;
      const maxAmp = Math.min(clen * 0.115, 0.38);

      pts = [];
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        if (i === 0) {
          pts.push([p0[0], p0[1]]);
        } else if (i === segs) {
          pts.push([p1[0], p1[1]]);
        } else {
          // Envelope vanishes cleanly at both triple-junction endpoints (t=0 and t=1)
          const env = Math.sin(Math.PI * t);
          const wave =
            0.62 * Math.sin(t * Math.PI * 2.0 + phase1) * sign1 +
            0.28 * Math.sin(t * Math.PI * 4.0 + phase2) +
            0.10 * Math.cos(t * Math.PI * 6.0 + phase1 * 1.7);
          const disp = env * env * wave * maxAmp;
          pts.push([p0[0] + cdx * t + nx * disp, p0[1] + cdy * t + ny * disp]);
        }
      }
      edgeCache.set(cacheKey, pts);
    }

    const ordered = reversed ? [...pts].reverse() : pts;
    const origMidX = (a[0] + b[0]) * 0.5;
    const origMidY = (a[1] + b[1]) * 0.5;
    const origNx = -dy / len;
    const origNy = dx / len;
    if (out.length === 0) out.push([ordered[0][0], ordered[0][1]]);
    for (let i = 1; i < ordered.length; i++) {
      out.push([ordered[i][0], ordered[i][1]]);
      metas.push({
        a: ordered[i - 1],
        b: ordered[i],
        origMidX,
        origMidY,
        origNx,
        origNy,
        isWarped: true,
      });
    }
  }
  return { ring: out, metas };
}

  for (let s = 0; s < n; s++) {
    const seed = rawSeeds[s];
    const [sLon, sLat] = resolvedLonLat[s];
    const [sx, sy] = workPts[s];
    const rawCellRing = voronoi.cellPolygon(s) as Ring | null;
    if (!rawCellRing || rawCellRing.length < 4) {
      throw new Error(`[${pack}] Empty Voronoi cell for state ${s} (${seed.name})`);
    }
    const { ring: cellRing, metas: cellMetas } = warpVoronoiCellRing(rawCellRing, !isStereo);
    const cbb = polyBbox(cellRing);

    const localPolys: Poly[] = [];
    for (let i = 0; i < indexed.length; i++) {
      const item = indexed[i];
      if (item.bbox[2] < cbb[0] || item.bbox[0] > cbb[2] || item.bbox[3] < cbb[1] || item.bbox[1] > cbb[3]) {
        continue;
      }
      localPolys.push(item.poly);
    }

    let clippedMp: MultiPolygon = [];
    if (localPolys.length > 0) {
      try {
        clippedMp = polygonClipping.intersection([[cellRing]] as any, localPolys as any) as MultiPolygon;
      } catch {
        const rescued: MultiPolygon = [];
        for (const lp of localPolys) {
          try {
            const sub = polygonClipping.intersection([[cellRing]] as any, [lp] as any) as MultiPolygon;
            for (const sp of sub) rescued.push(sp);
          } catch {
            // Skip malformed sliver
          }
        }
        clippedMp = rescued;
      }
    }

    // Minimal fallback patch only for microscopic atolls missing even from raw 10m
    if (clippedMp.length === 0) {
      fallbackPatches++;
      console.log(`  [fallback-patch] ${pack}: ${seed.name} (${sLon}, ${sLat})`);
      const r = isStereo ? 0.015 : 0.35;
      const patch: Ring = [];
      for (let k = 0; k <= 10; k++) {
        const a = (k / 10) * Math.PI * 2;
        patch.push([sx + Math.cos(a) * r, sy + Math.sin(a) * r * (isStereo ? 1.0 : 0.85)]);
      }
      clippedMp = [[patch]];
    }

    let areaSumKm2 = 0;
    let emittedTris = 0;

    for (const poly of clippedMp) {
      const outer = poly[0];
      if (!outer || outer.length < 4) continue;
      const a = Math.abs(ringAreaSigned(outer));
      if (a < minAreaPoly) continue;

      if (isStereo) {
        // Approximate area on sphere from stereographic scale factor (1 + r^2/4)^-2 * R^2
        const r2 = sx * sx + sy * sy;
        const sf = 1 / (1 + r2 * 0.25);
        areaSumKm2 += a * (EARTH_R_KM * sf) ** 2;
      } else {
        areaSumKm2 += a * 12300 * Math.max(0.22, Math.cos(sLat * DEG2RAD));
      }

      const coords: number[] = [];
      const holeIdx: number[] = [];
      const emitRing = (ring: Ring) => {
        const len =
          ring.length > 1 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1]
            ? ring.length - 1
            : ring.length;
        for (let i = 0; i < len; i++) {
          coords.push(ring[i][0], ring[i][1]);
        }
      };
      emitRing(outer);
      for (let h = 1; h < poly.length; h++) {
        if (!poly[h] || poly[h].length < 4) continue;
        holeIdx.push(coords.length / 2);
        emitRing(poly[h]);
      }

      const tris = earcut(coords, holeIdx.length ? holeIdx : undefined, 2);
      if (tris.length < 3) continue;

      const baseV = vertices.length / 3;
      const vCount = coords.length / 2;
      for (let i = 0; i < vCount; i++) {
        const [vLon, vLat] = workXYToLonLat(pack, coords[i * 2], coords[i * 2 + 1]);
        const [vx, vy, vz] = lonLatToUnit3D(vLon, vLat);
        vertices.push(vx, vy, vz);
        lonLat.push(vLon * DEG2RAD, vLat * DEG2RAD);
        vertexLocId.push(s);
        vertexStateId.push(s);
      }
      for (let i = 0; i < tris.length; i += 3) {
        const [a0, a1, a2] = orientTriangleOutward(
          vertices,
          baseV + tris[i],
          baseV + tris[i + 1],
          baseV + tris[i + 2],
        );
        triIndices.push(a0, a1, a2);
        emittedTris++;
      }

      // Emit border segments (inter-state vs coast)
      for (let rIdx = 0; rIdx < poly.length; rIdx++) {
        const ring = poly[rIdx];
        if (!ring || ring.length < 4) continue;
        for (let i = 0; i < ring.length - 1; i++) {
          const p0 = ring[i];
          const p1 = ring[i + 1];
          if (p0[0] === p1[0] && p0[1] === p1[1]) continue;
          const [l0Lon, l0Lat] = workXYToLonLat(pack, p0[0], p0[1]);
          const [l1Lon, l1Lat] = workXYToLonLat(pack, p1[0], p1[1]);
          const [x0, y0, z0] = lonLatToUnit3D(l0Lon, l0Lat);
          const [x1, y1, z1] = lonLatToUnit3D(l1Lon, l1Lat);
          const mx = (p0[0] + p1[0]) * 0.5;
          const my = (p0[1] + p1[1]) * 0.5;
          let onCell = false;
          let matchedMeta: WarpedEdgeMeta | null = null;
          if (rIdx === 0) {
            for (let c = 0; c < cellMetas.length; c++) {
              const m = cellMetas[c];
              if (distToSegment(mx, my, m.a[0], m.a[1], m.b[0], m.b[1]) < cellEdgeEps) {
                onCell = true;
                matchedMeta = m;
                break;
              }
            }
          }
          if (onCell && matchedMeta) {
            // Probe neighbor off the ORIGINAL unwarped Voronoi edge so curved excursions never flip back to self!
            const probeX = matchedMeta.origMidX + (matchedMeta.origMidX - sx) * neighborProbe;
            const probeY = matchedMeta.origMidY + (matchedMeta.origMidY - sy) * neighborProbe;
            const nb = delaunay.find(probeX, probeY, s);
            if (nb >= 0 && nb !== s) {
              stateBorders.push(x0, y0, z0, x1, y1, z1);
              stateBorderPairs.push(Math.min(s, nb), Math.max(s, nb));
              locBorders.push(x0, y0, z0, x1, y1, z1);
            } else {
              coastBorders.push(x0, y0, z0, x1, y1, z1);
              stateCoastal[s] = 1;
            }
          } else {
            coastBorders.push(x0, y0, z0, x1, y1, z1);
            stateCoastal[s] = 1;
          }
        }
      }
    }

    // Guarantee every state has at least 1 triangle (only if every sliver was sub-threshold)
    if (emittedTris === 0) {
      fallbackPatches++;
      const r = isStereo ? 0.012 : 0.25;
      const baseV = vertices.length / 3;
      const cLL = workXYToLonLat(pack, sx, sy);
      const [cx, cy, cz] = lonLatToUnit3D(cLL[0], cLL[1]);
      vertices.push(cx, cy, cz);
      lonLat.push(cLL[0] * DEG2RAD, cLL[1] * DEG2RAD);
      vertexLocId.push(s);
      vertexStateId.push(s);
      const segs = 8;
      for (let k = 0; k < segs; k++) {
        const a = (k / segs) * Math.PI * 2;
        const [vLon, vLat] = workXYToLonLat(pack, sx + Math.cos(a) * r, sy + Math.sin(a) * r * (isStereo ? 1 : 0.85));
        const [vx, vy, vz] = lonLatToUnit3D(vLon, vLat);
        vertices.push(vx, vy, vz);
        lonLat.push(vLon * DEG2RAD, vLat * DEG2RAD);
        vertexLocId.push(s);
        vertexStateId.push(s);
      }
      for (let k = 0; k < segs; k++) {
        const i1 = baseV + 1 + k;
        const i2 = baseV + 1 + ((k + 1) % segs);
        const [a0, a1, a2] = orientTriangleOutward(vertices, baseV, i1, i2);
        triIndices.push(a0, a1, a2);
      }
      stateCoastal[s] = 1;
      areaSumKm2 = 450;
    }

    const terrain = classifyTerrain(pack, sLon, sLat, seed.biome);
    const coastal = pack === 'antarctica' ? s.name !== 'South Pole Plateau' : Boolean(seed.harbor) || stateCoastal[s] === 1;
    const harborQuality = pack === 'antarctica' ? 0 : seed.harbor ?? (coastal ? 0.58 : 0);
    const c3d = lonLatToUnit3D(sLon, sLat);
    const rgoGoodId =
      pack === 'antarctica'
        ? -1
        : terrain === 'forest'
          ? 1
          : terrain === 'mountains'
            ? 3
            : terrain === 'hills'
              ? 2
              : 0;

    // Assign exact numeric owner ID: 93 + worldPolitiesIndex (or -1 for antarctica_unclaimed)
    // AND keep `initialCountryId` as the string polity key so worldMerge.ts / renderer / wasmBridge all work!
    const isUnclaimed = seed.owner === ANTARCTICA_UNCLAIMED_OWNER;
    const polIdx = polityIdxByKey.get(seed.owner);
    if (!isUnclaimed && polIdx === undefined) {
      throw new Error(`[${pack}] Unknown polity owner key "${seed.owner}" on state "${seed.name}"`);
    }
    const numericOwner = isUnclaimed ? -1 : WORLD_COUNTRY_START_ID + polIdx!;

    states.push({
      id: s,
      name: seed.name,
      lon: sLon,
      lat: sLat,
      centroid3d: [Number(c3d[0].toFixed(6)), Number(c3d[1].toFixed(6)), Number(c3d[2].toFixed(6))],
      areaKm2: Math.max(400, Math.round(areaSumKm2 || 12000)),
      terrain,
      coastal,
      harborQuality,
      riverId: (seed.river ?? null) as StateNode['riverId'],
      resources: buildStateResources(pack, terrain, coastal, Boolean(seed.river), sLon, sLat),
      initialCountryId: seed.owner,
      owner: numericOwner,
      isCityState: Boolean(seed.city),
      locationIds: [s],
    });

    locations.push({
      id: s,
      name: seed.name,
      stateId: s,
      lon: sLon,
      lat: sLat,
      centroid3d: [Number(c3d[0].toFixed(6)), Number(c3d[1].toFixed(6)), Number(c3d[2].toFixed(6))],
      areaKm2: Math.max(400, Math.round(areaSumKm2 || 12000)),
      terrain,
      coastal,
      harborQuality,
      rgoGoodId,
      isCityState: Boolean(seed.city),
    });
  }

  // ── Adjacency Edges (Delaunay + island/oceanic guarantees, zero orphans) ──
  const idByName = new Map<string, number>();
  for (const st of states) idByName.set(st.name, st.id);

  const edgeMap = new Map<string, GraphEdge>();
  const addEdge = (a: number, b: number, kind: EdgeKind, label?: string) => {
    if (a === b || a < 0 || b < 0 || a >= n || b >= n) return;
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    const key = `${lo}:${hi}`;
    if (edgeMap.has(key)) return;
    const dKm = Math.round(haversineKm(states[lo].lon, states[lo].lat, states[hi].lon, states[hi].lat));
    const tMult =
      kind === 'sea'
        ? 1.25
        : kind === 'strait'
          ? 1.08
          : kind === 'river'
            ? 0.94
            : 1.0 + (states[lo].terrain === 'mountains' || states[hi].terrain === 'mountains' ? 0.25 : 0);
    edgeMap.set(key, {
      from: lo,
      to: hi,
      distanceKm: Math.max(25, dKm),
      terrainMultiplier: Number(tMult.toFixed(3)),
      kind,
      ...(label ? { label } : {}),
    });
  };

  const maxLandDist = pack === 'antarctica' ? 2200 : pack === 'oceania' ? 950 : 1050;
  const maxDelaunayDist = pack === 'oceania' ? 4200 : pack === 'antarctica' ? 3200 : 2100;
  for (let i = 0; i < n; i++) {
    for (const j of delaunay.neighbors(i)) {
      if (j <= i) continue;
      const d = haversineKm(states[i].lon, states[i].lat, states[j].lon, states[j].lat);
      if (d > maxDelaunayDist) continue;
      const sameRiver = states[i].riverId && states[i].riverId === states[j].riverId;
      const bothCoastal = states[i].coastal && states[j].coastal;
      if (pack === 'antarctica') {
        const isIsland = /South Georgia|South Orkney|South Shetland/.test(states[i].name + states[j].name);
        addEdge(i, j, isIsland ? 'sea' : 'land');
      } else if (d > maxLandDist || (pack === 'oceania' && d > 650 && bothCoastal)) {
        if (bothCoastal) addEdge(i, j, 'sea');
      } else {
        addEdge(
          i,
          j,
          sameRiver ? 'river' : bothCoastal && d > 520 ? 'strait' : 'land',
          sameRiver ? (states[i].riverId ?? undefined) : undefined,
        );
      }
    }
  }

  // Zero orphans & single connected component inside pack
  const ensureConnected = () => {
    const parent = new Int32Array(n);
    for (let i = 0; i < n; i++) parent[i] = i;
    const find = (x: number): number => {
      while (parent[x] !== x) {
        parent[x] = parent[parent[x]];
        x = parent[x];
      }
      return x;
    };
    const unite = (a: number, b: number) => {
      const ra = find(a);
      const rb = find(b);
      if (ra !== rb) parent[ra] = rb;
    };
    for (const e of edgeMap.values()) unite(e.from, e.to);
    while (true) {
      const roots = new Map<number, number[]>();
      for (let i = 0; i < n; i++) {
        const r = find(i);
        const arr = roots.get(r);
        if (arr) arr.push(i);
        else roots.set(r, [i]);
      }
      if (roots.size <= 1) break;
      const comps = Array.from(roots.values());
      let bestA = -1;
      let bestB = -1;
      let bestD = Infinity;
      const mainComp = comps[0];
      for (let c = 1; c < comps.length; c++) {
        for (const a of comps[c]) {
          for (const b of mainComp) {
            const d = haversineKm(states[a].lon, states[a].lat, states[b].lon, states[b].lat);
            if (d < bestD) {
              bestD = d;
              bestA = a;
              bestB = b;
            }
          }
        }
      }
      if (bestA < 0 || bestB < 0) break;
      addEdge(bestA, bestB, 'sea');
      unite(bestA, bestB);
    }
  };
  ensureConnected();

  // ── Cross-Continent Stitch Edges ──
  const stitchEdges: WorldStitchEdgeSpec[] = [];
  for (const sd of PACK_STITCHES[pack]) {
    const srcId = idByName.get(sd.stateName);
    const tgt = externalStateLookup.get(`${sd.targetPack}:${sd.targetStateName}`);
    if (srcId === undefined || !tgt) {
      console.warn(`[warn] [${pack}] Unresolved stitch: ${sd.stateName} -> ${sd.targetPack}:${sd.targetStateName}`);
      continue;
    }
    const st = states[srcId];
    stitchEdges.push({
      stateId: srcId,
      stateName: sd.stateName,
      targetPack: sd.targetPack,
      targetStateName: sd.targetStateName,
      kind: sd.kind,
      distanceKm: Math.max(20, Math.round(haversineKm(st.lon, st.lat, tgt.lon, tgt.lat))),
      label: sd.label,
    });
  }

  // ── Curated Roads v2 (MST + sparse historic trunks + sparse regional loops; EMPTY for Antarctica!) ──
  const edges = Array.from(edgeMap.values()).sort((a, b) => a.from - b.from || a.to - b.to);
  const corridors: RoadCorridor[] = [];

  if (pack !== 'antarctica') {
    const landCandidates = edges
      .filter((e) => e.kind === 'land' || e.kind === 'river')
      .map((e) => ({
        from: e.from,
        to: e.to,
        lengthKm: e.distanceKm,
        weight: e.distanceKm * Math.max(0.75, e.terrainMultiplier),
      }))
      .sort((a, b) => a.weight - b.weight);

    const parent = new Int32Array(n);
    for (let i = 0; i < n; i++) parent[i] = i;
    const find = (x: number): number => {
      while (parent[x] !== x) {
        parent[x] = parent[parent[x]];
        x = parent[x];
      }
      return x;
    };

    const adj = Array.from({ length: n }, () => [] as number[]);
    const addedKeys = new Set<string>();
    const addCorridor = (from: number, to: number, lengthKm: number, tier: 1 | 2) => {
      const lo = Math.min(from, to);
      const hi = Math.max(from, to);
      const k = `${lo}:${hi}`;
      if (addedKeys.has(k)) return;
      addedKeys.add(k);
      adj[lo].push(hi);
      adj[hi].push(lo);
      const ax = isPacific ? toPacificLon(states[lo].lon) : states[lo].lon;
      const ay = states[lo].lat;
      const bx = isPacific ? toPacificLon(states[hi].lon) : states[hi].lon;
      const by = states[hi].lat;
      const mx = (ax + bx) * 0.5;
      const my = (ay + by) * 0.5;
      const dx = bx - ax;
      const dy = by - ay;
      const d = Math.hypot(dx, dy) || 1;
      const h = ((lo * 73856093) ^ (hi * 19349663)) >>> 0;
      const sign = (h & 1) === 0 ? 1 : -1;
      const wobble = Math.min(0.14, d * 0.06) * (0.45 + ((h >> 4) % 55) / 100) * sign;
      const px = (-dy / d) * wobble;
      const py = (dx / d) * wobble;
      const fmtLon = (v: number) => Number((isPacific ? normalizeLon(v) : v).toFixed(3));
      const pts: Array<[number, number]> = [
        [fmtLon(ax), Number(ay.toFixed(3))],
        [fmtLon(ax + (mx + px - ax) * 0.58), Number((ay + (my + py - ay) * 0.58).toFixed(3))],
        [fmtLon(mx + px), Number((my + py).toFixed(3))],
        [fmtLon(bx + (mx + px - bx) * 0.58), Number((by + (my + py - by) * 0.58).toFixed(3))],
        [fmtLon(bx), Number(by.toFixed(3))],
      ];
      corridors.push({ from: lo, to: hi, lengthKm: Math.max(10, Math.round(lengthKm)), tier, points: pts });
    };

    // 1. MST over land/river edges
    for (const c of landCandidates) {
      const ra = find(c.from);
      const rb = find(c.to);
      if (ra !== rb) {
        parent[ra] = rb;
        addCorridor(c.from, c.to, c.lengthKm, 1);
      }
    }

    const hasShortPath = (u: number, v: number): boolean => {
      for (const n1 of adj[u]) {
        if (n1 === v) return true;
        for (const n2 of adj[n1]) {
          if (n2 === v) return true;
        }
      }
      return false;
    };

    // 2. Historic trunk corridors (tier 2)
    const trunkKeys = new Set<string>();
    for (const stops of PACK_TRUNKS[pack]) {
      for (let i = 0; i < stops.length - 1; i++) {
        const a = idByName.get(stops[i]);
        const b = idByName.get(stops[i + 1]);
        if (a === undefined || b === undefined || a === b) continue;
        const lo = Math.min(a, b);
        const hi = Math.max(a, b);
        trunkKeys.add(`${lo}:${hi}`);
        const dKm = haversineKm(states[lo].lon, states[lo].lat, states[hi].lon, states[hi].lat);
        if (!addedKeys.has(`${lo}:${hi}`) && !hasShortPath(lo, hi) && dKm <= 1250) {
          addCorridor(lo, hi, dKm, 2);
        }
      }
    }
    for (const c of corridors) {
      if (trunkKeys.has(`${c.from}:${c.to}`)) c.tier = 2;
    }

    // 3. Sparse short regional loops (zero spiderweb!)
    const maxLoops = Math.min(28, Math.floor(n * 0.14));
    let extra = 0;
    for (const c of landCandidates) {
      if (extra >= maxLoops) break;
      if (c.lengthKm > 620) continue;
      const lo = Math.min(c.from, c.to);
      const hi = Math.max(c.from, c.to);
      if (addedKeys.has(`${lo}:${hi}`) || hasShortPath(lo, hi)) continue;
      addCorridor(lo, hi, c.lengthKm, 1);
      extra++;
    }
  }

  // ── Pack EGM3 Binary (exact byte-for-byte layout matching build-asia.ts & parseEgmMesh) ──
  const vCount = vertices.length / 3;
  const tCount = triIndices.length;
  const lbCount = locBorders.length / 3;
  const sbCount = stateBorders.length / 3;
  const cbCount = coastBorders.length / 3;
  const sbSegCount = stateBorderPairs.length / 2;

  const offVerts = 36;
  const offLonLat = offVerts + vCount * 12;
  const offLocId = offLonLat + vCount * 8;
  const offStateId = align4(offLocId + vCount * 2);
  const offTris = align4(offStateId + vCount * 2);
  const offLocB = offTris + tCount * 4;
  const offStateB = offLocB + lbCount * 12;
  const offStatePairs = offStateB + sbCount * 12;
  const offCoastB = align4(offStatePairs + sbSegCount * 4);
  const totalBytes = offCoastB + cbCount * 12;

  const buf = Buffer.alloc(totalBytes);
  buf.write('EGM3', 0, 'ascii');
  buf.writeUInt32LE(1, 4);
  buf.writeUInt32LE(vCount, 8);
  buf.writeUInt32LE(tCount, 12);
  buf.writeUInt32LE(lbCount, 16);
  buf.writeUInt32LE(sbCount, 20);
  buf.writeUInt32LE(cbCount, 24);
  buf.writeUInt32LE(locations.length, 28);
  buf.writeUInt32LE(states.length, 32);

  new Float32Array(buf.buffer, buf.byteOffset + offVerts, vertices.length).set(vertices);
  new Float32Array(buf.buffer, buf.byteOffset + offLonLat, lonLat.length).set(lonLat);
  new Uint16Array(buf.buffer, buf.byteOffset + offLocId, vertexLocId.length).set(vertexLocId);
  new Uint16Array(buf.buffer, buf.byteOffset + offStateId, vertexStateId.length).set(vertexStateId);
  new Uint32Array(buf.buffer, buf.byteOffset + offTris, triIndices.length).set(triIndices);
  new Float32Array(buf.buffer, buf.byteOffset + offLocB, locBorders.length).set(locBorders);
  new Float32Array(buf.buffer, buf.byteOffset + offStateB, stateBorders.length).set(stateBorders);
  new Uint16Array(buf.buffer, buf.byteOffset + offStatePairs, stateBorderPairs.length).set(stateBorderPairs);
  new Float32Array(buf.buffer, buf.byteOffset + offCoastB, coastBorders.length).set(coastBorders);

  fs.writeFileSync(path.join(OUT_DIR, `${pack}-globe-mesh.bin`), buf);
  fs.writeFileSync(path.join(OUT_DIR, `${pack}-locations.json`), JSON.stringify({ version: 1, locations }));
  fs.writeFileSync(
    path.join(OUT_DIR, `${pack}-graph.json`),
    JSON.stringify({
      version: 4,
      states,
      edges,
      rivers: PACK_RIVERS[pack],
      stitchEdges,
    }),
  );
  fs.writeFileSync(path.join(OUT_DIR, `${pack}-roads.json`), JSON.stringify({ version: 2, corridors }));

  const dt = ((performance.now() - t0) / 1000).toFixed(2);
  console.log(
    `[ok] ${pack.padEnd(10)} | mesh=${(buf.byteLength / 1e6).toFixed(2)} MB | verts=${vCount} tris=${tCount / 3} | states=${states.length} edges=${edges.length} stitches=${stitchEdges.length} rivers=${PACK_RIVERS[pack].length} roads=${corridors.length} | nudged=${nudged} wet=${stillWet} fallback=${fallbackPatches} | ${dt}s`,
  );
}

function main() {
  const tAll = performance.now();
  const polityIdxByKey = new Map<string, number>(WORLD_POLITIES.map((p, i) => [p.key, i]));

  // Build lookup table of ALL target state coordinates (Europe, Asia, + new packs) for stitch distances
  const externalStateLookup = new Map<string, { lon: number; lat: number }>();
  const euGraph = JSON.parse(fs.readFileSync(path.join(OUT_DIR, 'europe-graph.json'), 'utf8')) as { states: StateNode[] };
  for (const s of euGraph.states) externalStateLookup.set(`europe:${s.name}`, { lon: s.lon, lat: s.lat });
  const asGraph = JSON.parse(fs.readFileSync(path.join(OUT_DIR, 'asia-graph.json'), 'utf8')) as { states: StateNode[] };
  for (const s of asGraph.states) externalStateLookup.set(`asia:${s.name}`, { lon: s.lon, lat: s.lat });

  const packs: WorkingPack[] = ['africa', 'namerica', 'samerica', 'oceania', 'antarctica'];
  for (const p of packs) {
    for (const s of WORLD_STATE_SEEDS_BY_PACK[p]) {
      externalStateLookup.set(`${p}:${s.name}`, { lon: s.lon, lat: s.lat });
    }
  }

  console.log('[info] Loading & partitioning world-atlas/countries-10m.json ...');
  const allPolys = loadAllPackPolygons();
  for (const p of packs) {
    console.log(`[info]   ${p.padEnd(10)}: ${allPolys[p].length} clipped 10m polygons`);
  }

  for (const p of packs) {
    bakePack(p, allPolys[p], polityIdxByKey, externalStateLookup);
  }

  console.log(`[done] All 5 global packs baked in ${((performance.now() - tAll) / 1000).toFixed(2)}s`);
}

main();
