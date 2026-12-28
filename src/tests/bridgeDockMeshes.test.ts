import { describe, expect, it } from 'vitest';
import {
  BRIDGE_DOCK_INST_FLOATS,
  BRIDGE_DOCK_UNIT_FLOATS,
  buildArchedBridge3dMesh,
  buildMineCrane3dMesh,
  buildRiverWharf3dMesh,
  computeRiverCrossingBridges,
  packBridgeInstances,
  packMineCraneInstances,
  packRiverWharfInstances,
  type BridgeRiverInput,
  type BridgeRoadInput,
} from '../map/bridgeDockMeshes.ts';
import type { UnitMeshData } from '../map/dioramaMeshes.ts';
import { resolveHysteresisTier } from '../map/cityRenderer.ts';

function inspectMesh(mesh: UnitMeshData) {
  expect(mesh.data).toBeInstanceOf(Float32Array);
  expect(mesh.vertCount).toBeGreaterThan(0);
  expect(mesh.vertCount % 3).toBe(0);
  expect(mesh.data.length).toBe(mesh.vertCount * BRIDGE_DOCK_UNIT_FLOATS);

  const triCount = mesh.vertCount / 3;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let minPart2Z = Infinity;
  const parts = new Set<number>();

  for (let i = 0; i < mesh.vertCount; i++) {
    const o = i * BRIDGE_DOCK_UNIT_FLOATS;
    const x = mesh.data[o];
    const y = mesh.data[o + 1];
    const z = mesh.data[o + 2];
    const nx = mesh.data[o + 3];
    const ny = mesh.data[o + 4];
    const nz = mesh.data[o + 5];
    const part = mesh.data[o + 6];

    expect(Number.isFinite(x)).toBe(true);
    expect(Number.isFinite(y)).toBe(true);
    expect(Number.isFinite(z)).toBe(true);
    expect(Number.isFinite(nx)).toBe(true);
    expect(Number.isFinite(ny)).toBe(true);
    expect(Number.isFinite(nz)).toBe(true);
    expect(Number.isFinite(part)).toBe(true);

    const nLen = Math.hypot(nx, ny, nz);
    expect(Math.abs(nLen - 1)).toBeLessThan(1e-4);
    expect([0, 1, 2, 3]).toContain(part);

    parts.add(part);
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
    if (part === 2 && z < minPart2Z) minPart2Z = z;
  }

  // Verify every triangle has non-degenerate area
  for (let t = 0; t < triCount; t++) {
    const a = t * 3 * BRIDGE_DOCK_UNIT_FLOATS;
    const b = (t * 3 + 1) * BRIDGE_DOCK_UNIT_FLOATS;
    const c = (t * 3 + 2) * BRIDGE_DOCK_UNIT_FLOATS;
    const ux = mesh.data[b] - mesh.data[a];
    const uy = mesh.data[b + 1] - mesh.data[a + 1];
    const uz = mesh.data[b + 2] - mesh.data[a + 2];
    const vx = mesh.data[c] - mesh.data[a];
    const vy = mesh.data[c + 1] - mesh.data[a + 1];
    const vz = mesh.data[c + 2] - mesh.data[a + 2];
    const area2 = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    expect(area2).toBeGreaterThan(1e-7);
  }

  return { triCount, minX, maxX, minY, maxY, minZ, maxZ, minPart2Z, parts };
}

