import { describe, expect, it } from 'vitest';
import type { EuropeGraphData } from '../types/map.ts';
import { RiverRenderer } from '../map/riverRenderer.ts';

interface NodeFsLike {
  readFileSync(fileUrl: URL): Uint8Array;
  readFileSync(fileUrl: URL, encoding: 'utf8'): string;
}

const TERRAIN_URL = new URL('../../public/maps/europe-terrain.bin', import.meta.url);
const GRAPH_URL = new URL('../../public/maps/europe-graph.json', import.meta.url);
const ROADS_URL = new URL('../../public/maps/europe-roads.json', import.meta.url);

const DEG2RAD = Math.PI / 180;
const EARTH_RADIUS_KM = 6371;
const IMPASSABLE_ELEV_THRESHOLD = 0.41;
const COS_35_DEG = Math.cos(35 * DEG2RAD);

interface RoadCorridorJson {
  from: number;
  to: number;
  lengthKm: number;
  points: Array<[number, number]>;
}

interface EuropeRoadsData {
  version: number;
  corridors: RoadCorridorJson[];
}

interface EtmTerrain {
  w: number;
  h: number;
  seaLevel: number;
  elevDenom: number;
  lonMin: number;
  lonMax: number;
  latMin: number;
  latMax: number;
  rgba: Uint8Array;
}

async function getNodeFs(): Promise<NodeFsLike> {
  const modId = 'node:fs';
  return (await import(/* @vite-ignore */ modId)) as NodeFsLike;
}

async function loadFixtures(): Promise<{
  etm: EtmTerrain;
  graph: EuropeGraphData;
  roads: EuropeRoadsData;
}> {
  const fs = await getNodeFs();
  const raw = fs.readFileSync(TERRAIN_URL);
  const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const magic = String.fromCharCode(raw[0], raw[1], raw[2], raw[3]);
  expect(magic).toBe('ETM1');
  const w = dv.getUint16(4, true);
  const h = dv.getUint16(6, true);
  const seaLevel = raw[8];
  const lonMin = dv.getFloat32(16, true);
  const lonMax = dv.getFloat32(20, true);
  const latMin = dv.getFloat32(24, true);
  const latMax = dv.getFloat32(28, true);
  const rgba = new Uint8Array(raw.buffer, raw.byteOffset + 32, w * h * 4);
  const etm: EtmTerrain = {
    w,
    h,
    seaLevel,
    elevDenom: Math.max(1, 255 - seaLevel),
    lonMin,
    lonMax,
    latMin,
    latMax,
    rgba,
  };
  const graph = JSON.parse(fs.readFileSync(GRAPH_URL, 'utf8')) as EuropeGraphData;
  const roads = JSON.parse(fs.readFileSync(ROADS_URL, 'utf8')) as EuropeRoadsData;
  return { etm, graph, roads };
}

function sampleEtm(etm: EtmTerrain, lon: number, lat: number): { h: number; elevNorm: number } {
  const u = (lon - etm.lonMin) / (etm.lonMax - etm.lonMin);
  const v = (etm.latMax - lat) / (etm.latMax - etm.latMin);
  const tx = Math.max(0, Math.min(etm.w - 1, Math.floor(u * etm.w)));
  const ty = Math.max(0, Math.min(etm.h - 1, Math.floor(v * etm.h)));
  const h = etm.rgba[(ty * etm.w + tx) * 4];
  return {
    h,
    elevNorm: h < etm.seaLevel ? 0 : (h - etm.seaLevel) / etm.elevDenom,
  };
}

function haversineKm(lon1: number, lat1: number, lon2: number, lat2: number): number {
  const dLat = (lat2 - lat1) * DEG2RAD;
  const dLon = (lon2 - lon1) * DEG2RAD;
  const a =
    Math.sin(dLat * 0.5) ** 2 +
    Math.cos(lat1 * DEG2RAD) * Math.cos(lat2 * DEG2RAD) * Math.sin(dLon * 0.5) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

function segIntersectRiver(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  dx: number,
  dy: number,
): { absDot: number; lon: number; lat: number } | null {
  const rx = bx - ax;
  const ry = by - ay;
  const sx = dx - cx;
  const sy = dy - cy;
  const denom = rx * sy - ry * sx;
  if (Math.abs(denom) < 1e-12) return null;
  const u = ((cx - ax) * ry - (cy - ay) * rx) / denom;
  const t = ((cx - ax) * sy - (cy - ay) * sx) / denom;
  if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
    const cosLat = Math.max(0.25, Math.cos(((ay + by) * 0.5) * DEG2RAD));
    const rmx = rx * cosLat;
    const smx = sx * cosLat;
    const rl = Math.hypot(rmx, ry) || 1;
    const sl = Math.hypot(smx, sy) || 1;
    const absDot = Math.abs((rmx * smx + ry * sy) / (rl * sl));
    return { absDot, lon: ax + t * rx, lat: ay + t * ry };
  }
  return null;
}

