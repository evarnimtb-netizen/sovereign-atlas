/**
 * Unified 3D Road & Railway Ribbon Mesh Builder for Meridian 1667.
 *
 * Key upgrades over the legacy 2-vertex flat strip in webglGlobe.ts:
 *   1. Deduplicates shared trunk segments (keeps highest tier per quantized edge so
 *      shared corridors NEVER stack 2x-5x translucent alpha!).
 *   2. 5-vertex cross-section crown (-1.0, -0.58, 0.0, +0.58, +1.0) with true 3D camber,
 *      recessed outer ditches, and independent per-vertex terrain elevation sampling.
 *   3. True Von Thunen width widening (1.0x wilderness -> 1.32x near town gates) +
 *      smooth Y-junction fan aprons + town-gate plaza flares merging into city skirts.
 *   4. Single unified crossing classifier outputting stone arch bridges, iron railway
 *      viaducts, and shallow stone ford causeways so 3D meshes and ribbons stay 1:1.
 *   5. Highland pass metadata (`passFactor`) driving dry-stone downhill retaining walls
 *      and alpine scree verges automatically in ROAD_FS.
 */

import type { TerrainPackData } from './pickBuffer.ts';
import { PolylineSdfGrid, smoothRoadPolyline, type SdfPolylineInput } from './proceduralWorldGraph.ts';
import {
  computeRiverCrossingBridges,
  type BridgeRiverInput,
  type RiverCrossingBridge,
} from './bridgeDockMeshes.ts';
import {
  RAIL_PARALLEL_OFFSET_MULT,
  ROAD_HALF_WIDTHS_RAD,
  ROAD_URBAN_PROX_KM,
  ROAD_URBAN_WIDTH_MULT,
  isRailTier,
  type RoadTier,
} from './roadConfig.ts';

const DEG2RAD = Math.PI / 180;
const EARTH_KM = 6371;

/**
 * Vertex layout (11 floats):
 *   0..2 : unit-sphere position (vec3)
 *   3..6 : uv = (across -1..1, alongKm, tier 0..4, urbanProx 0..1)
 *   7..8 : sunLight = (across, along) projected onto local road tangent frame
 *   9..10: meta = (crownHeightOffset -1..1, passFactor 0..1)
 */
export const ROAD_FLOATS_PER_VERT = 11;

export interface GroundRoadPolylineLike {
  points: ReadonlyArray<readonly [number, number]>;
  tier: RoadTier;
}

export interface CityEndpointSnapLike {
  readonly rawLon: number;
  readonly rawLat: number;
  readonly placedLon: number;
  readonly placedLat: number;
  readonly gateRad: number;
}

export type CrossingKind = 'stone_bridge' | 'rail_viaduct' | 'ford_causeway';

export interface UnifiedRiverCrossing extends RiverCrossingBridge {
  kind: CrossingKind;
}

export interface RoadJunctionNode {
  lon: number;
  lat: number;
  maxTier: RoadTier;
  degree: number;
}

export interface RoadMeshBuildResult {
  data: Float32Array;
  vertCount: number;
  smoothedInputs: SdfPolylineInput[];
  resolvedRoads: GroundRoadPolylineLike[];
  crossings: UnifiedRiverCrossing[];
  junctions: RoadJunctionNode[];
  /** Number of duplicate shared-trunk segments removed during deduplication. */
  dedupedSegments: number;
}

// 5-vertex cross-section stations: outer ditch -> kerb/shoulder -> crown -> kerb/shoulder -> outer ditch
const XSEC_U: readonly [number, number, number, number, number] = [-1.0, -0.58, 0.0, 0.58, 1.0];
const XSEC_CROWN: readonly [number, number, number, number, number] = [-0.65, 0.18, 1.0, 0.18, -0.65];

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function toSphere(lonDeg: number, latDeg: number): [number, number, number] {
  const lr = lonDeg * DEG2RAD;
  const pr = latDeg * DEG2RAD;
  const cp = Math.cos(pr);
  return [cp * Math.cos(lr), cp * Math.sin(lr), Math.sin(pr)];
}

