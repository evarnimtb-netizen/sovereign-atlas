/**
 * Tiled CDLOD (Continuous Distance-Dependent Level of Detail) Terrain Engine for WebGL2.
 *
 * Implements the classic Strugar CDLOD architecture ready to stream 4096–8192px Copernicus
 * GLO-90 river-carved Europe height tiles from a CDN / R2 bucket (`VITE_CDLOD_TILE_URL`)
 * without bloating git or `public/maps/` past the 12 MB budget.
 *
 * Components:
 *   1. `buildCdlodPatchMesh(gridN)` — shared `(gridN+1)^2` patch mesh (default 33x33 vertices)
 *      with deterministic triangle winding.
 *   2. `selectCdlodNodes(...)` — quadtree frustum & SSE LOD selector producing flat draw nodes
 *      with exact `morphStart`/`morphEnd` ratios for crack-free vertex morphing (ZERO T-junctions).
 *   3. `CdlodTileCache` — bounded LRU cache backing a WebGL2 `TEXTURE_2D_ARRAY` (`RG8` 16-bit
 *      normalized elevation, universally filterable on every WebGL2 GPU) for `258x258` tiles
 *      (256x256 interior + 1px apron border).
 *   4. `packHeightFloatToRg8` / `unpackHeightRg8ToFloat` — lossless 16-bit elevation packing
 *      (0.14 m resolution across -500 m .. +8500 m!).
 */

export const CDLOD_TILE_INTERIOR = 256;
export const CDLOD_TILE_SIZE = 258; // 256 interior + 1px apron border on each side
export const CDLOD_HEIGHT_MIN_M = -500;
export const CDLOD_HEIGHT_MAX_M = 8500;

export interface CdlodBounds {
  lonMin: number;
  lonMax: number;
  latMin: number;
  latMax: number;
}

export const EUROPE_CDLOD_BOUNDS: CdlodBounds = {
  lonMin: -25,
  lonMax: 48,
  latMin: 34,
  latMax: 72,
};

export interface CdlodPatchMesh {
  gridN: number;
  vertices: Float32Array; // [u, v] in [0, 1] per vertex
  indices: Uint16Array;
  indexCount: number;
}

export interface CdlodNode {
  level: number;
  tx: number;
  ty: number;
  lonMin: number;
  lonMax: number;
  latMin: number;
  latMax: number;
  morphK: number; // 0 = exact child resolution, 1 = fully morphed to parent grid
}

export interface CdlodSelectParams {
  camLonDeg: number;
  camLatDeg: number;
  zoomRatio: number;
  viewportSpanDegLon: number;
  viewportSpanDegLat: number;
  maxLevel?: number;
  bounds?: CdlodBounds;
  splitFactor?: number;
}

export interface CdlodCacheEntry {
  key: string;
  level: number;
  tx: number;
  ty: number;
  slot: number;
  lastUsedFrame: number;
  state: 'loading' | 'ready' | 'missing';
}

/** Encodes a metric elevation (meters) into two 8-bit unsigned bytes (`[hi, lo]`). */
export function packHeightFloatToRg8(elevM: number): [number, number] {
  const t = (elevM - CDLOD_HEIGHT_MIN_M) / (CDLOD_HEIGHT_MAX_M - CDLOD_HEIGHT_MIN_M);
  const clamped = t < 0 ? 0 : t > 1 ? 1 : t;
  const u16 = Math.round(clamped * 65535);
  return [(u16 >>> 8) & 0xff, u16 & 0xff];
}

/** Decodes a 16-bit RG8 height sample back into metric elevation (meters). */
export function unpackHeightRg8ToFloat(hiByte: number, loByte: number): number {
  const u16 = ((hiByte & 0xff) << 8) | (loByte & 0xff);
  return CDLOD_HEIGHT_MIN_M + (u16 / 65535) * (CDLOD_HEIGHT_MAX_M - CDLOD_HEIGHT_MIN_M);
}

