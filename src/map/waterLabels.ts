import { getOutlinedGlyphSprite, type CollisionDisc } from './curvedLabels.ts';
import type { LakeLabelMeta } from './riverRenderer.ts';

const DEG2RAD = Math.PI / 180;

/**
 * Cartographic water-label tier:
 *  - `0`: World oceans on the 3D globe (fade out smoothly as Europe fills the viewport)
 *  - `1`: Major European seas & bordering basins (overview → close-mid zoom)
 *  - `2`: Regional seas, bays & large gulfs (mid → close zoom)
 *  - `3`: Straits, channels & local gulfs (close-mid → close zoom)
 */
export type SeaLabelTier = 0 | 1 | 2 | 3;

export interface RawWaterLabelDef {
  id: string;
  text: string;
  tier: SeaLabelTier;
  uppercase?: boolean;
  /** Quadratic Bezier curve in geographic (lon, lat) degrees along the open-water basin axis. */
  p0: [number, number];
  p1: [number, number];
  p2: [number, number];
  /** Base screen font-size range [minPx, maxPx]. */
  fontRange: [number, number];
  /** Extra letter-spacing as a multiple of font size (default varies by tier). */
  tracking?: number;
  /** Optional opacity multiplier (default 1.0). */
  alphaMult?: number;
  /** Optional zoom override [fadeInStart, fadeInEnd, fadeOutStart, fadeOutEnd]. */
  zoomWindow?: [number, number, number, number];
}

export interface BakedWaterLabel {
  id: string;
  text: string;
  chars: readonly string[];
  tier: SeaLabelTier;
  kind: 'sea' | 'lake';
  uppercase: boolean;
  p0: [number, number];
  p1: [number, number];
  p2: [number, number];
  centerVec: [number, number, number];
  fontMin: number;
  fontMax: number;
  tracking: number;
  alphaMult: number;
  zoomWindow: [number, number, number, number];
}

/** Canonical display names for all 40 `EUROPEAN_LAKES` entries. */
const LAKE_DISPLAY_NAMES: Record<string, string> = {
  // Flooded Netherlands / Low Countries
  Zuiderzee: 'Zuiderzee',
  WaddenSea: 'Wadden Sea',
  Dollart: 'Dollart',
  Haarlemmermeer: 'Haarlemmermeer',
  Oosterschelde: 'Oosterschelde',
  Westerschelde: 'Westerschelde',
  Haringvliet: 'Haringvliet',
  // Russia / Karelia / Baltics
  Ladoga: 'Lake Ladoga',
  Onega: 'Lake Onega',
  Peipus: 'Lake Peipus',
  Ilmen: 'Lake Ilmen',
  Beloye: 'Lake Beloye',
  Vygozero: 'Lake Vygozero',
  Imandra: 'Lake Imandra',
  // Finland
  Saimaa: 'Lake Saimaa',
  Paijanne: 'Lake Päijänne',
  Oulujarvi: 'Lake Oulujärvi',
  Inari: 'Lake Inari',
  Pielinen: 'Lake Pielinen',
  Kallavesi: 'Lake Kallavesi',
  Nasijarvi: 'Lake Näsijärvi',
  // Sweden & Norway
  Vanern: 'Lake Vänern',
  Vattern: 'Lake Vättern',
  Malaren: 'Lake Mälaren',
  Hjalmaren: 'Lake Hjälmaren',
  Storsjon: 'Lake Storsjön',
  Mjosa: 'Lake Mjøsa',
  // Central, Alpine & Southern Europe
  Geneva: 'Lake Geneva',
  Constance: 'Lake Constance',
  Neuchatel: 'Lake Neuchâtel',
  Garda: 'Lake Garda',
  Como: 'Lake Como',
  Maggiore: 'Lake Maggiore',
  Trasimeno: 'Lake Trasimeno',
  Balaton: 'Lake Balaton',
  Neusiedl: 'Lake Neusiedl',
  Skadar: 'Lake Skadar',
  Ohrid: 'Lake Ohrid',
  // British Isles
  LoughNeagh: 'Lough Neagh',
  LochLomond: 'Loch Lomond',
};

const DUTCH_ESTUARY_IDS = new Set([
  'Dollart',
  'Haarlemmermeer',
  'Oosterschelde',
  'Westerschelde',
  'Haringvliet',
]);

/**
 * Curated cartographic sea, ocean, gulf, bay & strait labels.
 * Every control point (`p0`, `p1`, `p2`) is traced along real open-water basin axes
 * and verified against `public/maps/europe-terrain.bin`.
 */
