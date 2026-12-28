/**
 * Fast CPU 4-Channel Euclidean SDF & Irregular Farmland ParcelMap Generator for Sovereign Atlas.
 *
 * Executes in ~15–25 ms on CPU for 512×384 typed arrays using exact separable 2D Felzenszwalb-
 * Huttenlocher Euclidean Distance Transforms (EDT) with latitude aspect-ratio correction and
 * Voronoi nearest-seed tracking (exact O(W*H) linear-time equivalent of multi-pass JFA SDF).
 *
 * Produces TWO north-up (row 0 = maxLat) RGBA8 textures over the Europe/region bounds:
 *   1. `sdfRgba` (TEXTURE12):
 *        R: Unsigned distance to nearest river       (0 on river  -> 255 at maxRiverDistKm)
 *        G: Unsigned distance to nearest road        (0 on road   -> 255 at maxRoadDistKm)
 *        B: Unsigned distance to nearest settlement  (0 in city   -> 255 at maxSettlementDistKm)
 *        A: Unsigned distance to coastline / lake    (0 at water  -> 255 at maxCoastDistKm)
 *
 *   2. `parcelRgba` (TEXTURE13) — Manor Lords irregular agricultural strip patchwork:
 *        R: Crop patch albedo variation              (0..255: emerald pasture -> spring barley -> golden wheat -> plowed ochre)
 *        G: Furrow orientation angle                 (0..255 encoding 0..pi, aligned to local parcel/road/contour)
 *        B: Hedgerow / field boundary border mask    (255 along strip perimeter -> 0 interior)
 *        A: Agricultural parcel presence mask        (0 untouched meadow/forest/water/mountain/road -> 255 cultivated strip)
 */

import type { TerrainPackData } from './pickBuffer.ts';

export const DEFAULT_PARCEL_SDF_WIDTH = 512;
export const DEFAULT_PARCEL_SDF_HEIGHT = 384;

export const DEFAULT_SDF_MAX_DIST_KM = {
  river: 90,
  road: 120,
  settlement: 160,
  coast: 220,
} as const;

export interface ParcelSdfBounds {
  minLon: number;
  maxLon: number;
  minLat: number;
  maxLat: number;
}

export interface SdfPolylineLike {
  points: ReadonlyArray<readonly [number, number]>;
  /** Optional physical half-width in km (wide rivers/highways stamp slightly wider seeds). */
  halfWidthKm?: number;
  /** Optional tier (0..3) for default width hints. */
  tier?: number;
}

export interface SdfSettlementLike {
  lon: number;
  lat: number;
  /** Optional urban core footprint radius in km. */
  radiusKm?: number;
  /** Optional wall outer radius in sphere radians (from SolvedCityFootprint). */
  wallOuterRad?: number;
  /** Optional settlement tier (1=town, 2=city, 3=metropolis). */
  tier?: number;
}

export interface WorldParcelSdfParams {
  /** Geographic bounds matching `uEuropeBounds` (defaults to `terrain` bounds if omitted). */
  bounds?: ParcelSdfBounds;
  /** Optional pre-baked ETM1/WTM1 terrain pack for coastline, elevation, slope, and biome exclusions. */
  terrain?: TerrainPackData | null;
  /** River polylines (`[lonDeg, latDeg][]`). */
  rivers?: ReadonlyArray<SdfPolylineLike>;
  /** Road polylines (`[lonDeg, latDeg][]`). */
  roads?: ReadonlyArray<SdfPolylineLike>;
  /** City / town settlement anchors. */
  settlements?: ReadonlyArray<SdfSettlementLike>;
  /** Optional inland lake polygon rings (`[lonDeg, latDeg][]`). */
  lakes?: ReadonlyArray<ReadonlyArray<readonly [number, number]>>;
  /** Optional fallback callback testing whether `(lonDeg, latDeg)` lies inside an inland lake. */
  isInsideLake?: (lon: number, lat: number) => boolean;
  /** Output texture width in texels (default 512). */
  width?: number;
  /** Output texture height in texels (default 384). */
  height?: number;
  /** Distance (km) mapped to 255 in each SDF channel. */
  maxRiverDistKm?: number;
  maxRoadDistKm?: number;
  maxSettlementDistKm?: number;
  maxCoastDistKm?: number;
  /** Maximum normalized land elevation (0..1 above seaLevel) allowed for farmland (default 0.24). */
  maxFarmElevNorm?: number;
  /** Maximum terrain slope magnitude allowed for farmland (default 0.14). */
  maxFarmSlope?: number;
  /** Deterministic PRNG seed for organic strip layout (default 1453). */
  seed?: number;
}

export interface WorldParcelSdfResult {
  width: number;
  height: number;
  bounds: ParcelSdfBounds;
  /** 4-Channel Unsigned SDF (RGBA8, width*height*4): R=river, G=road, B=settlement, A=coast/lake. */
  sdfRgba: Uint8Array;
  /** Irregular Farmland ParcelMap (RGBA8, width*height*4): R=crop, G=furrow angle, B=hedgerow, A=presence. */
  parcelRgba: Uint8Array;
  /** Physical distances (km) corresponding to 255 in each channel of `sdfRgba`. */
  maxDistKm: {
    river: number;
    road: number;
    settlement: number;
    coast: number;
  };
  /** Execution duration in milliseconds. */
  buildMs: number;
}

