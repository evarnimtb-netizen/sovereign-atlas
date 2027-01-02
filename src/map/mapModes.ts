import { COUNTRIES_1667, type CountrySeed } from '../data/scenario1667.ts';
import { getBookmarkCountries, resolveStateOwnerKey } from '../data/scenario1836.ts';
import { IDEOLOGIES, INTEREST_GROUPS } from '../data/politics.ts';
import type { StateNode, StateResourceCaps } from '../types/map.ts';
import type { BookmarkId, MapMode, ParadoxMapMode } from '../types/sim.ts';

/** All 10 Paradox-grade cartographic map modes (Q..P). */
export type GlobeMapMode = ParadoxMapMode;

export interface MapModeLegendStop {
  color: string;
  label: string;
}

export interface MapModeSwatch {
  color: string;
  label: string;
}

export interface MapModeMeta {
  index: number;
  id: GlobeMapMode;
  label: string;
  shortLabel: string;
  hotkey: string;
  description: string;
  kind: 'categorical' | 'continuous';
  legendStops?: readonly MapModeLegendStop[];
  swatches?: readonly MapModeSwatch[];
  unit?: string;
}

interface Rgb {
  r: number;
  g: number;
  b: number;
}

function hexToRgb(hex: string): Rgb {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return {
    r: (n >> 16) & 255,
    g: (n >> 8) & 255,
    b: n & 255,
  };
}

function clamp01(t: number): number {
  return t < 0 ? 0 : t > 1 ? 1 : t;
}

function lerpRgb(a: Rgb, b: Rgb, t: number): Rgb {
  const u = clamp01(t);
  return {
    r: Math.round(a.r + (b.r - a.r) * u),
    g: Math.round(a.g + (b.g - a.g) * u),
    b: Math.round(a.b + (b.b - a.b) * u),
  };
}

function rgbToHex(c: Rgb): string {
  const r = Math.max(0, Math.min(255, c.r)).toString(16).padStart(2, '0');
  const g = Math.max(0, Math.min(255, c.g)).toString(16).padStart(2, '0');
  const b = Math.max(0, Math.min(255, c.b)).toString(16).padStart(2, '0');
  return `#${r}${g}${b}`;
}

function sampleRamp(stops: readonly { pos: number; rgb: Rgb }[], t: number): string {
  const u = clamp01(t);
  for (let i = 1; i < stops.length; i++) {
    if (u <= stops[i].pos) {
      const prev = stops[i - 1];
      const next = stops[i];
      const localT = (u - prev.pos) / Math.max(1e-6, next.pos - prev.pos);
      return rgbToHex(lerpRgb(prev.rgb, next.rgb, localT));
    }
  }
  return rgbToHex(stops[stops.length - 1].rgb);
}

// Tasteful Paradox mineral color ramps (zero neon, zero washed-out grey)
const GDP_RAMP = [
  { pos: 0.0, rgb: hexToRgb('#e5dbc2') }, // warm ivory
  { pos: 0.34, rgb: hexToRgb('#d8a64c') }, // amber
  { pos: 0.66, rgb: hexToRgb('#b8742c') }, // burnt gold
  { pos: 1.0, rgb: hexToRgb('#286d57') }, // deep emerald
] as const;

const MARKET_RAMP = [
  { pos: 0.0, rgb: hexToRgb('#a6443d') }, // isolated crimson terracotta
  { pos: 0.35, rgb: hexToRgb('#cf9444') }, // ochre
  { pos: 0.68, rgb: hexToRgb('#679a8d') }, // coastal sage
  { pos: 1.0, rgb: hexToRgb('#256c8a') }, // cobalt teal hub
] as const;

const CONTROL_RAMP = [
  { pos: 0.0, rgb: hexToRgb('#9c3636') }, // distant / isolated crimson
  { pos: 0.38, rgb: hexToRgb('#cf9a3c') }, // provincial gold
  { pos: 0.72, rgb: hexToRgb('#599464') }, // integrated laurel
  { pos: 1.0, rgb: hexToRgb('#1f6d4c') }, // core capital emerald
] as const;

const SOL_RAMP = [
  { pos: 0.0, rgb: hexToRgb('#9c4347') }, // slate-red
  { pos: 0.33, rgb: hexToRgb('#d6bc88') }, // warm sand
  { pos: 0.67, rgb: hexToRgb('#6aa06a') }, // bright sage
  { pos: 1.0, rgb: hexToRgb('#2d918e') }, // luminous teal
] as const;

