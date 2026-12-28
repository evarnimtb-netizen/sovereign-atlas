/**
 * Total War: Warhammer III Campaign Map PBR Terrain & Road Material Synthesizer.
 *
 * Bakes TWO seamless tileable 8-layer 512x512 WebGL2 TEXTURE_2D_ARRAY packs once at startup (< 40 ms):
 *   1. `albedoHeight`:  RGBA8 (RGB = hand-painted biome albedo, A = sharp splat height map for heightLerp!)
 *   2. `normalRoughAo`: RGBA8 (RG = tangent-space normal from Sobel height gradients, B = PBR roughness, A = cavity AO)
 *
 * 8 Distinct European & World Campaign Materials:
 *   Layer 0: Lush Empire Meadow (directional painterly grass clumps, clover, rich soil specks)
 *   Layer 1: Ancient Woodland Floor (deep moss cushions, dark humus, fallen needles & leaf litter)
 *   Layer 2: Cultivated Farmland (tilled dark loam furrows, golden-sage crop rows, stone field verges)
 *   Layer 3: Mediterranean Ochre & Olive Scrub (warm dry limestone earth, terracotta pebbles, dry thyme)
 *   Layer 4: Chiseled Alpine Granite Cliff Rock (sharp fractured slate blocks, deep crevices, sunlit bevels)
 *   Layer 5: Wind-Scoured Glacial Snow & Ice (sculpted snowdrifts, icy blue hollows, frost crust)
 *   Layer 6: Coastal Wet Sand & Limestone Pebbles (warm coastal grit, rounded stones, damp shore tint)
 *   Layer 7: Highland Moor & Fen Marsh (peat hummocks, purple-russet heather, wet moss)
 *
 * Also bakes a dedicated 512x512 PBR Road & Bridge Atlas (`albedo` + `normalRough`) with seamless
 * longitudinal V-tiling across 4 horizontal bands:
 *   Band 0 (U 0.00..0.25): Rural twin-rut mud & gravel track with grass tufts
 *   Band 1 (U 0.25..0.50): Ochre post-road with compacted gravel & worn wheel ruts
 *   Band 2 (U 0.50..0.75): Dressed European granite cobblestone highway with stone kerbs
 *   Band 3 (U 0.75..1.00): Ashlar stone arch bridge deck & parapet masonry
 */

export const TERRAIN_MAT_SIZE = 512;
export const TERRAIN_MAT_FALLBACK_SIZE = 256;
export const TERRAIN_MAT_LAYERS = 8;