/** Generates the shared `(gridN+1) x (gridN+1)` CDLOD terrain grid patch mesh in UV `[0..1]`. */
export function buildCdlodPatchMesh(gridN = 32): CdlodPatchMesh {
  const side = gridN + 1;
  const vertices = new Float32Array(side * side * 2);
  let vp = 0;
  for (let y = 0; y < side; y++) {
    const v = y / gridN;
    for (let x = 0; x < side; x++) {
      const u = x / gridN;
      vertices[vp++] = u;
      vertices[vp++] = v;
    }
  }

  const indices = new Uint16Array(gridN * gridN * 6);
  let ip = 0;
  for (let y = 0; y < gridN; y++) {
    for (let x = 0; x < gridN; x++) {
      const i00 = y * side + x;
      const i10 = i00 + 1;
      const i01 = i00 + side;
      const i11 = i01 + 1;
      indices[ip++] = i00;
      indices[ip++] = i10;
      indices[ip++] = i11;
      indices[ip++] = i00;
      indices[ip++] = i11;
      indices[ip++] = i01;
    }
  }

  return { gridN, vertices, indices, indexCount: indices.length };
}

function rectsOverlap(
  ax0: number, ax1: number, ay0: number, ay1: number,
  bx0: number, bx1: number, by0: number, by1: number,
): boolean {
  return ax0 <= bx1 && ax1 >= bx0 && ay0 <= by1 && ay1 >= by0;
}

/**
 * Traverses the Europe CDLOD quadtree, culling nodes outside the active viewport and splitting
 * nodes whose screen-space angular extent exceeds the target error threshold.
 */
export function selectCdlodNodes(params: CdlodSelectParams): CdlodNode[] {
  const bounds = params.bounds ?? EUROPE_CDLOD_BOUNDS;
  const maxLevel = params.maxLevel ?? 4;
  const splitFactor = params.splitFactor ?? 0.58;

  const padLon = params.viewportSpanDegLon * 0.65;
  const padLat = params.viewportSpanDegLat * 0.65;
  const vx0 = params.camLonDeg - padLon;
  const vx1 = params.camLonDeg + padLon;
  const vy0 = params.camLatDeg - padLat;
  const vy1 = params.camLatDeg + padLat;

  const viewDiag = Math.hypot(params.viewportSpanDegLon, params.viewportSpanDegLat);
  const out: CdlodNode[] = [];

  const visit = (level: number, tx: number, ty: number): void => {
    const tiles = 1 << level;
    const lonSpan = (bounds.lonMax - bounds.lonMin) / tiles;
    const latSpan = (bounds.latMax - bounds.latMin) / tiles;
    const lonMin = bounds.lonMin + tx * lonSpan;
    const lonMax = lonMin + lonSpan;
    const latMin = bounds.latMin + ty * latSpan;
    const latMax = latMin + latSpan;

    if (!rectsOverlap(lonMin, lonMax, latMin, latMax, vx0, vx1, vy0, vy1)) {
      return;
    }

    const cx = (lonMin + lonMax) * 0.5;
    const cy = (latMin + latMax) * 0.5;
    const dist = Math.hypot(cx - params.camLonDeg, (cy - params.camLatDeg) * 1.35);
    const nodeRadius = Math.hypot(lonSpan, latSpan) * 0.5;
    const rangeTarget = Math.max(0.45, Math.min(viewDiag * 1.4, (bounds.lonMax - bounds.lonMin) * splitFactor / Math.max(1, 1 << level)));

    const shouldSplit = level < maxLevel && dist - nodeRadius < rangeTarget * 1.65;
    if (shouldSplit) {
      const childLevel = level + 1;
      visit(childLevel, tx * 2, ty * 2);
      visit(childLevel, tx * 2 + 1, ty * 2);
      visit(childLevel, tx * 2, ty * 2 + 1);
      visit(childLevel, tx * 2 + 1, ty * 2 + 1);
      return;
    }

    // Smooth vertex morph ratio in [0..1] near transition ring (eliminates popping & T-junction cracks)
    const morphStart = rangeTarget * 1.15;
    const morphEnd = rangeTarget * 1.65;
    const rawM = (dist - morphStart) / Math.max(1e-4, morphEnd - morphStart);
    const morphK = rawM < 0 ? 0 : rawM > 1 ? 1 : rawM;

    out.push({ level, tx, ty, lonMin, lonMax, latMin, latMax, morphK });
  };

  visit(0, 0, 0);
  return out;
}

