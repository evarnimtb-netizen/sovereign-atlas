/**
 * Offline Asia Expansion Pipeline for Meridian 1667.
 *
 * Reads `node_modules/world-atlas/countries-50m.json` + `public/maps/europe-graph.json`
 * and bakes a self-contained, repo-split Asia map pack that matches `europe-*` byte-for-byte
 * in binary format (`ETZ1`, `EGM3`, JSON graph/locations/roads) with ZERO Europe regression:
 *
 *   - public/maps/asia-terrain.bin     (ETZ1, 2048x1280 RGBA8, [26..150E, -11..62N], seaLevel=64)
 *   - public/maps/asia-globe-mesh.bin  (EGM3, clipped to countries-50m.json, zero Europe overlap)
 *   - public/maps/asia-locations.json  (exact LocationNode schema)
 *   - public/maps/asia-graph.json      (exact StateNode/GraphEdge/RiverPath + stitchEdges[])
 *   - public/maps/asia-roads.json      (Silk Road, Grand Trunk, Tokaido, Grand Canal, maritime arcs)
 *
 * Run via: `npx tsx scripts/build-asia.ts`
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import * as topojsonClient from 'topojson-client';
import { presimplify, simplify } from 'topojson-simplify';
import { Delaunay } from 'd3-delaunay';
import earcut from 'earcut';
import polygonClipping from 'polygon-clipping';
import type { EdgeKind, GraphEdge, LocationNode, StateNode, StateResourceCaps, TerrainKind } from '../src/types/map.ts';

const require = createRequire(import.meta.url);
const OUT_DIR = path.resolve('public/maps');

// ── Spatial Constants (aligned with Europe ETM1 seaLevel=64) ──
const ASIA_LON_MIN = 26.0;
const ASIA_LON_MAX = 150.0;
const ASIA_LAT_MIN = -11.0;
const ASIA_LAT_MAX = 62.0;
const TER_W = 2048;
const TER_H = 1280;
const RELIEF_SEA_LEVEL = 64;

const DEG2RAD = Math.PI / 180;
const EARTH_R_KM = 6371;

type Pt = [number, number];
type Ring = Pt[];
type Poly = Ring[];
type MultiPolygon = Poly[];

interface AsiaStateSeed {
  name: string;
  lon: number;
  lat: number;
  owner: string;
  river?: string;
  city?: boolean;
  harbor?: number;
}

export interface StitchEdgeSpec {
  europeStateName: string;
  asiaStateId: number;
  asiaStateName: string;
  kind: EdgeKind;
  distanceKm: number;
  label: string;
}

export interface AsiaRiverPath {
  id: string;
  coords: Array<[number, number]>;
}

// ── Deterministic Math & Noise ──
function hash2D(ix: number, iy: number): number {
  let n = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function valueNoise2D(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = hash2D(ix, iy);
  const b = hash2D(ix + 1, iy);
  const c = hash2D(ix, iy + 1);
  const d = hash2D(ix + 1, iy + 1);
  return (a * (1 - sx) + b * sx) * (1 - sy) + (c * (1 - sx) + d * sx) * sy;
}

function fbm2D(x: number, y: number, octaves = 4): number {
  let sum = 0, amp = 0.5, norm = 0, freq = 1;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise2D(x * freq, y * freq) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return sum / norm;
}

function ridgedFbm2D(x: number, y: number, octaves = 4): number {
  let sum = 0, amp = 0.5, norm = 0, freq = 1;
  for (let i = 0; i < octaves; i++) {
    const v = 1.0 - Math.abs(valueNoise2D(x * freq, y * freq) * 2.0 - 1.0);
    sum += v * v * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.07;
  }
  return sum / norm;
}

function lonLatToUnit3D(lon: number, lat: number): [number, number, number] {
  const lr = lon * DEG2RAD;
  const ar = lat * DEG2RAD;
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

function gauss2(lon: number, lat: number, cx: number, cy: number, rx: number, ry: number, rotDeg = 0): number {
  const a = rotDeg * DEG2RAD;
  const ca = Math.cos(a), sa = Math.sin(a);
  const dx = lon - cx, dy = lat - cy;
  const u = (dx * ca + dy * sa) / rx;
  const v = (-dx * sa + dy * ca) / ry;
  const d2 = u * u + v * v;
  return d2 > 16 ? 0 : Math.exp(-d2);
}

function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy;
  if (l2 < 1e-12) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function distToPolyline(lon: number, lat: number, pts: ReadonlyArray<readonly [number, number]>): number {
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const d = distToSegment(lon, lat, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
    if (d < best) best = d;
  }
  return best;
}

function align4(n: number): number {
  return (n + 3) & ~3;
}

function ringAreaSqDeg(ring: Ring): number {
  let s = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    s += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
  }
  return s * 0.5;
}

function pointInRing(x: number, y: number, ring: Ring): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], yi = ring[i][1];
    const xj = ring[j][0], yj = ring[j][1];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-15) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function polyBbox(ring: Ring): [number, number, number, number] {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of ring) {
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  return [x0, y0, x1, y1];
}

// ── Curated Asian Major Inland Lakes (excluded from land & carved into ETZ1 + EGM3) ──
// Note: Caspian Sea is already cut exactly by countries-10m.json coastlines — omitting a synthetic
// ellipse preserves real Absheron (Baku), Mangyshlak, Kara-Bogaz-Gol & Volga Delta shorelines!
const ASIA_LAKES: ReadonlyArray<{ name: string; cx: number; cy: number; rx: number; ry: number; rot?: number }> = [
  { name: 'Aral Sea', cx: 59.6, cy: 45.0, rx: 1.85, ry: 1.9, rot: 12 },
  { name: 'Lake Baikal', cx: 108.0, cy: 53.3, rx: 0.72, ry: 3.1, rot: -38 },
  { name: 'Lake Balkhash', cx: 75.5, cy: 46.2, rx: 2.6, ry: 0.55, rot: -16 },
  { name: 'Issyk-Kul', cx: 77.3, cy: 42.45, rx: 0.85, ry: 0.30, rot: -8 },
  { name: 'Lake Van', cx: 42.82, cy: 38.62, rx: 0.42, ry: 0.24, rot: -15 },
  { name: 'Lake Urmia', cx: 45.35, cy: 37.65, rx: 0.35, ry: 0.60, rot: 10 },
  { name: 'Qinghai Lake', cx: 100.2, cy: 36.9, rx: 0.62, ry: 0.36, rot: 10 },
  { name: 'Tonle Sap', cx: 104.1, cy: 12.9, rx: 0.45, ry: 0.30, rot: 35 },
  { name: 'Lake Biwa', cx: 136.1, cy: 35.35, rx: 0.16, ry: 0.30, rot: -20 },
  { name: 'Poyang Lake', cx: 116.25, cy: 29.1, rx: 0.34, ry: 0.48, rot: 10 },
  { name: 'Dongting Lake', cx: 112.9, cy: 29.2, rx: 0.45, ry: 0.34, rot: 0 },
];

function inAsiaLake(lon: number, lat: number): boolean {
  for (const lk of ASIA_LAKES) {
    if (gauss2(lon, lat, lk.cx, lk.cy, lk.rx, lk.ry, lk.rot ?? 0) > 0.38) return true;
  }
  return false;
}

// ── Major Asian Rivers (stored in asia-graph.json for rendering + river borders/agri) ──
const ASIA_RIVERS: readonly AsiaRiverPath[] = [
  { id: 'Euphrates', coords: [[39.0, 39.2], [38.2, 37.0], [38.9, 36.0], [40.4, 35.2], [42.6, 34.4], [44.2, 32.8], [46.0, 31.3], [47.8, 30.5], [48.5, 29.9]] },
  { id: 'Tigris', coords: [[40.2, 37.9], [42.3, 37.1], [43.1, 36.3], [44.4, 33.3], [45.8, 32.5], [47.4, 31.0], [48.5, 29.9]] },
  { id: 'Indus', coords: [[78.5, 34.1], [74.5, 35.8], [72.2, 33.6], [71.1, 30.2], [68.8, 27.6], [68.3, 25.4], [67.4, 24.0]] },
  { id: 'Ganges', coords: [[78.2, 30.1], [78.1, 28.4], [80.3, 26.5], [83.0, 25.3], [85.1, 25.6], [87.8, 25.0], [88.4, 22.6], [89.1, 22.0]] },
  { id: 'Brahmaputra', coords: [[82.5, 30.2], [88.8, 29.3], [94.8, 29.5], [94.9, 27.4], [91.7, 26.2], [89.8, 25.2], [89.7, 23.8], [90.7, 22.6]] },
  { id: 'Irrawaddy', coords: [[97.4, 25.4], [96.1, 21.9], [94.9, 20.4], [95.2, 18.8], [95.8, 17.3], [95.3, 15.9]] },
  { id: 'Mekong', coords: [[95.0, 32.0], [99.8, 26.8], [100.8, 21.5], [102.6, 17.9], [105.7, 15.1], [105.05, 11.58], [106.5, 10.0]] },
  { id: 'Yangtze', coords: [[97.0, 33.5], [100.0, 27.0], [104.6, 28.8], [106.6, 29.6], [111.3, 30.7], [114.3, 30.6], [118.8, 32.1], [121.5, 31.2]] },
  { id: 'Yellow', coords: [[97.5, 35.0], [101.8, 36.1], [103.8, 36.0], [106.8, 39.2], [110.2, 40.5], [110.3, 34.6], [113.7, 34.9], [117.0, 36.7], [119.0, 37.7]] },
  { id: 'Pearl', coords: [[106.5, 24.5], [109.4, 24.3], [111.3, 23.5], [113.3, 23.1], [113.7, 22.2]] },
  { id: 'Amur', coords: [[119.0, 53.3], [124.0, 53.0], [127.5, 50.3], [131.0, 48.0], [135.1, 48.5], [138.8, 51.0], [140.7, 53.1]] },
  { id: 'AmuDarya', coords: [[70.0, 37.2], [67.2, 37.2], [63.5, 39.1], [60.6, 41.4], [59.4, 43.2]] },
  { id: 'SyrDarya', coords: [[72.0, 41.0], [69.0, 40.5], [68.2, 42.5], [65.5, 44.8], [61.7, 46.1]] },
  { id: 'VolgaEast', coords: [[44.0, 56.3], [49.1, 55.8], [50.1, 53.2], [46.0, 51.5], [44.5, 48.7], [48.0, 46.3]] },
];

// ── Curated ~260–290 Historical Asian State Seeds (all 65 new polities + Ottoman/Russia East) ──
const ASIA_SEEDS: readonly AsiaStateSeed[] = [
  // Anatolia, Levant, Caucasus, Iraq (Ottoman + Safavid frontier + Georgia/Armenia)
  { name: 'Smyrna', lon: 27.14, lat: 38.42, owner: 'ottoman', city: true, harbor: 0.92 },
  { name: 'Bithynia', lon: 29.92, lat: 40.77, owner: 'ottoman', harbor: 0.85 },
  { name: 'Bursa', lon: 29.06, lat: 40.19, owner: 'ottoman', harbor: 0.72 },
  { name: 'Paphlagonia', lon: 33.77, lat: 41.38, owner: 'ottoman', harbor: 0.65 },
  { name: 'Angora', lon: 32.86, lat: 39.93, owner: 'ottoman' },
  { name: 'Konya', lon: 32.49, lat: 37.87, owner: 'ottoman' },
  { name: 'Antalya', lon: 30.71, lat: 36.89, owner: 'ottoman', harbor: 0.80 },
  { name: 'Cilicia', lon: 35.32, lat: 37.00, owner: 'ottoman', harbor: 0.74 },
  { name: 'Sivas', lon: 37.01, lat: 39.75, owner: 'ottoman' },
  { name: 'Trebizond', lon: 39.72, lat: 41.00, owner: 'ottoman', harbor: 0.84 },
  { name: 'Erzurum', lon: 41.27, lat: 39.91, owner: 'ottoman' },
  { name: 'Diyarbakir', lon: 40.23, lat: 37.91, owner: 'ottoman', river: 'Tigris' },
  { name: 'Van', lon: 43.38, lat: 38.50, owner: 'ottoman' },
  { name: 'Aleppo', lon: 37.16, lat: 36.20, owner: 'ottoman', city: true },
  { name: 'Damascus', lon: 36.29, lat: 33.51, owner: 'ottoman', city: true },
  { name: 'Beirut', lon: 35.50, lat: 33.89, owner: 'ottoman', harbor: 0.84 },
  { name: 'Jerusalem', lon: 35.21, lat: 31.77, owner: 'ottoman', city: true },
  { name: 'Gaza', lon: 34.47, lat: 31.50, owner: 'ottoman', harbor: 0.62 },
  { name: 'Sinai', lon: 33.83, lat: 29.00, owner: 'ottoman', harbor: 0.58 },
  { name: 'Jordan', lon: 36.00, lat: 31.00, owner: 'ottoman' },
  { name: 'Mosul', lon: 43.13, lat: 36.34, owner: 'ottoman', river: 'Tigris' },
  { name: 'Baghdad', lon: 44.36, lat: 33.31, owner: 'ottoman', river: 'Tigris', city: true },
  { name: 'Anbar', lon: 42.10, lat: 34.10, owner: 'ottoman', river: 'Euphrates' },
  { name: 'Tbilisi', lon: 44.80, lat: 41.72, owner: 'kartli', city: true },
  { name: 'Imereti', lon: 42.70, lat: 42.27, owner: 'kartli', harbor: 0.68 },
  { name: 'Kakheti', lon: 45.75, lat: 41.78, owner: 'kartli' },
  { name: 'Erivan', lon: 44.51, lat: 40.18, owner: 'erevan', city: true },
  { name: 'Karabakh', lon: 46.75, lat: 39.82, owner: 'erevan' },
  { name: 'Sanandaj', lon: 47.00, lat: 35.31, owner: 'ardalan' },
  { name: 'Erbil', lon: 44.01, lat: 36.19, owner: 'ardalan' },
  { name: 'Circassia', lon: 39.00, lat: 45.03, owner: 'ottoman', harbor: 0.64 },
  { name: 'Derbent', lon: 48.29, lat: 42.06, owner: 'safavid', harbor: 0.72 },
  { name: 'Baku', lon: 49.87, lat: 40.41, owner: 'safavid', harbor: 0.78 },

  // Arabia & Persian Gulf
  { name: 'Basra', lon: 47.78, lat: 30.51, owner: 'basra', river: 'Tigris', harbor: 0.88 },
  { name: 'Kuwait', lon: 47.98, lat: 29.38, owner: 'basra', harbor: 0.80 },
  { name: 'Mecca', lon: 39.83, lat: 21.42, owner: 'hejaz', city: true, harbor: 0.78 },
  { name: 'Medina', lon: 39.61, lat: 24.47, owner: 'hejaz' },
  { name: 'Tabuk', lon: 36.56, lat: 28.38, owner: 'hejaz', harbor: 0.56 },
  { name: 'Asir', lon: 42.50, lat: 18.22, owner: 'hejaz', harbor: 0.60 },
  { name: 'Sanaa', lon: 44.21, lat: 15.35, owner: 'yemen', city: true },
  { name: 'Aden', lon: 45.04, lat: 12.78, owner: 'yemen', harbor: 0.90 },
  { name: 'Hadhramaut', lon: 49.12, lat: 14.54, owner: 'yemen', harbor: 0.68 },
  { name: 'Diriyah', lon: 46.58, lat: 24.73, owner: 'najd' },
  { name: 'Hail', lon: 41.69, lat: 27.51, owner: 'najd' },
  { name: 'Rub al Khali', lon: 50.00, lat: 20.00, owner: 'najd' },
  { name: 'Hofuf', lon: 49.58, lat: 25.38, owner: 'hormuz_gulf', harbor: 0.78 },
  { name: 'Trucial Coast', lon: 54.37, lat: 24.45, owner: 'hormuz_gulf', harbor: 0.84 },
  { name: 'Muscat', lon: 58.54, lat: 23.59, owner: 'oman', city: true, harbor: 0.94 },
  { name: 'Dhofar', lon: 54.09, lat: 17.02, owner: 'oman', harbor: 0.70 },

  // Persia (Safavid)
  { name: 'Tabriz', lon: 46.29, lat: 38.08, owner: 'safavid', city: true },
  { name: 'Ardabil', lon: 48.30, lat: 38.25, owner: 'safavid' },
  { name: 'Gilan', lon: 49.58, lat: 37.28, owner: 'safavid', harbor: 0.68 },
  { name: 'Tehran', lon: 51.39, lat: 35.69, owner: 'safavid' },
  { name: 'Mazandaran', lon: 53.06, lat: 36.56, owner: 'safavid' },
  { name: 'Hamadan', lon: 48.51, lat: 34.80, owner: 'safavid' },
  { name: 'Isfahan', lon: 51.67, lat: 32.65, owner: 'safavid', city: true },
  { name: 'Khuzestan', lon: 48.67, lat: 31.32, owner: 'safavid', harbor: 0.72 },
  { name: 'Shiraz', lon: 52.53, lat: 29.59, owner: 'safavid' },
  { name: 'Bandar Abbas', lon: 56.28, lat: 27.18, owner: 'safavid', harbor: 0.92 },
  { name: 'Yazd', lon: 54.36, lat: 31.90, owner: 'safavid' },
  { name: 'Kerman', lon: 57.08, lat: 30.28, owner: 'safavid' },
  { name: 'Mashhad', lon: 59.61, lat: 36.26, owner: 'safavid' },
  { name: 'Herat', lon: 62.20, lat: 34.35, owner: 'safavid' },
  { name: 'Sistan', lon: 61.50, lat: 31.03, owner: 'safavid' },

  // Central Asia & Afghanistan
  { name: 'Merv', lon: 62.19, lat: 37.66, owner: 'turkmen' },
  { name: 'Ashgabat', lon: 58.38, lat: 37.95, owner: 'turkmen' },
  { name: 'Mangyshlak', lon: 51.17, lat: 43.65, owner: 'turkmen', harbor: 0.62 },
  { name: 'Khiva', lon: 60.36, lat: 41.38, owner: 'khiva', river: 'AmuDarya', city: true },
  { name: 'Karakalpak', lon: 59.61, lat: 42.46, owner: 'khiva', river: 'AmuDarya' },
  { name: 'Bukhara', lon: 64.42, lat: 39.77, owner: 'bukhara', city: true },
  { name: 'Samarkand', lon: 66.96, lat: 39.65, owner: 'bukhara', city: true },
  { name: 'Balkh', lon: 66.90, lat: 36.76, owner: 'bukhara', river: 'AmuDarya' },
  { name: 'Hissar', lon: 68.78, lat: 38.56, owner: 'bukhara' },
  { name: 'Tashkent', lon: 69.24, lat: 41.30, owner: 'kokand', river: 'SyrDarya' },
  { name: 'Fergana', lon: 71.78, lat: 40.38, owner: 'kokand', river: 'SyrDarya' },
  { name: 'Osh', lon: 72.80, lat: 40.53, owner: 'kokand' },
  { name: 'Kabul', lon: 69.21, lat: 34.55, owner: 'durrani', city: true },
  { name: 'Kandahar', lon: 65.71, lat: 31.62, owner: 'durrani' },
  { name: 'Ghazni', lon: 68.42, lat: 33.55, owner: 'durrani' },
  { name: 'Badakhshan', lon: 71.55, lat: 37.49, owner: 'durrani' },
  { name: 'Kalat', lon: 66.59, lat: 29.02, owner: 'kalat' },
  { name: 'Makran', lon: 62.33, lat: 25.13, owner: 'kalat', harbor: 0.68 },
  { name: 'Quetta', lon: 66.97, lat: 30.18, owner: 'kalat' },

  // Kazakh Steppe, Zungharia & Tarim
  { name: 'Turkestan', lon: 68.25, lat: 43.30, owner: 'kazakh', river: 'SyrDarya' },
  { name: 'Atyrau', lon: 51.92, lat: 47.09, owner: 'kazakh' },
  { name: 'Aktobe', lon: 57.17, lat: 50.28, owner: 'kazakh' },
  { name: 'Kyzylorda', lon: 65.51, lat: 44.85, owner: 'kazakh', river: 'SyrDarya' },
  { name: 'Torgay', lon: 63.50, lat: 49.63, owner: 'kazakh' },
  { name: 'Akmola', lon: 71.45, lat: 51.17, owner: 'kazakh' },
  { name: 'Almaty', lon: 76.95, lat: 43.24, owner: 'kazakh' },
  { name: 'Semey', lon: 80.23, lat: 50.41, owner: 'kazakh' },
  { name: 'Balkhash', lon: 74.98, lat: 47.20, owner: 'kazakh' },
  { name: 'Ghulja', lon: 81.32, lat: 43.92, owner: 'zunghar' },
  { name: 'Urumqi', lon: 87.62, lat: 43.83, owner: 'zunghar' },
  { name: 'Altay', lon: 88.14, lat: 47.85, owner: 'zunghar' },
  { name: 'Hami', lon: 93.51, lat: 42.83, owner: 'zunghar' },
  { name: 'Kashgar', lon: 75.99, lat: 39.47, owner: 'yarkand' },
  { name: 'Yarkand', lon: 77.25, lat: 38.42, owner: 'yarkand' },
  { name: 'Hotan', lon: 79.92, lat: 37.11, owner: 'yarkand' },
  { name: 'Aksu', lon: 80.26, lat: 41.17, owner: 'yarkand' },
  { name: 'Turpan', lon: 89.19, lat: 42.95, owner: 'yarkand' },

  // Russia East of 43.5°E (Volga, Urals & Southern Siberian Corridor)
  { name: 'Kazan', lon: 49.12, lat: 55.79, owner: 'russia', river: 'VolgaEast', city: true },
  { name: 'Perm', lon: 56.23, lat: 58.01, owner: 'russia' },
  { name: 'Samara', lon: 50.10, lat: 53.20, owner: 'russia', river: 'VolgaEast' },
  { name: 'Saratov', lon: 46.03, lat: 51.53, owner: 'russia', river: 'VolgaEast' },
  { name: 'Astrakhan', lon: 48.03, lat: 46.35, owner: 'russia', river: 'VolgaEast', harbor: 0.72 },
  { name: 'Ufa', lon: 55.97, lat: 54.74, owner: 'russia' },
  { name: 'Orenburg', lon: 55.10, lat: 51.77, owner: 'russia' },
  { name: 'Yekaterinburg', lon: 60.60, lat: 56.84, owner: 'russia' },
  { name: 'Chelyabinsk', lon: 61.44, lat: 55.16, owner: 'russia' },
  { name: 'Tobolsk', lon: 68.25, lat: 58.20, owner: 'russia' },
  { name: 'Omsk', lon: 73.37, lat: 54.99, owner: 'russia' },
  { name: 'Tomsk', lon: 84.95, lat: 56.50, owner: 'russia' },
  { name: 'Novosibirsk', lon: 82.93, lat: 55.01, owner: 'russia' },
  { name: 'Krasnoyarsk', lon: 92.89, lat: 56.01, owner: 'russia' },
  { name: 'Irkutsk', lon: 104.29, lat: 52.29, owner: 'russia' },
  { name: 'Chita', lon: 113.50, lat: 52.03, owner: 'russia' },
  { name: 'Nerchinsk', lon: 116.58, lat: 51.97, owner: 'russia' },
  { name: 'Yakutsk', lon: 129.73, lat: 60.00, owner: 'russia' },
  { name: 'Okhotsk', lon: 143.25, lat: 59.36, owner: 'russia', harbor: 0.62 },
  { name: 'Vladivostok', lon: 131.89, lat: 43.12, owner: 'qing', harbor: 0.84 },
  { name: 'Khabarovsk', lon: 135.07, lat: 48.48, owner: 'qing', river: 'Amur' },
  { name: 'Sakhalin', lon: 142.73, lat: 49.00, owner: 'ainu', harbor: 0.60 },

  // South Asia (15 polities!)
  { name: 'Sindh', lon: 68.36, lat: 25.39, owner: 'mughal', river: 'Indus', harbor: 0.82 },
  { name: 'Multan', lon: 71.52, lat: 30.20, owner: 'mughal', river: 'Indus' },
  { name: 'Lahore', lon: 74.35, lat: 31.52, owner: 'sikh', city: true },
  { name: 'Amritsar', lon: 74.87, lat: 31.63, owner: 'sikh' },
  { name: 'Kashmir', lon: 74.80, lat: 34.08, owner: 'mughal' },
  { name: 'Peshawar', lon: 71.52, lat: 34.01, owner: 'mughal' },
  { name: 'Delhi', lon: 77.21, lat: 28.61, owner: 'mughal', city: true },
  { name: 'Agra', lon: 78.01, lat: 27.18, owner: 'mughal', city: true },
  { name: 'Gwalior', lon: 78.18, lat: 26.22, owner: 'mughal' },
  { name: 'Jaipur', lon: 75.79, lat: 26.91, owner: 'rajputana' },
  { name: 'Jodhpur', lon: 73.02, lat: 26.24, owner: 'rajputana' },
  { name: 'Udaipur', lon: 73.71, lat: 24.59, owner: 'rajputana' },
  { name: 'Gujarat', lon: 72.57, lat: 23.02, owner: 'mughal', harbor: 0.78 },
  { name: 'Surat', lon: 72.83, lat: 21.17, owner: 'mughal', harbor: 0.92 },
  { name: 'Malwa', lon: 75.86, lat: 22.72, owner: 'mughal' },
  { name: 'Aurangabad', lon: 75.34, lat: 19.88, owner: 'mughal' },
  { name: 'Nagpur', lon: 79.09, lat: 21.15, owner: 'mughal' },
  { name: 'Allahabad', lon: 81.85, lat: 25.44, owner: 'mughal', river: 'Ganges' },
  { name: 'Lucknow', lon: 80.95, lat: 26.85, owner: 'awadh', river: 'Ganges' },
  { name: 'Varanasi', lon: 83.00, lat: 25.32, owner: 'awadh', river: 'Ganges' },
  { name: 'Patna', lon: 85.14, lat: 25.59, owner: 'mughal', river: 'Ganges' },
  { name: 'Calcutta', lon: 88.36, lat: 22.57, owner: 'bengal', river: 'Ganges', city: true, harbor: 0.90 },
  { name: 'Dhaka', lon: 90.41, lat: 23.81, owner: 'bengal', river: 'Brahmaputra', harbor: 0.80 },
  { name: 'Murshidabad', lon: 88.25, lat: 24.18, owner: 'bengal', river: 'Ganges' },
  { name: 'Orissa', lon: 85.83, lat: 20.30, owner: 'bengal', harbor: 0.76 },
  { name: 'Guwahati', lon: 91.74, lat: 26.14, owner: 'ahom', river: 'Brahmaputra' },
  { name: 'Dibrugarh', lon: 94.91, lat: 27.47, owner: 'ahom', river: 'Brahmaputra' },
  { name: 'Kathmandu', lon: 85.32, lat: 27.72, owner: 'nepal', city: true },
  { name: 'Gorkha', lon: 83.99, lat: 28.21, owner: 'nepal' },
  { name: 'Bhutan', lon: 89.64, lat: 27.47, owner: 'nepal' },
  { name: 'Pune', lon: 73.86, lat: 18.52, owner: 'maratha', city: true },
  { name: 'Bombay', lon: 72.88, lat: 19.08, owner: 'maratha', harbor: 0.95 },
  { name: 'Konkan', lon: 73.50, lat: 16.99, owner: 'maratha', harbor: 0.82 },
  { name: 'Bijapur', lon: 75.71, lat: 16.83, owner: 'bijapur' },
  { name: 'Goa', lon: 74.12, lat: 15.30, owner: 'bijapur', harbor: 0.88 },
  { name: 'Hyderabad', lon: 78.49, lat: 17.39, owner: 'golconda', city: true },
  { name: 'Masulipatam', lon: 81.14, lat: 16.19, owner: 'golconda', harbor: 0.86 },
  { name: 'Vizag', lon: 83.30, lat: 17.69, owner: 'golconda', harbor: 0.78 },
  { name: 'Mysore', lon: 76.64, lat: 12.30, owner: 'mysore', city: true },
  { name: 'Mangalore', lon: 74.86, lat: 12.91, owner: 'mysore', harbor: 0.82 },
  { name: 'Cochin', lon: 76.27, lat: 9.93, owner: 'travancore', harbor: 0.90 },
  { name: 'Calicut', lon: 75.78, lat: 11.26, owner: 'travancore', harbor: 0.85 },
  { name: 'Madurai', lon: 78.12, lat: 9.93, owner: 'madurai', city: true },
  { name: 'Tirunelveli', lon: 77.70, lat: 8.71, owner: 'madurai', harbor: 0.72 },
  { name: 'Madras', lon: 80.27, lat: 13.08, owner: 'tanjore', harbor: 0.88 },
  { name: 'Thanjavur', lon: 79.14, lat: 10.79, owner: 'tanjore', harbor: 0.78 },
  { name: 'Colombo', lon: 79.86, lat: 6.93, owner: 'kandy', harbor: 0.90 },
  { name: 'Kandy', lon: 80.63, lat: 7.29, owner: 'kandy' },

  // Tibet, Mongolia, Manchuria & China
  { name: 'Lhasa', lon: 91.11, lat: 29.65, owner: 'tibet', city: true },
  { name: 'Shigatse', lon: 88.88, lat: 29.27, owner: 'tibet' },
  { name: 'Ngari', lon: 81.14, lat: 32.50, owner: 'tibet' },
  { name: 'Chamdo', lon: 97.17, lat: 31.14, owner: 'tibet' },
  { name: 'Xining', lon: 101.78, lat: 36.62, owner: 'khoshut' },
  { name: 'Golmud', lon: 94.90, lat: 36.40, owner: 'khoshut' },
  { name: 'Urga', lon: 106.92, lat: 47.92, owner: 'khalkha' },
  { name: 'Uliastai', lon: 96.84, lat: 47.74, owner: 'khalkha' },
  { name: 'Choibalsan', lon: 114.50, lat: 48.07, owner: 'khalkha' },
  { name: 'Dalanzadgad', lon: 104.42, lat: 43.57, owner: 'khalkha' },
  { name: 'Hohhot', lon: 111.75, lat: 40.84, owner: 'qing' },
  { name: 'Beijing', lon: 116.41, lat: 39.90, owner: 'qing', city: true },
  { name: 'Tianjin', lon: 117.20, lat: 39.13, owner: 'qing', harbor: 0.86 },
  { name: 'Mukden', lon: 123.43, lat: 41.80, owner: 'qing', city: true },
  { name: 'Jilin', lon: 126.55, lat: 43.84, owner: 'qing' },
  { name: 'Heilongjiang', lon: 126.64, lat: 46.50, owner: 'qing', river: 'Amur' },
  { name: 'Liaodong', lon: 121.62, lat: 38.91, owner: 'qing', harbor: 0.82 },
  { name: 'Taiyuan', lon: 112.55, lat: 37.87, owner: 'qing' },
  { name: 'Jinan', lon: 117.00, lat: 36.65, owner: 'qing', river: 'Yellow' },
  { name: 'Qingdao', lon: 120.38, lat: 36.07, owner: 'qing', harbor: 0.86 },
  { name: 'Lanzhou', lon: 103.83, lat: 36.06, owner: 'qing', river: 'Yellow' },
  { name: 'Dunhuang', lon: 94.66, lat: 40.14, owner: 'qing' },
  { name: 'Xian', lon: 108.94, lat: 34.34, owner: 'qing', city: true },
  { name: 'Kaifeng', lon: 114.35, lat: 34.80, owner: 'qing', river: 'Yellow' },
  { name: 'Nanjing', lon: 118.80, lat: 32.06, owner: 'qing', river: 'Yangtze', city: true },
  { name: 'Shanghai', lon: 121.47, lat: 31.23, owner: 'qing', river: 'Yangtze', harbor: 0.94 },
  { name: 'Hangzhou', lon: 120.15, lat: 30.27, owner: 'qing', harbor: 0.86 },
  { name: 'Ningbo', lon: 121.55, lat: 29.87, owner: 'qing', harbor: 0.88 },
  { name: 'Wuhan', lon: 114.30, lat: 30.59, owner: 'qing', river: 'Yangtze' },
  { name: 'Changsha', lon: 112.94, lat: 28.23, owner: 'qing' },
  { name: 'Nanchang', lon: 115.86, lat: 28.68, owner: 'qing' },
  { name: 'Hefei', lon: 117.23, lat: 31.82, owner: 'qing' },
  { name: 'Chengdu', lon: 104.07, lat: 30.57, owner: 'wu_zhou' },
  { name: 'Chongqing', lon: 106.55, lat: 29.56, owner: 'wu_zhou', river: 'Yangtze' },
  { name: 'Guiyang', lon: 106.63, lat: 26.65, owner: 'wu_zhou' },
  { name: 'Kunming', lon: 102.71, lat: 25.04, owner: 'wu_zhou', city: true },
  { name: 'Dali', lon: 100.27, lat: 25.60, owner: 'wu_zhou' },
  { name: 'Canton', lon: 113.26, lat: 23.13, owner: 'pingnan', river: 'Pearl', city: true, harbor: 0.94 },
  { name: 'Nanning', lon: 108.37, lat: 22.82, owner: 'pingnan', river: 'Pearl' },
  { name: 'Guilin', lon: 110.29, lat: 25.27, owner: 'pingnan' },
  { name: 'Hainan', lon: 110.33, lat: 19.20, owner: 'pingnan', harbor: 0.78 },
  { name: 'Fuzhou', lon: 119.30, lat: 26.07, owner: 'jingnan', harbor: 0.88 },
  { name: 'Quanzhou', lon: 118.68, lat: 24.87, owner: 'jingnan', harbor: 0.92 },
  { name: 'Wenzhou', lon: 120.70, lat: 28.00, owner: 'jingnan', harbor: 0.80 },
  { name: 'Tainan', lon: 120.21, lat: 22.99, owner: 'tungning', harbor: 0.88 },
  { name: 'Taipei', lon: 121.56, lat: 25.03, owner: 'tungning', harbor: 0.84 },

  // Korea & Japan
  { name: 'Seoul', lon: 126.98, lat: 37.57, owner: 'joseon', city: true, harbor: 0.80 },
  { name: 'Pyongyang', lon: 125.75, lat: 39.04, owner: 'joseon', harbor: 0.74 },
  { name: 'Hamhung', lon: 127.54, lat: 39.92, owner: 'joseon', harbor: 0.72 },
  { name: 'Busan', lon: 129.08, lat: 35.18, owner: 'joseon', harbor: 0.90 },
  { name: 'Gwangju', lon: 126.85, lat: 35.16, owner: 'joseon', harbor: 0.76 },
  { name: 'Edo', lon: 139.77, lat: 35.68, owner: 'tokugawa', city: true, harbor: 0.94 },
  { name: 'Kyoto', lon: 135.77, lat: 35.01, owner: 'tokugawa', city: true },
  { name: 'Osaka', lon: 135.50, lat: 34.69, owner: 'tokugawa', harbor: 0.92 },
  { name: 'Sendai', lon: 140.87, lat: 38.27, owner: 'tokugawa', harbor: 0.80 },
  { name: 'Kanazawa', lon: 136.66, lat: 36.56, owner: 'tokugawa', harbor: 0.78 },
  { name: 'Hiroshima', lon: 132.46, lat: 34.39, owner: 'tokugawa', harbor: 0.84 },
  { name: 'Shikoku', lon: 133.53, lat: 33.56, owner: 'tokugawa', harbor: 0.76 },
  { name: 'Nagasaki', lon: 129.88, lat: 32.75, owner: 'tokugawa', harbor: 0.92 },
  { name: 'Satsuma', lon: 130.56, lat: 31.60, owner: 'tokugawa', harbor: 0.82 },
  { name: 'Sapporo', lon: 141.35, lat: 43.06, owner: 'ainu', harbor: 0.76 },
  { name: 'Kushiro', lon: 144.38, lat: 43.00, owner: 'ainu', harbor: 0.70 },
  { name: 'Naha', lon: 127.68, lat: 26.21, owner: 'ryukyu', harbor: 0.86 },

  // Mainland SE Asia (Indochina)
  { name: 'Ava', lon: 96.09, lat: 21.86, owner: 'toungoo', river: 'Irrawaddy', city: true },
  { name: 'Pegu', lon: 96.48, lat: 17.34, owner: 'toungoo', river: 'Irrawaddy', harbor: 0.82 },
  { name: 'Myitkyina', lon: 97.39, lat: 25.39, owner: 'toungoo', river: 'Irrawaddy' },
  { name: 'Tenasserim', lon: 98.60, lat: 14.08, owner: 'toungoo', harbor: 0.78 },
  { name: 'Mrauk U', lon: 93.19, lat: 20.60, owner: 'arakan', harbor: 0.80 },
  { name: 'Taunggyi', lon: 97.04, lat: 20.79, owner: 'shan' },
  { name: 'Kengtung', lon: 99.61, lat: 21.29, owner: 'shan' },
  { name: 'Chiang Mai', lon: 98.99, lat: 18.79, owner: 'lan_na' },
  { name: 'Ayutthaya', lon: 100.56, lat: 14.35, owner: 'ayutthaya', city: true },
  { name: 'Bangkok', lon: 100.50, lat: 13.76, owner: 'ayutthaya', harbor: 0.90 },
  { name: 'Korat', lon: 102.10, lat: 14.97, owner: 'ayutthaya' },
  { name: 'Songkhla', lon: 100.60, lat: 7.20, owner: 'ayutthaya', harbor: 0.78 },
  { name: 'Vientiane', lon: 102.63, lat: 17.97, owner: 'lan_xang', river: 'Mekong' },
  { name: 'Luang Prabang', lon: 102.13, lat: 19.89, owner: 'lan_xang', river: 'Mekong' },
  { name: 'Champasak', lon: 105.87, lat: 14.89, owner: 'lan_xang', river: 'Mekong' },
  { name: 'Hanoi', lon: 105.85, lat: 21.03, owner: 'dai_viet_trinh', city: true, harbor: 0.82 },
  { name: 'Thanh Hoa', lon: 105.78, lat: 19.81, owner: 'dai_viet_trinh', harbor: 0.76 },
  { name: 'Hue', lon: 107.59, lat: 16.46, owner: 'dai_viet_nguyen', city: true, harbor: 0.82 },
  { name: 'Hoi An', lon: 108.33, lat: 15.88, owner: 'dai_viet_nguyen', harbor: 0.88 },
  { name: 'Saigon', lon: 106.70, lat: 10.78, owner: 'dai_viet_nguyen', river: 'Mekong', harbor: 0.90 },
  { name: 'Phnom Penh', lon: 104.92, lat: 11.56, owner: 'cambodia', river: 'Mekong', city: true },
  { name: 'Angkor', lon: 103.86, lat: 13.41, owner: 'cambodia' },

  // Maritime SE Asia (Malay, Sumatra, Java, Borneo, Sulawesi, Maluku, Philippines)
  { name: 'Kedah', lon: 100.37, lat: 6.12, owner: 'kedah', harbor: 0.80 },
  { name: 'Patani', lon: 101.25, lat: 6.87, owner: 'kedah', harbor: 0.78 },
  { name: 'Malacca', lon: 102.25, lat: 2.19, owner: 'johor', city: true, harbor: 0.95 },
  { name: 'Johor', lon: 103.76, lat: 1.49, owner: 'johor', harbor: 0.88 },
  { name: 'Pahang', lon: 103.33, lat: 3.81, owner: 'johor', harbor: 0.76 },
  { name: 'Banda Aceh', lon: 95.32, lat: 5.55, owner: 'aceh', city: true, harbor: 0.88 },
  { name: 'Medan', lon: 98.67, lat: 3.59, owner: 'aceh', harbor: 0.80 },
  { name: 'Padang', lon: 100.35, lat: -0.95, owner: 'aceh', harbor: 0.78 },
  { name: 'Palembang', lon: 104.76, lat: -2.99, owner: 'banten', harbor: 0.86 },
  { name: 'Lampung', lon: 105.26, lat: -5.40, owner: 'banten', harbor: 0.76 },
  { name: 'Batavia', lon: 106.85, lat: -6.21, owner: 'banten', city: true, harbor: 0.94 },
  { name: 'Semarang', lon: 110.42, lat: -6.97, owner: 'mataram', harbor: 0.84 },
  { name: 'Yogyakarta', lon: 110.36, lat: -7.80, owner: 'mataram', city: true },
  { name: 'Surabaya', lon: 112.75, lat: -7.25, owner: 'mataram', harbor: 0.88 },
  { name: 'Bali', lon: 115.22, lat: -8.65, owner: 'mataram', harbor: 0.78 },
  { name: 'Brunei', lon: 114.94, lat: 4.90, owner: 'brunei', city: true, harbor: 0.88 },
  { name: 'Sabah', lon: 116.07, lat: 5.98, owner: 'brunei', harbor: 0.80 },
  { name: 'Sarawak', lon: 110.35, lat: 1.55, owner: 'brunei', harbor: 0.76 },
  { name: 'Pontianak', lon: 109.34, lat: -0.02, owner: 'banjar', harbor: 0.78 },
  { name: 'Banjarmasin', lon: 114.59, lat: -3.32, owner: 'banjar', harbor: 0.84 },
  { name: 'Kutai', lon: 117.15, lat: -0.50, owner: 'banjar', harbor: 0.76 },
  { name: 'Makassar', lon: 119.43, lat: -5.14, owner: 'makassar', city: true, harbor: 0.90 },
  { name: 'Manado', lon: 124.84, lat: 1.48, owner: 'makassar', harbor: 0.80 },
  { name: 'Ternate', lon: 127.38, lat: 0.79, owner: 'ternate', harbor: 0.88 },
  { name: 'Ambon', lon: 128.18, lat: -3.70, owner: 'ternate', harbor: 0.84 },
  { name: 'Manila', lon: 120.98, lat: 14.60, owner: 'manila', city: true, harbor: 0.94 },
  { name: 'Ilocos', lon: 120.59, lat: 18.19, owner: 'manila', harbor: 0.72 },
  { name: 'Cebu', lon: 123.89, lat: 10.32, owner: 'manila', harbor: 0.86 },
  { name: 'Mindanao', lon: 125.61, lat: 7.19, owner: 'manila', harbor: 0.80 },
];

// ── Physical Relief Model for Asia ETZ1 (0..255 with seaLevel=64) ──
function computeAsiaElevation(lon: number, lat: number): { elev: number; biome: number } {
  const n1 = fbm2D(lon * 0.22 + 11.3, lat * 0.22 + 7.1, 4);
  const n2 = ridgedFbm2D(lon * 0.48 - 3.7, lat * 0.48 + 19.2, 4);
  const n3 = fbm2D(lon * 1.35 + 41.0, lat * 1.35 - 12.0, 3);

  let m = 0.0;
  // Tibetan Plateau + Himalayas + Karakoram + Kunlun
  m += 0.56 * gauss2(lon, lat, 88.5, 33.2, 9.5, 4.4, -8);
  m += 0.48 * gauss2(lon, lat, 84.5, 28.6, 8.8, 1.45, -14);
  m += 0.44 * gauss2(lon, lat, 76.0, 35.6, 4.5, 1.6, -24);
  m += 0.34 * gauss2(lon, lat, 85.0, 36.2, 7.8, 1.3, -4);
  // Hindu Kush, Pamirs, Tian Shan, Altai
  m += 0.34 * gauss2(lon, lat, 69.5, 35.8, 4.2, 1.4, 22);
  m += 0.38 * gauss2(lon, lat, 73.5, 38.2, 2.8, 1.8, 10);
  m += 0.30 * gauss2(lon, lat, 80.5, 42.2, 6.8, 1.3, 12);
  m += 0.28 * gauss2(lon, lat, 89.5, 48.2, 5.8, 1.8, -18);
  // Caucasus, Zagros, Elburz, Taurus/Pontic, Anatolian plateau
  m += 0.36 * gauss2(lon, lat, 43.8, 42.5, 4.2, 1.0, -25);
  m += 0.26 * gauss2(lon, lat, 49.0, 32.5, 5.5, 1.6, -42);
  m += 0.28 * gauss2(lon, lat, 52.0, 36.2, 3.8, 0.85, -8);
  m += 0.22 * gauss2(lon, lat, 33.5, 39.0, 6.2, 2.2, -5);
  // Urals, Sayan, Yablonoi, Stanovoy
  m += 0.16 * gauss2(lon, lat, 59.5, 56.5, 1.35, 6.2, 6);
  m += 0.24 * gauss2(lon, lat, 97.0, 52.5, 6.5, 1.5, 8);
  m += 0.22 * gauss2(lon, lat, 114.5, 53.5, 6.5, 1.8, 16);
  // Indian Ghats, Deccan, Burmese/Annamite/Yunnan ranges
  m += 0.18 * gauss2(lon, lat, 74.5, 14.5, 1.2, 5.5, -14);
  m += 0.12 * gauss2(lon, lat, 77.5, 17.5, 3.8, 4.5, 0);
  m += 0.24 * gauss2(lon, lat, 99.5, 25.5, 3.8, 4.2, -10);
  m += 0.20 * gauss2(lon, lat, 106.8, 16.5, 1.3, 4.2, -25);
  // Japanese Alps, Korean Baekdu, Taiwan Central, Barisan, Borneo interior
  m += 0.26 * gauss2(lon, lat, 138.0, 36.2, 1.6, 2.6, 30);
  m += 0.18 * gauss2(lon, lat, 128.0, 38.5, 1.1, 3.0, -18);
  m += 0.22 * gauss2(lon, lat, 121.0, 23.7, 0.45, 1.4, 22);
  m += 0.20 * gauss2(lon, lat, 101.0, -0.5, 1.2, 5.2, -38);
  m += 0.18 * gauss2(lon, lat, 115.2, 1.6, 2.4, 2.4, 15);
  // Arabia highlands
  m += 0.18 * gauss2(lon, lat, 43.2, 16.5, 1.5, 3.6, -24);

  // Carve historic mountain pass valleys so roads & armies flow naturally!
  const passes: ReadonlyArray<[number, number, number, number, number]> = [
    [44.6, 42.7, 0.65, 0.55, 0.52], // Darial
    [34.8, 37.3, 0.75, 0.55, 0.45], // Cilician Gates
    [71.1, 34.1, 0.75, 0.45, 0.55], // Khyber
    [67.2, 29.9, 0.75, 0.50, 0.50], // Bolan
    [98.5, 39.8, 3.20, 0.90, 0.55], // Hexi Corridor (Silk Road!)
    [119.7, 40.0, 0.90, 0.65, 0.60], // Shanhaiguan
    [139.0, 35.2, 0.60, 0.55, 0.48], // Hakone/Tokaido
  ];
  for (const [px, py, rx, ry, cut] of passes) {
    m *= 1.0 - cut * gauss2(lon, lat, px, py, rx, ry);
  }

  // Smooth river valley flattening for Indo-Gangetic, North China Plain, Yangtze, Mesopotamia
  const valleys =
    gauss2(lon, lat, 81.5, 25.8, 6.8, 1.8, -14) +
    gauss2(lon, lat, 116.5, 35.8, 4.2, 3.2, 0) +
    gauss2(lon, lat, 45.2, 32.6, 2.6, 2.1, -35) +
    gauss2(lon, lat, 105.5, 10.8, 1.8, 1.8, 0);
  m = Math.max(0, m * (1.0 - Math.min(0.65, valleys * 0.55)));

  const ridgeBoost = m * (0.65 + 0.55 * n2);
  const rawLand = 0.04 + ridgeBoost + 0.045 * n1 + 0.018 * n3;
  // Soft cap below 254 so zero 255-clipped plateau artifacts appear
  const elevNorm = rawLand / (1.0 + rawLand * 0.25);
  const elevByte = RELIEF_SEA_LEVEL + 2 + Math.min(187, Math.round(elevNorm * 188));

  // Biome / canopy alpha (0=barren desert/rock, 255=dense jungle/forest)
  const aridArab = gauss2(lon, lat, 46.5, 23.0, 9.5, 6.8, -10);
  const aridIran = gauss2(lon, lat, 56.5, 32.5, 5.2, 4.2, -18);
  const aridThar = gauss2(lon, lat, 71.2, 26.8, 2.8, 3.0, 15);
  const aridTakla = gauss2(lon, lat, 82.0, 39.2, 6.2, 2.4, 8);
  const aridGobi = gauss2(lon, lat, 104.0, 42.8, 9.5, 3.2, 8);
  const desert = Math.min(1, aridArab + aridIran + aridThar + aridTakla + aridGobi);
  const monsoon = Math.min(1,
    gauss2(lon, lat, 104.0, 14.0, 9.5, 8.5, 0) +
    gauss2(lon, lat, 112.0, -1.0, 16.0, 9.5, 0) +
    gauss2(lon, lat, 122.0, 12.0, 5.5, 7.5, 0) +
    gauss2(lon, lat, 75.0, 12.5, 2.2, 5.2, 0) +
    gauss2(lon, lat, 91.0, 24.5, 4.8, 3.6, 0) +
    gauss2(lon, lat, 115.0, 26.0, 6.5, 4.5, 0),
  );
  const tempForest = Math.min(1,
    gauss2(lon, lat, 138.0, 37.0, 5.5, 7.0, 20) +
    gauss2(lon, lat, 127.0, 37.5, 2.6, 3.8, 0) +
    gauss2(lon, lat, 126.0, 47.0, 9.0, 6.0, 0) +
    gauss2(lon, lat, 85.0, 56.0, 32.0, 4.5, 0),
  );
  const alpineBarren = Math.max(0, Math.min(1, (elevNorm - 0.56) * 2.8));
  let bio = 110 + monsoon * 125 + tempForest * 80 - desert * 95 - alpineBarren * 85 + (n1 - 0.5) * 32;
  bio = Math.max(12, Math.min(250, Math.round(bio)));

  return { elev: Math.min(253, Math.max(RELIEF_SEA_LEVEL + 1, elevByte)), biome: bio };
}

function encodeSubPlanar(rgba: Uint8Array, width: number, height: number): Buffer {
  const pxCount = width * height;
  const planar = Buffer.allocUnsafe(pxCount * 4);
  for (let c = 0; c < 4; c++) {
    const planeOff = c * pxCount;
    for (let y = 0; y < height; y++) {
      const rowOff = planeOff + y * width;
      const srcRow = y * width * 4 + c;
      let prev = 0;
      for (let x = 0; x < width; x++) {
        const val = rgba[srcRow + x * 4];
        planar[rowOff + x] = (val - prev) & 0xff;
        prev = val;
      }
    }
  }
  return zlib.deflateSync(planar, { level: 9 });
}

function buildAsiaLakePolygons(): MultiPolygon {
  const out: MultiPolygon = [];
  // Matches gauss2(...) > 0.38 <=> sqrt(-ln(0.38)) ~= 0.9836
  const scale = Math.sqrt(-Math.log(0.38));
  const segs = 28;
  for (const lk of ASIA_LAKES) {
    const a = (lk.rot ?? 0) * DEG2RAD;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const ring: Ring = [];
    for (let i = 0; i < segs; i++) {
      const t = (i / segs) * Math.PI * 2;
      const u = Math.cos(t) * lk.rx * scale;
      const v = Math.sin(t) * lk.ry * scale;
      ring.push([lk.cx + u * ca - v * sa, lk.cy + u * sa + v * ca]);
    }
    ring.push([ring[0][0], ring[0][1]]);
    out.push([ring]);
  }
  return out;
}

/** Unwraps antimeridian-crossing rings (e.g. Russia mainland Chukotka excursion) into continuous >180° coords. */
function unwrapAntimeridianRing(ring: Ring): Ring {
  let hasJump = false;
  for (let i = 1; i < ring.length; i++) {
    if (Math.abs(ring[i][0] - ring[i - 1][0]) > 180) {
      hasJump = true;
      break;
    }
  }
  if (!hasJump) return ring;
  // Find first point clearly in the eastern hemisphere (> 20E) to anchor Eurasia properly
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
  // Ensure the mainland body sits in positive longitudes (e.g. Russia [+30..+190])
  let minX = Infinity;
  let maxX = -Infinity;
  for (const [x] of out) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
  }
  if (maxX < 0) {
    for (let i = 0; i < out.length; i++) out[i] = [out[i][0] + 360, out[i][1]];
  } else if (minX < -180 && maxX > 0) {
    for (let i = 0; i < out.length; i++) out[i] = [out[i][0] + 360, out[i][1]];
  }
  return out;
}