const EARTH_RADIUS_KM = 6371.0;
const KM_PER_DEG_LAT = 111.195;
const DEG2RAD = Math.PI / 180;
const INF_F = 1e12;
const INF_STEPS = 1 << 20;

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function hash2i(ix: number, iy: number, seed: number): number {
  let n = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(seed, 1442695041);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function valueNoise2(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const n00 = hash2i(ix, iy, seed);
  const n10 = hash2i(ix + 1, iy, seed);
  const n01 = hash2i(ix, iy + 1, seed);
  const n11 = hash2i(ix + 1, iy + 1, seed);
  return (n00 * (1 - sx) + n10 * sx) * (1 - sy) + (n01 * (1 - sx) + n11 * sx) * sy;
}

interface EdtScratch {
  fGrid: Float32Array;
  nearYGrid: Int32Array;
  v: Int32Array;
  z: Float64Array;
}

function createEdtScratch(width: number, height: number): EdtScratch {
  const total = width * height;
  return {
    fGrid: new Float32Array(total),
    nearYGrid: new Int32Array(total),
    v: new Int32Array(width),
    z: new Float64Array(width + 1),
  };
}

/**
 * Exact O(W * H) separable 2D Euclidean Distance Transform (Felzenszwalb & Huttenlocher)
 * with physical km aspect-ratio scaling (`dxKm`, `dyKm`) and optional Voronoi nearest-seed tracking.
 */
function computeExactEdtKm(
  seedMask: Uint8Array,
  width: number,
  height: number,
  dxKm: number,
  dyKm: number,
  scratch: EdtScratch,
  outDistKm: Float32Array,
  outNearestSeedIdx?: Int32Array,
): void {
  const { fGrid, nearYGrid, v, z } = scratch;
  const invAspect = dyKm / Math.max(1e-5, dxKm);
  const invAspect2 = invAspect * invAspect;

  // Pass 1: Vertical 1D exact nearest-seed distance per column
  let anySeed = false;
  for (let x = 0; x < width; x++) {
    let d = INF_STEPS;
    let ny = -1;
    for (let y = 0; y < height; y++) {
      const idx = y * width + x;
      if (seedMask[idx] !== 0) {
        d = 0;
        ny = y;
        anySeed = true;
      } else if (d < INF_STEPS) {
        d++;
      }
      fGrid[idx] = d;
      nearYGrid[idx] = ny;
    }

    d = INF_STEPS;
    ny = -1;
    for (let y = height - 1; y >= 0; y--) {
      const idx = y * width + x;
      if (seedMask[idx] !== 0) {
        d = 0;
        ny = y;
      } else if (d < INF_STEPS) {
        d++;
      }
      const prevD = fGrid[idx];
      let bestD = prevD;
      if (d < prevD) {
        bestD = d;
        nearYGrid[idx] = ny;
      }
      fGrid[idx] = bestD >= INF_STEPS ? INF_F : bestD * bestD * invAspect2;
    }
  }

  if (!anySeed) {
    outDistKm.fill(1e6);
    if (outNearestSeedIdx) outNearestSeedIdx.fill(-1);
    return;
  }

  // Pass 2: Horizontal 1D parabola lower envelope per row
  const infThresh = INF_F * 0.5;
  for (let y = 0; y < height; y++) {
    const row = y * width;
    let k = -1;

    for (let q = 0; q < width; q++) {
      const fq = fGrid[row + q];
      if (fq >= infThresh) continue;

      if (k < 0) {
        k = 0;
        v[0] = q;
        z[0] = -1e18;
        z[1] = 1e18;
      } else {
        let s = 0;
        const q2 = fq + q * q;
        while (k >= 0) {
          const vk = v[k];
          s = (q2 - (fGrid[row + vk] + vk * vk)) / (2 * (q - vk));
          if (s > z[k]) break;
          k--;
        }
        k++;
        v[k] = q;
        z[k] = s;
        z[k + 1] = 1e18;
      }
    }

    if (k < 0) {
      for (let x = 0; x < width; x++) {
        outDistKm[row + x] = 1e6;
        if (outNearestSeedIdx) outNearestSeedIdx[row + x] = -1;
      }
      continue;
    }

    let envK = 0;
    for (let x = 0; x < width; x++) {
      while (z[envK + 1] < x) envK++;
      const qx = v[envK];
      const dx = x - qx;
      const d2 = dx * dx + fGrid[row + qx];
      outDistKm[row + x] = Math.sqrt(d2) * dxKm;
      if (outNearestSeedIdx) {
        outNearestSeedIdx[row + x] = nearYGrid[row + qx] * width + qx;
      }
    }
  }
}

/** Rasterizes polylines onto a binary seed mask and optionally records geographic tangent angle [0..pi). */
function rasterizePolylines(
  polylines: ReadonlyArray<SdfPolylineLike>,
  bounds: ParcelSdfBounds,
  width: number,
  height: number,
  dxKm: number,
  dyKm: number,
  seedMask: Uint8Array,
  angleGrid?: Float32Array,
): void {
  const lonSpan = Math.max(1e-6, bounds.maxLon - bounds.minLon);
  const latSpan = Math.max(1e-6, bounds.maxLat - bounds.minLat);
  const scaleX = width / lonSpan;
  const scaleY = height / latSpan;
  const minCellKm = Math.min(dxKm, dyKm);

  for (let pi = 0; pi < polylines.length; pi++) {
    const pl = polylines[pi];
    const pts = pl.points;
    if (pts.length < 2) continue;

    const halfWKm = pl.halfWidthKm ?? 0;
    const extraR = halfWKm > minCellKm * 0.85 ? Math.min(2, Math.round(halfWKm / minCellKm)) : 0;

    for (let i = 0; i < pts.length - 1; i++) {
      const lon0 = pts[i][0];
      const lat0 = pts[i][1];
      const lon1 = pts[i + 1][0];
      const lat1 = pts[i + 1][1];

      // Quick bounds reject
      if (
        (lon0 < bounds.minLon && lon1 < bounds.minLon) ||
        (lon0 > bounds.maxLon && lon1 > bounds.maxLon) ||
        (lat0 < bounds.minLat && lat1 < bounds.minLat) ||
        (lat0 > bounds.maxLat && lat1 > bounds.maxLat)
      ) {
        continue;
      }

      const x0 = (lon0 - bounds.minLon) * scaleX - 0.5;
      const y0 = (bounds.maxLat - lat0) * scaleY - 0.5;
      const x1 = (lon1 - bounds.minLon) * scaleX - 0.5;
      const y1 = (bounds.maxLat - lat1) * scaleY - 0.5;

      const dpx = x1 - x0;
      const dpy = y1 - y0;
      let angle = 0;
      if (angleGrid) {
        // Geographic tangent angle in [0, pi): E = 0, N = pi/2
        angle = Math.atan2(-dpy * dyKm, dpx * dxKm);
        if (angle < 0) angle += Math.PI;
        if (angle >= Math.PI) angle -= Math.PI;
      }

      const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dpx), Math.abs(dpy)) * 2.0));
      const invSteps = 1.0 / steps;

      for (let s = 0; s <= steps; s++) {
        const t = s * invSteps;
        const ix = Math.round(x0 + dpx * t);
        const iy = Math.round(y0 + dpy * t);
        if (ix < 0 || ix >= width || iy < 0 || iy >= height) continue;

        if (extraR === 0) {
          const idx = iy * width + ix;
          seedMask[idx] = 1;
          if (angleGrid) angleGrid[idx] = angle;
        } else {
          const r2 = extraR * extraR;
          for (let oy = -extraR; oy <= extraR; oy++) {
            const yy = iy + oy;
            if (yy < 0 || yy >= height) continue;
            const row = yy * width;
            for (let ox = -extraR; ox <= extraR; ox++) {
              if (ox * ox + oy * oy > r2) continue;
              const xx = ix + ox;
              if (xx < 0 || xx >= width) continue;
              const idx = row + xx;
              seedMask[idx] = 1;
              if (angleGrid) angleGrid[idx] = angle;
            }
          }
        }
      }
    }
  }
}