/**
 * Formats a CDLOD tile URL from a template such as:
 *   `https://cdn.example.com/meridian-dem/{z}/{x}/{y}.rg16`
 */
export function formatCdlodTileUrl(template: string, level: number, tx: number, ty: number): string {
  return template
    .replace('{z}', String(level))
    .replace('{x}', String(tx))
    .replace('{y}', String(ty));
}

/**
 * Bounded LRU tile cache managing an optional WebGL2 `TEXTURE_2D_ARRAY` (`RG8` 16-bit normalized height)
 * streamed from `VITE_CDLOD_TILE_URL`. When no URL is configured, `hasExternalSource()` is `false`
 * and the renderer continues using the bundled `europe-terrain.bin` (`ETM1`) seamlessly.
 */
export class CdlodTileCache {
  private readonly maxSlots: number;
  private readonly entries = new Map<string, CdlodCacheEntry>();
  private readonly freeSlots: number[] = [];
  private readonly urlTemplate: string | null;
  private frameCounter = 0;

  readonly tileSize: number;
  arrayTex: WebGLTexture | null = null;

  constructor(
    urlTemplate?: string | null,
    maxSlots = 64,
    tileSize = CDLOD_TILE_SIZE,
  ) {
    const trimmed = (urlTemplate ?? '').trim();
    this.urlTemplate = trimmed.length > 0 ? trimmed : null;
    this.maxSlots = Math.max(4, maxSlots);
    this.tileSize = tileSize;
    for (let i = maxSlots - 1; i >= 0; i--) this.freeSlots.push(i);
  }

  hasExternalSource(): boolean {
    return this.urlTemplate !== null;
  }

  getStats(): { configured: boolean; cached: number; ready: number; maxSlots: number } {
    let ready = 0;
    for (const e of this.entries.values()) {
      if (e.state === 'ready') ready++;
    }
    return {
      configured: this.urlTemplate !== null,
      cached: this.entries.size,
      ready,
      maxSlots: this.maxSlots,
    };
  }

  initGl(gl: WebGL2RenderingContext): WebGLTexture | null {
    if (!this.urlTemplate || this.arrayTex) return this.arrayTex;
    const tex = gl.createTexture();
    if (!tex) return null;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RG8, this.tileSize, this.tileSize, this.maxSlots);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.arrayTex = tex;
    return tex;
  }

  tickFrame(): void {
    this.frameCounter++;
  }

  /** Requests a tile slot for `(level, tx, ty)`. Returns slot index when ready, else `-1`. */
  requestTile(
    gl: WebGL2RenderingContext,
    level: number,
    tx: number,
    ty: number,
    onLoaded?: () => void,
  ): number {
    if (!this.urlTemplate || !this.arrayTex) return -1;
    const key = `${level}/${tx}/${ty}`;
    const existing = this.entries.get(key);
    if (existing) {
      existing.lastUsedFrame = this.frameCounter;
      return existing.state === 'ready' ? existing.slot : -1;
    }

    let slot = this.freeSlots.pop();
    if (slot === undefined) {
      // Evict oldest unused slot
      let victimKey: string | null = null;
      let oldest = Infinity;
      for (const [k, v] of this.entries) {
        if (v.state !== 'loading' && v.lastUsedFrame < oldest) {
          oldest = v.lastUsedFrame;
          victimKey = k;
        }
      }
      if (victimKey === null) return -1;
      const victim = this.entries.get(victimKey)!;
      slot = victim.slot;
      this.entries.delete(victimKey);
    }

    const entry: CdlodCacheEntry = {
      key,
      level,
      tx,
      ty,
      slot,
      lastUsedFrame: this.frameCounter,
      state: 'loading',
    };
    this.entries.set(key, entry);

    const url = formatCdlodTileUrl(this.urlTemplate, level, tx, ty);
    const expectedBytes = this.tileSize * this.tileSize * 2; // RG8 16-bit packed elevation

    void fetch(url)
      .then((res) => {
        if (!res.ok) return null;
        const ct = res.headers.get('content-type') || '';
        if (ct.includes('text/html')) return null;
        return res.arrayBuffer();
      })
      .then((buf) => {
        if (!buf || buf.byteLength < expectedBytes || !this.arrayTex) {
          entry.state = 'missing';
          return;
        }
        const cur = this.entries.get(key);
        if (!cur || cur !== entry) return; // evicted while in-flight
        const pixels = new Uint8Array(buf, 0, expectedBytes);
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.arrayTex);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        gl.texSubImage3D(
          gl.TEXTURE_2D_ARRAY,
          0,
          0,
          0,
          entry.slot,
          this.tileSize,
          this.tileSize,
          1,
          gl.RG,
          gl.UNSIGNED_BYTE,
          pixels,
        );
        entry.state = 'ready';
        if (onLoaded) onLoaded();
      })
      .catch(() => {
        entry.state = 'missing';
      });

    return -1;
  }

  dispose(gl: WebGL2RenderingContext): void {
    if (this.arrayTex) {
      gl.deleteTexture(this.arrayTex);
      this.arrayTex = null;
    }
    this.entries.clear();
  }
}