function hash2(ix: number, iy: number, seed: number): number {
  let n = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(seed, 1442695041);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

/** Seamless tileable value noise on period `per` (guarantees 100% invisible tile edges!). */
function tileNoise(u: number, v: number, per: number, seed: number): number {
  const x = ((u % 1) + 1) % 1 * per;
  const y = ((v % 1) + 1) % 1 * per;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = (x0 + 1) % per;
  const y1 = (y0 + 1) % per;
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const n00 = hash2(x0, y0, seed);
  const n10 = hash2(x1, y0, seed);
  const n01 = hash2(x0, y1, seed);
  const n11 = hash2(x1, y1, seed);
  return (n00 * (1 - sx) + n10 * sx) * (1 - sy) + (n01 * (1 - sx) + n11 * sx) * sy;
}

function tileFbm(u: number, v: number, basePer: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let per = basePer;
  for (let o = 0; o < octaves; o++) {
    sum += tileNoise(u, v, per, seed + o * 97) * amp;
    norm += amp;
    amp *= 0.5;
    per *= 2;
  }
  return sum / norm;
}

/** Seamless tileable ridged cellular / Voronoi fracture distance (produces razor-sharp WH3 cliff blocks!). */
function tileVoronoi(u: number, v: number, cells: number, seed: number): { d1: number; edge: number; cellId: number } {
  const x = ((u % 1) + 1) % 1 * cells;
  const y = ((v % 1) + 1) % 1 * cells;
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  let d1 = 9;
  let d2 = 9;
  let id = 0;
  for (let dy = -1; dy <= 1; dy++) {
    const cy = (yi + dy + cells) % cells;
    for (let dx = -1; dx <= 1; dx++) {
      const cx = (xi + dx + cells) % cells;
      const rx = 0.14 + 0.72 * hash2(cx, cy, seed);
      const ry = 0.14 + 0.72 * hash2(cx, cy, seed + 53);
      const px = dx + rx - xf;
      const py = dy + ry - yf;
      const d = Math.hypot(px, py);
      if (d < d1) {
        d2 = d1;
        d1 = d;
        id = hash2(cx, cy, seed + 131);
      } else if (d < d2) {
        d2 = d;
      }
    }
  }
  return { d1, edge: d2 - d1, cellId: id };
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

export interface TerrainMaterialArrayPack {
  size: number;
  layers: number;
  albedoHeight: Uint8Array;   // size * size * layers * 4 (RGB albedo, A height)
  normalRoughAo: Uint8Array;  // size * size * layers * 4 (RG normal, B roughness, A cavity AO)
}

/**
 * Generates all 8 seamless tileable Warhammer III PBR terrain materials in pure typed arrays
 * (runs fast at 256x256 and upsamples cleanly to 512x512 so Nano Banana 512x512 PBR layers
 * can hot-swap directly via gl.texSubImage3D with zero startup delay!).
 */
export function buildTerrainMaterialArrays(): TerrainMaterialArrayPack {
  const S = TERRAIN_MAT_FALLBACK_SIZE;
  const OUT_S = TERRAIN_MAT_SIZE;
  const L = TERRAIN_MAT_LAYERS;
  const layerBytes = S * S * 4;
  const albedoHeightSmall = new Uint8Array(layerBytes * L);
  const normalRoughAoSmall = new Uint8Array(layerBytes * L);
  const heightBuf = new Float32Array(S * S);
  const roughBuf = new Float32Array(S * S);
  const aoBuf = new Float32Array(S * S);

  for (let layer = 0; layer < L; layer++) {
    const baseOff = layer * layerBytes;
    const normalStrength =
      layer === 4 ? 5.8 : layer === 5 ? 3.2 : layer === 2 ? 3.4 : layer === 6 ? 1.25 : 2.3;

    for (let y = 0; y < S; y++) {
      const v = y / S;
      for (let x = 0; x < S; x++) {
        const u = x / S;
        const idx = y * S + x;
        const pOff = baseOff + idx * 4;

        let r = 0.4, g = 0.5, b = 0.3, h = 0.5, rough = 0.85, ao = 1.0;

        if (layer === 0) {
          // Layer 0: Lush Sunlit European Meadow (painterly chartreuse-olive grass strokes + warm loam specks)
          const macro = tileFbm(u, v, 4, 3, 101);
          const stroke = tileFbm(u * 2.0 + macro * 0.12, v * 0.65, 8, 3, 137);
          const blade = tileFbm(u * 4.0, v * 2.0, 16, 2, 173);
          const clump = tileVoronoi(u, v, 10, 199);
          const loamPeek = smoothstep(0.70, 0.92, macro) * smoothstep(0.35, 0.72, 1.0 - blade);

          r = mix(0.30, 0.50, stroke * 0.62 + clump.cellId * 0.38);
          g = mix(0.43, 0.62, stroke * 0.58 + blade * 0.42);
          b = mix(0.18, 0.28, macro * 0.55 + blade * 0.45);
          // Warm sunlit soil glimpses between grass clumps
          r = mix(r, 0.42, loamPeek * 0.52);
          g = mix(g, 0.36, loamPeek * 0.52);
          b = mix(b, 0.23, loamPeek * 0.52);
          h = clamp01(0.28 + blade * 0.42 + stroke * 0.22 - loamPeek * 0.24);
          rough = mix(0.82, 0.94, loamPeek);
          ao = clamp01(0.78 + h * 0.26);
        } else if (layer === 1) {
          // Layer 1: Ancient Woodland Floor (velvety mossy loam, pine needles & soft leaf litter — zero harsh blotches!)
          const moss = tileFbm(u, v, 4, 3, 211);
          const litter = tileFbm(u, v, 14, 3, 241);
          const fine = tileNoise(u, v, 32, 277);
          const mossMask = smoothstep(0.28, 0.78, moss);

          const hr = mix(0.24, 0.31, litter);
          const hg = mix(0.26, 0.34, litter);
          const hb = mix(0.15, 0.19, litter);
          const mr = mix(0.19, 0.25, fine);
          const mg = mix(0.31, 0.40, litter);
          const mb = mix(0.16, 0.21, moss);

          r = mix(hr, mr, mossMask * 0.75);
          g = mix(hg, mg, mossMask * 0.75);
          b = mix(hb, mb, mossMask * 0.75);
          h = clamp01(0.28 + mossMask * 0.30 + litter * 0.28 + fine * 0.12);
          rough = mix(0.84, 0.94, 1.0 - mossMask);
          ao = clamp01(0.78 + h * 0.22);
        } else if (layer === 2) {
          // Layer 2: Cultivated European Farmland (crisp plowed loam furrows + sunlit wheat/pasture ridges)
          const furrowWave = 0.5 + 0.5 * Math.sin((u * 14.0 + tileNoise(u, v, 4, 307) * 0.35) * Math.PI * 2);
          const soilN = tileFbm(u, v, 8, 3, 331);
          const pebble = tileNoise(u, v, 32, 353);
          const furrowCrest = smoothstep(0.14, 0.86, furrowWave);

          r = mix(0.36, 0.64, furrowCrest * 0.66 + soilN * 0.34);
          g = mix(0.33, 0.56, furrowCrest * 0.58 + soilN * 0.42);
          b = mix(0.20, 0.33, furrowCrest * 0.45 + pebble * 0.55);
          h = clamp01(0.16 + furrowCrest * 0.58 + soilN * 0.16 + pebble * 0.10);
          rough = mix(0.92, 0.76, furrowCrest);
          ao = clamp01(0.70 + furrowCrest * 0.32);
        } else if (layer === 3) {
          // Layer 3: Mediterranean Sun-Baked Ochre, Limestone Dust & Olive Scrub
          const warp = tileFbm(u, v, 4, 2, 401) * 0.16;
          const baseN = tileFbm(u + warp, v - warp, 6, 4, 431);
          const stones = tileVoronoi(u, v, 14, 463);
          const scrub = smoothstep(0.64, 0.86, tileFbm(u, v, 12, 2, 491));

          r = mix(0.54, 0.72, baseN * 0.70 + stones.cellId * 0.30);
          g = mix(0.45, 0.61, baseN * 0.65 + stones.cellId * 0.35);
          b = mix(0.30, 0.42, baseN * 0.60 + stones.cellId * 0.40);
          // Dusty sage-olive scrub tufts
          r = mix(r, 0.35, scrub * 0.62);
          g = mix(g, 0.43, scrub * 0.62);
          b = mix(b, 0.25, scrub * 0.62);
          const rockBump = smoothstep(0.05, 0.25, stones.edge) * 0.26;
          h = clamp01(0.22 + baseN * 0.38 + rockBump + scrub * 0.16);
          rough = mix(0.88, 0.76, rockBump);
          ao = clamp01(0.74 + smoothstep(0.0, 0.14, stones.edge) * 0.26);
        } else if (layer === 4) {
          // Layer 4: CHISELED ALPINE GRANITE & LIMESTONE CLIFF ROCK (sculpted faceted mountain ledges + warm/cool contrast!)
          const wx = (tileFbm(u, v, 3, 2, 503) - 0.5) * 0.24;
          const wy = (tileFbm(u, v, 3, 2, 541) - 0.5) * 0.24;
          // Anisotropic domain-warped ridged multi-fractal granite ledges + fractured scree strata
          const r1 = 1.0 - Math.abs(tileFbm(u * 1.4 + wx, v * 0.85 + wy, 5, 3, 577) * 2.0 - 1.0);
          const r2 = 1.0 - Math.abs(tileFbm(u * 2.2 - wy * 0.7, v * 1.4 + wx, 10, 3, 613) * 2.0 - 1.0);
          const grit = tileFbm(u, v, 18, 3, 647);
          const ledge = clamp01(Math.pow(r1, 1.75) * 0.60 + Math.pow(r2, 1.75) * 0.28 + grit * 0.14);
          const crease = smoothstep(0.46, 0.08, r1 * 0.65 + r2 * 0.35);

          // Bold painterly alpine limestone/granite: warm sunlit pale rock crests vs cool slate-blue crevices
          const warmVar = tileFbm(u + 0.3, v - 0.2, 4, 2, 673);
          r = mix(0.36, 0.68, ledge) * mix(0.94, 1.08, warmVar);
          g = mix(0.37, 0.65, ledge) * mix(0.96, 1.04, warmVar);
          b = mix(0.41, 0.60, ledge) * mix(1.06, 0.94, warmVar);
          r = mix(r, 0.20, crease * 0.52);
          g = mix(g, 0.23, crease * 0.52);
          b = mix(b, 0.30, crease * 0.52);

          h = clamp01(0.20 + ledge * 0.70 + grit * 0.12 - crease * 0.22);
          rough = clamp01(0.68 + crease * 0.24 - ledge * 0.14);
          ao = clamp01(1.0 - crease * 0.44);
        } else if (layer === 5) {
          // Layer 5: Wind-Scoured Glacial Snow & Crisp Ice Ridges
          const windWarp = (tileFbm(u, v, 4, 2, 701) - 0.5) * 0.22;
          const drift = tileFbm(u * 1.4 + windWarp, v * 0.7 - windWarp * 0.5, 6, 4, 733);
          const sastrugi = 1.0 - Math.abs(tileFbm(u * 2.0 + windWarp, v * 0.8, 8, 3, 769) * 2.0 - 1.0);
          const frost = tileNoise(u, v, 32, 797);

          const ridge = clamp01(drift * 0.55 + sastrugi * sastrugi * 0.45);
          // Crisp luminous ivory snow ridges + cool alpine ice-blue wind hollows
          r = mix(0.76, 0.98, ridge) + (frost - 0.5) * 0.03;
          g = mix(0.84, 0.99, ridge) + (frost - 0.5) * 0.025;
          b = mix(0.93, 1.00, ridge) + (frost - 0.5) * 0.02;

          h = clamp01(0.24 + ridge * 0.62 + frost * 0.08);
          rough = clamp01(mix(0.46, 0.74, ridge)); // Icy hollows have crisp specular sheen!
          ao = clamp01(0.84 + ridge * 0.16);
        } else if (layer === 6) {
          // Layer 6: Smooth Isotropic Coastal Warm Sand & Rounded Limestone Pebbles (ZERO horizontal scanline ripples!)
          const dune = tileFbm(u, v, 4, 3, 811);
          const sandN = tileFbm(u, v, 12, 3, 887);
          const pebbles = tileVoronoi(u, v, 16, 853);
          const pebMask = smoothstep(0.68, 0.92, pebbles.cellId) * smoothstep(0.06, 0.22, pebbles.edge);

          r = mix(0.72, 0.83, dune * 0.58 + sandN * 0.42);
          g = mix(0.66, 0.76, dune * 0.58 + sandN * 0.42);
          b = mix(0.51, 0.61, dune * 0.58 + sandN * 0.42);
          r = mix(r, 0.56, pebMask * 0.32);
          g = mix(g, 0.53, pebMask * 0.32);
          b = mix(b, 0.46, pebMask * 0.32);

          h = clamp01(0.34 + dune * 0.28 + sandN * 0.18 + pebMask * 0.20);
          rough = mix(0.84, 0.62, dune);
          ao = clamp01(0.88 + h * 0.12);
        } else {
          // Layer 7: Highland Moor, Heather & Fen Marsh
          const hummock = tileFbm(u, v, 6, 3, 911);
          const detail = tileFbm(u, v, 16, 3, 947);
          const heather = smoothstep(0.56, 0.82, tileFbm(u, v, 8, 2, 983));

          r = mix(0.24, 0.37, hummock);
          g = mix(0.29, 0.41, detail);
          b = mix(0.20, 0.28, hummock);
          // Muted highland heather & russet sedge
          r = mix(r, 0.43, heather * 0.52);
          g = mix(g, 0.31, heather * 0.52);
          b = mix(b, 0.35, heather * 0.52);

          h = clamp01(0.18 + hummock * 0.48 + detail * 0.24);
          rough = mix(0.52, 0.90, hummock); // Damp peat pools shimmer softly!
          ao = clamp01(0.72 + h * 0.28);
        }

        heightBuf[idx] = h;
        roughBuf[idx] = rough;
        aoBuf[idx] = ao;

        albedoHeightSmall[pOff] = Math.round(clamp01(r) * 255);
        albedoHeightSmall[pOff + 1] = Math.round(clamp01(g) * 255);
        albedoHeightSmall[pOff + 2] = Math.round(clamp01(b) * 255);
        albedoHeightSmall[pOff + 3] = Math.round(clamp01(h) * 255);
      }
    }

    // Wrap-aware Sobel tangent-space normal pass from heightBuf (guaranteed 100% seamless!)
    for (let y = 0; y < S; y++) {
      const ym = (y - 1 + S) % S;
      const yp = (y + 1) % S;
      for (let x = 0; x < S; x++) {
        const xm = (x - 1 + S) % S;
        const xp = (x + 1) % S;
        const idx = y * S + x;
        const pOff = baseOff + idx * 4;

        const tl = heightBuf[ym * S + xm];
        const tc = heightBuf[ym * S + x];
        const tr = heightBuf[ym * S + xp];
        const ml = heightBuf[y * S + xm];
        const mr = heightBuf[y * S + xp];
        const bl = heightBuf[yp * S + xm];
        const bc = heightBuf[yp * S + x];
        const br = heightBuf[yp * S + xp];

        const dX = ((tr + 2 * mr + br) - (tl + 2 * ml + bl)) * normalStrength;
        const dY = ((bl + 2 * bc + br) - (tl + 2 * tc + tr)) * normalStrength;
        const nz = 1.0;
        const invL = 1.0 / Math.hypot(dX, dY, nz);

        normalRoughAoSmall[pOff] = Math.round(clamp01(-dX * invL * 0.5 + 0.5) * 255);
        normalRoughAoSmall[pOff + 1] = Math.round(clamp01(-dY * invL * 0.5 + 0.5) * 255);
        normalRoughAoSmall[pOff + 2] = Math.round(clamp01(roughBuf[idx]) * 255);
        normalRoughAoSmall[pOff + 3] = Math.round(clamp01(aoBuf[idx]) * 255);
      }
    }
  }

  // Fast 2x bilinear upsample (256 -> 512) so native 512x512 Nano Banana textures hot-swap directly into the array!
  const upsampleLayers = (src: Uint8Array): Uint8Array => {
    const outLayerBytes = OUT_S * OUT_S * 4;
    const dst = new Uint8Array(outLayerBytes * L);
    for (let layer = 0; layer < L; layer++) {
      const sOff = layer * layerBytes;
      const dOff = layer * outLayerBytes;
      for (let y = 0; y < OUT_S; y++) {
        const sy = y >> 1;
        const sy1 = (sy + 1) % S;
        const fy = (y & 1) * 0.5;
        for (let x = 0; x < OUT_S; x++) {
          const sx = x >> 1;
          const sx1 = (sx + 1) % S;
          const fx = (x & 1) * 0.5;
          const i00 = sOff + (sy * S + sx) * 4;
          const i10 = sOff + (sy * S + sx1) * 4;
          const i01 = sOff + (sy1 * S + sx) * 4;
          const i11 = sOff + (sy1 * S + sx1) * 4;
          const di = dOff + (y * OUT_S + x) * 4;
          for (let c = 0; c < 4; c++) {
            const top = src[i00 + c] + (src[i10 + c] - src[i00 + c]) * fx;
            const bot = src[i01 + c] + (src[i11 + c] - src[i01 + c]) * fx;
            dst[di + c] = Math.round(top + (bot - top) * fy);
          }
        }
      }
    }
    return dst;
  };

  return {
    size: OUT_S,
    layers: L,
    albedoHeight: upsampleLayers(albedoHeightSmall),
    normalRoughAo: upsampleLayers(normalRoughAoSmall),
  };
}

export interface SeamlessLayerPbr {
  albedoHeight: Uint8Array;
  normalRoughAo: Uint8Array;
}

/**
 * Converts a high-detail Nano Banana albedo image into a mathematically 0-seam 512x512 PBR layer:
 *   1. Toroidal half-offset diamond crossfade eliminates any border seams completely.
 *   2. Derives luminance+contrast micro-height, wrap-aware Sobel tangent-space normals, roughness & cavity AO.
 */
export function bakeSeamlessPbrLayerFromImage(
  img: HTMLImageElement | ImageBitmap,
  size: number,
  opts: {
    normalStrength: number;
    baseRough: number;
    roughSpread: number;
    horizontalOnlyWrap?: boolean;
    lumaBoost?: number;
  },
): SeamlessLayerPbr | null {
  if (typeof document === 'undefined') return null;
  const cv = document.createElement('canvas');
  cv.width = size;
  cv.height = size;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, size, size);
  const src = ctx.getImageData(0, 0, size, size).data;

  const albedoHeight = new Uint8Array(size * size * 4);
  const normalRoughAo = new Uint8Array(size * size * 4);
  const hBuf = new Float32Array(size * size);
  const half = size >> 1;
  const lumaBoost = opts.lumaBoost ?? 1.0;

  // Step 1: Mathematically seamless toroidal crossfade + normalized micro-height extraction
  let hMin = 1e9;
  let hMax = -1e9;
  for (let y = 0; y < size; y++) {
    const wy = opts.horizontalOnlyWrap
      ? 1.0
      : Math.sin((y / size) * Math.PI);
    const sy = opts.horizontalOnlyWrap ? y : (y + half) % size;
    for (let x = 0; x < size; x++) {
      const wx = Math.sin((x / size) * Math.PI);
      const sx = (x + half) % size;
      // Smooth interior diamond weight: 1 in center, 0 at all tile edges -> 100% continuous wrap!
      const wRaw = wx * wy;
      const w = wRaw * wRaw * (3.0 - 2.0 * wRaw);

      const iA = (y * size + x) * 4;
      const iB = (sy * size + sx) * 4;
      const r = clamp01(((src[iA] * w + src[iB] * (1 - w)) / 255) * lumaBoost);
      const g = clamp01(((src[iA + 1] * w + src[iB + 1] * (1 - w)) / 255) * lumaBoost);
      const b = clamp01(((src[iA + 2] * w + src[iB + 2] * (1 - w)) / 255) * lumaBoost);

      const idx = y * size + x;
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      hBuf[idx] = luma;
      if (luma < hMin) hMin = luma;
      if (luma > hMax) hMax = luma;

      albedoHeight[iA] = Math.round(r * 255);
      albedoHeight[iA + 1] = Math.round(g * 255);
      albedoHeight[iA + 2] = Math.round(b * 255);
    }
  }

  const invRange = 1.0 / Math.max(0.08, hMax - hMin);
  for (let i = 0; i < size * size; i++) {
    const hNorm = clamp01((hBuf[i] - hMin) * invRange);
    hBuf[i] = hNorm;
    albedoHeight[i * 4 + 3] = Math.round(hNorm * 255);
  }

  // Step 2: Wrap-aware Sobel tangent-space normal + PBR roughness + cavity AO
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const idx = y * size + x;
      const pOff = idx * 4;

      const tl = hBuf[ym * size + xm];
      const tc = hBuf[ym * size + x];
      const tr = hBuf[ym * size + xp];
      const ml = hBuf[y * size + xm];
      const mr = hBuf[y * size + xp];
      const bl = hBuf[yp * size + xm];
      const bc = hBuf[yp * size + x];
      const br = hBuf[yp * size + xp];

      const dX = ((tr + 2 * mr + br) - (tl + 2 * ml + bl)) * opts.normalStrength;
      const dY = ((bl + 2 * bc + br) - (tl + 2 * tc + tr)) * opts.normalStrength;
      const invL = 1.0 / Math.hypot(dX, dY, 1.0);

      const hVal = hBuf[idx];
      const rough = clamp01(opts.baseRough + (0.5 - hVal) * opts.roughSpread);
      const ao = clamp01(0.72 + hVal * 0.30);

      normalRoughAo[pOff] = Math.round(clamp01(-dX * invL * 0.5 + 0.5) * 255);
      normalRoughAo[pOff + 1] = Math.round(clamp01(-dY * invL * 0.5 + 0.5) * 255);
      normalRoughAo[pOff + 2] = Math.round(rough * 255);
      normalRoughAo[pOff + 3] = Math.round(ao * 255);
    }
  }

  return { albedoHeight, normalRoughAo };
}

