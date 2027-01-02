import { describe, expect, it } from 'vitest';
import {
  compressSaveBytes,
  decompressSaveBytes,
  isSaz1Bytes,
  SAVE_ZIP_MAGIC,
} from '../store/gameStore.ts';

describe('SAZ1 save compression roundtrip', () => {
  it('compresses with SAZ1 magic and roundtrips identically', async () => {
    const raw = new Uint8Array(64 * 1024);
    // Prefix with legacy SATL header so we verify inner save header survives intact
    raw.set([0x53, 0x41, 0x54, 0x4c], 0);
    for (let i = 4; i < raw.length; i++) {
      raw[i] = (i * 17) & 0x0f;
    }

    const compressed = await compressSaveBytes(raw);
    expect(isSaz1Bytes(compressed)).toBe(true);
    expect(compressed.subarray(0, 4)).toEqual(SAVE_ZIP_MAGIC);
    expect(compressed.byteLength).toBeLessThan(raw.byteLength / 4);

    const inflated = await decompressSaveBytes(compressed);
    expect(inflated.byteLength).toBe(raw.byteLength);
    expect(inflated).toEqual(raw);
  });

  it('passes legacy uncompressed SATL saves through unchanged', async () => {
    const legacy = new Uint8Array([0x53, 0x41, 0x54, 0x4c, 1, 2, 3, 4, 5]);
    expect(isSaz1Bytes(legacy)).toBe(false);
    const out = await decompressSaveBytes(legacy);
    expect(out).toEqual(legacy);
  });
});
