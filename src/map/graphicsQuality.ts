/**
 * Graphics quality presets for Meridian 1667.
 *
 * - `high`: Full Retina diorama (1.0× DPR cap for zero mid-play FBO realloc stutters, MSAA 2×/4×, SSAO, bloom, shadows, 3D hero trees).
 * - `balanced`: Thermal/battery-friendly laptop preset (1.0× DPR cap, MSAA 2×, no SSAO, reduced forest overlap, 140 ms shadow cooldown).
 * - `low`: Low-Tier PC / integrated GPU preset (0.85× DPR cap, zero MSAA, no post-FX FBO, no shadow map, 512px terrain arrays,
 *          38% forest density, crisp foliage cards without heavy 3D branching tree meshes, no smoke/countryside extras).
 */

export type GraphicsQuality = 'high' | 'balanced' | 'low';

export const GRAPHICS_QUALITY_STORAGE_KEY = 'sa_graphics_quality_v1';

export const GRAPHICS_QUALITY_ORDER: readonly GraphicsQuality[] = ['high', 'balanced', 'low'];

export interface GraphicsQualityMeta {
  label: string;
  short: string;
  hint: string;
  dprCap: number;
  msaa: boolean;
  ssao: boolean;
  bloom: boolean;
  shadows: boolean;
  shadowCooldownMs: number;
  forestDensityCap: number;
  tree3dMinZoom: number;
  smoke: boolean;
  countryside: boolean;
  clouds: boolean;
  ambientLevel: 'off' | 'light' | 'full';
  terrainMatSize: 1024 | 512;
  idleThrottleMs: number;
}

export const GRAPHICS_QUALITY_META: Record<GraphicsQuality, GraphicsQualityMeta> = {
  high: {
    label: 'High',
    short: 'High',
    hint: 'Full 3D diorama: shadows, SSAO, bloom, MSAA, 1024px terrain & 3D trees',
    dprCap: 1.0,
    msaa: true,
    ssao: true,
    bloom: true,
    shadows: true,
    shadowCooldownMs: 115,
    forestDensityCap: 1.0,
    tree3dMinZoom: 14.0,
    smoke: true,
    countryside: true,
    clouds: true,
    ambientLevel: 'full',
    terrainMatSize: 1024,
    idleThrottleMs: 65,
  },
  balanced: {
    label: 'Balanced',
    short: 'Balanced',
    hint: 'Cool & quiet for laptops: 1.0× DPR, no SSAO, lighter forests & shadows',
    dprCap: 1.0,
    msaa: true,
    ssao: false,
    bloom: true,
    shadows: true,
    shadowCooldownMs: 140,
    forestDensityCap: 0.72,
    tree3dMinZoom: 18.0,
    smoke: true,
    countryside: true,
    clouds: true,
    ambientLevel: 'light',
    terrainMatSize: 1024,
    idleThrottleMs: 85,
  },
  low: {
    label: 'Low-Tier PC',
    short: 'Low PC',
    hint: 'Max FPS on older/integrated GPUs: no MSAA, shadows, post-FX, or 3D trees; 512px terrain',
    dprCap: 0.85,
    msaa: false,
    ssao: false,
    bloom: false,
    shadows: false,
    shadowCooldownMs: 400,
    forestDensityCap: 0.38,
    tree3dMinZoom: Infinity,
    smoke: false,
    countryside: false,
    clouds: false,
    ambientLevel: 'off',
    terrainMatSize: 512,
    idleThrottleMs: 140,
  },
};

export interface HardwareFacts {
  webgl2: boolean;
  renderer: string | null;
  maxTextureSize: number;
  maxRenderbufferSize: number;
  maxTextureImageUnits: number;
  maxVertexUniformVectors: number;
  cores: number | null;
  memoryGb: number | null;
}

export interface HardwareProfile extends HardwareFacts {
  recommended: GraphicsQuality;
  /** True when the device is likely too weak for High/Balanced and Low-Tier PC is recommended. */
  isWeak: boolean;
  /** Short, player-facing explanation of why a lower preset is recommended (or null for High). */
  reason: string | null;
}