const WARFARE_RAMP = [
  { pos: 0.0, rgb: hexToRgb('#717b84') }, // calm slate-parchment peace
  { pos: 0.18, rgb: hexToRgb('#8a7e6e') }, // tense border
  { pos: 0.52, rgb: hexToRgb('#cc8739') }, // contested campaign amber
  { pos: 0.80, rgb: hexToRgb('#b83c37') }, // active crimson theater
  { pos: 1.0, rgb: hexToRgb('#7f1f24') }, // devastated / blockaded front
] as const;

// Action Lens ROI heatmap (muted slate-teal -> emerald -> antique gold)
const LENS_ROI_RAMP = [
  { pos: 0.0, rgb: hexToRgb('#244a4d') },
  { pos: 0.35, rgb: hexToRgb('#37855a') },
  { pos: 0.72, rgb: hexToRgb('#79da9f') },
  { pos: 1.0, rgb: hexToRgb('#efbf6d') },
] as const;

/** Maps a normalized lens score (0..1) to an emerald→gold ROI heatmap hex color. */
export function sampleLensRoiColor(score: number): string {
  return sampleRamp(LENS_ROI_RAMP, clamp01(score));
}

export const IDEOLOGY_PALETTE: readonly string[] = [
  '#8d6e63', // 0 Aristocratic / Landowners
  '#c4902c', // 1 Mercantile / Industrialists
  '#b57c3c', // 2 Industrialist
  '#9e4747', // 3 Laborist / Trade Unions
  '#4c7b99', // 4 Liberal / Intelligentsia
  '#3e6b8a', // 5 Republican
  '#7c647d', // 6 Traditionalist
  '#566473', // 7 Militarist / Armed Forces
  '#758a4b', // 8 Agrarian / Rural Folk
  '#4e5f7a', // 9 Statist
  '#5b8f7a', // 10 Reformist
  '#6e4756', // 11 Reactionary
];

export const IG_PALETTE: readonly string[] = INTEREST_GROUPS.map((ig) => ig.color);

export const RESOURCE_SWATCHES = [
  { key: 'grain', label: 'Grain', color: '#c9a44b' },
  { key: 'wood', label: 'Wood', color: '#4f7351' },
  { key: 'coal', label: 'Coal', color: '#3b4a5d' },
  { key: 'iron', label: 'Iron', color: '#9c5643' },
  { key: 'fiber', label: 'Fiber', color: '#a86b7a' },
  { key: 'oil', label: 'Oil', color: '#3c3e6b' },
] as const;

export const DIPLOMATIC_SWATCHES = [
  { label: 'Your Realm', color: '#2d8a58' },
  { label: 'Ally / Union', color: '#35689e' },
  { label: 'Trade Partner', color: '#4b9896' },
  { label: 'Neutral', color: '#a8a090' },
  { label: 'Rival / Embargo', color: '#c9782e' },
  { label: 'War / Hostile', color: '#9e2c2b' },
] as const;

const WARM_STONE_RGB = hexToRgb('#8a8274');
const RESOURCE_RGBS = RESOURCE_SWATCHES.map((s) => hexToRgb(s.color));