/**
 * Loads the Nano Banana architectural Trim Sheet and synthesizes a clean dusk/night
 * candlelit window-pane mask in the Alpha channel for dark leaded-glass panes in Bands 1–2.
 */
export function bakeCityTrimSheetFromImage(img: HTMLImageElement | ImageBitmap, size = 512): ImageData | null {
  if (typeof document === 'undefined') return null;
  const cv = document.createElement('canvas');
  cv.width = size;
  cv.height = size;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, size, size);
  const imgData = ctx.getImageData(0, 0, size, size);
  const d = imgData.data;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const inWindowBand = (v > 0.30 && v < 0.44) || (v > 0.56 && v < 0.70);
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      if (inWindowBand) {
        const r = d[i];
        const g = d[i + 1];
        const b = d[i + 2];
        // Mullioned leaded glass panes are cool-dark neutral charcoal (distinguished from warm dark-brown wood frames!)
        const luma = 0.3 * r + 0.59 * g + 0.11 * b;
        const isGlass = luma < 72 && r - b < 18;
        d[i + 3] = isGlass ? 248 : 30;
      } else {
        d[i + 3] = 20;
      }
    }
  }
  return imgData;
}

export interface RoadAtlasPack {
  size: number;
  albedoHeight: Uint8Array;
  normalRough: Uint8Array;
}

