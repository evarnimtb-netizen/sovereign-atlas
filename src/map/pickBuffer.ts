import { geoDistance, type GeoProjection } from 'd3-geo';

// Europe-cropped high-precision pick raster aligned 1:1 with ETM1 terrain bounds
export const PICK_WIDTH = 2048;
export const PICK_HEIGHT = 2048;
export const PICK_MIN_LON = -25.0;
export const PICK_MAX_LON = 48.0;
export const PICK_MIN_LAT = 34.0;
export const PICK_MAX_LAT = 72.0;

const HALF_PI = Math.PI * 0.5;
const RAD2DEG = 180 / Math.PI;

export interface EgmMeshData {
  version: number;
  vertexCount: number;
  triIndexCount: number;
  locBorderVertCount: number;
  stateBorderVertCount: number;
  coastBorderVertCount: number;
  locationCount: number;
  stateCount: number;
  vertices: Float32Array;       // vCount * 3 (unit sphere x,y,z)
  lonLat: Float32Array;         // vCount * 2 (lonRad, latRad)
  vertexLocId: Uint16Array;     // vCount
  vertexStateId: Uint16Array;   // vCount
  triIndices: Uint32Array;      // tCount
  locBorders: Float32Array;     // lbCount * 3
  stateBorders: Float32Array;   // sbCount * 3
  stateBorderPairs: Uint16Array;// (sbCount / 2) * 2 -> [stateA, stateB]
  coastBorders: Float32Array;   // cbCount * 3
}

export interface WcmMeshData {
  version: number;
  vertexCount: number;
  triIndexCount: number;
  coastBorderVertCount: number;
  vertices: Float32Array;       // vCount * 3
  triIndices: Uint32Array;      // tCount
  coastBorders: Float32Array;   // cbCount * 3
}

/**
 * Float64-computed RGBA8 terrain & bathymetry pack (`ETM1` Europe or `WTM1` World).
 *  - R: elevation / ocean bathymetry (0..63 abyss->shelf, 64..255 land 0..4800m)
 *  - G: pre-baked central-difference normal X (east), encoded 128 + nx*127
 *  - B: pre-baked central-difference normal Y (south/image-Y), encoded 128 + ny*127
 *  - A: biome / forest canopy density (0..255; low=arid/rock, high=dense forest)
 */
export interface TerrainPackData {
  magic: 'ETM1' | 'WTM1';
  width: number;
  height: number;
  seaLevel: number;
  minLon: number;
  maxLon: number;
  minLat: number;
  maxLat: number;
  rgba: Uint8Array;
}

export interface PickBounds {
  minLon: number;
  maxLon: number;
  minLat: number;
  maxLat: number;
}

export interface PickResult {
  locationId: number;
  stateId: number;
}

function align4(n: number): number {
  return (n + 3) & ~3;
}

/** Parses pre-baked `europe-terrain.bin` (`ETM1`) or `world-terrain.bin` (`WTM1`). */
export function parseTerrainPack(
  buffer: ArrayBuffer,
  expectedMagic?: 'ETM1' | 'WTM1',
): TerrainPackData {
  const dv = new DataView(buffer);
  const magic = String.fromCharCode(
    dv.getUint8(0),
    dv.getUint8(1),
    dv.getUint8(2),
    dv.getUint8(3),
  );
  if (magic !== 'ETM1' && magic !== 'WTM1') {
    throw new Error(`Invalid terrain pack magic: "${magic}" (expected "ETM1" or "WTM1")`);
  }
  if (expectedMagic && magic !== expectedMagic) {
    throw new Error(`Unexpected terrain pack magic: "${magic}" (expected "${expectedMagic}")`);
  }
  const width = dv.getUint16(4, true);
  const height = dv.getUint16(6, true);
  const seaLevel = dv.getUint8(8);
  const minLon = dv.getFloat32(16, true);
  const maxLon = dv.getFloat32(20, true);
  const minLat = dv.getFloat32(24, true);
  const maxLat = dv.getFloat32(28, true);
  const rgba = new Uint8Array(buffer, 32, width * height * 4);

  return { magic, width, height, seaLevel, minLon, maxLon, minLat, maxLat, rgba };
}

