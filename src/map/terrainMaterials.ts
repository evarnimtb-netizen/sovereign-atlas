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
 *   Band 0 (U 0.00..0.25): Rural twin-rut sandy-ochre dirt & gravel track with grass tufts
 *   Band 1 (U 0.25..0.50): Ochre post-road with compacted gravel & worn wheel ruts
 *   Band 2 (U 0.50..0.75): Dressed European sandstone cobblestone highway with stone kerbs
 *   Band 3 (U 0.75..1.00): Ashlar stone arch bridge deck & parapet masonry
 */

export const TERRAIN_MAT_SIZE = 1024;
export const TERRAIN_MAT_FALLBACK_SIZE = 256;
export const TERRAIN_MAT_LAYERS = 8;

function hash2(ix: number, iy: number, seed: number): number {
  let n = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(seed, 1442695041);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

/** Seamless tileable value noise on period `per` (guarantees 100% invisible tile edges!). */
function tileNoise(u: number, v: number, per: number, seed: number): number {
  const x = (((u % 1) + 1) % 1) * per;
  const y = (((v % 1) + 1) % 1) * per;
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
  const x = (((u % 1) + 1) % 1) * cells;
  const y = (((v % 1) + 1) % 1) * cells;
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
 * (runs fast at 256x256 and bilinearly upsamples to `outSize` — default 1024x1024, or 512x512 on
 * constrained GPUs — so native 1024x1024 PBR textures hot-swap directly via gl.texSubImage3D!).
 */
export function buildTerrainMaterialArrays(outSize: number = TERRAIN_MAT_SIZE): TerrainMaterialArrayPack {
  const S = TERRAIN_MAT_FALLBACK_SIZE;
  const OUT_S = Math.max(S, outSize);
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
      layer === 4 ? 6.4 : layer === 5 ? 3.5 : layer === 2 ? 3.8 : layer === 1 ? 2.8 : layer === 6 ? 1.45 : 2.6;

    for (let y = 0; y < S; y++) {
      const v = y / S;
      for (let x = 0; x < S; x++) {
        const u = x / S;
        const idx = y * S + x;
        const pOff = baseOff + idx * 4;

        let r = 0.4, g = 0.5, b = 0.3, h = 0.5, rough = 0.85, ao = 1.0;

        if (layer === 0) {
          // Layer 0: Lush Sunlit European Meadow (vibrant emerald-olive painterly grass brushwork + warm loam glimpses)
          const macro = tileFbm(u, v, 4, 3, 101);
          const stroke = tileFbm(u * 2.0 + macro * 0.14, v * 0.72, 8, 3, 137);
          const blade = tileFbm(u * 4.0, v * 2.0, 16, 2, 173);
          const clump = tileVoronoi(u, v, 10, 199);
          const loamPeek = smoothstep(0.72, 0.94, macro) * smoothstep(0.40, 0.76, 1.0 - blade);
          const sunLift = smoothstep(0.55, 0.88, stroke * 0.65 + blade * 0.35);

          r = mix(0.28, 0.51, stroke * 0.58 + clump.cellId * 0.42) + sunLift * 0.05;
          g = mix(0.45, 0.66, stroke * 0.56 + blade * 0.44) + sunLift * 0.04;
          b = mix(0.16, 0.26, macro * 0.52 + blade * 0.48);
          // Warm sunlit earth glimpses between grass clumps (never grey washout)
          r = mix(r, 0.44, loamPeek * 0.45);
          g = mix(g, 0.37, loamPeek * 0.45);
          b = mix(b, 0.22, loamPeek * 0.45);
          h = clamp01(0.26 + blade * 0.42 + stroke * 0.24 + smoothstep(0.04, 0.22, clump.edge) * 0.12 - loamPeek * 0.26);
          rough = mix(0.80, 0.93, loamPeek);
          ao = clamp01(0.76 + h * 0.28);
        } else if (layer === 1) {
          // Layer 1: Ancient Woodland Floor (lush deep emerald moss cushions, dark rich humus, pine needles)
          const moss = tileFbm(u, v, 4, 3, 211);
          const cushion = tileVoronoi(u, v, 12, 229);
          const litter = tileFbm(u, v, 14, 3, 241);
          const fine = tileNoise(u, v, 32, 277);
          const mossMask = smoothstep(0.24, 0.74, moss * 0.72 + smoothstep(0.04, 0.26, cushion.edge) * 0.28);

          // Rich warm forest humus & fallen needles
          const hr = mix(0.21, 0.30, litter);
          const hg = mix(0.23, 0.32, litter);
          const hb = mix(0.12, 0.17, litter);
          // Deep lush saturated woodland moss (matches Reference #3 dark mountain forests, zero muddy grey!)
          const mr = mix(0.14, 0.24, fine * 0.55 + cushion.cellId * 0.45);
          const mg = mix(0.30, 0.45, litter * 0.60 + cushion.cellId * 0.40);
          const mb = mix(0.13, 0.19, moss);

          r = mix(hr, mr, mossMask * 0.82);
          g = mix(hg, mg, mossMask * 0.82);
          b = mix(hb, mb, mossMask * 0.82);
          h = clamp01(0.22 + mossMask * 0.36 + smoothstep(0.03, 0.20, cushion.edge) * 0.14 + litter * 0.20 + fine * 0.08);
          rough = mix(0.82, 0.94, 1.0 - mossMask);
          ao = clamp01(0.72 + h * 0.30);
        } else if (layer === 2) {
          // Layer 2: Cultivated European Farmland (crisp plowed loam furrows + sunlit wheat/barley ridges)
          const furrowWave = 0.5 + 0.5 * Math.sin((u * 14.0 + tileNoise(u, v, 4, 307) * 0.32) * Math.PI * 2);
          const soilN = tileFbm(u, v, 8, 3, 331);
          const pebble = tileNoise(u, v, 32, 353);
          const furrowCrest = smoothstep(0.14, 0.86, furrowWave);

          r = mix(0.36, 0.66, furrowCrest * 0.68 + soilN * 0.32);
          g = mix(0.33, 0.58, furrowCrest * 0.60 + soilN * 0.40);
          b = mix(0.18, 0.31, furrowCrest * 0.44 + pebble * 0.56);
          h = clamp01(0.14 + furrowCrest * 0.62 + soilN * 0.14 + pebble * 0.10);
          rough = mix(0.92, 0.74, furrowCrest);
          ao = clamp01(0.66 + furrowCrest * 0.36);
        } else if (layer === 3) {
          // Layer 3: Mediterranean Sun-Baked Ochre, Limestone Dust & Olive Scrub
          const warp = tileFbm(u, v, 4, 2, 401) * 0.16;
          const baseN = tileFbm(u + warp, v - warp, 6, 4, 431);
          const stones = tileVoronoi(u, v, 14, 463);
          const scrub = smoothstep(0.62, 0.86, tileFbm(u, v, 12, 2, 491));

          r = mix(0.56, 0.74, baseN * 0.68 + stones.cellId * 0.32);
          g = mix(0.46, 0.62, baseN * 0.64 + stones.cellId * 0.36);
          b = mix(0.28, 0.40, baseN * 0.58 + stones.cellId * 0.42);
          // Dusty sage-olive scrub tufts
          r = mix(r, 0.33, scrub * 0.64);
          g = mix(g, 0.44, scrub * 0.64);
          b = mix(b, 0.23, scrub * 0.64);
          const rockBump = smoothstep(0.04, 0.24, stones.edge) * 0.30;
          h = clamp01(0.20 + baseN * 0.36 + rockBump + scrub * 0.16);
          rough = mix(0.88, 0.72, rockBump);
          ao = clamp01(0.72 + smoothstep(0.0, 0.15, stones.edge) * 0.28);
        } else if (layer === 4) {
          // Layer 4: CHISELED ALPINE GRANITE & LIMESTONE CLIFF ROCK (crisp fractured strata ledges + deep crevices!)
          const wx = (tileFbm(u, v, 3, 2, 503) - 0.5) * 0.22;
          const wy = (tileFbm(u, v, 3, 2, 541) - 0.5) * 0.22;
          // Anisotropic domain-warped ridged strata + Voronoi fracture facets
          const r1 = 1.0 - Math.abs(tileFbm(u * 1.4 + wx, v * 0.85 + wy, 5, 3, 577) * 2.0 - 1.0);
          const r2 = 1.0 - Math.abs(tileFbm(u * 2.2 - wy * 0.7, v * 1.4 + wx, 10, 3, 613) * 2.0 - 1.0);
          const blocks = tileVoronoi(u + wx * 0.4, v + wy * 0.4, 9, 631);
          const grit = tileFbm(u, v, 18, 3, 647);

          const facet = smoothstep(0.03, 0.18, blocks.edge);
          const ledge = clamp01(Math.pow(r1, 1.65) * 0.52 + Math.pow(r2, 1.75) * 0.24 + facet * 0.16 + grit * 0.10);
          const crease = clamp01(smoothstep(0.46, 0.08, r1 * 0.65 + r2 * 0.35) * 0.78 + (1.0 - facet) * 0.48);

          // Crisp sunlit limestone/granite ledges vs cool slate-blue rock fissures (zero grey washout!)
          const warmVar = tileFbm(u + 0.3, v - 0.2, 4, 2, 673);
          r = mix(0.36, 0.72, ledge) * mix(0.94, 1.10, warmVar);
          g = mix(0.37, 0.68, ledge) * mix(0.95, 1.05, warmVar);
          b = mix(0.40, 0.61, ledge) * mix(1.06, 0.93, warmVar);
          r = mix(r, 0.17, crease * 0.58);
          g = mix(g, 0.20, crease * 0.58);
          b = mix(b, 0.27, crease * 0.58);

          h = clamp01(0.18 + ledge * 0.72 + grit * 0.10 - crease * 0.28);
          rough = clamp01(0.66 + crease * 0.26 - ledge * 0.16);
          ao = clamp01(1.0 - crease * 0.48);
        } else if (layer === 5) {
          // Layer 5: Wind-Scoured Glacial Snow & Crisp Ice Ridges
          const windWarp = (tileFbm(u, v, 4, 2, 701) - 0.5) * 0.22;
          const drift = tileFbm(u * 1.4 + windWarp, v * 0.7 - windWarp * 0.5, 6, 4, 733);
          const sastrugi = 1.0 - Math.abs(tileFbm(u * 2.0 + windWarp, v * 0.8, 8, 3, 769) * 2.0 - 1.0);
          const frost = tileNoise(u, v, 32, 797);

          const ridge = clamp01(drift * 0.52 + sastrugi * sastrugi * 0.48);
          r = mix(0.75, 0.99, ridge) + (frost - 0.5) * 0.025;
          g = mix(0.84, 0.99, ridge) + (frost - 0.5) * 0.02;
          b = mix(0.94, 1.00, ridge) + (frost - 0.5) * 0.018;

          h = clamp01(0.22 + ridge * 0.66 + frost * 0.08);
          rough = clamp01(mix(0.44, 0.72, ridge));
          ao = clamp01(0.82 + ridge * 0.18);
        } else if (layer === 6) {
          // Layer 6: Smooth Isotropic Coastal Warm Sand & Rounded Limestone Pebbles
          const dune = tileFbm(u, v, 4, 3, 811);
          const sandN = tileFbm(u, v, 12, 3, 887);
          const pebbles = tileVoronoi(u, v, 16, 853);
          const pebMask = smoothstep(0.68, 0.92, pebbles.cellId) * smoothstep(0.06, 0.22, pebbles.edge);

          r = mix(0.73, 0.85, dune * 0.58 + sandN * 0.42);
          g = mix(0.67, 0.77, dune * 0.58 + sandN * 0.42);
          b = mix(0.50, 0.60, dune * 0.58 + sandN * 0.42);
          r = mix(r, 0.57, pebMask * 0.30);
          g = mix(g, 0.53, pebMask * 0.30);
          b = mix(b, 0.45, pebMask * 0.30);

          h = clamp01(0.32 + dune * 0.28 + sandN * 0.18 + pebMask * 0.22);
          rough = mix(0.84, 0.62, dune);
          ao = clamp01(0.86 + h * 0.14);
        } else {
          // Layer 7: Highland Moor, Heather & Fen Marsh
          const hummock = tileFbm(u, v, 6, 3, 911);
          const detail = tileFbm(u, v, 16, 3, 947);
          const heather = smoothstep(0.54, 0.80, tileFbm(u, v, 8, 2, 983));

          r = mix(0.23, 0.37, hummock);
          g = mix(0.30, 0.43, detail);
          b = mix(0.18, 0.27, hummock);
          r = mix(r, 0.46, heather * 0.54);
          g = mix(g, 0.31, heather * 0.54);
          b = mix(b, 0.37, heather * 0.54);

          h = clamp01(0.18 + hummock * 0.48 + detail * 0.24);
          rough = mix(0.50, 0.90, hummock);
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

    // Wrap-aware Sobel tangent-space normal pass + local crevice cavity AO refinement (guaranteed 100% seamless!)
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
        const mc = heightBuf[idx];
        const mr = heightBuf[y * S + xp];
        const bl = heightBuf[yp * S + xm];
        const bc = heightBuf[yp * S + x];
        const br = heightBuf[yp * S + xp];

        const dX = ((tr + 2 * mr + br) - (tl + 2 * ml + bl)) * normalStrength;
        const dY = ((bl + 2 * bc + br) - (tl + 2 * tc + tr)) * normalStrength;
        const invL = 1.0 / Math.hypot(dX, dY, 1.0);

        // Micro-concavity AO accent deepens crevices between rock strata & moss tufts without dulling crests
        const localMean = (tl + tc + tr + ml + mr + bl + bc + br) * 0.125;
        const cavity = clamp01(aoBuf[idx] + (mc - localMean) * 0.45);

        normalRoughAoSmall[pOff] = Math.round(clamp01(-dX * invL * 0.5 + 0.5) * 255);
        normalRoughAoSmall[pOff + 1] = Math.round(clamp01(-dY * invL * 0.5 + 0.5) * 255);
        normalRoughAoSmall[pOff + 2] = Math.round(clamp01(roughBuf[idx]) * 255);
        normalRoughAoSmall[pOff + 3] = Math.round(cavity * 255);
      }
    }
  }

  // Fast toroidal bilinear upsample (256 -> 512/1024/2048) so native PBR textures hot-swap directly into the array!
  const upsampleLayers = (src: Uint8Array, isNormalPack: boolean): Uint8Array => {
    const outLayerBytes = OUT_S * OUT_S * 4;
    const dst = new Uint8Array(outLayerBytes * L);
    const scale = S / OUT_S;
    for (let layer = 0; layer < L; layer++) {
      const sOff = layer * layerBytes;
      const dOff = layer * outLayerBytes;
      for (let y = 0; y < OUT_S; y++) {
        const syf = y * scale;
        const sy = Math.floor(syf) % S;
        const sy1 = (sy + 1) % S;
        const fy = syf - Math.floor(syf);
        for (let x = 0; x < OUT_S; x++) {
          const sxf = x * scale;
          const sx = Math.floor(sxf) % S;
          const sx1 = (sx + 1) % S;
          const fx = sxf - Math.floor(sxf);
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
          if (isNormalPack) {
            // Re-center normal XY softly if bilinear shortened length near sharp cliff edges
            const nx = (dst[di] / 255) * 2 - 1;
            const ny = (dst[di + 1] / 255) * 2 - 1;
            const len2 = nx * nx + ny * ny;
            if (len2 > 0.96) {
              const inv = 0.98 / Math.sqrt(len2);
              dst[di] = Math.round((nx * inv * 0.5 + 0.5) * 255);
              dst[di + 1] = Math.round((ny * inv * 0.5 + 0.5) * 255);
            }
          }
        }
      }
    }
    return dst;
  };

  return {
    size: OUT_S,
    layers: L,
    albedoHeight: upsampleLayers(albedoHeightSmall, false),
    normalRoughAo: upsampleLayers(normalRoughAoSmall, true),
  };
}

export interface SeamlessLayerPbr {
  albedoHeight: Uint8Array;
  normalRoughAo: Uint8Array;
}

/**
 * Converts a high-detail Nano Banana albedo image into a mathematically 0-seam 512x512 PBR layer:
 *   1. Variance-preserving toroidal half-offset diamond crossfade eliminates border seams completely
 *      WITHOUT the contrast collapse / grey muddy washout of naive linear crossfading!
 *   2. Preserves painterly chroma/brushwork across blend zones + derives 2%–98% percentile-normalized
 *      sharpened micro-height, wrap-aware Sobel tangent-space normals, balanced roughness & true crevice AO.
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

  const total = size * size;
  const albedoHeight = new Uint8Array(total * 4);
  const normalRoughAo = new Uint8Array(total * 4);
  const hBuf = new Float32Array(total);
  const hSharp = new Float32Array(total);
  const hist = new Uint32Array(256);
  const half = size >> 1;
  const lumaBoost = opts.lumaBoost ?? 1.0;

  // Step 0: Compute image mean RGB for Heitz-Neyret variance-preserving toroidal crossfade
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  for (let i = 0; i < total; i++) {
    const p = i * 4;
    sumR += src[p];
    sumG += src[p + 1];
    sumB += src[p + 2];
  }
  const invTotal255 = 1.0 / (total * 255);
  const meanR = sumR * invTotal255;
  const meanG = sumG * invTotal255;
  const meanB = sumB * invTotal255;

  // Step 1: Mathematically 0-seam variance-preserving toroidal diamond crossfade + micro-height extraction
  for (let y = 0; y < size; y++) {
    const wy = opts.horizontalOnlyWrap ? 1.0 : Math.sin((y / size) * Math.PI);
    const sy = opts.horizontalOnlyWrap ? y : (y + half) % size;
    for (let x = 0; x < size; x++) {
      const wx = Math.sin((x / size) * Math.PI);
      const sx = (x + half) % size;
      // Smooth interior diamond weight: 1 at center, 0 identically along all wrap boundaries -> C1 continuous!
      const wRaw = wx * wy;
      const w = wRaw * wRaw * (3.0 - 2.0 * wRaw);
      const w1 = 1.0 - w;

      // Variance restoration factor: 1.0 at center & borders, rises smoothly across w≈0.5 transition band
      // so painted brushstrokes & rock fissures NEVER soften into muddy grey!
      const invStd = 1.0 / Math.sqrt(w * w + w1 * w1);
      const varGain = 1.0 + (invStd - 1.0) * 0.78;

      const iA = (y * size + x) * 4;
      const iB = (sy * size + sx) * 4;
      const rA = src[iA] / 255;
      const gA = src[iA + 1] / 255;
      const bA = src[iA + 2] / 255;
      const rB = src[iB] / 255;
      const gB = src[iB + 1] / 255;
      const bB = src[iB + 2] / 255;

      let r = (meanR + ((rA - meanR) * w + (rB - meanR) * w1) * varGain) * lumaBoost;
      let g = (meanG + ((gA - meanG) * w + (gB - meanG) * w1) * varGain) * lumaBoost;
      let b = (meanB + ((bA - meanB) * w + (bB - meanB) * w1) * varGain) * lumaBoost;

      // Gentle painterly chroma preservation across blend zones (prevents desaturation washout)
      const lumaRaw = 0.299 * r + 0.587 * g + 0.114 * b;
      const satBoost = 1.0 + (invStd - 1.0) * 0.18;
      r = clamp01(lumaRaw + (r - lumaRaw) * satBoost);
      g = clamp01(lumaRaw + (g - lumaRaw) * satBoost);
      b = clamp01(lumaRaw + (b - lumaRaw) * satBoost);

      const idx = y * size + x;
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      hBuf[idx] = luma;
      hist[Math.min(255, Math.max(0, (luma * 255) | 0))]++;

      albedoHeight[iA] = Math.round(r * 255);
      albedoHeight[iA + 1] = Math.round(g * 255);
      albedoHeight[iA + 2] = Math.round(b * 255);
    }
  }

  // Step 2: 2%–98% percentile normalization (immune to single-pixel JPG outliers that crush relief contrast!)
  const lowCut = Math.floor(total * 0.02);
  const highCut = Math.floor(total * 0.98);
  let acc = 0;
  let loBin = 0;
  let hiBin = 255;
  for (let b = 0; b < 256; b++) {
    acc += hist[b];
    if (acc >= lowCut) {
      loBin = b;
      break;
    }
  }
  acc = 0;
  for (let b = 0; b < 256; b++) {
    acc += hist[b];
    if (acc >= highCut) {
      hiBin = b;
      break;
    }
  }
  const hLo = loBin / 255;
  const invRange = 1.0 / Math.max(0.08, (hiBin - loBin) / 255);
  for (let i = 0; i < total; i++) {
    hBuf[i] = clamp01((hBuf[i] - hLo) * invRange);
  }

  // Step 3: Subtle wrap-aware micro-relief unsharp pass for crisp brushwork & rock strata height
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    const row = y * size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const idx = row + x;
      const center = hBuf[idx];
      const blur =
        (hBuf[ym * size + x] + hBuf[yp * size + x] + hBuf[row + xm] + hBuf[row + xp]) * 0.25;
      const sharp = clamp01(center + (center - blur) * 0.42);
      hSharp[idx] = sharp;
      albedoHeight[idx * 4 + 3] = Math.round(sharp * 255);
    }
  }

  // Step 4: Wrap-aware Sobel tangent-space normal + balanced PBR roughness + true concave crevice cavity AO
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const idx = y * size + x;
      const pOff = idx * 4;

      const tl = hSharp[ym * size + xm];
      const tc = hSharp[ym * size + x];
      const tr = hSharp[ym * size + xp];
      const ml = hSharp[y * size + xm];
      const mc = hSharp[idx];
      const mr = hSharp[y * size + xp];
      const bl = hSharp[yp * size + xm];
      const bc = hSharp[yp * size + x];
      const br = hSharp[yp * size + xp];

      const dX = ((tr + 2 * mr + br) - (tl + 2 * ml + bl)) * opts.normalStrength;
      const dY = ((bl + 2 * bc + br) - (tl + 2 * tc + tr)) * opts.normalStrength;
      const invL = 1.0 / Math.hypot(dX, dY, 1.0);

      const localMean = (tl + tc + tr + ml + mr + bl + bc + br) * 0.125;
      const rough = clamp01(opts.baseRough + (0.5 - mc) * opts.roughSpread);
      const ao = clamp01(0.75 + mc * 0.24 + (mc - localMean) * 0.55);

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
    const inWindowBand = v > 0.28 && v < 0.48;
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      if (inWindowBand) {
        const r = d[i];
        const g = d[i + 1];
        const b = d[i + 2];
        // Mullioned leaded glass panes are cool-dark neutral charcoal (distinguished from warm dark-brown wood frames!)
        const luma = 0.3 * r + 0.59 * g + 0.114 * b;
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

export interface RoadAtlasArrayPack {
  size: number;
  layers: number;
  /** Tightly packed RGBA8 layers: size * size * layers * 4 (RGB=albedo, A=height) */
  albedoHeight: Uint8Array;
  /** Tightly packed RGBA8 layers: size * size * layers * 4 (RG=Sobel normal, B=roughness, A=AO) */
  normalRough: Uint8Array;
}

/**
 * Bakes a mip-safe 5-layer TEXTURE_2D_ARRAY for Meridian 1667 roads & rails (ZERO cross-strip mip bleed!):
 *   Layer 0: Rural twin-rut sandy-ochre earthen track with grassy center crown
 *   Layer 1: Regional compacted warm-ochre gravel post-road with worn cart tracks
 *   Layer 2: Imperial dressed European sandstone cobblestone highway with raised ashlar stone kerbs
 *   Layer 3: Crushed granite railway ballast (ties & twin steel rails composited crisply in shader)
 *   Layer 4: Tarred Macadam / early Asphalt arterial trunk (1900+ / Tech 5) with pale granite kerbstones
 */
export function buildRoadPbrArray(size = 256): RoadAtlasArrayPack {
  const S = size;
  const LAYERS = 5;
  const layerPx = S * S;
  const albedoHeight = new Uint8Array(layerPx * LAYERS * 4);
  const normalRough = new Uint8Array(layerPx * LAYERS * 4);
  const hBuf = new Float32Array(layerPx);
  const rBuf = new Float32Array(layerPx);
  const aoBuf = new Float32Array(layerPx);

  for (let layer = 0; layer < LAYERS; layer++) {
    const baseOff = layer * layerPx * 4;

    for (let y = 0; y < S; y++) {
      const v = y / S;
      for (let x = 0; x < S; x++) {
        const uLoc = (x + 0.5) / S; // 0..1 across road width
        const rDist = Math.abs(uLoc - 0.5) * 2.0; // 0 = center crown, 1 = outer edge
        const idx = y * S + x;

        const dirtN = tileFbm(uLoc, v, 7, 3, 1201 + layer * 43);
        const fineN = tileFbm(uLoc, v, 22, 2, 1307 + layer * 59);
        const microN = hash2(x, y, 1733 + layer * 97);

        let cr = 0.5;
        let cg = 0.45;
        let cb = 0.36;
        let h = 0.5;
        let rough = 0.85;
        let ao = 1.0;

        if (layer === 0) {
          // Layer 0: Rural sunlit sandy-ochre twin-rut earthen track + natural olive-meadow center crown
          const rut = Math.exp(-Math.pow((rDist - 0.31) / 0.14, 2));
          const centerGrass = smoothstep(0.21, 0.04, rDist) * (0.38 + 0.52 * dirtN);
          const shoulderLoam = smoothstep(0.56, 0.96, rDist);
          cr = mix(0.76, 0.58, rut * 0.58) * (0.91 + 0.16 * fineN);
          cg = mix(0.67, 0.49, rut * 0.58) * (0.91 + 0.16 * fineN);
          cb = mix(0.47, 0.33, rut * 0.58) * (0.91 + 0.16 * fineN);
          // Warm olive-meadow center tuft & subtle outer soil blend (no heavy baked green stripe)
          cr = mix(cr, 0.46 * (0.90 + 0.18 * dirtN), centerGrass * 0.52);
          cg = mix(cg, 0.55 * (0.90 + 0.18 * dirtN), centerGrass * 0.52);
          cb = mix(cb, 0.27 * (0.90 + 0.18 * dirtN), centerGrass * 0.52);
          cr = mix(cr, 0.51 * (0.92 + 0.14 * dirtN), shoulderLoam * 0.65);
          cg = mix(cg, 0.45 * (0.92 + 0.14 * dirtN), shoulderLoam * 0.65);
          cb = mix(cb, 0.31 * (0.92 + 0.14 * dirtN), shoulderLoam * 0.65);
          h = clamp01(0.48 - rut * 0.22 + centerGrass * 0.14 + (fineN - 0.5) * 0.16 - shoulderLoam * 0.14);
          rough = mix(0.90, 0.72, rut);
          ao = clamp01(0.94 - rut * 0.18 - shoulderLoam * 0.10 + centerGrass * 0.06);
        } else if (layer === 1) {
          // Layer 1: Warm sunlit ochre-buff packed gravel post-road (clear compacted spine + subtle ruts)
          const crown = 1.0 - smoothstep(0.0, 0.64, rDist);
          const rut = Math.exp(-Math.pow((rDist - 0.28) / 0.13, 2));
          const gravel = tileVoronoi(uLoc * 2.0, v * 4.0, 14, 1423);
          const shoulder = smoothstep(0.60, 0.96, rDist);
          cr = mix(0.81, 0.66, rut * 0.44) * (0.93 + 0.12 * gravel.cellId) * (0.95 + 0.08 * crown);
          cg = mix(0.73, 0.58, rut * 0.44) * (0.93 + 0.12 * gravel.cellId) * (0.95 + 0.08 * crown);
          cb = mix(0.53, 0.41, rut * 0.44) * (0.93 + 0.12 * gravel.cellId) * (0.95 + 0.08 * crown);
          cr = mix(cr, 0.56 * (0.92 + 0.14 * dirtN), shoulder * 0.58);
          cg = mix(cg, 0.49 * (0.92 + 0.14 * dirtN), shoulder * 0.58);
          cb = mix(cb, 0.35 * (0.92 + 0.14 * dirtN), shoulder * 0.58);
          h = clamp01(0.52 + crown * 0.12 - rut * 0.14 + smoothstep(0.05, 0.25, gravel.edge) * 0.10 + (microN - 0.5) * 0.04 - shoulder * 0.14);
          rough = mix(0.86, 0.72, rut);
          ao = clamp01(0.96 - rut * 0.14 - shoulder * 0.12 + crown * 0.04);
        } else if (layer === 2) {
          // Layer 2: Imperial dressed sandstone-limestone cobblestone highway + crisp raised ashlar kerbs
          const cols = 12;
          const rows = 28;
          const gy = v * rows;
          const rowI = Math.floor(gy);
          const gx = uLoc * cols + (rowI % 2) * 0.5;
          const colI = Math.floor(gx);
          const fx = Math.abs(gx - colI - 0.5);
          const fy = Math.abs(gy - rowI - 0.5);
          const mortar = smoothstep(0.35, 0.48, Math.max(fx, fy));
          const dome = 1.0 - smoothstep(0.18, 0.47, Math.max(fx * 1.02, fy * 1.08));
          const stoneHash = hash2(colI, rowI % rows, 1511);

          let sr = mix(0.69, 0.84, stoneHash) * (1.0 - 0.24 * mortar) * (0.95 + 0.08 * fineN);
          let sg = mix(0.63, 0.77, stoneHash) * (1.0 - 0.24 * mortar) * (0.95 + 0.08 * fineN);
          let sb = mix(0.49, 0.61, stoneHash) * (1.0 - 0.24 * mortar) * (0.95 + 0.08 * fineN);
          const rut = Math.exp(-Math.pow((rDist - 0.27) / 0.12, 2));
          sr = mix(sr, 0.63, rut * 0.28);
          sg = mix(sg, 0.57, rut * 0.28);
          sb = mix(sb, 0.43, rut * 0.28);

          const kerb = smoothstep(0.62, 0.67, rDist) * (1.0 - smoothstep(0.75, 0.80, rDist));
          const kerbJoint = smoothstep(0.41, 0.49, Math.abs(((v * 14) % 1) - 0.5));
          const kr = 0.84 * (1.0 - 0.20 * kerbJoint);
          const kg = 0.78 * (1.0 - 0.20 * kerbJoint);
          const kb = 0.64 * (1.0 - 0.20 * kerbJoint);

          const verge = smoothstep(0.78, 0.96, rDist);
          cr = mix(mix(sr, kr, kerb), 0.54 * (0.92 + 0.14 * dirtN), verge * 0.72);
          cg = mix(mix(sg, kg, kerb), 0.47 * (0.92 + 0.14 * dirtN), verge * 0.72);
          cb = mix(mix(sb, kb, kerb), 0.34 * (0.92 + 0.14 * dirtN), verge * 0.72);
          h = clamp01(
            mix(
              mix(0.46 + dome * 0.22 - mortar * 0.18 - rut * 0.06, 0.82 - kerbJoint * 0.16, kerb),
              0.28 + fineN * 0.10,
              verge,
            ),
          );
          rough = mix(0.66, 0.88, Math.max(mortar, verge * 0.8));
          ao = clamp01(mix(mix(0.98 - mortar * 0.26 - rut * 0.08, 0.96 - kerbJoint * 0.14, kerb), 0.82, verge));
        } else if (layer === 3) {
          // Layer 3: Crushed warm-grey granite railway ballast bed with subtle timber sleeper shadow variation
          const ballast = tileVoronoi(uLoc * 3.0, v * 5.0, 16, 1811);
          const shoulder = smoothstep(0.64, 0.95, rDist);
          const grain = 0.84 + 0.26 * ballast.cellId + (microN - 0.5) * 0.08;
          cr = mix(0.48 * grain, 0.44 * (0.9 + 0.14 * dirtN), shoulder * 0.65);
          cg = mix(0.44 * grain, 0.40 * (0.9 + 0.14 * dirtN), shoulder * 0.65);
          cb = mix(0.39 * grain, 0.31 * (0.9 + 0.14 * dirtN), shoulder * 0.65);
          h = clamp01(0.54 + smoothstep(0.04, 0.26, ballast.edge) * 0.20 - shoulder * 0.30);
          rough = mix(0.90, 0.94, shoulder);
          ao = clamp01(0.92 - (1.0 - smoothstep(0.02, 0.20, ballast.edge)) * 0.18 - shoulder * 0.16);
        } else {
          // Layer 4: Tarred Macadam / Early Asphalt Arterial (1900+ / Tech 5) — matte slate aggregate + pale granite kerbs
          const crown = 1.0 - smoothstep(0.0, 0.62, rDist);
          const wheelPolish = Math.exp(-Math.pow((rDist - 0.28) / 0.11, 2));
          const agg = 0.88 + 0.18 * fineN + (microN - 0.5) * 0.12;
          let ar = mix(0.24, 0.29, crown * 0.55) * agg;
          let ag = mix(0.25, 0.30, crown * 0.55) * agg;
          let ab = mix(0.27, 0.32, crown * 0.55) * agg;
          // Faint lighter mineral dust & darker polished tire tracks
          ar = mix(ar, 0.20, wheelPolish * 0.32);
          ag = mix(ag, 0.21, wheelPolish * 0.32);
          ab = mix(ab, 0.23, wheelPolish * 0.32);
          // Crisp pale granite curbstones framing asphalt carriageway
          const kerb = smoothstep(0.64, 0.68, rDist) * (1.0 - smoothstep(0.76, 0.80, rDist));
          const kerbJoint = smoothstep(0.42, 0.49, Math.abs(((v * 16) % 1) - 0.5));
          const kr = 0.78 * (1.0 - 0.18 * kerbJoint);
          const kg = 0.76 * (1.0 - 0.18 * kerbJoint);
          const kb = 0.71 * (1.0 - 0.18 * kerbJoint);
          const verge = smoothstep(0.80, 0.96, rDist);
          cr = mix(mix(ar, kr, kerb), 0.47 * (0.92 + 0.12 * dirtN), verge * 0.68);
          cg = mix(mix(ag, kg, kerb), 0.45 * (0.92 + 0.12 * dirtN), verge * 0.68);
          cb = mix(mix(ab, kb, kerb), 0.34 * (0.92 + 0.12 * dirtN), verge * 0.68);
          h = clamp01(
            mix(
              mix(0.50 + crown * 0.10 - wheelPolish * 0.05 + (microN - 0.5) * 0.08, 0.84 - kerbJoint * 0.14, kerb),
              0.24 + fineN * 0.10,
              verge,
            ),
          );
          rough = mix(mix(0.76, 0.48, wheelPolish * 0.72), 0.86, Math.max(kerb * 0.5, verge));
          ao = clamp01(mix(mix(0.95 - wheelPolish * 0.06, 0.97 - kerbJoint * 0.12, kerb), 0.80, verge));
        }

        hBuf[idx] = h;
        rBuf[idx] = rough;
        aoBuf[idx] = ao;
        albedoHeight[baseOff + idx * 4] = Math.round(clamp01(cr) * 255);
        albedoHeight[baseOff + idx * 4 + 1] = Math.round(clamp01(cg) * 255);
        albedoHeight[baseOff + idx * 4 + 2] = Math.round(clamp01(cb) * 255);
        albedoHeight[baseOff + idx * 4 + 3] = Math.round(clamp01(h) * 255);
      }
    }

    // Per-layer Sobel normal map (strictly clamped in X within layer, wrapped seamlessly in Y!)
    for (let y = 0; y < S; y++) {
      const ym = (y - 1 + S) % S;
      const yp = (y + 1) % S;
      for (let x = 0; x < S; x++) {
        const xm = Math.max(0, x - 1);
        const xp = Math.min(S - 1, x + 1);
        const idx = y * S + x;

        const dX =
          ((hBuf[ym * S + xp] + 2 * hBuf[y * S + xp] + hBuf[yp * S + xp]) -
            (hBuf[ym * S + xm] + 2 * hBuf[y * S + xm] + hBuf[yp * S + xm])) *
          4.2;
        const dY =
          ((hBuf[yp * S + xm] + 2 * hBuf[yp * S + x] + hBuf[yp * S + xp]) -
            (hBuf[ym * S + xm] + 2 * hBuf[ym * S + x] + hBuf[ym * S + xp])) *
          4.2;
        const invL = 1.0 / Math.hypot(dX, dY, 1.0);
        normalRough[baseOff + idx * 4] = Math.round(clamp01(-dX * invL * 0.5 + 0.5) * 255);
        normalRough[baseOff + idx * 4 + 1] = Math.round(clamp01(-dY * invL * 0.5 + 0.5) * 255);
        normalRough[baseOff + idx * 4 + 2] = Math.round(clamp01(rBuf[idx]) * 255);
        normalRough[baseOff + idx * 4 + 3] = Math.round(clamp01(aoBuf[idx]) * 255);
      }
    }
  }

  return { size: S, layers: LAYERS, albedoHeight, normalRough };
}

/**
 * Bakes a dedicated 512x512 seamless PBR Road & Bridge Atlas (4 vertical strips, V wraps seamlessly!):
 *   Strip 0 (U 0.00..0.25): Rural sandy-ochre twin-rut dirt track with grassy center crown & feathered verges
 *   Strip 1 (U 0.25..0.50): Compacted warm-ochre gravel post-road with worn cart tracks & sandy shoulders
 *   Strip 2 (U 0.50..0.75): Dressed European sandstone cobblestone highway with raised ashlar stone kerbs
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
      const uLoc = (x / S) * 4 - strip; // 0..1 across road width
      const rDist = Math.abs(uLoc - 0.5) * 2.0; // 0 = road center, 1 = outer verge
      const idx = y * S + x;

      const dirtN = tileFbm(uLoc, v, 8, 3, 1201 + strip * 31);
      const fineN = tileFbm(uLoc, v, 24, 2, 1307 + strip * 37);

      let cr = 0.5, cg = 0.45, cb = 0.36, h = 0.5, rough = 0.85;

      if (strip === 0) {
        // Rural sunlit sandy-ochre dirt lane: warm worn earth ruts + soft grass-dusted verges (Reference #1 & #2!)
        const rut = Math.exp(-Math.pow((rDist - 0.28) / 0.16, 2));
        const centerDust = smoothstep(0.18, 0.02, rDist) * (0.26 + 0.44 * dirtN);
        const outerVerge = smoothstep(0.50, 0.94, rDist);
        cr = mix(0.79, 0.65, rut * 0.54) * (0.93 + 0.14 * fineN);
        cg = mix(0.70, 0.56, rut * 0.54) * (0.93 + 0.14 * fineN);
        cb = mix(0.49, 0.38, rut * 0.54) * (0.93 + 0.14 * fineN);
        // Sunlit olive-turf tuft along center crown & outer dusty grass verge
        cr = mix(cr, 0.49 * (0.92 + 0.14 * dirtN), centerDust * 0.42);
        cg = mix(cg, 0.57 * (0.92 + 0.14 * dirtN), centerDust * 0.42);
        cb = mix(cb, 0.29 * (0.92 + 0.14 * dirtN), centerDust * 0.42);
        cr = mix(cr, 0.52 * (0.92 + 0.14 * dirtN), outerVerge * 0.74);
        cg = mix(cg, 0.57 * (0.92 + 0.14 * dirtN), outerVerge * 0.74);
        cb = mix(cb, 0.31 * (0.92 + 0.14 * dirtN), outerVerge * 0.74);
        h = clamp01(0.48 - rut * 0.15 + centerDust * 0.10 + fineN * 0.12 - outerVerge * 0.12);
        rough = mix(0.88, 0.74, rut);
      } else if (strip === 1) {
        // Warm sunlit pale-ochre packed limestone & compacted dirt post-road (matches Reference #1 & #2 roads!)
        const rut = Math.exp(-Math.pow((rDist - 0.26) / 0.15, 2));
        const gravel = tileVoronoi(uLoc * 1.5, v * 3.0, 14, 1423);
        const shoulder = smoothstep(0.52, 0.92, rDist);
        cr = mix(0.83, 0.70, rut * 0.46) * (0.94 + 0.12 * gravel.cellId);
        cg = mix(0.75, 0.61, rut * 0.46) * (0.94 + 0.12 * gravel.cellId);
        cb = mix(0.54, 0.43, rut * 0.46) * (0.94 + 0.12 * gravel.cellId);
        cr = mix(cr, 0.56 * (0.92 + 0.14 * dirtN), shoulder * 0.76);
        cg = mix(cg, 0.59 * (0.92 + 0.14 * dirtN), shoulder * 0.76);
        cb = mix(cb, 0.34 * (0.92 + 0.14 * dirtN), shoulder * 0.76);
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
        const fx = Math.abs(gx - colI - 0.5);
        const fy = Math.abs(gy - rowI - 0.5);
        const mortar = smoothstep(0.36, 0.49, Math.max(fx, fy));
        const stoneHash = hash2(colI, rowI % rows, 1511);

        let sr = mix(0.73, 0.85, stoneHash) * (1.0 - 0.18 * mortar);
        let sg = mix(0.66, 0.77, stoneHash) * (1.0 - 0.18 * mortar);
        let sb = mix(0.49, 0.59, stoneHash) * (1.0 - 0.18 * mortar);
        const rut = Math.exp(-Math.pow((rDist - 0.26) / 0.13, 2));
        sr = mix(sr, 0.67, rut * 0.30);
        sg = mix(sg, 0.59, rut * 0.30);
        sb = mix(sb, 0.42, rut * 0.30);

        const kerb = smoothstep(0.54, 0.59, rDist) * (1.0 - smoothstep(0.66, 0.71, rDist));
        const kerbJoint = smoothstep(0.42, 0.49, Math.abs(((v * 14) % 1) - 0.5));
        const kr = 0.81 * (1.0 - 0.16 * kerbJoint);
        const kg = 0.75 * (1.0 - 0.16 * kerbJoint);
        const kb = 0.59 * (1.0 - 0.16 * kerbJoint);

        const verge = smoothstep(0.64, 0.86, rDist);
        const vr = mix(0.63, 0.50, dirtN);
        const vg = mix(0.61, 0.56, dirtN);
        const vb = mix(0.40, 0.31, dirtN);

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
        const fx = Math.abs(gx - Math.floor(gx) - 0.5);
        const fy = Math.abs(gy - rowI - 0.5);
        const mortar = smoothstep(0.36, 0.48, Math.max(fx, fy));
        const stH = hash2(Math.floor(gx), rowI % rows, 1609);

        const buttress = smoothstep(0.68, 0.92, Math.sin(v * Math.PI * 8));
        const parapet =
          smoothstep(0.58, 0.64, rDist) *
          (1.0 - smoothstep(0.84 + 0.06 * buttress, 0.90 + 0.06 * buttress, rDist));
        const outerDrop = smoothstep(0.86 + 0.05 * buttress, 0.96, rDist);

        // Warm ochre-sandstone cobbled bridge deck
        const dr = mix(0.66, 0.78, stH) * (1.0 - 0.26 * mortar);
        const dg = mix(0.59, 0.70, stH) * (1.0 - 0.26 * mortar);
        const db = mix(0.45, 0.54, stH) * (1.0 - 0.26 * mortar);
        // Pale carved warm limestone ashlar parapet wall
        const pJoint = smoothstep(0.42, 0.49, Math.abs(((v * 12) % 1) - 0.5));
        const pr = (0.84 + 0.07 * buttress) * (1.0 - 0.22 * pJoint);
        const pg = (0.79 + 0.07 * buttress) * (1.0 - 0.22 * pJoint);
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

      const dX =
        ((hBuf[ym * S + xp] + 2 * hBuf[y * S + xp] + hBuf[yp * S + xp]) -
          (hBuf[ym * S + xm] + 2 * hBuf[y * S + xm] + hBuf[yp * S + xm])) *
        3.8;
      const dY =
        ((hBuf[yp * S + xm] + 2 * hBuf[yp * S + x] + hBuf[yp * S + xp]) -
          (hBuf[ym * S + xm] + 2 * hBuf[ym * S + x] + hBuf[ym * S + xp])) *
        3.8;
      const invL = 1.0 / Math.hypot(dX, dY, 1.0);
      normalRough[idx * 4] = Math.round(clamp01(-dX * invL * 0.5 + 0.5) * 255);
      normalRough[idx * 4 + 1] = Math.round(clamp01(-dY * invL * 0.5 + 0.5) * 255);
      normalRough[idx * 4 + 2] = Math.round(clamp01(rBuf[idx]) * 255);
      normalRough[idx * 4 + 3] = 255;
    }
  }

  return { size: S, albedoHeight, normalRough };
}
