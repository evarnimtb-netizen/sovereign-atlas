/**
 * Deterministic Organic European City Block Planner for Sovereign Atlas.
 *
 * Implements Houdini / Vanegas (2012) inspired radial-street + recursive OBB courtyard
 * block subdivision to replace concentric ring building placement:
 *   1. Anchors a central Civic Core plaza (Cathedral / Citadel + Town Hall + Market Square).
 *   2. Preserves 2-4 incoming road gate corridors cleanly from the Civic Core through the walls.
 *   3. Partitions the interior into irregular medieval street wedges and recursively splits
 *      street-aligned OBBs into perimeter-aligned courtyard houses & rowhouses with stepped
 *      heights and exact 2D SAT non-overlap verification.
 *   4. Places seaward harbor quays, waterfront warehouses & lighthouses on coastal arcs and
 *      landward bastions / gate-side faubourgs on inland arcs.
 */

export type CityBuildingRole =
  | 'cathedral'
  | 'town_hall'
  | 'courtyard_house'
  | 'rowhouse'
  | 'faubourg_house'
  | 'harbor_quay'
  | 'harbor_warehouse'
  | 'lighthouse'
  | 'landward_bastion'
  | 'foundry'
  | 'smokestack';

export type CityMeshBucket =
  | 'cathedrals'
  | 'townhouses'
  | 'towerQuay'
  | 'fortressFull'
  | 'fortressCoastal';

export type CityBuildingZone =
  | 'civic'
  | 'intramural'
  | 'extramural'
  | 'harbor'
  | 'fortification';

export interface CityBlockPlanInput {
  /** Deterministic city seed (e.g., seed ^ stateId). */
  seed: number;
  /** Settlement tier: 0=market town, 1=regional town, 2=major city, 3=imperial capital. */
  tier: 0 | 1 | 2 | 3;
  /** Regional architectural archetype 0..4 (0=Med, 1=Hanseatic, 2=Alpine, 3=Western, 4=Eastern). */
  archetype?: 0 | 1 | 2 | 3 | 4;
  /** Whether this city is a state capital. */
  isCapital: boolean;
  /** Whether this city borders open sea/coastline. */
  isCoastal: boolean;
  /** Direction toward open sea in world tangent E/N radians (0=+East, PI/2=+North). */
  seaAngle: number;
  /** Whether this city has a stone bastion fortress wall ring. */
  hasWalls: boolean;
  /** Base cluster scale radius in globe radians. */
  clusterScale: number;
  /** Inner clear radius of wall ring (or core radius if unwalled) in globe radians. */
  wallInnerRad: number;
  /** Outer radius of wall ring (or outer footprint if unwalled) in globe radians. */
  wallOuterRad: number;
  /** Primary street axis orientation in world tangent E/N radians. */
  streetYaw: number;
  /** Incoming road angles in world tangent E/N radians (from PolylineSdfGrid.findIncomingAngles). */
  gateAngles: readonly number[];
  /** Optional normalized terrain elevation (0..1) for hillside terracing cues. */
  siteElevation?: number;
  /** Optional industrial-era flag (year >= 1800) enabling outer foundry & smokestack placement. */
  industrial?: boolean;
}

export interface Obb2D {
  cx: number;
  cy: number;
  halfW: number;
  halfD: number;
  yaw: number;
}

export interface PlannedGateCorridor {
  /** Corridor angle in world tangent E/N radians. */
  angleWorldRad: number;
  /** Corridor angle in city-local frame radians (+X = streetYaw). */
  angleLocalRad: number;
  /** Radial distance from civic center where the street corridor begins. */
  startRad: number;
  /** Radial distance from civic center where the street corridor ends. */
  lengthRad: number;
  /** Half-width of the preserved road clearance corridor in globe radians. */
  halfWidthRad: number;
  /** True for primary arriving highway / main gatehouse avenue. */
  isPrimary: boolean;
  /** Civic center X in local coordinates (origin of the corridor ray). */
  originAlongRad: number;
  /** Civic center Y in local coordinates (origin of the corridor ray). */
  originPerpRad: number;
}

export interface PlannedCityBlock {
  id: number;
  centerAlongRad: number;
  centerPerpRad: number;
  halfWRad: number;
  halfDRad: number;
  yawLocalRad: number;
  ringIndex: number;
  buildingCount: number;
}

export interface PlannedCityBuilding {
  role: CityBuildingRole;
  bucket: CityMeshBucket;
  /** Offset along primary street axis (+X in local city frame, globe radians). */
  alongRad: number;
  /** Offset perpendicular to primary street axis (+Y in local city frame, globe radians). */
  perpRad: number;
  /** Offset East from city origin in globe radians. */
  eastRad: number;
  /** Offset North from city origin in globe radians. */
  northRad: number;
  /** Mesh X width scale in globe radians. */
  widthRad: number;
  /** Mesh Y depth scale in globe radians. */
  depthRad: number;
  /** Mesh Z height scale in globe radians. */
  heightRad: number;
  /** World-tangent yaw rotation in radians. */
  yawRad: number;
  /** Local-frame yaw rotation in radians (relative to streetYaw). */
  localYawRad: number;
  /** Circumscribed footprint radius in globe radians. */
  footprintRad: number;
  zone: CityBuildingZone;
  /** CITY_VS roofMode (0=pitched, 1=spire, 2=dome, 3=flat quay/chimney). */
  roofMode: number;
  /** CITY_VS hasFinial (0=none, 1=spire finial, 2=lighthouse beacon). */
  hasFinial: number;
  /** Palette hint (0=wallA/roofA, 1=wallB/roofB, 2=landmark/special). */
  paletteSlot: 0 | 1 | 2;
  /** Tonal brightness variation (0.88..1.08). */
  tone: number;
  /** Owning street block ID, or -1 for civic/harbor/fortification/faubourg. */
  blockId: number;
}