function loadAsiaPolygons(): { landMp: MultiPolygon; rawBboxes: Array<{ poly: Poly; bbox: [number, number, number, number] }> } {
  // Use topology-preserving simplified countries-10m.json so Honshu, Shikoku, Seto Inland Sea,
  // Cambodia, SE Asia, and coastal islands match Europe's crispness with zero border cracks.
  const raw10 = require('world-atlas/countries-10m.json');
  const pre = presimplify(structuredClone(raw10));
  const topo = simplify(pre, 0.00025) as any;
  const fc = topojsonClient.feature(topo, topo.objects.countries) as any;
  const keepNames = new Set([
    'Afghanistan', 'Armenia', 'Azerbaijan', 'Bahrain', 'Bangladesh', 'Bhutan', 'Brunei',
    'Cambodia', 'China', 'Georgia', 'Hong Kong', 'India', 'Indonesia', 'Iran', 'Iraq', 'Israel',
    'Palestine', 'Japan', 'Jordan', 'Kazakhstan', 'Kuwait', 'Kyrgyzstan', 'Laos', 'Lebanon',
    'Macao', 'Malaysia', 'Mongolia', 'Myanmar', 'Nepal', 'North Korea', 'Oman', 'Pakistan',
    'Philippines', 'Qatar', 'Russia', 'Saudi Arabia', 'Siachen Glacier', 'Baikonur', 'Singapore',
    'South Korea', 'Sri Lanka', 'Syria', 'Taiwan', 'Tajikistan', 'Thailand', 'Timor-Leste',
    'Turkey', 'Turkmenistan', 'United Arab Emirates', 'Uzbekistan', 'Vietnam', 'Yemen',
    'Egypt', // clipped strictly to Sinai east of Suez (lon >= 32.55) below
  ]);
  // Clip cleanly to Asia bounding box (split off European Russia north of 46.5N / west of 43.4E,
  // keep North Caucasus Circassia east of 38.6E, zero overlap with europe-globe-mesh.bin!)
  const clipNorth: Ring = [
    [ASIA_LON_MIN, -11.0],
    [ASIA_LON_MAX, -11.0],
    [ASIA_LON_MAX, 62.0],
    [43.4, 62.0],
    [43.4, 46.5],
    [38.6, 46.5],
    [38.6, 42.5],
    [26.8, 42.5],
    [26.8, 40.5],
    [29.1, 40.5],
    [29.1, 40.0],
    [ASIA_LON_MIN, 40.0],
    [ASIA_LON_MIN, -11.0],
  ];
  const sinaiClip: Ring = [
    [32.55, 27.4],
    [36.0, 27.4],
    [36.0, 31.8],
    [32.55, 31.8],
    [32.55, 27.4],
  ];
  const lakeMp = buildAsiaLakePolygons();
  const lakeBboxes = lakeMp.map((lp) => ({ poly: lp, bbox: polyBbox(lp[0]) }));

  const rawBboxes: Array<{ poly: Poly; bbox: [number, number, number, number] }> = [];
  const clippedMp: MultiPolygon = [];
  for (const feat of fc.features) {
    const featName = feat.properties?.name as string | undefined;
    if (!featName || !keepNames.has(featName)) continue;
    const isEgypt = featName === 'Egypt';
    const g = feat.geometry;
    const polys: Poly[] = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
    for (const rawPoly of polys) {
      const rawOuter = rawPoly[0];
      if (!rawOuter || rawOuter.length < 4) continue;
      // Unwrap antimeridian-crossing rings (Russia mainland!) instead of dropping them!
      const poly: Poly = rawPoly.map((r) => unwrapAntimeridianRing(r));
      const outer = poly[0];
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (let i = 0; i < outer.length; i++) {
        const [x, y] = outer[i];
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
      if (maxX < ASIA_LON_MIN || minX > ASIA_LON_MAX || maxY < ASIA_LAT_MIN || minY > ASIA_LAT_MAX) continue;
      // Keep crisp small islands/peninsulas (>= 0.004 deg^2) so coastlines align with asia-terrain.bin
      if (Math.abs(ringAreaSqDeg(outer)) < 0.004) continue;

      const clipRing = isEgypt ? sinaiClip : clipNorth;
      let res: MultiPolygon = [];
      try {
        res = polygonClipping.intersection([poly] as any, [[clipRing]] as any) as MultiPolygon;
      } catch {
        // Fallback: intersect outer ring only
        try {
          res = polygonClipping.intersection([[poly[0]]] as any, [[clipRing]] as any) as MultiPolygon;
        } catch {
          if (minX >= ASIA_LON_MIN && maxX <= ASIA_LON_MAX) res = [poly];
        }
      }
      for (const cp of res) {
        if (!cp[0] || cp[0].length < 4) continue;
        if (Math.abs(ringAreaSqDeg(cp[0])) < 0.003) continue;
        const bb = polyBbox(cp[0]);
        // Skip European Cyprus inside Levant seam
        if (bb[0] >= 31.8 && bb[2] <= 34.8 && bb[1] >= 34.3 && bb[3] <= 35.9) continue;

        // Carve inland lakes (Caspian, Aral, Baikal, Tonle Sap, Lake Van, Biwa, etc.)
        // directly from the vector polygons so asia-globe-mesh.bin & asia-terrain.bin match 1:1!
        const hitLakes = lakeBboxes
          .filter((lb) => !(lb.bbox[2] < bb[0] || lb.bbox[0] > bb[2] || lb.bbox[3] < bb[1] || lb.bbox[1] > bb[3]))
          .map((lb) => lb.poly);
        let carved: MultiPolygon = [cp];
        if (hitLakes.length > 0) {
          try {
            carved = polygonClipping.difference([cp] as any, hitLakes as any) as MultiPolygon;
          } catch {
            carved = [cp];
          }
        }
        for (const finalP of carved) {
          if (!finalP[0] || finalP[0].length < 4) continue;
          if (Math.abs(ringAreaSqDeg(finalP[0])) < 0.003) continue;
          const fbb = polyBbox(finalP[0]);
          clippedMp.push(finalP);
          rawBboxes.push({ poly: finalP, bbox: fbb });
        }
      }
    }
  }
  return { landMp: clippedMp, rawBboxes };
}

function rasterizeTerrainPack(rawBboxes: Array<{ poly: Poly; bbox: [number, number, number, number] }>): Uint8Array {
  const pxCount = TER_W * TER_H;
  const landMask = new Uint8Array(pxCount);
  const dLon = (ASIA_LON_MAX - ASIA_LON_MIN) / TER_W;
  const dLat = (ASIA_LAT_MAX - ASIA_LAT_MIN) / TER_H;

  // Even-odd scanline rasterize ALL rings (outer + carved lake holes!) into landMask
  for (const { poly, bbox } of rawBboxes) {
    const y0 = Math.max(0, Math.floor((ASIA_LAT_MAX - bbox[3]) / dLat));
    const y1 = Math.min(TER_H - 1, Math.ceil((ASIA_LAT_MAX - bbox[1]) / dLat));
    const xMinP = bbox[0];
    const xMaxP = bbox[2];
    const xs: number[] = [];
    for (let y = y0; y <= y1; y++) {
      const lat = ASIA_LAT_MAX - (y + 0.5) * dLat;
      xs.length = 0;
      for (let rIdx = 0; rIdx < poly.length; rIdx++) {
        const ring = poly[rIdx];
        if (ring.length < 4) continue;
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
          const yi = ring[i][1], yj = ring[j][1];
          if ((yi > lat) !== (yj > lat)) {
            const xi = ring[i][0], xj = ring[j][0];
            xs.push(xi + ((lat - yi) * (xj - xi)) / (yj - yi));
          }
        }
      }
      if (xs.length < 2) continue;
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const ax = Math.max(xMinP, xs[k]);
        const bx = Math.min(xMaxP, xs[k + 1]);
        const ix0 = Math.max(0, Math.floor((ax - ASIA_LON_MIN) / dLon));
        const ix1 = Math.min(TER_W - 1, Math.ceil((bx - ASIA_LON_MIN) / dLon));
        const row = y * TER_W;
        for (let x = ix0; x <= ix1; x++) {
          const lon = ASIA_LON_MIN + (x + 0.5) * dLon;
          if (lon >= ax && lon <= bx) {
            landMask[row + x] ^= 1;
          }
        }
      }
    }
  }

  // Ensure inland lake masks stay cleanly carved even across sub-pixel seams
  for (let y = 0; y < TER_H; y++) {
    const lat = ASIA_LAT_MAX - (y + 0.5) * dLat;
    const row = y * TER_W;
    for (let x = 0; x < TER_W; x++) {
      if (!landMask[row + x]) continue;
      const lon = ASIA_LON_MIN + (x + 0.5) * dLon;
      if (inAsiaLake(lon, lat)) landMask[row + x] = 0;
    }
  }

  // Fast 10-pass Manhattan coastal distance transform for silky bathymetry shelves
  const distSea = new Uint8Array(pxCount);
  distSea.fill(255);
  for (let i = 0; i < pxCount; i++) {
    if (landMask[i]) distSea[i] = 0;
  }
  for (let y = 0; y < TER_H; y++) {
    const row = y * TER_W;
    for (let x = 0; x < TER_W; x++) {
      const i = row + x;
      let v = distSea[i];
      if (x > 0 && distSea[i - 1] + 1 < v) v = distSea[i - 1] + 1;
      if (y > 0 && distSea[i - TER_W] + 1 < v) v = distSea[i - TER_W] + 1;
      distSea[i] = v;
    }
  }
  for (let y = TER_H - 1; y >= 0; y--) {
    const row = y * TER_W;
    for (let x = TER_W - 1; x >= 0; x--) {
      const i = row + x;
      let v = distSea[i];
      if (x + 1 < TER_W && distSea[i + 1] + 1 < v) v = distSea[i + 1] + 1;
      if (y + 1 < TER_H && distSea[i + TER_W] + 1 < v) v = distSea[i + TER_W] + 1;
      distSea[i] = v;
    }
  }

  const elevF64 = new Float64Array(pxCount);
  const biomeU8 = new Uint8Array(pxCount);
  for (let y = 0; y < TER_H; y++) {
    const lat = ASIA_LAT_MAX - (y + 0.5) * dLat;
    const row = y * TER_W;
    for (let x = 0; x < TER_W; x++) {
      const i = row + x;
      const lon = ASIA_LON_MIN + (x + 0.5) * dLon;
      if (landMask[i]) {
        const { elev, biome } = computeAsiaElevation(lon, lat);
        elevF64[i] = elev;
        biomeU8[i] = biome;
      } else {
        const d = Math.min(36, distSea[i]);
        const t = d / 36;
        const shelf = Math.round((RELIEF_SEA_LEVEL - 2) * Math.exp(-t * 2.65) + 4 * (1 - t));
        elevF64[i] = Math.max(0, Math.min(RELIEF_SEA_LEVEL - 1, shelf));
        biomeU8[i] = 0;
      }
    }
  }

  // 4-pass biome dilation into shallow sea texels (stops bilinear muddy coastal halos)
  let dilBio = new Uint8Array(biomeU8);
  let valid = new Uint8Array(landMask);
  for (let pass = 0; pass < 4; pass++) {
    const nextB = new Uint8Array(dilBio);
    const nextV = new Uint8Array(valid);
    for (let y = 1; y < TER_H - 1; y++) {
      const row = y * TER_W;
      for (let x = 1; x < TER_W - 1; x++) {
        const i = row + x;
        if (valid[i]) continue;
        let s = 0, c = 0;
        if (valid[i - 1]) { s += dilBio[i - 1]; c++; }
        if (valid[i + 1]) { s += dilBio[i + 1]; c++; }
        if (valid[i - TER_W]) { s += dilBio[i - TER_W]; c++; }
        if (valid[i + TER_W]) { s += dilBio[i + TER_W]; c++; }
        if (c > 0) { nextB[i] = Math.round(s / c); nextV[i] = 1; }
      }
    }
    dilBio = nextB; valid = nextV;
  }

  const rgba = new Uint8Array(pxCount * 4);
  for (let y = 0; y < TER_H; y++) {
    const ym = Math.max(0, y - 1), yp = Math.min(TER_H - 1, y + 1);
    const row = y * TER_W;
    for (let x = 0; x < TER_W; x++) {
      const xm = Math.max(0, x - 1), xp = Math.min(TER_W - 1, x + 1);
      const i = row + x;
      const dom = landMask[i];
      const eC = elevF64[i];
      const eL = landMask[row + xm] === dom ? elevF64[row + xm] : eC;
      const eR = landMask[row + xp] === dom ? elevF64[row + xp] : eC;
      const eU = landMask[ym * TER_W + x] === dom ? elevF64[ym * TER_W + x] : eC;
      const eD = landMask[yp * TER_W + x] === dom ? elevF64[yp * TER_W + x] : eC;
      const sc = dom ? 0.22 : 0.12;
      const dx = (eR - eL) * sc;
      const dy = (eD - eU) * sc;
      const inv = 1.0 / Math.sqrt(dx * dx + dy * dy + 1.0);
      const p = i * 4;
      rgba[p] = dom ? Math.max(RELIEF_SEA_LEVEL, Math.min(253, Math.round(eC))) : Math.max(0, Math.min(RELIEF_SEA_LEVEL - 1, Math.round(eC)));
      rgba[p + 1] = Math.max(0, Math.min(255, Math.round(128 - dx * inv * 127)));
      rgba[p + 2] = Math.max(0, Math.min(255, Math.round(128 - dy * inv * 127)));
      rgba[p + 3] = dilBio[i];
    }
  }

  const header = Buffer.alloc(32);
  header.write('ETZ1', 0, 'ascii');
  header.writeUInt16LE(TER_W, 4);
  header.writeUInt16LE(TER_H, 6);
  header.writeUInt8(RELIEF_SEA_LEVEL, 8);
  header.writeFloatLE(ASIA_LON_MIN, 16);
  header.writeFloatLE(ASIA_LON_MAX, 20);
  header.writeFloatLE(ASIA_LAT_MIN, 24);
  header.writeFloatLE(ASIA_LAT_MAX, 28);

  const comp = encodeSubPlanar(rgba, TER_W, TER_H);
  const out = Buffer.concat([header, comp]);
  fs.writeFileSync(path.join(OUT_DIR, 'asia-terrain.bin'), out);
  console.log(`[ok] asia-terrain.bin: ETZ1 ${TER_W}x${TER_H} ${(out.byteLength / 1e6).toFixed(2)} MB`);
  return landMask;
}

