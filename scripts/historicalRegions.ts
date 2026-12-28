/**
 * Authentic Historical European States & Natural Barriers for Sovereign Atlas
 * Covering both 1667 (Age of Absolutism / Truce of Andrusovo) and
 * 1836 (Age of Steam / Post-Congress of Vienna) across all 28 playable polities.
 *
 * Replaces modern 2024 ISO country-container chunking with true historical duchies,
 * kingdoms, crownlands, provinces, voivodeships, guberniyas, and sovereign free cities.
 */

export type LandZone =
  | 'mainland'
  | 'britain'
  | 'ireland'
  | 'iceland'
  | 'faroes'
  | 'sicily'
  | 'sardinia'
  | 'corsica'
  | 'balearics'
  | 'malta'
  | 'crete'
  | 'cyprus'
  | 'zealand'
  | 'gotland';

export interface HistoricalRegionDef {
  /** Unique authentic historical state name displayed on the map & inspector. */
  readonly name: string;
  /** Authentic historical capital / chief city seeded strictly inside this state. */
  readonly capitalName: string;
  /** Primary capital longitude (strictly on dry land). */
  readonly lon: number;
  /** Primary capital latitude (strictly on dry land). */
  readonly lat: number;
  /**
   * Geographic footprint anchors [lon, lat] (the capital is automatically included).
   * Multi-anchor Voronoi shapes states along authentic valleys, coasts, and historic extents.
   */
  readonly anchors?: ReadonlyArray<readonly [number, number]>;
  /** 1667 polity owner key (must match one of the 28 keys in COUNTRIES_1667). */
  readonly owner1667: string;
  /** 1836 polity owner key (must match one of the 28 keys in COUNTRIES_1836). */
  readonly owner1836: string;
  /** Natural landmass zone (prevents cross-strait leakage onto islands). */
  readonly zone: LandZone;
  /** True for the 10 single-location sovereign city-states / republics. */
  readonly isSovereignCityState?: boolean;
  /** True for major historic mercantile/capital urban hubs (UI city-state badge). */
  readonly isHubCity?: boolean;
  /** Optional relative reach multiplier (<1 compact historic county, >1 broad frontier). */
  readonly radiusScale?: number;
}

/**
 * Major natural geographic barriers (mountain crests & historic river divides) that
 * historical provinces respected — NEVER modern 2024 political borders like Oder-Neisse,
 * Trianon, Kaliningrad, or Curzon Line!
 */
export interface BarrierWall {
  readonly id: string;
  readonly penaltyKm: number;
  readonly coords: ReadonlyArray<readonly [number, number]>;
}

export const NATURAL_BARRIER_WALLS: readonly BarrierWall[] = [
  // Pyrenees crest (France vs Spain)
  {
    id: 'Pyrenees',
    penaltyKm: 320,
    coords: [[-1.78, 43.36], [-1.10, 43.02], [-0.25, 42.82], [0.75, 42.72], [1.65, 42.52], [2.45, 42.42], [3.20, 42.44]],
  },
  // Western Alps crest (France/Savoy vs Piedmont)
  {
    id: 'WesternAlps',
    penaltyKm: 260,
    coords: [[7.60, 43.78], [7.22, 44.16], [6.88, 44.62], [6.72, 45.14], [6.92, 45.55], [6.88, 45.88]],
  },
  // High Central Alps crest (Switzerland vs Lombardy/Piedmont)
  {
    id: 'CentralAlps',
    penaltyKm: 240,
    coords: [[6.88, 45.88], [7.68, 45.98], [8.35, 46.28], [8.98, 46.25], [9.55, 46.32], [10.45, 46.56]],
  },
  // Eastern Alps / Dolomites–Carnic crest (Austria/Tyrol vs Veneto/Friuli)
  {
    id: 'EasternAlps',
    penaltyKm: 220,
    coords: [[10.45, 46.56], [11.40, 46.22], [12.35, 46.58], [13.58, 46.52]],
  },
  // Upper Rhine frontier (Alsace vs Baden/Swabia)
  {
    id: 'UpperRhine',
    penaltyKm: 130,
    coords: [[7.58, 47.56], [7.59, 48.05], [7.78, 48.56], [8.14, 48.96]],
  },
  // Carpathian Arc (Galicia/Moldavia/Wallachia vs Upper Hungary/Transylvania)
  {
    id: 'Carpathians',
    penaltyKm: 250,
    coords: [
      [18.85, 49.45], [20.15, 49.26], [21.65, 49.30], [22.90, 48.92],
      [24.30, 48.10], [25.25, 47.42], [26.05, 46.50], [26.15, 45.60],
      [24.95, 45.42], [23.35, 45.32], [22.25, 44.78],
    ],
  },
  // Lower Danube frontier (Wallachia vs Bulgaria)
  {
    id: 'LowerDanube',
    penaltyKm: 160,
    coords: [[22.65, 44.20], [23.85, 43.78], [25.35, 43.72], [26.75, 44.08], [27.95, 44.32]],
  },
  // Scandinavian Mountains / Kjølen crest (Norway vs Sweden)
  {
    id: 'Scandes',
    penaltyKm: 240,
    coords: [
      [11.45, 59.05], [12.15, 60.20], [12.25, 61.55], [12.15, 63.05],
      [13.65, 64.55], [14.85, 65.85], [16.50, 67.15], [18.60, 68.35], [20.75, 69.05],
    ],
  },
  // Scottish-English Cheviot border
  {
    id: 'Cheviots',
    penaltyKm: 120,
    coords: [[-3.18, 54.99], [-2.55, 55.28], [-2.04, 55.78]],
  },
  // Lusitanian / Spanish historic frontier (Portugal vs Spain — stable since 1297 Treaty of Alcañices!)
  {
    id: 'PortugalBorder',
    penaltyKm: 165,
    coords: [
      [-8.86, 41.88], [-8.08, 41.96], [-6.58, 41.94], [-6.24, 41.48],
      [-6.86, 40.98], [-6.95, 39.80], [-7.12, 38.88], [-7.34, 37.98], [-7.42, 37.18],
    ],
  },
  // Bohemian Rim (Ore Mountains & Bohemian Forest separating Bohemia from Saxony/Bavaria)
  {
    id: 'BohemianRim',
    penaltyKm: 145,
    coords: [
      [14.78, 50.84], [13.78, 50.72], [12.68, 50.34], [12.18, 50.14],
      [12.70, 49.45], [13.50, 48.92], [14.12, 48.62],
    ],
  },
];

/**
 * ~295 Authentic Historical European States (10 Sovereign City-States + ~285 Historical Regions).
 * Order matters ONLY for state 0: 'Venice' MUST stay first (stateId 0 -> countryId 0) for WASM tests!
 */
