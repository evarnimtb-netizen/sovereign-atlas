/**
 * Lightweight WebGL2 KTX2 / Basis Universal texture runtime & compressed format detector.
 *
 * Zero external npm dependencies and NO SharedArrayBuffer / COOP requirements (safe in Tauri v2
 * and GitHub Pages subpaths). Supports:
 *   1. GPU compressed texture capability detection (`ASTC`, `BPTC`/BC7, `S3TC`/DXT, `ETC2`, `RGTC`/BC4-5).
 *   2. Strict KTX2 container header & mip-level index parser (`parseKtx2Header`, `extractKtx2Levels`).
 *   3. Direct upload of GPU-native uncompressed KTX2 (`vkFormat` RGBA8) OR pre-transcoded block formats
 *      (`BC7`, `ASTC_4x4`, `ETC2_RGBA8`, `BC3`) directly into WebGL2 `TEXTURE_2D` / `TEXTURE_2D_ARRAY` layers.
 *   4. Optional hook for a Basis Universal WASM transcoder (`registerBasisTranscoder`) when Eva encodes
 *      `.ktx2` supercompressed ETC1S/UASTC assets using `scripts/encode-ktx2.sh` (`toktx`).
 *   5. Graceful silent fallback (`null` / `false`) to standard `1024x1024` JPEG/WebP textures when `.ktx2`
 *      files are absent.
 */

export const KTX2_MAGIC = new Uint8Array([
  0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb, 0x0d, 0x0a, 0x1a, 0x0a,
]);

// Subset of Vulkan VkFormat values emitted by `toktx` / KTX-Software for WebGL2 PBR maps
export const VK_FORMAT_UNDEFINED = 0; // BasisLZ / UASTC supercompressed (requires transcoder)
export const VK_FORMAT_R8G8B8A8_UNORM = 37;
export const VK_FORMAT_R8G8B8A8_SRGB = 43;
export const VK_FORMAT_BC3_UNORM_BLOCK = 137;
export const VK_FORMAT_BC3_SRGB_BLOCK = 138;
export const VK_FORMAT_BC7_UNORM_BLOCK = 145;
export const VK_FORMAT_BC7_SRGB_BLOCK = 146;
export const VK_FORMAT_ETC2_R8G8B8A8_UNORM_BLOCK = 151;
export const VK_FORMAT_ETC2_R8G8B8A8_SRGB_BLOCK = 152;
export const VK_FORMAT_ASTC_4x4_UNORM_BLOCK = 157;
export const VK_FORMAT_ASTC_4x4_SRGB_BLOCK = 158;

export interface CompressedTextureCaps {
  astc: boolean;
  bptc: boolean;
  s3tc: boolean;
  etc2: boolean;
  rgtc: boolean;
  preferredLabel: 'astc' | 'bc7' | 'bc3' | 'etc2' | 'rgba8';
  maxTextureSize: number;
}

export interface Ktx2Level {
  byteOffset: number;
  byteLength: number;
  uncompressedByteLength: number;
}

export interface Ktx2Header {
  vkFormat: number;
  typeSize: number;
  pixelWidth: number;
  pixelHeight: number;
  pixelDepth: number;
  layerCount: number;
  faceCount: number;
  levelCount: number;
  supercompressionScheme: number; // 0 = none, 1 = BasisLZ, 2 = Zstandard, 3 = ZLIB
  dfdByteOffset: number;
  dfdByteLength: number;
  kvdByteOffset: number;
  kvdByteLength: number;
  sgdByteOffset: number;
  sgdByteLength: number;
  levels: Ktx2Level[];
}

export interface TranscodedKtx2Result {
  glInternalFormat: number;
  width: number;
  height: number;
  compressed: boolean;
  levels: Uint8Array[];
}

export type BasisTranscoderFn = (
  ktx2Bytes: Uint8Array,
  header: Ktx2Header,
  caps: CompressedTextureCaps,
  srgb: boolean,
) => Promise<TranscodedKtx2Result | null>;

let registeredTranscoder: BasisTranscoderFn | null = null;

/** Register an optional Basis Universal / KTX2 WASM transcoder for supercompressed UASTC/ETC1S `.ktx2` files. */
export function registerBasisTranscoder(fn: BasisTranscoderFn | null): void {
  registeredTranscoder = fn;
}

