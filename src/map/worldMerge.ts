/**
 * Pure, deterministic N-pack merger generalizing `eurasiaMerge.ts`.
 *
 * Combines base `europe` plus any subset of `asia`, `africa`, `namerica`, `samerica`,
 * `oceania`, and `antarctica` into ONE unified runtime:
 *   - `EgmMeshData` (single GPU buffer, zero extra draw calls)
 *   - `EuropeGraphData` (unified state graph + rivers + cross-seam stitch edges)
 *   - `EuropeLocationsData` (offset Tier-1 locations)
 *   - `corridors[]` (offset road/maritime corridors)
 *   - `stateOffsets` & `locOffsets` per pack + per-pack and total stitch counts
 *
 * Preserves unowned / Antarctic states (`owner = -1`, sentinel IDs `0xFFFF` in meshes,
 * and `initialCountryId: 'antarctica_unclaimed' | 'unclaimed' | ''`) without corrupting IDs.
 */
import type { EgmMeshData } from './pickBuffer.ts';
import type {
  EuropeGraphData,
  EuropeLocationsData,
  GraphEdge,
  LocationNode,
  StateNode,
} from '../types/map.ts';
import type { AsiaGraphData, CorridorLike, StitchEdgeSpec } from './eurasiaMerge.ts';

export type RegionPackId =
  | 'europe'
  | 'asia'
  | 'africa'
  | 'namerica'
  | 'samerica'
  | 'oceania'
  | 'antarctica';

/** Fixed canonical merge order so state/location IDs are deterministic across runs. */
export const REGION_PACK_ORDER: readonly RegionPackId[] = [
  'europe',
  'asia',
  'africa',
  'namerica',
  'samerica',
  'oceania',
  'antarctica',
] as const;

export const UNOWNED_OWNER_ID = -1 as const;
export const ANTARCTICA_UNCLAIMED_KEY = 'antarctica_unclaimed' as const;

const MESH_NO_ID = 0xffff;

/**
 * Generalized cross-seam stitch edge specification.
 * Backward compatible with `StitchEdgeSpec` from `eurasiaMerge.ts`.
 */
export interface WorldStitchEdgeSpec {
  /** Legacy alias for target state name in the `europe` pack. */
  europeStateName?: string;
  /** Generalized target pack (defaults to `'europe'` when omitted). */
  targetPack?: RegionPackId;
  /** Generalized target state name in `targetPack` (or any already-merged pack if `targetPack` omitted). */
  targetStateName?: string;
  /** Legacy local state ID inside the source pack. */
  asiaStateId?: number;
  /** Local state ID inside the source pack (preferred for non-Asia packs). */
  stateId?: number;
  /** Legacy source state name inside the source pack. */
  asiaStateName?: string;
  /** Source state name inside the source pack. */
  stateName?: string;
  kind: GraphEdge['kind'];
  distanceKm: number;
  label: string;
}

export interface RegionGraphData extends EuropeGraphData {
  stitchEdges?: Array<StitchEdgeSpec | WorldStitchEdgeSpec>;
}

/** Optional runtime owner field that some pack generators attach to StateNodes. */
export type StateNodeWithOwner = StateNode & {
  owner?: number;
};

export interface RegionPackInput<TCorridor extends CorridorLike = CorridorLike> {
  id: RegionPackId;
  mesh: EgmMeshData;
  graph: RegionGraphData | AsiaGraphData;
  locations: EuropeLocationsData;
  corridors?: readonly TCorridor[] | null;
}

export interface MergedWorldResult<TCorridor extends CorridorLike = CorridorLike> {
  mesh: EgmMeshData;
  graph: EuropeGraphData;
  locations: EuropeLocationsData;
  corridors: TCorridor[];
  /** Starting global state ID for each included pack. */
  stateOffsets: Partial<Record<RegionPackId, number>>;
  /** Starting global location ID for each included pack. */
  locOffsets: Partial<Record<RegionPackId, number>>;
  /** State counts per included pack. */
  stateCounts: Partial<Record<RegionPackId, number>>;
  /** Resolved cross-seam stitch edges inserted per included pack. */
  stitchCounts: Partial<Record<RegionPackId, number>>;
  /** Total resolved cross-seam stitch edges across all merged packs. */
  totalStitchCount: number;
  /** Global state IDs whose owner is unowned/Antarctic (`owner === -1`). */
  unownedStateIds: number[];
  /** Ordered list of packs actually merged. */
  includedPacks: RegionPackId[];
}

