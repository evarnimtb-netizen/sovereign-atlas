import { describe, expect, it } from 'vitest';
import {
  PolylineSdfGrid,
  SpatialOccupancyGrid,
  solveCityFootprints,
  type RawCitySeedLike,
} from '../map/proceduralWorldGraph.ts';

describe('Houdini Procedural World Graph (proceduralWorldGraph.ts)', () => {
  it('separates tightly packed Benelux/Rhine cities so wall rings and halos never overlap', () => {
    const crowdedSeeds: RawCitySeedLike[] = [
      { stateId: 1, lon: 4.90, lat: 52.37, archetype: 1, tier: 3, isCoastal: true, seaAngle: -2.4, seed: 11, isCapital: true },
      { stateId: 2, lon: 4.64, lat: 52.38, archetype: 1, tier: 1, isCoastal: false, seaAngle: 0, seed: 12, isCapital: false },
      { stateId: 3, lon: 4.48, lat: 51.92, archetype: 1, tier: 2, isCoastal: true, seaAngle: -2.6, seed: 13, isCapital: false },
      { stateId: 4, lon: 4.40, lat: 51.22, archetype: 1, tier: 2, isCoastal: false, seaAngle: 0, seed: 14, isCapital: false },
      { stateId: 5, lon: 4.35, lat: 50.85, archetype: 1, tier: 2, isCoastal: false, seaAngle: 0, seed: 15, isCapital: true },
    ];

    const riverSdf = new PolylineSdfGrid([
      { points: [[4.30, 52.40], [4.95, 52.35], [5.40, 52.10]], baseHalfWidthRad: 0.0005 },
    ]);
    const roadSdf = new PolylineSdfGrid([
      { points: [[4.90, 52.37], [4.48, 51.92], [4.40, 51.22], [4.35, 50.85]], baseHalfWidthRad: 0.00044 },
    ]);

    const solved = solveCityFootprints(crowdedSeeds, () => true, riverSdf, roadSdf);
    expect(solved).toHaveLength(crowdedSeeds.length);

    // Every pair of cities must have strictly non-overlapping wall outer radii
    for (let i = 0; i < solved.length; i++) {
      for (let j = i + 1; j < solved.length; j++) {
        const a = solved[i];
        const b = solved[j];
        const cosL = Math.cos(((a.originLat + b.originLat) * 0.5 * Math.PI) / 180);
        const distRad =
          Math.hypot((b.originLon - a.originLon) * cosL, b.originLat - a.originLat) *
          (Math.PI / 180);
        expect(distRad).toBeGreaterThan(a.wallOuterRad + b.wallOuterRad);
      }
    }
  });

  it('nudges river cities cleanly onto the dry bank and blocks buildings inside wall masonry bands', () => {
    const paris: RawCitySeedLike[] = [
      { stateId: 10, lon: 2.35, lat: 48.86, archetype: 3, tier: 3, isCoastal: false, seaAngle: 0, seed: 42, isCapital: true },
    ];
    const seine = new PolylineSdfGrid([
      { points: [[1.90, 48.92], [2.35, 48.86], [2.80, 48.80]], baseHalfWidthRad: 0.00058 },
    ]);
    const roads = new PolylineSdfGrid([
      { points: [[2.35, 48.86], [2.35, 49.40]], baseHalfWidthRad: 0.00046 },
    ]);

    const [p] = solveCityFootprints(paris, () => true, seine, roads);
    expect(seine.signedDistanceRad(p.originLon, p.originLat)).toBeGreaterThan(0.001);

    const occ = new SpatialOccupancyGrid(0.16);
    occ.addWallRing({
      cityIdx: 0,
      lon: p.originLon,
      lat: p.originLat,
      innerRad: p.wallInnerRad,
      outerRad: p.wallOuterRad,
      isCoastal: false,
      seaAngle: 0,
    });

    // Placing a house straddling the wall ring radius MUST be rejected!
    const midWallRad = 0.5 * (p.wallInnerRad + p.wallOuterRad);
    const cosL = Math.cos((p.originLat * Math.PI) / 180);
    const wallLon = p.originLon + (midWallRad * (180 / Math.PI)) / cosL;
    expect(occ.canPlaceBuilding(wallLon, p.originLat, 0.0007, 1.2, true)).toBe(false);

    // Placing a building strictly inside the inner plaza MUST be accepted!
    expect(occ.canPlaceBuilding(p.originLon, p.originLat, 0.0007, 1.2, true)).toBe(true);

    // Placing an extramural house well outside wallOuterRad MUST be accepted!
    const outLon = p.originLon + ((p.wallOuterRad + 0.0022) * (180 / Math.PI)) / cosL;
    expect(occ.canPlaceBuilding(outLon, p.originLat, 0.0007, 1.2, false)).toBe(true);
  });

  it('prevents wall ring collisions in ultra-dense Northern Italy city-state clusters', () => {
    const northItaly: RawCitySeedLike[] = [
      { stateId: 20, lon: 8.93, lat: 44.41, archetype: 0, tier: 2, isCoastal: true, seaAngle: -1.8, seed: 20, isCapital: true }, // Genoa
      { stateId: 21, lon: 8.48, lat: 44.31, archetype: 0, tier: 2, isCoastal: true, seaAngle: -1.6, seed: 21, isCapital: false }, // Savona
      { stateId: 22, lon: 9.19, lat: 45.46, archetype: 0, tier: 3, isCoastal: false, seaAngle: 0, seed: 22, isCapital: true }, // Milan
      { stateId: 23, lon: 10.50, lat: 43.84, archetype: 0, tier: 2, isCoastal: false, seaAngle: 0, seed: 23, isCapital: false }, // Lucca
      { stateId: 24, lon: 11.25, lat: 43.77, archetype: 0, tier: 3, isCoastal: false, seaAngle: 0, seed: 24, isCapital: true }, // Florence
      { stateId: 25, lon: 10.40, lat: 43.72, archetype: 0, tier: 2, isCoastal: true, seaAngle: -2.8, seed: 25, isCapital: false }, // Pisa
    ];
    const emptySdf = new PolylineSdfGrid([]);
    const solved = solveCityFootprints(northItaly, () => true, emptySdf, emptySdf);
    for (let i = 0; i < solved.length; i++) {
      for (let j = i + 1; j < solved.length; j++) {
        const a = solved[i];
        const b = solved[j];
        if (!a.hasWalls || !b.hasWalls) continue;
        const cosL = Math.cos(((a.originLat + b.originLat) * 0.5 * Math.PI) / 180);
        const distRad =
          Math.hypot((b.originLon - a.originLon) * cosL, b.originLat - a.originLat) *
          (Math.PI / 180);
        expect(distRad).toBeGreaterThan(a.wallOuterRad + b.wallOuterRad);
      }
    }
  });
});
