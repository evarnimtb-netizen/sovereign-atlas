import type { GeoProjection } from 'd3-geo';
import type { GraphEdge, StateNode } from '../types/map.ts';
import { getCountryById } from './mapModes.ts';

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const KM_PER_DEG = 111.195;

export interface CurvedRealmLabel {
  countryId: number;
  text: string;
  stateCount: number;
  /** Area of the primary land-connected heartland component (km²), used for placement priority. */
  areaKm2: number;
  /** Quadratic Bezier control points in geographic (lon, lat) degrees: p0 (start), p1 (ctrl), p2 (end). */
  p0: [number, number];
  p1: [number, number];
  p2: [number, number];
  /** Center unit sphere vector for fast horizon dot-product culling. */
  centerVec: [number, number, number];
  /** Angular span in degrees along principal axis (used for visual sizing). */
  spanDeg: number;
  /** Exact safe angular span in radians along the territory's principal axis. */
  spanRad: number;
  /** Lateral territory thickness in radians perpendicular to the spine. */
  widthRad: number;
}

export interface CollisionDisc {
  x: number;
  y: number;
  r: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Extracts each realm's true largest land-connected component via BFS over real
 * land/river graph edges so exclaves (East Prussia, Norway, Crete, Naples/Flanders)
 * NEVER pull a country's curved name off-center or across open sea!
 */
function pickLandConnectedHeartland(
  list: readonly StateNode[],
  landAdj: Map<number, number[]>,
  capitalName?: string,
): { nodes: StateNode[]; areaKm2: number; interiorDegree: Map<number, number> } {
  const ownedSet = new Set<number>(list.map((s) => s.id));
  const nodeById = new Map<number, StateNode>(list.map((s) => [s.id, s]));
  const interiorDegree = new Map<number, number>();

  for (const s of list) {
    const nbs = landAdj.get(s.id);
    let deg = 0;
    if (nbs) {
      for (let i = 0; i < nbs.length; i++) {
        if (ownedSet.has(nbs[i])) deg++;
      }
    }
    interiorDegree.set(s.id, deg);
  }

  if (list.length <= 2) {
    let areaKm2 = 0;
    for (let i = 0; i < list.length; i++) areaKm2 += Math.max(250, list[i].areaKm2 || 250);
    return { nodes: [...list], areaKm2, interiorDegree };
  }

  const visited = new Set<number>();
  const components: Array<{ nodes: StateNode[]; area: number; hasCapital: boolean }> = [];

  for (const start of list) {
    if (visited.has(start.id)) continue;
    visited.add(start.id);
    const queue = [start.id];
    const nodes: StateNode[] = [];
    let area = 0;
    let hasCapital = false;

    while (queue.length > 0) {
      const curId = queue.pop()!;
      const cur = nodeById.get(curId);
      if (!cur) continue;
      nodes.push(cur);
      area += Math.max(350, cur.areaKm2 || 350);
      if (capitalName && cur.name === capitalName) hasCapital = true;

      const nbs = landAdj.get(curId);
      if (!nbs) continue;
      for (let i = 0; i < nbs.length; i++) {
        const nb = nbs[i];
        if (!visited.has(nb) && ownedSet.has(nb)) {
          visited.add(nb);
          queue.push(nb);
        }
      }
    }

    components.push({ nodes, area, hasCapital });
  }

  components.sort((a, b) => b.area - a.area);
  const largest = components[0];
  // Prefer capital's land component if it represents a substantial heartland (>= 30% of largest)
  const capComp = components.find((c) => c.hasCapital);
  if (capComp && capComp.area >= largest.area * 0.30 && capComp.nodes.length >= 2) {
    return { nodes: capComp.nodes, areaKm2: capComp.area, interiorDegree };
  }
  return { nodes: largest.nodes, areaKm2: largest.area, interiorDegree };
}

/**
 * Computes territory-fitted quadratic Bezier label spines for every realm:
 * - Follows each country's actual medial/concave bend by partitioning states along
 *   the principal axis into left / middle / right thirds and anchoring the curve
 *   midpoint through the middle third's weighted center.
 * - Stores safe angular span (`spanRad`) and lateral thickness (`widthRad`) so
 *   smaller realms stay gracefully proportioned inside their own borders.
 */
export function buildCurvedRealmLabels(
  states: readonly StateNode[],
  owners: Int32Array,
  edges: readonly GraphEdge[] = [],
): CurvedRealmLabel[] {
  const landAdj = new Map<number, number[]>();
  for (let i = 0; i < edges.length; i++) {
    const e = edges[i];
    if (e.kind !== 'land' && e.kind !== 'river') continue;
    let a = landAdj.get(e.from);
    if (!a) {
      a = [];
      landAdj.set(e.from, a);
    }
    a.push(e.to);
    let b = landAdj.get(e.to);
    if (!b) {
      b = [];
      landAdj.set(e.to, b);
    }
    b.push(e.from);
  }

  const grouped = new Map<number, StateNode[]>();
  for (let i = 0; i < states.length; i++) {
    const cid = owners[i] ?? 0;
    let list = grouped.get(cid);
    if (!list) {
      list = [];
      grouped.set(cid, list);
    }
    list.push(states[i]);
  }

  const results: CurvedRealmLabel[] = [];

  for (const [countryId, list] of grouped.entries()) {
    if (countryId < 0) continue;
    if (list.length === 0) continue;
    const seed = getCountryById(countryId);
    const text = (seed?.shortName ?? `Realm ${countryId}`).toUpperCase();
    const { nodes: core, areaKm2, interiorDegree } = pickLandConnectedHeartland(
      list,
      landAdj,
      seed?.capitalHubName,
    );

    const weights: number[] = new Array(core.length);
    let totalW = 0;
    let wx = 0, wy = 0, wz = 0;
    for (let i = 0; i < core.length; i++) {
      const s = core[i];
      const deg = interiorDegree.get(s.id) ?? 0;
      const interiorMult = 1.0 + deg * 0.65;
      const w = Math.max(300, s.areaKm2 || 300) * interiorMult;
      weights[i] = w;
      totalW += w;
      wx += s.centroid3d[0] * w;
      wy += s.centroid3d[1] * w;
      wz += s.centroid3d[2] * w;
    }
    const len = Math.hypot(wx, wy, wz) || 1;
    const cx3 = wx / len, cy3 = wy / len, cz3 = wz / len;
    const coreLat = Math.asin(clamp(cz3, -1, 1)) * RAD2DEG;
    const coreLon = Math.atan2(cy3, cx3) * RAD2DEG;
    const coreCos = Math.max(0.28, Math.cos(coreLat * DEG2RAD));

    if (core.length === 1) {
      const s = core[0];
      const radDeg = Math.sqrt(Math.max(200, s.areaKm2)) / KM_PER_DEG;
      const halfSpanDeg = clamp(radDeg * 0.72, 0.42, 1.65);
      const halfLon = halfSpanDeg / coreCos;
      const archDeg = clamp(halfSpanDeg * 0.12, 0.05, 0.16);
      const widthDeg = clamp(radDeg * 0.95, 0.35, 1.6);
      results.push({
        countryId,
        text,
        stateCount: list.length,
        areaKm2,
        p0: [coreLon - halfLon, coreLat - archDeg * 0.4],
        p1: [coreLon, coreLat + archDeg],
        p2: [coreLon + halfLon, coreLat - archDeg * 0.4],
        centerVec: [cx3, cy3, cz3],
        spanDeg: halfSpanDeg * 2,
        spanRad: halfSpanDeg * 2 * DEG2RAD,
        widthRad: widthDeg * DEG2RAD,
      });
      continue;
    }

    // Interior-weighted 2D covariance matrix in tangent degrees
    let sxx = 0, sxy = 0, syy = 0;
    for (let i = 0; i < core.length; i++) {
      const s = core[i];
      const w = weights[i];
      const dx = (s.lon - coreLon) * coreCos;
      const dy = s.lat - coreLat;
      sxx += w * dx * dx;
      sxy += w * dx * dy;
      syy += w * dy * dy;
    }

    const trace = sxx + syy;
    const diff = sxx - syy;
    const disc = Math.sqrt(diff * diff + 4 * sxy * sxy);
    const anisotropy = trace > 1e-4 ? disc / trace : 0;

    const angle = anisotropy < 0.22 ? 0 : 0.5 * Math.atan2(2 * sxy, diff);
    let ux = Math.cos(angle);
    let uy = Math.sin(angle);
    if (ux < 0) {
      ux = -ux;
      uy = -uy;
    }
    const maxTilt = 52 * DEG2RAD;
    const clampedAngle = clamp(Math.atan2(uy, ux), -maxTilt, maxTilt);
    ux = Math.cos(clampedAngle);
    uy = Math.sin(clampedAngle);
    const px = -uy;
    const py = ux;

    // Project every state onto (t along spine, n perpendicular to spine)
    const projT = new Float64Array(core.length);
    const projN = new Float64Array(core.length);
    let minT = Infinity, maxT = -Infinity;
    let sumN2 = 0;
    let avgStateRadDeg = 0;
    for (let i = 0; i < core.length; i++) {
      const s = core[i];
      const dx = (s.lon - coreLon) * coreCos;
      const dy = s.lat - coreLat;
      const t = dx * ux + dy * uy;
      const n = dx * px + dy * py;
      projT[i] = t;
      projN[i] = n;
      if (t < minT) minT = t;
      if (t > maxT) maxT = t;
      sumN2 += weights[i] * n * n;
      avgStateRadDeg += Math.sqrt(Math.max(200, s.areaKm2)) / KM_PER_DEG;
    }
    avgStateRadDeg /= core.length;

    const rawSpan = Math.max(0.4, maxT - minT);
    const cut1 = minT + rawSpan / 3;
    const cut2 = minT + (rawSpan * 2) / 3;

    // Split states into left / middle / right thirds along the principal axis
    // to anchor a genuine territory-fitted 3-point medial curve!
    let wL = 0, tL = 0, nL = 0;
    let wM = 0, tM = 0, nM = 0;
    let wR = 0, tR = 0, nR = 0;
    for (let i = 0; i < core.length; i++) {
      const t = projT[i];
      const n = projN[i];
      const w = weights[i];
      if (t <= cut1) {
        wL += w; tL += w * t; nL += w * n;
      } else if (t >= cut2) {
        wR += w; tR += w * t; nR += w * n;
      } else {
        wM += w; tM += w * t; nM += w * n;
      }
    }

    // Smooth fallback for sparse 2-3 state realms
    const endInset = core.length <= 4 ? 0.36 : 0.40;
    const halfSpan = clamp(rawSpan * endInset + avgStateRadDeg * 0.25, 0.75, 8.2);
    const spanCenter = (minT + maxT) * 0.5;

    const leftT = wL > 0 ? clamp(tL / wL, spanCenter - halfSpan, spanCenter - halfSpan * 0.35) : spanCenter - halfSpan * 0.88;
    const leftN = wL > 0 ? nL / wL : 0;
    const rightT = wR > 0 ? clamp(tR / wR, spanCenter + halfSpan * 0.35, spanCenter + halfSpan) : spanCenter + halfSpan * 0.88;
    const rightN = wR > 0 ? nR / wR : 0;
    const midT = wM > 0 ? tM / wM : (leftT + rightT) * 0.5;
    const midN = wM > 0 ? nM / wM : (leftN + rightN) * 0.5;

    // Exact quadratic Bezier control point so Q(0.5) passes through (midT, midN)
    const chordMidN = 0.5 * (leftN + rightN);
    let bendN = (midN - chordMidN) * 2.0;
    const maxBend = clamp(halfSpan * 0.46, 0.25, 2.1);
    bendN = clamp(bendN, -maxBend, maxBend);
    // Keep a gentle graceful cartographic arch when the territory itself is nearly straight
    if (Math.abs(bendN) < halfSpan * 0.08) {
      bendN = (bendN >= 0 ? 1 : -1) * clamp(halfSpan * 0.12, 0.14, 0.72);
    }

    const ctrlT = clamp(midT * 2 - 0.5 * (leftT + rightT), leftT + (rightT - leftT) * 0.2, rightT - (rightT - leftT) * 0.2);
    const ctrlN = chordMidN + bendN;

    const toGeo = (t: number, n: number): [number, number] => [
      coreLon + (t * ux + n * px) / coreCos,
      coreLat + (t * uy + n * py),
    ];

    const p0 = toGeo(leftT, leftN);
    const p1 = toGeo(ctrlT, ctrlN);
    const p2 = toGeo(rightT, rightN);

    const safeSpanDeg = Math.max(0.7, Math.hypot(rightT - leftT, rightN - leftN));
    const lateralStd = Math.sqrt(sumN2 / Math.max(1, totalW));
    const widthDeg = clamp(lateralStd * 2.1 + avgStateRadDeg * 0.85, 0.45, 7.5);

    const midGeo = toGeo(0.25 * leftT + 0.5 * ctrlT + 0.25 * rightT, 0.25 * leftN + 0.5 * ctrlN + 0.25 * rightN);
    const mLatR = midGeo[1] * DEG2RAD;
    const mLonR = midGeo[0] * DEG2RAD;

    results.push({
      countryId,
      text,
      stateCount: list.length,
      areaKm2,
      p0,
      p1,
      p2,
      centerVec: [
        Math.cos(mLatR) * Math.cos(mLonR),
        Math.cos(mLatR) * Math.sin(mLonR),
        Math.sin(mLatR),
      ],
      spanDeg: safeSpanDeg,
      spanRad: safeSpanDeg * DEG2RAD,
      widthRad: widthDeg * DEG2RAD,
    });
  }

  // Largest empires first so smaller realms curve/nudge gracefully around them
  results.sort((a, b) => b.areaKm2 - a.areaKm2 || b.stateCount - a.stateCount);
  return results;
}

function evalQuad(
  ax: number, ay: number,
  bx: number, by: number,
  cx: number, cy: number,
  t: number,
): [number, number, number] {
  const u = 1 - t;
  const x = u * u * ax + 2 * u * t * bx + t * t * cx;
  const y = u * u * ay + 2 * u * t * by + t * t * cy;
  const dx = 2 * u * (bx - ax) + 2 * t * (cx - bx);
  const dy = 2 * u * (by - ay) + 2 * t * (cy - by);
  return [x, y, Math.atan2(dy, dx)];
}

function buildArcTable(
  ax: number, ay: number,
  bx: number, by: number,
  cx: number, cy: number,
  samples: number,
  out: Float32Array,
): number {
  out[0] = 0;
  let px = ax, py = ay;
  for (let k = 1; k <= samples; k++) {
    const [nx, ny] = evalQuad(ax, ay, bx, by, cx, cy, k / samples);
    out[k] = out[k - 1] + Math.hypot(nx - px, ny - py);
    px = nx;
    py = ny;
  }
  return out[samples];
}

function distToT(d: number, arcLen: number, cumLen: Float32Array, samples: number): number {
  const clamped = clamp(d, 0, arcLen);
  for (let k = 1; k <= samples; k++) {
    if (clamped <= cumLen[k]) {
      const seg = cumLen[k] - cumLen[k - 1];
      const frac = seg > 1e-4 ? (clamped - cumLen[k - 1]) / seg : 0;
      return (k - 1 + frac) / samples;
    }
  }
  return 1;
}

function sampleCandidateDiscs(
  ax: number, ay: number,
  bx: number, by: number,
  cx: number, cy: number,
  startDist: number,
  totalWordW: number,
  fontSize: number,
  arcLen: number,
  cumLen: Float32Array,
  samples: number,
): CollisionDisc[] {
  const count = clamp(Math.ceil(totalWordW / Math.max(10, fontSize * 0.9)), 5, 7);
  const radius = fontSize * 0.54 + 4.0;
  const discs: CollisionDisc[] = new Array(count);
  const spanStart = clamp(startDist + fontSize * 0.25, 0, arcLen);
  const spanEnd = clamp(startDist + totalWordW - fontSize * 0.25, spanStart, arcLen);
  for (let i = 0; i < count; i++) {
    const u = count === 1 ? 0.5 : i / (count - 1);
    const t = distToT(spanStart + u * (spanEnd - spanStart), arcLen, cumLen, samples);
    const [x, y] = evalQuad(ax, ay, bx, by, cx, cy, t);
    discs[i] = { x, y, r: radius };
  }
  return discs;
}

function collidesWithPlaced(candidate: readonly CollisionDisc[], placed: readonly CollisionDisc[]): boolean {
  for (let i = 0; i < candidate.length; i++) {
    const a = candidate[i];
    for (let j = 0; j < placed.length; j++) {
      const b = placed[j];
      const dx = a.x - b.x;
      const dy = a.y - b.y;
      const minD = a.r + b.r;
      if (dx * dx + dy * dy < minD * minD) return true;
    }
  }
  return false;
}

const FONT_SCALES = [1.0, 0.84, 0.72] as const;

/**
 * Renders non-overlapping curved tracked uppercase serif country names.
 * - Places largest empires first; smaller realms bend (increasing quadratic arch)
 *   or offset perpendicular to curve gracefully around neighbors.
 * - Falls back to stepped-down font sizes (`0.84x`, `0.72x` >= `9.5px`) and defers
 *   crowded tiny realms until zoomed closer — NEVER draws overlapping country names.
 */
interface GlyphSprite {
  canvas: HTMLCanvasElement;
  advance: number;
  w: number;
  h: number;
  anchorX: number;
  anchorY: number;
}

const glyphWidthCache = new Map<string, number>();
const glyphSpriteCache = new Map<string, GlyphSprite>();
const GLYPH_OVERSAMPLE = 2;

function measureCharCached(ctx: CanvasRenderingContext2D, fontBucket: number, ch: string): number {
  const key = `${fontBucket}:${ch}`;
  const hit = glyphWidthCache.get(key);
  if (hit !== undefined) return hit;
  const w = ctx.measureText(ch).width;
  if (glyphWidthCache.size < 4096) glyphWidthCache.set(key, w);
  return w;
}

/**
 * Pre-renders a single outlined serif glyph onto a 2x-oversampled offscreen canvas once,
 * eliminating expensive per-frame Skia Bézier strokeText() tessellation on MacBook Air / integrated GPUs!
 */
export function getOutlinedGlyphSprite(
  ch: string,
  fontPx: number,
  styleKind: 'realm' | 'river' | 'sea' | 'lake',
): GlyphSprite | null {
  if (typeof document === 'undefined') return null;
  const bucket = Math.max(8, Math.round(fontPx));
  const key = `${styleKind}:${bucket}:${ch}`;
  const hit = glyphSpriteCache.get(key);
  if (hit) return hit;
  if (glyphSpriteCache.size >= 2048) {
    glyphSpriteCache.clear();
  }
  const c = document.createElement('canvas');
  const gctx = c.getContext('2d');
  if (!gctx) return null;
  const fontStr =
    styleKind === 'realm'
      ? `700 ${bucket}px "Crimson Pro", "Palatino Linotype", "Georgia", serif`
      : styleKind === 'sea'
        ? `italic 500 ${bucket}px "Crimson Pro", "Palatino Linotype", "Georgia", serif`
        : styleKind === 'lake'
          ? `italic 600 ${bucket}px "Crimson Pro", "Palatino Linotype", "Georgia", serif`
          : `italic 600 ${bucket}px "Crimson Pro", Georgia, serif`;
  gctx.font = fontStr;
  const advance = Math.max(2, gctx.measureText(ch).width);
  const strokeW =
    styleKind === 'realm'
      ? Math.max(3.2, bucket * 0.24)
      : styleKind === 'sea'
        ? Math.max(2.6, bucket * 0.23)
        : styleKind === 'lake'
          ? Math.max(2.4, bucket * 0.23)
          : Math.max(2.1, bucket * 0.22);
  const pad = Math.ceil(strokeW + 3);
  const w = Math.ceil(advance + pad * 2);
  const h = Math.ceil(bucket * 1.35 + pad * 2);
  c.width = Math.max(1, w * GLYPH_OVERSAMPLE);
  c.height = Math.max(1, h * GLYPH_OVERSAMPLE);
  gctx.scale(GLYPH_OVERSAMPLE, GLYPH_OVERSAMPLE);
  gctx.font = fontStr;
  gctx.textAlign = 'center';
  gctx.textBaseline = 'middle';
  gctx.lineJoin = 'round';
  gctx.lineCap = 'round';
  const ax = w * 0.5;
  const ay = h * 0.5;
  if (styleKind === 'realm') {
    gctx.strokeStyle = 'rgba(14, 9, 5, 0.92)';
    gctx.lineWidth = strokeW;
    gctx.strokeText(ch, ax, ay + 0.6);
    gctx.fillStyle = '#fbf4e4';
    gctx.fillText(ch, ax, ay);
  } else if (styleKind === 'sea') {
    gctx.strokeStyle = 'rgba(8, 22, 34, 0.88)';
    gctx.lineWidth = strokeW;
    gctx.strokeText(ch, ax, ay + 0.4);
    gctx.fillStyle = 'rgba(226, 243, 252, 0.96)';
    gctx.fillText(ch, ax, ay);
  } else if (styleKind === 'lake') {
    gctx.strokeStyle = 'rgba(8, 26, 40, 0.90)';
    gctx.lineWidth = strokeW;
    gctx.strokeText(ch, ax, ay + 0.3);
    gctx.fillStyle = 'rgba(230, 248, 255, 0.98)';
    gctx.fillText(ch, ax, ay);
  } else {
    gctx.strokeStyle = 'rgba(14, 34, 48, 0.82)';
    gctx.lineWidth = strokeW;
    gctx.strokeText(ch, ax, ay);
    gctx.fillStyle = 'rgba(220, 240, 248, 0.90)';
    gctx.fillText(ch, ax, ay);
  }
  const sprite: GlyphSprite = { canvas: c, advance, w, h, anchorX: ax, anchorY: ay };
  glyphSpriteCache.set(key, sprite);
  return sprite;
}

export function drawCurvedRealmLabels(
  ctx: CanvasRenderingContext2D,
  labels: readonly CurvedRealmLabel[],
  projection: GeoProjection,
  camVec: [number, number, number],
  cosCone: number,
  zoomRatio: number,
  viewportW: number,
  viewportH: number,
  baseAlpha: number,
  projectPoint?: (lon: number, lat: number) => [number, number] | null,
  obstacles?: readonly CollisionDisc[],
): void {
  if (baseAlpha <= 0.04 || labels.length === 0) return;

  const safeTop = 82;
  const safeBottom = Math.max(safeTop + 40, viewportH - 84);
  const SAMPLES = 12;
  const cumLen = new Float32Array(SAMPLES + 1);
  const placedDiscs: CollisionDisc[] = obstacles ? obstacles.slice() : [];

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';

  for (let i = 0; i < labels.length; i++) {
    const lbl = labels[i];
    if (lbl.stateCount <= 1 && zoomRatio < 2.1) continue;

    const dot =
      lbl.centerVec[0] * camVec[0] +
      lbl.centerVec[1] * camVec[1] +
      lbl.centerVec[2] * camVec[2];
    if (dot < Math.max(0.10, cosCone + 0.05)) continue;

    const s0 = projectPoint ? projectPoint(lbl.p0[0], lbl.p0[1]) : projection(lbl.p0);
    const s1 = projectPoint ? projectPoint(lbl.p1[0], lbl.p1[1]) : projection(lbl.p1);
    const s2 = projectPoint ? projectPoint(lbl.p2[0], lbl.p2[1]) : projection(lbl.p2);
    if (!s0 || !s1 || !s2) continue;

    const minX = Math.min(s0[0], s1[0], s2[0]);
    const maxX = Math.max(s0[0], s1[0], s2[0]);
    const minY = Math.min(s0[1], s1[1], s2[1]);
    const maxY = Math.max(s0[1], s1[1], s2[1]);
    if (maxX < -60 || minX > viewportW + 60 || maxY < 10 || minY > viewportH - 10) continue;

    let baseAx = s0[0], baseAy = s0[1];
    let baseBx = s1[0], baseBy = s1[1];
    let baseCx = s2[0], baseCy = s2[1];
    if (baseCx < baseAx) {
      const tx = baseAx, ty = baseAy;
      baseAx = baseCx; baseAy = baseCy;
      baseCx = tx; baseCy = ty;
    }

    // Gently nudge midpoint Y inside safe HUD band [safeTop .. safeBottom]
    const midY = 0.25 * baseAy + 0.5 * baseBy + 0.25 * baseCy;
    let shiftY = 0;
    if (midY < safeTop && midY > 16) {
      shiftY = Math.min(46, safeTop - midY);
    } else if (midY > safeBottom && midY < viewportH - 16) {
      shiftY = -Math.min(46, midY - safeBottom);
    }
    baseAy += shiftY;
    baseBy += shiftY;
    baseCy += shiftY;

    const baseArcLen = buildArcTable(baseAx, baseAy, baseBx, baseBy, baseCx, baseCy, SAMPLES, cumLen);
    if (baseArcLen < 26) continue;

    // Cap base font size by BOTH spine length and territory lateral thickness (`widthRad`)
    // Bold readable Paradox macro serif sizing (11..38px) so France/Prussia/Ottomans read unmistakably at campaign start!
    const charCount = Math.max(3, lbl.text.length);
    const aspectRatio = lbl.spanRad > 1e-4 ? lbl.widthRad / lbl.spanRad : 0.45;
    const widthCapPx = clamp(baseArcLen * aspectRatio * 1.02, 11.5, 38);
    const rawFontSize = clamp(Math.min(baseArcLen / (charCount * 0.82), widthCapPx), 11.0, 38);
    const startFontSize = lbl.stateCount <= 2 ? Math.min(rawFontSize, 15.5) : rawFontSize;
    if (startFontSize < 10.0) continue;

    // Unit perpendicular vector to the screen-space chord (for curving & nudging around neighbors)
    const chordDx = baseCx - baseAx;
    const chordDy = baseCy - baseAy;
    const chordLen = Math.hypot(chordDx, chordDy) || 1;
    const perpX = -chordDy / chordLen;
    const perpY = chordDx / chordLen;

    const chars = Array.from(lbl.text);
    const widths: number[] = new Array(chars.length);

    let chosen: {
      ax: number; ay: number;
      bx: number; by: number;
      cx: number; cy: number;
      arcLen: number;
      fontSize: number;
      tracking: number;
      startDist: number;
      discs: CollisionDisc[];
    } | null = null;

    for (let si = 0; si < FONT_SCALES.length && !chosen; si++) {
      const fontSize = startFontSize * FONT_SCALES[si];
      if (fontSize < 9.5) continue;

      const fontBucket = Math.max(10, Math.round(fontSize));
      ctx.font = `700 ${fontBucket}px "Crimson Pro", "Palatino Linotype", "Georgia", serif`;
      let rawWordW = 0;
      for (let c = 0; c < chars.length; c++) {
        const w = measureCharCached(ctx, fontBucket, chars[c]);
        widths[c] = w;
        rawWordW += w;
      }

      // Candidate curve & perpendicular-dodge offsets:
      // 1. Ideal medial curve
      // 2. Increased/inverted arch bend (+18/-18 px) to curve around neighbors
      // 3. Perpendicular dodge (+/-0.55x, +/-1.1x fontSize) combined with gentle bending
      // 4. Stronger protective arch (+/-28 px)
      const offsets: readonly [number, number][] = [
        [0, 0],
        [0, 18],
        [0, -18],
        [0.55 * fontSize, 10],
        [-0.55 * fontSize, -10],
        [1.10 * fontSize, 16],
        [-1.10 * fontSize, -16],
        [0, 28],
        [0, -28],
      ];

      for (let oi = 0; oi < offsets.length; oi++) {
        const [perpShift, archDelta] = offsets[oi];
        const ax = baseAx + perpX * perpShift;
        const ay = baseAy + perpY * perpShift;
        const cx = baseCx + perpX * perpShift;
        const cy = baseCy + perpY * perpShift;
        const bx = baseBx + perpX * (perpShift + archDelta);
        const by = baseBy + perpY * (perpShift + archDelta);

        const candMidY = 0.25 * ay + 0.5 * by + 0.25 * cy;
        if (candMidY < safeTop - 18 || candMidY > safeBottom + 18) continue;

        const arcLen = buildArcTable(ax, ay, bx, by, cx, cy, SAMPLES, cumLen);
        const tracking = clamp(
          (arcLen * 0.86 - rawWordW) / Math.max(1, chars.length - 1),
          fontSize * 0.03,
          fontSize * 0.56,
        );
        const totalWordW = rawWordW + tracking * Math.max(0, chars.length - 1);
        if (totalWordW > arcLen * 1.03) continue;

        const startDist = Math.max(0, (arcLen - totalWordW) * 0.5);
        const discs = sampleCandidateDiscs(
          ax, ay, bx, by, cx, cy,
          startDist, totalWordW, fontSize, arcLen, cumLen, SAMPLES,
        );

        if (!collidesWithPlaced(discs, placedDiscs)) {
          chosen = { ax, ay, bx, by, cx, cy, arcLen, fontSize, tracking, startDist, discs };
          break;
        }
      }
    }

    if (!chosen) continue;

    for (let d = 0; d < chosen.discs.length; d++) placedDiscs.push(chosen.discs[d]);

    // Ensure cumLen matches the winning curved path and ALWAYS traverses in natural reading order:
    // - Predominantly vertical labels (e.g. ENGLAND, ITALY, SWEDEN): bottom-to-top (finalAy > finalCy -> angle ~ -PI/2)
    // - Horizontal/diagonal labels: strictly left-to-right (finalCx >= finalAx)
    // NEVER flip individual glyph angles by +/-PI opposite to curve traversal (prevents "DNALGNE" backwards text!).
    let finalAx = chosen.ax, finalAy = chosen.ay;
    const finalBx = chosen.bx, finalBy = chosen.by;
    let finalCx = chosen.cx, finalCy = chosen.cy;
    const fdx = finalCx - finalAx;
    const fdy = finalCy - finalAy;
    const shouldSwap =
      Math.abs(fdx) < Math.abs(fdy) * 0.35
        ? fdy > 0 // vertical: must march upward (finalCy < finalAy)
        : fdx < 0; // horizontal/diagonal: must march rightward (finalCx >= finalAx)
    if (shouldSwap) {
      const tx = finalAx, ty = finalAy;
      finalAx = finalCx; finalAy = finalCy;
      finalCx = tx; finalCy = ty;
    }
    buildArcTable(finalAx, finalAy, finalBx, finalBy, finalCx, finalCy, SAMPLES, cumLen);

    const sizeFade = clamp((chosen.arcLen - 26) / 44, 0.42, 1.0);
    const alpha = baseAlpha * sizeFade * (lbl.stateCount <= 1 ? 0.88 : 0.98);

    const drawFontBucket = Math.max(10, Math.round(chosen.fontSize));
    const glyphScale = chosen.fontSize / drawFontBucket;
    const baseTf = ctx.getTransform();
    ctx.globalAlpha = alpha;
    let cursor = chosen.startDist;
    for (let c = 0; c < chars.length; c++) {
      const ch = chars[c];
      const halfW = widths[c] * 0.5;
      const centerDist = cursor + halfW;
      cursor += widths[c] + chosen.tracking;

      if (ch === ' ') continue;
      const t = distToT(centerDist, chosen.arcLen, cumLen, SAMPLES);
      const [gx, gy, angle] = evalQuad(finalAx, finalAy, finalBx, finalBy, finalCx, finalCy, t);

      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);
      ctx.setTransform(
        baseTf.a * cosA + baseTf.c * sinA,
        baseTf.b * cosA + baseTf.d * sinA,
        -baseTf.a * sinA + baseTf.c * cosA,
        -baseTf.b * sinA + baseTf.d * cosA,
        baseTf.a * gx + baseTf.c * gy + baseTf.e,
        baseTf.b * gx + baseTf.d * gy + baseTf.f,
      );
      const sp = getOutlinedGlyphSprite(ch, drawFontBucket, 'realm');
      if (sp) {
        ctx.drawImage(
          sp.canvas,
          -sp.anchorX * glyphScale,
          -sp.anchorY * glyphScale,
          sp.w * glyphScale,
          sp.h * glyphScale,
        );
      } else {
        ctx.font = `700 ${chosen.fontSize.toFixed(1)}px "Crimson Pro", "Palatino Linotype", "Georgia", serif`;
        ctx.strokeStyle = 'rgba(14, 9, 5, 0.92)';
        ctx.lineWidth = Math.max(3.2, chosen.fontSize * 0.24);
        ctx.strokeText(ch, 0, 0.6);
        ctx.fillStyle = '#fbf4e4';
        ctx.fillText(ch, 0, 0);
      }
    }
    ctx.setTransform(baseTf);
  }

  ctx.restore();
}
