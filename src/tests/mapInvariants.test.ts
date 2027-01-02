import { describe, expect, it } from 'vitest';

import {
  COUNTRIES_1667,
  STATE_ENDOWMENTS_1667,
} from '../data/scenario1667.ts';
import {
  COUNTRIES_1836,
  getBookmarkCountries,
  resolveStateOwnerKey,
  STATE_ENDOWMENTS_1836,
  STATE_OWNER_OVERRIDES_1836,
} from '../data/scenario1836.ts';
import {
  parseEgmMesh,
  parseTerrainPackAsync,
  type EgmMeshData,
  type TerrainPackData,
} from '../map/pickBuffer.ts';
import type {
  EdgeKind,
  EuropeGraphData,
  EuropeLocationsData,
  TerrainKind,
} from '../types/map.ts';
import { mergeEurasiaGraphs, type AsiaGraphData } from '../map/eurasiaMerge.ts';
import type { BookmarkId } from '../types/sim.ts';

interface NodeFsLike {
  readFileSync(fileUrl: URL): Uint8Array;
  readFileSync(fileUrl: URL, encoding: 'utf8'): string;
}

const GRAPH_URL = new URL('../../public/maps/europe-graph.json', import.meta.url);
const LOCATIONS_URL = new URL('../../public/maps/europe-locations.json', import.meta.url);
const TERRAIN_URL = new URL('../../public/maps/europe-terrain.bin', import.meta.url);
const EGM_URL = new URL('../../public/maps/europe-globe-mesh.bin', import.meta.url);
const ASIA_GRAPH_URL = new URL('../../public/maps/asia-graph.json', import.meta.url);

const VALID_TERRAIN_KINDS: ReadonlySet<TerrainKind> = new Set([
  'plains',
  'hills',
  'mountains',
  'marsh',
  'forest',
  'steppe',
]);

const VALID_EDGE_KINDS: ReadonlySet<EdgeKind> = new Set([
  'land',
  'river',
  'sea',
  'strait',
]);

interface LakeCheckSpec {
  name: string;
  minLon: number;
  maxLon: number;
  minLat: number;
  maxLat: number;
  minWaterTexels: number;
}

const CARVED_INLAND_LAKES: readonly LakeCheckSpec[] = [
  { name: 'Lake Geneva', minLon: 6.15, maxLon: 6.95, minLat: 46.2, maxLat: 46.52, minWaterTexels: 8 },
  { name: 'Lake Neuchatel', minLon: 6.65, maxLon: 7.05, minLat: 46.78, maxLat: 47.02, minWaterTexels: 5 },
  { name: 'Lake Constance', minLon: 9.0, maxLon: 9.75, minLat: 47.48, maxLat: 47.82, minWaterTexels: 12 },
  { name: 'Lake Ladoga', minLon: 29.8, maxLon: 33.0, minLat: 59.9, maxLat: 61.8, minWaterTexels: 400 },
  { name: 'Lake Onega', minLon: 34.2, maxLon: 36.6, minLat: 61.0, maxLat: 62.9, minWaterTexels: 300 },
  { name: 'Lake Balaton', minLon: 17.2, maxLon: 18.2, minLat: 46.7, maxLat: 47.1, minWaterTexels: 15 },
  { name: 'Lake Vanern', minLon: 12.3, maxLon: 14.1, minLat: 58.35, maxLat: 59.4, minWaterTexels: 150 },
];

async function getNodeFs(): Promise<NodeFsLike> {
  const modId = 'node:fs';
  return (await import(/* @vite-ignore */ modId)) as NodeFsLike;
}

function toExactArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const ab = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(ab).set(bytes);
  return ab;
}

interface LoadedMapArtifacts {
  graph: EuropeGraphData;
  locations: EuropeLocationsData;
  terrain: TerrainPackData;
  terrainByteLength: number;
  egm: EgmMeshData;
}

let cachedArtifactsPromise: Promise<LoadedMapArtifacts> | null = null;