export const RAW_SEA_LABELS: readonly RawWaterLabelDef[] = [
  // ---- Tier 0: World Oceans & Outer Basins (3D globe lobby & wide zoom-out) ----
  {
    id: 'world_north_atlantic',
    text: 'ATLANTIC OCEAN',
    tier: 0,
    uppercase: true,
    p0: [-52.0, 26.0],
    p1: [-36.0, 34.0],
    p2: [-21.0, 41.0],
    fontRange: [13, 22],
    tracking: 0.34,
    zoomWindow: [0.6, 0.85, 2.0, 2.9],
  },
  {
    id: 'world_south_atlantic',
    text: 'SOUTH ATLANTIC',
    tier: 0,
    uppercase: true,
    p0: [-34.0, -34.0],
    p1: [-18.0, -24.0],
    p2: [-3.0, -14.0],
    fontRange: [12, 20],
    tracking: 0.34,
    zoomWindow: [0.6, 0.85, 2.1, 3.0],
  },
  {
    id: 'world_indian',
    text: 'INDIAN OCEAN',
    tier: 0,
    uppercase: true,
    p0: [58.0, -24.0],
    p1: [76.0, -18.0],
    p2: [94.0, -12.0],
    fontRange: [13, 22],
    tracking: 0.34,
    zoomWindow: [0.6, 0.85, 2.1, 3.0],
  },
  {
    id: 'world_pacific',
    text: 'PACIFIC OCEAN',
    tier: 0,
    uppercase: true,
    p0: [-158.0, -8.0],
    p1: [-138.0, 2.0],
    p2: [-118.0, 12.0],
    fontRange: [14, 24],
    tracking: 0.36,
    zoomWindow: [0.6, 0.85, 2.1, 3.0],
  },
  {
    id: 'world_north_pacific',
    text: 'NORTH PACIFIC',
    tier: 0,
    uppercase: true,
    p0: [152.0, 24.0],
    p1: [176.0, 31.0],
    p2: [-156.0, 35.0],
    fontRange: [12, 20],
    tracking: 0.32,
    zoomWindow: [0.6, 0.85, 2.4, 3.4],
  },
  {
    id: 'world_south_pacific',
    text: 'SOUTH PACIFIC',
    tier: 0,
    uppercase: true,
    p0: [-148.0, -34.0],
    p1: [-126.0, -29.0],
    p2: [-104.0, -24.0],
    fontRange: [12, 20],
    tracking: 0.32,
    zoomWindow: [0.6, 0.85, 2.4, 3.4],
  },
  {
    id: 'world_southern_ocean',
    text: 'SOUTHERN OCEAN',
    tier: 0,
    uppercase: true,
    p0: [8.0, -61.5],
    p1: [38.0, -63.0],
    p2: [68.0, -61.5],
    fontRange: [11, 18],
    tracking: 0.32,
    zoomWindow: [0.6, 0.9, 2.8, 3.8],
  },
  {
    id: 'weddell_sea',
    text: 'WEDDELL SEA',
    tier: 1,
    uppercase: true,
    p0: [-52.0, -68.5],
    p1: [-40.0, -71.5],
    p2: [-26.0, -70.0],
    fontRange: [10, 15],
    tracking: 0.24,
    zoomWindow: [0.7, 1.1, 4.5, 6.5],
  },
  {
    id: 'ross_sea',
    text: 'ROSS SEA',
    tier: 1,
    uppercase: true,
    p0: [168.0, -72.5],
    p1: [179.0, -75.0],
    p2: [-168.0, -73.0],
    fontRange: [10, 15],
    tracking: 0.24,
    zoomWindow: [0.7, 1.1, 4.5, 6.5],
  },
  {
    id: 'amundsen_sea',
    text: 'AMUNDSEN SEA',
    tier: 1,
    uppercase: true,
    p0: [-126.0, -71.0],
    p1: [-112.0, -72.2],
    p2: [-98.0, -70.8],
    fontRange: [9.5, 14],
    tracking: 0.20,
    zoomWindow: [0.8, 1.2, 4.8, 7.0],
  },
  {
    id: 'drake_passage',
    text: 'DRAKE PASSAGE',
    tier: 1,
    uppercase: true,
    p0: [-70.0, -58.5],
    p1: [-64.0, -59.0],
    p2: [-58.0, -58.0],
    fontRange: [9.5, 13.5],
    tracking: 0.18,
    zoomWindow: [0.9, 1.4, 5.8, 8.2],
  },
  {
    id: 'scotia_sea',
    text: 'SCOTIA SEA',
    tier: 1,
    uppercase: true,
    p0: [-52.0, -56.5],
    p1: [-43.0, -56.8],
    p2: [-34.0, -55.8],
    fontRange: [9.5, 13.5],
    tracking: 0.18,
    zoomWindow: [0.9, 1.4, 5.5, 8.0],
  },
  {
    id: 'hudson_bay',
    text: 'HUDSON BAY',
    tier: 1,
    uppercase: true,
    p0: [-90.5, 58.2],
    p1: [-85.0, 59.5],
    p2: [-79.5, 58.2],
    fontRange: [9.5, 14],
    tracking: 0.20,
    zoomWindow: [0.9, 1.4, 6.2, 9.0],
  },
  {
    id: 'baffin_bay',
    text: 'BAFFIN BAY',
    tier: 1,
    uppercase: true,
    p0: [-72.0, 72.0],
    p1: [-66.5, 73.5],
    p2: [-61.0, 71.8],
    fontRange: [9.5, 13.5],
    tracking: 0.18,
    zoomWindow: [0.9, 1.4, 6.0, 8.8],
  },
  {
    id: 'bering_sea',
    text: 'BERING SEA',
    tier: 1,
    uppercase: true,
    p0: [170.0, 57.5],
    p1: [-179.0, 58.8],
    p2: [-168.0, 57.2],
    fontRange: [10, 14.5],
    tracking: 0.22,
    zoomWindow: [0.8, 1.3, 5.8, 8.5],
  },
  {
    id: 'coral_sea',
    text: 'CORAL SEA',
    tier: 1,
    uppercase: true,
    p0: [148.5, -16.8],
    p1: [154.0, -18.5],
    p2: [159.5, -19.8],
    fontRange: [10, 14.5],
    tracking: 0.20,
    zoomWindow: [0.9, 1.4, 6.5, 9.5],
  },
  {
    id: 'tasman_sea',
    text: 'TASMAN SEA',
    tier: 1,
    uppercase: true,
    p0: [155.5, -37.5],
    p1: [160.5, -38.8],
    p2: [165.5, -39.5],
    fontRange: [10, 14],
    tracking: 0.20,
    zoomWindow: [0.9, 1.4, 6.8, 9.8],
  },
  {
    id: 'mozambique_channel',
    text: 'MOZAMBIQUE CHANNEL',
    tier: 1,
    uppercase: true,
    p0: [39.5, -22.5],
    p1: [42.0, -18.5],
    p2: [44.2, -14.8],
    fontRange: [9.5, 13.5],
    tracking: 0.16,
    zoomWindow: [1.0, 1.5, 7.2, 10.5],
  },
  {
    id: 'gulf_of_guinea',
    text: 'GULF OF GUINEA',
    tier: 1,
    uppercase: true,
    p0: [-3.5, 2.2],
    p1: [2.0, 1.2],
    p2: [7.2, 0.2],
    fontRange: [10, 14],
    tracking: 0.20,
    zoomWindow: [0.9, 1.4, 6.8, 9.8],
  },
  {
    id: 'world_arctic',
    text: 'ARCTIC OCEAN',
    tier: 0,
    uppercase: true,
    p0: [-8.0, 82.2],
    p1: [26.0, 84.5],
    p2: [65.0, 81.5],
    fontRange: [11, 17],
    tracking: 0.32,
    zoomWindow: [0.6, 0.85, 2.5, 3.5],
  },
  {
    id: 'world_gulf_mexico',
    text: 'Gulf of Mexico',
    tier: 0,
    p0: [-95.5, 24.5],
    p1: [-90.0, 26.0],
    p2: [-84.5, 24.5],
    fontRange: [10, 14],
    tracking: 0.16,
    zoomWindow: [0.7, 1.0, 2.6, 3.6],
  },
  {
    id: 'world_caribbean',
    text: 'Caribbean Sea',
    tier: 0,
    p0: [-81.0, 15.0],
    p1: [-73.0, 16.0],
    p2: [-65.0, 15.0],
    fontRange: [10, 14],
    tracking: 0.18,
    zoomWindow: [0.7, 1.0, 2.6, 3.6],
  },
  {
    id: 'world_arabian',
    text: 'Arabian Sea',
    tier: 0,
    p0: [57.0, 13.5],
    p1: [63.5, 16.0],
    p2: [69.5, 14.5],
    fontRange: [10, 15],
    tracking: 0.2,
    zoomWindow: [0.7, 1.0, 2.6, 3.6],
  },
  {
    id: 'world_red_sea_outer',
    text: 'Red Sea',
    tier: 0,
    p0: [34.5, 26.0],
    p1: [38.2, 20.5],
    p2: [41.5, 15.0],
    fontRange: [10, 14],
    tracking: 0.18,
    zoomWindow: [0.7, 1.0, 2.5, 3.4],
  },

  // ---- Tier 1: Major European Oceans & Seas ----
  {
    id: 'atlantic_ocean',
    text: 'ATLANTIC OCEAN',
    tier: 1,
    uppercase: true,
    p0: [-19.5, 42.5],
    p1: [-16.0, 48.8],
    p2: [-12.5, 55.2],
    fontRange: [13, 21],
    tracking: 0.34,
    zoomWindow: [1.8, 2.5, 6.8, 9.2],
  },
  {
    id: 'mediterranean_sea',
    text: 'MEDITERRANEAN SEA',
    tier: 1,
    uppercase: true,
    p0: [12.8, 35.8],
    p1: [20.8, 34.4],
    p2: [30.2, 34.2],
    fontRange: [12, 20],
    tracking: 0.34,
    zoomWindow: [1.2, 1.8, 5.2, 6.9],
  },
  {
    id: 'north_sea',
    text: 'NORTH SEA',
    tier: 1,
    uppercase: true,
    p0: [1.1, 54.4],
    p1: [3.2, 56.3],
    p2: [5.4, 58.0],
    fontRange: [11, 17],
    tracking: 0.30,
    zoomWindow: [1.4, 2.1, 7.6, 10.5],
  },
  {
    id: 'baltic_sea',
    text: 'BALTIC SEA',
    tier: 1,
    uppercase: true,
    p0: [15.4, 55.4],
    p1: [18.5, 56.5],
    p2: [20.6, 58.2],
    fontRange: [10, 15.5],
    tracking: 0.24,
    zoomWindow: [1.6, 2.3, 8.0, 11.0],
  },
  {
    id: 'black_sea',
    text: 'BLACK SEA',
    tier: 1,
    uppercase: true,
    p0: [29.6, 43.1],
    p1: [34.2, 43.5],
    p2: [39.0, 42.6],
    fontRange: [11, 17],
    tracking: 0.28,
    zoomWindow: [1.3, 2.0, 8.0, 11.0],
  },
  {
    id: 'norwegian_sea',
    text: 'NORWEGIAN SEA',
    tier: 1,
    uppercase: true,
    p0: [-5.5, 63.2],
    p1: [0.5, 66.2],
    p2: [7.2, 68.5],
    fontRange: [11, 17],
    tracking: 0.28,
    zoomWindow: [1.4, 2.1, 7.2, 9.8],
  },
  {
    id: 'caspian_sea',
    text: 'CASPIAN SEA',
    tier: 1,
    uppercase: true,
    p0: [49.4, 44.6],
    p1: [50.4, 41.4],
    p2: [51.3, 38.2],
    fontRange: [10.5, 16],
    tracking: 0.24,
    zoomWindow: [1.3, 2.0, 8.0, 11.0],
  },
  {
    id: 'barents_sea',
    text: 'BARENTS SEA',
    tier: 1,
    uppercase: true,
    p0: [25.0, 72.2],
    p1: [33.5, 73.2],
    p2: [42.0, 72.2],
    fontRange: [10.5, 16],
    tracking: 0.26,
    zoomWindow: [1.5, 2.2, 7.5, 10.2],
  },

  // ---- Tier 2: Regional Seas, Bays & Large Gulfs ----
  {
    id: 'bay_of_biscay',
    text: 'Bay of Biscay',
    tier: 2,
    p0: [-8.2, 44.8],
    p1: [-5.1, 45.7],
    p2: [-2.4, 44.9],
    fontRange: [10.5, 15],
    tracking: 0.16,
    zoomWindow: [2.2, 3.1, 11.0, 15.0],
  },
  {
    id: 'adriatic_sea',
    text: 'Adriatic Sea',
    tier: 2,
    p0: [13.5, 44.4],
    p1: [15.5, 42.9],
    p2: [17.7, 41.4],
    fontRange: [10, 14.5],
    tracking: 0.16,
    zoomWindow: [2.2, 3.1, 11.0, 15.0],
  },
  {
    id: 'aegean_sea',
    text: 'Aegean Sea',
    tier: 2,
    p0: [24.85, 39.25],
    p1: [25.35, 38.55],
    p2: [25.65, 37.75],
    fontRange: [10, 14],
    tracking: 0.14,
    zoomWindow: [2.4, 3.3, 12.0, 16.0],
  },
  {
    id: 'tyrrhenian_sea',
    text: 'Tyrrhenian Sea',
    tier: 2,
    p0: [10.4, 40.9],
    p1: [12.3, 40.0],
    p2: [14.2, 39.2],
    fontRange: [9.8, 14],
    tracking: 0.14,
    zoomWindow: [2.4, 3.4, 12.0, 16.0],
  },
  {
    id: 'ionian_sea',
    text: 'Ionian Sea',
    tier: 2,
    p0: [16.9, 37.9],
    p1: [18.7, 37.1],
    p2: [20.4, 36.5],
    fontRange: [10, 14],
    tracking: 0.15,
    zoomWindow: [2.4, 3.3, 12.0, 16.0],
  },
  {
    id: 'levantine_sea',
    text: 'Levantine Sea',
    tier: 2,
    p0: [28.6, 34.4],
    p1: [31.5, 34.0],
    p2: [34.2, 34.5],
    fontRange: [10, 14],
    tracking: 0.16,
    zoomWindow: [2.6, 3.6, 12.0, 16.0],
  },
  {
    id: 'alboran_sea',
    text: 'Alboran Sea',
    tier: 2,
    p0: [-4.6, 35.9],
    p1: [-3.1, 36.0],
    p2: [-1.5, 36.2],
    fontRange: [9.2, 12.5],
    tracking: 0.12,
    zoomWindow: [3.2, 4.3, 13.0, 18.0],
  },
  // ── Asian Oceans, Seas, Gulfs, Straits & Inland Seas ──
  {
    id: 'indian_ocean', text: 'Indian Ocean', tier: 0, uppercase: true,
    p0: [62.0, -7.5], p1: [76.0, -6.0], p2: [90.0, -8.0],
    fontRange: [13, 20], tracking: 0.24, zoomWindow: [0.6, 1.0, 4.5, 7.0],
  },
  {
    id: 'arabian_sea', text: 'Arabian Sea', tier: 1,
    p0: [59.5, 16.5], p1: [64.5, 15.2], p2: [69.5, 14.5],
    fontRange: [11, 16], tracking: 0.18, zoomWindow: [1.2, 1.8, 9.0, 13.0],
  },
  {
    id: 'bay_of_bengal', text: 'Bay of Bengal', tier: 1,
    p0: [84.5, 15.5], p1: [88.2, 14.5], p2: [92.0, 13.8],
    fontRange: [11, 16], tracking: 0.18, zoomWindow: [1.2, 1.8, 9.0, 13.0],
  },
  {
    id: 'south_china_sea', text: 'South China Sea', tier: 1,
    p0: [110.5, 12.5], p1: [114.2, 14.2], p2: [117.5, 16.5],
    fontRange: [10.5, 15.5], tracking: 0.16, zoomWindow: [1.3, 2.0, 10.0, 14.0],
  },
  {
    id: 'east_china_sea', text: 'East China Sea', tier: 1,
    p0: [122.8, 28.0], p1: [125.5, 29.8], p2: [128.0, 31.4],
    fontRange: [10, 14], tracking: 0.14, zoomWindow: [1.8, 2.6, 11.0, 15.0],
  },
  {
    id: 'sea_of_japan', text: 'Sea of Japan', tier: 1,
    p0: [131.5, 38.2], p1: [134.8, 40.0], p2: [137.8, 41.8],
    fontRange: [10, 14], tracking: 0.15, zoomWindow: [1.6, 2.4, 11.0, 15.0],
  },
  {
    id: 'yellow_sea', text: 'Yellow Sea', tier: 2,
    p0: [121.8, 36.2], p1: [123.5, 35.5], p2: [124.8, 34.6],
    fontRange: [9.5, 13], tracking: 0.14, zoomWindow: [2.4, 3.3, 12.0, 16.0],
  },
  {
    id: 'persian_gulf', text: 'Persian Gulf', tier: 2,
    p0: [49.2, 28.2], p1: [51.8, 26.8], p2: [54.2, 25.8],
    fontRange: [9.5, 13], tracking: 0.14, zoomWindow: [2.2, 3.1, 12.0, 16.0],
  },
  {
    id: 'red_sea', text: 'Red Sea', tier: 2,
    p0: [35.5, 24.5], p1: [38.2, 20.0], p2: [41.2, 15.8],
    fontRange: [9.8, 13.5], tracking: 0.16, zoomWindow: [2.0, 2.8, 12.0, 16.0],
  },
  {
    id: 'java_sea', text: 'Java Sea', tier: 2,
    p0: [108.5, -5.0], p1: [111.5, -5.1], p2: [114.5, -5.2],
    fontRange: [9.5, 13], tracking: 0.14, zoomWindow: [2.2, 3.1, 12.0, 16.0],
  },
  {
    id: 'caspian_sea', text: 'Caspian Sea', tier: 1,
    p0: [49.8, 44.8], p1: [50.7, 41.8], p2: [51.2, 38.8],
    fontRange: [10, 14], tracking: 0.15, zoomWindow: [1.8, 2.6, 12.0, 16.0],
  },
  {
    id: 'aral_sea', text: 'Aral Sea', tier: 2,
    p0: [58.6, 45.2], p1: [59.6, 45.0], p2: [60.6, 44.8],
    fontRange: [8.8, 11.5], tracking: 0.12, zoomWindow: [3.0, 4.0, 13.0, 18.0],
  },
  {
    id: 'lake_baikal', text: 'Lake Baikal', tier: 2,
    p0: [105.5, 51.8], p1: [107.8, 53.3], p2: [109.8, 54.8],
    fontRange: [9.2, 12.5], tracking: 0.12, zoomWindow: [2.4, 3.4, 12.0, 16.0],
  },
  {
    id: 'strait_malacca', text: 'Strait of Malacca', tier: 3,
    p0: [99.2, 4.4], p1: [101.2, 2.6], p2: [103.2, 1.4],
    fontRange: [8.6, 11.5], tracking: 0.10, zoomWindow: [3.2, 4.4, 14.0, 20.0],
  },
  {
    id: 'strait_hormuz', text: 'Strait of Hormuz', tier: 3,
    p0: [55.2, 26.7], p1: [56.3, 26.5], p2: [57.3, 26.1],
    fontRange: [8.4, 11.0], tracking: 0.10, zoomWindow: [3.5, 4.8, 15.0, 22.0],
  },
  {
    id: 'taiwan_strait', text: 'Taiwan Strait', tier: 3,
    p0: [118.4, 23.8], p1: [119.5, 24.6], p2: [120.6, 25.4],
    fontRange: [8.4, 11.0], tracking: 0.10, zoomWindow: [3.5, 4.8, 15.0, 22.0],
  },
  {
    id: 'korea_strait', text: 'Korea Strait', tier: 3,
    p0: [128.4, 34.4], p1: [129.3, 34.7], p2: [130.2, 35.1],
    fontRange: [8.4, 11.0], tracking: 0.10, zoomWindow: [3.5, 4.8, 15.0, 22.0],
  },
  {
    id: 'balearic_sea',
    text: 'Balearic Sea',
    tier: 2,
    p0: [1.1, 40.7],
    p1: [2.3, 40.3],
    p2: [3.7, 40.8],
    fontRange: [9.4, 12.8],
    tracking: 0.12,
    zoomWindow: [3.0, 4.0, 13.0, 18.0],
  },
  {
    id: 'ligurian_sea',
    text: 'Ligurian Sea',
    tier: 2,
    p0: [8.0, 43.4],
    p1: [9.0, 43.8],
    p2: [9.9, 43.4],
    fontRange: [9.2, 12.2],
    tracking: 0.12,
    zoomWindow: [3.4, 4.5, 14.0, 19.0],
  },
  {
    id: 'celtic_sea',
    text: 'Celtic Sea',
    tier: 2,
    p0: [-10.6, 50.0],
    p1: [-8.6, 50.5],
    p2: [-6.5, 50.8],
    fontRange: [9.8, 13.8],
    tracking: 0.14,
    zoomWindow: [2.4, 3.4, 12.0, 16.0],
  },
  {
    id: 'irish_sea',
    text: 'Irish Sea',
    tier: 2,
    p0: [-5.35, 53.05],
    p1: [-5.18, 53.55],
    p2: [-5.0, 54.02],
    fontRange: [9.2, 12.5],
    tracking: 0.12,
    zoomWindow: [2.8, 3.8, 13.0, 18.0],
  },
  {
    id: 'sea_of_azov',
    text: 'Sea of Azov',
    tier: 2,
    p0: [35.5, 45.8],
    p1: [36.4, 46.05],
    p2: [37.25, 46.35],
    fontRange: [9.4, 13],
    tracking: 0.12,
    zoomWindow: [2.6, 3.6, 13.0, 18.0],
  },
  {
    id: 'gulf_of_bothnia',
    text: 'Gulf of Bothnia',
    tier: 2,
    p0: [19.1, 61.2],
    p1: [20.3, 62.8],
    p2: [22.2, 64.4],
    fontRange: [9.8, 13.5],
    tracking: 0.14,
    zoomWindow: [2.3, 3.2, 11.5, 16.0],
  },
  {
    id: 'gulf_of_finland',
    text: 'Gulf of Finland',
    tier: 2,
    p0: [23.8, 59.7],
    p1: [25.8, 60.0],
    p2: [27.9, 60.1],
    fontRange: [9.2, 12.4],
    tracking: 0.12,
    zoomWindow: [2.9, 3.9, 13.5, 18.5],
  },
  {
    id: 'skagerrak',
    text: 'Skagerrak',
    tier: 2,
    p0: [7.9, 57.6],
    p1: [9.4, 57.9],
    p2: [10.7, 58.2],
    fontRange: [9.2, 12.2],
    tracking: 0.12,
    zoomWindow: [3.1, 4.1, 13.5, 18.5],
  },
  {
    id: 'kattegat',
    text: 'Kattegat',
    tier: 2,
    p0: [11.0, 56.4],
    p1: [11.3, 57.0],
    p2: [11.5, 57.6],
    fontRange: [9.0, 11.8],
    tracking: 0.11,
    zoomWindow: [3.5, 4.5, 14.0, 19.0],
  },
  {
    id: 'white_sea',
    text: 'White Sea',
    tier: 2,
    p0: [35.8, 65.3],
    p1: [37.2, 65.5],
    p2: [38.6, 65.65],
    fontRange: [9.8, 13.5],
    tracking: 0.15,
    zoomWindow: [2.4, 3.3, 12.0, 16.0],
  },
  {
    id: 'sea_of_marmara',
    text: 'Sea of Marmara',
    tier: 2,
    p0: [27.1, 40.6],
    p1: [28.0, 40.7],
    p2: [28.9, 40.7],
    fontRange: [9.0, 11.4],
    tracking: 0.08,
    zoomWindow: [4.2, 5.5, 16.0, 22.0],
  },
  {
    id: 'cretan_sea',
    text: 'Sea of Crete',
    tier: 2,
    p0: [23.8, 35.8],
    p1: [25.0, 35.9],
    p2: [26.2, 35.8],
    fontRange: [9.0, 11.8],
    tracking: 0.10,
    zoomWindow: [3.6, 4.7, 14.0, 19.0],
  },
  {
    id: 'gulf_of_sidra',
    text: 'Gulf of Sidra',
    tier: 2,
    p0: [16.3, 31.9],
    p1: [18.1, 31.4],
    p2: [19.8, 31.8],
    fontRange: [9.5, 13],
    tracking: 0.14,
    zoomWindow: [2.7, 3.7, 12.0, 16.0],
  },
  {
    id: 'gulf_of_lion',
    text: 'Gulf of Lion',
    tier: 2,
    p0: [3.4, 42.7],
    p1: [4.2, 43.0],
    p2: [5.1, 42.8],
    fontRange: [9.0, 12],
    tracking: 0.10,
    zoomWindow: [3.4, 4.4, 14.0, 19.0],
  },
  {
    id: 'gulf_of_cadiz',
    text: 'Gulf of Cádiz',
    tier: 2,
    p0: [-8.4, 36.2],
    p1: [-7.3, 36.5],
    p2: [-6.4, 36.2],
    fontRange: [9.2, 12],
    tracking: 0.11,
    zoomWindow: [3.3, 4.4, 14.0, 19.0],
  },

  // ---- Tier 3: Famous Channels, Straits & Regional Gulfs ----
  {
    id: 'english_channel',
    text: 'English Channel',
    tier: 3,
    p0: [-4.2, 49.55],
    p1: [-1.5, 49.98],
    p2: [1.0, 50.65],
    fontRange: [9.4, 12.8],
    tracking: 0.13,
    zoomWindow: [2.6, 3.6, 15.0, 20.0],
  },
  {
    id: 'strait_of_gibraltar',
    text: 'Strait of Gibraltar',
    tier: 3,
    p0: [-6.15, 35.9],
    p1: [-5.55, 35.95],
    p2: [-4.95, 35.98],
    fontRange: [8.8, 11.2],
    tracking: 0.08,
    zoomWindow: [4.6, 6.0, 18.0, 24.0],
  },
  {
    id: 'st_georges_channel',
    text: "St. George's Ch.",
    tier: 3,
    p0: [-6.15, 51.95],
    p1: [-5.65, 52.35],
    p2: [-5.2, 52.75],
    fontRange: [8.8, 11.0],
    tracking: 0.08,
    zoomWindow: [4.6, 6.0, 18.0, 24.0],
  },
  {
    id: 'bristol_channel',
    text: 'Bristol Channel',
    tier: 3,
    p0: [-4.9, 51.3],
    p1: [-4.0, 51.36],
    p2: [-3.1, 51.38],
    fontRange: [8.8, 11.0],
    tracking: 0.08,
    zoomWindow: [4.8, 6.2, 18.0, 24.0],
  },
  {
    id: 'gulf_of_riga',
    text: 'Gulf of Riga',
    tier: 3,
    p0: [23.1, 57.35],
    p1: [23.55, 57.6],
    p2: [23.95, 57.9],
    fontRange: [9.0, 11.4],
    tracking: 0.09,
    zoomWindow: [3.6, 4.7, 15.0, 20.0],
  },
  {
    id: 'bay_of_gdansk',
    text: 'Gulf of Gdańsk',
    tier: 3,
    p0: [18.7, 54.65],
    p1: [19.25, 54.78],
    p2: [19.8, 54.68],
    fontRange: [8.8, 11.0],
    tracking: 0.08,
    zoomWindow: [4.5, 5.8, 18.0, 24.0],
  },
  {
    id: 'gulf_of_venice',
    text: 'Gulf of Venice',
    tier: 3,
    p0: [12.5, 45.15],
    p1: [12.95, 45.35],
    p2: [13.4, 45.5],
    fontRange: [8.8, 11.0],
    tracking: 0.08,
    zoomWindow: [4.6, 6.0, 18.0, 24.0],
  },
  {
    id: 'gulf_of_genoa',
    text: 'Gulf of Genoa',
    tier: 3,
    p0: [8.35, 44.1],
    p1: [8.95, 44.22],
    p2: [9.5, 44.05],
    fontRange: [8.8, 11.0],
    tracking: 0.08,
    zoomWindow: [4.6, 6.0, 18.0, 24.0],
  },
  {
    id: 'gulf_of_taranto',
    text: 'Gulf of Taranto',
    tier: 3,
    p0: [16.95, 39.85],
    p1: [17.35, 40.05],
    p2: [17.75, 40.1],
    fontRange: [8.8, 11.0],
    tracking: 0.08,
    zoomWindow: [4.5, 5.8, 18.0, 24.0],
  },
  {
    id: 'gulf_of_gabes',
    text: 'Gulf of Gabès',
    tier: 3,
    p0: [10.4, 34.0],
    p1: [11.1, 34.15],
    p2: [11.7, 34.4],
    fontRange: [9.0, 11.6],
    tracking: 0.09,
    zoomWindow: [3.8, 4.9, 15.0, 20.0],
  },
  {
    id: 'strait_of_sicily',
    text: 'Strait of Sicily',
    tier: 3,
    p0: [11.4, 37.35],
    p1: [12.35, 37.0],
    p2: [13.3, 36.6],
    fontRange: [8.8, 11.2],
    tracking: 0.08,
    zoomWindow: [4.0, 5.2, 16.0, 22.0],
  },
  {
    id: 'strait_of_otranto',
    text: 'Strait of Otranto',
    tier: 3,
    p0: [18.5, 40.25],
    p1: [18.85, 40.05],
    p2: [19.15, 39.8],
    fontRange: [8.8, 11.0],
    tracking: 0.08,
    zoomWindow: [4.8, 6.2, 18.0, 24.0],
  },
  {
    id: 'gulf_of_antalya',
    text: 'Gulf of Antalya',
    tier: 3,
    p0: [30.7, 36.5],
    p1: [31.2, 36.4],
    p2: [31.7, 36.25],
    fontRange: [8.8, 11.0],
    tracking: 0.08,
    zoomWindow: [4.4, 5.8, 18.0, 24.0],
  },
  {
    id: 'heligoland_bight',
    text: 'Heligoland Bight',
    tier: 3,
    p0: [7.6, 54.05],
    p1: [8.05, 54.2],
    p2: [8.45, 54.3],
    fontRange: [8.8, 10.8],
    tracking: 0.08,
    zoomWindow: [5.4, 6.8, 18.0, 24.0],
  },
  {
    id: 'sea_of_hebrides',
    text: 'Sea of the Hebrides',
    tier: 3,
    p0: [-7.3, 56.5],
    p1: [-7.0, 56.82],
    p2: [-6.7, 57.1],
    fontRange: [8.8, 11.0],
    tracking: 0.08,
    zoomWindow: [4.6, 6.0, 18.0, 24.0],
  },
  {
    id: 'moray_firth',
    text: 'Moray Firth',
    tier: 3,
    p0: [-3.9, 57.65],
    p1: [-3.35, 57.82],
    p2: [-2.75, 57.9],
    fontRange: [8.8, 10.8],
    tracking: 0.08,
    zoomWindow: [5.2, 6.6, 18.0, 24.0],
  },
  {
    id: 'gulf_of_odessa',
    text: 'Bay of Odessa',
    tier: 3,
    p0: [30.6, 45.85],
    p1: [30.95, 46.05],
    p2: [31.25, 46.15],
    fontRange: [8.8, 10.8],
    tracking: 0.08,
    zoomWindow: [5.0, 6.4, 18.0, 24.0],
  },
  {
    id: 'bay_of_varna',
    text: 'Gulf of Burgas',
    tier: 3,
    p0: [27.65, 42.45],
    p1: [27.95, 42.5],
    p2: [28.25, 42.5],
    fontRange: [8.6, 10.5],
    tracking: 0.07,
    zoomWindow: [5.8, 7.2, 18.0, 24.0],
  },
  {
    id: 'bosphorus',
    text: 'Bosphorus',
    tier: 3,
    p0: [29.06, 41.15],
    p1: [29.09, 41.22],
    p2: [29.13, 41.29],
    fontRange: [8.6, 10.8],
    tracking: 0.06,
    zoomWindow: [6.0, 7.6, 20.0, 26.0],
  },
  {
    id: 'dardanelles',
    text: 'Dardanelles',
    tier: 3,
    p0: [26.41, 40.17],
    p1: [26.47, 40.24],
    p2: [26.56, 40.29],
    fontRange: [8.6, 10.8],
    tracking: 0.06,
    zoomWindow: [5.6, 7.2, 20.0, 26.0],
  },
  {
    id: 'kerch_strait',
    text: 'Kerch Strait',
    tier: 3,
    p0: [36.50, 45.06],
    p1: [36.60, 45.22],
    p2: [36.68, 45.38],
    fontRange: [8.6, 10.8],
    tracking: 0.07,
    zoomWindow: [5.2, 6.6, 20.0, 26.0],
  },
  {
    id: 'gulf_of_corinth',
    text: 'Gulf of Corinth',
    tier: 3,
    p0: [22.15, 38.30],
    p1: [22.48, 38.24],
    p2: [22.85, 38.15],
    fontRange: [8.6, 10.6],
    tracking: 0.06,
    zoomWindow: [5.4, 6.8, 20.0, 26.0],
  },
  {
    id: 'bay_of_naples',
    text: 'Bay of Naples',
    tier: 3,
    p0: [13.98, 40.76],
    p1: [14.16, 40.72],
    p2: [14.34, 40.68],
    fontRange: [8.6, 10.6],
    tracking: 0.06,
    zoomWindow: [5.6, 7.0, 20.0, 26.0],
  },
  {
    id: 'great_belt',
    text: 'Great Belt',
    tier: 3,
    p0: [10.88, 55.20],
    p1: [10.92, 55.55],
    p2: [10.96, 55.82],
    fontRange: [8.6, 10.6],
    tracking: 0.06,
    zoomWindow: [5.4, 6.8, 20.0, 26.0],
  },
  {
    id: 'the_sound',
    text: 'The Sound',
    tier: 3,
    p0: [12.64, 56.00],
    p1: [12.74, 55.80],
    p2: [12.76, 55.56],
    fontRange: [8.6, 10.6],
    tracking: 0.06,
    zoomWindow: [5.6, 7.0, 20.0, 26.0],
  },
];

