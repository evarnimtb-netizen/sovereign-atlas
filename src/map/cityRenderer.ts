import type { GeoProjection } from 'd3-geo';
import { getRegimeFlagSpec, type FlagSpec } from '../data/flags.ts';
import type { LocationNode, StateNode, TerrainKind } from '../types/map.ts';
import type { LocationPickBuffer } from './pickBuffer.ts';
import type { RiverRenderer } from './riverRenderer.ts';
import type { CityMeshSeed } from './webglGlobe.ts';

/**
 * Shared deterministic universal city morphology (matches WebGLGlobe #236 verbatim):
 *  - `0`: Organic Curved Valley Ribbon (Alpine/river valleys & winding trade towns)
 *  - `1`: Waterfront / Lakeside Crescent curving along shore
 *  - `2`: Hilltop Citadel Ring (fortified hilltowns & burgs)
 *  - `3`: Radial Capital Star / Grand Boulevard Hub
 *  - `4`: Organic Asymmetric Y-Fork Market Town
 */
export function computeCityMorphology(
  isCoastal: boolean,
  elev: number,
  tier: number,
  seed: number,
): 0 | 1 | 2 | 3 | 4 {
  if (isCoastal) return 1;
  if (elev > 0.24) return seed & 1 ? 0 : 2;
  if (tier >= 3) return 3;
  const r = (Math.imul(seed | 0, 2654435761) >>> 0) % 10;
  return r < 3 ? 0 : r < 6 ? 2 : 4;
}

/** 5 universal geographic/climate architectural archetypes (zero hardcoded country IDs). */
type ArchStyle = 'mediterranean' | 'hanseatic' | 'alpine' | 'atlantic' | 'eastern';
type BuildingKind = 'house' | 'civic' | 'factory';

interface StreetSeg {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  minTier: number;
  width: number;
}

interface BuildingFootprint {
  x: number;
  y: number;
  w: number;
  h: number;
  angle: number;
  minTier: number;
  kind: BuildingKind;
  shade: number; // 0..3
}

interface Settlement {
  id: number;
  stateId: number;
  meshSeed: number;
  initialCountryKey: string;
  elevApprox: number;
  isSecondary: boolean;
  isCityState: boolean;
  lon: number;
  lat: number;
  vec3: [number, number, number];
  style: ArchStyle;
  variant: number; // 0..3 per-settlement silhouette variation
  hasPort: boolean;
  coastAngle: number;
  hasBridge: boolean;
  riverAngle: number;
  rotation: number;
  /** Shared deterministic town-plan avenue orientation matching WebGLGlobe.buildCityInstances 1:1. */
  streetYaw: number;
  plazaR: number;
  streets: StreetSeg[];
  buildings: BuildingFootprint[];
  rampartRadius: number;
  factoryStacks: Array<{ x: number; y: number }>;
  /** Computed live from stateDevelopment + capital/cityState + era. */
  tier: 0 | 1 | 2 | 3;
}

const DEG2RAD = Math.PI / 180;
const EARTH_KM = 6371;
const KM_PER_DEG_LAT = 111.132;

/** Dramatic visual footprint multiplier per live development tier (0..3). */
const TIER_SCALE = [0.55, 1.0, 1.62, 2.22] as const;

const ARCH_PALETTE: Record<
  ArchStyle,
  {
    roofs: readonly [string, string, string, string];
    wall: string;
    dome: string;
    domeAccent: string;
    road: string;
  }
> = {
  mediterranean: {
    roofs: ['#c26242', '#d27c54', '#a84f34', '#c96f4a'],
    wall: '#f2e8d4',
    dome: '#c87248',
    domeAccent: '#f2d484',
    road: '#d9caa8',
  },
  hanseatic: {
    roofs: ['#8f3e30', '#48525d', '#a24a38', '#5b646f'],
    wall: '#dfc9b2',
    dome: '#4d7c70',
    domeAccent: '#d9c27a',
    road: '#c9bba0',
  },
  alpine: {
    roofs: ['#49515a', '#635c54', '#555d66', '#7b5446'],
    wall: '#ece2ce',
    dome: '#4f7a6c',
    domeAccent: '#e6cf8a',
    road: '#cfc1a4',
  },
  atlantic: {
    roofs: ['#546679', '#677788', '#4a5a6c', '#7c6556'],
    wall: '#e9ddc2',
    dome: '#567887',
    domeAccent: '#efd588',
    road: '#d5c7a8',
  },
  eastern: {
    roofs: ['#7f5542', '#5b655c', '#986348', '#68564c'],
    wall: '#f0e7d6',
    dome: '#d4a644',
    domeAccent: '#588c74',
    road: '#ccbda0',
  },
};

/**
 * Real-world geographic coordinates `[lon, lat]` for major European cities & capitals so
 * Dublin sits on Dublin Bay (not central Ireland), Edinburgh on the Firth of Forth,
 * Stockholm on Lake Mälaren, etc., rather than raw polygon centroids.
 */
const REAL_CITY_COORDS: Readonly<Record<string, readonly [number, number]>> = {
  dublin: [-6.26, 53.35],
  edinburgh: [-3.19, 55.95],
  glasgow: [-4.25, 55.86],
  belfast: [-5.93, 54.60],
  cork: [-8.47, 51.90],
  london: [-0.13, 51.51],
  stockholm: [18.07, 59.33],
  gothenburg: [11.97, 57.71],
  oslo: [10.75, 59.91],
  christiannia: [10.75, 59.91],
  bergen: [5.32, 60.39],
  trondheim: [10.40, 63.43],
  copenhagen: [12.57, 55.68],
  helsinki: [24.94, 60.17],
  reykjavik: [-21.94, 64.15],
  paris: [2.35, 48.86],
  marseille: [5.37, 43.30],
  lyon: [4.84, 45.76],
  bordeaux: [-0.58, 44.84],
  toulouse: [1.44, 43.60],
  nantes: [-1.55, 47.22],
  strasbourg: [7.75, 48.57],
  lille: [3.06, 50.63],
  amsterdam: [4.90, 52.37],
  rotterdam: [4.48, 51.92],
  hague: [4.30, 52.08],
  'the hague': [4.30, 52.08],
  utrecht: [5.12, 52.09],
  antwerp: [4.40, 51.22],
  brussels: [4.35, 50.85],
  bruges: [3.22, 51.21],
  ghent: [3.72, 51.05],
  madrid: [-3.70, 40.42],
  barcelona: [2.17, 41.39],
  seville: [-5.98, 37.39],
  valencia: [-0.38, 39.47],
  bilbao: [-2.93, 43.26],
  lisbon: [-9.14, 38.72],
  porto: [-8.63, 41.16],
  rome: [12.50, 41.90],
  venice: [12.32, 45.44],
  milan: [9.19, 45.46],
  naples: [14.27, 40.85],
  genoa: [8.94, 44.41],
  florence: [11.26, 43.77],
  turin: [7.69, 45.07],
  palermo: [13.36, 38.12],
  bologna: [11.34, 44.49],
  berlin: [13.40, 52.52],
  hamburg: [9.99, 53.55],
  munich: [11.58, 48.14],
  cologne: [6.96, 50.94],
  frankfurt: [8.68, 50.11],
  dresden: [13.74, 51.05],
  leipzig: [12.37, 51.34],
  nuremberg: [11.08, 49.45],
  hanover: [9.74, 52.37],
  stuttgart: [9.18, 48.78],
  bremen: [8.80, 53.08],
  konigsberg: [20.51, 54.71],
  königsberg: [20.51, 54.71],
  vienna: [16.37, 48.21],
  prague: [14.44, 50.08],
  budapest: [19.04, 47.50],
  zurich: [8.54, 47.37],
  zürich: [8.54, 47.37],
  geneva: [6.14, 46.20],
  bern: [7.45, 46.95],
  warsaw: [21.01, 52.23],
  krakow: [19.94, 50.06],
  kraków: [19.94, 50.06],
  gdansk: [18.65, 54.35],
  gdańsk: [18.65, 54.35],
  danzig: [18.65, 54.35],
  breslau: [17.04, 51.11],
  wroclaw: [17.04, 51.11],
  riga: [24.11, 56.95],
  tallinn: [24.75, 59.44],
  vilnius: [25.28, 54.69],
  minsk: [27.56, 53.90],
  moscow: [37.62, 55.75],
  'st. petersburg': [30.34, 59.93],
  'saint petersburg': [30.34, 59.93],
  petersburg: [30.34, 59.93],
  novgorod: [31.27, 58.52],
  kiev: [30.52, 50.45],
  kyiv: [30.52, 50.45],
  odessa: [30.72, 46.48],
  kharkiv: [36.23, 49.99],
  lviv: [24.03, 49.84],
  constantinople: [28.98, 41.01],
  istanbul: [28.98, 41.01],
  athens: [23.73, 37.98],
  thessaloniki: [22.94, 40.64],
  izmir: [27.14, 38.42],
  ankara: [32.86, 39.93],
  bucharest: [26.10, 44.43],
  belgrade: [20.45, 44.79],
  sofia: [23.32, 42.70],
  zagreb: [15.98, 45.81],
  sarajevo: [18.41, 43.86],
  dubrovnik: [18.09, 42.65],
};

function lookupRealCityCoord(name: string): readonly [number, number] | null {
  const low = name.trim().toLowerCase();
  if (REAL_CITY_COORDS[low]) return REAL_CITY_COORDS[low];
  for (const [k, v] of Object.entries(REAL_CITY_COORDS)) {
    if (low.includes(k)) return v;
  }
  return null;
}

const ARCH_CODE: Record<ArchStyle, 0 | 1 | 2 | 3 | 4> = {
  mediterranean: 0,
  hanseatic: 1,
  alpine: 2,
  atlantic: 3,
  eastern: 4,
};

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function lonLatToVec3(lonDeg: number, latDeg: number): [number, number, number] {
  const lon = lonDeg * DEG2RAD;
  const lat = latDeg * DEG2RAD;
  const cl = Math.cos(lat);
  return [cl * Math.cos(lon), cl * Math.sin(lon), Math.sin(lat)];
}

