import type { GeoProjection } from 'd3-geo';
import { getOutlinedGlyphSprite } from './curvedLabels.ts';

/**
 * Hydrological river tier:
 *  - `3`: Major navigable rivers (visible from Globe view `zoomRatio >= 0.95`, full width)
 *  - `2`: Regional rivers (fade in at `zoomRatio >= 2.1`, `0.68x` width)
 *  - `1`: Small streams & tributary creeks (fade in at `zoomRatio >= 4.0`, `0.38x` batched fine pass)
 */
export type RiverTier = 3 | 2 | 1;
export type RiverMouthKind = 'sea' | 'river' | 'lake';

interface RawRiverDef {
  id: string;
  tier: RiverTier;
  mouth: RiverMouthKind;
  coords: Array<[number, number]>;
}

interface BakedRiver {
  id: string;
  tier: RiverTier;
  mouth: RiverMouthKind;
  /** Flat [lon0, lat0, lon1, lat1, ...] */
  lonLat: Float32Array;
  /** Flat unit sphere [x0, y0, z0, ...] */
  vec3: Float32Array;
  /** Per-vertex local geographic width multiplier (e.g. gorge 0.58x -> wide floodplain/liman 2.15x). */
  widths: Float32Array;
  count: number;
  /** Index where flared estuarine sea fade begins (`count` if non-sea). */
  estuaryStartIdx: number;
  minLon: number;
  maxLon: number;
  minLat: number;
  maxLat: number;
  /** Center unit vector for fast whole-river back-hemisphere early reject */
  midVec: [number, number, number];
  /** Precomputed fixed geographic label anchor vertex indices (smooth bends -> ZERO jumping on pan!) */
  labelAnchorIndices: readonly number[];
}

interface BraidSpec {
  parentKey: string;
  tStart: number;
  tEnd: number;
  side: 1 | -1;
  bowDeg: number;
  widthScale: number;
}

interface BakedBraid {
  lonLat: Float32Array;
  vec3: Float32Array;
  count: number;
  widthScale: number;
  minLon: number;
  maxLon: number;
  minLat: number;
  maxLat: number;
  midVec: [number, number, number];
}

interface RawLakeDef {
  id: string;
  major: boolean;
  ring: Array<[number, number]>;
}

interface BakedLake {
  id: string;
  major: boolean;
  /** Closed smooth ring [lon0, lat0, ...] */
  lonLat: Float32Array;
  vec3: Float32Array;
  count: number;
  minLon: number;
  maxLon: number;
  minLat: number;
  maxLat: number;
  midVec: [number, number, number];
}

const DEG2RAD = Math.PI / 180;
/** Screen-space guards against perspective-horizon spike triangles when tilted. */
const RIVER_DOT_MIN = 0.08;
const RIVER_JUMP_PX = 95;
const RIVER_VP_MARGIN = 240;

function isNearViewport(x: number, y: number, vpW: number, vpH: number): boolean {
  return (
    x >= -RIVER_VP_MARGIN &&
    x <= vpW + RIVER_VP_MARGIN &&
    y >= -RIVER_VP_MARGIN &&
    y <= vpH + RIVER_VP_MARGIN
  );
}
const DELTA_RIVERS = new Set(['po', 'danube', 'rhine', 'rhone', 'volga']);
/**
 * Inland seas, Dutch estuaries & major European lakes carved directly into EGM3 mesh & ETM1 terrain
 * so the real WebGL ocean/shallow-water shader fills them (no pasted 2D blue sticker polygons!).
 * Kept inside `this.lakes` so `isInsideLake(lon, lat)` continues excluding 3D trees & farms.
 */
const CARVED_IN_MESH_LAKES = new Set([
  'Zuiderzee',
  'WaddenSea',
  'Dollart',
  'Haarlemmermeer',
  'Oosterschelde',
  'Westerschelde',
  'Haringvliet',
  'Ladoga',
  'Onega',
  'Peipus',
  'Ilmen',
  'Beloye',
  'Vygozero',
  'Imandra',
  'Saimaa',
  'Paijanne',
  'Oulujarvi',
  'Inari',
  'Pielinen',
  'Kallavesi',
  'Nasijarvi',
  'Vanern',
  'Vattern',
  'Malaren',
  'Hjalmaren',
  'Storsjon',
  'Mjosa',
  'Geneva',
  'Constance',
  'Neuchatel',
  'Garda',
  'Como',
  'Maggiore',
  'Trasimeno',
  'Balaton',
  'Neusiedl',
  'Muritz',
  'Skadar',
  'Ohrid',
  'Prespa',
  'LoughNeagh',
  'LochLomond',
]);
const MAJOR_TIER3_NAMES = new Set([
  'rhine',
  'danube',
  'volga',
  'dnieper',
  'elbe',
  'rhone',
  'po',
  'vistula',
  'loire',
  'don',
]);
const LAKE_MOUTH_GRAPH_RIVERS = new Set(['volga']);

/** Authentic local geographic river width profiles (gorges narrow, floodplains & limans widen). */
const WIDTH_PROFILES: Record<string, readonly number[]> = {
  // Ukraine: upper forest -> Kyiv -> Kremenchuk/Dnipro floodplain -> Khortytsia rapids -> Dnipro-Buh Liman
  dnieper: [0.68, 0.74, 0.92, 1.28, 1.48, 1.58, 1.05, 1.44, 1.82, 2.15],
  volga: [0.72, 0.85, 1.18, 1.50, 1.66, 1.85, 2.05],
  // Bavaria -> Hungarian plain -> Iron Gates mountain gorge (0.58x) -> Wallachian plain -> Delta
  danube: [0.72, 0.88, 1.35, 1.24, 0.58, 1.52, 1.68, 2.02],
  // Alpine gorge -> Upper Rhine -> Lorelei gorge (0.68x) -> Lower Rhine & Dutch Delta
  rhine: [0.64, 0.96, 0.68, 1.28, 1.55, 1.72],
  po: [0.66, 0.94, 1.28, 1.48, 1.78],
  vistula: [0.68, 0.96, 1.32, 1.42, 1.68],
  loire: [0.64, 0.94, 1.28, 1.36, 1.65],
  elbe: [0.66, 0.92, 1.20, 1.44, 1.85],
  don: [0.66, 0.92, 1.28, 1.42, 1.75],
  dniester: [0.65, 0.86, 1.12, 0.82, 1.46],
  rhone: [0.62, 1.04, 0.84, 1.36, 1.68],
  seine: [0.68, 0.95, 1.20, 1.52],
};

/** 14 authentic split-and-rejoin river-island braids across Ukraine & Europe. */
const RIVER_BRAIDS: readonly BraidSpec[] = [
  // Dnieper (Ukraine) — Kyiv/Trukhaniv, Kremenchuk/Cherkasy, Zaporizhzhia/Khortytsia
  { parentKey: 'dnieper', tStart: 0.43, tEnd: 0.52, side: 1, bowDeg: 0.14, widthScale: 0.66 },
  { parentKey: 'dnieper', tStart: 0.54, tEnd: 0.67, side: -1, bowDeg: 0.19, widthScale: 0.72 },
  { parentKey: 'dnieper', tStart: 0.73, tEnd: 0.86, side: 1, bowDeg: 0.17, widthScale: 0.70 },
  // Danube — Zitny ostrov / Szigetkoz, Balta Ialomitei / Braila, Delta mid-channel
  { parentKey: 'danube', tStart: 0.28, tEnd: 0.38, side: 1, bowDeg: 0.16, widthScale: 0.66 },
  { parentKey: 'danube', tStart: 0.77, tEnd: 0.88, side: -1, bowDeg: 0.17, widthScale: 0.70 },
  { parentKey: 'danube', tStart: 0.89, tEnd: 0.96, side: 1, bowDeg: 0.13, widthScale: 0.65 },
  // Volga — Samara Bend & Volga-Akhtuba twin-channel floodplain
  { parentKey: 'volga', tStart: 0.47, tEnd: 0.58, side: 1, bowDeg: 0.17, widthScale: 0.66 },
  { parentKey: 'volga', tStart: 0.73, tEnd: 0.90, side: -1, bowDeg: 0.20, widthScale: 0.74 },
  // Rhine-Meuse Delta — Waal-Nederrijn interlocking braid & Biesbosch delta islands
  { parentKey: 'rhine', tStart: 0.80, tEnd: 0.91, side: 1, bowDeg: 0.14, widthScale: 0.66 },
  { parentKey: 'waal', tStart: 0.55, tEnd: 0.82, side: -1, bowDeg: 0.11, widthScale: 0.62 },
  // Vistula, Po, Loire, Elbe signature island braids
  { parentKey: 'vistula', tStart: 0.44, tEnd: 0.62, side: 1, bowDeg: 0.13, widthScale: 0.62 },
  { parentKey: 'po', tStart: 0.52, tEnd: 0.76, side: -1, bowDeg: 0.12, widthScale: 0.64 },
  { parentKey: 'loire', tStart: 0.44, tEnd: 0.64, side: 1, bowDeg: 0.12, widthScale: 0.60 },
  { parentKey: 'elbe', tStart: 0.79, tEnd: 0.90, side: -1, bowDeg: 0.11, widthScale: 0.65 },
];

