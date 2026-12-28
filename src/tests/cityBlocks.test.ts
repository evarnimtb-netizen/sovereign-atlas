import { describe, expect, it } from 'vitest';
import {
  obbIntersectsCorridor,
  obbsOverlap2D,
  planEuropeanCityBlocks,
  type CityBlockPlanInput,
  type Obb2D,
} from '../map/cityBlockPlanner.ts';
import {
  CITY_UNIT_FLOATS,
  TREE_UNIT_FLOATS,
  buildCathedralLandmarkMesh,
  buildFortressWallRingMesh,
  buildLushWoodlandGroveMesh,
  buildTowerQuayUnitMesh,
  buildTownhouseUnitMesh,
  type UnitMeshData,
} from '../map/dioramaMeshes.ts';
import {
  buildAlpineCrag3dMesh,
  buildBoulder3dMesh,
  buildRuinedAbbey3dMesh,
  buildWatchtower3dMesh,
  buildWindmill3dMesh,
} from '../map/mapProps3d.ts';

function toObb(b: {
  alongRad: number;
  perpRad: number;
  widthRad: number;
  depthRad: number;
  localYawRad: number;
}): Obb2D {
  return {
    cx: b.alongRad,
    cy: b.perpRad,
    halfW: b.widthRad * 0.5,
    halfD: b.depthRad * 0.5,
    yaw: b.localYawRad,
  };
}

function makeCityInput(overrides: Partial<CityBlockPlanInput> = {}): CityBlockPlanInput {
  const tier = overrides.tier ?? 3;
  const isCoastal = overrides.isCoastal ?? false;
  const hasWalls = overrides.hasWalls ?? (!isCoastal && tier >= 2);
  const clusterScale =
    overrides.clusterScale ??
    (tier === 0 ? 0.00062 : tier === 1 ? 0.00096 : tier === 2 ? 0.00134 : 0.00178);
  const wallDiam = hasWalls ? clusterScale * (tier >= 3 ? 2.48 : 2.22) : 0;
  return {
    seed: 101,
    tier,
    archetype: 3,
    isCapital: tier >= 2,
    isCoastal,
    seaAngle: -1.35,
    hasWalls,
    clusterScale,
    wallInnerRad: hasWalls ? wallDiam * 0.455 : clusterScale * 0.68,
    wallOuterRad: hasWalls ? wallDiam * 0.565 : clusterScale * 0.90,
    streetYaw: 0.35,
    gateAngles: [1.92, -1.22, 0.42, 3.01],
    siteElevation: 0.14,
    industrial: false,
    ...overrides,
  };
}

function inspectMesh(mesh: UnitMeshData, stride: number) {
  let minZ = Infinity;
  let maxZ = -Infinity;
  let minPlinthZ = Infinity;
  let hasNaN = false;
  for (let i = 0; i < mesh.data.length; i += stride) {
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
      hasNaN = true;
    }
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
    if (part === 2 && z < minPlinthZ) minPlinthZ = z;
  }
  return {
    triCount: mesh.vertCount / 3,
    minZ,
    maxZ,
    minPlinthZ,
    hasNaN,
  };
}

