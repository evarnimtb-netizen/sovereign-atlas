import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as topojson from 'topojson-client';
import { topology as toTopology } from 'topojson-server';
import { presimplify, simplify } from 'topojson-simplify';
import { Delaunay } from 'd3-delaunay';
import polygonClipping, { type MultiPolygon, type Polygon, type Ring } from 'polygon-clipping';
import earcut from 'earcut';
import { EXTRA_GAZETTEER } from './gazetteer.ts';
import {
  HISTORICAL_REGIONS,
  NATURAL_BARRIER_WALLS,
  type HistoricalRegionDef,
  type LandZone,
} from './historicalRegions.ts';
import type {
  EdgeKind,
  EuropeGraphData,
  EuropeLocationsData,
  GraphEdge,
  LocationNode,
  RiverName,
  RiverPath,
  StateNode,
  StateResourceCaps,
  TerrainKind,
} from '../src/types/map.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'public', 'maps');
const ATLAS_DIR = path.join(ROOT, 'node_modules', 'world-atlas');

const EUROPE_ISO_IDS = new Set([
  '008', '020', '040', '056', '070', '100', '112', '191', '196', '203',
  '208', '233', '234', '246', '248', '250', '276', '300', '336', '348',
  '352', '372', '380', '428', '438', '440', '442', '470', '492', '498',
  '499', '528', '578', '616', '620', '642', '643', '674', '688', '703',
  '705', '724', '752', '756', '792', '804', '807', '826', '831', '832',
  '833', '-99',
]);

const EUROPE_EXTRA_NAMES = new Set([
  'Kosovo', 'N. Cyprus', 'Cyprus', 'Vatican', 'San Marino', 'Monaco',
  'Andorra', 'Liechtenstein', 'Malta', 'Åland', 'Iceland', 'Faeroe Is.',
  'Jersey', 'Guernsey', 'Isle of Man',
]);

function normalizeIsoKey(g: any): string {
  const name: string = g.properties?.name ?? '';
  if (name === 'Kosovo') return 'KOS';
  if (name === 'N. Cyprus' || String(g.id) === '196') return '196';
  if (name === 'Vatican' || name === 'San Marino' || String(g.id) === '336' || String(g.id) === '674') return '380';
  if (name === 'Monaco' || String(g.id) === '492') return '250';
  if (name === 'Andorra' || String(g.id) === '020') return '724';
  if (name === 'Liechtenstein' || String(g.id) === '438') return '040';
  if (name === 'Åland' || String(g.id) === '248') return '752';
  if (name === 'Jersey' || name === 'Guernsey' || name === 'Isle of Man' || String(g.id) === '831' || String(g.id) === '832' || String(g.id) === '833') return '826';
  if (name === 'Faeroe Is.' || String(g.id) === '234') return '208';
  if (name === 'Iceland' || String(g.id) === '352') return '352';
  return String(g.id ?? name);
}

const DEG2RAD = Math.PI / 180;
const EARTH_RADIUS_KM = 6371;
const COS_REF = Math.cos(50 * DEG2RAD);

// Relief heightmap constants ("ETM1": [-25..48E, 34..72N], 2048x2048 RGBA8, 32-byte header)
const TERRAIN_ONLY = process.argv.includes('--terrain-only');
const RELIEF_W = 2048;
const RELIEF_H = 2048;
const RELIEF_LON_MIN = -25.0;
const RELIEF_LON_MAX = 48.0;
const RELIEF_LAT_MIN = 34.0;
const RELIEF_LAT_MAX = 72.0;
const RELIEF_SEA_LEVEL = 64;

const SOVEREIGN_CITY_STATES = new Set([
  'Venice', 'Genoa', 'Ragusa', 'Lucca', 'Geneva',
  'Malta', 'Hamburg', 'Lübeck', 'Frankfurt', 'Danzig',
]);

const MARSH_OVERRIDES = new Set([
  'Venice', 'Chioggia', 'Mestre', 'Jesolo',
  'Holland', 'Rotterdam', 'The Hague', 'Haarlem', 'Alkmaar', 'Leeuwarden', 'Groningen',
  'Hamburg', 'Bremen', 'Stade', 'Rovigo', 'Ravenna', 'Bruges', 'Novgorod',
]);

interface SeedDef {
  name: string;
  lon: number;
  lat: number;
  pinned: boolean;
  isCityState: boolean;
  isSovereignSingle: boolean;
  countryId?: string;
  terrain?: TerrainKind;
  riverId?: RiverName | null;
  harborQuality?: number;
  minClearanceKm?: number;
  /** Optional explicit ISO container override (only if seed sits right on a coastal border pixel). */
  isoHint?: string;
}

const PINNED_SEEDS: SeedDef[] = [
  // Venice (< 2,500 km²)
  { name: 'Venice', lon: 12.33, lat: 45.44, pinned: true, isCityState: true, isSovereignSingle: true, countryId: 'venice', terrain: 'marsh', riverId: 'Po', harborQuality: 0.96, minClearanceKm: 18, isoHint: '380' },
  { name: 'Mestre', lon: 12.18, lat: 45.55, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'venice', terrain: 'marsh', minClearanceKm: 14, isoHint: '380' },
  { name: 'Padua', lon: 11.88, lat: 45.41, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'venice', riverId: 'Po', minClearanceKm: 18, isoHint: '380' },
  { name: 'Chioggia', lon: 12.22, lat: 45.19, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'venice', terrain: 'marsh', riverId: 'Po', harborQuality: 0.65, minClearanceKm: 15, isoHint: '380' },
  { name: 'Treviso', lon: 12.25, lat: 45.72, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'venice', minClearanceKm: 18, isoHint: '380' },
  { name: 'Jesolo', lon: 12.66, lat: 45.55, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'venice', terrain: 'marsh', minClearanceKm: 16, isoHint: '380' },
  { name: 'Verona', lon: 10.99, lat: 45.44, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'venice', minClearanceKm: 24, isoHint: '380' },
  { name: 'Vicenza', lon: 11.55, lat: 45.55, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'venice', minClearanceKm: 22, isoHint: '380' },
  { name: 'Brescia', lon: 10.22, lat: 45.54, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'venice', minClearanceKm: 24, isoHint: '380' },
  { name: 'Udine', lon: 13.23, lat: 46.06, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'venice', minClearanceKm: 24, isoHint: '380' },
  { name: 'Trieste', lon: 13.78, lat: 45.65, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'austria', harborQuality: 0.78, minClearanceKm: 24, isoHint: '380' },
  { name: 'Pola', lon: 13.85, lat: 44.87, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'venice', harborQuality: 0.72, minClearanceKm: 24, isoHint: '191' },
  { name: 'Zara', lon: 15.23, lat: 44.12, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'venice', harborQuality: 0.74, minClearanceKm: 26, isoHint: '191' },
  { name: 'Spalato', lon: 16.44, lat: 43.51, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'venice', harborQuality: 0.76, minClearanceKm: 26, isoHint: '191' },
  { name: 'Cattaro', lon: 18.77, lat: 42.42, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'venice', harborQuality: 0.72, minClearanceKm: 22, isoHint: '499' },

  // Ragusa (< 2,000 km²)
  { name: 'Ragusa', lon: 18.10, lat: 42.65, pinned: true, isCityState: true, isSovereignSingle: true, countryId: 'ragusa', harborQuality: 0.88, minClearanceKm: 16, isoHint: '191' },
  { name: 'Ston', lon: 17.68, lat: 42.84, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'venice', minClearanceKm: 15, isoHint: '191' },
  { name: 'Trebinje', lon: 18.35, lat: 42.73, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'ottoman', minClearanceKm: 15, isoHint: '070' },
  { name: 'Herceg Novi', lon: 18.52, lat: 42.46, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'ottoman', minClearanceKm: 16, isoHint: '499' },
  { name: 'Mostar', lon: 17.81, lat: 43.34, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'ottoman', minClearanceKm: 24, isoHint: '070' },

  // Genoa (< 3,000 km²)
  { name: 'Genoa', lon: 8.95, lat: 44.41, pinned: true, isCityState: true, isSovereignSingle: true, countryId: 'genoa', harborQuality: 0.96, minClearanceKm: 16, isoHint: '380' },
  { name: 'Savona', lon: 8.48, lat: 44.31, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'genoa', harborQuality: 0.72, minClearanceKm: 18, isoHint: '380' },
  { name: 'Sanremo', lon: 7.77, lat: 43.82, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'genoa', harborQuality: 0.60, minClearanceKm: 20, isoHint: '380' },
  { name: 'La Spezia', lon: 9.82, lat: 44.10, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'genoa', harborQuality: 0.74, minClearanceKm: 20, isoHint: '380' },
  { name: 'Chiavari', lon: 9.33, lat: 44.32, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'genoa', harborQuality: 0.56, minClearanceKm: 16, isoHint: '380' },
  { name: 'Novi', lon: 8.79, lat: 44.76, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'genoa', minClearanceKm: 16, isoHint: '380' },

  // Lucca
  { name: 'Lucca', lon: 10.50, lat: 43.84, pinned: true, isCityState: true, isSovereignSingle: true, countryId: 'lucca', minClearanceKm: 16, isoHint: '380' },
  { name: 'Pisa', lon: 10.40, lat: 43.71, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'tuscany', harborQuality: 0.78, minClearanceKm: 16, isoHint: '380' },
  { name: 'Pistoia', lon: 10.92, lat: 43.93, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'tuscany', minClearanceKm: 18, isoHint: '380' },
  { name: 'Massa', lon: 10.14, lat: 44.04, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'genoa', minClearanceKm: 16, isoHint: '380' },
  { name: 'Florence', lon: 11.25, lat: 43.77, pinned: true, isCityState: true, isSovereignSingle: false, countryId: 'tuscany', minClearanceKm: 22, isoHint: '380' },
  { name: 'Siena', lon: 11.33, lat: 43.32, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'tuscany', minClearanceKm: 22, isoHint: '380' },
  { name: 'Livorno', lon: 10.31, lat: 43.55, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'tuscany', harborQuality: 0.86, minClearanceKm: 18, isoHint: '380' },

  // Geneva
  { name: 'Geneva', lon: 6.14, lat: 46.20, pinned: true, isCityState: true, isSovereignSingle: true, countryId: 'geneva', riverId: 'Rhone', minClearanceKm: 16, isoHint: '756' },
  { name: 'Nyon', lon: 6.24, lat: 46.39, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'switzerland', minClearanceKm: 16, isoHint: '756' },
  { name: 'Annecy', lon: 6.13, lat: 45.90, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'savoy', minClearanceKm: 18, isoHint: '250' },
  { name: 'Gex', lon: 5.95, lat: 46.32, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'france', minClearanceKm: 16, isoHint: '250' },
  { name: 'Thonon', lon: 6.48, lat: 46.37, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'savoy', minClearanceKm: 16, isoHint: '250' },

  // Malta
  { name: 'Malta', lon: 14.44, lat: 35.89, pinned: true, isCityState: true, isSovereignSingle: true, countryId: 'malta', harborQuality: 0.90, minClearanceKm: 25, isoHint: '470' },

  // Hamburg & Lübeck
  { name: 'Hamburg', lon: 9.99, lat: 53.55, pinned: true, isCityState: true, isSovereignSingle: true, countryId: 'hamburg', terrain: 'marsh', riverId: 'Elbe', harborQuality: 0.96, minClearanceKm: 16, isoHint: '276' },
  { name: 'Lübeck', lon: 10.69, lat: 53.87, pinned: true, isCityState: true, isSovereignSingle: true, countryId: 'lubeck', harborQuality: 0.88, minClearanceKm: 16, isoHint: '276' },
  { name: 'Altona', lon: 9.80, lat: 53.70, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'denmark', riverId: 'Elbe', minClearanceKm: 16, isoHint: '276' },
  { name: 'Stade', lon: 9.48, lat: 53.60, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'sweden', terrain: 'marsh', riverId: 'Elbe', minClearanceKm: 18, isoHint: '276' },
  { name: 'Lauenburg', lon: 10.56, lat: 53.37, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'prussia', riverId: 'Elbe', minClearanceKm: 18, isoHint: '276' },
  { name: 'Kiel', lon: 10.13, lat: 54.32, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'denmark', harborQuality: 0.82, minClearanceKm: 24, isoHint: '276' },
  { name: 'Bremen', lon: 8.80, lat: 53.08, pinned: true, isCityState: true, isSovereignSingle: false, countryId: 'sweden', terrain: 'marsh', harborQuality: 0.84, minClearanceKm: 24, isoHint: '276' },
  { name: 'Schwerin', lon: 11.42, lat: 53.62, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'sweden', minClearanceKm: 24, isoHint: '276' },

  // Frankfurt
  { name: 'Frankfurt', lon: 8.68, lat: 50.11, pinned: true, isCityState: true, isSovereignSingle: true, countryId: 'frankfurt', riverId: 'Rhine', minClearanceKm: 16, isoHint: '276' },
  { name: 'Mainz', lon: 8.25, lat: 50.00, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'bavaria', riverId: 'Rhine', minClearanceKm: 18, isoHint: '276' },
  { name: 'Darmstadt', lon: 8.65, lat: 49.87, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'bavaria', riverId: 'Rhine', minClearanceKm: 18, isoHint: '276' },
  { name: 'Hanau', lon: 8.94, lat: 50.13, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'saxony', minClearanceKm: 16, isoHint: '276' },
  { name: 'Giessen', lon: 8.68, lat: 50.58, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'saxony', minClearanceKm: 20, isoHint: '276' },

  // Danzig
  { name: 'Danzig', lon: 18.65, lat: 54.35, pinned: true, isCityState: true, isSovereignSingle: true, countryId: 'danzig', riverId: 'Vistula', harborQuality: 0.94, minClearanceKm: 18, isoHint: '616' },
  { name: 'Elbing', lon: 19.40, lat: 54.16, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'poland', riverId: 'Vistula', harborQuality: 0.72, minClearanceKm: 20, isoHint: '616' },
  { name: 'Lauenburg Pomerania', lon: 17.75, lat: 54.54, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'prussia', minClearanceKm: 22, isoHint: '616' },
  { name: 'Starogard', lon: 18.53, lat: 53.96, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'poland', riverId: 'Vistula', minClearanceKm: 18, isoHint: '616' },

  // Major European Capitals & Historic Cores
  { name: 'Nice', lon: 7.26, lat: 43.71, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'savoy', harborQuality: 0.74, minClearanceKm: 22, isoHint: '250' },
  { name: 'Turin', lon: 7.68, lat: 45.07, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'savoy', riverId: 'Po', minClearanceKm: 24, isoHint: '380' },
  { name: 'Milan', lon: 9.19, lat: 45.46, pinned: true, isCityState: true, isSovereignSingle: false, countryId: 'spain', riverId: 'Po', minClearanceKm: 22, isoHint: '380' },
  { name: 'Mantua', lon: 10.79, lat: 45.16, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'spain', riverId: 'Po', minClearanceKm: 22, isoHint: '380' },
  { name: 'Parma', lon: 10.33, lat: 44.80, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'papal', riverId: 'Po', minClearanceKm: 22, isoHint: '380' },
  { name: 'Modena', lon: 10.92, lat: 44.65, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'papal', riverId: 'Po', minClearanceKm: 22, isoHint: '380' },
  { name: 'Bologna', lon: 11.34, lat: 44.50, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'papal', riverId: 'Po', minClearanceKm: 22, isoHint: '380' },
  { name: 'Ferrara', lon: 11.62, lat: 44.84, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'papal', riverId: 'Po', minClearanceKm: 22, isoHint: '380' },
  { name: 'Rome', lon: 12.50, lat: 41.90, pinned: true, isCityState: true, isSovereignSingle: false, countryId: 'papal', harborQuality: 0.62, minClearanceKm: 26, isoHint: '380' },
  { name: 'Naples', lon: 14.27, lat: 40.85, pinned: true, isCityState: true, isSovereignSingle: false, countryId: 'spain', harborQuality: 0.88, minClearanceKm: 26, isoHint: '380' },
  { name: 'Palermo', lon: 13.36, lat: 38.12, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'spain', harborQuality: 0.84, minClearanceKm: 28, isoHint: '380' },
  { name: 'Messina', lon: 15.55, lat: 38.19, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'spain', harborQuality: 0.80, minClearanceKm: 26, isoHint: '380' },
  { name: 'Cagliari', lon: 9.12, lat: 39.22, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'spain', harborQuality: 0.72, minClearanceKm: 30, isoHint: '380' },
  { name: 'Ajaccio', lon: 8.74, lat: 41.92, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'genoa', harborQuality: 0.68, minClearanceKm: 28, isoHint: '250' },
  { name: 'Basel', lon: 7.59, lat: 47.56, pinned: true, isCityState: true, isSovereignSingle: false, countryId: 'switzerland', riverId: 'Rhine', minClearanceKm: 22, isoHint: '756' },
  { name: 'Zurich', lon: 8.54, lat: 47.37, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'switzerland', riverId: 'Rhine', minClearanceKm: 22, isoHint: '756' },
  { name: 'Bern', lon: 7.45, lat: 46.95, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'switzerland', riverId: 'Rhine', minClearanceKm: 22, isoHint: '756' },
  { name: 'Cologne', lon: 6.96, lat: 50.94, pinned: true, isCityState: true, isSovereignSingle: false, countryId: 'prussia', riverId: 'Rhine', minClearanceKm: 22, isoHint: '276' },
  { name: 'Aachen', lon: 6.08, lat: 50.78, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'spain', minClearanceKm: 22, isoHint: '276' },
  { name: 'Nuremberg', lon: 11.08, lat: 49.45, pinned: true, isCityState: true, isSovereignSingle: false, countryId: 'bavaria', minClearanceKm: 24, isoHint: '276' },
  { name: 'Augsburg', lon: 10.90, lat: 48.37, pinned: true, isCityState: true, isSovereignSingle: false, countryId: 'bavaria', riverId: 'Danube', minClearanceKm: 24, isoHint: '276' },
  { name: 'Ulm', lon: 9.99, lat: 48.40, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'bavaria', riverId: 'Danube', minClearanceKm: 24, isoHint: '276' },
  { name: 'Munich', lon: 11.58, lat: 48.14, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'bavaria', riverId: 'Danube', minClearanceKm: 26, isoHint: '276' },
  { name: 'Stuttgart', lon: 9.18, lat: 48.78, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'bavaria', minClearanceKm: 24, isoHint: '276' },
  { name: 'Strasbourg', lon: 7.75, lat: 48.58, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'france', riverId: 'Rhine', minClearanceKm: 24, isoHint: '250' },
  { name: 'Dresden', lon: 13.74, lat: 51.05, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'saxony', riverId: 'Elbe', minClearanceKm: 26, isoHint: '276' },
  { name: 'Leipzig', lon: 12.37, lat: 51.34, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'saxony', riverId: 'Elbe', minClearanceKm: 26, isoHint: '276' },
  { name: 'Berlin', lon: 13.40, lat: 52.52, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'prussia', riverId: 'Elbe', minClearanceKm: 28, isoHint: '276' },
  { name: 'Breslau', lon: 17.04, lat: 51.11, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'austria', minClearanceKm: 28, isoHint: '616' },
  { name: 'Konigsberg', lon: 20.51, lat: 54.71, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'prussia', harborQuality: 0.80, minClearanceKm: 30, isoHint: '643' },
  { name: 'Holland', lon: 4.90, lat: 52.37, pinned: true, isCityState: true, isSovereignSingle: false, countryId: 'dutch', terrain: 'marsh', riverId: 'Rhine', harborQuality: 0.98, minClearanceKm: 18, isoHint: '528' },
  { name: 'Rotterdam', lon: 4.48, lat: 51.92, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'dutch', terrain: 'marsh', riverId: 'Rhine', harborQuality: 0.94, minClearanceKm: 18, isoHint: '528' },
  { name: 'Antwerp', lon: 4.40, lat: 51.22, pinned: true, isCityState: true, isSovereignSingle: false, countryId: 'spain', harborQuality: 0.90, minClearanceKm: 20, isoHint: '056' },
  { name: 'Ghent', lon: 3.72, lat: 51.05, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'spain', minClearanceKm: 18, isoHint: '056' },
  { name: 'Bruges', lon: 3.22, lat: 51.21, pinned: true, isCityState: true, isSovereignSingle: false, countryId: 'spain', terrain: 'marsh', harborQuality: 0.82, minClearanceKm: 18, isoHint: '056' },
  { name: 'Brussels', lon: 4.35, lat: 50.85, pinned: true, isCityState: true, isSovereignSingle: false, countryId: 'spain', minClearanceKm: 20, isoHint: '056' },
  { name: 'Liege', lon: 5.57, lat: 50.63, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'spain', minClearanceKm: 22, isoHint: '056' },
  { name: 'London', lon: -0.13, lat: 51.51, pinned: true, isCityState: true, isSovereignSingle: false, countryId: 'england', riverId: 'Thames', harborQuality: 0.98, minClearanceKm: 22, isoHint: '826' },
  { name: 'Bristol', lon: -2.59, lat: 51.45, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'england', harborQuality: 0.86, minClearanceKm: 24, isoHint: '826' },
  { name: 'Norwich', lon: 1.30, lat: 52.63, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'england', harborQuality: 0.72, minClearanceKm: 24, isoHint: '826' },
  { name: 'York', lon: -1.08, lat: 53.96, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'england', minClearanceKm: 26, isoHint: '826' },
  { name: 'Manchester', lon: -2.24, lat: 53.48, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'england', minClearanceKm: 24, isoHint: '826' },
  { name: 'Edinburgh', lon: -3.19, lat: 55.95, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'england', harborQuality: 0.84, minClearanceKm: 28, isoHint: '826' },
  { name: 'Dublin', lon: -6.26, lat: 53.35, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'england', harborQuality: 0.82, minClearanceKm: 28, isoHint: '372' },
  { name: 'Paris', lon: 2.35, lat: 48.86, pinned: true, isCityState: true, isSovereignSingle: false, countryId: 'france', riverId: 'Seine', minClearanceKm: 24, isoHint: '250' },
  { name: 'Rouen', lon: 1.09, lat: 49.44, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'france', riverId: 'Seine', harborQuality: 0.80, minClearanceKm: 24, isoHint: '250' },
  { name: 'Bordeaux', lon: -0.58, lat: 44.84, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'france', harborQuality: 0.84, minClearanceKm: 28, isoHint: '250' },
  { name: 'Nantes', lon: -1.55, lat: 47.22, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'france', harborQuality: 0.80, minClearanceKm: 26, isoHint: '250' },
  { name: 'Lyon', lon: 4.84, lat: 45.76, pinned: true, isCityState: true, isSovereignSingle: false, countryId: 'france', riverId: 'Rhone', minClearanceKm: 26, isoHint: '250' },
  { name: 'Marseille', lon: 5.37, lat: 43.30, pinned: true, isCityState: true, isSovereignSingle: false, countryId: 'france', riverId: 'Rhone', harborQuality: 0.94, minClearanceKm: 24, isoHint: '250' },
  { name: 'Toulouse', lon: 1.44, lat: 43.60, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'france', minClearanceKm: 28, isoHint: '250' },
  { name: 'Lille', lon: 3.06, lat: 50.63, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'france', minClearanceKm: 22, isoHint: '250' },
  { name: 'Lisbon', lon: -9.14, lat: 38.72, pinned: true, isCityState: true, isSovereignSingle: false, countryId: 'portugal', harborQuality: 0.95, minClearanceKm: 28, isoHint: '620' },
  { name: 'Porto', lon: -8.61, lat: 41.15, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'portugal', harborQuality: 0.80, minClearanceKm: 28, isoHint: '620' },
  { name: 'Madrid', lon: -3.70, lat: 40.42, pinned: true, isCityState: true, isSovereignSingle: false, countryId: 'spain', minClearanceKm: 30, isoHint: '724' },
  { name: 'Seville', lon: -5.98, lat: 37.39, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'spain', harborQuality: 0.82, minClearanceKm: 28, isoHint: '724' },
  { name: 'Gibraltar', lon: -5.35, lat: 36.14, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'spain', harborQuality: 0.88, minClearanceKm: 24, isoHint: '724' },
  { name: 'Valencia', lon: -0.38, lat: 39.47, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'spain', harborQuality: 0.82, minClearanceKm: 28, isoHint: '724' },
  { name: 'Barcelona', lon: 2.17, lat: 41.39, pinned: true, isCityState: true, isSovereignSingle: false, countryId: 'spain', harborQuality: 0.88, minClearanceKm: 26, isoHint: '724' },
  { name: 'Bilbao', lon: -2.93, lat: 43.26, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'spain', harborQuality: 0.78, minClearanceKm: 26, isoHint: '724' },
  { name: 'Vienna', lon: 16.37, lat: 48.21, pinned: true, isCityState: true, isSovereignSingle: false, countryId: 'austria', riverId: 'Danube', minClearanceKm: 26, isoHint: '040' },
  { name: 'Prague', lon: 14.44, lat: 50.08, pinned: true, isCityState: true, isSovereignSingle: false, countryId: 'austria', riverId: 'Elbe', minClearanceKm: 28, isoHint: '203' },
  { name: 'Budapest', lon: 19.04, lat: 47.50, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'ottoman', riverId: 'Danube', minClearanceKm: 30, isoHint: '348' },
  { name: 'Krakow', lon: 19.94, lat: 50.06, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'poland', riverId: 'Vistula', minClearanceKm: 28, isoHint: '616' },
  { name: 'Warsaw', lon: 21.01, lat: 52.23, pinned: true, isCityState: true, isSovereignSingle: false, countryId: 'poland', riverId: 'Vistula', minClearanceKm: 30, isoHint: '616' },
  { name: 'Vilnius', lon: 25.28, lat: 54.69, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'poland', minClearanceKm: 34, isoHint: '440' },
  { name: 'Riga', lon: 24.11, lat: 56.95, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'sweden', harborQuality: 0.84, minClearanceKm: 34, isoHint: '428' },
  { name: 'Stockholm', lon: 18.06, lat: 59.33, pinned: true, isCityState: true, isSovereignSingle: false, countryId: 'sweden', harborQuality: 0.90, minClearanceKm: 36, isoHint: '752' },
  { name: 'Gothenburg', lon: 11.97, lat: 57.71, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'sweden', harborQuality: 0.84, minClearanceKm: 34, isoHint: '752' },
  { name: 'Copenhagen', lon: 12.57, lat: 55.68, pinned: true, isCityState: true, isSovereignSingle: false, countryId: 'denmark', harborQuality: 0.94, minClearanceKm: 26, isoHint: '208' },
  { name: 'Oslo', lon: 10.75, lat: 59.91, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'denmark', harborQuality: 0.80, minClearanceKm: 36, isoHint: '578' },
  { name: 'Constantinople', lon: 28.88, lat: 41.08, pinned: true, isCityState: true, isSovereignSingle: false, countryId: 'ottoman', harborQuality: 0.98, minClearanceKm: 26, isoHint: '792' },
  { name: 'Thessalonica', lon: 22.94, lat: 40.64, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'ottoman', harborQuality: 0.84, minClearanceKm: 30, isoHint: '300' },
  { name: 'Athens', lon: 23.73, lat: 37.98, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'ottoman', harborQuality: 0.84, minClearanceKm: 30, isoHint: '300' },
  { name: 'Belgrade', lon: 20.46, lat: 44.82, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'ottoman', riverId: 'Danube', minClearanceKm: 30, isoHint: '688' },
  { name: 'Bucharest', lon: 26.10, lat: 44.43, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'ottoman', riverId: 'Danube', minClearanceKm: 30, isoHint: '642' },
  { name: 'Kyiv', lon: 30.52, lat: 50.45, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'russia', minClearanceKm: 38, isoHint: '804' },
  { name: 'Novgorod', lon: 31.27, lat: 58.52, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'russia', terrain: 'marsh', minClearanceKm: 42, isoHint: '643' },
  { name: 'Moscow', lon: 37.62, lat: 55.75, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'russia', riverId: 'Volga', minClearanceKm: 42, isoHint: '643' },
  { name: 'Nicosia', lon: 33.36, lat: 35.15, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'ottoman', harborQuality: 0.72, minClearanceKm: 32, isoHint: '196' },
  // Explicit coverage pins for #57 (Kosovo, N. Cyprus, Arctic Scandinavia, Kola, Iceland, Faroes)
  { name: 'Pristina & Kosovo', lon: 20.92, lat: 42.60, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'ottoman', minClearanceKm: 34, isoHint: 'KOS' },
  { name: 'Kyrenia', lon: 33.50, lat: 35.30, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'ottoman', harborQuality: 0.72, minClearanceKm: 24, isoHint: '196' },
  { name: 'Tromso', lon: 18.96, lat: 69.65, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'denmark', harborQuality: 0.66, minClearanceKm: 70, isoHint: '578' },
  { name: 'Finnmark', lon: 25.00, lat: 70.00, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'denmark', harborQuality: 0.60, minClearanceKm: 80, isoHint: '578' },
  { name: 'Nordland', lon: 14.40, lat: 67.28, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'denmark', harborQuality: 0.62, minClearanceKm: 75, isoHint: '578' },
  { name: 'Swedish Lapland', lon: 20.00, lat: 67.80, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'sweden', minClearanceKm: 85, isoHint: '752' },
  { name: 'Rovaniemi', lon: 25.73, lat: 66.50, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'sweden', minClearanceKm: 85, isoHint: '246' },
  { name: 'Kola & Murmansk', lon: 33.10, lat: 68.85, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'russia', harborQuality: 0.64, minClearanceKm: 90, isoHint: '643' },
  { name: 'Reykjavik', lon: -21.94, lat: 64.14, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'denmark', harborQuality: 0.72, minClearanceKm: 65, isoHint: '352' },
  { name: 'Akureyri', lon: -18.09, lat: 65.68, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'denmark', harborQuality: 0.60, minClearanceKm: 65, isoHint: '352' },
  { name: 'Faroe Islands', lon: -6.91, lat: 62.01, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'denmark', harborQuality: 0.62, minClearanceKm: 30, isoHint: '208' },
  { name: 'Peloponnese', lon: 22.20, lat: 37.50, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'ottoman', harborQuality: 0.74, minClearanceKm: 38, isoHint: '300' },
  { name: 'Candia & Crete', lon: 24.90, lat: 35.24, pinned: true, isCityState: false, isSovereignSingle: false, countryId: 'venice', harborQuality: 0.76, minClearanceKm: 40, isoHint: '300' },
];