/** 40 authentic European inland lakes & Historical Flooded Netherlands waters. */
const EUROPEAN_LAKES: readonly RawLakeDef[] = [
  // ---- Historical Flooded Netherlands (1667–1932 Low Countries) ----
  {
    id: 'Zuiderzee',
    major: true,
    ring: [
      [5.04, 52.98], [5.40, 53.06], [5.52, 52.86], [5.92, 52.66],
      [5.84, 52.42], [5.52, 52.28], [5.14, 52.32], [5.00, 52.44],
      [5.12, 52.68], [5.16, 52.84],
    ],
  },
  {
    id: 'WaddenSea',
    major: true,
    ring: [
      [4.82, 53.02], [5.22, 53.26], [5.85, 53.42], [6.65, 53.46],
      [6.85, 53.36], [6.22, 53.32], [5.55, 53.20], [5.25, 53.02],
    ],
  },
  {
    id: 'Dollart',
    major: false,
    ring: [
      [6.96, 53.35], [7.22, 53.36], [7.24, 53.22], [7.04, 53.20],
    ],
  },
  {
    id: 'Haarlemmermeer',
    major: false,
    ring: [
      [4.60, 52.35], [4.76, 52.33], [4.74, 52.20], [4.56, 52.20], [4.54, 52.28],
    ],
  },
  {
    id: 'Oosterschelde',
    major: true,
    ring: [
      [3.68, 51.62], [3.96, 51.66], [4.26, 51.56], [4.18, 51.48],
      [3.88, 51.53], [3.68, 51.55],
    ],
  },
  {
    id: 'Westerschelde',
    major: true,
    ring: [
      [3.42, 51.44], [3.86, 51.45], [4.24, 51.37], [4.16, 51.32],
      [3.78, 51.35], [3.44, 51.38],
    ],
  },
  {
    id: 'Haringvliet',
    major: false,
    ring: [
      [3.82, 51.82], [4.26, 51.82], [4.62, 51.72], [4.46, 51.68],
      [4.06, 51.72], [3.84, 51.75],
    ],
  },

  // ---- Russia / Karelia / Baltics ----
  {
    id: 'Ladoga',
    major: true,
    ring: [
      [30.92, 61.58], [31.55, 61.78], [32.35, 61.48], [32.85, 61.02],
      [32.68, 60.48], [32.15, 60.12], [31.32, 59.94], [30.98, 60.06],
      [30.95, 60.58], [30.52, 61.10],
    ],
  },
  {
    id: 'Onega',
    major: true,
    ring: [
      [34.62, 62.65], [35.22, 62.92], [35.68, 62.45], [36.18, 62.02],
      [36.32, 61.48], [35.85, 61.05], [35.10, 60.96], [34.48, 61.35],
      [34.35, 61.88], [34.42, 62.30],
    ],
  },
  {
    id: 'Peipus',
    major: true,
    ring: [
      [27.25, 58.98], [27.72, 58.88], [27.85, 58.42], [27.78, 57.92],
      [27.52, 57.82], [27.28, 58.18], [27.08, 58.52], [26.96, 58.82],
    ],
  },
  {
    id: 'Ilmen',
    major: false,
    ring: [
      [31.18, 58.48], [31.55, 58.46], [31.70, 58.26], [31.48, 58.12],
      [31.12, 58.18], [31.02, 58.36],
    ],
  },
  {
    id: 'Beloye',
    major: false,
    ring: [
      [37.45, 60.38], [37.88, 60.32], [37.98, 60.12], [37.72, 60.01],
      [37.32, 60.08], [37.24, 60.26],
    ],
  },
  {
    id: 'Vygozero',
    major: false,
    ring: [
      [34.55, 63.82], [35.02, 63.74], [35.24, 63.42], [34.96, 63.18],
      [34.48, 63.28], [34.36, 63.58],
    ],
  },
  {
    id: 'Imandra',
    major: false,
    ring: [
      [32.65, 68.12], [33.20, 68.02], [33.36, 67.62], [32.95, 67.38],
      [32.42, 67.55], [32.35, 67.92],
    ],
  },
  // ---- Finland (Lakeland) ----
  {
    id: 'Saimaa',
    major: true,
    ring: [
      [28.15, 62.45], [28.88, 62.32], [29.38, 61.95], [28.95, 61.55],
      [28.72, 61.18], [28.08, 61.10], [27.62, 61.42], [27.95, 61.78],
      [27.68, 62.12],
    ],
  },
  {
    id: 'Paijanne',
    major: true,
    ring: [
      [25.55, 62.22], [25.80, 62.02], [25.66, 61.64], [25.55, 61.22],
      [25.28, 61.20], [25.14, 61.58], [25.26, 61.96],
    ],
  },
  {
    id: 'Oulujarvi',
    major: true,
    ring: [
      [26.95, 64.52], [27.48, 64.58], [27.86, 64.38], [27.62, 64.14],
      [27.12, 64.16], [26.80, 64.34],
    ],
  },
  {
    id: 'Inari',
    major: true,
    ring: [
      [27.65, 69.26], [28.32, 69.22], [28.58, 68.96], [28.15, 68.74],
      [27.52, 68.76], [27.24, 69.02],
    ],
  },
  {
    id: 'Pielinen',
    major: false,
    ring: [
      [29.32, 63.56], [29.68, 63.52], [30.18, 63.16], [29.96, 62.92],
      [29.60, 63.06], [29.36, 63.34],
    ],
  },
  {
    id: 'Kallavesi',
    major: false,
    ring: [
      [27.52, 63.12], [27.92, 63.06], [28.05, 62.78], [27.72, 62.66],
      [27.45, 62.82],
    ],
  },
  {
    id: 'Nasijarvi',
    major: false,
    ring: [
      [23.62, 61.82], [23.92, 61.76], [23.95, 61.54], [23.72, 61.50],
      [23.56, 61.64],
    ],
  },
  // ---- Sweden & Norway ----
  {
    id: 'Vanern',
    major: true,
    ring: [
      [13.15, 59.38], [13.95, 59.32], [14.08, 58.92], [13.52, 58.55],
      [12.72, 58.38], [12.38, 58.68], [12.62, 59.10],
    ],
  },
  {
    id: 'Vattern',
    major: true,
    ring: [
      [14.62, 58.88], [14.92, 58.62], [14.78, 58.22], [14.32, 57.78],
      [14.12, 57.92], [14.28, 58.42], [14.42, 58.74],
    ],
  },
  {
    id: 'Malaren',
    major: true,
    ring: [
      [16.12, 59.48], [16.95, 59.58], [17.85, 59.42], [17.78, 59.24],
      [16.92, 59.22], [16.08, 59.32],
    ],
  },
  {
    id: 'Hjalmaren',
    major: false,
    ring: [
      [15.32, 59.30], [15.95, 59.32], [16.05, 59.16], [15.55, 59.12],
      [15.22, 59.20],
    ],
  },
  {
    id: 'Storsjon',
    major: false,
    ring: [
      [14.12, 63.36], [14.62, 63.30], [14.58, 63.02], [14.22, 62.98],
      [13.98, 63.16],
    ],
  },
  {
    id: 'Mjosa',
    major: false,
    ring: [
      [10.52, 61.10], [10.82, 60.94], [11.12, 60.70], [11.20, 60.42],
      [11.02, 60.46], [10.82, 60.74], [10.48, 60.96],
    ],
  },
  // ---- Central, Alpine & Southern Europe ----
  {
    id: 'Geneva',
    major: true,
    ring: [
      [6.15, 46.22], [6.42, 46.46], [6.76, 46.48], [6.92, 46.40],
      [6.68, 46.36], [6.36, 46.32], [6.18, 46.20],
    ],
  },
  {
    id: 'Constance',
    major: true,
    ring: [
      [9.02, 47.74], [9.38, 47.66], [9.74, 47.52], [9.62, 47.46],
      [9.25, 47.56], [9.00, 47.64],
    ],
  },
  {
    id: 'Neuchatel',
    major: false,
    ring: [
      [6.64, 46.78], [6.92, 47.00], [7.02, 46.96], [6.76, 46.76],
    ],
  },
  {
    id: 'Garda',
    major: true,
    ring: [
      [10.82, 45.88], [10.88, 45.72], [10.74, 45.46], [10.52, 45.46],
      [10.56, 45.64], [10.74, 45.82],
    ],
  },
  {
    id: 'Como',
    major: false,
    ring: [
      [9.30, 46.16], [9.38, 46.00], [9.36, 45.84], [9.24, 45.92],
      [9.08, 45.82], [9.14, 46.02],
    ],
  },
  {
    id: 'Maggiore',
    major: false,
    ring: [
      [8.72, 46.16], [8.76, 45.96], [8.64, 45.74], [8.54, 45.78],
      [8.58, 46.00],
    ],
  },
  {
    id: 'Trasimeno',
    major: false,
    ring: [
      [12.04, 43.18], [12.18, 43.16], [12.17, 43.08], [12.04, 43.09],
    ],
  },
  {
    id: 'Balaton',
    major: true,
    ring: [
      [17.24, 46.72], [17.62, 46.90], [18.18, 47.04], [18.22, 46.94],
      [17.75, 46.80], [17.34, 46.68],
    ],
  },
  {
    id: 'Neusiedl',
    major: false,
    ring: [
      [16.72, 47.94], [16.84, 47.90], [16.80, 47.66], [16.68, 47.70],
    ],
  },
  {
    id: 'Skadar',
    major: false,
    ring: [
      [19.12, 42.32], [19.44, 42.22], [19.46, 42.06], [19.22, 42.10],
      [19.08, 42.22],
    ],
  },
  {
    id: 'Ohrid',
    major: false,
    ring: [
      [20.68, 41.18], [20.80, 41.14], [20.78, 40.92], [20.66, 40.96],
    ],
  },
  {
    id: 'LoughNeagh',
    major: false,
    ring: [
      [-6.54, 54.72], [-6.24, 54.70], [-6.26, 54.50], [-6.54, 54.52],
    ],
  },
  {
    id: 'LochLomond',
    major: false,
    ring: [
      [-4.70, 56.30], [-4.58, 56.20], [-4.54, 56.02], [-4.64, 56.06],
    ],
  },
];

