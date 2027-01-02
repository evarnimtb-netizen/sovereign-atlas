/**
 * Single Source of Truth for Meridian 1667 Road, Rail, Bridge & Terrain Relief Constants.
 *
 * Shared across:
 *   - `src/map/roadMeshBuilder.ts` (5-vertex crowned ribbon mesh, dedup, Von Thünen, junctions)
 *   - `src/map/transportRenderer.ts` (tier classification, era stages, trains)
 *   - `src/map/countrysideRenderer.ts` (elevation-synced 2D fallback wagons)
 *   - `src/map/bridgeDockMeshes.ts` (unified 3D arched bridges, viaducts, ford causeways)
 *   - `src/map/roadProps3d.ts` (mileposts, avenue poplars, dusk lanterns, 3D wagons)
 *   - `src/map/webglGlobe.ts` (Pass 2.5 shaders, SDF widths, draw state)
 */

export const TERRAIN_RELIEF_BASE = 0.0036;
export const TERRAIN_RELIEF_TILT = 0.0040;
export const TERRAIN_RELIEF_TILT_START = 0.04;
export const TERRAIN_RELIEF_TILT_END = 0.48;

export function smoothstep01(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(1e-6, edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** Exact terrain radial relief amplitude matching LOCATIONS_VS, ROAD_VS, CITY_VS, and river shaders. */
export function computeReliefAmp(tiltRad: number): number {
  const tiltT = smoothstep01(TERRAIN_RELIEF_TILT_START, TERRAIN_RELIEF_TILT_END, tiltRad);
  return TERRAIN_RELIEF_BASE + tiltT * TERRAIN_RELIEF_TILT;
}

/**
 * Transport network layer identifiers.
 *
 * IMPORTANT: Railways (`3`) are a **separate transport system** from roads (`0, 1, 2, 4`):
 *   - Roads (`0, 1, 2, 4`): wheeled transport only (carts, stagecoaches, wagons, motorcars/lorries).
 *   - Railways (`3`): rail-specific transport only (locomotives, freight cars, passenger carriages).
 * Building or upgrading a railway NEVER removes or replaces the underlying road network.
 */
export type RoadTier = 0 | 1 | 2 | 3 | 4;
export type TransportLayerKind = 'road' | 'rail';

export function isRailTier(tier: RoadTier): boolean {
  return tier === 3;
}

export function isRoadTier(tier: RoadTier): boolean {
  return tier !== 3;
}

export function getTransportLayerKind(tier: RoadTier): TransportLayerKind {
  return tier === 3 ? 'rail' : 'road';
}

/**
 * Lateral offset (in multiples of rail half-width) applied when a railway shares the exact same
 * corridor centerline as a road, so BOTH the road and parallel rail embankment remain visible.
 */
export const RAIL_PARALLEL_OFFSET_MULT = 1.95;

/** Base ribbon half-widths in unit-sphere radians (1 rad ~= 6371 km). */
export const ROAD_HALF_WIDTHS_RAD: readonly [number, number, number, number, number] = [
  0.000180, // Tier 0: rural dirt lane (~1.15 km half-width, feathered organic shoulders)
  0.000230, // Tier 1: regional ochre post road
  0.000290, // Tier 2: imperial cobbled highway
  0.000265, // Tier 3: double-track iron railway
  0.000305, // Tier 4: tarred Macadam / asphalt arterial trunk
];

/** Von Thünen width multiplier near town gates vs deep wilderness. */
export const ROAD_URBAN_WIDTH_MULT = 1.32;
export const ROAD_URBAN_PROX_KM = 68.0;

/** Radial surface clearance above terrain surface (below 3D buildings/trees/bridges). */
export const ROAD_SURFACE_LIFT = 0.00020;
export const ROAD_CROWN_LIFT = 0.000045;
export const ROAD_SHOULDER_DROP = -0.000028;

/**
 * Historical road surface evolution stages:
 *   0 = 1667 Dirt & Rustic Post Ruts (year < 1740, techLevel < 2)
 *   1 = 1750s Royal Paved Cobbles (year >= 1740 || techLevel >= 2)
 *   2 = 1800s Macadam Turnpikes & Milestones (year >= 1800 || techLevel >= 3)
 *   3 = 1840s Iron Railways & Stone Viaducts (year >= 1840 || techLevel >= 4)
 *   4 = 1900+ Tarred Macadam / Asphalt Arterials (year >= 1900 || techLevel >= 5)
 */
export type RoadEraStage = 0 | 1 | 2 | 3 | 4;

export const ASPHALT_UNLOCK_YEAR = 1900;
export const ASPHALT_UNLOCK_TECH = 5;

export function resolveRoadEraStage(techLevel: number, year: number): RoadEraStage {
  if (year >= ASPHALT_UNLOCK_YEAR || techLevel >= ASPHALT_UNLOCK_TECH) return 4;
  if (year >= 1840 || techLevel >= 4) return 3;
  if (year >= 1800 || techLevel >= 3) return 2;
  if (year >= 1740 || techLevel >= 2) return 1;
  return 0;
}

export function isAsphaltUnlocked(techLevel: number, year: number): boolean {
  return year >= ASPHALT_UNLOCK_YEAR || techLevel >= ASPHALT_UNLOCK_TECH;
}