function sampleTerrainMeta(
  ter: TerrainPackData | null | undefined,
  lon: number,
  lat: number,
): { water: boolean; elevNorm: number; slopeMag: number } {
  if (!ter) return { water: false, elevNorm: 0, slopeMag: 0 };
  const { width, height, seaLevel, minLon, maxLon, minLat, maxLat, rgba } = ter;
  if (lon < minLon || lon > maxLon || lat < minLat || lat > maxLat) {
    return { water: false, elevNorm: 0, slopeMag: 0 };
  }
  const px = Math.min(width - 1, Math.max(0, Math.floor(((lon - minLon) / (maxLon - minLon)) * width)));
  const py = Math.min(height - 1, Math.max(0, Math.floor(((maxLat - lat) / (maxLat - minLat)) * height)));
  const off = (py * width + px) * 4;
  const h = rgba[off];
  if (h <= seaLevel) return { water: true, elevNorm: 0, slopeMag: 0 };
  const elevNorm = (h - seaLevel) / Math.max(1, 255 - seaLevel);
  const nx = (rgba[off + 1] / 255) * 2 - 1;
  const ny = (rgba[off + 2] / 255) * 2 - 1;
  return { water: false, elevNorm, slopeMag: Math.hypot(nx, ny) };
}

function segKey(aLon: number, aLat: number, bLon: number, bLat: number): string {
  const qa0 = Math.round(aLon * 400);
  const qa1 = Math.round(aLat * 400);
  const qb0 = Math.round(bLon * 400);
  const qb1 = Math.round(bLat * 400);
  if (qa0 < qb0 || (qa0 === qb0 && qa1 <= qb1)) {
    return `${qa0},${qa1}|${qb0},${qb1}`;
  }
  return `${qb0},${qb1}|${qa0},${qa1}`;
}

function nodeKey(lon: number, lat: number): string {
  return `${Math.round(lon * 220)},${Math.round(lat * 220)}`;
}

/**
 * Classifies river crossings into 3 coherent architectural archetypes:
 *   - rail_viaduct  : any Tier 3 railway crossing a river
 *   - stone_bridge  : any road crossing a Tier 2 or Tier 3 river
 *   - ford_causeway : any road crossing a minor Tier 1 stream
 */
export function classifyUnifiedCrossings(
  roads: readonly GroundRoadPolylineLike[],
  rivers: readonly BridgeRiverInput[],
  isInsideLakeFn?: ((lon: number, lat: number) => boolean) | null,
): UnifiedRiverCrossing[] {
  if (roads.length === 0 || rivers.length === 0) return [];
  const mappedRoads = roads.map((r) => ({
    points: r.points,
    // Map asphalt tier 4 as highway priority 2 for bridge sizing/dedup
    tier: (r.tier === 4 ? 2 : r.tier) as 0 | 1 | 2 | 3,
  }));
  const raw = computeRiverCrossingBridges(mappedRoads, rivers, isInsideLakeFn, {
    smoothRoadPasses: 0,
    smoothRiverPasses: 2,
  });
  return raw.map((br) => {
    let kind: CrossingKind = 'stone_bridge';
    if (br.roadTier === 3) {
      kind = 'rail_viaduct';
    } else if (br.riverTier === 1) {
      kind = 'ford_causeway';
    }
    return { ...br, kind };
  });
}

/**
 * Builds the deduplicated 5-vertex crowned 3D ribbon mesh for all roads (Tier 0,1,2,4)
 * and railways (Tier 3), plus smooth Y-junction aprons and unified river crossings.
 */
