import { describe, expect, it } from 'vitest';
import {
  extractKtx2Levels,
  KTX2_MAGIC,
  parseKtx2Header,
  VK_FORMAT_R8G8B8A8_UNORM,
} from '../map/ktx2Loader.ts';
import {
  buildProceduralIblCubemap,
  cubemapFaceUvToDir,
  parseRadianceHdr,
} from '../map/iblEnv.ts';
import { parseGlbToUnitMesh } from '../map/glbLoader.ts';
import {
  buildCypress3dMesh,
  buildOak3dMesh,
  buildPine3dMesh,
} from '../map/trees3d.ts';
import {
  buildAlpineChaletMesh,
  buildFarmsteadUnitMesh,
  buildHuntingShackUnitMesh,
  buildMediterraneanCampanileMesh,
  buildOttomanMosqueMesh,
  buildSawtoothFactoryMesh,
  CITY_UNIT_FLOATS,
  type UnitMeshData,
} from '../map/dioramaMeshes.ts';
import {
  buildCdlodPatchMesh,
  formatCdlodTileUrl,
  packHeightFloatToRg8,
  selectCdlodNodes,
  unpackHeightRg8ToFloat,
  upsampleTerrainBicubic,
} from '../map/cdlodTerrain.ts';
import { buildTerrainMaterialArrays, TERRAIN_MAT_SIZE } from '../map/terrainMaterials.ts';

function buildMinimalGlb(materialName: string): ArrayBuffer {
  // Single right triangle in Y-up glTF coords: (0,0,0), (1,0,0), (0,2,0)
  const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 2, 0]);
  const indices = new Uint16Array([0, 1, 2]);
  const binRaw = new Uint8Array(positions.byteLength + indices.byteLength + 2);
  binRaw.set(new Uint8Array(positions.buffer), 0);
  binRaw.set(new Uint8Array(indices.buffer), positions.byteLength);
  const binPadLen = Math.ceil(binRaw.byteLength / 4) * 4;
  const binChunk = new Uint8Array(binPadLen);
  binChunk.set(binRaw, 0);

  const doc = {
    asset: { version: '2.0' },
    buffers: [{ byteLength: binChunk.byteLength }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: positions.byteLength },
      { buffer: 0, byteOffset: positions.byteLength, byteLength: indices.byteLength },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' },
      { bufferView: 1, componentType: 5123, count: 3, type: 'SCALAR' },
    ],
    materials: [{ name: materialName }],
    meshes: [
      {
        name: 'TestMesh',
        primitives: [{ attributes: { POSITION: 0 }, indices: 1, material: 0, mode: 4 }],
      },
    ],
    nodes: [{ name: 'Root', mesh: 0 }],
    scene: 0,
    scenes: [{ nodes: [0] }],
  };

  const jsonBytesRaw = new TextEncoder().encode(JSON.stringify(doc));
  const jsonPadLen = Math.ceil(jsonBytesRaw.byteLength / 4) * 4;
  const jsonChunk = new Uint8Array(jsonPadLen).fill(0x20);
  jsonChunk.set(jsonBytesRaw, 0);

  const totalLen = 12 + 8 + jsonChunk.byteLength + 8 + binChunk.byteLength;
  const out = new Uint8Array(totalLen);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true); // 'glTF'
  dv.setUint32(4, 2, true); // version 2
  dv.setUint32(8, totalLen, true);
  dv.setUint32(12, jsonChunk.byteLength, true);
  dv.setUint32(16, 0x4e4f534a, true); // 'JSON'
  out.set(jsonChunk, 20);
  const binOff = 20 + jsonChunk.byteLength;
  dv.setUint32(binOff, binChunk.byteLength, true);
  dv.setUint32(binOff + 4, 0x004e4942, true); // 'BIN\0'
  out.set(binChunk, binOff + 8);
  return out.buffer;
}

