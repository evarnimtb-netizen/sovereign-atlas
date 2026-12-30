/**
 * Zero-dependency glTF 2.0 binary (`.glb`) mesh loader for custom Blender architectural kits.
 *
 * Converts authored `.glb` assets directly into Sovereign Atlas's unified 7-float vertex layout:
 *   [x, y, z, nx, ny, nz, part]
 * matching `dioramaMeshes.ts` (`part`: 0 = wall, 1 = roof, 2 = stone/plinth/chimney,
 * 3 = gilded finial/spire, 4 = ground decal).
 *
 * No external npm dependencies and no runtime overhead unless optional `.glb` files are placed
 * under `public/assets/models/` (or loaded via `tryLoadGlbUnitMesh`).
 */

import { CITY_UNIT_FLOATS, type UnitMeshData } from './dioramaMeshes';

const GLB_MAGIC = 0x46546c67; // 'glTF' little-endian
const GLB_CHUNK_JSON = 0x4e4f534a; // 'JSON'
const GLB_CHUNK_BIN = 0x004e4942; // 'BIN\0'

const COMP_BYTE = 5120;
const COMP_UBYTE = 5121;
const COMP_SHORT = 5122;
const COMP_USHORT = 5123;
const COMP_UINT = 5125;
const COMP_FLOAT = 5126;

interface GltfAccessor {
  bufferView?: number;
  byteOffset?: number;
  componentType: number;
  count: number;
  type: string;
}

interface GltfBufferView {
  buffer?: number;
  byteOffset?: number;
  byteLength: number;
  byteStride?: number;
}

interface GltfPrimitive {
  attributes: Record<string, number>;
  indices?: number;
  material?: number;
  mode?: number; // 4 = TRIANGLES (default)
}

interface GltfMesh {
  name?: string;
  primitives: GltfPrimitive[];
}

interface GltfMaterial {
  name?: string;
}

interface GltfNode {
  name?: string;
  mesh?: number;
  children?: number[];
  translation?: [number, number, number];
  scale?: [number, number, number];
  rotation?: [number, number, number, number]; // quaternion [x, y, z, w]
}

interface GltfDoc {
  asset?: { version?: string };
  accessors?: GltfAccessor[];
  bufferViews?: GltfBufferView[];
  meshes?: GltfMesh[];
  materials?: GltfMaterial[];
  nodes?: GltfNode[];
  scenes?: { nodes?: number[] }[];
  scene?: number;
}

function classifyPart(label: string | undefined): number {
  if (!label) return 0;
  const s = label.toLowerCase();
  if (s.includes('roof') || s.includes('tile') || s.includes('slate') || s.includes('dome') || s.includes('foliage') || s.includes('crown')) {
    return 1;
  }
  if (s.includes('gold') || s.includes('gild') || s.includes('spire') || s.includes('finial') || s.includes('lantern') || s.includes('crescent')) {
    return 3;
  }
  if (s.includes('decal') || s.includes('ground') || s.includes('shadow') || s.includes('skirt')) {
    return 4;
  }
  if (s.includes('plinth') || s.includes('stone') || s.includes('foundation') || s.includes('ashlar') || s.includes('chimney') || s.includes('bastion')) {
    return 2;
  }
  return 0;
}

function typeComponentCount(type: string): number {
  switch (type) {
    case 'SCALAR': return 1;
    case 'VEC2': return 2;
    case 'VEC3': return 3;
    case 'VEC4': return 4;
    case 'MAT4': return 16;
    default: return 0;
  }
}

function compByteSize(componentType: number): number {
  switch (componentType) {
    case COMP_BYTE:
    case COMP_UBYTE: return 1;
    case COMP_SHORT:
    case COMP_USHORT: return 2;
    case COMP_UINT:
    case COMP_FLOAT: return 4;
    default: return 0;
  }
}

function readScalar(dv: DataView, byteOffset: number, componentType: number): number {
  switch (componentType) {
    case COMP_FLOAT: return dv.getFloat32(byteOffset, true);
    case COMP_UINT: return dv.getUint32(byteOffset, true);
    case COMP_USHORT: return dv.getUint16(byteOffset, true);
    case COMP_SHORT: return dv.getInt16(byteOffset, true);
    case COMP_UBYTE: return dv.getUint8(byteOffset);
    case COMP_BYTE: return dv.getInt8(byteOffset);
    default: return 0;
  }
}