export function detectCompressedTextureCaps(gl: WebGL2RenderingContext): CompressedTextureCaps {
  const astc = !!gl.getExtension('WEBGL_compressed_texture_astc');
  const bptc = !!gl.getExtension('EXT_texture_compression_bptc');
  const s3tc = !!(
    gl.getExtension('WEBGL_compressed_texture_s3tc') ||
    gl.getExtension('WEBKIT_WEBGL_compressed_texture_s3tc')
  );
  const etc2 = !!gl.getExtension('WEBGL_compressed_texture_etc');
  const rgtc = !!gl.getExtension('EXT_texture_compression_rgtc');
  const maxTextureSize = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 2048;

  const preferredLabel: CompressedTextureCaps['preferredLabel'] = astc
    ? 'astc'
    : bptc
      ? 'bc7'
      : s3tc
        ? 'bc3'
        : etc2
          ? 'etc2'
          : 'rgba8';

  return { astc, bptc, s3tc, etc2, rgtc, preferredLabel, maxTextureSize };
}

/** Validates the 12-byte KTX2 identifier and parses header + level index (80-byte fixed header + 24*N level table). */
export function parseKtx2Header(buffer: ArrayBuffer | Uint8Array): Ktx2Header | null {
  const bytes =
    buffer instanceof Uint8Array
      ? buffer
      : new Uint8Array(buffer);
  if (bytes.byteLength < 80) return null;
  for (let i = 0; i < KTX2_MAGIC.length; i++) {
    if (bytes[i] !== KTX2_MAGIC[i]) return null;
  }

  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const readU64Safe = (off: number): number => {
    const lo = dv.getUint32(off, true);
    const hi = dv.getUint32(off + 4, true);
    return hi === 0 ? lo : hi * 0x100000000 + lo;
  };

  const vkFormat = dv.getUint32(12, true);
  const typeSize = dv.getUint32(16, true);
  const pixelWidth = dv.getUint32(20, true);
  const pixelHeight = dv.getUint32(24, true);
  const pixelDepth = dv.getUint32(28, true);
  const layerCount = dv.getUint32(32, true);
  const faceCount = dv.getUint32(36, true);
  const rawLevelCount = dv.getUint32(40, true);
  const levelCount = Math.max(1, rawLevelCount);
  const supercompressionScheme = dv.getUint32(44, true);

  const dfdByteOffset = dv.getUint32(48, true);
  const dfdByteLength = dv.getUint32(52, true);
  const kvdByteOffset = dv.getUint32(56, true);
  const kvdByteLength = dv.getUint32(60, true);
  const sgdByteOffset = readU64Safe(64);
  const sgdByteLength = readU64Safe(72);

  if (pixelWidth === 0 || pixelHeight === 0) return null;
  const levelTableEnd = 80 + levelCount * 24;
  if (bytes.byteLength < levelTableEnd) return null;

  const levels: Ktx2Level[] = [];
  for (let i = 0; i < levelCount; i++) {
    const off = 80 + i * 24;
    const byteOffset = readU64Safe(off);
    const byteLength = readU64Safe(off + 8);
    const uncompressedByteLength = readU64Safe(off + 16);
    if (byteOffset + byteLength > bytes.byteLength) return null;
    levels.push({ byteOffset, byteLength, uncompressedByteLength });
  }

  return {
    vkFormat,
    typeSize,
    pixelWidth,
    pixelHeight,
    pixelDepth,
    layerCount,
    faceCount,
    levelCount,
    supercompressionScheme,
    dfdByteOffset,
    dfdByteLength,
    kvdByteOffset,
    kvdByteLength,
    sgdByteOffset,
    sgdByteLength,
    levels,
  };
}

/** Slices each mip level's raw payload out of a KTX2 byte buffer. */
export function extractKtx2Levels(bytes: Uint8Array, header: Ktx2Header): Uint8Array[] {
  return header.levels.map((lvl) =>
    bytes.subarray(lvl.byteOffset, lvl.byteOffset + lvl.byteLength),
  );
}

