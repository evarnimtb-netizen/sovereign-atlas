import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { EuropeGraphData, StateNode } from '../src/types/map.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const MAPS_DIR = path.join(ROOT, 'public', 'maps');

const DEG2RAD = Math.PI / 180;
const EARTH_RADIUS_KM = 6371;

// Routing grid resolution (~7.5-10 km/cell across ETM1 Europe bounds [-25..48E, 34..72N])
const GW = 640;
const GH = 320;
const WATER_COST = 2500.0;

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
  lonMin: number;
  lonMax: number;
  latMin: number;
  latMax: number;
  rgba: Uint8Array;
}

function loadEuropeTerrain(): TerrainGrid {
  const buf = fs.readFileSync(path.join(MAPS_DIR, 'europe-terrain.bin'));
  const magic = buf.toString('ascii', 0, 4);
  if (magic !== 'ETM1') throw new Error(`Expected ETM1 magic, got ${magic}`);
  const w = buf.readUInt16LE(4);
  const h = buf.readUInt16LE(6);
  const seaLevel = buf[8];
  const lonMin = buf.readFloatLE(16);
  const lonMax = buf.readFloatLE(20);
  const latMin = buf.readFloatLE(24);
  const latMax = buf.readFloatLE(28);
  const rgba = new Uint8Array(buf.buffer, buf.byteOffset + 32, w * h * 4);
  return { w, h, seaLevel, lonMin, lonMax, latMin, latMax, rgba };
}

function sampleEtmPixel(etm: TerrainGrid, lon: number, lat: number): {
  h: number;
  nx: number;
  ny: number;
  tx: number;
  ty: number;
} {
  const u = (lon - etm.lonMin) / (etm.lonMax - etm.lonMin);
  const v = (etm.latMax - lat) / (etm.latMax - etm.latMin);
  const tx = clamp(Math.floor(u * etm.w), 0, etm.w - 1);
  const ty = clamp(Math.floor(v * etm.h), 0, etm.h - 1);
  const p = (ty * etm.w + tx) * 4;
  return {
    h: etm.rgba[p],
    nx: (etm.rgba[p + 1] - 128) / 127,
    ny: (etm.rgba[p + 2] - 128) / 127,
    tx,
    ty,
  };
}

function isEtmWaterAt(etm: TerrainGrid, lon: number, lat: number): boolean {
  if (lon < etm.lonMin || lon > etm.lonMax || lat < etm.latMin || lat > etm.latMax) return true;
  const { h } = sampleEtmPixel(etm, lon, lat);
  return h < etm.seaLevel;
}

/**
 * Checks whether a routing grid cell is water, sampling a 3x3 ETM1 neighborhood so narrow
 * carved bays/estuaries/lakes (Zuiderzee, Zeeland, Lake Geneva, Constance, Balaton, Ladoga, etc.)
 * are strictly preserved as impassable water without erasing thin peninsulas.
 */
function isRoutingCellWater(etm: TerrainGrid, tx: number, ty: number): boolean {
  const centerH = etm.rgba[(ty * etm.w + tx) * 4];
  if (centerH < etm.seaLevel) return true;

  let waterCount = 0;
  for (let dy = -1; dy <= 1; dy++) {
    const ny = ty + dy;
    if (ny < 0 || ny >= etm.h) continue;
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      const nx = tx + dx;
      if (nx < 0 || nx >= etm.w) continue;
      if (etm.rgba[(ny * etm.w + nx) * 4] < etm.seaLevel) waterCount++;
    }
  }
  // Keep 1-texel shoreline dry clearance around narrow bays & carved lakes (Balaton, Geneva, Firth of Forth)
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

function segmentTouchesWater(
  etm: TerrainGrid,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  samples = 5,
): boolean {
  for (let s = 1; s <= samples; s++) {
    const t = s / (samples + 1);
    if (isEtmWaterAt(etm, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t)) return true;
  }
  return false;
}