const GAZETTEER: Array<{ name: string; lon: number; lat: number }> = [
  // Italy
  { name: 'Aosta', lon: 7.32, lat: 45.74 }, { name: 'Novara', lon: 8.62, lat: 45.45 }, { name: 'Cuneo', lon: 7.55, lat: 44.39 },
  { name: 'Asti', lon: 8.20, lat: 44.90 }, { name: 'Alessandria', lon: 8.62, lat: 44.91 }, { name: 'Vercelli', lon: 8.42, lat: 45.32 },
  { name: 'Como', lon: 9.08, lat: 45.81 }, { name: 'Bergamo', lon: 9.67, lat: 45.70 }, { name: 'Cremona', lon: 10.02, lat: 45.13 },
  { name: 'Pavia', lon: 9.16, lat: 45.18 }, { name: 'Lodi', lon: 9.50, lat: 45.31 }, { name: 'Sondrio', lon: 9.87, lat: 46.17 },
  { name: 'Belluno', lon: 12.22, lat: 46.14 }, { name: 'Rovigo', lon: 11.79, lat: 45.07 }, { name: 'Pordenone', lon: 12.66, lat: 45.96 },
  { name: 'Gorizia', lon: 13.62, lat: 45.94 }, { name: 'Ravenna', lon: 12.20, lat: 44.42 }, { name: 'Rimini', lon: 12.57, lat: 44.06 },
  { name: 'Forli', lon: 12.04, lat: 44.22 }, { name: 'Reggio Emilia', lon: 10.63, lat: 44.70 }, { name: 'Piacenza', lon: 9.69, lat: 45.05 },
  { name: 'Arezzo', lon: 11.88, lat: 43.46 }, { name: 'Grosseto', lon: 11.11, lat: 42.76 }, { name: 'Carrara', lon: 10.10, lat: 44.08 },
  { name: 'Ancona', lon: 13.52, lat: 43.62 }, { name: 'Pesaro', lon: 12.91, lat: 43.91 }, { name: 'Macerata', lon: 13.45, lat: 43.30 },
  { name: 'Ascoli', lon: 13.57, lat: 42.85 }, { name: 'Perugia', lon: 12.39, lat: 43.11 }, { name: 'Terni', lon: 12.65, lat: 42.56 },
  { name: 'Viterbo', lon: 12.11, lat: 42.42 }, { name: 'Rieti', lon: 12.86, lat: 42.40 }, { name: 'Gaeta', lon: 13.57, lat: 41.21 },
  { name: "L'Aquila", lon: 13.40, lat: 42.35 }, { name: 'Pescara', lon: 14.21, lat: 42.46 }, { name: 'Campobasso', lon: 14.66, lat: 41.56 },
  { name: 'Capua', lon: 14.22, lat: 41.12 }, { name: 'Salerno', lon: 14.77, lat: 40.68 }, { name: 'Benevento', lon: 14.78, lat: 41.13 },
  { name: 'Avellino', lon: 14.79, lat: 40.91 }, { name: 'Potenza', lon: 15.80, lat: 40.64 }, { name: 'Foggia', lon: 15.55, lat: 41.46 },
  { name: 'Bari', lon: 16.87, lat: 41.12 }, { name: 'Brindisi', lon: 17.94, lat: 40.63 }, { name: 'Taranto', lon: 17.24, lat: 40.47 },
  { name: 'Lecce', lon: 18.17, lat: 40.35 }, { name: 'Cosenza', lon: 16.25, lat: 39.30 }, { name: 'Catanzaro', lon: 16.59, lat: 38.91 },
  { name: 'Reggio Calabria', lon: 15.65, lat: 38.11 }, { name: 'Catania', lon: 15.08, lat: 37.50 }, { name: 'Syracuse', lon: 15.29, lat: 37.08 },
  { name: 'Agrigento', lon: 13.58, lat: 37.31 }, { name: 'Trapani', lon: 12.51, lat: 38.02 }, { name: 'Caltanissetta', lon: 14.06, lat: 37.49 },
  { name: 'Sassari', lon: 8.56, lat: 40.73 }, { name: 'Oristano', lon: 8.60, lat: 39.90 }, { name: 'Nuoro', lon: 9.33, lat: 40.32 },
  { name: 'Bastia', lon: 9.45, lat: 42.70 }, { name: 'Trento', lon: 11.12, lat: 46.07 }, { name: 'Bolzano', lon: 11.35, lat: 46.50 },
  // France
  { name: 'Toulon', lon: 5.93, lat: 43.12 }, { name: 'Avignon', lon: 4.81, lat: 43.95 }, { name: 'Aix', lon: 5.45, lat: 43.53 },
  { name: 'Arles', lon: 4.63, lat: 43.68 }, { name: 'Grenoble', lon: 5.72, lat: 45.19 }, { name: 'Valence', lon: 4.89, lat: 44.93 },
  { name: 'Chambery', lon: 5.92, lat: 45.56 }, { name: 'Montpellier', lon: 3.88, lat: 43.61 }, { name: 'Nimes', lon: 4.36, lat: 43.84 },
  { name: 'Carcassonne', lon: 2.35, lat: 43.21 }, { name: 'Perpignan', lon: 2.89, lat: 42.70 }, { name: 'Albi', lon: 2.15, lat: 43.93 },
  { name: 'Rodez', lon: 2.57, lat: 44.35 }, { name: 'Auch', lon: 0.59, lat: 43.65 }, { name: 'Pau', lon: -0.37, lat: 43.30 },
  { name: 'Bayonne', lon: -1.48, lat: 43.49 }, { name: 'Agen', lon: 0.62, lat: 44.20 }, { name: 'Perigueux', lon: 0.72, lat: 45.18 },
  { name: 'Saintes', lon: -0.63, lat: 45.75 }, { name: 'La Rochelle', lon: -1.15, lat: 46.16 }, { name: 'Poitiers', lon: 0.34, lat: 46.58 },
  { name: 'Niort', lon: -0.46, lat: 46.32 }, { name: 'Angers', lon: -0.55, lat: 47.47 }, { name: 'Tours', lon: 0.69, lat: 47.39 },
  { name: 'Le Mans', lon: 0.20, lat: 48.00 }, { name: 'Rennes', lon: -1.68, lat: 48.11 }, { name: 'Vannes', lon: -2.76, lat: 47.66 },
  { name: 'Quimper', lon: -4.10, lat: 47.99 }, { name: 'Brest', lon: -4.49, lat: 48.39 }, { name: 'Saint-Malo', lon: -2.03, lat: 48.65 },
  { name: 'Caen', lon: -0.37, lat: 49.18 }, { name: 'Cherbourg', lon: -1.62, lat: 49.64 }, { name: 'Le Havre', lon: 0.11, lat: 49.49 },
  { name: 'Amiens', lon: 2.30, lat: 49.89 }, { name: 'Calais', lon: 1.86, lat: 50.95 }, { name: 'Arras', lon: 2.78, lat: 50.29 },
  { name: 'Reims', lon: 4.03, lat: 49.26 }, { name: 'Troyes', lon: 4.07, lat: 48.30 }, { name: 'Orleans', lon: 1.91, lat: 47.90 },
  { name: 'Chartres', lon: 1.49, lat: 48.45 }, { name: 'Bourges', lon: 2.39, lat: 47.08 }, { name: 'Blois', lon: 1.33, lat: 47.59 },
  { name: 'Auxerre', lon: 3.57, lat: 47.80 }, { name: 'Dijon', lon: 5.04, lat: 47.32 }, { name: 'Beaune', lon: 4.84, lat: 47.02 },
  { name: 'Macon', lon: 4.83, lat: 46.31 }, { name: 'Besancon', lon: 6.02, lat: 47.24 }, { name: 'Metz', lon: 6.18, lat: 49.12 },
  { name: 'Nancy', lon: 6.18, lat: 48.69 }, { name: 'Verdun', lon: 5.38, lat: 49.16 }, { name: 'Colmar', lon: 7.36, lat: 48.08 },
  { name: 'Limoges', lon: 1.26, lat: 45.83 }, { name: 'Angouleme', lon: 0.16, lat: 45.65 }, { name: 'Clermont', lon: 3.08, lat: 45.78 },
  { name: 'Moulins', lon: 3.33, lat: 46.57 }, { name: 'Nevers', lon: 3.16, lat: 46.99 }, { name: 'Aurillac', lon: 2.45, lat: 44.93 },
  { name: 'Le Puy', lon: 3.88, lat: 45.04 }, { name: 'Bourg', lon: 5.23, lat: 46.20 }, { name: 'Privas', lon: 4.60, lat: 44.74 },
  // Low Countries & Germany
  { name: 'The Hague', lon: 4.30, lat: 52.07 }, { name: 'Haarlem', lon: 4.64, lat: 52.38 }, { name: 'Utrecht', lon: 5.12, lat: 52.09 },
  { name: 'Alkmaar', lon: 4.75, lat: 52.63 }, { name: 'Leeuwarden', lon: 5.79, lat: 53.20 }, { name: 'Groningen', lon: 6.57, lat: 53.22 },
  { name: 'Zwolle', lon: 6.10, lat: 52.51 }, { name: 'Arnhem', lon: 5.91, lat: 51.98 }, { name: 'Middelburg', lon: 3.61, lat: 51.50 },
  { name: 'Breda', lon: 4.77, lat: 51.59 }, { name: 'Eindhoven', lon: 5.47, lat: 51.44 }, { name: 'Maastricht', lon: 5.69, lat: 50.85 },
  { name: 'Namur', lon: 4.87, lat: 50.47 }, { name: 'Mons', lon: 3.95, lat: 50.45 }, { name: 'Tournai', lon: 3.39, lat: 50.61 },
  { name: 'Luxembourg', lon: 6.13, lat: 49.61 }, { name: 'Arlon', lon: 5.82, lat: 49.68 }, { name: 'Trier', lon: 6.64, lat: 49.76 },
  { name: 'Dusseldorf', lon: 6.78, lat: 51.23 }, { name: 'Dortmund', lon: 7.47, lat: 51.51 }, { name: 'Essen', lon: 7.01, lat: 51.46 },
  { name: 'Bonn', lon: 7.10, lat: 50.73 }, { name: 'Koblenz', lon: 7.60, lat: 50.36 }, { name: 'Munster', lon: 7.63, lat: 51.96 },
  { name: 'Osnabruck', lon: 8.05, lat: 52.28 }, { name: 'Bielefeld', lon: 8.53, lat: 52.02 }, { name: 'Paderborn', lon: 8.75, lat: 51.72 },
  { name: 'Oldenburg', lon: 8.21, lat: 53.14 }, { name: 'Emden', lon: 7.21, lat: 53.37 }, { name: 'Hanover', lon: 9.73, lat: 52.38 },
  { name: 'Brunswick', lon: 10.52, lat: 52.27 }, { name: 'Hildesheim', lon: 9.95, lat: 52.15 }, { name: 'Gottingen', lon: 9.93, lat: 51.53 },
  { name: 'Kassel', lon: 9.48, lat: 51.31 }, { name: 'Marburg', lon: 8.77, lat: 50.81 }, { name: 'Mannheim', lon: 8.47, lat: 49.49 },
  { name: 'Heidelberg', lon: 8.69, lat: 49.40 }, { name: 'Speyer', lon: 8.44, lat: 49.32 }, { name: 'Kaiserslautern', lon: 7.77, lat: 49.44 },
  { name: 'Saarbrucken', lon: 7.00, lat: 49.24 }, { name: 'Karlsruhe', lon: 8.40, lat: 49.01 }, { name: 'Freiburg', lon: 7.85, lat: 48.00 },
  { name: 'Constance', lon: 9.18, lat: 47.66 }, { name: 'Tubingen', lon: 9.05, lat: 48.52 }, { name: 'Heilbronn', lon: 9.22, lat: 49.14 },
  { name: 'Wurzburg', lon: 9.95, lat: 49.79 }, { name: 'Bamberg', lon: 10.90, lat: 49.89 }, { name: 'Bayreuth', lon: 11.58, lat: 49.95 },
  { name: 'Regensburg', lon: 12.10, lat: 49.01 }, { name: 'Passau', lon: 13.43, lat: 48.57 }, { name: 'Landshut', lon: 12.15, lat: 48.54 },
  { name: 'Ingolstadt', lon: 11.43, lat: 48.76 }, { name: 'Kempten', lon: 10.31, lat: 47.73 }, { name: 'Rosenheim', lon: 12.13, lat: 47.86 },
  { name: 'Magdeburg', lon: 11.63, lat: 52.13 }, { name: 'Halle', lon: 11.97, lat: 51.48 }, { name: 'Erfurt', lon: 11.03, lat: 50.98 },
  { name: 'Weimar', lon: 11.33, lat: 50.98 }, { name: 'Jena', lon: 11.59, lat: 50.93 }, { name: 'Zwickau', lon: 12.49, lat: 50.72 },
  { name: 'Chemnitz', lon: 12.92, lat: 50.83 }, { name: 'Bautzen', lon: 14.42, lat: 51.18 }, { name: 'Cottbus', lon: 14.33, lat: 51.76 },
  { name: 'Potsdam', lon: 13.06, lat: 52.40 }, { name: 'Brandenburg', lon: 12.56, lat: 52.41 }, { name: 'Stendal', lon: 11.86, lat: 52.61 },
  { name: 'Frankfurt Oder', lon: 14.55, lat: 52.35 }, { name: 'Rostock', lon: 12.10, lat: 54.09 }, { name: 'Wismar', lon: 11.46, lat: 53.89 },
  { name: 'Stralsund', lon: 13.08, lat: 54.31 }, { name: 'Greifswald', lon: 13.38, lat: 54.09 }, { name: 'Stettin', lon: 14.55, lat: 53.43 },
  { name: 'Kolberg', lon: 15.58, lat: 54.18 }, { name: 'Koslin', lon: 16.18, lat: 54.19 }, { name: 'Schleswig', lon: 9.55, lat: 54.52 },
  { name: 'Flensburg', lon: 9.43, lat: 54.79 }, { name: 'Luneburg', lon: 10.41, lat: 53.25 }, { name: 'Insterburg', lon: 21.81, lat: 54.63 },
  { name: 'Tilsit', lon: 21.88, lat: 55.08 }, { name: 'Allenstein', lon: 20.48, lat: 53.78 }, { name: 'Marienwerder', lon: 18.93, lat: 53.73 },
  // Switzerland, Austria, Bohemia
  { name: 'Lausanne', lon: 6.63, lat: 46.52 }, { name: 'Fribourg', lon: 7.15, lat: 46.81 }, { name: 'Neuchatel', lon: 6.93, lat: 46.99 },
  { name: 'Lucerne', lon: 8.31, lat: 47.05 }, { name: 'Sion', lon: 7.36, lat: 46.23 }, { name: 'Chur', lon: 9.53, lat: 46.85 },
  { name: 'St Gallen', lon: 9.38, lat: 47.42 }, { name: 'Lugano', lon: 8.95, lat: 46.00 }, { name: 'Bregenz', lon: 9.75, lat: 47.50 },
  { name: 'Innsbruck', lon: 11.40, lat: 47.26 }, { name: 'Salzburg', lon: 13.05, lat: 47.80 }, { name: 'Linz', lon: 14.29, lat: 48.31 },
  { name: 'St Polten', lon: 15.63, lat: 48.20 }, { name: 'Krems', lon: 15.60, lat: 48.41 }, { name: 'Graz', lon: 15.44, lat: 47.07 },
  { name: 'Klagenfurt', lon: 14.31, lat: 46.62 }, { name: 'Villach', lon: 13.85, lat: 46.61 }, { name: 'Maribor', lon: 15.65, lat: 46.56 },
  { name: 'Ljubljana', lon: 14.51, lat: 46.06 }, { name: 'Pilsen', lon: 13.38, lat: 49.74 }, { name: 'Budweis', lon: 14.47, lat: 48.97 },
  { name: 'Karlsbad', lon: 12.87, lat: 50.23 }, { name: 'Liberec', lon: 15.06, lat: 50.77 }, { name: 'Hradec', lon: 15.83, lat: 50.21 },
  { name: 'Brno', lon: 16.61, lat: 49.20 }, { name: 'Olomouc', lon: 17.25, lat: 49.59 }, { name: 'Ostrava', lon: 18.29, lat: 49.82 },
  { name: 'Liegnitz', lon: 16.16, lat: 51.21 }, { name: 'Oppeln', lon: 17.92, lat: 50.67 }, { name: 'Glatz', lon: 16.65, lat: 50.44 },
  // Britain & Ireland
  { name: 'Canterbury', lon: 1.08, lat: 51.28 }, { name: 'Dover', lon: 1.31, lat: 51.13 }, { name: 'Brighton', lon: -0.14, lat: 50.82 },
  { name: 'Winchester', lon: -1.31, lat: 51.06 }, { name: 'Portsmouth', lon: -1.09, lat: 50.82 }, { name: 'Salisbury', lon: -1.79, lat: 51.07 },
  { name: 'Exeter', lon: -3.53, lat: 50.72 }, { name: 'Plymouth', lon: -4.14, lat: 50.38 }, { name: 'Truro', lon: -5.05, lat: 50.26 },
  { name: 'Oxford', lon: -1.26, lat: 51.75 }, { name: 'Cambridge', lon: 0.12, lat: 52.21 }, { name: 'Ipswich', lon: 1.15, lat: 52.06 },
  { name: 'Colchester', lon: 0.90, lat: 51.89 }, { name: 'Gloucester', lon: -2.24, lat: 51.86 }, { name: 'Worcester', lon: -2.22, lat: 52.19 },
  { name: 'Birmingham', lon: -1.89, lat: 52.48 }, { name: 'Leicester', lon: -1.13, lat: 52.64 }, { name: 'Lincoln', lon: -0.54, lat: 53.23 },
  { name: 'Nottingham', lon: -1.15, lat: 52.95 }, { name: 'Sheffield', lon: -1.47, lat: 53.38 }, { name: 'Shrewsbury', lon: -2.75, lat: 52.71 },
  { name: 'Chester', lon: -2.89, lat: 53.19 }, { name: 'Liverpool', lon: -2.99, lat: 53.41 }, { name: 'Leeds', lon: -1.55, lat: 53.80 },
  { name: 'Hull', lon: -0.34, lat: 53.75 }, { name: 'Lancaster', lon: -2.80, lat: 54.05 }, { name: 'Carlisle', lon: -2.93, lat: 54.90 },
  { name: 'Durham', lon: -1.58, lat: 54.78 }, { name: 'Newcastle', lon: -1.62, lat: 54.98 }, { name: 'Cardiff', lon: -3.18, lat: 51.48 },
  { name: 'Swansea', lon: -3.94, lat: 51.62 }, { name: 'Aberystwyth', lon: -4.08, lat: 52.42 }, { name: 'Caernarfon', lon: -4.27, lat: 53.14 },
  { name: 'Glasgow', lon: -4.25, lat: 55.86 }, { name: 'Dumfries', lon: -3.61, lat: 55.07 }, { name: 'Perth', lon: -3.43, lat: 56.40 },
  { name: 'Dundee', lon: -2.97, lat: 56.46 }, { name: 'Aberdeen', lon: -2.10, lat: 57.15 }, { name: 'Inverness', lon: -4.22, lat: 57.48 },
  { name: 'Cork', lon: -8.48, lat: 51.90 }, { name: 'Waterford', lon: -7.11, lat: 52.26 }, { name: 'Limerick', lon: -8.63, lat: 52.66 },
  { name: 'Galway', lon: -9.05, lat: 53.27 }, { name: 'Sligo', lon: -8.47, lat: 54.27 }, { name: 'Belfast', lon: -5.93, lat: 54.60 },
  { name: 'Derry', lon: -7.31, lat: 54.99 },
  // Iberia
  { name: 'Braga', lon: -8.42, lat: 41.55 }, { name: 'Coimbra', lon: -8.41, lat: 40.21 }, { name: 'Evora', lon: -7.91, lat: 38.57 },
  { name: 'Faro', lon: -7.93, lat: 37.02 }, { name: 'Braganca', lon: -6.76, lat: 41.81 }, { name: 'Coruna', lon: -8.40, lat: 43.36 },
  { name: 'Vigo', lon: -8.72, lat: 42.24 }, { name: 'Oviedo', lon: -5.85, lat: 43.36 }, { name: 'Santander', lon: -3.80, lat: 43.46 },
  { name: 'Leon', lon: -5.57, lat: 42.60 }, { name: 'Burgos', lon: -3.70, lat: 42.34 }, { name: 'Valladolid', lon: -4.72, lat: 41.65 },
  { name: 'Salamanca', lon: -5.66, lat: 40.97 }, { name: 'Pamplona', lon: -1.65, lat: 42.82 }, { name: 'Logrono', lon: -2.45, lat: 42.47 },
  { name: 'Zaragoza', lon: -0.88, lat: 41.65 }, { name: 'Huesca', lon: -0.41, lat: 42.14 }, { name: 'Teruel', lon: -1.11, lat: 40.35 },
  { name: 'Lleida', lon: 0.62, lat: 41.62 }, { name: 'Girona', lon: 2.82, lat: 41.98 }, { name: 'Tarragona', lon: 1.25, lat: 41.12 },
  { name: 'Alicante', lon: -0.48, lat: 38.35 }, { name: 'Murcia', lon: -1.13, lat: 37.99 }, { name: 'Cartagena', lon: -0.99, lat: 37.60 },
  { name: 'Palma', lon: 2.65, lat: 39.57 }, { name: 'Toledo', lon: -4.02, lat: 39.86 }, { name: 'Cuenca', lon: -2.13, lat: 40.07 },
  { name: 'Caceres', lon: -6.37, lat: 39.48 }, { name: 'Badajoz', lon: -6.97, lat: 38.88 }, { name: 'Cordoba', lon: -4.78, lat: 37.88 },
  { name: 'Granada', lon: -3.60, lat: 37.18 }, { name: 'Malaga', lon: -4.42, lat: 36.72 }, { name: 'Cadiz', lon: -6.29, lat: 36.53 },
  { name: 'Almeria', lon: -2.46, lat: 36.84 }, { name: 'Huelva', lon: -6.95, lat: 37.26 },
  // Hungary, Balkans, Poland, Baltic, Russia, Scandinavia
  { name: 'Pressburg', lon: 17.11, lat: 48.15 }, { name: 'Kosice', lon: 21.26, lat: 48.72 }, { name: 'Gyor', lon: 17.64, lat: 47.69 },
  { name: 'Pecs', lon: 18.23, lat: 46.07 }, { name: 'Szeged', lon: 20.15, lat: 46.25 }, { name: 'Debrecen', lon: 21.63, lat: 47.53 },
  { name: 'Timisoara', lon: 21.23, lat: 45.75 }, { name: 'Cluj', lon: 23.60, lat: 46.77 }, { name: 'Sibiu', lon: 24.15, lat: 45.80 },
  { name: 'Brasov', lon: 25.60, lat: 45.65 }, { name: 'Zagreb', lon: 15.98, lat: 45.81 }, { name: 'Fiume', lon: 14.44, lat: 45.33 },
  { name: 'Osijek', lon: 18.69, lat: 45.55 }, { name: 'Sarajevo', lon: 18.41, lat: 43.86 }, { name: 'Banja Luka', lon: 17.19, lat: 44.77 },
  { name: 'Nis', lon: 21.90, lat: 43.32 }, { name: 'Scutari', lon: 19.51, lat: 42.07 }, { name: 'Durres', lon: 19.45, lat: 41.32 },
  { name: 'Skopje', lon: 21.43, lat: 42.00 }, { name: 'Sofia', lon: 23.32, lat: 42.70 }, { name: 'Plovdiv', lon: 24.75, lat: 42.14 },
  { name: 'Varna', lon: 27.91, lat: 43.21 }, { name: 'Adrianople', lon: 26.56, lat: 41.68 }, { name: 'Patras', lon: 21.73, lat: 38.25 },
  { name: 'Larissa', lon: 22.42, lat: 39.64 }, { name: 'Chania', lon: 24.02, lat: 35.51 }, { name: 'Candia', lon: 25.15, lat: 35.34 },
  { name: 'Craiova', lon: 23.80, lat: 44.32 }, { name: 'Iasi', lon: 27.60, lat: 47.16 },
  { name: 'Chisinau', lon: 28.86, lat: 47.01 }, { name: 'Odessa', lon: 30.73, lat: 46.48 }, { name: 'Lviv', lon: 24.03, lat: 49.84 },
  { name: 'Poznan', lon: 16.92, lat: 52.41 }, { name: 'Torun', lon: 18.60, lat: 53.01 }, { name: 'Lodz', lon: 19.46, lat: 51.76 },
  { name: 'Lublin', lon: 22.57, lat: 51.25 }, { name: 'Bialystok', lon: 23.16, lat: 53.13 }, { name: 'Kaunas', lon: 23.90, lat: 54.90 },
  { name: 'Minsk', lon: 27.56, lat: 53.90 }, { name: 'Grodno', lon: 23.83, lat: 53.67 }, { name: 'Vitebsk', lon: 30.20, lat: 55.19 },
  { name: 'Tartu', lon: 26.72, lat: 58.38 }, { name: 'Reval', lon: 24.75, lat: 59.44 }, { name: 'Narva', lon: 28.19, lat: 59.38 },
  { name: 'Smolensk', lon: 32.05, lat: 54.78 }, { name: 'Pskov', lon: 28.33, lat: 57.81 }, { name: 'Tver', lon: 35.91, lat: 56.86 },
  { name: 'Yaroslavl', lon: 39.88, lat: 57.63 }, { name: 'Vologda', lon: 39.89, lat: 59.22 }, { name: 'Vladimir', lon: 40.41, lat: 56.13 },
  { name: 'Tula', lon: 37.62, lat: 54.19 }, { name: 'Ryazan', lon: 39.74, lat: 54.63 }, { name: 'Kursk', lon: 36.19, lat: 51.73 },
  { name: 'Voronezh', lon: 39.20, lat: 51.67 }, { name: 'Kharkiv', lon: 36.23, lat: 49.99 }, { name: 'Poltava', lon: 34.55, lat: 49.59 },
  { name: 'Crimea', lon: 34.10, lat: 45.05 }, { name: 'Rostov', lon: 39.70, lat: 47.23 }, { name: 'Arkhangelsk', lon: 40.52, lat: 64.54 },
  { name: 'Aarhus', lon: 10.20, lat: 56.16 }, { name: 'Aalborg', lon: 9.92, lat: 57.05 }, { name: 'Odense', lon: 10.40, lat: 55.40 },
  { name: 'Malmo', lon: 13.00, lat: 55.60 }, { name: 'Linkoping', lon: 15.62, lat: 58.41 }, { name: 'Uppsala', lon: 17.64, lat: 59.86 },
  { name: 'Gavle', lon: 17.14, lat: 60.67 }, { name: 'Falun', lon: 15.63, lat: 60.61 }, { name: 'Visby', lon: 18.29, lat: 57.64 },
  { name: 'Bergen', lon: 5.32, lat: 60.39 }, { name: 'Stavanger', lon: 5.73, lat: 58.97 }, { name: 'Trondheim', lon: 10.39, lat: 63.43 },
  { name: 'Turku', lon: 22.27, lat: 60.45 }, { name: 'Helsingfors', lon: 24.94, lat: 60.17 }, { name: 'Viipuri', lon: 28.75, lat: 60.71 },
  { name: 'Oulu', lon: 25.47, lat: 65.01 },
];

const RIVERS: RiverPath[] = [
  { id: 'Rhine', coords: [[8.3, 46.8], [7.6, 47.6], [7.8, 48.6], [8.3, 49.5], [7.5, 50.3], [6.95, 50.95], [6.6, 51.6], [5.4, 51.9], [4.3, 52.0]] },
  { id: 'Danube', coords: [[8.5, 48.0], [10.8, 48.6], [12.1, 49.0], [14.3, 48.3], [16.4, 48.2], [17.9, 47.8], [19.05, 47.5], [19.1, 45.8], [20.5, 44.8], [22.8, 44.1], [25.6, 43.7], [28.0, 44.8], [29.6, 45.3]] },
  { id: 'Po', coords: [[7.3, 44.7], [7.9, 45.1], [9.2, 45.1], [10.5, 45.0], [11.6, 44.9], [12.45, 44.95]] },
  { id: 'Rhone', coords: [[8.0, 46.5], [6.6, 46.3], [4.85, 45.75], [4.8, 44.9], [4.8, 43.9], [4.7, 43.4]] },
  { id: 'Seine', coords: [[4.5, 47.7], [3.6, 48.5], [2.35, 48.85], [1.4, 49.15], [0.2, 49.45]] },
  { id: 'Thames', coords: [[-2.0, 51.7], [-1.2, 51.75], [-0.5, 51.45], [-0.1, 51.5], [0.7, 51.48]] },
  { id: 'Elbe', coords: [[15.3, 50.5], [14.4, 50.4], [13.7, 51.05], [12.3, 51.9], [11.4, 52.8], [10.0, 53.55], [8.7, 53.9]] },
  { id: 'Vistula', coords: [[19.1, 49.7], [20.0, 50.06], [21.6, 51.2], [21.0, 52.25], [19.4, 52.8], [18.6, 53.6], [18.8, 54.35]] },
  { id: 'Volga', coords: [[34.4, 56.9], [36.5, 56.9], [38.9, 57.5], [40.0, 57.6], [42.0, 56.8], [43.0, 56.2]] },
];

// Extra rivers for valley carving in heightmap only (Loire, Inn, Adige)
const LOIRE_VALLEY: Array<[number, number]> = [[4.0, 44.9], [3.9, 45.5], [3.3, 46.5], [2.9, 47.3], [1.9, 47.9], [0.7, 47.4], [-0.5, 47.4], [-1.6, 47.2], [-2.2, 47.28]];
const ALPINE_VALLEYS: Array<Array<[number, number]>> = [
  // Inn Valley (Chur/Engadin -> Innsbruck -> Kufstein -> Passau)
  [[9.85, 46.55], [10.65, 47.12], [11.40, 47.26], [12.17, 47.58], [12.60, 48.20]],
  // Adige / Eisack Valley (Brenner -> Bolzano -> Trento -> Verona)
  [[11.50, 47.00], [11.43, 46.72], [11.35, 46.50], [11.12, 46.07], [10.99, 45.44]],
  // Upper Rhone / Valais Valley (Brig -> Sion -> Lake Geneva)
  [[8.00, 46.32], [7.36, 46.23], [6.96, 46.24], [6.88, 46.40]],
  // Drava Valley (Lienz -> Villach -> Klagenfurt -> Maribor)
  [[12.77, 46.83], [13.85, 46.61], [14.31, 46.62], [15.65, 46.56]],
];

// 16 Explicit Historic European Mountain Pass Valleys carved directly into ETM1 with
// wide flat-bottomed U-valley floors (unmistakable green/highland clickable corridors
// between towering flanking impassable granite peaks — never flattening the peaks themselves!).
interface HistoricPassDef {
  id: string;
  /** Flat valley floor half-width in degrees (t = 1.0 across entire floor -> 3–4 clickable ETM1 texels!). */
  flatHalfDeg: number;
  /** Smooth valley-wall rise half-width outside the flat floor. */
  slopeWidthDeg: number;
  /** Target raw valley floor elevation above seaLevel (~22..36 -> byte ~92..108 -> norm ~0.15..0.23). */
  floorElev: number;
  coords: Array<[number, number]>;
}

const HISTORIC_PASSES: HistoricPassDef[] = [
  // 1. Brenner Pass (Innsbruck <-> Sterzing <-> Bolzano <-> Trento)
  { id: 'Brenner', flatHalfDeg: 0.12, slopeWidthDeg: 0.17, floorElev: 28, coords: [[11.40, 47.34], [11.46, 47.12], [11.50, 47.00], [11.50, 46.78], [11.35, 46.50], [11.12, 46.07]] },
  // 2. Reschen Pass / Via Claudia Augusta (Upper Inn / Landeck <-> Reschensee <-> Vinschgau <-> Bolzano)
  { id: 'Reschen', flatHalfDeg: 0.11, slopeWidthDeg: 0.16, floorElev: 32, coords: [[10.56, 47.14], [10.52, 46.96], [10.51, 46.83], [10.56, 46.63], [10.88, 46.63], [11.16, 46.67], [11.35, 46.50]] },
  // 3. Gotthard Pass (Lucerne / Altdorf <-> Andermatt <-> Airolo <-> Bellinzona <-> Como)
  { id: 'Gotthard', flatHalfDeg: 0.11, slopeWidthDeg: 0.16, floorElev: 32, coords: [[8.62, 46.98], [8.64, 46.85], [8.58, 46.65], [8.56, 46.55], [8.76, 46.40], [9.02, 46.19], [9.04, 45.88]] },
  // 4. Simplon Pass (Brig / Valais <-> Simplon <-> Domodossola <-> Maggiore)
  { id: 'Simplon', flatHalfDeg: 0.10, slopeWidthDeg: 0.15, floorElev: 33, coords: [[7.86, 46.31], [8.00, 46.32], [8.03, 46.25], [8.29, 46.11], [8.48, 45.92], [8.62, 45.65]] },
  // 5. Great St. Bernard Pass (Martigny / Lake Geneva <-> Great St. Bernard <-> Aosta <-> Ivrea)
  { id: 'GreatStBernard', flatHalfDeg: 0.10, slopeWidthDeg: 0.15, floorElev: 34, coords: [[7.07, 46.18], [7.09, 46.08], [7.17, 45.87], [7.26, 45.78], [7.32, 45.74], [7.70, 45.66], [7.88, 45.47]] },
  // 6. Mont Cenis Pass (Chambéry / Maurienne <-> Modane <-> Susa <-> Turin)
  { id: 'MontCenis', flatHalfDeg: 0.12, slopeWidthDeg: 0.17, floorElev: 30, coords: [[5.95, 45.54], [6.45, 45.27], [6.75, 45.22], [6.90, 45.25], [7.05, 45.14], [7.45, 45.08], [7.68, 45.07]] },
  // 7. Semmering Pass (Vienna / Wiener Neustadt <-> Semmering <-> Bruck <-> Graz)
  { id: 'Semmering', flatHalfDeg: 0.12, slopeWidthDeg: 0.18, floorElev: 26, coords: [[16.24, 47.82], [16.02, 47.70], [15.83, 47.64], [15.65, 47.54], [15.27, 47.41], [15.44, 47.07]] },
  // 8. Roncesvalles Pass (Bayonne <-> Saint-Jean-Pied-de-Port <-> Roncesvalles <-> Pamplona)
  { id: 'Roncesvalles', flatHalfDeg: 0.11, slopeWidthDeg: 0.16, floorElev: 28, coords: [[-1.36, 43.36], [-1.24, 43.16], [-1.32, 43.01], [-1.48, 42.88], [-1.65, 42.82]] },
  // 9. Somport Pass (Pau / Oloron <-> Somport <-> Jaca <-> Huesca)
  { id: 'Somport', flatHalfDeg: 0.10, slopeWidthDeg: 0.15, floorElev: 32, coords: [[-0.55, 43.18], [-0.55, 42.96], [-0.53, 42.80], [-0.55, 42.57], [-0.45, 42.26]] },
  // 10. Le Perthus Pass (Perpignan <-> Le Perthus <-> Figueres <-> Girona)
  { id: 'LePerthus', flatHalfDeg: 0.12, slopeWidthDeg: 0.17, floorElev: 24, coords: [[2.92, 42.85], [2.89, 42.70], [2.86, 42.46], [2.95, 42.26], [2.82, 41.98]] },
  // 11. Iron Gates (Danube Gorge: Banat <-> Orșova <-> Turnu Severin <-> Wallachia/Serbia)
  { id: 'IronGates', flatHalfDeg: 0.13, slopeWidthDeg: 0.18, floorElev: 20, coords: [[21.45, 44.72], [21.95, 44.62], [22.38, 44.70], [22.66, 44.63], [22.92, 44.48]] },
  // 12. Predeal Pass (Brașov / Southern Transylvania <-> Prahova Valley <-> Ploiești / Bucharest)
  { id: 'Predeal', flatHalfDeg: 0.12, slopeWidthDeg: 0.17, floorElev: 28, coords: [[25.60, 45.66], [25.58, 45.50], [25.55, 45.35], [25.72, 45.16], [26.02, 44.94]] },
  // 13. Dukla Pass (Rzeszów / Krosno <-> Dukla <-> Prešov <-> Košice)
  { id: 'Dukla', flatHalfDeg: 0.12, slopeWidthDeg: 0.17, floorElev: 28, coords: [[21.75, 49.70], [21.68, 49.55], [21.70, 49.42], [21.56, 49.30], [21.24, 49.00], [21.26, 48.72]] },
  // 14. Shipka Pass (Tarnovo / Gabrovo <-> Shipka <-> Kazanlak <-> Plovdiv)
  { id: 'Shipka', flatHalfDeg: 0.11, slopeWidthDeg: 0.16, floorElev: 28, coords: [[25.45, 43.02], [25.32, 42.87], [25.32, 42.74], [25.39, 42.62], [25.40, 42.42], [25.10, 42.24]] },
  // 15. Dovrefjell / Gudbrandsdalen Corridor (Oslo / Lillehammer <-> Dombås <-> Oppdal <-> Trondheim)
  { id: 'Dovrefjell', flatHalfDeg: 0.15, slopeWidthDeg: 0.22, floorElev: 28, coords: [[10.75, 60.20], [10.47, 61.12], [9.85, 61.60], [9.13, 62.08], [9.68, 62.59], [10.12, 63.02], [10.39, 63.43]] },
  // 16. Darial / Caucasus Pass (Vladikavkaz <-> Darial Gorge <-> Tbilisi corridor)
  { id: 'Darial', flatHalfDeg: 0.13, slopeWidthDeg: 0.19, floorElev: 30, coords: [[44.68, 43.10], [44.63, 42.74], [44.48, 42.50], [44.72, 42.10]] },
];

type MountainStyle = 'alpine' | 'wooded' | 'cordillera' | 'fjord_plateau' | 'basalt';

// Georeferenced European Mountain Ridge Spines:
// ~25–30% slimmer footprints so valleys breathe naturally + distinct regional styles!
interface MountainSpine {
  height: number;
  widthDeg: number;
  style?: MountainStyle;
  coords: Array<[number, number]>;
}

