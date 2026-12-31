import type { TerrainKind } from '../types/map.ts';

export interface AgriLocationInput {
  lon: number;
  lat: number;
  areaKm2: number;
  terrain: TerrainKind;
  coastal: boolean;
  rgoGoodId: number;
}

export interface AgriPotentialResult {
  grainCap: number;
  fiberCap: number;
}

interface SoilZone {
  /** Center longitude (deg) */
  lon: number;
  /** Center latitude (deg) */
  lat: number;
  /** Longitudinal Gaussian radius (deg) */
  sigmaLon: number;
  /** Latitudinal Gaussian radius (deg) */
  sigmaLat: number;
  /** Rotation angle (radians, positive = tilted SW->NE) */
  angleRad?: number;
  /** Peak additive fertility boost */
  boost: number;
}

/**
 * Purely geographic European soil & agro-climatic fertility belts (FAO / WRB inspired).
 * Zero country-ID hardcoding — every state is scored strictly from its real-world
 * coordinates, terrain composition, river presence, and arable land area.
 */
const GRAIN_SOIL_ZONES: readonly SoilZone[] = [
  // Eurasian Chernozem ("Black Earth") core — Ukraine, Podolia, Moldavia, Bessarabia,
  // Central Black Earth Russia (Kursk, Voronezh, Tambov), Don/Donets steppes.
  { lon: 34.5, lat: 49.4, sigmaLon: 9.2, sigmaLat: 3.1, angleRad: 0.14, boost: 1.50 },
  // Western Ukrainian / Galician-Volhynian forest-steppe loess extension.
  { lon: 27.0, lat: 49.6, sigmaLon: 4.0, sigmaLat: 2.0, angleRad: 0.08, boost: 0.85 },
  // Pannonian / Alföld Basin (deep chernozem & loess).
  { lon: 19.8, lat: 46.9, sigmaLon: 3.4, sigmaLat: 1.8, boost: 0.90 },
  // Lower Danubian Plain (Wallachia, northern Bulgaria, Dobruja).
  { lon: 26.2, lat: 44.3, sigmaLon: 3.8, sigmaLat: 1.5, boost: 0.82 },
  // Po Valley alluvial loam (Lombardy, Emilia, Veneto plains — intensive canalized double-cropping).
  { lon: 10.6, lat: 45.0, sigmaLon: 2.8, sigmaLat: 1.1, boost: 1.55 },
  // Paris Basin / Beauce / Picardy / Normandy / Flanders silt-loam belt.
  { lon: 2.0, lat: 49.3, sigmaLon: 3.6, sigmaLat: 1.8, boost: 0.78 },
  // Central European Loess & Vistula plains (Bohemia, Silesia, Greater Poland, Mazovia).
  { lon: 17.5, lat: 51.8, sigmaLon: 5.8, sigmaLat: 1.9, boost: 0.60 },
  // East Anglia / Southern English clay-loam belt.
  { lon: 0.3, lat: 52.1, sigmaLon: 2.3, sigmaLat: 1.5, boost: 0.68 },
  // Historic Mediterranean grain granaries: Sicily, Apulia, Guadalquivir, Thessaly/Thrace.
  { lon: 14.3, lat: 37.6, sigmaLon: 2.1, sigmaLat: 1.3, boost: 0.92 },
  { lon: 16.5, lat: 40.9, sigmaLon: 1.8, sigmaLat: 1.2, boost: 0.72 },
  { lon: -5.6, lat: 37.4, sigmaLon: 2.4, sigmaLat: 1.3, boost: 0.74 },
  { lon: 22.8, lat: 39.8, sigmaLon: 2.6, sigmaLat: 1.5, boost: 0.54 },
  { lon: 27.0, lat: 41.2, sigmaLon: 2.2, sigmaLat: 1.2, boost: 0.52 },
];

/**
 * Flax, hemp, wool, linen, and warm-climate fiber belts (independent from grain peaks).
 */