/**
 * Parses either raw `ETM1`/`WTM1` or lossless planar Sub-filtered zlib `ETZ1`/`WTZ1`
 * terrain packs via the native browser/Node `DecompressionStream('deflate')` API.
 * Always returns `magic: 'ETM1' | 'WTM1'` matching the logical terrain type.
 */
export async function parseTerrainPackAsync(
  buffer: ArrayBuffer,
  expectedMagic?: 'ETM1' | 'WTM1',
): Promise<TerrainPackData> {
  const dv = new DataView(buffer);
  const magic = String.fromCharCode(
    dv.getUint8(0),
    dv.getUint8(1),
    dv.getUint8(2),
    dv.getUint8(3),
  );
  if (magic === 'ETM1' || magic === 'WTM1') {
    return parseTerrainPack(buffer, expectedMagic);
  }
  if (magic !== 'ETZ1' && magic !== 'WTZ1') {
    throw new Error(`Invalid terrain pack magic: "${magic}" (expected ETM1/WTM1/ETZ1/WTZ1)`);
  }
  const logicalMagic: 'ETM1' | 'WTM1' = magic === 'ETZ1' ? 'ETM1' : 'WTM1';
  if (expectedMagic && logicalMagic !== expectedMagic) {
    throw new Error(`Unexpected terrain pack magic: "${logicalMagic}" (expected "${expectedMagic}")`);
  }
  const width = dv.getUint16(4, true);
  const height = dv.getUint16(6, true);
  const seaLevel = dv.getUint8(8);
  const minLon = dv.getFloat32(16, true);
  const maxLon = dv.getFloat32(20, true);
  const minLat = dv.getFloat32(24, true);
  const maxLat = dv.getFloat32(28, true);

  const compressed = new Uint8Array(buffer, 32);
  const ds = new DecompressionStream('deflate');
  const writer = ds.writable.getWriter();
  const writePromise = writer.write(compressed).then(() => writer.close());
  const planarBuf = await new Response(ds.readable).arrayBuffer();
  await writePromise;

  const pxCount = width * height;
  const planar = new Uint8Array(planarBuf);
  if (planar.byteLength !== pxCount * 4) {
    throw new Error(`Decoded ${magic} length ${planar.byteLength} !== expected ${pxCount * 4}`);
  }
  const rgba = new Uint8Array(pxCount * 4);
  for (let c = 0; c < 4; c++) {
    const planeOff = c * pxCount;
    for (let y = 0; y < height; y++) {
      const rowOff = planeOff + y * width;
      const dstRow = y * width * 4 + c;
      let prev = 0;
      for (let x = 0; x < width; x++) {
        const val = (planar[rowOff + x] + prev) & 0xff;
        rgba[dstRow + x * 4] = val;
        prev = val;
      }
    }
  }

  return { magic: logicalMagic, width, height, seaLevel, minLon, maxLon, minLat, maxLat, rgba };
}

/** Parses pre-baked `europe-globe-mesh.bin` (`EGM3` v1, little-endian, 36-byte header). */
export function parseEgmMesh(buffer: ArrayBuffer): EgmMeshData {
  const dv = new DataView(buffer);
  const magic = String.fromCharCode(
    dv.getUint8(0),
    dv.getUint8(1),
    dv.getUint8(2),
    dv.getUint8(3),
  );
  if (magic !== 'EGM3') {
    throw new Error(`Invalid europe-globe-mesh.bin magic: "${magic}" (expected "EGM3")`);
  }
  const version = dv.getUint32(4, true);
  const vertexCount = dv.getUint32(8, true);
  const triIndexCount = dv.getUint32(12, true);
  const locBorderVertCount = dv.getUint32(16, true);
  const stateBorderVertCount = dv.getUint32(20, true);
  const coastBorderVertCount = dv.getUint32(24, true);
  const locationCount = dv.getUint32(28, true);
  const stateCount = dv.getUint32(32, true);

  let off = 36;
  const vertices = new Float32Array(buffer, off, vertexCount * 3);
  off += vertexCount * 12;

  const lonLat = new Float32Array(buffer, off, vertexCount * 2);
  off += vertexCount * 8;

  const vertexLocId = new Uint16Array(buffer, off, vertexCount);
  off += align4(vertexCount * 2);

  const vertexStateId = new Uint16Array(buffer, off, vertexCount);
  off += align4(vertexCount * 2);

  const triIndices = new Uint32Array(buffer, off, triIndexCount);
  off += triIndexCount * 4;

  const locBorders = new Float32Array(buffer, off, locBorderVertCount * 3);
  off += locBorderVertCount * 12;

  const stateBorders = new Float32Array(buffer, off, stateBorderVertCount * 3);
  off += stateBorderVertCount * 12;

  const stateSegCount = stateBorderVertCount >> 1;
  const stateBorderPairs = new Uint16Array(buffer, off, stateSegCount * 2);
  off += align4(stateSegCount * 4);

  const coastBorders = new Float32Array(buffer, off, coastBorderVertCount * 3);

  return {
    version,
    vertexCount,
    triIndexCount,
    locBorderVertCount,
    stateBorderVertCount,
    coastBorderVertCount,
    locationCount,
    stateCount,
    vertices,
    lonLat,
    vertexLocId,
    vertexStateId,
    triIndices,
    locBorders,
    stateBorders,
    stateBorderPairs,
    coastBorders,
  };
}