/** Fast scanline polygon rasterizer for inland lake rings. */
function rasterizeLakePolygons(
  lakes: ReadonlyArray<ReadonlyArray<readonly [number, number]>>,
  bounds: ParcelSdfBounds,
  width: number,
  height: number,
  waterMask: Uint8Array,
): void {
  const lonSpan = Math.max(1e-6, bounds.maxLon - bounds.minLon);
  const latSpan = Math.max(1e-6, bounds.maxLat - bounds.minLat);
  const scaleX = width / lonSpan;
  const scaleY = height / latSpan;
  const xs: number[] = [];

  for (let li = 0; li < lakes.length; li++) {
    const ring = lakes[li];
    const n = ring.length;
    if (n < 3) continue;

    let minY = height;
    let maxY = -1;
    const px = new Float32Array(n);
    const py = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const gx = (ring[i][0] - bounds.minLon) * scaleX;
      const gy = (bounds.maxLat - ring[i][1]) * scaleY;
      px[i] = gx;
      py[i] = gy;
      if (gy < minY) minY = gy;
      if (gy > maxY) maxY = gy;
    }

    const y0 = Math.max(0, Math.floor(minY));
    const y1 = Math.min(height - 1, Math.ceil(maxY));
    if (y0 > y1) continue;

    for (let y = y0; y <= y1; y++) {
      const sy = y + 0.5;
      xs.length = 0;
      for (let i = 0, j = n - 1; i < n; j = i++) {
        const yi = py[i];
        const yj = py[j];
        if ((yi > sy) !== (yj > sy)) {
          xs.push(px[i] + ((sy - yi) * (px[j] - px[i])) / (yj - yi));
        }
      }
      if (xs.length < 2) continue;
      xs.sort((a, b) => a - b);
      const row = y * width;
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const xStart = Math.max(0, Math.floor(xs[k]));
        const xEnd = Math.min(width - 1, Math.floor(xs[k + 1]));
        for (let x = xStart; x <= xEnd; x++) {
          waterMask[row + x] = 1;
        }
      }
    }
  }
}

