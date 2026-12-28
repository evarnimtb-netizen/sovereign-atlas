import type { GeoProjection } from 'd3-geo';
import type { GraphEdge, StateNode } from '../types/map.ts';
import type { GlobeCamera } from './globeCamera.ts';
import type { RiverRenderer } from './riverRenderer.ts';
import type { GroundRoadPolyline } from './webglGlobe.ts';

export interface RailLineLike {
  type: 'LineString';
  coordinates: readonly number[][];
}

export interface SettlementAnchor {
  lon: number;
  lat: number;
}

export interface BakedRoadCorridor {
  from: number;
  to: number;
  lengthKm: number;
  points: ReadonlyArray<readonly [number, number]>;
}

export type SettlementAnchorLookup = (stateId: number) => SettlementAnchor | null;

interface ProceduralBridge {
  lon: number;
  lat: number;
  vec3: [number, number, number];
  /** Cached static terrain elevFactor = pow(elev, 0.92) * coastGate */
  elevFactor: number;
  /** Neighboring point along the river for exact screen-space perpendicular orientation */
  riverTanLon: number;
  riverTanLat: number;
  riverTanVec3: [number, number, number];
  riverTanElevFactor: number;
  kind: 'stone' | 'iron';
}

interface BakedTrack {
  lonLat: Float32Array;
  vec3: Float32Array;
  /** Per-vertex cached static terrain elevFactor = pow(elev, 0.92) * coastGate */
  elevFactor: Float32Array;
  midElevFactor: number;
  count: number;
  midVec: [number, number, number];
  /** Angular sin-radius around midVec for O(1) spherical frustum rejection */
  boundRadius: number;
  minLon: number;
  maxLon: number;
  minLat: number;
  maxLat: number;
  phase: number;
}

interface BakedRoad extends BakedTrack {
  fromId: number;
  toId: number;
  /** 0 = rural twin-rut grassy track, 1 = ochre post-road, 2 = paved imperial highway */
  tier: 0 | 1 | 2;
}

const DEG2RAD = Math.PI / 180;
const MAX_ACTIVE_TRAINS = 28;
const SCRATCH_CAP = 128;

// Preallocated dash patterns (zero per-frame allocations)
const DASH_EMPTY: number[] = [];
const DASH_GRASS_CENTER: number[] = [14, 2.5, 9, 2];
const DASH_COBBLE_SEAM: number[] = [3.5, 4.5];

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function lonLatToVec3(lonDeg: number, latDeg: number): [number, number, number] {
  const lam = lonDeg * DEG2RAD;
  const phi = latDeg * DEG2RAD;
  const c = Math.cos(phi);
  return [c * Math.cos(lam), c * Math.sin(lam), Math.sin(phi)];
}

/** Deterministic hash phase in [0, 1) from track endpoints. */
function hashPhase(a: number, b: number): number {
  const h = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
  return h - Math.floor(h);
}

/**
 * Renders the 3-tier causal inter-city road network (Tier 0 twin-rut grassy rural tracks,
 * Tier 1 ochre post-roads, Tier 2 paved cobblestone highways), subtle weathered stone/iron
 * river bridges, detailed double-track built railways, and animated articulated miniature trains.
 *
 * Strictly zero per-frame heap allocations + frustum bbox culling for 60+ FPS at 12x zoom.
 */
export class TransportRenderer {
  private readonly states: readonly StateNode[];
  private readonly edges: readonly GraphEdge[];
  private readonly stateById: Map<number, StateNode>;
  private readonly initialDev: Float32Array;
  private readonly rivers: RiverRenderer;

  private anchorLookup: SettlementAnchorLookup | null = null;
  private liveDev: Float32Array | null = null;
  private isOceanFn: ((lon: number, lat: number) => boolean) | null = null;
  private elevFactorProbe: ((lon: number, lat: number) => number) | null = null;
  private elevFactorsBaked = false;
  private bakedCorridors: readonly BakedRoadCorridor[] | null = null;
  private sortScratch: Float32Array = new Float32Array(0);
  private stateNormDev: Float32Array = new Float32Array(0);

  private roads: BakedRoad[] = [];
  private roadBridges: ProceduralBridge[] = [];
  private railBridges: ProceduralBridge[] = [];
  private rails: BakedTrack[] = [];
  private roadMeshVersion = 1;
  private techLevel = 0;
  private year = 1667;

  // Reusable zero-allocation projection & culling scratch buffers
  private projX = new Float32Array(SCRATCH_CAP);
  private projY = new Float32Array(SCRATCH_CAP);
  private cumLen = new Float32Array(SCRATCH_CAP);
  private readonly sampleOut = { x: 0, y: 0, angle: 0 };
  private readonly dashTies: [number, number] = [1.5, 3.2];
  private readonly lonLatScratch: [number, number] = [0, 0];

  constructor(
    states: readonly StateNode[],
    edges: readonly GraphEdge[],
    rivers: RiverRenderer,
  ) {
    this.states = states;
    this.edges = edges;
    this.rivers = rivers;
    this.stateById = new Map<number, StateNode>();

    let maxId = 0;
    for (let i = 0; i < states.length; i++) {
      const s = states[i];
      this.stateById.set(s.id, s);
      if (s.id > maxId) maxId = s.id;
    }

    // Universal baseline development prior to first WASM tick (zero hardcoded countries)
    const count = Math.max(states.length, maxId + 1);
    this.initialDev = new Float32Array(count);
    this.stateNormDev = new Float32Array(count);
    for (let i = 0; i < states.length; i++) {
      const s = states[i];
      let base = 0.16;
      if (s.isCityState) base += 0.58;
      if (s.coastal) base += s.harborQuality * 0.28;
      if (s.riverId) base += 0.18;
      if (s.terrain === 'plains') base += 0.12;
      else if (s.terrain === 'mountains' || s.terrain === 'marsh' || s.terrain === 'steppe') {
        base -= 0.1;
      }
      const norm = clamp01(base);
      this.initialDev[s.id] = norm;
      this.stateNormDev[s.id] = norm;
    }

    this.rebuildRoadNetwork();
  }

  /**
   * Rebuilds all inter-city road corridors to terminate directly at rendered miniature
   * city anchors (falling back to state centroids when an anchor is missing) and
   * re-syncs river bridge crossings onto the exact road geometry.
   */
  setSettlementAnchors(lookup: SettlementAnchorLookup): void {
    this.anchorLookup = lookup;
    this.rebuildRoadNetwork();
  }

  /** Updates live per-state development scores to classify roads into Tiers 0 / 1 / 2. */
  setDevelopment(dev: Float32Array | null): void {
    this.liveDev = dev;
    this.roadMeshVersion++;
    this.recomputeRoadTiers();
  }

  /** Supplies terrain ocean probe so roads skip carved open water (Zuiderzee, Zeeland bays, etc.). */
  setOceanProbe(isOcean: (lon: number, lat: number) => boolean): void {
    this.isOceanFn = isOcean;
    this.rebuildRoadNetwork();
  }

  /**
   * Replaces heuristic MST roads with pre-baked real terrain-routed A* winding corridors
   * (`public/maps/europe-roads.json`), gently snapping endpoints to dry city anchors,
   * re-syncing river bridges, and bumping `roadMeshVersion` for WebGL2 ground projection.
   */
  setBakedRoadCorridors(corridors: readonly BakedRoadCorridor[]): void {
    this.bakedCorridors = corridors;
    this.rebuildRoadNetwork();
  }

  /** Pre-bakes static terrain elevation factors (`pow(elev, 0.92) * coastGate`) on all roads/rails/bridges. */
  setElevationFactorProbe(probe: (lon: number, lat: number) => number): void {
    this.elevFactorProbe = probe;
    this.bakeAllElevFactors(probe);
  }

  private bakeTrackElev(track: BakedTrack, probe: (lon: number, lat: number) => number): void {
    const ll = track.lonLat;
    const ef = track.elevFactor;
    for (let i = 0; i < track.count; i++) {
      ef[i] = probe(ll[i * 2], ll[i * 2 + 1]);
    }
    track.midElevFactor = ef[Math.floor(track.count * 0.5)] ?? 0;
  }

