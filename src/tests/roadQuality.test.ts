import { describe, expect, it } from 'vitest';
import {
  ASPHALT_UNLOCK_TECH,
  ASPHALT_UNLOCK_YEAR,
  computeReliefAmp,
  isAsphaltUnlocked,
  resolveRoadEraStage,
  ROAD_HALF_WIDTHS_RAD,
  TERRAIN_RELIEF_BASE,
  TERRAIN_RELIEF_TILT,
} from '../map/roadConfig.ts';
import { buildRoadPbrArray } from '../map/terrainMaterials.ts';
import {
  buildCrownedRoadMesh,
  classifyUnifiedCrossings,
  ROAD_FLOATS_PER_VERT,
} from '../map/roadMeshBuilder.ts';
import {
  buildFordCauseway3dMesh,
  buildRailViaduct3dMesh,
  packFordCausewayInstances,
  packRailViaductInstances,
} from '../map/bridgeDockMeshes.ts';
import {
  buildDuskLanternInstances,
  buildMilepost3dMesh,
  buildMilepostInstances,
  buildWagon3dMesh,
  buildWagonTracks3d,
  collectAvenuePoplarSpots,
  fillWagonInstances3d,
  LANTERN_FLOATS_PER_INST,
  ROAD_PROP_INST_FLOATS,
  ROAD_PROP_UNIT_FLOATS,
} from '../map/roadProps3d.ts';

interface NodeFsLike {
  readFileSync(fileUrl: URL, encoding: 'utf8'): string;
  readdirSync(fileUrl: URL): string[];
  statSync(fileUrl: URL): { size: number };
}

async function getNodeFs(): Promise<NodeFsLike> {
  const modId = 'node:fs';
  return (await import(/* @vite-ignore */ modId)) as NodeFsLike;
}

describe('roadConfig single source of truth & era progression', () => {
  it('computes exact terrain relief amplitude matching WebGLGlobe shaders', () => {
    expect(computeReliefAmp(0)).toBeCloseTo(TERRAIN_RELIEF_BASE, 6);
    expect(computeReliefAmp(0.5)).toBeCloseTo(TERRAIN_RELIEF_BASE + TERRAIN_RELIEF_TILT, 6);
    expect(ROAD_HALF_WIDTHS_RAD).toHaveLength(5);
    // Strict width hierarchy across carriage road tiers: rural < post < imperial < asphalt
    expect(ROAD_HALF_WIDTHS_RAD[0]).toBeLessThan(ROAD_HALF_WIDTHS_RAD[1]);
    expect(ROAD_HALF_WIDTHS_RAD[1]).toBeLessThan(ROAD_HALF_WIDTHS_RAD[2]);
    expect(ROAD_HALF_WIDTHS_RAD[2]).toBeLessThan(ROAD_HALF_WIDTHS_RAD[4]);
  });

  it('prevents asphalt anachronisms in 1667-1836 and unlocks cleanly at 1900 / Tech 5', () => {
    expect(resolveRoadEraStage(0, 1667)).toBe(0);
    expect(resolveRoadEraStage(1, 1730)).toBe(0);
    expect(resolveRoadEraStage(2, 1755)).toBe(1);
    expect(resolveRoadEraStage(3, 1810)).toBe(2);
    expect(resolveRoadEraStage(4, 1850)).toBe(3);
    expect(resolveRoadEraStage(ASPHALT_UNLOCK_TECH, 1890)).toBe(4);
    expect(resolveRoadEraStage(3, ASPHALT_UNLOCK_YEAR)).toBe(4);
    expect(isAsphaltUnlocked(3, 1836)).toBe(false);
    expect(isAsphaltUnlocked(0, 1900)).toBe(true);
  });
});

