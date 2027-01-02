/**
 * Single source of truth for real-world geographic coordinates `[lon, lat]` of major European
 * capitals, ports, and regional cities.
 *
 * Used uniformly by:
 *  - MapData / MapRenderer (state anchor coordinates & city name labels)
 *  - TransportRenderer (road & railway endpoints snapping directly into true city gates)
 *  - CityRenderer (3D settlement & coastal harbor anchors)
 *
 * Guarantees Dublin sits on Dublin Bay (not central Ireland), Edinburgh on the Firth of Forth,
 * Stockholm on Lake Mälaren, York in Yorkshire, Manchester in Lancashire, etc.
 */

const DEG2RAD = Math.PI / 180;

export const REAL_CITY_COORDS: Readonly<Record<string, readonly [number, number]>> = {
  // British Isles & Ireland
  london: [-0.13, 51.51],
  edinburgh: [-3.19, 55.95],
  glasgow: [-4.25, 55.86],
  aberdeen: [-2.09, 57.15],
  inverness: [-4.22, 57.48],
  dublin: [-6.26, 53.35],
  belfast: [-5.93, 54.60],
  cork: [-8.47, 51.90],
  galway: [-9.05, 53.27],
  york: [-1.08, 53.96],
  manchester: [-2.24, 53.48],
  liverpool: [-2.99, 53.41],
  birmingham: [-1.90, 52.49],
  bristol: [-2.59, 51.45],
  norwich: [1.30, 52.63],
  brighton: [-0.14, 50.82],
  exeter: [-3.53, 50.72],
  carlisle: [-2.94, 54.89],
  swansea: [-3.94, 51.62],
  cardiff: [-3.18, 51.48],
  newcastle: [-1.62, 54.98],
  plymouth: [-4.14, 50.38],

  // Scandinavia & Nordics
  stockholm: [18.07, 59.33],
  gothenburg: [11.97, 57.71],
  malmo: [13.00, 55.61],
  uppsala: [17.64, 59.86],
  kalmar: [16.36, 56.66],
  oslo: [10.75, 59.91],
  christiannia: [10.75, 59.91],
  christiania: [10.75, 59.91],
  bergen: [5.32, 60.39],
  trondheim: [10.40, 63.43],
  stavanger: [5.73, 58.97],
  copenhagen: [12.57, 55.68],
  aarhus: [10.20, 56.16],
  odense: [10.39, 55.40],
  helsinki: [24.94, 60.17],
  turku: [22.27, 60.45],
  abo: [22.27, 60.45],
  viipuri: [28.75, 60.71],
  viborg: [28.75, 60.71],
  reykjavik: [-21.94, 64.15],

  // France & Low Countries
  paris: [2.35, 48.86],
  marseille: [5.37, 43.30],
  lyon: [4.84, 45.76],
  bordeaux: [-0.58, 44.84],
  toulouse: [1.44, 43.60],
  nantes: [-1.55, 47.22],
  strasbourg: [7.75, 48.57],
  lille: [3.06, 50.63],
  rouen: [1.10, 49.44],
  brest: [-4.49, 48.39],
  rennes: [-1.68, 48.11],
  orleans: [1.91, 47.90],
  dijon: [5.04, 47.32],
  nancy: [6.18, 48.69],
  metz: [6.18, 49.12],
  reims: [4.03, 49.26],
  calais: [1.86, 50.95],
  nice: [7.26, 43.71],
  montpellier: [3.88, 43.61],
  amsterdam: [4.90, 52.37],
  holland: [4.90, 52.37],
  rotterdam: [4.48, 51.92],
  hague: [4.30, 52.08],
  'the hague': [4.30, 52.08],
  utrecht: [5.12, 52.09],
  groningen: [6.57, 53.22],
  antwerp: [4.40, 51.22],
  brussels: [4.35, 50.85],
  bruges: [3.22, 51.21],
  ghent: [3.72, 51.05],
  liege: [5.57, 50.63],
  luxembourg: [6.13, 49.61],

  // Iberia
  madrid: [-3.70, 40.42],
  barcelona: [2.17, 41.39],
  seville: [-5.98, 37.39],
  valencia: [-0.38, 39.47],
  bilbao: [-2.93, 43.26],
  pamplona: [-1.64, 42.81],
  zaragoza: [-0.88, 41.65],
  burgos: [-3.70, 42.34],
  valladolid: [-4.72, 41.65],
  salamanca: [-5.66, 40.97],
  toledo: [-4.02, 39.86],
  granada: [-3.60, 37.18],
  malaga: [-4.42, 36.72],
  cadiz: [-6.29, 36.53],
  coruna: [-8.41, 43.36],
  santiago: [-8.54, 42.88],
  murcia: [-1.13, 37.99],
  lisbon: [-9.14, 38.72],
  porto: [-8.63, 41.16],
  coimbra: [-8.43, 40.20],

  // Italy & Alpine
  rome: [12.50, 41.90],
  venice: [12.32, 45.44],
  milan: [9.19, 45.46],
  naples: [14.27, 40.85],
  genoa: [8.94, 44.41],
  florence: [11.26, 43.77],
  turin: [7.69, 45.07],
  palermo: [13.36, 38.12],
  messina: [15.55, 38.19],
  catania: [15.09, 37.50],
  bologna: [11.34, 44.49],
  verona: [10.99, 45.44],
  padua: [11.88, 45.41],
  trieste: [13.78, 45.65],
  bari: [16.87, 41.12],
  cagliari: [9.12, 39.22],
  zurich: [8.54, 47.37],
  zürich: [8.54, 47.37],
  geneva: [6.14, 46.20],
  bern: [7.45, 46.95],
  basel: [7.59, 47.56],

  // Germany, Austria, Bohemia, Poland & Baltic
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
  lubeck: [10.69, 53.87],
  stettin: [14.55, 53.43],
  magdeburg: [11.63, 52.12],
  konigsberg: [20.51, 54.71],
  königsberg: [20.51, 54.71],
  vienna: [16.37, 48.21],
  graz: [15.44, 47.07],
  innsbruck: [11.40, 47.27],
  salzburg: [13.05, 47.81],
  prague: [14.44, 50.08],
  brno: [16.61, 49.20],
  budapest: [19.04, 47.50],
  buda: [19.04, 47.50],
  pressburg: [17.11, 48.15],
  bratislava: [17.11, 48.15],
  warsaw: [21.01, 52.23],
  krakow: [19.94, 50.06],
  kraków: [19.94, 50.06],
  poznan: [16.93, 52.41],
  gdansk: [18.65, 54.35],
  gdańsk: [18.65, 54.35],
  danzig: [18.65, 54.35],
  breslau: [17.04, 51.11],
  wroclaw: [17.04, 51.11],
  riga: [24.11, 56.95],
  tallinn: [24.75, 59.44],
  reval: [24.75, 59.44],
  vilnius: [25.28, 54.69],
  vilna: [25.28, 54.69],
  minsk: [27.56, 53.90],

  // Eastern Europe, Russia, Balkans & Anatolia
  moscow: [37.62, 55.75],
  'st. petersburg': [30.34, 59.93],
  'saint petersburg': [30.34, 59.93],
  petersburg: [30.34, 59.93],
  novgorod: [31.27, 58.52],
  pskov: [28.33, 57.82],
  smolensk: [32.04, 54.78],
  kazan: [49.12, 55.79],
  archangel: [40.52, 64.54],
  arkhangelsk: [40.52, 64.54],
  petrozavodsk: [34.35, 61.79],
  kiev: [30.52, 50.45],
  kyiv: [30.52, 50.45],
  odessa: [30.72, 46.48],
  kharkiv: [36.23, 49.99],
  kharkov: [36.23, 49.99],
  lviv: [24.03, 49.84],
  lwow: [24.03, 49.84],
  mykolaiv: [31.99, 46.97],
  nikolaev: [31.99, 46.97],
  sevastopol: [33.52, 44.61],
  crimea: [34.10, 44.95],
  constantinople: [28.98, 41.01],
  istanbul: [28.98, 41.01],
  edirne: [26.56, 41.68],
  adrianople: [26.56, 41.68],
  athens: [23.73, 37.98],
  thessaloniki: [22.94, 40.64],
  salonika: [22.94, 40.64],
  izmir: [27.14, 38.42],
  smyrna: [27.14, 38.42],
  ankara: [32.86, 39.93],
  bucharest: [26.10, 44.43],
  iasi: [27.59, 47.16],
  belgrade: [20.45, 44.79],
  sofia: [23.32, 42.70],
  zagreb: [15.98, 45.81],
  sarajevo: [18.41, 43.86],
  ragusa: [18.09, 42.65],
  dubrovnik: [18.09, 42.65],

  // Asia key inland river capitals (prevents false coastal drift or straddling river centerline)
  'phnom penh': [104.92, 11.56],
};