function lonLatToUnitVec(lonDeg: number, latDeg: number): [number, number, number] {
  const lon = lonDeg * DEG2RAD;
  const lat = latDeg * DEG2RAD;
  const cl = Math.cos(lat);
  return [cl * Math.cos(lon), cl * Math.sin(lon), Math.sin(lat)];
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep01(t: number): number {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
}

/**
 * Evaluates a smooth fade-in / fade-out envelope `[fadeInStart, fadeInEnd, fadeOutStart, fadeOutEnd]`.
 */
function zoomWindowAlpha(zoomRatio: number, w: readonly [number, number, number, number]): number {
  const [a, b, c, d] = w;
  if (zoomRatio <= a || zoomRatio >= d) return 0;
  let alpha = 1;
  if (zoomRatio < b) alpha *= smoothstep01((zoomRatio - a) / Math.max(0.05, b - a));
  if (zoomRatio > c) alpha *= 1 - smoothstep01((zoomRatio - c) / Math.max(0.05, d - c));
  return alpha;
}

function bakeSeaDef(def: RawWaterLabelDef): BakedWaterLabel {
  const midLon = 0.25 * def.p0[0] + 0.5 * def.p1[0] + 0.25 * def.p2[0];
  const midLat = 0.25 * def.p0[1] + 0.5 * def.p1[1] + 0.25 * def.p2[1];
  const defaultWindow: [number, number, number, number] =
    def.tier === 0
      ? [0.6, 0.85, 2.1, 3.0]
      : def.tier === 1
        ? [1.4, 2.1, 6.8, 9.2]
        : def.tier === 2
          ? [2.4, 3.3, 11.5, 15.5]
          : [4.0, 5.2, 16.0, 22.0];
  const defaultTracking =
    def.tier === 0 ? 0.34 : def.tier === 1 ? 0.28 : def.tier === 2 ? 0.14 : 0.08;
  return {
    id: def.id,
    text: def.text,
    chars: Array.from(def.text),
    tier: def.tier,
    kind: 'sea',
    uppercase: Boolean(def.uppercase),
    p0: def.p0,
    p1: def.p1,
    p2: def.p2,
    centerVec: lonLatToUnitVec(midLon, midLat),
    fontMin: def.fontRange[0],
    fontMax: def.fontRange[1],
    tracking: def.tracking ?? defaultTracking,
    alphaMult: def.alphaMult ?? 1.0,
    zoomWindow: def.zoomWindow ?? defaultWindow,
  };
}

/** Builds the complete baked sea & lake label set directly from `RAW_SEA_LABELS` + `RiverRenderer.getLakeLabelMetas()`. */
export function buildWaterLabels(lakes: readonly LakeLabelMeta[] = []): BakedWaterLabel[] {
  const out: BakedWaterLabel[] = [];
  for (let i = 0; i < RAW_SEA_LABELS.length; i++) {
    out.push(bakeSeaDef(RAW_SEA_LABELS[i]));
  }
  for (let i = 0; i < lakes.length; i++) {
    const lk = lakes[i];
    const display = LAKE_DISPLAY_NAMES[lk.id] ?? lk.id;
    const isDutchEstuary = DUTCH_ESTUARY_IDS.has(lk.id);
    const isWaddenSea = lk.id === 'WaddenSea';
    const isDutchMajor = lk.id === 'Zuiderzee' || isWaddenSea;
    const zoomWindow: [number, number, number, number] = isWaddenSea
      ? [5.8, 7.2, 18.0, 24.0]
      : isDutchEstuary
        ? [4.6, 5.8, 20.0, 26.0]
        : isDutchMajor
          ? [2.8, 3.8, 18.0, 24.0]
          : lk.major
            ? [2.1, 3.1, 18.0, 24.0]
            : [3.6, 4.8, 18.0, 24.0];
    const fontMin = isWaddenSea ? 8.8 : lk.major ? 9.4 : 8.8;
    const fontMax = isWaddenSea ? 11.4 : isDutchMajor ? 12.8 : lk.major ? 12.4 : 10.8;
    // Shift Wadden Sea northwest into the open western channel so it never sits under Friesland & Groningen
    const p0: [number, number] = isWaddenSea ? [4.86, 53.20] : lk.p0;
    const p1: [number, number] = isWaddenSea ? [5.28, 53.40] : lk.p1;
    const p2: [number, number] = isWaddenSea ? [5.76, 53.50] : lk.p2;
    const midVec = isWaddenSea
      ? lonLatToUnitVec(
          0.25 * p0[0] + 0.5 * p1[0] + 0.25 * p2[0],
          0.25 * p0[1] + 0.5 * p1[1] + 0.25 * p2[1],
        )
      : lk.midVec;
    out.push({
      id: `lake_${lk.id}`,
      text: display,
      chars: Array.from(display),
      tier: lk.major ? 2 : 3,
      kind: 'lake',
      uppercase: false,
      p0,
      p1,
      p2,
      centerVec: midVec,
      fontMin,
      fontMax,
      tracking: lk.major ? 0.08 : 0.06,
      alphaMult: isDutchEstuary ? 0.86 : 0.94,
      zoomWindow,
    });
  }
  // Draw major basins first so proximity guard prefers them over smaller gulfs/lakes
  out.sort((a, b) => a.tier - b.tier || (a.kind === 'sea' ? -1 : 1));
  return out;
}

const ARC_SAMPLES = 10;
const arcCumScratch = new Float32Array(ARC_SAMPLES + 1);
const glyphWidthScratch: number[] = [];
const placedXScratch: number[] = [];
const placedYScratch: number[] = [];
const placedRScratch: number[] = [];
const guardXScratch = new Float64Array(3);
const guardYScratch = new Float64Array(3);

function buildArc(ax: number, ay: number, bx: number, by: number, cx: number, cy: number): number {
  arcCumScratch[0] = 0;
  let px = ax;
  let py = ay;
  for (let k = 1; k <= ARC_SAMPLES; k++) {
    const t = k / ARC_SAMPLES;
    const u = 1 - t;
    const nx = u * u * ax + 2 * u * t * bx + t * t * cx;
    const ny = u * u * ay + 2 * u * t * by + t * t * cy;
    arcCumScratch[k] = arcCumScratch[k - 1] + Math.hypot(nx - px, ny - py);
    px = nx;
    py = ny;
  }
  return arcCumScratch[ARC_SAMPLES];
}

function distToT(d: number, totalLen: number): number {
  const c = clamp(d, 0, totalLen);
  for (let k = 1; k <= ARC_SAMPLES; k++) {
    if (c <= arcCumScratch[k]) {
      const seg = arcCumScratch[k] - arcCumScratch[k - 1];
      const frac = seg > 1e-4 ? (c - arcCumScratch[k - 1]) / seg : 0;
      return (k - 1 + frac) / ARC_SAMPLES;
    }
  }
  return 1;
}

/**
 * Renders curved cartographic sea, ocean, gulf, bay, strait & lake names.
 * - Uses 2×-oversampled cached outlined glyph sprites (`getOutlinedGlyphSprite`).
 * - Zero allocations in steady state, strict reading-order orientation (never upside-down/backwards),
 *   soft deep-water halo readable on Political & Terrain modes as well as Day/Dusk/Night.
 */
export function drawWaterLabels(
  ctx: CanvasRenderingContext2D,
  labels: readonly BakedWaterLabel[],
  projectPoint: (lon: number, lat: number) => [number, number] | null,
  camVec: [number, number, number],
  cosCone: number,
  zoomRatio: number,
  vpW: number,
  vpH: number,
  mapMode: 'political' | 'terrain' | 'other',
  lensActive: boolean,
  atmoPhase: number,
  fastSpin = false,
  obstacles?: readonly CollisionDisc[],
): void {
  if (labels.length === 0) return;

  const baseModeAlpha = lensActive
    ? 0.44
    : mapMode === 'terrain'
      ? 0.94
      : mapMode === 'political'
        ? 0.90
        : 0.74;
  // Slightly soften bright pale ink at deep night so water names blend atmospherically
  const nightScale = 1 - clamp((atmoPhase - 0.35) * 0.32, 0, 0.24);
  placedXScratch.length = 0;
  placedYScratch.length = 0;
  placedRScratch.length = 0;
  if (obstacles) {
    for (let oi = 0; oi < obstacles.length; oi++) {
      const o = obstacles[oi];
      placedXScratch.push(o.x);
      placedYScratch.push(o.y);
      placedRScratch.push(o.r);
    }
  }

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  const baseTf = ctx.getTransform();
  let lastFontBucket = -1;
  let lastStyleKind: 'sea' | 'lake' | '' = '';

  for (let i = 0; i < labels.length; i++) {
    const lbl = labels[i];
    // During fast camera spin, keep major world/sea labels anchored and skip tiny lakes/straits
    if (fastSpin && lbl.tier >= 2) continue;

    const zAlpha = zoomWindowAlpha(zoomRatio, lbl.zoomWindow);
    if (zAlpha <= 0.03) continue;

    const dot =
      lbl.centerVec[0] * camVec[0] +
      lbl.centerVec[1] * camVec[1] +
      lbl.centerVec[2] * camVec[2];
    if (dot < Math.max(0.10, cosCone + 0.04)) continue;

    const s0 = projectPoint(lbl.p0[0], lbl.p0[1]);
    const s1 = projectPoint(lbl.p1[0], lbl.p1[1]);
    const s2 = projectPoint(lbl.p2[0], lbl.p2[1]);
    if (!s0 || !s1 || !s2) continue;

    const midX = 0.25 * s0[0] + 0.5 * s1[0] + 0.25 * s2[0];
    const midY = 0.25 * s0[1] + 0.5 * s1[1] + 0.25 * s2[1];
    if (midX < -100 || midX > vpW + 100 || midY < -40 || midY > vpH + 40) continue;

    // Enforce natural reading order (vertical bottom-to-top, horizontal/diagonal left-to-right)
    let ax = s0[0];
    let ay = s0[1];
    const bx = s1[0];
    const by = s1[1];
    let cx = s2[0];
    let cy = s2[1];
    const fdx = cx - ax;
    const fdy = cy - ay;
    const shouldSwap =
      Math.abs(fdx) < Math.abs(fdy) * 0.35
        ? fdy > 0
        : fdx < 0;
    if (shouldSwap) {
      const tx = ax;
      const ty = ay;
      ax = cx;
      ay = cy;
      cx = tx;
      cy = ty;
    }

    const arcLen = buildArc(ax, ay, bx, by, cx, cy);
    // Reject tiny cramped lakes/straits that haven't zoomed wide enough yet to look clean
    const minArcPx = lbl.kind === 'lake' ? 18 : lbl.tier >= 3 ? 28 : 40;
    if (arcLen < minArcPx) continue;

    // Proportional font size anchored to actual projected water span (clamped smoothly to [fontMin, fontMax])
    const charCount = Math.max(4, lbl.text.length);
    const idealPx =
      lbl.kind === 'lake'
        ? clamp(Math.max(lbl.fontMin, arcLen / (charCount * 0.55)), lbl.fontMin, lbl.fontMax)
        : clamp(arcLen / (charCount * (0.68 + lbl.tracking * 0.72)), lbl.fontMin, lbl.fontMax);
    const fontBucket = Math.max(8, Math.round(idealPx));
    const glyphScale = idealPx / fontBucket;
    const styleKind = lbl.kind === 'lake' ? 'lake' : 'sea';

    // Measure glyphs using the cached sprites (or canvas font fallback in headless tests)
    if (fontBucket !== lastFontBucket || styleKind !== lastStyleKind) {
      ctx.font =
        styleKind === 'sea'
          ? `italic 500 ${fontBucket}px "Crimson Pro", "Palatino Linotype", "Georgia", serif`
          : `italic 600 ${fontBucket}px "Crimson Pro", "Palatino Linotype", "Georgia", serif`;
      lastFontBucket = fontBucket;
      lastStyleKind = styleKind;
    }

    const chars = lbl.chars;
    glyphWidthScratch.length = chars.length;
    let rawW = 0;
    for (let c = 0; c < chars.length; c++) {
      const sp = getOutlinedGlyphSprite(chars[c], fontBucket, styleKind);
      const cw = sp ? sp.advance * glyphScale : ctx.measureText(chars[c]).width * glyphScale;
      glyphWidthScratch[c] = cw;
      rawW += cw;
    }

    // Enforce clean minimum font size and gentle tracking on tight curves so letters never crush/overlap
    const minTracking = lbl.kind === 'lake' ? 0.04 : 0.06;
    const trackingPx = clamp(
      lbl.kind === 'lake'
        ? idealPx * lbl.tracking
        : Math.max(
            idealPx * lbl.tracking,
            Math.min(idealPx * 0.52, (arcLen * 0.88 - rawW) / Math.max(1, chars.length - 1)),
          ),
      idealPx * minTracking,
      idealPx * 0.56,
    );
    const totalWordW = rawW + trackingPx * Math.max(0, chars.length - 1);

    // Small lakes use a gentle straight horizontal pill-less label slightly wider than the pond itself;
    // seas strictly stay inside their open-water span (extend slightly only for Tier 3 straits).
    let drawAx = ax;
    let drawAy = ay;
    let drawBx = bx;
    let drawBy = by;
    let drawCx = cx;
    let drawCy = cy;
    let effectiveArcLen = arcLen;

    if (lbl.kind === 'lake' && totalWordW > arcLen * 0.92) {
      // Smoothly render horizontal centered italic lake caption so "Lake Garda" never crushes on narrow lakes
      const halfSpan = totalWordW * 0.56;
      drawAx = midX - halfSpan;
      drawAy = midY;
      drawBx = midX;
      drawBy = midY;
      drawCx = midX + halfSpan;
      drawCy = midY;
      effectiveArcLen = buildArc(drawAx, drawAy, drawBx, drawBy, drawCx, drawCy);
    } else if (totalWordW > arcLen * 0.96) {
      // Reject extreme overflows for tier 0/1 oceans unless gently extending keeps them comfortably spaced
      if (totalWordW > arcLen * (lbl.tier <= 1 ? 1.38 : lbl.tier === 3 ? 1.65 : 1.35)) {
        if (lbl.tier === 0 || lbl.tier === 1) continue;
      }
      // Extend endpoints symmetrically along the chord so `effectiveArcLen >= totalWordW * 1.06`,
      // guaranteeing distToT() NEVER clamps trailing letters on top of each other at t = 1!
      const chordLen = Math.hypot(cx - ax, cy - ay) || 1;
      const ux = (cx - ax) / chordLen;
      const uy = (cy - ay) / chordLen;
      const pad = Math.max(0, (totalWordW * 1.08 - arcLen) * 0.5);
      drawAx = ax - ux * pad;
      drawAy = ay - uy * pad;
      drawCx = cx + ux * pad;
      drawCy = cy + uy * pad;
      effectiveArcLen = buildArc(drawAx, drawAy, drawBx, drawBy, drawCx, drawCy);
    }

    // Light collision guard against previously placed higher-priority water labels & capital stars
    const collR = lbl.kind === 'lake' ? Math.max(18, idealPx * 1.7) : Math.max(22, idealPx * 1.45);
    let guardCount = 1;
    guardXScratch[0] = midX;
    guardYScratch[0] = midY;
    if (totalWordW > 75 && lbl.kind === 'sea') {
      guardCount = 3;
      guardXScratch[1] = 0.75 * drawAx + 0.25 * drawCx;
      guardYScratch[1] = 0.75 * drawAy + 0.25 * drawCy;
      guardXScratch[2] = 0.25 * drawAx + 0.75 * drawCx;
      guardYScratch[2] = 0.25 * drawAy + 0.75 * drawCy;
    }
    let blocked = false;
    const placedLen = placedXScratch.length;
    for (let g = 0; g < guardCount && !blocked; g++) {
      const gx = guardXScratch[g];
      const gy = guardYScratch[g];
      for (let p = 0; p < placedLen; p++) {
        const minD = collR * 0.6 + placedRScratch[p];
        const dx = gx - placedXScratch[p];
        const dy = gy - placedYScratch[p];
        if (dx * dx + dy * dy < minD * minD) {
          blocked = true;
          break;
        }
      }
    }
    if (blocked) continue;
    const storedR = collR * 0.52;
    for (let g = 0; g < guardCount; g++) {
      placedXScratch.push(guardXScratch[g]);
      placedYScratch.push(guardYScratch[g]);
      placedRScratch.push(storedR);
    }

    const alpha =
      baseModeAlpha *
      nightScale *
      zAlpha *
      lbl.alphaMult *
      (lbl.tier === 0 ? 0.92 : lbl.tier === 1 ? 0.88 : lbl.tier === 2 ? 0.86 : 0.84);
    if (alpha <= 0.03) continue;

    ctx.globalAlpha = alpha;
    const startDist = Math.max(0, (effectiveArcLen - totalWordW) * 0.5);
    let cursor = startDist;

    for (let c = 0; c < chars.length; c++) {
      const ch = chars[c];
      const cw = glyphWidthScratch[c];
      const centerD = cursor + cw * 0.5;
      cursor += cw + trackingPx;
      if (ch === ' ') continue;

      const t = distToT(centerD, effectiveArcLen);
      const u = 1 - t;
      const gx = u * u * drawAx + 2 * u * t * drawBx + t * t * drawCx;
      const gy = u * u * drawAy + 2 * u * t * drawBy + t * t * drawCy;
      const ddx = 2 * u * (drawBx - drawAx) + 2 * t * (drawCx - drawBx);
      const ddy = 2 * u * (drawBy - drawAy) + 2 * t * (drawCy - drawBy);
      const angle = Math.atan2(ddy, ddx);

      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);
      ctx.setTransform(
        baseTf.a * cosA + baseTf.c * sinA,
        baseTf.b * cosA + baseTf.d * sinA,
        -baseTf.a * sinA + baseTf.c * cosA,
        -baseTf.b * sinA + baseTf.d * cosA,
        baseTf.a * gx + baseTf.c * gy + baseTf.e,
        baseTf.b * gx + baseTf.d * gy + baseTf.f,
      );

      const sp = getOutlinedGlyphSprite(ch, fontBucket, styleKind);
      if (sp) {
        ctx.drawImage(
          sp.canvas,
          -sp.anchorX * glyphScale,
          -sp.anchorY * glyphScale,
          sp.w * glyphScale,
          sp.h * glyphScale,
        );
      } else {
        ctx.strokeStyle = styleKind === 'sea' ? 'rgba(6, 22, 36, 0.72)' : 'rgba(10, 30, 44, 0.80)';
        ctx.lineWidth = Math.max(2.1, idealPx * 0.18);
        ctx.strokeText(ch, 0, 0.3);
        ctx.fillStyle = styleKind === 'sea' ? 'rgba(214, 236, 248, 0.92)' : 'rgba(222, 244, 252, 0.95)';
        ctx.fillText(ch, 0, 0);
      }
    }
    ctx.setTransform(baseTf);
  }

  ctx.restore();
}