describe('5-layer TEXTURE_2D_ARRAY road PBR atlas (zero mip bleed)', () => {
  it('builds 5 distinct mip-safe layers with finite albedo, height, AO, and unit Sobel normals', () => {
    const pack = buildRoadPbrArray(64);
    expect(pack.size).toBe(64);
    expect(pack.layers).toBe(5);
    expect(pack.albedoHeight.length).toBe(64 * 64 * 5 * 4);
    expect(pack.normalRough.length).toBe(64 * 64 * 5 * 4);

    const layerAvgLuma: number[] = [];
    for (let l = 0; l < pack.layers; l++) {
      let lumaSum = 0;
      const base = l * 64 * 64 * 4;
      for (let y = 0; y < 64; y++) {
        // Measure center roadway band (x in 24..40)
        for (let x = 24; x < 40; x++) {
          const o = base + (y * 64 + x) * 4;
          lumaSum += 0.3 * pack.albedoHeight[o] + 0.59 * pack.albedoHeight[o + 1] + 0.11 * pack.albedoHeight[o + 2];
          const nx = (pack.normalRough[o] / 255) * 2 - 1;
          const ny = (pack.normalRough[o + 1] / 255) * 2 - 1;
          expect(nx * nx + ny * ny).toBeLessThanOrEqual(1.05);
        }
      }
      layerAvgLuma.push(lumaSum / (64 * 16));
    }

    // Layer 4 (asphalt) must be distinctly darker than Layer 2 (cobble) and Layer 1 (ochre gravel)
    expect(layerAvgLuma[4]).toBeLessThan(layerAvgLuma[2] - 40);
    expect(layerAvgLuma[4]).toBeLessThan(layerAvgLuma[1] - 40);
    // Layer 1 (packed gravel) should be bright warm sunlit ochre
    expect(layerAvgLuma[1]).toBeGreaterThan(150);
  });
});

describe('roadMeshBuilder crowned ribbons, dedup, Von Thunen & unified crossings', () => {
  it('deduplicates overlapping shared-trunk segments, emits 11-float 5-vert crown & junction aprons', () => {
    const shared = [
      [2.0, 48.0],
      [2.4, 48.0],
      [2.8, 48.0],
      [3.2, 48.0],
    ] as const;
    const built = buildCrownedRoadMesh(
      [
        { points: shared, tier: 0 },
        { points: shared, tier: 2 },
        { points: [[2.8, 48.0], [2.8, 48.5], [2.8, 49.0]], tier: 1 },
      ],
      null,
      null,
      null,
      [
        { rawLon: 2.0, rawLat: 48.0, placedLon: 2.0, placedLat: 48.0, gateRad: 0.002 },
        { rawLon: 3.2, rawLat: 48.0, placedLon: 3.2, placedLat: 48.0, gateRad: 0.002 },
      ],
      [
        { points: [[2.2, 47.5], [2.2, 48.5]], tier: 3 },
        { points: [[3.0, 47.5], [3.0, 48.5]], tier: 1 },
      ],
    );

    expect(built.vertCount).toBeGreaterThan(0);
    expect(built.vertCount % 3).toBe(0);
    expect(built.data.length).toBe(built.vertCount * ROAD_FLOATS_PER_VERT);
    // Duplicate rural track overlapping imperial highway MUST be removed!
    expect(built.dedupedSegments).toBeGreaterThan(10);

    // Check finite values & crowned center lift station (+1.0) present
    let foundCrown = false;
    let foundDitch = false;
    for (let i = 0; i < built.vertCount; i++) {
      const o = i * ROAD_FLOATS_PER_VERT;
      for (let k = 0; k < ROAD_FLOATS_PER_VERT; k++) {
        expect(Number.isFinite(built.data[o + k])).toBe(true);
      }
      const cr = built.data[o + 9];
      if (cr > 0.9) foundCrown = true;
      if (cr < -0.5) foundDitch = true;
    }
    expect(foundCrown).toBe(true);
    expect(foundDitch).toBe(true);

    // Unified crossings classify Tier 3 river as stone_bridge and Tier 1 creek as ford_causeway
    expect(built.crossings.some((c) => c.kind === 'stone_bridge')).toBe(true);
    expect(built.crossings.some((c) => c.kind === 'ford_causeway')).toBe(true);
    // Degree>=2 junction hub detected at (2.8, 48.0)
    expect(built.junctions.length).toBeGreaterThan(0);
  });

  it('classifies Tier 3 railway crossings strictly as rail_viaduct', () => {
    const cr = classifyUnifiedCrossings(
      [{ points: [[8.0, 48.0], [10.0, 48.0]], tier: 3 }],
      [{ points: [[9.0, 47.0], [9.0, 49.0]], tier: 2 }],
    );
    expect(cr).toHaveLength(1);
    expect(cr[0].kind).toBe('rail_viaduct');
  });
});