async function loadMapArtifacts(): Promise<LoadedMapArtifacts> {
  if (!cachedArtifactsPromise) {
    cachedArtifactsPromise = (async () => {
      const fs = await getNodeFs();
      const graph = JSON.parse(fs.readFileSync(GRAPH_URL, 'utf8')) as EuropeGraphData;
      const locations = JSON.parse(fs.readFileSync(LOCATIONS_URL, 'utf8')) as EuropeLocationsData;
      const rawTerrain = fs.readFileSync(TERRAIN_URL);
      const terrain = await parseTerrainPackAsync(toExactArrayBuffer(rawTerrain), 'ETM1');
      const rawEgm = fs.readFileSync(EGM_URL);
      const egm = parseEgmMesh(toExactArrayBuffer(rawEgm));
      return { graph, locations, terrain, terrainByteLength: rawTerrain.byteLength, egm };
    })();
  }
  return cachedArtifactsPromise;
}

function sampleNearestElevByte(terrain: TerrainPackData, lon: number, lat: number): number {
  const u = (lon - terrain.minLon) / (terrain.maxLon - terrain.minLon);
  const v = (terrain.maxLat - lat) / (terrain.maxLat - terrain.minLat);
  const px = Math.max(0, Math.min(terrain.width - 1, Math.round(u * (terrain.width - 1))));
  const py = Math.max(0, Math.min(terrain.height - 1, Math.round(v * (terrain.height - 1))));
  return terrain.rgba[(py * terrain.width + px) * 4];
}

function sampleMax3x3ElevByte(terrain: TerrainPackData, lon: number, lat: number): number {
  const u = (lon - terrain.minLon) / (terrain.maxLon - terrain.minLon);
  const v = (terrain.maxLat - lat) / (terrain.maxLat - terrain.minLat);
  const cx = Math.max(0, Math.min(terrain.width - 1, Math.round(u * (terrain.width - 1))));
  const cy = Math.max(0, Math.min(terrain.height - 1, Math.round(v * (terrain.height - 1))));
  let maxVal = 0;
  for (let dy = -1; dy <= 1; dy++) {
    const py = Math.max(0, Math.min(terrain.height - 1, cy + dy));
    for (let dx = -1; dx <= 1; dx++) {
      const px = Math.max(0, Math.min(terrain.width - 1, cx + dx));
      const val = terrain.rgba[(py * terrain.width + px) * 4];
      if (val > maxVal) maxVal = val;
    }
  }
  return maxVal;
}