export function lookupRealCityCoord(name: string): readonly [number, number] | null {
  if (!name) return null;
  const clean = name
    .trim()
    .toLowerCase()
    .replace(/\s*\(.*?\)\s*/g, '')
    .trim();
  if (REAL_CITY_COORDS[clean]) return REAL_CITY_COORDS[clean];
  // Check exact first-word match for compound state names like "Dublin Bay" or "Stockholm County"
  const first = clean.split(/[\s,-]+/)[0];
  if (first && first.length >= 4 && REAL_CITY_COORDS[first]) {
    // Avoid matching generic terrain qualifiers like "Belfast Uplands"
    if (/uplands|fells|hills|vale|steppe|marsh|plains|highlands|lowlands/i.test(clean)) return null;
    return REAL_CITY_COORDS[first];
  }
  return null;
}

/**
 * Returns real-world `[lon, lat]` if `name` matches a known city AND sits within `maxDeg`
 * of the state's original centroid `(lon0, lat0)`.
 */
export function resolveVerifiedRealCityCoord(
  name: string,
  lon0: number,
  lat0: number,
  maxDeg = 4.5,
): readonly [number, number] | null {
  const real = lookupRealCityCoord(name);
  if (!real) return null;
  const d = Math.hypot((real[0] - lon0) * Math.max(0.28, Math.cos(lat0 * DEG2RAD)), real[1] - lat0);
  return d <= maxDeg ? real : null;
}