describe('bridgeDockMeshes 3D sculpted meshes', () => {
  it('buildArchedBridge3dMesh produces a valid < 180 tri vaulted stone bridge grounded to z = -0.18', () => {
    const mesh = buildArchedBridge3dMesh();
    const stats = inspectMesh(mesh);

    expect(stats.triCount).toBeGreaterThan(60);
    expect(stats.triCount).toBeLessThan(180);
    expect(stats.minZ).toBeLessThanOrEqual(-0.18 + 1e-6);
    expect(stats.minZ).toBeGreaterThanOrEqual(-0.20);
    expect(stats.minPart2Z).toBeLessThanOrEqual(-0.18 + 1e-6);
    expect(stats.maxZ).toBeGreaterThan(0.40);
    expect(stats.parts.has(1)).toBe(true); // cobblestone deck
    expect(stats.parts.has(2)).toBe(true); // dressed stone arch, parapets & cutwaters

    // Verify open vaulted arch underside near midspan (x near 0): downward-facing intrados sits above z = 0.20
    let foundVaultUnder = false;
    for (let i = 0; i < mesh.vertCount; i++) {
      const o = i * BRIDGE_DOCK_UNIT_FLOATS;
      const x = mesh.data[o];
      const z = mesh.data[o + 2];
      const nz = mesh.data[o + 5];
      if (Math.abs(x) < 0.15 && nz < -0.5 && z > 0.20) {
        foundVaultUnder = true;
        break;
      }
    }
    expect(foundVaultUnder).toBe(true);
  });

  it('buildRiverWharf3dMesh produces a valid < 180 tri wooden wharf with pilings grounded to z = -0.20', () => {
    const mesh = buildRiverWharf3dMesh();
    const stats = inspectMesh(mesh);

    expect(stats.triCount).toBeGreaterThan(60);
    expect(stats.triCount).toBeLessThan(180);
    expect(stats.minZ).toBeLessThanOrEqual(-0.20 + 1e-6);
    expect(stats.minZ).toBeGreaterThanOrEqual(-0.22);
    expect(stats.minPart2Z).toBeLessThanOrEqual(-0.20 + 1e-6);
    expect(stats.maxZ).toBeGreaterThan(0.75); // pitched boathouse roof ridge
    expect(stats.parts.has(0)).toBe(true); // timber boathouse walls
    expect(stats.parts.has(1)).toBe(true); // plank jetty, roof & moored boat hull
    expect(stats.parts.has(2)).toBe(true); // timber pilings & bank footing
    expect(stats.parts.has(3)).toBe(true); // brass mooring lantern
  });

  it('buildMineCrane3dMesh produces a valid < 180 tri timber headframe & stone adit grounded to z = -0.45', () => {
    const mesh = buildMineCrane3dMesh();
    const stats = inspectMesh(mesh);

    expect(stats.triCount).toBeGreaterThan(60);
    expect(stats.triCount).toBeLessThan(180);
    expect(stats.minZ).toBeLessThanOrEqual(-0.45 + 1e-6);
    expect(stats.minPart2Z).toBeLessThanOrEqual(-0.45 + 1e-6);
    expect(stats.maxZ).toBeGreaterThan(1.25); // crane hoist jib boom peak
    expect(stats.parts.has(1)).toBe(true); // timber A-frame headframe & jib
    expect(stats.parts.has(2)).toBe(true); // stone retaining terrace & adit portal
    expect(stats.parts.has(3)).toBe(true); // iron/brass pulley wheel & ore bucket
  });
});