/** Returns true when a state's `initialCountryId` denotes unowned/Antarctic territory. */
export function isUnownedCountryId(initialCountryId: string | undefined | null): boolean {
  if (!initialCountryId) return true;
  const k = initialCountryId.trim().toLowerCase();
  return k === '' || k === 'unowned' || k === 'unclaimed' || k === ANTARCTICA_UNCLAIMED_KEY || k === 'none';
}

/** Resolves a state's numeric owner ID, preserving `-1` cleanly for unowned/Antarctic states. */
export function resolveStateOwnerId(
  state: Pick<StateNodeWithOwner, 'initialCountryId' | 'owner'>,
  countryIdByKey: ReadonlyMap<string, number>,
): number {
  if (typeof state.owner === 'number' && state.owner < 0) return UNOWNED_OWNER_ID;
  if (isUnownedCountryId(state.initialCountryId)) return UNOWNED_OWNER_ID;
  const mapped = countryIdByKey.get(state.initialCountryId);
  return mapped !== undefined ? mapped : UNOWNED_OWNER_ID;
}

/** Merges N `EgmMeshData` buffers into ONE watertight GPU mesh buffer with offset IDs. */
export function mergeMultipleEgmMeshes(
  entries: ReadonlyArray<{ mesh: EgmMeshData; stateOffset: number; locOffset: number }>,
): EgmMeshData {
  if (entries.length === 0) {
    throw new Error('mergeMultipleEgmMeshes requires at least one mesh pack');
  }
  const baseVersion = entries[0].mesh.version;

  let vertexCount = 0;
  let triIndexCount = 0;
  let locBorderVertCount = 0;
  let stateBorderVertCount = 0;
  let coastBorderVertCount = 0;
  let locationCount = 0;
  let stateCount = 0;
  let totalStateBorderPairsLen = 0;

  for (const { mesh } of entries) {
    vertexCount += mesh.vertexCount;
    triIndexCount += mesh.triIndexCount;
    locBorderVertCount += mesh.locBorderVertCount;
    stateBorderVertCount += mesh.stateBorderVertCount;
    coastBorderVertCount += mesh.coastBorderVertCount;
    locationCount += mesh.locationCount;
    stateCount += mesh.stateCount;
    totalStateBorderPairsLen += mesh.stateBorderPairs.length;
  }

  const vertices = new Float32Array(vertexCount * 3);
  const lonLat = new Float32Array(vertexCount * 2);
  const vertexLocId = new Uint16Array(vertexCount);
  const vertexStateId = new Uint16Array(vertexCount);
  const triIndices = new Uint32Array(triIndexCount);
  const locBorders = new Float32Array(locBorderVertCount * 3);
  const stateBorders = new Float32Array(stateBorderVertCount * 3);
  const stateBorderPairs = new Uint16Array(totalStateBorderPairsLen);
  const coastBorders = new Float32Array(coastBorderVertCount * 3);

  let vCursor = 0;
  let tCursor = 0;
  let lbCursor = 0;
  let sbCursor = 0;
  let sbpCursor = 0;
  let cbCursor = 0;

  for (const { mesh, stateOffset, locOffset } of entries) {
    vertices.set(mesh.vertices, vCursor * 3);
    lonLat.set(mesh.lonLat, vCursor * 2);

    for (let i = 0; i < mesh.vertexCount; i++) {
      const lid = mesh.vertexLocId[i];
      vertexLocId[vCursor + i] = lid === MESH_NO_ID ? MESH_NO_ID : lid + locOffset;
      const sid = mesh.vertexStateId[i];
      vertexStateId[vCursor + i] = sid === MESH_NO_ID ? MESH_NO_ID : sid + stateOffset;
    }

    for (let i = 0; i < mesh.triIndexCount; i++) {
      triIndices[tCursor + i] = mesh.triIndices[i] + vCursor;
    }

    locBorders.set(mesh.locBorders, lbCursor * 3);
    stateBorders.set(mesh.stateBorders, sbCursor * 3);

    for (let i = 0; i < mesh.stateBorderPairs.length; i++) {
      const pairSid = mesh.stateBorderPairs[i];
      stateBorderPairs[sbpCursor + i] = pairSid === MESH_NO_ID ? MESH_NO_ID : pairSid + stateOffset;
    }

    coastBorders.set(mesh.coastBorders, cbCursor * 3);

    vCursor += mesh.vertexCount;
    tCursor += mesh.triIndexCount;
    lbCursor += mesh.locBorderVertCount;
    sbCursor += mesh.stateBorderVertCount;
    sbpCursor += mesh.stateBorderPairs.length;
    cbCursor += mesh.coastBorderVertCount;
  }

  return {
    version: baseVersion,
    vertexCount,
    triIndexCount,
    locBorderVertCount,
    stateBorderVertCount,
    coastBorderVertCount,
    locationCount,
    stateCount,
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

function computeCorridorLengthKm(points: readonly (readonly [number, number])[]): number {
  let len = 0;
  for (let i = 1; i < points.length; i++) {
    const midLatRad = ((points[i][1] + points[i - 1][1]) * 0.5) * (Math.PI / 180);
    const dx = (points[i][0] - points[i - 1][0]) * Math.cos(midLatRad);
    const dy = points[i][1] - points[i - 1][1];
    len += Math.hypot(dx, dy) * 111.2;
  }
  return Math.max(10, Math.round(len));
}

function terrainMultForKind(kind: GraphEdge['kind']): number {
  if (kind === 'sea') return 1.22;
  if (kind === 'strait') return 1.08;
  if (kind === 'river') return 0.94;
  return 1.0;
}

/**
 * Merges base `europe` plus any optional regional packs (`asia`, `africa`, `namerica`,
 * `samerica`, `oceania`, `antarctica`) into a single unified world runtime bundle.
 *
 * Accepts either a map of `{ europe, asia?, africa?, ... }` or an array of `RegionPackInput`
 * (sorted into `REGION_PACK_ORDER`).
 */
export function mergeRegionPacks<TCorridor extends CorridorLike = CorridorLike>(
  input:
    | Readonly<Partial<Record<RegionPackId, Omit<RegionPackInput<TCorridor>, 'id'> | null>>>
    | ReadonlyArray<RegionPackInput<TCorridor>>,
): MergedWorldResult<TCorridor> {
  const orderedPacks: RegionPackInput<TCorridor>[] = [];

  if (Array.isArray(input)) {
    const byId = new Map<RegionPackId, RegionPackInput<TCorridor>>();
    for (const p of input) byId.set(p.id, p);
    for (const id of REGION_PACK_ORDER) {
      const p = byId.get(id);
      if (p) orderedPacks.push(p);
    }
  } else {
    const record = input as Readonly<Partial<Record<RegionPackId, Omit<RegionPackInput<TCorridor>, 'id'> | null>>>;
    for (const id of REGION_PACK_ORDER) {
      const p = record[id];
      if (p) orderedPacks.push({ id, ...p });
    }
  }

  if (orderedPacks.length === 0) {
    throw new Error('mergeRegionPacks requires at least the base "europe" pack');
  }

  const stateOffsets: Partial<Record<RegionPackId, number>> = {};
  const locOffsets: Partial<Record<RegionPackId, number>> = {};
  const stateCounts: Partial<Record<RegionPackId, number>> = {};
  const stitchCounts: Partial<Record<RegionPackId, number>> = {};
  const includedPacks: RegionPackId[] = [];

  const allStates: StateNode[] = [];
  const allEdges: GraphEdge[] = [];
  const allRivers: EuropeGraphData['rivers'] = [];
  const allLocations: LocationNode[] = [];
  const allCorridors: TCorridor[] = [];
  const unownedStateIds: number[] = [];
  const meshEntries: Array<{ mesh: EgmMeshData; stateOffset: number; locOffset: number }> = [];

  // Lookup maps for cross-seam stitch resolution across already-merged packs.
  const stateByNameGlobal = new Map<string, StateNode>();
  const stateByNameByPack = new Map<RegionPackId, Map<string, StateNode>>();
  const pendingStitches: Array<{ packId: RegionPackId; spec: WorldStitchEdgeSpec; srcOffset: number; srcByName: Map<string, StateNode> }> = [];

  let stateCursor = 0;
  let locCursor = 0;
  let maxGraphVersion = 1;
  let baseLocVersion = 1;

  for (let pIdx = 0; pIdx < orderedPacks.length; pIdx++) {
    const pack = orderedPacks[pIdx];
    const stateOffset = stateCursor;
    const locOffset = locCursor;
    if (pIdx === 0) baseLocVersion = pack.locations.version;
    if (pack.graph.version > maxGraphVersion) maxGraphVersion = pack.graph.version;

    stateOffsets[pack.id] = stateOffset;
    locOffsets[pack.id] = locOffset;
    stateCounts[pack.id] = pack.graph.states.length;
    stitchCounts[pack.id] = 0;
    includedPacks.push(pack.id);

    meshEntries.push({ mesh: pack.mesh, stateOffset, locOffset });

    const packByName = new Map<string, StateNode>();
    for (const rawState of pack.graph.states) {
      const s = rawState as StateNodeWithOwner;
      const globalId = s.id + stateOffset;
      const isUnowned =
        (typeof s.owner === 'number' && s.owner < 0) ||
        isUnownedCountryId(s.initialCountryId) ||
        pack.id === 'antarctica';

      const remapped: StateNodeWithOwner = {
        ...s,
        id: globalId,
        locationIds: s.locationIds
          ? s.locationIds.map((lid) => lid + locOffset)
          : [s.id + locOffset],
      };

      if (typeof s.owner === 'number') {
        remapped.owner = s.owner < 0 ? UNOWNED_OWNER_ID : s.owner;
      } else if (pack.id === 'antarctica' && isUnowned) {
        remapped.owner = UNOWNED_OWNER_ID;
      }

      if (isUnowned) {
        unownedStateIds.push(globalId);
      }

      allStates.push(remapped);
      packByName.set(remapped.name, remapped);
      if (!stateByNameGlobal.has(remapped.name)) {
        stateByNameGlobal.set(remapped.name, remapped);
      }
    }
    stateByNameByPack.set(pack.id, packByName);

    for (const e of pack.graph.edges) {
      allEdges.push({
        ...e,
        from: e.from + stateOffset,
        to: e.to + stateOffset,
      });
    }

    for (const r of pack.graph.rivers) {
      allRivers.push(r);
    }

    for (const loc of pack.locations.locations) {
      allLocations.push({
        ...loc,
        id: loc.id + locOffset,
        stateId: loc.stateId + stateOffset,
      });
    }

    for (const c of pack.corridors ?? []) {
      const rawFrom = typeof c.from === 'number' && c.from >= 0 ? c.from + stateOffset : -1;
      const rawTo = typeof c.to === 'number' && c.to >= 0 ? c.to + stateOffset : -1;
      const len = typeof c.lengthKm === 'number' && c.lengthKm > 0
        ? c.lengthKm
        : computeCorridorLengthKm(c.points);
      allCorridors.push({
        ...c,
        from: rawFrom,
        to: rawTo,
        lengthKm: len,
      });
    }

    for (const rawStitch of pack.graph.stitchEdges ?? []) {
      pendingStitches.push({
        packId: pack.id,
        spec: rawStitch as WorldStitchEdgeSpec,
        srcOffset: stateOffset,
        srcByName: packByName,
      });
    }

    stateCursor += pack.graph.states.length;
    locCursor += pack.locations.locations.length;
  }

  // Resolve all cross-seam stitch edges AFTER every pack is registered so any pack pair can connect.
  const seenEdgeKeys = new Set<string>();
  for (const e of allEdges) {
    const a = Math.min(e.from, e.to);
    const b = Math.max(e.from, e.to);
    seenEdgeKeys.add(`${a}:${b}`);
  }

  let totalStitchCount = 0;
  for (const { packId, spec, srcOffset, srcByName } of pendingStitches) {
    const targetName = spec.targetStateName ?? spec.europeStateName;
    if (!targetName) continue;
    const targetPack = spec.targetPack ?? (spec.europeStateName ? 'europe' : undefined);
    const targetState = targetPack
      ? stateByNameByPack.get(targetPack)?.get(targetName)
      : stateByNameGlobal.get(targetName);
    if (!targetState) continue;

    let srcGlobalId: number | undefined;
    const localSrcId = spec.stateId ?? spec.asiaStateId;
    const localSrcName = spec.stateName ?? spec.asiaStateName;
    if (localSrcName) {
      srcGlobalId = srcByName.get(localSrcName)?.id;
    }
    if (srcGlobalId === undefined && typeof localSrcId === 'number' && localSrcId >= 0) {
      srcGlobalId = localSrcId + srcOffset;
    }
    if (srcGlobalId === undefined || srcGlobalId === targetState.id) continue;

    const a = Math.min(targetState.id, srcGlobalId);
    const b = Math.max(targetState.id, srcGlobalId);
    const edgeKey = `${a}:${b}`;
    if (seenEdgeKeys.has(edgeKey)) continue;
    seenEdgeKeys.add(edgeKey);

    allEdges.push({
      from: a,
      to: b,
      distanceKm: spec.distanceKm,
      terrainMultiplier: terrainMultForKind(spec.kind),
      kind: spec.kind,
      label: spec.label,
    });
    stitchCounts[packId] = (stitchCounts[packId] ?? 0) + 1;
    totalStitchCount++;
  }

  const mesh = mergeMultipleEgmMeshes(meshEntries);

  return {
    mesh,
    graph: {
      version: maxGraphVersion,
      states: allStates,
      edges: allEdges,
      rivers: allRivers,
    },
    locations: {
      version: baseLocVersion,
      locations: allLocations,
    },
    corridors: allCorridors,
    stateOffsets,
    locOffsets,
    stateCounts,
    stitchCounts,
    totalStitchCount,
    unownedStateIds,
    includedPacks,
  };
}