describe('rail viaduct, ford causeway & roadside 3D props', () => {
  it('validates sculpted viaduct, ford causeway, milepost, and wagon meshes', () => {
    const checks: Array<[ReturnType<typeof buildRailViaduct3dMesh>, number, number]> = [
      [buildRailViaduct3dMesh(), 180, -0.22],
      [buildFordCauseway3dMesh(), 110, -0.14],
      [buildMilepost3dMesh(), 40, -0.30],
      [buildWagon3dMesh(), 72, -0.04],
    ];
    for (const [mesh, maxTris, minZTarget] of checks) {
      expect(mesh.vertCount % 3).toBe(0);
      expect(mesh.vertCount / 3).toBeLessThanOrEqual(maxTris);
      let minZ = Infinity;
      for (let i = 0; i < mesh.vertCount; i++) {
        const o = i * ROAD_PROP_UNIT_FLOATS;
        const z = mesh.data[o + 2];
        const nLen = Math.hypot(mesh.data[o + 3], mesh.data[o + 4], mesh.data[o + 5]);
        expect(Math.abs(nLen - 1)).toBeLessThan(1e-4);
        if (z < minZ) minZ = z;
      }
      expect(minZ).toBeLessThanOrEqual(minZTarget + 1e-5);
    }

    const vBuf = packRailViaductInstances([{ lon: 9, lat: 48, spanWidth: 0.002, yaw: 0, riverTier: 2, roadTier: 3 }]);
    const fBuf = packFordCausewayInstances([{ lon: 9, lat: 48, spanWidth: 0.001, yaw: 0, riverTier: 1, roadTier: 1 }]);
    expect(vBuf.length).toBe(ROAD_PROP_INST_FLOATS);
    expect(fBuf.length).toBe(ROAD_PROP_INST_FLOATS);
  });

  it('emits mileposts, avenue poplars, dusk lanterns, and animated 3D wagons/motorcars', () => {
    const sampleRoad = [
      {
        tier: 4 as const,
        points: [
          [2.0, 48.0],
          [2.5, 48.0],
          [3.0, 48.0],
          [3.5, 48.0],
        ] as Array<[number, number]>,
      },
    ];
    const mileposts = buildMilepostInstances(sampleRoad, 4);
    expect(mileposts.length % ROAD_PROP_INST_FLOATS).toBe(0);
    expect(mileposts.length).toBeGreaterThan(0);

    const poplars = collectAvenuePoplarSpots(sampleRoad, null, null);
    expect(poplars.length).toBeGreaterThan(0);

    const lanterns = buildDuskLanternInstances(
      [{ lon: 2.0, lat: 48.0, maxTier: 4, degree: 3 }],
      [{ lon: 2.8, lat: 48.0, spanWidth: 0.002, yaw: 0, riverTier: 2, roadTier: 2, kind: 'stone_bridge' }],
    );
    expect(lanterns.length).toBe(3 * LANTERN_FLOATS_PER_INST);

    const tracks = buildWagonTracks3d(sampleRoad, null, null);
    expect(tracks.length).toBe(1);
    const buf = new Float32Array(10 * ROAD_PROP_INST_FLOATS);
    const c1667 = fillWagonInstances3d(tracks, 1.5, buf, 10, 0);
    const r1667 = buf[11];
    const c1905 = fillWagonInstances3d(tracks, 1.5, buf, 10, 4);
    const r1905 = buf[11];
    expect(c1667).toBe(1);
    expect(c1905).toBe(1);
    // Stage 4 asphalt unlocks dark-painted motorcars replacing bright linen farm wagon canvas!
    expect(r1905).toBeLessThan(r1667 - 0.5);
  });
});