  private bakeBridgeElev(list: ProceduralBridge[], probe: (lon: number, lat: number) => number): void {
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      b.elevFactor = probe(b.lon, b.lat);
      b.riverTanElevFactor = probe(b.riverTanLon, b.riverTanLat);
    }
  }

  private bakeAllElevFactors(probe: (lon: number, lat: number) => number): void {
    for (let i = 0; i < this.roads.length; i++) this.bakeTrackElev(this.roads[i], probe);
    for (let i = 0; i < this.rails.length; i++) this.bakeTrackElev(this.rails[i], probe);
    this.bakeBridgeElev(this.roadBridges, probe);
    this.bakeBridgeElev(this.railBridges, probe);
    this.elevFactorsBaked = true;
  }

  setEra(techLevel: number, year: number): void {
    const changed = techLevel !== this.techLevel || year !== this.year;
    this.techLevel = techLevel;
    this.year = year;
    if (changed) {
      this.recomputeRoadTiers();
    }
  }

  hasAnimatedTrains(): boolean {
    return this.rails.length > 0;
  }

  /** Monotonic version counter bumped only when road geometry, tiers, or built rails change. */
  getRoadMeshVersion(): number {
    return this.roadMeshVersion;
  }

  /** Exports curated roads (tier 0..2) and active built railways (tier 3) for 3D WebGL ground projection. */
  getGroundRoadPolylines(): GroundRoadPolyline[] {
    const out: GroundRoadPolyline[] = new Array(this.roads.length + this.rails.length);
    let idx = 0;

    for (let i = 0; i < this.roads.length; i++) {
      const r = this.roads[i];
      const pts: Array<[number, number]> = new Array(r.count);
      const ll = r.lonLat;
      for (let k = 0; k < r.count; k++) {
        pts[k] = [ll[k * 2], ll[k * 2 + 1]];
      }
      out[idx++] = { points: pts, tier: r.tier };
    }

    for (let i = 0; i < this.rails.length; i++) {
      const rail = this.rails[i];
      const pts: Array<[number, number]> = new Array(rail.count);
      const ll = rail.lonLat;
      for (let k = 0; k < rail.count; k++) {
        pts[k] = [ll[k * 2], ll[k * 2 + 1]];
      }
      out[idx++] = { points: pts, tier: 3 };
    }

    return out;
  }

  private rebuildRoadNetwork(): void {
    this.roads = [];
    this.roadBridges = [];

    const dedupeRoadBridge2 = 0.95 * 0.95;

    if (this.bakedCorridors && this.bakedCorridors.length > 0) {
      for (let ci = 0; ci < this.bakedCorridors.length; ci++) {
        const cor = this.bakedCorridors[ci];
        if (!cor.points || cor.points.length < 2) continue;
        const road = this.bakeWindingCorridor(cor, ci);
        this.roads.push(road);
        this.syncBridgesAlongRoad(road, dedupeRoadBridge2);
      }
      this.roadMeshVersion++;
      this.recomputeRoadTiers();
      return;
    }

    const seenPairs = new Set<number>();

    interface CandidateEdge {
      lo: number;
      hi: number;
      lonA: number;
      latA: number;
      lonB: number;
      latB: number;
      weight: number;
      hubScore: number;
      seed: number;
    }

    const candidates: CandidateEdge[] = [];
    let maxStateId = 0;

    for (let ei = 0; ei < this.edges.length; ei++) {
      const e = this.edges[ei];
      if (e.kind !== 'land' && e.kind !== 'river') continue;
      if (e.from === e.to) continue;

      const lo = e.from < e.to ? e.from : e.to;
      const hi = e.from < e.to ? e.to : e.from;
      const pairKey = (lo << 12) | hi;
      if (seenPairs.has(pairKey)) continue;
      seenPairs.add(pairKey);

      const sA = this.stateById.get(lo);
      const sB = this.stateById.get(hi);
      if (!sA || !sB) continue;
      if (lo > maxStateId) maxStateId = lo;
      if (hi > maxStateId) maxStateId = hi;

      const ancA = this.anchorLookup ? this.anchorLookup(lo) : null;
      const ancB = this.anchorLookup ? this.anchorLookup(hi) : null;
      const lonA = ancA ? ancA.lon : sA.lon;
      const latA = ancA ? ancA.lat : sA.lat;
      const lonB = ancB ? ancB.lon : sB.lon;
      const latB = ancB ? ancB.lat : sB.lat;

      // Skip links that cut across carved open water (Zuiderzee, Zeeland estuaries, bays, major lakes)
      if (this.crossesOpenWater(lonA, latA, lonB, latB)) continue;

      const terrainPenalty = 1.0 + Math.max(0, (e.terrainMultiplier || 1) - 1) * 0.45;
      const weight = Math.max(10, e.distanceKm || 80) * terrainPenalty;
      const hubScore =
        (this.initialDev[lo] ?? 0.25) +
        (this.initialDev[hi] ?? 0.25) +
        (sA.isCityState || sB.isCityState ? 0.35 : 0) +
        (sA.riverId && sB.riverId ? 0.14 : 0);

      candidates.push({ lo, hi, lonA, latA, lonB, latB, weight, hubScore, seed: ei });
    }

    // 1. Kruskal's Minimum Spanning Tree across land-connected components (~200–245 clean routes, zero spiderweb!)
    candidates.sort((a, b) => a.weight - b.weight);
    const parent = new Int32Array(maxStateId + 1);
    for (let i = 0; i <= maxStateId; i++) parent[i] = i;
    const find = (x: number): number => {
      let r = x;
      while (parent[r] !== r) r = parent[r];
      let cur = x;
      while (parent[cur] !== r) {
        const nxt = parent[cur];
        parent[cur] = r;
        cur = nxt;
      }
      return r;
    };

    const chosen: CandidateEdge[] = [];
    const leftover: CandidateEdge[] = [];
    const adj = new Map<number, number[]>();
    const addAdj = (u: number, v: number) => {
      let lu = adj.get(u);
      if (!lu) {
        lu = [];
        adj.set(u, lu);
      }
      lu.push(v);
      let lv = adj.get(v);
      if (!lv) {
        lv = [];
        adj.set(v, lv);
      }
      lv.push(u);
    };

    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i];
      const ra = find(c.lo);
      const rb = find(c.hi);
      if (ra !== rb) {
        parent[ra] = rb;
        chosen.push(c);
        addAdj(c.lo, c.hi);
      } else {
        leftover.push(c);
      }
    }

    // 2. Add up to 42 major regional trade/capital trunk loops ONLY where graph hop distance >= 3 (no tight triangles!)
    leftover.sort((a, b) => b.hubScore - a.hubScore || a.weight - b.weight);
    const hasShortPath = (start: number, goal: number): boolean => {
      const n1 = adj.get(start);
      if (!n1) return false;
      for (let i = 0; i < n1.length; i++) {
        const u = n1[i];
        if (u === goal) return true;
        const n2 = adj.get(u);
        if (!n2) continue;
        for (let j = 0; j < n2.length; j++) {
          if (n2[j] === goal) return true;
        }
      }
      return false;
    };

    let extraLoops = 0;
    for (let i = 0; i < leftover.length && extraLoops < 42; i++) {
      const c = leftover[i];
      if (c.hubScore < 0.62) break;
      if (hasShortPath(c.lo, c.hi)) continue;
      chosen.push(c);
      addAdj(c.lo, c.hi);
      extraLoops++;
    }

    // 3. Bake smooth organic Chaikin-curved corridors & sync river bridges
    for (let i = 0; i < chosen.length; i++) {
      const c = chosen[i];
      const road = this.bakeOrganicRoad(c.lo, c.hi, c.lonA, c.latA, c.lonB, c.latB, c.seed);
      this.roads.push(road);
      this.syncBridgesAlongRoad(road, dedupeRoadBridge2);
    }

    this.roadMeshVersion++;
    this.recomputeRoadTiers();
  }

  private syncBridgesAlongRoad(road: BakedRoad, dedupeRoadBridge2: number): void {
    const ll = road.lonLat;
    for (let k = 1; k < road.count - 1; k++) {
      const lon = ll[k * 2];
      const lat = ll[k * 2 + 1];
      const hit = this.rivers.getNearestRiverPoint(lon, lat, 0.24);
      if (!hit) continue;
      if (this.rivers.isInsideLake(hit.lon, hit.lat)) continue;

      if (!this.hasNearbyBridge(this.roadBridges, hit.lon, hit.lat, dedupeRoadBridge2)) {
        const cosLat = Math.max(0.25, Math.cos(hit.lat * DEG2RAD));
        const step = 0.08;
        const tanLon = hit.lon + (Math.cos(hit.angleRad) * step) / cosLat;
        const tanLat = hit.lat + Math.sin(hit.angleRad) * step;
        this.roadBridges.push({
          lon: hit.lon,
          lat: hit.lat,
          vec3: lonLatToVec3(hit.lon, hit.lat),
          elevFactor: this.elevFactorProbe ? this.elevFactorProbe(hit.lon, hit.lat) : 0,
          riverTanLon: tanLon,
          riverTanLat: tanLat,
          riverTanVec3: lonLatToVec3(tanLon, tanLat),
          riverTanElevFactor: this.elevFactorProbe ? this.elevFactorProbe(tanLon, tanLat) : 0,
          kind: 'stone',
        });
      }
    }
  }

  /** Converts a pre-baked A* winding terrain corridor into a BakedRoad with snapped dry city anchors. */
  private bakeWindingCorridor(cor: BakedRoadCorridor, seed: number): BakedRoad {
    const src = cor.points;
    const nSrc = src.length;
    const ancA = this.anchorLookup ? this.anchorLookup(cor.from) : null;
    const ancB = this.anchorLookup ? this.anchorLookup(cor.to) : null;

    // Copy points and smoothly pull endpoints onto actual rendered city anchors (avoiding abrupt kinks)
    const pts: Array<[number, number]> = new Array(nSrc);
    for (let i = 0; i < nSrc; i++) {
      pts[i] = [src[i][0], src[i][1]];
    }
    if (ancA) {
      const dLon = ancA.lon - pts[0][0];
      const dLat = ancA.lat - pts[0][1];
      if (Math.hypot(dLon, dLat) <= 0.45) {
        pts[0] = [ancA.lon, ancA.lat];
        if (nSrc > 2) {
          pts[1] = [pts[1][0] + dLon * 0.35, pts[1][1] + dLat * 0.35];
        }
      }
    }
    if (ancB) {
      const last = nSrc - 1;
      const dLon = ancB.lon - pts[last][0];
      const dLat = ancB.lat - pts[last][1];
      if (Math.hypot(dLon, dLat) <= 0.45) {
        pts[last] = [ancB.lon, ancB.lat];
        if (nSrc > 2) {
          pts[last - 1] = [pts[last - 1][0] + dLon * 0.35, pts[last - 1][1] + dLat * 0.35];
        }
      }
    }

    const count = pts.length;
    const lonLat = new Float32Array(count * 2);
    const vec3 = new Float32Array(count * 3);
    const elevFactor = new Float32Array(count);
    let minLon = Infinity;
    let maxLon = -Infinity;
    let minLat = Infinity;
    let maxLat = -Infinity;

    for (let i = 0; i < count; i++) {
      const lon = pts[i][0];
      const lat = pts[i][1];
      lonLat[i * 2] = lon;
      lonLat[i * 2 + 1] = lat;
      if (lon < minLon) minLon = lon;
      if (lon > maxLon) maxLon = lon;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
      const v = lonLatToVec3(lon, lat);
      vec3[i * 3] = v[0];
      vec3[i * 3 + 1] = v[1];
      vec3[i * 3 + 2] = v[2];
      if (this.elevFactorProbe) {
        elevFactor[i] = this.elevFactorProbe(lon, lat);
      }
    }

    const midIdx = Math.floor(count * 0.5);
    const midVec: [number, number, number] = [
      vec3[midIdx * 3],
      vec3[midIdx * 3 + 1],
      vec3[midIdx * 3 + 2],
    ];
    let maxChord = 0;
    for (let i = 0; i < count; i++) {
      const ch = Math.hypot(
        vec3[i * 3] - midVec[0],
        vec3[i * 3 + 1] - midVec[1],
        vec3[i * 3 + 2] - midVec[2],
      );
      if (ch > maxChord) maxChord = ch;
    }

    return {
      fromId: cor.from,
      toId: cor.to,
      tier: 0,
      lonLat,
      vec3,
      elevFactor,
      midElevFactor: elevFactor[midIdx] ?? 0,
      count,
      midVec,
      boundRadius: maxChord + 0.015,
      minLon,
      maxLon,
      minLat,
      maxLat,
      phase: hashPhase(lonLat[0] + seed * 0.17, lonLat[(count - 1) * 2 + 1]),
    };
  }

  private crossesOpenWater(lonA: number, latA: number, lonB: number, latB: number): boolean {
    let wetCount = 0;
    for (let k = 1; k <= 5; k++) {
      const t = k / 6;
      const lon = lonA + (lonB - lonA) * t;
      const lat = latA + (latB - latA) * t;
      const inLake = this.rivers.isInsideLake(lon, lat);
      const inSea = this.isOceanFn ? this.isOceanFn(lon, lat) : false;
      if (inLake || inSea) {
        wetCount++;
        if (wetCount >= 2 || (k === 3 && inSea)) return true;
      }
    }
    return false;
  }

  private recomputeRoadTiers(): void {
    const dev = this.liveDev;
    const nDev = dev ? dev.length : 0;
    const norm = this.stateNormDev;

    if (dev && nDev > 4) {
      if (this.sortScratch.length !== nDev) {
        this.sortScratch = new Float32Array(nDev);
      }
      this.sortScratch.set(dev);
      this.sortScratch.sort();
      const p20 = this.sortScratch[Math.floor(nDev * 0.2)];
      const p85 = this.sortScratch[Math.floor(nDev * 0.85)];
      const span = Math.max(0.25, p85 - p20);
      const eraLift = Math.min(
        0.22,
        this.techLevel * 0.036 + Math.max(0, this.year - 1780) * 0.0009,
      );

      for (let i = 0; i < this.states.length; i++) {
        const s = this.states[i];
        const raw = s.id < nDev ? dev[s.id] : p20;
        let score = clamp01((raw - p20) / span) * 0.82 + eraLift;
        if (s.isCityState) score += 0.16;
        norm[s.id] = clamp01(score);
      }
    } else {
      const eraLift = Math.min(0.18, this.techLevel * 0.035);
      for (let i = 0; i < this.initialDev.length; i++) {
        norm[i] = clamp01(this.initialDev[i] + eraLift);
      }
    }

    let anyTierChanged = false;
    for (let i = 0; i < this.roads.length; i++) {
      const r = this.roads[i];
      const dA = r.fromId < norm.length ? norm[r.fromId] : 0.25;
      const dB = r.toId < norm.length ? norm[r.toId] : 0.25;
      const avg = 0.5 * (dA + dB);
      let nextTier: 0 | 1 | 2;
      if (avg >= 0.72) {
        nextTier = 2;
      } else if (avg >= 0.38) {
        nextTier = 1;
      } else {
        nextTier = 0;
      }
      if (r.tier !== nextTier) {
        r.tier = nextTier;
        anyTierChanged = true;
      }
    }
    if (anyTierChanged) this.roadMeshVersion++;
  }

  private hasNearbyBridge(
    list: readonly ProceduralBridge[],
    lon: number,
    lat: number,
    minDist2: number,
  ): boolean {
    const cosLat = Math.max(0.25, Math.cos(lat * DEG2RAD));
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      const dx = (b.lon - lon) * cosLat;
      const dy = b.lat - lat;
      if (dx * dx + dy * dy < minDist2) return true;
    }
    return false;
  }

  /**
   * Builds a smooth gently meandering cubic corridor connecting anchor A -> anchor B,
   * precomputing geographic bounding box and midpoint normal for instant frustum culling.
   */
  private bakeOrganicRoad(
    fromId: number,
    toId: number,
    lonA: number,
    latA: number,
    lonB: number,
    latB: number,
    seed: number,
  ): BakedRoad {
    const steps = 7;
    const lonLat = new Float32Array(steps * 2);
    const vec3 = new Float32Array(steps * 3);

    const dx = lonB - lonA;
    const dy = latB - latA;
    const midLat = (latA + latB) * 0.5;
    const cosLat = Math.max(0.28, Math.cos(midLat * DEG2RAD));
    const distDeg = Math.hypot(dx * cosLat, dy);

    // Subtle organic S-curve & natural terrain bend proportional to segment span
    const bend1 = (hashPhase(lonA + seed * 1.13, latB) - 0.5) * Math.min(0.22, 0.08 + distDeg * 0.03);
    const bend2 = (hashPhase(lonB * 0.91, latA + seed * 0.77) - 0.5) * Math.min(0.20, 0.07 + distDeg * 0.03);
    const perpLon = -dy / cosLat;
    const perpLat = dx * cosLat;

    const c1Lon = lonA + dx * 0.33 + perpLon * bend1;
    const c1Lat = latA + dy * 0.33 + perpLat * bend1;
    const c2Lon = lonA + dx * 0.67 + perpLon * bend2;
    const c2Lat = latA + dy * 0.67 + perpLat * bend2;

    let minLon = Infinity;
    let maxLon = -Infinity;
    let minLat = Infinity;
    let maxLat = -Infinity;

    for (let i = 0; i < steps; i++) {
      const t = i / (steps - 1);
      const u = 1 - t;
      const b0 = u * u * u;
      const b1 = 3 * u * u * t;
      const b2 = 3 * u * t * t;
      const b3 = t * t * t;

      const lon = b0 * lonA + b1 * c1Lon + b2 * c2Lon + b3 * lonB;
      const lat = b0 * latA + b1 * c1Lat + b2 * c2Lat + b3 * latB;
      lonLat[i * 2] = lon;
      lonLat[i * 2 + 1] = lat;

      if (lon < minLon) minLon = lon;
      if (lon > maxLon) maxLon = lon;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;

      const v = lonLatToVec3(lon, lat);
      vec3[i * 3] = v[0];
      vec3[i * 3 + 1] = v[1];
      vec3[i * 3 + 2] = v[2];
    }

    const midIdx = Math.floor(steps * 0.5);
    const midVec: [number, number, number] = [
      vec3[midIdx * 3],
      vec3[midIdx * 3 + 1],
      vec3[midIdx * 3 + 2],
    ];
    let maxChord = 0;
    for (let i = 0; i < steps; i++) {
      const cx = vec3[i * 3] - midVec[0];
      const cy = vec3[i * 3 + 1] - midVec[1];
      const cz = vec3[i * 3 + 2] - midVec[2];
      const ch = Math.hypot(cx, cy, cz);
      if (ch > maxChord) maxChord = ch;
    }

    const elevFactor = new Float32Array(steps);
    if (this.elevFactorProbe) {
      for (let i = 0; i < steps; i++) {
        elevFactor[i] = this.elevFactorProbe(lonLat[i * 2], lonLat[i * 2 + 1]);
      }
    }

    return {
      fromId,
      toId,
      tier: 0,
      lonLat,
      vec3,
      elevFactor,
      midElevFactor: elevFactor[midIdx] ?? 0,
      count: steps,
      midVec,
      boundRadius: maxChord + 0.015,
      minLon,
      maxLon,
      minLat,
      maxLat,
      phase: hashPhase(lonA, latB),
    };
  }

  setRailLines(railLines: readonly RailLineLike[]): void {
    this.rails = [];
    this.railBridges = [];
    this.roadMeshVersion++;
    const dedupeRail2 = 0.95 * 0.95;

    for (let i = 0; i < railLines.length; i++) {
      const coords = railLines[i].coordinates;
      const n = coords.length;
      if (n < 2) continue;

      const lonLat = new Float32Array(n * 2);
      const vec3 = new Float32Array(n * 3);
      let minLon = Infinity;
      let maxLon = -Infinity;
      let minLat = Infinity;
      let maxLat = -Infinity;

      for (let k = 0; k < n; k++) {
        const lon = coords[k][0];
        const lat = coords[k][1];
        lonLat[k * 2] = lon;
        lonLat[k * 2 + 1] = lat;
        if (lon < minLon) minLon = lon;
        if (lon > maxLon) maxLon = lon;
        if (lat < minLat) minLat = lat;
        if (lat > maxLat) maxLat = lat;
        const v = lonLatToVec3(lon, lat);
        vec3[k * 3] = v[0];
        vec3[k * 3 + 1] = v[1];
        vec3[k * 3 + 2] = v[2];
      }
      const midIdx = Math.floor(n * 0.5);
      const midVec: [number, number, number] = [
        vec3[midIdx * 3],
        vec3[midIdx * 3 + 1],
        vec3[midIdx * 3 + 2],
      ];
      let maxChord = 0;
      for (let k = 0; k < n; k++) {
        const cx = vec3[k * 3] - midVec[0];
        const cy = vec3[k * 3 + 1] - midVec[1];
        const cz = vec3[k * 3 + 2] - midVec[2];
        const ch = Math.hypot(cx, cy, cz);
        if (ch > maxChord) maxChord = ch;
      }
      const elevFactor = new Float32Array(n);
      if (this.elevFactorProbe) {
        for (let k = 0; k < n; k++) {
          elevFactor[k] = this.elevFactorProbe(lonLat[k * 2], lonLat[k * 2 + 1]);
        }
      }
      this.rails.push({
        lonLat,
        vec3,
        elevFactor,
        midElevFactor: elevFactor[midIdx] ?? 0,
        count: n,
        midVec,
        boundRadius: maxChord + 0.015,
        minLon,
        maxLon,
        minLat,
        maxLat,
        phase: hashPhase(lonLat[0] + i * 0.37, lonLat[1] + lonLat[(n - 1) * 2]),
      });

      // Detect railway-river crossings -> subtle Iron Truss Railway Viaducts
      const samples = 10;
      for (let s = 1; s < samples; s++) {
        const idxF = (s / samples) * (n - 1);
        const i0 = Math.floor(idxF);
        const i1 = Math.min(n - 1, i0 + 1);
        const frac = idxF - i0;
        const lon = lonLat[i0 * 2] + (lonLat[i1 * 2] - lonLat[i0 * 2]) * frac;
        const lat = lonLat[i0 * 2 + 1] + (lonLat[i1 * 2 + 1] - lonLat[i0 * 2 + 1]) * frac;
        const hit = this.rivers.getNearestRiverPoint(lon, lat, 0.26);
        if (!hit || this.rivers.isInsideLake(hit.lon, hit.lat)) continue;
        if (!this.hasNearbyBridge(this.railBridges, hit.lon, hit.lat, dedupeRail2)) {
          const cosLat = Math.max(0.25, Math.cos(hit.lat * DEG2RAD));
          const step = 0.08;
          const tanLon = hit.lon + (Math.cos(hit.angleRad) * step) / cosLat;
          const tanLat = hit.lat + Math.sin(hit.angleRad) * step;
          this.railBridges.push({
            lon: hit.lon,
            lat: hit.lat,
            vec3: lonLatToVec3(hit.lon, hit.lat),
            elevFactor: this.elevFactorProbe ? this.elevFactorProbe(hit.lon, hit.lat) : 0,
            riverTanLon: tanLon,
            riverTanLat: tanLat,
            riverTanVec3: lonLatToVec3(tanLon, tanLat),
            riverTanElevFactor: this.elevFactorProbe ? this.elevFactorProbe(tanLon, tanLat) : 0,
            kind: 'iron',
          });
        }
      }
    }
  }

  private ensureScratch(n: number): void {
    if (n <= this.projX.length) return;
    const next = Math.max(n, this.projX.length * 2);
    this.projX = new Float32Array(next);
    this.projY = new Float32Array(next);
    this.cumLen = new Float32Array(next);
  }

  // Cached per-frame inline 3D-to-screen projection basis (supports both flat ortho & 35.5° diorama tilt!)
  private fastOrtho = false;
  private orthoTx = 0;
  private orthoTy = 0;
  private orthoScale = 0;
  private rX = 0;
  private rY = 0;
  private rZ = 0;
  private uX = 0;
  private uY = 0;
  private uZ = 0;
  private fX = 0;
  private fY = 0;
  private fZ = 1;
  private hasTilt = false;
  private tiltRad = 0;
  private cosTilt = 1;
  private sinTilt = 0;
  private invPerspFocal = 0;
  private reliefAmp = 0.008;

  private prepareFastOrtho(
    projection: GeoProjection,
    camX: number,
    camY: number,
    camZ: number,
    camera?: GlobeCamera,
  ): void {
    this.fastOrtho = false;
    this.hasTilt = false;
    this.tiltRad = 0;
    this.cosTilt = 1;
    this.sinTilt = 0;
    this.invPerspFocal = 0;

    if (camera) {
      const { camR, camU, camF } = camera.getCameraBasis();
      const vp = camera.getViewport();
      const sc = camera.getScale();
      const tilt = camera.getTiltRad();
      const focal = camera.getPerspFocalPx();
      this.rX = camR[0];
      this.rY = camR[1];
      this.rZ = camR[2];
      this.uX = camU[0];
      this.uY = camU[1];
      this.uZ = camU[2];
      this.fX = camF[0];
      this.fY = camF[1];
      this.fZ = camF[2];
      this.orthoTx = vp.width * 0.5;
      this.orthoTy = vp.height * 0.5;
      this.orthoScale = sc;
      this.tiltRad = tilt;
      this.hasTilt = tilt > 1e-6;
      if (this.hasTilt) {
        this.cosTilt = Math.cos(tilt);
        this.sinTilt = Math.sin(tilt);
        this.invPerspFocal = 1 / Math.max(100, focal);
      }
      this.fastOrtho = true;
      return;
    }

    if (
      typeof projection.scale !== 'function' ||
      typeof projection.translate !== 'function' ||
      typeof projection.rotate !== 'function'
    ) {
      return;
    }
    const horiz = Math.hypot(camX, camY);
    if (horiz < 1e-4) return;
    const tr = projection.translate();
    const sc = projection.scale();
    if (!tr || !Number.isFinite(sc) || sc <= 0) return;

    const invH = 1 / horiz;
    this.rX = -camY * invH;
    this.rY = camX * invH;
    this.rZ = 0;
    this.uX = -camZ * this.rY;
    this.uY = camZ * this.rX;
    this.uZ = camX * this.rY - camY * this.rX;
    this.fX = camX;
    this.fY = camY;
    this.fZ = camZ;
    this.orthoTx = tr[0];
    this.orthoTy = tr[1];
    this.orthoScale = sc;
    this.fastOrtho = true;
  }

  /** Inline zero-GC mirror of GlobeCamera.project3d & WebGLGlobe.projectDiorama (with radial elevation boost). */
  private fastProjectX(vx: number, vy: number, vz: number, radialBoost: number): number {
    const r = 1.0 + radialBoost;
    const px = vx * r;
    const py = vy * r;
    const pz = vz * r;
    const relX = px * this.rX + py * this.rY + pz * this.rZ;
    if (!this.hasTilt) {
      return this.orthoTx + relX * this.orthoScale;
    }
    const dotF = px * this.fX + py * this.fY + pz * this.fZ;
    const relY = px * this.uX + py * this.uY + pz * this.uZ;
    const relZ = dotF - 1.0;
    const tz = -relY * this.sinTilt + relZ * this.cosTilt;
    const persp = 1.0 / clamp(1.0 - tz * this.orthoScale * this.invPerspFocal, 0.42, 2.35);
    return this.orthoTx + relX * this.orthoScale * persp;
  }

  private fastProjectY(vx: number, vy: number, vz: number, radialBoost: number): number {
    const r = 1.0 + radialBoost;
    const px = vx * r;
    const py = vy * r;
    const pz = vz * r;
    const relY = px * this.uX + py * this.uY + pz * this.uZ;
    if (!this.hasTilt) {
      return this.orthoTy - relY * this.orthoScale;
    }
    const dotF = px * this.fX + py * this.fY + pz * this.fZ;
    const relZ = dotF - 1.0;
    const ty = relY * this.cosTilt + relZ * this.sinTilt;
    const tz = -relY * this.sinTilt + relZ * this.cosTilt;
    const persp = 1.0 / clamp(1.0 - tz * this.orthoScale * this.invPerspFocal, 0.42, 2.35);
    return this.orthoTy - ty * this.orthoScale * persp;
  }

  /**
   * Two-stage zero-allocation frustum cull:
   *  1. Instant O(1) 3D spherical cone rejection (3 multiplies)
   *  2. Single-point midpoint screen-bounds test (inline tilted/ortho projection).
   */
  private isBboxInFrustum(
    track: BakedTrack,
    projection: GeoProjection,
    camX: number,
    camY: number,
    camZ: number,
    projScale: number,
    viewChordLimit: number,
    width: number,
    height: number,
    pad: number,
  ): boolean {
    const mx = track.midVec[0];
    const my = track.midVec[1];
    const mz = track.midVec[2];
    const md = mx * camX + my * camY + mz * camZ;
    if (md < -0.12) return false;

    // Stage 1: Fast 3D chord-distance rejection against view cone around camVec
    const limit = viewChordLimit + track.boundRadius;
    if (limit < 1.35) {
      const dx = mx - camX;
      const dy = my - camY;
      const dz = mz - camZ;
      if (dx * dx + dy * dy + dz * dz > limit * limit) return false;
    }

    // Stage 2: Single midpoint screen-bounds test
    let px: number;
    let py: number;
    if (this.fastOrtho) {
      const mBoost = track.midElevFactor * this.reliefAmp;
      px = this.fastProjectX(mx, my, mz, mBoost);
      py = this.fastProjectY(mx, my, mz, mBoost);
    } else {
      const ptIn = this.lonLatScratch;
      ptIn[0] = (track.minLon + track.maxLon) * 0.5;
      ptIn[1] = (track.minLat + track.maxLat) * 0.5;
      const p = projection(ptIn);
      if (!p) return false;
      px = p[0];
      py = p[1];
      if (!Number.isFinite(px) || !Number.isFinite(py)) return false;
    }

    const perspSlack = this.hasTilt ? 1.55 : 1.15;
    const screenRadius = (projScale > 1 ? track.boundRadius * projScale * perspSlack : 180) + pad;
    return !(
      px + screenRadius < 0 ||
      px - screenRadius > width ||
      py + screenRadius < 0 ||
      py - screenRadius > height
    );
  }

  /** Projects a frustum-culled BakedTrack onto scratch arrays; returns visible vertex count. */
  private projectTrack(
    track: BakedTrack,
    projection: GeoProjection,
    camX: number,
    camY: number,
    camZ: number,
    projScale: number,
    viewChordLimit: number,
    width: number,
    height: number,
    pad: number,
  ): number {
    if (
      !this.isBboxInFrustum(
        track,
        projection,
        camX,
        camY,
        camZ,
        projScale,
        viewChordLimit,
        width,
        height,
        pad,
      )
    ) {
      return 0;
    }

    this.ensureScratch(track.count);
    let out = 0;
    const v3 = track.vec3;

    if (this.fastOrtho) {
      const rX = this.rX;
      const rY = this.rY;
      const rZ = this.rZ;
      const uX = this.uX;
      const uY = this.uY;
      const uZ = this.uZ;
      const fX = this.fX;
      const fY = this.fY;
      const fZ = this.fZ;
      const tx = this.orthoTx;
      const ty = this.orthoTy;
      const sc = this.orthoScale;
      const hasTilt = this.hasTilt;
      const ct = this.cosTilt;
      const st = this.sinTilt;
      const invF = this.invPerspFocal;

      const ef = track.elevFactor;
      const amp = this.reliefAmp;

      for (let i = 0; i < track.count; i++) {
        const r = 1.0 + ef[i] * amp;
        const vx = v3[i * 3] * r;
        const vy = v3[i * 3 + 1] * r;
        const vz = v3[i * 3 + 2] * r;
        const dotF = vx * fX + vy * fY + vz * fZ;
        if (dotF <= 0.02) continue;
        const relX = vx * rX + vy * rY + vz * rZ;
        const relY = vx * uX + vy * uY + vz * uZ;
        let sx: number;
        let sy: number;
        if (!hasTilt) {
          sx = tx + relX * sc;
          sy = ty - relY * sc;
        } else {
          const relZ = dotF - 1.0;
          const pY = relY * ct + relZ * st;
          const pZ = -relY * st + relZ * ct;
          const persp = 1.0 / clamp(1.0 - pZ * sc * invF, 0.42, 2.35);
          sx = tx + relX * sc * persp;
          sy = ty - pY * sc * persp;
        }
        this.projX[out] = sx;
        this.projY[out] = sy;
        if (out === 0) {
          this.cumLen[0] = 0;
        } else {
          const dx = sx - this.projX[out - 1];
          const dy = sy - this.projY[out - 1];
          this.cumLen[out] = this.cumLen[out - 1] + Math.hypot(dx, dy);
        }
        out++;
      }
      return out;
    }

    const ll = track.lonLat;
    const ptIn = this.lonLatScratch;
    for (let i = 0; i < track.count; i++) {
      const dot = v3[i * 3] * camX + v3[i * 3 + 1] * camY + v3[i * 3 + 2] * camZ;
      if (dot <= 0.02) continue;
      ptIn[0] = ll[i * 2];
      ptIn[1] = ll[i * 2 + 1];
      const pt = projection(ptIn);
      if (!pt) continue;
      this.projX[out] = pt[0];
      this.projY[out] = pt[1];
      if (out === 0) {
        this.cumLen[0] = 0;
      } else {
        const dx = pt[0] - this.projX[out - 1];
        const dy = pt[1] - this.projY[out - 1];
        this.cumLen[out] = this.cumLen[out - 1] + Math.hypot(dx, dy);
      }
      out++;
    }
    return out;
  }

  /** Appends all visible roads matching `tier` into the active Canvas path; returns drawn count. */
  private appendRoadTierPath(
    ctx: CanvasRenderingContext2D,
    tier: 0 | 1 | 2,
    projection: GeoProjection,
    camX: number,
    camY: number,
    camZ: number,
    projScale: number,
    viewChordLimit: number,
    width: number,
    height: number,
  ): number {
    let drawn = 0;
    for (let i = 0; i < this.roads.length; i++) {
      const r = this.roads[i];
      if (r.tier !== tier) continue;
      const n = this.projectTrack(
        r,
        projection,
        camX,
        camY,
        camZ,
        projScale,
        viewChordLimit,
        width,
        height,
        60,
      );
      if (n < 2) continue;
      ctx.moveTo(this.projX[0], this.projY[0]);
      for (let k = 1; k < n; k++) {
        ctx.lineTo(this.projX[k], this.projY[k]);
      }
      drawn++;
    }
    return drawn;
  }

  /** Samples position & tangent angle along projected scratch polyline at distance `distPx`. */
  private samplePolyline(
    n: number,
    distPx: number,
    dir: 1 | -1,
    out: { x: number; y: number; angle: number },
  ): boolean {
    if (n < 2) return false;
    const total = this.cumLen[n - 1];
    if (total < 4) return false;
    const d = Math.max(0, Math.min(total, distPx));
    let seg = 0;
    while (seg < n - 2 && this.cumLen[seg + 1] < d) {
      seg++;
    }
    const l0 = this.cumLen[seg];
    const l1 = this.cumLen[seg + 1];
    const span = Math.max(1e-4, l1 - l0);
    const t = (d - l0) / span;
    const x0 = this.projX[seg];
    const y0 = this.projY[seg];
    const x1 = this.projX[seg + 1];
    const y1 = this.projY[seg + 1];
    out.x = x0 + (x1 - x0) * t;
    out.y = y0 + (y1 - y0) * t;
    const vx = (x1 - x0) * dir;
    const vy = (y1 - y0) * dir;
    out.angle = Math.atan2(vy, vx);
    return true;
  }

  draw(
    ctx: CanvasRenderingContext2D,
    projection: GeoProjection,
    camVec: [number, number, number],
    zoomRatio: number,
    timeSec: number,
    lensActive: boolean,
    camera?: GlobeCamera,
    elevationBoostFn?: (lon: number, lat: number) => number,
    useWebGLRoads = false,
  ): void {
    const camX = camVec[0];
    const camY = camVec[1];
    const camZ = camVec[2];

    // Match renderer.ts DPR scaling cleanly without forcing DOM layout
    const dpr =
      typeof window !== 'undefined' && window.devicePixelRatio > 0
        ? Math.min(window.devicePixelRatio, 2)
        : 1;
    const width = camera
      ? camera.getViewport().width
      : ctx.canvas
        ? ctx.canvas.width / dpr
        : 1920;
    const height = camera
      ? camera.getViewport().height
      : ctx.canvas
        ? ctx.canvas.height / dpr
        : 1080;

    // Prepare inline 3D-dot-product projection basis (flat ortho + tilted diorama + free compass yaw!)
    this.prepareFastOrtho(projection, camX, camY, camZ, camera);
    // Exact squeezed mountain reliefAmp matching WebGLGlobe LOCATIONS_VS
    const tiltT = smoothstep(0.04, 0.48, this.tiltRad);
    this.reliefAmp = 0.0055 + tiltT * 0.0060;

    // Lazy one-time elevation factor bake when called with elevationBoostFn (zero per-frame lookups!)
    if (!this.elevFactorsBaked) {
      if (this.elevFactorProbe) {
        this.bakeAllElevFactors(this.elevFactorProbe);
      } else if (elevationBoostFn) {
        const invAmp = 1 / Math.max(1e-5, this.reliefAmp);
        const probe = (lon: number, lat: number) => elevationBoostFn(lon, lat) * invAmp;
        this.elevFactorProbe = probe;
        this.bakeAllElevFactors(probe);
      }
    }

    // Tight conservative 3D unit-sphere chord radius covering the viewport (widened gently when tilted)
    const projScale = camera
      ? camera.getScale()
      : typeof projection.scale === 'function'
        ? projection.scale()
        : 0;
    const halfDiag = Math.hypot(width * 0.5, height * 0.5) + 50;
    const tiltPad = 1.15 + this.tiltRad * 0.65;
    const viewChordLimit =
      projScale > 1 ? Math.min(2.0, (halfDiag / projScale) * tiltPad) : 2.0;

    // 1. Curated Artisanal 3-Tier Inter-City Road Network — skipped when WebGL2 Pass 2.5 draws 3D ground roads!
    if (!useWebGLRoads && !lensActive && this.roads.length > 0 && zoomRatio >= 4.8) {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Tier 0 — Undeveloped Rural Tracks (delicate dusty-ochre twin wheel tracks + fine hairline meadow grass center)
      if (zoomRatio >= 5.2) {
        const ruralFade = clamp01((zoomRatio - 5.2) / 2.2);
        const extraZoom = clamp((zoomRatio - 5.2) / 6.8, 0, 1);

        ctx.beginPath();
        const ruralCount = this.appendRoadTierPath(
          ctx,
          0,
          projection,
          camX,
          camY,
          camZ,
          projScale,
          viewChordLimit,
          width,
          height,
        );
        if (ruralCount > 0) {
          ctx.globalAlpha = ruralFade * 0.88;

          // Pass 1: Faint soft earthy verge
          ctx.strokeStyle = 'rgba(92, 114, 68, 0.22)';
          ctx.lineWidth = 2.9 + extraZoom * 0.7;
          ctx.stroke();

          // Pass 2: Slim dusty-ochre twin wheel tracks
          ctx.strokeStyle = 'rgba(150, 122, 86, 0.58)';
          ctx.lineWidth = 2.1 + extraZoom * 0.7;
          ctx.stroke();

          // Pass 3: Delicate hairline meadow-grass center strip splitting the wheel ruts
          ctx.strokeStyle = 'rgba(116, 138, 76, 0.72)';
          ctx.lineWidth = 0.65 + extraZoom * 0.17;
          ctx.setLineDash(DASH_GRASS_CENTER);
          ctx.stroke();
          ctx.setLineDash(DASH_EMPTY);
        }
      }

      // Tier 1 — Developing Post-Roads (clean 2.2px warm ochre-sand carriage lane with subtle sepia edge)
      {
        const postFade = clamp01((zoomRatio - 4.8) / 2.0);
        const postW = clamp(1.75 + (zoomRatio - 4.8) * 0.08, 1.75, 2.25);

        ctx.beginPath();
        const postCount = this.appendRoadTierPath(
          ctx,
          1,
          projection,
          camX,
          camY,
          camZ,
          projScale,
          viewChordLimit,
          width,
          height,
        );
        if (postCount > 0) {
          ctx.globalAlpha = postFade * 0.86;

          ctx.strokeStyle = 'rgba(74, 58, 42, 0.34)';
          ctx.lineWidth = postW + 0.9;
          ctx.stroke();

          ctx.strokeStyle = 'rgba(176, 148, 108, 0.72)';
          ctx.lineWidth = postW;
          ctx.stroke();
        }
      }

      // Tier 2 — Developed Imperial Highways (crisp 2.6px sunlit stone-cream highway with fine dressed-stone curbs)
      {
        const hwyFade = clamp01((zoomRatio - 4.8) / 1.8);
        const hwyW = clamp(2.05 + (zoomRatio - 4.8) * 0.09, 2.05, 2.65);

        ctx.beginPath();
        const hwyCount = this.appendRoadTierPath(
          ctx,
          2,
          projection,
          camX,
          camY,
          camZ,
          projScale,
          viewChordLimit,
          width,
          height,
        );
        if (hwyCount > 0) {
          ctx.globalAlpha = hwyFade * 0.9;

          ctx.strokeStyle = 'rgba(66, 56, 46, 0.48)';
          ctx.lineWidth = hwyW + 1.05;
          ctx.stroke();

          ctx.strokeStyle = 'rgba(206, 192, 162, 0.80)';
          ctx.lineWidth = hwyW;
          ctx.stroke();

          if (zoomRatio >= 6.8) {
            ctx.strokeStyle = 'rgba(116, 102, 82, 0.28)';
            ctx.lineWidth = 0.55;
            ctx.setLineDash(DASH_COBBLE_SEAM);
            ctx.stroke();
            ctx.setLineDash(DASH_EMPTY);
          }
        }
      }

      ctx.restore();
    }

    // 2. Detailed Double-Track Built Railways — skipped when WebGL2 Pass 2.5 draws 3D ground tracks!
    if (!useWebGLRoads && this.rails.length > 0 && zoomRatio >= 1.6) {
      const baseAlpha = Math.min(0.92, (zoomRatio - 1.6) * 0.45 + 0.4);
      const railAlpha = lensActive ? baseAlpha * 0.45 : baseAlpha;
      const bedW = Math.max(1.8, Math.min(4.2, 1.3 + zoomRatio * 0.24));

      ctx.save();
      ctx.globalAlpha = railAlpha;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      ctx.beginPath();
      let visibleRails = 0;
      for (let i = 0; i < this.rails.length; i++) {
        const n = this.projectTrack(
          this.rails[i],
          projection,
          camX,
          camY,
          camZ,
          projScale,
          viewChordLimit,
          width,
          height,
          60,
        );
        if (n < 2) continue;
        ctx.moveTo(this.projX[0], this.projY[0]);
        for (let k = 1; k < n; k++) {
          ctx.lineTo(this.projX[k], this.projY[k]);
        }
        visibleRails++;
      }

      if (visibleRails > 0) {
        // Pass A: Warm gravel ballast bed
        ctx.strokeStyle = 'rgba(64, 52, 40, 0.78)';
        ctx.lineWidth = bedW + 1.1;
        ctx.stroke();

        // Pass B: Dark-iron wooden sleeper cross-ties
        this.dashTies[1] = Math.max(2.6, 3.8 - zoomRatio * 0.08);
        ctx.strokeStyle = 'rgba(28, 22, 18, 0.9)';
        ctx.lineWidth = bedW + 0.6;
        ctx.setLineDash(this.dashTies);
        ctx.stroke();
        ctx.setLineDash(DASH_EMPTY);

        // Pass C: Clean steel rail highlight thread
        ctx.strokeStyle = 'rgba(222, 214, 198, 0.72)';
        ctx.lineWidth = Math.max(0.75, bedW * 0.34);
        ctx.stroke();
      }

      ctx.restore();
    }

    // 3. Subtle Integrated Stone Arch & Iron Truss River Bridges (!lensActive)
    //    - Iron railway viaducts gently appear from zoomRatio >= 4.2 (fade 4.2 -> 6.2)
    //    - Historic stone road bridges wait until Stage 3 close-up zoomRatio >= 6.5 (fade 6.5 -> 8.5)
    if (!lensActive && (zoomRatio >= 6.5 || (zoomRatio >= 4.2 && this.railBridges.length > 0))) {
      const baseScale = Math.max(0.75, Math.min(1.65, 0.55 + zoomRatio * 0.09));
      const scale = baseScale * 0.54;

      if (zoomRatio >= 6.5 && this.roadBridges.length > 0) {
        const roadFade = Math.min(1, (zoomRatio - 6.5) / 2.0);
        ctx.save();
        ctx.globalAlpha = 0.74 * roadFade;
        this.drawBridgeList(
          ctx,
          this.roadBridges,
          projection,
          camX,
          camY,
          camZ,
          viewChordLimit,
          width,
          height,
          scale,
        );
        ctx.restore();
      }

      if (zoomRatio >= 4.2 && this.railBridges.length > 0) {
        const railFade = Math.min(1, (zoomRatio - 4.2) / 2.0);
        ctx.save();
        ctx.globalAlpha = 0.74 * railFade;
        this.drawBridgeList(
          ctx,
          this.railBridges,
          projection,
          camX,
          camY,
          camZ,
          viewChordLimit,
          width,
          height,
          scale,
        );
        ctx.restore();
      }
    }

    // 4. Animated Articulated Miniature Trains with Steam Puffs (zoomRatio >= 2.2 && !lensActive)
    if (this.rails.length > 0 && zoomRatio >= 2.2 && !lensActive) {
      const isElectric = this.techLevel >= 5 || this.year >= 1905;
      const trainScale = Math.max(0.72, Math.min(1.55, 0.52 + zoomRatio * 0.085));
      const trainAlpha = Math.min(0.98, (zoomRatio - 2.2) * 0.55 + 0.38);
      const sample = this.sampleOut;
      let drawn = 0;

      ctx.save();
      ctx.globalAlpha = trainAlpha;

      for (let i = 0; i < this.rails.length && drawn < MAX_ACTIVE_TRAINS; i++) {
        const rail = this.rails[i];
        const n = this.projectTrack(
          rail,
          projection,
          camX,
          camY,
          camZ,
          projScale,
          viewChordLimit,
          width,
          height,
          60,
        );
        if (n < 2) continue;
        const totalLen = this.cumLen[n - 1];
        if (totalLen < 22) continue;

        // Smooth ping-pong cycle along track
        const raw = (timeSec * 0.085 + rail.phase) % 2;
        const forward = raw < 1;
        const u = forward ? 0.07 + raw * 0.86 : 0.93 - (raw - 1) * 0.86;
        const dir: 1 | -1 = forward ? 1 : -1;
        const headDist = u * totalLen;

        if (!this.samplePolyline(n, headDist, dir, sample)) continue;
        if (
          sample.x < -30 ||
          sample.y < -30 ||
          sample.x > width + 30 ||
          sample.y > height + 30
        ) {
          continue;
        }
        drawn++;

        const locoX = sample.x;
        const locoY = sample.y;
        const locoAngle = sample.angle;

        // Draw 2–3 trailing articulated carriages behind locomotive
        const carCount = totalLen > 75 ? 3 : 2;
        const carSpacing = 6.2 * trainScale;
        for (let c = carCount; c >= 1; c--) {
          const carDist = headDist - dir * (c * carSpacing);
          if (carDist < 2 || carDist > totalLen - 2) continue;
          if (!this.samplePolyline(n, carDist, dir, sample)) continue;

          ctx.save();
          ctx.translate(sample.x, sample.y);
          ctx.rotate(sample.angle);
          ctx.scale(trainScale, trainScale);
          ctx.fillStyle = 'rgba(15, 10, 6, 0.34)';
          ctx.fillRect(-2.4, -0.7, 4.9, 2.6);
          ctx.fillStyle = c === 1 ? '#6b3b2a' : '#4a433b';
          ctx.fillRect(-2.5, -1.4, 5.0, 2.8);
          ctx.strokeStyle = '#d4b46a';
          ctx.lineWidth = 0.45;
          ctx.strokeRect(-2.5, -1.4, 5.0, 2.8);
          ctx.restore();
        }

        // Draw Locomotive
        ctx.save();
        ctx.translate(locoX, locoY);
        ctx.rotate(locoAngle);
        ctx.scale(trainScale, trainScale);
        ctx.fillStyle = 'rgba(15, 10, 6, 0.42)';
        ctx.fillRect(-3.0, -0.8, 6.2, 3.0);
        if (isElectric) {
          ctx.fillStyle = '#1f5447';
          ctx.fillRect(-3.1, -1.6, 6.4, 3.2);
          ctx.fillStyle = '#dfc17f';
          ctx.fillRect(-2.6, -0.45, 5.2, 0.9);
          ctx.fillStyle = '#fff5cc';
          ctx.beginPath();
          ctx.arc(3.2, 0, 0.75, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = '#262422';
          ctx.fillRect(-3.2, -1.65, 6.4, 3.3);
          ctx.fillStyle = '#3d3630';
          ctx.fillRect(-3.2, -1.65, 2.2, 3.3);
          ctx.fillStyle = '#d6ae55';
          ctx.beginPath();
          ctx.arc(0.4, 0, 0.85, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#ffe9a8';
          ctx.beginPath();
          ctx.arc(3.1, 0, 0.7, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();

        // Deterministic drifting white steam puffs trailing behind steam locomotive funnel
        if (!isElectric) {
          const backX = -Math.cos(locoAngle);
          const backY = -Math.sin(locoAngle);
          for (let p = 0; p < 4; p++) {
            const age = (timeSec * 0.95 + rail.phase * 5.0 + p * 0.25) % 1;
            const px = locoX + backX * (2.0 + age * 11.5 * trainScale) + age * 1.8;
            const py = locoY + backY * (2.0 + age * 11.5 * trainScale) - age * 4.2 * trainScale;
            const rad = (0.85 + age * 2.1) * trainScale;
            const a = (1 - age) * 0.42;
            ctx.fillStyle = `rgba(246, 242, 234, ${a.toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(px, py, rad, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      ctx.restore();
    }
  }

  private drawBridgeList(
    ctx: CanvasRenderingContext2D,
    list: readonly ProceduralBridge[],
    projection: GeoProjection,
    camX: number,
    camY: number,
    camZ: number,
    viewChordLimit: number,
    width: number,
    height: number,
    scale: number,
  ): void {
    const ll = this.lonLatScratch;
    const limit2 = (viewChordLimit + 0.02) * (viewChordLimit + 0.02);
    const useCone = viewChordLimit < 1.35;
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      const dot = b.vec3[0] * camX + b.vec3[1] * camY + b.vec3[2] * camZ;
      if (dot <= 0.08) continue;
      if (useCone) {
        const dx = b.vec3[0] - camX;
        const dy = b.vec3[1] - camY;
        const dz = b.vec3[2] - camZ;
        if (dx * dx + dy * dy + dz * dz > limit2) continue;
      }
      let px: number;
      let py: number;
      let tanX: number;
      let tanY: number;
      if (this.fastOrtho) {
        const bBoost = b.elevFactor * this.reliefAmp;
        px = this.fastProjectX(b.vec3[0], b.vec3[1], b.vec3[2], bBoost);
        py = this.fastProjectY(b.vec3[0], b.vec3[1], b.vec3[2], bBoost);
        if (px < -20 || py < -20 || px > width + 20 || py > height + 20) continue;
        const tv = b.riverTanVec3;
        const tBoost = b.riverTanElevFactor * this.reliefAmp;
        tanX = this.fastProjectX(tv[0], tv[1], tv[2], tBoost);
        tanY = this.fastProjectY(tv[0], tv[1], tv[2], tBoost);
      } else {
        ll[0] = b.lon;
        ll[1] = b.lat;
        const pt = projection(ll);
        if (!pt) continue;
        px = pt[0];
        py = pt[1];
        if (px < -20 || py < -20 || px > width + 20 || py > height + 20) continue;
        ll[0] = b.riverTanLon;
        ll[1] = b.riverTanLat;
        const ptTan = projection(ll);
        tanX = ptTan ? ptTan[0] : px + 1;
        tanY = ptTan ? ptTan[1] : py;
      }

      const riverScreenAngle = Math.atan2(tanY - py, tanX - px);
      const bridgeAngle = riverScreenAngle + Math.PI * 0.5;
      const isIron = b.kind === 'iron' || this.techLevel >= 4;

      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(bridgeAngle);
      ctx.scale(scale, scale);

      if (isIron) {
        // Muted Iron Truss Railway Viaduct (aged iron & bronze)
        ctx.fillStyle = 'rgba(18, 28, 34, 0.28)';
        ctx.fillRect(-5.6, 1.2, 11.2, 2.2);
        ctx.fillStyle = '#7a6e5c';
        ctx.fillRect(-6.5, -2.2, 1.8, 4.4);
        ctx.fillRect(4.7, -2.2, 1.8, 4.4);
        ctx.fillStyle = '#3f4348';
        ctx.fillRect(-5.2, -1.7, 10.4, 3.4);
        ctx.strokeStyle = '#807666';
        ctx.lineWidth = 0.6;
        ctx.beginPath();
        ctx.moveTo(-4.8, -1.35);
        ctx.lineTo(4.8, -1.35);
        ctx.moveTo(-4.8, 1.35);
        ctx.lineTo(4.8, 1.35);
        ctx.moveTo(-4.3, -1.35);
        ctx.lineTo(-1.4, 1.35);
        ctx.lineTo(1.4, -1.35);
        ctx.lineTo(4.3, 1.35);
        ctx.stroke();
      } else {
        // Subtle Hand-Drawn Weathered Stone Multi-Arch Bridge
        ctx.fillStyle = 'rgba(18, 28, 34, 0.28)';
        ctx.fillRect(-5.0, 1.3, 10.0, 2.1);
        ctx.fillStyle = '#5a4e40';
        ctx.beginPath();
        ctx.arc(-2.5, 1.75, 1.05, Math.PI, 0);
        ctx.arc(0, 1.75, 1.05, Math.PI, 0);
        ctx.arc(2.5, 1.75, 1.05, Math.PI, 0);
        ctx.fill();
        ctx.fillStyle = '#8c7e68';
        ctx.fillRect(-5.2, -1.5, 10.4, 3.0);
        ctx.strokeStyle = '#473d33';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(-5.2, -1.5);
        ctx.lineTo(5.2, -1.5);
        ctx.moveTo(-5.2, 1.5);
        ctx.lineTo(5.2, 1.5);
        ctx.stroke();
      }
      ctx.restore();
    }
  }
}