/** Parses pre-baked `world-context-mesh.bin` (`WCM3` v1, little-endian, 20-byte header). */
export function parseWcmMesh(buffer: ArrayBuffer): WcmMeshData {
  const dv = new DataView(buffer);
  const magic = String.fromCharCode(
    dv.getUint8(0),
    dv.getUint8(1),
    dv.getUint8(2),
    dv.getUint8(3),
  );
  if (magic !== 'WCM3') {
    throw new Error(`Invalid world-context-mesh.bin magic: "${magic}" (expected "WCM3")`);
  }
  const version = dv.getUint32(4, true);
  const vertexCount = dv.getUint32(8, true);
  const triIndexCount = dv.getUint32(12, true);
  const coastBorderVertCount = dv.getUint32(16, true);

  let off = 20;
  const vertices = new Float32Array(buffer, off, vertexCount * 3);
  off += vertexCount * 12;

  const triIndices = new Uint32Array(buffer, off, triIndexCount);
  off += triIndexCount * 4;

  const coastBorders = new Float32Array(buffer, off, coastBorderVertCount * 3);

  return {
    version,
    vertexCount,
    triIndexCount,
    coastBorderVertCount,
    vertices,
    triIndices,
    coastBorders,
  };
}

/**
 * Static Europe-cropped 2048×2048 (`[-25°..48°E, 34°..72°N]`, ~1.8–2.2 km/px)
 * exact triangle-rasterized Location ID pick buffer (`Uint16Array`, `locId + 1`).
 */
export class LocationPickBuffer {
  private readonly width = PICK_WIDTH;
  private readonly height = PICK_HEIGHT;
  private readonly locIdsPlusOne: Uint16Array;
  private readonly locToState: Int16Array;
  private readonly minLon: number;
  private readonly maxLon: number;
  private readonly minLat: number;
  private readonly maxLat: number;
  private readonly invLonSpan: number;
  private readonly invLatSpan: number;

  constructor(mesh: EgmMeshData, bounds?: PickBounds) {
    this.minLon = bounds?.minLon ?? PICK_MIN_LON;
    this.maxLon = bounds?.maxLon ?? PICK_MAX_LON;
    this.minLat = bounds?.minLat ?? PICK_MIN_LAT;
    this.maxLat = bounds?.maxLat ?? PICK_MAX_LAT;
    this.invLonSpan = 1 / (this.maxLon - this.minLon);
    this.invLatSpan = 1 / (this.maxLat - this.minLat);
    this.locIdsPlusOne = new Uint16Array(this.width * this.height);
    this.locToState = new Int16Array(mesh.locationCount);
    this.locToState.fill(-1);
    this.rasterize(mesh);
  }