const MOUNTAIN_SPINES: MountainSpine[] = [
  // Alps (cragged multifractal peaks + glacial cirques; slimmer footprint so Inn/Adige/Rhone/Po valleys breathe!)
  { height: 212, widthDeg: 0.72, style: 'alpine', coords: [[7.4, 44.0], [6.9, 44.8], [6.86, 45.83], [7.8, 46.05], [8.5, 46.55], [9.8, 46.45], [11.2, 46.85], [12.7, 47.08], [13.8, 46.5], [14.7, 46.3]] },
  { height: 112, widthDeg: 0.48, style: 'alpine', coords: [[6.4, 46.4], [7.2, 47.0], [8.1, 47.3], [9.3, 47.1], [10.6, 47.25]] }, // Bernese / Pre-Alps
  { height: 96, widthDeg: 0.44, style: 'alpine', coords: [[10.8, 46.2], [11.9, 46.55], [12.9, 46.65]] }, // Dolomites
  // Pyrenees (sharp alpine crest, slimmer)
  { height: 158, widthDeg: 0.50, style: 'alpine', coords: [[-1.6, 43.15], [-0.4, 42.85], [0.7, 42.68], [1.9, 42.5], [3.0, 42.42]] },
  // Carpathian Arc (gentler wooded arc + High Tatras accent)
  { height: 108, widthDeg: 0.62, style: 'wooded', coords: [[17.6, 48.6], [19.4, 49.2], [21.3, 49.1], [23.3, 48.5], [24.8, 47.4], [25.9, 46.2], [25.4, 45.45], [23.6, 45.28], [22.1, 45.15]] },
  { height: 55, widthDeg: 0.28, style: 'alpine', coords: [[19.8, 49.18], [20.3, 49.16]] }, // High Tatras crest
  // Apennines (wooded Tuscan/Umbrian & central spine)
  { height: 90, widthDeg: 0.44, style: 'wooded', coords: [[8.5, 44.48], [9.6, 44.4], [10.8, 44.15], [11.7, 43.75], [12.7, 43.05], [13.55, 42.4], [14.2, 41.7], [15.4, 40.8], [16.2, 39.5], [15.85, 38.25]] },
  // Sicily, Corsica, Sardinia, Crete (Mediterranean cordilleras)
  { height: 108, widthDeg: 0.38, style: 'cordillera', coords: [[13.2, 37.85], [14.3, 37.85], [15.0, 37.75], [15.35, 38.05]] }, // Sicily / Etna
  { height: 102, widthDeg: 0.30, style: 'cordillera', coords: [[8.95, 42.5], [9.05, 42.05], [9.15, 41.65]] }, // Corsica
  { height: 72, widthDeg: 0.38, style: 'cordillera', coords: [[9.0, 40.8], [9.3, 40.0], [9.2, 39.3]] }, // Sardinia
  { height: 96, widthDeg: 0.30, style: 'cordillera', coords: [[23.85, 35.38], [24.8, 35.22], [25.7, 35.15]] }, // Crete
  // Dinaric Alps (wooded karst ridges)
  { height: 92, widthDeg: 0.54, style: 'wooded', coords: [[14.5, 45.45], [15.6, 44.5], [17.0, 43.75], [18.2, 43.1], [19.4, 42.65], [20.1, 41.8]] },
  // Balkan / Stara Planina, Rhodope, Pindus
  { height: 88, widthDeg: 0.46, style: 'wooded', coords: [[22.6, 43.3], [24.4, 42.75], [26.2, 42.75], [27.3, 42.8]] },
  { height: 96, widthDeg: 0.48, style: 'wooded', coords: [[23.2, 41.9], [24.5, 41.6], [25.5, 41.45]] },
  { height: 98, widthDeg: 0.44, style: 'cordillera', coords: [[20.5, 40.6], [21.0, 39.7], [21.8, 38.9], [22.2, 37.9], [22.4, 37.1]] },
  // Scandinavian Mountains / Kjølen (fjord-cut Norwegian plateau!)
  { height: 118, widthDeg: 0.96, style: 'fjord_plateau', coords: [[6.2, 59.0], [6.8, 60.5], [7.8, 61.8], [9.4, 62.7], [11.8, 63.8], [13.5, 65.2], [15.2, 66.8]] },
  // Northern Scandinavian Arctic ridge (Troms / Finnmark fjord plateau)
  { height: 96, widthDeg: 0.96, style: 'fjord_plateau', coords: [[15.2, 66.8], [18.5, 68.5], [22.0, 69.5], [26.5, 70.1]] },
  // Massif Central, Jura, Vosges, Black Forest, Harz (gentler wooded uplands)
  { height: 64, widthDeg: 0.80, style: 'wooded', coords: [[2.4, 45.5], [3.2, 45.2], [3.8, 44.6], [3.4, 44.1]] },
  { height: 54, widthDeg: 0.32, style: 'wooded', coords: [[5.85, 46.1], [6.45, 46.8], [7.2, 47.4]] },
  { height: 54, widthDeg: 0.32, style: 'wooded', coords: [[6.8, 47.8], [7.2, 48.5], [7.5, 49.0]] },
  { height: 56, widthDeg: 0.34, style: 'wooded', coords: [[7.85, 47.75], [8.25, 48.4], [8.6, 48.9]] },
  { height: 46, widthDeg: 0.36, style: 'wooded', coords: [[10.2, 51.78], [10.9, 51.72]] },
  // Bohemian Rim: Ore Mountains, Sudeten, Bohemian Forest (wooded)
  { height: 64, widthDeg: 0.38, style: 'wooded', coords: [[12.3, 50.3], [13.4, 50.7], [14.3, 50.85], [15.7, 50.75], [17.0, 50.2]] },
  { height: 56, widthDeg: 0.36, style: 'wooded', coords: [[12.6, 49.8], [13.2, 49.1], [14.0, 48.7]] },
  // Iberian Chains (arid Mediterranean cordilleras)
  { height: 94, widthDeg: 0.50, style: 'cordillera', coords: [[-6.8, 43.0], [-4.8, 43.05], [-3.0, 42.9], [-1.8, 42.8]] },
  { height: 64, widthDeg: 0.52, style: 'cordillera', coords: [[-2.8, 42.0], [-1.7, 41.2], [-0.9, 40.3]] },
  { height: 78, widthDeg: 0.45, style: 'cordillera', coords: [[-6.2, 40.25], [-4.4, 40.65], [-3.0, 41.0]] },
  { height: 122, widthDeg: 0.44, style: 'cordillera', coords: [[-4.8, 36.8], [-3.3, 37.08], [-2.2, 37.2]] },
  // British Isles (basalt Scottish Highlands + gentler wooded Pennines / Cambrian Mts)
  { height: 78, widthDeg: 0.62, style: 'basalt', coords: [[-5.2, 56.6], [-4.4, 57.1], [-3.8, 57.5], [-4.8, 58.1]] },
  { height: 40, widthDeg: 0.38, style: 'wooded', coords: [[-2.3, 53.3], [-2.2, 54.1], [-2.4, 54.8]] },
  { height: 46, widthDeg: 0.38, style: 'basalt', coords: [[-4.0, 53.0], [-3.8, 52.3], [-3.4, 51.8]] },
  // Iceland: 3 distinct compact glacier massifs + volcanic headlands (NO single radial island-wide cone!)
  { height: 124, widthDeg: 0.46, style: 'alpine', coords: [[-17.35, 64.28], [-16.65, 64.45], [-16.05, 64.58]] }, // Vatnajökull
  { height: 96, widthDeg: 0.30, style: 'alpine', coords: [[-19.05, 64.80], [-18.62, 64.84]] },                     // Hofsjökull
  { height: 92, widthDeg: 0.30, style: 'alpine', coords: [[-20.38, 64.58], [-19.95, 64.78]] },                     // Langjökull
  { height: 64, widthDeg: 0.32, style: 'basalt', coords: [[-18.85, 65.85], [-18.25, 65.62]] },                     // Tröllaskagi headland
  { height: 54, widthDeg: 0.34, style: 'basalt', coords: [[-23.25, 65.85], [-22.45, 66.05]] },                     // Westfjords headland
  // Crimea Yaila, Valdai Hills & Ardennes
  { height: 64, widthDeg: 0.30, style: 'cordillera', coords: [[33.7, 44.45], [34.4, 44.7], [35.3, 44.95]] },
  { height: 26, widthDeg: 1.15, style: 'wooded', coords: [[32.4, 57.2], [33.5, 57.8], [34.8, 58.2]] },
  { height: 40, widthDeg: 0.48, style: 'wooded', coords: [[4.8, 50.0], [5.8, 50.2], [6.8, 50.35]] },
  // Surrounding Mediterranean / Anatolian / Maghreb / Caucasus context relief inside ETM1 [-25..48E, 34..72N]
  // (eliminates flat ocean/grey seam across the Bosphorus, Aegean, Gibraltar, and Caucasus!)
  { height: 96, widthDeg: 0.78, style: 'cordillera', coords: [[27.6, 37.3], [30.5, 37.1], [33.8, 37.3], [36.8, 37.9], [40.5, 38.7], [44.2, 39.2]] }, // Taurus Mts
  { height: 92, widthDeg: 0.68, style: 'wooded', coords: [[30.2, 40.9], [33.8, 41.3], [37.6, 40.9], [41.4, 40.8]] },                                 // Pontic Mts
  { height: 142, widthDeg: 0.82, style: 'alpine', coords: [[39.6, 43.8], [42.5, 43.2], [45.4, 42.3], [47.8, 41.3]] },                                // Greater Caucasus
  { height: 84, widthDeg: 0.72, style: 'cordillera', coords: [[-5.6, 35.2], [-2.5, 34.9], [1.5, 35.8], [5.5, 36.3], [9.4, 36.1]] },                 // Rif & Tell Atlas
];

// ---- Helpers ----
function createRng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2D(ix: number, iy: number): number {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function valueNoise2D(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const a = hash2D(ix, iy);
  const b = hash2D(ix + 1, iy);
  const c = hash2D(ix, iy + 1);
  const d = hash2D(ix + 1, iy + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm2D(x: number, y: number, octaves = 4): number {
  let sum = 0, amp = 0.5, freq = 1.0, norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise2D(x * freq, y * freq) * amp;
    norm += amp;
    freq *= 2.04;
    amp *= 0.5;
  }
  return sum / norm;
}

function ridgedFbm2D(x: number, y: number, octaves = 4): number {
  let sum = 0, amp = 0.5, freq = 1.0, norm = 0;
  for (let i = 0; i < octaves; i++) {
    const n = valueNoise2D(x * freq, y * freq);
    const r = 1.0 - Math.abs(n * 2.0 - 1.0);
    sum += r * r * amp;
    norm += amp;
    freq *= 2.12;
    amp *= 0.5;
  }
  return sum / norm;
}

function lonLatToUnit3D(lon: number, lat: number): [number, number, number] {
  const phi = lat * DEG2RAD;
  const lambda = lon * DEG2RAD;
  const c = Math.cos(phi);
  return [c * Math.cos(lambda), c * Math.sin(lambda), Math.sin(phi)];
}

function haversineKm(lon1: number, lat1: number, lon2: number, lat2: number): number {
  const dLat = (lat2 - lat1) * DEG2RAD;
  const dLon = (lon2 - lon1) * DEG2RAD;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * DEG2RAD) * Math.cos(lat2 * DEG2RAD) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

function pointToPolylineDist(lon: number, lat: number, coords: Array<[number, number]>, cosScale: number): number {
  let minD2 = Infinity;
  const px = lon * cosScale;
  const py = lat;
  for (let i = 0; i < coords.length - 1; i++) {
    const ax = coords[i][0] * cosScale, ay = coords[i][1];
    const bx = coords[i + 1][0] * cosScale, by = coords[i + 1][1];
    const dx = bx - ax, dy = by - ay;
    const l2 = dx * dx + dy * dy;
    const t = l2 > 1e-10 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
    const ddx = px - (ax + t * dx);
    const ddy = py - (ay + t * dy);
    const d2 = ddx * ddx + ddy * ddy;
    if (d2 < minD2) minD2 = d2;
  }
  return Math.sqrt(minD2);
}

function pointToSegmentDistKm(lon: number, lat: number, ax: number, ay: number, bx: number, by: number): number {
  const cos = Math.cos(lat * DEG2RAD);
  const px = lon * cos, py = lat;
  const x1 = ax * cos, y1 = ay, x2 = bx * cos, y2 = by;
  const dx = x2 - x1, dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  const t = len2 > 1e-9 ? Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / len2)) : 0;
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy)) * 111.32;
}

function ringAreaSqDeg(ring: Ring): number {
  let sum = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    sum += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  }
  return Math.abs(sum) * 0.5;
}

function multiPolygonAreaKm2(mp: MultiPolygon): number {
  let area = 0;
  for (const poly of mp) {
    if (!poly.length) continue;
    const outer = poly[0];
    let avgLat = 0;
    for (const p of outer) avgLat += p[1];
    avgLat /= outer.length;
    const deg2Km2 = 111.32 * 111.32 * Math.max(0.2, Math.cos(avgLat * DEG2RAD));
    let polyDeg = ringAreaSqDeg(outer);
    for (let h = 1; h < poly.length; h++) polyDeg -= ringAreaSqDeg(poly[h]);
    area += Math.max(0, polyDeg) * deg2Km2;
  }
  return area;
}

function multiPolygonCentroid(mp: MultiPolygon): [number, number] {
  let bestPoly: Polygon | null = null;
  let bestArea = -1;
  for (const poly of mp) {
    if (!poly.length) continue;
    const a = ringAreaSqDeg(poly[0]);
    if (a > bestArea) { bestArea = a; bestPoly = poly; }
  }
  if (!bestPoly) return [0, 0];
  const ring = bestPoly[0];
  let cx = 0, cy = 0, signed = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    const [x0, y0] = ring[i];
    const [x1, y1] = ring[i + 1];
    const cross = x0 * y1 - x1 * y0;
    signed += cross;
    cx += (x0 + x1) * cross;
    cy += (y0 + y1) * cross;
  }
  if (Math.abs(signed) < 1e-9) {
    return [
      ring.reduce((s, p) => s + p[0], 0) / ring.length,
      ring.reduce((s, p) => s + p[1], 0) / ring.length,
    ];
  }
  return [cx / (3 * signed), cy / (3 * signed)];
}

function ensureClosed(ring: Ring): Ring {
  if (!ring.length) return ring;
  const f = ring[0], l = ring[ring.length - 1];
  if (Math.abs(f[0] - l[0]) > 1e-7 || Math.abs(f[1] - l[1]) > 1e-7) return [...ring, [f[0], f[1]]];
  return ring;
}

function geoToMultiPolygon(geom: any): MultiPolygon {
  if (geom.type === 'Polygon') return [geom.coordinates as Polygon];
  if (geom.type === 'MultiPolygon') return geom.coordinates as MultiPolygon;
  return [];
}

// Strip Russia's Siberian/Chukotka antimeridian wrap (lon < 0 on mainland ring) so
// polygon-clipping never draws a fake ocean band from -25E to +29E across the Norwegian Sea!
function sanitizeAntimeridianMp(mp: MultiPolygon): MultiPolygon {
  return mp.map((poly) =>
    poly.map((ring) => {
      let hasNeg = false, hasPos = false;
      for (const [x] of ring) {
        if (x < -10) hasNeg = true;
        if (x > 20) hasPos = true;
      }
      if (hasNeg && hasPos) {
        return ensureClosed(ring.map(([x, y]) => [x < 0 ? 179.99 : x, y] as [number, number]));
      }
      return ring;
    }),
  );
}

function sanitizeMultiPolygon(mp: MultiPolygon, minAreaDeg = 0.0005): MultiPolygon {
  const out: MultiPolygon = [];
  for (const poly of mp) {
    if (!poly.length) continue;
    const outer = ensureClosed(poly[0]);
    if (outer.length < 4 || ringAreaSqDeg(outer) < minAreaDeg) continue;
    const holes: Ring[] = [];
    for (let h = 1; h < poly.length; h++) {
      const hole = ensureClosed(poly[h]);
      if (hole.length >= 4 && ringAreaSqDeg(hole) >= minAreaDeg * 0.5) holes.push(hole);
    }
    out.push([outer, ...holes]);
  }
  return out;
}

interface PolyBbox {
  poly: Polygon;
  minX: number; maxX: number; minY: number; maxY: number;
}

function buildPolyIndex(mp: MultiPolygon): PolyBbox[] {
  return mp.map((poly) => {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const [x, y] of poly[0]) {
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
    return { poly, minX, maxX, minY, maxY };
  });
}

function pointInRing(x: number, y: number, ring: Ring): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-18) + xi) inside = !inside;
  }
  return inside;
}

function pointInLand(x: number, y: number, idx: PolyBbox[]): boolean {
  for (const pb of idx) {
    if (x < pb.minX || x > pb.maxX || y < pb.minY || y > pb.maxY) continue;
    if (!pointInRing(x, y, pb.poly[0])) continue;
    let inHole = false;
    for (let h = 1; h < pb.poly.length; h++) {
      if (pointInRing(x, y, pb.poly[h])) { inHole = true; break; }
    }
    if (!inHole) return true;
  }
  return false;
}

// Rotated elliptical Gaussian for zero-seam plateaus, shallow sea basins & biome zones
function rotGauss(
  lon: number,
  lat: number,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  angleDeg = 0,
): number {
  const rad = angleDeg * DEG2RAD;
  const c = Math.cos(rad), s = Math.sin(rad);
  const dx = lon - cx, dy = lat - cy;
  const u = (dx * c + dy * s) / rx;
  const v = (-dx * s + dy * c) / ry;
  return Math.exp(-(u * u + v * v));
}

// Historical 1667 Flooded Netherlands & Major European Lakes carved DIRECTLY into EGM3 & ETM1!
function chaikinSmoothClosedRing(ring: Ring, iterations = 2, ratio = 0.25): Ring {
  let pts = ensureClosed(ring).slice(0, -1);
  if (pts.length < 3) return ensureClosed(ring);
  const keep = 1 - ratio;
  for (let pass = 0; pass < iterations; pass++) {
    const next: Array<[number, number]> = [];
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const p = pts[i];
      const q = pts[(i + 1) % n];
      next.push([keep * p[0] + ratio * q[0], keep * p[1] + ratio * q[1]]);
      next.push([ratio * p[0] + keep * q[0], ratio * p[1] + keep * q[1]]);
    }
    pts = next;
  }
  return ensureClosed(pts);
}

// Smooth small coastal island rings (e.g. West Frisian Islands, Balearic/Aegean/Dalmatian islets)
// that are 100% surrounded by sea (never touching an international border).
function smoothSmallIslandsMp(mp: MultiPolygon): MultiPolygon {
  return mp.map((poly) => {
    if (!poly.length) return poly;
    const outer = ensureClosed(poly[0]);
    const area = ringAreaSqDeg(outer);
    if (area < 0.16 && poly.length === 1) {
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const [x, y] of outer) {
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
      }
      const isFrisian = minX >= 4.5 && maxX <= 7.6 && minY >= 52.9 && maxY <= 53.75;
      const passes = isFrisian ? 2 : outer.length <= 16 ? 2 : 1;
      const ratio = isFrisian ? 0.25 : 0.22;
      return [chaikinSmoothClosedRing(outer, passes, ratio)];
    }
    return poly;
  });
}

// Saltwater tidal bays & estuaries open to the North Sea (carved into EGM3 & ETM1; remain coastal!)
const CARVED_SEA_WATERS_RAW: ReadonlyArray<{ id: string; ring: Ring }> = [
  {
    // Historical 1667 Zuiderzee — breaches the modern 1932 Afsluitdijk open into the Wadden Sea,
    // leaving Amsterdam (4.90,52.37), Alkmaar (4.75,52.63), Utrecht (5.12,52.09), Zwolle (6.10,52.51),
    // and Leeuwarden (5.79,53.20) dry on its historic waterfronts.
    id: 'Zuiderzee',
    ring: [
      [4.88, 53.22], [5.48, 53.26], [5.44, 53.06], [5.38, 52.92],
      [5.52, 52.84], [5.76, 52.82], [5.92, 52.66], [5.86, 52.46],
      [5.64, 52.32], [5.36, 52.26], [5.12, 52.29], [5.00, 52.36],
      [5.04, 52.46], [5.14, 52.60], [5.24, 52.70], [5.14, 52.82],
      [5.02, 52.92], [4.90, 52.98],
    ],
  },
  {
    // Westerschelde tidal estuary (separates Zeeuws-Vlaanderen from Walcheren/Middelburg)
    id: 'Westerschelde',
    ring: [
      [3.32, 51.45], [3.62, 51.44], [3.94, 51.43], [4.26, 51.37],
      [4.22, 51.32], [3.88, 51.36], [3.56, 51.38], [3.32, 51.40],
    ],
  },
  {
    // Oosterschelde tidal estuary (carves Walcheren & Schouwen-Duiveland islands cleanly)
    id: 'Oosterschelde',
    ring: [
      [3.45, 51.64], [3.76, 51.63], [4.06, 51.60], [4.24, 51.53],
      [4.16, 51.48], [3.92, 51.53], [3.68, 51.56], [3.45, 51.57],
    ],
  },
  {
    // Haringvliet / Hollands Diep (separates Goeree-Overflakkee from South Holland / Rotterdam)
    id: 'Haringvliet',
    ring: [
      [3.68, 51.84], [4.02, 51.82], [4.38, 51.78], [4.66, 51.73],
      [4.58, 51.68], [4.26, 51.71], [3.96, 51.75], [3.68, 51.77],
    ],
  },
  {
    // Historic Dollart Bay (Ems estuary between Groningen and East Frisia)
    id: 'Dollart',
    ring: [
      [6.92, 53.44], [7.18, 53.36], [7.22, 53.24], [7.06, 53.20],
      [6.96, 53.28], [6.88, 53.38],
    ],
  },
];

// Freshwater inland lakes carved directly into EGM3 & ETM1 (NOT saltwater ocean for port/naval flags!)
const CARVED_INLAND_LAKES_RAW: ReadonlyArray<{ id: string; ring: Ring }> = [
  {
    // Historic 1667 Haarlemmermeer (large inland sea SW of Amsterdam, drained 1852)
    id: 'Haarlemmermeer',
    ring: [
      [4.60, 52.34], [4.75, 52.34], [4.78, 52.27],
      [4.72, 52.19], [4.60, 52.19], [4.56, 52.26],
    ],
  },
  {
    id: 'Ladoga',
    ring: [
      [30.92, 61.58], [31.55, 61.78], [32.35, 61.48], [32.85, 61.02],
      [32.68, 60.48], [32.15, 60.12], [31.32, 59.94], [30.98, 60.06],
      [30.95, 60.58], [30.52, 61.10],
    ],
  },
  {
    id: 'Onega',
    ring: [
      [34.62, 62.65], [35.22, 62.92], [35.68, 62.45], [36.18, 62.02],
      [36.32, 61.48], [35.85, 61.05], [35.10, 60.96], [34.48, 61.35],
      [34.35, 61.88], [34.42, 62.30],
    ],
  },
  {
    id: 'Peipus',
    ring: [
      [27.25, 58.98], [27.72, 58.88], [27.85, 58.42], [27.78, 57.92],
      [27.52, 57.82], [27.28, 58.18], [27.08, 58.52], [26.96, 58.82],
    ],
  },
  {
    id: 'Vanern',
    ring: [
      [13.15, 59.38], [13.95, 59.32], [14.08, 58.92], [13.52, 58.55],
      [12.72, 58.38], [12.38, 58.68], [12.62, 59.10],
    ],
  },
  {
    id: 'Vattern',
    ring: [
      [14.62, 58.88], [14.92, 58.62], [14.78, 58.22], [14.32, 57.78],
      [14.12, 57.92], [14.28, 58.42], [14.42, 58.74],
    ],
  },
  {
    id: 'Saimaa',
    ring: [
      [28.15, 62.45], [28.88, 62.32], [29.38, 61.95], [28.95, 61.55],
      [28.72, 61.18], [28.08, 61.10], [27.62, 61.42], [27.95, 61.78],
      [27.68, 62.12],
    ],
  },
  {
    id: 'Balaton',
    ring: [
      [17.24, 46.72], [17.62, 46.90], [18.18, 47.04], [18.22, 46.94],
      [17.75, 46.80], [17.34, 46.68],
    ],
  },
  {
    // Lake Geneva / Lac Léman (smooth authentic crescent; keeps Geneva 6.14,46.20, Nyon, Lausanne & Thonon dry on shore)
    id: 'Geneva',
    ring: [
      [6.19, 46.23], [6.23, 46.30], [6.30, 46.37], [6.40, 46.43],
      [6.54, 46.47], [6.68, 46.48], [6.82, 46.45], [6.91, 46.41],
      [6.84, 46.38], [6.70, 46.39], [6.56, 46.40], [6.42, 46.37],
      [6.31, 46.31], [6.23, 46.24],
    ],
  },
  {
    id: 'Constance',
    ring: [
      [9.02, 47.74], [9.38, 47.66], [9.74, 47.52], [9.62, 47.46],
      [9.25, 47.56], [9.00, 47.64],
    ],
  },
  // ---- Additional Russian / Karelian Lakes ----
  {
    id: 'Ilmen',
    ring: [
      [31.18, 58.48], [31.55, 58.46], [31.70, 58.26], [31.48, 58.12],
      [31.12, 58.18], [31.02, 58.36],
    ],
  },
  {
    id: 'Beloye',
    ring: [
      [37.45, 60.38], [37.88, 60.32], [37.98, 60.12], [37.72, 60.01],
      [37.32, 60.08], [37.24, 60.26],
    ],
  },
  {
    id: 'Vygozero',
    ring: [
      [34.55, 63.82], [35.02, 63.74], [35.24, 63.42], [34.96, 63.18],
      [34.48, 63.28], [34.36, 63.58],
    ],
  },
  {
    id: 'Imandra',
    ring: [
      [32.65, 68.12], [33.20, 68.02], [33.36, 67.62], [32.95, 67.38],
      [32.42, 67.55], [32.35, 67.92],
    ],
  },
  // ---- Finnish Lakeland ----
  {
    id: 'Paijanne',
    ring: [
      [25.55, 62.22], [25.80, 62.02], [25.66, 61.64], [25.55, 61.22],
      [25.28, 61.20], [25.14, 61.58], [25.26, 61.96],
    ],
  },
  {
    id: 'Oulujarvi',
    ring: [
      [26.95, 64.52], [27.48, 64.58], [27.86, 64.38], [27.62, 64.14],
      [27.12, 64.16], [26.80, 64.34],
    ],
  },
  {
    id: 'Inari',
    ring: [
      [27.65, 69.26], [28.32, 69.22], [28.58, 68.96], [28.15, 68.74],
      [27.52, 68.76], [27.24, 69.02],
    ],
  },
  {
    id: 'Pielinen',
    ring: [
      [29.32, 63.56], [29.68, 63.52], [30.18, 63.16], [29.96, 62.92],
      [29.60, 63.06], [29.36, 63.34],
    ],
  },
  {
    id: 'Kallavesi',
    ring: [
      [27.52, 63.12], [27.92, 63.06], [28.05, 62.78], [27.72, 62.66],
      [27.45, 62.82],
    ],
  },
  {
    id: 'Nasijarvi',
    ring: [
      [23.62, 61.82], [23.92, 61.76], [23.95, 61.54], [23.72, 61.50],
      [23.56, 61.64],
    ],
  },
  // ---- Sweden & Norway ----
  {
    id: 'Malaren',
    ring: [
      [16.12, 59.48], [16.95, 59.56], [17.78, 59.42], [17.72, 59.25],
      [16.92, 59.22], [16.08, 59.32],
    ],
  },
  {
    id: 'Hjalmaren',
    ring: [
      [15.32, 59.30], [15.95, 59.32], [16.05, 59.16], [15.55, 59.12],
      [15.22, 59.20],
    ],
  },
  {
    id: 'Storsjon',
    ring: [
      [14.12, 63.36], [14.62, 63.30], [14.58, 63.02], [14.22, 62.98],
      [13.98, 63.16],
    ],
  },
  {
    id: 'Mjosa',
    ring: [
      [10.52, 61.10], [10.82, 60.94], [11.12, 60.70], [11.20, 60.42],
      [11.02, 60.46], [10.82, 60.74], [10.48, 60.96],
    ],
  },
  // ---- Central, Alpine, Italian, Balkan, German & British Isles Lakes ----
  {
    // Lac de Neuchâtel (smooth authentic SW–NE Swiss Jura basin curve)
    id: 'Neuchatel',
    ring: [
      [6.65, 46.78], [6.72, 46.86], [6.82, 46.94], [6.94, 47.00],
      [7.01, 46.97], [6.92, 46.89], [6.81, 46.82], [6.71, 46.76],
    ],
  },
  {
    id: 'Garda',
    ring: [
      [10.82, 45.88], [10.88, 45.72], [10.74, 45.46], [10.52, 45.46],
      [10.56, 45.64], [10.74, 45.82],
    ],
  },
  {
    id: 'Como',
    ring: [
      [9.30, 46.16], [9.38, 46.00], [9.36, 45.84], [9.24, 45.92],
      [9.08, 45.82], [9.14, 46.02],
    ],
  },
  {
    id: 'Maggiore',
    ring: [
      [8.72, 46.16], [8.76, 45.96], [8.64, 45.74], [8.54, 45.78],
      [8.58, 46.00],
    ],
  },
  {
    id: 'Trasimeno',
    ring: [
      [12.04, 43.18], [12.18, 43.16], [12.17, 43.08], [12.04, 43.09],
    ],
  },
  {
    id: 'Neusiedl',
    ring: [
      [16.72, 47.94], [16.84, 47.90], [16.80, 47.66], [16.68, 47.70],
    ],
  },
  {
    id: 'Muritz',
    ring: [
      [12.60, 53.50], [12.76, 53.48], [12.78, 53.34], [12.62, 53.35],
    ],
  },
  {
    id: 'Skadar',
    ring: [
      [19.12, 42.32], [19.44, 42.22], [19.46, 42.06], [19.22, 42.10],
      [19.08, 42.22],
    ],
  },
  {
    id: 'Ohrid',
    ring: [
      [20.68, 41.18], [20.80, 41.14], [20.78, 40.92], [20.66, 40.96],
    ],
  },
  {
    id: 'Prespa',
    ring: [
      [20.92, 41.00], [21.10, 40.98], [21.12, 40.82], [20.94, 40.84],
    ],
  },
  {
    id: 'LoughNeagh',
    ring: [
      [-6.54, 54.72], [-6.24, 54.70], [-6.26, 54.50], [-6.54, 54.52],
    ],
  },
  {
    id: 'LochLomond',
    ring: [
      [-4.70, 56.30], [-4.58, 56.20], [-4.54, 56.02], [-4.64, 56.06],
    ],
  },
];

const CARVED_SEA_WATERS_MP: MultiPolygon = CARVED_SEA_WATERS_RAW.map((w) => [
  chaikinSmoothClosedRing(w.ring, 3, 0.25),
]);
const CARVED_INLAND_LAKES_MP: MultiPolygon = CARVED_INLAND_LAKES_RAW.map((w) => [
  chaikinSmoothClosedRing(w.ring, 3, 0.25),
]);
const ALL_CARVED_WATERS_MP: MultiPolygon = [...CARVED_SEA_WATERS_MP, ...CARVED_INLAND_LAKES_MP];
const CARVED_INLAND_LAKES_IDX: PolyBbox[] = buildPolyIndex(CARVED_INLAND_LAKES_MP);

// Expanded European clip covering Iceland, Faroe Is., Northern Norway/Lapland, Kola, Cyprus, & curved eastern Russia!
const EUROPE_CLIP: Polygon = [[
  [-25.0, 34.0], [35.5, 34.0], [35.5, 36.2], [27.0, 36.2], [26.2, 39.8], [28.8, 40.9], [30.0, 42.0],
  [37.2, 44.6], [39.9, 46.8], [41.2, 48.2], [42.4, 49.6], [43.2, 51.3], [42.7, 52.8], [43.4, 54.4],
  [44.6, 56.1], [44.1, 57.9], [42.8, 59.6], [43.5, 61.4], [43.0, 63.1], [43.8, 65.5], [43.2, 68.5],
  [39.5, 70.5], [30.5, 71.8], [20.0, 72.0], [5.0, 70.0], [-12.0, 68.0], [-25.0, 67.5], [-25.0, 34.0],
]];
const ANATOLIA_MASK: Polygon = [[[26.3, 36.2], [31.8, 36.2], [31.8, 41.2], [29.1, 41.2], [28.8, 40.6], [26.3, 39.8], [26.3, 36.2]]];
const AFRICA_MASK: Polygon = [[[-25.0, 34.0], [11.5, 34.0], [11.5, 36.9], [8.0, 36.6], [-2.0, 35.8], [-5.6, 35.95], [-11.2, 35.5], [-25.0, 35.5], [-25.0, 34.0]]];
const EUROPE_PLAYABLE_MASK: MultiPolygon = polygonClipping.difference(
  polygonClipping.difference([EUROPE_CLIP], ANATOLIA_MASK),
  AFRICA_MASK,
);