const FIBER_SOIL_ZONES: readonly SoilZone[] = [
  // Ruthenian / Baltic / Belarussian flax & hemp belt.
  { lon: 27.5, lat: 53.0, sigmaLon: 6.5, sigmaLat: 3.2, boost: 0.80 },
  // Flanders / Low Countries / Northern France / East Anglia linen & wool.
  { lon: 2.2, lat: 51.0, sigmaLon: 3.5, sigmaLat: 2.2, boost: 0.72 },
  // Ukrainian forest-steppe hemp & pastoral estates.
  { lon: 33.5, lat: 49.5, sigmaLon: 6.8, sigmaLat: 2.4, boost: 0.70 },
  // Po Valley / Tuscany / Southern Italy / Sicily flax, hemp & silk/wool.
  { lon: 11.2, lat: 44.5, sigmaLon: 3.2, sigmaLat: 2.2, boost: 0.68 },
  { lon: 14.6, lat: 38.2, sigmaLon: 2.5, sigmaLat: 1.9, boost: 0.64 },
  // Castile / Andalusia merino wool & warm fibers.
  { lon: -4.2, lat: 39.6, sigmaLon: 3.8, sigmaLat: 2.8, boost: 0.68 },
  // Anatolia / Thrace / Macedonia / Aegean cotton, silk & mohair.
  { lon: 25.5, lat: 40.5, sigmaLon: 5.5, sigmaLat: 2.5, boost: 0.72 },
  // Pannonian & Wallachian pastoral wool & hemp.
  { lon: 22.0, lat: 46.0, sigmaLon: 4.5, sigmaLat: 2.2, boost: 0.50 },
];

