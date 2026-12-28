import { describe, expect, it } from 'vitest';
import {
  buildWorldParcelAndSdfTextures,
  DEFAULT_PARCEL_SDF_HEIGHT,
  DEFAULT_PARCEL_SDF_WIDTH,
  type SdfPolylineLike,
  type SdfSettlementLike,
} from '../map/parcelSdfBuilder.ts';
import type { TerrainPackData } from '../map/pickBuffer.ts';

/**
 * Builds a deterministic synthetic European-scale ETM1 terrain pack containing:
 *  - Western Atlantic ocean (lon < -2°)
 *  - Southern Mediterranean sea (lat < 39°)
 *  - Central lowland plains (France / Germany / Poland)
 *  - Steep Alpine mountain massif (lon 6°..16°, lat 45.5°..47.5°, high elevation + steep normals)
 *  - Inland Lake Geneva pocket
 */
function buildSyntheticEuropeTerrain(): TerrainPackData {
  const width = 256;
  const height = 192;
  const seaLevel = 64;
  const minLon = -10;
  const maxLon = 30;
  const minLat = 36;
  const maxLat = 60;
  const rgba = new Uint8Array(width * height * 4);

  for (let y = 0; y < height; y++) {
    const lat = maxLat - ((y + 0.5) / height) * (maxLat - minLat);
    for (let x = 0; x < width; x++) {
      const lon = minLon + ((x + 0.5) / width) * (maxLon - minLon);
      const p = (y * width + x) * 4;

      // Atlantic ocean on west & Mediterranean sea on south
      const isOcean = lon < -2.0 || lat < 39.0;
      if (isOcean) {
        rgba[p] = 32; // below seaLevel
        rgba[p + 1] = 128;
        rgba[p + 2] = 128;
        rgba[p + 3] = 0;
        continue;
      }

      // Steep Alpine ridge around (10.5°E, 46.5°N)
      const dxAlps = (lon - 10.5) / 3.8;
      const dyAlps = (lat - 46.5) / 1.1;
      const alpsR2 = dxAlps * dxAlps + dyAlps * dyAlps;
      const alpsH = Math.exp(-alpsR2 * 1.45);

      // Gentle lowland rolling hills elsewhere
      const lowland = 0.04 + 0.03 * Math.sin(lon * 0.4) * Math.cos(lat * 0.4);
      const elevNorm = Math.min(1.0, lowland + alpsH * 0.85);
      const eByte = Math.min(255, Math.round(seaLevel + 2 + elevNorm * (255 - seaLevel - 2)));

      // Analytic normal derivative of the Alpine dome
      const dHdx = alpsH * (-2.9 * dxAlps / 3.8);
      const dHdy = alpsH * (-2.9 * dyAlps / 1.1);
      const nx = Math.max(-1, Math.min(1, dHdx * 1.6));
      const ny = Math.max(-1, Math.min(1, -dHdy * 1.6));

      rgba[p] = eByte;
      rgba[p + 1] = Math.round(128 + nx * 127);
      rgba[p + 2] = Math.round(128 + ny * 127);
      rgba[p + 3] = 95; // Moderate woodland canopy
    }
  }

  return {
    magic: 'ETM1',
    width,
    height,
    seaLevel,
    minLon,
    maxLon,
    minLat,
    maxLat,
    rgba,
  };
}

function sampleRgba(
  buf: Uint8Array,
  width: number,
  height: number,
  bounds: { minLon: number; maxLon: number; minLat: number; maxLat: number },
  lon: number,
  lat: number,
): [number, number, number, number] {
  const x = Math.min(
    width - 1,
    Math.max(0, Math.floor(((lon - bounds.minLon) / (bounds.maxLon - bounds.minLon)) * width)),
  );
  const y = Math.min(
    height - 1,
    Math.max(0, Math.floor(((bounds.maxLat - lat) / (bounds.maxLat - bounds.minLat)) * height)),
  );
  const p = (y * width + x) * 4;
  return [buf[p], buf[p + 1], buf[p + 2], buf[p + 3]];
}

