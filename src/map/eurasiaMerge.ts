/**
 * Pure, deterministic merger that combines Europe (`europe-*`, IDs 0..N_eu-1)
 * and Asia (`asia-*`, offset to N_eu..N_eu+N_as-1) into ONE unified runtime Eurasia
 * graph, locations list, roads list, and SINGLE GPU `EgmMeshData` buffer (zero extra draw calls!).
 */
import type { EgmMeshData } from './pickBuffer.ts';
import type { EuropeGraphData, EuropeLocationsData, GraphEdge, LocationNode, StateNode } from '../types/map.ts';

export interface StitchEdgeSpec {
  europeStateName: string;
  asiaStateId: number;
  asiaStateName: string;
  kind: GraphEdge['kind'];
  distanceKm: number;
  label: string;
}

export interface AsiaGraphData extends EuropeGraphData {
  stitchEdges?: StitchEdgeSpec[];
}

export interface CorridorLike {
  name?: string;
  tier?: number;
  from?: number;
  to?: number;
  lengthKm?: number;
  points: readonly (readonly [number, number])[];
}

/** Merges two `EGM3` binary meshes into ONE watertight draw buffer with offset Asia IDs. */
export function mergeEgmMeshes(
  eu: EgmMeshData,
  as: EgmMeshData,
  stateOffset: number,
  locOffset: number,
): EgmMeshData {
  const vertexCount = eu.vertexCount + as.vertexCount;
  const triIndexCount = eu.triIndexCount + as.triIndexCount;
  const locBorderVertCount = eu.locBorderVertCount + as.locBorderVertCount;
  const stateBorderVertCount = eu.stateBorderVertCount + as.stateBorderVertCount;
  const coastBorderVertCount = eu.coastBorderVertCount + as.coastBorderVertCount;

  const vertices = new Float32Array(vertexCount * 3);
  vertices.set(eu.vertices, 0);
  vertices.set(as.vertices, eu.vertices.length);

  const lonLat = new Float32Array(vertexCount * 2);
  lonLat.set(eu.lonLat, 0);
  lonLat.set(as.lonLat, eu.lonLat.length);

  const vertexLocId = new Uint16Array(vertexCount);
  vertexLocId.set(eu.vertexLocId, 0);
  for (let i = 0; i < as.vertexCount; i++) {
    vertexLocId[eu.vertexCount + i] = as.vertexLocId[i] + locOffset;
  }

  const vertexStateId = new Uint16Array(vertexCount);
  vertexStateId.set(eu.vertexStateId, 0);
  for (let i = 0; i < as.vertexCount; i++) {
    vertexStateId[eu.vertexCount + i] = as.vertexStateId[i] + stateOffset;
  }

  const triIndices = new Uint32Array(triIndexCount);
  triIndices.set(eu.triIndices, 0);
  for (let i = 0; i < as.triIndexCount; i++) {
    triIndices[eu.triIndexCount + i] = as.triIndices[i] + eu.vertexCount;
  }

  const locBorders = new Float32Array(locBorderVertCount * 3);
  locBorders.set(eu.locBorders, 0);
  locBorders.set(as.locBorders, eu.locBorders.length);

  const stateBorders = new Float32Array(stateBorderVertCount * 3);
  stateBorders.set(eu.stateBorders, 0);
  stateBorders.set(as.stateBorders, eu.stateBorders.length);

  const euPairLen = eu.stateBorderPairs.length;
  const stateBorderPairs = new Uint16Array(euPairLen + as.stateBorderPairs.length);
  stateBorderPairs.set(eu.stateBorderPairs, 0);
  for (let i = 0; i < as.stateBorderPairs.length; i++) {
    stateBorderPairs[euPairLen + i] = as.stateBorderPairs[i] + stateOffset;
  }

  const coastBorders = new Float32Array(coastBorderVertCount * 3);
  coastBorders.set(eu.coastBorders, 0);
  coastBorders.set(as.coastBorders, eu.coastBorders.length);

  return {
    version: eu.version,
    vertexCount,
    triIndexCount,
    locBorderVertCount,
    stateBorderVertCount,
    coastBorderVertCount,
    locationCount: eu.locationCount + as.locationCount,
    stateCount: eu.stateCount + as.stateCount,
    vertices,
    lonLat,
    vertexLocId,
    vertexStateId,
    triIndices,
    locBorders,
    stateBorders,
    stateBorderPairs,
    coastBorders,
  };
}

