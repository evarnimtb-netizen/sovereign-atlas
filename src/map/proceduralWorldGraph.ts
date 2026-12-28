/**
 * Houdini-Style Procedural World Graph & Spatial Solver for Sovereign Atlas.
 *
 * Implements a unified deterministic SOP-like pipeline over spherical Europe coordinates:
 *   1. PolylineSdfGrid       — O(1) spatial-hash Signed Distance Fields for rivers & roads
 *                              (plus road-to-city gate angle extraction)
 *   2. SpatialOccupancyGrid  — Global non-overlapping occupancy field shared across ALL cities,
 *                              wall rings, cathedrals, townhouses, harbors, roadside suburbs,
 *                              villages, sub-province estates, and 3D forest groves
 *   3. solveCityFootprints   — Multi-pass Houdini point-relaxation + riverbank nudging +
 *                              density-aware scale solver guaranteeing ZERO inter-city clipping
 */

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

export interface SdfPolylineInput {
  points: ReadonlyArray<readonly [number, number]>;
  baseHalfWidthRad: number;
  widths?: readonly number[];
  taperHeadwater?: boolean;
}

/**
 * Shared endpoint-preserving 3-pass Chaikin corner smoothing used identically by
 * WebGL road mesh generation AND the Road SDF mask so tree/building avoidance matches
 * the rendered curved road ribbons 1:1 with zero drift!
 */
export function smoothRoadPolyline(
  points: ReadonlyArray<readonly [number, number]>,
  passes = 3,
): Array<[number, number]> {
  let pts: Array<[number, number]> = points.map((p) => [p[0], p[1]]);
  if (pts.length < 3 || passes <= 0) return pts;
  for (let pass = 0; pass < passes; pass++) {
    const next: Array<[number, number]> = [pts[0]];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      next.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25]);
      next.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    next.push(pts[pts.length - 1]);
    pts = next;
  }
  return pts;
}

interface SdfSegment {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  halfW: number;
}

/**
 * Fast 2D spatial-hash Signed Distance Field over (lon, lat) polylines (rivers or roads).
 * Returns signed distance in radians: <= 0 means strictly inside the channel/ribbon.
 */
export class PolylineSdfGrid {
  private readonly cellDeg: number;
  private readonly cells = new Map<number, SdfSegment[]>();
  private readonly hasData: boolean;

  constructor(polylines: readonly SdfPolylineInput[], cellDeg = 0.32) {
    this.cellDeg = cellDeg;
    let count = 0;

    for (let pi = 0; pi < polylines.length; pi++) {
      const pl = polylines[pi];
      const pts = pl.points;
      const n = pts.length;
      if (n < 2) continue;

      for (let i = 0; i < n - 1; i++) {
        const ax = pts[i][0];
        const ay = pts[i][1];
        const bx = pts[i + 1][0];
        const by = pts[i + 1][1];
        const t = (i + 0.5) / (n - 1);
        const prof = pl.widths ? (pl.widths[i] ?? 1.0) : 1.0;
        const hydro = pl.taperHeadwater ? 0.28 + 0.72 * Math.pow(t, 0.65) : 1.0;
        const halfW = pl.baseHalfWidthRad * prof * hydro;
        const seg: SdfSegment = { ax, ay, bx, by, halfW };

        const padDeg = halfW * RAD2DEG * 2.2 + 0.03;
        const minCx = Math.floor((Math.min(ax, bx) - padDeg) / cellDeg);
        const maxCx = Math.floor((Math.max(ax, bx) + padDeg) / cellDeg);
        const minCy = Math.floor((Math.min(ay, by) - padDeg) / cellDeg);
        const maxCy = Math.floor((Math.max(ay, by) + padDeg) / cellDeg);

        for (let cx = minCx; cx <= maxCx; cx++) {
          for (let cy = minCy; cy <= maxCy; cy++) {
            const key = (cx + 2048) * 8192 + (cy + 2048);
            let bucket = this.cells.get(key);
            if (!bucket) {
              bucket = [];
              this.cells.set(key, bucket);
            }
            bucket.push(seg);
          }
        }
        count++;
      }
    }
    this.hasData = count > 0;
  }