describe('Organic European City Block Planner (cityBlockPlanner.ts)', () => {
  const tiers: readonly (0 | 1 | 2 | 3)[] = [0, 1, 2, 3];

  it('produces zero building overlaps and zero blocked road gate corridors across tiers 0-3 (inland & coastal)', () => {
    for (const tier of tiers) {
      for (const isCoastal of [false, true] as const) {
        const input = makeCityInput({
          seed: 400 + tier * 31 + (isCoastal ? 7 : 0),
          tier,
          isCoastal,
          hasWalls: !isCoastal && tier >= 2,
          industrial: tier >= 2,
        });
        const plan = planEuropeanCityBlocks(input);

        // Must always place a central cathedral/citadel and preserve 2-4 radial corridors
        expect(plan.buildings.some((b) => b.role === 'cathedral')).toBe(true);
        expect(plan.corridors.length).toBeGreaterThanOrEqual(2);
        expect(plan.corridors.length).toBeLessThanOrEqual(4);
        expect(plan.buildings.length).toBeGreaterThanOrEqual(tier === 0 ? 3 : 6);

        // Exact 2D SAT check: ZERO building-vs-building overlaps
        for (let i = 0; i < plan.buildings.length; i++) {
          const obbA = toObb(plan.buildings[i]);
          for (let j = i + 1; j < plan.buildings.length; j++) {
            const obbB = toObb(plan.buildings[j]);
            expect(obbsOverlap2D(obbA, obbB, 0)).toBe(false);
          }
          // Exact 2D SAT check: ZERO gate corridor intrusions
          for (let c = 0; c < plan.corridors.length; c++) {
            expect(obbIntersectsCorridor(obbA, plan.corridors[c], 0)).toBe(false);
          }
        }
      }
    }
  });

  it('is 100% deterministic across repeated calls for all tiers and coastal/inland modes', () => {
    for (const tier of tiers) {
      for (const isCoastal of [false, true] as const) {
        const input = makeCityInput({ seed: 999 + tier * 17, tier, isCoastal });
        const runA = planEuropeanCityBlocks(input);
        const runB = planEuropeanCityBlocks(input);
        expect(runA).toEqual(runB);
      }
    }
  });

  it('strictly bounds intramural blocks inside wallInnerRad and extramural buildings outside wallOuterRad', () => {
    const paris = makeCityInput({
      seed: 42,
      tier: 3,
      isCoastal: false,
      hasWalls: true,
      isCapital: true,
      gateAngles: [Math.PI * 0.5 + 0.35, -Math.PI * 0.5 + 0.35, 0.35],
    });
    const plan = planEuropeanCityBlocks(paris);
    expect(plan.wallRing).not.toBeNull();
    expect(plan.wallRing?.bucket).toBe('fortressFull');
    expect(plan.blocks.length).toBeGreaterThanOrEqual(2);

    const intramural = plan.buildings.filter((b) => b.zone === 'intramural');
    expect(intramural.length).toBeGreaterThanOrEqual(8);

    const wx = plan.wallRing!.alongRad;
    const wy = plan.wallRing!.perpRad;
    for (const b of plan.buildings) {
      if (b.zone === 'civic' || b.zone === 'intramural') {
        const c = Math.cos(b.localYawRad), s = Math.sin(b.localYawRad);
        for (const sx of [-0.5, 0.5]) {
          for (const sy of [-0.5, 0.5]) {
            const px = b.alongRad + c * (sx * b.widthRad) - s * (sy * b.depthRad);
            const py = b.perpRad + s * (sx * b.widthRad) + c * (sy * b.depthRad);
            expect(Math.hypot(px - wx, py - wy)).toBeLessThan(paris.wallInnerRad);
          }
        }
      } else if (b.zone === 'extramural') {
        const dist = Math.hypot(b.alongRad - wx, b.perpRad - wy);
        expect(dist).toBeGreaterThan(paris.wallOuterRad);
      }
    }
  });

  it('places seaward harbor quays/lighthouses on coastal arcs and landward bastions on inland arcs', () => {
    const seaAngle = -1.6;
    const venicePort = makeCityInput({
      seed: 77,
      tier: 3,
      archetype: 0,
      isCoastal: true,
      hasWalls: false,
      seaAngle,
      streetYaw: seaAngle + Math.PI * 0.5,
      gateAngles: [seaAngle + Math.PI, seaAngle + Math.PI * 0.65],
    });
    const plan = planEuropeanCityBlocks(venicePort);
    const quays = plan.buildings.filter((b) => b.role === 'harbor_quay');
    const lighthouses = plan.buildings.filter((b) => b.role === 'lighthouse');
    const bastions = plan.buildings.filter((b) => b.role === 'landward_bastion');

    expect(quays.length).toBeGreaterThanOrEqual(1);
    expect(lighthouses.length).toBeGreaterThanOrEqual(1);
    expect(bastions.length).toBeGreaterThanOrEqual(1);

    const seaCos = Math.cos(seaAngle);
    const seaSin = Math.sin(seaAngle);
    for (const q of [...quays, ...lighthouses]) {
      // Must lie on the seaward half-plane relative to civic core
      const dotSea =
        (q.eastRad - plan.civicCenter.eastRad) * seaCos +
        (q.northRad - plan.civicCenter.northRad) * seaSin;
      expect(dotSea).toBeGreaterThan(0);
    }
    for (const b of bastions) {
      // Must lie on the landward half-plane opposite seaAngle
      const dotSea =
        (b.eastRad - plan.civicCenter.eastRad) * seaCos +
        (b.northRad - plan.civicCenter.northRad) * seaSin;
      expect(dotSea).toBeLessThan(0);
    }

    // Coastal fortress C-ring option selects 'fortressCoastal'
    const coastalFort = planEuropeanCityBlocks(
      makeCityInput({ seed: 88, tier: 3, isCoastal: true, hasWalls: true, seaAngle }),
    );
    expect(coastalFort.wallRing?.bucket).toBe('fortressCoastal');
  });
  it('maintains chunky vertical aspect ratios across all tiers and micro-cities (no vertical needles or tall wall chimneys)', () => {
    const cases: CityBlockPlanInput[] = [
      makeCityInput({ seed: 1, tier: 0, isCoastal: false, hasWalls: false }),
      makeCityInput({ seed: 2, tier: 2, isCoastal: false, hasWalls: true }),
      makeCityInput({ seed: 3, tier: 3, isCoastal: false, hasWalls: true }),
      // Tiny lagoon city-state (Venice-scale clusterScale = 0.00048)
      makeCityInput({
        seed: 4,
        tier: 3,
        isCoastal: true,
        hasWalls: false,
        clusterScale: 0.00048,
        wallInnerRad: 0.00033,
        wallOuterRad: 0.00043,
      }),
    ];
    for (const input of cases) {
      const plan = planEuropeanCityBlocks(input);
      if (plan.wallRing) {
        const wallThickness = Math.max(0.00012, plan.wallRing.outerRad - plan.wallRing.innerRad);
        expect(plan.wallRing.heightRad).toBeLessThanOrEqual(wallThickness * 0.95 + 1e-9);
      }
      for (const b of plan.buildings) {
        const maxSpan = Math.max(b.widthRad, b.depthRad);
        if (b.role === 'cathedral') {
          expect(b.heightRad).toBeLessThanOrEqual(maxSpan * 1.75 + 1e-9);
        } else if (
          b.role === 'town_hall' ||
          b.role === 'courtyard_house' ||
          b.role === 'rowhouse' ||
          b.role === 'faubourg_house' ||
          b.role === 'harbor_warehouse' ||
          b.role === 'foundry'
        ) {
          expect(b.heightRad).toBeLessThanOrEqual(maxSpan * 1.28 + 1e-9);
        }
      }
    }
  });
});