describe('computeRiverCrossingBridges', () => {
  it('detects exact perpendicular intersection for an E-W road crossing an N-S river', () => {
    const roads: BridgeRoadInput[] = [
      { points: [[8.0, 48.0], [10.0, 48.0]], tier: 2 },
    ];
    const rivers: BridgeRiverInput[] = [
      { points: [[9.0, 47.0], [9.0, 49.0]], tier: 3, widths: [1.0, 1.0] },
    ];

    const bridges = computeRiverCrossingBridges(roads, rivers);
    expect(bridges).toHaveLength(1);
    const br = bridges[0];
    expect(br.lon).toBeCloseTo(9.0, 6);
    expect(br.lat).toBeCloseTo(48.0, 6);
    expect(br.spanWidth).toBeGreaterThan(0.0008);
    expect(br.spanWidth).toBeLessThan(0.003);
    // Road travels due East (+X), river runs due North (+Y) -> yaw = 0 rad
    expect(Math.abs(br.yaw)).toBeLessThan(1e-6);
    expect(br.riverTier).toBe(3);
    expect(br.roadTier).toBe(2);
  });

  it('aligns bridge yaw strictly along the ROAD tangent even on oblique river crossings', () => {
    const lat0 = 50.0;
    const cosL = Math.cos((lat0 * Math.PI) / 180);
    // Diagonal river running NE (~57° in spherical E/N plane)
    const rivers: BridgeRiverInput[] = [
      { points: [[9.0, 49.0], [11.0, 51.0]], tier: 2 },
    ];
    // Oblique ESE road crossing river from opposite banks at (10.0, 50.0) (> 32° crossing angle)
    const roads: BridgeRoadInput[] = [
      { points: [[8.5, 50.3], [11.5, 49.7]], tier: 1 },
    ];

    const bridges = computeRiverCrossingBridges(roads, rivers);
    expect(bridges).toHaveLength(1);
    const br = bridges[0];
    expect(br.lon).toBeCloseTo(10.0, 6);
    expect(br.lat).toBeCloseTo(50.0, 6);

    const rdEx = 3.0 * cosL;
    const rdNy = -0.6;
    const expectedYaw = Math.atan2(rdNy, rdEx);
    // Bridge deck MUST align 100% with the road tangent (never sideways across traffic!)
    expect(Math.abs(br.yaw - expectedYaw)).toBeLessThan(1e-5);
  });

  it('rejects shallow riverbank grazes (< 32°) and same-bank river dips with ZERO bridges', () => {
    // Loire-like river flowing gently ENE
    const rivers: BridgeRiverInput[] = [
      { points: [[0.0, 47.2], [2.0, 47.6], [4.0, 48.0]], tier: 3 },
    ];
    const roads: BridgeRoadInput[] = [
      // Shallow ~8° grazing road crossing river almost parallel (like old Loire bug!)
      { points: [[0.2, 47.18], [3.8, 48.06]], tier: 2 },
      // Same-bank dip: road starts north of river, dips barely south across it, then returns north
      { points: [[0.5, 47.42], [1.9, 47.62], [2.0, 47.58], [2.1, 47.66], [3.2, 47.96]], tier: 1 },
    ];

    const bridges = computeRiverCrossingBridges(roads, rivers);
    expect(bridges).toHaveLength(0);
  });

  it('emits ZERO false bridges on non-crossing roads (dry land, parallel roads, short endpoints)', () => {
    const rivers: BridgeRiverInput[] = [
      { points: [[9.0, 47.0], [9.0, 49.0]], tier: 3 },
    ];
    const roads: BridgeRoadInput[] = [
      // Parallel road staying cleanly west of river
      { points: [[8.6, 47.0], [8.6, 49.0]], tier: 2 },
      // Road terminating strictly short of river
      { points: [[7.5, 48.0], [8.95, 48.0]], tier: 1 },
      // Road passing completely north of river
      { points: [[8.0, 49.2], [10.0, 49.2]], tier: 2 },
      // Road completely elsewhere on dry land
      { points: [[2.0, 46.0], [4.0, 46.5]], tier: 0 },
    ];

    const bridges = computeRiverCrossingBridges(roads, rivers);
    expect(bridges).toHaveLength(0);
  });

  it('skips crossings inside lakes via isInsideLakeFn', () => {
    const roads: BridgeRoadInput[] = [
      { points: [[6.0, 46.4], [7.0, 46.4]], tier: 2 },
    ];
    const rivers: BridgeRiverInput[] = [
      { points: [[6.5, 46.0], [6.5, 47.0]], tier: 3 },
    ];

    const insideLake = (lon: number, lat: number) =>
      Math.hypot(lon - 6.5, lat - 46.4) < 0.15;

    expect(computeRiverCrossingBridges(roads, rivers, insideLake)).toHaveLength(0);
    expect(computeRiverCrossingBridges(roads, rivers, () => false)).toHaveLength(1);
  });

  it('deduplicates shared-vertex & near-coincident crossings, preserving the higher-tier bridge', () => {
    // River with a vertex right at (9.0, 48.0) shared by two consecutive segments
    const rivers: BridgeRiverInput[] = [
      { points: [[9.0, 47.0], [9.0, 48.0], [9.0, 49.0]], tier: 3 },
    ];
    // Rural track + major highway crossing within 0.02 deg (~2 km) of each other
    const roads: BridgeRoadInput[] = [
      { points: [[8.0, 48.0], [10.0, 48.0]], tier: 0 },
      { points: [[8.0, 48.02], [10.0, 48.02]], tier: 2 },
      // Distinct second crossing far downstream (~111 km south)
      { points: [[8.0, 47.1], [10.0, 47.1]], tier: 1 },
    ];

    const bridges = computeRiverCrossingBridges(roads, rivers);
    expect(bridges).toHaveLength(2);
    // Higher-tier road (tier 2) won the deduped upper crossing
    const upper = bridges.find((b) => b.lat > 47.5);
    const lower = bridges.find((b) => b.lat < 47.5);
    expect(upper).toBeDefined();
    expect(lower).toBeDefined();
    expect(upper!.roadTier).toBe(2);
    expect(lower!.roadTier).toBe(1);
  });
});