// Rasterize MultiPolygon land mask + 2-pass Chamfer distance transforms (exact WebGL texel-center mapping)
function rasterizeLandAndChamfer(
  landMp: MultiPolygon,
  w: number,
  h: number,
  lonMin: number,
  lonMax: number,
  latMin: number,
  latMax: number,
): { landMask: Uint8Array; seaDist: Float32Array; landDist: Float32Array } {
  const landMask = new Uint8Array(w * h);
  const lonToX = (lon: number) => ((lon - lonMin) / (lonMax - lonMin)) * w;
  const latToY = (lat: number) => ((latMax - lat) / (latMax - latMin)) * h;

  const fillRingToggle = (ring: Ring, delta: number) => {
    let minY = h, maxY = -1;
    const pts: Array<[number, number]> = ring.map(([lon, lat]) => {
      const y = latToY(lat);
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      return [lonToX(lon), y];
    });
    const y0 = Math.max(0, Math.floor(minY));
    const y1 = Math.min(h - 1, Math.ceil(maxY));
    const xs: number[] = [];
    for (let y = y0; y <= y1; y++) {
      const sy = y + 0.5;
      xs.length = 0;
      for (let i = 0; i < pts.length - 1; i++) {
        const [xA, yA] = pts[i], [xB, yB] = pts[i + 1];
        if ((yA <= sy && yB > sy) || (yB <= sy && yA > sy)) {
          xs.push(xA + ((sy - yA) / (yB - yA)) * (xB - xA));
        }
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const xa = Math.max(0, Math.ceil(xs[k] - 0.5));
        const xb = Math.min(w - 1, Math.floor(xs[k + 1] - 0.5));
        const row = y * w;
        for (let x = xa; x <= xb; x++) {
          landMask[row + x] = (landMask[row + x] + delta) & 255;
        }
      }
    }
  };

  for (const poly of landMp) {
    if (!poly.length) continue;
    fillRingToggle(ensureClosed(poly[0]), 1);
    for (let hi = 1; hi < poly.length; hi++) fillRingToggle(ensureClosed(poly[hi]), -1);
  }
  for (let i = 0; i < landMask.length; i++) landMask[i] = landMask[i] > 0 ? 1 : 0;

  // Exact separable 2D Felzenszwalb-Huttenlocher Euclidean Distance Transform (EDT)
  // with latitude-aspect correction (eliminates chamfer diagonal/star medial-axis streaks
  // in narrow bays like the Wadden Sea, Zuiderzee, and Norwegian fjords!).
  const midLatRad = ((latMin + latMax) * 0.5) * DEG2RAD;
  const dxKm = ((lonMax - lonMin) / w) * 111.32 * Math.max(0.25, Math.cos(midLatRad));
  const dyKm = ((latMax - latMin) / h) * 111.32;
  const avgKm = 0.5 * (dxKm + dyKm);
  const wx = dxKm / avgKm;
  const wy = dyKm / avgKm;
  const INF = 1e20;
  const maxDim = Math.max(w, h);
  const fBuf = new Float64Array(maxDim);
  const dBuf = new Float64Array(maxDim);
  const vBuf = new Int32Array(maxDim);
  const zBuf = new Float64Array(maxDim + 1);

  const edt1d = (n: number, scaleSq: number) => {
    let k = -1;
    for (let q = 0; q < n; q++) {
      if (fBuf[q] >= INF * 0.5) continue;
      let s = -INF;
      while (k >= 0) {
        const r = vBuf[k];
        const dq = q - r;
        s = ((fBuf[q] - fBuf[r]) / (2 * dq * scaleSq)) + 0.5 * (q + r);
        if (s > zBuf[k]) break;
        k--;
      }
      k++;
      vBuf[k] = q;
      zBuf[k] = k === 0 ? -INF : s;
      zBuf[k + 1] = INF;
    }
    if (k < 0) {
      dBuf.fill(INF, 0, n);
      return;
    }
    let idx = 0;
    for (let q = 0; q < n; q++) {
      while (zBuf[idx + 1] < q) idx++;
      const dx = q - vBuf[idx];
      dBuf[q] = dx * dx * scaleSq + fBuf[vBuf[idx]];
    }
  };

  const runEdt = (isTarget: (idx: number) => boolean): Float32Array => {
    const out = new Float32Array(w * h);
    const wx2 = wx * wx;
    const wy2 = wy * wy;
    // Pass 1: horizontal 1D EDT per row
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        fBuf[x] = isTarget(row + x) ? 0 : INF;
      }
      edt1d(w, wx2);
      for (let x = 0; x < w; x++) {
        out[row + x] = dBuf[x];
      }
    }
    // Pass 2: vertical 1D EDT per column
    for (let x = 0; x < w; x++) {
      for (let y = 0; y < h; y++) {
        fBuf[y] = out[y * w + x];
      }
      edt1d(h, wy2);
      for (let y = 0; y < h; y++) {
        const v = dBuf[y];
        out[y * w + x] = v > 0 ? Math.sqrt(v) : 0;
      }
    }
    return out;
  };

  const seaDist = runEdt((i) => landMask[i] === 1);
  const landDist = runEdt((i) => landMask[i] === 0);

  // Smooth separable 5-tap Gaussian feather (2 passes) on ocean seaDist so coastal shelves,
  // Frisian Islands, and narrow straits transition continuously without medial-axis creases.
  const blurTmp = new Float32Array(seaDist);
  const featheredSeaDist = new Float32Array(seaDist);
  const blurPasses = w >= 1536 ? 3 : 2;
  let src = seaDist;
  let dst = blurTmp;
  for (let pass = 0; pass < blurPasses; pass++) {
    // Horizontal pass (1, 4, 6, 4, 1) / 16
    for (let y = 0; y < h; y++) {
      const row = y * w;
      dst[row] = src[row];
      dst[row + 1] = src[row + 1];
      dst[row + w - 2] = src[row + w - 2];
      dst[row + w - 1] = src[row + w - 1];
      for (let x = 2; x < w - 2; x++) {
        const idx = row + x;
        if (landMask[idx]) { dst[idx] = 0; continue; }
        dst[idx] = (
          src[idx - 2] + 4 * src[idx - 1] + 6 * src[idx] +
          4 * src[idx + 1] + src[idx + 2]
        ) * 0.0625;
      }
    }
    // Vertical pass
    for (let y = 2; y < h - 2; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        const idx = row + x;
        if (landMask[idx]) { featheredSeaDist[idx] = 0; continue; }
        featheredSeaDist[idx] = (
          dst[idx - 2 * w] + 4 * dst[idx - w] + 6 * dst[idx] +
          4 * dst[idx + w] + dst[idx + 2 * w]
        ) * 0.0625;
      }
    }
    src = featheredSeaDist;
  }
  return { landMask, seaDist: featheredSeaDist, landDist };
}

// Encode Float64 elevation + central-diff normals (G,B) + biome canopy (A) into RGBA8 pack with 32B header
function packRgbaTerrain(
  magic: 'ETM1' | 'WTM1',
  w: number,
  h: number,
  lonMin: number,
  lonMax: number,
  latMin: number,
  latMax: number,
  elevF64: Float64Array,
  biomeU8: Uint8Array,
  landMask: Uint8Array,
  normalScale: number,
): Uint8Array {
  const out = new Uint8Array(32 + w * h * 4);
  for (let k = 0; k < 4; k++) out[k] = magic.charCodeAt(k);
  out[4] = w & 0xff; out[5] = (w >> 8) & 0xff;
  out[6] = h & 0xff; out[7] = (h >> 8) & 0xff;
  out[8] = RELIEF_SEA_LEVEL;
  const dv = new DataView(out.buffer, out.byteOffset, 32);
  dv.setFloat32(16, lonMin, true);
  dv.setFloat32(20, lonMax, true);
  dv.setFloat32(24, latMin, true);
  dv.setFloat32(28, latMax, true);

  // 4-pass morphological dilation copying land biome canopy outward into adjacent ocean texels
  // so coastal bilinear sampling never blends bio=0 mud into green land (ocean shaders ignore .a).
  let dilatedBiome = new Uint8Array(biomeU8);
  let validBiome = new Uint8Array(landMask);
  for (let pass = 0; pass < 4; pass++) {
    const nextBiome = new Uint8Array(dilatedBiome);
    const nextValid = new Uint8Array(validBiome);
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        const idx = row + x;
        if (validBiome[idx]) continue;
        let sum = 0;
        let cnt = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const ny = y + dy;
          if (ny < 0 || ny >= h) continue;
          const nRow = ny * w;
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const nx = x + dx;
            if (nx < 0 || nx >= w) continue;
            const nIdx = nRow + nx;
            if (validBiome[nIdx]) {
              sum += dilatedBiome[nIdx];
              cnt++;
            }
          }
        }
        if (cnt > 0) {
          nextBiome[idx] = Math.round(sum / cnt);
          nextValid[idx] = 1;
        }
      }
    }
    dilatedBiome = nextBiome;
    validBiome = nextValid;
  }

  const rgba = out.subarray(32);
  for (let y = 0; y < h; y++) {
    const ym = y > 0 ? y - 1 : 0;
    const yp = y + 1 < h ? y + 1 : h - 1;
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const xm = x > 0 ? x - 1 : 0;
      const xp = x + 1 < w ? x + 1 : w - 1;
      const idx = row + x;
      const dom = landMask[idx];
      const isLand = dom === 1;
      const eC = elevF64[idx];

      // Strictly same-domain central differences: never differentiate across land/sea shoreline!
      const iL = row + xm;
      const iR = row + xp;
      const iU = ym * w + x;
      const iD = yp * w + x;
      const eL = landMask[iL] === dom ? elevF64[iL] : eC;
      const eR = landMask[iR] === dom ? elevF64[iR] : eC;
      const eU = landMask[iU] === dom ? elevF64[iU] : eC;
      const eD = landMask[iD] === dom ? elevF64[iD] : eC;
      const scale = isLand ? normalScale : normalScale * 0.55;
      const dx = (eR - eL) * scale;
      const dy = (eD - eU) * scale;
      const invLen = 1.0 / Math.sqrt(dx * dx + dy * dy + 1.0);
      const nx = -dx * invLen;
      const ny = -dy * invLen;

      const rByte = isLand
        ? Math.max(RELIEF_SEA_LEVEL, Math.min(255, Math.round(eC)))
        : Math.max(0, Math.min(RELIEF_SEA_LEVEL - 1, Math.round(eC)));
      const gByte = Math.max(0, Math.min(255, Math.round(128 + nx * 127)));
      const bByte = Math.max(0, Math.min(255, Math.round(128 + ny * 127)));

      const p = idx * 4;
      rgba[p] = rByte;
      rgba[p + 1] = gByte;
      rgba[p + 2] = bByte;
      rgba[p + 3] = dilatedBiome[idx];
    }
  }
  return out;
}

// ---- Bake Europe Silky Float64 RGBA8 Terrain Pack (1024x1024, "ETM1") ----
function buildEuropeTerrainPack(playableLandMp: MultiPolygon, context50mInEtmMp: MultiPolygon = []): {
  bytes: Uint8Array;
  sample: (lon: number, lat: number) => number;
  isLandPx: (lon: number, lat: number) => boolean;
  isStrictLandPx: (lon: number, lat: number) => boolean;
  touchesOcean: (lon: number, lat: number) => boolean;
} {
  // Keep playable-only land mask for European state/location placement & coastal ocean probes,
  // while baking ETM1 relief/bathymetry over playable Europe + 50m Anatolia/Maghreb/Eastern context!
  const { landMask: playableLandMask } = rasterizeLandAndChamfer(
    playableLandMp, RELIEF_W, RELIEF_H, RELIEF_LON_MIN, RELIEF_LON_MAX, RELIEF_LAT_MIN, RELIEF_LAT_MAX,
  );
  const fullEtmLandMp: MultiPolygon = context50mInEtmMp.length > 0
    ? [...playableLandMp, ...context50mInEtmMp]
    : playableLandMp;
  const { landMask, seaDist, landDist } = rasterizeLandAndChamfer(
    fullEtmLandMp, RELIEF_W, RELIEF_H, RELIEF_LON_MIN, RELIEF_LON_MAX, RELIEF_LAT_MIN, RELIEF_LAT_MAX,
  );
  // Rasterize carved freshwater inland lakes so:
  //   1) inlandLakeMask + inlandLakeDepthDist carve authentic deep alpine/freshwater lake basins (not flat pale cyan!)
  //   2) inlandLakeDist smoothly grades surrounding mountains down to lake level (zero vertical green cliff walls!)
  //   3) landlocked realms bordering Geneva/Constance/Balaton are never falsely flagged saltwater coastal.
  const {
    landMask: inlandLakeMask,
    seaDist: inlandLakeDist,
    landDist: inlandLakeDepthDist,
  } = rasterizeLandAndChamfer(
    CARVED_INLAND_LAKES_MP, RELIEF_W, RELIEF_H, RELIEF_LON_MIN, RELIEF_LON_MAX, RELIEF_LAT_MIN, RELIEF_LAT_MAX,
  );
  const lonToX = (lon: number) => ((lon - RELIEF_LON_MIN) / (RELIEF_LON_MAX - RELIEF_LON_MIN)) * RELIEF_W;
  const latToY = (lat: number) => ((RELIEF_LAT_MAX - lat) / (RELIEF_LAT_MAX - RELIEF_LAT_MIN)) * RELIEF_H;

  const spineMeta = MOUNTAIN_SPINES.map((sp) => {
    let minLon = Infinity, maxLon = -Infinity, minLat = Infinity, maxLat = -Infinity;
    for (const [lon, lat] of sp.coords) {
      if (lon < minLon) minLon = lon; if (lon > maxLon) maxLon = lon;
      if (lat < minLat) minLat = lat; if (lat > maxLat) maxLat = lat;
    }
    const pad = sp.widthDeg * 3.2;
    return {
      ...sp,
      minLon: minLon - pad, maxLon: maxLon + pad,
      minLat: minLat - pad, maxLat: maxLat + pad,
      cosMid: Math.cos(((minLat + maxLat) * 0.5) * DEG2RAD),
    };
  });

  const allValleys = [...RIVERS.map((r) => r.coords), LOIRE_VALLEY, ...ALPINE_VALLEYS].map((coords) => {
    let minLon = Infinity, maxLon = -Infinity, minLat = Infinity, maxLat = -Infinity;
    for (const [lon, lat] of coords) {
      if (lon < minLon) minLon = lon; if (lon > maxLon) maxLon = lon;
      if (lat < minLat) minLat = lat; if (lat > maxLat) maxLat = lat;
    }
    return {
      coords,
      minLon: minLon - 1.5, maxLon: maxLon + 1.5,
      minLat: minLat - 1.5, maxLat: maxLat + 1.5,
      cosMid: Math.cos(((minLat + maxLat) * 0.5) * DEG2RAD),
    };
  });

  const passMeta = HISTORIC_PASSES.map((p) => {
    let minLon = Infinity, maxLon = -Infinity, minLat = Infinity, maxLat = -Infinity;
    for (const [lon, lat] of p.coords) {
      if (lon < minLon) minLon = lon; if (lon > maxLon) maxLon = lon;
      if (lat < minLat) minLat = lat; if (lat > maxLat) maxLat = lat;
    }
    const pad = p.flatHalfDeg + p.slopeWidthDeg * 2.8;
    return {
      ...p,
      minLon: minLon - pad, maxLon: maxLon + pad,
      minLat: minLat - pad, maxLat: maxLat + pad,
      cosMid: Math.cos(((minLat + maxLat) * 0.5) * DEG2RAD),
    };
  });

  // European subsea bathymetry spines (Mid-Atlantic / Reykjanes Volcanic Ridge & Norwegian Trench)
  const marRidgeCoords: Array<[number, number]> = [
    [-25.0, 35.0], [-24.5, 41.5], [-24.0, 48.0], [-23.2, 54.5],
    [-22.0, 60.0], [-21.0, 64.0], [-14.0, 67.4], [-8.0, 70.0],
  ];
  const marCosMid = Math.cos(52.5 * DEG2RAD);
  const norTrenchCoords: Array<[number, number]> = [
    [3.5, 61.5], [4.2, 59.8], [5.0, 58.2], [7.2, 57.9], [9.5, 57.8],
  ];
  const norCosMid = Math.cos(59.5 * DEG2RAD);

  const elevF64 = new Float64Array(RELIEF_W * RELIEF_H);
  const biomeU8 = new Uint8Array(RELIEF_W * RELIEF_H);
  const resScale = RELIEF_W / 1024;
  const invResScale = 1.0 / resScale;

  for (let y = 0; y < RELIEF_H; y++) {
    const lat = RELIEF_LAT_MAX - ((y + 0.5) / RELIEF_H) * (RELIEF_LAT_MAX - RELIEF_LAT_MIN);
    const row = y * RELIEF_W;
    for (let x = 0; x < RELIEF_W; x++) {
      const lon = RELIEF_LON_MIN + ((x + 0.5) / RELIEF_W) * (RELIEF_LON_MAX - RELIEF_LON_MIN);
      const idx = row + x;

      if (!landMask[idx]) {
        // Carved freshwater inland lakes (Geneva, Neuchatel, Constance, Garda, Como, Balaton, Ladoga, Onega, etc.):
        // Give authentic deep alpine sapphire-teal center smoothly rising to translucent turquoise shoreline!
        if (inlandLakeMask[idx]) {
          const dLake = Math.max(0.5, inlandLakeDepthDist[idx] * invResScale);
          const lakeNoise = (fbm2D(lon * 1.35, lat * 1.35, 2) - 0.5) * 3.0;
          const rawLake = 49.0 - Math.min(31.0, dLake * 10.5) + lakeNoise;
          elevF64[idx] = Math.max(12.0, Math.min(54.0, rawLake));
          biomeU8[idx] = 0;
          continue;
        }

        // Multi-tier European bathymetry (0..63.4): continental shelf, epicontinental banks,
        // Mid-Atlantic/Reykjanes subsea volcanic ridge, abyssal trenches/basins & seabed fractures.
        const d = seaDist[idx] * invResScale;
        const shelf = Math.exp(-d / 9.5) * 0.42 + Math.exp(-d / 34.0) * 0.28;
        const coastalBase = 17.5 + (shelf / 0.70) * 44.0;
        const openFade = 1.0 - Math.exp(-d / 4.5);

        // Real shallow banks & epicontinental seas (teal-cerulean 38..56)
        const shallowBanks = Math.min(
          28.0,
          rotGauss(lon, lat, 2.6, 54.8, 2.4, 1.3, 18) * 16.0 +    // Dogger Bank
          rotGauss(lon, lat, 2.5, 54.0, 5.5, 4.0, -10) * 15.0 +   // North Sea / Celtic / Channel shelf
          rotGauss(lon, lat, -4.2, 50.2, 4.4, 2.2, 14) * 11.0 +   // English Channel / Irish Sea
          rotGauss(lon, lat, -14.2, 57.5, 3.6, 2.5, 28) * 20.0 +  // Rockall Bank
          rotGauss(lon, lat, -18.0, 58.6, 2.6, 1.8, 25) * 14.0 +  // Hatton Bank
          rotGauss(lon, lat, 19.5, 58.6, 6.5, 4.5, 22) * 16.0 +   // Baltic & Gulf of Bothnia
          rotGauss(lon, lat, 14.4, 44.1, 2.6, 1.7, -42) * 18.0 +  // Northern Adriatic Shelf
          rotGauss(lon, lat, 12.2, 37.0, 2.5, 1.4, -20) * 14.0 +  // Sicilian-Tunisian Sill
          rotGauss(lon, lat, 25.0, 38.4, 2.6, 2.2, 10) * 14.0,    // Aegean Shelf
        );

        // Multi-octave seabed fracture ridges & abyssal hills (crisp underwater slope normals)
        const fracRidge = ridgedFbm2D(lon * 0.35, lat * 0.35, 3);
        const bathyNoise = (fracRidge - 0.32) * 8.0 + (fbm2D(lon * 0.18, lat * 0.18, 3) - 0.5) * 5.0;

        // Mid-Atlantic & Reykjanes Volcanic Subsea Ridge
        let marBoost = 0.0;
        if (lon <= -1.0) {
          const dMar = pointToPolylineDist(lon, lat, marRidgeCoords, marCosMid);
          if (dMar < 7.5) {
            const gMar = Math.exp(-(dMar * dMar) / (2.4 * 2.4));
            const axialRift = Math.exp(-(dMar * dMar) / (0.36 * 0.36)) * 3.8;
            marBoost = gMar * (13.0 + 11.0 * fracRidge) - axialRift;
          }
        }

        // Real deep abyssal trenches & basins (2..12 deep midnight indigo without flat-clamping!)
        let norTrench = 0.0;
        if (lon >= 0.5 && lon <= 12.5 && lat >= 55.2 && lat <= 64.0) {
          const dNor = pointToPolylineDist(lon, lat, norTrenchCoords, norCosMid);
          if (dNor < 3.0) {
            norTrench = -18.0 * Math.exp(-(dNor * dNor) / (0.85 * 0.85)) * Math.min(1.0, d / 2.2);
          }
        }
        const abyssalBasins =
          norTrench +
          rotGauss(lon, lat, -6.5, 45.4, 3.6, 2.1, -18) * -14.0 +  // Bay of Biscay Abyssal Plain
          rotGauss(lon, lat, 18.2, 36.4, 3.4, 2.2, -10) * -15.5 +  // Ionian Abyssal Basin
          rotGauss(lon, lat, 12.6, 40.0, 1.9, 1.7, -15) * -14.0 +  // Tyrrhenian Deep
          rotGauss(lon, lat, 5.2, 39.2, 3.5, 1.8, 12) * -13.0 +    // Balearic Deep
          rotGauss(lon, lat, 33.8, 43.2, 4.2, 1.4, 4) * -15.5 +    // Black Sea Central Abyss
          rotGauss(lon, lat, 2.0, 66.5, 6.0, 3.5, 15) * -13.5;     // Norwegian Sea Deep Basin

        const rawSea = coastalBase + (shallowBanks + marBoost + abyssalBasins + bathyNoise) * openFade;
        elevF64[idx] = Math.max(0.5, Math.min(63.4, rawSea));
        biomeU8[idx] = 0;
        continue;
      }

      const coastFade = Math.min(1.0, (landDist[idx] * invResScale) / 7.5);
      // 2-texel flat lakeshore rim + smooth 11-texel basin taper: pins LOCATIONS_VS lake rims
      // smoothly to seaLevel+1 (R ≈ 1.000, strictly dry > seaLevel) so Alpine lakes (Geneva,
      // Constance, Neuchatel, Garda, Como) NEVER shear into overhanging cliffs!
      const rawLakeT = Math.max(0.0, Math.min(1.0, (inlandLakeDist[idx] * invResScale - 2.0) / 11.0));
      const lakeBasinFade = rawLakeT * rawLakeT * (3.0 - 2.0 * rawLakeT);
      let elev = (5.5 * coastFade + 8.5 * fbm2D(lon * 0.16, lat * 0.16, 3) * coastFade) * lakeBasinFade;

      // Smooth rotated elliptical plateaus — ZERO rectangular boxes!
      elev += 22.0 * rotGauss(lon, lat, -4.1, 40.2, 3.4, 2.1, -8) * coastFade * lakeBasinFade;   // Iberian Meseta
      elev += 18.0 * rotGauss(lon, lat, 24.2, 46.5, 1.9, 1.1, 15) * coastFade * lakeBasinFade;   // Transylvania
      elev += 14.0 * rotGauss(lon, lat, 10.2, 48.0, 3.0, 1.1, 10) * coastFade * lakeBasinFade;   // Bavarian/Swiss foreland
      elev += 15.0 * rotGauss(lon, lat, 3.1, 45.1, 1.8, 1.3, 18) * coastFade * lakeBasinFade;    // Massif Central dome
      elev += 12.0 * rotGauss(lon, lat, 15.1, 49.7, 2.1, 1.0, -12) * coastFade * lakeBasinFade;  // Bohemian upland
      elev += 16.0 * rotGauss(lon, lat, 31.5, 39.2, 4.5, 1.8, -5) * coastFade * lakeBasinFade;   // Anatolian edge

      // Georeferenced mountain spines with distinct regional mountain styles + glacial cirques
      // (sharp multifractal Alps/Pyrenees, gentler wooded Carpathians/Apennines, arid Iberian cordilleras,
      //  fjord-cut Norwegian plateau, dark basalt Scottish Highlands — ~25–30% slimmer footprints!)
      const r1 = ridgedFbm2D(lon * 1.9, lat * 1.9, 3);
      const r2 = ridgedFbm2D(lon * 4.5, lat * 4.5, 2);
      const r3 = ridgedFbm2D(lon * 9.2, lat * 9.2, 2);
      const sharpCrag = r1 * 0.44 + r2 * 0.34 + r3 * 0.22;
      const glacialCirque = Math.pow(Math.max(0.0, fbm2D(lon * 5.8 + 4.2, lat * 5.8 - 3.1, 2)), 1.6);
      const gentleFold = fbm2D(lon * 1.4, lat * 1.4, 3) * 0.58 + r1 * 0.42;
      const fjordCut = ridgedFbm2D(lon * 3.1 + 7.5, lat * 3.1 - 2.4, 3);

      let mountainWeight = 0.0;
      let woodedSlopeBoost = 0.0;
      for (const sp of spineMeta) {
        if (lon < sp.minLon || lon > sp.maxLon || lat < sp.minLat || lat > sp.maxLat) continue;
        const d = pointToPolylineDist(lon, lat, sp.coords, sp.cosMid);
        const w = sp.widthDeg;
        if (d < w * 2.8) {
          const g = Math.exp(-(d * d) / (w * w));
          const style = sp.style ?? 'alpine';
          let sculpted: number;
          if (style === 'alpine') {
            // Sharp multifractal crests + glacial cirque pockets (varied peaks, zero flat dome!)
            const peakDetail = 0.32 + 0.92 * sharpCrag - 0.16 * glacialCirque;
            sculpted = Math.pow(g, 1.12) * Math.max(0.14, peakDetail);
          } else if (style === 'wooded') {
            // Gentler rounded wooded slopes (Carpathians, Apennines, Dinarics, Black Forest, Pennines)
            sculpted = g * (0.42 + 0.56 * gentleFold);
            woodedSlopeBoost = Math.max(woodedSlopeBoost, g * 0.42);
          } else if (style === 'cordillera') {
            // Sculpted dry rocky Iberian / Greek cordilleras with crisp narrow ridges
            sculpted = Math.pow(g, 1.18) * (0.34 + 0.80 * (r1 * 0.55 + r2 * 0.45));
          } else if (style === 'fjord_plateau') {
            // Rugged Norwegian plateau deeply incised along western fjords
            const fjordIncision = 1.0 - Math.max(0, 1.0 - coastFade) * 0.45 * fjordCut;
            const plateauShape = Math.pow(g, 0.85) * (0.48 + 0.58 * (gentleFold * 0.5 + r2 * 0.5));
            sculpted = plateauShape * fjordIncision;
          } else {
            // Dark terraced basalt Scottish Highlands & Welsh glens
            const terrace = Math.floor((0.40 + 0.65 * sharpCrag) * 4.5) / 4.5;
            sculpted = g * (0.35 + 0.42 * sharpCrag + 0.28 * terrace);
          }
          mountainWeight = Math.max(mountainWeight, Math.min(1.0, sculpted * (sp.height / 145.0) * lakeBasinFade));
          elev += sp.height * sculpted * (0.14 + 0.86 * coastFade) * lakeBasinFade;
        }
      }

      // Realistic varied Icelandic terrain (replaces giant single dome with volcanic interior plains,
      // low Reykjavik / South Coast fjord lowlands, & 3 separate glacier massifs above!)
      const isIceland = lon < -12.0 && lat > 62.5;
      if (isIceland) {
        const interiorPlains = rotGauss(lon, lat, -18.5, 64.9, 3.1, 1.05, 8) * coastFade;
        const basaltRough = (r1 * 0.5 + r2 * 0.5) * 14.0;
        // Keep SW Reykjavik lowlands & South Coast sandy flats low and green
        const swLowland = rotGauss(lon, lat, -21.2, 64.0, 1.35, 0.55, -10);
        const southFlat = rotGauss(lon, lat, -19.2, 63.65, 1.65, 0.35, 0);
        const lowMask = Math.max(swLowland, southFlat);
        elev = elev * (1.0 - lowMask * 0.62) + (interiorPlains * 24.0 + basaltRough * interiorPlains) * (1.0 - lowMask * 0.75);
      }

      // Fine secondary foothill & ridge relief (strictly tapered to 0 at lakeshores!)
      const ridge = ridgedFbm2D(lon * 0.95, lat * 0.95, 3);
      const fine = ridgedFbm2D(lon * 2.8, lat * 2.8, 2);
      elev += (ridge * 0.65 + fine * 0.35) * (4.5 + mountainWeight * 28.0) * coastFade * lakeBasinFade;

      // Carve real river valleys — gently damped in high mountains so Alpine valleys breathe cleanly!
      let carve = 1.0;
      let valleyLush = 0.0;
      const maxValleyCut = 0.58 * (1.0 - 0.65 * Math.min(1.0, mountainWeight));
      for (const rv of allValleys) {
        if (lon < rv.minLon || lon > rv.maxLon || lat < rv.minLat || lat > rv.maxLat) continue;
        const d = pointToPolylineDist(lon, lat, rv.coords, rv.cosMid);
        if (d < 0.44) {
          const f = d / 0.44;
          carve = Math.min(carve, 1.0 - maxValleyCut * (1.0 - f * f));
          valleyLush = Math.max(valleyLush, (1.0 - f * f) * 0.85);
        }
      }
      elev *= carve;

      // Carve 16 Explicit Wide U-Shaped Historic Mountain Pass Valleys directly into ETM1!
      // Flat valley floor (t = 1.0 across flatHalfDeg -> 3–4 clickable green/highland texels)
      // transitioning smoothly up steep valley walls into untouched flanking impassable peaks!
      for (const pass of passMeta) {
        if (lon < pass.minLon || lon > pass.maxLon || lat < pass.minLat || lat > pass.maxLat) continue;
        const d = pointToPolylineDist(lon, lat, pass.coords, pass.cosMid);
        const maxReach = pass.flatHalfDeg + pass.slopeWidthDeg * 2.5;
        if (d < maxReach) {
          const u = Math.max(0.0, (d - pass.flatHalfDeg) / pass.slopeWidthDeg);
          const t = Math.exp(-(u * u));
          const valleyRipple = (r2 - 0.5) * 4.5 + (u > 0 ? Math.min(1.0, u) * 5.0 : 0.0);
          const passTarget = Math.min(elev, pass.floorElev + valleyRipple);
          elev = elev * (1.0 - t * 0.96) + passTarget * (t * 0.96);
          valleyLush = Math.max(valleyLush, t * 0.92);
        }
      }

      // Authentic ultra-lowland Dutch polders (lon 3.4..6.9, lat 51.25..53.45): smooth flat elevation
      // (elev ~ 0.006..0.024 normalized) right beside carved Zuiderzee & Zeeland bays so the terrain
      // shader renders authentic Dutch dikes, canals & wet-emerald polders seamlessly next to REAL water.
      if (lon >= 3.3 && lon <= 7.0 && lat >= 51.2 && lat <= 53.55) {
        const dxW = Math.min(1, Math.max(0, (lon - 3.3) / 0.35));
        const dxE = Math.min(1, Math.max(0, (7.0 - lon) / 0.55));
        const dyS = Math.min(1, Math.max(0, (lat - 51.2) / 0.35));
        const dyN = Math.min(1, Math.max(0, (53.55 - lat) / 0.25));
        const polderW = dxW * dxE * dyS * dyN;
        if (polderW > 0) {
          const polderElev = 1.6 + 2.8 * Math.min(1, (landDist[idx] * invResScale) / 12.0) + 1.2 * fbm2D(lon * 0.9, lat * 0.9, 2);
          elev = elev * (1.0 - polderW * 0.88) + polderElev * (polderW * 0.88);
        }
      }

      // Final unified lakeshore clamp: keeps every land texel within 2–3 texels of a carved
      // inland lake smoothly grounded near seaLevel (r >= 65 dry land, slope < 0.08, zero cliff shear!)
      if (lakeBasinFade < 1.0) {
        elev = 1.2 + elev * lakeBasinFade;
      }

      // Smooth asymptotic peak compression: NEVER clips flat at 255!
      // Preserves lowlands 1:1 while keeping high Alpine peaks crisp & varied up to ~246–251.
      const MAX_LAND_ADD = 188.0; // 64 + 188 = 252 asymptotic ceiling (zero 255 flat plateau!)
      const compressedElev = MAX_LAND_ADD * Math.tanh(Math.max(0.0, elev) / 146.0);
      const finalElev = Math.max(RELIEF_SEA_LEVEL + 1.0, Math.min(252.0, RELIEF_SEA_LEVEL + compressedElev));
      elevF64[idx] = finalElev;

      // Biome / Forest canopy density (A channel: 0..255)
      const forestNoise = fbm2D(lon * 0.55 + 17.3, lat * 0.55 - 9.1, 3);
      const forestBelts = Math.min(
        1.0,
        rotGauss(lon, lat, 8.2, 48.2, 1.5, 1.2, 10) * 0.95 +    // Black Forest / Vosges
        rotGauss(lon, lat, 5.8, 50.1, 2.0, 1.1, 12) * 0.85 +    // Ardennes / Eifel
        rotGauss(lon, lat, 13.5, 49.5, 3.6, 1.8, -15) * 0.85 +  // Bavarian / Bohemian woods
        rotGauss(lon, lat, 24.5, 47.2, 3.8, 2.4, -20) * 0.90 +  // Carpathian forests
        rotGauss(lon, lat, 17.5, 43.8, 3.2, 1.9, -30) * 0.78 +  // Dinaric / Balkan woods
        rotGauss(lon, lat, 20.0, 61.5, 11.0, 4.8, 12) * 0.95 +  // Scandinavian / Finnish taiga
        rotGauss(lon, lat, 35.0, 58.0, 11.0, 5.2, 5) * 0.92 +   // Russian boreal taiga
        rotGauss(lon, lat, 24.5, 54.0, 5.5, 3.0, 0) * 0.72,     // Lithuanian / Polish woods
      );
      const medArid = Math.min(
        1.0,
        rotGauss(lon, lat, -3.5, 38.8, 4.5, 2.5, 5) * 0.75 +    // Dry Iberia
        rotGauss(lon, lat, 15.5, 39.0, 4.0, 2.4, -20) * 0.55 +  // Southern Italy / Sicily
        rotGauss(lon, lat, 24.0, 38.0, 4.8, 2.8, 0) * 0.65 +    // Greece / Crete / Cyprus
        rotGauss(lon, lat, 37.0, 47.8, 6.5, 2.8, 10) * 0.85 +   // Pontic Steppe
        (isIceland ? 0.42 : 0.0),                                // Volcanic tundra / lava fields in Iceland
      );
      const alpineBare = Math.max(0.0, Math.min(1.0, (finalElev - 156.0) / 52.0));
      let canopy = 0.36 + forestBelts * 0.46 + woodedSlopeBoost * 0.32 + valleyLush * 0.24 - medArid * 0.34 + (forestNoise - 0.5) * 0.24;
      canopy = canopy * (1.0 - alpineBare * 0.88);
      biomeU8[idx] = Math.max(8, Math.min(250, Math.round(canopy * 255)));
    }
  }

  const out = packRgbaTerrain(
    'ETM1', RELIEF_W, RELIEF_H, RELIEF_LON_MIN, RELIEF_LON_MAX, RELIEF_LAT_MIN, RELIEF_LAT_MAX,
    elevF64, biomeU8, landMask, 0.145 * resScale,
  );
  fs.writeFileSync(path.join(OUT_DIR, 'europe-terrain.bin'), out);

  const sample = (lon: number, lat: number): number => {
    const fx = Math.max(0, Math.min(RELIEF_W - 1, Math.floor(lonToX(lon))));
    const fy = Math.max(0, Math.min(RELIEF_H - 1, Math.floor(latToY(lat))));
    return out[32 + (fy * RELIEF_W + fx) * 4];
  };
  const isLandPx = (lon: number, lat: number): boolean => {
    const fx = Math.max(0, Math.min(RELIEF_W - 1, Math.floor(lonToX(lon))));
    const fy = Math.max(0, Math.min(RELIEF_H - 1, Math.floor(latToY(lat))));
    if (playableLandMask[fy * RELIEF_W + fx]) return true;
    for (let dy = -1; dy <= 1; dy++) {
      const ny = fy + dy;
      if (ny < 0 || ny >= RELIEF_H) continue;
      for (let dx = -1; dx <= 1; dx++) {
        const nx = fx + dx;
        if (nx < 0 || nx >= RELIEF_W) continue;
        if (playableLandMask[ny * RELIEF_W + nx]) return true;
      }
    }
    return false;
  };
  const isStrictLandPx = (lon: number, lat: number): boolean => {
    const fx = Math.max(0, Math.min(RELIEF_W - 1, Math.floor(lonToX(lon))));
    const fy = Math.max(0, Math.min(RELIEF_H - 1, Math.floor(latToY(lat))));
    return playableLandMask[fy * RELIEF_W + fx] === 1;
  };
  const touchesOcean = (lon: number, lat: number): boolean => {
    // True saltwater ocean check: probe 8 directions ~8 km out; must find real sea pixel
    // (excluding freshwater carved inland lakes like Balaton/Geneva/Ladoga!) & stay inside Europe.
    if (lon >= 40.5 || lat >= 71.4) return false;
    const step = 0.09;
    const stepLon = step / Math.max(0.35, Math.cos(lat * DEG2RAD));
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      const plon = lon + Math.cos(a) * stepLon;
      const plat = lat + Math.sin(a) * step;
      if (plon < RELIEF_LON_MIN || plon > RELIEF_LON_MAX || plat < RELIEF_LAT_MIN || plat > RELIEF_LAT_MAX) continue;
      const fx = Math.max(0, Math.min(RELIEF_W - 1, Math.floor(lonToX(plon))));
      const fy = Math.max(0, Math.min(RELIEF_H - 1, Math.floor(latToY(plat))));
      if (playableLandMask[fy * RELIEF_W + fx] === 0 && inlandLakeDist[fy * RELIEF_W + fx] > 2.2) return true;
    }
    return false;
  };
  return { bytes: out, sample, isLandPx, isStrictLandPx, touchesOcean };
}

