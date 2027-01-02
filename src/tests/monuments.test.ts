import { describe, expect, it } from 'vitest';
import {
  HISTORICAL_MONUMENTS,
  assignMonumentsToStates,
  formatMonumentBuffBadges,
  getActiveMonuments,
  getMonumentById,
  getMonumentsForStateName,
  getMonumentsNearCoord,
} from '../data/monuments.ts';
import { CITY_UNIT_FLOATS, type UnitMeshData } from '../map/dioramaMeshes.ts';
import {
  MONUMENT_INST_FLOATS,
  buildCitadelKremlinMonumentMesh,
  buildClassicalGateMonumentMesh,
  buildGothicCathedralMonumentMesh,
  buildGrandDomeMonumentMesh,
  buildPagodaMonumentMesh,
  buildRoyalPalaceMonumentMesh,
  buildTempleTowerMonumentMesh,
  packMonumentInstances,
} from '../map/monumentMeshes.ts';

function inspectMonumentMesh(mesh: UnitMeshData) {
  let minZ = Infinity;
  let maxZ = -Infinity;
  let minPlinthZ = Infinity;
  let hasNonFinite = false;
  let badNormal = false;

  for (let i = 0; i < mesh.data.length; i += CITY_UNIT_FLOATS) {
    const x = mesh.data[i];
    const y = mesh.data[i + 1];
    const z = mesh.data[i + 2];
    const nx = mesh.data[i + 3];
    const ny = mesh.data[i + 4];
    const nz = mesh.data[i + 5];
    const part = mesh.data[i + 6];
    if (
      !Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z) ||
      !Number.isFinite(nx) || !Number.isFinite(ny) || !Number.isFinite(nz) ||
      !Number.isFinite(part)
    ) {
      hasNonFinite = true;
    }
    const nLen = Math.hypot(nx, ny, nz);
    if (Math.abs(nLen - 1.0) > 1e-3) badNormal = true;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
    if (part === 2 && z < minPlinthZ) minPlinthZ = z;
  }

  return {
    triCount: mesh.vertCount / 3,
    minZ,
    maxZ,
    minPlinthZ,
    hasNonFinite,
    badNormal,
  };
}

describe('Historical Monuments Catalog (src/data/monuments.ts)', () => {
  it('defines unique iconic Eurasian monuments with valid coordinates, lore, and non-zero buffs', () => {
    expect(HISTORICAL_MONUMENTS.length).toBeGreaterThanOrEqual(44);
    expect(HISTORICAL_MONUMENTS.length).toBeLessThanOrEqual(60);

    const seenIds = new Set<string>();
    const archetypeCounts = [0, 0, 0, 0, 0, 0, 0];

    for (const m of HISTORICAL_MONUMENTS) {
      expect(seenIds.has(m.id)).toBe(false);
      seenIds.add(m.id);

      expect(m.name.length).toBeGreaterThan(3);
      expect(m.lore.length).toBeGreaterThan(20);
      expect(m.lon).toBeGreaterThanOrEqual(-12);
      expect(m.lon).toBeLessThanOrEqual(148);
      expect(m.lat).toBeGreaterThanOrEqual(-10);
      expect(m.lat).toBeLessThanOrEqual(64);
      expect(m.scale).toBeGreaterThan(0.7);
      expect(m.scale).toBeLessThan(1.4);

      archetypeCounts[m.archetype]++;

      const buffTotal =
        (m.buffs.prestigePct ?? 0) +
        (m.buffs.researchPct ?? 0) +
        (m.buffs.authorityPct ?? 0) +
        (m.buffs.tradePct ?? 0) +
        (m.buffs.militaryQualityPct ?? 0) +
        (m.buffs.stateGdpPct ?? 0) +
        (m.buffs.literacyGain ?? 0) +
        (m.buffs.defensePct ?? 0);
      expect(buffTotal).toBeGreaterThan(0);
      expect(formatMonumentBuffBadges(m.buffs).length).toBeGreaterThanOrEqual(2);
    }

    // All 7 sculpted landmark archetypes are actively represented (5 EU + 2 Asia)
    for (let i = 0; i < archetypeCounts.length; i++) {
      expect(archetypeCounts[i]).toBeGreaterThanOrEqual(i >= 5 ? 2 : 3);
    }
  });

  it('filters monuments accurately by historical era (1667 vs 1836) and matches by state name or coordinates', () => {
    const active1667 = getActiveMonuments(1667);
    const active1836 = getActiveMonuments(1836);
    expect(active1836.length).toBe(HISTORICAL_MONUMENTS.length);
    expect(active1667.length).toBeLessThan(active1836.length);

    // Brandenburg Gate (1791), Winter Palace (1762), Schönbrunn (1696), St. Paul's (1710) appear in 1836 but not 1667
    expect(active1667.some((m) => m.id === 'brandenburg_gate')).toBe(false);
    expect(active1836.some((m) => m.id === 'brandenburg_gate')).toBe(true);
    expect(active1667.some((m) => m.id === 'winter_palace')).toBe(false);
    expect(active1836.some((m) => m.id === 'winter_palace')).toBe(true);
    // Versailles (1661), St. Peter's (1626), Hagia Sophia (537), Kremlin (1495) are active in 1667
    expect(active1667.some((m) => m.id === 'versailles')).toBe(true);
    expect(active1667.some((m) => m.id === 'st_peters_basilica')).toBe(true);

    // State name matching (resilient to historical renames & diacritics)
    const parisMonuments = getMonumentsForStateName('Île-de-France', 1836);
    expect(parisMonuments.map((m) => m.id)).toContain('versailles');
    expect(parisMonuments.map((m) => m.id)).toContain('notre_dame_paris');

    const romeMonuments = getMonumentsForStateName('Lazio', 1667);
    expect(romeMonuments.map((m) => m.id)).toContain('st_peters_basilica');

    const nearVenice = getMonumentsNearCoord(12.26, 45.45, 50, 1667);
    expect(nearVenice.map((m) => m.id)).toContain('doges_palace_arsenal');

    expect(getMonumentById('moscow_kremlin')?.name).toBe('Moscow Kremlin');

    // assignMonumentsToStates maps every active monument to a single state
    const sampleStates = [
      { id: 1, name: 'Paris', lon: 2.30, lat: 48.89 },
      { id: 2, name: 'Rome', lon: 12.56, lat: 42.28 },
      { id: 3, name: 'Venice', lon: 12.26, lat: 45.45 },
    ];
    const mapped = assignMonumentsToStates(sampleStates, 1667);
    expect(mapped.get(1)?.some((m) => m.id === 'versailles')).toBe(true);
    expect(mapped.get(2)?.some((m) => m.id === 'st_peters_basilica')).toBe(true);
    expect(mapped.get(3)?.some((m) => m.id === 'doges_palace_arsenal')).toBe(true);
  });
});