/** Merges Europe + Asia graphs, offsetting Asia state/edge/location IDs and inserting cross-seam stitch edges. */
export function mergeEurasiaGraphs(
  eu: EuropeGraphData,
  as: AsiaGraphData,
  locOffset: number,
): { graph: EuropeGraphData; stateOffset: number; stitchCount: number } {
  const stateOffset = eu.states.length;
  const euByName = new Map<string, StateNode>(eu.states.map((s) => [s.name, s]));

  const asiaStates: StateNode[] = as.states.map((s) => ({
    ...s,
    id: s.id + stateOffset,
    locationIds: s.locationIds ? s.locationIds.map((lid) => lid + locOffset) : [s.id + locOffset],
  }));

  const asiaEdges: GraphEdge[] = as.edges.map((e) => ({
    ...e,
    from: e.from + stateOffset,
    to: e.to + stateOffset,
  }));

  const stitchResolved: GraphEdge[] = [];
  for (const se of as.stitchEdges ?? []) {
    const euSt = euByName.get(se.europeStateName);
    if (!euSt) continue;
    const toId = se.asiaStateId + stateOffset;
    stitchResolved.push({
      from: Math.min(euSt.id, toId),
      to: Math.max(euSt.id, toId),
      distanceKm: se.distanceKm,
      terrainMultiplier: se.kind === 'sea' ? 1.22 : se.kind === 'strait' ? 1.08 : se.kind === 'river' ? 0.94 : 1.0,
      kind: se.kind,
      label: se.label,
    });
  }

  return {
    graph: {
      version: Math.max(eu.version, as.version),
      states: [...eu.states, ...asiaStates],
      edges: [...eu.edges, ...asiaEdges, ...stitchResolved],
      rivers: [...eu.rivers, ...as.rivers],
    },
    stateOffset,
    stitchCount: stitchResolved.length,
  };
}

export function mergeEurasiaLocations(
  eu: EuropeLocationsData,
  as: EuropeLocationsData,
  stateOffset: number,
  locOffset: number,
): EuropeLocationsData {
  const asiaLocs: LocationNode[] = as.locations.map((l) => ({
    ...l,
    id: l.id + locOffset,
    stateId: l.stateId + stateOffset,
  }));
  return {
    version: eu.version,
    locations: [...eu.locations, ...asiaLocs],
  };
}

export function mergeCorridors<T extends CorridorLike>(
  eu: readonly T[] | null,
  as: readonly T[] | null,
  asiaStateOffset = 0,
): T[] {
  const normAs = (as ?? []).map((c) => {
    const rawFrom = typeof c.from === 'number' && c.from >= 0 ? c.from + asiaStateOffset : -1;
    const rawTo = typeof c.to === 'number' && c.to >= 0 ? c.to + asiaStateOffset : -1;
    let len = typeof c.lengthKm === 'number' ? c.lengthKm : 0;
    if (len <= 0) {
      for (let i = 1; i < c.points.length; i++) {
        const dx = (c.points[i][0] - c.points[i - 1][0]) * Math.cos(((c.points[i][1] + c.points[i - 1][1]) * 0.5) * (Math.PI / 180));
        const dy = c.points[i][1] - c.points[i - 1][1];
        len += Math.hypot(dx, dy) * 111.2;
      }
      len = Math.max(10, Math.round(len));
    }
    return {
      ...c,
      from: rawFrom,
      to: rawTo,
      lengthKm: len,
    };
  });
  return [...(eu ?? []), ...normAs];
}