// ---- Sanitize global 110m rings: clamp lat [-82.5, 82.5] & drop/split antimeridian jumps ----
function sanitizeGlobal110m(mp: MultiPolygon): MultiPolygon {
  const out: MultiPolygon = [];
  const clampLat = (y: number) => Math.max(-82.5, Math.min(82.5, y));
  for (const poly of mp) {
    if (!poly.length) continue;
    const outer = poly[0];
    // Check for antimeridian wrap or degenerate polar cap
    let jumps = 0;
    let minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < outer.length; i++) {
      const y = outer[i][1];
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (i > 0 && Math.abs(outer[i][0] - outer[i - 1][0]) > 120) jumps++;
    }
    if (maxY < -62) continue; // drop polar Antarctica wrap sliver that causes Arctic/Antarctic bands
    if (jumps > 0) {
      // Split antimeridian-crossing Chukotka/Siberia tip ONLY (lon < -160 -> +179.9),
      // preserving all of West Africa, Sahara, Iberia, and Western Europe intact!
      const fixedRings: Ring[] = [];
      for (const ring of poly) {
        const mapped = ring.map(([x, y]) => [x < -160 ? 179.9 : Math.max(-179.9, Math.min(179.9, x)), clampLat(y)] as [number, number]);
        fixedRings.push(ensureClosed(mapped));
      }
      if (fixedRings[0].length >= 4 && ringAreaSqDeg(fixedRings[0]) > 0.05) out.push(fixedRings);
      continue;
    }
    const cleanRings: Ring[] = [];
    for (const ring of poly) {
      cleanRings.push(ensureClosed(ring.map(([x, y]) => [Math.max(-179.9, Math.min(179.9, x)), clampLat(y)] as [number, number])));
    }
    if (cleanRings[0].length >= 4 && ringAreaSqDeg(cleanRings[0]) > 0.02) out.push(cleanRings);
  }
  return out;
}

const GLOBAL_MOUNTAIN_SPINES: MountainSpine[] = [
  // Anatolian Taurus & Pontic Mountains (refined narrower widths & crisp crags — zero white smear!)
  { height: 92, widthDeg: 1.20, coords: [[27.5, 37.2], [30.5, 37.0], [33.5, 37.2], [36.5, 37.8], [40.0, 38.6], [43.5, 39.2]] },
  { height: 86, widthDeg: 1.05, coords: [[30.5, 40.9], [34.5, 41.2], [38.5, 40.8], [41.5, 40.9]] },
  // Caucasus
  { height: 128, widthDeg: 1.15, coords: [[39.5, 43.8], [42.5, 43.2], [45.5, 42.3], [48.5, 41.1]] },
  // Atlas Mountains (North Africa)
  { height: 98, widthDeg: 1.35, coords: [[-9.0, 30.8], [-6.0, 32.0], [-2.5, 33.8], [2.5, 35.8], [7.5, 36.4], [10.0, 36.2]] },
  // Zagros & Elburz (Iran / Levant)
  { height: 96, widthDeg: 1.65, coords: [[44.0, 37.2], [46.5, 34.5], [49.5, 32.0], [53.0, 29.5], [57.0, 27.5]] },
  { height: 88, widthDeg: 1.25, coords: [[49.0, 37.2], [52.5, 36.0], [56.5, 36.5], [60.0, 36.0]] },
  // Urals
  { height: 68, widthDeg: 1.65, coords: [[58.5, 51.5], [59.5, 55.5], [59.5, 60.0], [61.5, 64.5], [66.0, 68.0]] },
  // Himalayas, Karakoram, Kunlun, Tian Shan (sculpted crisp peaks — zero flat Asian blob!)
  { height: 162, widthDeg: 2.35, coords: [[73.0, 35.8], [78.0, 32.5], [84.0, 28.5], [91.0, 27.8], [97.0, 29.0]] },
  { height: 126, widthDeg: 2.40, coords: [[74.0, 39.5], [80.0, 41.8], [87.0, 42.8], [94.0, 43.0]] },
  { height: 112, widthDeg: 2.80, coords: [[79.0, 36.2], [86.0, 36.0], [93.0, 35.5], [100.0, 33.0]] },
  // Rockies, Sierra Madre, Appalachians
  { height: 122, widthDeg: 2.80, coords: [[-136.0, 60.0], [-124.0, 54.0], [-115.0, 48.0], [-110.0, 42.0], [-106.0, 36.0], [-104.0, 26.0], [-98.0, 19.0]] },
  { height: 62, widthDeg: 1.85, coords: [[-84.5, 34.5], [-81.0, 37.5], [-77.5, 40.5], [-72.0, 44.0]] },
  // Andes
  { height: 158, widthDeg: 2.00, coords: [[-76.0, 5.0], [-78.5, -2.0], [-76.0, -11.0], [-69.5, -18.0], [-68.5, -26.0], [-70.2, -34.0], [-72.0, -45.0], [-71.0, -53.0]] },
  // Ethiopian Highlands & East African Rift / Drakensberg
  { height: 106, widthDeg: 2.20, coords: [[37.5, 13.5], [39.5, 10.5], [38.5, 6.5], [36.0, 0.5], [35.0, -5.0]] },
  { height: 78, widthDeg: 1.85, coords: [[29.0, -29.5], [30.5, -25.5]] },
  // European core overlap (Alps, Pyrenees, Carpathians, Scandes)
  { height: 128, widthDeg: 1.15, coords: [[6.8, 45.8], [9.8, 46.5], [13.5, 46.7]] },
  { height: 104, widthDeg: 0.90, coords: [[-1.5, 43.1], [2.8, 42.4]] },
  { height: 88, widthDeg: 1.00, coords: [[18.5, 49.0], [24.8, 47.3], [25.6, 45.5], [22.3, 45.2]] },
  { height: 88, widthDeg: 1.35, coords: [[6.5, 59.5], [9.5, 62.8], [15.0, 66.8], [23.0, 69.5]] },
];

// Periodic-in-longitude spherical 2D noise so lon=-180 and lon=+180 wrap seamlessly with ZERO Arctic seam!
function periodicSphereFbm(lon: number, lat: number, freq: number, octaves = 3): number {
  const rad = lon * DEG2RAD;
  const cLat = Math.cos(lat * DEG2RAD);
  const sx = Math.cos(rad) * cLat * freq * 18.0;
  const sy = Math.sin(rad) * cLat * freq * 18.0;
  const sz = Math.sin(lat * DEG2RAD) * freq * 18.0;
  return 0.5 * (fbm2D(sx + sz * 0.63, sy - sz * 0.77, octaves) + fbm2D(sy + sx * 0.41, sz + sx * 0.59, octaves));
}

function periodicSphereRidged(lon: number, lat: number, freq: number, octaves = 3): number {
  const rad = lon * DEG2RAD;
  const cLat = Math.cos(lat * DEG2RAD);
  const sx = Math.cos(rad) * cLat * freq * 18.0;
  const sy = Math.sin(rad) * cLat * freq * 18.0;
  const sz = Math.sin(lat * DEG2RAD) * freq * 18.0;
  return 0.5 * (ridgedFbm2D(sx + sz * 0.63, sy - sz * 0.77, octaves) + ridgedFbm2D(sy + sx * 0.41, sz + sx * 0.59, octaves));
}

// ---- Bake Global Silky Float64 RGBA8 Terrain Pack (1024x512, "WTM1") ----
function buildWorldTerrainPack(cleanWorldMp: MultiPolygon): { size: number; anatoliaElev: number; saharaBiome: number } {
  const W = 1024, H = 512;
  const lonMin = -180.0, lonMax = 180.0, latMin = -85.0, latMax = 85.0;
  const { landMask, seaDist, landDist } = rasterizeLandAndChamfer(cleanWorldMp, W, H, lonMin, lonMax, latMin, latMax);

  const spineMeta = GLOBAL_MOUNTAIN_SPINES.map((sp) => {
    let minLon = Infinity, maxLon = -Infinity, minLat = Infinity, maxLat = -Infinity;
    for (const [lon, lat] of sp.coords) {
      if (lon < minLon) minLon = lon; if (lon > maxLon) maxLon = lon;
      if (lat < minLat) minLat = lat; if (lat > maxLat) maxLat = lat;
    }
    const pad = sp.widthDeg * 3.0;
    return { ...sp, minLon: minLon - pad, maxLon: maxLon + pad, minLat: minLat - pad, maxLat: maxLat + pad, cosMid: Math.max(0.35, Math.cos(((minLat + maxLat) * 0.5) * DEG2RAD)) };
  });

  // Global mid-ocean volcanic ridges & deep subduction trenches for rich planetary bathymetry
  const globalOceanSpines = [
    // Mid-Atlantic Ridge
    { amp: 20.0, widthDeg: 4.2, coords: [[-28, 62], [-25, 48], [-30, 32], [-42, 14], [-35, 0], [-15, -15], [-13, -34], [-12, -52]] as Array<[number, number]> },
    // East Pacific Rise
    { amp: 18.0, widthDeg: 5.5, coords: [[-105, 22], [-104, 4], [-108, -14], [-113, -34], [-110, -54]] as Array<[number, number]> },
    // Central & SE Indian Ocean Ridge
    { amp: 18.0, widthDeg: 4.8, coords: [[64, 12], [68, -6], [68, -24], [85, -36], [115, -48]] as Array<[number, number]> },
    // SW Indian Ocean Ridge
    { amp: 16.0, widthDeg: 4.4, coords: [[68, -24], [48, -36], [22, -50], [-4, -54]] as Array<[number, number]> },
    // Hawaiian-Emperor Seamount Chain
    { amp: 14.0, widthDeg: 2.6, coords: [[-155, 20], [-170, 28], [-178, 34]] as Array<[number, number]> },
    // Mariana / Western Pacific Trench
    { amp: -13.0, widthDeg: 2.6, coords: [[144, 38], [146, 24], [142, 12], [134, 6]] as Array<[number, number]> },
    // Peru-Chile Trench
    { amp: -12.0, widthDeg: 2.4, coords: [[-82, -4], [-76, -18], [-73, -36], [-75, -50]] as Array<[number, number]> },
    // Java / Sunda Trench
    { amp: -12.0, widthDeg: 2.4, coords: [[94, 4], [104, -8], [118, -11]] as Array<[number, number]> },
    // Puerto Rico / Cayman Trench
    { amp: -11.0, widthDeg: 2.0, coords: [[-82, 18.5], [-66, 19.5], [-60, 16.5]] as Array<[number, number]> },
  ].map((sp) => {
    let minLon = Infinity, maxLon = -Infinity, minLat = Infinity, maxLat = -Infinity;
    for (const [lon, lat] of sp.coords) {
      if (lon < minLon) minLon = lon; if (lon > maxLon) maxLon = lon;
      if (lat < minLat) minLat = lat; if (lat > maxLat) maxLat = lat;
    }
    const pad = sp.widthDeg * 3.0;
    return { ...sp, minLon: minLon - pad, maxLon: maxLon + pad, minLat: minLat - pad, maxLat: maxLat + pad, cosMid: Math.max(0.35, Math.cos(((minLat + maxLat) * 0.5) * DEG2RAD)) };
  });

  const elevF64 = new Float64Array(W * H);
  const biomeU8 = new Uint8Array(W * H);

  for (let y = 0; y < H; y++) {
    const lat = latMax - ((y + 0.5) / H) * (latMax - latMin);
    const row = y * W;
    for (let x = 0; x < W; x++) {
      const lon = lonMin + ((x + 0.5) / W) * (lonMax - lonMin);
      const idx = row + x;

      if (!landMask[idx]) {
        const d = seaDist[idx];
        const shelf = Math.exp(-d / 5.5) * 0.44 + Math.exp(-d / 24.0) * 0.26;
        const coastalBase = 16.0 + (shelf / 0.70) * 45.0;
        const openFade = 1.0 - Math.exp(-d / 2.8);

        const seaRidge = periodicSphereRidged(lon, lat, 0.35, 3);
        const seaBasin = (periodicSphereFbm(lon, lat, 0.14, 3) - 0.5) * 10.0 + (seaRidge - 0.35) * 8.5;

        // Global shallow banks & epicontinental shelves
        const banks = Math.min(
          26.0,
          rotGauss(lon, lat, -50.0, 45.0, 5.5, 3.8, 15) * 18.0 +    // Grand Banks
          rotGauss(lon, lat, -76.5, 24.0, 5.2, 3.2, -25) * 18.0 +   // Bahamas Banks
          rotGauss(lon, lat, -82.0, 21.5, 5.5, 3.0, -10) * 14.0 +   // Western Caribbean Shallows
          rotGauss(lon, lat, 3.0, 54.5, 6.0, 4.0, -10) * 16.0 +     // North Sea Shelf
          rotGauss(lon, lat, -14.5, 57.5, 4.2, 2.8, 25) * 15.0 +    // Rockall Plateau
          rotGauss(lon, lat, 19.5, 58.6, 6.5, 4.5, 22) * 16.0 +     // Baltic Basin
          rotGauss(lon, lat, -62.5, -46.0, 5.5, 6.5, 18) * 16.0 +   // Patagonian Shelf
          rotGauss(lon, lat, 108.5, 2.0, 7.5, 6.0, -15) * 16.0 +    // Sunda Shelf
          rotGauss(lon, lat, 123.0, 32.0, 5.5, 5.0, 12) * 15.0 +    // East China / Yellow Sea
          rotGauss(lon, lat, 134.0, -9.5, 7.5, 3.5, -10) * 16.0,    // Arafura Shelf
        );

        let spineDelta = 0.0;
        for (const sp of globalOceanSpines) {
          if (lon < sp.minLon || lon > sp.maxLon || lat < sp.minLat || lat > sp.maxLat) continue;
          const ds = pointToPolylineDist(lon, lat, sp.coords, sp.cosMid);
          if (ds < sp.widthDeg * 3.0) {
            const g = Math.exp(-(ds * ds) / (sp.widthDeg * sp.widthDeg));
            spineDelta += sp.amp > 0 ? sp.amp * g * (0.55 + 0.65 * seaRidge) : sp.amp * g;
          }
        }

        // Deep global basins (Biscay, Ionian, Black Sea, Sargasso/NW Atlantic, Central Pacific)
        const deepBasins =
          rotGauss(lon, lat, -6.5, 45.4, 3.8, 2.2, -18) * -12.0 +
          rotGauss(lon, lat, 18.2, 36.4, 3.6, 2.2, -10) * -13.5 +
          rotGauss(lon, lat, 33.8, 43.2, 4.2, 1.5, 4) * -13.5 +
          rotGauss(lon, lat, -58.0, 26.0, 12.0, 8.0, 10) * -8.5 +
          rotGauss(lon, lat, -155.0, 5.0, 22.0, 14.0, 0) * -7.5;

        // Smoothly taper high-latitude ocean variations above 74°N and below -72°S toward a uniform
        // deep polar basin (14.0) so row y=0 at 85°N has ZERO longitude banding/stripes at the poles!
        const polarNorth = lat > 74.0 ? Math.min(1.0, (lat - 74.0) / 9.0) : 0.0;
        const polarSouth = lat < -72.0 ? Math.min(1.0, (-72.0 - lat) / 10.0) : 0.0;
        const polarT = Math.max(polarNorth, polarSouth);
        const polarSmooth = polarT * polarT * (3.0 - 2.0 * polarT);
        const rawSea = coastalBase + (banks + spineDelta + deepBasins + seaBasin) * openFade;
        const finalSea = rawSea * (1.0 - polarSmooth) + 14.0 * polarSmooth;

        elevF64[idx] = Math.max(0.5, Math.min(63.4, finalSea));
        biomeU8[idx] = 0;
        continue;
      }

      const coastFade = Math.min(1.0, landDist[idx] / 4.5);
      let elev = 6.5 * coastFade + 9.0 * periodicSphereFbm(lon, lat, 0.22, 3) * coastFade;

      // Softened global elliptical plateaus (zero white Anatolia smear / zero flat Asian blob!)
      elev += 28.0 * rotGauss(lon, lat, 34.5, 39.2, 5.2, 1.9, -4) * coastFade;   // Anatolian Plateau
      elev += 68.0 * rotGauss(lon, lat, 88.0, 32.8, 8.2, 3.6, -5) * coastFade;   // Tibetan Plateau
      elev += 30.0 * rotGauss(lon, lat, 54.0, 32.5, 6.2, 3.3, -18) * coastFade;  // Iranian Plateau
      elev += 22.0 * rotGauss(lon, lat, 77.5, 17.5, 4.8, 5.2, 0) * coastFade;    // Deccan Plateau
      elev += 24.0 * rotGauss(lon, lat, 24.0, -21.0, 8.0, 8.0, 0) * coastFade;   // Southern African Plateau

      const ridgeGlobal =
        periodicSphereRidged(lon, lat, 0.75, 3) * 0.52 +
        periodicSphereRidged(lon, lat, 1.85, 2) * 0.30 +
        periodicSphereRidged(lon, lat, 3.80, 2) * 0.18;

      let mWeight = 0.0;
      for (const sp of spineMeta) {
        if (lon < sp.minLon || lon > sp.maxLon || lat < sp.minLat || lat > sp.maxLat) continue;
        const d = pointToPolylineDist(lon, lat, sp.coords, sp.cosMid);
        if (d < sp.widthDeg * 3.0) {
          const g = Math.exp(-(d * d) / (sp.widthDeg * sp.widthDeg));
          const sculpted = g * (0.40 + 0.74 * ridgeGlobal);
          mWeight = Math.max(mWeight, Math.min(1.0, sculpted * (sp.height / 145.0)));
          elev += sp.height * sculpted * (0.45 + 0.55 * coastFade);
        }
      }

      elev += ridgeGlobal * (5.5 + mWeight * 34.0) * coastFade;
      // Carve Darial / Caucasus Pass cleanly through the Caucasus spine in WTM1 as well!
      if (lon >= 43.2 && lon <= 46.0 && lat >= 41.2 && lat <= 44.0) {
        const dDarial = pointToPolylineDist(
          lon,
          lat,
          [[44.68, 43.10], [44.63, 42.74], [44.48, 42.50], [44.72, 42.10]],
          Math.cos(42.6 * DEG2RAD),
        );
        if (dDarial < 0.72) {
          const u = Math.max(0.0, (dDarial - 0.16) / 0.24);
          const t = Math.exp(-(u * u));
          elev = elev * (1.0 - t * 0.92) + Math.min(elev, 32.0) * (t * 0.92);
        }
      }
      const compressedGlobalElev = 188.0 * Math.tanh(Math.max(0.0, elev) / 160.0);
      const finalElev = Math.max(RELIEF_SEA_LEVEL, Math.min(252.0, RELIEF_SEA_LEVEL + compressedGlobalElev));
      elevF64[idx] = finalElev;

      // Global biome / forest vs arid deserts (A channel: 0..255)
      const desert = Math.min(
        1.0,
        rotGauss(lon, lat, 12.0, 23.5, 22.0, 7.5, -4) * 1.15 +    // Sahara
        rotGauss(lon, lat, 46.5, 23.5, 9.5, 7.0, -25) * 1.10 +    // Arabian Desert
        rotGauss(lon, lat, 62.0, 41.0, 12.0, 6.5, 5) * 0.85 +     // Kyzylkum / Karakum
        rotGauss(lon, lat, 98.0, 41.5, 14.0, 5.5, 5) * 0.95 +     // Gobi / Taklamakan
        rotGauss(lon, lat, 134.0, -25.0, 14.0, 6.5, 0) * 0.95 +   // Australian Outback
        rotGauss(lon, lat, -112.0, 32.0, 7.5, 6.0, -20) * 0.75 +  // Sonora / Mojave
        rotGauss(lon, lat, 19.0, -23.0, 6.5, 5.5, 0) * 0.75,      // Kalahari
      );
      const lush = Math.min(
        1.0,
        rotGauss(lon, lat, -62.0, -4.0, 14.0, 8.5, 0) * 1.05 +    // Amazon
        rotGauss(lon, lat, 21.0, 0.5, 11.0, 6.5, 0) * 1.0 +       // Congo
        rotGauss(lon, lat, 108.0, 6.0, 16.0, 10.0, 0) * 0.95 +    // SE Asia
        rotGauss(lon, lat, 65.0, 59.0, 48.0, 7.5, 0) * 0.85 +     // Siberian / European Taiga
        rotGauss(lon, lat, -95.0, 54.0, 26.0, 7.0, -8) * 0.85 +   // Canadian Boreal
        rotGauss(lon, lat, 14.0, 50.0, 16.0, 6.5, 0) * 0.65,      // Temperate Europe
      );
      const n = periodicSphereFbm(lon, lat, 0.55, 3);
      const alpineBare = Math.max(0.0, Math.min(1.0, (finalElev - 158.0) / 52.0));
      let canopy = (0.34 + lush * 0.56 - desert * 0.68 + (n - 0.5) * 0.18) * (1.0 - alpineBare * 0.85);
      biomeU8[idx] = Math.max(4, Math.min(250, Math.round(canopy * 255)));
    }
  }

  const out = packRgbaTerrain('WTM1', W, H, lonMin, lonMax, latMin, latMax, elevF64, biomeU8, landMask, 0.14);
  if (!TERRAIN_ONLY) {
    fs.writeFileSync(path.join(OUT_DIR, 'world-terrain.bin'), out);
  }
  const sampleAt = (lon: number, lat: number, ch: number) => {
    const fx = Math.max(0, Math.min(W - 1, Math.floor(((lon - lonMin) / (lonMax - lonMin)) * W)));
    const fy = Math.max(0, Math.min(H - 1, Math.floor(((latMax - lat) / (latMax - latMin)) * H)));
    return out[32 + (fy * W + fx) * 4 + ch];
  };
  return {
    size: out.byteLength,
    anatoliaElev: sampleAt(33.5, 39.2, 0),
    saharaBiome: sampleAt(10.0, 24.0, 3),
  };
}

// Strongly population/activity-weighted 4x-5x spacing contrast (#58)!
function targetSpacingKm(lon: number, lat: number): number {
  // 1. Dense historic action cores (~26–36 km)
  if (
    (lon >= 1.5 && lon <= 3.3 && lat >= 48.2 && lat <= 49.6) || // Paris / Ile-de-France
    (lon >= 2.8 && lon <= 7.0 && lat >= 50.2 && lat <= 53.3) || // Low Countries
    (lon >= 6.2 && lon <= 8.8 && lat >= 49.6 && lat <= 52.0) || // Rhineland / Ruhr
    (lon >= 7.8 && lon <= 13.8 && lat >= 43.0 && lat <= 46.2) || // Northern & Central Italy
    (lon >= 13.6 && lon <= 15.0 && lat >= 40.3 && lat <= 41.3) || // Naples
    (lon >= -1.2 && lon <= 1.2 && lat >= 50.9 && lat <= 52.2) || // London / SE England
    (lon >= 6.0 && lon <= 9.2 && lat >= 46.1 && lat <= 47.7) || // Swiss plateau
    (lon >= 9.4 && lon <= 11.2 && lat >= 53.2 && lat <= 54.1) || // Hamburg / Lubeck
    (lon >= 15.8 && lon <= 16.9 && lat >= 47.8 && lat <= 48.6) || // Vienna
    (lon >= 13.9 && lon <= 15.0 && lat >= 49.7 && lat <= 50.5) || // Prague
    (lon >= 28.1 && lon <= 29.5 && lat >= 40.7 && lat <= 41.4)    // Constantinople
  ) return 31;

  // 2. Sparse wildlands & Arctic/steppe frontiers (~128–178 km, 4x-5x larger than cores!)
  if (lat >= 64.5) return 172;                                  // N Norway, Lapland, Kola, Iceland
  if (lat >= 60.5 && lon >= 12.0) return 148;                   // N Sweden, Finland, Karelia
  if (lon < -12.0) return 155;                                  // Iceland
  if (lon >= 36.0 && (lat >= 59.0 || lat <= 50.0)) return 152;  // N/E Russian taiga & steppe
  if (lon >= 33.0) return 128;                                  // Eastern frontier
  if (lon >= -6.2 && lon <= -2.8 && lat >= 56.6) return 118;    // Scottish Highlands
  if (lon >= -6.5 && lon <= -1.8 && lat >= 38.4 && lat <= 41.8) return 112; // Dry Iberian Meseta

  // 3. Standard historic regions (~48–72 km)
  if (lon >= 25.0) return 90;
  if (lat >= 56.5) return 98;
  return 56;
}

function detectRiver(lon: number, lat: number): RiverName | null {
  let best: RiverName | null = null;
  let bestDist = 30;
  for (const r of RIVERS) {
    for (let i = 0; i < r.coords.length - 1; i++) {
      const [ax, ay] = r.coords[i], [bx, by] = r.coords[i + 1];
      const d = pointToSegmentDistKm(lon, lat, ax, ay, bx, by);
      if (d < bestDist) { bestDist = d; best = r.id; }
    }
  }
  return best;
}

function classifyTerrainFromRelief(name: string, lon: number, lat: number, elevByte: number): TerrainKind {
  if (MARSH_OVERRIDES.has(name)) return 'marsh';
  if (elevByte >= 122) return 'mountains';
  if (elevByte >= 86) return 'hills';
  if ((lon >= 31 && lat <= 51.5 && lat >= 44.8) || (lon >= 18.8 && lon <= 21.8 && lat >= 45.5 && lat <= 47.6)) return 'steppe';
  if ((lat >= 56.5 && lon >= 11.5) || (lon >= 24 && lat >= 52.5)) return 'forest';
  return 'plains';
}

function terrainMultiplier(t: TerrainKind): number {
  switch (t) {
    case 'plains': return 1.0;
    case 'steppe': return 1.05;
    case 'hills': return 1.28;
    case 'forest': return 1.25;
    case 'marsh': return 1.38;
    case 'mountains': return 1.65;
  }
}

function pickRgoGoodId(lon: number, lat: number, terrain: TerrainKind, rng: () => number): number {
  if ((lon >= 25.0 && lon <= 27.6 && lat >= 44.6 && lat <= 46.2) || (lon >= 23.0 && lon <= 25.5 && lat >= 48.5 && lat <= 49.9)) {
    if (rng() < 0.35) return 5;
  }
  if (
    (lon >= 6.4 && lon <= 8.5 && lat >= 50.6 && lat <= 52.1) ||
    (lon >= -4.2 && lon <= -1.0 && lat >= 51.5 && lat <= 56.0) ||
    (lon >= 2.2 && lon <= 5.8 && lat >= 50.0 && lat <= 51.0) ||
    (lon >= 15.8 && lon <= 19.5 && lat >= 49.8 && lat <= 51.5) ||
    (lon >= 36.2 && lon <= 40.5 && lat >= 47.5 && lat <= 49.0) ||
    (lon >= 13.0 && lon <= 16.5 && lat >= 49.4 && lat <= 51.2)
  ) {
    if (rng() < 0.55) return 2;
    if (rng() < 0.45) return 3;
  }
  if (
    (lon >= 14.0 && lon <= 19.0 && lat >= 58.8 && lat <= 64.0) ||
    (lon >= 5.5 && lon <= 7.2 && lat >= 48.2 && lat <= 49.5) ||
    (lon >= 13.8 && lon <= 16.0 && lat >= 46.5 && lat <= 47.8) ||
    (lon >= -3.5 && lon <= -1.8 && lat >= 42.6 && lat <= 43.4) ||
    (lon >= 35.0 && lon <= 38.0 && lat >= 50.5 && lat <= 52.2)
  ) {
    if (rng() < 0.5) return 3;
  }
  if (terrain === 'forest' || (terrain === 'mountains' && rng() < 0.55)) return 1;
  if (rng() < 0.25) return 4;
  return 0;
}

function assignCountry1667(lon: number, lat: number, name: string, iso: string): string {
  if (iso === '470' || name === 'Malta') return 'malta';
  if (iso === '250') {
    if (lon > 8.1 && lat < 43.1) return 'genoa'; // Corsica
    if (lon > 5.75 && lat > 45.2 && lat < 46.45 && (name === 'Annecy' || name === 'Thonon' || name === 'Chambery')) return 'savoy';
    return 'france'; // Real-world Metropolitan France!
  }
  if (iso === '724') return 'spain';
  if (iso === '620') return 'portugal';
  if (iso === '756') return name === 'Geneva' ? 'geneva' : 'switzerland';
  if (iso === '826' || iso === '372') return 'england';
  if (iso === '528') return 'dutch';
  if (iso === '056' || iso === '442') return 'spain'; // Spanish Netherlands
  if (iso === '352') return 'denmark'; // Iceland under Danish Crown in 1667
  if (iso === 'KOS') return 'ottoman'; // Kosovo under Ottoman Empire in 1667
  if (iso === '208') return 'denmark';
  if (iso === '578') return 'denmark'; // Denmark-Norway
  if (iso === '752' || iso === '246' || iso === '233' || iso === '428') return 'sweden';
  if (iso === '643') {
    if (lon < 23.0 && lat < 55.6) return 'prussia'; // East Prussia / Konigsberg
    return 'russia';
  }
  if (iso === '196') return 'ottoman';
  if (iso === '792' || iso === '300' || iso === '100' || iso === '008' || iso === '807' || iso === '688' || iso === '070' || iso === '-99' || iso === '642' || iso === '498') return 'ottoman';
  if (iso === '499') return name === 'Cattaro' ? 'venice' : 'ottoman';
  if (iso === '191') {
    if (name === 'Ragusa') return 'ragusa';
    if (lat < 45.2 || name === 'Pola' || name === 'Zara' || name === 'Spalato' || name === 'Ston') return 'venice';
    return 'austria';
  }
  if (iso === '705') return 'austria';
  if (iso === '040' || iso === '203' || iso === '703') return 'austria';
  if (iso === '348') return lon < 18.2 ? 'austria' : 'ottoman';
  if (iso === '616') {
    if (name === 'Danzig') return 'danzig';
    if (lon < 17.5 && lat < 51.9 && lat > 50.2) return 'austria'; // Silesia
    return 'poland';
  }
  if (iso === '440' || iso === '112') return 'poland';
  if (iso === '804') {
    // Keep 1667 Ottoman Budjak/Odessa strictly contiguous west of the Bug/Mykolaiv estuary
    // so Mykolaiv & Odessa are never sliced into disconnected coastal enclaves!
    if (lat < 46.85 && lon >= 28.5 && lon < 31.55) return 'ottoman';
    if (lon < 26.8 && lat > 48.0) return 'poland';
    return 'russia';
  }
  if (iso === '380') {
    if (lat <= 38.4 && lon >= 12.2 && lon <= 16.0) return 'spain'; // Sicily
    if (lat <= 41.4 && lon >= 8.0 && lon <= 9.9) return 'spain'; // Sardinia
    if (lat <= 41.55 && lon >= 13.3) return 'spain'; // Naples
    if (lon >= 13.2 && lat >= 41.5 && lat <= 42.9) return 'spain'; // Abruzzo
    if (lon <= 8.55 && lat >= 44.5 && lat <= 46.2) return 'savoy'; // Piedmont
    if (name === 'Genoa' || name === 'Savona' || name === 'Sanremo' || name === 'La Spezia' || name === 'Chiavari' || name === 'Novi' || name === 'Massa') return 'genoa';
    if (lon >= 7.6 && lon <= 9.95 && lat >= 43.9 && lat <= 44.55) return 'genoa';
    if (name === 'Lucca') return 'lucca';
    if (lon >= 10.1 && lon <= 12.15 && lat >= 42.5 && lat <= 44.15) return 'tuscany';
    if (name === 'Venice' || (lon >= 9.6 && lon <= 13.5 && lat >= 45.1 && lat <= 46.7)) return 'venice';
    if (name === 'Trieste') return 'austria';
    if (lon >= 8.5 && lon <= 10.1 && lat >= 44.8 && lat <= 46.3) return 'spain'; // Spanish Milan
    return 'papal';
  }
  if (iso === '276') {
    if (name === 'Hamburg') return 'hamburg';
    if (name === 'Lubeck') return 'lubeck';
    if (name === 'Frankfurt') return 'frankfurt';
    if (lon >= 8.4 && lon <= 10.6 && lat >= 53.65) return 'denmark'; // Holstein
    if (lon >= 11.0 && lon <= 14.8 && lat >= 53.3) return 'sweden'; // Pomerania
    if (name === 'Bremen' || name === 'Stade') return 'sweden';
    if (lon <= 8.6 && lat >= 50.4 && lat <= 52.3) return 'prussia'; // Rhineland
    if (lon >= 11.4 && lat >= 51.6 && lat <= 53.3) return 'prussia'; // Brandenburg
    if (lon >= 8.4 && lon <= 10.5 && lat >= 52.0 && lat <= 53.5) return 'prussia'; // Hanover
    if (lat <= 50.2) return 'bavaria';
    return 'saxony';
  }
  return 'russia';
}

// Organic continuous multi-frequency 2D displacement field (eliminates straight Voronoi walls!)
function organicWarp(lon: number, lat: number, strengthDeg: number): [number, number] {
  const wLon =
    (Math.sin(lat * 3.1 + lon * 1.7) * 0.50 +
      Math.cos(lat * 7.3 - lon * 5.9) * 0.30 +
      Math.sin((lon + lat) * 12.1) * 0.20) *
    (strengthDeg / Math.max(0.35, Math.cos(lat * DEG2RAD)));
  const wLat =
    (Math.cos(lon * 2.9 - lat * 1.9) * 0.50 +
      Math.sin(lon * 6.8 + lat * 5.3) * 0.30 +
      Math.cos((lon - lat) * 11.7) * 0.20) *
    strengthDeg;
  return [lon + wLon, lat + wLat];
}