/** All 10 Paradox Map Modes (indices 0..9, hotkeys Q..P) driving LensBar & live legends. */
export const MAP_MODE_META: readonly MapModeMeta[] = [
  {
    index: 0,
    id: 'political',
    label: 'Political Atlas',
    shortLabel: 'Pol',
    hotkey: 'Q',
    description: 'Sovereign realms glazed over physical relief with colored frontier ribbons.',
    kind: 'categorical',
    swatches: [
      { color: '#2f6f7e', label: 'Venice' },
      { color: '#c47a2c', label: 'Holland' },
      { color: '#3e5f8a', label: 'France' },
      { color: '#8f343c', label: 'England' },
      { color: '#3f6e6e', label: 'Ragusa' },
      { color: '#9c5243', label: 'Hamburg' },
      { color: '#c2a96b', label: 'Austria' },
      { color: '#587f68', label: 'Ottomans' },
    ],
  },
  {
    index: 1,
    id: 'terrain',
    label: 'Physical Relief',
    shortLabel: 'Ter',
    hotkey: 'W',
    description: 'Pure sunlit topographic relief, forests, river basins, and alpine snowcaps.',
    kind: 'categorical',
    swatches: [
      { color: '#5d7c4c', label: 'Lowlands' },
      { color: '#3a5738', label: 'Forest' },
      { color: '#877d5c', label: 'Highlands' },
      { color: '#75685d', label: 'Alpine Rock' },
      { color: '#ebe6dc', label: 'Snowcaps' },
    ],
  },
  {
    index: 2,
    id: 'market',
    label: 'Markets & Trade',
    shortLabel: 'Mkt',
    hotkey: 'E',
    description: 'Market access spheres and your top 10 primary trade routes.',
    kind: 'continuous',
    unit: '%',
    legendStops: [
      { color: '#a6443d', label: 'Isolated' },
      { color: '#cf9444', label: 'Frontier' },
      { color: '#679a8d', label: 'Connected' },
      { color: '#256c8a', label: 'Trade Hub' },
    ],
  },
  {
    index: 3,
    id: 'control',
    label: 'Control & Proximity',
    shortLabel: 'Ctrl',
    hotkey: 'R',
    description: 'Administrative control radiating from capitals along roads, ports, and rail.',
    kind: 'continuous',
    unit: '%',
    legendStops: [
      { color: '#9c3636', label: '20% Remote' },
      { color: '#cf9a3c', label: '55% Province' },
      { color: '#599464', label: '80% Integrated' },
      { color: '#1f6d4c', label: '100% Capital' },
    ],
  },
  {
    index: 4,
    id: 'gdp',
    label: 'Wealth / GDP per Capita',
    shortLabel: 'GDP',
    hotkey: 'T',
    description: 'Emergent economic output per person across industrial and maritime hubs.',
    kind: 'continuous',
    unit: '£/cap',
    legendStops: [
      { color: '#e5dbc2', label: 'Agrarian' },
      { color: '#d8a64c', label: 'Developing' },
      { color: '#b8742c', label: 'Prosperous' },
      { color: '#286d57', label: 'Core Hub' },
    ],
  },
  {
    index: 5,
    id: 'sol',
    label: 'Standard of Living',
    shortLabel: 'SoL',
    hotkey: 'Y',
    description: 'Material well-being relative to local goods basket costs (1–30).',
    kind: 'continuous',
    unit: 'SoL',
    legendStops: [
      { color: '#9c4347', label: '5 Impoverished' },
      { color: '#d6bc88', label: '11 Modest' },
      { color: '#6aa06a', label: '18 Affluent' },
      { color: '#2d918e', label: '26+ Golden' },
    ],
  },
  {
    index: 6,
    id: 'ideology',
    label: 'Politics & Ideology',
    shortLabel: 'Ideo',
    hotkey: 'U',
    description: 'Dominant political ideology and interest group clout.',
    kind: 'categorical',
    swatches: [
      { color: IDEOLOGY_PALETTE[0], label: 'Aristocratic' },
      { color: IDEOLOGY_PALETTE[1], label: 'Mercantile' },
      { color: IDEOLOGY_PALETTE[4], label: 'Liberal' },
      { color: IDEOLOGY_PALETTE[6], label: 'Traditional' },
      { color: IDEOLOGY_PALETTE[7], label: 'Militarist' },
      { color: IDEOLOGY_PALETTE[8], label: 'Agrarian' },
      { color: IDEOLOGY_PALETTE[3], label: 'Laborist' },
    ],
  },
  {
    index: 7,
    id: 'resources',
    label: 'Resources & RGOs',
    shortLabel: 'Res',
    hotkey: 'I',
    description: 'Natural endowment ceiling: richest local extractive resource.',
    kind: 'categorical',
    swatches: RESOURCE_SWATCHES.map((s) => ({ color: s.color, label: s.label })),
  },
  {
    index: 8,
    id: 'diplomatic',
    label: 'Diplomatic Relations',
    shortLabel: 'Dip',
    hotkey: 'O',
    description: 'Allies, trade partners, rivals, embargoes, and war enemies relative to your realm.',
    kind: 'categorical',
    swatches: DIPLOMATIC_SWATCHES,
  },
  {
    index: 9,
    id: 'warfare',
    label: 'Theaters & Supply',
    shortLabel: 'War',
    hotkey: 'P',
    description: 'Active strategic theaters, devastation, and your top 10 supply/blockade arcs.',
    kind: 'continuous',
    legendStops: [
      { color: '#717b84', label: 'Peace' },
      { color: '#cc8739', label: 'Contested' },
      { color: '#b83c37', label: 'Active Front' },
      { color: '#7f1f24', label: 'Siege / Blockade' },
    ],
  },
] as const;