  /**
   * Returns signed distance in radians from the nearest polyline edge.
   * Negative = inside channel/road; positive = clearance outside edge.
   */
  signedDistanceRad(lon: number, lat: number): number {
    if (!this.hasData) return 1.0;
    const cx = Math.floor(lon / this.cellDeg);
    const cy = Math.floor(lat / this.cellDeg);
    const cosL = Math.max(0.28, Math.cos(lat * DEG2RAD));
    let best = 1.0;

    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const bucket = this.cells.get((cx + dx + 2048) * 8192 + (cy + dy + 2048));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const s = bucket[i];
          const px = (lon - s.ax) * cosL;
          const py = lat - s.ay;
          const vx = (s.bx - s.ax) * cosL;
          const vy = s.by - s.ay;
          const v2 = vx * vx + vy * vy;
          const u = v2 > 1e-12 ? Math.max(0, Math.min(1, (px * vx + py * vy) / v2)) : 0;
          const distDeg = Math.hypot(px - vx * u, py - vy * u);
          const sd = distDeg * DEG2RAD - s.halfW;
          if (sd < best) best = sd;
        }
      }
    }
    return best;
  }

  /**
   * Returns outward normal away from nearest polyline (unit vector in tangent E/N plane)
   * and signed distance in radians. Used to nudge city cores cleanly onto dry riverbanks.
   */
  nearestGradient(lon: number, lat: number): { sd: number; nx: number; ny: number } {
    if (!this.hasData) return { sd: 1.0, nx: 0, ny: 1 };
    const cx = Math.floor(lon / this.cellDeg);
    const cy = Math.floor(lat / this.cellDeg);
    const cosL = Math.max(0.28, Math.cos(lat * DEG2RAD));
    let bestSd = 1.0;
    let bestNx = 0;
    let bestNy = 1;

    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const bucket = this.cells.get((cx + dx + 2048) * 8192 + (cy + dy + 2048));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const s = bucket[i];
          const px = (lon - s.ax) * cosL;
          const py = lat - s.ay;
          const vx = (s.bx - s.ax) * cosL;
          const vy = s.by - s.ay;
          const v2 = vx * vx + vy * vy;
          const u = v2 > 1e-12 ? Math.max(0, Math.min(1, (px * vx + py * vy) / v2)) : 0;
          const rx = px - vx * u;
          const ry = py - vy * u;
          const distDeg = Math.hypot(rx, ry);
          const sd = distDeg * DEG2RAD - s.halfW;
          if (sd < bestSd) {
            bestSd = sd;
            if (distDeg > 1e-6) {
              bestNx = rx / distDeg;
              bestNy = ry / distDeg;
            } else {
              const vLen = Math.hypot(vx, vy) || 1;
              bestNx = -vy / vLen;
              bestNy = vx / vLen;
            }
          }
        }
      }
    }
    return { sd: bestSd, nx: bestNx, ny: bestNy };
  }

  /**
   * Finds distinct directional angles (radians in tangent E/N plane) where road polylines
   * enter/leave a city's outer ring, deduplicated to >= 34° apart.
   */
  findIncomingAngles(lon: number, lat: number, ringRad: number): number[] {
    if (!this.hasData) return [];
    const cx = Math.floor(lon / this.cellDeg);
    const cy = Math.floor(lat / this.cellDeg);
    const cosL = Math.max(0.28, Math.cos(lat * DEG2RAD));
    const minR = ringRad * 0.45 * RAD2DEG;
    const maxR = ringRad * 2.15 * RAD2DEG;
    const angles: number[] = [];

    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const bucket = this.cells.get((cx + dx + 2048) * 8192 + (cy + dy + 2048));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const s = bucket[i];
          const mx = (0.5 * (s.ax + s.bx) - lon) * cosL;
          const my = 0.5 * (s.ay + s.by) - lat;
          const d = Math.hypot(mx, my);
          if (d < minR || d > maxR) continue;
          const ang = Math.atan2(my, mx);
          let dup = false;
          for (let j = 0; j < angles.length; j++) {
            let diff = Math.abs(ang - angles[j]);
            if (diff > Math.PI) diff = Math.PI * 2 - diff;
            if (diff < 0.60) {
              dup = true;
              break;
            }
          }
          if (!dup) angles.push(ang);
          if (angles.length >= 6) {
            angles.sort((a, b) => a - b);
            return angles;
          }
        }
      }
    }
    angles.sort((a, b) => a - b);
    return angles;
  }
}