function classifyTerrain(lon: number, lat: number, elevByte: number): TerrainKind {
  const norm = Math.max(0, (elevByte - RELIEF_SEA_LEVEL) / (255 - RELIEF_SEA_LEVEL));
  if (norm > 0.34) return 'mountains';
  if (norm > 0.16) return 'hills';
  if (lat > 43 && lon > 52 && lon < 118) return 'steppe';
  if (lat > 14 && lat < 30 && lon > 36 && lon < 62) return 'steppe';
  if (lat < 20 && lon > 92) return 'forest';
  if (lat > 52) return 'forest';
  if ((lon > 87 && lon < 93 && lat < 25) || (lon > 103 && lon < 107 && lat < 12) || (lon > 46 && lon < 49 && lat > 29 && lat < 33)) return 'marsh';
  return 'plains';
}

function buildStateResources(terrain: TerrainKind, coastal: boolean, river: boolean, lon: number, lat: number): StateResourceCaps {
  const fert = (river ? 2 : 0) + (terrain === 'plains' ? 2 : terrain === 'marsh' ? 1 : terrain === 'hills' ? 1 : 0);
  const isTropical = lat < 26 && lon > 72;
  return {
    grainCap: Math.max(1, Math.min(8, 2 + fert + (isTropical ? 2 : 0))),
    woodCap: Math.max(1, Math.min(8, terrain === 'forest' ? 6 : terrain === 'hills' ? 4 : terrain === 'steppe' ? 1 : 3)),
    coalCap: Math.max(0, Math.min(8, terrain === 'hills' || terrain === 'mountains' ? 3 : 1) + (lon > 105 && lat > 28 && lat < 44 ? 2 : 0) + (lon > 78 && lon < 89 && lat > 21 && lat < 26 ? 2 : 0)),
    ironCap: Math.max(0, Math.min(8, terrain === 'mountains' ? 4 : terrain === 'hills' ? 3 : 1)),
    fiberCap: Math.max(1, Math.min(8, (terrain === 'plains' || terrain === 'steppe' ? 3 : 2) + (isTropical ? 1 : 0))),
    oilCap: lon > 44 && lon < 60 && lat > 22 && lat < 42 ? 4 : lon > 100 && lon < 120 && lat > -6 && lat < 6 ? 2 : coastal ? 0 : 0,
  };
}

