/**
 * Offline baker for Meridian 1667's 512x384 4-Channel Euclidean SDF (TEXTURE12)
 * and Irregular Farmland ParcelMap (TEXTURE13).
 *
 * Eliminates ~65-100 ms of synchronous CPU Felzenszwalb-Huttenlocher EDT + Voronoi work
 * during initial map boot by writing lossless RGBA8 PNGs directly into `public/maps/`:
 *   - public/maps/europe-world-sdf.png
 *   - public/maps/europe-parcel-map.png
 *
 * Run via: `npx tsx scripts/bake-parcel-sdf.ts`
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { parseTerrainPackAsync } from '../src/map/pickBuffer.ts';
import { buildWorldParcelAndSdfTextures } from '../src/map/parcelSdfBuilder.ts';
import { RiverRenderer } from '../src/map/riverRenderer.ts';
import { resolveVerifiedRealCityCoord } from '../src/map/realCityCoords.ts';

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

function encodeRgbaPng(rgba: Uint8Array, width: number, height: number): Buffer {
  const stride = width * 4;
  const raw = Buffer.alloc(height * (1 + stride));
  for (let y = 0; y < height; y++) {
    raw[y * (1 + stride)] = 0; // filter None (fast decode & solid deflate compression)
    raw.set(rgba.subarray(y * stride, (y + 1) * stride), y * (1 + stride) + 1);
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
const terrainBuf = fs.readFileSync(path.join(mapsDir, 'europe-terrain.bin'));
const terrain = await parseTerrainPackAsync(
  terrainBuf.buffer.slice(terrainBuf.byteOffset, terrainBuf.byteOffset + terrainBuf.byteLength),
);
if (!terrain) {
  throw new Error('Failed to parse public/maps/europe-terrain.bin');
}

const graph = JSON.parse(fs.readFileSync(path.join(mapsDir, 'europe-graph.json'), 'utf8')) as {
  states: { id: number; name?: string; lon?: number; lat?: number; population?: number; isCapital?: boolean; isCityState?: boolean; capitalLon?: number; capitalLat?: number }[];
  rivers: { id: string; coords: [number, number][] }[];
};
const roadsJson = JSON.parse(fs.readFileSync(path.join(mapsDir, 'europe-roads.json'), 'utf8')) as {
  corridors: { points: [number, number][]; tier?: number }[];
};
const locsJson = JSON.parse(fs.readFileSync(path.join(mapsDir, 'europe-locations.json'), 'utf8')) as {
  locations: { id: number; stateId: number; name?: string; lon: number; lat: number; population?: number; isHub?: boolean }[];
};

const riverRenderer = new RiverRenderer(graph.rivers);
const rivers = riverRenderer.getGroundRiverPolylines();

// Match settlements closely to CityRenderer hubs (hubs/capitals across Europe states)
const settlements: { lon: number; lat: number; tier: number; radiusKm: number }[] = [];
const seenState = new Set<number>();
for (const l of locsJson.locations) {
  if (!l.isHub && seenState.has(l.stateId)) continue;
  const st = graph.states[l.stateId];
  const verified = l.name ? resolveVerifiedRealCityCoord(l.name) : null;
  const lon = verified ? verified[0] : l.lon;
  const lat = verified ? verified[1] : l.lat;
  const tier = st?.isCityState ? 3 : l.isHub ? 2 : 1;
  settlements.push({ lon, lat, tier, radiusKm: 9 + tier * 4.5 });
  seenState.add(l.stateId);
}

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
  width: 1024,
  height: 768,
});

const sdfPng = encodeRgbaPng(built.sdfRgba, built.width, built.height);
const parcelPng = encodeRgbaPng(built.parcelRgba, built.width, built.height);
const sdfOut = path.join(mapsDir, 'europe-world-sdf.png');
const parcelOut = path.join(mapsDir, 'europe-parcel-map.png');
fs.writeFileSync(sdfOut, sdfPng);
fs.writeFileSync(parcelOut, parcelPng);
console.log(
  `Baked ${built.width}x${built.height} in ${built.buildMs.toFixed(1)} ms | ` +
    `rivers=${rivers.length} roads=${roadsJson.corridors.length} settlements=${settlements.length}`,
);
console.log(`  europe-world-sdf.png:  ${(sdfPng.length / 1024).toFixed(1)} KB`);
console.log(`  europe-parcel-map.png: ${(parcelPng.length / 1024).toFixed(1)} KB`);