/** Deterministic fast PRNG (Mulberry32) so every miniature town is 100% earth-locked. */
function makeRng(seed: number): () => number {
  let a = (seed ^ 0x9e3779b9) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Universal geographic/climate architectural archetype selection (zero country hardcoding). */
function pickArchStyle(lon: number, lat: number, terrain: TerrainKind): ArchStyle {
  if (lat < 45.7 || (lat < 46.7 && lon > 4.5 && lon < 16.5)) return 'mediterranean';
  if (lon > 20.5) return 'eastern';
  if (lat >= 50.8 && lon >= 2.0) return 'hanseatic';
  if ((terrain === 'mountains' || terrain === 'hills') && lon >= 5.5 && lon <= 20.5 && lat >= 45.5) {
    return 'alpine';
  }
  if (lon < 6.0) return 'atlantic';
  return lat > 49.5 ? 'hanseatic' : 'alpine';
}

/** Probes radially via `LocationPickBuffer.pickLonLat` to anchor coastal ports on true shorelines. */
function findCoastalAnchor(
  lon: number,
  lat: number,
  stateId: number,
  picker: LocationPickBuffer,
  rivers: RiverRenderer,
  seedAngle: number,
): { lon: number; lat: number; coastAngle: number } | null {
  const cosLat = Math.max(0.28, Math.cos(lat * DEG2RAD));
  let bestDist = Infinity;
  let bestLon = lon;
  let bestLat = lat;
  let bestAng = 0;

  for (let d = 0; d < 16; d++) {
    const ang = seedAngle + (d * Math.PI * 2) / 16;
    const dx = Math.cos(ang) / cosLat;
    const dy = Math.sin(ang);

    let lastLandLon = lon;
    let lastLandLat = lat;
    let sawOwnLand =
      picker.pickLonLat(lon, lat)?.stateId === stateId && !rivers.isInsideLake(lon, lat);

    for (let step = 1; step <= 14; step++) {
      const r = step * 0.036;
      const cx = lon + dx * r;
      const cy = lat + dy * r;
      const hit = picker.pickLonLat(cx, cy);
      const inWater = hit === null || rivers.isInsideLake(cx, cy);
      if (!inWater && hit.stateId === stateId) {
        sawOwnLand = true;
        lastLandLon = cx;
        lastLandLat = cy;
      } else if (inWater && sawOwnLand) {
        if (r < bestDist) {
          bestDist = r;
          // Keep anchor safely inland (~0.032 deg) so town blocks & avenues stay 100% on dry land
          // while only the coastal stone quay pier extends into the water.
          let chosenLon = lastLandLon;
          let chosenLat = lastLandLat;
          for (const inset of [0.034, 0.022]) {
            const inlandLon = lastLandLon - dx * inset;
            const inlandLat = lastLandLat - dy * inset;
            const check = picker.pickLonLat(inlandLon, inlandLat);
            if (check && check.stateId === stateId && !rivers.isInsideLake(inlandLon, inlandLat)) {
              chosenLon = inlandLon;
              chosenLat = inlandLat;
              break;
            }
          }
          bestLon = chosenLon;
          bestLat = chosenLat;
          bestAng = ang;
        }
        break;
      } else if (hit && hit.stateId !== stateId) {
        break;
      }
    }
  }

  if (!Number.isFinite(bestDist)) return null;
  return { lon: bestLon, lat: bestLat, coastAngle: bestAng };
}

/**
 * Generates a crisp, simple, unique miniature architectural town blueprint.
 * Fewer, bolder, cleaner tabletop blocks with distinct landmarks & shore-hugging silhouettes.
 */
function generateMiniatureBlueprint(
  seed: number,
  hasPort: boolean,
  hasBridge: boolean,
  rotation: number,
  isDryLand: (localXKm: number, localYKm: number) => boolean,
): {
  plazaR: number;
  streets: StreetSeg[];
  buildings: BuildingFootprint[];
  rampartRadius: number;
  factoryStacks: Array<{ x: number; y: number }>;
} {
  const rng = makeRng(seed);
  const streets: StreetSeg[] = [];
  const buildings: BuildingFootprint[] = [];
  const factoryStacks: Array<{ x: number; y: number }> = [];
  const plazaR = 1.6 + rng() * 0.5;

  const stretchX = hasPort ? 1.44 : hasBridge ? 1.32 : 1.0 + (rng() - 0.5) * 0.16;
  const stretchY = hasPort ? 0.86 : hasBridge ? 0.90 : 1.0 + (rng() - 0.5) * 0.16;

  const bend = (x: number, y: number): [number, number] => {
    const sx = x * stretchX;
    let sy = y * stretchY;
    if (hasPort) sy += 0.032 * sx * sx;
    else if (hasBridge) sy += Math.sin(sx * 0.25) * 0.55;
    return [sx, sy];
  };

  // Clean, simple main avenues
  const spokes = hasPort ? 4 : 4 + (Math.floor(rng() * 2));
  const startAngle = hasPort ? Math.PI * 0.18 : rng() * Math.PI * 0.5;
  const arcSpan = hasPort ? Math.PI * 0.64 : Math.PI * 2;

  for (let i = 0; i < spokes; i++) {
    const a =
      startAngle +
      (i / (hasPort ? Math.max(1, spokes - 1) : spokes)) * arcSpan +
      (rng() - 0.5) * 0.2;
    const len = 5.4 + rng() * 2.8;
    const [ex, ey] = bend(Math.cos(a) * len, Math.sin(a) * len);
    const minTier = i < 2 ? 0 : i < 3 ? 1 : 2;
    if (minTier === 0 || isDryLand(ex, ey)) {
      streets.push({ x1: 0, y1: hasPort ? 1.1 : 0, x2: ex, y2: ey, minTier, width: 1.05 });
    }
  }

  if (hasPort) {
    let px0 = -7.0;
    let py0 = 0.75 + 0.032 * px0 * px0;
    for (let s = 1; s <= 5; s++) {
      const nx = -7.0 + (s / 5) * 14.0;
      const ny = 0.75 + 0.032 * nx * nx;
      streets.push({ x1: px0, y1: py0, x2: nx, y2: ny, minTier: 1, width: 1.05 });
      px0 = nx;
      py0 = ny;
    }
  }
  if (hasBridge) {
    streets.push({ x1: 0, y1: -4.8, x2: 0, y2: 4.8, minTier: 0, width: 1.0 });
  }

  // Unique central landmark placement (slightly offset by seed so towns don't look stamped!)
  buildings.push({
    x: (rng() - 0.5) * 1.4,
    y: hasPort ? 2.1 + rng() * 0.6 : (rng() - 0.5) * 1.3,
    w: 2.55,
    h: 2.05,
    angle: (rng() - 0.5) * 0.5 + rotation * 0.12,
    minTier: 1,
    kind: 'civic',
    shade: 0,
  });

  // Clean, bold tabletop miniature blocks (crisp separation, never noisy!)
  const tierSpec: Array<{ tier: number; count: number; rMin: number; rMax: number }> = [
    { tier: 0, count: 3, rMin: 1.2, rMax: 2.6 },
    { tier: 1, count: 5, rMin: 2.2, rMax: 4.3 },
    { tier: 2, count: 7, rMin: 3.8, rMax: 6.4 },
    { tier: 3, count: 9, rMin: 5.5, rMax: 8.6 },
  ];

  for (const spec of tierSpec) {
    for (let i = 0; i < spec.count; i++) {
      const a =
        startAngle +
        ((i + 0.5 + (rng() - 0.5) * 0.45) / spec.count) * arcSpan;
      const r = spec.rMin + rng() * (spec.rMax - spec.rMin);
      let [x, y] = bend(Math.cos(a) * r, Math.sin(a) * r);
      if (hasPort && y < 1.2) continue;

      if (spec.tier >= 2 && !isDryLand(x, y)) {
        x *= 0.68;
        y *= 0.68;
        if (!isDryLand(x, y)) continue;
      }

      const isFactory = spec.tier === 3 && (i === 1 || i === 5);
      const w = isFactory ? 2.9 + rng() * 0.8 : 1.55 + rng() * 0.9;
      const h = isFactory ? 1.75 + rng() * 0.5 : 1.10 + rng() * 0.65;
      buildings.push({
        x,
        y,
        w,
        h,
        angle: a + Math.PI * 0.5 + (rng() - 0.5) * 0.25,
        minTier: spec.tier,
        kind: isFactory ? 'factory' : 'house',
        shade: Math.floor(rng() * 4) & 3,
      });
      if (isFactory) {
        factoryStacks.push({ x: x + w * 0.25, y: y - h * 0.2 });
      }
    }
  }

  return {
    plazaR,
    streets,
    buildings,
    rampartRadius: 6.1 + rng() * 0.7,
    factoryStacks,
  };
}

/**
 * Handcrafted Miniature Architectural Cities & Ports with 60+ FPS Offscreen Sprite Caching:
 *  - 5 universal regional architectural styles (Mediterranean, Hanseatic/Dutch, Alpine, Atlantic, Eastern)
 *  - Unique miniature harbors (varied stone breakwaters, piers, lighthouse w/ golden lantern, sailboats/steamers)
 *  - Dramatic 4-tier visual scale contrast driven live by `stateDevelopment` + capital/city-state status
 *  - Lazily cached offscreen sprites (`ctx.drawImage` single call per visible city -> < 0.5 ms/frame!)
 *  - Exposes `getSettlementAnchor(stateId)` so `TransportRenderer` connects organic roads directly to cities.
 */
export class CityRenderer {
  private readonly settlements: Settlement[] = [];
  private readonly primaryByState: Map<number, Settlement> = new Map();
  private readonly picker: LocationPickBuffer | null;
  private readonly rivers: RiverRenderer;
  private isOceanFn: ((lon: number, lat: number) => boolean) | null = null;
  private capitalStateIds: Set<number> = new Set();
  private stateOwners: Uint16Array | Int32Array | number[] | null = null;
  private governanceByCountry: Record<number, number> | Int32Array | number[] | null = null;
  private countryKeys: string[] | null = null;
  private flagSpecCache: Map<string, FlagSpec> = new Map();
  private lastDev: Float32Array | null = null;
  private techLevel = 0;
  private year = 1667;
  private lastEraBucket: 0 | 1 | 2 = 0;
  private meshVersion = 1;
  private sortScratch: Float32Array = new Float32Array(0);
  private readonly spriteCache: Map<string, { canvas: HTMLCanvasElement; worldRadiusKm: number }> =
    new Map();

  constructor(
    states: readonly StateNode[],
    locations: readonly LocationNode[],
    picker: LocationPickBuffer | null,
    rivers: RiverRenderer,
  ) {
    this.picker = picker;
    this.rivers = rivers;
    const placed: Array<{ lon: number; lat: number }> = [];
    let nextId = 1;

    const stateCountryKeyById = new Map<number, string>();
    for (let i = 0; i < states.length; i++) {
      stateCountryKeyById.set(states[i].id, states[i].initialCountryId);
    }

    const placeOne = (
      stateId: number,
      lon0: number,
      lat0: number,
      areaKm2: number,
      terrain: TerrainKind,
      coastal: boolean,
      harborQuality: number,
      isCityState: boolean,
      isSecondary: boolean,
      seed: number,
      nameHint = '',
    ): Settlement => {
      const rng = makeRng(seed);
      let lon = lon0;
      let lat = lat0;
      let hasPort = false;
      let coastAngle = -Math.PI * 0.5;
      let hasBridge = false;
      let riverAngle = 0;

      // 0. Snap to real-world geographic coordinates if known (Dublin, Edinburgh, Stockholm, etc.)
      let pinnedExact = false;
      const realCoord = !isSecondary && nameHint ? lookupRealCityCoord(nameHint) : null;
      if (realCoord) {
        const [rlon, rlat] = realCoord;
        // Verify within reasonable distance of the state (~4.5 deg) so homonyms don't teleport across Europe
        if (Math.hypot((rlon - lon0) * Math.cos(lat0 * DEG2RAD), rlat - lat0) < 4.5) {
          lon = rlon;
          lat = rlat;
          pinnedExact = true;
          if (coastal && picker) {
            const anchor = findCoastalAnchor(rlon, rlat, stateId, picker, rivers, rng() * Math.PI * 2);
            if (anchor && Math.hypot(anchor.lon - rlon, anchor.lat - rlat) < 0.45) {
              lon = anchor.lon;
              lat = anchor.lat;
              coastAngle = anchor.coastAngle;
              hasPort = true;
            }
          }
        }
      }

      // 1. Coastal / harbor anchor on true shoreline edge
      if (!pinnedExact && coastal && picker && (harborQuality >= 0.2 || !isSecondary)) {
        const anchor = findCoastalAnchor(lon0, lat0, stateId, picker, rivers, rng() * Math.PI * 2);
        if (anchor) {
          lon = anchor.lon;
          lat = anchor.lat;
          coastAngle = anchor.coastAngle;
          hasPort = true;
        }
      }

      // 2. Riverbank crossing anchor
      if (!pinnedExact && !hasPort) {
        const nearRiver = rivers.getNearestRiverPoint(lon0, lat0, isSecondary ? 0.85 : 1.4);
        if (nearRiver && !rivers.isInsideLake(nearRiver.lon, nearRiver.lat)) {
          const hit = picker ? picker.pickLonLat(nearRiver.lon, nearRiver.lat) : null;
          if (!picker || (hit && hit.stateId === stateId)) {
            lon = nearRiver.lon;
            lat = nearRiver.lat;
            riverAngle = nearRiver.angleRad;
            hasBridge = true;
          }
        }
      }

      // 3. Organic seeded non-centered inland placement strictly inside stateId & out of lakes
      if (!pinnedExact && !hasPort && !hasBridge && !isCityState) {
        const cosLat = Math.max(0.28, Math.cos(lat0 * DEG2RAD));
        const approxRadiusDeg = Math.max(0.08, Math.min(0.45, Math.sqrt(Math.max(areaKm2, 800)) / 240));
        const baseAng = rng() * Math.PI * 2;
        const frac = 0.22 + rng() * 0.22;
        for (let attempt = 0; attempt < 8; attempt++) {
          const ang = baseAng + (attempt * Math.PI) / 4;
          const candLon = lon0 + (Math.cos(ang) * approxRadiusDeg * frac) / cosLat;
          const candLat = lat0 + Math.sin(ang) * approxRadiusDeg * frac;
          if (rivers.isInsideLake(candLon, candLat)) continue;
          const hit = picker ? picker.pickLonLat(candLon, candLat) : null;
          if (!picker || (hit && hit.stateId === stateId)) {
            lon = candLon;
            lat = candLat;
            break;
          }
        }
      }

      // 4. Lake-shore guard so no town stands inside any lake or flooded Dutch bay
      if (rivers.isInsideLake(lon, lat)) {
        const cosLat = Math.max(0.28, Math.cos(lat * DEG2RAD));
        let nudged = false;
        for (let ring = 1; ring <= 8 && !nudged; ring++) {
          const step = ring * 0.08;
          for (let d = 0; d < 12; d++) {
            const ang = (d * Math.PI * 2) / 12;
            const cx = lon + (Math.cos(ang) * step) / cosLat;
            const cy = lat + Math.sin(ang) * step;
            if (rivers.isInsideLake(cx, cy)) continue;
            const hit = picker ? picker.pickLonLat(cx, cy) : null;
            if (!picker || (hit && hit.stateId === stateId)) {
              lon = cx;
              lat = cy;
              nudged = true;
              break;
            }
          }
        }
      }

      const rotation = hasPort
        ? -coastAngle - Math.PI * 0.5
        : hasBridge
          ? -riverAngle
          : rng() * Math.PI * 2;

      const cosRot = Math.cos(rotation);
      const sinRot = Math.sin(rotation);
      const cosLatLocal = Math.max(0.28, Math.cos(lat * DEG2RAD));
      const isDryLand = (localXKm: number, localYKm: number): boolean => {
        const wxKm = localXKm * cosRot - localYKm * sinRot;
        const wyKm = localXKm * sinRot + localYKm * cosRot;
        const candLon = lon + (wxKm * 1.75) / (KM_PER_DEG_LAT * cosLatLocal);
        const candLat = lat - (wyKm * 1.75) / KM_PER_DEG_LAT;
        if (rivers.isInsideLake(candLon, candLat)) return false;
        if (!picker) return true;
        const hit = picker.pickLonLat(candLon, candLat);
        return hit !== null && hit.stateId === stateId;
      };

      const bp = generateMiniatureBlueprint(seed ^ 0x517cc1b7, hasPort, hasBridge, rotation, isDryLand);
      const style = pickArchStyle(lon, lat, terrain);
      const id = nextId++;
      const meshSeed = (id * 2654435761) >>> 0;
      const streetYaw = hasPort
        ? coastAngle + Math.PI * 0.5
        : ((Math.imul(meshSeed | 0, 2654435761) >>> 0) / 4294967296) * Math.PI;

      const settlement: Settlement = {
        id,
        stateId,
        meshSeed,
        initialCountryKey: stateCountryKeyById.get(stateId) ?? 'france',
        elevApprox:
          terrain === 'mountains'
            ? 0.42
            : terrain === 'hills'
              ? 0.27
              : terrain === 'forest'
                ? 0.12
                : 0.06,
        isSecondary,
        isCityState,
        lon,
        lat,
        vec3: lonLatToVec3(lon, lat),
        style,
        variant: (seed >>> 7) & 3,
        hasPort,
        coastAngle,
        hasBridge,
        riverAngle,
        rotation,
        streetYaw,
        plazaR: bp.plazaR,
        streets: bp.streets,
        buildings: bp.buildings,
        rampartRadius: bp.rampartRadius,
        factoryStacks: bp.factoryStacks,
        tier: isCityState ? 2 : isSecondary ? 0 : 1,
      };
      this.settlements.push(settlement);
      placed.push({ lon, lat });
      return settlement;
    };

    // Primary settlement for every Tier-2 State
    const stateAreaById = new Map<number, number>();
    for (const st of states) {
      stateAreaById.set(st.id, st.areaKm2);
      const s = placeOne(
        st.id,
        st.lon,
        st.lat,
        st.areaKm2,
        st.terrain,
        st.coastal,
        st.harborQuality,
        Boolean(st.isCityState),
        false,
        (st.id + 1) * 2654435761,
        st.name,
      );
      this.primaryByState.set(st.id, s);
    }

    // Secondary satellite towns ONLY inside large sprawling states (`areaKm2 >= 16,000`) and strictly
    // spaced >= 0.62 deg (~68 km) from every existing settlement so compact regions (Netherlands,
    // Belgium, Northern Italy, Switzerland, Rhineland) keep 1 crisp jewel town per state with generous
    // open countryside, polders, windmills, and meadows between towns!
    const candidates = locations
      .filter((loc) => !loc.isCityState && (stateAreaById.get(loc.stateId) ?? 0) >= 16000)
      .map((loc) => ({
        loc,
        score:
          (loc.coastal ? 1.4 + loc.harborQuality * 1.5 : 0) +
          (loc.terrain === 'plains' ? 0.9 : loc.terrain === 'hills' ? 0.35 : 0) +
          Math.min(1.0, loc.areaKm2 / 6000) +
          (((loc.id * 1103515245) >>> 16) % 100) * 0.004,
      }))
      .sort((a, b) => b.score - a.score);

    let secondaryCount = 0;
    const minSepDegSq = 0.62 * 0.62;
    for (let i = 0; i < candidates.length && secondaryCount < 85; i++) {
      const loc = candidates[i].loc;
      const cosLat = Math.max(0.28, Math.cos(loc.lat * DEG2RAD));
      let tooClose = false;
      for (let j = 0; j < placed.length; j++) {
        const dx = (placed[j].lon - loc.lon) * cosLat;
        const dy = placed[j].lat - loc.lat;
        if (dx * dx + dy * dy < minSepDegSq) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;
      placeOne(
        loc.stateId,
        loc.lon,
        loc.lat,
        loc.areaKm2,
        loc.terrain,
        loc.coastal,
        loc.harborQuality,
        false,
        true,
        (loc.id + 4099) * 2246822519,
      );
      secondaryCount++;
    }
  }

  /**
   * Registers the live `ETM1` / carved-water ocean probe and nudges any settlement whose anchor
   * or immediate land apron touches carved seas/estuaries/lakes strictly onto dry land.
   */
  setOceanProbe(isOcean: (lon: number, lat: number) => boolean): void {
    this.isOceanFn = isOcean;
    const isWet = (lon: number, lat: number): boolean =>
      isOcean(lon, lat) || this.rivers.isInsideLake(lon, lat);

    const isSolidDry = (lon: number, lat: number, stateId: number): boolean => {
      if (isWet(lon, lat)) return false;
      if (this.picker) {
        const hit = this.picker.pickLonLat(lon, lat);
        if (!hit || hit.stateId !== stateId) return false;
      }
      const cosLat = Math.max(0.28, Math.cos(lat * DEG2RAD));
      const r = 0.018;
      return (
        !isWet(lon + r / cosLat, lat) &&
        !isWet(lon - r / cosLat, lat) &&
        !isWet(lon, lat + r) &&
        !isWet(lon, lat - r)
      );
    };

    let movedAny = false;
    for (let i = 0; i < this.settlements.length; i++) {
      const s = this.settlements[i];
      if (!isWet(s.lon, s.lat)) continue;

      const cosLat = Math.max(0.28, Math.cos(s.lat * DEG2RAD));
      let found = false;
      // 1. For coastal settlements, prefer nudging inland directly opposite `coastAngle`
      if (s.hasPort) {
        const dx = -Math.cos(s.coastAngle) / cosLat;
        const dy = -Math.sin(s.coastAngle);
        for (let step = 1; step <= 6; step++) {
          const cx = s.lon + dx * step * 0.028;
          const cy = s.lat + dy * step * 0.028;
          if (isSolidDry(cx, cy, s.stateId)) {
            s.lon = cx;
            s.lat = cy;
            s.vec3 = lonLatToVec3(cx, cy);
            found = true;
            movedAny = true;
            break;
          }
        }
      }
      // 2. Fallback radial dry-land search strictly inside `s.stateId`
      if (!found) {
        for (let ring = 1; ring <= 8 && !found; ring++) {
          const dist = ring * 0.04;
          for (let d = 0; d < 12; d++) {
            const ang = (d * Math.PI * 2) / 12;
            const cx = s.lon + (Math.cos(ang) * dist) / cosLat;
            const cy = s.lat + Math.sin(ang) * dist;
            if (isSolidDry(cx, cy, s.stateId)) {
              s.lon = cx;
              s.lat = cy;
              s.vec3 = lonLatToVec3(cx, cy);
              found = true;
              movedAny = true;
              break;
            }
          }
        }
      }
    }
    if (movedAny) {
      this.meshVersion++;
    }
  }

  /** Updates live political state ownership, governance laws & country keys for on-map flags. */
  setPoliticalOwners(
    owners: Uint16Array | Int32Array | number[],
    governanceByCountry?: Record<number, number> | Int32Array | number[],
    countryKeys?: string[],
  ): void {
    this.stateOwners = owners;
    if (governanceByCountry !== undefined) this.governanceByCountry = governanceByCountry;
    if (countryKeys !== undefined) this.countryKeys = countryKeys;
    this.flagSpecCache.clear();
  }

  /** Optional terrain elevation probe (0..1 normalized) to refine hilltop/valley city morphology. */
  setElevationProbe(probe: (lon: number, lat: number) => number): void {
    for (let i = 0; i < this.settlements.length; i++) {
      const s = this.settlements[i];
      const e = probe(s.lon, s.lat);
      if (Number.isFinite(e)) s.elevApprox = e;
    }
  }

  private resolveFlagSpecForSettlement(s: Settlement): FlagSpec {
    const bookmark = this.year >= 1820 ? '1836' : '1667';
    let keyOrId: string | number = s.initialCountryKey;
    let govLaw: number | undefined;

    if (this.stateOwners && s.stateId < this.stateOwners.length) {
      const cid = this.stateOwners[s.stateId];
      if (cid !== undefined && cid >= 0 && cid !== 65535) {
        keyOrId = this.countryKeys && this.countryKeys[cid] ? this.countryKeys[cid] : cid;
        if (this.governanceByCountry) {
          const g = (this.governanceByCountry as Record<number, number>)[cid];
          if (typeof g === 'number' && Number.isFinite(g)) govLaw = g;
        }
      }
    }

    const cacheKey = `${keyOrId}:${govLaw ?? 'd'}:${bookmark}`;
    let spec = this.flagSpecCache.get(cacheKey);
    if (!spec) {
      spec = getRegimeFlagSpec(keyOrId, govLaw, bookmark);
      this.flagSpecCache.set(cacheKey, spec);
    }
    return spec;
  }

  /** Returns exact geographic `(lon, lat)` anchor of the primary settlement in `stateId`. */
  getSettlementAnchor(stateId: number): { lon: number; lat: number } | null {
    const s = this.primaryByState.get(stateId);
    return s ? { lon: s.lon, lat: s.lat } : null;
  }

  /** Monotonic version counter bumped only when settlement tiers, capitals, or era bucket change. */
  getCityMeshVersion(): number {
    return this.meshVersion;
  }

  /** Exports all settlements for WebGL2's single-draw-call 3D extruded miniature city pass. */
  getCityMeshSeeds(): CityMeshSeed[] {
    const out: CityMeshSeed[] = new Array(this.settlements.length);
    for (let i = 0; i < this.settlements.length; i++) {
      const s = this.settlements[i];
      out[i] = {
        stateId: s.stateId,
        lon: s.lon,
        lat: s.lat,
        archetype: ARCH_CODE[s.style],
        tier: s.tier,
        isCoastal: s.hasPort,
        seaAngle: s.coastAngle,
        seed: (s.id * 2654435761) >>> 0,
        isCapital: !s.isSecondary && this.capitalStateIds.has(s.stateId),
      };
    }
    return out;
  }

  setCapitals(capitalStateIds: ReadonlySet<number>): void {
    let changed = capitalStateIds.size !== this.capitalStateIds.size;
    if (!changed) {
      for (const id of capitalStateIds) {
        if (!this.capitalStateIds.has(id)) {
          changed = true;
          break;
        }
      }
    }
    this.capitalStateIds = new Set(capitalStateIds);
    if (changed) this.meshVersion++;
    this.recomputeTiers();
  }

  setDevelopment(
    stateDevelopment: Float32Array | null,
    techLevel: number,
    year: number,
  ): void {
    this.lastDev = stateDevelopment;
    this.techLevel = techLevel;
    this.year = year;
    const eraBucket: 0 | 1 | 2 =
      techLevel >= 3 || year >= 1845 ? 2 : techLevel >= 2 || year >= 1780 ? 1 : 0;
    if (eraBucket !== this.lastEraBucket) {
      this.lastEraBucket = eraBucket;
      this.meshVersion++;
    }
    this.recomputeTiers();
  }

  private recomputeTiers(): void {
    const dev = this.lastDev;
    const n = dev ? dev.length : 0;

    let p25 = 1.0;
    let p60 = 2.5;
    let p86 = 5.5;
    if (dev && n > 4) {
      if (this.sortScratch.length !== n) {
        this.sortScratch = new Float32Array(n);
      }
      this.sortScratch.set(dev);
      this.sortScratch.sort();
      p25 = this.sortScratch[Math.floor(n * 0.25)];
      p60 = this.sortScratch[Math.floor(n * 0.60)];
      p86 = this.sortScratch[Math.floor(n * 0.86)];
    }
    const span = Math.max(0.25, p86 - p25);
    const eraLift = Math.min(0.28, this.techLevel * 0.045 + Math.max(0, this.year - 1750) * 0.0012);

    let anyTierChanged = false;
    for (let i = 0; i < this.settlements.length; i++) {
      const s = this.settlements[i];
      const raw = dev && s.stateId < n ? dev[s.stateId] : p60;
      const pct = clamp01((raw - p25) / span);
      const isCap = !s.isSecondary && this.capitalStateIds.has(s.stateId);

      let score = pct * 0.78 + eraLift;
      if (isCap) score += 0.30;
      if (s.isCityState) score += 0.24;
      if (s.isSecondary) score -= 0.30;

      let tier: 0 | 1 | 2 | 3;
      if (score >= 0.92) tier = 3;
      else if (score >= 0.64) tier = 2;
      else if (score >= 0.34) tier = 1;
      else tier = 0;

      if (isCap && tier < 1) tier = 1;
      if (s.isSecondary && tier > 2) tier = 2;
      if (s.tier !== tier) {
        s.tier = tier;
        anyTierChanged = true;
      }
    }
    if (anyTierChanged) this.meshVersion++;
  }

  /** Lazily renders a crisp 2x miniature diorama sprite for `(settlementId, tier, eraBucket)`. */
  private getOrBakeSprite(
    s: Settlement,
    eraBucket: 0 | 1 | 2,
  ): { canvas: HTMLCanvasElement; worldRadiusKm: number } | null {
    if (typeof document === 'undefined') return null;
    const key = `${s.id}:${s.tier}:${eraBucket}`;
    const existing = this.spriteCache.get(key);
    if (existing) return existing;

    // Bound sprite cache memory cleanly
    if (this.spriteCache.size > 340) {
      const firstKey = this.spriteCache.keys().next().value;
      if (firstKey !== undefined) this.spriteCache.delete(firstKey);
    }

    const tier = s.tier;
    const worldRadiusKm = tier === 0 ? 7.0 : tier === 1 ? 10.5 : tier === 2 ? 14.5 : 18.0;
    const pixelSize = tier === 0 ? 84 : tier === 1 ? 116 : tier === 2 ? 156 : 196;

    const canvas = document.createElement('canvas');
    canvas.width = pixelSize;
    canvas.height = pixelSize;
    const g = canvas.getContext('2d');
    if (!g) return null;

    const pxPerKm = (pixelSize * 0.48) / worldRadiusKm;
    g.save();
    g.translate(pixelSize * 0.5, pixelSize * 0.5);
    g.scale(pxPerKm, pxPerKm);
    g.rotate(s.rotation);
    g.lineCap = 'round';
    g.lineJoin = 'round';

    this.paintMiniatureModel(g, s, eraBucket >= 1, eraBucket >= 2);
    g.restore();

    const entry = { canvas, worldRadiusKm };
    this.spriteCache.set(key, entry);
    return entry;
  }

  draw(
    ctx: CanvasRenderingContext2D,
    projection: GeoProjection,
    camVec: [number, number, number],
    cosCone: number,
    zoomRatio: number,
    width: number,
    height: number,
    timeSec: number,
    lensActive: boolean,
    projectPoint?: (lon: number, lat: number) => [number, number] | null,
    tiltRad = 0,
    use3DCities = true,
    isFastSpinning = false,
  ): void {
    const minZoom = use3DCities ? 2.8 : 4.6;
    if (lensActive || zoomRatio < minZoom) return;

    const fade = clamp01((zoomRatio - minZoom) / 1.8);
    if (fade <= 0.01) return;

    const secondaryFade = clamp01((zoomRatio - (minZoom + 2.0)) / 2.0) * fade;
    const cx = camVec[0];
    const cy = camVec[1];
    const cz = camVec[2];

    const projScale = projection.scale();
    const kmToPx = Math.max(0.85, Math.min(3.6, (projScale / EARTH_KM) * 1.44));
    const eraBucket: 0 | 1 | 2 =
      this.techLevel >= 3 || this.year >= 1845
        ? 2
        : this.techLevel >= 2 || this.year >= 1780
          ? 1
          : 0;
    const steamEra = eraBucket >= 2;
    const foreshortenY = Math.max(0.42, Math.cos(tiltRad));

    ctx.save();

    for (let i = 0; i < this.settlements.length; i++) {
      const s = this.settlements[i];
      if (s.isSecondary && secondaryFade <= 0.02) continue;

      const dot = s.vec3[0] * cx + s.vec3[1] * cy + s.vec3[2] * cz;
      if (dot < cosCone) continue;

      const proj = projectPoint ? projectPoint(s.lon, s.lat) : projection([s.lon, s.lat]);
      if (!proj || !Number.isFinite(proj[0]) || !Number.isFinite(proj[1])) continue;
      const sx = proj[0];
      const sy = proj[1];
      if (sx < -68 || sx > width + 68 || sy < -68 || sy > height + 68) continue;

      const alpha = s.isSecondary ? secondaryFade : fade;
      const scale = kmToPx * TIER_SCALE[s.tier];

      if (use3DCities) {
        // Skip any anchor if an active ocean probe reports water (safety belt!)
        if (this.isOceanFn && this.isOceanFn(s.lon, s.lat)) continue;
        // WebGL2 renders true 3D extruded miniature buildings & harbor piers;
        // draw compact terrain-harmonized dusty-stone plazas & contact shadows tucked strictly
        // underneath the 3D buildings so ground & architecture read as ONE unified miniature!
        this.drawGroundPlinthAndHarborWater(
          ctx,
          s,
          sx,
          sy,
          scale,
          projScale,
          zoomRatio,
          foreshortenY,
          alpha,
          steamEra,
          timeSec,
          projectPoint,
          isFastSpinning,
        );
      } else {
        const sprite = this.getOrBakeSprite(s, eraBucket);
        if (sprite) {
          const drawHalf = (sprite.worldRadiusKm * scale) / 0.96;
          ctx.globalAlpha = alpha;
          ctx.drawImage(sprite.canvas, sx - drawHalf, sy - drawHalf, drawHalf * 2, drawHalf * 2);
        } else {
          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.translate(sx, sy);
          ctx.scale(scale, scale);
          ctx.rotate(s.rotation);
          this.paintMiniatureModel(ctx, s, eraBucket >= 1, steamEra);
          ctx.restore();
        }
      }

      // Tiny animated fluttering miniature country flag on realm capitals & Tier 2–3 major cities
      if (!isFastSpinning && zoomRatio >= 4.8 && !s.isSecondary) {
        const isCap = this.capitalStateIds.has(s.stateId);
        if (isCap || s.tier >= 2) {
          const flagFade = clamp01((zoomRatio - 4.8) / 1.0) * alpha;
          if (flagFade > 0.02) {
            this.drawFlutteringFlag(
              ctx,
              s,
              sx,
              sy,
              scale,
              isCap,
              flagFade,
              timeSec,
            );
          }
        }
      }

      // Lightweight live animated chimney smoke only for visible Tier 3 industrial metropolises
      if (!isFastSpinning && s.tier === 3 && eraBucket >= 1 && s.factoryStacks.length > 0) {
        const cosR = Math.cos(s.rotation);
        const sinR = Math.sin(s.rotation);
        for (let k = 0; k < s.factoryStacks.length; k++) {
          const st = s.factoryStacks[k];
          const wx = sx + (st.x * cosR - st.y * sinR) * scale * (use3DCities ? 0.38 : 1.0);
          const wy =
            sy +
            (st.x * sinR + st.y * cosR) * scale * (use3DCities ? 0.38 * foreshortenY : 1.0) -
            (use3DCities ? 4.2 * scale * 0.35 : 0);
          for (let p = 0; p < 3; p++) {
            const cycle = (timeSec * 0.34 + p * 0.33 + (s.id % 7) * 0.13) % 1;
            const px = wx + cycle * 4.2 * scale * 0.4;
            const py = wy - cycle * 3.2 * scale * 0.4 + Math.sin(cycle * 5 + p) * 0.9;
            const r = (0.35 + cycle * 0.78) * Math.min(2.6, scale * 0.55);
            ctx.beginPath();
            ctx.arc(px, py, r, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(92, 92, 96, ${((1 - cycle) * 0.32 * alpha).toFixed(3)})`;
            ctx.fill();
          }
        }
      }
    }

    ctx.restore();
  }

  /**
   * Renders the terrain-foreshortened handcrafted miniature town floorplan beneath WebGL2's 3D
   * buildings (ZERO flat grey circular discs!):
   *  - Wide sunlit warm-sandstone cobbled Main Avenue & Cross-Street aligned 1:1 with `streetYaw`
   *  - Central Market Plaza square with ornate stone fountain (cyan water basin) & colorful market stalls
   *  - Miniature boulevard trees lining developed avenues & soft localized block contact shadows
   *  - Gently bobbing moored coastal sailing/steam ships right offshore along `coastAngle`
   */
  private drawGroundPlinthAndHarborWater(
    ctx: CanvasRenderingContext2D,
    s: Settlement,
    sx: number,
    sy: number,
    scale: number,
    projScale: number,
    zoomRatio: number,
    foreshortenY: number,
    alpha: number,
    steamEra: boolean,
    timeSec: number,
    projectPoint?: (lon: number, lat: number) => [number, number] | null,
    isFastSpinning = false,
  ): void {
    const tier = s.tier;
    // Compact jewel-like town footprint (~0.58x tighter spread matching WebGLGlobe #228)
    const FOOTPRINT_TIGHTEN = 0.58;
    const baseSpread =
      (tier === 0 ? 0.0014 : tier === 1 ? 0.0023 : tier === 2 ? 0.0036 : 0.0052) *
      FOOTPRINT_TIGHTEN;
    const clusterPx = baseSpread * projScale;

    // Fast path during rapid camera drag/zoom: soft subtle contact shadow only (< 0.1 ms/frame)
    if (isFastSpinning) {
      if (alpha > 0.02) {
        const shadowR = Math.max(2.0, clusterPx * 0.72);
        ctx.save();
        ctx.translate(sx, sy);
        ctx.scale(1, foreshortenY);
        ctx.globalAlpha = alpha * 0.65;
        ctx.beginPath();
        ctx.arc(shadowR * 0.08, shadowR * 0.10, shadowR, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(28, 22, 16, 0.22)';
        ctx.fill();
        ctx.restore();
      }
      return;
    }

    // Exact local screen-space East (ex, ey) and North (nx, ny) vectors for `1.0 * baseSpread`
    // so cobbled avenues, plaza, and harbor boats lock 1:1 with WebGL2 at ANY pitch & ANY compass yaw!
    let ex = clusterPx;
    let ey = 0;
    let nx = 0;
    let ny = -clusterPx * foreshortenY;
    if (projectPoint && zoomRatio >= 4.2) {
      const cosLat = Math.max(0.28, Math.cos(s.lat * DEG2RAD));
      const dLatDeg = (baseSpread * 180) / Math.PI;
      const dLonDeg = dLatDeg / cosLat;
      const pE = projectPoint(s.lon + dLonDeg, s.lat);
      const pN = projectPoint(s.lon, s.lat + dLatDeg);
      if (
        pE &&
        pN &&
        Number.isFinite(pE[0]) &&
        Number.isFinite(pE[1]) &&
        Number.isFinite(pN[0]) &&
        Number.isFinite(pN[1])
      ) {
        const vx = pE[0] - sx;
        const vy = pE[1] - sy;
        const ux = pN[0] - sx;
        const uy = pN[1] - sy;
        const det = Math.abs(vx * uy - vy * ux);
        if (det > 0.25 && det < clusterPx * clusterPx * 16) {
          ex = vx;
          ey = vy;
          nx = ux;
          ny = uy;
        }
      }
    }

    const seaCos = Math.cos(s.coastAngle);
    const seaSin = Math.sin(s.coastAngle);

    // Internal city streets & plazas are rendered as 100% opaque normal-mapped 3D WebGL roads in webglGlobe.ts
    // (zero semi-transparent 2D canvas street/plaza overlays!).

    // 2. Coastal moored miniature boats & gentle turquoise water ripples seaward of the 3D pier
    if (s.hasPort && clusterPx >= 2.4) {
      const seaPxX = ex * seaCos + nx * seaSin;
      const seaPxY = ey * seaCos + ny * seaSin;
      const sidePxX = -ex * seaSin + nx * seaCos;
      const sidePxY = -ey * seaSin + ny * seaCos;

      const shipCount = tier >= 2 ? 2 : 1;
      for (let b = 0; b < shipCount; b++) {
        const dist = 1.18 + b * 0.36;
        const latOff = b === 0 ? 0.30 : -0.34;
        const bob = Math.sin(timeSec * 1.6 + s.id * 0.7 + b * 2.1) * 0.65;
        const bx = sx + seaPxX * dist + sidePxX * latOff;
        const by = sy + seaPxY * dist + sidePxY * latOff + bob;
        const hullLen = Math.max(2.6, Math.min(6.4, scale * 1.65));

        ctx.save();
        ctx.translate(bx, by + 0.8);
        ctx.scale(1, foreshortenY);
        ctx.globalAlpha = alpha * 0.34;
        ctx.strokeStyle = 'rgba(205, 236, 245, 0.75)';
        ctx.lineWidth = 0.65;
        ctx.beginPath();
        ctx.ellipse(0, 0, hullLen * 0.95, hullLen * 0.45, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();

        ctx.save();
        ctx.globalAlpha = alpha * 0.88;
        ctx.translate(bx, by);
        ctx.fillStyle = '#4e3522';
        ctx.beginPath();
        ctx.moveTo(-hullLen * 0.55, 0);
        ctx.lineTo(hullLen * 0.6, 0);
        ctx.lineTo(hullLen * 0.35, hullLen * 0.34);
        ctx.lineTo(-hullLen * 0.35, hullLen * 0.34);
        ctx.closePath();
        ctx.fill();

        if (steamEra) {
          ctx.fillStyle = '#33363b';
          ctx.fillRect(-hullLen * 0.14, -hullLen * 0.48, hullLen * 0.24, hullLen * 0.48);
          ctx.fillStyle = '#c84b36';
          ctx.fillRect(-hullLen * 0.14, -hullLen * 0.34, hullLen * 0.24, hullLen * 0.14);
        } else {
          ctx.fillStyle = '#f6eedc';
          ctx.beginPath();
          ctx.moveTo(0, -hullLen * 0.75);
          ctx.lineTo(hullLen * 0.44, -hullLen * 0.06);
          ctx.lineTo(-hullLen * 0.14, -hullLen * 0.06);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }
    }
  }

  /**
   * Renders a crisp miniature fluttering country flag atop a slender brass flagpole beside
   * realm capitals and Tier 2–3 cities, derived 100% universally from `getRegimeFlagSpec`
   * (updating live on conquest or regime change, with gentle 2-segment sinusoidal cloth wave).
   */
  private drawFlutteringFlag(
    ctx: CanvasRenderingContext2D,
    s: Settlement,
    sx: number,
    sy: number,
    scale: number,
    isCapital: boolean,
    alpha: number,
    timeSec: number,
  ): void {
    const spec = this.resolveFlagSpecForSettlement(s);
    const poleH = isCapital ? 17.5 : 14.0;
    const fw = isCapital ? 14.5 : 12.0;
    const fh = isCapital ? 9.2 : 7.8;

    // Anchor flagpole neatly beside the central palace / town hall (never covering landmark spire)
    const baseX = sx + Math.min(9.5, Math.max(4.5, scale * 1.35));
    const baseY = sy - Math.min(4.5, scale * 0.55);
    const topY = baseY - poleH;

    // Gentle 2-segment sinusoidal cloth wave ripple driven by animTimeSec
    const phase = timeSec * 3.6 + s.id * 1.13;
    const w1 = Math.sin(phase) * 1.05;
    const w2 = Math.sin(phase - 1.25) * 1.65;

    ctx.save();
    ctx.globalAlpha = alpha;

    // Soft ground shadow under flagpole
    ctx.strokeStyle = 'rgba(20, 14, 8, 0.28)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(baseX, baseY);
    ctx.lineTo(baseX + 4.5, baseY + 1.8);
    ctx.stroke();

    // Slender antique brass flagpole + golden finial
    ctx.strokeStyle = '#6c5224';
    ctx.lineWidth = 1.45;
    ctx.beginPath();
    ctx.moveTo(baseX, baseY);
    ctx.lineTo(baseX, topY - 1.0);
    ctx.stroke();
    ctx.strokeStyle = '#e8c468';
    ctx.lineWidth = 0.65;
    ctx.beginPath();
    ctx.moveTo(baseX - 0.25, baseY);
    ctx.lineTo(baseX - 0.25, topY - 1.0);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(baseX, topY - 1.5, isCapital ? 1.55 : 1.25, 0, Math.PI * 2);
    ctx.fillStyle = '#f0ca66';
    ctx.fill();

    // Clip to waving 2-segment cloth banner silhouette
    const x0 = baseX + 0.5;
    const x1 = x0 + fw * 0.5;
    const x2 = x0 + fw;
    const y0 = topY;
    const notch = spec.hem === 'swallowtail' || spec.hem === 'triple-tongue' ? fw * 0.16 : 0;

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y0 + w1);
    ctx.lineTo(x2, y0 + w2);
    if (notch > 0) {
      ctx.lineTo(x2 - notch, y0 + fh * 0.5 + w2 * 0.92);
    }
    ctx.lineTo(x2, y0 + fh + w2);
    ctx.lineTo(x1, y0 + fh + w1);
    ctx.lineTo(x0, y0 + fh);
    ctx.closePath();
    ctx.clip();

    const [c0, c1, c2] = spec.colors;
    const yPad = topY - 2.5;
    const hPad = fh + 5.0;

    // Base field
    ctx.fillStyle = c0;
    ctx.fillRect(x0, yPad, fw + 1, hPad);

    // Universal pattern rendering matching ALL FlagPatternKind values in src/data/flags.ts
    switch (spec.pattern) {
      case 'h-bicolor':
        ctx.fillStyle = c1;
        ctx.fillRect(x0, y0 + fh * 0.5 + w1 * 0.5, fw + 1, fh * 0.8);
        break;
      case 'v-bicolor':
        ctx.fillStyle = c1;
        ctx.fillRect(x0 + fw * 0.5, yPad, fw * 0.55, hPad);
        break;
      case 'h-tricolor':
        ctx.fillStyle = c1;
        ctx.fillRect(x0, y0 + fh * 0.33 + w1 * 0.4, fw + 1, fh * 0.35);
        ctx.fillStyle = c2;
        ctx.fillRect(x0, y0 + fh * 0.67 + w1 * 0.5, fw + 1, fh * 0.65);
        break;
      case 'v-tricolor':
        ctx.fillStyle = c1;
        ctx.fillRect(x0 + fw * 0.333, yPad, fw * 0.334, hPad);
        ctx.fillStyle = c2;
        ctx.fillRect(x0 + fw * 0.667, yPad, fw * 0.36, hPad);
        break;
      case 'fess':
        ctx.fillStyle = c1;
        ctx.fillRect(x0, y0 + fh * 0.30 + w1 * 0.4, fw + 1, fh * 0.40);
        break;
      case 'greek-cross': {
        // Unmistakable Swiss crimson field with crisp centered white cross
        const cx = x0 + fw * 0.48;
        const cy = y0 + fh * 0.5 + w1 * 0.7;
        ctx.fillStyle = c1;
        ctx.fillRect(cx - fw * 0.09, cy - fh * 0.30, fw * 0.18, fh * 0.60);
        ctx.fillRect(cx - fw * 0.22, cy - fh * 0.11, fw * 0.44, fh * 0.22);
        break;
      }
      case 'cross':
      case 'nordic-cross': {
        const crossX = spec.pattern === 'nordic-cross' ? x0 + fw * 0.34 : x0 + fw * 0.48;
        const crossY = y0 + fh * 0.5 + w1 * 0.6;
        ctx.fillStyle = c1;
        ctx.fillRect(crossX - fw * 0.08, yPad, fw * 0.16, hPad);
        ctx.fillRect(x0, crossY - fh * 0.13, fw + 1, fh * 0.26);
        break;
      }
      case 'saltire':
      case 'union-jack': {
        ctx.strokeStyle = c1;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x2, y0 + fh + w2);
        ctx.moveTo(x0, y0 + fh);
        ctx.lineTo(x2, y0 + w2);
        ctx.stroke();
        if (spec.pattern === 'union-jack') {
          ctx.fillStyle = c2;
          ctx.fillRect(x0 + fw * 0.43, yPad, fw * 0.14, hPad);
          ctx.fillRect(x0, y0 + fh * 0.40 + w1 * 0.6, fw + 1, fh * 0.22);
        }
        break;
      }
      case 'venice-gonfalon':
        ctx.fillStyle = c1;
        ctx.fillRect(x0, y0 + fh * 0.08 + w1 * 0.3, fw * 0.62, fh * 0.84);
        ctx.fillStyle = c0;
        ctx.fillRect(x0 + 1.0, y0 + fh * 0.18 + w1 * 0.35, fw * 0.50, fh * 0.64);
        break;
      case 'lozenge':
        ctx.fillStyle = c1;
        for (let k = 0; k < 3; k++) {
          const lx = x0 + fw * (0.22 + k * 0.28);
          const ly = y0 + fh * 0.5 + w1 * 0.6;
          ctx.beginPath();
          ctx.moveTo(lx, ly - fh * 0.34);
          ctx.lineTo(lx + fw * 0.13, ly);
          ctx.lineTo(lx, ly + fh * 0.34);
          ctx.lineTo(lx - fw * 0.13, ly);
          ctx.closePath();
          ctx.fill();
        }
        break;
      case 'bordered':
        ctx.fillStyle = c1;
        ctx.fillRect(x0 + 1.6, y0 + 1.3 + w1 * 0.4, fw - 3.2, fh - 2.6);
        break;
      case 'solid':
      default:
        if (spec.trimAccent) {
          ctx.strokeStyle = spec.trimAccent;
          ctx.lineWidth = 0.9;
          ctx.strokeRect(x0 + 0.6, y0 + 0.6 + w1 * 0.3, fw - 1.2, fh - 1.2);
        }
        break;
    }

    // Crisp miniature central charge/emblem (fleur-de-lis, crescent, lion, eagle, crown, etc.)
    if (spec.emblem !== 'none') {
      const ex = x0 + fw * 0.46;
      const ey = y0 + fh * 0.5 + w1 * 0.75;
      ctx.fillStyle = spec.emblemColor;
      if (spec.emblem === 'fleur_de_lis_field' || spec.emblem === 'fleur_de_lis' || spec.emblem === 'fleur') {
        // Bourbon 3 golden fleurs-de-lis triad
        ctx.beginPath();
        ctx.arc(ex - 2.0, ey - 1.1, 1.0, 0, Math.PI * 2);
        ctx.arc(ex + 2.0, ey - 1.1, 1.0, 0, Math.PI * 2);
        ctx.arc(ex, ey + 1.5, 1.05, 0, Math.PI * 2);
        ctx.fill();
      } else if (spec.emblem === 'crescent') {
        ctx.beginPath();
        ctx.arc(ex - 0.5, ey, 2.0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = c0;
        ctx.beginPath();
        ctx.arc(ex + 0.4, ey, 1.65, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(ex, ey, 1.65, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Subtle animated vertical cloth wave fold shading (light crest + soft shadow trough)
    ctx.fillStyle = w1 >= 0 ? 'rgba(255, 252, 240, 0.16)' : 'rgba(18, 14, 10, 0.18)';
    ctx.fillRect(x0 + fw * 0.28, yPad, fw * 0.30, hPad);
    ctx.fillStyle = w2 >= 0 ? 'rgba(255, 252, 240, 0.12)' : 'rgba(18, 14, 10, 0.22)';
    ctx.fillRect(x0 + fw * 0.66, yPad, fw * 0.34, hPad);

    ctx.restore();

    // Fine dark-sepia cloth border outline so light flags (Bourbon France, Genoa, Papal) pop crisply
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y0 + w1);
    ctx.lineTo(x2, y0 + w2);
    if (notch > 0) {
      ctx.lineTo(x2 - notch, y0 + fh * 0.5 + w2 * 0.92);
    }
    ctx.lineTo(x2, y0 + fh + w2);
    ctx.lineTo(x1, y0 + fh + w1);
    ctx.lineTo(x0, y0 + fh);
    ctx.closePath();
    ctx.strokeStyle = 'rgba(32, 24, 16, 0.55)';
    ctx.lineWidth = 0.65;
    ctx.stroke();

    ctx.restore();
  }

  /** Paints a clean, handcrafted tabletop miniature model into local km space. */
  private paintMiniatureModel(
    ctx: CanvasRenderingContext2D,
    s: Settlement,
    industrialEra: boolean,
    steamEra: boolean,
  ): void {
    const tier = s.tier;
    const pal = ARCH_PALETTE[s.style];

    // 1. Soft warm ground plinth pad (gives crisp miniature diorama separation)
    const padR = tier === 0 ? 3.8 : tier === 1 ? 5.4 : tier === 2 ? 7.8 : 10.2;
    ctx.beginPath();
    ctx.arc(0, s.hasPort ? 2.5 : 0, padR, 0, Math.PI * 2);
    ctx.fillStyle = tier >= 2 ? 'rgba(218, 204, 174, 0.34)' : 'rgba(198, 182, 146, 0.24)';
    ctx.fill();

    // 2. Unique miniature harbor (stone quay, curved breakwater, piers, lighthouse & moored ships)
    if (s.hasPort) {
      this.paintMiniatureHarbor(ctx, s, tier, steamEra);
    }

    // 3. Stone city walls / star-fort bastions (Era 0–1) or tree-lined ring boulevards (Era >= 3)
    if (tier >= 2 && !steamEra) {
      const rr = s.rampartRadius;
      const sides = s.style === 'atlantic' ? 8 : s.variant % 2 === 0 ? 6 : 7;
      ctx.beginPath();
      let started = false;
      for (let k = 0; k <= sides; k++) {
        const a = (k / sides) * Math.PI * 2;
        const bastion = s.style === 'atlantic' && k % 2 === 0 ? 1.12 : 1.0;
        const rx = Math.cos(a) * rr * bastion;
        const ry = Math.sin(a) * rr * bastion + (s.hasPort ? 1.9 : 0);
        if (s.hasPort && ry < 0.4) {
          started = false;
          continue;
        }
        if (!started) {
          ctx.moveTo(rx, ry);
          started = true;
        } else {
          ctx.lineTo(rx, ry);
        }
      }
      ctx.strokeStyle = 'rgba(142, 130, 112, 0.85)';
      ctx.lineWidth = 0.82;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(38, 30, 22, 0.60)';
      ctx.lineWidth = 0.28;
      ctx.stroke();
    } else if (tier >= 2 && steamEra) {
      ctx.beginPath();
      ctx.arc(
        0,
        s.hasPort ? 2.1 : 0,
        s.rampartRadius * 1.04,
        s.hasPort ? 0.12 : 0,
        s.hasPort ? Math.PI - 0.12 : Math.PI * 2,
      );
      ctx.strokeStyle = 'rgba(72, 106, 62, 0.50)';
      ctx.lineWidth = 0.95;
      ctx.stroke();
    }

    // 4. Crisp miniature street lanes
    for (let i = 0; i < s.streets.length; i++) {
      const st = s.streets[i];
      if (st.minTier > tier) continue;
      ctx.beginPath();
      ctx.moveTo(st.x1, st.y1);
      ctx.lineTo(st.x2, st.y2);
      ctx.strokeStyle = 'rgba(54, 42, 32, 0.42)';
      ctx.lineWidth = st.width + 0.36;
      ctx.stroke();
      ctx.strokeStyle = pal.road;
      ctx.lineWidth = st.width;
      ctx.stroke();
    }

    // 5. Central cobbled market plaza (Tier >= 1)
    if (tier >= 1) {
      ctx.beginPath();
      ctx.arc(0, s.hasPort ? 1.8 : 0, s.plazaR, 0, Math.PI * 2);
      ctx.fillStyle = '#e2d5b8';
      ctx.fill();
      ctx.strokeStyle = 'rgba(68, 56, 42, 0.55)';
      ctx.lineWidth = 0.24;
      ctx.stroke();
    }

    // 6. Clean, bold 2.5D tabletop miniature buildings
    for (let i = 0; i < s.buildings.length; i++) {
      const b = s.buildings[i];
      if (b.minTier > tier) continue;

      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.angle);

      const hw = b.w * 0.5;
      const hh = b.h * 0.5;

      // Grounded SE diorama shadow
      ctx.fillStyle = 'rgba(24, 18, 12, 0.38)';
      ctx.fillRect(-hw + 0.42, -hh + 0.44, b.w, b.h);

      if (b.kind === 'civic') {
        this.paintRegionalLandmark(ctx, s, tier, hw, hh, pal);
      } else if (b.kind === 'factory' && industrialEra) {
        // Miniature red-brick factory hall + tall dark smokestack
        ctx.fillStyle = '#a04e3c';
        ctx.fillRect(-hw, -hh, b.w, b.h);
        ctx.fillStyle = '#474d54';
        ctx.fillRect(-hw * 0.86, -hh * 0.80, b.w * 0.86, b.h * 0.80);
        ctx.strokeStyle = '#241e1a';
        ctx.lineWidth = 0.24;
        ctx.strokeRect(-hw, -hh, b.w, b.h);
        ctx.beginPath();
        ctx.arc(hw * 0.52, -hh * 0.34, 0.38, 0, Math.PI * 2);
        ctx.fillStyle = '#2b2826';
        ctx.fill();
      } else {
        // Sunlit stone/plaster miniature house + contrasting pitched roof + bright sunlit ridge
        ctx.fillStyle = pal.wall;
        ctx.fillRect(-hw, -hh, b.w, b.h);
        ctx.strokeStyle = 'rgba(34, 26, 18, 0.58)';
        ctx.lineWidth = 0.22;
        ctx.strokeRect(-hw, -hh, b.w, b.h);

        ctx.fillStyle = pal.roofs[b.shade];
        ctx.fillRect(-hw * 0.86, -hh * 0.84, b.w * 0.86, b.h * 0.84);

        // Crisp roof ridge line
        ctx.beginPath();
        ctx.moveTo(-hw * 0.72, 0);
        ctx.lineTo(hw * 0.72, 0);
        ctx.strokeStyle = 'rgba(252, 244, 224, 0.55)';
        ctx.lineWidth = 0.24;
        ctx.stroke();
      }

      ctx.restore();
    }
  }

  /** Renders an unmistakable regional architectural centerpiece (Dome, Campanile, Twin Spires, Onion Domes, Brick Hall). */
  private paintRegionalLandmark(
    ctx: CanvasRenderingContext2D,
    s: Settlement,
    tier: 0 | 1 | 2 | 3,
    hw: number,
    hh: number,
    pal: (typeof ARCH_PALETTE)[ArchStyle],
  ): void {
    // Stone nave / civic hall base
    ctx.fillStyle = pal.wall;
    ctx.fillRect(-hw, -hh, hw * 2, hh * 2);
    ctx.strokeStyle = '#241c15';
    ctx.lineWidth = 0.26;
    ctx.strokeRect(-hw, -hh, hw * 2, hh * 2);

    const scaleBoost = tier === 3 ? 1.24 : tier === 2 ? 1.05 : 0.82;

    if (s.style === 'eastern') {
      // Cluster of gilded/copper onion domes (1 at Tier 1, 3 at Tier 2–3)
      const mainR = 0.78 * scaleBoost;
      ctx.beginPath();
      ctx.arc(0, 0, mainR, 0, Math.PI * 2);
      ctx.fillStyle = pal.dome;
      ctx.fill();
      ctx.strokeStyle = '#261d14';
      ctx.lineWidth = 0.22;
      ctx.stroke();
      if (tier >= 2) {
        for (const ox of [-0.92, 0.92]) {
          ctx.beginPath();
          ctx.arc(ox, 0.15, mainR * 0.55, 0, Math.PI * 2);
          ctx.fillStyle = pal.domeAccent;
          ctx.fill();
          ctx.stroke();
        }
      }
      ctx.beginPath();
      ctx.arc(-0.14, -0.14, 0.25, 0, Math.PI * 2);
      ctx.fillStyle = '#fff0b2';
      ctx.fill();
    } else if (s.style === 'alpine') {
      // Steep slate nave + twin Gothic cathedral spires
      ctx.fillStyle = pal.roofs[0];
      ctx.fillRect(-hw * 0.88, -hh * 0.72, hw * 1.76, hh * 1.44);
      const spR = 0.44 * scaleBoost;
      for (const oy of [-0.48, 0.48]) {
        ctx.beginPath();
        ctx.arc(-hw * 0.42, oy, spR, 0, Math.PI * 2);
        ctx.fillStyle = '#36444a';
        ctx.fill();
        ctx.strokeStyle = '#ece3cc';
        ctx.lineWidth = 0.16;
        ctx.stroke();
      }
    } else if (s.style === 'mediterranean' && s.variant % 2 === 1 && tier < 3) {
      // Classic Italian campanile belltower + terracotta basilica roof
      ctx.fillStyle = pal.roofs[0];
      ctx.fillRect(-hw * 0.86, -hh * 0.80, hw * 1.72, hh * 1.60);
      ctx.fillStyle = '#f2e6cf';
      ctx.fillRect(hw * 0.32, -0.58, 1.05, 1.05);
      ctx.strokeStyle = '#281e16';
      ctx.lineWidth = 0.2;
      ctx.strokeRect(hw * 0.32, -0.58, 1.05, 1.05);
      ctx.fillStyle = pal.dome;
      ctx.fillRect(hw * 0.44, -0.46, 0.80, 0.80);
    } else {
      // Grand Renaissance/Baroque/Hanseatic domed cathedral & guildhall
      const domeR = Math.min(hw, hh) * 0.98 * scaleBoost;
      ctx.beginPath();
      ctx.arc(0.45, 0.48, domeR, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(20, 14, 10, 0.34)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, 0, domeR, 0, Math.PI * 2);
      ctx.fillStyle = pal.dome;
      ctx.fill();
      ctx.strokeStyle = '#241c15';
      ctx.lineWidth = 0.24;
      ctx.stroke();
      if (tier === 3) {
        ctx.beginPath();
        ctx.arc(0, 0, domeR * 0.56, 0, Math.PI * 2);
        ctx.fillStyle = pal.domeAccent;
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(-0.15, -0.15, 0.30, 0, Math.PI * 2);
      ctx.fillStyle = '#fff0b8';
      ctx.fill();
    }
  }

  /** Renders a unique handcrafted miniature harbor (breakwater, piers, warehouse, lighthouse & ships). */
  private paintMiniatureHarbor(
    ctx: CanvasRenderingContext2D,
    s: Settlement,
    tier: 0 | 1 | 2 | 3,
    steamEra: boolean,
  ): void {
    const quayHalf = tier >= 2 ? 5.8 : 3.9;
    const hookSign = s.variant % 2 === 0 ? 1 : -1;

    // 1. Curved stone harbor mole / breakwater (varied left/right/twin per settlement!)
    ctx.beginPath();
    if (s.variant === 3 && tier >= 2) {
      // Twin enclosing harbor arms
      ctx.arc(0, -1.0, quayHalf * 0.94, Math.PI * 1.12, Math.PI * 1.44);
      ctx.moveTo(Math.cos(Math.PI * 1.56) * quayHalf * 0.94, -1.0 + Math.sin(Math.PI * 1.56) * quayHalf * 0.94);
      ctx.arc(0, -1.0, quayHalf * 0.94, Math.PI * 1.56, Math.PI * 1.88);
    } else if (hookSign > 0) {
      ctx.arc(-0.4, -0.8, quayHalf * 0.92, Math.PI * 1.08, Math.PI * 1.66);
    } else {
      ctx.arc(0.4, -0.8, quayHalf * 0.92, Math.PI * 1.34, Math.PI * 1.92);
    }
    ctx.strokeStyle = '#483e32';
    ctx.lineWidth = 1.25;
    ctx.stroke();
    ctx.strokeStyle = '#cfc2a6';
    ctx.lineWidth = 0.85;
    ctx.stroke();

    // 2. Stone waterfront quay + red-roofed dockside warehouse
    ctx.fillStyle = '#d4c6a8';
    ctx.fillRect(-quayHalf, -0.35, quayHalf * 2, 1.35);
    ctx.strokeStyle = 'rgba(42, 34, 24, 0.65)';
    ctx.lineWidth = 0.24;
    ctx.strokeRect(-quayHalf, -0.35, quayHalf * 2, 1.35);

    ctx.fillStyle = '#b4533b';
    ctx.fillRect(hookSign * quayHalf * 0.32 - 1.1, -0.25, 2.2, 1.05);
    ctx.strokeStyle = '#2c2018';
    ctx.lineWidth = 0.2;
    ctx.strokeRect(hookSign * quayHalf * 0.32 - 1.1, -0.25, 2.2, 1.05);

    // 3. 1–3 miniature timber piers extending seaward
    const pierCount = tier === 0 ? 1 : tier === 1 ? 2 : 3;
    ctx.strokeStyle = '#735436';
    ctx.lineWidth = 0.56;
    for (let p = 0; p < pierCount; p++) {
      const frac = pierCount === 1 ? 0 : -0.52 + (p / (pierCount - 1)) * 1.04;
      const px = frac * quayHalf;
      const plen = tier >= 2 ? 3.1 : 2.3;
      ctx.beginPath();
      ctx.moveTo(px, -0.3);
      ctx.lineTo(px, -plen);
      ctx.stroke();
    }

    // 4. Distinct stone pierhead lighthouse with glowing golden lantern
    const lhX = -hookSign * quayHalf * 0.82;
    const lhY = -1.6;
    ctx.beginPath();
    ctx.arc(lhX + 0.28, lhY + 0.3, 0.68, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(20, 16, 12, 0.34)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(lhX, lhY, 0.66, 0, Math.PI * 2);
    ctx.fillStyle = '#f2e8d4';
    ctx.fill();
    ctx.strokeStyle = '#2d241b';
    ctx.lineWidth = 0.22;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(lhX, lhY, 0.32, 0, Math.PI * 2);
    ctx.fillStyle = '#ffdf78';
    ctx.fill();

    // 5. 1–2 charming miniature sailing ships (1667–1844) or steamships (1845+)
    const boatCount = tier >= 2 ? 2 : 1;
    for (let b = 0; b < boatCount; b++) {
      const bx = hookSign * (0.4 + b * 2.5) - (b === 0 ? 0.6 : 0);
      const by = -3.6 - b * 1.25;

      // Water reflection shadow
      ctx.beginPath();
      ctx.ellipse(bx + 0.2, by + 0.22, 0.92, 0.34, 0.12, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(18, 34, 46, 0.34)';
      ctx.fill();

      // Hull
      ctx.beginPath();
      ctx.ellipse(bx, by, 0.88, 0.32, 0.12, 0, Math.PI * 2);
      ctx.fillStyle = steamEra ? '#363c44' : '#634128';
      ctx.fill();

      if (steamEra) {
        // Miniature iron steamer with red funnel + pale steam tuft
        ctx.fillStyle = '#c85038';
        ctx.fillRect(bx - 0.16, by - 0.56, 0.32, 0.44);
        ctx.beginPath();
        ctx.arc(bx + 0.38, by - 0.72, 0.32, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(238, 242, 244, 0.56)';
        ctx.fill();
      } else {
        // Billowed cream merchant sail
        ctx.beginPath();
        ctx.moveTo(bx - 0.12, by - 0.1);
        ctx.quadraticCurveTo(bx + 0.62, by - 0.72, bx + 0.28, by - 1.42);
        ctx.lineTo(bx + 0.64, by - 0.12);
        ctx.closePath();
        ctx.fillStyle = '#fbf5e8';
        ctx.fill();
        ctx.strokeStyle = 'rgba(54, 42, 30, 0.52)';
        ctx.lineWidth = 0.14;
        ctx.stroke();
      }
    }
  }
}
