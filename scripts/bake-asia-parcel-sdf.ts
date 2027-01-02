/**
 * Offline baker for Meridian 1667's Asia 4-Channel Euclidean SDF
 * and Irregular Farmland ParcelMap.
 *
 * Mirrors `scripts/bake-parcel-sdf.ts` for the Asia pack (`public/maps/asia-terrain.bin`
 * bounds: lon 26..150, lat -11..62, 2048x1280 ETZ1), writing lossless RGBA8 PNGs into
 * `public/maps/`:
 *   - public/maps/asia-world-sdf.png
 *   - public/maps/asia-parcel-map.png
 *
 * Resolution 1024x640 matches the exact 1.6:1 aspect ratio of `asia-terrain.bin`
 * (2048x1280 -> 1:2 downsample). PNG Paeth row filtering is applied losslessly on the
 * smooth SDF gradients to stay comfortably under the 1.8 MB combined budget.
 *
 * Run via: `npx tsx scripts/bake-asia-parcel-sdf.ts`
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { parseTerrainPackAsync } from '../src/map/pickBuffer.ts';
import { buildWorldParcelAndSdfTextures } from '../src/map/parcelSdfBuilder.ts';
import { RiverRenderer } from '../src/map/riverRenderer.ts';

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Uint8Array): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcInput = Buffer.concat([typeBuf, Buffer.from(data)]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([len, typeBuf, Buffer.from(data), crcBuf]);
}

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function encodeRgbaPng(
  rgba: Uint8Array,
  width: number,
  height: number,
  filterType: 0 | 1 | 4 = 4,
): Buffer {
  const bpp = 4;
  const stride = width * bpp;
  const raw = Buffer.alloc(height * (1 + stride));
  for (let y = 0; y < height; y++) {
    const outOff = y * (1 + stride);
    raw[outOff] = filterType;
    const rowOff = y * stride;
    if (filterType === 0) {
      raw.set(rgba.subarray(rowOff, rowOff + stride), outOff + 1);
    } else if (filterType === 1) {
      for (let x = 0; x < stride; x++) {
        const cur = rgba[rowOff + x];
        const left = x >= bpp ? rgba[rowOff + x - bpp] : 0;
        raw[outOff + 1 + x] = (cur - left) & 0xff;
      }
    } else {
      const prevOff = (y - 1) * stride;
      for (let x = 0; x < stride; x++) {
        const cur = rgba[rowOff + x];
        const left = x >= bpp ? rgba[rowOff + x - bpp] : 0;
        const up = y > 0 ? rgba[prevOff + x] : 0;
        const upLeft = y > 0 && x >= bpp ? rgba[prevOff + x - bpp] : 0;
        raw[outOff + 1 + x] = (cur - paethPredictor(left, up, upLeft)) & 0xff;
      }
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', new Uint8Array(0)),
  ]);
}

const mapsDir = path.resolve('public/maps');
const terrainBuf = fs.readFileSync(path.join(mapsDir, 'asia-terrain.bin'));
const terrain = await parseTerrainPackAsync(
  terrainBuf.buffer.slice(terrainBuf.byteOffset, terrainBuf.byteOffset + terrainBuf.byteLength),
);
if (!terrain) {
  throw new Error('Failed to parse public/maps/asia-terrain.bin');
}

const graph = JSON.parse(fs.readFileSync(path.join(mapsDir, 'asia-graph.json'), 'utf8')) as {
  states: { id: number; name?: string; lon?: number; lat?: number; isCityState?: boolean }[];
  rivers: { id: string; coords: [number, number][] }[];
};
const roadsJson = JSON.parse(fs.readFileSync(path.join(mapsDir, 'asia-roads.json'), 'utf8')) as {
  corridors: { points: [number, number][]; tier?: number }[];
};
const locsJson = JSON.parse(fs.readFileSync(path.join(mapsDir, 'asia-locations.json'), 'utf8')) as {
  locations: { id: number; stateId: number; name?: string; lon: number; lat: number; isHub?: boolean; isCityState?: boolean }[];
};

const riverRenderer = new RiverRenderer(graph.rivers);
const rivers = riverRenderer.getGroundRiverPolylines();

// Match settlement anchors closely to Europe baker (one primary anchor per state; city-states at tier 3)
const settlements: { lon: number; lat: number; tier: number; radiusKm: number }[] = [];
const seenState = new Set<number>();
for (const l of locsJson.locations) {
  if (!l.isHub && seenState.has(l.stateId)) continue;
  const st = graph.states[l.stateId];
  const tier = st?.isCityState || l.isCityState ? 3 : l.isHub ? 2 : 1;
  settlements.push({ lon: l.lon, lat: l.lat, tier, radiusKm: 9 + tier * 4.5 });
  seenState.add(l.stateId);
}

const TARGET_WIDTH = 1024;
const TARGET_HEIGHT = 640; // Exact 1.6:1 match for 2048x1280 asia-terrain.bin

const built = buildWorldParcelAndSdfTextures({
  bounds: {
    minLon: terrain.minLon,
    maxLon: terrain.maxLon,
    minLat: terrain.minLat,
    maxLat: terrain.maxLat,
  },
  terrain,
  rivers,
  roads: roadsJson.corridors.map((c) => ({ points: c.points, tier: c.tier ?? 1 })),
  settlements,
  isInsideLake: (lon, lat) => riverRenderer.isInsideLake(lon, lat),
  width: TARGET_WIDTH,
  height: TARGET_HEIGHT,
  seed: 1667,
});

// Pick smallest lossless PNG encoding (filter 4 Paeth vs filter 1 Sub vs filter 0 None)
const encodeBest = (rgba: Uint8Array): { buf: Buffer; filter: number } => {
  const candidates: Array<{ buf: Buffer; filter: number }> = [
    { buf: encodeRgbaPng(rgba, built.width, built.height, 0), filter: 0 },
    { buf: encodeRgbaPng(rgba, built.width, built.height, 1), filter: 1 },
    { buf: encodeRgbaPng(rgba, built.width, built.height, 4), filter: 4 },
  ];
  candidates.sort((a, b) => a.buf.length - b.buf.length);
  return candidates[0];
};

const sdfBest = encodeBest(built.sdfRgba);
const parcelBest = encodeBest(built.parcelRgba);

const sdfOut = path.join(mapsDir, 'asia-world-sdf.png');
const parcelOut = path.join(mapsDir, 'asia-parcel-map.png');
fs.writeFileSync(sdfOut, sdfBest.buf);
fs.writeFileSync(parcelOut, parcelBest.buf);

// Coverage verification stats
const totalPx = built.width * built.height;
let riverNear = 0;
let roadNear = 0;
let settleNear = 0;
let coastWater = 0;
let parcelActive = 0;
for (let i = 0; i < totalPx; i++) {
  const o = i * 4;
  if (built.sdfRgba[o] < 255) riverNear++;
  if (built.sdfRgba[o + 1] < 255) roadNear++;
  if (built.sdfRgba[o + 2] < 255) settleNear++;
  if (built.sdfRgba[o + 3] === 0) coastWater++;
  if (built.parcelRgba[o] > 0) parcelActive++;
}

const combinedBytes = sdfBest.buf.length + parcelBest.buf.length;
console.log(
  `Baked Asia ${built.width}x${built.height} in ${built.buildMs.toFixed(1)} ms | ` +
    `bounds=[lon ${terrain.minLon}..${terrain.maxLon}, lat ${terrain.minLat}..${terrain.maxLat}] | ` +
    `rivers=${rivers.length} (${graph.rivers.length} Asia graph) roads=${roadsJson.corridors.length} settlements=${settlements.length}`,
);
console.log(
  `  asia-world-sdf.png:  ${sdfBest.buf.length} bytes (${(sdfBest.buf.length / 1024).toFixed(1)} KB, PNG filter=${sdfBest.filter})`,
);
console.log(
  `  asia-parcel-map.png: ${parcelBest.buf.length} bytes (${(parcelBest.buf.length / 1024).toFixed(1)} KB, PNG filter=${parcelBest.filter})`,
);
console.log(
  `  combined:            ${combinedBytes} bytes (${(combinedBytes / (1024 * 1024)).toFixed(3)} MB)`,
);
console.log(
  `  coverage: river<max=${((riverNear / totalPx) * 100).toFixed(2)}% (${riverNear}) | ` +
    `road<max=${((roadNear / totalPx) * 100).toFixed(2)}% (${roadNear}) | ` +
    `settle<max=${((settleNear / totalPx) * 100).toFixed(2)}% (${settleNear}) | ` +
    `water=${((coastWater / totalPx) * 100).toFixed(2)}% | ` +
    `parcelActive=${((parcelActive / totalPx) * 100).toFixed(2)}% (${parcelActive})`,
);