function readAccessorVec(
  doc: GltfDoc,
  bin: DataView,
  accessorIdx: number,
  out: Float32Array,
  expectedComponents: number,
): boolean {
  const acc = doc.accessors?.[accessorIdx];
  if (!acc || acc.bufferView === undefined) return false;
  const bv = doc.bufferViews?.[acc.bufferView];
  if (!bv) return false;
  const comps = typeComponentCount(acc.type);
  if (comps < expectedComponents) return false;
  const cBytes = compByteSize(acc.componentType);
  if (cBytes === 0) return false;

  const base = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
  const stride = bv.byteStride && bv.byteStride > 0 ? bv.byteStride : comps * cBytes;

  for (let i = 0; i < acc.count; i++) {
    const elemOff = base + i * stride;
    if (elemOff + comps * cBytes > bin.byteLength) return false;
    for (let c = 0; c < expectedComponents; c++) {
      out[i * expectedComponents + c] = readScalar(bin, elemOff + c * cBytes, acc.componentType);
    }
  }
  return true;
}

function applyQuat(q: [number, number, number, number], x: number, y: number, z: number): [number, number, number] {
  const [qx, qy, qz, qw] = q;
  const ix = qw * x + qy * z - qz * y;
  const iy = qw * y + qz * x - qx * z;
  const iz = qw * z + qx * y - qy * x;
  const iw = -qx * x - qy * y - qz * z;
  return [
    ix * qw + iw * -qx + iy * -qz - iz * -qy,
    iy * qw + iw * -qy + iz * -qx - ix * -qz,
    iz * qw + iw * -qz + ix * -qy - iy * -qx,
  ];
}

export interface GlbParseOptions {
  /** Convert glTF Y-up coordinates into Meridian 1667 Z-up diorama space (default: true). */
  yUpToZUp?: boolean;
  /** Uniform scale multiplier applied after node transforms (default: 1.0). */
  scale?: number;
}

export interface IndexedUnitMeshData extends UnitMeshData {
  indices: Uint16Array;
  indexCount: number;
}

/**
 * Deduplicates a flat `[x, y, z, nx, ny, nz, part]` triangle buffer into an indexed
 * `Uint16Array` mesh (falls back to `null` if vertex count exceeds `uint16` range).
 */
export function indexUnitMeshData(mesh: UnitMeshData): IndexedUnitMeshData | null {
  const src = mesh.data;
  const vertCount = mesh.vertCount;
  if (vertCount <= 0 || vertCount % 3 !== 0) return null;
  const uniqueMap = new Map<string, number>();
  const verts: number[] = [];
  const indices = new Uint16Array(vertCount);

  for (let i = 0; i < vertCount; i++) {
    const o = i * CITY_UNIT_FLOATS;
    const x = src[o], y = src[o + 1], z = src[o + 2];
    const nx = src[o + 3], ny = src[o + 4], nz = src[o + 5];
    const part = src[o + 6];
    // Quantize to ~0.1mm / 0.001 normal so welded corners collapse cleanly
    const key = `${Math.round(x * 1e4)},${Math.round(y * 1e4)},${Math.round(z * 1e4)},${Math.round(nx * 1e3)},${Math.round(ny * 1e3)},${Math.round(nz * 1e3)},${part}`;
    let idx = uniqueMap.get(key);
    if (idx === undefined) {
      idx = verts.length / CITY_UNIT_FLOATS;
      if (idx > 65535) return null;
      uniqueMap.set(key, idx);
      verts.push(x, y, z, nx, ny, nz, part);
    }
    indices[i] = idx;
  }
  return {
    data: new Float32Array(verts),
    vertCount: verts.length / CITY_UNIT_FLOATS,
    indices,
    indexCount: vertCount,
  };
}

/**
 * Parses a glTF 2.0 `.glb` ArrayBuffer directly into an indexed `Uint16Array` mesh
 * for `gl.drawElementsInstanced` (cuts vertex shader invocations & VRAM bandwidth).
 */
export function parseGlbToIndexedUnitMesh(
  buffer: ArrayBuffer | Uint8Array,
  opts: GlbParseOptions = {},
): IndexedUnitMeshData | null {
  const flat = parseGlbToUnitMesh(buffer, opts);
  if (!flat) return null;
  return indexUnitMeshData(flat);
}

/**
 * Parses a glTF 2.0 `.glb` ArrayBuffer into a flat non-indexed `UnitMeshData` buffer
 * compatible with `CITY_VS` / `CITY_SHADOW_VS`.
 */