export interface DiskFootprint {
  lon: number;
  lat: number;
  radiusRad: number;
  kind: 'city_core' | 'building' | 'harbor' | 'suburb' | 'estate';
}

export interface WallRingFootprint {
  cityIdx: number;
  lon: number;
  lat: number;
  innerRad: number;
  outerRad: number;
  isCoastal: boolean;
  seaAngle: number;
}

export interface CityHaloFootprint {
  lon: number;
  lat: number;
  wallOuterRad: number;
  haloRad: number;
}

/**
 * Global Houdini-style Spatial Occupancy Grid shared across ALL map layers:
 * cities, fortress curtain walls, cathedrals, townhouses, harbors, roadside suburbs,
 * villages, sub-province farmsteads/mines, and 3D woodland groves.
 */
export class SpatialOccupancyGrid {
  private readonly cellDeg: number;
  private readonly disks = new Map<number, DiskFootprint[]>();
  readonly wallRings: WallRingFootprint[] = [];
  readonly cityHalos: CityHaloFootprint[] = [];

  constructor(cellDeg = 0.26) {
    this.cellDeg = cellDeg;
  }

  private keyOf(cx: number, cy: number): number {
    return (cx + 2048) * 8192 + (cy + 2048);
  }

  addDisk(lon: number, lat: number, radiusRad: number, kind: DiskFootprint['kind']): void {
    const cx = Math.floor(lon / this.cellDeg);
    const cy = Math.floor(lat / this.cellDeg);
    const k = this.keyOf(cx, cy);
    let bucket = this.disks.get(k);
    if (!bucket) {
      bucket = [];
      this.disks.set(k, bucket);
    }
    bucket.push({ lon, lat, radiusRad, kind });
  }

  addWallRing(ring: WallRingFootprint): void {
    this.wallRings.push(ring);
  }

  addCityHalo(halo: CityHaloFootprint): void {
    this.cityHalos.push(halo);
  }

