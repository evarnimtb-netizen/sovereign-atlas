import React, { memo } from 'react';
import { MapModeIcon, UiIcon } from './icons/index.tsx';

export interface ProvinceSceneArtProps {
  terrain: string; // 'plains' | 'farmland' | 'hills' | 'mountains' | 'forest' | 'marsh' | 'steppe' | ...
  isCoastal: boolean;
  urbanization: number; // 0..1
  gdpPerCapita?: number;
  lat?: number;
  stateName: string;
  height?: number;
}

type TerrainKind = 'mountains' | 'hills' | 'forest' | 'marsh' | 'steppe' | 'farmland';

export type ProvinceBannerKey =
  | 'farmland_plains'
  | 'coastal_port'
  | 'grand_city'
  | 'forest_woodland'
  | 'hills_highlands'
  | 'alpine_mountains'
  | 'mediterranean'
  | 'northern_tundra';

export const PROVINCE_BANNER_KEYS: readonly ProvinceBannerKey[] = [
  'farmland_plains',
  'coastal_port',
  'grand_city',
  'forest_woodland',
  'hills_highlands',
  'alpine_mountains',
  'mediterranean',
  'northern_tundra',
];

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

function terrainLabel(kind: TerrainKind, isCoastal: boolean, lat?: number): string {
  if (kind === 'marsh') return lat !== undefined && lat >= 50.5 && lat <= 54.0 ? 'Polders & Marsh' : 'Marshland';
  if (kind === 'mountains') return 'Alpine Mountains';
  if (kind === 'hills') return lat !== undefined && lat <= 49.5 ? 'Vineyard Hills' : 'Rolling Hills';
  if (kind === 'forest') return 'Woodland';
  if (kind === 'steppe') return 'Fertile Steppe';
  return isCoastal ? 'Coastal Plains' : 'Farmland';
}

function settlementTierInfo(urbanization: number, gdpPerCapita?: number): {
  tier: 0 | 1 | 2 | 3;
  label: string;
} {
  const u = Math.max(0, Math.min(1, urbanization));
  const richBoost = gdpPerCapita !== undefined && gdpPerCapita >= 2.2 ? 0.06 : 0;
  const eff = u + richBoost;
  if (eff >= 0.42) return { tier: 3, label: 'Grand City' };
  if (eff >= 0.22) return { tier: 2, label: 'Market Town' };
  if (eff >= 0.10) return { tier: 1, label: 'Village' };
  return { tier: 0, label: 'Hamlet' };
}

function resolveProvinceBannerKey(
  rawTerrain: string,
  kind: TerrainKind,
  isCoastal: boolean,
  tier: 0 | 1 | 2 | 3,
  lat: number,
): ProvinceBannerKey {
  const rawLower = (rawTerrain || '').toLowerCase();
  if (kind === 'mountains') return 'alpine_mountains';
  if (rawLower.includes('tundra') || rawLower.includes('taiga') || (lat >= 58.5 && tier < 3)) {
    return 'northern_tundra';
  }
  if (tier >= 3 && !isCoastal) return 'grand_city';
  if (lat < 43.5 && (kind === 'hills' || kind === 'farmland' || kind === 'steppe')) {
    return 'mediterranean';
  }
  if (isCoastal && (tier >= 2 || kind === 'farmland' || kind === 'marsh')) return 'coastal_port';
  if (kind === 'forest') return 'forest_woodland';
  if (kind === 'hills') return 'hills_highlands';
  if (tier >= 3) return 'grand_city';
  return 'farmland_plains';
}

export const ProvinceSceneArt: React.FC<ProvinceSceneArtProps> = memo(function ProvinceSceneArt({
  terrain,
  isCoastal,
  urbanization,
  gdpPerCapita,
  lat = 48,
  stateName,
  height = 116,
}) {
  const kind = classifyTerrain(terrain);
  const { tier, label: tierLabel } = settlementTierInfo(urbanization, gdpPerCapita);
  const tLabel = terrainLabel(kind, isCoastal, lat);
  const bannerKey = resolveProvinceBannerKey(terrain, kind, isCoastal, tier, lat);
  const bannerSrc = `${import.meta.env.BASE_URL}assets/ui/provinces/prov_${bannerKey}.jpg`;

  return (
    <div
      className="prov-banner-frame"
      style={{ height }}
      aria-label={`${stateName}: ${tLabel}, ${tierLabel}`}
    >
      <img
        className="prov-banner-img"
        src={bannerSrc}
        alt=""
        draggable={false}
        decoding="async"
      />
      <div className="prov-banner-vignette" aria-hidden="true" />

      {/* Crisp Terrain & Settlement Tier Chips */}
      <div className="prov-banner-chips">
        <span className="prov-banner-chip">
          <MapModeIcon mode="terrain" size={14} className="prov-banner-icon" />
          <span>{tLabel}</span>
          {isCoastal && <span className="prov-banner-port">· Port</span>}
        </span>

        <span className="prov-banner-chip prov-banner-chip-tier">
          <UiIcon name={tier >= 2 ? 'prestige' : 'build'} size={14} className="prov-banner-icon" />
          <span>{tierLabel}</span>
        </span>
      </div>
    </div>
  );
});