const SOFTWARE_RENDERER_RE =
  /swiftshader|llvmpipe|software|mesa offscreen|microsoft basic render|angle.*basic render|\bwarp\b/i;

// Known legacy/entry-level GPUs that struggle with the full 3D diorama even at reduced DPR.
// Explicitly avoids matching Apple M-series ("Apple M1/M2/M3/M4") or generic Safari "Apple GPU".
const WEAK_GPU_RE =
  /intel.*\b(hd graphics\s*(2\d{3}|3\d{3}|4\d{3}|5[0-5]\d{2}|gma)|gma\s*\d+|bay\s*trail|cherry\s*trail|apollo\s*lake|gemini\s*lake|jasper\s*lake|atom)\b|\bintel\(r\)\s*hd\s*graphics\s*$|radeon\s*(r[2-5]\b|hd\s*[2-7]\d{3}\b)|geforce\s*(gt\s*(2\d{2}|3\d{2}|4\d{2}|5\d{2}|6\d{2}|7[0-4]0)\b|(8[1-4]0|9[1-4]0)m\b|nvs\b|ion\b|\b[6-9]\d{3}\s*gt?\b)|mali-(4\d\d|t[6-8]\d\d|g31|g51|g52)\b|adreno\s*(2\d\d|3\d\d|4\d\d|5\d\d)\b|powervr|videocore/i;

// Modest integrated / laptop GPUs that run smoothly on Balanced without needing Low-Tier PC warnings.
const MODEST_GPU_RE =
  /intel.*\b(uhd\s*graphics|iris(\s*(plus|pro|xe))?|hd graphics\s*6\d{2})\b|radeon\s*(vega\s*[3-8]\b|\(tm\)\s*graphics\b|\bgraphics\b(?!.*\brx\b))|geforce\s*mx\d{3}\b/i;

/** Pure hardware classification helper (easy to unit-test without a real GPU). */
export function classifyHardware(facts: HardwareFacts): HardwareProfile {
  const rendererStr = (facts.renderer ?? '').trim();

  if (!facts.webgl2) {
    return {
      ...facts,
      recommended: 'low',
      isWeak: true,
      reason: 'WebGL2 is unavailable on this browser or GPU',
    };
  }

  if (rendererStr && SOFTWARE_RENDERER_RE.test(rendererStr)) {
    return {
      ...facts,
      recommended: 'low',
      isWeak: true,
      reason: 'Software graphics rendering detected (no hardware GPU)',
    };
  }

  if (
    facts.maxTextureSize < 4096 ||
    facts.maxRenderbufferSize < 4096 ||
    facts.maxTextureImageUnits < 16 ||
    facts.maxVertexUniformVectors < 256
  ) {
    return {
      ...facts,
      recommended: 'low',
      isWeak: true,
      reason: 'Limited GPU texture or shader capacity detected',
    };
  }

  if (rendererStr && WEAK_GPU_RE.test(rendererStr)) {
    return {
      ...facts,
      recommended: 'low',
      isWeak: true,
      reason: 'Older or entry-level integrated GPU detected',
    };
  }

  if (facts.memoryGb !== null && facts.memoryGb <= 2) {
    return {
      ...facts,
      recommended: 'low',
      isWeak: true,
      reason: `Low system memory detected (${facts.memoryGb} GB)`,
    };
  }

  if (facts.cores !== null && facts.cores <= 2) {
    return {
      ...facts,
      recommended: 'low',
      isWeak: true,
      reason: `Low CPU core count detected (${facts.cores} cores)`,
    };
  }

  if (
    facts.memoryGb !== null &&
    facts.memoryGb <= 4 &&
    facts.cores !== null &&
    facts.cores <= 4
  ) {
    return {
      ...facts,
      recommended: 'low',
      isWeak: true,
      reason: `Limited memory and CPU (${facts.memoryGb} GB RAM, ${facts.cores} cores)`,
    };
  }

  if (facts.memoryGb !== null && facts.memoryGb <= 4) {
    return {
      ...facts,
      recommended: 'balanced',
      isWeak: false,
      reason: `Modest system memory (${facts.memoryGb} GB RAM) — Balanced recommended`,
    };
  }

  if (rendererStr && MODEST_GPU_RE.test(rendererStr)) {
    return {
      ...facts,
      recommended: 'balanced',
      isWeak: false,
      reason: 'Integrated or laptop GPU detected — Balanced recommended',
    };
  }

  return {
    ...facts,
    recommended: 'high',
    isWeak: false,
    reason: null,
  };
}

