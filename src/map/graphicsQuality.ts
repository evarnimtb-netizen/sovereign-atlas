/**
 * Graphics quality presets for Meridian 1667.
 *
 * - `high`: Full Retina diorama (1.25× DPR cap with auto 1.0× fallback, MSAA 2×/4×, SSAO, bloom, shadows, 3D hero trees).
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
  terrainMatSize: 1024 | 512;
  idleThrottleMs: number;
}

export const GRAPHICS_QUALITY_META: Record<GraphicsQuality, GraphicsQualityMeta> = {
  high: {
    label: 'High',
    short: 'High',
    hint: 'Full 3D diorama: shadows, SSAO, bloom, MSAA, 1024px terrain & 3D trees',
    dprCap: 1.25,
    msaa: true,
    ssao: true,
    bloom: true,
    shadows: true,
    shadowCooldownMs: 90,
    forestDensityCap: 1.0,
    tree3dMinZoom: 14.0,
    smoke: true,
    countryside: true,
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
    terrainMatSize: 512,
    idleThrottleMs: 140,
  },
};

export function detectDefaultGraphicsQuality(): GraphicsQuality {
  if (typeof document === 'undefined') return 'high';
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2', { powerPreference: 'low-power' });
    if (!gl) return 'low';
    const maxTex = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 0;
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = String(
      dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
    );
    const isSoftware = /swiftshader|llvmpipe|software|mesa offscreen/i.test(rendererStr);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    if (isSoftware || maxTex < 4096) return 'low';
  } catch {
    return 'high';
  }
  return 'high';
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
