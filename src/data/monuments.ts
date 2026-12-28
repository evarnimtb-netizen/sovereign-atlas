/**
 * Curated Iconic Historical European Monuments & Famous Local Places for Sovereign Atlas.
 *
 * Shared across:
 *   - 3D Map Diorama Rendering (`src/map/monumentMeshes.ts` + `src/map/webglGlobe.ts`)
 *   - Province Inspector & Translucent Hover Tooltip (`src/ui/StateInspector.tsx`, `MapHoverTooltip.tsx`)
 *   - Rust/WASM Gameplay Simulation Buffs (`src/sim/wasmBridge.ts` + `crates/sim-core`)
 */

/**
 * 0 = Grand Dome Basilica (St. Peter's, Hagia Sophia, Duomo di Firenze, St. Paul's)
 * 1 = Royal Baroque Palace / Civic Exchange (Versailles, Schönbrunn, Winter Palace, Doge's Palace, Escorial, Amsterdam Bourse)
 * 2 = Gothic Cathedral (Notre-Dame, Cologne, St. Vitus, Duomo di Milano)
 * 3 = Citadel / Kremlin / Fortress Abbey (Moscow Kremlin, Tower of London, Alhambra, Wawel, Kronborg, Mont-Saint-Michel, Edinburgh)
 * 4 = Classical Temple / Triumphal Gate / Historic University Quad (Acropolis, Brandenburg Gate, Oxford, Bologna, Belém Tower)
 */
export type MonumentArchetype = 0 | 1 | 2 | 3 | 4;

export interface MonumentBuffs {
  /** Country-wide Prestige percentage bonus (e.g. 14 => +14%). */
  prestigePct?: number;
  /** Country-wide Research / Innovation speed percentage bonus. */
  researchPct?: number;
  /** Country-wide Authority / Legitimacy percentage bonus. */
  authorityPct?: number;
  /** Country-wide Trade Capacity / Mercantile throughput percentage bonus. */
  tradePct?: number;
  /** Country-wide Military / Naval Quality percentage bonus. */
  militaryQualityPct?: number;
  /** Local State GDP / Output percentage bonus. */
  stateGdpPct?: number;
  /** Annual local Literacy gain boost (percentage points, e.g. 0.14). */
  literacyGain?: number;
  /** Local State Fortification / Defense percentage bonus. */
  defensePct?: number;
}

export interface HistoricalMonument {
  id: string;
  name: string;
  /** Primary city/province name hint for state matching. */
  cityHint: string;
  /** Additional historical province/city aliases resilient to cartography renames. */
  stateAliases: readonly string[];
  /** Exact geographic coordinates (degrees, on dry land within Europe bounds). */
  lon: number;
  lat: number;
  /** Historical year completed or active; monuments with `minYear <= year` appear in-game. */
  minYear: number;
  /** Human-readable completion era label (e.g. "c. 1661–1682", "537 AD", "438 BC"). */
  eraBuilt: string;
  /** 3D sculpted landmark mesh archetype (0..4). */
  archetype: MonumentArchetype;
  /** Architectural wall albedo RGB (0..1). */
  wallRgb: readonly [number, number, number];
  /** Architectural roof / dome albedo RGB (0..1). */
  roofRgb: readonly [number, number, number];
  /** Relative monumental scale multiplier (0.85..1.25). */
  scale: number;
  /** World-tangent orientation yaw in radians. */
  yawRad: number;
  /** One crisp historical sentence for dossier & UI tooltips. */
  lore: string;
  /** Structured gameplay buffs applied to the controlling state & country. */
  buffs: MonumentBuffs;
}