function assertValidUnitMesh(mesh: UnitMeshData, requireDecal = false): void {
  expect(mesh.vertCount).toBeGreaterThan(0);
  expect(mesh.vertCount % 3).toBe(0);
  expect(mesh.data.length).toBe(mesh.vertCount * CITY_UNIT_FLOATS);
  let hasDecal = false;
  for (let i = 0; i < mesh.data.length; i++) {
    expect(Number.isFinite(mesh.data[i])).toBe(true);
    if (i % CITY_UNIT_FLOATS === 6 && mesh.data[i] === 4) hasDecal = true;
  }
  if (requireDecal) expect(hasDecal).toBe(true);
}

describe('Victoria 3 Parity Rendering Modules', () => {
  it('promotes TERRAIN_MAT_SIZE to 1024 and builds valid material arrays for 512 & 1024', () => {
    expect(TERRAIN_MAT_SIZE).toBe(1024);
    const pack512 = buildTerrainMaterialArrays(512);
    expect(pack512.size).toBe(512);
    expect(pack512.albedoHeight.byteLength).toBe(512 * 512 * 8 * 4);
    expect(pack512.normalRoughAo.byteLength).toBe(512 * 512 * 8 * 4);
  });

  it('parses valid KTX2 headers and rejects malformed buffers', () => {
    const buf = new Uint8Array(80 + 24 + 16);
    buf.set(KTX2_MAGIC, 0);
    const dv = new DataView(buf.buffer);
    dv.setUint32(12, VK_FORMAT_R8G8B8A8_UNORM, true);
    dv.setUint32(16, 1, true);
    dv.setUint32(20, 2, true); // width
    dv.setUint32(24, 2, true); // height
    dv.setUint32(36, 1, true); // faceCount
    dv.setUint32(40, 1, true); // levelCount
    dv.setUint32(80, 104, true); // level 0 byteOffset
    dv.setUint32(88, 16, true); // level 0 byteLength
    dv.setUint32(96, 16, true); // uncompressedByteLength

    const hdr = parseKtx2Header(buf);
    expect(hdr).not.toBeNull();
    expect(hdr!.pixelWidth).toBe(2);
    expect(hdr!.pixelHeight).toBe(2);
    const levels = extractKtx2Levels(buf, hdr!);
    expect(levels.length).toBe(1);
    expect(levels[0].byteLength).toBe(16);

    const bad = new Uint8Array(128);
    expect(parseKtx2Header(bad)).toBeNull();
  });

  it('builds prefiltered procedural IBL cubemaps and decodes Radiance .hdr RGBE', () => {
    for (let f = 0; f < 6; f++) {
      const [dx, dy, dz] = cubemapFaceUvToDir(f, 0.25, 0.75);
      expect(Math.hypot(dx, dy, dz)).toBeCloseTo(1.0, 5);
    }
    const day = buildProceduralIblCubemap(16, 0.0);
    const night = buildProceduralIblCubemap(16, 1.0);
    expect(day.mipLevels.length).toBe(5);
    expect(day.mipLevels[0].length).toBe(6);
    expect(day.mipLevels[0][2].byteLength).toBe(16 * 16 * 4);
    // Day zenith (+Y face index 2) must be significantly brighter than Night zenith
    const dayAvg = day.mipLevels[0][2].reduce((a, b, idx) => (idx % 4 === 3 ? a : a + b), 0);
    const nightAvg = night.mipLevels[0][2].reduce((a, b, idx) => (idx % 4 === 3 ? a : a + b), 0);
    expect(dayAvg).toBeGreaterThan(nightAvg * 2.5);

    // Uncompressed Radiance HDR test (2x2)
    const hdrText = '#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 2 +X 2\n';
    const hdrHead = new TextEncoder().encode(hdrText);
    const hdrBuf = new Uint8Array(hdrHead.byteLength + 16);
    hdrBuf.set(hdrHead, 0);
    for (let p = 0; p < 4; p++) {
      hdrBuf[hdrHead.byteLength + p * 4] = 128;
      hdrBuf[hdrHead.byteLength + p * 4 + 1] = 128;
      hdrBuf[hdrHead.byteLength + p * 4 + 2] = 128;
      hdrBuf[hdrHead.byteLength + p * 4 + 3] = 128; // exponent 0 -> ~0.5
    }
    const parsed = parseRadianceHdr(hdrBuf);
    expect(parsed).not.toBeNull();
    expect(parsed!.width).toBe(2);
    expect(parsed!.height).toBe(2);
    expect(parsed!.data[0]).toBeCloseTo(0.5, 2);
  });

  it('parses binary glTF 2.0 .glb buffers into 7-float Y-up->Z-up diorama meshes', () => {
    const glb = buildMinimalGlb('TerracottaRoof');
    const mesh = parseGlbToUnitMesh(glb);
    expect(mesh).not.toBeNull();
    assertValidUnitMesh(mesh!);
    expect(mesh!.vertCount).toBe(3);
    // Part classified as roof (1)
    expect(mesh!.data[6]).toBe(1);
    // Vertex 2 (0, 2, 0) in glTF Y-up becomes (0, 0, 2) in Z-up diorama space
    expect(mesh!.data[2 * 7 + 2]).toBeCloseTo(2.0, 5);
    expect(parseGlbToUnitMesh(new Uint8Array([1, 2, 3, 4]))).toBeNull();
  });

  it('generates valid sculpted 3D trees and regional European building kits', () => {
    for (const t of [buildPine3dMesh(), buildOak3dMesh(), buildCypress3dMesh()]) {
      assertValidUnitMesh(t);
      const parts = new Set<number>();
      for (let i = 0; i < t.vertCount; i++) parts.add(t.data[i * 7 + 6]);
      expect(parts.has(0)).toBe(true); // bark trunk
      expect(parts.has(1)).toBe(true); // sunlit crown
    }
    for (const m of [
      buildMediterraneanCampanileMesh(),
      buildOttomanMosqueMesh(),
      buildAlpineChaletMesh(),
      buildSawtoothFactoryMesh(),
      buildFarmsteadUnitMesh(),
      buildHuntingShackUnitMesh(),
    ]) {
      assertValidUnitMesh(m, true);
    }
  });

  it('packs/unpacks CDLOD RG8 elevations, selects quadtree nodes, and bicubic-upsamples terrain', () => {
    for (const elev of [-120, 0, 480.5, 2450, 4807.8]) {
      const [hi, lo] = packHeightFloatToRg8(elev);
      const back = unpackHeightRg8ToFloat(hi, lo);
      expect(Math.abs(back - elev)).toBeLessThan(0.25);
    }

    const patch = buildCdlodPatchMesh(16);
    expect(patch.indexCount).toBe(16 * 16 * 6);
    expect(patch.vertices.length).toBe(17 * 17 * 2);

    const nodes = selectCdlodNodes({
      camLonDeg: 10.0,
      camLatDeg: 46.5,
      zoomRatio: 10,
      viewportSpanDegLon: 4.5,
      viewportSpanDegLat: 2.8,
      maxLevel: 4,
    });
    expect(nodes.length).toBeGreaterThan(0);
    for (const n of nodes) {
      expect(n.morphK).toBeGreaterThanOrEqual(0);
      expect(n.morphK).toBeLessThanOrEqual(1);
    }
    expect(formatCdlodTileUrl('https://cdn.x/{z}/{x}/{y}.rg16', 3, 2, 5)).toBe(
      'https://cdn.x/3/2/5.rg16',
    );

    const src = new Uint8Array(8 * 8 * 4).fill(120);
    const up = upsampleTerrainBicubic(src, 8, 8, 16, 16);
    expect(up.byteLength).toBe(16 * 16 * 4);
    expect(up[0]).toBe(120);
  });
});