function evalZones(lon: number, lat: number, zones: readonly SoilZone[]): number {
  let maxBoost = 0;
  let sumOverlap = 0;
  for (const z of zones) {
    let dx = lon - z.lon;
    let dy = lat - z.lat;
    if (z.angleRad) {
      const c = Math.cos(-z.angleRad);
      const s = Math.sin(-z.angleRad);
      const rx = dx * c - dy * s;
      const ry = dx * s + dy * c;
      dx = rx;
      dy = ry;
    }
    const nx = dx / z.sigmaLon;
    const ny = dy / z.sigmaLat;
    const d2 = nx * nx + ny * ny;
    if (d2 > 9.0) continue;
    const w = z.boost * Math.exp(-0.5 * d2);
    if (w > maxBoost) maxBoost = w;
    sumOverlap += w;
  }
  // Dominant zone + gentle 20% synergy from neighboring overlapping belts (prevents spikes)
  return maxBoost + (sumOverlap - maxBoost) * 0.2;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function grainTerrainFactor(terrain: TerrainKind): number {
  switch (terrain) {
    case 'steppe':
      return 1.24; // Vast deep-humus arable steppe potential once plowed
    case 'plains':
      return 1.14;
    case 'hills':
      return 0.54;
    case 'forest':
      return 0.48;
    case 'marsh':
      return 0.56; // Reclaimed river deltas & polders yield steady crops/dairy
    case 'mountains':
      return 0.16;
  }
}

function fiberTerrainFactor(terrain: TerrainKind): number {
  switch (terrain) {
    case 'plains':
      return 1.05;
    case 'steppe':
      return 0.92;
    case 'hills':
      return 0.80; // Sheep/pastoral wool & highland flax
    case 'forest':
      return 0.62;
    case 'marsh':
      return 0.50;
    case 'mountains':
      return 0.30; // Transhumant wool only
  }
}

/**
 * Computes real-world historical agricultural district caps (`grainCap`, `fiberCap`)
 * for a state from its constituent locations, coordinates, terrain, rivers, and area.
 *
 * Output ranges:
 *   - grainCap: 2 .. 64  (micro rocky/arctic city-states ~2–4; fertile W. Europe ~14–26;
 *                         Hungary/Wallachia/Lombardy ~20–38; Ukrainian chernozem ~32–64)
 *   - fiberCap: 1 .. 36  (scaled proportionally to flax/hemp/wool/cotton geography)
 */
export function computeAgriPotential(
  members: readonly AgriLocationInput[],
  hasRiver: boolean,
  isCoastal: boolean,
  totalAreaKm2?: number,
): AgriPotentialResult {
  if (members.length === 0) {
    return { grainCap: 2, fiberCap: 1 };
  }

  let areaSum = 0;
  let wLon = 0;
  let wLat = 0;
  let gTerrSum = 0;
  let fTerrSum = 0;
  let grainRgo = 0;
  let fiberRgo = 0;

  for (const m of members) {
    const a = Math.max(100, m.areaKm2);
    areaSum += a;
    wLon += m.lon * a;
    wLat += m.lat * a;
    gTerrSum += grainTerrainFactor(m.terrain) * a;
    fTerrSum += fiberTerrainFactor(m.terrain) * a;
    if (m.rgoGoodId === 0) grainRgo += 1;
    else if (m.rgoGoodId === 4) fiberRgo += 1;
  }

  const effArea = totalAreaKm2 && totalAreaKm2 > 0 ? totalAreaKm2 : areaSum;
  const lon = wLon / areaSum;
  const lat = wLat / areaSum;
  const gTerr = gTerrSum / areaSum;
  const fTerr = fTerrSum / areaSum;

  // Sublinear arable-area scaling so vast plains clearly dominate tiny realms while
  // hyper-fertile compact alluvial basins (Po Valley, Sicily, Picardy) remain standout.
  const areaFactor = Math.sqrt(Math.max(200, effArea) / 10000);

  // Growing-season climate curve: gentle drop north of 56°N -> sub-arctic penalty above 64°N.
  const northPenalty = 1.0 - 0.72 * smoothstep(55.5, 67.0, lat);
  // Subtle Atlantic bog/cloud wetness drag on grain far west (Ireland/W. Scotland) without punishing England.
  const bogPenalty = lon < -6.8 && lat > 51.0 ? 0.80 : 1.0;

  const grainSoil = 0.85 + evalZones(lon, lat, GRAIN_SOIL_ZONES);
  const fiberSoil = 0.72 + evalZones(lon, lat, FIBER_SOIL_ZONES);
  // Black-earth forest-steppe (e.g. Tambov/Voronezh edge) clears far more richly than boreal taiga
  const chernozemClearingBonus = gTerr < 0.75 && grainSoil > 1.7 ? 1.0 + Math.min(0.32, (grainSoil - 1.7) * 0.45) : 1.0;

  const riverBonus = hasRiver ? 1.18 : 1.0;
  const fiberRiverBonus = hasRiver ? 1.12 : 1.0;
  // Mild coastal arable moderation (less inland sweep) vs pasture/fiber stability
  const coastGrainAdj = isCoastal && effArea < 3000 ? 0.90 : 1.0;

  // Moderate synergy from local agricultural village RGO designations (not dominating soil+area)
  const grainRgoMult = 1.0 + Math.min(0.28, (grainRgo / members.length) * 0.24);
  const fiberRgoMult = 1.0 + Math.min(0.32, (fiberRgo / members.length) * 0.30);

  // Scale factors calibrated so:
  //   - Venice (316 km² marsh) ≈ 2–3
  //   - Tyrol (31k km² Alpine mountains) ≈ 5–6
  //   - Northern Scandinavia ≈ 2–5
  //   - Good Western/Central Europe plains (Picardy, East Anglia, Lombardy, Greater Poland) ≈ 16–28
  //   - Danube/Hungary/Wallachia/Volhynia/Moldavia ≈ 28–42
  //   - Prime Ukrainian & Black-Earth Chernozem (Zaporizhzhia, Poltava, Voronezh, Ruthenia, Donets) ≈ 40–64
  const rawGrain =
    6.4 *
    areaFactor *
    grainSoil *
    gTerr *
    chernozemClearingBonus *
    northPenalty *
    bogPenalty *
    riverBonus *
    coastGrainAdj *
    grainRgoMult;

  const fiberNorthPenalty = 1.0 - 0.65 * smoothstep(57.0, 68.0, lat);
  const rawFiber =
    5.4 *
    areaFactor *
    fiberSoil *
    fTerr *
    fiberNorthPenalty *
    fiberRiverBonus *
    fiberRgoMult;

  return {
    grainCap: Math.round(clamp(rawGrain, 2, 64)),
    fiberCap: Math.round(clamp(rawFiber, 1, 36)),
  };
}