export function parseGlbToUnitMesh(
  buffer: ArrayBuffer | Uint8Array,
  opts: GlbParseOptions = {},
): UnitMeshData | null {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  if (bytes.byteLength < 20) return null;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (dv.getUint32(0, true) !== GLB_MAGIC) return null;
  const version = dv.getUint32(4, true);
  if (version !== 2) return null;
  const declaredLen = dv.getUint32(8, true);
  if (declaredLen > bytes.byteLength) return null;

  let offset = 12;
  let jsonText: string | null = null;
  let binSlice: DataView | null = null;

  while (offset + 8 <= declaredLen) {
    const chunkLen = dv.getUint32(offset, true);
    const chunkType = dv.getUint32(offset + 4, true);
    offset += 8;
    if (offset + chunkLen > declaredLen) return null;
    if (chunkType === GLB_CHUNK_JSON) {
      const sub = bytes.subarray(offset, offset + chunkLen);
      jsonText = new TextDecoder('utf-8').decode(sub);
    } else if (chunkType === GLB_CHUNK_BIN) {
      binSlice = new DataView(bytes.buffer, bytes.byteOffset + offset, chunkLen);
    }
    offset += chunkLen;
  }

  if (!jsonText || !binSlice) return null;
  let doc: GltfDoc;
  try {
    doc = JSON.parse(jsonText) as GltfDoc;
  } catch {
    return null;
  }
  if (!doc.meshes || doc.meshes.length === 0) return null;

  const yUpToZUp = opts.yUpToZUp ?? true;
  const globalScale = opts.scale ?? 1.0;
  const out: number[] = [];

  const emitNode = (
    node: GltfNode | null,
    meshIdx: number,
  ): void => {
    const mesh = doc.meshes?.[meshIdx];
    if (!mesh) return;
    const t = node?.translation ?? [0, 0, 0];
    const s = node?.scale ?? [1, 1, 1];
    const q = node?.rotation ?? null;

    const xformPos = (x: number, y: number, z: number): [number, number, number] => {
      let px = x * s[0];
      let py = y * s[1];
      let pz = z * s[2];
      if (q) [px, py, pz] = applyQuat(q, px, py, pz);
      px += t[0];
      py += t[1];
      pz += t[2];
      if (yUpToZUp) {
        // glTF (x right, y up, z forward) -> Meridian diorama (x east, y north, z up)
        return [px * globalScale, -pz * globalScale, py * globalScale];
      }
      return [px * globalScale, py * globalScale, pz * globalScale];
    };

    const xformNrm = (nx: number, ny: number, nz: number): [number, number, number] => {
      let rx = nx;
      let ry = ny;
      let rz = nz;
      if (q) [rx, ry, rz] = applyQuat(q, rx, ry, rz);
      if (yUpToZUp) {
        const tmp = ry;
        ry = -rz;
        rz = tmp;
      }
      const len = Math.hypot(rx, ry, rz) || 1;
      return [rx / len, ry / len, rz / len];
    };

    for (const prim of mesh.primitives) {
      const mode = prim.mode ?? 4;
      if (mode !== 4) continue; // TRIANGLES only
      const posIdx = prim.attributes.POSITION;
      if (posIdx === undefined) continue;
      const posAcc = doc.accessors?.[posIdx];
      if (!posAcc || posAcc.count <= 0) continue;

      const posBuf = new Float32Array(posAcc.count * 3);
      if (!readAccessorVec(doc, binSlice!, posIdx, posBuf, 3)) continue;

      let nrmBuf: Float32Array | null = null;
      const nrmIdx = prim.attributes.NORMAL;
      if (nrmIdx !== undefined) {
        const tmpNrm = new Float32Array(posAcc.count * 3);
        if (readAccessorVec(doc, binSlice!, nrmIdx, tmpNrm, 3)) {
          nrmBuf = tmpNrm;
        }
      }

      const matName = prim.material !== undefined ? doc.materials?.[prim.material]?.name : undefined;
      const part = classifyPart(matName ?? node?.name ?? mesh.name);

      let triIndices: number[];
      if (prim.indices !== undefined) {
        const idxAcc = doc.accessors?.[prim.indices];
        if (!idxAcc || idxAcc.bufferView === undefined) continue;
        const idxBv = doc.bufferViews?.[idxAcc.bufferView];
        if (!idxBv) continue;
        const cBytes = compByteSize(idxAcc.componentType);
        const base = (idxBv.byteOffset ?? 0) + (idxAcc.byteOffset ?? 0);
        const stride = idxBv.byteStride && idxBv.byteStride > 0 ? idxBv.byteStride : cBytes;
        triIndices = new Array(idxAcc.count);
        for (let i = 0; i < idxAcc.count; i++) {
          const off = base + i * stride;
          if (off + cBytes > binSlice!.byteLength) {
            triIndices.length = i;
            break;
          }
          triIndices[i] = readScalar(binSlice!, off, idxAcc.componentType);
        }
      } else {
        triIndices = Array.from({ length: posAcc.count }, (_, i) => i);
      }

      const triCount = Math.floor(triIndices.length / 3);
      for (let ti = 0; ti < triCount; ti++) {
        const i0 = triIndices[ti * 3];
        const i1 = triIndices[ti * 3 + 1];
        const i2 = triIndices[ti * 3 + 2];
        if (i0 >= posAcc.count || i1 >= posAcc.count || i2 >= posAcc.count) continue;

        const p0 = xformPos(posBuf[i0 * 3], posBuf[i0 * 3 + 1], posBuf[i0 * 3 + 2]);
        const p1 = xformPos(posBuf[i1 * 3], posBuf[i1 * 3 + 1], posBuf[i1 * 3 + 2]);
        const p2 = xformPos(posBuf[i2 * 3], posBuf[i2 * 3 + 1], posBuf[i2 * 3 + 2]);

        let n0: [number, number, number];
        let n1: [number, number, number];
        let n2: [number, number, number];
        if (nrmBuf) {
          n0 = xformNrm(nrmBuf[i0 * 3], nrmBuf[i0 * 3 + 1], nrmBuf[i0 * 3 + 2]);
          n1 = xformNrm(nrmBuf[i1 * 3], nrmBuf[i1 * 3 + 1], nrmBuf[i1 * 3 + 2]);
          n2 = xformNrm(nrmBuf[i2 * 3], nrmBuf[i2 * 3 + 1], nrmBuf[i2 * 3 + 2]);
        } else {
          // Flat face normal fallback
          const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2];
          const vx = p2[0] - p0[0], vy = p2[1] - p0[1], vz = p2[2] - p0[2];
          let fnx = uy * vz - uz * vy;
          let fny = uz * vx - ux * vz;
          let fnz = ux * vy - uy * vx;
          const fl = Math.hypot(fnx, fny, fnz) || 1;
          fnx /= fl; fny /= fl; fnz /= fl;
          n0 = [fnx, fny, fnz];
          n1 = [fnx, fny, fnz];
          n2 = [fnx, fny, fnz];
        }

        out.push(
          p0[0], p0[1], p0[2], n0[0], n0[1], n0[2], part,
          p1[0], p1[1], p1[2], n1[0], n1[1], n1[2], part,
          p2[0], p2[1], p2[2], n2[0], n2[1], n2[2], part,
        );
      }
    }
  };

  if (doc.nodes && doc.nodes.length > 0) {
    for (const node of doc.nodes) {
      if (node.mesh !== undefined) emitNode(node, node.mesh);
    }
  } else {
    for (let mi = 0; mi < doc.meshes.length; mi++) {
      emitNode(null, mi);
    }
  }

  const vertCount = out.length / CITY_UNIT_FLOATS;
  if (vertCount === 0) return null;
  return { data: new Float32Array(out), vertCount };
}