export const HISTORICAL_MONUMENTS: readonly HistoricalMonument[] = [
  {
    id: 'versailles',
    name: 'Palace of Versailles',
    cityHint: 'Paris',
    stateAliases: ['paris', 'ile-de-france', 'ile de france', 'versailles'],
    lon: 2.08,
    lat: 48.78,
    minYear: 1661,
    eraBuilt: '1661–1682',
    archetype: 1,
    wallRgb: [0.95, 0.90, 0.77],
    roofRgb: [0.30, 0.37, 0.45],
    scale: 1.18,
    yawRad: 0.25,
    lore: 'Louis XIV’s gilded royal château and court complex that anchored French absolutism and European courtly taste.',
    buffs: { prestigePct: 14, authorityPct: 12, stateGdpPct: 8 },
  },
  {
    id: 'notre_dame_paris',
    name: 'Notre-Dame de Paris',
    cityHint: 'Paris',
    stateAliases: ['paris', 'ile-de-france', 'ile de france'],
    lon: 2.37,
    lat: 48.94,
    minYear: 1345,
    eraBuilt: '1163–1345',
    archetype: 2,
    wallRgb: [0.91, 0.87, 0.78],
    roofRgb: [0.34, 0.41, 0.48],
    scale: 1.06,
    yawRad: 0.10,
    lore: 'High Gothic cathedral rising from the Île de la Cité, famed for its twin bell towers and flying buttresses.',
    buffs: { prestigePct: 10, authorityPct: 6, literacyGain: 0.08 },
  },
  {
    id: 'st_peters_basilica',
    name: "St. Peter's Basilica",
    cityHint: 'Rome',
    stateAliases: ['rome', 'roma', 'lazio', 'latium', 'vatican'],
    lon: 12.35,
    lat: 42.01,
    minYear: 1626,
    eraBuilt: '1506–1626',
    archetype: 0,
    wallRgb: [0.95, 0.90, 0.79],
    roofRgb: [0.68, 0.64, 0.56],
    scale: 1.20,
    yawRad: 0.0,
    lore: 'Renaissance and Baroque seat of the Papacy crowned by Michelangelo’s soaring dome above the Vatican.',
    buffs: { prestigePct: 18, authorityPct: 14, researchPct: 6 },
  },
  {
    id: 'doges_palace_arsenal',
    name: "Doge's Palace & Arsenal",
    cityHint: 'Venice',
    stateAliases: ['venice', 'venezia', 'veneto'],
    lon: 12.32,
    lat: 45.50,
    minYear: 1424,
    eraBuilt: '1340–1424',
    archetype: 1,
    wallRgb: [0.94, 0.86, 0.78],
    roofRgb: [0.76, 0.37, 0.24],
    scale: 1.02,
    yawRad: -0.45,
    lore: 'Venetian Gothic ducal seat paired with the state shipyard that mass-produced Mediterranean war galleys.',
    buffs: { tradePct: 16, militaryQualityPct: 10, stateGdpPct: 10, prestigePct: 8 },
  },
  {
    id: 'hagia_sophia',
    name: 'Hagia Sophia',
    cityHint: 'Constantinople',
    stateAliases: ['constantinople', 'istanbul', 'thrace', 'eastern thrace'],
    lon: 28.94,
    lat: 41.02,
    minYear: 537,
    eraBuilt: '532–537 AD',
    archetype: 0,
    wallRgb: [0.90, 0.76, 0.64],
    roofRgb: [0.56, 0.54, 0.50],
    scale: 1.20,
    yawRad: 0.35,
    lore: 'Imperial domed basilica and Ottoman mosque dominating the Bosphorus skyline for over a millennium.',
    buffs: { prestigePct: 16, authorityPct: 12, defensePct: 8 },
  },
  {
    id: 'moscow_kremlin',
    name: 'Moscow Kremlin',
    cityHint: 'Moscow',
    stateAliases: ['moscow', 'moskva', 'muscovy'],
    lon: 37.62,
    lat: 55.75,
    minYear: 1495,
    eraBuilt: '1482–1495',
    archetype: 3,
    wallRgb: [0.78, 0.34, 0.26],
    roofRgb: [0.22, 0.48, 0.34],
    scale: 1.18,
    yawRad: 0.15,
    lore: 'Red-brick fortress citadel and cathedral ensemble guarding the heart of the Russian Tsardom.',
    buffs: { authorityPct: 15, defensePct: 18, militaryQualityPct: 8, prestigePct: 10 },
  },
  {
    id: 'winter_palace',
    name: 'Winter Palace',
    cityHint: 'St. Petersburg',
    stateAliases: ['st. petersburg', 'saint petersburg', 'petersburg', 'ingria', 'narva', 'neva'],
    lon: 30.25,
    lat: 59.81,
    minYear: 1762,
    eraBuilt: '1754–1762',
    archetype: 1,
    wallRgb: [0.76, 0.89, 0.83],
    roofRgb: [0.24, 0.46, 0.39],
    scale: 1.16,
    yawRad: -0.20,
    lore: 'Elizabethan Baroque winter residence of the Russian Emperors along the Neva embankment.',
    buffs: { prestigePct: 14, authorityPct: 10, researchPct: 8, stateGdpPct: 8 },
  },
  {
    id: 'tower_of_london',
    name: 'Tower of London',
    cityHint: 'London',
    stateAliases: ['london', 'middlesex', 'home counties', 'essex'],
    lon: -0.08,
    lat: 51.51,
    minYear: 1078,
    eraBuilt: '1078–1285',
    archetype: 3,
    wallRgb: [0.85, 0.81, 0.72],
    roofRgb: [0.30, 0.35, 0.42],
    scale: 1.05,
    yawRad: 0.05,
    lore: 'Norman royal fortress, mint, and armory overlooking the tidal wharves of the River Thames.',
    buffs: { defensePct: 14, authorityPct: 10, tradePct: 10, prestigePct: 8 },
  },
  {
    id: 'st_pauls_cathedral',
    name: "St. Paul's Cathedral",
    cityHint: 'London',
    stateAliases: ['london', 'middlesex', 'home counties'],
    lon: -0.22,
    lat: 51.56,
    minYear: 1710,
    eraBuilt: '1675–1710',
    archetype: 0,
    wallRgb: [0.92, 0.90, 0.84],
    roofRgb: [0.36, 0.42, 0.46],
    scale: 1.08,
    yawRad: -0.10,
    lore: 'Christopher Wren’s Portland-stone Baroque cathedral raised from the ashes of the Great Fire of London.',
    buffs: { prestigePct: 12, researchPct: 8, literacyGain: 0.08 },
  },
  {
    id: 'university_of_oxford',
    name: 'University of Oxford',
    cityHint: 'Oxford',
    stateAliases: ['oxford', 'oxfordshire', 'wessex', 'berkshire', 'brighton', 'hampshire'],
    lon: -1.26,
    lat: 51.75,
    minYear: 1096,
    eraBuilt: 'c. 1096',
    archetype: 4,
    wallRgb: [0.90, 0.83, 0.67],
    roofRgb: [0.35, 0.39, 0.44],
    scale: 1.02,
    yawRad: 0.40,
    lore: 'Honey-stone collegiate quadrangles and Bodleian libraries forming the oldest university in the English-speaking world.',
    buffs: { researchPct: 16, literacyGain: 0.16, prestigePct: 8 },
  },
  {
    id: 'alhambra',
    name: 'The Alhambra',
    cityHint: 'Granada',
    stateAliases: ['granada', 'andalusia', 'andalucia'],
    lon: -3.59,
    lat: 37.18,
    minYear: 1358,
    eraBuilt: '1238–1358',
    archetype: 3,
    wallRgb: [0.85, 0.63, 0.49],
    roofRgb: [0.76, 0.38, 0.24],
    scale: 1.12,
    yawRad: 0.50,
    lore: 'Red-walled Nasrid hilltop palace-fortress crowning Granada beneath the snowy Sierra Nevada.',
    buffs: { prestigePct: 12, defensePct: 12, researchPct: 8, authorityPct: 6 },
  },
  {
    id: 'el_escorial',
    name: 'El Escorial',
    cityHint: 'Madrid',
    stateAliases: ['madrid', 'castile', 'new castile', 'toledo'],
    lon: -4.14,
    lat: 40.59,
    minYear: 1584,
    eraBuilt: '1563–1584',
    archetype: 1,
    wallRgb: [0.84, 0.81, 0.75],
    roofRgb: [0.30, 0.35, 0.42],
    scale: 1.14,
    yawRad: 0.0,
    lore: 'Austere granite monastery-palace of Philip II serving as the nerve center of the Spanish Habsburg empire.',
    buffs: { authorityPct: 14, prestigePct: 10, researchPct: 6 },
  },
  {
    id: 'brandenburg_gate',
    name: 'Brandenburg Gate',
    cityHint: 'Berlin',
    stateAliases: ['berlin', 'brandenburg', 'prussia'],
    lon: 13.60,
    lat: 52.56,
    minYear: 1791,
    eraBuilt: '1788–1791',
    archetype: 4,
    wallRgb: [0.91, 0.86, 0.74],
    roofRgb: [0.24, 0.50, 0.43],
    scale: 1.12,
    yawRad: 0.0,
    lore: 'Neoclassical sandstone triumphal gateway crowned by the bronze Quadriga at the entrance to royal Berlin.',
    buffs: { prestigePct: 14, militaryQualityPct: 12, authorityPct: 8 },
  },
  {
    id: 'schonbrunn_palace',
    name: 'Schönbrunn Palace',
    cityHint: 'Vienna',
    stateAliases: ['vienna', 'wien', 'austria', 'lower austria'],
    lon: 16.31,
    lat: 48.18,
    minYear: 1696,
    eraBuilt: '1696–1749',
    archetype: 1,
    wallRgb: [0.96, 0.86, 0.56],
    roofRgb: [0.68, 0.32, 0.21],
    scale: 1.16,
    yawRad: -0.15,
    lore: 'Ochre-yellow Habsburg summer palace and imperial gardens symbolizing Danubian court power.',
    buffs: { prestigePct: 14, authorityPct: 12, stateGdpPct: 8 },
  },
  {
    id: 'cologne_cathedral',
    name: 'Cologne Cathedral',
    cityHint: 'Cologne',
    stateAliases: ['cologne', 'koln', 'köln', 'rhineland', 'north rhine'],
    lon: 6.96,
    lat: 50.94,
    minYear: 1248,
    eraBuilt: '1248–1880',
    archetype: 2,
    wallRgb: [0.76, 0.74, 0.70],
    roofRgb: [0.28, 0.34, 0.40],
    scale: 1.12,
    yawRad: 0.05,
    lore: 'Monumental Rhineland Gothic cathedral anchoring one of the Holy Roman Empire’s wealthiest river ports.',
    buffs: { prestigePct: 10, tradePct: 8, authorityPct: 6, literacyGain: 0.06 },
  },
  {
    id: 'prague_castle',
    name: 'Prague Castle & St. Vitus',
    cityHint: 'Prague',
    stateAliases: ['prague', 'praha', 'bohemia'],
    lon: 14.25,
    lat: 50.12,
    minYear: 1344,
    eraBuilt: '1344–1560',
    archetype: 2,
    wallRgb: [0.92, 0.87, 0.76],
    roofRgb: [0.66, 0.31, 0.21],
    scale: 1.12,
    yawRad: 0.22,
    lore: 'Hilltop royal acropolis and Gothic cathedral crowning Hradčany above the Vltava River.',
    buffs: { authorityPct: 10, defensePct: 12, researchPct: 8, prestigePct: 10 },
  },
  {
    id: 'wawel_castle',
    name: 'Wawel Royal Castle',
    cityHint: 'Krakow',
    stateAliases: ['krakow', 'kraków', 'cracow', 'lesser poland', 'malopolska'],
    lon: 19.94,
    lat: 50.05,
    minYear: 1364,
    eraBuilt: '1333–1548',
    archetype: 3,
    wallRgb: [0.92, 0.86, 0.74],
    roofRgb: [0.72, 0.33, 0.22],
    scale: 1.10,
    yawRad: -0.30,
    lore: 'Fortified Renaissance residence and coronation hill of the Polish kings above the Vistula.',
    buffs: { prestigePct: 10, authorityPct: 10, militaryQualityPct: 8, defensePct: 10 },
  },
  {
    id: 'acropolis_parthenon',
    name: 'Acropolis & Parthenon',
    cityHint: 'Athens',
    stateAliases: ['athens', 'attica', 'athens vale', 'athens uplands', 'greece'],
    lon: 23.73,
    lat: 37.97,
    minYear: -438,
    eraBuilt: '447–438 BC',
    archetype: 4,
    wallRgb: [0.95, 0.91, 0.81],
    roofRgb: [0.86, 0.79, 0.66],
    scale: 1.15,
    yawRad: 0.18,
    lore: 'Pentelic marble Doric sanctuary crowning Athens, enduring archetype of classical civilization.',
    buffs: { prestigePct: 16, researchPct: 10, literacyGain: 0.10 },
  },
  {
    id: 'duomo_firenze',
    name: 'Duomo di Firenze',
    cityHint: 'Florence',
    stateAliases: ['florence', 'firenze', 'tuscany', 'toscana'],
    lon: 11.43,
    lat: 43.84,
    minYear: 1436,
    eraBuilt: '1296–1436',
    archetype: 0,
    wallRgb: [0.95, 0.93, 0.89],
    roofRgb: [0.80, 0.38, 0.22],
    scale: 1.14,
    yawRad: 0.08,
    lore: 'Brunelleschi’s self-supporting terracotta octagon dome, engineered triumph of the Italian Renaissance.',
    buffs: { prestigePct: 14, researchPct: 12, stateGdpPct: 10, tradePct: 8 },
  },
  {
    id: 'mont_saint_michel',
    name: 'Mont-Saint-Michel',
    cityHint: 'Normandy',
    stateAliases: ['normandy', 'normandie', 'rouen', 'caen', 'rennes', 'brittany'],
    lon: -1.51,
    lat: 48.62,
    minYear: 1023,
    eraBuilt: '1023–1520',
    archetype: 3,
    wallRgb: [0.84, 0.82, 0.76],
    roofRgb: [0.32, 0.38, 0.46],
    scale: 1.06,
    yawRad: -0.25,
    lore: 'Tidal granite abbey-fortress on the Norman coast that never fell throughout the Hundred Years’ War.',
    buffs: { defensePct: 16, prestigePct: 10, authorityPct: 6 },
  },
  {
    id: 'kronborg_castle',
    name: 'Kronborg Castle',
    cityHint: 'Copenhagen',
    stateAliases: ['copenhagen', 'zealand', 'sjaelland', 'sjælland', 'elsinore', 'denmark'],
    lon: 12.56,
    lat: 56.02,
    minYear: 1585,
    eraBuilt: '1574–1585',
    archetype: 3,
    wallRgb: [0.87, 0.82, 0.72],
    roofRgb: [0.22, 0.50, 0.43],
    scale: 1.08,
    yawRad: 0.42,
    lore: 'Copper-spired Renaissance sea fortress commanding the Øresund Strait and collecting the lucrative Sound Dues.',
    buffs: { tradePct: 15, defensePct: 14, stateGdpPct: 8 },
  },
  {
    id: 'university_of_bologna',
    name: 'University of Bologna',
    cityHint: 'Bologna',
    stateAliases: ['bologna', 'emilia', 'romagna', 'emilia-romagna'],
    lon: 11.35,
    lat: 44.50,
    minYear: 1088,
    eraBuilt: '1088 AD',
    archetype: 4,
    wallRgb: [0.86, 0.56, 0.40],
    roofRgb: [0.74, 0.35, 0.22],
    scale: 1.02,
    yawRad: 0.12,
    lore: 'Europe’s oldest continuously operating university, renowned across the continent for jurisprudence and natural science.',
    buffs: { researchPct: 14, literacyGain: 0.14, stateGdpPct: 6 },
  },
  {
    id: 'edinburgh_castle',
    name: 'Edinburgh Castle',
    cityHint: 'Edinburgh',
    stateAliases: ['edinburgh', 'lothian', 'scotland', 'lowlands'],
    lon: -3.20,
    lat: 55.95,
    minYear: 1130,
    eraBuilt: 'c. 1130',
    archetype: 3,
    wallRgb: [0.74, 0.72, 0.68],
    roofRgb: [0.29, 0.34, 0.40],
    scale: 1.08,
    yawRad: -0.35,
    lore: 'Volcanic basalt crag citadel anchoring the Scottish Crown and guarding the Firth of Forth.',
    buffs: { defensePct: 16, militaryQualityPct: 10, researchPct: 6 },
  },
  {
    id: 'belem_tower',
    name: 'Belém Tower',
    cityHint: 'Lisbon',
    stateAliases: ['lisbon', 'lisboa', 'estremadura', 'portugal'],
    lon: -9.18,
    lat: 38.96,
    minYear: 1519,
    eraBuilt: '1514–1519',
    archetype: 4,
    wallRgb: [0.94, 0.90, 0.80],
    roofRgb: [0.74, 0.38, 0.24],
    scale: 1.04,
    yawRad: -0.50,
    lore: 'Manueline limestone bastion guarding the Tagus mouth and ceremonial gateway of Portugal’s oceanic voyages.',
    buffs: { tradePct: 16, defensePct: 10, prestigePct: 8 },
  },
  {
    id: 'bourse_amsterdam',
    name: 'Bourse of Amsterdam',
    cityHint: 'Amsterdam',
    stateAliases: ['amsterdam', 'holland', 'north holland', 'netherlands'],
    lon: 4.95,
    lat: 52.51,
    minYear: 1611,
    eraBuilt: '1608–1611',
    archetype: 1,
    wallRgb: [0.80, 0.48, 0.36],
    roofRgb: [0.30, 0.36, 0.44],
    scale: 1.06,
    yawRad: 0.18,
    lore: 'World’s first modern stock exchange and mercantile bourse, financing Dutch global shipping and sovereign credit.',
    buffs: { tradePct: 18, stateGdpPct: 14, prestigePct: 8 },
  },
  {
    id: 'duomo_milano',
    name: 'Duomo di Milano',
    cityHint: 'Milan',
    stateAliases: ['milan', 'milano', 'lombardy', 'lombardia'],
    lon: 9.19,
    lat: 45.46,
    minYear: 1386,
    eraBuilt: '1386–1813',
    archetype: 2,
    wallRgb: [0.95, 0.92, 0.88],
    roofRgb: [0.76, 0.72, 0.68],
    scale: 1.12,
    yawRad: 0.02,
    lore: 'Spire-crowned Candoglia marble cathedral standing at the commercial crossroads of Lombardy.',
    buffs: { prestigePct: 12, stateGdpPct: 10, tradePct: 8 },
  },
];