describe('3D Historical Monument Meshes & Instance Packing (src/map/monumentMeshes.ts)', () => {
  it('maintains 7-float vertex layout, finite unit normals, < 260 tris per mesh, and sleek z = -0.18 stone plinths', () => {
    const meshes = [
      buildGrandDomeMonumentMesh(),
      buildRoyalPalaceMonumentMesh(),
      buildGothicCathedralMonumentMesh(),
      buildCitadelKremlinMonumentMesh(),
      buildClassicalGateMonumentMesh(),
      buildPagodaMonumentMesh(),
      buildTempleTowerMonumentMesh(),
    ];

    for (const mesh of meshes) {
      const info = inspectMonumentMesh(mesh);
      expect(info.hasNonFinite).toBe(false);
      expect(info.badNormal).toBe(false);
      expect(Number.isInteger(info.triCount)).toBe(true);
      expect(info.triCount).toBeGreaterThanOrEqual(60);
      expect(info.triCount).toBeLessThan(260);
      expect(info.minPlinthZ).toBeLessThanOrEqual(-0.16);
      expect(info.minPlinthZ).toBeGreaterThan(-0.20);
      expect(info.maxZ).toBeGreaterThan(1.5);
    }
  });

  it('deterministically packs active monuments into 7 GPU-ready 14-float CITY_VS instance batches', () => {
    const runA = packMonumentInstances(HISTORICAL_MONUMENTS, 1836);
    const runB = packMonumentInstances(HISTORICAL_MONUMENTS, 1836);
    expect(runA).toEqual(runB);
    expect(runA.totalCount).toBe(HISTORICAL_MONUMENTS.length);

    expect(runA.grandDome.length).toBe(runA.grandDomeCount * MONUMENT_INST_FLOATS);
    expect(runA.royalPalace.length).toBe(runA.royalPalaceCount * MONUMENT_INST_FLOATS);
    expect(runA.gothicCathedral.length).toBe(runA.gothicCathedralCount * MONUMENT_INST_FLOATS);
    expect(runA.citadelKremlin.length).toBe(runA.citadelKremlinCount * MONUMENT_INST_FLOATS);
    expect(runA.classicalGate.length).toBe(runA.classicalGateCount * MONUMENT_INST_FLOATS);
    expect(runA.pagoda.length).toBe(runA.pagodaCount * MONUMENT_INST_FLOATS);
    expect(runA.templeTower.length).toBe(runA.templeTowerCount * MONUMENT_INST_FLOATS);

    // Every packed float must be finite
    for (const arr of [
      runA.grandDome,
      runA.royalPalace,
      runA.gothicCathedral,
      runA.citadelKremlin,
      runA.classicalGate,
      runA.pagoda,
      runA.templeTower,
    ]) {
      for (let i = 0; i < arr.length; i++) {
        expect(Number.isFinite(arr[i])).toBe(true);
      }
    }

    // 1667 packs strictly fewer monuments than 1836
    const run1667 = packMonumentInstances(HISTORICAL_MONUMENTS, 1667);
    expect(run1667.totalCount).toBeLessThan(runA.totalCount);
    expect(run1667.totalCount).toBeGreaterThanOrEqual(20);
  });
});