function douglasPeuckerDry(
  pts: Array<[number, number]>,
  tolDeg: number,
  etm: TerrainGrid,
): Array<[number, number]> {
  if (pts.length <= 2) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = 1;
  keep[pts.length - 1] = 1;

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
    const mustSplit =
      maxD > tolDeg || segmentTouchesWater(etm, ax, ay, bx, by, Math.min(8, hi - lo + 2));
    if (mustSplit && maxIdx > lo && maxIdx < hi) {
      keep[maxIdx] = 1;
      stack.push([lo, maxIdx], [maxIdx, hi]);
    }
  }

  const out: Array<[number, number]> = [];
  for (let i = 0; i < pts.length; i++) {
    if (keep[i]) out.push(pts[i]);
  }
  return out;
}

function chaikinSmoothDry(
  pts: Array<[number, number]>,
  etm: TerrainGrid,
  passes = 2,
): Array<[number, number]> {
  let cur = pts;
  for (let pass = 0; pass < passes; pass++) {
    if (cur.length < 3) break;
    const next: Array<[number, number]> = [cur[0]];
    for (let i = 0; i < cur.length - 1; i++) {
      const p = cur[i];
      const q = cur[i + 1];
      if (i > 0) {
        const ax = 0.75 * p[0] + 0.25 * q[0];
        const ay = 0.75 * p[1] + 0.25 * q[1];
        next.push(isEtmWaterAt(etm, ax, ay) ? p : [ax, ay]);
      }
      if (i < cur.length - 2) {
        const bx = 0.25 * p[0] + 0.75 * q[0];
        const by = 0.25 * p[1] + 0.75 * q[1];
        next.push(isEtmWaterAt(etm, bx, by) ? q : [bx, by]);
      }
    }
    next.push(cur[cur.length - 1]);
    cur = next;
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

  // ---- 1. Build 640x320 Terrain Least-Cost Routing Grid ----
  const nCells = GW * GH;
  const cellCost = new Float32Array(nCells);
  const cellWater = new Uint8Array(nCells);
  const cellElev = new Float32Array(nCells);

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

  const elevDenom = Math.max(1, 255 - etm.seaLevel);
  for (let gy = 0; gy < GH; gy++) {
    const lat = cellLatToDeg(gy);
    const row = gy * GW;
    for (let gx = 0; gx < GW; gx++) {
      const lon = cellLonToDeg(gx);
      const idx = row + gx;
      const sample = sampleEtmPixel(etm, lon, lat);
      const water = isRoutingCellWater(etm, sample.tx, sample.ty);
      if (water) {
        cellWater[idx] = 1;
        cellElev[idx] = 0;
        cellCost[idx] = WATER_COST;
        continue;
      }

      const elevNorm = Math.max(0, (sample.h - etm.seaLevel) / elevDenom);
      cellElev[idx] = elevNorm;

      // Combine ETM1 pre-baked normal slope + fine 3x3 height gradient
      let slopeSq = sample.nx * sample.nx + sample.ny * sample.ny;
      const txL = Math.max(0, sample.tx - 1);
      const txR = Math.min(etm.w - 1, sample.tx + 1);
      const tyU = Math.max(0, sample.ty - 1);
      const tyD = Math.min(etm.h - 1, sample.ty + 1);
      const hL = Math.max(etm.seaLevel, etm.rgba[(sample.ty * etm.w + txL) * 4]);
      const hR = Math.max(etm.seaLevel, etm.rgba[(sample.ty * etm.w + txR) * 4]);
      const hU = Math.max(etm.seaLevel, etm.rgba[(tyU * etm.w + sample.tx) * 4]);
      const hD = Math.max(etm.seaLevel, etm.rgba[(tyD * etm.w + sample.tx) * 4]);
      const gxElev = (hR - hL) / (2 * elevDenom);
      const gyElev = (hD - hU) / (2 * elevDenom);
      slopeSq += (gxElev * gxElev + gyElev * gyElev) * 32.0;

      let cost = 1.0 + slopeSq * 36.0;
      const altExcess = Math.max(0, elevNorm - 0.16);
      cost += altExcess * altExcess * 22.0;

      // Gentle lowland/valley preference
      if (elevNorm >= 0.015 && elevNorm <= 0.14 && slopeSq < 0.03) {
        cost *= 0.84;
      }

      // Smooth deterministic low-frequency micro-meander so even flat plains roads curve gently
      const meander = fbm2D(gx * 0.12 + 3.1, gy * 0.12 - 7.4);
      cost *= 0.91 + 0.20 * meander;

      cellCost[idx] = cost;
    }
  }

  // ---- 2. Curated Inter-City Corridor Graph (Kruskal MST + Top ~45 Trade Trunk Loops) ----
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

  interface CandidateEdge {
    lo: number;
    hi: number;
    lonA: number;
    latA: number;
    lonB: number;
    latB: number;
    weight: number;
    hubScore: number;
  }

  const seenPairs = new Set<number>();
  const candidates: CandidateEdge[] = [];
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
    if (!sA || !sB) continue;

    const terrainPenalty = 1.0 + Math.max(0, (e.terrainMultiplier || 1) - 1) * 0.45;
    const weight = Math.max(10, e.distanceKm || haversineKm(sA.lon, sA.lat, sB.lon, sB.lat)) * terrainPenalty;
    const hubScore =
      initialDev[lo] +
      initialDev[hi] +
      (sA.isCityState || sB.isCityState ? 0.35 : 0) +
      (sA.riverId && sB.riverId ? 0.14 : 0);

    candidates.push({
      lo,
      hi,
      lonA: sA.lon,
      latA: sA.lat,
      lonB: sB.lon,
      latB: sB.lat,
      weight,
      hubScore,
    });
  }

  // Kruskal MST
  candidates.sort((a, b) => a.weight - b.weight);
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

  for (const c of candidates) {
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

  // Top 48 regional trade/capital trunk loops where hop distance >= 3 (no tight triangles!)
  leftover.sort((a, b) => b.hubScore - a.hubScore || a.weight - b.weight);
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

  let extraLoops = 0;
  for (const c of leftover) {
    if (extraLoops >= 48) break;
    if (c.hubScore < 0.56) break;
    if (hasShortPath(c.lo, c.hi)) continue;
    chosen.push(c);
    addAdj(c.lo, c.hi);
    extraLoops++;
  }

  // ---- 3. Fast Binary-Heap 8-Connected A* Search ----
  const gScore = new Float32Array(nCells);
  const cameFrom = new Int32Array(nCells);
  const visitedStamp = new Uint32Array(nCells);
  const closedStamp = new Uint32Array(nCells);
  let curStamp = 0;

  // Flat binary min-heap (dynamically grows if needed, reused across all searches)
  let heapNodes = new Int32Array(16384);
  let heapF = new Float32Array(16384);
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

  const snapToDryCell = (lon: number, lat: number): [number, number] => {
    const gx0 = lonToGx(lon);
    const gy0 = latToGy(lat);
    if (!cellWater[gy0 * GW + gx0]) return [gx0, gy0];
    for (let r = 1; r <= 6; r++) {
      let bestGx = -1;
      let bestGy = -1;
      let bestD2 = Infinity;
      for (let dy = -r; dy <= r; dy++) {
        const gy = gy0 + dy;
        if (gy < 0 || gy >= GH) continue;
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
          const gx = gx0 + dx;
          if (gx < 0 || gx >= GW) continue;
          if (!cellWater[gy * GW + gx]) {
            const d2 = dx * dx + dy * dy;
            if (d2 < bestD2) {
              bestD2 = d2;
              bestGx = gx;
              bestGy = gy;
            }
          }
        }
      }
      if (bestGx >= 0) return [bestGx, bestGy];
    }
    return [gx0, gy0];
  };

  const DIRS: ReadonlyArray<readonly [number, number]> = [
    [1, 0], [-1, 0], [0, 1], [0, -1],
    [1, 1], [1, -1], [-1, 1], [-1, -1],
  ];
  // Admissible heuristic floor (strictly <= min possible land cellCost ~0.756)
  const HEUR_MIN_COST = 0.72;

  function routeAStar(
    startLon: number,
    startLat: number,
    goalLon: number,
    goalLat: number,
  ): { pts: Array<[number, number]>; waterSteps: number } | null {
    const [sx, sy] = snapToDryCell(startLon, startLat);
    const [tx, ty] = snapToDryCell(goalLon, goalLat);
    const startIdx = sy * GW + sx;
    const goalIdx = ty * GW + tx;
    if (startIdx === goalIdx) {
      return { pts: [[startLon, startLat], [goalLon, goalLat]], waterSteps: 0 };
    }

    // Generous search bounding box so mountain passes & coastal detours (Alps/Pyrenees/Zuiderzee) are never clipped
    const spanX = Math.max(26, Math.abs(tx - sx) + 28);
    const spanY = Math.max(22, Math.abs(ty - sy) + 24);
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
      const dxKm = rowDxKm[uy];

      for (let d = 0; d < 8; d++) {
        const vx = ux + DIRS[d][0];
        const vy = uy + DIRS[d][1];
        if (vx < minX || vx > maxX || vy < minY || vy > maxY) continue;
        const v = vy * GW + vx;
        if (closedStamp[v] === curStamp) continue;

        const stepKm =
          DIRS[d][0] === 0
            ? dLatKm
            : DIRS[d][1] === 0
              ? dxKm
              : Math.hypot(dxKm, dLatKm);
        let edgeCost = 0.5 * (cU + cellCost[v]);
        // Guard against jumping across narrow 1-texel lakes/fjords (e.g. Lake Balaton, Gulf of Corinth)
        if (!cellWater[u] && !cellWater[v]) {
          const mLon = 0.5 * (cellLonToDeg(ux) + cellLonToDeg(vx));
          const mLat = 0.5 * (cellLatToDeg(uy) + cellLatToDeg(vy));
          if (isEtmWaterAt(etm, mLon, mLat)) {
            edgeCost = WATER_COST;
          }
        }
        const stepCost = stepKm * edgeCost;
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

    const rev: number[] = [];
    let cur = goalIdx;
    let waterSteps = 0;
    while (cur >= 0) {
      rev.push(cur);
      if (cur !== startIdx && cur !== goalIdx && cellWater[cur]) waterSteps++;
      cur = cameFrom[cur];
    }
    rev.reverse();

    const pts: Array<[number, number]> = [[startLon, startLat]];
    for (let i = 1; i < rev.length - 1; i++) {
      const idx = rev[i];
      const gy = Math.floor(idx / GW);
      const gx = idx - gy * GW;
      pts.push([cellLonToDeg(gx), cellLatToDeg(gy)]);
    }
    pts.push([goalLon, goalLat]);
    return { pts, waterSteps };
  }

  // ---- 4. Route All Curated Corridors, Smooth, Simplify & Audit ----
  const corridors: RoadCorridorJson[] = [];
  let totalRatio = 0;
  let waterCrossingCorridors = 0;
  let totalWaterVertices = 0;
  let skippedSeaLocked = 0;

  for (const c of chosen) {
    const routed = routeAStar(c.lonA, c.latA, c.lonB, c.latB);
    if (!routed) continue;
    if (routed.waterSteps >= 2) {
      skippedSeaLocked++;
      continue;
    }

    const smoothed = chaikinSmoothDry(routed.pts, etm, 2);
    const simplified = douglasPeuckerDry(smoothed, 0.015, etm);
    const rounded: Array<[number, number]> = simplified.map(([lon, lat]) => [
      Number(lon.toFixed(3)),
      Number(lat.toFixed(3)),
    ]);

    let waterPts = 0;
    for (let i = 1; i < rounded.length - 1; i++) {
      if (isEtmWaterAt(etm, rounded[i][0], rounded[i][1])) waterPts++;
    }
    for (let i = 0; i < rounded.length - 1; i++) {
      if (segmentTouchesWater(etm, rounded[i][0], rounded[i][1], rounded[i + 1][0], rounded[i + 1][1], 4)) {
        waterPts++;
      }
    }
    if (waterPts > 0) waterCrossingCorridors++;
    totalWaterVertices += waterPts;

    const lengthKm = Math.max(10, Math.round(polylineLengthKm(rounded)));
    const directKm = Math.max(1, haversineKm(c.lonA, c.latA, c.lonB, c.latB));
    totalRatio += lengthKm / directKm;

    corridors.push({
      from: c.lo,
      to: c.hi,
      lengthKm,
      points: rounded,
    });
  }

  corridors.sort((a, b) => a.from - b.from || a.to - b.to);

  const payload: EuropeRoadsData = { version: 1, corridors };
  const outPath = path.join(MAPS_DIR, 'europe-roads.json');
  fs.writeFileSync(outPath, JSON.stringify(payload));

  // ---- 5. Detailed Audit Report ----
  const outBytes = fs.statSync(outPath).size;
  const mapFiles = fs.readdirSync(MAPS_DIR).filter((f) => !f.startsWith('.'));
  let totalMapsBytes = 0;
  for (const f of mapFiles) totalMapsBytes += fs.statSync(path.join(MAPS_DIR, f)).size;

  const avgDetour = corridors.length > 0 ? totalRatio / corridors.length : 1;
  const avgPts =
    corridors.reduce((s, c) => s + c.points.length, 0) / Math.max(1, corridors.length);

  console.log(`Built Terrain-Aware A* Winding Road Network (${Date.now() - t0} ms):`);
  console.log(
    `  Corridors routed: ${corridors.length} (MST+loops=${chosen.length}, skippedSeaLocked=${skippedSeaLocked})`,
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

  // Sample iconic mountain & lakeside corridors
  const stateName = (id: number) => stateById.get(id)?.name ?? `#${id}`;
  const sampleNames = [
    'Turin', 'Milan', 'Zurich', 'Vienna', 'Venice', 'Holland', 'Leeuwarden', 'Madrid', 'Bordeaux', 'Geneva',
  ];
  console.log('  Sample geography-hugging corridors:');
  for (const name of sampleNames) {
    const st = states.find((s) => s.name === name);
    if (!st) continue;
    const matches = corridors.filter((c) => c.from === st.id || c.to === st.id);
    if (!matches.length) continue;
    // Show highest-detour corridor for this hub
    let best = matches[0];
    let bestR = 0;
    for (const m of matches) {
      const a = stateById.get(m.from)!;
      const b = stateById.get(m.to)!;
      const r = m.lengthKm / Math.max(1, haversineKm(a.lon, a.lat, b.lon, b.lat));
      if (r > bestR) { bestR = r; best = m; }
    }
    const a = stateById.get(best.from)!;
    const b = stateById.get(best.to)!;
    const maxElev = best.points.reduce((mx, [lo, la]) => {
      const e = Math.max(0, (sampleEtmPixel(etm, lo, la).h - etm.seaLevel) / elevDenom);
      return Math.max(mx, e);
    }, 0);
    console.log(
      `    ${stateName(best.from)} <-> ${stateName(best.to)}: ${best.lengthKm} km (${bestR.toFixed(2)}x direct, ${best.points.length} pts, maxElev=${maxElev.toFixed(2)})`,
    );
  }

  if (totalMapsBytes > 12 * 1024 * 1024) {
    throw new Error(`public/maps/ exceeds 12 MB budget (${totalMapsBytes} bytes)`);
  }
}

main();