export const HISTORICAL_REGIONS: readonly HistoricalRegionDef[] = [
  // ============================================================================
  // 1. THE 10 ICONIC SOVEREIGN CITY-STATES / REPUBLICS (Single-Location States)
  // ============================================================================
  { name: 'Venice', capitalName: 'Venice', lon: 12.33, lat: 45.44, owner1667: 'venice', owner1836: 'venice', zone: 'mainland', isSovereignCityState: true, isHubCity: true },
  { name: 'Genoa', capitalName: 'Genoa', lon: 8.95, lat: 44.41, owner1667: 'genoa', owner1836: 'genoa', zone: 'mainland', isSovereignCityState: true, isHubCity: true },
  { name: 'Ragusa', capitalName: 'Ragusa', lon: 18.10, lat: 42.65, owner1667: 'ragusa', owner1836: 'ragusa', zone: 'mainland', isSovereignCityState: true, isHubCity: true },
  { name: 'Lucca', capitalName: 'Lucca', lon: 10.50, lat: 43.84, owner1667: 'lucca', owner1836: 'lucca', zone: 'mainland', isSovereignCityState: true, isHubCity: true },
  { name: 'Geneva', capitalName: 'Geneva', lon: 6.14, lat: 46.20, owner1667: 'geneva', owner1836: 'geneva', zone: 'mainland', isSovereignCityState: true, isHubCity: true },
  { name: 'Malta', capitalName: 'Malta', lon: 14.44, lat: 35.89, owner1667: 'malta', owner1836: 'malta', zone: 'malta', isSovereignCityState: true, isHubCity: true },
  { name: 'Hamburg', capitalName: 'Hamburg', lon: 9.99, lat: 53.55, owner1667: 'hamburg', owner1836: 'hamburg', zone: 'mainland', isSovereignCityState: true, isHubCity: true },
  { name: 'Lübeck', capitalName: 'Lübeck', lon: 10.69, lat: 53.87, owner1667: 'lubeck', owner1836: 'lubeck', zone: 'mainland', isSovereignCityState: true, isHubCity: true },
  { name: 'Frankfurt', capitalName: 'Frankfurt', lon: 8.68, lat: 50.11, owner1667: 'frankfurt', owner1836: 'frankfurt', zone: 'mainland', isSovereignCityState: true, isHubCity: true },
  { name: 'Danzig', capitalName: 'Danzig', lon: 18.65, lat: 54.35, owner1667: 'danzig', owner1836: 'danzig', zone: 'mainland', isSovereignCityState: true, isHubCity: true },

  // ============================================================================
  // 2. FRANCE, SAVOY, NICE & CORSICA (29 States)
  // ============================================================================
  { name: 'Île-de-France', capitalName: 'Paris', lon: 2.35, lat: 48.86, anchors: [[2.13, 48.80], [2.88, 48.96], [2.66, 48.54], [2.08, 49.43]], owner1667: 'france', owner1836: 'france', zone: 'mainland', isHubCity: true, radiusScale: 0.92 },
  { name: 'Picardy', capitalName: 'Amiens', lon: 2.30, lat: 49.89, anchors: [[1.83, 50.11], [1.61, 50.73], [1.86, 50.95], [3.32, 49.38]], owner1667: 'france', owner1836: 'france', zone: 'mainland', radiusScale: 0.90 },
  { name: 'Artois & French Flanders', capitalName: 'Lille', lon: 3.06, lat: 50.63, anchors: [[2.78, 50.29], [2.38, 51.04], [3.52, 50.36]], owner1667: 'france', owner1836: 'france', zone: 'mainland', radiusScale: 0.80 },
  { name: 'Upper Normandy', capitalName: 'Rouen', lon: 1.09, lat: 49.44, anchors: [[0.11, 49.49], [1.08, 49.92], [1.15, 49.02]], owner1667: 'france', owner1836: 'france', zone: 'mainland', radiusScale: 0.88 },
  { name: 'Lower Normandy', capitalName: 'Caen', lon: -0.37, lat: 49.18, anchors: [[-1.62, 49.64], [0.09, 48.43], [-1.10, 49.11]], owner1667: 'france', owner1836: 'france', zone: 'mainland', radiusScale: 0.92 },
  { name: 'Upper Brittany', capitalName: 'Rennes', lon: -1.68, lat: 48.11, anchors: [[-2.03, 48.65], [-1.55, 47.22], [-2.21, 47.27]], owner1667: 'france', owner1836: 'france', zone: 'mainland', radiusScale: 0.92 },
  { name: 'Lower Brittany', capitalName: 'Brest', lon: -4.49, lat: 48.39, anchors: [[-4.10, 47.99], [-2.76, 47.66], [-2.76, 48.51], [-3.37, 47.75]], owner1667: 'france', owner1836: 'france', zone: 'mainland', radiusScale: 1.05 },
  { name: 'Anjou & Saumur', capitalName: 'Angers', lon: -0.55, lat: 47.47, anchors: [[-0.08, 47.26], [-0.77, 48.07]], owner1667: 'france', owner1836: 'france', zone: 'mainland', radiusScale: 0.84 },
  { name: 'Maine & Perche', capitalName: 'Le Mans', lon: 0.20, lat: 48.00, anchors: [[0.09, 48.43], [0.65, 48.28]], owner1667: 'france', owner1836: 'france', zone: 'mainland', radiusScale: 0.84 },
  { name: 'Orléanais & Touraine', capitalName: 'Orléans', lon: 1.91, lat: 47.90, anchors: [[0.69, 47.39], [1.49, 48.45], [1.33, 47.59], [1.07, 47.79]], owner1667: 'france', owner1836: 'france', zone: 'mainland', radiusScale: 0.94 },
  { name: 'Berry & Nivernais', capitalName: 'Bourges', lon: 2.39, lat: 47.08, anchors: [[1.69, 46.81], [3.16, 46.99], [3.33, 46.57]], owner1667: 'france', owner1836: 'france', zone: 'mainland', radiusScale: 0.92 },
  { name: 'Champagne', capitalName: 'Reims', lon: 4.03, lat: 49.26, anchors: [[4.07, 48.30], [4.36, 48.96], [4.94, 49.70], [3.62, 49.56], [5.33, 47.86]], owner1667: 'france', owner1836: 'france', zone: 'mainland', radiusScale: 1.02 },
  { name: 'Lorraine', capitalName: 'Nancy', lon: 6.18, lat: 48.69, anchors: [[6.18, 49.12], [5.38, 49.16], [5.16, 48.77], [6.45, 48.17]], owner1667: 'france', owner1836: 'france', zone: 'mainland', radiusScale: 0.90 },
  { name: 'Alsace', capitalName: 'Strasbourg', lon: 7.75, lat: 48.58, anchors: [[7.36, 48.08], [7.34, 47.75], [6.86, 47.64]], owner1667: 'france', owner1836: 'france', zone: 'mainland', radiusScale: 0.80 },
  { name: 'Burgundy', capitalName: 'Dijon', lon: 5.04, lat: 47.32, anchors: [[3.57, 47.80], [4.84, 47.02], [4.83, 46.31], [4.30, 46.95], [5.23, 46.20]], owner1667: 'france', owner1836: 'france', zone: 'mainland', radiusScale: 0.95 },
  { name: 'Franche-Comté', capitalName: 'Besançon', lon: 6.02, lat: 47.24, anchors: [[5.49, 47.09], [5.55, 46.67], [6.15, 47.55]], owner1667: 'spain', owner1836: 'france', zone: 'mainland', radiusScale: 0.80 },
  { name: 'Poitou', capitalName: 'Poitiers', lon: 0.34, lat: 46.58, anchors: [[-0.46, 46.32], [-1.15, 46.16], [-1.42, 46.67]], owner1667: 'france', owner1836: 'france', zone: 'mainland', radiusScale: 0.92 },
  { name: 'Saintonge & Angoumois', capitalName: 'Saintes', lon: -0.63, lat: 45.75, anchors: [[0.16, 45.65], [-0.33, 45.69], [-0.96, 45.94]], owner1667: 'france', owner1836: 'france', zone: 'mainland', radiusScale: 0.82 },
  { name: 'Limousin & Marche', capitalName: 'Limoges', lon: 1.26, lat: 45.83, anchors: [[1.87, 46.17], [1.77, 45.27], [1.53, 45.16]], owner1667: 'france', owner1836: 'france', zone: 'mainland', radiusScale: 0.90 },
  { name: 'Auvergne', capitalName: 'Clermont', lon: 3.08, lat: 45.78, anchors: [[2.45, 44.93], [3.88, 45.04], [3.43, 46.13]], owner1667: 'france', owner1836: 'france', zone: 'mainland', radiusScale: 0.92 },
  { name: 'Lyonnais', capitalName: 'Lyon', lon: 4.84, lat: 45.76, anchors: [[4.39, 45.44], [4.07, 46.04], [4.87, 45.52]], owner1667: 'france', owner1836: 'france', zone: 'mainland', isHubCity: true, radiusScale: 0.82 },
  { name: 'Dauphiné', capitalName: 'Grenoble', lon: 5.72, lat: 45.19, anchors: [[4.89, 44.93], [6.08, 44.56], [4.60, 44.74]], owner1667: 'france', owner1836: 'france', zone: 'mainland', radiusScale: 0.90 },
  { name: 'Savoy', capitalName: 'Chambéry', lon: 5.92, lat: 45.56, anchors: [[6.13, 45.90], [6.48, 46.37], [6.55, 45.45]], owner1667: 'savoy', owner1836: 'savoy', zone: 'mainland', radiusScale: 0.80 },
  { name: 'Aquitaine', capitalName: 'Bordeaux', lon: -0.58, lat: 44.84, anchors: [[0.48, 44.85], [0.62, 44.20]], owner1667: 'france', owner1836: 'france', zone: 'mainland', radiusScale: 0.94 },
  { name: 'Périgord & Quercy', capitalName: 'Périgueux', lon: 0.72, lat: 45.18, anchors: [[1.44, 44.45], [1.35, 44.02]], owner1667: 'france', owner1836: 'france', zone: 'mainland', radiusScale: 0.88 },
  { name: 'Gascony & Béarn', capitalName: 'Bayonne', lon: -1.48, lat: 43.49, anchors: [[-0.37, 43.30], [0.59, 43.65], [0.08, 43.23], [-0.50, 43.89]], owner1667: 'france', owner1836: 'france', zone: 'mainland', radiusScale: 0.95 },
  { name: 'Upper Languedoc', capitalName: 'Toulouse', lon: 1.44, lat: 43.60, anchors: [[2.15, 43.93], [2.57, 44.35], [1.61, 42.97], [2.35, 43.21]], owner1667: 'france', owner1836: 'france', zone: 'mainland', radiusScale: 0.94 },
  { name: 'Roussillon', capitalName: 'Perpignan', lon: 2.89, lat: 42.70, anchors: [[3.00, 43.18], [2.24, 43.05]], owner1667: 'france', owner1836: 'france', zone: 'mainland', radiusScale: 0.78 },
  { name: 'Lower Languedoc', capitalName: 'Montpellier', lon: 3.88, lat: 43.61, anchors: [[4.36, 43.84], [3.21, 43.34], [3.50, 44.52]], owner1667: 'france', owner1836: 'france', zone: 'mainland', radiusScale: 0.92 },
  { name: 'Provence', capitalName: 'Marseille', lon: 5.37, lat: 43.30, anchors: [[5.45, 43.53], [5.93, 43.12], [4.81, 43.95], [6.24, 44.09]], owner1667: 'france', owner1836: 'france', zone: 'mainland', isHubCity: true, radiusScale: 0.92 },
  { name: 'County of Nice', capitalName: 'Nice', lon: 7.26, lat: 43.71, anchors: [[7.02, 43.55], [7.42, 43.92]], owner1667: 'savoy', owner1836: 'savoy', zone: 'mainland', radiusScale: 0.68 },
  { name: 'Corsica', capitalName: 'Ajaccio', lon: 8.74, lat: 41.92, anchors: [[9.45, 42.70], [9.15, 42.15]], owner1667: 'genoa', owner1836: 'france', zone: 'corsica' },

  // ============================================================================
  // 3. LOW COUNTRIES (10 Historic Provinces — NO Modern Belgium/NL Split!)
  // ============================================================================
  { name: 'Holland', capitalName: 'Holland', lon: 4.90, lat: 52.37, anchors: [[4.48, 51.92], [4.30, 52.07], [4.64, 52.38], [4.75, 52.63], [4.49, 52.16]], owner1667: 'dutch', owner1836: 'dutch', zone: 'mainland', isHubCity: true, radiusScale: 0.80 },
  { name: 'Zeeland', capitalName: 'Middelburg', lon: 3.61, lat: 51.50, anchors: [[3.85, 51.58], [4.28, 51.55], [4.67, 51.81]], owner1667: 'dutch', owner1836: 'dutch', zone: 'mainland', radiusScale: 0.72 },
  { name: 'Utrecht & North Brabant', capitalName: 'Utrecht', lon: 5.12, lat: 52.09, anchors: [[4.77, 51.59], [5.47, 51.44], [5.09, 51.56]], owner1667: 'dutch', owner1836: 'dutch', zone: 'mainland', radiusScale: 0.78 },
  { name: 'Gelderland & Overijssel', capitalName: 'Arnhem', lon: 5.91, lat: 51.98, anchors: [[5.85, 51.84], [6.10, 52.51], [6.16, 52.25]], owner1667: 'dutch', owner1836: 'dutch', zone: 'mainland', radiusScale: 0.80 },
  { name: 'Friesland & Groningen', capitalName: 'Leeuwarden', lon: 5.79, lat: 53.20, anchors: [[6.57, 53.22], [6.48, 52.85]], owner1667: 'dutch', owner1836: 'dutch', zone: 'mainland', radiusScale: 0.85 },
  { name: 'Flanders', capitalName: 'Ghent', lon: 3.72, lat: 51.05, anchors: [[3.22, 51.21], [3.26, 50.83], [2.88, 50.85]], owner1667: 'spain', owner1836: 'dutch', zone: 'mainland', isHubCity: true, radiusScale: 0.76 },
  { name: 'Brabant', capitalName: 'Brussels', lon: 4.35, lat: 50.85, anchors: [[4.40, 51.22], [4.70, 50.88], [4.48, 51.03]], owner1667: 'spain', owner1836: 'dutch', zone: 'mainland', isHubCity: true, radiusScale: 0.76 },
  { name: 'Hainaut & Namur', capitalName: 'Mons', lon: 3.95, lat: 50.45, anchors: [[4.87, 50.47], [4.44, 50.41], [3.39, 50.61]], owner1667: 'spain', owner1836: 'dutch', zone: 'mainland', radiusScale: 0.76 },
  { name: 'Liège & Limburg', capitalName: 'Liège', lon: 5.57, lat: 50.63, anchors: [[5.69, 50.85], [5.86, 50.59], [5.40, 50.95]], owner1667: 'spain', owner1836: 'dutch', zone: 'mainland', radiusScale: 0.76 },
  { name: 'Luxembourg', capitalName: 'Luxembourg', lon: 6.13, lat: 49.61, anchors: [[5.82, 49.68], [5.62, 50.00], [6.12, 49.98]], owner1667: 'spain', owner1836: 'dutch', zone: 'mainland', radiusScale: 0.76 },

  // ============================================================================
  // 4. GERMANY / HOLY ROMAN EMPIRE & PRUSSIA (28 Territorial States, excl. 3 Free Cities)
  // ============================================================================
  { name: 'Holstein', capitalName: 'Kiel', lon: 10.13, lat: 54.32, anchors: [[9.80, 53.70], [9.66, 54.30], [9.05, 54.48]], owner1667: 'denmark', owner1836: 'denmark', zone: 'mainland', radiusScale: 0.82 },
  { name: 'Schleswig', capitalName: 'Schleswig', lon: 9.55, lat: 54.52, anchors: [[9.43, 54.79], [9.47, 55.20]], owner1667: 'denmark', owner1836: 'denmark', zone: 'mainland', radiusScale: 0.78 },
  { name: 'Mecklenburg', capitalName: 'Schwerin', lon: 11.42, lat: 53.62, anchors: [[12.10, 54.09], [11.46, 53.89], [13.26, 53.56]], owner1667: 'sweden', owner1836: 'prussia', zone: 'mainland', radiusScale: 0.88 },
  { name: 'Western Pomerania', capitalName: 'Stettin', lon: 14.55, lat: 53.43, anchors: [[13.08, 54.31], [13.38, 54.09], [13.86, 53.31]], owner1667: 'sweden', owner1836: 'prussia', zone: 'mainland', radiusScale: 0.90 },
  { name: 'Farther Pomerania', capitalName: 'Kolberg', lon: 15.58, lat: 54.18, anchors: [[16.18, 54.19], [17.03, 54.46], [17.75, 54.54]], owner1667: 'prussia', owner1836: 'prussia', zone: 'mainland', radiusScale: 0.95 },
  { name: 'Bremen-Verden', capitalName: 'Bremen', lon: 8.80, lat: 53.08, anchors: [[9.48, 53.60], [8.58, 53.54]], owner1667: 'sweden', owner1836: 'prussia', zone: 'mainland', isHubCity: true, radiusScale: 0.80 },
  { name: 'East Frisia & Oldenburg', capitalName: 'Oldenburg', lon: 8.21, lat: 53.14, anchors: [[7.21, 53.37], [7.60, 53.15]], owner1667: 'prussia', owner1836: 'prussia', zone: 'mainland', radiusScale: 0.82 },
  { name: 'Hanover', capitalName: 'Hanover', lon: 9.73, lat: 52.38, anchors: [[10.08, 52.62], [10.41, 53.25], [9.95, 52.15], [9.93, 51.53]], owner1667: 'prussia', owner1836: 'prussia', zone: 'mainland', radiusScale: 0.90 },
  { name: 'Brunswick & Magdeburg', capitalName: 'Magdeburg', lon: 11.63, lat: 52.13, anchors: [[10.52, 52.27], [11.05, 51.89], [11.86, 52.61], [10.43, 51.91]], owner1667: 'prussia', owner1836: 'prussia', zone: 'mainland', radiusScale: 0.88 },
  { name: 'Brandenburg', capitalName: 'Berlin', lon: 13.40, lat: 52.52, anchors: [[13.06, 52.40], [12.56, 52.41], [12.80, 52.92], [14.55, 52.35]], owner1667: 'prussia', owner1836: 'prussia', zone: 'mainland', isHubCity: true, radiusScale: 0.95 },
  { name: 'Neumark', capitalName: 'Küstrin', lon: 14.95, lat: 52.65, anchors: [[15.23, 52.73], [15.51, 51.94], [15.85, 53.15]], owner1667: 'prussia', owner1836: 'prussia', zone: 'mainland', radiusScale: 0.88 },
  { name: 'Westphalia', capitalName: 'Münster', lon: 7.63, lat: 51.96, anchors: [[8.05, 52.28], [8.53, 52.02], [8.75, 51.72], [8.92, 52.29]], owner1667: 'prussia', owner1836: 'prussia', zone: 'mainland', radiusScale: 0.88 },
  { name: 'Ruhr & Cleves', capitalName: 'Dortmund', lon: 7.47, lat: 51.51, anchors: [[7.01, 51.46], [6.76, 51.43], [6.56, 51.33], [7.15, 51.26]], owner1667: 'prussia', owner1836: 'prussia', zone: 'mainland', radiusScale: 0.78 },
  { name: 'Lower Rhineland', capitalName: 'Cologne', lon: 6.96, lat: 50.94, anchors: [[6.78, 51.23], [6.08, 50.78], [7.10, 50.73], [8.02, 50.87]], owner1667: 'prussia', owner1836: 'prussia', zone: 'mainland', isHubCity: true, radiusScale: 0.82 },
  { name: 'Middle Rhineland', capitalName: 'Trier', lon: 6.64, lat: 49.76, anchors: [[7.60, 50.36], [7.00, 49.24], [7.77, 49.44]], owner1667: 'bavaria', owner1836: 'prussia', zone: 'mainland', radiusScale: 0.84 },
  { name: 'Electoral Mainz', capitalName: 'Mainz', lon: 8.25, lat: 50.00, anchors: [[8.24, 50.08], [8.65, 49.87], [8.36, 49.63], [9.15, 49.97]], owner1667: 'bavaria', owner1836: 'prussia', zone: 'mainland', radiusScale: 0.72 },
  { name: 'Hesse', capitalName: 'Kassel', lon: 9.48, lat: 51.31, anchors: [[8.77, 50.81], [8.68, 50.58], [9.68, 50.55], [8.94, 50.13]], owner1667: 'saxony', owner1836: 'prussia', zone: 'mainland', radiusScale: 0.85 },
  { name: 'Thuringia', capitalName: 'Erfurt', lon: 11.03, lat: 50.98, anchors: [[11.33, 50.98], [11.59, 50.93], [10.70, 50.95], [12.08, 50.88]], owner1667: 'saxony', owner1836: 'saxony', zone: 'mainland', radiusScale: 0.84 },
  { name: 'Anhalt & Wittenberg', capitalName: 'Halle', lon: 11.97, lat: 51.48, anchors: [[12.24, 51.83], [12.64, 51.87]], owner1667: 'saxony', owner1836: 'prussia', zone: 'mainland', radiusScale: 0.82 },
  { name: 'Lusatia', capitalName: 'Cottbus', lon: 14.33, lat: 51.76, anchors: [[14.42, 51.18], [14.99, 51.15]], owner1667: 'saxony', owner1836: 'prussia', zone: 'mainland', radiusScale: 0.82 },
  { name: 'Saxony', capitalName: 'Dresden', lon: 13.74, lat: 51.05, anchors: [[12.37, 51.34], [12.92, 50.83], [12.49, 50.72]], owner1667: 'saxony', owner1836: 'saxony', zone: 'mainland', isHubCity: true, radiusScale: 0.86 },
  { name: 'Baden & Palatinate', capitalName: 'Heidelberg', lon: 8.69, lat: 49.40, anchors: [[8.47, 49.49], [8.40, 49.01], [7.85, 48.00], [7.95, 48.47]], owner1667: 'bavaria', owner1836: 'bavaria', zone: 'mainland', radiusScale: 0.85 },
  { name: 'Württemberg', capitalName: 'Stuttgart', lon: 9.18, lat: 48.78, anchors: [[9.05, 48.52], [9.22, 49.14], [8.70, 48.89], [9.61, 47.78]], owner1667: 'bavaria', owner1836: 'bavaria', zone: 'mainland', radiusScale: 0.84 },
  { name: 'Swabia', capitalName: 'Augsburg', lon: 10.90, lat: 48.37, anchors: [[9.99, 48.40], [10.31, 47.73], [10.50, 48.20]], owner1667: 'bavaria', owner1836: 'bavaria', zone: 'mainland', isHubCity: true, radiusScale: 0.82 },
  { name: 'Lower Franconia', capitalName: 'Würzburg', lon: 9.95, lat: 49.79, anchors: [[10.23, 50.05], [10.90, 49.89], [10.96, 50.26]], owner1667: 'bavaria', owner1836: 'bavaria', zone: 'mainland', radiusScale: 0.82 },
  { name: 'Franconia', capitalName: 'Nuremberg', lon: 11.08, lat: 49.45, anchors: [[10.57, 49.30], [10.90, 49.89]], owner1667: 'bavaria', owner1836: 'bavaria', zone: 'mainland', isHubCity: true, radiusScale: 0.80 },
  { name: 'Upper Palatinate', capitalName: 'Amberg', lon: 11.86, lat: 49.45, anchors: [[11.58, 49.95], [12.16, 49.68]], owner1667: 'bavaria', owner1836: 'bavaria', zone: 'mainland', radiusScale: 0.80 },
  { name: 'Upper Bavaria', capitalName: 'Munich', lon: 11.58, lat: 48.14, anchors: [[12.13, 47.86], [11.75, 48.40], [11.43, 48.76]], owner1667: 'bavaria', owner1836: 'bavaria', zone: 'mainland', isHubCity: true, radiusScale: 0.86 },
  { name: 'Lower Bavaria', capitalName: 'Regensburg', lon: 12.10, lat: 49.01, anchors: [[13.43, 48.57], [12.15, 48.54], [12.57, 48.88]], owner1667: 'bavaria', owner1836: 'bavaria', zone: 'mainland', radiusScale: 0.84 },
  { name: 'Lower Silesia', capitalName: 'Breslau', lon: 17.04, lat: 51.11, anchors: [[16.16, 51.21], [16.08, 51.66], [14.99, 51.15]], owner1667: 'austria', owner1836: 'prussia', zone: 'mainland', radiusScale: 0.92 },
  { name: 'Upper Silesia', capitalName: 'Oppeln', lon: 17.92, lat: 50.67, anchors: [[16.65, 50.44], [18.21, 50.09], [17.90, 49.94]], owner1667: 'austria', owner1836: 'prussia', zone: 'mainland', radiusScale: 0.85 },

  // ============================================================================
  // 5. SWITZERLAND (4 Cantonal Regions, excl. Geneva)
  // ============================================================================
  { name: 'Zürich', capitalName: 'Zurich', lon: 8.54, lat: 47.37, anchors: [[8.72, 47.50], [9.38, 47.42], [8.63, 47.70]], owner1667: 'switzerland', owner1836: 'switzerland', zone: 'mainland', isHubCity: true, radiusScale: 0.72 },
  { name: 'Basel & Bern', capitalName: 'Bern', lon: 7.45, lat: 46.95, anchors: [[7.59, 47.56], [7.54, 47.21], [7.15, 46.81], [6.93, 46.99]], owner1667: 'switzerland', owner1836: 'switzerland', zone: 'mainland', isHubCity: true, radiusScale: 0.78 },
  { name: 'Vaud & Valais', capitalName: 'Lausanne', lon: 6.63, lat: 46.52, anchors: [[6.24, 46.39], [7.36, 46.23], [7.63, 46.76]], owner1667: 'switzerland', owner1836: 'switzerland', zone: 'mainland', radiusScale: 0.74 },
  { name: 'Grisons & Ticino', capitalName: 'Chur', lon: 9.53, lat: 46.85, anchors: [[8.31, 47.05], [8.95, 46.00], [9.02, 46.19]], owner1667: 'switzerland', owner1836: 'switzerland', zone: 'mainland', radiusScale: 0.82 },

  // ============================================================================
  // 6. HABSBURG CROWNLANDS: AUSTRIA, BOHEMIA, MORAVIA, SLOVENIA (12 States)
  // ============================================================================
  { name: 'Lower Austria', capitalName: 'Vienna', lon: 16.37, lat: 48.21, anchors: [[15.63, 48.20], [15.60, 48.41], [16.24, 47.81], [16.53, 47.85]], owner1667: 'austria', owner1836: 'austria', zone: 'mainland', isHubCity: true, radiusScale: 0.85 },
  { name: 'Upper Austria', capitalName: 'Linz', lon: 14.29, lat: 48.31, anchors: [[14.42, 48.04], [14.03, 48.16]], owner1667: 'austria', owner1836: 'austria', zone: 'mainland', radiusScale: 0.80 },
  { name: 'Salzburg', capitalName: 'Salzburg', lon: 13.05, lat: 47.80, anchors: [[13.25, 47.35], [12.80, 47.45]], owner1667: 'austria', owner1836: 'austria', zone: 'mainland', radiusScale: 0.76 },
  { name: 'Tyrol', capitalName: 'Innsbruck', lon: 11.40, lat: 47.26, anchors: [[9.75, 47.50], [12.17, 47.58], [11.35, 46.50], [11.12, 46.07]], owner1667: 'austria', owner1836: 'austria', zone: 'mainland', radiusScale: 0.90 },
  { name: 'Styria', capitalName: 'Graz', lon: 15.44, lat: 47.07, anchors: [[15.09, 47.38], [15.65, 46.56]], owner1667: 'austria', owner1836: 'austria', zone: 'mainland', radiusScale: 0.86 },
  { name: 'Carinthia', capitalName: 'Klagenfurt', lon: 14.31, lat: 46.62, anchors: [[13.85, 46.61], [12.77, 46.83]], owner1667: 'austria', owner1836: 'austria', zone: 'mainland', radiusScale: 0.82 },
  { name: 'Carniola & Littoral', capitalName: 'Ljubljana', lon: 14.51, lat: 46.06, anchors: [[13.78, 45.65], [13.62, 45.94], [15.26, 46.23], [14.36, 46.24]], owner1667: 'austria', owner1836: 'austria', zone: 'mainland', radiusScale: 0.82 },
  { name: 'Central Bohemia', capitalName: 'Prague', lon: 14.44, lat: 50.08, anchors: [[14.03, 50.66], [14.47, 48.97]], owner1667: 'austria', owner1836: 'austria', zone: 'mainland', isHubCity: true, radiusScale: 0.84 },
  { name: 'Western Bohemia', capitalName: 'Pilsen', lon: 13.38, lat: 49.74, anchors: [[12.87, 50.23], [13.50, 49.30]], owner1667: 'austria', owner1836: 'austria', zone: 'mainland', radiusScale: 0.82 },
  { name: 'Eastern Bohemia', capitalName: 'Hradec', lon: 15.83, lat: 50.21, anchors: [[15.06, 50.77], [15.78, 50.04], [15.59, 49.40]], owner1667: 'austria', owner1836: 'austria', zone: 'mainland', radiusScale: 0.84 },
  { name: 'Moravia', capitalName: 'Brno', lon: 16.61, lat: 49.20, anchors: [[17.25, 49.59], [16.05, 48.86], [18.29, 49.82]], owner1667: 'austria', owner1836: 'austria', zone: 'mainland', radiusScale: 0.88 },

  // ============================================================================
  // 7. ITALY (19 Territorial States, excl. Venice, Genoa, Lucca, Malta)
  // ============================================================================
  { name: 'Piedmont', capitalName: 'Turin', lon: 7.68, lat: 45.07, anchors: [[7.32, 45.74], [8.20, 44.90], [8.42, 45.32], [8.05, 45.57]], owner1667: 'savoy', owner1836: 'savoy', zone: 'mainland', isHubCity: true, radiusScale: 0.86 },
  { name: 'Montferrat & Cuneo', capitalName: 'Cuneo', lon: 7.55, lat: 44.39, anchors: [[8.62, 44.91], [8.04, 44.70], [7.83, 44.39]], owner1667: 'savoy', owner1836: 'savoy', zone: 'mainland', radiusScale: 0.78 },
  { name: 'Liguria', capitalName: 'Savona', lon: 8.48, lat: 44.31, anchors: [[7.77, 43.82], [9.33, 44.32], [9.82, 44.10], [8.79, 44.76]], owner1667: 'genoa', owner1836: 'savoy', zone: 'mainland', radiusScale: 0.74 },
  { name: 'Lombardy', capitalName: 'Milan', lon: 9.19, lat: 45.46, anchors: [[9.08, 45.81], [9.16, 45.18], [8.62, 45.45], [9.50, 45.31], [9.87, 46.17]], owner1667: 'spain', owner1836: 'austria', zone: 'mainland', isHubCity: true, radiusScale: 0.82 },
  { name: 'Mantua & Cremona', capitalName: 'Mantua', lon: 10.79, lat: 45.16, anchors: [[10.02, 45.13], [9.69, 45.36]], owner1667: 'spain', owner1836: 'austria', zone: 'mainland', radiusScale: 0.72 },
  { name: 'Western Terraferma', capitalName: 'Verona', lon: 10.99, lat: 45.44, anchors: [[10.22, 45.54], [9.67, 45.70], [11.55, 45.55]], owner1667: 'venice', owner1836: 'austria', zone: 'mainland', radiusScale: 0.80 },
  { name: 'Veneto', capitalName: 'Padua', lon: 11.88, lat: 45.41, anchors: [[12.18, 45.55], [12.22, 45.19], [12.25, 45.72], [11.79, 45.07], [12.66, 45.55]], owner1667: 'venice', owner1836: 'austria', zone: 'mainland', radiusScale: 0.78 },
  { name: 'Friuli', capitalName: 'Udine', lon: 13.23, lat: 46.06, anchors: [[12.22, 46.14], [12.66, 45.96], [13.43, 46.09]], owner1667: 'venice', owner1836: 'austria', zone: 'mainland', radiusScale: 0.80 },
  { name: 'Emilia', capitalName: 'Parma', lon: 10.33, lat: 44.80, anchors: [[9.69, 45.05], [10.63, 44.70], [10.92, 44.65]], owner1667: 'papal', owner1836: 'papal', zone: 'mainland', radiusScale: 0.80 },
  { name: 'Romagna', capitalName: 'Bologna', lon: 11.34, lat: 44.50, anchors: [[11.62, 44.84], [12.20, 44.42], [12.57, 44.06], [12.04, 44.22]], owner1667: 'papal', owner1836: 'papal', zone: 'mainland', radiusScale: 0.84 },
  { name: 'Tuscany', capitalName: 'Florence', lon: 11.25, lat: 43.77, anchors: [[10.40, 43.71], [10.31, 43.55], [10.92, 43.93], [11.33, 43.32], [11.88, 43.46], [11.11, 42.76]], owner1667: 'tuscany', owner1836: 'tuscany', zone: 'mainland', isHubCity: true, radiusScale: 0.92 },
  { name: 'Marche', capitalName: 'Ancona', lon: 13.52, lat: 43.62, anchors: [[12.91, 43.91], [13.45, 43.30], [13.57, 42.85]], owner1667: 'papal', owner1836: 'papal', zone: 'mainland', radiusScale: 0.82 },
  { name: 'Umbria', capitalName: 'Perugia', lon: 12.39, lat: 43.11, anchors: [[12.65, 42.56], [12.74, 42.74], [12.70, 42.95]], owner1667: 'papal', owner1836: 'papal', zone: 'mainland', radiusScale: 0.80 },
  { name: 'Lazio', capitalName: 'Rome', lon: 12.50, lat: 41.90, anchors: [[12.11, 42.42], [12.86, 42.40], [11.79, 42.09], [13.35, 41.64]], owner1667: 'papal', owner1836: 'papal', zone: 'mainland', isHubCity: true, radiusScale: 0.86 },
  { name: 'Abruzzo & Molise', capitalName: "L'Aquila", lon: 13.40, lat: 42.35, anchors: [[14.21, 42.46], [14.66, 41.56], [13.93, 42.05]], owner1667: 'spain', owner1836: 'savoy', zone: 'mainland', radiusScale: 0.86 },
  { name: 'Campania', capitalName: 'Naples', lon: 14.27, lat: 40.85, anchors: [[14.77, 40.68], [14.78, 41.13], [14.22, 41.12], [13.57, 41.21]], owner1667: 'spain', owner1836: 'savoy', zone: 'mainland', isHubCity: true, radiusScale: 0.86 },
  { name: 'Apulia', capitalName: 'Bari', lon: 16.87, lat: 41.12, anchors: [[15.55, 41.46], [17.94, 40.63], [17.24, 40.47], [18.17, 40.35]], owner1667: 'spain', owner1836: 'savoy', zone: 'mainland', radiusScale: 0.94 },
  { name: 'Basilicata', capitalName: 'Potenza', lon: 15.80, lat: 40.64, anchors: [[16.60, 40.67], [15.65, 40.99]], owner1667: 'spain', owner1836: 'savoy', zone: 'mainland', radiusScale: 0.82 },
  { name: 'Calabria', capitalName: 'Cosenza', lon: 16.25, lat: 39.30, anchors: [[16.59, 38.91], [15.65, 38.11], [17.13, 39.08]], owner1667: 'spain', owner1836: 'savoy', zone: 'mainland', radiusScale: 0.94 },
  { name: 'Western Sicily', capitalName: 'Palermo', lon: 13.36, lat: 38.12, anchors: [[12.51, 38.02], [13.58, 37.31], [14.06, 37.49]], owner1667: 'spain', owner1836: 'savoy', zone: 'sicily', radiusScale: 1.00 },
  { name: 'Eastern Sicily', capitalName: 'Messina', lon: 15.55, lat: 38.19, anchors: [[15.08, 37.50], [15.29, 37.08], [14.72, 36.93]], owner1667: 'spain', owner1836: 'savoy', zone: 'sicily', radiusScale: 1.00 },
  { name: 'Sardinia', capitalName: 'Cagliari', lon: 9.12, lat: 39.22, anchors: [[8.56, 40.73], [8.60, 39.90], [9.33, 40.32]], owner1667: 'spain', owner1836: 'savoy', zone: 'sardinia' },

  // ============================================================================
  // 8. IBERIA — SPAIN & PORTUGAL (22 Historic Kingdoms & Provinces)
  // ============================================================================
  { name: 'Lisbon', capitalName: 'Lisbon', lon: -9.14, lat: 38.72, anchors: [[-8.89, 38.52], [-8.69, 39.24]], owner1667: 'portugal', owner1836: 'portugal', zone: 'mainland', isHubCity: true, radiusScale: 0.85 },
  { name: 'Minho & Douro', capitalName: 'Porto', lon: -8.61, lat: 41.15, anchors: [[-8.42, 41.55], [-6.76, 41.81]], owner1667: 'portugal', owner1836: 'portugal', zone: 'mainland', radiusScale: 0.90 },
  { name: 'Beira', capitalName: 'Coimbra', lon: -8.41, lat: 40.21, anchors: [[-7.91, 40.66], [-7.27, 40.54]], owner1667: 'portugal', owner1836: 'portugal', zone: 'mainland', radiusScale: 0.88 },
  { name: 'Alentejo', capitalName: 'Évora', lon: -7.91, lat: 38.57, anchors: [[-7.86, 38.01]], owner1667: 'portugal', owner1836: 'portugal', zone: 'mainland', radiusScale: 0.88 },
  { name: 'Algarve', capitalName: 'Faro', lon: -7.93, lat: 37.02, anchors: [[-8.55, 37.12]], owner1667: 'portugal', owner1836: 'portugal', zone: 'mainland', radiusScale: 0.82 },
  { name: 'Galicia', capitalName: 'Coruña', lon: -8.40, lat: 43.36, anchors: [[-8.54, 42.88], [-8.72, 42.24], [-7.56, 43.01]], owner1667: 'spain', owner1836: 'spain', zone: 'mainland', radiusScale: 0.92 },
  { name: 'Asturias & Cantabria', capitalName: 'Oviedo', lon: -5.85, lat: 43.36, anchors: [[-5.66, 43.54], [-3.80, 43.46]], owner1667: 'spain', owner1836: 'spain', zone: 'mainland', radiusScale: 0.88 },
  { name: 'Basque Country', capitalName: 'Bilbao', lon: -2.93, lat: 43.26, anchors: [[-1.98, 43.32], [-2.67, 42.85]], owner1667: 'spain', owner1836: 'spain', zone: 'mainland', radiusScale: 0.80 },
  { name: 'Navarre', capitalName: 'Pamplona', lon: -1.65, lat: 42.82, anchors: [[-2.45, 42.47]], owner1667: 'spain', owner1836: 'spain', zone: 'mainland', radiusScale: 0.82 },
  { name: 'León', capitalName: 'León', lon: -5.57, lat: 42.60, anchors: [[-5.66, 40.97], [-5.75, 41.50]], owner1667: 'spain', owner1836: 'spain', zone: 'mainland', radiusScale: 1.00 },
  { name: 'Old Castile', capitalName: 'Burgos', lon: -3.70, lat: 42.34, anchors: [[-4.72, 41.65], [-4.53, 42.01], [-4.12, 40.95], [-2.47, 41.76]], owner1667: 'spain', owner1836: 'spain', zone: 'mainland', radiusScale: 1.04 },
  { name: 'New Castile', capitalName: 'Madrid', lon: -3.70, lat: 40.42, anchors: [[-4.02, 39.86], [-3.16, 40.63], [-4.70, 40.66]], owner1667: 'spain', owner1836: 'spain', zone: 'mainland', isHubCity: true, radiusScale: 0.98 },
  { name: 'La Mancha', capitalName: 'Toledo', lon: -3.50, lat: 39.42, anchors: [[-2.13, 40.07], [-3.93, 38.99], [-1.86, 38.99]], owner1667: 'spain', owner1836: 'spain', zone: 'mainland', radiusScale: 1.00 },
  { name: 'Extremadura', capitalName: 'Badajoz', lon: -6.97, lat: 38.88, anchors: [[-6.37, 39.48], [-6.34, 38.92], [-6.09, 40.03]], owner1667: 'spain', owner1836: 'spain', zone: 'mainland', radiusScale: 1.00 },
  { name: 'Aragon', capitalName: 'Zaragoza', lon: -0.88, lat: 41.65, anchors: [[-0.41, 42.14], [-1.11, 40.35]], owner1667: 'spain', owner1836: 'spain', zone: 'mainland', radiusScale: 1.04 },
  { name: 'Catalonia', capitalName: 'Barcelona', lon: 2.17, lat: 41.39, anchors: [[2.82, 41.98], [0.62, 41.62], [1.25, 41.12]], owner1667: 'spain', owner1836: 'spain', zone: 'mainland', isHubCity: true, radiusScale: 0.92 },
  { name: 'Valencia', capitalName: 'Valencia', lon: -0.38, lat: 39.47, anchors: [[-0.48, 38.35], [-0.05, 39.99], [0.52, 40.81]], owner1667: 'spain', owner1836: 'spain', zone: 'mainland', radiusScale: 0.92 },
  { name: 'Murcia', capitalName: 'Murcia', lon: -1.13, lat: 37.99, anchors: [[-0.99, 37.60], [-1.65, 38.25]], owner1667: 'spain', owner1836: 'spain', zone: 'mainland', radiusScale: 0.86 },
  { name: 'Western Andalusia', capitalName: 'Seville', lon: -5.98, lat: 37.39, anchors: [[-6.29, 36.53], [-6.95, 37.26], [-5.35, 36.14], [-6.13, 36.69]], owner1667: 'spain', owner1836: 'spain', zone: 'mainland', radiusScale: 0.95 },
  { name: 'Córdoba & Jaén', capitalName: 'Córdoba', lon: -4.78, lat: 37.88, anchors: [[-3.79, 37.77]], owner1667: 'spain', owner1836: 'spain', zone: 'mainland', radiusScale: 0.90 },
  { name: 'Granada', capitalName: 'Granada', lon: -3.60, lat: 37.18, anchors: [[-4.42, 36.72], [-2.46, 36.84]], owner1667: 'spain', owner1836: 'spain', zone: 'mainland', radiusScale: 0.92 },
  { name: 'Balearic Islands', capitalName: 'Palma', lon: 2.65, lat: 39.57, anchors: [[1.43, 38.91], [4.26, 39.89]], owner1667: 'spain', owner1836: 'spain', zone: 'balearics' },

  // ============================================================================
  // 9. BRITISH ISLES (20 Historic Regions)
  // ============================================================================
  { name: 'Home Counties', capitalName: 'London', lon: -0.13, lat: 51.51, anchors: [[-0.57, 51.24], [-0.97, 51.45], [-0.47, 52.14], [-1.26, 51.75]], owner1667: 'england', owner1836: 'england', zone: 'britain', isHubCity: true, radiusScale: 0.85 },
  { name: 'Kent & Sussex', capitalName: 'Canterbury', lon: 1.08, lat: 51.28, anchors: [[1.31, 51.13], [-0.14, 50.82], [0.52, 51.27]], owner1667: 'england', owner1836: 'england', zone: 'britain', radiusScale: 0.80 },
  { name: 'Wessex', capitalName: 'Winchester', lon: -1.31, lat: 51.06, anchors: [[-1.09, 50.82], [-1.79, 51.07], [-2.44, 50.71]], owner1667: 'england', owner1836: 'england', zone: 'britain', radiusScale: 0.85 },
  { name: 'Devon', capitalName: 'Exeter', lon: -3.53, lat: 50.72, anchors: [[-4.14, 50.38]], owner1667: 'england', owner1836: 'england', zone: 'britain', radiusScale: 0.84 },
  { name: 'Cornwall', capitalName: 'Truro', lon: -5.05, lat: 50.26, anchors: [[-4.72, 50.45]], owner1667: 'england', owner1836: 'england', zone: 'britain', radiusScale: 0.84 },
  { name: 'West Country', capitalName: 'Bristol', lon: -2.59, lat: 51.45, anchors: [[-2.36, 51.38], [-2.24, 51.86], [-3.10, 51.01]], owner1667: 'england', owner1836: 'england', zone: 'britain', radiusScale: 0.82 },
  { name: 'East Anglia', capitalName: 'Norwich', lon: 1.30, lat: 52.63, anchors: [[0.12, 52.21], [1.15, 52.06], [0.90, 51.89], [0.40, 52.75]], owner1667: 'england', owner1836: 'england', zone: 'britain', radiusScale: 0.90 },
  { name: 'Lincolnshire', capitalName: 'Lincoln', lon: -0.54, lat: 53.23, anchors: [[-0.24, 52.57], [-0.05, 53.00]], owner1667: 'england', owner1836: 'england', zone: 'britain', radiusScale: 0.84 },
  { name: 'East Midlands', capitalName: 'Leicester', lon: -1.13, lat: 52.64, anchors: [[-1.15, 52.95], [-0.90, 52.24], [-1.47, 52.92]], owner1667: 'england', owner1836: 'england', zone: 'britain', radiusScale: 0.84 },
  { name: 'West Midlands', capitalName: 'Birmingham', lon: -1.89, lat: 52.48, anchors: [[-2.22, 52.19], [-2.75, 52.71], [-2.72, 52.06], [-1.51, 52.41], [-2.12, 52.81]], owner1667: 'england', owner1836: 'england', zone: 'britain', radiusScale: 0.86 },
  { name: 'Lancashire & Cheshire', capitalName: 'Manchester', lon: -2.24, lat: 53.48, anchors: [[-2.99, 53.41], [-2.89, 53.19], [-2.80, 54.05], [-2.70, 53.76]], owner1667: 'england', owner1836: 'england', zone: 'britain', radiusScale: 0.86 },
  { name: 'Yorkshire', capitalName: 'York', lon: -1.08, lat: 53.96, anchors: [[-1.55, 53.80], [-1.47, 53.38], [-0.34, 53.75], [-0.40, 54.28]], owner1667: 'england', owner1836: 'england', zone: 'britain', radiusScale: 0.90 },
  { name: 'Northumbria', capitalName: 'Newcastle', lon: -1.62, lat: 54.98, anchors: [[-1.58, 54.78], [-2.93, 54.90], [-2.00, 55.77]], owner1667: 'england', owner1836: 'england', zone: 'britain', radiusScale: 0.95 },
  { name: 'South Wales', capitalName: 'Cardiff', lon: -3.18, lat: 51.48, anchors: [[-3.94, 51.62], [-4.31, 51.86], [-3.39, 51.95]], owner1667: 'england', owner1836: 'england', zone: 'britain', radiusScale: 0.84 },
  { name: 'North Wales', capitalName: 'Caernarfon', lon: -4.27, lat: 53.14, anchors: [[-4.08, 52.42], [-2.99, 53.05]], owner1667: 'england', owner1836: 'england', zone: 'britain', radiusScale: 0.85 },
  { name: 'Scottish Lowlands', capitalName: 'Edinburgh', lon: -3.19, lat: 55.95, anchors: [[-4.25, 55.86], [-3.61, 55.07], [-3.94, 56.12], [-4.63, 55.46]], owner1667: 'england', owner1836: 'england', zone: 'britain', radiusScale: 0.96 },
  { name: 'Aberdeenshire & Fife', capitalName: 'Aberdeen', lon: -2.10, lat: 57.15, anchors: [[-2.97, 56.46], [-3.43, 56.40], [-3.31, 57.65]], owner1667: 'england', owner1836: 'england', zone: 'britain', radiusScale: 0.95 },
  { name: 'Scottish Highlands', capitalName: 'Inverness', lon: -4.22, lat: 57.48, anchors: [[-5.47, 56.41], [-3.09, 58.44], [-5.10, 57.80]], owner1667: 'england', owner1836: 'england', zone: 'britain', radiusScale: 1.15 },
  { name: 'Leinster', capitalName: 'Dublin', lon: -6.26, lat: 53.35, anchors: [[-7.25, 52.65], [-6.46, 52.34], [-6.40, 54.00]], owner1667: 'england', owner1836: 'england', zone: 'ireland', radiusScale: 0.92 },
  { name: 'Munster', capitalName: 'Cork', lon: -8.48, lat: 51.90, anchors: [[-7.11, 52.26], [-8.63, 52.66], [-9.70, 52.27]], owner1667: 'england', owner1836: 'england', zone: 'ireland', radiusScale: 0.96 },
  { name: 'Ulster', capitalName: 'Belfast', lon: -5.93, lat: 54.60, anchors: [[-7.31, 54.99], [-6.65, 54.35], [-8.11, 54.65]], owner1667: 'england', owner1836: 'england', zone: 'ireland', radiusScale: 0.96 },
  { name: 'Connacht', capitalName: 'Galway', lon: -9.05, lat: 53.27, anchors: [[-8.47, 54.27], [-7.94, 53.42]], owner1667: 'england', owner1836: 'england', zone: 'ireland', radiusScale: 0.96 },

  // ============================================================================
  // 10. SCANDINAVIA, FINLAND, ICELAND & FAROES (24 States)
  // ============================================================================
  { name: 'Zealand', capitalName: 'Copenhagen', lon: 12.57, lat: 55.68, anchors: [[12.08, 55.64], [14.92, 55.13], [10.40, 55.40]], owner1667: 'denmark', owner1836: 'denmark', zone: 'zealand', isHubCity: true },
  { name: 'Jutland', capitalName: 'Aarhus', lon: 10.20, lat: 56.16, anchors: [[9.92, 57.05], [9.40, 56.45], [8.77, 55.33]], owner1667: 'denmark', owner1836: 'denmark', zone: 'mainland', radiusScale: 0.96 },
  { name: 'Iceland', capitalName: 'Reykjavik', lon: -21.94, lat: 64.14, anchors: [[-18.09, 65.68], [-23.13, 66.07], [-14.39, 65.27], [-19.01, 63.42]], owner1667: 'denmark', owner1836: 'denmark', zone: 'iceland' },
  { name: 'Faroe Islands', capitalName: 'Faroe Islands', lon: -6.91, lat: 62.01, owner1667: 'denmark', owner1836: 'denmark', zone: 'faroes' },
  { name: 'Østlandet', capitalName: 'Oslo', lon: 10.75, lat: 59.91, anchors: [[10.20, 59.74], [11.07, 60.79], [9.60, 61.20]], owner1667: 'denmark', owner1836: 'sweden', zone: 'mainland', radiusScale: 1.05 },
  { name: 'Sørlandet', capitalName: 'Kristiansand', lon: 7.99, lat: 58.15, anchors: [[5.73, 58.97]], owner1667: 'denmark', owner1836: 'sweden', zone: 'mainland', radiusScale: 1.00 },
  { name: 'Vestlandet', capitalName: 'Bergen', lon: 5.32, lat: 60.39, anchors: [[6.15, 62.47], [6.80, 61.20]], owner1667: 'denmark', owner1836: 'sweden', zone: 'mainland', radiusScale: 1.10 },
  { name: 'Trøndelag', capitalName: 'Trondheim', lon: 10.39, lat: 63.43, anchors: [[11.50, 64.20], [8.50, 62.80]], owner1667: 'denmark', owner1836: 'sweden', zone: 'mainland', radiusScale: 1.15 },
  { name: 'Nordland', capitalName: 'Nordland', lon: 14.40, lat: 67.28, anchors: [[14.14, 66.31], [17.43, 68.44]], owner1667: 'denmark', owner1836: 'sweden', zone: 'mainland', radiusScale: 1.30 },
  { name: 'Troms & Finnmark', capitalName: 'Tromso', lon: 18.96, lat: 69.65, anchors: [[25.00, 70.00], [23.27, 69.97], [31.11, 70.37]], owner1667: 'denmark', owner1836: 'sweden', zone: 'mainland', radiusScale: 1.40 },
  { name: 'Scania', capitalName: 'Malmö', lon: 13.00, lat: 55.60, anchors: [[13.19, 55.70], [12.69, 56.05], [15.59, 56.16]], owner1667: 'sweden', owner1836: 'sweden', zone: 'mainland', radiusScale: 0.90 },
  { name: 'Västergötland', capitalName: 'Gothenburg', lon: 11.97, lat: 57.71, anchors: [[13.50, 59.38], [12.50, 58.20]], owner1667: 'sweden', owner1836: 'sweden', zone: 'mainland', radiusScale: 0.96 },
  { name: 'Småland', capitalName: 'Kalmar', lon: 16.36, lat: 56.66, anchors: [[14.16, 57.78]], owner1667: 'sweden', owner1836: 'sweden', zone: 'mainland', radiusScale: 0.94 },
  { name: 'Östergötland', capitalName: 'Linköping', lon: 15.62, lat: 58.41, anchors: [[16.18, 58.59]], owner1667: 'sweden', owner1836: 'sweden', zone: 'mainland', radiusScale: 0.92 },
  { name: 'Gotland', capitalName: 'Visby', lon: 18.29, lat: 57.64, owner1667: 'sweden', owner1836: 'sweden', zone: 'gotland' },
  { name: 'Svealand', capitalName: 'Stockholm', lon: 18.06, lat: 59.33, anchors: [[17.64, 59.86], [16.55, 59.61], [15.21, 59.27]], owner1667: 'sweden', owner1836: 'sweden', zone: 'mainland', isHubCity: true, radiusScale: 1.00 },
  { name: 'Dalarna & Gästrikland', capitalName: 'Falun', lon: 15.63, lat: 60.61, anchors: [[17.14, 60.67], [14.20, 61.40]], owner1667: 'sweden', owner1836: 'sweden', zone: 'mainland', radiusScale: 1.12 },
  { name: 'Norrland', capitalName: 'Sundsvall', lon: 17.31, lat: 62.39, anchors: [[14.64, 63.18], [20.26, 63.83]], owner1667: 'sweden', owner1836: 'sweden', zone: 'mainland', radiusScale: 1.25 },
  { name: 'Västerbotten & Lapland', capitalName: 'Swedish Lapland', lon: 20.00, lat: 67.80, anchors: [[22.15, 65.58], [20.22, 67.85], [23.80, 66.20]], owner1667: 'sweden', owner1836: 'sweden', zone: 'mainland', radiusScale: 1.40 },
  { name: 'Finland Proper', capitalName: 'Turku', lon: 22.27, lat: 60.45, anchors: [[21.80, 61.48], [23.76, 61.50]], owner1667: 'sweden', owner1836: 'russia', zone: 'mainland', radiusScale: 1.02 },
  { name: 'Nyland & Tavastia', capitalName: 'Helsingfors', lon: 24.94, lat: 60.17, anchors: [[25.60, 60.98], [26.70, 60.86]], owner1667: 'sweden', owner1836: 'russia', zone: 'mainland', radiusScale: 1.00 },
  { name: 'Savonia & Finnish Karelia', capitalName: 'Kuopio', lon: 27.68, lat: 62.89, anchors: [[29.76, 62.60], [28.75, 60.71]], owner1667: 'sweden', owner1836: 'russia', zone: 'mainland', radiusScale: 1.15 },
  { name: 'Ostrobothnia', capitalName: 'Oulu', lon: 25.47, lat: 65.01, anchors: [[21.62, 63.10], [27.73, 64.23], [24.15, 65.85]], owner1667: 'sweden', owner1836: 'russia', zone: 'mainland', radiusScale: 1.25 },
  { name: 'Finnish Lapland', capitalName: 'Rovaniemi', lon: 25.73, lat: 66.50, anchors: [[26.80, 67.80], [27.20, 68.70]], owner1667: 'sweden', owner1836: 'russia', zone: 'mainland', radiusScale: 1.38 },

  // ============================================================================
  // 11. POLAND, PRUSSIA, LITHUANIA & BALTIC (22 Historical States, excl. Danzig)
  // ============================================================================
  { name: 'East Prussia', capitalName: 'Königsberg', lon: 20.51, lat: 54.71, anchors: [[21.81, 54.63], [21.88, 55.08], [20.48, 53.78], [21.50, 54.05]], owner1667: 'prussia', owner1836: 'prussia', zone: 'mainland', radiusScale: 0.98 },
  { name: 'West Prussia', capitalName: 'Toruń', lon: 18.60, lat: 53.01, anchors: [[19.40, 54.16], [18.93, 53.73], [18.53, 53.96], [18.00, 53.12]], owner1667: 'poland', owner1836: 'prussia', zone: 'mainland', radiusScale: 0.92 },
  { name: 'Greater Poland', capitalName: 'Poznań', lon: 16.92, lat: 52.41, anchors: [[17.60, 52.53], [18.09, 51.76], [16.55, 51.90]], owner1667: 'poland', owner1836: 'prussia', zone: 'mainland', radiusScale: 0.96 },
  { name: 'Kuyavia', capitalName: 'Bydgoszcz', lon: 18.00, lat: 53.12, anchors: [[18.95, 52.66]], owner1667: 'poland', owner1836: 'prussia', zone: 'mainland', radiusScale: 0.86 },
  { name: 'Sieradz & Łęczyca', capitalName: 'Łódź', lon: 19.46, lat: 51.76, anchors: [[19.12, 50.81], [19.70, 51.40]], owner1667: 'poland', owner1836: 'russia', zone: 'mainland', radiusScale: 0.90 },
  { name: 'Mazovia', capitalName: 'Warsaw', lon: 21.01, lat: 52.23, anchors: [[19.70, 52.55], [21.55, 52.95]], owner1667: 'poland', owner1836: 'russia', zone: 'mainland', isHubCity: true, radiusScale: 0.96 },
  { name: 'Sandomierz', capitalName: 'Sandomierz', lon: 21.75, lat: 50.68, anchors: [[21.15, 51.40], [20.63, 50.87]], owner1667: 'poland', owner1836: 'russia', zone: 'mainland', radiusScale: 0.88 },
  { name: 'Lesser Poland', capitalName: 'Kraków', lon: 19.94, lat: 50.06, anchors: [[20.99, 50.01]], owner1667: 'poland', owner1836: 'poland', zone: 'mainland', isHubCity: true, radiusScale: 0.86 },
  { name: 'Lublin', capitalName: 'Lublin', lon: 22.57, lat: 51.25, anchors: [[23.25, 50.72], [22.25, 51.70]], owner1667: 'poland', owner1836: 'russia', zone: 'mainland', radiusScale: 0.94 },
  { name: 'Podlasie', capitalName: 'Białystok', lon: 23.16, lat: 53.13, anchors: [[22.93, 54.11], [22.30, 52.20]], owner1667: 'poland', owner1836: 'russia', zone: 'mainland', radiusScale: 0.96 },
  { name: 'Western Galicia', capitalName: 'Rzeszów', lon: 21.99, lat: 50.04, anchors: [[22.77, 49.78], [21.65, 49.65]], owner1667: 'poland', owner1836: 'austria', zone: 'mainland', radiusScale: 0.88 },
  { name: 'Eastern Galicia', capitalName: 'Lviv', lon: 24.03, lat: 49.84, anchors: [[25.59, 49.55], [24.71, 48.92], [23.85, 49.30]], owner1667: 'poland', owner1836: 'austria', zone: 'mainland', radiusScale: 0.98 },
  { name: 'Samogitia', capitalName: 'Klaipėda', lon: 21.14, lat: 55.71, anchors: [[23.31, 55.93], [22.25, 55.98]], owner1667: 'poland', owner1836: 'russia', zone: 'mainland', radiusScale: 0.96 },
  { name: 'Lithuania', capitalName: 'Vilnius', lon: 25.28, lat: 54.69, anchors: [[23.90, 54.90], [24.35, 55.73]], owner1667: 'poland', owner1836: 'russia', zone: 'mainland', radiusScale: 1.00 },
  { name: 'Courland', capitalName: 'Jelgava', lon: 23.71, lat: 56.65, anchors: [[21.01, 56.51], [21.55, 57.35]], owner1667: 'poland', owner1836: 'russia', zone: 'mainland', radiusScale: 0.98 },
  { name: 'Latgale', capitalName: 'Daugavpils', lon: 26.53, lat: 55.87, anchors: [[27.32, 56.50], [25.85, 56.30]], owner1667: 'poland', owner1836: 'russia', zone: 'mainland', radiusScale: 0.94 },
  { name: 'Livonia', capitalName: 'Riga', lon: 24.11, lat: 56.95, anchors: [[26.72, 58.38], [24.50, 58.39], [25.40, 57.55]], owner1667: 'sweden', owner1836: 'russia', zone: 'mainland', radiusScale: 1.02 },
  { name: 'Estonia', capitalName: 'Reval', lon: 24.75, lat: 59.44, anchors: [[28.19, 59.38], [26.35, 59.35]], owner1667: 'sweden', owner1836: 'russia', zone: 'mainland', radiusScale: 1.02 },
  { name: 'Black Ruthenia', capitalName: 'Grodno', lon: 23.83, lat: 53.67, anchors: [[23.70, 52.10], [25.82, 53.60]], owner1667: 'poland', owner1836: 'russia', zone: 'mainland', radiusScale: 1.02 },
  { name: 'Minsk', capitalName: 'Minsk', lon: 27.56, lat: 53.90, anchors: [[29.22, 53.14], [27.55, 53.03]], owner1667: 'poland', owner1836: 'russia', zone: 'mainland', radiusScale: 1.04 },
  { name: 'Polotsk & Vitebsk', capitalName: 'Vitebsk', lon: 30.20, lat: 55.19, anchors: [[28.78, 55.49], [30.34, 53.90]], owner1667: 'poland', owner1836: 'russia', zone: 'mainland', radiusScale: 1.06 },
  { name: 'Polesia', capitalName: 'Pinsk', lon: 26.10, lat: 52.12, anchors: [[30.98, 52.43], [29.25, 52.05]], owner1667: 'poland', owner1836: 'russia', zone: 'mainland', radiusScale: 1.08 },
  { name: 'Volhynia', capitalName: 'Lutsk', lon: 25.32, lat: 50.75, anchors: [[26.25, 50.62], [28.66, 50.25]], owner1667: 'poland', owner1836: 'russia', zone: 'mainland', radiusScale: 1.06 },
  { name: 'Podolia', capitalName: 'Kamianets', lon: 26.58, lat: 48.68, anchors: [[27.10, 49.05]], owner1667: 'poland', owner1836: 'russia', zone: 'mainland', radiusScale: 0.94 },
  { name: 'Bratslav', capitalName: 'Vinnytsia', lon: 28.47, lat: 49.23, anchors: [[29.20, 48.75]], owner1667: 'poland', owner1836: 'russia', zone: 'mainland', radiusScale: 0.98 },

  // ============================================================================
  // 12. HUNGARY, SLOVAKIA, TRANSYLVANIA, BALKANS & GREECE (39 Historical States)
  // ============================================================================
  { name: 'Western Upper Hungary', capitalName: 'Pressburg', lon: 17.11, lat: 48.15, anchors: [[18.08, 48.31], [18.74, 49.22], [19.15, 48.74]], owner1667: 'austria', owner1836: 'austria', zone: 'mainland', radiusScale: 0.90 },
  { name: 'Eastern Upper Hungary', capitalName: 'Košice', lon: 21.26, lat: 48.72, anchors: [[21.24, 49.00], [20.78, 48.10], [22.30, 48.62]], owner1667: 'austria', owner1836: 'austria', zone: 'mainland', radiusScale: 0.92 },
  { name: 'Transdanubia', capitalName: 'Győr', lon: 17.64, lat: 47.69, anchors: [[16.59, 47.69], [16.62, 47.23], [17.91, 47.09]], owner1667: 'austria', owner1836: 'austria', zone: 'mainland', radiusScale: 0.88 },
  { name: 'Central Hungary', capitalName: 'Budapest', lon: 19.04, lat: 47.50, anchors: [[18.74, 47.79], [18.42, 47.19], [19.69, 46.91], [20.38, 47.90]], owner1667: 'ottoman', owner1836: 'austria', zone: 'mainland', radiusScale: 0.94 },
  { name: 'Southern Transdanubia', capitalName: 'Pécs', lon: 18.23, lat: 46.07, anchors: [[17.80, 46.36], [18.70, 46.20]], owner1667: 'ottoman', owner1836: 'austria', zone: 'mainland', radiusScale: 0.86 },
  { name: 'Alföld', capitalName: 'Debrecen', lon: 21.63, lat: 47.53, anchors: [[20.15, 46.25], [21.92, 47.07], [21.72, 47.95]], owner1667: 'ottoman', owner1836: 'austria', zone: 'mainland', radiusScale: 0.96 },
  { name: 'Banat', capitalName: 'Timișoara', lon: 21.23, lat: 45.75, anchors: [[21.32, 46.18]], owner1667: 'ottoman', owner1836: 'austria', zone: 'mainland', radiusScale: 0.90 },
  { name: 'Vojvodina & Bácska', capitalName: 'Novi Sad', lon: 19.83, lat: 45.27, anchors: [[19.67, 46.10]], owner1667: 'ottoman', owner1836: 'austria', zone: 'mainland', radiusScale: 0.86 },
  { name: 'Northern Transylvania', capitalName: 'Cluj', lon: 23.60, lat: 46.77, anchors: [[22.88, 47.79], [23.58, 47.66], [24.56, 46.54]], owner1667: 'ottoman', owner1836: 'austria', zone: 'mainland', radiusScale: 0.96 },
  { name: 'Southern Transylvania', capitalName: 'Sibiu', lon: 24.15, lat: 45.80, anchors: [[25.60, 45.65], [23.58, 46.07], [22.90, 45.88]], owner1667: 'ottoman', owner1836: 'austria', zone: 'mainland', radiusScale: 0.94 },
  { name: 'Croatia', capitalName: 'Zagreb', lon: 15.98, lat: 45.81, anchors: [[15.55, 45.49], [16.34, 46.31], [14.44, 45.33]], owner1667: 'austria', owner1836: 'austria', zone: 'mainland', radiusScale: 0.88 },
  { name: 'Slavonia', capitalName: 'Osijek', lon: 18.69, lat: 45.55, anchors: [[17.68, 45.34], [18.01, 45.16]], owner1667: 'ottoman', owner1836: 'austria', zone: 'mainland', radiusScale: 0.84 },
  { name: 'Istria', capitalName: 'Pola', lon: 13.85, lat: 44.87, anchors: [[13.73, 45.55], [13.94, 45.24]], owner1667: 'venice', owner1836: 'austria', zone: 'mainland', radiusScale: 0.72 },
  { name: 'Dalmatia', capitalName: 'Zara', lon: 15.23, lat: 44.12, anchors: [[16.44, 43.51], [15.90, 43.73], [17.68, 42.84]], owner1667: 'venice', owner1836: 'austria', zone: 'mainland', radiusScale: 0.82 },
  { name: 'Cattaro', capitalName: 'Cattaro', lon: 18.77, lat: 42.42, anchors: [[18.52, 42.46]], owner1667: 'venice', owner1836: 'austria', zone: 'mainland', radiusScale: 0.62 },
  { name: 'Bosnia', capitalName: 'Sarajevo', lon: 18.41, lat: 43.86, anchors: [[17.19, 44.77], [18.67, 44.54], [17.67, 44.23], [15.87, 44.82]], owner1667: 'ottoman', owner1836: 'ottoman', zone: 'mainland', radiusScale: 0.96 },
  { name: 'Herzegovina', capitalName: 'Mostar', lon: 17.81, lat: 43.34, anchors: [[18.35, 42.73], [17.25, 43.75]], owner1667: 'ottoman', owner1836: 'ottoman', zone: 'mainland', radiusScale: 0.80 },
  { name: 'Montenegro', capitalName: 'Podgorica', lon: 19.26, lat: 42.44, anchors: [[18.92, 42.39], [19.40, 43.05]], owner1667: 'ottoman', owner1836: 'ottoman', zone: 'mainland', radiusScale: 0.76 },
  { name: 'Northern Serbia', capitalName: 'Belgrade', lon: 20.46, lat: 44.82, anchors: [[20.93, 44.66], [20.92, 44.01], [19.85, 43.86]], owner1667: 'ottoman', owner1836: 'ottoman', zone: 'mainland', radiusScale: 0.94 },
  { name: 'Southern Serbia', capitalName: 'Niš', lon: 21.90, lat: 43.32, anchors: [[21.33, 43.58], [22.25, 43.90]], owner1667: 'ottoman', owner1836: 'ottoman', zone: 'mainland', radiusScale: 0.90 },
  { name: 'Kosovo & Raška', capitalName: 'Pristina & Kosovo', lon: 20.92, lat: 42.60, anchors: [[20.74, 42.21], [20.29, 42.66]], owner1667: 'ottoman', owner1836: 'ottoman', zone: 'mainland', radiusScale: 0.86 },
  { name: 'Albania', capitalName: 'Durrës', lon: 19.45, lat: 41.32, anchors: [[19.51, 42.07], [19.49, 40.47], [20.08, 41.11], [20.78, 40.62]], owner1667: 'ottoman', owner1836: 'ottoman', zone: 'mainland', radiusScale: 0.94 },
  { name: 'Oltenia', capitalName: 'Craiova', lon: 23.80, lat: 44.32, anchors: [[22.66, 44.63], [24.35, 45.10]], owner1667: 'ottoman', owner1836: 'ottoman', zone: 'mainland', radiusScale: 0.92 },
  { name: 'Wallachia', capitalName: 'Bucharest', lon: 26.10, lat: 44.43, anchors: [[25.46, 44.93], [26.02, 44.94], [24.87, 44.86], [27.97, 45.27]], owner1667: 'ottoman', owner1836: 'ottoman', zone: 'mainland', radiusScale: 0.98 },
  { name: 'Dobruja', capitalName: 'Constanța', lon: 28.65, lat: 44.17, anchors: [[28.80, 45.17], [27.26, 44.12]], owner1667: 'ottoman', owner1836: 'ottoman', zone: 'mainland', radiusScale: 0.88 },
  { name: 'Bukovina', capitalName: 'Chernivtsi', lon: 25.93, lat: 48.29, anchors: [[26.25, 47.65]], owner1667: 'ottoman', owner1836: 'austria', zone: 'mainland', radiusScale: 0.82 },
  { name: 'Moldavia', capitalName: 'Iași', lon: 27.60, lat: 47.16, anchors: [[26.66, 47.75], [26.91, 46.57], [28.05, 45.44]], owner1667: 'ottoman', owner1836: 'ottoman', zone: 'mainland', radiusScale: 0.96 },
  { name: 'Bessarabia', capitalName: 'Chișinău', lon: 28.86, lat: 47.01, anchors: [[27.93, 47.76], [28.84, 45.35], [29.64, 46.84]], owner1667: 'ottoman', owner1836: 'russia', zone: 'mainland', radiusScale: 0.98 },
  { name: 'Western Bulgaria', capitalName: 'Sofia', lon: 23.32, lat: 42.70, anchors: [[22.88, 43.99], [24.62, 43.42]], owner1667: 'ottoman', owner1836: 'ottoman', zone: 'mainland', radiusScale: 0.96 },
  { name: 'Eastern Bulgaria', capitalName: 'Varna', lon: 27.91, lat: 43.21, anchors: [[25.63, 43.08], [25.96, 43.84], [26.92, 43.27]], owner1667: 'ottoman', owner1836: 'ottoman', zone: 'mainland', radiusScale: 0.96 },
  { name: 'Eastern Rumelia', capitalName: 'Plovdiv', lon: 24.75, lat: 42.14, anchors: [[25.63, 42.43], [27.47, 42.50]], owner1667: 'ottoman', owner1836: 'ottoman', zone: 'mainland', radiusScale: 0.94 },
  { name: 'Thrace', capitalName: 'Constantinople', lon: 28.88, lat: 41.08, anchors: [[26.56, 41.68], [27.51, 40.98], [27.22, 41.73], [26.67, 40.42]], owner1667: 'ottoman', owner1836: 'ottoman', zone: 'mainland', isHubCity: true, radiusScale: 0.98 },
  { name: 'Western Thrace', capitalName: 'Komotini', lon: 25.40, lat: 41.12, anchors: [[25.87, 40.85], [24.41, 40.94], [24.15, 41.15]], owner1667: 'ottoman', owner1836: 'ottoman', zone: 'mainland', radiusScale: 0.88 },
  { name: 'Vardar Macedonia', capitalName: 'Skopje', lon: 21.43, lat: 42.00, anchors: [[21.33, 41.03], [22.19, 41.74], [20.80, 41.12]], owner1667: 'ottoman', owner1836: 'ottoman', zone: 'mainland', radiusScale: 0.92 },
  { name: 'Macedonia', capitalName: 'Thessalonica', lon: 22.94, lat: 40.64, anchors: [[23.55, 41.09], [21.79, 40.30]], owner1667: 'ottoman', owner1836: 'ottoman', zone: 'mainland', radiusScale: 0.92 },
  { name: 'Epirus', capitalName: 'Ioannina', lon: 20.85, lat: 39.66, anchors: [[20.99, 39.16], [19.92, 39.62]], owner1667: 'ottoman', owner1836: 'ottoman', zone: 'mainland', radiusScale: 0.92 },
  { name: 'Thessaly', capitalName: 'Larissa', lon: 22.42, lat: 39.64, anchors: [[22.94, 39.36], [21.77, 39.55], [22.43, 38.90]], owner1667: 'ottoman', owner1836: 'ottoman', zone: 'mainland', radiusScale: 0.92 },
  { name: 'Attica & Boeotia', capitalName: 'Athens', lon: 23.73, lat: 37.98, anchors: [[23.32, 38.32], [23.60, 38.46], [21.43, 38.37], [23.90, 38.55]], owner1667: 'ottoman', owner1836: 'ottoman', zone: 'mainland', radiusScale: 0.94 },
  { name: 'Peloponnese', capitalName: 'Peloponnese', lon: 22.20, lat: 37.50, anchors: [[22.43, 37.07], [22.93, 37.94], [21.73, 38.25], [22.11, 37.04]], owner1667: 'ottoman', owner1836: 'ottoman', zone: 'mainland', radiusScale: 0.96 },
  { name: 'Crete', capitalName: 'Candia & Crete', lon: 24.90, lat: 35.24, anchors: [[24.02, 35.51], [25.15, 35.34], [26.10, 35.21]], owner1667: 'venice', owner1836: 'ottoman', zone: 'crete' },
  { name: 'Cyprus', capitalName: 'Nicosia', lon: 33.36, lat: 35.15, anchors: [[33.50, 35.30], [33.94, 35.12], [33.04, 34.68], [32.42, 34.78]], owner1667: 'ottoman', owner1836: 'ottoman', zone: 'cyprus' },

  // ============================================================================
  // 13. UKRAINE, CRIMEA & EUROPEAN RUSSIA (36 Historical Guberniyas / Principalities)
  // ============================================================================
  { name: 'Ruthenia', capitalName: 'Kyiv', lon: 30.52, lat: 50.45, anchors: [[32.06, 49.44], [30.15, 49.80]], owner1667: 'russia', owner1836: 'russia', zone: 'mainland', isHubCity: true, radiusScale: 1.08 },
  { name: 'Severia', capitalName: 'Chernihiv', lon: 31.29, lat: 51.49, anchors: [[34.80, 50.91], [33.25, 51.55]], owner1667: 'russia', owner1836: 'russia', zone: 'mainland', radiusScale: 1.08 },
  { name: 'Poltava', capitalName: 'Poltava', lon: 34.55, lat: 49.59, anchors: [[33.55, 49.10], [34.45, 50.20]], owner1667: 'russia', owner1836: 'russia', zone: 'mainland', radiusScale: 1.04 },
  { name: 'Sloboda Ukraine', capitalName: 'Kharkiv', lon: 36.23, lat: 49.99, anchors: [[36.58, 50.60], [37.45, 49.55]], owner1667: 'russia', owner1836: 'russia', zone: 'mainland', radiusScale: 1.08 },
  { name: 'Zaporizhzhia', capitalName: 'Zaporizhia', lon: 35.14, lat: 47.84, anchors: [[35.04, 48.46], [33.40, 48.00]], owner1667: 'russia', owner1836: 'russia', zone: 'mainland', radiusScale: 1.12 },
  { name: 'Donets Steppe', capitalName: 'Bakhmut', lon: 38.00, lat: 48.60, anchors: [[37.54, 47.10], [38.90, 48.55]], owner1667: 'russia', owner1836: 'russia', zone: 'mainland', radiusScale: 1.12 },
  { name: 'Yedisan', capitalName: 'Odessa', lon: 30.73, lat: 46.48, anchors: [[31.99, 46.97], [32.62, 46.64], [30.40, 47.50]], owner1667: 'ottoman', owner1836: 'russia', zone: 'mainland', radiusScale: 1.06 },
  { name: 'Crimea', capitalName: 'Crimea', lon: 34.10, lat: 45.05, anchors: [[33.52, 44.62], [35.38, 45.03], [36.47, 45.36], [34.40, 45.90]], owner1667: 'ottoman', owner1836: 'russia', zone: 'mainland', radiusScale: 1.00 },
  { name: 'Don Host', capitalName: 'Rostov', lon: 39.70, lat: 47.23, anchors: [[38.93, 47.24], [40.09, 47.42], [41.20, 48.80]], owner1667: 'russia', owner1836: 'russia', zone: 'mainland', radiusScale: 1.25 },
  { name: 'Ingria', capitalName: 'St. Petersburg', lon: 30.31, lat: 59.93, anchors: [[29.60, 59.45], [31.50, 59.80]], owner1667: 'sweden', owner1836: 'russia', zone: 'mainland', isHubCity: true, radiusScale: 1.00 },
  { name: 'Pskov', capitalName: 'Pskov', lon: 28.33, lat: 57.81, anchors: [[30.52, 56.34], [29.20, 57.10]], owner1667: 'russia', owner1836: 'russia', zone: 'mainland', radiusScale: 1.08 },
  { name: 'Novgorod', capitalName: 'Novgorod', lon: 31.27, lat: 58.52, anchors: [[33.40, 58.20], [34.00, 59.30]], owner1667: 'russia', owner1836: 'russia', zone: 'mainland', isHubCity: true, radiusScale: 1.15 },
  { name: 'Karelia', capitalName: 'Petrozavodsk', lon: 34.36, lat: 61.79, anchors: [[33.00, 62.50], [34.20, 64.50]], owner1667: 'russia', owner1836: 'russia', zone: 'mainland', radiusScale: 1.32 },
  { name: 'Kola', capitalName: 'Kola & Murmansk', lon: 33.10, lat: 68.85, anchors: [[32.41, 67.15], [36.50, 67.50]], owner1667: 'russia', owner1836: 'russia', zone: 'mainland', radiusScale: 1.50 },
  { name: 'Pomorye', capitalName: 'Arkhangelsk', lon: 40.52, lat: 64.54, anchors: [[38.94, 61.50], [38.20, 63.80], [42.00, 65.50]], owner1667: 'russia', owner1836: 'russia', zone: 'mainland', radiusScale: 1.45 },
  { name: 'Beloozero', capitalName: 'Beloozero', lon: 37.78, lat: 60.03, anchors: [[37.91, 59.13], [38.94, 61.50]], owner1667: 'russia', owner1836: 'russia', zone: 'mainland', radiusScale: 1.22 },
  { name: 'Vologda', capitalName: 'Vologda', lon: 39.89, lat: 59.22, anchors: [[42.20, 60.00], [41.50, 61.00]], owner1667: 'russia', owner1836: 'russia', zone: 'mainland', radiusScale: 1.24 },
  { name: 'Tver', capitalName: 'Tver', lon: 35.91, lat: 56.86, anchors: [[34.30, 56.20], [36.60, 57.50]], owner1667: 'russia', owner1836: 'russia', zone: 'mainland', radiusScale: 1.12 },
  { name: 'Yaroslavl', capitalName: 'Yaroslavl', lon: 39.88, lat: 57.63, anchors: [[38.80, 57.80]], owner1667: 'russia', owner1836: 'russia', zone: 'mainland', radiusScale: 1.08 },
  { name: 'Kostroma', capitalName: 'Kostroma', lon: 40.93, lat: 57.77, anchors: [[42.50, 58.20]], owner1667: 'russia', owner1836: 'russia', zone: 'mainland', radiusScale: 1.14 },
  { name: 'Smolensk', capitalName: 'Smolensk', lon: 32.05, lat: 54.78, anchors: [[33.80, 55.20], [32.70, 53.95]], owner1667: 'russia', owner1836: 'russia', zone: 'mainland', radiusScale: 1.12 },
  { name: 'Muscovy', capitalName: 'Moscow', lon: 37.62, lat: 55.75, anchors: [[38.75, 55.10]], owner1667: 'russia', owner1836: 'russia', zone: 'mainland', isHubCity: true, radiusScale: 1.08 },
  { name: 'Kaluga', capitalName: 'Kaluga', lon: 36.26, lat: 54.51, anchors: [[35.50, 55.10]], owner1667: 'russia', owner1836: 'russia', zone: 'mainland', radiusScale: 1.04 },
  { name: 'Vladimir & Suzdal', capitalName: 'Vladimir', lon: 40.41, lat: 56.13, anchors: [[40.45, 56.42], [41.30, 55.80]], owner1667: 'russia', owner1836: 'russia', zone: 'mainland', radiusScale: 1.12 },
  { name: 'Nizhny Novgorod', capitalName: 'Nizhny Novgorod', lon: 43.20, lat: 56.25, anchors: [[42.60, 55.30], [43.00, 57.10]], owner1667: 'russia', owner1836: 'russia', zone: 'mainland', radiusScale: 1.20 },
  { name: 'Bryansk', capitalName: 'Bryansk', lon: 34.37, lat: 53.24, anchors: [[33.40, 53.10]], owner1667: 'russia', owner1836: 'russia', zone: 'mainland', radiusScale: 1.04 },
  { name: 'Oryol', capitalName: 'Oryol', lon: 36.07, lat: 52.97, anchors: [[37.20, 52.65]], owner1667: 'russia', owner1836: 'russia', zone: 'mainland', radiusScale: 1.06 },
  { name: 'Tula', capitalName: 'Tula', lon: 37.62, lat: 54.19, anchors: [[38.10, 53.55]], owner1667: 'russia', owner1836: 'russia', zone: 'mainland', radiusScale: 1.06 },
  { name: 'Ryazan', capitalName: 'Ryazan', lon: 39.74, lat: 54.63, anchors: [[41.20, 54.50]], owner1667: 'russia', owner1836: 'russia', zone: 'mainland', radiusScale: 1.14 },
  { name: 'Kursk', capitalName: 'Kursk', lon: 36.19, lat: 51.73, anchors: [[37.80, 51.30]], owner1667: 'russia', owner1836: 'russia', zone: 'mainland', radiusScale: 1.10 },
  { name: 'Voronezh', capitalName: 'Voronezh', lon: 39.20, lat: 51.67, anchors: [[39.60, 52.61], [40.20, 50.50]], owner1667: 'russia', owner1836: 'russia', zone: 'mainland', radiusScale: 1.18 },
  { name: 'Tambov', capitalName: 'Tambov', lon: 41.45, lat: 52.72, anchors: [[42.20, 51.80], [41.90, 53.60]], owner1667: 'russia', owner1836: 'russia', zone: 'mainland', radiusScale: 1.22 },
];
