/**
 * Losslessly compresses `ETM1` / `WTM1` terrain packs into planar Sub-filtered zlib
 * `ETZ1` / `WTZ1` packs (bit-exact RGBA, zero alpha-premultiplication loss).
 *
 * Usage: npx tsx scripts/compress-terrain.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { parseTerrainPackAsync } from '../src/map/pickBuffer.ts';

const MAPS_DIR = path.resolve('public/maps');

function encodeSubPlanar(rgba: Uint8Array, width: number, height: number): Buffer {
  const pxCount = width * height;
  const planar = Buffer.allocUnsafe(pxCount * 4);
  for (let c = 0; c < 4; c++) {
    const planeOff = c * pxCount;
    for (let y = 0; y < height; y++) {
      const rowOff = planeOff + y * width;
      const srcRow = (y * width) * 4 + c;
      let prev = 0;
      for (let x = 0; x < width; x++) {
        const val = rgba[srcRow + x * 4];
        planar[rowOff + x] = (val - prev) & 0xff;
        prev = val;
      }
    }
  }
  return zlib.deflateSync(planar, { level: 9 });
}

async function compressFile(filename: string): Promise<void> {
  const filePath = path.join(MAPS_DIR, filename);
  const raw = fs.readFileSync(filePath);
  const magic = raw.toString('ascii', 0, 4);
  if (magic === 'ETZ1' || magic === 'WTZ1') {
    console.log(`[skip] ${filename} already compressed (${magic}, ${(raw.byteLength / 1e6).toFixed(2)} MB)`);
    return;
  }
  if (magic !== 'ETM1' && magic !== 'WTM1') {
    throw new Error(`Unexpected magic "${magic}" in ${filename}`);
  }
  const width = raw.readUInt16LE(4);
  const height = raw.readUInt16LE(6);
  const rgba = new Uint8Array(raw.buffer, raw.byteOffset + 32, width * height * 4);
  const compressed = encodeSubPlanar(rgba, width, height);

  const out = Buffer.allocUnsafe(32 + compressed.byteLength);
  raw.copy(out, 0, 0, 32);
  out.write(magic === 'ETM1' ? 'ETZ1' : 'WTZ1', 0, 'ascii');
  compressed.copy(out, 32);

  // Bit-exact round-trip check using the exact browser/Node decoder
  const decoded = await parseTerrainPackAsync(
    out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength),
    magic,
  );
  if (decoded.rgba.byteLength !== rgba.byteLength) {
    throw new Error(`Length mismatch on ${filename}`);
  }
  for (let i = 0; i < rgba.byteLength; i++) {
    if (decoded.rgba[i] !== rgba[i]) {
      throw new Error(`Byte mismatch at ${i} on ${filename}: got ${decoded.rgba[i]} vs ${rgba[i]}`);
    }
  }

  fs.writeFileSync(filePath, out);
  console.log(
    `[ok] ${filename}: ${magic} ${(raw.byteLength / 1e6).toFixed(2)} MB -> ` +
      `${out.toString('ascii', 0, 4)} ${(out.byteLength / 1e6).toFixed(2)} MB ` +
      `(-${((1 - out.byteLength / raw.byteLength) * 100).toFixed(1)}%, bit-exact verified)`,
  );
}

await compressFile('europe-terrain.bin');
await compressFile('world-terrain.bin');