export function buildCrownedRoadMesh(
  roads: readonly GroundRoadPolylineLike[],
  europeTerrain?: TerrainPackData | null,
  isInsideLakeFn?: ((lon: number, lat: number) => boolean) | null,
  riverSdf?: PolylineSdfGrid | null,
  citySnaps?: readonly CityEndpointSnapLike[] | null,
  rivers?: readonly BridgeRiverInput[] | null,
): RoadMeshBuildResult {
  const smoothedInputs: SdfPolylineInput[] = [];
  const resolvedRoads: GroundRoadPolylineLike[] = [];
  const out: number[] = [];

  const isWater = (lon: number, lat: number): boolean => {
    if (isInsideLakeFn && isInsideLakeFn(lon, lat)) return true;
    return sampleTerrainMeta(europeTerrain, lon, lat).water;
  };

  const snapCityEndpoint = (pt: readonly [number, number]): [number, number] | null => {
    if (!citySnaps || citySnaps.length === 0) return null;
    for (let ci = 0; ci < citySnaps.length; ci++) {
      const c = citySnaps[ci];
      const dRaw = Math.hypot(pt[0] - c.rawLon, pt[1] - c.rawLat);
      if (dRaw <= 0.045) {
        const shift = Math.hypot(c.placedLon - c.rawLon, c.placedLat - c.rawLat);
        if (shift > 0.012 && shift <= 0.14) {
          return [c.placedLon, c.placedLat];
        }
        return null;
      }
    }
    return null;
  };

  // Spatial lookup for city proximity (true Von Thunen widening near ANY town, not just corridor ends!)
  const cityLookupRadDeg = 0.65;
  const cityGrid = new Map<number, CityEndpointSnapLike[]>();
  const cKey = (cx: number, cy: number): number => (cx + 1024) * 4096 + (cy + 1024);
  if (citySnaps) {
    for (let i = 0; i < citySnaps.length; i++) {
      const cs = citySnaps[i];
      const cx = Math.floor(cs.placedLon / cityLookupRadDeg);
      const cy = Math.floor(cs.placedLat / cityLookupRadDeg);
      const k = cKey(cx, cy);
      let list = cityGrid.get(k);
      if (!list) {
        list = [];
        cityGrid.set(k, list);
      }
      list.push(cs);
    }
  }

  const nearestCityProx = (lon: number, lat: number): { prox: number; insideGate: boolean } => {
    if (!citySnaps || citySnaps.length === 0) return { prox: 0, insideGate: false };
    const cx = Math.floor(lon / cityLookupRadDeg);
    const cy = Math.floor(lat / cityLookupRadDeg);
    const cosL = Math.max(0.28, Math.cos(lat * DEG2RAD));
    let bestKm = 9999;
    let insideGate = false;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const list = cityGrid.get(cKey(cx + dx, cy + dy));
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const cs = list[i];
          const dLat = lat - cs.placedLat;
          const dLon = (lon - cs.placedLon) * cosL;
          const dRad = Math.hypot(dLon, dLat) * DEG2RAD;
          const dKm = dRad * EARTH_KM;
          if (dKm < bestKm) bestKm = dKm;
          // Merge road smoothly inside city outer skirt (0.28 * gateRad stops only at central plaza!)
          if (cs.gateRad > 0 && dRad < cs.gateRad * 0.28) insideGate = true;
        }
      }
    }
    return {
      prox: clamp01(1.0 - bestKm / ROAD_URBAN_PROX_KM),
      insideGate,
    };
  };

  // Deduplicate road segments highest-tier-first: asphalt (4) > imperial (2) > post (1) > rural (0).
  // Railways (tier 3) live in their own separate 'R:' namespace so they NEVER deduplicate or replace a road!
  // We sort railways ahead of roads only so rail tracks stay ordered cleanly, then draw roads underneath & rail alongside.
  const tierPriority = (t: RoadTier): number => (t === 3 ? 5 : t === 4 ? 4 : t);
  const orderedDesc = [...roads].sort((a, b) => tierPriority(b.tier) - tierPriority(a.tier));

  const seenSegs = new Set<string>();
  const roadSegSet = new Set<string>();
  const junctionStats = new Map<string, { sumLon: number; sumLat: number; count: number; maxTier: RoadTier; degree: number }>();
  let dedupedSegments = 0;

  interface ProcessedRoad {
    tier: RoadTier;
    pts: Array<[number, number]>;
    sph: Array<[number, number, number]>;
    cumKm: Float64Array;
    isCutPt: Uint8Array;
    isPass: Float32Array;
    urbanProx: Float32Array;
    isSkipSeg: Uint8Array;
  }

  const processed: ProcessedRoad[] = [];

  for (let ri = 0; ri < orderedDesc.length; ri++) {
    const road = orderedDesc[ri];
    if (road.points.length < 2) continue;

    // 0. Micro-snap riverside nudged endpoints so roads connect right to placed town gates
    const rawPts: Array<[number, number]> = road.points.map((p) => [p[0], p[1]]);
    const snapStart = snapCityEndpoint(rawPts[0]);
    if (snapStart) rawPts.unshift(snapStart);
    const snapEnd = snapCityEndpoint(rawPts[rawPts.length - 1]);
    if (snapEnd) rawPts.push(snapEnd);

    // 1. Pre-fillet any turn sharper than ~55° before Chaikin smoothing (prevents ribbon twists)
    const filletedPts: Array<[number, number]> = [];
    if (rawPts.length >= 3) {
      filletedPts.push([rawPts[0][0], rawPts[0][1]]);
      for (let i = 1; i < rawPts.length - 1; i++) {
        const pPrev = rawPts[i - 1];
        const pCur = rawPts[i];
        const pNext = rawPts[i + 1];
        const cosL = Math.max(0.25, Math.cos(pCur[1] * DEG2RAD));
        const ax = (pCur[0] - pPrev[0]) * cosL;
        const ay = pCur[1] - pPrev[1];
        const bx = (pNext[0] - pCur[0]) * cosL;
        const by = pNext[1] - pCur[1];
        const la = Math.hypot(ax, ay);
        const lb = Math.hypot(bx, by);
        const dotAB = la > 1e-6 && lb > 1e-6 ? (ax * bx + ay * by) / (la * lb) : 1;
        if (dotAB < 0.58) {
          const f = 0.30;
          filletedPts.push([pCur[0] + (pPrev[0] - pCur[0]) * f, pCur[1] + (pPrev[1] - pCur[1]) * f]);
          filletedPts.push([pCur[0] + (pNext[0] - pCur[0]) * f, pCur[1] + (pNext[1] - pCur[1]) * f]);
        } else {
          filletedPts.push([pCur[0], pCur[1]]);
        }
      }
      const lastP = rawPts[rawPts.length - 1];
      filletedPts.push([lastP[0], lastP[1]]);
    } else {
      for (let i = 0; i < rawPts.length; i++) filletedPts.push([rawPts[i][0], rawPts[i][1]]);
    }

    // 2. Shared 3-pass Chaikin corner smoothing for C1 silk curves matching SDF mask
    const smoothPts = smoothRoadPolyline(filletedPts, 3);

    // 3. Slope-adaptive subdivision (tighter 0.018° step in hills/passes, 0.032° on flat plains)
    const pts: Array<[number, number]> = [];
    for (let i = 0; i < smoothPts.length; i++) {
      const cur = smoothPts[i];
      if (i > 0) {
        const prev = smoothPts[i - 1];
        const dLon = cur[0] - prev[0];
        const dLat = cur[1] - prev[1];
        const degLen = Math.hypot(dLon, dLat);
        const midMeta = sampleTerrainMeta(europeTerrain, 0.5 * (prev[0] + cur[0]), 0.5 * (prev[1] + cur[1]));
        const maxStep = midMeta.elevNorm > 0.14 || midMeta.slopeMag > 0.12 ? 0.018 : 0.032;
        const subs = Math.max(1, Math.ceil(degLen / maxStep));
        for (let s = 1; s < subs; s++) {
          const t = s / subs;
          pts.push([prev[0] + dLon * t, prev[1] + dLat * t]);
        }
      }
      pts.push([cur[0], cur[1]]);
    }

    const n = pts.length;
    if (n < 2) continue;

    // 4. Gently detour any rare inland lake-crossing run onto dry lakeshore
    if (isInsideLakeFn) {
      let li = 0;
      while (li < n) {
        if (!isInsideLakeFn(pts[li][0], pts[li][1])) {
          li++;
          continue;
        }
        let lj = li;
        while (lj < n && isInsideLakeFn(pts[lj][0], pts[lj][1])) lj++;
        if (li > 0 && lj < n) {
          const wStart = Math.max(0, li - 4);
          const wEnd = Math.min(n - 1, lj + 3);
          const midLat = (pts[wStart][1] + pts[wEnd][1]) * 0.5;
          const cosL = Math.max(0.28, Math.cos(midLat * DEG2RAD));
          const dx = (pts[wEnd][0] - pts[wStart][0]) * cosL;
          const dy = pts[wEnd][1] - pts[wStart][1];
          const chLen = Math.hypot(dx, dy);
          if (chLen > 1e-4) {
            const px = -dy / chLen;
            const py = dx / chLen;
            const offsets = [0.05, 0.09, 0.14, 0.20, 0.28, 0.36];
            let solved = false;
            for (let oi = 0; oi < offsets.length && !solved; oi++) {
              const amp = offsets[oi];
              for (const sign of [1, -1]) {
                let allDry = true;
                for (let k = wStart + 1; k < wEnd; k++) {
                  const f = Math.sin((Math.PI * (k - wStart)) / (wEnd - wStart));
                  if (isWater(pts[k][0] + (px * sign * amp * f) / cosL, pts[k][1] + py * sign * amp * f)) {
                    allDry = false;
                    break;
                  }
                }
                if (allDry) {
                  for (let k = wStart + 1; k < wEnd; k++) {
                    const f = Math.sin((Math.PI * (k - wStart)) / (wEnd - wStart));
                    pts[k] = [pts[k][0] + (px * sign * amp * f) / cosL, pts[k][1] + py * sign * amp * f];
                  }
                  solved = true;
                  break;
                }
              }
            }
          }
        }
        li = lj;
      }
    }

    // Export resolved corridor for unified bridge/viaduct detection & downsampled SDF input
    const sdfPts: Array<[number, number]> = [];
    const strideSdf = Math.max(1, Math.floor(n / 48));
    for (let si = 0; si < n; si += strideSdf) sdfPts.push(pts[si]);
    if (sdfPts[sdfPts.length - 1] !== pts[n - 1]) sdfPts.push(pts[n - 1]);
    smoothedInputs.push({
      points: sdfPts,
      baseHalfWidthRad: ROAD_HALF_WIDTHS_RAD[road.tier] ?? 0.00023,
    });
    resolvedRoads.push({ tier: road.tier, points: pts });

    // Record road endpoints for smooth Y/T-junction fan aprons
    for (const endPt of [pts[0], pts[n - 1]]) {
      const nk = nodeKey(endPt[0], endPt[1]);
      let st = junctionStats.get(nk);
      if (!st) {
        st = { sumLon: 0, sumLat: 0, count: 0, maxTier: road.tier, degree: 0 };
        junctionStats.set(nk, st);
      }
      st.sumLon += endPt[0];
      st.sumLat += endPt[1];
      st.count++;
      st.degree++;
      if (tierPriority(road.tier) > tierPriority(st.maxTier)) st.maxTier = road.tier;
    }

    const sph: Array<[number, number, number]> = new Array(n);
    const wet = new Uint8Array(n);
    const inLake = new Uint8Array(n);
    const isCutPt = new Uint8Array(n);
    const isPass = new Float32Array(n);
    const urbanProx = new Float32Array(n);
    const cumKm = new Float64Array(n);

    for (let i = 0; i < n; i++) {
      const [lo, la] = pts[i];
      sph[i] = toSphere(lo, la);
      const lk = isInsideLakeFn ? isInsideLakeFn(lo, la) : false;
      inLake[i] = lk ? 1 : 0;
      const tm = sampleTerrainMeta(europeTerrain, lo, la);
      wet[i] = lk || tm.water ? 1 : 0;
      // Highland/Alpine pass stonework weight (kicks in smoothly above elevation 0.14 or steep slopes)
      const elevPass = clamp01((tm.elevNorm - 0.13) / 0.18);
      const slopePass = clamp01((tm.slopeMag - 0.08) / 0.16);
      isPass[i] = Math.max(elevPass, slopePass * 0.85);

      const cityP = nearestCityProx(lo, la);
      urbanProx[i] = cityP.prox;
      if (cityP.insideGate) isCutPt[i] = 1;

      if (i > 0) {
        const a = sph[i - 1];
        const b = sph[i];
        cumKm[i] = cumKm[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) * EARTH_KM;
      }
    }

    // Fallback endpoint proximity if no citySnaps provided
    const totalKm = cumKm[n - 1];
    if (!citySnaps || citySnaps.length === 0) {
      for (let i = 0; i < n; i++) {
        const dEnd = Math.min(cumKm[i], totalKm - cumKm[i]);
        urbanProx[i] = clamp01(1.0 - dEnd / ROAD_URBAN_PROX_KM);
      }
    }

    // Trim terminal wet/lake runs cleanly onto dry land
    let wi = 0;
    while (wi < n) {
      if (wet[wi] === 0) {
        wi++;
        continue;
      }
      let wj = wi;
      let touchesLake = false;
      while (wj < n && wet[wj] === 1) {
        if (inLake[wj] === 1) touchesLake = true;
        wj++;
      }
      const runLen = wj - wi;
      if (touchesLake || wi === 0 || wj === n || runLen > 3) {
        for (let k = wi; k < wj; k++) isCutPt[k] = 1;
        if (wi === 0 && wj < n) isCutPt[wj] = 1;
        else if (wj === n && wi > 0) isCutPt[wi - 1] = 1;
      }
      wi = wj;
    }

    // Deduplicate overlapping shared-trunk segments (railways stay distinct alongside roads)
    const isSkipSeg = new Uint8Array(n - 1);
    for (let i = 0; i < n - 1; i++) {
      if (isCutPt[i] === 1 || isCutPt[i + 1] === 1) {
        isSkipSeg[i] = 1;
        continue;
      }
      const railFlag = isRailTier(road.tier);
      const rawSk = segKey(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
      const sk = `${railFlag ? 'R' : 'D'}:${rawSk}`;
      if (seenSegs.has(sk)) {
        isSkipSeg[i] = 1;
        dedupedSegments++;
      } else {
        seenSegs.add(sk);
        if (!railFlag) roadSegSet.add(rawSk);
      }
    }

    processed.push({
      tier: road.tier,
      pts,
      sph,
      cumKm,
      isCutPt,
      isPass,
      urbanProx,
      isSkipSeg,
    });
  }

  // Detect T-junctions deterministically for ROAD corridors only (rail never creates road stone plazas!)
  for (let pi = 0; pi < processed.length; pi++) {
    const pr = processed[pi];
    if (isRailTier(pr.tier)) continue;
    const pts = pr.pts;
    const n = pts.length;
    if (n < 3) continue;
    const endA = nodeKey(pts[0][0], pts[0][1]);
    const endB = nodeKey(pts[n - 1][0], pts[n - 1][1]);
    const bumped = new Set<string>();
    for (let k = 1; k < n - 1; k++) {
      const nk = nodeKey(pts[k][0], pts[k][1]);
      if (nk === endA || nk === endB || bumped.has(nk)) continue;
      const st = junctionStats.get(nk);
      if (st) {
        st.degree++;
        if (tierPriority(pr.tier) > tierPriority(st.maxTier)) st.maxTier = pr.tier;
        bumped.add(nk);
      }
    }
  }

  // 5. Compute ONE unified RiverCrossing list for BOTH ribbon gap-cutting AND 3D bridge/viaduct/ford meshes
  const crossings: UnifiedRiverCrossing[] =
    rivers && rivers.length > 0 ? classifyUnifiedCrossings(resolvedRoads, rivers, isInsideLakeFn) : [];

  // Mark interior river-water spans of stone bridges & rail viaducts so flat road ribbons stop cleanly at bridge abutments
  // (ford causeways keep their low ribbon running smoothly across shallow streams!)
  const bridgeCutCellDeg = 0.25;
  const bridgeCutGrid = new Map<number, UnifiedRiverCrossing[]>();
  const bKey = (cx: number, cy: number): number => (cx + 1024) * 4096 + (cy + 1024);
  for (let i = 0; i < crossings.length; i++) {
    const cr = crossings[i];
    if (cr.kind === 'ford_causeway') continue;
    const cx = Math.floor(cr.lon / bridgeCutCellDeg);
    const cy = Math.floor(cr.lat / bridgeCutCellDeg);
    const k = bKey(cx, cy);
    let list = bridgeCutGrid.get(k);
    if (!list) {
      list = [];
      bridgeCutGrid.set(k, list);
    }
    list.push(cr);
  }

  // Also record degree>=3 internal crossings where roads branch onto trunk corridors
  const emitRibbonQuad = (
    p0: [number, number, number],
    p1: [number, number, number],
    u0: number,
    u1: number,
    k0: number,
    k1: number,
    tierF: number,
    up0: number,
    up1: number,
    la0: number,
    lt0: number,
    la1: number,
    lt1: number,
    cr0: number,
    cr1: number,
    pf0: number,
    pf1: number,
  ) => {
    out.push(
      p0[0], p0[1], p0[2], u0, k0, tierF, up0, la0, lt0, cr0, pf0,
      p1[0], p1[1], p1[2], u0, k1, tierF, up1, la1, lt1, cr0, pf1,
      p1[0], p1[1], p1[2], u1, k1, tierF, up1, la1, lt1, cr1, pf1,
    );
  };

  // Reverse back to lowest-tier-first draw order so highways/asphalt/railways layer cleanly over rural dirt tracks
  for (let pi = processed.length - 1; pi >= 0; pi--) {
    const pr = processed[pi];
    const { pts, sph, cumKm, isPass, urbanProx, isSkipSeg, tier } = pr;
    const n = pts.length;
    const baseHalfW = ROAD_HALF_WIDTHS_RAD[tier] ?? 0.00023;
    const tierF = tier;

    // Precompute parallel lateral shift when a railway shares a road centerline so BOTH stay visible side-by-side
    const railParallel = new Float32Array(n);
    if (isRailTier(tier) && roadSegSet.size > 0) {
      const rawHit = new Float32Array(n);
      for (let i = 0; i < n - 1; i++) {
        if (isSkipSeg[i] === 1) continue;
        if (roadSegSet.has(segKey(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]))) {
          rawHit[i] = 1.0;
          rawHit[i + 1] = 1.0;
        }
      }
      // 1-pass smooth ramp so sidings curve gracefully off/onto shared corridors
      for (let i = 0; i < n; i++) {
        const l = rawHit[Math.max(0, i - 1)];
        const c = rawHit[i];
        const r = rawHit[Math.min(n - 1, i + 1)];
        railParallel[i] = 0.25 * l + 0.5 * c + 0.25 * r;
      }
    }

    // Precompute 5-vertex cross-section positions & tangent sun lighting at each sample
    const rings: Array<Array<[number, number, number]>> = new Array(n);
    const lightAcross = new Float32Array(n);
    const lightAlong = new Float32Array(n);

    for (let i = 0; i < n; i++) {
      // True Von Thunen width scaling: widens gently approaching cities (1.0x -> 1.32x)
      const vonThunenW = 1.0 + (ROAD_URBAN_WIDTH_MULT - 1.0) * (urbanProx[i] * urbanProx[i]);
      // Slightly narrower engineered width in tight mountain pass switchbacks
      const passTighten = 1.0 - isPass[i] * 0.14;
      const halfW = baseHalfW * vonThunenW * passTighten;
      const latShift = railParallel[i] * halfW * RAIL_PARALLEL_OFFSET_MULT;

      const p = sph[i];
      const pPrev = sph[Math.max(0, i - 1)];
      const pNext = sph[Math.min(n - 1, i + 1)];
      let tx = pNext[0] - pPrev[0];
      let ty = pNext[1] - pPrev[1];
      let tz = pNext[2] - pPrev[2];
      const dotTP = tx * p[0] + ty * p[1] + tz * p[2];
      tx -= dotTP * p[0];
      ty -= dotTP * p[1];
      tz -= dotTP * p[2];
      const tLen = Math.hypot(tx, ty, tz);
      if (tLen > 1e-8) {
        tx /= tLen;
        ty /= tLen;
        tz /= tLen;
      } else {
        tx = 1;
        ty = 0;
        tz = 0;
      }

      // side = normalize(P x T)
      let sx = p[1] * tz - p[2] * ty;
      let sy = p[2] * tx - p[0] * tz;
      let sz = p[0] * ty - p[1] * tx;
      const sLen = Math.hypot(sx, sy, sz) || 1;
      sx /= sLen;
      sy /= sLen;
      sz /= sLen;

      // Project NW key sun onto local road tangent frame
      const lonR = Math.atan2(p[1], p[0]);
      const latR = Math.asin(Math.max(-1, Math.min(1, p[2])));
      const sLo = Math.sin(lonR);
      const cLo = Math.cos(lonR);
      const sLa = Math.sin(latR);
      const cLa = Math.cos(latR);
      const sunX = -0.62 * -sLo + 0.56 * (-sLa * cLo);
      const sunY = -0.62 * cLo + 0.56 * (-sLa * sLo);
      const sunZ = 0.56 * cLa;
      lightAcross[i] = sunX * sx + sunY * sy + sunZ * sz;
      lightAlong[i] = sunX * tx + sunY * ty + sunZ * tz;

      const row: Array<[number, number, number]> = new Array(5);
      for (let si = 0; si < 5; si++) {
        const off = latShift + XSEC_U[si] * halfW;
        const vx = p[0] + sx * off;
        const vy = p[1] + sy * off;
        const vz = p[2] + sz * off;
        const inv = 1.0 / (Math.hypot(vx, vy, vz) || 1);
        row[si] = [vx * inv, vy * inv, vz * inv];
      }
      rings[i] = row;
    }

    // Check whether a ribbon quad sits strictly beneath a 3D vaulted bridge/viaduct span
    const isCoveredBy3dBridge = (i: number): boolean => {
      if (crossings.length === 0 || !riverSdf) return false;
      const midLon = 0.5 * (pts[i][0] + pts[i + 1][0]);
      const midLat = 0.5 * (pts[i][1] + pts[i + 1][1]);
      // Fast check: only cut when genuinely inside the river channel AND near a matching 3D bridge/viaduct
      if (riverSdf.signedDistanceRad(midLon, midLat) > -0.00001) return false;
      const cx = Math.floor(midLon / bridgeCutCellDeg);
      const cy = Math.floor(midLat / bridgeCutCellDeg);
      const cosL = Math.max(0.28, Math.cos(midLat * DEG2RAD));
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const list = bridgeCutGrid.get(bKey(cx + dx, cy + dy));
          if (!list) continue;
          for (let bi = 0; bi < list.length; bi++) {
            const br = list[bi];
            if ((br.kind === 'rail_viaduct') !== (tier === 3)) continue;
            const dRad = Math.hypot((midLon - br.lon) * cosL, midLat - br.lat) * DEG2RAD;
            if (dRad < br.spanWidth * 0.62) return true;
          }
        }
      }
      return false;
    };

    for (let i = 0; i < n - 1; i++) {
      if (isSkipSeg[i] === 1) continue;
      if (isCoveredBy3dBridge(i)) continue;

      const r0 = rings[i];
      const r1 = rings[i + 1];
      const k0 = cumKm[i];
      const k1 = cumKm[i + 1];
      const up0 = urbanProx[i];
      const up1 = urbanProx[i + 1];
      const la0 = lightAcross[i];
      const lt0 = lightAlong[i];
      const la1 = lightAcross[i + 1];
      const lt1 = lightAlong[i + 1];
      const pf0 = isPass[i];
      const pf1 = isPass[i + 1];

      // 4 quads across the 5-vertex crowned cross-section
      for (let s = 0; s < 4; s++) {
        const uL = XSEC_U[s];
        const uR = XSEC_U[s + 1];
        const crL = XSEC_CROWN[s];
        const crR = XSEC_CROWN[s + 1];
        const a0 = r0[s];
        const b0 = r0[s + 1];
        const a1 = r1[s];
        const b1 = r1[s + 1];

        // Tri 1: a0, a1, b1 | Tri 2: a0, b1, b0
        out.push(
          a0[0], a0[1], a0[2], uL, k0, tierF, up0, la0, lt0, crL, pf0,
          a1[0], a1[1], a1[2], uL, k1, tierF, up1, la1, lt1, crL, pf1,
          b1[0], b1[1], b1[2], uR, k1, tierF, up1, la1, lt1, crR, pf1,

          a0[0], a0[1], a0[2], uL, k0, tierF, up0, la0, lt0, crL, pf0,
          b1[0], b1[1], b1[2], uR, k1, tierF, up1, la1, lt1, crR, pf1,
          b0[0], b0[1], b0[2], uR, k0, tierF, up0, la0, lt0, crR, pf0,
        );
      }
    }
  }

  // Silence unused helper warning in case future cap uses emitRibbonQuad
  void emitRibbonQuad;

  // 6. Emit smooth Y-junction & town-gate plaza fan aprons at degree >= 3 road hubs
  const junctions: RoadJunctionNode[] = [];
  for (const st of junctionStats.values()) {
    if (st.degree < 2) continue;
    const jLon = st.sumLon / st.count;
    const jLat = st.sumLat / st.count;
    if (isWater(jLon, jLat)) continue;
    const cityP = nearestCityProx(jLon, jLat);
    if (cityP.insideGate) continue;
    junctions.push({ lon: jLon, lat: jLat, maxTier: st.maxTier, degree: st.degree });

    // Skip railway-only hubs for stone plaza disc
    if (st.maxTier === 3) continue;
    const baseHalfW = ROAD_HALF_WIDTHS_RAD[st.maxTier] ?? 0.00023;
    const apronRad = baseHalfW * (1.0 + (ROAD_URBAN_WIDTH_MULT - 1.0) * (cityP.prox * cityP.prox)) * (st.degree >= 3 ? 1.18 : 0.98);
    const center = toSphere(jLon, jLat);
    // Tangent East/North basis on sphere
    const lonR = jLon * DEG2RAD;
    const latR = jLat * DEG2RAD;
    const eX = -Math.sin(lonR);
    const eY = Math.cos(lonR);
    const eZ = 0;
    const nX = -Math.sin(latR) * Math.cos(lonR);
    const nY = -Math.sin(latR) * Math.sin(lonR);
    const nZ = Math.cos(latR);
    const sides = 8;
    const tierF = st.maxTier;
    const pf = clamp01((sampleTerrainMeta(europeTerrain, jLon, jLat).elevNorm - 0.13) / 0.18);

    for (let k = 0; k < sides; k++) {
      const a0 = (k / sides) * Math.PI * 2;
      const a1 = ((k + 1) / sides) * Math.PI * 2;
      const p0x = center[0] + (eX * Math.cos(a0) + nX * Math.sin(a0)) * apronRad;
      const p0y = center[1] + (eY * Math.cos(a0) + nY * Math.sin(a0)) * apronRad;
      const p0z = center[2] + (eZ * Math.cos(a0) + nZ * Math.sin(a0)) * apronRad;
      const inv0 = 1 / (Math.hypot(p0x, p0y, p0z) || 1);

      const p1x = center[0] + (eX * Math.cos(a1) + nX * Math.sin(a1)) * apronRad;
      const p1y = center[1] + (eY * Math.cos(a1) + nY * Math.sin(a1)) * apronRad;
      const p1z = center[2] + (eZ * Math.cos(a1) + nZ * Math.sin(a1)) * apronRad;
      const inv1 = 1 / (Math.hypot(p1x, p1y, p1z) || 1);

      out.push(
        center[0], center[1], center[2], 0.0, 0.0, tierF, cityP.prox, -0.45, 0.45, 1.0, pf,
        p0x * inv0, p0y * inv0, p0z * inv0, 0.92, k * 0.4, tierF, cityP.prox, -0.45, 0.45, -0.35, pf,
        p1x * inv1, p1y * inv1, p1z * inv1, 0.92, (k + 1) * 0.4, tierF, cityP.prox, -0.45, 0.45, -0.35, pf,
      );
    }
  }

  return {
    data: new Float32Array(out),
    vertCount: out.length / ROAD_FLOATS_PER_VERT,
    smoothedInputs,
    resolvedRoads,
    crossings,
    junctions,
    dedupedSegments,
  };
}