describe('Map data CI invariants (europe-graph, europe-locations, europe-globe-mesh EGM3, europe-terrain ETM1)', () => {
  it('verifies all 286 historical states have valid finite lon/lat, unit centroids, metadata, and EGM3 parity', async () => {
    const { graph, locations, terrain, egm } = await loadMapArtifacts();

    expect(graph.states.length).toBe(286);
    expect(egm.stateCount).toBe(graph.states.length);
    expect(egm.locationCount).toBe(locations.locations.length);
    const seenNames = new Set<string>();

    for (let i = 0; i < graph.states.length; i++) {
      const st = graph.states[i];
      expect(st.id).toBe(i);
      expect(typeof st.name).toBe('string');
      expect(st.name.trim().length).toBeGreaterThan(0);
      expect(seenNames.has(st.name)).toBe(false);
      seenNames.add(st.name);

      expect(Number.isFinite(st.lon)).toBe(true);
      expect(Number.isFinite(st.lat)).toBe(true);
      expect(st.lon).toBeGreaterThanOrEqual(terrain.minLon);
      expect(st.lon).toBeLessThanOrEqual(terrain.maxLon);
      expect(st.lat).toBeGreaterThanOrEqual(terrain.minLat);
      expect(st.lat).toBeLessThanOrEqual(terrain.maxLat);

      const [cx, cy, cz] = st.centroid3d;
      expect(Number.isFinite(cx) && Number.isFinite(cy) && Number.isFinite(cz)).toBe(true);
      const len = Math.hypot(cx, cy, cz);
      expect(len).toBeGreaterThan(0.99);
      expect(len).toBeLessThan(1.01);

      expect(Number.isFinite(st.areaKm2) && st.areaKm2 > 0).toBe(true);
      expect(VALID_TERRAIN_KINDS.has(st.terrain)).toBe(true);
      expect(Number.isFinite(st.harborQuality)).toBe(true);
      expect(st.harborQuality).toBeGreaterThanOrEqual(0);
      expect(st.harborQuality).toBeLessThanOrEqual(1);

      for (const cap of Object.values(st.resources)) {
        expect(Number.isFinite(cap)).toBe(true);
        expect(cap).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('verifies symmetric adjacency, zero self-loops, valid edge weights, and full graph connectivity', async () => {
    const { graph } = await loadMapArtifacts();
    const n = graph.states.length;

    expect(graph.edges.length).toBeGreaterThan(500);

    const directed = new Map<string, number>();
    const undirectedSeen = new Set<string>();
    const adj: Set<number>[] = Array.from({ length: n }, () => new Set<number>());

    for (const e of graph.edges) {
      expect(Number.isInteger(e.from) && e.from >= 0 && e.from < n).toBe(true);
      expect(Number.isInteger(e.to) && e.to >= 0 && e.to < n).toBe(true);
      expect(e.from).not.toBe(e.to); // zero self-loops
      expect(Number.isFinite(e.distanceKm) && e.distanceKm > 0).toBe(true);
      expect(Number.isFinite(e.terrainMultiplier) && e.terrainMultiplier > 0).toBe(true);
      expect(VALID_EDGE_KINDS.has(e.kind)).toBe(true);

      const dirKey = `${e.from}->${e.to}`;
      expect(directed.has(dirKey)).toBe(false);
      directed.set(dirKey, e.distanceKm);

      const lo = Math.min(e.from, e.to);
      const hi = Math.max(e.from, e.to);
      undirectedSeen.add(`${lo}-${hi}`);
      adj[e.from].add(e.to);
      adj[e.to].add(e.from);
    }

    const isCanonicalUndirected = directed.size === undirectedSeen.size;
    if (!isCanonicalUndirected) {
      for (const [key, dist] of directed) {
        const [fromStr, toStr] = key.split('->');
        const revKey = `${toStr}->${fromStr}`;
        expect(directed.has(revKey)).toBe(true);
        expect(directed.get(revKey)).toBe(dist);
      }
    }

    for (let u = 0; u < n; u++) {
      expect(adj[u].has(u)).toBe(false);
      expect(adj[u].size).toBeGreaterThanOrEqual(1); // zero isolated states
      for (const v of adj[u]) {
        expect(adj[v].has(u)).toBe(true);
      }
    }

    // Single connected component across all historical states
    const visited = new Uint8Array(n);
    const queue = [0];
    visited[0] = 1;
    let reached = 0;
    while (queue.length > 0) {
      const u = queue.pop()!;
      reached++;
      for (const v of adj[u]) {
        if (!visited[v]) {
          visited[v] = 1;
          queue.push(v);
        }
      }
    }
    expect(reached).toBe(n);
  });

  it('verifies all inland historical states are geographically contiguous in EGM3 (zero split mainland states)', async () => {
    const { graph, egm } = await loadMapArtifacts();
    const stateNodes = Array.from({ length: egm.stateCount }, () => new Set<string>());
    const stateAdj = Array.from({ length: egm.stateCount }, () => new Map<string, Set<string>>());

    const quantizeVertex = (vIdx: number): string => {
      const qLon = Math.round(egm.lonLat[vIdx * 2] * 10000);
      const qLat = Math.round(egm.lonLat[vIdx * 2 + 1] * 10000);
      return `${qLon},${qLat}`;
    };

    for (let t = 0; t < egm.triIndexCount; t += 3) {
      const a = egm.triIndices[t];
      const b = egm.triIndices[t + 1];
      const c = egm.triIndices[t + 2];
      const s = egm.vertexStateId[a];
      if (s !== egm.vertexStateId[b] || s !== egm.vertexStateId[c]) continue;
      const ka = quantizeVertex(a);
      const kb = quantizeVertex(b);
      const kc = quantizeVertex(c);
      const nodes = stateNodes[s];
      nodes.add(ka);
      nodes.add(kb);
      nodes.add(kc);
      const adj = stateAdj[s];
      for (const [u, v] of [
        [ka, kb],
        [kb, kc],
        [kc, ka],
      ]) {
        let su = adj.get(u);
        if (!su) {
          su = new Set<string>();
          adj.set(u, su);
        }
        su.add(v);
        let sv = adj.get(v);
        if (!sv) {
          sv = new Set<string>();
          adj.set(v, sv);
        }
        sv.add(u);
      }
    }

    const splitInlandStates: string[] = [];
    for (let s = 0; s < egm.stateCount; s++) {
      const nodes = stateNodes[s];
      expect(nodes.size, `State "${graph.states[s].name}" (${s}) has 0 mesh triangles`).toBeGreaterThan(0);

      if (graph.states[s].coastal) continue; // Coastal/archipelago states legitimately span islands

      const adj = stateAdj[s];
      const seen = new Set<string>();
      let components = 0;
      for (const start of nodes) {
        if (seen.has(start)) continue;
        components++;
        const queue = [start];
        seen.add(start);
        while (queue.length > 0) {
          const u = queue.pop()!;
          for (const v of adj.get(u) ?? []) {
            if (!seen.has(v)) {
              seen.add(v);
              queue.push(v);
            }
          }
        }
      }
      if (components > 1) {
        splitInlandStates.push(`${graph.states[s].name} (id=${s}, components=${components})`);
      }
    }

    expect(
      splitInlandStates,
      `Found split non-contiguous inland states:\n${splitInlandStates.join('\n')}`,
    ).toEqual([]);
  });

  it('verifies 100% valid 1667 & 1836 country ownership, matching capitals, and zero stale overrides/endowments', async () => {
    const { graph } = await loadMapArtifacts();
    const fsMod = 'node:fs';
    const fs = (await import(/* @vite-ignore */ fsMod)) as NodeFsLike;
    const asiaGraph = JSON.parse(fs.readFileSync(ASIA_GRAPH_URL, 'utf8')) as AsiaGraphData;
    const { graph: merged } = mergeEurasiaGraphs(graph, asiaGraph, 0);
    const euStateByName = new Map(graph.states.map((st) => [st.name, st]));
    const stateByName = new Map(merged.states.map((st) => [st.name, st]));
    const bookmarks: BookmarkId[] = ['1667', '1836'];
    const ownersByBookmark: Record<BookmarkId, string[]> = { '1667': [], '1836': [] };

    // Zero stale scenario override / endowment keys
    const staleOverrides = Object.keys(STATE_OWNER_OVERRIDES_1836).filter((k) => !euStateByName.has(k));
    expect(staleOverrides, `Stale STATE_OWNER_OVERRIDES_1836 keys: ${staleOverrides.join(', ')}`).toEqual([]);

    const staleEndowments1667 = Object.keys(STATE_ENDOWMENTS_1667).filter((k) => !stateByName.has(k));
    expect(staleEndowments1667, `Stale STATE_ENDOWMENTS_1667 keys: ${staleEndowments1667.join(', ')}`).toEqual([]);

    const staleEndowments1836 = Object.keys(STATE_ENDOWMENTS_1836).filter((k) => !stateByName.has(k));
    expect(staleEndowments1836, `Stale STATE_ENDOWMENTS_1836 keys: ${staleEndowments1836.join(', ')}`).toEqual([]);

    for (const bookmark of bookmarks) {
      const countries = getBookmarkCountries(bookmark);
      expect(countries.length).toBe(398);
      const validKeys = new Set(countries.map((c) => c.key));
      const stateCountByCountry = new Map<string, number>();

      for (const st of merged.states) {
        const ownerKey = resolveStateOwnerKey(st.name, st.initialCountryId, bookmark);
        expect(
          validKeys.has(ownerKey),
          `State "${st.name}" (${st.id}) has invalid owner "${ownerKey}" in ${bookmark}`,
        ).toBe(true);
        stateCountByCountry.set(ownerKey, (stateCountByCountry.get(ownerKey) ?? 0) + 1);
        ownersByBookmark[bookmark].push(ownerKey);
      }

      // Only Eurasia packs are asserted here until global continent packs are generated on disk
      const eurasiaCountries = countries.slice(0, 93);
      for (const c of eurasiaCountries) {
        expect(
          stateCountByCountry.get(c.key) ?? 0,
          `Country "${c.key}" owns 0 states in bookmark ${bookmark}`,
        ).toBeGreaterThanOrEqual(1);
      }

      // Every playable Eurasia country's capitalHubName must exist in the merged Eurasia graph and belong to that country
      const seedList = (bookmark === '1836' ? COUNTRIES_1836 : COUNTRIES_1667).slice(0, 93);
      for (const c of seedList) {
        const capState = stateByName.get(c.capitalHubName);
        expect(
          capState,
          `Country "${c.key}" capitalHubName "${c.capitalHubName}" missing from Eurasia graph in ${bookmark}`,
        ).toBeDefined();
        const capOwner = resolveStateOwnerKey(capState!.name, capState!.initialCountryId, bookmark);
        expect(
          capOwner,
          `Country "${c.key}" capital "${c.capitalHubName}" is owned by "${capOwner}" in ${bookmark}`,
        ).toBe(c.key);
      }
    }

    // 1836 must genuinely reshape Europe relative to 1667
    let changedStates = 0;
    for (let i = 0; i < graph.states.length; i++) {
      if (ownersByBookmark['1667'][i] !== ownersByBookmark['1836'][i]) {
        changedStates++;
      }
    }
    expect(changedStates).toBeGreaterThanOrEqual(50);
  });

  it('verifies ETM1 terrain pack header, bounds, sea level, zero 255 plateau clipping, and varied Iceland relief', async () => {
    const { terrain, terrainByteLength } = await loadMapArtifacts();

    expect(terrain.magic).toBe('ETM1');
    expect(terrain.width).toBe(2048);
    expect(terrain.height).toBe(2048);
    expect(terrain.rgba.byteLength).toBe(terrain.width * terrain.height * 4);
    expect(terrainByteLength).toBeGreaterThan(32);
    expect(terrainByteLength).toBeLessThanOrEqual(32 + terrain.width * terrain.height * 4);
    expect(terrain.rgba.length).toBe(terrain.width * terrain.height * 4);

    expect(terrain.seaLevel).toBeGreaterThanOrEqual(32);
    expect(terrain.seaLevel).toBeLessThanOrEqual(128);
    expect(terrain.seaLevel).toBe(64);

    expect(terrain.minLon).toBe(-25);
    expect(terrain.maxLon).toBe(48);
    expect(terrain.minLat).toBe(34);
    expect(terrain.maxLat).toBe(72);

    let minR = 255;
    let maxR = 0;
    let count255 = 0;
    let waterPx = 0;
    let landPx = 0;
    let nonZeroCanopy = 0;
    let nonNeutralNormal = 0;

    for (let i = 0; i < terrain.rgba.length; i += 4) {
      const r = terrain.rgba[i];
      const g = terrain.rgba[i + 1];
      const b = terrain.rgba[i + 2];
      const a = terrain.rgba[i + 3];
      if (r < minR) minR = r;
      if (r > maxR) maxR = r;
      if (r === 255) count255++;
      if (r <= terrain.seaLevel) waterPx++;
      else landPx++;
      if (a > 0) nonZeroCanopy++;
      if (g !== 128 || b !== 128) nonNeutralNormal++;
    }

    // Smooth asymptotic Alpine peak compression: ZERO flat 255 plateau clipping!
    expect(count255).toBe(0);
    expect(maxR).toBeLessThan(255);
    expect(maxR).toBeGreaterThanOrEqual(220);
    expect(minR).toBeLessThan(terrain.seaLevel - 25);
    expect(waterPx).toBeGreaterThan(100_000);
    expect(landPx).toBeGreaterThan(100_000);
    expect(nonZeroCanopy).toBeGreaterThan(50_000);
    expect(nonNeutralNormal).toBeGreaterThan(100_000);

    // Verify Iceland has varied terrain (coastal lowlands + volcanic interior + compact glacier massifs)
    let iceLow = 0;
    let iceMid = 0;
    let iceHigh = 0;
    for (let py = 0; py < terrain.height; py++) {
      const lat = terrain.maxLat - (py / (terrain.height - 1)) * (terrain.maxLat - terrain.minLat);
      if (lat < 63.3 || lat > 66.6) continue;
      for (let px = 0; px < terrain.width; px++) {
        const lon = terrain.minLon + (px / (terrain.width - 1)) * (terrain.maxLon - terrain.minLon);
        if (lon < -24.5 || lon > -13.0) continue;
        const r = terrain.rgba[(py * terrain.width + px) * 4];
        if (r <= terrain.seaLevel) continue;
        if (r < 95) iceLow++;
        else if (r < 150) iceMid++;
        else iceHigh++;
      }
    }
    expect(iceLow).toBeGreaterThan(500);
    expect(iceMid).toBeGreaterThan(500);
    expect(iceHigh).toBeGreaterThan(100);
  });

  it('verifies carved inland lakes have water elevation <= seaLevel with freshwater depth variation', async () => {
    const { terrain } = await loadMapArtifacts();
    const { width, height, minLon, maxLon, minLat, maxLat, seaLevel, rgba } = terrain;

    for (const lake of CARVED_INLAND_LAKES) {
      let waterCount = 0;
      let landCount = 0;
      let minWaterR = 255;
      let maxWaterR = 0;
      const distinctWaterDepths = new Set<number>();

      for (let py = 0; py < height; py++) {
        const lat = maxLat - (py / (height - 1)) * (maxLat - minLat);
        if (lat < lake.minLat || lat > lake.maxLat) continue;
        for (let px = 0; px < width; px++) {
          const lon = minLon + (px / (width - 1)) * (maxLon - minLon);
          if (lon < lake.minLon || lon > lake.maxLon) continue;

          const r = rgba[(py * width + px) * 4];
          if (r <= seaLevel) {
            waterCount++;
            distinctWaterDepths.add(r);
            if (r < minWaterR) minWaterR = r;
            if (r > maxWaterR) maxWaterR = r;
          } else {
            landCount++;
          }
        }
      }

      expect(
        waterCount,
        `${lake.name} should have at least ${lake.minWaterTexels} carved water texels`,
      ).toBeGreaterThanOrEqual(lake.minWaterTexels);
      expect(landCount, `${lake.name} should be surrounded by dry land`).toBeGreaterThan(0);
      expect(maxWaterR, `${lake.name} water texels must be <= seaLevel`).toBeLessThanOrEqual(seaLevel);
      expect(minWaterR, `${lake.name} must not be a 0-depth abyssal cutout`).toBeGreaterThan(0);
      expect(
        distinctWaterDepths.size,
        `${lake.name} must have freshwater depth variation (not a flat cutout)`,
      ).toBeGreaterThanOrEqual(2);
      expect(maxWaterR - minWaterR, `${lake.name} must have non-zero depth spread`).toBeGreaterThanOrEqual(1);
    }

    // Alpine lake-rim taper guardrail: dry land immediately touching Geneva/Constance/Neuchatel must taper cleanly near seaLevel (no vertical cliff shear!)
    for (const alpineLake of CARVED_INLAND_LAKES.slice(0, 3)) {
      let rimChecked = 0;
      let maxRimR = 0;
      for (let py = 1; py < height - 1; py++) {
        const lat = maxLat - (py / (height - 1)) * (maxLat - minLat);
        if (lat < alpineLake.minLat || lat > alpineLake.maxLat) continue;
        for (let px = 1; px < width - 1; px++) {
          const lon = minLon + (px / (width - 1)) * (maxLon - minLon);
          if (lon < alpineLake.minLon || lon > alpineLake.maxLon) continue;
          const r = rgba[(py * width + px) * 4];
          if (r <= seaLevel) continue;
          const touchesLake =
            rgba[((py - 1) * width + px) * 4] <= seaLevel ||
            rgba[((py + 1) * width + px) * 4] <= seaLevel ||
            rgba[(py * width + (px - 1)) * 4] <= seaLevel ||
            rgba[(py * width + (px + 1)) * 4] <= seaLevel;
          if (!touchesLake) continue;
          rimChecked++;
          if (r > maxRimR) maxRimR = r;
        }
      }
      expect(rimChecked, `${alpineLake.name} should have dry shore rim texels`).toBeGreaterThan(4);
      expect(
        maxRimR,
        `${alpineLake.name} shore rim texels must taper cleanly near seaLevel (no vertical cliff shear)`,
      ).toBeLessThanOrEqual(seaLevel + 8);
    }

    // Eastern Anatolia context continuity guardrail: Bosphorus/Anatolia across from Constantinople must carry dry ETM1 land relief (not r=40 ocean cutoff!)
    expect(sampleNearestElevByte(terrain, 29.5, 40.8)).toBeGreaterThan(seaLevel);
  });

  it('verifies settlement land-placement invariants: 0 wet state hubs and 0 deep-ocean locations', async () => {
    const { graph, locations, terrain } = await loadMapArtifacts();
    const { minLon, maxLon, minLat, maxLat, seaLevel } = terrain;

    expect(locations.locations.length).toBeGreaterThanOrEqual(graph.states.length);

    const locById = new Map(locations.locations.map((loc) => [loc.id, loc]));
    const coveredLocIds = new Set<number>();

    for (const st of graph.states) {
      expect(Array.isArray(st.locationIds) && st.locationIds.length >= 1).toBe(true);
      for (const lid of st.locationIds ?? []) {
        const loc = locById.get(lid);
        expect(loc, `State "${st.name}" references missing locationId ${lid}`).toBeDefined();
        expect(loc!.stateId).toBe(st.id);
        coveredLocIds.add(lid);
      }

      const r = sampleNearestElevByte(terrain, st.lon, st.lat);
      // Every single historical state hub must sit strictly on dry land (ZERO wet hubs!)
      expect(
        r,
        `State hub "${st.name}" (${st.lon}, ${st.lat}) sits on water (r=${r} <= ${seaLevel})`,
      ).toBeGreaterThan(seaLevel);
    }

    for (const loc of locations.locations) {
      expect(coveredLocIds.has(loc.id)).toBe(true);
      expect(loc.stateId).toBeGreaterThanOrEqual(0);
      expect(loc.stateId).toBeLessThan(graph.states.length);

      expect(Number.isFinite(loc.lon)).toBe(true);
      expect(Number.isFinite(loc.lat)).toBe(true);
      expect(loc.lon).toBeGreaterThanOrEqual(minLon);
      expect(loc.lon).toBeLessThanOrEqual(maxLon);
      expect(loc.lat).toBeGreaterThanOrEqual(minLat);
      expect(loc.lat).toBeLessThanOrEqual(maxLat);

      const [cx, cy, cz] = loc.centroid3d;
      expect(Number.isFinite(cx) && Number.isFinite(cy) && Number.isFinite(cz)).toBe(true);
      const len = Math.hypot(cx, cy, cz);
      expect(len).toBeGreaterThan(0.99);
      expect(len).toBeLessThan(1.01);
      expect(Number.isFinite(loc.areaKm2) && loc.areaKm2 > 0).toBe(true);

      const r = sampleNearestElevByte(terrain, loc.lon, loc.lat);
      const max3x3 = sampleMax3x3ElevByte(terrain, loc.lon, loc.lat);

      // Zero locations in deep ocean
      expect(
        r,
        `Location "${loc.name}" (${loc.lon}, ${loc.lat}) sits in deep ocean (r=${r}, seaLevel=${seaLevel})`,
      ).toBeGreaterThanOrEqual(seaLevel - 10);

      // Every inland location must sit strictly on dry land
      if (!loc.coastal) {
        expect(
          r,
          `Inland location "${loc.name}" (${loc.lon}, ${loc.lat}) sits on water (r=${r} <= ${seaLevel})`,
        ).toBeGreaterThan(seaLevel);
      }

      // Every coastal/island location must touch dry land within 1 ETM1 texel
      expect(
        max3x3,
        `Location "${loc.name}" (${loc.lon}, ${loc.lat}) has no dry land in 3x3 ETM1 neighborhood (max3x3=${max3x3})`,
      ).toBeGreaterThan(seaLevel);
    }
  });

  it('scales grain and fiber district caps to real-world agricultural potential (chernozem > alpine/micro)', async () => {
    const { graph } = await loadMapArtifacts();
    const byName = new Map(graph.states.map((s) => [s.name, s]));

    for (const s of graph.states) {
      expect(s.resources.grainCap).toBeGreaterThanOrEqual(2);
      expect(s.resources.grainCap).toBeLessThanOrEqual(64);
      expect(s.resources.fiberCap).toBeGreaterThanOrEqual(1);
      expect(s.resources.fiberCap).toBeLessThanOrEqual(36);
    }

    const zap = byName.get('Zaporizhzhia')!;
    const pol = byName.get('Poltava')!;
    const hun = byName.get('Central Hungary')!;
    const tyr = byName.get('Tyrol')!;
    const ven = byName.get('Venice')!;
    expect(zap.resources.grainCap).toBeGreaterThanOrEqual(45);
    expect(pol.resources.grainCap).toBeGreaterThanOrEqual(35);
    expect(hun.resources.grainCap).toBeGreaterThan(tyr.resources.grainCap * 3);
    expect(zap.resources.grainCap).toBeGreaterThan(ven.resources.grainCap * 10);
  });
});