describe('3D Architectural & Countryside Prop Meshes (dioramaMeshes.ts & mapProps3d.ts)', () => {
  it('maintains 7-float vertex layout, compact slope-grounded stone plinth foundations (z = -0.26), and lean iGPU triangle budgets', () => {
    const townhouse = inspectMesh(buildTownhouseUnitMesh(), CITY_UNIT_FLOATS);
    const cathedral = inspectMesh(buildCathedralLandmarkMesh(), CITY_UNIT_FLOATS);
    const fortFull = inspectMesh(buildFortressWallRingMesh(false), CITY_UNIT_FLOATS);
    const fortCoast = inspectMesh(buildFortressWallRingMesh(true), CITY_UNIT_FLOATS);
    const towerQuay = inspectMesh(buildTowerQuayUnitMesh(), CITY_UNIT_FLOATS);
    const grove = inspectMesh(buildLushWoodlandGroveMesh(), TREE_UNIT_FLOATS);

    for (const m of [townhouse, cathedral, fortFull, fortCoast, towerQuay]) {
      expect(m.hasNaN).toBe(false);
      expect(Number.isInteger(m.triCount)).toBe(true);
      expect(m.minPlinthZ).toBeLessThanOrEqual(-0.259);
      expect(m.minPlinthZ).toBeGreaterThanOrEqual(-0.27);
    }
    expect(grove.hasNaN).toBe(false);
    expect(Number.isInteger(grove.triCount)).toBe(true);

    // Lean low-poly GPU efficiency budgets for integrated GPUs
    expect(townhouse.triCount).toBeLessThanOrEqual(220);
    expect(cathedral.triCount).toBeLessThanOrEqual(320);
    expect(fortFull.triCount).toBeLessThanOrEqual(420);
    expect(fortCoast.triCount).toBeLessThan(fortFull.triCount);
    expect(towerQuay.triCount).toBeLessThanOrEqual(160);
  });

  it('anchors all 3D countryside props with downward stone foundations (z <= -0.45) and valid geometry', () => {
    const props = [
      buildWindmill3dMesh(),
      buildWatchtower3dMesh(),
      buildBoulder3dMesh(),
      buildRuinedAbbey3dMesh(),
      buildAlpineCrag3dMesh(),
    ];
    for (const p of props) {
      const info = inspectMesh(p, CITY_UNIT_FLOATS);
      expect(info.hasNaN).toBe(false);
      expect(Number.isInteger(info.triCount)).toBe(true);
      expect(info.minPlinthZ).toBeLessThanOrEqual(-0.449);
      expect(info.triCount).toBeLessThanOrEqual(220);
    }
  });
});