/** Maps uncompressed / GPU-native KTX2 VkFormats to WebGL2 internal formats when supported by this GPU. */
export function resolveNativeGlFormat(
  gl: WebGL2RenderingContext,
  vkFormat: number,
  caps: CompressedTextureCaps,
): { internalFormat: number; compressed: boolean } | null {
  switch (vkFormat) {
    case VK_FORMAT_R8G8B8A8_UNORM:
      return { internalFormat: gl.RGBA8, compressed: false };
    case VK_FORMAT_R8G8B8A8_SRGB:
      return { internalFormat: gl.SRGB8_ALPHA8, compressed: false };
    case VK_FORMAT_ASTC_4x4_UNORM_BLOCK: {
      if (!caps.astc) return null;
      const ext = gl.getExtension('WEBGL_compressed_texture_astc');
      return ext ? { internalFormat: ext.COMPRESSED_RGBA_ASTC_4x4_KHR, compressed: true } : null;
    }
    case VK_FORMAT_ASTC_4x4_SRGB_BLOCK: {
      if (!caps.astc) return null;
      const ext = gl.getExtension('WEBGL_compressed_texture_astc');
      return ext ? { internalFormat: ext.COMPRESSED_SRGB8_ALPHA8_ASTC_4x4_KHR, compressed: true } : null;
    }
    case VK_FORMAT_BC7_UNORM_BLOCK: {
      if (!caps.bptc) return null;
      const ext = gl.getExtension('EXT_texture_compression_bptc');
      return ext ? { internalFormat: ext.COMPRESSED_RGBA_BPTC_UNORM_EXT, compressed: true } : null;
    }
    case VK_FORMAT_BC7_SRGB_BLOCK: {
      if (!caps.bptc) return null;
      const ext = gl.getExtension('EXT_texture_compression_bptc');
      return ext ? { internalFormat: ext.COMPRESSED_SRGB_ALPHA_BPTC_UNORM_EXT, compressed: true } : null;
    }
    case VK_FORMAT_BC3_UNORM_BLOCK: {
      if (!caps.s3tc) return null;
      const ext = gl.getExtension('WEBGL_compressed_texture_s3tc');
      return ext ? { internalFormat: ext.COMPRESSED_RGBA_S3TC_DXT5_EXT, compressed: true } : null;
    }
    case VK_FORMAT_BC3_SRGB_BLOCK: {
      if (!caps.s3tc) return null;
      const ext = gl.getExtension('WEBGL_compressed_texture_s3tc_srgb');
      return ext ? { internalFormat: ext.COMPRESSED_SRGB_ALPHA_S3TC_DXT5_EXT, compressed: true } : null;
    }
    case VK_FORMAT_ETC2_R8G8B8A8_UNORM_BLOCK: {
      if (!caps.etc2) return null;
      const ext = gl.getExtension('WEBGL_compressed_texture_etc');
      return ext ? { internalFormat: ext.COMPRESSED_RGBA8_ETC2_EAC, compressed: true } : null;
    }
    case VK_FORMAT_ETC2_R8G8B8A8_SRGB_BLOCK: {
      if (!caps.etc2) return null;
      const ext = gl.getExtension('WEBGL_compressed_texture_etc');
      return ext ? { internalFormat: ext.COMPRESSED_SRGB8_ALPHA8_ETC2_EAC, compressed: true } : null;
    }
    default:
      return null;
  }
}

/**
 * Fetches an optional `.ktx2` file (returns `null` silently on 404 or missing HTML SPA fallback).
 * If native GPU-compressed or transcoded via `registerBasisTranscoder`, uploads level 0 directly into
 * a standalone WebGLTexture and returns it for immediate binding.
 */
export async function tryLoadKtx2Texture2D(
  gl: WebGL2RenderingContext,
  url: string,
  caps: CompressedTextureCaps,
  srgb = false,
): Promise<WebGLTexture | null> {
  if (typeof fetch === 'undefined') return null;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const ct = res.headers.get('content-type') || '';
    if (ct.includes('text/html')) return null; // SPA fallback returned index.html instead of a .ktx2 file
    const buf = await res.arrayBuffer();
    const bytes = new Uint8Array(buf);
    const header = parseKtx2Header(bytes);
    if (!header) return null;

    let internalFormat: number;
    let compressed: boolean;
    let levels: Uint8Array[];

    if (header.supercompressionScheme === 0 && header.vkFormat !== VK_FORMAT_UNDEFINED) {
      const resolved = resolveNativeGlFormat(gl, header.vkFormat, caps);
      if (!resolved) return null;
      internalFormat = resolved.internalFormat;
      compressed = resolved.compressed;
      levels = extractKtx2Levels(bytes, header);
    } else if (registeredTranscoder) {
      const transcoded = await registeredTranscoder(bytes, header, caps, srgb);
      if (!transcoded) return null;
      internalFormat = transcoded.glInternalFormat;
      compressed = transcoded.compressed;
      levels = transcoded.levels;
    } else {
      return null;
    }

    const tex = gl.createTexture();
    if (!tex) return null;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    let w = header.pixelWidth;
    let h = header.pixelHeight;
    for (let lvl = 0; lvl < levels.length; lvl++) {
      if (compressed) {
        gl.compressedTexImage2D(gl.TEXTURE_2D, lvl, internalFormat, w, h, 0, levels[lvl]);
      } else {
        gl.texImage2D(
          gl.TEXTURE_2D,
          lvl,
          internalFormat,
          w,
          h,
          0,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          levels[lvl],
        );
      }
      w = Math.max(1, w >> 1);
      h = Math.max(1, h >> 1);
    }
    if (levels.length === 1 && !compressed) {
      gl.generateMipmap(gl.TEXTURE_2D);
    }
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, levels.length > 1 || !compressed ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    return tex;
  } catch {
    return null;
  }
}