let cachedProfile: HardwareProfile | null = null;

/** Lightweight, one-shot hardware probe. Does NOT load the map or leak a WebGL context. */
export function detectHardwareProfile(): HardwareProfile {
  if (cachedProfile) return cachedProfile;

  const nav = typeof navigator !== 'undefined' ? (navigator as Navigator & { deviceMemory?: number }) : null;
  const cores =
    nav && typeof nav.hardwareConcurrency === 'number' && Number.isFinite(nav.hardwareConcurrency)
      ? nav.hardwareConcurrency
      : null;
  const memoryGb =
    nav && typeof nav.deviceMemory === 'number' && Number.isFinite(nav.deviceMemory)
      ? nav.deviceMemory
      : null;

  if (typeof document === 'undefined') {
    cachedProfile = classifyHardware({
      webgl2: true,
      renderer: null,
      maxTextureSize: 8192,
      maxRenderbufferSize: 8192,
      maxTextureImageUnits: 16,
      maxVertexUniformVectors: 1024,
      cores,
      memoryGb,
    });
    return cachedProfile;
  }

  try {
    const probe = document.createElement('canvas');
    probe.width = 1;
    probe.height = 1;
    const gl = probe.getContext('webgl2', { powerPreference: 'low-power' });
    if (!gl) {
      cachedProfile = classifyHardware({
        webgl2: false,
        renderer: null,
        maxTextureSize: 0,
        maxRenderbufferSize: 0,
        maxTextureImageUnits: 0,
        maxVertexUniformVectors: 0,
        cores,
        memoryGb,
      });
      return cachedProfile;
    }

    const maxTextureSize = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 0;
    const maxRenderbufferSize = Number(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE)) || 0;
    const maxTextureImageUnits = Number(gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS)) || 0;
    const maxVertexUniformVectors = Number(gl.getParameter(gl.MAX_VERTEX_UNIFORM_VECTORS)) || 0;
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = String(
      dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
    );
    gl.getExtension('WEBGL_lose_context')?.loseContext();

    cachedProfile = classifyHardware({
      webgl2: true,
      renderer,
      maxTextureSize,
      maxRenderbufferSize,
      maxTextureImageUnits,
      maxVertexUniformVectors,
      cores,
      memoryGb,
    });
    return cachedProfile;
  } catch {
    cachedProfile = classifyHardware({
      webgl2: true,
      renderer: null,
      maxTextureSize: 8192,
      maxRenderbufferSize: 8192,
      maxTextureImageUnits: 16,
      maxVertexUniformVectors: 1024,
      cores,
      memoryGb,
    });
    return cachedProfile;
  }
}

export function detectDefaultGraphicsQuality(): GraphicsQuality {
  return detectHardwareProfile().recommended;
}

export function hasSavedGraphicsQuality(): boolean {
  try {
    const raw = localStorage.getItem(GRAPHICS_QUALITY_STORAGE_KEY);
    return raw === 'high' || raw === 'balanced' || raw === 'low';
  } catch {
    return false;
  }
}

export function loadGraphicsQuality(): GraphicsQuality {
  try {
    const raw = localStorage.getItem(GRAPHICS_QUALITY_STORAGE_KEY);
    if (raw === 'high' || raw === 'balanced' || raw === 'low') return raw;
  } catch {
    // ignore storage errors
  }
  return detectDefaultGraphicsQuality();
}

export function saveGraphicsQuality(q: GraphicsQuality): void {
  try {
    localStorage.setItem(GRAPHICS_QUALITY_STORAGE_KEY, q);
  } catch {
    // ignore storage quota errors
  }
}