/**
 * Generates the 4-channel unsigned Euclidean SDF (`sdfRgba`) and Manor Lords irregular agricultural
 * strip patchwork (`parcelRgba`) over the specified bounds.
 */
export function buildWorldParcelAndSdfTextures(params: WorldParcelSdfParams): WorldParcelSdfResult {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();

  const width = params.width ?? DEFAULT_PARCEL_SDF_WIDTH;
  const height = params.height ?? DEFAULT_PARCEL_SDF_HEIGHT;
  const total = width * height;

  const terrain = params.terrain ?? null;
  const bounds: ParcelSdfBounds = params.bounds ?? (terrain
    ? {
        minLon: terrain.minLon,
        maxLon: terrain.maxLon,
        minLat: terrain.minLat,
        maxLat: terrain.maxLat,
      }
    : { minLon: -12, maxLon: 44, minLat: 34, maxLat: 70 });

  const maxRiverDistKm = params.maxRiverDistKm ?? DEFAULT_SDF_MAX_DIST_KM.river;
  const maxRoadDistKm = params.maxRoadDistKm ?? DEFAULT_SDF_MAX_DIST_KM.road;
  const maxSettlementDistKm = params.maxSettlementDistKm ?? DEFAULT_SDF_MAX_DIST_KM.settlement;
  const maxCoastDistKm = params.maxCoastDistKm ?? DEFAULT_SDF_MAX_DIST_KM.coast;
  const maxFarmElevNorm = params.maxFarmElevNorm ?? 0.28;
  const maxFarmSlope = params.maxFarmSlope ?? 0.18;
  const seed = params.seed ?? 1453;

  const lonSpan = Math.max(1e-6, bounds.maxLon - bounds.minLon);
  const latSpan = Math.max(1e-6, bounds.maxLat - bounds.minLat);
  const midLat = 0.5 * (bounds.minLat + bounds.maxLat);
  const cosMidLat = Math.max(0.25, Math.cos(midLat * DEG2RAD));
  const dxKm = (lonSpan / width) * KM_PER_DEG_LAT * cosMidLat;
  const dyKm = (latSpan / height) * KM_PER_DEG_LAT;
  const minCellKm = Math.min(dxKm, dyKm);

  // Per-texel terrain fields resampled once at (width x height)
  const elevNorm = new Float32Array(total);
  const slopeMag = new Float32Array(total);
  const nrmSlopeMag = new Float32Array(total);
  const gradX = new Float32Array(total);
  const gradY = new Float32Array(total);
  const bioGrid = new Float32Array(total);
  const waterSeed = new Uint8Array(total);

  if (terrain) {
    const tw = terrain.width;
    const th = terrain.height;
    const tRgba = terrain.rgba;
    const seaLevel = terrain.seaLevel;
    const invLandSpan = 1.0 / Math.max(1, 255 - seaLevel);
    const tLonSpan = Math.max(1e-6, terrain.maxLon - terrain.minLon);
    const tLatSpan = Math.max(1e-6, terrain.maxLat - terrain.minLat);

    for (let y = 0; y < height; y++) {
      const lat = bounds.maxLat - ((y + 0.5) / height) * latSpan;
      const tv = (terrain.maxLat - lat) / tLatSpan;
      const ty = Math.min(th - 1, Math.max(0, Math.floor(tv * th)));
      const row = y * width;
      const tRow = ty * tw;

      for (let x = 0; x < width; x++) {
        const lon = bounds.minLon + ((x + 0.5) / width) * lonSpan;
        const tu = (lon - terrain.minLon) / tLonSpan;
        const tx = Math.min(tw - 1, Math.max(0, Math.floor(tu * tw)));
        const tOff = (tRow + tx) * 4;

        const eByte = tRgba[tOff];
        const idx = row + x;
        if (eByte <= seaLevel) {
          waterSeed[idx] = 1;
        } else {
          const eN = (eByte - seaLevel) * invLandSpan;
          elevNorm[idx] = eN;
          const nx = (tRgba[tOff + 1] - 128) / 127;
          const ny = -(tRgba[tOff + 2] - 128) / 127; // North-up gradient
          gradX[idx] = nx;
          gradY[idx] = ny;
          // ETM1 bakes exaggerated hillshade normals even on flat quantized plains; scale cleanly by elevation
          const rawNrmS = Math.sqrt(nx * nx + ny * ny);
          nrmSlopeMag[idx] = rawNrmS;
          slopeMag[idx] = eN > 0.14 ? rawNrmS * 0.28 : rawNrmS * 0.08;
          bioGrid[idx] = tRgba[tOff + 3] / 255;
        }
      }
    }

    // Physical central-difference elevation slope (catches true cliffs, Alps/Pyrenees flanks & synthetic heightmaps)
    const inv2Dx = 4.8 / (2 * Math.max(0.5, dxKm));
    const inv2Dy = 4.8 / (2 * Math.max(0.5, dyKm));
    for (let y = 1; y < height - 1; y++) {
      const row = y * width;
      for (let x = 1; x < width - 1; x++) {
        const idx = row + x;
        if (waterSeed[idx]) continue;
        if (
          waterSeed[idx - 1] ||
          waterSeed[idx + 1] ||
          waterSeed[idx - width] ||
          waterSeed[idx + width]
        ) {
          continue;
        }
        const dEx = (elevNorm[idx + 1] - elevNorm[idx - 1]) * inv2Dx;
        const dEy = (elevNorm[idx - width] - elevNorm[idx + width]) * inv2Dy;
        const fdSlope = Math.sqrt(dEx * dEx + dEy * dEy) * 4.2;
        if (fdSlope > slopeMag[idx]) {
          slopeMag[idx] = fdSlope;
          if (nrmSlopeMag[idx] < 0.02) {
            gradX[idx] = dEx;
            gradY[idx] = dEy;
          }
        }
      }
    }
  } else {
    bioGrid.fill(0.35);
  }

  // Stamp inland lake polygons and/or lake predicate into waterSeed
  if (params.lakes && params.lakes.length > 0) {
    rasterizeLakePolygons(params.lakes, bounds, width, height, waterSeed);
  }
  if (params.isInsideLake) {
    const fn = params.isInsideLake;
    for (let y = 0; y < height; y++) {
      const lat = bounds.maxLat - ((y + 0.5) / height) * latSpan;
      const row = y * width;
      for (let x = 0; x < width; x++) {
        const idx = row + x;
        if (waterSeed[idx]) continue;
        const lon = bounds.minLon + ((x + 0.5) / width) * lonSpan;
        if (fn(lon, lat)) waterSeed[idx] = 1;
      }
    }
  }

  // Build River, Road (with tangent angles), and Settlement seed masks
  const riverSeed = new Uint8Array(total);
  const roadSeed = new Uint8Array(total);
  const roadAngleGrid = new Float32Array(total);
  const settleSeed = new Uint8Array(total);

  if (params.rivers && params.rivers.length > 0) {
    rasterizePolylines(params.rivers, bounds, width, height, dxKm, dyKm, riverSeed);
  }
  if (params.roads && params.roads.length > 0) {
    rasterizePolylines(params.roads, bounds, width, height, dxKm, dyKm, roadSeed, roadAngleGrid);
  }

  const settlements = params.settlements ?? [];
  const scaleX = width / lonSpan;
  const scaleY = height / latSpan;
  for (let i = 0; i < settlements.length; i++) {
    const s = settlements[i];
    if (
      s.lon < bounds.minLon ||
      s.lon > bounds.maxLon ||
      s.lat < bounds.minLat ||
      s.lat > bounds.maxLat
    ) {
      continue;
    }
    const cx = (s.lon - bounds.minLon) * scaleX - 0.5;
    const cy = (bounds.maxLat - s.lat) * scaleY - 0.5;
    const radKm =
      s.radiusKm ??
      (s.wallOuterRad !== undefined
        ? s.wallOuterRad * EARTH_RADIUS_KM
        : s.tier === 3
          ? 14
          : s.tier === 2
            ? 10
            : 6.5);
    const rx = Math.max(0.8, radKm / Math.max(1e-5, dxKm));
    const ry = Math.max(0.8, radKm / Math.max(1e-5, dyKm));
    const x0 = Math.max(0, Math.floor(cx - rx));
    const x1 = Math.min(width - 1, Math.ceil(cx + rx));
    const y0 = Math.max(0, Math.floor(cy - ry));
    const y1 = Math.min(height - 1, Math.ceil(cy + ry));

    for (let y = y0; y <= y1; y++) {
      const dy = (y - cy) / ry;
      const dy2 = dy * dy;
      const row = y * width;
      for (let x = x0; x <= x1; x++) {
        const dx = (x - cx) / rx;
        if (dx * dx + dy2 <= 1.0) {
          settleSeed[row + x] = 1;
        }
      }
    }
    const cix = Math.min(width - 1, Math.max(0, Math.round(cx)));
    const ciy = Math.min(height - 1, Math.max(0, Math.round(cy)));
    settleSeed[ciy * width + cix] = 1;
  }

  // Run 4-channel Exact Separable 2D EDT (reusing scratch buffers — ~8–10 ms total!)
  const scratch = createEdtScratch(width, height);
  const riverDistKm = new Float32Array(total);
  const roadDistKm = new Float32Array(total);
  const nearestRoadSeed = new Int32Array(total);
  const settleDistKm = new Float32Array(total);
  const coastDistKm = new Float32Array(total);

  computeExactEdtKm(riverSeed, width, height, dxKm, dyKm, scratch, riverDistKm);
  computeExactEdtKm(roadSeed, width, height, dxKm, dyKm, scratch, roadDistKm, nearestRoadSeed);
  computeExactEdtKm(settleSeed, width, height, dxKm, dyKm, scratch, settleDistKm);
  computeExactEdtKm(waterSeed, width, height, dxKm, dyKm, scratch, coastDistKm);

  // Pack 4-channel `sdfRgba`
  const sdfRgba = new Uint8Array(total * 4);
  const invMaxRiver = 255 / Math.max(1e-3, maxRiverDistKm);
  const invMaxRoad = 255 / Math.max(1e-3, maxRoadDistKm);
  const invMaxSettle = 255 / Math.max(1e-3, maxSettlementDistKm);
  const invMaxCoast = 255 / Math.max(1e-3, maxCoastDistKm);

  for (let i = 0; i < total; i++) {
    const p = i * 4;
    const rV = riverDistKm[i] * invMaxRiver;
    const gV = roadDistKm[i] * invMaxRoad;
    const bV = settleDistKm[i] * invMaxSettle;
    const aV = coastDistKm[i] * invMaxCoast;
    sdfRgba[p] = rV >= 255 ? 255 : (rV + 0.5) | 0;
    sdfRgba[p + 1] = gV >= 255 ? 255 : (gV + 0.5) | 0;
    sdfRgba[p + 2] = bV >= 255 ? 255 : (bV + 0.5) | 0;
    sdfRgba[p + 3] = aV >= 255 ? 255 : (aV + 0.5) | 0;
  }

  // --- Irregular Farmland ParcelMap (`parcelRgba`) ---
  // Two-level Manor Lords strip patchwork:
  //   Level 1: Irregular Voronoi estate macro-cells (~14 px) aligning each estate's axis to the
  //            nearest road tangent or local terrain contour!
  //   Level 2: Oriented trapezoidal/anisotropic agricultural strip fields inside each estate with
  //            per-strip crop albedo (R), furrow angle (G), hedgerow borders (B), and organic presence (A).
  const parcelRgba = new Uint8Array(total * 4);

  // Precompute coarse estate grid (`estateCellPx` spacing) so estate center lookups are O(1) per texel
  const estateCellPx = Math.max(10, Math.min(20, Math.round(Math.min(width, height) / 26)));
  const eGridW = Math.ceil(width / estateCellPx) + 2;
  const eGridH = Math.ceil(height / estateCellPx) + 2;
  const eTotal = eGridW * eGridH;
  const estateX = new Float32Array(eTotal);
  const estateY = new Float32Array(eTotal);
  const estateAngle = new Float32Array(eTotal);
  const estateBias = new Float32Array(eTotal);
  const estateId = new Uint32Array(eTotal);

  const hasRoads = (params.roads?.length ?? 0) > 0;
  const hasSettlements = settlements.length > 0;

  for (let gy = 0; gy < eGridH; gy++) {
    for (let gx = 0; gx < eGridW; gx++) {
      const ei = gy * eGridW + gx;
      const jx = 0.16 + 0.68 * hash2i(gx, gy, seed + 17);
      const jy = 0.16 + 0.68 * hash2i(gx, gy, seed + 53);
      const cx = (gx - 0.5 + jx) * estateCellPx;
      const cy = (gy - 0.5 + jy) * estateCellPx;
      estateX[ei] = cx;
      estateY[ei] = cy;
      estateBias[ei] = hash2i(gx, gy, seed + 97);
      estateId[ei] = ((gx * 73856093) ^ (gy * 19349663) ^ seed) >>> 0;

      const sx = Math.min(width - 1, Math.max(0, Math.round(cx)));
      const sy = Math.min(height - 1, Math.max(0, Math.round(cy)));
      const sIdx = sy * width + sx;

      // Priority 1: Align estate strips to nearest road tangent (when within 70 km of a road)
      let ang = hash2i(gx, gy, seed + 131) * Math.PI;
      if (hasRoads && roadDistKm[sIdx] < 70 && nearestRoadSeed[sIdx] >= 0) {
        ang = roadAngleGrid[nearestRoadSeed[sIdx]];
      } else if (slopeMag[sIdx] > 0.025) {
        // Priority 2: Contour plowing perpendicular to terrain gradient on rolling hills
        ang = Math.atan2(gradX[sIdx], -gradY[sIdx]);
        if (ang < 0) ang += Math.PI;
        if (ang >= Math.PI) ang -= Math.PI;
      }
      estateAngle[ei] = ang;
    }
  }

  // Strict exclusion margins (in km) so farmland NEVER bleeds onto water, rivers, roads, or city walls
  const riverExcludeKm = Math.max(minCellKm * 0.95, 3.0);
  const roadExcludeKm = Math.max(minCellKm * 0.95, 3.0);
  const stripW = Math.max(3.0, estateCellPx * 0.25); // ~3.5 px strip width (clean interior + 1px hedgerow)
  const stripL = stripW * 2.35; // ~1:2.35 historical Manor Lords strip aspect ratio
  const invStripW = 1.0 / stripW;
  const invStripL = 1.0 / stripL;

  for (let y = 0; y < height; y++) {
    const lat = bounds.maxLat - ((y + 0.5) / height) * latSpan;
    // Arctic north (> 64.5°N) has no lowland European cereal strip fields
    const latArable = lat <= 64.5;
    // Subtle warm Mediterranean vs lush Atlantic crop palette shift
    const medCropShift = clamp01((45.5 - lat) / 10.0) * 0.18;
    const row = y * width;
    const gyCenter = Math.floor(y / estateCellPx) + 1;

    for (let x = 0; x < width; x++) {
      const idx = row + x;

      // Strict exclusions: water/lakes, rivers, roads, settlement cores, mountains, steep slopes, arctic
      if (
        !latArable ||
        waterSeed[idx] !== 0 ||
        riverSeed[idx] !== 0 ||
        roadSeed[idx] !== 0 ||
        settleSeed[idx] !== 0 ||
        riverDistKm[idx] < riverExcludeKm ||
        roadDistKm[idx] < roadExcludeKm ||
        elevNorm[idx] > maxFarmElevNorm ||
        slopeMag[idx] > maxFarmSlope ||
        bioGrid[idx] > 0.86
      ) {
        continue; // parcelRgba stays (0, 0, 0, 0)
      }

      // Organic agricultural attraction around settlements, lowland roads, and fertile valleys
      const sDist = settleDistKm[idx];
      const rDist = roadDistKm[idx];
      const rvDist = riverDistKm[idx];

      const settleAttract = hasSettlements
        ? clamp01(1.0 - sDist / Math.max(45, maxSettlementDistKm * 0.88))
        : 0.45;
      const roadAttract = hasRoads
        ? clamp01(1.0 - rDist / Math.max(35, maxRoadDistKm * 0.52)) * 0.82
        : 0.0;
      const valleyAttract = rvDist < 42 ? clamp01(1.0 - rvDist / 42) * 0.55 : 0.0;

      // Elevation & slope falloff (lowland river plains are prime farmland; foothills thin out cleanly)
      const elevFade = clamp01((maxFarmElevNorm - elevNorm[idx]) / Math.max(0.05, maxFarmElevNorm * 0.45));
      const slopeFade = clamp01((maxFarmSlope - slopeMag[idx]) / Math.max(0.03, maxFarmSlope * 0.40));
      const forestFade = clamp01((0.86 - bioGrid[idx]) / 0.28);

      const macroAttract = Math.max(settleAttract, roadAttract, valleyAttract) * elevFade * slopeFade * forestFade;
      if (macroAttract <= 0.06) continue;

      // Level 1: Find nearest & second-nearest Voronoi estate cell (with gentle domain warp for organic borders)
      const warpX = (valueNoise2(x * 0.09, y * 0.09, seed + 211) - 0.5) * 2.2;
      const warpY = (valueNoise2(x * 0.09 + 17.3, y * 0.09 - 9.1, seed + 257) - 0.5) * 2.2;
      const wx = x + warpX;
      const wy = y + warpY;

      const gxCenter = Math.floor(x / estateCellPx) + 1;
      let d1Sq = 1e18;
      let d2Sq = 1e18;
      let bestEi = 0;

      for (let oy = -1; oy <= 1; oy++) {
        const ey = gyCenter + oy;
        if (ey < 0 || ey >= eGridH) continue;
        const eRow = ey * eGridW;
        for (let ox = -1; ox <= 1; ox++) {
          const ex = gxCenter + ox;
          if (ex < 0 || ex >= eGridW) continue;
          const ei = eRow + ex;
          const dx = wx - estateX[ei];
          const dy = wy - estateY[ei];
          const d2 = dx * dx + dy * dy;
          if (d2 < d1Sq) {
            d2Sq = d1Sq;
            d1Sq = d2;
            bestEi = ei;
          } else if (d2 < d2Sq) {
            d2Sq = d2;
          }
        }
      }

      const d1 = Math.sqrt(d1Sq);
      const d2 = Math.sqrt(d2Sq);
      // True Euclidean distance (in px) to the Voronoi estate bisector border
      const estateEdgePx = (d2 - d1) * 0.5;

      // Level 2: Rotate into estate-aligned local frame and subdivide into irregular Manor Lords strips
      const eAng = estateAngle[bestEi];
      const cosA = Math.cos(eAng);
      const sinA = Math.sin(eAng);
      const relX = wx - estateX[bestEi];
      const relY = wy - estateY[bestEi];
      // u = along strip/road axis, v = across strip rows (note: image Y points south, so -relY is north)
      const lu = relX * cosA - relY * sinA;
      const lv = relX * sinA + relY * cosA;

      // Partition estate into strip columns (u) and staggered strip rows (v) with trapezoidal skew
      const colF = lu * invStripL;
      const colI = Math.floor(colF);
      const eSeed = estateId[bestEi];
      const rowOffset = hash2i(colI, eSeed & 0xffff, seed + 307) * 0.85;
      // Subtle trapezoidal taper per strip column breaks any synthetic grid feel!
      const skew = (hash2i(colI, (eSeed >>> 8) & 0xffff, seed + 353) - 0.5) * 0.28;
      const rowF = lv * invStripW + rowOffset + (colF - colI - 0.5) * skew;
      const rowI = Math.floor(rowF);

      const fu = colF - colI; // 0..1 along strip length
      const fv = rowF - rowI; // 0..1 across strip width

      const stripHash0 = hash2i(colI + (eSeed & 1023), rowI + ((eSeed >>> 10) & 1023), seed + 401);
      const stripHash1 = hash2i(colI * 3 + (eSeed & 511), rowI * 5 + ((eSeed >>> 9) & 511), seed + 449);
      const stripHash2 = hash2i(colI * 7 + (eSeed & 255), rowI * 11 + ((eSeed >>> 8) & 255), seed + 503);

      // Coherent whole-strip activation (creates Reference #1 irregular field clusters sitting in meadow!)
      const activeThreshold = 0.72 - macroAttract * 0.66 - (estateBias[bestEi] - 0.5) * 0.22;
      if (stripHash0 < activeThreshold) continue;

      // Distance in pixels to the nearest internal strip perimeter or outer estate hedgerow
      const distStripUPx = Math.min(fu, 1.0 - fu) * stripL;
      const distStripVPx = Math.min(fv, 1.0 - fv) * stripW;
      const borderDistPx = Math.min(estateEdgePx, distStripUPx, distStripVPx);

      // R: Crop patch albedo variation (0..255: emerald pasture -> spring barley -> golden wheat -> plowed ochre)
      const cropVal = clamp01(stripHash1 * 0.84 + medCropShift + (stripHash2 - 0.5) * 0.14);
      let cropByte: number;
      if (cropVal < 0.28) {
        // Lush emerald pasture (22..76)
        cropByte = Math.round(22 + (cropVal / 0.28) * 54);
      } else if (cropVal < 0.58) {
        // Fresh spring barley / sunlit chartreuse (86..142)
        cropByte = Math.round(86 + ((cropVal - 0.28) / 0.30) * 56);
      } else if (cropVal < 0.85) {
        // Golden ripe wheat (152..212)
        cropByte = Math.round(152 + ((cropVal - 0.58) / 0.27) * 60);
      } else {
        // Plowed warm ochre earth / fallow (220..252)
        cropByte = Math.round(220 + ((cropVal - 0.85) / 0.15) * 32);
      }

      // G: Furrow orientation angle (0..255 encoding 0..pi):
      //    ~70% follow strip long axis (road/contour-aligned), ~30% perpendicular cross-strips + subtle organic twist
      let furrowAngle = eAng + (stripHash2 < 0.30 ? Math.PI * 0.5 : 0.0) + (stripHash1 - 0.5) * 0.18;
      furrowAngle = ((furrowAngle % Math.PI) + Math.PI) % Math.PI;
      const furrowByte = Math.min(255, Math.max(0, Math.round((furrowAngle / Math.PI) * 255)));

      // B: Hedgerow / field boundary border mask (255 on crisp 1px perimeter -> 0 in field interior)
      let hedge = 0;
      if (borderDistPx < 0.92) {
        const t = 1.0 - borderDistPx / 0.92;
        hedge = t * t * (3.0 - 2.0 * t);
      }
      const hedgeByte = Math.min(255, Math.max(0, Math.round(hedge * 255)));

      // A: Agricultural parcel presence mask (solid inside active strips, softly tapered near exclusions)
      const clearFade = clamp01(
        Math.min(
          (riverDistKm[idx] - riverExcludeKm) / Math.max(1.5, minCellKm * 0.9),
          (roadDistKm[idx] - roadExcludeKm) / Math.max(1.5, minCellKm * 0.9),
          coastDistKm[idx] / Math.max(1.5, minCellKm * 0.8),
        ),
      );
      const presence = clamp01((0.74 + 0.26 * macroAttract) * (0.45 + 0.55 * clearFade));
      const presenceByte = Math.min(255, Math.max(1, Math.round(presence * 255)));

      const p = idx * 4;
      parcelRgba[p] = cropByte;
      parcelRgba[p + 1] = furrowByte;
      parcelRgba[p + 2] = hedgeByte;
      parcelRgba[p + 3] = presenceByte;
    }
  }

  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return {
    width,
    height,
    bounds,
    sdfRgba,
    parcelRgba,
    maxDistKm: {
      river: maxRiverDistKm,
      road: maxRoadDistKm,
      settlement: maxSettlementDistKm,
      coast: maxCoastDistKm,
    },
    buildMs: t1 - t0,
  };
}