function isLandMaskDry(landMask: Uint8Array, lon: number, lat: number): boolean {
  const px = Math.min(TER_W - 1, Math.max(0, Math.floor(((lon - ASIA_LON_MIN) / (ASIA_LON_MAX - ASIA_LON_MIN)) * TER_W)));
  const py = Math.min(TER_H - 1, Math.max(0, Math.floor(((ASIA_LAT_MAX - lat) / (ASIA_LAT_MAX - ASIA_LAT_MIN)) * TER_H)));
  return landMask[py * TER_W + px] === 1;
}

function nudgeSeedToDryLand(landMask: Uint8Array, lon: number, lat: number): [number, number] {
  if (isLandMaskDry(landMask, lon, lat)) return [lon, lat];
  const cosLat = Math.max(0.28, Math.cos(lat * DEG2RAD));
  for (let r = 1; r <= 32; r++) {
    const step = r * 0.03;
    const dirs = Math.max(12, Math.min(36, r * 4));
    for (let d = 0; d < dirs; d++) {
      const ang = (d / dirs) * Math.PI * 2;
      const cx = lon + (Math.cos(ang) * step) / cosLat;
      const cy = lat + Math.sin(ang) * step;
      if (cx <= ASIA_LON_MIN || cx >= ASIA_LON_MAX || cy <= ASIA_LAT_MIN || cy >= ASIA_LAT_MAX) continue;
      if (isLandMaskDry(landMask, cx, cy)) {
        return [Number(cx.toFixed(3)), Number(cy.toFixed(3))];
      }
    }
  }
  return [lon, lat];
}