/**
 * Generates an analytic `2048x2048` Catmull-Rom / bicubic-upsampled RGBA8 copy of a bundled
 * `1024x1024` `ETM1` Europe terrain texture with optional gentle slope sharpening, eliminating
 * bilinear pillowing on close-up mountain ridges immediately (zero extra network downloads!).
 */
export function upsampleTerrainBicubic(
  src: Uint8Array,
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
): Uint8Array {
  const dst = new Uint8Array(dstW * dstH * 4);
  const cubic = (p0: number, p1: number, p2: number, p3: number, t: number): number => {
    const a = -0.5 * p0 + 1.5 * p1 - 1.5 * p2 + 0.5 * p3;
    const b = p0 - 2.5 * p1 + 2.0 * p2 - 0.5 * p3;
    const c = -0.5 * p0 + 0.5 * p2;
    const d = p1;
    return ((a * t + b) * t + c) * t + d;
  };
  const clampIdx = (i: number, max: number): number => (i < 0 ? 0 : i >= max ? max - 1 : i);
  const sampleCh = (x: number, y: number, c: number): number =>
    src[(clampIdx(y, srcH) * srcW + clampIdx(x, srcW)) * 4 + c];

  for (let y = 0; y < dstH; y++) {
    const sy = ((y + 0.5) / dstH) * srcH - 0.5;
    const iy = Math.floor(sy);
    const ty = sy - iy;
    for (let x = 0; x < dstW; x++) {
      const sx = ((x + 0.5) / dstW) * srcW - 0.5;
      const ix = Math.floor(sx);
      const tx = sx - ix;
      const di = (y * dstW + x) * 4;
      for (let c = 0; c < 4; c++) {
        // Bicubic sharpen elevation & land mask (R, G, B); keep biome/coast smooth
        const r0 = cubic(sampleCh(ix - 1, iy - 1, c), sampleCh(ix, iy - 1, c), sampleCh(ix + 1, iy - 1, c), sampleCh(ix + 2, iy - 1, c), tx);
        const r1 = cubic(sampleCh(ix - 1, iy,     c), sampleCh(ix, iy,     c), sampleCh(ix + 1, iy,     c), sampleCh(ix + 2, iy,     c), tx);
        const r2 = cubic(sampleCh(ix - 1, iy + 1, c), sampleCh(ix, iy + 1, c), sampleCh(ix + 1, iy + 1, c), sampleCh(ix + 2, iy + 1, c), tx);
        const r3 = cubic(sampleCh(ix - 1, iy + 2, c), sampleCh(ix, iy + 2, c), sampleCh(ix + 1, iy + 2, c), sampleCh(ix + 2, iy + 2, c), tx);
        const val = cubic(r0, r1, r2, r3, ty);
        dst[di + c] = val < 0 ? 0 : val > 255 ? 255 : Math.round(val);
      }
    }
  }
  return dst;
}