/**
 * Fetches an optional `.glb` model from `url` and converts it into an indexed `Uint16Array` mesh.
 * Returns `null` silently on 404 or SPA HTML fallback so absent kits never emit console errors.
 */
export async function tryLoadGlbIndexedUnitMesh(
  url: string,
  opts: GlbParseOptions = {},
): Promise<IndexedUnitMeshData | null> {
  if (typeof fetch === 'undefined') return null;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const ct = res.headers.get('content-type') || '';
    if (ct.includes('text/html')) return null;
    const buf = await res.arrayBuffer();
    return parseGlbToIndexedUnitMesh(buf, opts);
  } catch {
    return null;
  }
}

/**
 * Fetches an optional `.glb` model from `url` and converts it into a `UnitMeshData` buffer.
 * Returns `null` silently on 404 or SPA HTML fallback so absent kits never emit console errors.
 */
export async function tryLoadGlbUnitMesh(
  url: string,
  opts: GlbParseOptions = {},
): Promise<UnitMeshData | null> {
  if (typeof fetch === 'undefined') return null;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const ct = res.headers.get('content-type') || '';
    if (ct.includes('text/html')) return null;
    const buf = await res.arrayBuffer();
    return parseGlbToUnitMesh(buf, opts);
  } catch {
    return null;
  }
}