// 2D segment-segment intersection check (for natural barrier walls like Pyrenees, Alps, Carpathians, Scandes)
function segmentsIntersect(
  ax: number, ay: number, bx: number, by: number,
  cx: number, cy: number, dx: number, dy: number,
): boolean {
  const ccw = (px: number, py: number, qx: number, qy: number, rx: number, ry: number) =>
    (ry - py) * (qx - px) > (qy - py) * (rx - px);
  return (
    ccw(ax, ay, cx, cy, dx, dy) !== ccw(bx, by, cx, cy, dx, dy) &&
    ccw(ax, ay, bx, by, cx, cy) !== ccw(ax, ay, bx, by, dx, dy)
  );
}

function segmentCrossesPolyline(
  ax: number, ay: number, bx: number, by: number,
  coords: ReadonlyArray<readonly [number, number]>,
): boolean {
  for (let i = 0; i < coords.length - 1; i++) {
    if (segmentsIntersect(ax, ay, bx, by, coords[i][0], coords[i][1], coords[i + 1][0], coords[i + 1][1])) {
      return true;
    }
  }
  return false;
}

// Classify a unified European landmass polygon into its natural body-of-water zone
// (ZERO modern 2024 political borders — ONLY real seas & straits!).
function classifyPolyZone(lon: number, lat: number, areaSqDeg: number): LandZone {
  if (areaSqDeg > 100) return 'mainland';
  if (lon < -11.5 && lat > 62.0) return 'iceland';
  if (lon >= -8.5 && lon <= -5.5 && lat >= 61.0 && lat <= 63.0) return 'faroes';
  if (lon >= -11.0 && lon <= -5.2 && lat >= 51.2 && lat <= 55.6) return 'ireland';
  if (lon >= -8.8 && lon <= 2.2 && lat >= 49.5 && lat <= 61.2) return 'britain';
  if (lon >= 14.0 && lon <= 14.7 && lat >= 35.6 && lat <= 36.2) return 'malta';
  if (lon >= 12.1 && lon <= 15.8 && lat >= 36.4 && lat <= 38.5) return 'sicily';
  if (lon >= 7.8 && lon <= 10.0 && lat >= 38.7 && lat <= 41.35) return 'sardinia';
  if (lon >= 8.2 && lon <= 9.7 && lat >= 41.35 && lat <= 43.2) return 'corsica';
  if (lon >= 1.0 && lon <= 4.6 && lat >= 38.5 && lat <= 40.3) return 'balearics';
  if (lon >= 23.2 && lon <= 26.6 && lat >= 34.7 && lat <= 35.9) return 'crete';
  if (lon >= 31.8 && lon <= 35.0 && lat >= 34.3 && lat <= 36.0) return 'cyprus';
  if (lon >= 17.8 && lon <= 19.6 && lat >= 56.8 && lat <= 58.1) return 'gotland';
  if (lon >= 9.75 && lon <= 15.3 && lat >= 54.65 && lat <= 56.3) return 'zealand';
  return 'mainland';
}

// Nearest point on a river polyline (in lon/lat degrees) + distance in km + unit tangent
function nearestRiverSnap(
  lon: number,
  lat: number,
  riverCurves: ReadonlyArray<ReadonlyArray<readonly [number, number]>>,
  maxKm: number,
): { rx: number; ry: number; tx: number; ty: number; distKm: number } | null {
  const cos = Math.max(0.3, Math.cos(lat * DEG2RAD));
  let bestD = maxKm;
  let best: { rx: number; ry: number; tx: number; ty: number; distKm: number } | null = null;
  for (const coords of riverCurves) {
    for (let i = 0; i < coords.length - 1; i++) {
      const [ax, ay] = coords[i], [bx, by] = coords[i + 1];
      const dx = (bx - ax) * cos, dy = by - ay;
      const len2 = dx * dx + dy * dy;
      if (len2 < 1e-9) continue;
      const t = Math.max(0, Math.min(1, (((lon - ax) * cos) * dx + (lat - ay) * dy) / len2));
      const rx = ax + (bx - ax) * t;
      const ry = ay + (by - ay) * t;
      const dKm = Math.hypot((lon - rx) * cos, lat - ry) * 111.32;
      if (dKm < bestD) {
        bestD = dKm;
        const len = Math.sqrt(len2);
        best = { rx, ry, tx: dx / len, ty: dy / len, distKm: dKm };
      }
    }
  }
  return best;
}

// Smooth interior province/state arcs with natural river-alignment + organic multi-frequency warp
// + 2-pass Chaikin corner-rounding (endpoints pinned -> 100% watertight TopoJSON!), AND gently
// Chaikin-smooth open-sea coastal arcs while preserving exact 50m coastlines & 3-pass alpine lakes.
function smoothOrganicCartographicArcs(topo: any, arcIsOceanCoast?: Uint8Array): void {
  const arcs: number[][][] = topo.arcs;
  const arcRefs: number[][] = Array.from({ length: arcs.length }, () => []);
  const addRef = (locIdx: number, ring: number[]) => {
    for (const ref of ring) {
      const idx = ref < 0 ? ~ref : ref;
      if (!arcRefs[idx].includes(locIdx)) arcRefs[idx].push(locIdx);
    }
  };
  for (let i = 0; i < topo.objects.locations.geometries.length; i++) {
    const g = topo.objects.locations.geometries[i];
    if (g.type === 'Polygon') for (const ring of g.arcs) addRef(i, ring);
    else if (g.type === 'MultiPolygon') for (const p of g.arcs) for (const ring of p) addRef(i, ring);
  }

  const [sx, sy] = topo.transform.scale;
  const [tx, ty] = topo.transform.translate;
  const riverCurves: ReadonlyArray<ReadonlyArray<readonly [number, number]>> = [
    ...RIVERS.map((r) => r.coords),
    LOIRE_VALLEY,
  ];

  for (let i = 0; i < arcs.length; i++) {
    const refs = arcRefs[i];
    const rawArc = arcs[i];
    if (rawArc.length < 2) continue;

    // Open-sea coastal arcs (`refs.length === 1 && arcIsOceanCoast[i] === 1`):
    // Gentle Chaikin corner-smoothing with pinned endpoints (or closed-loop Chaikin for standalone islands)
    // so Frisian Islands and coastal peninsulas have silky artisanal curves. Carved lakes stay untouched!
    if (refs.length < 2) {
      if (!arcIsOceanCoast || arcIsOceanCoast[i] !== 1) continue;
      const pts: Array<[number, number]> = [];
      let qx = 0, qy = 0;
      for (const [dx, dy] of rawArc) {
        qx += dx; qy += dy;
        pts.push([qx * sx + tx, qy * sy + ty]);
      }
      if (pts.length < 3) continue;

      const isClosedLoop =
        Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 1e-4;
      let cur: Array<[number, number]> = pts;
      if (isClosedLoop) {
        cur = chaikinSmoothClosedRing(pts, pts.length <= 18 ? 2 : 1, 0.22);
      } else {
        const mid = pts[Math.floor(pts.length / 2)];
        const isFrisianCoast = mid[0] >= 4.5 && mid[0] <= 7.6 && mid[1] >= 52.9 && mid[1] <= 53.75;
        const passes = isFrisianCoast ? 2 : 1;
        const ratio = isFrisianCoast ? 0.24 : 0.20;
        const keep = 1 - ratio;
        for (let pass = 0; pass < passes; pass++) {
          if (cur.length < 3) break;
          const next: Array<[number, number]> = [cur[0]];
          for (let k = 0; k < cur.length - 1; k++) {
            const p = cur[k], q = cur[k + 1];
            if (k > 0) next.push([keep * p[0] + ratio * q[0], keep * p[1] + ratio * q[1]]);
            if (k < cur.length - 2) next.push([ratio * p[0] + keep * q[0], ratio * p[1] + keep * q[1]]);
          }
          next.push(cur[cur.length - 1]);
          cur = next;
        }
      }

      const encoded: number[][] = [];
      let prevX = Math.round((cur[0][0] - tx) / sx);
      let prevY = Math.round((cur[0][1] - ty) / sy);
      encoded.push([prevX, prevY]);
      for (let k = 1; k < cur.length; k++) {
        const curX = Math.round((cur[k][0] - tx) / sx);
        const curY = Math.round((cur[k][1] - ty) / sy);
        const ddx = curX - prevX, ddy = curY - prevY;
        if (ddx !== 0 || ddy !== 0 || k === cur.length - 1) {
          encoded.push([ddx, ddy]);
          prevX = curX; prevY = curY;
        }
      }
      arcs[i] = encoded;
      continue;
    }

    // Shared interior province/state boundary arc (`refs.length >= 2`)
    const pts: Array<[number, number]> = [];
    let qx = 0, qy = 0;
    for (const [dx, dy] of rawArc) {
      qx += dx; qy += dy;
      pts.push([qx * sx + tx, qy * sy + ty]);
    }
    if (pts.length < 2) continue;

    // Chord length & unit direction of the arc (for safe proportional warping & parallel-river detection)
    const pStart = pts[0], pEnd = pts[pts.length - 1];
    const midLat = 0.5 * (pStart[1] + pEnd[1]);
    const cosMid = Math.max(0.3, Math.cos(midLat * DEG2RAD));
    const arcDx = (pEnd[0] - pStart[0]) * cosMid;
    const arcDy = pEnd[1] - pStart[1];
    const arcChordDeg = Math.hypot(arcDx, arcDy);
    const arcTx = arcChordDeg > 1e-6 ? arcDx / arcChordDeg : 1;
    const arcTy = arcChordDeg > 1e-6 ? arcDy / arcChordDeg : 0;

    // Subdivide straight Voronoi segments cleanly into ~0.16° steps so 2-pass Chaikin produces silky organic curves within 12 MB budget
    const warped: Array<[number, number]> = [pts[0]];
    for (let k = 0; k < pts.length - 1; k++) {
      const [x0, y0] = pts[k];
      const [x1, y1] = pts[k + 1];
      const segLen = Math.hypot((x1 - x0) * cosMid, y1 - y0);
      const sub = segLen > 0.16 ? Math.min(3, Math.max(2, Math.ceil(segLen / 0.16))) : 1;
      for (let s = 1; s < sub; s++) {
        const t = s / sub;
        warped.push([x0 + (x1 - x0) * t, y0 + (y1 - y0) * t]);
      }
      warped.push([x1, y1]);
    }

    // Proportional organic warp + natural river alignment (strictly 0 at endpoints -> 100% watertight!)
    const n = warped.length;
    const warpAmp = Math.min(0.068, Math.max(0.012, arcChordDeg * 0.135));
    for (let k = 1; k < n - 1; k++) {
      const u = k / (n - 1);
      const taper = Math.sin(u * Math.PI);
      const taperPow = taper * taper;
      let [px, py] = warped[k];

      // Softly hug nearby parallel major rivers (Rhine, Danube, Po, Loire, Seine, Rhone, Elbe, Vistula, Volga)
      const rSnap = nearestRiverSnap(px, py, riverCurves, 14);
      if (rSnap) {
        const align = Math.abs(arcTx * rSnap.tx + arcTy * rSnap.ty);
        if (align > 0.52) {
          const pull = 0.36 * taperPow * (1.0 - rSnap.distKm / 14.0) * align;
          const dLon = rSnap.rx - px, dLat = rSnap.ry - py;
          const dMag = Math.hypot(dLon * cosMid, dLat);
          const maxStep = arcChordDeg * 0.18;
          const clampScale = dMag > maxStep ? maxStep / dMag : 1.0;
          px += dLon * pull * clampScale;
          py += dLat * pull * clampScale;
        }
      }

      const [wx, wy] = organicWarp(px, py, warpAmp * taperPow);
      warped[k] = [wx, wy];
    }

    // 2 passes of Chaikin corner-rounding with endpoints strictly pinned so BOTH province fills & border lines are silky smooth!
    let cur: Array<[number, number]> = warped;
    for (let pass = 0; pass < 2; pass++) {
      if (cur.length < 3) break;
      const next: Array<[number, number]> = [cur[0]];
      for (let k = 0; k < cur.length - 1; k++) {
        const p = cur[k], q = cur[k + 1];
        if (k > 0) next.push([0.75 * p[0] + 0.25 * q[0], 0.75 * p[1] + 0.25 * q[1]]);
        if (k < cur.length - 2) next.push([0.25 * p[0] + 0.75 * q[0], 0.25 * p[1] + 0.75 * q[1]]);
      }
      next.push(cur[cur.length - 1]);
      cur = next;
    }

    const encoded: number[][] = [];
    let prevX = Math.round((cur[0][0] - tx) / sx);
    let prevY = Math.round((cur[0][1] - ty) / sy);
    encoded.push([prevX, prevY]);
    for (let k = 1; k < cur.length; k++) {
      const curX = Math.round((cur[k][0] - tx) / sx);
      const curY = Math.round((cur[k][1] - ty) / sy);
      const ddx = curX - prevX, ddy = curY - prevY;
      if (ddx !== 0 || ddy !== 0 || k === cur.length - 1) {
        encoded.push([ddx, ddy]);
        prevX = curX; prevY = curY;
      }
    }
    arcs[i] = encoded;
  }
}

function align4(n: number): number {
  return (n + 3) & ~3;
}

function subdivideRingDeg(ring: Ring, maxSegDeg = 4.0): Ring {
  const out: Ring = [];
  for (let i = 0; i < ring.length - 1; i++) {
    const [x0, y0] = ring[i], [x1, y1] = ring[i + 1];
    out.push([x0, y0]);
    const dist = Math.hypot(x1 - x0, y1 - y0);
    if (dist > maxSegDeg && Math.abs(x1 - x0) < 180) {
      const steps = Math.ceil(dist / maxSegDeg);
      for (let s = 1; s < steps; s++) {
        const t = s / steps;
        out.push([x0 + (x1 - x0) * t, y0 + (y1 - y0) * t]);
      }
    }
  }
  out.push(ring[ring.length - 1]);
  return out;
}

function buildWorldContextMesh(): {
  size: number; verts: number; tris: number; coastVerts: number;
  maxTriChord: number; cleanWorldMp: MultiPolygon; context50mInEtmMp: MultiPolygon;
} {
  // Hybrid 50m + 110m WCM3 Context Mesh:
  // Inside CONTEXT_50M_BOX [-26..56E, 26..74N], use crisp 50m coastlines (`countries-50m.json`)
  // for Anatolia (Bosphorus, Marmara, Dardanelles, Aegean), Levant, Maghreb (Gibraltar/Morocco/
  // Algeria/Tunisia), Caucasus, and Eastern Russia — eliminating the jagged 110m polygon cliff
  // beside Constantinople/Thrace while keeping outer continents lightweight at 110m!
  const CONTEXT_50M_BOX: Polygon = [[
    [-26.0, 26.0], [56.0, 26.0], [56.0, 74.0], [-26.0, 74.0], [-26.0, 26.0],
  ]];
  const ETM_CLIP_BOX: Polygon = [[
    [RELIEF_LON_MIN, RELIEF_LAT_MIN], [RELIEF_LON_MAX, RELIEF_LAT_MIN],
    [RELIEF_LON_MAX, RELIEF_LAT_MAX], [RELIEF_LON_MIN, RELIEF_LAT_MAX],
    [RELIEF_LON_MIN, RELIEF_LAT_MIN],
  ]];

  const raw110 = JSON.parse(fs.readFileSync(path.join(ATLAS_DIR, 'countries-110m.json'), 'utf8'));
  const landGeo110 = topojson.feature(raw110, raw110.objects.land) as any;
  const rawMp110 = geoToMultiPolygon(landGeo110.features[0]?.geometry ?? landGeo110.geometry ?? landGeo110);
  const mp110 = sanitizeGlobal110m(rawMp110);

  const raw50 = JSON.parse(fs.readFileSync(path.join(ATLAS_DIR, 'countries-50m.json'), 'utf8'));
  // Merge all non-Russia 50m countries along exact shared TopoJSON arcs (ZERO antimeridian wrap —
  // preserves 100% of Anatolia, Bosphorus, Marmara, Morocco/Algeria/Tunisia, Levant & Caucasus!),
  // then union with antimeridian-sanitized 50m Russia before clipping to CONTEXT_50M_BOX.
  const nonRus50Geoms = raw50.objects.countries.geometries.filter((g: any) => String(g.id) !== '643');
  const rus50Geoms = raw50.objects.countries.geometries.filter((g: any) => String(g.id) === '643');
  const mergedNonRus50 = geoToMultiPolygon(topojson.merge(raw50, nonRus50Geoms) as any);
  const clipNearBox = (src: MultiPolygon): MultiPolygon => {
    const out: MultiPolygon = [];
    for (const poly of src) {
      if (!poly.length) continue;
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const [x, y] of poly[0]) {
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
      }
      if (maxX < -26.5 || minX > 56.5 || maxY < 25.5 || minY > 74.5) continue;
      try {
        const clipped = sanitizeMultiPolygon(polygonClipping.intersection([poly], CONTEXT_50M_BOX), 0.002);
        out.push(...clipped);
      } catch {
        // Skip degenerate slivers outside box
      }
    }
    return out;
  };
  const nonRus50Near = clipNearBox(mergedNonRus50);
  let rus50Near: MultiPolygon = [];
  for (const g of rus50Geoms) {
    const feat = topojson.feature(raw50, g) as any;
    rus50Near.push(...clipNearBox(sanitizeAntimeridianMp(geoToMultiPolygon(feat.geometry))));
  }
  const mp50Near: MultiPolygon = rus50Near.length > 0
    ? sanitizeMultiPolygon(polygonClipping.union(nonRus50Near, rus50Near), 0.002)
    : nonRus50Near;

  const playableMaskIdx = buildPolyIndex(EUROPE_PLAYABLE_MASK);

  // Subtract playable 50m Europe from 50m near-context polygons (crisp 50m Anatolia, Maghreb, Caucasus, East Russia!)
  const context50mMp: MultiPolygon = [];
  for (const poly of mp50Near) {
    try {
      const diff = sanitizeMultiPolygon(polygonClipping.difference([poly], EUROPE_PLAYABLE_MASK), 0.002);
      context50mMp.push(...diff);
    } catch {
      context50mMp.push(poly);
    }
  }

  // Extract the portion of 50m context land inside ETM1 [-25..48E, 34..72N] so ETM1 carries
  // authentic Anatolian, Maghreb, Caucasus, and Eastern Russian relief & coastal bathymetry!
  const context50mInEtmMp: MultiPolygon = [];
  for (const poly of context50mMp) {
    try {
      const c = sanitizeMultiPolygon(polygonClipping.intersection([poly], ETM_CLIP_BOX), 0.002);
      context50mInEtmMp.push(...c);
    } catch {
      // Skip degenerate clip
    }
  }

  // Outer world beyond CONTEXT_50M_BOX stays lightweight 110m
  const context110mMp: MultiPolygon = [];
  for (const poly of mp110) {
    if (!poly.length) continue;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const [x, y] of poly[0]) {
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
    if (maxX < -26.2 || minX > 56.2 || maxY < 25.8 || minY > 74.2) {
      context110mMp.push(poly);
    } else {
      try {
        const diff = sanitizeMultiPolygon(polygonClipping.difference([poly], CONTEXT_50M_BOX), 0.02);
        context110mMp.push(...diff);
      } catch {
        context110mMp.push(poly);
      }
    }
  }

  // Hybrid cleanWorldMp for WTM1: 50m coastlines across Europe/Anatolia/Maghreb/Caucasus + 110m global!
  const cleanWorldMp: MultiPolygon = [...mp50Near, ...context110mMp];

  const verts: number[] = [];
  const tris: number[] = [];
  const coastVerts: number[] = [];
  let maxTriChord = 0;

  // Emit crisp 50m context coastlines inside CONTEXT_50M_BOX (strictly outside EUROPE_PLAYABLE_MASK
  // and skipping artificial box-border segments at lon=-26/56 or lat=26/74!)
  const onNearBoxBorder = (x0: number, y0: number, x1: number, y1: number) =>
    (Math.abs(x0 + 26) < 0.05 && Math.abs(x1 + 26) < 0.05) ||
    (Math.abs(x0 - 56) < 0.05 && Math.abs(x1 - 56) < 0.05) ||
    (Math.abs(y0 - 26) < 0.05 && Math.abs(y1 - 26) < 0.05) ||
    (Math.abs(y0 - 74) < 0.05 && Math.abs(y1 - 74) < 0.05);

  for (const poly of mp50Near) {
    if (!poly.length) continue;
    for (const ring of poly) {
      const sub = subdivideRingDeg(ensureClosed(ring), 1.5);
      for (let i = 0; i < sub.length - 1; i++) {
        const [x0, y0] = sub[i], [x1, y1] = sub[i + 1];
        if (Math.abs(x1 - x0) > 40 || onNearBoxBorder(x0, y0, x1, y1)) continue;
        const midLon = 0.5 * (x0 + x1);
        const midLat = 0.5 * (y0 + y1);
        if (pointInLand(midLon, midLat, playableMaskIdx)) continue;
        const a = lonLatToUnit3D(x0, y0);
        const b = lonLatToUnit3D(x1, y1);
        coastVerts.push(a[0], a[1], a[2], b[0], b[1], b[2]);
      }
    }
  }

  // Emit 110m coastlines strictly outside CONTEXT_50M_BOX
  for (const poly of mp110) {
    if (!poly.length) continue;
    for (const ring of poly) {
      const sub = subdivideRingDeg(ensureClosed(ring), 2.5);
      for (let i = 0; i < sub.length - 1; i++) {
        const [x0, y0] = sub[i], [x1, y1] = sub[i + 1];
        if (Math.abs(x1 - x0) > 40) continue;
        const midLon = 0.5 * (x0 + x1);
        const midLat = 0.5 * (y0 + y1);
        if (midLon >= -26.0 && midLon <= 56.0 && midLat >= 26.0 && midLat <= 74.0) continue;
        const a = lonLatToUnit3D(x0, y0);
        const b = lonLatToUnit3D(x1, y1);
        coastVerts.push(a[0], a[1], a[2], b[0], b[1], b[2]);
      }
    }
  }

  const triangulateContextList = (list: MultiPolygon, gridDeg: number, maxSegDeg: number) => {
    for (const poly of list) {
      if (!poly.length) continue;
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const [x, y] of poly[0]) {
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
      }
      const emitPoly = (p: Polygon) => {
        const flat: number[] = [];
        const holes: number[] = [];
        const outer = subdivideRingDeg(ensureClosed(p[0]), maxSegDeg);
        outer.pop();
        if (outer.length < 3) return;
        for (const [x, y] of outer) flat.push(x, y);
        for (let h = 1; h < p.length; h++) {
          const hole = subdivideRingDeg(ensureClosed(p[h]), maxSegDeg);
          hole.pop();
          if (hole.length < 3) continue;
          holes.push(flat.length / 2);
          for (const [x, y] of hole) flat.push(x, y);
        }
        const indices = earcut(flat, holes, 2);
        const base = verts.length / 3;
        const localV: Array<[number, number, number]> = [];
        for (let i = 0; i < flat.length; i += 2) {
          const v = lonLatToUnit3D(flat[i], flat[i + 1]);
          localV.push(v);
          verts.push(v[0], v[1], v[2]);
        }
        for (let t = 0; t + 2 < indices.length; t += 3) {
          const a = localV[indices[t]], b = localV[indices[t + 1]], c = localV[indices[t + 2]];
          const dab = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
          const dbc = Math.hypot(b[0] - c[0], b[1] - c[1], b[2] - c[2]);
          const dca = Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
          const mx = Math.max(dab, dbc, dca);
          if (mx > 0.44) continue;
          if (mx > maxTriChord) maxTriChord = mx;
          tris.push(base + indices[t], base + indices[t + 1], base + indices[t + 2]);
        }
      };
      if (maxX - minX <= gridDeg + 2 && maxY - minY <= gridDeg + 2) emitPoly(poly);
      else {
        const x0 = Math.floor(minX / gridDeg) * gridDeg;
        const y0 = Math.floor(minY / gridDeg) * gridDeg;
        for (let gx = x0; gx < maxX; gx += gridDeg) {
          for (let gy = y0; gy < maxY; gy += gridDeg) {
            const cell: Polygon = [[[gx, gy], [gx + gridDeg, gy], [gx + gridDeg, gy + gridDeg], [gx, gy + gridDeg], [gx, gy]]];
            let clipped: MultiPolygon = [];
            try { clipped = polygonClipping.intersection([poly], cell); } catch { continue; }
            for (const cp of clipped) emitPoly(cp);
          }
        }
      }
    }
  };

  triangulateContextList(context50mMp, 8, 2.0);
  triangulateContextList(context110mMp, 16, 5.0);

  const vCount = verts.length / 3;
  const tCount = tris.length;
  const cCount = coastVerts.length / 3;
  const buf = Buffer.alloc(20 + vCount * 12 + tCount * 4 + cCount * 12);
  let off = 0;
  buf.write('WCM3', off, 'ascii'); off += 4;
  buf.writeUInt32LE(1, off); off += 4;
  buf.writeUInt32LE(vCount, off); off += 4;
  buf.writeUInt32LE(tCount, off); off += 4;
  buf.writeUInt32LE(cCount, off); off += 4;
  new Float32Array(buf.buffer, buf.byteOffset + off, verts.length).set(verts); off += verts.length * 4;
  new Uint32Array(buf.buffer, buf.byteOffset + off, tris.length).set(tris); off += tris.length * 4;
  new Float32Array(buf.buffer, buf.byteOffset + off, coastVerts.length).set(coastVerts);
  if (!TERRAIN_ONLY) {
    fs.writeFileSync(path.join(OUT_DIR, 'world-context-mesh.bin'), buf);
  }
  return { size: buf.byteLength, verts: vCount, tris: tCount / 3, coastVerts: cCount, maxTriChord, cleanWorldMp, context50mInEtmMp };
}