const POLITICAL_SWATCH_KEYS = [
  'venice',
  'dutch',
  'france',
  'england',
  'ragusa',
  'hamburg',
  'austria',
  'ottoman',
] as const;

/** Returns bookmark-aware Political map mode legend swatches (e.g., Holland/England in 1667, Netherlands/Britain in 1836). */
export function getPoliticalLegendSwatches(bookmark?: BookmarkId): readonly MapModeSwatch[] {
  const list = bookmark ? getBookmarkCountries(bookmark) : activeCountries;
  const byKey = new Map(list.map((c) => [c.key, c]));
  return POLITICAL_SWATCH_KEYS.map((key) => {
    const c = byKey.get(key);
    return {
      color: c?.color ?? '#6c747a',
      label: c?.shortName ?? key,
    };
  });
}

let activeBookmark: BookmarkId = '1667';
let activeCountries: readonly CountrySeed[] = COUNTRIES_1667;
let activeCountryRgbs: Rgb[] = COUNTRIES_1667.map((c) => hexToRgb(c.color));
const COUNTRY_ID_BY_KEY = new Map<string, number>(
  COUNTRIES_1667.map((c) => [c.key, c.id]),
);

/** Switches country names, capitals, and palette colors to the active bookmark (`1667` / `1836`). */
export function setActiveBookmarkCountries(bookmark: BookmarkId): void {
  activeBookmark = bookmark;
  activeCountries = getBookmarkCountries(bookmark);
  activeCountryRgbs = activeCountries.map((c) => hexToRgb(c.color));
  // Keep MAP_MODE_META[0] swatches synchronized for any consumer inspecting MAP_MODE_META directly
  (MAP_MODE_META[0] as { swatches?: readonly MapModeSwatch[] }).swatches =
    getPoliticalLegendSwatches(bookmark);
}

export function getActiveBookmark(): BookmarkId {
  return activeBookmark;
}

const dynamicCountryMeta = new Map<number, { seed: CountrySeed; rgb: Rgb }>();

/** Registers a dynamic daughter country's name & derived color for map rendering and UI lookups. */
export function registerDynamicCountryMeta(
  childId: number,
  parentId: number,
  name: string,
  colorRgb: readonly [number, number, number],
): void {
  const parent = getCountryById(parentId);
  const [r, g, b] = colorRgb;
  const hex = rgbToHex({ r, g, b });
  dynamicCountryMeta.set(childId, {
    rgb: { r, g, b },
    seed: {
      ...(parent ?? COUNTRIES_1667[0]),
      id: childId,
      key: `daughter_${childId}`,
      name,
      shortName: name.length > 18 ? name.slice(0, 17).trimEnd() + '…' : name,
      color: hex,
    },
  });
}

export function clearDynamicCountryMeta(): void {
  dynamicCountryMeta.clear();
}

export function getCountryById(countryId: number): CountrySeed | undefined {
  if (countryId < 0) return undefined;
  const dyn = dynamicCountryMeta.get(countryId);
  if (dyn) return dyn.seed;
  return activeCountries[countryId] ?? COUNTRIES_1667[countryId];
}

export function getCountryIdByKey(key: string): number {
  const norm = (key ?? '').trim().toLowerCase();
  if (!norm || norm === 'antarctica_unclaimed' || norm === 'unclaimed' || norm === 'unowned' || norm === 'none') {
    return -1;
  }
  const id = COUNTRY_ID_BY_KEY.get(key);
  return id !== undefined ? id : -1;
}

/** Resolves a state's owner country ID for the given bookmark (`1667` / `1836`). */
export function resolveBookmarkOwnerId(
  stateName: string,
  baseOwnerKey: string,
  bookmark: BookmarkId = activeBookmark,
): number {
  const ownerKey = resolveStateOwnerKey(stateName, baseOwnerKey, bookmark);
  return getCountryIdByKey(ownerKey);
}

export function getCountryColor(countryId: number): string {
  return getCountryById(countryId)?.color ?? '#6c747a';
}