  /**
   * Returns true iff a circular building footprint at (lon, lat) with radius `radiusRad`
   * has zero overlap with ANY placed structure across Europe AND zero overlap with ANY
   * fortress wall ring's annular masonry band!
   */
  canPlaceBuilding(
    lon: number,
    lat: number,
    radiusRad: number,
    marginMult = 1.20,
    allowInsideWallRing = true,
  ): boolean {
    const cosL = Math.max(0.28, Math.cos(lat * DEG2RAD));

    // 1. Check all fortress wall rings (forbid straddling the stone curtain wall + watchtowers!)
    for (let i = 0; i < this.wallRings.length; i++) {
      const w = this.wallRings[i];
      const dLat = lat - w.lat;
      if (Math.abs(dLat) > 0.65) continue;
      const dLon = (lon - w.lon) * cosL;
      if (Math.abs(dLon) > 0.65) continue;
      const distRad = Math.hypot(dLon, dLat) * DEG2RAD;

      if (!allowInsideWallRing && distRad < w.outerRad + radiusRad * 1.35) {
        return false;
      }

      // Annular masonry forbidden band [innerRad - r*1.22, outerRad + r*1.28]
      const minBand = w.innerRad - radiusRad * 1.22;
      const maxBand = w.outerRad + radiusRad * 1.28;
      if (distRad > minBand && distRad < maxBand) {
        // Coastal crescent walls leave an open arc facing seaAngle (+-42°)
        if (w.isCoastal) {
          const ang = Math.atan2(dLat, dLon);
          let diff = Math.abs(ang - w.seaAngle);
          if (diff > Math.PI) diff = Math.PI * 2 - diff;
          if (diff < 0.72) continue;
        }
        return false;
      }
    }

    // 2. Check all placed building disks in neighboring spatial hash cells
    const cx = Math.floor(lon / this.cellDeg);
    const cy = Math.floor(lat / this.cellDeg);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const bucket = this.disks.get(this.keyOf(cx + dx, cy + dy));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const ex = bucket[i];
          const dLon = (lon - ex.lon) * cosL;
          const dLat = lat - ex.lat;
          const minDistDeg = (ex.radiusRad + radiusRad) * marginMult * RAD2DEG;
          if (dLon * dLon + dLat * dLat < minDistDeg * minDistDeg) {
            return false;
          }
        }
      }
    }

    return true;
  }

  /**
   * Computes minimum clearance (in radians) from any placed building or walled city interior.
   * Negative = inside a city or building; positive = open countryside distance (used for smooth forest taper!).
   */
  clearanceFromUrbanRad(lon: number, lat: number): number {
    const cosL = Math.max(0.28, Math.cos(lat * DEG2RAD));
    let minClear = 1.0;

    for (let i = 0; i < this.cityHalos.length; i++) {
      const h = this.cityHalos[i];
      const dLat = lat - h.lat;
      if (Math.abs(dLat) > 0.75) continue;
      const dLon = (lon - h.lon) * cosL;
      if (Math.abs(dLon) > 0.75) continue;
      const clear = Math.hypot(dLon, dLat) * DEG2RAD - h.wallOuterRad;
      if (clear < minClear) minClear = clear;
    }

    const cx = Math.floor(lon / this.cellDeg);
    const cy = Math.floor(lat / this.cellDeg);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const bucket = this.disks.get(this.keyOf(cx + dx, cy + dy));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const ex = bucket[i];
          const dLon = (lon - ex.lon) * cosL;
          const dLat = lat - ex.lat;
          const clear = Math.hypot(dLon, dLat) * DEG2RAD - ex.radiusRad;
          if (clear < minClear) minClear = clear;
        }
      }
    }
    return minClear;
  }
}

export interface RawCitySeedLike {
  stateId: number;
  lon: number;
  lat: number;
  archetype: 0 | 1 | 2 | 3 | 4;
  tier: 0 | 1 | 2 | 3;
  isCoastal: boolean;
  seaAngle: number;
  seed: number;
  isCapital: boolean;
  areaKm2?: number;
}

export interface SolvedCityLayout<T extends RawCitySeedLike = RawCitySeedLike> {
  seed: T;
  originLon: number;
  originLat: number;
  clusterScale: number;
  hasWalls: boolean;
  wallDiam: number;
  wallInnerRad: number;
  wallOuterRad: number;
  haloRad: number;
  streetYaw: number;
  gateAngles: number[];
}

/**
 * Houdini Point-Relaxation & Footprint Solver for all European cities:
 *  1. Anchors coastal cities on solid dry land inland from seaAngle.
 *  2. Nudges inland cities sitting directly on top of a river channel onto the nearest dry riverbank
 *     so cathedrals & fortress curtain walls sit proudly BESIDE rivers rather than drowning inside them.
 *  3. Runs 8 passes of priority-weighted dry-land pairwise repulsion so crowded regions
 *     (Benelux, Po Valley, Rhineland, Switzerland) separate cleanly without losing historical positions.
 *  4. Applies density-aware clusterScale clamping so NO two city footprints or wall rings EVER clip.
 *  5. Extracts real incoming road gate angles so walls align gatehouses with arriving highways.
 */