describe('Civil-Engineering A* Historical Road Network (public/maps/europe-roads.json)', () => {
  const fixturesPromise = loadFixtures();

  it('contains valid corridors with finite in-bounds coordinates and no duplicate or self-loop pairs', async () => {
    const { etm, graph, roads } = await fixturesPromise;
    const stateById = new Map(graph.states.map((s) => [s.id, s]));

    expect(roads.version).toBe(1);
    expect(Array.isArray(roads.corridors)).toBe(true);
    expect(roads.corridors.length).toBeGreaterThanOrEqual(Math.floor(graph.states.length * 0.75));

    const seenPairs = new Set<string>();
    let badCoords = 0;

    for (const cor of roads.corridors) {
      expect(Number.isInteger(cor.from)).toBe(true);
      expect(Number.isInteger(cor.to)).toBe(true);
      expect(cor.from).not.toBe(cor.to);
      expect(stateById.has(cor.from)).toBe(true);
      expect(stateById.has(cor.to)).toBe(true);
      expect(Number.isFinite(cor.lengthKm) && cor.lengthKm > 0).toBe(true);
      expect(cor.points.length).toBeGreaterThanOrEqual(2);

      const pairKey = `${Math.min(cor.from, cor.to)}:${Math.max(cor.from, cor.to)}`;
      expect(seenPairs.has(pairKey)).toBe(false);
      seenPairs.add(pairKey);

      for (const pt of cor.points) {
        if (
          !Array.isArray(pt) ||
          pt.length !== 2 ||
          !Number.isFinite(pt[0]) ||
          !Number.isFinite(pt[1]) ||
          pt[0] < etm.lonMin ||
          pt[0] > etm.lonMax ||
          pt[1] < etm.latMin ||
          pt[1] > etm.latMax
        ) {
          badCoords++;
        }
      }
    }

    expect(badCoords).toBe(0);
  });

  it('strictly obeys water, inland lake, and impassable mountain barriers (zero Alpine/Pyrenees snow-plateau climbs)', async () => {
    const { etm, graph, roads } = await fixturesPromise;
    const riverRenderer = new RiverRenderer(graph.rivers ?? []);
    let maxPeakElev = 0;
    let impassableTraversals = 0;
    let waterViolations = 0;
    let lakeViolations = 0;

    for (const cor of roads.corridors) {
      const pts = cor.points;
      for (let i = 0; i < pts.length; i++) {
        const s = sampleEtm(etm, pts[i][0], pts[i][1]);
        if (s.h < etm.seaLevel) waterViolations++;
        if (riverRenderer.isInsideLake(pts[i][0], pts[i][1])) lakeViolations++;
        if (s.elevNorm > maxPeakElev) maxPeakElev = s.elevNorm;
        if (s.elevNorm >= IMPASSABLE_ELEV_THRESHOLD) impassableTraversals++;
      }
      for (let i = 0; i < pts.length - 1; i++) {
        const [ax, ay] = pts[i];
        const [bx, by] = pts[i + 1];
        for (let k = 1; k <= 6; k++) {
          const f = k / 7;
          const x = ax + (bx - ax) * f;
          const y = ay + (by - ay) * f;
          const s = sampleEtm(etm, x, y);
          if (s.h < etm.seaLevel) waterViolations++;
          if (riverRenderer.isInsideLake(x, y)) lakeViolations++;
          if (s.elevNorm > maxPeakElev) maxPeakElev = s.elevNorm;
          if (s.elevNorm >= IMPASSABLE_ELEV_THRESHOLD) impassableTraversals++;
        }
      }
    }

    expect(waterViolations).toBe(0);
    expect(lakeViolations).toBe(0);
    expect(impassableTraversals).toBe(0);
    expect(maxPeakElev).toBeLessThan(IMPASSABLE_ELEV_THRESHOLD);
  });

  it('bypasses non-endpoint settlement footprints so highways never slice through intermediate cities', async () => {
    const { graph, roads } = await fixturesPromise;
    const hubs = graph.states.map((s) => ({ id: s.id, lon: s.lon, lat: s.lat }));
    let slicedCities = 0;

    for (const cor of roads.corridors) {
      const pts = cor.points;
      for (let i = 0; i < pts.length - 1; i++) {
        const [ax, ay] = pts[i];
        const [bx, by] = pts[i + 1];
        const minX = Math.min(ax, bx) - 0.12;
        const maxX = Math.max(ax, bx) + 0.12;
        const minY = Math.min(ay, by) - 0.12;
        const maxY = Math.max(ay, by) + 0.12;

        for (const h of hubs) {
          if (h.id === cor.from || h.id === cor.to) continue;
          if (h.lon < minX || h.lon > maxX || h.lat < minY || h.lat > maxY) continue;
          // Closest point on segment [a,b] to non-endpoint hub h
          const cosLat = Math.max(0.25, Math.cos(h.lat * DEG2RAD));
          const dx = (bx - ax) * cosLat;
          const dy = by - ay;
          const l2 = dx * dx + dy * dy;
          const t = l2 > 1e-12 ? Math.max(0, Math.min(1, (((h.lon - ax) * cosLat) * dx + (h.lat - ay) * dy) / l2)) : 0;
          const cx = ax + (bx - ax) * t;
          const cy = ay + (by - ay) * t;
          if (haversineKm(cx, cy, h.lon, h.lat) < 6.5) {
            slicedCities++;
            break;
          }
        }
      }
    }

    expect(slicedCities).toBe(0);
  });

  it('enforces zero shallow (<35 deg) river grazes, zero double-dips, and near-perpendicular bridges', async () => {
    const { etm, graph, roads } = await fixturesPromise;
    const riverRenderer = new RiverRenderer(graph.rivers ?? []);
    riverRenderer.setOceanProbe((lon, lat) => sampleEtm(etm, lon, lat).h < etm.seaLevel);
    const riverPolys = riverRenderer.getGroundRiverPolylines();

    let totalCrossAll = 0;
    let totalCrossT23 = 0;
    let obliqueCrossT23 = 0;
    let shallowGrazeLt35 = 0;
    let doubleDipCorridors = 0;
    let sumAbsDotT23 = 0;
    const uniqueBridges: Array<[number, number]> = [];

    for (const cor of roads.corridors) {
      const pts = cor.points;
      const perPolyHits = new Map<number, Array<[number, number]>>();

      for (let i = 0; i < pts.length - 1; i++) {
        const [ax, ay] = pts[i];
        const [bx, by] = pts[i + 1];
        const minX = Math.min(ax, bx);
        const maxX = Math.max(ax, bx);
        const minY = Math.min(ay, by);
        const maxY = Math.max(ay, by);

        for (let pi = 0; pi < riverPolys.length; pi++) {
          const rv = riverPolys[pi];
          const rpts = rv.points;
          for (let j = 0; j < rpts.length - 1; j++) {
            const [cx, cy] = rpts[j];
            const [dx, dy] = rpts[j + 1];
            if (
              Math.max(cx, dx) < minX ||
              Math.min(cx, dx) > maxX ||
              Math.max(cy, dy) < minY ||
              Math.min(cy, dy) > maxY
            ) {
              continue;
            }
            const hit = segIntersectRiver(ax, ay, bx, by, cx, cy, dx, dy);
            if (hit) {
              totalCrossAll++;
              if (rv.tier >= 2) {
                totalCrossT23++;
                sumAbsDotT23 += hit.absDot;
                if (hit.absDot > 0.5) obliqueCrossT23++;
                if (hit.absDot > COS_35_DEG) shallowGrazeLt35++;
                if (!uniqueBridges.some((b) => haversineKm(b[0], b[1], hit.lon, hit.lat) < 20)) {
                  uniqueBridges.push([hit.lon, hit.lat]);
                }
                let list = perPolyHits.get(pi);
                if (!list) {
                  list = [];
                  perPolyHits.set(pi, list);
                }
                list.push([hit.lon, hit.lat]);
              }
            }
          }
        }
      }

      let hasDip = false;
      for (const [, list] of perPolyHits) {
        if (list.length >= 2) {
          for (let a = 0; a < list.length - 1; a++) {
            const sepKm = haversineKm(list[a][0], list[a][1], list[a + 1][0], list[a + 1][1]);
            if (sepKm >= 2.0 && sepKm <= 90.0) {
              hasDip = true;
              break;
            }
          }
        }
        if (hasDip) break;
      }
      if (hasDip) doubleDipCorridors++;
    }

    const meanCrossAngleDeg =
      totalCrossT23 > 0
        ? (Math.acos(Math.min(1, Math.max(0, sumAbsDotT23 / totalCrossT23))) * 180) / Math.PI
        : 90;

    // Strict civil-engineering invariants (zero shallow riverbank grazes & zero same-river double-dips!)
    expect(shallowGrazeLt35).toBe(0);
    expect(doubleDipCorridors).toBe(0);
    expect(totalCrossAll).toBeLessThan(230);
    expect(totalCrossT23).toBeLessThan(185);
    expect(obliqueCrossT23).toBeLessThan(50);
    expect(meanCrossAngleDeg).toBeGreaterThanOrEqual(70);
    expect(uniqueBridges.length).toBeLessThan(110);
  });

  it('maintains continental connectivity across historical European regions with realistic detour ratios', async () => {
    const { graph, roads } = await fixturesPromise;
    const adj = new Map<number, number[]>();
    let detourSum = 0;
    let extremeLongDetours = 0;

    for (const cor of roads.corridors) {
      if (!adj.has(cor.from)) adj.set(cor.from, []);
      if (!adj.has(cor.to)) adj.set(cor.to, []);
      adj.get(cor.from)!.push(cor.to);
      adj.get(cor.to)!.push(cor.from);

      const p0 = cor.points[0];
      const p1 = cor.points[cor.points.length - 1];
      const directKm = Math.max(1, haversineKm(p0[0], p0[1], p1[0], p1[1]));
      const ratio = cor.lengthKm / directKm;
      detourSum += ratio;
      if (directKm > 80 && ratio > 3.6) extremeLongDetours++;
    }

    const avgDetour = detourSum / Math.max(1, roads.corridors.length);
    expect(avgDetour).toBeGreaterThan(1.05);
    expect(avgDetour).toBeLessThan(1.55);
    expect(extremeLongDetours).toBe(0);

    const visited = new Set<number>();
    const compByState = new Map<number, number>();
    const compSizes: number[] = [];

    for (const s of graph.states) {
      if (visited.has(s.id) || !adj.has(s.id)) continue;
      const cid = compSizes.length;
      const q = [s.id];
      visited.add(s.id);
      let count = 0;
      while (q.length > 0) {
        const u = q.pop()!;
        compByState.set(u, cid);
        count++;
        for (const v of adj.get(u) ?? []) {
          if (!visited.has(v)) {
            visited.add(v);
            q.push(v);
          }
        }
      }
      compSizes.push(count);
    }

    const largestComp = Math.max(...compSizes);
    expect(largestComp).toBeGreaterThanOrEqual(Math.floor(graph.states.length * 0.65));

    // Match major European regions dynamically by geographic coordinates (resilient to historical state naming)
    const nearestConnectedState = (lon: number, lat: number): number | null => {
      let bestId: number | null = null;
      let bestKm = 220;
      for (const s of graph.states) {
        if (!compByState.has(s.id)) continue;
        const d = haversineKm(lon, lat, s.lon, s.lat);
        if (d < bestKm) {
          bestKm = d;
          bestId = s.id;
        }
      }
      return bestId;
    };

    const mainlandAnchors: ReadonlyArray<readonly [string, number, number]> = [
      ['Paris', 2.35, 48.86],
      ['Bordeaux', -0.58, 44.84],
      ['Madrid', -3.70, 40.42],
      ['Milan', 9.19, 45.46],
      ['Rome', 12.50, 41.90],
      ['Venice', 12.33, 45.44],
      ['Vienna', 16.37, 48.21],
      ['Berlin', 13.40, 52.52],
      ['Warsaw', 21.01, 52.23],
      ['Moscow', 37.62, 55.75],
      ['Stockholm', 18.07, 59.33],
      ['Athens', 23.73, 37.98],
    ];
    const hubComps = new Set<number>();
    for (const [label, lon, lat] of mainlandAnchors) {
      const sid = nearestConnectedState(lon, lat);
      expect(sid, `No connected state near ${label}`).not.toBeNull();
      hubComps.add(compByState.get(sid!)!);
    }
    expect(hubComps.size).toBe(1);

    const londonId = nearestConnectedState(-0.13, 51.51);
    const edinburghId = nearestConnectedState(-3.19, 55.95);
    expect(londonId && edinburghId).toBeTruthy();
    expect(compByState.get(londonId!)).toBe(compByState.get(edinburghId!));
  });
});