/** Authentic 3-tier European hydrography with verified sea, river, and lake termini. */
const EXTRA_EUROPEAN_RIVERS: readonly RawRiverDef[] = [
  // ---- Tier 3: Major Navigable Rivers ----
  {
    id: 'Loire',
    tier: 3,
    mouth: 'sea',
    coords: [
      [4.22, 44.84], [3.95, 45.78], [3.15, 46.98], [2.25, 47.72],
      [1.90, 47.90], [0.68, 47.39], [-0.55, 47.45], [-1.56, 47.21], [-2.36, 47.24],
    ],
  },
  {
    id: 'Dnieper',
    tier: 3,
    mouth: 'sea',
    coords: [
      [33.72, 55.86], [32.04, 54.78], [30.42, 54.51], [30.25, 53.05],
      [30.58, 51.45], [30.52, 50.45], [32.08, 49.44], [35.04, 48.46],
      [35.14, 47.82], [33.50, 46.85], [32.61, 46.62], [31.95, 46.48],
    ],
  },
  {
    id: 'Don',
    tier: 3,
    mouth: 'sea',
    coords: [
      [38.28, 54.02], [39.18, 52.45], [39.20, 51.66], [40.45, 50.25],
      [42.10, 49.55], [43.55, 48.72], [42.10, 47.62], [40.10, 47.25], [39.05, 47.14],
    ],
  },

  // ---- Tier 2: Regional Rivers & Dutch Delta Channels ----
  {
    id: 'Waal',
    tier: 2,
    mouth: 'sea',
    coords: [
      [6.02, 51.88], [5.86, 51.85], [5.36, 51.84], [4.95, 51.82],
      [4.52, 51.85], [4.04, 51.96], [3.85, 51.99],
    ],
  },
  {
    id: 'Lek',
    tier: 2,
    mouth: 'sea',
    coords: [
      [5.92, 51.98], [5.38, 51.97], [4.92, 51.95], [4.48, 51.92], [3.94, 51.98],
    ],
  },
  {
    id: 'IJssel',
    tier: 2,
    mouth: 'lake',
    coords: [
      [5.96, 51.97], [6.16, 52.14], [6.15, 52.26], [6.08, 52.51], [5.82, 52.58],
    ],
  },
  {
    id: 'Meuse',
    tier: 2,
    mouth: 'sea',
    coords: [
      [5.62, 47.98], [5.38, 49.16], [4.75, 49.95], [4.87, 50.46], [5.58, 50.64],
      [5.70, 50.85], [5.85, 51.55], [5.28, 51.76], [4.72, 51.72], [4.12, 51.78], [3.78, 51.82],
    ],
  },
  {
    id: 'Garonne',
    tier: 2,
    mouth: 'sea',
    coords: [
      [0.85, 42.70], [0.72, 43.10], [1.44, 43.60], [0.62, 44.20],
      [-0.57, 44.84], [-1.18, 45.60],
    ],
  },
  {
    id: 'Oder',
    tier: 2,
    mouth: 'sea',
    coords: [
      [17.52, 49.61], [18.28, 49.85], [17.92, 50.67], [17.04, 51.11],
      [15.60, 52.05], [14.56, 52.34], [14.18, 52.95], [14.56, 53.43], [14.32, 53.98],
    ],
  },
  {
    id: 'Tagus',
    tier: 2,
    mouth: 'sea',
    coords: [
      [-1.70, 40.32], [-2.75, 40.55], [-3.60, 40.03], [-4.02, 39.86],
      [-5.15, 39.82], [-6.85, 39.72], [-8.08, 39.46], [-8.68, 39.22], [-9.27, 38.72],
    ],
  },
  {
    id: 'Ebro',
    tier: 2,
    mouth: 'sea',
    coords: [
      [-4.18, 43.02], [-3.05, 42.68], [-2.44, 42.47], [-1.60, 42.06],
      [-0.88, 41.65], [0.05, 41.24], [0.52, 40.81], [0.87, 40.73],
    ],
  },
  {
    id: 'Douro',
    tier: 2,
    mouth: 'sea',
    coords: [
      [-2.82, 41.98], [-3.68, 41.68], [-4.72, 41.52], [-5.75, 41.50],
      [-6.55, 41.22], [-7.55, 41.16], [-8.67, 41.14],
    ],
  },
  {
    id: 'Guadiana',
    tier: 2,
    mouth: 'sea',
    coords: [
      [-2.90, 39.00], [-4.05, 39.02], [-5.62, 38.96], [-6.97, 38.88],
      [-7.35, 38.15], [-7.41, 37.21],
    ],
  },
  {
    id: 'Guadalquivir',
    tier: 2,
    mouth: 'sea',
    coords: [
      [-2.95, 37.85], [-3.85, 38.04], [-4.78, 37.88], [-5.55, 37.65],
      [-5.99, 37.39], [-6.39, 36.86],
    ],
  },
  {
    id: 'Tiber',
    tier: 2,
    mouth: 'sea',
    coords: [
      [12.08, 43.78], [12.38, 43.15], [12.42, 42.68], [12.56, 42.22],
      [12.48, 41.90], [12.28, 41.79],
    ],
  },
  {
    id: 'Dniester',
    tier: 2,
    mouth: 'sea',
    coords: [
      [22.92, 49.18], [24.20, 49.25], [25.65, 48.72], [27.32, 48.45],
      [28.88, 47.82], [29.48, 46.84], [30.52, 46.06],
    ],
  },
  {
    id: 'Daugava',
    tier: 2,
    mouth: 'sea',
    coords: [
      [32.60, 56.85], [31.50, 56.05], [30.20, 55.18], [28.65, 55.48],
      [26.52, 55.87], [25.45, 56.55], [24.10, 56.95], [23.94, 57.16],
    ],
  },
  {
    id: 'Neman',
    tier: 2,
    mouth: 'sea',
    coords: [
      [27.20, 53.45], [25.30, 53.58], [23.82, 53.68], [23.95, 54.42],
      [23.90, 54.90], [22.25, 55.08], [20.92, 55.34],
    ],
  },
  {
    id: 'Weser',
    tier: 2,
    mouth: 'sea',
    coords: [
      [9.65, 51.42], [9.38, 51.90], [8.92, 52.28], [9.18, 52.65],
      [8.80, 53.08], [8.42, 53.68],
    ],
  },
  {
    id: 'Tisza',
    tier: 2,
    mouth: 'river',
    coords: [
      [24.20, 48.05], [22.85, 48.12], [21.40, 48.12], [20.72, 47.62],
      [20.18, 47.18], [20.15, 46.25], [20.12, 45.45], [20.28, 45.14],
    ],
  },
  {
    id: 'Sava',
    tier: 2,
    mouth: 'river',
    coords: [
      [14.22, 46.34], [14.51, 46.06], [15.98, 45.80], [16.95, 45.28],
      [18.02, 45.15], [19.22, 44.92], [20.44, 44.82],
    ],
  },
  {
    id: 'Drava',
    tier: 2,
    mouth: 'river',
    coords: [
      [12.28, 46.72], [13.85, 46.62], [15.64, 46.55], [16.90, 46.22],
      [17.85, 45.82], [18.70, 45.55], [18.92, 45.54],
    ],
  },
  {
    id: 'Moselle',
    tier: 2,
    mouth: 'river',
    coords: [
      [6.88, 47.88], [6.18, 48.69], [6.17, 49.12], [6.64, 49.75],
      [7.12, 50.04], [7.60, 50.36],
    ],
  },
  {
    id: 'Main',
    tier: 2,
    mouth: 'river',
    coords: [
      [11.45, 50.08], [10.89, 49.90], [9.93, 49.79], [9.15, 49.97],
      [8.68, 50.11], [8.29, 50.00],
    ],
  },
  {
    id: 'Inn',
    tier: 2,
    mouth: 'river',
    coords: [
      [9.85, 46.50], [10.60, 47.12], [11.39, 47.27], [12.14, 47.85],
      [12.82, 48.24], [13.47, 48.57],
    ],
  },
  {
    id: 'Saone',
    tier: 2,
    mouth: 'river',
    coords: [
      [6.18, 48.09], [5.85, 47.55], [5.28, 47.15], [4.86, 46.78],
      [4.83, 46.30], [4.82, 45.74],
    ],
  },
  {
    id: 'Marne',
    tier: 2,
    mouth: 'river',
    coords: [
      [5.35, 47.82], [4.95, 48.62], [4.36, 48.96], [3.55, 49.04],
      [2.88, 48.95], [2.41, 48.82],
    ],
  },
  {
    id: 'Adige',
    tier: 2,
    mouth: 'sea',
    coords: [
      [10.52, 46.82], [11.35, 46.50], [11.12, 46.07], [10.99, 45.44],
      [11.45, 45.12], [12.42, 45.15],
    ],
  },
  {
    id: 'Scheldt',
    tier: 2,
    mouth: 'sea',
    coords: [
      [3.22, 50.00], [3.52, 50.36], [3.40, 50.62], [3.72, 51.05],
      [4.40, 51.22], [4.08, 51.38], [3.42, 51.42],
    ],
  },
  {
    id: 'Severn',
    tier: 2,
    mouth: 'sea',
    coords: [
      [-3.65, 52.47], [-3.22, 52.58], [-2.75, 52.71], [-2.22, 52.19],
      [-2.25, 51.86], [-2.70, 51.55], [-3.32, 51.34],
    ],
  },
  {
    id: 'Vltava',
    tier: 2,
    mouth: 'river',
    coords: [
      [13.62, 48.98], [14.32, 48.81], [14.47, 49.00], [14.22, 49.45],
      [14.42, 50.09], [14.47, 50.35],
    ],
  },
  {
    id: 'Warta',
    tier: 2,
    mouth: 'river',
    coords: [
      [19.48, 50.48], [19.12, 51.08], [18.78, 51.85], [17.92, 52.20],
      [16.93, 52.41], [15.55, 52.72], [14.62, 52.59],
    ],
  },
  {
    id: 'Bug',
    tier: 2,
    mouth: 'river',
    coords: [
      [24.95, 49.85], [24.22, 50.62], [23.68, 51.55], [23.65, 52.10],
      [22.45, 52.42], [21.35, 52.56], [20.75, 52.44],
    ],
  },
  {
    id: 'Prut',
    tier: 2,
    mouth: 'river',
    coords: [
      [24.52, 48.18], [25.92, 48.30], [26.85, 48.15], [27.58, 47.45],
      [28.14, 46.55], [28.20, 45.47],
    ],
  },
  {
    id: 'Glomma',
    tier: 2,
    mouth: 'sea',
    coords: [
      [11.75, 62.68], [11.12, 62.22], [11.08, 61.35], [11.55, 60.52],
      [11.20, 59.95], [10.88, 59.08],
    ],
  },
  {
    id: 'Dalalven',
    tier: 2,
    mouth: 'sea',
    coords: [
      [12.75, 61.90], [13.95, 61.22], [14.85, 60.68], [15.68, 60.48],
      [16.65, 60.22], [17.56, 60.66],
    ],
  },
  {
    id: 'Kemijoki',
    tier: 2,
    mouth: 'sea',
    coords: [
      [28.75, 67.85], [27.45, 67.15], [26.45, 66.65], [25.72, 66.50],
      [24.85, 66.12], [24.42, 65.68],
    ],
  },

  // ---- Tier 1: Small Streams, Dutch Polder Canals & Tributary Creeks ----
  {
    id: 'AmstelVecht',
    tier: 1,
    mouth: 'lake',
    coords: [
      [5.12, 52.08], [5.04, 52.22], [4.90, 52.36], [5.08, 52.40],
    ],
  },
  {
    id: 'Isar',
    tier: 1,
    mouth: 'river',
    coords: [
      [11.42, 47.38], [11.38, 47.76], [11.58, 48.14], [12.15, 48.54], [12.97, 48.82],
    ],
  },
  {
    id: 'Neckar',
    tier: 1,
    mouth: 'river',
    coords: [
      [8.52, 48.06], [8.88, 48.46], [9.22, 48.78], [9.21, 49.14], [8.69, 49.41], [8.46, 49.51],
    ],
  },
  {
    id: 'Spree',
    tier: 1,
    mouth: 'river',
    coords: [
      [14.62, 51.02], [14.34, 51.76], [13.88, 52.18], [13.40, 52.52], [13.21, 52.53],
    ],
  },
  {
    id: 'Havel',
    tier: 1,
    mouth: 'river',
    coords: [
      [12.92, 53.42], [13.24, 52.82], [13.06, 52.40], [12.56, 52.41], [12.05, 52.88],
    ],
  },
  {
    id: 'Lahn',
    tier: 1,
    mouth: 'river',
    coords: [
      [8.25, 50.89], [8.76, 50.80], [8.66, 50.58], [8.06, 50.39], [7.60, 50.31],
    ],
  },
  {
    id: 'Somme',
    tier: 1,
    mouth: 'sea',
    coords: [
      [3.38, 49.89], [2.95, 49.92], [2.30, 49.89], [1.83, 50.11], [1.46, 50.24],
    ],
  },
  {
    id: 'Dordogne',
    tier: 1,
    mouth: 'river',
    coords: [
      [2.82, 45.55], [2.12, 45.20], [1.22, 44.85], [0.48, 44.85], [-0.55, 45.04],
    ],
  },
  {
    id: 'Lot',
    tier: 1,
    mouth: 'river',
    coords: [
      [3.72, 44.48], [2.72, 44.52], [1.44, 44.45], [0.62, 44.41], [0.34, 44.30],
    ],
  },
  {
    id: 'Allier',
    tier: 1,
    mouth: 'river',
    coords: [
      [3.72, 44.58], [3.38, 45.32], [3.22, 45.82], [3.42, 46.12], [3.10, 46.96],
    ],
  },
  {
    id: 'Doubs',
    tier: 1,
    mouth: 'river',
    coords: [
      [6.22, 46.72], [6.80, 47.50], [6.02, 47.24], [5.48, 47.09], [5.02, 46.90],
    ],
  },
  {
    id: 'Arno',
    tier: 1,
    mouth: 'sea',
    coords: [
      [11.66, 43.86], [11.82, 43.52], [11.25, 43.77], [10.75, 43.72], [10.16, 43.68],
    ],
  },
  {
    id: 'Piave',
    tier: 1,
    mouth: 'sea',
    coords: [
      [12.72, 46.62], [12.38, 46.26], [12.16, 46.06], [12.22, 45.78], [12.76, 45.48],
    ],
  },
  {
    id: 'Brenta',
    tier: 1,
    mouth: 'sea',
    coords: [
      [11.24, 46.02], [11.73, 45.77], [11.88, 45.48], [12.40, 45.18],
    ],
  },
  {
    id: 'Tagliamento',
    tier: 1,
    mouth: 'sea',
    coords: [
      [12.52, 46.46], [13.02, 46.36], [12.95, 46.08], [12.98, 45.78], [13.14, 45.58],
    ],
  },
  {
    id: 'Mura',
    tier: 1,
    mouth: 'river',
    coords: [
      [13.38, 47.12], [14.68, 47.20], [15.44, 47.07], [15.98, 46.68], [16.88, 46.30],
    ],
  },
  {
    id: 'Morava',
    tier: 1,
    mouth: 'river',
    coords: [
      [16.84, 50.18], [17.25, 49.59], [17.46, 49.06], [16.94, 48.62], [16.98, 48.18],
    ],
  },
  {
    id: 'Trent',
    tier: 1,
    mouth: 'sea',
    coords: [
      [-2.14, 53.08], [-1.72, 52.80], [-1.15, 52.95], [-0.80, 53.15], [-0.45, 53.68], [0.18, 53.56],
    ],
  },
  {
    id: 'Ouse',
    tier: 1,
    mouth: 'river',
    coords: [
      [-2.20, 54.32], [-1.45, 54.12], [-1.08, 53.96], [-0.96, 53.76], [-0.66, 53.70],
    ],
  },
  {
    id: 'Shannon',
    tier: 1,
    mouth: 'sea',
    coords: [
      [-7.92, 54.24], [-7.95, 53.72], [-7.94, 53.42], [-8.48, 52.86], [-8.63, 52.66], [-9.92, 52.54],
    ],
  },
  {
    id: 'Torne',
    tier: 1,
    mouth: 'sea',
    coords: [
      [19.55, 68.32], [21.35, 67.85], [23.38, 67.22], [23.85, 66.48], [24.16, 65.72],
    ],
  },
  {
    id: 'Kymijoki',
    tier: 1,
    mouth: 'sea',
    coords: [
      [25.56, 61.20], [26.35, 61.02], [26.78, 60.86], [26.94, 60.38],
    ],
  },
  {
    id: 'Vuoksi',
    tier: 1,
    mouth: 'lake',
    coords: [
      [28.78, 61.18], [29.15, 61.02], [29.88, 60.84], [30.72, 61.02],
    ],
  },
  {
    id: 'Volkhov',
    tier: 1,
    mouth: 'lake',
    coords: [
      [31.30, 58.48], [31.65, 58.98], [32.12, 59.52], [32.28, 60.12],
    ],
  },
  {
    id: 'Svir',
    tier: 1,
    mouth: 'lake',
    coords: [
      [35.42, 61.02], [34.55, 60.96], [33.58, 60.74], [32.68, 60.52],
    ],
  },
  {
    id: 'Neva',
    tier: 1,
    mouth: 'sea',
    coords: [
      [31.02, 59.95], [30.72, 59.82], [30.32, 59.94], [29.85, 59.96],
    ],
  },
  {
    id: 'Desna',
    tier: 1,
    mouth: 'river',
    coords: [
      [33.32, 54.48], [34.36, 53.25], [33.24, 52.00], [31.30, 51.49], [30.58, 50.56],
    ],
  },
  {
    id: 'Maritsa',
    tier: 1,
    mouth: 'sea',
    coords: [
      [23.62, 42.18], [24.75, 42.15], [25.72, 42.02], [26.55, 41.68], [26.20, 41.05], [26.02, 40.62],
    ],
  },
  {
    id: 'Vardar',
    tier: 1,
    mouth: 'sea',
    coords: [
      [20.92, 41.78], [21.43, 42.00], [21.85, 41.68], [22.48, 41.18], [22.74, 40.42],
    ],
  },
  {
    id: 'Struma',
    tier: 1,
    mouth: 'sea',
    // Flows cleanly down the Struma valley trough (avoids Pirin/Rila summit ridge!)
    coords: [
      [23.22, 42.58], [22.86, 42.26], [22.74, 41.78], [22.86, 41.32], [23.38, 41.00], [23.88, 40.72],
    ],
  },
];