function buildEuropeV4(context50mInEtmMp: MultiPolygon = []) {
  const rng = createRng(16670404);
  const raw = JSON.parse(fs.readFileSync(path.join(ATLAS_DIR, 'countries-50m.json'), 'utf8'));
  const euroGeoms = raw.objects.countries.geometries.filter(
    (g: any) => EUROPE_ISO_IDS.has(String(g.id)) || EUROPE_EXTRA_NAMES.has(String(g.properties?.name ?? '')),
  );

  const europeClip = EUROPE_CLIP;
  const anatoliaMask = ANATOLIA_MASK;
  const africaMask = AFRICA_MASK;

  // ---- 0. Unified Continuous European Landmass (ZERO Modern 2024 ISO Borders!) ----
  // Merge all non-Russia European geometries along exact shared 50m TopoJSON arcs first,
  // then union with antimeridian-sanitized European Russia so coastlines stay 100% accurate
  // while modern 2024 borders (Oder-Neisse, Kaliningrad, Trianon, Curzon, Benelux) vanish completely!
  const nonRussiaGeoms = euroGeoms.filter((g: any) => normalizeIsoKey(g) !== '643');
  const russiaGeoms = euroGeoms.filter((g: any) => normalizeIsoKey(g) === '643');

  const mergedNonRus = topojson.merge(raw, nonRussiaGeoms) as any;
  let nonRusMp = geoToMultiPolygon(mergedNonRus);
  nonRusMp = polygonClipping.intersection(nonRusMp, europeClip);
  nonRusMp = polygonClipping.difference(nonRusMp, anatoliaMask);
  nonRusMp = polygonClipping.difference(nonRusMp, africaMask);

  let rusMp: MultiPolygon = [];
  for (const g of russiaGeoms) {
    const feat = topojson.feature(raw, g) as any;
    let mp = sanitizeAntimeridianMp(geoToMultiPolygon(feat.geometry));
    mp = polygonClipping.intersection(mp, europeClip);
    mp = polygonClipping.difference(mp, anatoliaMask);
    mp = polygonClipping.difference(mp, africaMask);
    rusMp.push(...mp);
  }

  let unifiedLandMp: MultiPolygon = rusMp.length > 0
    ? polygonClipping.union(nonRusMp, rusMp)
    : nonRusMp;

  // Carve real 1667 Flooded Netherlands (Zuiderzee, Zeeland estuaries, Haarlemmermeer, Dollart)
  // and ALL 3-pass Chaikin inland lakes (Geneva, Neuchatel, Constance, Ladoga, Onega, Balaton, etc.)!
  try {
    unifiedLandMp = polygonClipping.difference(unifiedLandMp, ALL_CARVED_WATERS_MP);
  } catch {
    // Keep unclipped fallback only if a degenerate geometry ever throws
  }
  unifiedLandMp = sanitizeMultiPolygon(unifiedLandMp, 0.0005);
  unifiedLandMp = smoothSmallIslandsMp(unifiedLandMp);

  // Partition unified landmass ONLY by natural bodies of water (LandZone) — never modern ISO borders!
  const rawPolysByZone = new Map<LandZone, MultiPolygon>();
  for (const poly of unifiedLandMp) {
    if (!poly.length) continue;
    const areaSqDeg = ringAreaSqDeg(poly[0]);
    const [cx, cy] = multiPolygonCentroid([poly]);
    const zone = classifyPolyZone(cx, cy, areaSqDeg);
    const prev = rawPolysByZone.get(zone);
    if (prev) prev.push(poly);
    else rawPolysByZone.set(zone, [poly]);
  }
  const zoneContainers = new Map<LandZone, { mp: MultiPolygon; idx: PolyBbox[] }>();
  for (const [zone, mp] of rawPolysByZone) {
    zoneContainers.set(zone, { mp, idx: buildPolyIndex(mp) });
  }

  // Bake silky Float64 RGBA8 Europe terrain pack ("ETM1") from exact unified landmass + 50m context polygons!
  const relief = buildEuropeTerrainPack(unifiedLandMp, context50mInEtmMp);
  if (TERRAIN_ONLY) {
    console.log(`Terrain-only bake complete: europe-terrain.bin ${RELIEF_W}x${RELIEF_H} (${(relief.bytes.byteLength / (1024 * 1024)).toFixed(2)} MB)`);
    return { size: relief.bytes.byteLength };
  }

  const findLandZone = (lon: number, lat: number): LandZone | null => {
    for (const [zone, c] of zoneContainers) {
      if (pointInLand(lon, lat, c.idx)) return zone;
    }
    return null;
  };

  // Snap a coordinate onto strict dry land within its zone (handles coastal ports right on shoreline pixels)
  const snapToStrictLandInZone = (lon: number, lat: number, zone: LandZone): [number, number] | null => {
    const c = zoneContainers.get(zone);
    if (!c) return null;
    if (pointInLand(lon, lat, c.idx) && relief.isStrictLandPx(lon, lat)) return [lon, lat];
    const cos = Math.max(0.35, Math.cos(lat * DEG2RAD));
    for (const r of [0.03, 0.06, 0.11, 0.18, 0.28, 0.42]) {
      for (let k = 0; k < 16; k++) {
        const a = (k * Math.PI) / 8;
        const tx = lon + (Math.cos(a) * r) / cos;
        const ty = lat + Math.sin(a) * r;
        if (pointInLand(tx, ty, c.idx) && relief.isStrictLandPx(tx, ty)) return [tx, ty];
      }
    }
    // Fallback: centroid of largest polygon in zone
    const [cx, cy] = multiPolygonCentroid(c.mp);
    return pointInLand(cx, cy, c.idx) ? [cx, cy] : null;
  };

  // ---- 1. Historical Seed Placement (Sovereign City-States + 286 Region Capitals + Gazetteer + Poisson) ----
  interface WorkSeed extends SeedDef {
    zone: LandZone;
    hardPinned: boolean;
    regionIdx: number; // >= 0 if pinned as a HistoricalRegionDef capital/city-state
  }

  const seeds: WorkSeed[] = [];
  const usedNames = new Set<string>();
  const cellDeg = 0.8;
  const grid = new Map<string, number[]>();
  const gKey = (lon: number, lat: number) => `${Math.floor(lon / cellDeg)}:${Math.floor(lat / cellDeg)}`;
  const insertSeed = (idx: number, lon: number, lat: number) => {
    const k = gKey(lon, lat);
    const l = grid.get(k);
    if (l) l.push(idx); else grid.set(k, [idx]);
  };
  const hasClearance = (lon: number, lat: number, spacingKm: number, zone: LandZone): boolean => {
    const gx = Math.floor(lon / cellDeg), gy = Math.floor(lat / cellDeg);
    const sc = Math.ceil((spacingKm / 65) / cellDeg) + 1;
    for (let dx = -sc; dx <= sc; dx++) {
      for (let dy = -sc; dy <= sc; dy++) {
        const list = grid.get(`${gx + dx}:${gy + dy}`);
        if (!list) continue;
        for (const idx of list) {
          const s = seeds[idx];
          if (s.zone !== zone) continue;
          const d = haversineKm(lon, lat, s.lon, s.lat);
          const minD = s.pinned ? Math.max(spacingKm * 0.56, s.minClearanceKm ?? 18) : spacingKm * 0.72;
          if (d < minD) return false;
        }
      }
    }
    return true;
  };

  // Index PINNED_SEEDS by normalized name so city-state buffer rings preserve tight area caps
  const normKey = (s: string) =>
    s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/ł/g, 'l');
  const pinnedByNorm = new Map<string, SeedDef>();
  for (const ps of PINNED_SEEDS) pinnedByNorm.set(normKey(ps.name), ps);

  // 1a. First seed all 10 Sovereign City-States (in exact HISTORICAL_REGIONS order so Venice = state 0!)
  //     and their tight immediate buffer towns (hardPinned so Lloyd relaxation preserves Venice/Ragusa/Genoa areas)
  const regionIndexByCapNorm = new Map<string, number>();
  for (let ri = 0; ri < HISTORICAL_REGIONS.length; ri++) {
    regionIndexByCapNorm.set(normKey(HISTORICAL_REGIONS[ri].capitalName), ri);
  }

  for (let ri = 0; ri < HISTORICAL_REGIONS.length; ri++) {
    const reg = HISTORICAL_REGIONS[ri];
    if (!reg.isSovereignCityState) continue;
    const ps = pinnedByNorm.get(normKey(reg.capitalName));
    const snapped = snapToStrictLandInZone(reg.lon, reg.lat, reg.zone) ?? [reg.lon, reg.lat];
    usedNames.add(reg.capitalName);
    const idx = seeds.length;
    seeds.push({
      name: reg.capitalName,
      lon: snapped[0],
      lat: snapped[1],
      pinned: true,
      hardPinned: true,
      isCityState: true,
      isSovereignSingle: true,
      countryId: reg.owner1667,
      terrain: ps?.terrain,
      riverId: ps?.riverId,
      harborQuality: ps?.harborQuality,
      minClearanceKm: ps?.minClearanceKm ?? 16,
      zone: reg.zone,
      regionIdx: ri,
    });
    insertSeed(idx, snapped[0], snapped[1]);
  }

  // 1b. Seed tight buffer ring towns around sovereign city-states (minClearanceKm <= 20 in PINNED_SEEDS)
  for (const ps of PINNED_SEEDS) {
    if (ps.isSovereignSingle || usedNames.has(ps.name)) continue;
    if ((ps.minClearanceKm ?? 30) > 20) continue;
    const z = findLandZone(ps.lon, ps.lat) ?? 'mainland';
    const snapped = snapToStrictLandInZone(ps.lon, ps.lat, z);
    if (!snapped) continue;
    const matchedReg = regionIndexByCapNorm.get(normKey(ps.name)) ?? -1;
    const finalName = matchedReg >= 0 ? HISTORICAL_REGIONS[matchedReg].capitalName : ps.name;
    if (usedNames.has(finalName)) continue;
    usedNames.add(finalName);
    const idx = seeds.length;
    seeds.push({
      ...ps,
      name: finalName,
      lon: snapped[0],
      lat: snapped[1],
      pinned: true,
      hardPinned: true,
      isSovereignSingle: false,
      zone: z,
      regionIdx: matchedReg,
    });
    insertSeed(idx, snapped[0], snapped[1]);
  }

  // 1c. Seed ALL remaining Historical Region Capitals so every one of the 286 historical states is guaranteed!
  for (let ri = 0; ri < HISTORICAL_REGIONS.length; ri++) {
    const reg = HISTORICAL_REGIONS[ri];
    if (reg.isSovereignCityState) continue;
    if (seeds.some((s) => s.regionIdx === ri)) continue;
    const snapped = snapToStrictLandInZone(reg.lon, reg.lat, reg.zone);
    if (!snapped) continue;
    const ps = pinnedByNorm.get(normKey(reg.capitalName));
    // Check if an existing non-sovereign seed sits within 12 km in the same zone
    let existingIdx = -1;
    for (let si = 0; si < seeds.length; si++) {
      if (seeds[si].zone !== reg.zone || seeds[si].regionIdx >= 0 || seeds[si].isSovereignSingle) continue;
      if (haversineKm(snapped[0], snapped[1], seeds[si].lon, seeds[si].lat) < 12) {
        existingIdx = si;
        break;
      }
    }
    if (existingIdx >= 0) {
      seeds[existingIdx].regionIdx = ri;
      seeds[existingIdx].pinned = true;
      continue;
    }
    usedNames.add(reg.capitalName);
    const idx = seeds.length;
    seeds.push({
      name: reg.capitalName,
      lon: snapped[0],
      lat: snapped[1],
      pinned: true,
      hardPinned: false,
      isCityState: Boolean(reg.isHubCity || ps?.isCityState),
      isSovereignSingle: false,
      countryId: reg.owner1667,
      terrain: ps?.terrain,
      riverId: ps?.riverId,
      harborQuality: ps?.harborQuality,
      minClearanceKm: ps?.minClearanceKm ?? 22,
      zone: reg.zone,
      regionIdx: ri,
    });
    insertSeed(idx, snapped[0], snapped[1]);
  }

  // 1d. Seed remaining PINNED_SEEDS & authentic towns from GAZETTEER + EXTRA_GAZETTEER
  const ALL_GAZETTEER = [...GAZETTEER, ...EXTRA_GAZETTEER];
  const usedNorm = new Set<string>(Array.from(usedNames).map(normKey));
  for (const ps of PINNED_SEEDS) {
    if (usedNorm.has(normKey(ps.name))) continue;
    const z = findLandZone(ps.lon, ps.lat);
    if (!z || z === 'malta') continue;
    const sp = Math.min(targetSpacingKm(ps.lon, ps.lat), ps.minClearanceKm ?? 26);
    if (!hasClearance(ps.lon, ps.lat, sp, z)) continue;
    const snapped = snapToStrictLandInZone(ps.lon, ps.lat, z);
    if (!snapped) continue;
    usedNames.add(ps.name);
    usedNorm.add(normKey(ps.name));
    const idx = seeds.length;
    seeds.push({
      ...ps,
      lon: snapped[0],
      lat: snapped[1],
      pinned: true,
      hardPinned: false,
      isSovereignSingle: false,
      zone: z,
      regionIdx: -1,
    });
    insertSeed(idx, snapped[0], snapped[1]);
  }

  for (const g of ALL_GAZETTEER) {
    if (seeds.length >= 1820) break;
    if (usedNorm.has(normKey(g.name))) continue;
    const z = findLandZone(g.lon, g.lat);
    if (!z || z === 'malta' || z === 'faroes') continue;
    const sp = targetSpacingKm(g.lon, g.lat);
    if (!hasClearance(g.lon, g.lat, sp, z)) continue;
    const snapped = snapToStrictLandInZone(g.lon, g.lat, z);
    if (!snapped) continue;
    usedNames.add(g.name);
    usedNorm.add(normKey(g.name));
    const idx = seeds.length;
    seeds.push({
      name: g.name,
      lon: snapped[0],
      lat: snapped[1],
      pinned: false,
      hardPinned: false,
      isCityState: false,
      isSovereignSingle: false,
      zone: z,
      regionIdx: -1,
    });
    insertSeed(idx, snapped[0], snapped[1]);
  }

  // 1e. Density-weighted Poisson dart-throwing across all European landmass zones
  const TARGET_LOCS = 1750;
  let attempts = 0;
  while (seeds.length < TARGET_LOCS && attempts < 180000) {
    attempts++;
    const lon = -24.5 + rng() * 69.5;
    const lat = 34.8 + rng() * 36.6;
    const z = findLandZone(lon, lat);
    if (!z || z === 'malta' || z === 'faroes') continue;
    if (!relief.isStrictLandPx(lon, lat)) continue;
    const jitter = 0.82 + rng() * 0.34;
    const scale = attempts > 80000 ? 0.86 : 0.96;
    const sp = targetSpacingKm(lon, lat) * scale * jitter;
    if (!hasClearance(lon, lat, sp, z)) continue;
    const idx = seeds.length;
    seeds.push({
      name: '',
      lon,
      lat,
      pinned: false,
      hardPinned: false,
      isCityState: false,
      isSovereignSingle: false,
      zone: z,
      regionIdx: -1,
    });
    insertSeed(idx, lon, lat);
  }

  // Assign authentic unique names to unnamed Poisson seeds (preferring unused gazetteer towns within 140 km)
  const GEO_QUALIFIERS = [
    'Hills', 'Vale', 'Uplands', 'Downs', 'Plains', 'Forest', 'Basin',
    'Fells', 'Moor', 'Meadows', 'Ridge', 'Highlands', 'Lowlands', 'Woods',
    'Heath', 'Weald', 'Heights', 'Wolds', 'Pastures', 'Glens', 'Fields', 'Bank',
  ];
  const unusedExtraGaz = ALL_GAZETTEER.filter((g) => !usedNorm.has(normKey(g.name)));
  const namedSeeds = seeds.filter((s) => s.name.length > 0);
  for (let i = 0; i < seeds.length; i++) {
    if (seeds[i].name) continue;
    let bestGazIdx = -1, bestGazD = 140;
    for (let gi = 0; gi < unusedExtraGaz.length; gi++) {
      if (usedNorm.has(normKey(unusedExtraGaz[gi].name))) continue;
      const d = haversineKm(seeds[i].lon, seeds[i].lat, unusedExtraGaz[gi].lon, unusedExtraGaz[gi].lat);
      if (d < bestGazD) { bestGazD = d; bestGazIdx = gi; }
    }
    if (bestGazIdx >= 0) {
      const nm = unusedExtraGaz[bestGazIdx].name;
      usedNames.add(nm);
      usedNorm.add(normKey(nm));
      seeds[i].name = nm;
      continue;
    }

    let nearest = namedSeeds[0], nd = Infinity;
    for (const ns of namedSeeds) {
      const d = (seeds[i].lon - ns.lon) ** 2 * 0.45 + (seeds[i].lat - ns.lat) ** 2;
      if (d < nd) { nd = d; nearest = ns; }
    }
    const base = nearest.name.split(' & ')[0];
    const elev = relief.sample(seeds[i].lon, seeds[i].lat);
    const startIdx = elev >= 122 ? 0 : elev >= 86 ? 2 : seeds[i].lat >= 57 ? 6 : 1;
    let candidate = `${base} ${GEO_QUALIFIERS[startIdx]}`;
    let step = 0;
    while (usedNames.has(candidate)) {
      step++;
      if (step < GEO_QUALIFIERS.length) {
        candidate = `${base} ${GEO_QUALIFIERS[(startIdx + step) % GEO_QUALIFIERS.length]}`;
      } else {
        const alt = namedSeeds[(i * 7 + step) % namedSeeds.length].name.split(' & ')[0];
        candidate = `${alt} ${GEO_QUALIFIERS[step % GEO_QUALIFIERS.length]}`;
        if (step > 80) candidate = `${base} Shire ${step}`;
      }
    }
    usedNames.add(candidate);
    usedNorm.add(normKey(candidate));
    seeds[i].name = candidate;
  }

  // ---- 2. Constrained Lloyd Relaxation (3 Passes) + Per-LandZone Voronoi Clipping ----
  // Eliminates spiky Voronoi polygons & thin geometric slivers while keeping sovereign city-states
  // compact and region capitals anchored to their authentic historic cities!
  const seedsByZone = new Map<LandZone, WorkSeed[]>();
  for (const s of seeds) {
    const l = seedsByZone.get(s.zone);
    if (l) l.push(s); else seedsByZone.set(s.zone, [s]);
  }

  const bounds: [number, number, number, number] = [-27 * COS_REF, 33, 50 * COS_REF, 73];
  const sovereignPts = seeds.filter((s) => s.isSovereignSingle);
  const LLOYD_ALPHAS = [0.58, 0.46, 0.34];
  const CAPITAL_ALPHAS = [0.20, 0.14, 0.08];

  for (const [zone, zSeeds] of seedsByZone) {
    const container = zoneContainers.get(zone);
    if (!container || zSeeds.length <= 2) continue;

    for (let iter = 0; iter < LLOYD_ALPHAS.length; iter++) {
      const pts = zSeeds.map((s) => [s.lon * COS_REF, s.lat] as [number, number]);
      const vor = Delaunay.from(pts).voronoi(bounds);
      const baseAlpha = LLOYD_ALPHAS[iter];
      const capAlpha = CAPITAL_ALPHAS[iter];

      for (let i = 0; i < zSeeds.length; i++) {
        const s = zSeeds[i];
        if (s.hardPinned || s.isSovereignSingle) continue;
        const cell = vor.cellPolygon(i);
        if (!cell) continue;
        const ring: Ring = ensureClosed(cell.map(([x, y]) => [x / COS_REF, y] as [number, number]));
        let rMinX = Infinity, rMaxX = -Infinity, rMinY = Infinity, rMaxY = -Infinity;
        for (const [x, y] of ring) {
          if (x < rMinX) rMinX = x; if (x > rMaxX) rMaxX = x;
          if (y < rMinY) rMinY = y; if (y > rMaxY) rMaxY = y;
        }
        const localPolys: Polygon[] = [];
        for (const pb of container.idx) {
          if (pb.maxX < rMinX || pb.minX > rMaxX || pb.maxY < rMinY || pb.minY > rMaxY) continue;
          localPolys.push(pb.poly);
        }
        if (!localPolys.length) continue;
        let clipped: MultiPolygon = [];
        try { clipped = polygonClipping.intersection(localPolys, [ring]); } catch { continue; }
        if (!clipped.length) continue;

        const [cx, cy] = multiPolygonCentroid(clipped);
        const alpha = s.regionIdx >= 0 ? capAlpha : baseAlpha;
        const nx = s.lon + (cx - s.lon) * alpha;
        const ny = s.lat + (cy - s.lat) * alpha;

        if (!pointInLand(nx, ny, container.idx) || !relief.isStrictLandPx(nx, ny)) continue;
        // Keep relaxed seeds clear of sovereign city-state cores
        let tooCloseSov = false;
        for (const sov of sovereignPts) {
          if (sov.zone !== zone) continue;
          if (haversineKm(nx, ny, sov.lon, sov.lat) < (sov.minClearanceKm ?? 16) * 0.88) {
            tooCloseSov = true;
            break;
          }
        }
        if (tooCloseSov) continue;
        s.lon = nx;
        s.lat = ny;
      }
    }
  }

  // Final Voronoi clip per LandZone + Universal Mainland Shard Reassignment Pass
  const features: any[] = [];
  const locations: LocationNode[] = [];
  const locZone: LandZone[] = [];
  const locRiver: Array<RiverName | null> = [];
  const locIsSovereignSingle: boolean[] = [];
  const locPinnedRegionIdx: number[] = [];

  for (const [zone, zSeeds] of seedsByZone) {
    const container = zoneContainers.get(zone);
    if (!container) continue;

    // Single-seed island zones (Malta, Faroes, Gotland) take their exact real Natural Earth geometry!
    if (zSeeds.length === 1) {
      const seed = zSeeds[0];
      const clipped = sanitizeMultiPolygon(container.mp, zone === 'malta' ? 0.0004 : 0.0010);
      if (!clipped.length) continue;
      emitLocation(seed, clipped);
      continue;
    }

    const pts = zSeeds.map((s) => [s.lon * COS_REF, s.lat] as [number, number]);
    const vor = Delaunay.from(pts).voronoi(bounds);
    const zoneClipped: Array<{ seed: WorkSeed; mp: MultiPolygon }> = [];
    for (let i = 0; i < zSeeds.length; i++) {
      const seed = zSeeds[i];
      const cell = vor.cellPolygon(i);
      if (!cell) continue;
      const ring: Ring = ensureClosed(cell.map(([x, y]) => [x / COS_REF, y] as [number, number]));
      let rMinX = Infinity, rMaxX = -Infinity, rMinY = Infinity, rMaxY = -Infinity;
      for (const [x, y] of ring) {
        if (x < rMinX) rMinX = x; if (x > rMaxX) rMaxX = x;
        if (y < rMinY) rMinY = y; if (y > rMaxY) rMaxY = y;
      }
      const localPolys: Polygon[] = [];
      for (const pb of container.idx) {
        if (pb.maxX < rMinX || pb.minX > rMaxX || pb.maxY < rMinY || pb.minY > rMaxY) continue;
        localPolys.push(pb.poly);
      }
      if (!localPolys.length) continue;
      let clipped: MultiPolygon = [];
      try { clipped = polygonClipping.intersection(localPolys, [ring]); } catch { continue; }
      clipped = sanitizeMultiPolygon(clipped, zone === 'malta' ? 0.0004 : 0.0012);
      if (!clipped.length) continue;
      if (clipped.length > 1) {
        clipped.sort((a, b) => ringAreaSqDeg(b[0]) - ringAreaSqDeg(a[0]));
      }
      zoneClipped.push({ seed, mp: clipped });
    }

    // Universal Mainland Shard Reassignment Pass (eliminates disconnected coastal/estuary/lake slivers!)
    if (zoneClipped.length > 1) {
      const quantKey = (x: number, y: number) => `${Math.round(x * 2000)},${Math.round(y * 2000)}`;
      const primaryVertMap = new Map<string, number[]>();
      for (let i = 0; i < zoneClipped.length; i++) {
        const primaryOuter = zoneClipped[i].mp[0][0];
        for (const [vx, vy] of primaryOuter) {
          const k = quantKey(vx, vy);
          const list = primaryVertMap.get(k);
          if (list) {
            if (!list.includes(i)) list.push(i);
          } else {
            primaryVertMap.set(k, [i]);
          }
        }
      }

      const pendingMerges: Array<{ targetIdx: number; poly: Polygon }> = [];
      for (let i = 0; i < zoneClipped.length; i++) {
        const mp = zoneClipped[i].mp;
        if (mp.length <= 1) continue;
        const kept: MultiPolygon = [mp[0]];
        for (let k = 1; k < mp.length; k++) {
          const shard = mp[k];
          const hits = new Map<number, number>();
          for (const [vx, vy] of shard[0]) {
            const list = primaryVertMap.get(quantKey(vx, vy));
            if (!list) continue;
            for (const j of list) {
              if (j === i || zoneClipped[j].seed.isSovereignSingle) continue;
              hits.set(j, (hits.get(j) ?? 0) + 1);
            }
          }
          if (hits.size > 0) {
            let bestTarget = -1;
            let bestHits = 0;
            for (const [j, hCount] of hits) {
              if (hCount > bestHits) {
                bestHits = hCount;
                bestTarget = j;
              }
            }
            if (bestTarget >= 0) {
              pendingMerges.push({ targetIdx: bestTarget, poly: shard });
              continue;
            }
          }
          kept.push(shard);
        }
        zoneClipped[i].mp = kept;
      }

      for (const { targetIdx, poly } of pendingMerges) {
        try {
          const merged = polygonClipping.union(zoneClipped[targetIdx].mp, [poly]);
          const clean = sanitizeMultiPolygon(merged, 0.0010);
          if (clean.length > 0) {
            clean.sort((a, b) => ringAreaSqDeg(b[0]) - ringAreaSqDeg(a[0]));
            zoneClipped[targetIdx].mp = clean;
          }
        } catch {
          zoneClipped[targetIdx].mp.push(poly);
        }
      }
    }

    for (const item of zoneClipped) {
      emitLocation(item.seed, item.mp);
    }
  }

  function emitLocation(seed: WorkSeed, clipped: MultiPolygon) {
    const id = locations.length;
    let [cx, cy] = multiPolygonCentroid(clipped);
    let bestRing = clipped[0][0];
    let bestArea = ringAreaSqDeg(bestRing);
    for (const poly of clipped) {
      const a = ringAreaSqDeg(poly[0]);
      if (a > bestArea) { bestArea = a; bestRing = poly[0]; }
    }
    if (!pointInRing(cx, cy, bestRing) || !relief.isStrictLandPx(cx, cy)) {
      if (pointInRing(seed.lon, seed.lat, bestRing) && relief.isStrictLandPx(seed.lon, seed.lat)) {
        cx = seed.lon; cy = seed.lat;
      } else {
        let avgX = 0, avgY = 0;
        for (const [rx, ry] of bestRing) { avgX += rx; avgY += ry; }
        avgX /= bestRing.length; avgY /= bestRing.length;
        if (pointInRing(avgX, avgY, bestRing) && relief.isStrictLandPx(avgX, avgY)) {
          cx = avgX; cy = avgY;
        } else {
          for (const [rx, ry] of bestRing) {
            const tx = 0.5 * (avgX + rx), ty = 0.5 * (avgY + ry);
            if (pointInRing(tx, ty, bestRing) && relief.isStrictLandPx(tx, ty)) {
              cx = tx; cy = ty; break;
            }
          }
        }
      }
    }
    const areaKm2 = Math.max(50, Math.round(multiPolygonAreaKm2(clipped)));
    const elev = relief.sample(cx, cy);
    const terrain = seed.terrain ?? classifyTerrainFromRelief(seed.name, cx, cy, elev);
    const riverId = seed.riverId !== undefined ? seed.riverId : detectRiver(cx, cy);
    const rgoGoodId = pickRgoGoodId(cx, cy, terrain, rng);

    features.push({
      type: 'Feature',
      id,
      properties: { id, name: seed.name },
      geometry: clipped.length === 1
        ? { type: 'Polygon', coordinates: clipped[0] }
        : { type: 'MultiPolygon', coordinates: clipped },
    });
    const [ux, uy, uz] = lonLatToUnit3D(cx, cy);
    locations.push({
      id, name: seed.name, stateId: 0,
      lon: Number(cx.toFixed(3)), lat: Number(cy.toFixed(3)),
      centroid3d: [Number(ux.toFixed(6)), Number(uy.toFixed(6)), Number(uz.toFixed(6))],
      areaKm2, terrain,
      coastal: (seed.harborQuality ?? 0) > 0,
      harborQuality: seed.harborQuality ?? 0,
      rgoGoodId, isCityState: seed.isCityState,
    });
    locZone.push(seed.zone);
    locRiver.push(riverId);
    locIsSovereignSingle.push(seed.isSovereignSingle);
    locPinnedRegionIdx.push(seed.regionIdx);
  }

  // ---- 3. Global Watertight TopoJSON (1e5 precision!) + Organic Cartographic Border Smoothing ----
  const fc = { type: 'FeatureCollection', features };
  const rawTopo = toTopology({ locations: fc }, 1e5) as any;

  const arcLocRefs: number[][] = Array.from({ length: rawTopo.arcs.length }, () => []);
  const collectRefs = (locIdx: number, ring: number[]) => {
    for (const r of ring) {
      const idx = r < 0 ? ~r : r;
      if (!arcLocRefs[idx].includes(locIdx)) arcLocRefs[idx].push(locIdx);
    }
  };
  for (let i = 0; i < rawTopo.objects.locations.geometries.length; i++) {
    const g = rawTopo.objects.locations.geometries[i];
    if (g.type === 'Polygon') for (const ring of g.arcs) collectRefs(i, ring);
    else if (g.type === 'MultiPolygon') for (const p of g.arcs) for (const ring of p) collectRefs(i, ring);
  }
  const [rawSx, rawSy] = rawTopo.transform.scale;
  const [rawTx, rawTy] = rawTopo.transform.translate;
  const arcIsOceanCoast = new Uint8Array(rawTopo.arcs.length);
  for (let ai = 0; ai < rawTopo.arcs.length; ai++) {
    if (arcLocRefs[ai].length !== 1) continue;
    const rawArc = rawTopo.arcs[ai];
    let qx = 0, qy = 0;
    const step = Math.max(1, Math.floor(rawArc.length / 6));
    for (let k = 0; k < rawArc.length; k++) {
      qx += rawArc[k][0]; qy += rawArc[k][1];
      if (k % step === 0 || k === rawArc.length - 1) {
        const lon = qx * rawSx + rawTx;
        const lat = qy * rawSy + rawTy;
        if (relief.touchesOcean(lon, lat)) {
          arcIsOceanCoast[ai] = 1;
          break;
        }
      }
    }
  }

  // Smooth interior arcs with river-alignment + organic noise warp + 2-pass Chaikin (100% watertight!)
  smoothOrganicCartographicArcs(rawTopo, arcIsOceanCoast);
  for (let i = 0; i < locations.length; i++) {
    if (locations[i].harborQuality > 0) continue;
    const g = rawTopo.objects.locations.geometries[i];
    const checkRing = (ring: number[]) => ring.some((r) => arcIsOceanCoast[r < 0 ? ~r : r] === 1);
    const touchesSea =
      (g.type === 'Polygon' && g.arcs.some(checkRing)) ||
      (g.type === 'MultiPolygon' && g.arcs.some((p: number[][]) => p.some(checkRing)));
    if (touchesSea) {
      locations[i].coastal = true;
      locations[i].harborQuality = Number((0.46 + rng() * 0.34).toFixed(2));
    }
  }

  const preTopo = presimplify(rawTopo);
  // Light simplify preserving real 50m coastlines, fjords & smooth 3-pass Chaikin alpine lake curves
  // while removing redundant micro-collinear interior vertices so public/maps/ stays comfortably <= 11 MB!
  const simTopo = simplify(preTopo, 0.000010) as any;

  const simpArcLocRefs: number[][] = Array.from({ length: simTopo.arcs.length }, () => []);
  for (let i = 0; i < simTopo.objects.locations.geometries.length; i++) {
    const g = simTopo.objects.locations.geometries[i];
    const addR = (ring: number[]) => {
      for (const r of ring) {
        const idx = r < 0 ? ~r : r;
        if (!simpArcLocRefs[idx].includes(i)) simpArcLocRefs[idx].push(i);
      }
    };
    if (g.type === 'Polygon') for (const ring of g.arcs) addR(ring);
    else if (g.type === 'MultiPolygon') for (const p of g.arcs) for (const ring of p) addR(ring);
  }

  const locNeighbors: number[][] = topojson.neighbors(simTopo.objects.locations.geometries);

  // ---- 4. Group Locations into Authentic Historical European States (HISTORICAL_REGIONS) ----
  // Barrier-aware multi-anchor assignment + strict land contiguity enforcement (ZERO split states!).
  function buildStateResources(members: LocationNode[]): StateResourceCaps {
    let g = 0, w = 0, c = 0, ir = 0, f = 0, o = 0;
    for (const m of members) {
      if (m.rgoGoodId === 0) g += 2.2;
      else if (m.rgoGoodId === 1) w += 2.2;
      else if (m.rgoGoodId === 2) c += 2.6;
      else if (m.rgoGoodId === 3) ir += 2.6;
      else if (m.rgoGoodId === 4) f += 2.2;
      else if (m.rgoGoodId === 5) o += 2.6;
    }
    return {
      grainCap: Math.min(12, Math.max(3, Math.round(g + members.length * 0.6))),
      woodCap: Math.min(12, Math.max(2, Math.round(w + members.length * 0.5))),
      coalCap: Math.min(12, Math.round(c)),
      ironCap: Math.min(12, Math.round(ir + (members.length >= 4 ? 1 : 0))),
      fiberCap: Math.min(12, Math.max(2, Math.round(f + members.length * 0.4))),
      oilCap: Math.min(12, Math.round(o)),
    };
  }

  // Precompute all anchor lists per HistoricalRegionDef
  const regionAnchors: Array<Array<readonly [number, number]>> = HISTORICAL_REGIONS.map((r) => [
    [r.lon, r.lat] as const,
    ...(r.anchors ?? []),
  ]);
  const regionsByZone = new Map<LandZone, number[]>();
  for (let ri = 0; ri < HISTORICAL_REGIONS.length; ri++) {
    const z = HISTORICAL_REGIONS[ri].zone;
    const l = regionsByZone.get(z);
    if (l) l.push(ri); else regionsByZone.set(z, [ri]);
  }

  // Assign each location i -> region index (0..HISTORICAL_REGIONS.length-1)
  const locRegion = new Int32Array(locations.length).fill(-1);
  const regionCapitalLoc = new Int32Array(HISTORICAL_REGIONS.length).fill(-1);

  // 4a. Bind pinned sovereign city-states & historical region capitals first
  for (let i = 0; i < locations.length; i++) {
    const ri = locPinnedRegionIdx[i];
    if (ri >= 0) {
      locRegion[i] = ri;
      regionCapitalLoc[ri] = i;
    }
  }

  // 4b. Assign every remaining location to its best historical region in the same LandZone
  const scoreLocationForRegion = (lon: number, lat: number, ri: number): number => {
    const reg = HISTORICAL_REGIONS[ri];
    const anchors = regionAnchors[ri];
    let bestAnchor = anchors[0];
    let bestD = Infinity;
    for (const a of anchors) {
      const d = haversineKm(lon, lat, a[0], a[1]);
      if (d < bestD) { bestD = d; bestAnchor = a; }
    }
    let score = bestD / (reg.radiusScale ?? 1.0);

    // Natural geographic barrier penalty (Pyrenees, Alps, Carpathians, Scandes, Upper Rhine, Lower Danube, etc.)
    for (const wall of NATURAL_BARRIER_WALLS) {
      if (segmentCrossesPolyline(lon, lat, bestAnchor[0], bestAnchor[1], wall.coords)) {
        score += wall.penaltyKm;
      }
    }

    // Open-water bay/gulf crossing penalty (prevents leaping across Adriatic/Bothnia/Biscay/Azov!)
    if (bestD > 35) {
      let wetSamples = 0;
      for (const t of [0.28, 0.50, 0.72]) {
        const mx = lon + (bestAnchor[0] - lon) * t;
        const my = lat + (bestAnchor[1] - lat) * t;
        if (!relief.isLandPx(mx, my) && !pointInLand(mx, my, CARVED_INLAND_LAKES_IDX)) {
          wetSamples++;
        }
      }
      if (wetSamples > 0) score += 170 * wetSamples;
    }
    return score;
  };

  for (let i = 0; i < locations.length; i++) {
    if (locRegion[i] >= 0) continue;
    const z = locZone[i];
    const candidates = (regionsByZone.get(z) ?? []).filter((ri) => !HISTORICAL_REGIONS[ri].isSovereignCityState);
    if (!candidates.length) {
      // Fallback for single-region island zones (e.g. Malta)
      const allZ = regionsByZone.get(z) ?? [0];
      locRegion[i] = allZ[0];
      continue;
    }
    let bestRi = candidates[0];
    let bestScore = Infinity;
    for (const ri of candidates) {
      const sc = scoreLocationForRegion(locations[i].lon, locations[i].lat, ri);
      if (sc < bestScore) { bestScore = sc; bestRi = ri; }
    }
    locRegion[i] = bestRi;
  }

  // Ensure every single HistoricalRegionDef has >= 1 location (if any capital was clipped out, claim nearest non-pinned loc)
  for (let ri = 0; ri < HISTORICAL_REGIONS.length; ri++) {
    let hasLoc = false;
    for (let i = 0; i < locations.length; i++) {
      if (locRegion[i] === ri) { hasLoc = true; break; }
    }
    if (hasLoc) continue;
    const reg = HISTORICAL_REGIONS[ri];
    let bestI = -1, bestD = Infinity;
    for (let i = 0; i < locations.length; i++) {
      if (locZone[i] !== reg.zone || locIsSovereignSingle[i] || locPinnedRegionIdx[i] >= 0) continue;
      const d = haversineKm(reg.lon, reg.lat, locations[i].lon, locations[i].lat);
      if (d < bestD) { bestD = d; bestI = i; }
    }
    if (bestI >= 0) {
      locRegion[bestI] = ri;
      regionCapitalLoc[ri] = bestI;
    }
  }

  // 4c. STRICT LAND CONTIGUITY ENFORCEMENT PASS (ZERO split two-piece states!)
  // For every territorial region, keep its primary land-connected component (containing its capital
  // or largest area) and reassign any detached mainland enclave to its best touching neighbor region!
  let contiguityReassigned = 0;
  for (let pass = 0; pass < 12; pass++) {
    let movedThisPass = 0;
    const membersByReg: number[][] = Array.from({ length: HISTORICAL_REGIONS.length }, () => []);
    for (let i = 0; i < locations.length; i++) {
      if (locRegion[i] >= 0) membersByReg[locRegion[i]].push(i);
    }

    for (let ri = 0; ri < HISTORICAL_REGIONS.length; ri++) {
      if (HISTORICAL_REGIONS[ri].isSovereignCityState) continue;
      const mems = membersByReg[ri];
      if (mems.length <= 1) continue;
      const memSet = new Set(mems);
      const seen = new Set<number>();
      const comps: number[][] = [];
      for (const start of mems) {
        if (seen.has(start)) continue;
        const comp: number[] = [];
        const q = [start];
        seen.add(start);
        while (q.length) {
          const cur = q.shift()!;
          comp.push(cur);
          for (const nb of locNeighbors[cur]) {
            if (memSet.has(nb) && !seen.has(nb)) {
              seen.add(nb);
              q.push(nb);
            }
          }
        }
        comps.push(comp);
      }
      if (comps.length <= 1) continue;

      // Choose primary component: prefer the one containing regionCapitalLoc[ri], else largest area
      const capLoc = regionCapitalLoc[ri];
      comps.sort((a, b) => {
        const aHasCap = capLoc >= 0 && a.includes(capLoc) ? 1 : 0;
        const bHasCap = capLoc >= 0 && b.includes(capLoc) ? 1 : 0;
        if (aHasCap !== bHasCap) return bHasCap - aHasCap;
        const aArea = a.reduce((s, li) => s + locations[li].areaKm2, 0);
        const bArea = b.reduce((s, li) => s + locations[li].areaKm2, 0);
        return bArea - aArea;
      });

      const curReg = HISTORICAL_REGIONS[ri];
      for (let ci = 1; ci < comps.length; ci++) {
        for (const li of comps[ci]) {
          // Find adjacent non-sovereign neighbor region in locNeighbors[li]
          const adjCounts = new Map<number, number>();
          for (const nb of locNeighbors[li]) {
            const nri = locRegion[nb];
            if (nri < 0 || nri === ri || HISTORICAL_REGIONS[nri].isSovereignCityState) continue;
            adjCounts.set(nri, (adjCounts.get(nri) ?? 0) + 1);
          }
          if (adjCounts.size === 0) continue; // genuine standalone offshore island -> stays with coastal state
          let bestTarget = -1;
          let bestRank = -Infinity;
          for (const [nri, count] of adjCounts) {
            const nr = HISTORICAL_REGIONS[nri];
            const sameBoth = nr.owner1667 === curReg.owner1667 && nr.owner1836 === curReg.owner1836 ? 1000 : 0;
            const same1667 = nr.owner1667 === curReg.owner1667 ? 300 : 0;
            const dPenalty = haversineKm(locations[li].lon, locations[li].lat, nr.lon, nr.lat) * 0.5;
            const rank = sameBoth + same1667 + count * 40 - dPenalty;
            if (rank > bestRank) { bestRank = rank; bestTarget = nri; }
          }
          if (bestTarget >= 0) {
            locRegion[li] = bestTarget;
            movedThisPass++;
            contiguityReassigned++;
          }
        }
      }
    }
    if (movedThisPass === 0) break;
  }

  // 4d. Emit final StateNodes in HISTORICAL_REGIONS order (Venice = state 0!)
  const assignedState = new Int32Array(locations.length).fill(-1);
  const states: StateNode[] = [];
  const membersByFinalReg: number[][] = Array.from({ length: HISTORICAL_REGIONS.length }, () => []);
  for (let i = 0; i < locations.length; i++) {
    if (locRegion[i] >= 0) membersByFinalReg[locRegion[i]].push(i);
  }

  for (let ri = 0; ri < HISTORICAL_REGIONS.length; ri++) {
    const group = membersByFinalReg[ri];
    if (!group.length) continue;
    const reg: HistoricalRegionDef = HISTORICAL_REGIONS[ri];
    const sid = states.length;
    for (const li of group) {
      assignedState[li] = sid;
      locations[li].stateId = sid;
    }

    const members = group.map((li) => locations[li]);
    const totalArea = members.reduce((s, m) => s + m.areaKm2, 0);
    let wLon = members.reduce((s, m) => s + m.lon * m.areaKm2, 0) / totalArea;
    let wLat = members.reduce((s, m) => s + m.lat * m.areaKm2, 0) / totalArea;
    const capLocId = regionCapitalLoc[ri];
    const capLoc = capLocId >= 0 && assignedState[capLocId] === sid ? locations[capLocId] : null;

    // Guarantee every state hub sits strictly on dry ETM1 land (never in bays, fjords, or carved lakes!)
    const isCoastal = members.some((m) => m.coastal);
    if (!relief.isStrictLandPx(wLon, wLat) || (!isCoastal && relief.sample(wLon, wLat) <= RELIEF_SEA_LEVEL)) {
      if (capLoc && relief.isStrictLandPx(capLoc.lon, capLoc.lat)) {
        wLon = capLoc.lon;
        wLat = capLoc.lat;
      } else {
        const dryMember =
          members.find((m) => relief.isStrictLandPx(m.lon, m.lat)) ??
          members.reduce((a, b) => (b.areaKm2 > a.areaKm2 ? b : a), members[0]);
        wLon = dryMember.lon;
        wLat = dryMember.lat;
      }
    }

    const [ux, uy, uz] = lonLatToUnit3D(wLon, wLat);
    const tCounts = new Map<TerrainKind, number>();
    for (const m of members) tCounts.set(m.terrain, (tCounts.get(m.terrain) ?? 0) + 1);
    const domTerrain = [...tCounts.entries()].sort((a, b) => b[1] - a[1])[0][0];
    let riverId: RiverName | null = null;
    for (const li of group) if (locRiver[li]) { riverId = locRiver[li]; break; }

    states.push({
      id: sid,
      name: reg.name,
      lon: Number(wLon.toFixed(3)),
      lat: Number(wLat.toFixed(3)),
      centroid3d: [Number(ux.toFixed(6)), Number(uy.toFixed(6)), Number(uz.toFixed(6))],
      areaKm2: Math.round(totalArea),
      terrain: domTerrain,
      coastal: isCoastal,
      harborQuality: Number(members.reduce((mx, m) => Math.max(mx, m.harborQuality), 0).toFixed(2)),
      riverId,
      resources: buildStateResources(members),
      initialCountryId: reg.owner1667,
      isCityState: Boolean(reg.isSovereignCityState || reg.isHubCity),
      locationIds: group,
    });
  }
  console.log(`Historical regions assembled: ${states.length}/${HISTORICAL_REGIONS.length} states, ${locations.length} locs, contiguityReassigned=${contiguityReassigned}`);

  // ---- 5. Build State Adjacency Graph & Bridge Islands ----
  const edgeMap = new Map<string, GraphEdge>();
  const addEdge = (a: number, b: number, kind: EdgeKind, label?: string) => {
    if (a === b) return;
    const u = Math.min(a, b), v = Math.max(a, b);
    const key = `${u}:${v}`;
    const dist = Math.max(16, Math.round(haversineKm(states[u].lon, states[u].lat, states[v].lon, states[v].lat)));
    let mult = 0.5 * (terrainMultiplier(states[u].terrain) + terrainMultiplier(states[v].terrain));
    if (kind === 'river') mult *= 0.72;
    else if (kind === 'sea') mult = 0.58;
    else if (kind === 'strait') mult = 0.50;
    const prev = edgeMap.get(key);
    if (!prev || mult < prev.terrainMultiplier) {
      edgeMap.set(key, { from: u, to: v, distanceKm: dist, terrainMultiplier: Number(mult.toFixed(3)), kind, ...(label ? { label } : {}) });
    }
  };
  for (let i = 0; i < locNeighbors.length; i++) {
    const sa = assignedState[i];
    for (const j of locNeighbors[i]) {
      const sb = assignedState[j];
      if (sa === sb) continue;
      const ri = states[sa].riverId, rj = states[sb].riverId;
      if (ri && ri === rj) addEdge(sa, sb, 'river', ri);
      else addEdge(sa, sb, 'land');
    }
  }
  const findNearestState = (lon: number, lat: number, onlyCoastal = true): number => {
    let best = -1, bestD = Infinity;
    for (const s of states) {
      if (onlyCoastal && !s.coastal) continue;
      const d = haversineKm(lon, lat, s.lon, s.lat);
      if (d < bestD) { bestD = d; best = s.id; }
    }
    return best;
  };
  const seaLinks: Array<{ a: [number, number]; b: [number, number]; kind: 'sea' | 'strait'; label: string }> = [
    { a: [12.33, 45.44], b: [13.78, 45.65], kind: 'sea', label: 'Adriatic' },
    { a: [12.33, 45.44], b: [12.20, 44.42], kind: 'sea', label: 'Adriatic' },
    { a: [12.33, 45.44], b: [15.23, 44.12], kind: 'sea', label: 'Adriatic' },
    { a: [16.44, 43.51], b: [18.10, 42.65], kind: 'sea', label: 'Adriatic' },
    { a: [18.10, 42.65], b: [18.77, 42.42], kind: 'sea', label: 'Adriatic' },
    { a: [18.10, 42.65], b: [16.87, 41.12], kind: 'sea', label: 'Adriatic' },
    { a: [18.17, 40.35], b: [19.45, 41.32], kind: 'strait', label: 'Otranto' },
    { a: [8.95, 44.41], b: [5.37, 43.30], kind: 'sea', label: 'Ligurian Sea' },
    { a: [8.95, 44.41], b: [8.74, 41.92], kind: 'sea', label: 'Ligurian Sea' },
    { a: [8.95, 44.41], b: [10.31, 43.55], kind: 'sea', label: 'Tyrrhenian' },
    { a: [8.74, 41.92], b: [8.56, 40.73], kind: 'strait', label: 'Bonifacio' },
    { a: [14.27, 40.85], b: [13.36, 38.12], kind: 'sea', label: 'Tyrrhenian' },
    { a: [15.55, 38.19], b: [15.65, 38.11], kind: 'strait', label: 'Messina' },
    { a: [14.44, 35.89], b: [15.29, 37.08], kind: 'sea', label: 'Malta Channel' },
    { a: [9.12, 39.22], b: [2.65, 39.57], kind: 'sea', label: 'Western Med' },
    { a: [2.65, 39.57], b: [2.17, 41.39], kind: 'sea', label: 'Western Med' },
    { a: [5.37, 43.30], b: [2.17, 41.39], kind: 'sea', label: 'Western Med' },
    { a: [-5.35, 36.14], b: [-7.93, 37.02], kind: 'strait', label: 'Gibraltar' },
    { a: [-8.40, 43.36], b: [-4.49, 48.39], kind: 'sea', label: 'Biscay' },
    { a: [-4.49, 48.39], b: [-4.14, 50.38], kind: 'sea', label: 'English Channel' },
    { a: [1.86, 50.95], b: [1.31, 51.13], kind: 'strait', label: 'Dover' },
    { a: [-4.14, 50.38], b: [-7.11, 52.26], kind: 'sea', label: 'Celtic Sea' },
    { a: [-2.99, 53.41], b: [-6.26, 53.35], kind: 'sea', label: 'Irish Sea' },
    { a: [-4.25, 55.86], b: [-5.93, 54.60], kind: 'strait', label: 'North Channel' },
    { a: [-0.13, 51.51], b: [4.48, 51.92], kind: 'sea', label: 'North Sea' },
    { a: [4.90, 52.37], b: [9.99, 53.55], kind: 'sea', label: 'North Sea' },
    { a: [9.92, 57.05], b: [10.75, 59.91], kind: 'strait', label: 'Skagerrak' },
    { a: [12.57, 55.68], b: [13.00, 55.60], kind: 'strait', label: 'Danish Sound' },
    { a: [10.69, 53.87], b: [12.57, 55.68], kind: 'sea', label: 'Baltic' },
    { a: [18.65, 54.35], b: [18.29, 57.64], kind: 'sea', label: 'Baltic' },
    { a: [18.06, 59.33], b: [22.27, 60.45], kind: 'sea', label: 'Baltic' },
    { a: [24.94, 60.17], b: [24.75, 59.44], kind: 'sea', label: 'Gulf of Finland' },
    { a: [23.73, 37.98], b: [25.15, 35.34], kind: 'sea', label: 'Aegean' },
    { a: [25.15, 35.34], b: [33.36, 35.15], kind: 'sea', label: 'Eastern Med' },
    { a: [28.88, 41.08], b: [27.91, 43.21], kind: 'strait', label: 'Bosporus' },
    { a: [28.88, 41.08], b: [34.10, 45.05], kind: 'sea', label: 'Black Sea' },
    { a: [34.10, 45.05], b: [39.70, 47.23], kind: 'strait', label: 'Kerch' },
  ];
  for (const l of seaLinks) {
    const a = findNearestState(l.a[0], l.a[1], true);
    const b = findNearestState(l.b[0], l.b[1], true);
    if (a >= 0 && b >= 0 && a !== b) addEdge(a, b, l.kind, l.label);
  }
  const buildStateAdj = () => {
    const adj: number[][] = Array.from({ length: states.length }, () => []);
    for (const e of edgeMap.values()) { adj[e.from].push(e.to); adj[e.to].push(e.from); }
    return adj;
  };
  let sAdj = buildStateAdj();
  const getComps = () => {
    const seen = new Set<number>();
    const comps: number[][] = [];
    for (let i = 0; i < states.length; i++) {
      if (seen.has(i)) continue;
      const c: number[] = [], q = [i]; seen.add(i);
      while (q.length) {
        const cur = q.shift()!; c.push(cur);
        for (const nxt of sAdj[cur]) if (!seen.has(nxt)) { seen.add(nxt); q.push(nxt); }
      }
      comps.push(c);
    }
    return comps.sort((a, b) => b.length - a.length);
  };
  let comps = getComps();
  while (comps.length > 1) {
    const main = new Set(comps[0]), other = comps[1];
    let bestU = -1, bestV = -1, bestD = Infinity;
    for (const u of other) for (const v of main) {
      const d = haversineKm(states[u].lon, states[u].lat, states[v].lon, states[v].lat);
      if (d < bestD) { bestD = d; bestU = u; bestV = v; }
    }
    addEdge(bestU, bestV, bestD < 100 ? 'strait' : 'sea', 'Sea Lane');
    sAdj = buildStateAdj(); comps = getComps();
  }

  // ---- 6. Pre-Bake EGM3 Binary WebGL2 Sphere Mesh ----
  const locFc = topojson.feature(simTopo, simTopo.objects.locations) as any;
  const vertices: number[] = [], lonLat: number[] = [], vertexLocId: number[] = [], vertexStateId: number[] = [], triIndices: number[] = [];

  for (let i = 0; i < locFc.features.length; i++) {
    const feat = locFc.features[i];
    const sid = assignedState[i];
    const mp = geoToMultiPolygon(feat.geometry);
    for (const poly of mp) {
      if (!poly.length) continue;
      const flat: number[] = [], holes: number[] = [];
      const outer = ensureClosed(poly[0]); outer.pop();
      if (outer.length < 3) continue;
      for (const [x, y] of outer) flat.push(x, y);
      for (let h = 1; h < poly.length; h++) {
        const hole = ensureClosed(poly[h]); hole.pop();
        if (hole.length < 3) continue;
        holes.push(flat.length / 2);
        for (const [x, y] of hole) flat.push(x, y);
      }
      const indices = earcut(flat, holes, 2);
      const base = vertices.length / 3;
      for (let k = 0; k < flat.length; k += 2) {
        const lon = flat[k], lat = flat[k + 1];
        const v = lonLatToUnit3D(lon, lat);
        vertices.push(v[0], v[1], v[2]);
        lonLat.push(lon * DEG2RAD, lat * DEG2RAD);
        vertexLocId.push(i);
        vertexStateId.push(sid);
      }
      for (const idx of indices) triIndices.push(base + idx);
    }
  }

  const locBorders: number[] = [], stateBorders: number[] = [], stateBorderPairs: number[] = [], coastBorders: number[] = [];
  const hasTransform = Boolean(simTopo.transform);
  const [sx, sy] = hasTransform ? simTopo.transform.scale : [1, 1];
  const [tx, ty] = hasTransform ? simTopo.transform.translate : [0, 0];

  // Rasterize triangulated state polygons into a 2048×2048 lookup grid so misaligned
  // non-shared country polygon boundaries (`refs.length === 1`) are accurately detected
  // as inland state/country borders instead of falsely dumped into `coastBorders`.
  const SG_W = 2048, SG_H = 2048;
  const SG_MIN_LON = -25.0, SG_MAX_LON = 48.0, SG_MIN_LAT = 34.0, SG_MAX_LAT = 72.0;
  const stateGrid = new Int16Array(SG_W * SG_H);
  stateGrid.fill(-1);
  const sgLonScale = SG_W / (SG_MAX_LON - SG_MIN_LON);
  const sgLatScale = SG_H / (SG_MAX_LAT - SG_MIN_LAT);
  const RAD2DEG_LOC = 180 / Math.PI;
  for (let i = 0; i < triIndices.length; i += 3) {
    const i0 = triIndices[i], i1 = triIndices[i + 1], i2 = triIndices[i + 2];
    const sid = vertexStateId[i0];
    const x0 = (lonLat[i0 * 2] * RAD2DEG_LOC - SG_MIN_LON) * sgLonScale;
    const y0 = (SG_MAX_LAT - lonLat[i0 * 2 + 1] * RAD2DEG_LOC) * sgLatScale;
    const x1 = (lonLat[i1 * 2] * RAD2DEG_LOC - SG_MIN_LON) * sgLonScale;
    const y1 = (SG_MAX_LAT - lonLat[i1 * 2 + 1] * RAD2DEG_LOC) * sgLatScale;
    const x2 = (lonLat[i2 * 2] * RAD2DEG_LOC - SG_MIN_LON) * sgLonScale;
    const y2 = (SG_MAX_LAT - lonLat[i2 * 2 + 1] * RAD2DEG_LOC) * sgLatScale;
    const area = (x1 - x0) * (y2 - y0) - (y1 - y0) * (x2 - x0);
    if (Math.abs(area) < 1e-6) continue;
    const sign = area > 0 ? 1 : -1;
    let minX = Math.floor(Math.min(x0, x1, x2));
    let maxX = Math.ceil(Math.max(x0, x1, x2));
    let minY = Math.floor(Math.min(y0, y1, y2));
    let maxY = Math.ceil(Math.max(y0, y1, y2));
    if (maxX < 0 || minX >= SG_W || maxY < 0 || minY >= SG_H) continue;
    if (minX < 0) minX = 0;
    if (maxX >= SG_W) maxX = SG_W - 1;
    if (minY < 0) minY = 0;
    if (maxY >= SG_H) maxY = SG_H - 1;
    const e01x = (x1 - x0) * sign, e01y = (y1 - y0) * sign;
    const e12x = (x2 - x1) * sign, e12y = (y2 - y1) * sign;
    const e20x = (x0 - x2) * sign, e20y = (y0 - y2) * sign;
    for (let py = minY; py <= maxY; py++) {
      const syPx = py + 0.5;
      const row = py * SG_W;
      const dy0 = syPx - y0, dy1 = syPx - y1, dy2 = syPx - y2;
      for (let px = minX; px <= maxX; px++) {
        const sxPx = px + 0.5;
        if (e01x * dy0 - e01y * (sxPx - x0) < -1e-4) continue;
        if (e12x * dy1 - e12y * (sxPx - x1) < -1e-4) continue;
        if (e20x * dy2 - e20y * (sxPx - x2) < -1e-4) continue;
        stateGrid[row + px] = sid;
      }
    }
  }

  const lookupStateAt = (lon: number, lat: number): number => {
    if (lon < SG_MIN_LON || lon > SG_MAX_LON || lat < SG_MIN_LAT || lat > SG_MAX_LAT) return -1;
    const px = Math.min(SG_W - 1, Math.max(0, Math.floor((lon - SG_MIN_LON) * sgLonScale)));
    const py = Math.min(SG_H - 1, Math.max(0, Math.floor((SG_MAX_LAT - lat) * sgLatScale)));
    return stateGrid[py * SG_W + px];
  };

  const isTrueOpenSea = (lon1: number, lat1: number, lon2: number, lat2: number): boolean => {
    const midLon = 0.5 * (lon1 + lon2);
    const midLat = 0.5 * (lat1 + lat2);
    if (relief.isLandPx(lon1, lat1) || relief.isLandPx(lon2, lat2) || relief.isLandPx(midLon, midLat)) {
      return false;
    }
    return (
      !relief.isLandPx(midLon + 0.08, midLat) &&
      !relief.isLandPx(midLon - 0.08, midLat) &&
      !relief.isLandPx(midLon, midLat + 0.08) &&
      !relief.isLandPx(midLon, midLat - 0.08)
    );
  };

  // Reciprocal deduplication: tracks cells emitted by owner `srcState` for `(lo, hi)`
  // so `sA` never drops its own consecutive short segments, while `sB`'s twin boundary
  // skips already-covered cells along the exact same frontier.
  const promotedBySide = new Set<string>();
  const DEDUP_CELL = 0.032;
  const hasOppositeEmitted = (lo: number, hi: number, oppState: number, qx: number, qy: number): boolean => {
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        if (promotedBySide.has(`${lo}:${hi}:${oppState}:${qx + dx}:${qy + dy}`)) return true;
      }
    }
    return false;
  };

  let droppedWaterSegs = 0;
  let promotedInlandSegs = 0;
  let dedupedInlandSegs = 0;
  const probeDists = [0.035, 0.08, 0.14];

  for (let ai = 0; ai < simTopo.arcs.length; ai++) {
    const refs = simpArcLocRefs[ai];
    if (!refs.length) continue;
    const rawArc = simTopo.arcs[ai];
    if (rawArc.length < 2) continue;
    let qx = 0, qy = 0;
    let prev: [number, number, number] | null = null;
    let prevLL: [number, number] | null = null;
    for (const [dx, dy] of rawArc) {
      const lon = hasTransform ? ((qx += dx) * sx + tx) : dx;
      const lat = hasTransform ? ((qy += dy) * sy + ty) : dy;
      const cur = lonLatToUnit3D(lon, lat);
      if (prev && prevLL) {
        const midLon = 0.5 * (prevLL[0] + lon);
        const midLat = 0.5 * (prevLL[1] + lat);
        if (refs.length === 1) {
          const sA = assignedState[refs[0]];
          const cosLat = Math.max(0.25, Math.cos(midLat * DEG2RAD));
          const segDx = (lon - prevLL[0]) * cosLat;
          const segDy = lat - prevLL[1];
          const segLen = Math.hypot(segDx, segDy) || 1;
          const nxLon = (-segDy / segLen) / cosLat;
          const nyLat = segDx / segLen;

          let sB = -1;
          for (const d of probeDists) {
            for (const sign of [1, -1]) {
              const pLon = midLon + sign * nxLon * d;
              const pLat = midLat + sign * nyLat * d;
              const hit = lookupStateAt(pLon, pLat);
              if (hit >= 0 && hit !== sA) {
                // Guard narrow sea straits & carved estuaries/lakes: midpoint must be land or playable tile
                const mLon = midLon + sign * nxLon * d * 0.5;
                const mLat = midLat + sign * nyLat * d * 0.5;
                if (!relief.isLandPx(mLon, mLat) && lookupStateAt(mLon, mLat) < 0) continue;
                sB = hit;
                break;
              }
            }
            if (sB >= 0) break;
          }

          if (sB >= 0 && sB !== sA) {
            const lo = Math.min(sA, sB);
            const hi = Math.max(sA, sB);
            const cx = Math.round(midLon / DEDUP_CELL);
            const cy = Math.round(midLat / DEDUP_CELL);
            if (hasOppositeEmitted(lo, hi, sB, cx, cy)) {
              dedupedInlandSegs++;
            } else {
              promotedBySide.add(`${lo}:${hi}:${sA}:${cx}:${cy}`);
              stateBorders.push(prev[0], prev[1], prev[2], cur[0], cur[1], cur[2]);
              stateBorderPairs.push(sA, sB);
              promotedInlandSegs++;
            }
          } else {
            // Check if both ±0.035° sides belong to the same state on dry land (internal seam, not coast)
            const hitPos = lookupStateAt(midLon + nxLon * 0.035, midLat + nyLat * 0.035);
            const hitNeg = lookupStateAt(midLon - nxLon * 0.035, midLat - nyLat * 0.035);
            if (hitPos === sA && hitNeg === sA && relief.isLandPx(midLon, midLat)) {
              locBorders.push(prev[0], prev[1], prev[2], cur[0], cur[1], cur[2]);
            } else {
              coastBorders.push(prev[0], prev[1], prev[2], cur[0], cur[1], cur[2]);
            }
          }
        } else {
          // Only drop interior segments crossing true open sea (preserves lake/river/marsh frontiers!)
          if (isTrueOpenSea(prevLL[0], prevLL[1], lon, lat)) {
            droppedWaterSegs++;
          } else {
            const sA = assignedState[refs[0]], sB = assignedState[refs[1]];
            if (sA === sB) locBorders.push(prev[0], prev[1], prev[2], cur[0], cur[1], cur[2]);
            else {
              stateBorders.push(prev[0], prev[1], prev[2], cur[0], cur[1], cur[2]);
              stateBorderPairs.push(sA, sB);
            }
          }
        }
      }
      prev = cur;
      prevLL = [lon, lat];
    }
  }
  console.log(`Border classification audit: promotedInland=${promotedInlandSegs}, dedupedReciprocal=${dedupedInlandSegs}, droppedOpenSea=${droppedWaterSegs}`);

  const vCount = vertices.length / 3, tCount = triIndices.length;
  const lbCount = locBorders.length / 3, sbCount = stateBorders.length / 3, cbCount = coastBorders.length / 3;
  const sbSegCount = stateBorderPairs.length / 2;

  const offVerts = 36;
  const offLonLat = offVerts + vCount * 12;
  const offLocId = offLonLat + vCount * 8;
  const offStateId = align4(offLocId + vCount * 2);
  const offTris = align4(offStateId + vCount * 2);
  const offLocB = offTris + tCount * 4;
  const offStateB = offLocB + lbCount * 12;
  const offStatePairs = offStateB + sbCount * 12;
  const offCoastB = align4(offStatePairs + sbSegCount * 4);
  const totalBytes = offCoastB + cbCount * 12;

  const buf = Buffer.alloc(totalBytes);
  buf.write('EGM3', 0, 'ascii');
  buf.writeUInt32LE(1, 4);
  buf.writeUInt32LE(vCount, 8);
  buf.writeUInt32LE(tCount, 12);
  buf.writeUInt32LE(lbCount, 16);
  buf.writeUInt32LE(sbCount, 20);
  buf.writeUInt32LE(cbCount, 24);
  buf.writeUInt32LE(locations.length, 28);
  buf.writeUInt32LE(states.length, 32);

  new Float32Array(buf.buffer, buf.byteOffset + offVerts, vertices.length).set(vertices);
  new Float32Array(buf.buffer, buf.byteOffset + offLonLat, lonLat.length).set(lonLat);
  new Uint16Array(buf.buffer, buf.byteOffset + offLocId, vertexLocId.length).set(vertexLocId);
  new Uint16Array(buf.buffer, buf.byteOffset + offStateId, vertexStateId.length).set(vertexStateId);
  new Uint32Array(buf.buffer, buf.byteOffset + offTris, triIndices.length).set(triIndices);
  new Float32Array(buf.buffer, buf.byteOffset + offLocB, locBorders.length).set(locBorders);
  new Float32Array(buf.buffer, buf.byteOffset + offStateB, stateBorders.length).set(stateBorders);
  new Uint16Array(buf.buffer, buf.byteOffset + offStatePairs, stateBorderPairs.length).set(stateBorderPairs);
  new Float32Array(buf.buffer, buf.byteOffset + offCoastB, coastBorders.length).set(coastBorders);
  fs.writeFileSync(path.join(OUT_DIR, 'europe-globe-mesh.bin'), buf);

  const locPath = path.join(OUT_DIR, 'europe-locations.json');
  fs.writeFileSync(locPath, JSON.stringify({ version: 1, locations } as EuropeLocationsData));
  const edges = Array.from(edgeMap.values()).sort((a, b) => a.from - b.from || a.to - b.to);
  const graphPath = path.join(OUT_DIR, 'europe-graph.json');
  fs.writeFileSync(graphPath, JSON.stringify({ version: 4, states, edges, rivers: RIVERS } as EuropeGraphData));

  // ---- 7. Strict Assertions ----
  const orphans = sAdj.map((n, i) => (n.length === 0 ? i : -1)).filter((i) => i >= 0);
  if (orphans.length > 0) throw new Error(`Orphaned states: ${orphans.join(', ')}`);
  if (locations.length < 1500 || locations.length > 1950) throw new Error(`Expected 1500..1950 locs, got ${locations.length}`);
  if (states.length < 260 || states.length > 360) throw new Error(`Expected 260..360 states, got ${states.length}`);
  const stateByName = new Map(states.map((s) => [s.name, s]));
  const areaChecks: Record<string, number> = {};
  for (const [name, cap] of [['Venice', 2500], ['Ragusa', 2000], ['Genoa', 3000]] as const) {
    const s = stateByName.get(name);
    if (!s) throw new Error(`Missing city-state: ${name}`);
    areaChecks[name] = s.areaKm2;
    if (s.areaKm2 >= cap) throw new Error(`${name} area ${s.areaKm2} >= ${cap}`);
  }
  // Explicit coverage assertions (#57)
  const requiredCoverage: Array<[string, number, number, number]> = [
    ['Kosovo', 20.9, 42.6, 85],
    ['Northern Norway', 25.0, 70.0, 150],
    ['Lapland', 20.0, 67.8, 160],
    ['Northern Cyprus', 33.5, 35.3, 60],
    ['Iceland', -19.0, 64.8, 180],
    ['Peloponnese', 22.2, 37.5, 80],
    ['Crete', 24.8, 35.2, 70],
  ];
  const coverageReport: Record<string, string> = {};
  for (const [label, lon, lat, maxKm] of requiredCoverage) {
    let nearest = locations[0], bestD = Infinity;
    for (const l of locations) {
      const d = haversineKm(lon, lat, l.lon, l.lat);
      if (d < bestD) { bestD = d; nearest = l; }
    }
    coverageReport[label] = `${nearest.name} (${Math.round(bestD)} km)`;
    if (bestD > maxKm) throw new Error(`Coverage missing for ${label} (${lon},${lat}): nearest ${nearest.name} is ${Math.round(bestD)} km away`);
  }
  // Explicit name hygiene & inland coastal assertions (#73 A1.4 + #86)
  const badNames = locations.filter(
    (l) => /^(Outer|Inner|Lower|Upper)\s|\bMarch$|^North Candia|^West Chania/.test(l.name) || (!l.coastal && /\bCoast$/.test(l.name)),
  );
  if (badNames.length > 0) {
    throw new Error(`Synthetic/inland-coast location names detected: ${badNames.slice(0, 8).map((l) => l.name).join(', ')}`);
  }
  // Verify ZERO 255-clipped Alpine plateau texels in ETM1 (#356)
  let maxLandByte = 0;
  let clipped255Count = 0;
  for (let p = 32; p < relief.bytes.byteLength; p += 4) {
    const r = relief.bytes[p];
    if (r > maxLandByte) maxLandByte = r;
    if (r >= 255) clipped255Count++;
  }
  if (clipped255Count > 0) {
    throw new Error(`ETM1 heightmap has ${clipped255Count} clipped 255 plateau texels!`);
  }

  // Verify explicit landlocked states are never marked coastal
  for (const landlockedName of ['Alföld', 'Central Hungary', 'Muscovy', 'Central Bohemia', 'Zürich', 'Frankfurt', 'Geneva']) {
    const st = states.find((s) => s.name === landlockedName);
    if (st && st.coastal) {
      throw new Error(`Landlocked ${landlockedName} (state ${st.id}) falsely marked coastal!`);
    }
  }

  // Verify zero split mainland states (ignoring genuine standalone offshore islets with 0 land neighbors)
  const splitStates: string[] = [];
  for (const st of states) {
    const mems = st.locationIds ?? [];
    if (mems.length <= 1) continue;
    const memSet = new Set(mems);
    const seen = new Set<number>();
    const comps: number[][] = [];
    for (const start of mems) {
      if (seen.has(start)) continue;
      const comp: number[] = [];
      const q = [start];
      seen.add(start);
      while (q.length) {
        const cur = q.shift()!;
        comp.push(cur);
        for (const nb of locNeighbors[cur]) {
          if (memSet.has(nb) && !seen.has(nb)) { seen.add(nb); q.push(nb); }
        }
      }
      comps.push(comp);
    }
    if (comps.length > 1) {
      // A genuine mainland split has a secondary component touching a DIFFERENT state by land
      // (whereas self-contained offshore islands like Funen, Bornholm, Euboea only touch locations inside st.id!).
      const landSplit = comps.slice(1).some((c) =>
        c.some((li) => locNeighbors[li].some((nb) => assignedState[nb] !== st.id)),
      );
      if (landSplit) splitStates.push(`${st.name}(${comps.length} comps)`);
    }
  }
  if (splitStates.length > 0) {
    throw new Error(`Split mainland states detected: ${splitStates.slice(0, 8).join(', ')}`);
  }

  const seaStates = states.filter((s) => !relief.isLandPx(s.lon, s.lat));
  if (seaStates.length > 0) {
    throw new Error(`States with sea-floating centroids: ${seaStates.slice(0, 8).map((s) => `${s.name}(${s.lon},${s.lat})`).join(', ')}`);
  }
  const terrainCounts: Record<string, number> = {};
  for (const l of locations) terrainCounts[l.terrain] = (terrainCounts[l.terrain] ?? 0) + 1;

  const franceLocs = states.filter((s) => s.initialCountryId === 'france').reduce((a, s) => a + (s.locationIds?.length ?? 0), 0);
  const sampleRegions = {
    greece: states.filter((s) => ['Attica & Boeotia', 'Peloponnese', 'Thessaly', 'Epirus', 'Macedonia', 'Crete'].includes(s.name)).map((s) => s.name),
    balkans: states.filter((s) => ['Bosnia', 'Northern Serbia', 'Wallachia', 'Moldavia', 'Dalmatia', 'Croatia'].includes(s.name)).map((s) => s.name),
    italy: states.filter((s) => ['Piedmont', 'Lombardy', 'Veneto', 'Tuscany', 'Lazio', 'Campania'].includes(s.name)).map((s) => s.name),
    france: states.filter((s) => ['Île-de-France', 'Normandy', 'Upper Normandy', 'Upper Brittany', 'Burgundy', 'Provence', 'Aquitaine', 'Alsace'].includes(s.name)).map((s) => s.name),
  };
  return {
    locationsCount: locations.length,
    statesCount: states.length,
    edgesCount: edges.length,
    franceLocs,
    droppedWaterSegs,
    coverageReport,
    sampleRegions,
    areaChecks,
    terrainCounts,
    reliefSize: relief.bytes.byteLength,
    reliefAlpinePeak: relief.sample(6.865, 45.833),
    reliefMaxByte: maxLandByte,
    reliefBrennerPass: relief.sample(11.50, 47.00),
    reliefPoPlain: relief.sample(11.0, 45.0),
    reliefAtlantic: relief.sample(-9.5, 43.0),
    sizes: {
      'europe-globe-mesh.bin': buf.byteLength,
      'europe-terrain.bin': relief.bytes.byteLength,
      'europe-locations.json': fs.statSync(locPath).size,
      'europe-graph.json': fs.statSync(graphPath).size,
    },
    meshStats: { vCount, tCount, lbCount, sbCount, cbCount, sbSegCount },
  };
}