export function getCountryRgbTuple(countryId: number): [number, number, number] {
  if (countryId < 0) return [202, 214, 224];
  const dyn = dynamicCountryMeta.get(countryId);
  if (dyn) return [dyn.rgb.r, dyn.rgb.g, dyn.rgb.b];
  const c = activeCountryRgbs[countryId];
  return c ? [c.r, c.g, c.b] : [108, 116, 122];
}

export function getMapModeMeta(mode: GlobeMapMode): MapModeMeta {
  const meta = MAP_MODE_META.find((m) => m.id === mode) ?? MAP_MODE_META[0];
  if (meta.id === 'political') {
    return { ...meta, swatches: getPoliticalLegendSwatches() };
  }
  return meta;
}

export function normalizeMapMode(mode: GlobeMapMode | MapMode | number): GlobeMapMode {
  if (typeof mode === 'number') {
    const found = MAP_MODE_META[mode];
    return found ? found.id : 'political';
  }
  switch (mode) {
    case 'political':
      return 'political';
    case 'terrain':
      return 'terrain';
    case 'market':
    case 'market_access':
    case 'trade_volume':
      return 'market';
    case 'control':
      return 'control';
    case 'gdp':
    case 'wealth':
      return 'gdp';
    case 'sol':
    case 'literacy':
      return 'sol';
    case 'ideology':
      return 'ideology';
    case 'resources':
      return 'resources';
    case 'diplomatic':
      return 'diplomatic';
    case 'warfare':
    case 'war':
    case 'unrest':
      return 'warfare';
    default:
      return 'political';
  }
}

export function getMapModeIndex(mode: GlobeMapMode): number {
  return getMapModeMeta(mode).index;
}

export function computeRichestResource(res: StateResourceCaps): {
  index: number;
  strength: number;
} {
  // Grain (2..64) and fiber (1..36) reflect real arable district scale, while extractive
  // resources stay on 0..12 — normalize agri down to the same visual index before picking.
  const normGrain = res.grainCap / 3.2;
  const normFiber = res.fiberCap / 2.0;
  const weighted = [
    normGrain * 0.85,
    res.woodCap * 0.92,
    res.coalCap * 1.28,
    res.ironCap * 1.25,
    normFiber * 1.05,
    res.oilCap * 1.45,
  ];
  let bestIdx = 0;
  let bestVal = weighted[0];
  let rawBest = normGrain;
  const raws = [
    normGrain,
    res.woodCap,
    res.coalCap,
    res.ironCap,
    normFiber,
    res.oilCap,
  ];
  for (let i = 1; i < 6; i++) {
    if (weighted[i] > bestVal) {
      bestVal = weighted[i];
      bestIdx = i;
      rawBest = raws[i];
    }
  }
  return { index: bestIdx, strength: clamp01(rawBest / 12.0) };
}

/** Sensible initial geographic tint before the first WASM snapshot arrives. */
export function computeInitialMetric(
  mode: GlobeMapMode,
  state: StateNode,
  playerCountryId: number | null = 0,
): number {
  const cid = getCountryIdByKey(state.initialCountryId);
  const cSeed = getCountryById(cid);
  switch (mode) {
    case 'political':
    case 'terrain':
      return cid;
    case 'market': {
      const coast = state.coastal ? 0.22 + state.harborQuality * 0.35 : 0;
      const river = state.riverId ? 0.22 : 0;
      const terrainPenalty =
        state.terrain === 'mountains' ? -0.18 : state.terrain === 'marsh' ? -0.08 : 0.05;
      return clamp01(0.42 + coast + river + terrainPenalty);
    }
    case 'control': {
      const isCap = cSeed?.capitalHubName === state.name;
      if (isCap) return 1.0;
      return clamp01(0.55 + (state.coastal ? 0.16 : 0) + (state.riverId ? 0.12 : 0));
    }
    case 'gdp': {
      const lit = cSeed ? cSeed.baseLiteracy : 0.25;
      const hub = state.harborQuality * 0.5 + (state.riverId ? 0.28 : 0);
      return 0.65 + lit * 1.9 + hub * 0.8;
    }
    case 'sol': {
      const lit = cSeed ? cSeed.baseLiteracy : 0.25;
      return 7.5 + lit * 15 + (state.coastal ? 2.1 : 0);
    }
    case 'ideology':
      return cSeed?.cabinet[0]?.ideologyId ?? 0;
    case 'resources':
      return computeRichestResource(state.resources).index;
    case 'diplomatic':
      return playerCountryId !== null && cid === playerCountryId ? 1.0 : 0.4;
    case 'warfare':
      return 0;
  }
}