const DEG2RAD = Math.PI / 180;
const EARTH_RADIUS_KM = 6371;

function normalizeKey(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/** Great-circle haversine distance in kilometers between two (lon, lat) points. */
export function monumentDistanceKm(
  lonA: number,
  latA: number,
  lonB: number,
  latB: number,
): number {
  const dLat = (latB - latA) * DEG2RAD;
  const dLon = (lonB - lonA) * DEG2RAD;
  const rLatA = latA * DEG2RAD;
  const rLatB = latB * DEG2RAD;
  const sinDLat = Math.sin(dLat * 0.5);
  const sinDLon = Math.sin(dLon * 0.5);
  const a = sinDLat * sinDLat + Math.cos(rLatA) * Math.cos(rLatB) * sinDLon * sinDLon;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(Math.max(0, a))));
}

/** Returns all monuments constructed by `year` (defaults to 1836 if omitted). */
export function getActiveMonuments(year = 1836): HistoricalMonument[] {
  return HISTORICAL_MONUMENTS.filter((m) => m.minYear <= year);
}

/** Looks up a single monument by unique `id`. */
export function getMonumentById(id: string): HistoricalMonument | undefined {
  return HISTORICAL_MONUMENTS.find((m) => m.id === id);
}

/**
 * Matches all active historical monuments belonging to a given state/city name
 * using accent-insensitive substring & alias matching (resilient to historical renames).
 */