function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  // Remove obsolete v4 R8 europe-relief.bin
  const oldRelief = path.join(OUT_DIR, 'europe-relief.bin');
  if (fs.existsSync(oldRelief)) fs.unlinkSync(oldRelief);

  const wcm = buildWorldContextMesh();
  const wtm = buildWorldTerrainPack(wcm.cleanWorldMp);
  const eu = buildEuropeV4(wcm.context50mInEtmMp);
  if (TERRAIN_ONLY) return;
  const allSizes = {
    'world-context-mesh.bin': wcm.size,
    'world-terrain.bin': wtm.size,
    ...eu.sizes,
  };
  const totalBytes = Object.values(allSizes).reduce((a, b) => a + b, 0);
  console.log(`Built v6 Historical-Regions + Organic-Borders + Smooth-Pass-Terrain Map Pipeline:`);
  console.log(`  Locations: ${eu.locationsCount} (France: ${eu.franceLocs}), States: ${eu.statesCount}, Edges: ${eu.edgesCount}, DroppedWaterSegs: ${eu.droppedWaterSegs}`);
  console.log(`  Coverage checks: ${Object.entries(eu.coverageReport).map(([k, v]) => `${k}=${v}`).join(', ')}`);
  console.log(`  City-states: ${Object.entries(eu.areaChecks).map(([k, v]) => `${k}=${v} km²`).join(', ')}`);
  console.log(`  Sample states: Greece=[${eu.sampleRegions.greece.join(', ')}] | Balkans=[${eu.sampleRegions.balkans.join(', ')}] | Italy=[${eu.sampleRegions.italy.join(', ')}] | France=[${eu.sampleRegions.france.join(', ')}]`);
  console.log(`  Terrain from ETM1: ${JSON.stringify(eu.terrainCounts)}`);
  console.log(`  ETM1 (${RELIEF_W}x${RELIEF_H} RGBA8, [-25..48E, 34..72N], seaLevel=${RELIEF_SEA_LEVEL}): maxByte=${eu.reliefMaxByte} (0 clipped@255!), Mont Blanc=${eu.reliefAlpinePeak}, BrennerPass=${eu.reliefBrennerPass}, Po Plain=${eu.reliefPoPlain}, Atlantic=${eu.reliefAtlantic}`);
  console.log(`  WTM1 (1024x512 RGBA8, [-180..180E, -85..85N], seaLevel=${RELIEF_SEA_LEVEL}): Anatolia elev=${wtm.anatoliaElev}, Sahara canopy=${wtm.saharaBiome}`);
  console.log(`  EGM3: ${eu.meshStats.vCount} verts, ${eu.meshStats.tCount / 3} tris, ${eu.meshStats.lbCount / 2} locSegs, ${eu.meshStats.sbSegCount} stateSegs, ${eu.meshStats.cbCount / 2} coastSegs`);
  console.log(`  WCM3: ${wcm.verts} verts, ${wcm.tris} tris, ${wcm.coastVerts / 2} coastSegs, maxTriChord=${wcm.maxTriChord.toFixed(3)} (Arctic clean!)`);
  for (const [name, bytes] of Object.entries(allSizes)) console.log(`  ${name}: ${(bytes / 1024).toFixed(1)} KB (${bytes} B)`);
  console.log(`  TOTAL: ${(totalBytes / 1024).toFixed(1)} KB (${(totalBytes / (1024 * 1024)).toFixed(2)} MB)`);
  if (totalBytes > 12 * 1024 * 1024) throw new Error(`public/maps/ exceeds 12 MB budget (${totalBytes} bytes)`);
}

main();