  private rasterize(mesh: EgmMeshData): void {
    const W = this.width;
    const H = this.height;
    const { lonLat, vertexLocId, vertexStateId, triIndices } = mesh;
    const out = this.locIdsPlusOne;

    const lonScale = W * this.invLonSpan;
    const latScale = H * this.invLatSpan;

    for (let v = 0; v < mesh.vertexCount; v++) {
      const lid = vertexLocId[v];
      if (lid < this.locToState.length) {
        this.locToState[lid] = vertexStateId[v];
      }
    }

    for (let i = 0; i < triIndices.length; i += 3) {
      const i0 = triIndices[i];
      const i1 = triIndices[i + 1];
      const i2 = triIndices[i + 2];

      const locId1 = vertexLocId[i0] + 1;

      const x0 = (lonLat[i0 * 2] * RAD2DEG - this.minLon) * lonScale;
      const y0 = (this.maxLat - lonLat[i0 * 2 + 1] * RAD2DEG) * latScale;
      const x1 = (lonLat[i1 * 2] * RAD2DEG - this.minLon) * lonScale;
      const y1 = (this.maxLat - lonLat[i1 * 2 + 1] * RAD2DEG) * latScale;
      const x2 = (lonLat[i2 * 2] * RAD2DEG - this.minLon) * lonScale;
      const y2 = (this.maxLat - lonLat[i2 * 2 + 1] * RAD2DEG) * latScale;

      const area = (x1 - x0) * (y2 - y0) - (y1 - y0) * (x2 - x0);
      if (Math.abs(area) < 1e-6) continue;
      const sign = area > 0 ? 1 : -1;

      let minX = Math.floor(Math.min(x0, x1, x2));
      let maxX = Math.ceil(Math.max(x0, x1, x2));
      let minY = Math.floor(Math.min(y0, y1, y2));
      let maxY = Math.ceil(Math.max(y0, y1, y2));

      if (maxX < 0 || minX >= W || maxY < 0 || minY >= H) continue;
      if (minX < 0) minX = 0;
      if (maxX >= W) maxX = W - 1;
      if (minY < 0) minY = 0;
      if (maxY >= H) maxY = H - 1;

      const e01x = (x1 - x0) * sign;
      const e01y = (y1 - y0) * sign;
      const e12x = (x2 - x1) * sign;
      const e12y = (y2 - y1) * sign;
      const e20x = (x0 - x2) * sign;
      const e20y = (y0 - y2) * sign;

      for (let py = minY; py <= maxY; py++) {
        const sy = py + 0.5;
        const rowOff = py * W;
        const dy0 = sy - y0;
        const dy1 = sy - y1;
        const dy2 = sy - y2;
        for (let px = minX; px <= maxX; px++) {
          const sx = px + 0.5;
          const w0 = e01x * dy0 - e01y * (sx - x0);
          if (w0 < -1e-4) continue;
          const w1 = e12x * dy1 - e12y * (sx - x1);
          if (w1 < -1e-4) continue;
          const w2 = e20x * dy2 - e20y * (sx - x2);
          if (w2 < -1e-4) continue;
          out[rowOff + px] = locId1;
        }
      }
    }
  }

  pick(
    screenX: number,
    screenY: number,
    projection: GeoProjection,
    centerLonLat: [number, number],
    sphereRadiusPx: number,
    viewportW: number,
    viewportH: number,
  ): PickResult | null {
    const dx = screenX - viewportW * 0.5;
    const dy = screenY - viewportH * 0.5;
    if (dx * dx + dy * dy > sphereRadiusPx * sphereRadiusPx) return null;

    const lonLat = projection.invert?.([screenX, screenY]);
    if (!lonLat || !Number.isFinite(lonLat[0]) || !Number.isFinite(lonLat[1])) {
      return null;
    }

    if (geoDistance(lonLat, centerLonLat) > HALF_PI + 1e-4) {
      return null;
    }

    return this.pickLonLat(lonLat[0], lonLat[1]);
  }

  pickLonLat(lon: number, lat: number): PickResult | null {
    if (
      lon < this.minLon ||
      lon > this.maxLon ||
      lat < this.minLat ||
      lat > this.maxLat
    ) {
      return null;
    }
    let px = Math.floor((lon - this.minLon) * this.invLonSpan * this.width);
    let py = Math.floor((this.maxLat - lat) * this.invLatSpan * this.height);
    if (px < 0) px = 0;
    else if (px >= this.width) px = this.width - 1;
    if (py < 0) py = 0;
    else if (py >= this.height) py = this.height - 1;

    const id1 = this.locIdsPlusOne[py * this.width + px];
    if (id1 === 0) return null;
    const locationId = id1 - 1;
    const stateId = this.locToState[locationId];
    if (stateId < 0) return null;
    return { locationId, stateId };
  }
}
