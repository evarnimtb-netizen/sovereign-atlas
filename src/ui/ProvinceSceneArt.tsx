import React, { memo } from 'react';
import { MapModeIcon, UiIcon, type UiIconName } from './icons/index.tsx';

export interface ProvinceSceneArtProps {
  terrain: string; // 'plains' | 'farmland' | 'hills' | 'mountains' | 'forest' | 'marsh' | 'steppe' | ...
  isCoastal: boolean;
  urbanization: number; // 0..1
  gdpPerCapita?: number;
  population?: number;
  buildingCount?: number;
  hasPortBuilding?: boolean;
  isCapital?: boolean;
  lat?: number;
  lon?: number;
  stateName: string;
  height?: number;
}

type TerrainKind = 'mountains' | 'hills' | 'forest' | 'marsh' | 'steppe' | 'farmland';

export type ProvinceBannerKey =
  | 'hamlet_khutor'
  | 'village_parish'
  | 'market_town'
  | 'walled_city'
  | 'grand_city'
  | 'coastal_port'
  | 'farmland_plains'
  | 'hills_highlands'
  | 'forest_woodland'
  | 'alpine_mountains'
  | 'mediterranean'
  | 'northern_tundra';

export const PROVINCE_BANNER_KEYS: readonly ProvinceBannerKey[] = [
  'hamlet_khutor',
  'village_parish',
  'market_town',
  'walled_city',
  'grand_city',
  'coastal_port',
  'farmland_plains',
  'hills_highlands',
  'forest_woodland',
  'alpine_mountains',
  'mediterranean',
  'northern_tundra',
];

export type SettlementTier = 0 | 1 | 2 | 3 | 4;

export interface SettlementTierMeta {
  tier: SettlementTier;
  label: string;
  icon: UiIconName;
}

function classifyTerrain(raw: string): TerrainKind {
  const t = (raw || '').toLowerCase();
  if (t.includes('mount') || t.includes('alp') || t.includes('peak') || t.includes('highland')) {
    return 'mountains';
  }
  if (t.includes('marsh') || t.includes('swamp') || t.includes('wetland') || t.includes('polder') || t.includes('delta')) {
    return 'marsh';
  }
  if (t.includes('forest') || t.includes('wood') || t.includes('taiga') || t.includes('pine')) {
    return 'forest';
  }
  if (t.includes('hill') || t.includes('upland') || t.includes('vine')) {
    return 'hills';
  }
  if (t.includes('steppe') || t.includes('prairie') || t.includes('savanna')) {
    return 'steppe';
  }
  return 'farmland';
}

function hashName(name: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < name.length; i++) {
    h = Math.imul(h ^ name.charCodeAt(i), 16777619) >>> 0;
  }
  return h;
}

function terrainLabel(kind: TerrainKind, isCoastal: boolean, lat?: number): string {
  if (kind === 'marsh') return lat !== undefined && lat >= 50.5 && lat <= 54.0 ? 'Polders & Marsh' : 'Marshland';
  if (kind === 'mountains') return 'Alpine Mountains';
  if (kind === 'hills') return lat !== undefined && lat <= 49.5 ? 'Vineyard Hills' : 'Rolling Hills';
  if (kind === 'forest') return 'Woodland';
  if (kind === 'steppe') return 'Fertile Steppe';
  return isCoastal ? 'Coastal Plains' : 'Farmland';
}

/**
 * Grounded 5-tier European settlement hierarchy (Tier 0 Khutor/Hamlet -> Tier 4 Metropolis/Imperial Capital).
 * Strictly reserves Tier 4 for authentic capitals/megacities (>= 1.2M or major capital).
 */
export function resolveSettlementTier(opts: {
  population?: number;
  buildingCount?: number;
  isCapital?: boolean;
  lon?: number;
  urbanization?: number;
}): SettlementTierMeta {
  const pop = opts.population ?? 260_000;
  const bCount = opts.buildingCount ?? 2;
  const isCap = !!opts.isCapital;
  const lon = opts.lon ?? 10;

  if ((isCap && (pop >= 650_000 || bCount >= 10)) || pop >= 1_200_000) {
    return {
      tier: 4,
      label: isCap ? 'Imperial Capital' : 'Metropolis',
      icon: 'prestige',
    };
  }
  if (pop < 130_000 || (bCount <= 1 && !isCap)) {
    return {
      tier: 0,
      label: lon >= 19.5 ? 'Khutor' : 'Hamlet',
      icon: 'sol',
    };
  }
  if (pop < 320_000 || (bCount <= 3 && !isCap)) {
    return {
      tier: 1,
      label: 'Village',
      icon: 'population',
    };
  }
  if (pop < 680_000 || (bCount <= 7 && !isCap)) {
    return {
      tier: 2,
      label: 'Market Town',
      icon: 'trade',
    };
  }
  return {
    tier: 3,
    label: 'Walled City',
    icon: 'control',
  };
}