export interface ColorContext {
  mode: GlobeMapMode;
  stateId: number;
  ownerId: number;
  metric: number;
  metricMin: number;
  metricMax: number;
  state: StateNode;
}

/** Resolves a tasteful [r, g, b] tuple (0..255) for GPU palette texture uploads. */
export function getStateFillRgb(ctx: ColorContext): [number, number, number] {
  const rgb = hexToRgb(getStateFillColor(ctx));
  return [rgb.r, rgb.g, rgb.b];
}

/** Resolves a tasteful hex fill color for a single European state. */
export function getStateFillColor(ctx: ColorContext): string {
  const { mode, stateId, ownerId, metric, metricMin, metricMax, state } = ctx;

  switch (mode) {
    case 'political':
    case 'terrain': {
      if (ownerId < 0) {
        // Unclaimed / Antarctic ice-shelf territory: crisp pale glacial slate
        const hash = ((stateId * 2654435761) >>> 0) % 7;
        const delta = (hash - 3) * 1.5;
        return rgbToHex({
          r: Math.round(202 + delta),
          g: Math.round(214 + delta),
          b: Math.round(224 + delta),
        });
      }
      const base = activeCountryRgbs[ownerId] ?? { r: 108, g: 116, b: 122 };
      const hash = ((stateId * 2654435761) >>> 0) % 11;
      const delta = (hash - 5) * 1.8;
      return rgbToHex({
        r: Math.round(base.r + delta),
        g: Math.round(base.g + delta),
        b: Math.round(base.b + delta),
      });
    }

    case 'market': {
      const t =
        metricMax <= 1.25 && metricMin >= 0
          ? clamp01(metric)
          : clamp01((metric - metricMin) / Math.max(0.05, metricMax - metricMin));
      return sampleRamp(MARKET_RAMP, t);
    }

    case 'control': {
      const t = clamp01((metric - 0.18) / 0.82);
      return sampleRamp(CONTROL_RAMP, t);
    }

    case 'gdp': {
      const span = metricMax - metricMin;
      const t =
        span > 0.05
          ? clamp01((metric - metricMin) / span)
          : clamp01((metric - 0.5) / 4.5);
      return sampleRamp(GDP_RAMP, Math.pow(t, 0.78));
    }

    case 'sol': {
      let t: number;
      if (metricMax <= 1.2 && metricMin >= 0) {
        t = clamp01(metric);
      } else {
        t = clamp01((metric - 5) / 21);
      }
      return sampleRamp(SOL_RAMP, t);
    }

    case 'ideology': {
      const idx = Math.max(0, Math.round(metric));
      if (idx < IDEOLOGY_PALETTE.length) {
        return IDEOLOGY_PALETTE[idx];
      }
      return IG_PALETTE[idx % IG_PALETTE.length] ?? IDEOLOGY_PALETTE[0];
    }

    case 'resources': {
      const richest = computeRichestResource(state.resources);
      const rgb = RESOURCE_RGBS[richest.index] ?? RESOURCE_RGBS[0];
      return rgbToHex(lerpRgb(WARM_STONE_RGB, rgb, 0.35 + richest.strength * 0.65));
    }

    case 'diplomatic': {
      // Encoded stance relative to player: 1.0=self, 0.8=ally/CU, 0.6=trade/friendly, 0.4=neutral, 0.2=rival/embargo, 0.0=war
      if (metric >= 0.9) return '#2d8a58'; // Your Realm (bright emerald)
      if (metric >= 0.7) return '#35689e'; // Ally / Customs Union (sapphire)
      if (metric >= 0.5) return '#4b9896'; // Trade Partner / Friendly (teal)
      if (metric >= 0.3) return '#a8a090'; // Neutral (warm parchment)
      if (metric >= 0.1) return '#c9782e'; // Rival / Embargo (amber-orange)
      return '#9e2c2b';                    // War / Hostile Play (oxblood crimson)
    }

    case 'warfare': {
      if (!Number.isFinite(metric) || metric <= 0.01) {
        return state.coastal ? '#677480' : '#737c84';
      }
      return sampleRamp(WARFARE_RAMP, clamp01(metric));
    }
  }
}

export function getIdeologyName(ideologyIndex: number): string {
  return IDEOLOGIES[ideologyIndex]?.name ?? 'Traditionalist';
}