describe('4-Channel JFA/EDT SDF & Irregular Farmland ParcelMap (parcelSdfBuilder.ts)', () => {
  const terrain = buildSyntheticEuropeTerrain();

  const rivers: SdfPolylineLike[] = [
    // Seine-like lowland river
    { points: [[0.5, 49.4], [2.35, 48.86], [4.2, 48.1]], tier: 2 },
    // Rhine-like north-south river
    { points: [[8.0, 48.0], [7.6, 50.2], [6.2, 51.8]], tier: 3 },
    // Danube-like east-west river
    { points: [[13.5, 48.5], [16.37, 48.2], [19.0, 47.5], [22.0, 45.0]], tier: 3 },
  ];

  const roads: SdfPolylineLike[] = [
    // Paris -> Cologne -> Berlin trunk highway
    { points: [[2.35, 48.86], [4.5, 49.8], [6.96, 50.94], [10.0, 52.0], [13.4, 52.52]], tier: 2 },
    // Paris -> Lyon -> Milan southern trunk
    { points: [[2.35, 48.86], [4.83, 45.76], [9.19, 45.46]], tier: 2 },
    // Vienna -> Prague -> Warsaw northern road
    { points: [[16.37, 48.2], [14.42, 50.08], [17.5, 51.4], [21.01, 52.23]], tier: 1 },
  ];

  const settlements: SdfSettlementLike[] = [
    { lon: 2.35, lat: 48.86, tier: 3, radiusKm: 15 },  // Paris
    { lon: 6.96, lat: 50.94, tier: 2, radiusKm: 11 },  // Cologne
    { lon: 13.40, lat: 52.52, tier: 3, radiusKm: 14 }, // Berlin
    { lon: 16.37, lat: 48.20, tier: 3, radiusKm: 14 }, // Vienna
    { lon: 14.42, lat: 50.08, tier: 2, radiusKm: 11 }, // Prague
    { lon: 21.01, lat: 52.23, tier: 3, radiusKm: 13 }, // Warsaw
    { lon: 4.83, lat: 45.76, tier: 2, radiusKm: 10 },  // Lyon
  ];

  // Inland lake ring around (18°E, 54°N)
  const lakes: ReadonlyArray<ReadonlyArray<readonly [number, number]>> = [
    [
      [17.4, 54.4],
      [18.6, 54.4],
      [18.6, 53.6],
      [17.4, 53.6],
    ],
  ];

  it('builds 512x384 RGBA8 SDF and ParcelMap textures well under 80 ms with exact dimensions', () => {
    // Warm up JIT once, then benchmark cold-like timed call
    buildWorldParcelAndSdfTextures({ terrain, rivers, roads, settlements, lakes });
    const res = buildWorldParcelAndSdfTextures({ terrain, rivers, roads, settlements, lakes });

    expect(res.width).toBe(DEFAULT_PARCEL_SDF_WIDTH);
    expect(res.height).toBe(DEFAULT_PARCEL_SDF_HEIGHT);
    expect(res.sdfRgba).toBeInstanceOf(Uint8Array);
    expect(res.parcelRgba).toBeInstanceOf(Uint8Array);
    expect(res.sdfRgba.length).toBe(512 * 384 * 4);
    expect(res.parcelRgba.length).toBe(512 * 384 * 4);
    expect(res.buildMs).toBeLessThan(80);
  });

  it('strictly excludes farmland from ocean water, inland lakes, Alpine mountains, rivers, roads, and city cores', () => {
    const res = buildWorldParcelAndSdfTextures({ terrain, rivers, roads, settlements, lakes });
    const { width, height, bounds, sdfRgba, parcelRgba } = res;

    let oceanWaterChecked = 0;
    let lakeChecked = 0;
    let alpineChecked = 0;
    let riverChecked = 0;
    let roadChecked = 0;
    let cityChecked = 0;
    let oceanViolations = 0;
    let lakeViolations = 0;
    let alpineViolations = 0;
    let riverViolations = 0;
    let roadViolations = 0;
    let cityViolations = 0;

    for (let y = 0; y < height; y++) {
      const lat = bounds.maxLat - ((y + 0.5) / height) * (bounds.maxLat - bounds.minLat);
      for (let x = 0; x < width; x++) {
        const lon = bounds.minLon + ((x + 0.5) / width) * (bounds.maxLon - bounds.minLon);
        const p = (y * width + x) * 4;
        const sdfR = sdfRgba[p];
        const sdfG = sdfRgba[p + 1];
        const sdfB = sdfRgba[p + 2];
        const sdfA = sdfRgba[p + 3];
        const parcelHedge = parcelRgba[p + 2];
        const parcelMask = parcelRgba[p + 3];

        // 1. Ocean water must have sdfA == 0 and ZERO farmland
        if (lon < -2.2 || lat < 38.8) {
          oceanWaterChecked++;
          if (sdfA !== 0 || parcelMask !== 0 || parcelHedge !== 0) oceanViolations++;
        }

        // 2. Inland lake interior must have sdfA == 0 and ZERO farmland
        if (lon > 17.6 && lon < 18.4 && lat > 53.75 && lat < 54.25) {
          lakeChecked++;
          if (sdfA !== 0 || parcelMask !== 0) lakeViolations++;
        }

        // 3. Steep high Alpine massif core must have ZERO farmland
        const dxAlps = (lon - 10.5) / 3.8;
        const dyAlps = (lat - 46.5) / 1.1;
        if (dxAlps * dxAlps + dyAlps * dyAlps < 0.35) {
          alpineChecked++;
          if (parcelMask !== 0 || parcelHedge !== 0) alpineViolations++;
        }

        // 4. Directly on rivers (sdfR == 0), roads (sdfG == 0), or inside city cores (sdfB == 0) -> ZERO farmland
        if (sdfR === 0) {
          riverChecked++;
          if (parcelMask !== 0) riverViolations++;
        }
        if (sdfG === 0) {
          roadChecked++;
          if (parcelMask !== 0) roadViolations++;
        }
        if (sdfB === 0) {
          cityChecked++;
          if (parcelMask !== 0) cityViolations++;
        }
      }
    }

    expect(oceanWaterChecked).toBeGreaterThan(1000);
    expect(lakeChecked).toBeGreaterThan(20);
    expect(alpineChecked).toBeGreaterThan(100);
    expect(riverChecked).toBeGreaterThan(50);
    expect(roadChecked).toBeGreaterThan(100);
    expect(cityChecked).toBeGreaterThan(20);
    expect(oceanViolations).toBe(0);
    expect(lakeViolations).toBe(0);
    expect(alpineViolations).toBe(0);
    expect(riverViolations).toBe(0);
    expect(roadViolations).toBe(0);
    expect(cityViolations).toBe(0);
  });

  it('produces rich irregular farmland with diverse crop types, furrow angles, and hedgerow borders', () => {
    const res = buildWorldParcelAndSdfTextures({ terrain, rivers, roads, settlements, lakes });
    const { parcelRgba } = res;
    const total = res.width * res.height;

    let activeCount = 0;
    let hedgeCount = 0;
    let interiorCount = 0;
    const cropBuckets = new Set<number>();
    const angleBuckets = new Set<number>();

    for (let i = 0; i < total; i++) {
      const p = i * 4;
      const mask = parcelRgba[p + 3];
      if (mask === 0) continue;
      activeCount++;
      const crop = parcelRgba[p];
      const angle = parcelRgba[p + 1];
      const hedge = parcelRgba[p + 2];

      cropBuckets.add(crop >> 5);   // 8 coarse albedo bins across 0..255
      angleBuckets.add(angle >> 4); // 16 coarse angle bins across 0..pi
      if (hedge >= 140) hedgeCount++;
      if (hedge === 0) interiorCount++;
    }

    // Meaningful cultivated coverage around settlements & lowland roads without carpeting the whole map
    expect(activeCount).toBeGreaterThan(5000);
    expect(activeCount).toBeLessThan(total * 0.55);

    // Rich crop albedo diversity (emerald pasture -> barley -> wheat -> ochre)
    expect(cropBuckets.size).toBeGreaterThanOrEqual(6);

    // Diverse non-uniform furrow orientations across 0..pi
    expect(angleBuckets.size).toBeGreaterThanOrEqual(10);

    // Both crisp hedgerow boundaries AND clean interior pixels must exist
    expect(hedgeCount).toBeGreaterThan(500);
    expect(interiorCount).toBeGreaterThan(1000);
  });

  it('guarantees strict Euclidean SDF monotonicity moving away from isolated rivers, roads, cities, and coast', () => {
    // Isolated single-feature test scene for exact monotonicity checks
    const bounds = { minLon: 0, maxLon: 20, minLat: 40, maxLat: 55 };
    const singleRiver: SdfPolylineLike[] = [{ points: [[10, 42], [10, 53]] }];
    const singleRoad: SdfPolylineLike[] = [{ points: [[2, 47.5], [18, 47.5]] }];
    const singleCity: SdfSettlementLike[] = [{ lon: 10, lat: 47.5, radiusKm: 10 }];

    const res = buildWorldParcelAndSdfTextures({
      bounds,
      terrain: null,
      rivers: singleRiver,
      roads: singleRoad,
      settlements: singleCity,
      lakes: [
        [
          [0, 40],
          [3, 40],
          [3, 55],
          [0, 55],
        ],
      ],
      maxRiverDistKm: 300,
      maxRoadDistKm: 300,
      maxSettlementDistKm: 300,
      maxCoastDistKm: 300,
    });

    // River at lon=10: moving east from lon=10 -> 15 must be monotonically non-decreasing in R
    let prevR = -1;
    for (let lon = 10.0; lon <= 15.0; lon += 0.35) {
      const [r] = sampleRgba(res.sdfRgba, res.width, res.height, res.bounds, lon, 47.5);
      expect(r).toBeGreaterThanOrEqual(prevR);
      prevR = r;
    }
    expect(sampleRgba(res.sdfRgba, res.width, res.height, res.bounds, 10.0, 47.5)[0]).toBe(0);
    expect(prevR).toBeGreaterThan(150);

    // Road at lat=47.5: moving north from lat=47.5 -> 51.5 must be monotonically non-decreasing in G
    let prevG = -1;
    for (let lat = 47.5; lat <= 51.5; lat += 0.3) {
      const [, g] = sampleRgba(res.sdfRgba, res.width, res.height, res.bounds, 14.0, lat);
      expect(g).toBeGreaterThanOrEqual(prevG);
      prevG = g;
    }
    expect(sampleRgba(res.sdfRgba, res.width, res.height, res.bounds, 14.0, 47.5)[1]).toBe(0);
    expect(prevG).toBeGreaterThan(150);

    // Settlement at (10, 47.5): moving radially NE must be monotonically non-decreasing in B
    let prevB = -1;
    for (let step = 0; step <= 10; step++) {
      const [, , b] = sampleRgba(
        res.sdfRgba,
        res.width,
        res.height,
        res.bounds,
        10.0 + step * 0.35,
        47.5 + step * 0.25,
      );
      expect(b).toBeGreaterThanOrEqual(prevB);
      prevB = b;
    }
    expect(sampleRgba(res.sdfRgba, res.width, res.height, res.bounds, 10.0, 47.5)[2]).toBe(0);
    expect(prevB).toBeGreaterThan(150);

    // Coastline at lon<=3: moving east from lon=2.5 -> 8.0 must be monotonically non-decreasing in A
    let prevA = -1;
    for (let lon = 2.5; lon <= 8.0; lon += 0.35) {
      const [, , , a] = sampleRgba(res.sdfRgba, res.width, res.height, res.bounds, lon, 47.5);
      expect(a).toBeGreaterThanOrEqual(prevA);
      prevA = a;
    }
    expect(sampleRgba(res.sdfRgba, res.width, res.height, res.bounds, 2.5, 47.5)[3]).toBe(0);
    expect(prevA).toBeGreaterThan(150);
  });
});