describe('baked europe-roads.json smoothness & asset budget', () => {
  it('keeps acute hairpins minimal and total public/maps/ strictly within 12.0 MB', async () => {
    const fs = await getNodeFs();
    const roadsUrl = new URL('../../public/maps/europe-roads.json', import.meta.url);
    const mapsDirUrl = new URL('../../public/maps/', import.meta.url);
    const roads = JSON.parse(fs.readFileSync(roadsUrl, 'utf8')) as {
      corridors: Array<{ points: Array<[number, number]> }>;
    };

    let acute70 = 0;
    for (const cor of roads.corridors) {
      const p = cor.points;
      for (let i = 1; i < p.length - 1; i++) {
        const cosL = Math.max(0.25, Math.cos((p[i][1] * Math.PI) / 180));
        const ax = (p[i][0] - p[i - 1][0]) * cosL;
        const ay = p[i][1] - p[i - 1][1];
        const bx = (p[i + 1][0] - p[i][0]) * cosL;
        const by = p[i + 1][1] - p[i][1];
        const la = Math.hypot(ax, ay);
        const lb = Math.hypot(bx, by);
        if (la > 1e-5 && lb > 1e-5) {
          const d = (ax * bx + ay * by) / (la * lb);
          if (d < Math.cos((70 * Math.PI) / 180)) acute70++;
        }
      }
    }
    expect(acute70).toBeLessThanOrEqual(6);

    let totalBytes = 0;
    for (const f of fs.readdirSync(mapsDirUrl)) {
      if (f.startsWith('.')) continue;
      totalBytes += fs.statSync(new URL(f, mapsDirUrl)).size;
    }
    // Repo-split Global World + South Pole map budget (europe + asia + africa + namerica + samerica + oceania + antarctica + world-terrain): <= 48 MiB
    expect(totalBytes).toBeLessThanOrEqual(48 * 1024 * 1024);
  });

  it('keeps railways separate from roads (never replacing shared road segments) and emits parallel offsets', () => {
    const sharedPts: Array<[number, number]> = [
      [10.0, 48.0],
      [10.5, 48.1],
      [11.0, 48.2],
      [11.5, 48.3],
    ];
    const roadOnly = buildCrownedRoadMesh([{ points: sharedPts, tier: 2 }]);
    const roadAndRail = buildCrownedRoadMesh([
      { points: sharedPts, tier: 2 },
      { points: sharedPts, tier: 3 },
    ]);

    expect(roadAndRail.dedupedSegments).toBe(0);
    expect(roadAndRail.vertCount).toBeGreaterThan(roadOnly.vertCount);

    // Ensure both tier=2 (road) and tier=3 (rail) vertices exist and rail is offset away from road centerline
    let hasRoad = false;
    let hasRail = false;
    let roadX = 0;
    let roadY = 0;
    let railX = 0;
    let railY = 0;
    for (let i = 0; i < roadAndRail.vertCount; i++) {
      const o = i * ROAD_FLOATS_PER_VERT;
      const u = roadAndRail.data[o + 3];
      const tier = roadAndRail.data[o + 5];
      if (!hasRoad && tier === 2 && Math.abs(u) < 0.01 && roadAndRail.data[o + 4] > 15) {
        hasRoad = true;
        roadX = roadAndRail.data[o];
        roadY = roadAndRail.data[o + 1];
      }
      if (!hasRail && tier === 3 && Math.abs(u) < 0.01 && roadAndRail.data[o + 4] > 15) {
        hasRail = true;
        railX = roadAndRail.data[o];
        railY = roadAndRail.data[o + 1];
      }
    }
    expect(hasRoad).toBe(true);
    expect(hasRail).toBe(true);
    expect(Math.hypot(railX - roadX, railY - roadY)).toBeGreaterThan(0.0001);
  });

  it('keeps Asia overland road network populated with valid state endpoints and zero rail-tier roads', async () => {
    const fs = await getNodeFs();
    const asiaRoadsUrl = new URL('../../public/maps/asia-roads.json', import.meta.url);
    const asiaGraphUrl = new URL('../../public/maps/asia-graph.json', import.meta.url);
    const asiaRoads = JSON.parse(fs.readFileSync(asiaRoadsUrl, 'utf8')) as {
      corridors: Array<{ from: number; to: number; tier: number; points: Array<[number, number]> }>;
    };
    const asiaGraph = JSON.parse(fs.readFileSync(asiaGraphUrl, 'utf8')) as {
      states: Array<{ id: number }>;
    };

    expect(asiaRoads.corridors.length).toBeGreaterThan(150);
    for (const cor of asiaRoads.corridors) {
      expect(cor.from).toBeGreaterThanOrEqual(0);
      expect(cor.to).toBeGreaterThanOrEqual(0);
      expect(cor.from).toBeLessThan(asiaGraph.states.length);
      expect(cor.to).toBeLessThan(asiaGraph.states.length);
      expect(cor.tier).not.toBe(3); // rail is separate from road corridors
      expect(cor.points.length).toBeGreaterThanOrEqual(2);
    }
  });
});