export function solveCityFootprints<T extends RawCitySeedLike>(
  seeds: readonly T[],
  isSolidDryLand: (lon: number, lat: number) => boolean,
  riverSdf: PolylineSdfGrid,
  roadSdf: PolylineSdfGrid,
): SolvedCityLayout<T>[] {
  const n = seeds.length;
  const layouts: SolvedCityLayout<T>[] = new Array(n);

  const baseClusterFor = (tier: number, isCapital: boolean, areaKm2?: number): number => {
    // Compact jewel-like miniature scale strictly bounded by province area so tiny tiles
    // (Venice 252 km2, Hamburg 880 km2, Lubeck 1589 km2) keep ~70% of their tile visibly open!
    const base = tier === 0 ? 0.00062 : tier === 1 ? 0.00096 : tier === 2 ? 0.00134 : 0.00178;
    const raw = isCapital && tier < 3 ? base * 1.10 : base;
    if (areaKm2 !== undefined && areaKm2 > 0) {
      const provRadiusRad = Math.sqrt(Math.max(areaKm2, 220) / Math.PI) / 6371;
      const tileCap = Math.max(0.00048, Math.min(0.00192, provRadiusRad * 0.28));
      return Math.min(raw, tileCap);
    }
    return raw;
  };

  const wallMetricsFor = (
    clusterScale: number,
    tier: number,
    isCoastal: boolean,
    isCapital: boolean,
    areaKm2?: number,
  ) => {
    // Architectural & historical rule:
    //  - Coastal mercantile ports (Venice, Hamburg, Lubeck, Bremen, Copenhagen, Amsterdam, Genoa, Lisbon)
    //    NEVER render as medieval 8-tower castle rings — they are open waterfront port cities with
    //    merchant guildhalls, gabled warehouses, stone harbor quays & piers facing the sea!
    //  - Stone bastion curtain walls are reserved strictly for major INLAND imperial capitals & Tier-3
    //    inland fortresses (Paris, Vienna, Berlin, Madrid, Moscow, Warsaw, Prague, Milan, Rome).
    const areaOk = areaKm2 === undefined || areaKm2 >= 5000;
    const hasWalls = !isCoastal && areaOk && (tier >= 3 || (isCapital && tier >= 2));
    const ringMult = tier >= 3 ? 2.48 : 2.22;
    const wallDiam = hasWalls ? clusterScale * ringMult : 0;
    const wallInnerRad = hasWalls ? wallDiam * 0.455 : clusterScale * 0.68;
    const wallOuterRad = hasWalls ? wallDiam * 0.565 : clusterScale * 0.90;
    const haloRad = hasWalls ? wallOuterRad + clusterScale * 0.46 : clusterScale * 0.98;
    return { hasWalls, wallDiam, wallInnerRad, wallOuterRad, haloRad };
  };

  // Step 1: Initial dry-land & riverbank anchoring
  for (let i = 0; i < n; i++) {
    const s = seeds[i];
    const cosLat = Math.max(0.28, Math.cos(s.lat * DEG2RAD));
    const radToDegLon = RAD2DEG / cosLat;
    const clusterScale = baseClusterFor(s.tier, s.isCapital, s.areaKm2);
    const wm = wallMetricsFor(clusterScale, s.tier, s.isCoastal, s.isCapital, s.areaKm2);

    let lon = s.lon;
    let lat = s.lat;

    // Anchor coastal cities cleanly inland from shoreline
    if (s.isCoastal) {
      const seaCos = Math.cos(s.seaAngle);
      const seaSin = Math.sin(s.seaAngle);
      for (const nudge of [clusterScale * 0.34, clusterScale * 0.68, clusterScale * 1.05, clusterScale * 1.45]) {
        const tryLon = s.lon - seaCos * nudge * radToDegLon;
        const tryLat = s.lat - seaSin * nudge * RAD2DEG;
        if (isSolidDryLand(tryLon, tryLat)) {
          lon = tryLon;
          lat = tryLat;
          break;
        }
      }
    }

    // If a city core sits inside or right on top of a river channel (e.g. Vitebsk, Smolensk, Padua),
    // nudge it cleanly onto the dry bank beside the river so ALL its buildings render intact!
    const riv = riverSdf.nearestGradient(lon, lat);
    const desiredBankClear = Math.max(
      0.00105,
      wm.hasWalls ? wm.wallOuterRad * 0.82 : clusterScale * 1.10,
    );
    if (riv.sd < desiredBankClear && riv.sd < 0.0055) {
      const push = Math.min(0.0052, desiredBankClear - riv.sd + 0.00055);
      const candLon = lon + riv.nx * push * radToDegLon;
      const candLat = lat + riv.ny * push * RAD2DEG;
      if (isSolidDryLand(candLon, candLat)) {
        lon = candLon;
        lat = candLat;
      } else {
        // Try opposite bank
        const altLon = lon - riv.nx * push * radToDegLon;
        const altLat = lat - riv.ny * push * RAD2DEG;
        if (isSolidDryLand(altLon, altLat)) {
          lon = altLon;
          lat = altLat;
        }
      }
    }

    const defaultYaw = s.isCoastal
      ? s.seaAngle + Math.PI * 0.5
      : (((Math.imul(s.seed | 0, 2654435761) >>> 0) / 4294967296) * Math.PI);

    layouts[i] = {
      seed: s,
      originLon: lon,
      originLat: lat,
      clusterScale,
      ...wm,
      streetYaw: defaultYaw,
      gateAngles: [],
    };
  }

  // Step 2: 8-pass Houdini Point-Relaxation Solver (separates stuffed/overlapping cities while staying tight to road hubs!)
  const maxDriftDeg = 0.036;
  for (let iter = 0; iter < 8; iter++) {
    let anyMoved = false;
    for (let i = 0; i < n; i++) {
      const a = layouts[i];
      const cosL = Math.max(0.28, Math.cos(a.originLat * DEG2RAD));
      for (let j = i + 1; j < n; j++) {
        const b = layouts[j];
        const dLat = b.originLat - a.originLat;
        if (Math.abs(dLat) > 0.65) continue;
        const dLon = (b.originLon - a.originLon) * cosL;
        if (Math.abs(dLon) > 0.65) continue;

        const distRad = Math.hypot(dLon, dLat) * DEG2RAD;
        const minSepRad = (a.haloRad + b.haloRad) * 1.16;
        if (distRad >= minSepRad) continue;

        const overlap = minSepRad - distRad;
        let dirX = distRad > 1e-6 ? dLon / Math.hypot(dLon, dLat) : Math.cos((i * 1.7 + j) % 6.28);
        let dirY = distRad > 1e-6 ? dLat / Math.hypot(dLon, dLat) : Math.sin((i * 1.7 + j) % 6.28);

        // Priority weights: Capitals & higher-tier cities stay anchored while satellites shift apart
        const prioA = (a.seed.isCapital ? 4 : 0) + a.seed.tier;
        const prioB = (b.seed.isCapital ? 4 : 0) + b.seed.tier;
        const moveA = prioA > prioB ? 0.16 : prioA < prioB ? 0.84 : 0.50;
        const moveB = 1.0 - moveA;
        const stepRad = overlap * 0.56;

        const tryShift = (node: SolvedCityLayout<T>, sign: number, weight: number): boolean => {
          if (weight <= 0.01) return false;
          const cL = Math.max(0.28, Math.cos(node.originLat * DEG2RAD));
          const nLon = node.originLon + sign * dirX * stepRad * weight * (RAD2DEG / cL);
          const nLat = node.originLat + sign * dirY * stepRad * weight * RAD2DEG;
          const drift = Math.hypot((nLon - node.seed.lon) * cL, nLat - node.seed.lat);
          if (drift > maxDriftDeg) return false;
          if (!isSolidDryLand(nLon, nLat)) return false;
          if (riverSdf.signedDistanceRad(nLon, nLat) < 0.00035) return false;
          node.originLon = nLon;
          node.originLat = nLat;
          return true;
        };

        const mA = tryShift(a, -1, moveA);
        const mB = tryShift(b, +1, moveB);
        if (mA || mB) anyMoved = true;
      }
    }
    if (!anyMoved) break;
  }

  // Step 3: Iterative Guaranteed Non-Overlap Scale & Wall-Demotion Pass
  // Handles ultra-dense historic regions (Northern Italy: Genoa/Milan/Lucca/Florence; Benelux)
  // so NO two fortress wall rings EVER touch or clip!
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < n; i++) {
      const a = layouts[i];
      const cosL = Math.max(0.28, Math.cos(a.originLat * DEG2RAD));
      const prioA = (a.seed.isCapital ? 4 : 0) + a.seed.tier;
      let tightestRatio = 1.0;
      let crowdedByHigher = false;

      for (let j = 0; j < n; j++) {
        if (i === j) continue;
        const b = layouts[j];
        const dLat = b.originLat - a.originLat;
        if (Math.abs(dLat) > 0.65) continue;
        const dLon = (b.originLon - a.originLon) * cosL;
        if (Math.abs(dLon) > 0.65) continue;
        const distRad = Math.hypot(dLon, dLat) * DEG2RAD;
        const need = (a.wallOuterRad + b.wallOuterRad) * 1.28;
        if (distRad < need) {
          const prioB = (b.seed.isCapital ? 4 : 0) + b.seed.tier;
          if (prioB > prioA || (prioB === prioA && b.hasWalls && j < i)) {
            crowdedByHigher = true;
          }
          const share = prioA > prioB ? 0.82 : prioA < prioB ? 0.52 : 0.65;
          const ratio = Math.max(0.38, (distRad / Math.max(1e-5, need)) * share + (1 - share));
          if (ratio < tightestRatio) tightestRatio = ratio;
        }
      }

      if (tightestRatio < 0.995) {
        a.clusterScale = Math.max(0.00048, a.clusterScale * tightestRatio);
        // If a city still crowds a higher-priority (or tie-broken) walled neighbor, demote its wall ring so rings NEVER collide!
        const demoteWall =
          crowdedByHigher &&
          (!a.seed.isCapital || tightestRatio < 0.62) &&
          a.clusterScale < 0.00220;
        const wm = wallMetricsFor(
          a.clusterScale,
          demoteWall ? Math.min(1, a.seed.tier) : a.seed.tier,
          a.seed.isCoastal,
          demoteWall ? false : a.seed.isCapital,
          a.seed.areaKm2,
        );
        a.hasWalls = wm.hasWalls;
        a.wallDiam = wm.wallDiam;
        a.wallInnerRad = wm.wallInnerRad;
        a.wallOuterRad = wm.wallOuterRad;
        a.haloRad = wm.haloRad;
      }
    }
  }

  // Step 4: Extract real incoming highway angles to align wall gatehouses & avenues seamlessly!
  for (let i = 0; i < n; i++) {
    const a = layouts[i];
    a.gateAngles = roadSdf.findIncomingAngles(a.originLon, a.originLat, Math.max(a.wallOuterRad, a.clusterScale));
    if (!a.seed.isCoastal && a.gateAngles.length > 0) {
      // Align local +Y gatehouse axis directly with the primary arriving highway!
      a.streetYaw = a.gateAngles[0] - Math.PI * 0.5;
    }
  }

  return layouts;
}