describe('14-float instance packers', () => {
  it('packBridgeInstances, packRiverWharfInstances, and packMineCraneInstances match 14-float CITY_VS layout', () => {
    const bridgeBuf = packBridgeInstances([
      { lon: 9.0, lat: 48.0, spanWidth: 0.0024, yaw: 0.25, riverTier: 3, roadTier: 2 },
      { lon: 12.0, lat: 43.5, spanWidth: 0.0011, yaw: -1.1, riverTier: 2, roadTier: 1 },
    ]);
    const wharfBuf = packRiverWharfInstances([
      { lon: 4.5, lat: 52.0, scale: 0.0008, yaw: 1.57 },
    ]);
    const mineBuf = packMineCraneInstances([
      { lon: 14.2, lat: 47.3, scale: 0.00075, yaw: -0.4 },
    ]);

    expect(bridgeBuf.length).toBe(2 * BRIDGE_DOCK_INST_FLOATS);
    expect(wharfBuf.length).toBe(1 * BRIDGE_DOCK_INST_FLOATS);
    expect(mineBuf.length).toBe(1 * BRIDGE_DOCK_INST_FLOATS);

    // Sleek low-profile vertical proportions & strict 0.00046 height cap on bridges + warm limestone palette
    expect(bridgeBuf[4]).toBeCloseTo(0.00046, 6);
    expect(bridgeBuf[BRIDGE_DOCK_INST_FLOATS + 4]).toBeCloseTo(0.0011 * 0.24, 6);
    expect(bridgeBuf[4] / bridgeBuf[2]).toBeLessThanOrEqual(0.24);
    expect(bridgeBuf[8]).toBeGreaterThan(0.88); // warm sunlit golden-limestone wallRgb.r
    expect(bridgeBuf[11]).toBeGreaterThan(0.78); // warm sunlit sandstone cobblestone deck roofRgb.r
    expect(wharfBuf[2]).toBeCloseTo(0.0008 * 1.15 * 0.75, 6);
    expect(wharfBuf[4]).toBeCloseTo(0.0008 * 0.48 * 0.75, 6);
    expect(wharfBuf[4] / wharfBuf[2]).toBeLessThanOrEqual(0.45);

    for (const buf of [bridgeBuf, wharfBuf, mineBuf]) {
      for (let i = 0; i < buf.length; i++) {
        expect(Number.isFinite(buf[i])).toBe(true);
      }
      for (let inst = 0; inst < buf.length / BRIDGE_DOCK_INST_FLOATS; inst++) {
        const o = inst * BRIDGE_DOCK_INST_FLOATS;
        // Positive scales (scaleX, scaleY, scaleZ)
        expect(buf[o + 2]).toBeGreaterThan(0);
        expect(buf[o + 3]).toBeGreaterThan(0);
        expect(buf[o + 4]).toBeGreaterThan(0);
        // Valid RGB ranges [0, 1]
        for (let c = 8; c < 14; c++) {
          expect(buf[o + c]).toBeGreaterThanOrEqual(0);
          expect(buf[o + c]).toBeLessThanOrEqual(1);
        }
      }
    }
  });
});

describe('CityRenderer tier hysteresis', () => {
  it('prevents weekly borderline development percentile jitter from flapping city tiers', () => {
    // Initial crisp classification without hysteresis
    expect(resolveHysteresisTier(0.33, 0, false)).toBe(0);
    expect(resolveHysteresisTier(0.35, 0, false)).toBe(1);
    expect(resolveHysteresisTier(0.65, 1, false)).toBe(2);
    expect(resolveHysteresisTier(0.93, 2, false)).toBe(3);

    // Borderline ±0.03 jitter around 0.34 / 0.64 / 0.92 MUST NOT flip tiers
    let tier: 0 | 1 | 2 | 3 = 1;
    for (const s of [0.33, 0.31, 0.35, 0.32, 0.66, 0.68, 0.63, 0.36]) {
      tier = resolveHysteresisTier(s, tier, true);
      expect(tier).toBe(1);
    }

    // Genuine growth past 0.64 + 0.045 promotes cleanly to tier 2, and stays stable through mild dips
    tier = resolveHysteresisTier(0.69, tier, true);
    expect(tier).toBe(2);
    expect(resolveHysteresisTier(0.61, tier, true)).toBe(2);
    expect(resolveHysteresisTier(0.95, tier, true)).toBe(2);

    // Genuine industrialization past 0.92 + 0.045 promotes to tier 3
    tier = resolveHysteresisTier(0.97, tier, true);
    expect(tier).toBe(3);
    expect(resolveHysteresisTier(0.89, tier, true)).toBe(3);

    // Genuine severe decline below 0.92 - 0.045 demotes cleanly to tier 2
    tier = resolveHysteresisTier(0.87, tier, true);
    expect(tier).toBe(2);
  });
});