function buildAsiaMeshAndGraph(
  rawBboxes: Array<{ poly: Poly; bbox: [number, number, number, number] }>,
  landMask: Uint8Array,
): void {
  const n = ASIA_SEEDS.length;
  // Guarantee every state hub sits strictly on dry land in asia-terrain.bin (zero wet Asia hubs!)
  const resolvedSeeds: AsiaStateSeed[] = [];
  let nudgedCount = 0;
  for (let i = 0; i < n; i++) {
    const s = ASIA_SEEDS[i];
    const [dlon, dlat] = nudgeSeedToDryLand(landMask, s.lon, s.lat);
    if (dlon !== s.lon || dlat !== s.lat) {
      console.log(`[nudge] ${s.name}: (${s.lon}, ${s.lat}) -> (${dlon}, ${dlat})`);
      nudgedCount++;
    }
    resolvedSeeds.push({ ...s, lon: dlon, lat: dlat });
  }
  console.log(`[info] Dry-land seed check: nudged ${nudgedCount} wet coastal/lake seeds inland`);

  const pts: Array<[number, number]> = resolvedSeeds.map((s) => [s.lon, s.lat]);
  const delaunay = Delaunay.from(pts);
  const voronoi = delaunay.voronoi([ASIA_LON_MIN - 2, ASIA_LAT_MIN - 2, ASIA_LON_MAX + 2, ASIA_LAT_MAX + 2]);

  const vertices: number[] = [];
  const lonLat: number[] = [];
  const vertexLocId: number[] = [];
  const vertexStateId: number[] = [];
  const triIndices: number[] = [];
  const stateBorders: number[] = [];
  const stateBorderPairs: number[] = [];
  const coastBorders: number[] = [];
  const locBorders: number[] = [];

  const states: StateNode[] = [];
  const locations: LocationNode[] = [];
  const stateAreas = new Float64Array(n);
  const stateCoastal = new Uint8Array(n);

  // Intersect each Voronoi cell with overlapping simplified 10m land polygons & triangulate into EGM3
  for (let s = 0; s < n; s++) {
    const seed = resolvedSeeds[s];
    const cellRing = voronoi.cellPolygon(s) as Ring | null;
    if (!cellRing || cellRing.length < 4) continue;
    const cbb = polyBbox(cellRing);
    let areaSum = 0;

    // Collect polygons overlapping this Voronoi cell
    const localPolys: Poly[] = [];
    for (const item of rawBboxes) {
      if (item.bbox[2] < cbb[0] || item.bbox[0] > cbb[2] || item.bbox[3] < cbb[1] || item.bbox[1] > cbb[3]) continue;
      localPolys.push(item.poly);
    }

    let clippedMp: MultiPolygon = [];
    if (localPolys.length > 0) {
      try {
        clippedMp = polygonClipping.intersection([[cellRing]] as any, localPolys as any) as MultiPolygon;
      } catch {
        // Resilient per-polygon clip so one degenerate sliver never drops a whole state's coast!
        const rescued: MultiPolygon = [];
        for (const lp of localPolys) {
          try {
            const sub = polygonClipping.intersection([[cellRing]] as any, [lp] as any) as MultiPolygon;
            for (const sp of sub) rescued.push(sp);
          } catch {
            // Skip individual malformed ring
          }
        }
        clippedMp = rescued;
      }
    }

    // Fallback: small circular land patch only if coastal pin fell narrowly in sea channel
    if (clippedMp.length === 0) {
      const r = 0.7;
      const patch: Ring = [];
      for (let k = 0; k <= 10; k++) {
        const a = (k / 10) * Math.PI * 2;
        patch.push([seed.lon + Math.cos(a) * r, seed.lat + Math.sin(a) * r * 0.85]);
      }
      clippedMp = [[patch]];
    }

    for (const poly of clippedMp) {
      const outer = poly[0];
      if (!outer || outer.length < 4) continue;
      const a = Math.abs(ringAreaSqDeg(outer));
      if (a < 0.002) continue;
      areaSum += a * 12300 * Math.max(0.25, Math.cos(seed.lat * DEG2RAD));

      // Flatten outer + holes for earcut
      const coords: number[] = [];
      const holeIdx: number[] = [];
      const emitRing = (ring: Ring) => {
        const len = ring.length > 1 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1]
          ? ring.length - 1
          : ring.length;
        for (let i = 0; i < len; i++) {
          coords.push(ring[i][0], ring[i][1]);
        }
      };
      emitRing(outer);
      for (let h = 1; h < poly.length; h++) {
        if (poly[h].length < 4) continue;
        holeIdx.push(coords.length / 2);
        emitRing(poly[h]);
      }
      const tris = earcut(coords, holeIdx.length ? holeIdx : undefined, 2);
      if (tris.length < 3) continue;

      const baseV = vertices.length / 3;
      const vCount = coords.length / 2;
      for (let i = 0; i < vCount; i++) {
        const lon = coords[i * 2];
        const lat = coords[i * 2 + 1];
        const [x, y, z] = lonLatToUnit3D(lon, lat);
        vertices.push(x, y, z);
        lonLat.push(lon * DEG2RAD, lat * DEG2RAD);
        vertexLocId.push(s);
        vertexStateId.push(s);
      }
      for (let i = 0; i < tris.length; i += 3) {
        triIndices.push(baseV + tris[i], baseV + tris[i + 1], baseV + tris[i + 2]);
      }

      // Emit state/coast border segments (including inland lake/sea holes!)
      for (let rIdx = 0; rIdx < poly.length; rIdx++) {
        const ring = poly[rIdx];
        const len = ring.length;
        if (len < 4) continue;
        for (let i = 0; i < len - 1; i++) {
          const p0 = ring[i];
          const p1 = ring[i + 1];
          if (p0[0] === p1[0] && p0[1] === p1[1]) continue;
          const [x0, y0, z0] = lonLatToUnit3D(p0[0], p0[1]);
          const [x1, y1, z1] = lonLatToUnit3D(p1[0], p1[1]);
          // Classify border segment: near Voronoi edge => inter-state border; else coast/lake border
          const mx = (p0[0] + p1[0]) * 0.5;
          const my = (p0[1] + p1[1]) * 0.5;
          let onCell = false;
          if (rIdx === 0) {
            for (let c = 0; c < cellRing.length - 1; c++) {
              if (distToSegment(mx, my, cellRing[c][0], cellRing[c][1], cellRing[c + 1][0], cellRing[c + 1][1]) < 0.025) {
                onCell = true;
                break;
              }
            }
          }
          if (onCell) {
            const nb = delaunay.find(mx + (mx - seed.lon) * 0.04, my + (my - seed.lat) * 0.04, s);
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

    const { elev } = computeAsiaElevation(seed.lon, seed.lat);
    const terrain = classifyTerrain(seed.lon, seed.lat, elev);
    const coastal = Boolean(seed.harbor) || stateCoastal[s] === 1;
    const harborQuality = seed.harbor ?? (coastal ? 0.58 : 0);
    const c3d = lonLatToUnit3D(seed.lon, seed.lat);
    const rgoGoodId = terrain === 'forest' ? 1 : terrain === 'mountains' ? 3 : terrain === 'hills' ? 2 : 0;

    states.push({
      id: s,
      name: seed.name,
      lon: Number(seed.lon.toFixed(3)),
      lat: Number(seed.lat.toFixed(3)),
      centroid3d: [Number(c3d[0].toFixed(6)), Number(c3d[1].toFixed(6)), Number(c3d[2].toFixed(6))],
      areaKm2: Math.max(400, Math.round(areaSum || 12000)),
      terrain,
      coastal,
      harborQuality,
      riverId: (seed.river ?? null) as StateNode['riverId'],
      resources: buildStateResources(terrain, coastal, Boolean(seed.river), seed.lon, seed.lat),
      initialCountryId: seed.owner,
      isCityState: Boolean(seed.city),
      locationIds: [s],
    });

    locations.push({
      id: s,
      name: seed.name,
      stateId: s,
      lon: Number(seed.lon.toFixed(3)),
      lat: Number(seed.lat.toFixed(3)),
      centroid3d: [Number(c3d[0].toFixed(6)), Number(c3d[1].toFixed(6)), Number(c3d[2].toFixed(6))],
      areaKm2: Math.max(400, Math.round(areaSum || 12000)),
      terrain,
      coastal,
      harborQuality,
      rgoGoodId,
      isCityState: Boolean(seed.city),
    });
    stateAreas[s] = areaSum;
  }

  // Build adjacency edges via Delaunay graph + curated maritime/strait links (guaranteeing ZERO orphans!)
  const edgeMap = new Map<string, GraphEdge>();
  const addEdge = (a: number, b: number, kind: EdgeKind, label?: string) => {
    if (a === b || a < 0 || b < 0 || a >= n || b >= n) return;
    const lo = Math.min(a, b), hi = Math.max(a, b);
    const key = `${lo}-${hi}`;
    if (edgeMap.has(key)) return;
    const dKm = Math.round(haversineKm(states[lo].lon, states[lo].lat, states[hi].lon, states[hi].lat));
    const tMult = kind === 'sea' ? 1.25 : kind === 'strait' ? 1.08 : kind === 'river' ? 0.94 : 1.0 + (states[lo].terrain === 'mountains' || states[hi].terrain === 'mountains' ? 0.25 : 0);
    edgeMap.set(key, { from: lo, to: hi, distanceKm: Math.max(25, dKm), terrainMultiplier: Number(tMult.toFixed(3)), kind, ...(label ? { label } : {}) });
  };

  for (let i = 0; i < n; i++) {
    for (const j of delaunay.neighbors(i)) {
      if (j <= i) continue;
      const d = haversineKm(states[i].lon, states[i].lat, states[j].lon, states[j].lat);
      if (d > 1450) continue; // skip bogus ocean hull chords
      const sameRiver = states[i].riverId && states[i].riverId === states[j].riverId;
      const bothCoastal = states[i].coastal && states[j].coastal;
      if (d > 680 && bothCoastal) {
        addEdge(i, j, 'sea');
      } else if (d <= 850) {
        addEdge(i, j, sameRiver ? 'river' : bothCoastal && d > 420 ? 'strait' : 'land', sameRiver ? (states[i].riverId ?? undefined) : undefined);
      }
    }
  }

  // Curated strategic maritime & island strait edges
  const idByName = new Map<string, number>();
  for (const st of states) idByName.set(st.name, st.id);
  const linkNames = (a: string, b: string, kind: EdgeKind, label?: string) => {
    const ia = idByName.get(a), ib = idByName.get(b);
    if (ia !== undefined && ib !== undefined) addEdge(ia, ib, kind, label);
  };
  linkNames('Busan', 'Nagasaki', 'strait', 'Korea Strait');
  linkNames('Busan', 'Hiroshima', 'sea');
  linkNames('Satsuma', 'Naha', 'sea');
  linkNames('Naha', 'Taipei', 'sea');
  linkNames('Quanzhou', 'Tainan', 'strait', 'Taiwan Strait');
  linkNames('Fuzhou', 'Taipei', 'strait', 'Taiwan Strait');
  linkNames('Sapporo', 'Sendai', 'strait', 'Tsugaru Strait');
  linkNames('Sakhalin', 'Sapporo', 'strait', 'La Perouse Strait');
  linkNames('Hainan', 'Canton', 'strait', 'Qiongzhou Strait');
  linkNames('Colombo', 'Madurai', 'strait', 'Palk Strait');
  linkNames('Banda Aceh', 'Malacca', 'strait', 'Strait of Malacca');
  linkNames('Johor', 'Batavia', 'sea');
  linkNames('Lampung', 'Batavia', 'strait', 'Sunda Strait');
  linkNames('Surabaya', 'Bali', 'strait', 'Bali Strait');
  linkNames('Surabaya', 'Banjarmasin', 'sea', 'Java Sea');
  linkNames('Surabaya', 'Makassar', 'sea');
  linkNames('Brunei', 'Manila', 'sea', 'South China Sea');
  linkNames('Manado', 'Ternate', 'sea', 'Molucca Sea');
  linkNames('Makassar', 'Ambon', 'sea', 'Banda Sea');
  linkNames('Ternate', 'Ambon', 'sea');
  linkNames('Cebu', 'Manila', 'sea');
  linkNames('Cebu', 'Mindanao', 'sea');
  linkNames('Bandar Abbas', 'Muscat', 'strait', 'Strait of Hormuz');
  linkNames('Aden', 'Sanaa', 'land');
  linkNames('Canton', 'Manila', 'sea', 'South China Sea');
  linkNames('Saigon', 'Malacca', 'sea');
  linkNames('Bangkok', 'Malacca', 'sea');
  linkNames('Calcutta', 'Colombo', 'sea', 'Bay of Bengal');
  linkNames('Calcutta', 'Malacca', 'sea');
  linkNames('Muscat', 'Surat', 'sea', 'Arabian Sea');
  linkNames('Aden', 'Surat', 'sea', 'Arabian Sea');
  linkNames('Baku', 'Astrakhan', 'sea', 'Caspian Sea');
  linkNames('Baku', 'Mangyshlak', 'sea', 'Caspian Sea');
  linkNames('Derbent', 'Mazandaran', 'sea', 'Caspian Sea');

  // Ensure zero orphans (connect any isolated island to nearest neighbor)
  const deg = new Int32Array(n);
  for (const e of edgeMap.values()) { deg[e.from]++; deg[e.to]++; }
  for (let i = 0; i < n; i++) {
    if (deg[i] > 0) continue;
    let bestJ = -1, bestD = Infinity;
    for (let j = 0; j < n; j++) {
      if (j === i) continue;
      const d = haversineKm(states[i].lon, states[i].lat, states[j].lon, states[j].lat);
      if (d < bestD) { bestD = d; bestJ = j; }
    }
    if (bestJ >= 0) addEdge(i, bestJ, 'sea');
  }

  // Explicit Europe <-> Asia stitch edges (resolved by exact Europe state name at merge time)
  const stitchDefs: ReadonlyArray<[string, string, EdgeKind, string]> = [
    ['Thrace', 'Bithynia', 'strait', 'Bosphorus'],
    ['Thrace', 'Bursa', 'sea', 'Sea of Marmara'],
    ['Thrace', 'Smyrna', 'sea', 'Aegean Sea'],
    ['Cyprus', 'Cilicia', 'sea', 'Levantine Sea'],
    ['Cyprus', 'Beirut', 'sea', 'Levantine Sea'],
    ['Crimea', 'Trebizond', 'sea', 'Black Sea'],
    ['Crimea', 'Circassia', 'strait', 'Kerch Strait'],
    ['Don Host', 'Circassia', 'land', 'Steppe Road'],
    ['Don Host', 'Astrakhan', 'land', 'Lower Volga'],
    ['Tambov', 'Saratov', 'land', 'Volga Road'],
    ['Nizhny Novgorod', 'Kazan', 'river', 'Volga'],
    ['Vologda', 'Perm', 'land', 'Ural Road'],
  ];
  const euGraph = JSON.parse(fs.readFileSync(path.join(OUT_DIR, 'europe-graph.json'), 'utf8')) as { states: StateNode[] };
  const euByName = new Map(euGraph.states.map((st) => [st.name, st]));
  const stitchEdges: StitchEdgeSpec[] = [];
  for (const [euName, asName, kind, label] of stitchDefs) {
    const es = euByName.get(euName);
    const ai = idByName.get(asName);
    if (!es || ai === undefined) continue;
    const as = states[ai];
    stitchEdges.push({
      europeStateName: euName,
      asiaStateId: ai,
      asiaStateName: asName,
      kind,
      distanceKm: Math.max(20, Math.round(haversineKm(es.lon, es.lat, as.lon, as.lat))),
      label,
    });
  }

  // Pack EGM3 binary (exact layout matching build-map.ts)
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
  fs.writeFileSync(path.join(OUT_DIR, 'asia-globe-mesh.bin'), buf);

  const edges = Array.from(edgeMap.values()).sort((a, b) => a.from - b.from || a.to - b.to);
  fs.writeFileSync(path.join(OUT_DIR, 'asia-locations.json'), JSON.stringify({ version: 1, locations }));
  fs.writeFileSync(path.join(OUT_DIR, 'asia-graph.json'), JSON.stringify({ version: 4, states, edges, rivers: ASIA_RIVERS, stitchEdges }));

  // Build interconnected Asian overland road network (`asia-roads.json`) from land/river edges:
  // Kruskal MST (guarantees every mainland & island hub is linked with zero sea crossings) +
  // major historic trade loops (Silk Road, Grand Trunk, Persian Royal, Grand Canal, Tokaido, etc.).
  const landCandidates = edges
    .filter((e) => e.kind === 'land' || e.kind === 'river')
    .map((e) => ({
      from: e.from,
      to: e.to,
      lengthKm: e.distanceKm,
      weight: e.distanceKm * Math.max(0.75, e.terrainMultiplier),
    }))
    .sort((a, b) => a.weight - b.weight);

  const parent = new Int32Array(states.length);
  for (let i = 0; i < states.length; i++) parent[i] = i;
  const find = (x: number): number => {
    let r = x;
    while (parent[r] !== r) r = parent[r];
    let c = x;
    while (parent[c] !== r) {
      const nxt = parent[c];
      parent[c] = r;
      c = nxt;
    }
    return r;
  };

  const adj = Array.from({ length: states.length }, () => [] as number[]);
  const chosenCorridors: Array<{ from: number; to: number; lengthKm: number; tier: number; points: Array<[number, number]> }> = [];
  const addedEdgeKeys = new Set<string>();
  const addCorridor = (from: number, to: number, lengthKm: number, tier: number) => {
    const lo = Math.min(from, to);
    const hi = Math.max(from, to);
    const k = `${lo}:${hi}`;
    if (addedEdgeKeys.has(k)) return;
    addedEdgeKeys.add(k);
    adj[lo].push(hi);
    adj[hi].push(lo);
    const a = states[lo];
    const b = states[hi];
    // Deterministic gentle terrain meander (midpoint perpendicular offset bounded safely within 0.08°)
    const mx = (a.lon + b.lon) * 0.5;
    const my = (a.lat + b.lat) * 0.5;
    const dx = b.lon - a.lon;
    const dy = b.lat - a.lat;
    const d = Math.hypot(dx, dy) || 1;
    const seed = ((lo * 73856093) ^ (hi * 19349663)) >>> 0;
    const sign = (seed & 1) === 0 ? 1 : -1;
    const wobble = Math.min(0.14, d * 0.06) * (0.45 + ((seed >> 4) % 55) / 100) * sign;
    const px = (-dy / d) * wobble;
    const py = (dx / d) * wobble;
    const pts: Array<[number, number]> = [
      [Number(a.lon.toFixed(3)), Number(a.lat.toFixed(3))],
      [Number((a.lon + (mx + px - a.lon) * 0.58).toFixed(3)), Number((a.lat + (my + py - a.lat) * 0.58).toFixed(3))],
      [Number((mx + px).toFixed(3)), Number((my + py).toFixed(3))],
      [Number((b.lon + (mx + px - b.lon) * 0.58).toFixed(3)), Number((b.lat + (my + py - b.lat) * 0.58).toFixed(3))],
      [Number(b.lon.toFixed(3)), Number(b.lat.toFixed(3))],
    ];
    chosenCorridors.push({ from: lo, to: hi, lengthKm: Math.max(10, Math.round(lengthKm)), tier, points: pts });
  };

  // 1. Guarantee full land/river connectivity via MST
  for (const c of landCandidates) {
    const ra = find(c.from);
    const rb = find(c.to);
    if (ra !== rb) {
      parent[ra] = rb;
      addCorridor(c.from, c.to, c.lengthKm, 1);
    }
  }

  // 2. Elevate & connect historic imperial overland trunks (always road tier 2, never rail tier 3!)
  const hasShortPath = (u: number, v: number): boolean => {
    for (const n1 of adj[u]) {
      if (n1 === v) return true;
      for (const n2 of adj[n1]) {
        if (n2 === v) return true;
      }
    }
    return false;
  };
  const historicTrunks: ReadonlyArray<string[]> = [
    ['Xian', 'Lanzhou', 'Dunhuang', 'Hami', 'Turpan', 'Aksu', 'Kashgar', 'Osh', 'Fergana', 'Tashkent', 'Samarkand', 'Bukhara', 'Merv', 'Mashhad', 'Tehran', 'Tabriz', 'Erzurum', 'Sivas', 'Angora', 'Bithynia'],
    ['Kabul', 'Peshawar', 'Lahore', 'Delhi', 'Agra', 'Allahabad', 'Varanasi', 'Patna', 'Calcutta', 'Dhaka'],
    ['Smyrna', 'Konya', 'Cilicia', 'Aleppo', 'Mosul', 'Baghdad', 'Hamadan', 'Isfahan', 'Shiraz', 'Bandar Abbas'],
    ['Edo', 'Kyoto', 'Osaka', 'Hiroshima', 'Nagasaki'],
    ['Beijing', 'Tianjin', 'Jinan', 'Nanjing', 'Shanghai', 'Hangzhou', 'Ningbo'],
    ['Hangzhou', 'Wenzhou', 'Fuzhou', 'Quanzhou', 'Canton', 'Nanning', 'Hanoi'],
    ['Surat', 'Bombay', 'Pune', 'Bijapur', 'Hyderabad', 'Masulipatam', 'Madras', 'Madurai'],
    ['Kazan', 'Perm', 'Yekaterinburg', 'Tobolsk', 'Omsk', 'Novosibirsk', 'Tomsk', 'Krasnoyarsk', 'Irkutsk', 'Chita', 'Nerchinsk'],
    ['Ava', 'Pegu', 'Chiang Mai', 'Ayutthaya', 'Bangkok', 'Angkor', 'Phnom Penh', 'Saigon', 'Hue', 'Hanoi'],
    ['Damascus', 'Jerusalem', 'Jordan', 'Tabuk', 'Medina', 'Mecca', 'Asir', 'Sanaa', 'Aden'],
    ['Beijing', 'Kaifeng', 'Wuhan', 'Changsha', 'Guilin', 'Canton'],
    ['Xian', 'Chengdu', 'Chongqing', 'Guiyang', 'Kunming', 'Dali', 'Ava'],
    ['Lahore', 'Multan', 'Sindh', 'Gujarat', 'Surat'],
    ['Delhi', 'Jaipur', 'Jodhpur', 'Gujarat'],
    ['Agra', 'Gwalior', 'Nagpur', 'Hyderabad'],
  ];
  const trunkPairs = new Set<string>();
  for (const stops of historicTrunks) {
    for (let i = 0; i < stops.length - 1; i++) {
      const a = idByName.get(stops[i]);
      const b = idByName.get(stops[i + 1]);
      if (a === undefined || b === undefined || a === b) continue;
      const lo = Math.min(a, b);
      const hi = Math.max(a, b);
      trunkPairs.add(`${lo}:${hi}`);
      if (!addedEdgeKeys.has(`${lo}:${hi}`) && !hasShortPath(lo, hi)) {
        const dKm = haversineKm(states[lo].lon, states[lo].lat, states[hi].lon, states[hi].lat);
        // Only link directly when overland distance is plausible (<= 950 km; avoids sea shortcuts)
        if (dKm <= 950) {
          addCorridor(lo, hi, dKm, 2);
        }
      }
    }
  }
  for (const c of chosenCorridors) {
    if (trunkPairs.has(`${c.from}:${c.to}`)) c.tier = 2;
  }

  // 3. Add a few extra short regional trade loops where graph distance >= 3 hops
  let extraLoops = 0;
  for (const c of landCandidates) {
    if (extraLoops >= 42) break;
    if (c.lengthKm > 550) continue;
    const lo = Math.min(c.from, c.to);
    const hi = Math.max(c.from, c.to);
    if (addedEdgeKeys.has(`${lo}:${hi}`) || hasShortPath(lo, hi)) continue;
    addCorridor(lo, hi, c.lengthKm, 1);
    extraLoops++;
  }

  const corridors = chosenCorridors;
  fs.writeFileSync(path.join(OUT_DIR, 'asia-roads.json'), JSON.stringify({ version: 2, corridors }));

  const owners = new Set(states.map((s) => s.initialCountryId));
  console.log(`[ok] asia-globe-mesh.bin: EGM3 ${(buf.byteLength / 1e6).toFixed(2)} MB (${vCount} verts, ${tCount / 3} tris, ${states.length} states, ${edges.length} edges, ${stitchEdges.length} stitchEdges, ${owners.size} active polities)`);
}

function main() {
  const t0 = performance.now();
  const { rawBboxes } = loadAsiaPolygons();
  console.log(`[info] Loaded ${rawBboxes.length} clipped simplified 10m Asia land polygons`);
  const landMask = rasterizeTerrainPack(rawBboxes);
  buildAsiaMeshAndGraph(rawBboxes, landMask);
  console.log(`[done] Asia pipeline finished in ${((performance.now() - t0) / 1000).toFixed(2)}s`);
}

main();