export function getMonumentsForStateName(
  stateName: string,
  year = 1836,
): HistoricalMonument[] {
  const needle = normalizeKey(stateName);
  if (!needle) return [];
  const results: HistoricalMonument[] = [];
  for (let i = 0; i < HISTORICAL_MONUMENTS.length; i++) {
    const m = HISTORICAL_MONUMENTS[i];
    if (m.minYear > year) continue;
    const hint = normalizeKey(m.cityHint);
    if (needle === hint || needle.includes(hint) || hint.includes(needle)) {
      results.push(m);
      continue;
    }
    for (let j = 0; j < m.stateAliases.length; j++) {
      const alias = normalizeKey(m.stateAliases[j]);
      if (needle === alias || needle.includes(alias) || alias.includes(needle)) {
        results.push(m);
        break;
      }
    }
  }
  return results;
}

/**
 * Returns all active monuments within `maxKm` great-circle distance of `(lon, lat)`,
 * sorted closest-first.
 */
export function getMonumentsNearCoord(
  lon: number,
  lat: number,
  maxKm = 130,
  year = 1836,
): HistoricalMonument[] {
  const hits: Array<{ monument: HistoricalMonument; distKm: number }> = [];
  for (let i = 0; i < HISTORICAL_MONUMENTS.length; i++) {
    const m = HISTORICAL_MONUMENTS[i];
    if (m.minYear > year) continue;
    const d = monumentDistanceKm(lon, lat, m.lon, m.lat);
    if (d <= maxKm) {
      hits.push({ monument: m, distKm: d });
    }
  }
  hits.sort((a, b) => a.distKm - b.distKm);
  return hits.map((h) => h.monument);
}