export interface PlannedWallRing {
  bucket: 'fortressFull' | 'fortressCoastal';
  alongRad: number;
  perpRad: number;
  eastRad: number;
  northRad: number;
  diameterRad: number;
  heightRad: number;
  yawRad: number;
  innerRad: number;
  outerRad: number;
}

export interface CityBlockPlan {
  civicCenter: {
    alongRad: number;
    perpRad: number;
    eastRad: number;
    northRad: number;
    radiusRad: number;
  };
  corridors: PlannedGateCorridor[];
  blocks: PlannedCityBlock[];
  wallRing: PlannedWallRing | null;
  buildings: PlannedCityBuilding[];
}

function wrapPi(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a <= -Math.PI) a += Math.PI * 2;
  return a;
}

function angleDiffAbs(a: number, b: number): number {
  return Math.abs(wrapPi(a - b));
}

function createRng(seed: number): () => number {
  let s = (seed >>> 0) || 0x6d2b79f5;
  return (): number => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Exact 2D Separating Axis Theorem (SAT) overlap test between two oriented bounding boxes.
 * Positive `pad` inflates both boxes along each local axis to enforce minimum alley clearance.
 */
export function obbsOverlap2D(a: Obb2D, b: Obb2D, pad = 0): boolean {
  const ca = Math.cos(a.yaw), sa = Math.sin(a.yaw);
  const cb = Math.cos(b.yaw), sb = Math.sin(b.yaw);

  const axX = ca, axY = sa;
  const ayX = -sa, ayY = ca;
  const bxX = cb, bxY = sb;
  const byX = -sb, byY = cb;

  const aw = a.halfW + pad;
  const ad = a.halfD + pad;
  const bw = b.halfW + pad;
  const bd = b.halfD + pad;

  const dx = b.cx - a.cx;
  const dy = b.cy - a.cy;

  // Quick circumscribed circle reject
  const maxR = Math.hypot(aw, ad) + Math.hypot(bw, bd);
  if (dx * dx + dy * dy >= maxR * maxR) return false;

  const axes: readonly [number, number][] = [
    [axX, axY],
    [ayX, ayY],
    [bxX, bxY],
    [byX, byY],
  ];

  for (let i = 0; i < 4; i++) {
    const ux = axes[i][0];
    const uy = axes[i][1];
    const dist = Math.abs(dx * ux + dy * uy);
    const projA = aw * Math.abs(axX * ux + axY * uy) + ad * Math.abs(ayX * ux + ayY * uy);
    const projB = bw * Math.abs(bxX * ux + bxY * uy) + bd * Math.abs(byX * ux + byY * uy);
    if (dist >= projA + projB) return false;
  }
  return true;
}

/** Converts a PlannedGateCorridor into its exact 2D oriented bounding box in local coordinates. */
export function corridorToObb2D(corridor: PlannedGateCorridor): Obb2D {
  const span = Math.max(0, corridor.lengthRad - corridor.startRad);
  const midR = corridor.startRad + span * 0.5;
  const ca = Math.cos(corridor.angleLocalRad);
  const sa = Math.sin(corridor.angleLocalRad);
  return {
    cx: corridor.originAlongRad + ca * midR,
    cy: corridor.originPerpRad + sa * midR,
    halfW: span * 0.5,
    halfD: corridor.halfWidthRad,
    yaw: corridor.angleLocalRad,
  };
}

/** Exact SAT test verifying whether a building OBB intrudes into a preserved road gate corridor. */
export function obbIntersectsCorridor(
  obb: Obb2D,
  corridor: PlannedGateCorridor,
  pad = 0,
): boolean {
  return obbsOverlap2D(obb, corridorToObb2D(corridor), pad);
}

/** Returns max distance from (refX, refY) to any of the 4 corners of an OBB. */
function obbMaxDistFrom(obb: Obb2D, refX: number, refY: number): number {
  const c = Math.cos(obb.yaw), s = Math.sin(obb.yaw);
  let maxD = 0;
  for (const sx of [-1, 1] as const) {
    for (const sy of [-1, 1] as const) {
      const px = obb.cx + c * (sx * obb.halfW) - s * (sy * obb.halfD);
      const py = obb.cy + s * (sx * obb.halfW) + c * (sy * obb.halfD);
      const d = Math.hypot(px - refX, py - refY);
      if (d > maxD) maxD = d;
    }
  }
  return maxD;
}

/** Returns min distance from (refX, refY) to the 4 corners and center of an OBB. */
function obbMinDistFrom(obb: Obb2D, refX: number, refY: number): number {
  const c = Math.cos(obb.yaw), s = Math.sin(obb.yaw);
  let minD = Math.hypot(obb.cx - refX, obb.cy - refY);
  for (const sx of [-1, 1] as const) {
    for (const sy of [-1, 1] as const) {
      const px = obb.cx + c * (sx * obb.halfW) - s * (sy * obb.halfD);
      const py = obb.cy + s * (sx * obb.halfW) + c * (sy * obb.halfD);
      const d = Math.hypot(px - refX, py - refY);
      if (d < minD) minD = d;
    }
  }
  return minD;
}

interface SubLot {
  cx: number;
  cy: number;
  halfW: number;
  halfD: number;
  yaw: number;
}

/**
 * Recursive Vanegas-style OBB lot subdivision: splits a street-aligned block OBB along its
 * longer axis with organic medieval width jitter (+/-14%) and narrow alley gaps down to
 * street-facing European townhouse lots.
 */
function subdivideBlockObb(
  lot: SubLot,
  minLotW: number,
  maxLotW: number,
  minLotD: number,
  maxLotD: number,
  alleyGap: number,
  depth: number,
  rand: () => number,
  out: SubLot[],
): void {
  const fullW = lot.halfW * 2;
  const fullD = lot.halfD * 2;
  const canSplitW = fullW >= minLotW * 2 + alleyGap;
  const canSplitD = fullD >= minLotD * 2 + alleyGap;

  if (depth >= 4 || ((!canSplitW || fullW <= maxLotW) && (!canSplitD || fullD <= maxLotD))) {
    if (fullW >= minLotW * 0.68 && fullD >= minLotD * 0.68) {
      out.push(lot);
    }
    return;
  }

  const splitAlongW = canSplitW && (!canSplitD || fullW >= fullD * 0.92);
  const ratio = 0.43 + rand() * 0.14;
  const c = Math.cos(lot.yaw);
  const s = Math.sin(lot.yaw);

  if (splitAlongW) {
    const wA = fullW * ratio - alleyGap * 0.5;
    const wB = fullW * (1 - ratio) - alleyGap * 0.5;
    if (wA < minLotW * 0.62 || wB < minLotW * 0.62) {
      out.push(lot);
      return;
    }
    const offA = -lot.halfW + wA * 0.5;
    const offB = lot.halfW - wB * 0.5;
    subdivideBlockObb(
      { cx: lot.cx + c * offA, cy: lot.cy + s * offA, halfW: wA * 0.5, halfD: lot.halfD, yaw: lot.yaw },
      minLotW, maxLotW, minLotD, maxLotD, alleyGap, depth + 1, rand, out,
    );
    subdivideBlockObb(
      { cx: lot.cx + c * offB, cy: lot.cy + s * offB, halfW: wB * 0.5, halfD: lot.halfD, yaw: lot.yaw },
      minLotW, maxLotW, minLotD, maxLotD, alleyGap, depth + 1, rand, out,
    );
  } else {
    const dA = fullD * ratio - alleyGap * 0.5;
    const dB = fullD * (1 - ratio) - alleyGap * 0.5;
    if (dA < minLotD * 0.62 || dB < minLotD * 0.62) {
      out.push(lot);
      return;
    }
    const offA = -lot.halfD + dA * 0.5;
    const offB = lot.halfD - dB * 0.5;
    subdivideBlockObb(
      { cx: lot.cx - s * offA, cy: lot.cy + c * offA, halfW: lot.halfW, halfD: dA * 0.5, yaw: lot.yaw },
      minLotW, maxLotW, minLotD, maxLotD, alleyGap, depth + 1, rand, out,
    );
    subdivideBlockObb(
      { cx: lot.cx - s * offB, cy: lot.cy + c * offB, halfW: lot.halfW, halfD: dB * 0.5, yaw: lot.yaw },
      minLotW, maxLotW, minLotD, maxLotD, alleyGap, depth + 1, rand, out,
    );
  }
}

/**
 * Generates a complete, deterministic, strictly non-overlapping European city block layout:
 *  - Anchors Civic Core plaza (cathedral/citadel + town hall + open market square)
 *  - Preserves 2-4 incoming road gate corridors cleanly through the interior & ramparts
 *  - Subdivides street-bounded radial wedges into irregular OBB townhouse blocks
 *  - Places seaward harbor quays/warehouses/lighthouses & landward bastions/faubourgs
 */
export function planEuropeanCityBlocks(input: CityBlockPlanInput): CityBlockPlan {
  const {
    seed,
    tier,
    archetype = 3,
    isCapital,
    isCoastal,
    seaAngle,
    hasWalls,
    clusterScale,
    wallInnerRad,
    wallOuterRad,
    streetYaw,
    gateAngles,
    siteElevation = 0.08,
    industrial = false,
  } = input;

  const mixSeed =
    (Math.imul(seed | 0, 2654435761) ^
      Math.imul((tier + 1) | 0, 374761393) ^
      (isCoastal ? 0x51f15e : 0x243f6a) ^
      (hasWalls ? 0xa34131 : 0x13198a)) >>>
    0;
  const rand = createRng(mixSeed);

  const mainCos = Math.cos(streetYaw);
  const mainSin = Math.sin(streetYaw);
  const crossCos = -mainSin;
  const crossSin = mainCos;
  const localToWorld = (along: number, perp: number): [number, number] => [
    along * mainCos + perp * crossCos,
    along * mainSin + perp * crossSin,
  ];

  const seaLocal = wrapPi(seaAngle - streetYaw);
  const landLocal = wrapPi(seaLocal + Math.PI);
  const bScale = Math.max(0.42, Math.min(1.0, clusterScale / 0.00142));
  const landmarkRoofMode = archetype === 0 || archetype === 4 ? 2 : 1;
  const hillStepBoost = 1.0 + Math.min(0.18, Math.max(0, siteElevation - 0.10) * 0.45);

  // Wall ring center (shifted slightly landward on coastal walled cities)
  const wallCenterAlong = isCoastal ? -Math.cos(seaLocal) * clusterScale * 0.14 : 0;
  const wallCenterPerp = isCoastal ? -Math.sin(seaLocal) * clusterScale * 0.14 : 0;
  const [wallEast, wallNorth] = localToWorld(wallCenterAlong, wallCenterPerp);

  const wallThickness = Math.max(0.00012, wallOuterRad - wallInnerRad);
  const rawWallH = (tier >= 3 ? 0.00235 : 0.00192) * (isCapital ? 1.08 : 1.0) * bScale;
  const wallRing: PlannedWallRing | null = hasWalls
    ? {
        bucket: isCoastal ? 'fortressCoastal' : 'fortressFull',
        alongRad: wallCenterAlong,
        perpRad: wallCenterPerp,
        eastRad: wallEast,
        northRad: wallNorth,
        diameterRad: Math.max(wallOuterRad * 1.78, clusterScale * (tier >= 3 ? 2.48 : 2.22)),
        // Chunky low-slung Vauban fortification walls (<= 0.95 * wallThickness & <= 0.62 * clusterScale)
        heightRad: Math.min(rawWallH, wallThickness * 0.95, clusterScale * 0.62),
        yawRad: isCoastal ? seaAngle + Math.PI * 0.5 : streetYaw,
        innerRad: wallInnerRad,
        outerRad: wallOuterRad,
      }
    : null;

  // 1) Civic Core Plaza Center
  const civicAlong = hasWalls
    ? wallCenterAlong
    : isCoastal
      ? -Math.cos(seaLocal) * clusterScale * 0.14
      : 0;
  const civicPerp = hasWalls
    ? wallCenterPerp
    : isCoastal
      ? -Math.sin(seaLocal) * clusterScale * 0.14
      : 0;
  const [civicEast, civicNorth] = localToWorld(civicAlong, civicPerp);

  const rawCathW =
    (tier === 0 ? 0.00086 : tier === 1 ? 0.00112 : tier === 2 ? 0.00136 : 0.00160) *
    (isCapital ? 1.04 : 1.0) *
    bScale;
  const maxCathSpan = hasWalls ? wallInnerRad * 0.36 : clusterScale * 0.52;
  const cathClamp = Math.min(1.0, maxCathSpan / Math.max(1e-5, rawCathW * 1.12));
  const cathW = rawCathW * cathClamp;
  const cathD = cathW * 0.74;
  const cathH =
    (tier === 0 ? 0.00178 : tier === 1 ? 0.00218 : tier === 2 ? 0.00288 : 0.00358) *
    (isCapital ? 1.08 : 1.0) *
    bScale *
    (0.78 + 0.22 * cathClamp) *
    hillStepBoost;

  const wallBuffer = Math.max(0.00004, clusterScale * 0.032);
  const minHouseGap = Math.max(0.000022, clusterScale * 0.018);

  const cathHalfDiag = Math.hypot(cathW * 0.5, cathD * 0.5);
  const civicPlazaRad = cathHalfDiag + minHouseGap * 1.8;

  // 2) Build 2-4 Preserved Radial Gate Corridors
  const maxCorridors = tier === 0 ? 2 : tier === 1 ? 3 : 4;
  const corridorLocalAngles: number[] = [];
  const tryAddCorridorAngle = (angLocal: number): boolean => {
    if (corridorLocalAngles.length >= maxCorridors) return false;
    const a = wrapPi(angLocal);
    if (isCoastal && angleDiffAbs(a, seaLocal) < 0.76) return false;
    for (let i = 0; i < corridorLocalAngles.length; i++) {
      if (angleDiffAbs(a, corridorLocalAngles[i]) < 0.74) return false;
    }
    corridorLocalAngles.push(a);
    return true;
  };

  // For walled cities, always align primary corridor with local +Y gatehouse (+PI/2)
  if (hasWalls) {
    tryAddCorridorAngle(Math.PI * 0.5);
    if (!isCoastal) {
      tryAddCorridorAngle(-Math.PI * 0.5);
    }
  }

  // Incorporate real arriving highway angles from PolylineSdfGrid
  for (let i = 0; i < gateAngles.length && corridorLocalAngles.length < maxCorridors; i++) {
    tryAddCorridorAngle(gateAngles[i] - streetYaw);
  }

  // Guarantee 2-3 historic radial avenues even if SDF had fewer incoming highways
  const targetMinCorridors = tier >= 2 ? 3 : 2;
  const fallbackCandidates = isCoastal
    ? [landLocal, wrapPi(landLocal + 1.02), wrapPi(landLocal - 1.02), wrapPi(seaLocal + Math.PI * 0.56)]
    : [Math.PI * 0.5, -Math.PI * 0.5, 0.08 + (rand() - 0.5) * 0.24, Math.PI - 0.08 + (rand() - 0.5) * 0.24];

  for (let i = 0; i < fallbackCandidates.length && corridorLocalAngles.length < targetMinCorridors; i++) {
    tryAddCorridorAngle(fallbackCandidates[i]);
  }
  corridorLocalAngles.sort((a, b) => a - b);

  const corridorHalfW = Math.max(
    0.000065,
    Math.min(0.00016, clusterScale * (hasWalls ? 0.075 : 0.095)),
  );
  const corridorLen = hasWalls
    ? wallOuterRad + clusterScale * 0.90
    : clusterScale * (tier >= 2 ? 2.15 : 1.65);

  const corridors: PlannedGateCorridor[] = corridorLocalAngles.map((angLocal, idx) => ({
    angleWorldRad: wrapPi(streetYaw + angLocal),
    angleLocalRad: angLocal,
    startRad: civicPlazaRad,
    lengthRad: corridorLen,
    halfWidthRad: corridorHalfW * (idx === 0 ? 1.06 : 0.96),
    isPrimary: idx === 0 || (hasWalls && angleDiffAbs(angLocal, Math.PI * 0.5) < 0.25),
    originAlongRad: civicAlong,
    originPerpRad: civicPerp,
  }));

  // Strict placement state: exact OBB array for zero-overlap SAT checks
  const buildings: PlannedCityBuilding[] = [];
  const placedObbs: Obb2D[] = [];

  const tryPlace = (spec: {
    role: CityBuildingRole;
    bucket: CityMeshBucket;
    alongRad: number;
    perpRad: number;
    widthRad: number;
    depthRad: number;
    heightRad: number;
    localYawRad: number;
    zone: CityBuildingZone;
    roofMode: number;
    hasFinial: number;
    paletteSlot: 0 | 1 | 2;
    tone: number;
    blockId: number;
    gapPad?: number;
    checkCorridors?: boolean;
  }): boolean => {
    const obb: Obb2D = {
      cx: spec.alongRad,
      cy: spec.perpRad,
      halfW: spec.widthRad * 0.5,
      halfD: spec.depthRad * 0.5,
      yaw: spec.localYawRad,
    };

    // Wall radial containment / exclusion
    if (hasWalls) {
      if (spec.zone === 'civic' || spec.zone === 'intramural') {
        if (obbMaxDistFrom(obb, wallCenterAlong, wallCenterPerp) > wallInnerRad - wallBuffer) {
          return false;
        }
      } else if (spec.zone === 'extramural') {
        if (obbMinDistFrom(obb, wallCenterAlong, wallCenterPerp) < wallOuterRad + wallBuffer * 1.15) {
          return false;
        }
      }
    }

    // Strict road gate corridor clearance
    if (spec.checkCorridors !== false) {
      const corPad = Math.max(0.000014, clusterScale * 0.010);
      for (let i = 0; i < corridors.length; i++) {
        if (obbIntersectsCorridor(obb, corridors[i], corPad)) return false;
      }
    }

    // Exact 2D SAT non-overlap against ALL previously placed buildings
    const pad = spec.gapPad ?? minHouseGap;
    for (let i = 0; i < placedObbs.length; i++) {
      if (obbsOverlap2D(obb, placedObbs[i], pad)) return false;
    }

    // Enforce chunky monumental European vertical aspect ratios so small/narrow cities
    // (like Venice) NEVER extrude into skinny vertical needles!
    const maxSpan = Math.max(spec.widthRad, spec.depthRad);
    let clampedH = spec.heightRad;
    if (spec.role === 'cathedral') {
      clampedH = Math.min(clampedH, maxSpan * 1.75);
    } else if (
      spec.role === 'town_hall' ||
      spec.role === 'courtyard_house' ||
      spec.role === 'rowhouse' ||
      spec.role === 'faubourg_house' ||
      spec.role === 'harbor_warehouse' ||
      spec.role === 'foundry'
    ) {
      clampedH = Math.min(clampedH, maxSpan * 1.28);
    } else if (spec.role === 'landward_bastion') {
      clampedH = Math.min(clampedH, maxSpan * 2.10);
    } else if (spec.role === 'lighthouse') {
      clampedH = Math.min(clampedH, maxSpan * 3.10);
    } else if (spec.role === 'harbor_quay') {
      clampedH = Math.min(clampedH, Math.min(spec.widthRad, spec.depthRad) * 1.15);
    }

    placedObbs.push(obb);
    const [eastRad, northRad] = localToWorld(spec.alongRad, spec.perpRad);
    buildings.push({
      role: spec.role,
      bucket: spec.bucket,
      alongRad: spec.alongRad,
      perpRad: spec.perpRad,
      eastRad,
      northRad,
      widthRad: spec.widthRad,
      depthRad: spec.depthRad,
      heightRad: clampedH,
      yawRad: wrapPi(streetYaw + spec.localYawRad),
      localYawRad: wrapPi(spec.localYawRad),
      footprintRad: Math.hypot(obb.halfW, obb.halfD),
      zone: spec.zone,
      roofMode: spec.roofMode,
      hasFinial: spec.hasFinial,
      paletteSlot: spec.paletteSlot,
      tone: spec.tone,
      blockId: spec.blockId,
    });
    return true;
  };

  // 3) Anchor Civic Core: Cathedral / Citadel + optional Town Hall framing the Market Square
  const cathPlaced = tryPlace({
    role: 'cathedral',
    bucket: 'cathedrals',
    alongRad: civicAlong,
    perpRad: civicPerp,
    widthRad: cathW,
    depthRad: cathD,
    heightRad: cathH,
    localYawRad: 0,
    zone: 'civic',
    roofMode: landmarkRoofMode,
    hasFinial: 1,
    paletteSlot: 2,
    tone: 1.04,
    blockId: -1,
    gapPad: 0,
    checkCorridors: true,
  });

  if (!cathPlaced) {
    const safeW = Math.min(cathW * 0.78, Math.max(0.00024, (hasWalls ? wallInnerRad * 0.50 : clusterScale * 0.50)));
    tryPlace({
      role: 'cathedral',
      bucket: 'cathedrals',
      alongRad: civicAlong,
      perpRad: civicPerp,
      widthRad: safeW,
      depthRad: safeW * 0.74,
      heightRad: cathH * 0.92,
      localYawRad: 0,
      zone: 'civic',
      roofMode: landmarkRoofMode,
      hasFinial: 1,
      paletteSlot: 2,
      tone: 1.04,
      blockId: -1,
      gapPad: 0,
      checkCorridors: false,
    });
  }

  // Fine-grained European townhouse dimensions scaled to interior span so walled & coastal cities pack densely!
  const houseBaseW = hasWalls
    ? Math.min((0.00038 + 0.00004 * tier) * bScale, wallInnerRad * 0.24)
    : Math.min((0.00040 + 0.000035 * tier) * bScale, clusterScale * 0.34);
  const houseBaseD = houseBaseW * 0.76;

  // Tier >= 2: Guildhall / Town Hall framing the civic market square
  if (tier >= 2) {
    const hallW = houseBaseW * 1.15;
    const hallD = houseBaseD * 1.10;
    const hallR = cathHalfDiag + Math.hypot(hallW * 0.5, hallD * 0.5) + minHouseGap * 1.6;
    const candidateAngles = [
      wrapPi(isCoastal ? landLocal + 0.36 : -0.36),
      wrapPi(isCoastal ? landLocal - 0.36 : Math.PI + 0.36),
      wrapPi(0.42),
      wrapPi(-2.65),
    ];
    for (let ci = 0; ci < candidateAngles.length; ci++) {
      const a = candidateAngles[ci];
      const ok = tryPlace({
        role: 'town_hall',
        bucket: 'townhouses',
        alongRad: civicAlong + Math.cos(a) * hallR,
        perpRad: civicPerp + Math.sin(a) * hallR,
        widthRad: hallW,
        depthRad: hallD,
        heightRad: cathH * 0.62,
        localYawRad: a + Math.PI * 0.5,
        zone: 'civic',
        roofMode: 0,
        hasFinial: 0,
        paletteSlot: 1,
        tone: 1.02,
        blockId: -1,
      });
      if (ok) break;
    }
  }

  // 4) Irregular Radial-Wedge + Recursive OBB Street-Block Subdivision (tighter urban fill around cathedral plaza!)
  const blocks: PlannedCityBlock[] = [];
  const innerStartR = cathHalfDiag + houseBaseD * 0.30 + minHouseGap * 0.95;
  const outerEndR = hasWalls
    ? Math.max(innerStartR + houseBaseD * 1.10, wallInnerRad - wallBuffer * 0.78)
    : innerStartR + (tier === 0 ? houseBaseD * 1.65 : tier === 1 ? houseBaseD * 2.45 : houseBaseD * 3.05);

  const availSpan = outerEndR - innerStartR;
  const ringCount = tier === 0 ? 1 : (availSpan >= houseBaseD * 1.45 ? 2 : 1);
  const ringGap = Math.max(0.000024, houseBaseD * 0.10);
  const sectorCount = corridorLocalAngles.length;
  let nextBlockId = 0;

  for (let ri = 0; ri < ringCount; ri++) {
    const t0 = ri / ringCount;
    const t1 = (ri + 1) / ringCount;
    const r0 = innerStartR + availSpan * t0 + (ri > 0 ? ringGap * 0.5 : 0);
    const r1 = innerStartR + availSpan * t1 - (ri < ringCount - 1 ? ringGap * 0.5 : 0);
    const radialDepth = r1 - r0;
    if (radialDepth < houseBaseD * 0.52) continue;

    const rMid = 0.5 * (r0 + r1);

    for (let si = 0; si < sectorCount; si++) {
      const aStart = corridorLocalAngles[si];
      let aEnd = corridorLocalAngles[(si + 1) % sectorCount];
      if (aEnd <= aStart) aEnd += Math.PI * 2;

      const angularPad = Math.atan2(corridorHalfW * 1.12 + minHouseGap, Math.max(1e-5, rMid));
      const effStart = aStart + angularPad;
      const effEnd = aEnd - angularPad;
      const effSpan = effEnd - effStart;
      if (effSpan < 0.18) continue;

      // Subdivide curved sector arcs into tangential street blocks (<= ~46 deg each so
      // straight OBB corners track the circular curtain wall closely with zero wall clipping!)
      const maxArcSpan = hasWalls ? 0.78 : 0.92;
      const subArcs = Math.max(1, Math.ceil(effSpan / maxArcSpan));
      const subGapAng = Math.atan2(minHouseGap * 1.6, Math.max(1e-5, rMid));

      for (let sub = 0; sub < subArcs; sub++) {
        const sa0 = effStart + (effSpan * sub) / subArcs + (sub > 0 ? subGapAng * 0.5 : 0);
        const sa1 = effStart + (effSpan * (sub + 1)) / subArcs - (sub < subArcs - 1 ? subGapAng * 0.5 : 0);
        if (sa1 <= sa0 + 0.12) continue;
        const aMid = wrapPi(0.5 * (sa0 + sa1));

        // Leave coastal harbor mouth open to the sea on coastal cities!
        if (isCoastal && angleDiffAbs(aMid, seaLocal) < 0.76) continue;

        const halfArc = Math.min(Math.PI * 0.42, (sa1 - sa0) * 0.5);
        // Compute safe chord sagitta so the outer corners of a tangential OBB fit cleanly inside r1!
        const safeRMid = hasWalls
          ? Math.min(rMid, (r1 - radialDepth * 0.46) * Math.cos(halfArc * 0.45))
          : rMid;
        const chordW = 2 * safeRMid * Math.sin(halfArc);
        if (chordW < houseBaseW * 0.58) continue;

        const blockYaw = wrapPi(aMid + Math.PI * 0.5);
        const blockCx = civicAlong + Math.cos(aMid) * safeRMid;
        const blockCy = civicPerp + Math.sin(aMid) * safeRMid;
        const blockHalfW = chordW * 0.49;
        const blockHalfD = Math.min(radialDepth * 0.48, houseBaseD * 1.05);
        const blockId = nextBlockId++;

        const subLots: SubLot[] = [];
        subdivideBlockObb(
          {
            cx: blockCx,
            cy: blockCy,
            halfW: blockHalfW,
            halfD: blockHalfD,
            yaw: blockYaw,
          },
          houseBaseW * 0.66,
          houseBaseW * 1.10,
          houseBaseD * 0.64,
          houseBaseD * 1.08,
          minHouseGap * 1.15,
          0,
          rand,
          subLots,
        );

        let placedInBlock = 0;
        const heightStep = ri === 0 ? 1.16 : 0.90;

        for (let li = 0; li < subLots.length; li++) {
          const lot = subLots[li];
          const w = Math.min(houseBaseW * 1.10, lot.halfW * 2 * (0.92 + rand() * 0.06));
          const d = Math.min(houseBaseD * 1.06, lot.halfD * 2 * (0.92 + rand() * 0.06));
          const h =
            (0.00090 + rand() * 0.00046) *
            (0.84 + tier * 0.12) *
            bScale *
            heightStep *
            (0.96 + (hillStepBoost - 1.0) * (ri === 0 ? 0.7 : 0.3));
          const role: CityBuildingRole = li % 2 === 0 ? 'courtyard_house' : 'rowhouse';
          const lotYaw = lot.yaw + (rand() - 0.5) * 0.14;

          const ok = tryPlace({
            role,
            bucket: 'townhouses',
            alongRad: lot.cx,
            perpRad: lot.cy,
            widthRad: w,
            depthRad: d,
            heightRad: h,
            localYawRad: lotYaw,
            zone: 'intramural',
            roofMode: 0,
            hasFinial: 0,
            paletteSlot: rand() < 0.60 ? 0 : 1,
            tone: 0.89 + rand() * 0.18,
            blockId,
          });
          if (ok) placedInBlock++;
        }

        if (placedInBlock > 0) {
          blocks.push({
            id: blockId,
            centerAlongRad: blockCx,
            centerPerpRad: blockCy,
            halfWRad: blockHalfW,
            halfDRad: blockHalfD,
            yawLocalRad: blockYaw,
            ringIndex: ri,
            buildingCount: placedInBlock,
          });
        }
      }
    }
  }

  // 5) Compact Gate-Side Extramural Faubourgs (walled cities, flanking primary corridors cleanly!)
  if (hasWalls && tier >= 2) {
    const fW = houseBaseW * 0.94;
    const fD = houseBaseD * 0.90;
    const fRad = wallOuterRad + Math.hypot(fW * 0.5, fD * 0.5) + wallBuffer * 1.9;
    const gateCount = Math.min(2, corridors.length);
    for (let gi = 0; gi < gateCount; gi++) {
      const cor = corridors[gi];
      const angOff = Math.atan2(cor.halfWidthRad + fW * 0.78 + minHouseGap * 2, fRad);
      for (const side of [-1, 1] as const) {
        const a = wrapPi(cor.angleLocalRad + side * angOff);
        if (isCoastal && angleDiffAbs(a, seaLocal) < 0.78) continue;
        tryPlace({
          role: 'faubourg_house',
          bucket: 'townhouses',
          alongRad: wallCenterAlong + Math.cos(a) * fRad,
          perpRad: wallCenterPerp + Math.sin(a) * fRad,
          widthRad: fW * (0.90 + rand() * 0.16),
          depthRad: fD * (0.88 + rand() * 0.16),
          heightRad: (0.00080 + rand() * 0.00028) * (0.84 + tier * 0.11) * bScale,
          localYawRad: cor.angleLocalRad,
          zone: 'extramural',
          roofMode: 0,
          hasFinial: 0,
          paletteSlot: rand() < 0.55 ? 0 : 1,
          tone: 0.90 + rand() * 0.15,
          blockId: -1,
        });
      }
    }
  }

  // 6) Coastal Seaward Harbor Quays, Warehouses, Lighthouse & Landward Bastion Towers
  if (isCoastal) {
    const quayLen = 0.00112 * (0.76 + tier * 0.12) * Math.max(0.46, bScale);
    const quayW = 0.00050 * (0.85 + tier * 0.08) * Math.max(0.48, bScale);
    const shoreEdgeR = Math.max(
      civicPlazaRad + minHouseGap * 2,
      hasWalls ? wallOuterRad * 0.92 : clusterScale * 0.86,
    );
    const quayR = shoreEdgeR + quayLen * 0.5 + minHouseGap * 1.5;

    // Primary seaward stone quay pier projecting cleanly along seaLocal
    tryPlace({
      role: 'harbor_quay',
      bucket: 'towerQuay',
      alongRad: civicAlong + Math.cos(seaLocal) * quayR,
      perpRad: civicPerp + Math.sin(seaLocal) * quayR,
      widthRad: quayLen,
      depthRad: quayW,
      heightRad: 0.00076 * Math.max(0.55, bScale),
      localYawRad: seaLocal,
      zone: 'harbor',
      roofMode: 3,
      hasFinial: 0,
      paletteSlot: 2,
      tone: 0.98,
      blockId: -1,
    });

    // Coastal lighthouse at the seaward pier head for Tier >= 1
    if (tier >= 1) {
      const lhSize = 0.00028 * Math.max(0.55, bScale);
      const lhR = quayR + quayLen * 0.5 + lhSize * 0.72 + minHouseGap * 1.6;
      tryPlace({
        role: 'lighthouse',
        bucket: 'towerQuay',
        alongRad: civicAlong + Math.cos(seaLocal) * lhR,
        perpRad: civicPerp + Math.sin(seaLocal) * lhR,
        widthRad: lhSize,
        depthRad: lhSize,
        heightRad: (0.00130 + tier * 0.00018) * Math.max(0.58, bScale),
        localYawRad: seaLocal,
        zone: 'harbor',
        roofMode: 1,
        hasFinial: 2,
        paletteSlot: 2,
        tone: 1.0,
        blockId: -1,
      });
    }

    // Waterfront merchant warehouses flanking the harbor slipway on Tier >= 1
    if (tier >= 1) {
      const whW = houseBaseW * 1.04;
      const whD = houseBaseD * 0.88;
      const whR = Math.max(civicPlazaRad + whD * 0.75, shoreEdgeR * 0.92);
      for (const side of [-1, 1] as const) {
        const a = wrapPi(seaLocal + side * 0.54);
        tryPlace({
          role: 'harbor_warehouse',
          bucket: 'townhouses',
          alongRad: civicAlong + Math.cos(a) * whR,
          perpRad: civicPerp + Math.sin(a) * whR,
          widthRad: whW,
          depthRad: whD,
          heightRad: (0.00094 + rand() * 0.00022) * bScale,
          localYawRad: wrapPi(a + Math.PI * 0.5),
          zone: 'harbor',
          roofMode: 0,
          hasFinial: 0,
          paletteSlot: 1,
          tone: 0.95,
          blockId: -1,
        });
      }
    }

    // Landward bastion watchtowers guarding the inland hillside arc of major coastal ports
    if (tier >= 2) {
      const bastSize = 0.00042 * Math.max(0.55, bScale);
      const bastR = Math.max(hasWalls ? wallOuterRad : outerEndR, clusterScale * 1.15) + bastSize * 0.92 + minHouseGap * 2;
      for (const off of [-0.46, 0.46] as const) {
        const a = wrapPi(landLocal + off);
        tryPlace({
          role: 'landward_bastion',
          bucket: 'towerQuay',
          alongRad: civicAlong + Math.cos(a) * bastR,
          perpRad: civicPerp + Math.sin(a) * bastR,
          widthRad: bastSize,
          depthRad: bastSize,
          heightRad: (0.00148 + tier * 0.00018) * bScale,
          localYawRad: a,
          zone: 'fortification',
          roofMode: 1,
          hasFinial: 1,
          paletteSlot: 1,
          tone: 0.96,
          blockId: -1,
        });
      }
    }
  } else if (!hasWalls && tier >= 2) {
    // Unwalled major inland hill-towns get 1-2 compact stone perimeter watchtowers on their ridge edge
    const bastSize = 0.00042 * Math.max(0.55, bScale);
    const bastR = outerEndR + bastSize * 0.92 + minHouseGap * 2;
    for (const ang of [wrapPi(0.65), wrapPi(-2.45)] as const) {
      tryPlace({
        role: 'landward_bastion',
        bucket: 'towerQuay',
        alongRad: civicAlong + Math.cos(ang) * bastR,
        perpRad: civicPerp + Math.sin(ang) * bastR,
        widthRad: bastSize,
        depthRad: bastSize,
        heightRad: (0.00144 + tier * 0.00016) * bScale,
        localYawRad: ang,
        zone: 'fortification',
        roofMode: 1,
        hasFinial: 1,
        paletteSlot: 1,
        tone: 0.96,
        blockId: -1,
      });
    }
  }

  // 7) Industrial-Era Outer Foundry & Adjacent Smokestack (year >= 1800, tier >= 2)
  if (industrial && tier >= 2 && bScale >= 0.55) {
    const facW = 0.00108 * bScale;
    const facD = 0.00064 * bScale;
    const stkW = 0.00032 * bScale;
    const facR = (hasWalls ? wallOuterRad : outerEndR) + Math.hypot(facW * 0.5, facD * 0.5) + wallBuffer * 2.2;
    const indAngles = [wrapPi(isCoastal ? landLocal + 0.85 : 2.35), wrapPi(isCoastal ? landLocal - 0.85 : -2.35)];
    for (let ii = 0; ii < indAngles.length; ii++) {
      const a = indAngles[ii];
      const fx = civicAlong + Math.cos(a) * facR;
      const fy = civicPerp + Math.sin(a) * facR;
      const fYaw = wrapPi(a + Math.PI * 0.5);
      const placedFac = tryPlace({
        role: 'foundry',
        bucket: 'townhouses',
        alongRad: fx,
        perpRad: fy,
        widthRad: facW,
        depthRad: facD,
        heightRad: 0.00162 * bScale,
        localYawRad: fYaw,
        zone: 'extramural',
        roofMode: 0,
        hasFinial: 0,
        paletteSlot: 2,
        tone: 0.96,
        blockId: -1,
      });
      if (placedFac) {
        const off = facW * 0.5 + stkW * 0.5 + minHouseGap * 1.5;
        tryPlace({
          role: 'smokestack',
          bucket: 'towerQuay',
          alongRad: fx + Math.cos(fYaw) * off,
          perpRad: fy + Math.sin(fYaw) * off,
          widthRad: stkW,
          depthRad: stkW,
          heightRad: 0.0036 * bScale,
          localYawRad: fYaw,
          zone: 'extramural',
          roofMode: 3,
          hasFinial: 0,
          paletteSlot: 2,
          tone: 1.0,
          blockId: -1,
        });
        break;
      }
    }
  }

  return {
    civicCenter: {
      alongRad: civicAlong,
      perpRad: civicPerp,
      eastRad: civicEast,
      northRad: civicNorth,
      radiusRad: civicPlazaRad,
    },
    corridors,
    blocks,
    wallRing,
    buildings,
  };
}