function hashString(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function lonLatToVec3(lonDeg: number, latDeg: number): [number, number, number] {
  const lon = lonDeg * DEG2RAD;
  const lat = latDeg * DEG2RAD;
  const cl = Math.cos(lat);
  return [cl * Math.cos(lon), cl * Math.sin(lon), Math.sin(lat)];
}

/**
 * Extends a sea-terminating river polyline cleanly to the true coastline plus a tiny
 * coastal blend (`0.04°..0.06°`) — NEVER poking a thick horn far out over the open sea.
 */
function extendRiverToSea(
  coords: Array<[number, number]>,
  tier: RiverTier,
  isOcean: (lon: number, lat: number) => boolean,
): Array<[number, number]> {
  const n = coords.length;
  if (n < 2) return coords;

  const end = coords[n - 1];
  const prev = coords[Math.max(0, n - 2)];
  const cosLat = Math.max(0.28, Math.cos(end[1] * DEG2RAD));
  const rawDx = (end[0] - prev[0]) * cosLat;
  const rawDy = end[1] - prev[1];
  const baseAng = Math.atan2(rawDy, rawDx);

  // Subtle coastal fade runout (4–6 km into shallow shore, zero protruding horn!)
  const runoutDeg = tier === 3 ? 0.06 : tier === 2 ? 0.05 : 0.04;

  // If the authored final point already sits in ocean water, trim back to the exact shoreline + tiny blend
  if (isOcean(end[0], end[1])) {
    let lastLandIdx = n - 1;
    while (lastLandIdx > 0 && isOcean(coords[lastLandIdx][0], coords[lastLandIdx][1])) {
      lastLandIdx--;
    }
    const landPt = coords[lastLandIdx];
    const seaPt = coords[Math.min(n - 1, lastLandIdx + 1)];
    // Binary-search exact shoreline crossing between landPt and seaPt
    let lo = 0;
    let hi = 1;
    for (let it = 0; it < 6; it++) {
      const mid = (lo + hi) * 0.5;
      const mx = landPt[0] + (seaPt[0] - landPt[0]) * mid;
      const my = landPt[1] + (seaPt[1] - landPt[1]) * mid;
      if (isOcean(mx, my)) hi = mid;
      else lo = mid;
    }
    const shoreLon = landPt[0] + (seaPt[0] - landPt[0]) * hi;
    const shoreLat = landPt[1] + (seaPt[1] - landPt[1]) * hi;
    const segAng = Math.atan2(seaPt[1] - landPt[1], (seaPt[0] - landPt[0]) * cosLat);
    const extLon = shoreLon + (Math.cos(segAng) * runoutDeg) / cosLat;
    const extLat = shoreLat + Math.sin(segAng) * runoutDeg;
    return [...coords.slice(0, lastLandIdx + 1), [shoreLon, shoreLat], [extLon, extLat]];
  }

  // Search forward along primary heading and gentle fan offsets (monotone: max ±33°) for the shortest hit on real ocean
  const fanAngles = [0, 0.28, -0.28, 0.58, -0.58];
  let bestSteps = Infinity;
  let bestAng = baseAng;
  let bestHit: [number, number] | null = null;

  for (let a = 0; a < fanAngles.length; a++) {
    const ang = baseAng + fanAngles[a];
    const stepLon = (Math.cos(ang) * 0.036) / cosLat;
    const stepLat = Math.sin(ang) * 0.036;
    for (let s = 1; s <= 12; s++) {
      const cx = end[0] + stepLon * s;
      const cy = end[1] + stepLat * s;
      if (isOcean(cx, cy)) {
        const score = s + Math.abs(fanAngles[a]) * 3.5;
        if (score < bestSteps) {
          bestSteps = score;
          bestAng = ang;
          bestHit = [cx, cy];
        }
        break;
      }
    }
  }

  if (!bestHit) {
    const extLon = end[0] + (Math.cos(baseAng) * runoutDeg) / cosLat;
    const extLat = end[1] + Math.sin(baseAng) * runoutDeg;
    return [...coords, [extLon, extLat]];
  }

  const outLon = bestHit[0] + (Math.cos(bestAng) * Math.min(runoutDeg, 0.08)) / cosLat;
  const outLat = bestHit[1] + Math.sin(bestAng) * Math.min(runoutDeg, 0.08);
  return [...coords, bestHit, [outLon, outLat]];
}

/** Smoothly samples a river's local geographic width multiplier profile at `t in [0..1]`. */
function sampleWidthProfile(profile: readonly number[] | undefined, t: number): number {
  if (!profile || profile.length === 0) return 1.0;
  if (profile.length === 1) return profile[0];
  const n = profile.length - 1;
  const f = clamp01(t) * n;
  const i1 = Math.min(n - 1, Math.floor(f));
  const u = f - i1;
  const p0 = profile[Math.max(0, i1 - 1)];
  const p1 = profile[i1];
  const p2 = profile[Math.min(n, i1 + 1)];
  const p3 = profile[Math.min(n, i1 + 2)];
  const u2 = u * u;
  const u3 = u2 * u;
  const v =
    0.5 *
    (2 * p1 +
      (-p0 + p2) * u +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * u2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * u3);
  return Math.max(0.45, Math.min(2.35, v));
}

/** Smooth Catmull-Rom interpolation + deterministic floodplain meandering (0 at endpoints). */
function bakeSmoothRiver(def: RawRiverDef, stepsPerSeg: number): BakedRiver {
  const pts = def.coords;
  const n = pts.length;
  const rawPts: Array<[number, number]> = [];

  if (n < 2) {
    const lon = pts[0]?.[0] ?? 0;
    const lat = pts[0]?.[1] ?? 0;
    const v = lonLatToVec3(lon, lat);
    return {
      id: def.id,
      tier: def.tier,
      mouth: def.mouth,
      lonLat: new Float32Array([lon, lat]),
      vec3: new Float32Array(v),
      widths: new Float32Array([1.0]),
      count: 1,
      estuaryStartIdx: 1,
      minLon: lon,
      maxLon: lon,
      minLat: lat,
      maxLat: lat,
      midVec: v,
      labelAnchorIndices: [],
    };
  }

  // Guarantee enough intermediate samples on 2-3 point tributaries so short feeders curve naturally (never straight lines!)
  const effSteps = Math.min(20, Math.max(stepsPerSeg, Math.ceil(28 / Math.max(1, n - 1))));

  for (let i = 0; i < n - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(n - 1, i + 2)];
    for (let s = 0; s < effSteps; s++) {
      const t = s / effSteps;
      const t2 = t * t;
      const t3 = t2 * t;
      const lon =
        0.5 *
        (2 * p1[0] +
          (-p0[0] + p2[0]) * t +
          (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
          (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const lat =
        0.5 *
        (2 * p1[1] +
          (-p0[1] + p2[1]) * t +
          (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
          (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      rawPts.push([lon, lat]);
    }
  }
  rawPts.push(pts[n - 1]);

  const count = rawPts.length;
  const lonLat = new Float32Array(count * 2);
  const vec3 = new Float32Array(count * 3);
  const widths = new Float32Array(count);
  const widthProfile = WIDTH_PROFILES[def.id.toLowerCase()];

  const h = hashString(def.id);
  const phase1 = ((h & 0xffff) / 65535) * Math.PI * 2;
  const phase2 = (((h >>> 16) & 0xffff) / 65535) * Math.PI * 2;
  const ampBase = def.tier === 3 ? 0.064 : def.tier === 2 ? 0.044 : 0.028;
  const freq1 = (n - 1) * 3.0;
  const freq2 = (n - 1) * 6.5;

  let minLon = Infinity;
  let maxLon = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  let sx = 0;
  let sy = 0;
  let sz = 0;

  for (let i = 0; i < count; i++) {
    const t = count > 1 ? i / (count - 1) : 0;
    widths[i] = sampleWidthProfile(widthProfile, t);

    const prev = rawPts[Math.max(0, i - 1)];
    const next = rawPts[Math.min(count - 1, i + 1)];
    const latMid = rawPts[i][1];
    const cosLat = Math.max(0.25, Math.cos(latMid * DEG2RAD));

    const dLonM = (next[0] - prev[0]) * cosLat;
    const dLatM = next[1] - prev[1];
    const segLen = Math.hypot(dLonM, dLatM) || 1;
    const nxM = -dLatM / segLen;
    const nyM = dLonM / segLen;

    const env = Math.pow(Math.sin(Math.PI * t), 0.92);
    const wave =
      Math.sin(t * freq1 * Math.PI + phase1) * 0.65 +
      Math.sin(t * freq2 * Math.PI + phase2) * 0.35;
    const offset = ampBase * env * wave;

    const lon = rawPts[i][0] + (nxM * offset) / cosLat;
    const lat = rawPts[i][1] + nyM * offset;
    lonLat[i * 2] = lon;
    lonLat[i * 2 + 1] = lat;

    if (lon < minLon) minLon = lon;
    if (lon > maxLon) maxLon = lon;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;

    const v = lonLatToVec3(lon, lat);
    vec3[i * 3] = v[0];
    vec3[i * 3 + 1] = v[1];
    vec3[i * 3 + 2] = v[2];
    sx += v[0];
    sy += v[1];
    sz += v[2];
  }

  const mLen = Math.hypot(sx, sy, sz) || 1;
  // Begin smooth shoreline mouth fade over the final ~10% (at least 4 vertices) of sea-bound rivers
  const estuaryStartIdx =
    def.mouth === 'sea' ? Math.max(1, Math.min(count - 4, Math.floor(count * 0.88))) : count;

  // Precompute FIXED geographic world-space arc-length label anchor stations ONCE at init (ZERO pan sliding/jumping!)
  const labelAnchorIndices: number[] = [];
  if (!def.id.includes('_delta_') && count >= 6) {
    const mainEnd = Math.min(count - 1, estuaryStartIdx);
    const geoCumKm = new Float64Array(mainEnd + 1);
    for (let i = 1; i <= mainEnd; i++) {
      const a0 = vec3[(i - 1) * 3], a1 = vec3[(i - 1) * 3 + 1], a2 = vec3[(i - 1) * 3 + 2];
      const b0 = vec3[i * 3], b1 = vec3[i * 3 + 1], b2 = vec3[i * 3 + 2];
      geoCumKm[i] = geoCumKm[i - 1] + Math.hypot(b0 - a0, b1 - a1, b2 - a2) * 6371;
    }
    const totalKm = geoCumKm[mainEnd];
    const targets = def.tier >= 3 || totalKm >= 520 ? [0.30, 0.68] : [0.50];
    for (let ti = 0; ti < targets.length; ti++) {
      const targetKm = targets[ti] * totalKm;
      const winKm = Math.max(24, totalKm * 0.06);
      let bestIdx = Math.max(2, Math.min(mainEnd - 2, Math.round(targets[ti] * mainEnd)));
      let bestScore = Infinity;
      for (let i = 2; i <= mainEnd - 2; i++) {
        const dKm = Math.abs(geoCumKm[i] - targetKm);
        if (dKm > winKm) continue;
        // Prefer lowest local curvature (smooth river bend away from sharp hairpins)
        const cosL = Math.max(0.25, Math.cos(lonLat[i * 2 + 1] * DEG2RAD));
        const dx0 = (lonLat[i * 2] - lonLat[(i - 2) * 2]) * cosL;
        const dy0 = lonLat[i * 2 + 1] - lonLat[(i - 2) * 2 + 1];
        const dx1 = (lonLat[(i + 2) * 2] - lonLat[i * 2]) * cosL;
        const dy1 = lonLat[(i + 2) * 2 + 1] - lonLat[i * 2 + 1];
        const l0 = Math.hypot(dx0, dy0) || 1;
        const l1 = Math.hypot(dx1, dy1) || 1;
        const bend = 1 - (dx0 * dx1 + dy0 * dy1) / (l0 * l1);
        const score = bend * 3.0 + (dKm / winKm) * 0.35;
        if (score < bestScore) {
          bestScore = score;
          bestIdx = i;
        }
      }
      if (labelAnchorIndices.length === 0 || Math.abs(bestIdx - labelAnchorIndices[0]) >= 5) {
        labelAnchorIndices.push(bestIdx);
      }
    }
  }

  return {
    id: def.id,
    tier: def.tier,
    mouth: def.mouth,
    lonLat,
    vec3,
    widths,
    count,
    estuaryStartIdx,
    minLon,
    maxLon,
    minLat,
    maxLat,
    midVec: [sx / mLen, sy / mLen, sz / mLen],
    labelAnchorIndices,
  };
}

/** Generates a seamless split-and-rejoin river-island channel directly from its parent river polyline. */
function buildRiverBraid(
  parent: BakedRiver,
  spec: BraidSpec,
  isOcean?: ((lon: number, lat: number) => boolean) | null,
): BakedBraid | null {
  if (parent.count < 8) return null;
  const i0 = Math.max(1, Math.floor(spec.tStart * (parent.count - 1)));
  const i1 = Math.min(parent.count - 2, Math.ceil(spec.tEnd * (parent.count - 1)));
  const count = i1 - i0 + 1;
  if (count < 3) return null;
  const bowCap = Math.min(spec.bowDeg, 0.12);

  const lonLat = new Float32Array(count * 2);
  const vec3 = new Float32Array(count * 3);
  let minLon = Infinity;
  let maxLon = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  let sx = 0;
  let sy = 0;
  let sz = 0;

  for (let k = 0; k < count; k++) {
    const idx = i0 + k;
    const u = k / (count - 1);
    const pLon = parent.lonLat[idx * 2];
    const pLat = parent.lonLat[idx * 2 + 1];

    const pPrev = Math.max(0, idx - 1);
    const pNext = Math.min(parent.count - 1, idx + 1);
    const cosLat = Math.max(0.25, Math.cos(pLat * DEG2RAD));
    const dx = (parent.lonLat[pNext * 2] - parent.lonLat[pPrev * 2]) * cosLat;
    const dy = parent.lonLat[pNext * 2 + 1] - parent.lonLat[pPrev * 2 + 1];
    const len = Math.hypot(dx, dy) || 1;
    const nx = (-dy / len) * spec.side;
    const ny = (dx / len) * spec.side;

    // Smooth island arch: strictly 0 at split (u=0) and rejoin (u=1) for seamless union
    const bow = bowCap * Math.pow(Math.sin(Math.PI * u), 0.88);
    const lon = pLon + (nx * bow) / cosLat;
    const lat = pLat + ny * bow;

    // Skip any braid whose bowed channel would stray over open sea (off-river)
    if (isOcean && u > 0.04 && u < 0.96 && isOcean(lon, lat)) return null;

    lonLat[k * 2] = lon;
    lonLat[k * 2 + 1] = lat;
    if (lon < minLon) minLon = lon;
    if (lon > maxLon) maxLon = lon;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;

    const v = lonLatToVec3(lon, lat);
    vec3[k * 3] = v[0];
    vec3[k * 3 + 1] = v[1];
    vec3[k * 3 + 2] = v[2];
    sx += v[0];
    sy += v[1];
    sz += v[2];
  }

  const mLen = Math.hypot(sx, sy, sz) || 1;
  return {
    lonLat,
    vec3,
    count,
    widthScale: spec.widthScale,
    minLon,
    maxLon,
    minLat,
    maxLat,
    midVec: [sx / mLen, sy / mLen, sz / mLen],
  };
}

/** Generates 2 delicate braided distributary forks fanning from a major river's delta into sea. */
function buildDeltaBranches(
  main: BakedRiver,
  isOcean: ((lon: number, lat: number) => boolean) | null,
): BakedRiver[] {
  if (main.count < 10) return [];
  const branches: BakedRiver[] = [];
  const startIdx = Math.max(2, Math.floor(main.count * 0.88));
  const endIdx = main.count - 1;
  const x0 = main.lonLat[startIdx * 2];
  const y0 = main.lonLat[startIdx * 2 + 1];
  const x1 = main.lonLat[endIdx * 2];
  const y1 = main.lonLat[endIdx * 2 + 1];
  const cosLat = Math.max(0.3, Math.cos(((y0 + y1) * 0.5) * DEG2RAD));
  const dx = (x1 - x0) * cosLat;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy);
  if (len < 0.05) return [];

  const baseAngle = Math.atan2(dy, dx);
  for (const sign of [-1, 1]) {
    const spread = sign * 0.42;
    const ang = baseAngle + spread;
    const midX = x0 + (Math.cos(baseAngle + spread * 0.55) * len * 0.55) / cosLat;
    const midY = y0 + Math.sin(baseAngle + spread * 0.55) * len * 0.55;
    const tipX = x0 + (Math.cos(ang) * len * 1.05) / cosLat;
    const tipY = y0 + Math.sin(ang) * len * 1.05;
    let coords: Array<[number, number]> = [
      [x0, y0],
      [midX, midY],
      [tipX, tipY],
    ];
    if (main.mouth === 'sea' && isOcean) {
      coords = extendRiverToSea(coords, 2, isOcean);
    }
    branches.push(
      bakeSmoothRiver(
        {
          id: `${main.id}_delta_${sign > 0 ? 'a' : 'b'}`,
          tier: 2,
          mouth: main.mouth,
          coords,
        },
        4,
      ),
    );
  }
  return branches;
}

/** Smooth closed Catmull-Rom spline for organic European lake & Dutch inland sea coastlines. */
function bakeSmoothLake(def: RawLakeDef, stepsPerEdge: number): BakedLake {
  const pts = def.ring;
  const n = pts.length;
  const count = n * stepsPerEdge;
  const lonLat = new Float32Array(count * 2);
  const vec3 = new Float32Array(count * 3);

  let minLon = Infinity;
  let maxLon = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  let sx = 0;
  let sy = 0;
  let sz = 0;
  let outIdx = 0;

  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    for (let s = 0; s < stepsPerEdge; s++) {
      const t = s / stepsPerEdge;
      const t2 = t * t;
      const t3 = t2 * t;
      const lon =
        0.5 *
        (2 * p1[0] +
          (-p0[0] + p2[0]) * t +
          (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
          (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const lat =
        0.5 *
        (2 * p1[1] +
          (-p0[1] + p2[1]) * t +
          (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
          (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);

      lonLat[outIdx * 2] = lon;
      lonLat[outIdx * 2 + 1] = lat;
      if (lon < minLon) minLon = lon;
      if (lon > maxLon) maxLon = lon;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;

      const v = lonLatToVec3(lon, lat);
      vec3[outIdx * 3] = v[0];
      vec3[outIdx * 3 + 1] = v[1];
      vec3[outIdx * 3 + 2] = v[2];
      sx += v[0];
      sy += v[1];
      sz += v[2];
      outIdx++;
    }
  }

  const mLen = Math.hypot(sx, sy, sz) || 1;
  return {
    id: def.id,
    major: def.major,
    lonLat,
    vec3,
    count,
    minLon,
    maxLon,
    minLat,
    maxLat,
    midVec: [sx / mLen, sy / mLen, sz / mLen],
  };
}

/** Fast 4-corner + center projected bounding-box viewport cull. */
function isBboxOffscreen(
  project: (lon: number, lat: number) => [number, number] | null,
  minLon: number,
  maxLon: number,
  minLat: number,
  maxLat: number,
  vpW: number,
  vpH: number,
  pad: number,
): boolean {
  const midLon = (minLon + maxLon) * 0.5;
  const midLat = (minLat + maxLat) * 0.5;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let any = false;

  const samples: Array<[number, number]> = [
    [minLon, minLat],
    [maxLon, minLat],
    [minLon, maxLat],
    [maxLon, maxLat],
    [midLon, midLat],
  ];
  for (let i = 0; i < 5; i++) {
    const p = project(samples[i][0], samples[i][1]);
    if (!p || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) continue;
    any = true;
    if (p[0] < minX) minX = p[0];
    if (p[0] > maxX) maxX = p[0];
    if (p[1] < minY) minY = p[1];
    if (p[1] > maxY) maxY = p[1];
  }
  if (!any) return true;
  return maxX < -pad || minX > vpW + pad || maxY < -pad || minY > vpH + pad;
}

export interface LakeLabelMeta {
  id: string;
  major: boolean;
  lon: number;
  lat: number;
  midVec: [number, number, number];
  /** Principal-axis curved spine inside the lake polygon (lon, lat). */
  p0: [number, number];
  p1: [number, number];
  p2: [number, number];
  /** Approximate angular span along principal axis in degrees (in tangent space). */
  spanDeg: number;
}

/**
 * Multi-tier European hydrography & inland lake renderer:
 *  - 40 luminous European lakes & historical Flooded Netherlands waters
 *  - Variable geographic river width profiles (Dnieper floodplain/Khortytsia/liman, Danube Iron Gates, Rhine Lorelei)
 *  - 14 authentic split-and-rejoin river-island braids across Dnieper, Danube, Volga, Rhine, Vistula, Po, Loire & Elbe
 *  - Sea-reaching estuaries via `setOceanProbe(isOcean)` + 35.5° diorama tilt projection support.
 */
export class RiverRenderer {
  private readonly rawDefs: RawRiverDef[] = [];
  private readonly lakes: BakedLake[] = [];
  private rivers: BakedRiver[] = [];
  private braids: BakedBraid[] = [];
  private projX: Float32Array = new Float32Array(256);
  private projY: Float32Array = new Float32Array(256);
  private visMask: Uint8Array = new Uint8Array(256);
  private projStamp: Uint32Array = new Uint32Array(256);
  private curProjStamp = 0;
  private labelCumDist: Float32Array = new Float32Array(256);
  private readonly labelCharWidths: number[] = [];
  private readonly labelSprites: Array<ReturnType<typeof getOutlinedGlyphSprite>> = [];
  private arcSampleX = 0;
  private arcSampleY = 0;
  private placedLabelX: Float32Array = new Float32Array(64);
  private placedLabelY: Float32Array = new Float32Array(64);
  private placedLabelCount = 0;

  constructor(graphRivers: readonly { id: string; coords: Array<[number, number]> }[]) {
    const seen = new Set<string>();

    for (const lake of EUROPEAN_LAKES) {
      this.lakes.push(bakeSmoothLake(lake, lake.major ? 4 : 3));
    }

    for (const r of graphRivers) {
      if (!r.coords || r.coords.length < 2) continue;
      const key = r.id.toLowerCase();
      seen.add(key);
      const tier: RiverTier = MAJOR_TIER3_NAMES.has(key) ? 3 : 2;
      const mouth: RiverMouthKind = LAKE_MOUTH_GRAPH_RIVERS.has(key) ? 'lake' : 'sea';
      this.rawDefs.push({ id: r.id, tier, mouth, coords: r.coords.map((c) => [c[0], c[1]]) });
    }

    for (const extra of EXTRA_EUROPEAN_RIVERS) {
      const key = extra.id.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      this.rawDefs.push({
        id: extra.id,
        tier: extra.tier,
        mouth: extra.mouth,
        coords: extra.coords.map((c) => [c[0], c[1]]),
      });
    }

    this.rebakeRivers(null);
  }

  /** Exports all baked smooth rivers & braids for native WebGL2 animated water-shader rendering. */
  getGroundRiverPolylines(): Array<{
    tier: 1 | 2 | 3;
    isSeaMouth: boolean;
    estuaryStartT: number;
    points: Array<[number, number]>;
    widths: number[];
  }> {
    const out: Array<{
      tier: 1 | 2 | 3;
      isSeaMouth: boolean;
      estuaryStartT: number;
      points: Array<[number, number]>;
      widths: number[];
    }> = [];
    for (let r = 0; r < this.rivers.length; r++) {
      const rv = this.rivers[r];
      if (rv.count < 2) continue;
      const pts: Array<[number, number]> = new Array(rv.count);
      const ws: number[] = new Array(rv.count);
      for (let i = 0; i < rv.count; i++) {
        pts[i] = [rv.lonLat[i * 2], rv.lonLat[i * 2 + 1]];
        ws[i] = rv.widths[i] ?? 1.0;
      }
      out.push({
        tier: rv.tier,
        isSeaMouth: rv.mouth === 'sea',
        estuaryStartT: rv.count > 1 ? rv.estuaryStartIdx / (rv.count - 1) : 1.0,
        points: pts,
        widths: ws,
      });
    }
    for (let b = 0; b < this.braids.length; b++) {
      const br = this.braids[b];
      if (br.count < 2) continue;
      const pts: Array<[number, number]> = new Array(br.count);
      const ws: number[] = new Array(br.count);
      for (let i = 0; i < br.count; i++) {
        pts[i] = [br.lonLat[i * 2], br.lonLat[i * 2 + 1]];
        ws[i] = br.widthScale;
      }
      out.push({
        tier: 2,
        isSeaMouth: false,
        estuaryStartT: 1.0,
        points: pts,
        widths: ws,
      });
    }
    return out;
  }

  /**
   * Supplies an exact terrain ocean probe (e.g. from `ETM1` heightmap) so every coastal river
   * mouth marches cleanly into true sea water with a flared fading estuary.
   */
  setOceanProbe(
    isOcean: (lon: number, lat: number) => boolean,
    elevProbe?: ((lon: number, lat: number) => number | null) | null,
  ): void {
    this.rebakeRivers(isOcean, elevProbe ?? null);
  }

  private relaxRiverIntoValley(
    coords: readonly [number, number][],
    elevProbe: (lon: number, lat: number) => number | null,
    isOcean: ((lon: number, lat: number) => boolean) | null,
  ): Array<[number, number]> {
    if (coords.length < 3) return coords.map((p) => [p[0], p[1]]);
    const pts: Array<[number, number]> = coords.map((p) => [p[0], p[1]]);
    const n = pts.length;
    const sampleE = (lon: number, lat: number): number | null => elevProbe(lon, lat);

    // 5 downhill valley-seeking relaxation passes (slides interior ridge crossings smoothly off mountain summits!)
    const offsets = [-0.46, -0.34, -0.22, -0.12, -0.05, 0, 0.05, 0.12, 0.22, 0.34, 0.46];
    for (let pass = 0; pass < 5; pass++) {
      for (let i = 1; i < n - 1; i++) {
        const prev = pts[i - 1];
        const cur = pts[i];
        const next = pts[i + 1];
        const eCur = sampleE(cur[0], cur[1]);
        const ePrev = sampleE(prev[0], prev[1]);
        const eNext = sampleE(next[0], next[1]);
        if (eCur === null) continue;

        // Only redirect points that sit above the previous upstream sample (flowing uphill!) or protrude as a local mountain crest
        const uphill = ePrev !== null && eCur > ePrev + 4;
        const crest = ePrev !== null && eNext !== null && eCur > (ePrev + eNext) * 0.5 + 8;
        if (!uphill && !crest) continue;

        const cosL = Math.max(0.28, Math.cos(cur[1] * DEG2RAD));
        const dx = (next[0] - prev[0]) * cosL;
        const dy = next[1] - prev[1];
        const len = Math.hypot(dx, dy);
        if (len < 1e-4) continue;
        const px = -dy / len;
        const py = dx / len;

        let bestLon = cur[0];
        let bestLat = cur[1];
        let bestCost = eCur;
        for (let oi = 0; oi < offsets.length; oi++) {
          const d = offsets[oi];
          if (d === 0) continue;
          const tLon = cur[0] + (px * d) / cosL;
          const tLat = cur[1] + py * d;
          if (isOcean && isOcean(tLon, tLat)) continue;
          const te = sampleE(tLon, tLat);
          if (te === null) continue;
          // Mild lateral distance penalty keeps real geographic river corridors intact while escaping peaks!
          const cost = te + Math.abs(d) * 28.0;
          if (cost < bestCost - 1.5) {
            bestCost = cost;
            bestLon = tLon;
            bestLat = tLat;
          }
        }
        pts[i] = [cur[0] + (bestLon - cur[0]) * 0.72, cur[1] + (bestLat - cur[1]) * 0.72];
      }

      // Gentle curve smoothing so redirected valley rivers stay sinuous (never jagged)
      for (let i = 1; i < n - 1; i++) {
        const mx = (pts[i - 1][0] + pts[i + 1][0]) * 0.5;
        const my = (pts[i - 1][1] + pts[i + 1][1]) * 0.5;
        const candLon = pts[i][0] + (mx - pts[i][0]) * 0.16;
        const candLat = pts[i][1] + (my - pts[i][1]) * 0.16;
        const eOld = sampleE(pts[i][0], pts[i][1]);
        const eNew = sampleE(candLon, candLat);
        if (eOld === null || eNew === null || eNew <= eOld + 3) {
          pts[i] = [candLon, candLat];
        }
      }
    }

    return pts;
  }

  private rebakeRivers(
    isOcean: ((lon: number, lat: number) => boolean) | null,
    elevProbe: ((lon: number, lat: number) => number | null) | null = null,
  ): void {
    this.rivers = [];
    this.braids = [];
    let maxPts = 256;
    for (let l = 0; l < this.lakes.length; l++) {
      if (this.lakes[l].count > maxPts) maxPts = this.lakes[l].count;
    }

    const bakedByKey = new Map<string, BakedRiver>();
    const sorted = [...this.rawDefs].sort((a, b) => b.tier - a.tier);

    for (let i = 0; i < sorted.length; i++) {
      const def = sorted[i];
      let coords = def.coords;

      if (elevProbe && coords.length >= 3) {
        coords = this.relaxRiverIntoValley(coords, elevProbe, isOcean);
      }

      if (def.mouth === 'sea' && isOcean) {
        coords = extendRiverToSea(coords, def.tier, isOcean);
      } else if (def.mouth === 'river' && coords.length >= 2) {
        const end = coords[coords.length - 1];
        const snap = this.findNearestBakedPoint(end[0], end[1], 0.42, def.tier);
        if (snap) {
          coords = [...coords.slice(0, coords.length - 1), [snap.lon, snap.lat]];
        }
      }

      const steps = def.tier === 3 ? 9 : def.tier === 2 ? 7 : 5;
      const baked = bakeSmoothRiver({ ...def, coords }, steps);
      this.rivers.push(baked);
      bakedByKey.set(def.id.toLowerCase(), baked);
      if (baked.count > maxPts) maxPts = baked.count;

      if (def.tier === 3 && DELTA_RIVERS.has(def.id.toLowerCase())) {
        for (const br of buildDeltaBranches(baked, isOcean)) {
          this.rivers.push(br);
          if (br.count > maxPts) maxPts = br.count;
        }
      }
    }

    // Build all 14 split-and-rejoin river-island braids anchored seamlessly onto baked parent rivers
    for (let i = 0; i < RIVER_BRAIDS.length; i++) {
      const spec = RIVER_BRAIDS[i];
      const parent = bakedByKey.get(spec.parentKey);
      if (!parent) continue;
      const braid = buildRiverBraid(parent, spec, isOcean);
      if (braid) {
        this.braids.push(braid);
        if (braid.count > maxPts) maxPts = braid.count;
      }
    }

    if (maxPts > this.projX.length) {
      this.projX = new Float32Array(maxPts);
      this.projY = new Float32Array(maxPts);
      this.visMask = new Uint8Array(maxPts);
      this.projStamp = new Uint32Array(maxPts);
      this.curProjStamp = 0;
      this.labelCumDist = new Float32Array(maxPts);
    }
  }

  private findNearestBakedPoint(
    lon: number,
    lat: number,
    maxDistDeg: number,
    minTier: RiverTier,
  ): { lon: number; lat: number } | null {
    const cosLat = Math.max(0.25, Math.cos(lat * DEG2RAD));
    let bestD2 = maxDistDeg * maxDistDeg;
    let bestLon = 0;
    let bestLat = 0;
    let found = false;

    for (let r = 0; r < this.rivers.length; r++) {
      const rv = this.rivers[r];
      if (rv.tier < minTier) continue;
      if (
        lon < rv.minLon - maxDistDeg ||
        lon > rv.maxLon + maxDistDeg ||
        lat < rv.minLat - maxDistDeg ||
        lat > rv.maxLat + maxDistDeg
      ) {
        continue;
      }
      const ll = rv.lonLat;
      const cnt = rv.count;
      for (let i = 0; i < cnt; i++) {
        const rx = ll[i * 2];
        const ry = ll[i * 2 + 1];
        const dx = (rx - lon) * cosLat;
        const dy = ry - lat;
        const d2 = dx * dx + dy * dy;
        if (d2 < bestD2) {
          bestD2 = d2;
          bestLon = rx;
          bestLat = ry;
          found = true;
        }
      }
    }
    return found ? { lon: bestLon, lat: bestLat } : null;
  }

  /**
   * Finds the nearest baked major/regional river vertex (`tier >= 2`) within `maxDistDeg`
   * of `(lon, lat)` along with its local tangent angle in geographic `(lon*cosLat, lat)` space.
   */
  getNearestRiverPoint(
    lon: number,
    lat: number,
    maxDistDeg = 1.4,
  ): { lon: number; lat: number; angleRad: number } | null {
    const cosLat = Math.max(0.25, Math.cos(lat * DEG2RAD));
    let bestD2 = maxDistDeg * maxDistDeg;
    let bestLon = 0;
    let bestLat = 0;
    let bestAngle = 0;
    let found = false;

    for (let r = 0; r < this.rivers.length; r++) {
      const rv = this.rivers[r];
      if (rv.tier < 2) continue;
      if (
        lon < rv.minLon - maxDistDeg ||
        lon > rv.maxLon + maxDistDeg ||
        lat < rv.minLat - maxDistDeg ||
        lat > rv.maxLat + maxDistDeg
      ) {
        continue;
      }
      const ll = rv.lonLat;
      const cnt = rv.count;
      for (let i = 0; i < cnt; i++) {
        const rx = ll[i * 2];
        const ry = ll[i * 2 + 1];
        const dx = (rx - lon) * cosLat;
        const dy = ry - lat;
        const d2 = dx * dx + dy * dy;
        if (d2 < bestD2) {
          bestD2 = d2;
          bestLon = rx;
          bestLat = ry;
          const i0 = i > 0 ? i - 1 : i;
          const i1 = i + 1 < cnt ? i + 1 : i;
          const tx = (ll[i1 * 2] - ll[i0 * 2]) * cosLat;
          const ty = ll[i1 * 2 + 1] - ll[i0 * 2 + 1];
          bestAngle = Math.atan2(ty, tx);
          found = true;
        }
      }
    }

    return found ? { lon: bestLon, lat: bestLat, angleRad: bestAngle } : null;
  }

  /** Returns geographic centroids & principal-axis label curves for all 40 inland lakes. */
  getLakeLabelMetas(): LakeLabelMeta[] {
    const out: LakeLabelMeta[] = [];
    for (let l = 0; l < this.lakes.length; l++) {
      const lk = this.lakes[l];
      const ll = lk.lonLat;
      const cnt = lk.count;
      if (cnt < 3) continue;
      let sumLon = 0;
      let sumLat = 0;
      for (let i = 0; i < cnt; i++) {
        sumLon += ll[i * 2];
        sumLat += ll[i * 2 + 1];
      }
      const cLon = sumLon / cnt;
      const cLat = sumLat / cnt;
      const cosLat = Math.max(0.28, Math.cos(cLat * DEG2RAD));

      // Compute principal axis of the lake polygon in local tangent degrees
      let sxx = 0;
      let sxy = 0;
      let syy = 0;
      for (let i = 0; i < cnt; i++) {
        const dx = (ll[i * 2] - cLon) * cosLat;
        const dy = ll[i * 2 + 1] - cLat;
        sxx += dx * dx;
        sxy += dx * dy;
        syy += dy * dy;
      }
      const trace = sxx + syy;
      const diff = sxx - syy;
      const disc = Math.sqrt(diff * diff + 4 * sxy * sxy);
      const aniso = trace > 1e-6 ? disc / trace : 0;
      // Only tilt along major axis when the lake is meaningfully elongated (e.g. Balaton, Vattern, Saimaa)
      const angle = aniso < 0.24 ? 0 : 0.5 * Math.atan2(2 * sxy, diff);
      let ux = Math.cos(angle);
      let uy = Math.sin(angle);
      if (ux < 0) {
        ux = -ux;
        uy = -uy;
      }
      // Keep tilt gentle (<= 48 deg) so lake names always read effortlessly
      const maxTilt = 48 * DEG2RAD;
      const angClamped = Math.max(-maxTilt, Math.min(maxTilt, Math.atan2(uy, ux)));
      ux = Math.cos(angClamped);
      uy = Math.sin(angClamped);
      const px = -uy;
      const py = ux;

      let minT = Infinity;
      let maxT = -Infinity;
      for (let i = 0; i < cnt; i++) {
        const dx = (ll[i * 2] - cLon) * cosLat;
        const dy = ll[i * 2 + 1] - cLat;
        const t = dx * ux + dy * uy;
        if (t < minT) minT = t;
        if (t > maxT) maxT = t;
      }
      const halfSpan = Math.max(0.06, (maxT - minT) * 0.42);
      const arch = Math.min(0.14, halfSpan * 0.14);

      const p0: [number, number] = [
        cLon + (-halfSpan * ux) / cosLat,
        cLat + -halfSpan * uy,
      ];
      const p1: [number, number] = [
        cLon + (arch * px) / cosLat,
        cLat + arch * py,
      ];
      const p2: [number, number] = [
        cLon + (halfSpan * ux) / cosLat,
        cLat + halfSpan * uy,
      ];
      out.push({
        id: lk.id,
        major: lk.major,
        lon: cLon,
        lat: cLat,
        midVec: lk.midVec,
        p0,
        p1,
        p2,
        spanDeg: halfSpan * 2,
      });
    }
    return out;
  }

  /** Returns true if `(lon, lat)` falls inside any European lake or Dutch inland bay/water. */
  isInsideLake(lon: number, lat: number): boolean {
    for (let l = 0; l < this.lakes.length; l++) {
      const lk = this.lakes[l];
      if (lon < lk.minLon || lon > lk.maxLon || lat < lk.minLat || lat > lk.maxLat) {
        continue;
      }
      const ll = lk.lonLat;
      const cnt = lk.count;
      let inside = false;
      for (let i = 0, j = cnt - 1; i < cnt; j = i++) {
        const xi = ll[i * 2];
        const yi = ll[i * 2 + 1];
        const xj = ll[j * 2];
        const yj = ll[j * 2 + 1];
        const intersect =
          yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-12) + xi;
        if (intersect) inside = !inside;
      }
      if (inside) return true;
    }
    return false;
  }

  private drawLakes(
    ctx: CanvasRenderingContext2D,
    project: (lon: number, lat: number) => [number, number] | null,
    cx: number,
    cy: number,
    cz: number,
    zoomRatio: number,
    baseAlpha: number,
    washAlpha: number,
    vpW: number,
    vpH: number,
  ): void {
    const minorFade = clamp01((zoomRatio - 1.35) / 1.4);
    const px = this.projX;
    const py = this.projY;

    for (let l = 0; l < this.lakes.length; l++) {
      const lk = this.lakes[l];
      // Carved inland seas & major lakes are rendered natively by the WebGL2 shallow-water shader
      if (CARVED_IN_MESH_LAKES.has(lk.id)) continue;
      if (!lk.major && minorFade <= 0.02) continue;

      const midDot = lk.midVec[0] * cx + lk.midVec[1] * cy + lk.midVec[2] * cz;
      if (midDot < 0.02) continue;

      if (isBboxOffscreen(project, lk.minLon, lk.maxLon, lk.minLat, lk.maxLat, vpW, vpH, 70)) {
        continue;
      }

      const cnt = lk.count;
      const v3 = lk.vec3;
      const ll = lk.lonLat;
      let valid = true;

      for (let i = 0; i < cnt; i++) {
        const dot = v3[i * 3] * cx + v3[i * 3 + 1] * cy + v3[i * 3 + 2] * cz;
        if (dot <= 0.0) {
          valid = false;
          break;
        }
        const p = project(ll[i * 2], ll[i * 2 + 1]);
        if (!p || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) {
          valid = false;
          break;
        }
        px[i] = p[0];
        py[i] = p[1];
      }
      if (!valid) continue;

      const alpha = lk.major ? Math.min(1, baseAlpha * 1.12) : baseAlpha * minorFade;
      ctx.beginPath();
      ctx.moveTo(px[0], py[0]);
      for (let i = 1; i < cnt; i++) {
        ctx.lineTo(px[i], py[i]);
      }
      ctx.closePath();

      if (washAlpha > 0.03) {
        ctx.strokeStyle = `rgba(64, 88, 58, ${(0.20 * alpha).toFixed(3)})`;
        ctx.lineWidth = Math.min(4.0, 1.8 + zoomRatio * 0.25);
        ctx.stroke();
      }

      ctx.fillStyle = `rgba(39, 107, 140, ${(0.96 * alpha).toFixed(3)})`;
      ctx.fill();

      // Single crisp shoreline rim & ink edge (eliminates per-lake Skia ctx.clip() alpha-mask flushes!)
      ctx.strokeStyle = `rgba(77, 158, 184, ${(0.52 * alpha).toFixed(3)})`;
      ctx.lineWidth = Math.min(2.6, 1.0 + zoomRatio * 0.22);
      ctx.stroke();

      ctx.strokeStyle = `rgba(38, 32, 24, ${(0.56 * alpha).toFixed(3)})`;
      ctx.lineWidth = Math.min(1.4, 0.78 + zoomRatio * 0.08);
      ctx.stroke();
    }
  }

  /** Draws visible split-and-rejoin river-island braids cleanly matched to parent river watercolor. */
  private drawBraids(
    ctx: CanvasRenderingContext2D,
    project: (lon: number, lat: number) => [number, number] | null,
    cx: number,
    cy: number,
    cz: number,
    zoomRatio: number,
    baseAlpha: number,
    zoomWidthScale: number,
    vpW: number,
    vpH: number,
  ): void {
    const braidFade = clamp01((zoomRatio - 2.1) / 1.4);
    if (braidFade <= 0.02) return;

    const alpha = baseAlpha * braidFade * 0.94;
    const px = this.projX;
    const py = this.projY;
    const vis = this.visMask;

    for (let b = 0; b < this.braids.length; b++) {
      const br = this.braids[b];
      const midDot = br.midVec[0] * cx + br.midVec[1] * cy + br.midVec[2] * cz;
      if (midDot < -0.2) continue;
      if (isBboxOffscreen(project, br.minLon, br.maxLon, br.minLat, br.maxLat, vpW, vpH, 60)) {
        continue;
      }

      const cnt = br.count;
      const v3 = br.vec3;
      const ll = br.lonLat;
      let any = false;
      for (let i = 0; i < cnt; i++) {
        const dot = v3[i * 3] * cx + v3[i * 3 + 1] * cy + v3[i * 3 + 2] * cz;
        if (dot > RIVER_DOT_MIN) {
          const p = project(ll[i * 2], ll[i * 2 + 1]);
          if (p && Number.isFinite(p[0]) && Number.isFinite(p[1])) {
            px[i] = p[0];
            py[i] = p[1];
            vis[i] = 1;
            any = true;
            continue;
          }
        }
        vis[i] = 0;
      }
      if (!any) continue;

      const w = Math.max(0.85, 2.2 * br.widthScale * zoomWidthScale);
      ctx.beginPath();
      let drawing = false;
      let prevX = 0;
      let prevY = 0;
      for (let i = 0; i < cnt; i++) {
        if (vis[i] === 0 || !isNearViewport(px[i], py[i], vpW, vpH)) {
          drawing = false;
          continue;
        }
        if (drawing && Math.hypot(px[i] - prevX, py[i] - prevY) > RIVER_JUMP_PX) {
          drawing = false;
        }
        if (!drawing) {
          ctx.moveTo(px[i], py[i]);
          drawing = true;
        } else {
          ctx.lineTo(px[i], py[i]);
        }
        prevX = px[i];
        prevY = py[i];
      }

      // Earthen bank rim -> cerulean channel -> aqua inner -> sunlit shimmer
      ctx.strokeStyle = `rgba(46, 38, 28, ${(0.40 * alpha).toFixed(3)})`;
      ctx.lineWidth = w + 1.05;
      ctx.stroke();

      ctx.strokeStyle = `rgba(38, 95, 122, ${(0.92 * alpha).toFixed(3)})`;
      ctx.lineWidth = w;
      ctx.stroke();

      ctx.strokeStyle = `rgba(68, 140, 166, ${(0.82 * alpha).toFixed(3)})`;
      ctx.lineWidth = w * 0.66;
      ctx.stroke();

      ctx.strokeStyle = `rgba(206, 234, 242, ${(0.40 * alpha).toFixed(3)})`;
      ctx.lineWidth = Math.max(0.35, w * 0.26);
      ctx.stroke();
    }
  }

  /** Draws all visible lakes, river-island braids & 3-tier rivers (supports 35.5° diorama tilt via `projectPoint`). */
  draw(
    ctx: CanvasRenderingContext2D,
    projection: GeoProjection,
    camVec: [number, number, number],
    zoomRatio: number,
    lensActive: boolean,
    timeSec: number,
    projectPoint?: (lon: number, lat: number) => [number, number] | null,
    skipLabels = false,
    webglRiversActive = false,
  ): void {
    const cx = camVec[0];
    const cy = camVec[1];
    const cz = camVec[2];

    const project = projectPoint ?? ((lon: number, lat: number) => projection([lon, lat]));

    const tr = projection.translate();
    const vpW = Math.max(320, tr[0] * 2);
    const vpH = Math.max(240, tr[1] * 2);

    const baseAlpha = lensActive ? 0.34 : clamp01(0.48 + (zoomRatio - 1.0) * 0.22);
    const tier2Fade = clamp01((zoomRatio - 2.05) / 1.5);
    const tier1Fade = clamp01((zoomRatio - 3.95) / 1.8);
    const washAlpha = clamp01((zoomRatio - 1.9) / 2.2) * baseAlpha;
    const glintAlpha = clamp01((zoomRatio - 3.9) / 2.2) * baseAlpha;
    const zoomWidthScale = Math.min(2.65, 0.72 + Math.pow(Math.max(0, zoomRatio - 0.8), 0.56) * 0.56);

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Draw inland lakes & Dutch waters FIRST so rivers connect seamlessly
    this.drawLakes(ctx, project, cx, cy, cz, zoomRatio, baseAlpha, washAlpha, vpW, vpH);

    const px = this.projX;
    const py = this.projY;
    const vis = this.visMask;

    // 1. Batched single-path pass for ALL visible Tier 1 small streams/creeks (skipped when WebGL2 animated river shader is active!)
    if (!webglRiversActive && tier1Fade > 0.02) {
      const alpha1 = baseAlpha * tier1Fade * 0.86;
      const streamW = Math.max(0.55, 2.4 * 0.36 * zoomWidthScale);
      ctx.beginPath();
      let anyStream = false;

      for (let r = 0; r < this.rivers.length; r++) {
        const rv = this.rivers[r];
        if (rv.tier !== 1) continue;
        const midDot = rv.midVec[0] * cx + rv.midVec[1] * cy + rv.midVec[2] * cz;
        if (midDot < -0.2) continue;
        if (isBboxOffscreen(project, rv.minLon, rv.maxLon, rv.minLat, rv.maxLat, vpW, vpH, 50)) {
          continue;
        }
        const cnt = rv.count;
        const v3 = rv.vec3;
        const ll = rv.lonLat;
        let drawing = false;
        let prevSx = 0;
        let prevSy = 0;
        for (let i = 0; i < cnt; i++) {
          const dot = v3[i * 3] * cx + v3[i * 3 + 1] * cy + v3[i * 3 + 2] * cz;
          if (dot > RIVER_DOT_MIN) {
            const p = project(ll[i * 2], ll[i * 2 + 1]);
            if (
              p &&
              Number.isFinite(p[0]) &&
              Number.isFinite(p[1]) &&
              isNearViewport(p[0], p[1], vpW, vpH)
            ) {
              if (drawing && Math.hypot(p[0] - prevSx, p[1] - prevSy) > RIVER_JUMP_PX) {
                drawing = false;
              }
              if (!drawing) {
                ctx.moveTo(p[0], p[1]);
                drawing = true;
              } else {
                ctx.lineTo(p[0], p[1]);
              }
              prevSx = p[0];
              prevSy = p[1];
              anyStream = true;
              continue;
            }
          }
          drawing = false;
        }
      }

      if (anyStream) {
        ctx.strokeStyle = `rgba(46, 38, 28, ${(0.28 * alpha1).toFixed(3)})`;
        ctx.lineWidth = streamW + 0.6;
        ctx.stroke();
        ctx.strokeStyle = `rgba(62, 136, 162, ${(0.88 * alpha1).toFixed(3)})`;
        ctx.lineWidth = streamW;
        ctx.stroke();
      }
    }

    // 2. Draw split-and-rejoin river-island braids right beneath main river channels (skipped when WebGL2 handles them)
    if (!webglRiversActive) {
      this.drawBraids(ctx, project, cx, cy, cz, zoomRatio, baseAlpha, zoomWidthScale, vpW, vpH);
    }

    this.placedLabelCount = 0;

    // 3. Tier 3 Major & Tier 2 Regional rivers with variable geographic widths & clean coastal mouths
    if (webglRiversActive && (lensActive || skipLabels || zoomRatio < 5.2)) {
      ctx.restore();
      return;
    }
    for (let r = 0; r < this.rivers.length; r++) {
      const rv = this.rivers[r];
      const tier = rv.tier;
      if (tier === 1) continue;
      if (tier === 2 && tier2Fade <= 0.02) continue;
      if (webglRiversActive && (rv.labelAnchorIndices.length === 0 || (tier === 2 && zoomRatio < 8.0))) continue;

      const midDot = rv.midVec[0] * cx + rv.midVec[1] * cy + rv.midVec[2] * cz;
      if (midDot < -0.35) continue;

      if (!webglRiversActive && isBboxOffscreen(project, rv.minLon, rv.maxLon, rv.minLat, rv.maxLat, vpW, vpH, 90)) {
        continue;
      }

      const cnt = rv.count;
      const v3 = rv.vec3;
      const ll = rv.lonLat;
      const mainEnd = rv.mouth === 'sea' ? Math.min(cnt - 1, rv.estuaryStartIdx + 1) : cnt - 1;
      let anyVisible = false;

      if (webglRiversActive) {
        // WebGL2 renders all 3D river channels; Canvas 2D only needs local curve windows around visible label anchors.
        let stamp = ++this.curProjStamp;
        if (stamp >= 0x7fffffff) {
          this.projStamp.fill(0);
          stamp = 1;
          this.curProjStamp = 1;
        }
        const anchors = rv.labelAnchorIndices;
        for (let si = 0; si < anchors.length; si++) {
          const anchorIdx = anchors[si];
          if (anchorIdx <= 1 || anchorIdx >= mainEnd - 1) continue;
          const aDot = v3[anchorIdx * 3] * cx + v3[anchorIdx * 3 + 1] * cy + v3[anchorIdx * 3 + 2] * cz;
          if (aDot <= RIVER_DOT_MIN) continue;
          const ap = project(ll[anchorIdx * 2], ll[anchorIdx * 2 + 1]);
          if (
            !ap ||
            !Number.isFinite(ap[0]) ||
            !Number.isFinite(ap[1]) ||
            ap[0] < 22 ||
            ap[0] > vpW - 22 ||
            ap[1] < 52 ||
            ap[1] > vpH - 48
          ) {
            continue;
          }

          const winStart = anchorIdx > 14 ? anchorIdx - 14 : 0;
          const winEnd = anchorIdx + 14 < mainEnd ? anchorIdx + 14 : mainEnd;
          if (winStart > 0 && this.projStamp[winStart - 1] !== stamp) {
            vis[winStart - 1] = 0;
          }
          if (winEnd < mainEnd && this.projStamp[winEnd + 1] !== stamp) {
            vis[winEnd + 1] = 0;
          }
          px[anchorIdx] = ap[0];
          py[anchorIdx] = ap[1];
          vis[anchorIdx] = 1;
          this.projStamp[anchorIdx] = stamp;

          for (let i = winStart; i <= winEnd; i++) {
            if (this.projStamp[i] === stamp) continue;
            this.projStamp[i] = stamp;
            const dot = v3[i * 3] * cx + v3[i * 3 + 1] * cy + v3[i * 3 + 2] * cz;
            if (dot > RIVER_DOT_MIN) {
              const p = project(ll[i * 2], ll[i * 2 + 1]);
              if (
                p &&
                Number.isFinite(p[0]) &&
                Number.isFinite(p[1]) &&
                isNearViewport(p[0], p[1], vpW, vpH)
              ) {
                px[i] = p[0];
                py[i] = p[1];
                vis[i] = 1;
                continue;
              }
            }
            vis[i] = 0;
          }
          anyVisible = true;
        }
        if (!anyVisible) continue;
      } else {
        for (let i = 0; i < cnt; i++) {
          const dot = v3[i * 3] * cx + v3[i * 3 + 1] * cy + v3[i * 3 + 2] * cz;
          if (dot > RIVER_DOT_MIN) {
            const p = project(ll[i * 2], ll[i * 2 + 1]);
            if (
              p &&
              Number.isFinite(p[0]) &&
              Number.isFinite(p[1]) &&
              isNearViewport(p[0], p[1], vpW, vpH)
            ) {
              px[i] = p[0];
              py[i] = p[1];
              vis[i] = 1;
              anyVisible = true;
              continue;
            }
          }
          vis[i] = 0;
        }
        if (!anyVisible) continue;
      }

      const isTier2 = tier === 2;
      const alpha = isTier2 ? baseAlpha * tier2Fade * 0.96 : baseAlpha;
      // Total War: Warhammer III carved heroic river channels (bold lush waterways with soft recessed valley banks!)
      const closeRiverBoost = Math.min(2.15, 1.0 + Math.max(0, zoomRatio - 5.0) * 0.032);
      const mouthW = (isTier2 ? 2.85 * 0.72 : 3.25) * zoomWidthScale * closeRiverBoost;
      const headW = (isTier2 ? 0.82 : 1.08) * Math.min(3.1, 0.85 + zoomWidthScale * 0.62) * Math.sqrt(closeRiverBoost);
      const segs = isTier2 ? 8 : 16;
      const ws = rv.widths;

      if (!webglRiversActive) {
        // 1. Broad soft carved valley-bank depression wash (seats rivers naturally INTO terrain!)
        if (washAlpha > 0.02) {
          ctx.strokeStyle = `rgba(32, 54, 42, ${(0.28 * (isTier2 ? tier2Fade * 0.8 : 1) * washAlpha).toFixed(3)})`;
          this.strokeTapered(ctx, px, py, vis, ws, mainEnd + 1, segs, headW * 2.5 + 2.2, mouthW * 2.25 + 3.4, 0);
        }

        // 2. Sculpted dark stone/earth river embankment rim
        ctx.strokeStyle = `rgba(38, 34, 28, ${(0.52 * alpha).toFixed(3)})`;
        this.strokeTapered(ctx, px, py, vis, ws, mainEnd + 1, segs, headW + 1.35, mouthW + 2.1, 0);

        // 3. Deep glacial-cobalt riverbed water
        ctx.strokeStyle = `rgba(24, 78, 108, ${(0.96 * alpha).toFixed(3)})`;
        this.strokeTapered(ctx, px, py, vis, ws, mainEnd + 1, segs, headW, mouthW, 0);

        // 4. Sunlit emerald-turquoise midstream channel
        ctx.strokeStyle = `rgba(56, 138, 168, ${(0.90 * alpha).toFixed(3)})`;
        this.strokeTapered(ctx, px, py, vis, ws, mainEnd + 1, segs, headW * 0.66, mouthW * 0.70, 0);

        // 5. Crisp sparkling sunlit water crest offset toward NW sun
        if (zoomRatio >= 1.8) {
          ctx.strokeStyle = `rgba(218, 242, 250, ${(0.54 * alpha).toFixed(3)})`;
          this.strokeTapered(
            ctx,
            px,
            py,
            vis,
            ws,
            mainEnd + 1,
            segs,
            Math.max(0.40, headW * 0.34),
            Math.max(0.75, mouthW * 0.32),
            -Math.min(1.1, mouthW * 0.17),
          );
        }

        if (rv.mouth === 'sea' && rv.estuaryStartIdx < cnt - 1) {
          const endScale = ws[Math.min(ws.length - 1, rv.estuaryStartIdx)] ?? 1.0;
          this.strokeEstuaryFade(ctx, px, py, vis, rv.estuaryStartIdx, cnt - 1, mouthW * endScale, alpha);
        }

        if (glintAlpha > 0.04 && !isTier2) {
          ctx.setLineDash([4.5, 9.5]);
          ctx.lineDashOffset = -timeSec * 4.5;
          ctx.strokeStyle = `rgba(232, 246, 250, ${(0.36 * glintAlpha).toFixed(3)})`;
          this.strokeTapered(
            ctx,
            px,
            py,
            vis,
            ws,
            mainEnd + 1,
            segs,
            0.35,
            Math.max(0.65, mouthW * 0.24),
            0,
          );
          ctx.setLineDash([]);
          ctx.lineDashOffset = 0;
        }
      }

      // Curved cartographic river name pinned strictly to FIXED geographic anchor stations (ZERO jumping on pan!)
      // Strictly zoom-gated per GSG hierarchy: far/mid belongs to realms & capitals; rivers label at close valley zoom.
      if (!lensActive && !skipLabels && rv.labelAnchorIndices.length > 0) {
        if (!isTier2 && zoomRatio >= 5.2) {
          const lblAlpha = clamp01((zoomRatio - 5.2) / 1.6) * 0.84;
          const fontSize = Math.max(10, Math.min(13.5, 8.8 + zoomRatio * 0.34));
          this.drawCurvedRiverLabel(ctx, rv, px, py, vis, mainEnd + 1, vpW, vpH, fontSize, lblAlpha, zoomRatio);
        } else if (isTier2 && zoomRatio >= 8.0) {
          const lblAlpha = clamp01((zoomRatio - 8.0) / 2.0) * 0.78;
          const fontSize = Math.max(9.5, Math.min(11.5, 7.6 + zoomRatio * 0.24));
          this.drawCurvedRiverLabel(ctx, rv, px, py, vis, mainEnd + 1, vpW, vpH, fontSize, lblAlpha, zoomRatio);
        }
      }
    }

    ctx.restore();
  }

  private sampleArcAt(
    px: Float32Array,
    py: Float32Array,
    cum: Float32Array,
    runStart: number,
    spanCount: number,
    totalPx: number,
    d: number,
  ): void {
    const dc = d < 0 ? 0 : d > totalPx ? totalPx : d;
    let seg = 0;
    while (seg < spanCount - 2 && cum[seg + 1] < dc) seg++;
    const l0 = cum[seg];
    const l1 = cum[seg + 1];
    const t = l1 > l0 + 1e-4 ? (dc - l0) / (l1 - l0) : 0;
    const i0 = runStart + seg;
    const i1 = i0 + 1;
    this.arcSampleX = px[i0] + (px[i1] - px[i0]) * t;
    this.arcSampleY = py[i0] + (py[i1] - py[i0]) * t;
  }

  /**
   * Renders a river's cartographic name curved character-by-character centered strictly on its
   * precomputed FIXED geographic anchor station(s) — NEVER shifts or jumps when panning!
   */
  private drawCurvedRiverLabel(
    ctx: CanvasRenderingContext2D,
    rv: BakedRiver,
    px: Float32Array,
    py: Float32Array,
    vis: Uint8Array,
    cnt: number,
    vpW: number,
    vpH: number,
    fontSize: number,
    alpha: number,
    zoomRatio: number,
  ): void {
    if (alpha <= 0.05 || cnt < 4 || rv.labelAnchorIndices.length === 0) return;
    const label = rv.id === 'AmstelVecht' ? 'Amstel' : rv.id;

    const fontBucket = Math.max(8, Math.round(fontSize));
    const glyphScale = fontSize / fontBucket;
    const charSpacing = fontSize * 0.14;
    let totalTextW = 0;
    const charWidths = this.labelCharWidths;
    const sprites = this.labelSprites;
    charWidths.length = label.length;
    sprites.length = label.length;
    let fallbackFontSet = false;
    for (let c = 0; c < label.length; c++) {
      const sp = getOutlinedGlyphSprite(label[c], fontBucket, 'river');
      sprites[c] = sp;
      let cw: number;
      if (sp) {
        cw = sp.advance * glyphScale;
      } else {
        if (!fallbackFontSet) {
          ctx.font = `italic 600 ${fontBucket}px "Crimson Pro", Georgia, serif`;
          fallbackFontSet = true;
        }
        cw = ctx.measureText(label[c]).width;
      }
      charWidths[c] = cw;
      totalTextW += cw;
      if (c + 1 < label.length) totalTextW += charSpacing;
    }

    const padX = 22;
    const padTop = 52;
    const padBot = 48;

    let placedForThisRiver = 0;
    const maxForThisRiver = zoomRatio < 9.5 ? 1 : rv.labelAnchorIndices.length;
    let fallbackStyleSet = false;

    for (let si = 0; si < rv.labelAnchorIndices.length && placedForThisRiver < maxForThisRiver; si++) {
      const anchorIdx = rv.labelAnchorIndices[si];
      if (anchorIdx <= 1 || anchorIdx >= cnt - 2 || vis[anchorIdx] !== 1) continue;

      const anchorX = px[anchorIdx];
      const anchorY = py[anchorIdx];
      // Skip off-screen stations cleanly WITHOUT sliding them along the river!
      if (anchorX < padX || anchorX > vpW - padX || anchorY < padTop || anchorY > vpH - padBot) {
        continue;
      }

      // Find contiguous front-hemisphere visible run around fixed anchorIdx (NEVER clipped to viewport!)
      let runStart = anchorIdx;
      while (runStart > 0 && vis[runStart - 1] === 1) runStart--;
      let runEnd = anchorIdx;
      while (runEnd < cnt - 1 && vis[runEnd + 1] === 1) runEnd++;

      const spanCount = runEnd - runStart + 1;
      if (spanCount < 4) continue;
      if (spanCount > this.labelCumDist.length) {
        this.labelCumDist = new Float32Array(spanCount);
      }
      const cum = this.labelCumDist;
      cum[0] = 0;
      for (let k = 1; k < spanCount; k++) {
        const i0 = runStart + k - 1;
        const i1 = runStart + k;
        cum[k] = cum[k - 1] + Math.hypot(px[i1] - px[i0], py[i1] - py[i0]);
      }
      const totalPx = cum[spanCount - 1];
      if (totalPx < totalTextW * 1.15) continue;

      // Pin label center strictly to the fixed geographic anchor's arc-length position!
      const anchorD = cum[anchorIdx - runStart];
      const spanStartD = anchorD - totalTextW * 0.5;
      const spanEndD = anchorD + totalTextW * 0.5;
      if (spanStartD < 0 || spanEndD > totalPx) continue;

      this.sampleArcAt(px, py, cum, runStart, spanCount, totalPx, spanStartD);
      const startX = this.arcSampleX;
      const startY = this.arcSampleY;
      this.sampleArcAt(px, py, cum, runStart, spanCount, totalPx, spanEndD);
      const endX = this.arcSampleX;
      const endY = this.arcSampleY;
      // Skip if either end of the fixed text span extends well outside the screen
      if (
        startX < -16 || startX > vpW + 16 || startY < 24 || startY > vpH - 20 ||
        endX < -16 || endX > vpW + 16 || endY < 24 || endY > vpH - 20
      ) {
        continue;
      }

      // Proximity guard so confluent rivers or close stations never stamp overlapping text
      let overlaps = false;
      for (let p = 0; p < this.placedLabelCount; p++) {
        const dx = this.placedLabelX[p] - anchorX;
        const dy = this.placedLabelY[p] - anchorY;
        if (dx * dx + dy * dy < 58 * 58) {
          overlaps = true;
          break;
        }
      }
      if (overlaps) continue;
      placedForThisRiver++;
      if (this.placedLabelCount < this.placedLabelX.length) {
        this.placedLabelX[this.placedLabelCount] = anchorX;
        this.placedLabelY[this.placedLabelCount] = anchorY;
        this.placedLabelCount++;
      }

      // Natural reading orientation: vertical rivers bottom-to-top, horizontal/diagonal rivers left-to-right
      const netDx = endX - startX;
      const netDy = endY - startY;
      const reverse = Math.abs(netDx) < Math.abs(netDy) * 0.35 ? netDy > 0 : netDx < 0;

      let cursor = 0;
      const prevAlpha = ctx.globalAlpha;
      ctx.globalAlpha = prevAlpha * alpha;
      const baseTf = ctx.getTransform();
      const tanStep = Math.min(7, totalPx * 0.12);
      for (let c = 0; c < label.length; c++) {
        const cw = charWidths[c];
        const centerOffset = cursor + cw * 0.5;
        cursor += cw + charSpacing;

        const d = reverse ? spanEndD - centerOffset : spanStartD + centerOffset;
        this.sampleArcAt(px, py, cum, runStart, spanCount, totalPx, d);
        const gx = this.arcSampleX;
        const gy = this.arcSampleY;
        this.sampleArcAt(px, py, cum, runStart, spanCount, totalPx, reverse ? d + tanStep : d - tanStep);
        const ax = this.arcSampleX;
        const ay = this.arcSampleY;
        this.sampleArcAt(px, py, cum, runStart, spanCount, totalPx, reverse ? d - tanStep : d + tanStep);
        const angle = Math.atan2(this.arcSampleY - ay, this.arcSampleX - ax);

        // Offset slightly above the river center so the bright water ribbon stays visible beneath the letters
        const cosA = Math.cos(angle);
        const sinA = Math.sin(angle);
        const tx = gx + sinA * 2.4;
        const ty = gy - cosA * 2.4;

        // Direct affine matrix write avoids per-glyph save()/restore() stack flushes in Skia/Metal!
        ctx.setTransform(
          baseTf.a * cosA + baseTf.c * sinA,
          baseTf.b * cosA + baseTf.d * sinA,
          -baseTf.a * sinA + baseTf.c * cosA,
          -baseTf.b * sinA + baseTf.d * cosA,
          baseTf.a * tx + baseTf.c * ty + baseTf.e,
          baseTf.b * tx + baseTf.d * ty + baseTf.f,
        );
        const sp = sprites[c];
        if (sp) {
          ctx.drawImage(
            sp.canvas,
            -sp.anchorX * glyphScale,
            -sp.anchorY * glyphScale,
            sp.w * glyphScale,
            sp.h * glyphScale,
          );
        } else {
          if (!fallbackFontSet) {
            ctx.font = `italic 600 ${fontBucket}px "Crimson Pro", Georgia, serif`;
            fallbackFontSet = true;
          }
          if (!fallbackStyleSet) {
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.lineJoin = 'round';
            ctx.strokeStyle = `rgba(14, 34, 48, ${(0.82 * alpha).toFixed(3)})`;
            ctx.lineWidth = Math.max(2.1, fontSize * 0.22);
            ctx.fillStyle = `rgba(220, 240, 248, ${(0.90 * alpha).toFixed(3)})`;
            fallbackStyleSet = true;
          }
          ctx.strokeText(label[c], 0, 0);
          ctx.fillText(label[c], 0, 0);
        }
      }
      ctx.setTransform(baseTf);
      ctx.globalAlpha = prevAlpha;
    }
  }

  /**
   * Smoothly dissolves the river mouth into the shallow coastal sea over the final segments:
   * drops dark bank casing to 0, gently eases width, and blends water alpha smoothly -> 0.
   */
  private strokeEstuaryFade(
    ctx: CanvasRenderingContext2D,
    px: Float32Array,
    py: Float32Array,
    vis: Uint8Array,
    iStart: number,
    iEnd: number,
    mouthW: number,
    baseAlpha: number,
  ): void {
    const span = iEnd - iStart;
    if (span <= 0) return;
    const steps = Math.min(5, span);
    for (let s = 0; s < steps; s++) {
      const a = iStart + Math.floor((s * span) / steps);
      const b = iStart + Math.ceil(((s + 1) * span) / steps);
      if (b <= a) continue;
      const t = (s + 0.5) / steps;
      const fade = (1 - t) * (1 - t);
      const w = mouthW * (1.0 - 0.16 * t);

      ctx.beginPath();
      let drawing = false;
      let prevX = 0;
      let prevY = 0;
      for (let i = a; i <= b; i++) {
        if (vis[i] === 0) {
          drawing = false;
          continue;
        }
        if (drawing && Math.hypot(px[i] - prevX, py[i] - prevY) > RIVER_JUMP_PX) {
          drawing = false;
        }
        if (!drawing) {
          ctx.moveTo(px[i], py[i]);
          drawing = true;
        } else {
          ctx.lineTo(px[i], py[i]);
        }
        prevX = px[i];
        prevY = py[i];
      }
      // Subtle fading earthen bank ONLY on the very first shoreline step (drops cleanly to 0!)
      if (s === 0) {
        ctx.lineWidth = w + 0.9;
        ctx.strokeStyle = `rgba(46, 38, 28, ${(0.22 * baseAlpha * fade).toFixed(3)})`;
        ctx.stroke();
      }
      // Smoothly dissolve river water directly into the shallow cerulean coastal sea tint
      ctx.lineWidth = w;
      ctx.strokeStyle = `rgba(62, 138, 166, ${(0.88 * baseAlpha * fade).toFixed(3)})`;
      ctx.stroke();

      ctx.lineWidth = w * 0.55;
      ctx.strokeStyle = `rgba(116, 186, 206, ${(0.55 * baseAlpha * fade).toFixed(3)})`;
      ctx.stroke();
    }
  }

  private strokeTapered(
    ctx: CanvasRenderingContext2D,
    px: Float32Array,
    py: Float32Array,
    vis: Uint8Array,
    widths: Float32Array,
    cnt: number,
    segs: number,
    headW: number,
    mouthW: number,
    offsetPx: number,
  ): void {
    const span = cnt - 1;
    if (span <= 0) return;

    for (let s = 0; s < segs; s++) {
      const iStart = Math.floor((s * span) / segs);
      const iEnd = Math.min(span, Math.ceil(((s + 1) * span) / segs));
      if (iEnd <= iStart) continue;

      const tMid = (s + 0.5) / segs;
      const midIdx = Math.min(widths.length - 1, (iStart + iEnd) >> 1);
      const geoMult = widths[midIdx] ?? 1.0;
      const w = (headW + (mouthW - headW) * Math.pow(tMid, 1.15)) * geoMult;
      ctx.lineWidth = w;

      ctx.beginPath();
      let drawing = false;
      let prevX = 0;
      let prevY = 0;
      for (let i = iStart; i <= iEnd; i++) {
        if (vis[i] === 0) {
          drawing = false;
          continue;
        }
        const x = px[i] + offsetPx;
        const y = py[i] + offsetPx;
        if (drawing && Math.hypot(x - prevX, y - prevY) > RIVER_JUMP_PX) {
          drawing = false;
        }
        if (!drawing) {
          ctx.moveTo(x, y);
          drawing = true;
        } else {
          ctx.lineTo(x, y);
        }
        prevX = x;
        prevY = y;
      }
      ctx.stroke();
    }
  }
}