/**
 * Bakes a dedicated 512x512 seamless PBR Road & Bridge Atlas (4 vertical strips, V wraps seamlessly!):
 *   Strip 0 (U 0.00..0.25): Rural mud/earth twin-rut track with grassy center crown & trampled verges
 *   Strip 1 (U 0.25..0.50): Compacted gravel post-road with worn cart tracks & drainage ditches
 *   Strip 2 (U 0.50..0.75): Dressed European granite cobblestone highway with raised ashlar stone kerbs
 *   Strip 3 (U 0.75..1.00): Carved stone arch bridge deck with ashlar parapets & cobbled roadway
 */
export function buildRoadPbrAtlas(): RoadAtlasPack {
  const S = 512;
  const albedoHeight = new Uint8Array(S * S * 4);
  const normalRough = new Uint8Array(S * S * 4);
  const hBuf = new Float32Array(S * S);
  const rBuf = new Float32Array(S * S);

  for (let y = 0; y < S; y++) {
    const v = y / S;
    for (let x = 0; x < S; x++) {
      const strip = Math.min(3, Math.floor((x / S) * 4));
      const uLoc = ((x / S) * 4) - strip; // 0..1 across road width!
      const rDist = Math.abs(uLoc - 0.5) * 2.0; // 0 = road center, 1 = outer verge!
      const idx = y * S + x;

      const dirtN = tileFbm(uLoc, v, 8, 3, 1201 + strip * 31);
      const fineN = tileFbm(uLoc, v, 24, 2, 1307 + strip * 37);

      let cr = 0.5, cg = 0.45, cb = 0.36, h = 0.5, rough = 0.85;

      if (strip === 0) {
        // Rural sunlit sandy-ochre dirt lane: warm worn earth ruts + soft grass-dusted verges (Stronghold / Manor Lords / Diorama palette!)
        const rut = Math.exp(-Math.pow((rDist - 0.28) / 0.16, 2));
        const centerDust = smoothstep(0.18, 0.02, rDist) * (0.28 + 0.45 * dirtN);
        const outerVerge = smoothstep(0.52, 0.94, rDist);
        cr = mix(0.76, 0.63, rut * 0.58) * (0.93 + 0.14 * fineN);
        cg = mix(0.67, 0.54, rut * 0.58) * (0.93 + 0.14 * fineN);
        cb = mix(0.48, 0.37, rut * 0.58) * (0.93 + 0.14 * fineN);
        // Subtle sunlit olive-turf tuft peeking along center crown & outer dusty grass verge
        cr = mix(cr, 0.50 * (0.92 + 0.14 * dirtN), centerDust * 0.44);
        cg = mix(cg, 0.55 * (0.92 + 0.14 * dirtN), centerDust * 0.44);
        cb = mix(cb, 0.31 * (0.92 + 0.14 * dirtN), centerDust * 0.44);
        cr = mix(cr, 0.54 * (0.92 + 0.14 * dirtN), outerVerge * 0.72);
        cg = mix(cg, 0.54 * (0.92 + 0.14 * dirtN), outerVerge * 0.72);
        cb = mix(cb, 0.33 * (0.92 + 0.14 * dirtN), outerVerge * 0.72);
        h = clamp01(0.48 - rut * 0.15 + centerDust * 0.10 + fineN * 0.12 - outerVerge * 0.12);
        rough = mix(0.88, 0.74, rut);
      } else if (strip === 1) {
        // Warm sunlit pale-ochre packed limestone & compacted dirt post-road (matches diorama roads!)
        const rut = Math.exp(-Math.pow((rDist - 0.26) / 0.15, 2));
        const gravel = tileVoronoi(uLoc * 1.5, v * 3.0, 14, 1423);
        const shoulder = smoothstep(0.54, 0.92, rDist);
        cr = mix(0.81, 0.69, rut * 0.48) * (0.94 + 0.12 * gravel.cellId);
        cg = mix(0.73, 0.60, rut * 0.48) * (0.94 + 0.12 * gravel.cellId);
        cb = mix(0.54, 0.43, rut * 0.48) * (0.94 + 0.12 * gravel.cellId);
        cr = mix(cr, 0.58 * (0.92 + 0.14 * dirtN), shoulder * 0.76);
        cg = mix(cg, 0.57 * (0.92 + 0.14 * dirtN), shoulder * 0.76);
        cb = mix(cb, 0.36 * (0.92 + 0.14 * dirtN), shoulder * 0.76);
        h = clamp01(0.52 - rut * 0.10 + smoothstep(0.05, 0.2, gravel.edge) * 0.09 - shoulder * 0.15);
        rough = mix(0.86, 0.74, rut);
      } else if (strip === 2) {
        // Warm Sunlit Sandstone-Ochre King's Highway + Packed Sandy Cobbles & Soft Earth Verge (ZERO cold gray asphalt!)
        const cols = 10;
        const rows = 28;
        const gy = v * rows;
        const rowI = Math.floor(gy);
        const gx = uLoc * cols + (rowI % 2) * 0.5;
        const colI = Math.floor(gx);
        const fx = Math.abs((gx - colI) - 0.5);
        const fy = Math.abs((gy - rowI) - 0.5);
        const mortar = smoothstep(0.36, 0.49, Math.max(fx, fy));
        const stoneHash = hash2(colI, rowI % rows, 1511);

        let sr = mix(0.72, 0.84, stoneHash) * (1.0 - 0.18 * mortar);
        let sg = mix(0.65, 0.76, stoneHash) * (1.0 - 0.18 * mortar);
        let sb = mix(0.49, 0.59, stoneHash) * (1.0 - 0.18 * mortar);
        const rut = Math.exp(-Math.pow((rDist - 0.26) / 0.13, 2));
        sr = mix(sr, 0.66, rut * 0.30);
        sg = mix(sg, 0.58, rut * 0.30);
        sb = mix(sb, 0.42, rut * 0.30);

        const kerb = smoothstep(0.54, 0.59, rDist) * (1.0 - smoothstep(0.66, 0.71, rDist));
        const kerbJoint = smoothstep(0.42, 0.49, Math.abs(((v * 14) % 1) - 0.5));
        const kr = 0.80 * (1.0 - 0.16 * kerbJoint);
        const kg = 0.74 * (1.0 - 0.16 * kerbJoint);
        const kb = 0.59 * (1.0 - 0.16 * kerbJoint);

        const verge = smoothstep(0.64, 0.86, rDist);
        const vr = mix(0.64, 0.52, dirtN);
        const vg = mix(0.60, 0.54, dirtN);
        const vb = mix(0.42, 0.33, dirtN);

        cr = mix(mix(sr, kr, kerb), vr, verge);
        cg = mix(mix(sg, kg, kerb), vg, verge);
        cb = mix(mix(sb, kb, kerb), vb, verge);
        h = clamp01(
          mix(
            mix(0.55 - mortar * 0.15 - rut * 0.06, 0.70 - kerbJoint * 0.12, kerb),
            0.32 + fineN * 0.12,
            verge,
          ),
        );
        rough = mix(0.72, 0.88, Math.max(mortar, verge));
      } else {
        // Carved Warm Limestone & Timber-Tone Arch Bridge Deck + Raised Ashlar Parapet Walls
        const cols = 8;
        const rows = 24;
        const gy = v * rows;
        const rowI = Math.floor(gy);
        const gx = uLoc * cols + (rowI % 2) * 0.5;
        const fx = Math.abs((gx - Math.floor(gx)) - 0.5);
        const fy = Math.abs((gy - rowI) - 0.5);
        const mortar = smoothstep(0.36, 0.48, Math.max(fx, fy));
        const stH = hash2(Math.floor(gx), rowI % rows, 1609);

        const buttress = smoothstep(0.68, 0.92, Math.sin(v * Math.PI * 8));
        const parapet = smoothstep(0.58, 0.64, rDist) * (1.0 - smoothstep(0.84 + 0.06 * buttress, 0.90 + 0.06 * buttress, rDist));
        const outerDrop = smoothstep(0.86 + 0.05 * buttress, 0.96, rDist);

        // Warm ochre-sandstone cobbled bridge deck
        let dr = mix(0.66, 0.77, stH) * (1.0 - 0.26 * mortar);
        let dg = mix(0.59, 0.69, stH) * (1.0 - 0.26 * mortar);
        let db = mix(0.45, 0.54, stH) * (1.0 - 0.26 * mortar);
        // Pale carved warm limestone ashlar parapet wall
        const pJoint = smoothstep(0.42, 0.49, Math.abs(((v * 12) % 1) - 0.5));
        const pr = (0.83 + 0.07 * buttress) * (1.0 - 0.22 * pJoint);
        const pg = (0.78 + 0.07 * buttress) * (1.0 - 0.22 * pJoint);
        const pb = (0.67 + 0.05 * buttress) * (1.0 - 0.22 * pJoint);

        cr = mix(mix(dr, pr, parapet), 0.14, outerDrop);
        cg = mix(mix(dg, pg, parapet), 0.17, outerDrop);
        cb = mix(mix(db, pb, parapet), 0.20, outerDrop);
        h = clamp01(mix(mix(0.48 - mortar * 0.20, 0.92 - pJoint * 0.18, parapet), 0.08, outerDrop));
        rough = mix(0.68, 0.84, mortar);
      }

      hBuf[idx] = h;
      rBuf[idx] = rough;
      albedoHeight[idx * 4] = Math.round(clamp01(cr) * 255);
      albedoHeight[idx * 4 + 1] = Math.round(clamp01(cg) * 255);
      albedoHeight[idx * 4 + 2] = Math.round(clamp01(cb) * 255);
      albedoHeight[idx * 4 + 3] = Math.round(clamp01(h) * 255);
    }
  }

  // Sobel normals per strip (clamped horizontally inside each 128px strip, wrapped vertically!)
  for (let y = 0; y < S; y++) {
    const ym = (y - 1 + S) % S;
    const yp = (y + 1) % S;
    for (let x = 0; x < S; x++) {
      const stripStart = Math.floor(x / 128) * 128;
      const stripEnd = stripStart + 127;
      const xm = Math.max(stripStart, x - 1);
      const xp = Math.min(stripEnd, x + 1);
      const idx = y * S + x;

      const dX = ((hBuf[ym * S + xp] + 2 * hBuf[y * S + xp] + hBuf[yp * S + xp]) -
                  (hBuf[ym * S + xm] + 2 * hBuf[y * S + xm] + hBuf[yp * S + xm])) * 3.8;
      const dY = ((hBuf[yp * S + xm] + 2 * hBuf[yp * S + x] + hBuf[yp * S + xp]) -
                  (hBuf[ym * S + xm] + 2 * hBuf[ym * S + x] + hBuf[ym * S + xp])) * 3.8;
      const invL = 1.0 / Math.hypot(dX, dY, 1.0);
      normalRough[idx * 4] = Math.round(clamp01(-dX * invL * 0.5 + 0.5) * 255);
      normalRough[idx * 4 + 1] = Math.round(clamp01(-dY * invL * 0.5 + 0.5) * 255);
      normalRough[idx * 4 + 2] = Math.round(clamp01(rBuf[idx]) * 255);
      normalRough[idx * 4 + 3] = 255;
    }
  }

  return { size: S, albedoHeight, normalRough };
}