/**
 * Assigns each active monument to its single best-matching state in a state list
 * (prefers exact/alias name match within 240 km, falling back to strict nearest state
 * by great-circle distance so every monument belongs to exactly 1 state cleanly).
 */
export function assignMonumentsToStates<
  T extends { id: number; name: string; lon: number; lat: number },
>(states: readonly T[], year = 1836): Map<number, HistoricalMonument[]> {
  const out = new Map<number, HistoricalMonument[]>();
  if (states.length === 0) return out;

  const active = getActiveMonuments(year);
  for (let mi = 0; mi < active.length; mi++) {
    const m = active[mi];
    let bestId = -1;
    let bestScore = Infinity;

    for (let si = 0; si < states.length; si++) {
      const s = states[si];
      const distKm = monumentDistanceKm(m.lon, m.lat, s.lon, s.lat);
      const sNorm = normalizeKey(s.name);
      const hint = normalizeKey(m.cityHint);
      const nameMatch =
        sNorm === hint ||
        sNorm.includes(hint) ||
        m.stateAliases.some((a) => {
          const an = normalizeKey(a);
          return sNorm === an || sNorm.includes(an);
        });
      // Strongly prefer matching historical name within reasonable 240 km radius
      const score = nameMatch && distKm <= 240 ? distKm * 0.15 : distKm + 250;
      if (score < bestScore) {
        bestScore = score;
        bestId = s.id;
      }
    }

    if (bestId >= 0) {
      let list = out.get(bestId);
      if (!list) {
        list = [];
        out.set(bestId, list);
      }
      list.push(m);
    }
  }

  return out;
}

/**
 * Formats a monument's gameplay buffs as crisp human-readable badge labels
 * (e.g. `['+14% Prestige', '+12% Authority', '+8% State GDP']`) for UI tooltips/panels.
 */
export function formatMonumentBuffBadges(buffs: MonumentBuffs): string[] {
  const badges: string[] = [];
  if (buffs.prestigePct) badges.push(`+${buffs.prestigePct}% Prestige`);
  if (buffs.researchPct) badges.push(`+${buffs.researchPct}% Research`);
  if (buffs.authorityPct) badges.push(`+${buffs.authorityPct}% State Control`);
  if (buffs.tradePct) badges.push(`+${buffs.tradePct}% Trade`);
  if (buffs.militaryQualityPct) badges.push(`+${buffs.militaryQualityPct}% Military`);
  if (buffs.stateGdpPct) badges.push(`+${buffs.stateGdpPct}% State GDP`);
  if (buffs.defensePct) badges.push(`+${buffs.defensePct}% Defense`);
  if (buffs.literacyGain) badges.push(`+${buffs.literacyGain.toFixed(2)}% Literacy/yr`);
  return badges;
}