function resolveProvinceBannerKey(opts: {
  rawTerrain: string;
  kind: TerrainKind;
  isCoastal: boolean;
  hasPortBuilding: boolean;
  tier: SettlementTier;
  lat: number;
  stateName: string;
}): ProvinceBannerKey {
  const { rawTerrain, kind, isCoastal, hasPortBuilding, tier, lat, stateName } = opts;
  const rawLower = (rawTerrain || '').toLowerCase();
  const h = hashName(stateName || 'Province');
  const isNordic = rawLower.includes('tundra') || rawLower.includes('taiga') || lat >= 58.5;
  const isMed = lat < 43.2;

  // Tier 4: True Metropolis / Imperial Capital
  if (tier === 4) {
    return 'grand_city';
  }

  // Tier 3: Fortified Walled City (or major port hub)
  if (tier === 3) {
    if (isCoastal && hasPortBuilding && h % 3 === 0) return 'coastal_port';
    return 'walled_city';
  }

  // Tier 2: Provincial Market Town (or coastal port town if port exists)
  if (tier === 2) {
    if (isCoastal && hasPortBuilding) return 'coastal_port';
    if (kind === 'mountains') return 'alpine_mountains';
    if (isMed && h % 3 === 0) return 'mediterranean';
    return 'market_town';
  }

  // Tier 0: Frontier Khutor / Rural Hamlet
  if (tier === 0) {
    if (kind === 'mountains') return 'alpine_mountains';
    if (isNordic) return 'northern_tundra';
    if (kind === 'forest' && h % 2 === 0) return 'forest_woodland';
    return 'hamlet_khutor';
  }

  // Tier 1: Agrarian Village — rich biome diversity across Europe
  if (kind === 'mountains') return 'alpine_mountains';
  if (isNordic) return 'northern_tundra';
  if (kind === 'forest') return 'forest_woodland';
  if (kind === 'hills') return h % 2 === 0 ? 'hills_highlands' : 'village_parish';
  if (isMed && (kind === 'farmland' || kind === 'steppe')) {
    return h % 2 === 0 ? 'mediterranean' : 'village_parish';
  }
  return h % 2 === 0 ? 'village_parish' : 'farmland_plains';
}

export const ProvinceSceneArt: React.FC<ProvinceSceneArtProps> = memo(function ProvinceSceneArt({
  terrain,
  isCoastal,
  urbanization,
  population,
  buildingCount,
  hasPortBuilding = false,
  isCapital = false,
  lat = 48,
  lon = 10,
  stateName,
  height = 116,
}) {
  const kind = classifyTerrain(terrain);
  const tierMeta = resolveSettlementTier({
    population,
    buildingCount,
    isCapital,
    lon,
    urbanization,
  });
  const tLabel = terrainLabel(kind, isCoastal, lat);
  const bannerKey = resolveProvinceBannerKey({
    rawTerrain: terrain,
    kind,
    isCoastal,
    hasPortBuilding,
    tier: tierMeta.tier,
    lat,
    stateName,
  });
  const bannerSrc = `${import.meta.env.BASE_URL}assets/ui/provinces/prov_${bannerKey}.webp`;

  return (
    <div
      className="prov-banner-frame"
      style={{ height }}
      aria-label={`${stateName}: ${tLabel}, ${tierMeta.label}`}
    >
      <img
        className="prov-banner-img"
        src={bannerSrc}
        alt=""
        draggable={false}
        decoding="async"
      />
      <div className="prov-banner-vignette" aria-hidden="true" />

      {/* Crisp Terrain & 5-Tier Settlement Chips */}
      <div className="prov-banner-chips">
        <span className="prov-banner-chip">
          <MapModeIcon mode="terrain" size={14} className="prov-banner-icon" />
          <span>{tLabel}</span>
          {isCoastal && <span className="prov-banner-port">· Port</span>}
        </span>

        <span className="prov-banner-chip prov-banner-chip-tier">
          <UiIcon name={tierMeta.icon} size={14} className="prov-banner-icon" />
          <span>{tierMeta.label}</span>
        </span>
      </div>
    </div>
  );
});
