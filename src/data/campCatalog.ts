/**
 * Typed catalog for Landless Camps, Quick-Start Camp Concepts, Upgradeable Modules,
 * Camp Actions (`opcode 70`), and World Chronicle News metadata (`WorldNewsKind`).
 * Strictly synchronized with `src/types/worldLife.ts`.
 */

import {
  CampActionCode,
  type CampArchetypeId,
  type CampModuleId,
  type WorldNewsKind,
} from '../types/worldLife.ts';

export interface CampArchetypeMeta {
  id: CampArchetypeId;
  name: string;
  shortName: string;
  tagline: string;
  startBonus: string;
  preferredRegion: string;
  defaultColorHex: string;
  icon: string;
}

export interface QuickStartCampConcept {
  id: string;
  suggestedName: string;
  archetype: CampArchetypeId;
  lon: number;
  lat: number;
  regionLabel: string;
  colorHex: string;
  tagline: string;
}

export interface CampModuleMeta {
  id: CampModuleId;
  name: string;
  shortName: string;
  maxLevel: 5;
  baseCost: number;
  costGrowth: number;
  summary: string;
  icon: string;
  levelEffects: readonly [string, string, string, string, string];
}

export interface CampActionMeta {
  code: CampActionCode;
  label: string;
  summary: string;
  costHint: string;
  effectPills: readonly string[];
  /** Archetypes that receive a bonus or primary fit for this action. */
  favoredArchetypes?: readonly CampArchetypeId[];
}

export type WorldNewsTone = 'pos' | 'neg' | 'warn' | 'info' | 'gold';
export type WorldNewsCategory =
  | 'wars'
  | 'diplomacy'
  | 'empires'
  | 'camps'
  | 'expeditions'
  | 'crises';

export interface WorldNewsMeta {
  kind: WorldNewsKind;
  label: string;
  tone: WorldNewsTone;
  category: WorldNewsCategory;
  icon: string;
}

export const CAMP_ARCHETYPES: readonly CampArchetypeMeta[] = [
  {
    id: 0,
    name: 'Nomadic Horde / Mobile Band',
    shortName: 'Nomadic Horde',
    tagline: 'Seasonal pastures, swift remounts, and open horizons beneath felt and timber.',
    startBonus: '+20% Forage Efficiency · +10% Move Speed · Level 1 Forage & Stables',
    preferredRegion: 'Eurasian Steppe & Great Plains',
    defaultColorHex: '#5f8f54',
    icon: 'horse',
  },
  {
    id: 1,
    name: 'Merchant Caravan',
    shortName: 'Merchant Caravan',
    tagline: 'Pack trains, credit letters, and bonded scales threading oasis and harbor alike.',
    startBonus: '+25% Trade Stop Profit · +500 Starting Gold · Level 1 Merchant Bazaars',
    preferredRegion: 'Sahara, Silk Road & Monsoon Ports',
    defaultColorHex: '#c89b3c',
    icon: 'scale',
  },
  {
    id: 2,
    name: 'Exiled Court / Pretender',
    shortName: 'Exiled Court',
    tagline: 'A displaced lineage carrying seals, banners, and debts waiting for a rightful return.',
    startBonus: '+15 Starting Renown · Claim Throne Bonus · Level 1 Command Pavilion',
    preferredRegion: 'Borderlands Near Rival Thrones',
    defaultColorHex: '#8d4a6a',
    icon: 'crown',
  },
  {
    id: 3,
    name: 'Mercenary Free Company',
    shortName: 'Free Company',
    tagline: 'Disciplined pikes, muskets, and gunners for hire under the highest honest banner.',
    startBonus: '+25% Contract Payouts · +10 Morale · Level 1 War Banner',
    preferredRegion: 'Contested European & Asian Frontiers',
    defaultColorHex: '#9e3e35',
    icon: 'swords',
  },
  {
    id: 4,
    name: 'Explorer / Polar Expedition',
    shortName: 'Polar Expedition',
    tagline: 'Reinforced sledges, sextants, and winter cabins bound for the white edges of the map.',
    startBonus: '+30% Survey Progress · Cold-Weather Provisions · Level 1 Scribe Archive',
    preferredRegion: 'Antarctica, High Arctic & Pacific',
    defaultColorHex: '#4b7ea8',
    icon: 'compass',
  },
];

export const QUICK_START_CAMPS: readonly QuickStartCampConcept[] = [
  {
    id: 'kazakh_steppe',
    suggestedName: 'Great Horde of the Steppe',
    archetype: 0,
    lon: 68.5,
    lat: 47.2,
    regionLabel: 'Kazakh Steppe',
    colorHex: '#5f8f54',
    tagline: 'Ride between summer river meadows and winter reed valleys across Central Asia.',
  },
  {
    id: 'saharan_gold',
    suggestedName: 'Taghaza–Timbuktu Caravan',
    archetype: 1,
    lon: -3.0,
    lat: 18.8,
    regionLabel: 'Western Sahara',
    colorHex: '#c89b3c',
    tagline: 'Carry salt slabs south and gold dust north along centuries-old desert wells.',
  },
  {
    id: 'venetian_company',
    suggestedName: 'Company of Saint Mark',
    archetype: 3,
    lon: 12.3,
    lat: 45.4,
    regionLabel: 'Northern Italy',
    colorHex: '#9e3e35',
    tagline: 'Veteran pikemen and gunners taking contracts from Mediterranean doges and kings.',
  },
  {
    id: 'antarctic_exp',
    suggestedName: 'Southern Ice Expedition',
    archetype: 4,
    lon: -62.0,
    lat: -64.8,
    regionLabel: 'Antarctic Peninsula',
    colorHex: '#4b7ea8',
    tagline: 'Chart unclaimed ice shelves, winter beside auroras, and claim polar renown.',
  },
  {
    id: 'plains_confed',
    suggestedName: 'Red Cloud Bison Confederacy',
    archetype: 0,
    lon: -102.5,
    lat: 43.2,
    regionLabel: 'Great Plains',
    colorHex: '#4f8061',
    tagline: 'Follow vast migrations across open grass while forging pacts with distant lodges.',
  },
  {
    id: 'pacific_wayfinders',
    suggestedName: 'Te Moana Wayfinder Fleet',
    archetype: 4,
    lon: -158.0,
    lat: -10.5,
    regionLabel: 'Central Pacific',
    colorHex: '#3f7696',
    tagline: 'Double-hulled voyaging canoes reading swell patterns and southern constellations.',
  },
  {
    id: 'exiled_pretender',
    suggestedName: 'Court of the Broken Seal',
    archetype: 2,
    lon: 21.0,
    lat: 50.1,
    regionLabel: 'Central Europe',
    colorHex: '#8d4a6a',
    tagline: 'Rally sympathetic magnates and foreign gold to reclaim an ancestral crown.',
  },
  {
    id: 'silk_road_caravan',
    suggestedName: 'Ferghana Silk Syndicate',
    archetype: 1,
    lon: 71.8,
    lat: 40.4,
    regionLabel: 'Silk Road Oasis',
    colorHex: '#bf8b30',
    tagline: 'Broker fine silk, brass astrolabes, and silver bullion between three empires.',
  },
];

export const CAMP_MODULES: readonly CampModuleMeta[] = [
  {
    id: 0,
    name: 'Command Pavilion',
    shortName: 'Pavilion',
    maxLevel: 5,
    baseCost: 400,
    costGrowth: 1.65,
    summary: 'Envoys’ tent, war table, and standard rack governing renown and contract tier.',
    icon: 'tent',
    levelEffects: [
      'Lvl 1: +4 max camp morale · unlocks basic foreign contracts.',
      'Lvl 2: +8 max morale · +10% renown gain from deeds.',
      'Lvl 3: +12 max morale · unlocks high-tier royal contracts.',
      'Lvl 4: +16 max morale · +25% renown gain · faster claim prep.',
      'Lvl 5: +20 max morale · Sovereign Court banner · −20% settle cost.',
    ],
  },
  {
    id: 1,
    name: 'Forage & Stables',
    shortName: 'Stables',
    maxLevel: 5,
    baseCost: 350,
    costGrowth: 1.6,
    summary: 'Spare mounts, fodder wagons, and pack trains keeping provisions high across deserts and ice.',
    icon: 'horse',
    levelEffects: [
      'Lvl 1: +20% forage yield · lighter move attrition.',
      'Lvl 2: +35% forage yield · +10% movement cadence.',
      'Lvl 3: +50% forage yield · desert & winter supply buffer.',
      'Lvl 4: +70% forage yield · +20% movement cadence.',
      'Lvl 5: +90% forage yield · virtually self-sustaining pack train.',
    ],
  },
  {
    id: 2,
    name: 'Mobile Forge',
    shortName: 'Forge',
    maxLevel: 5,
    baseCost: 420,
    costGrowth: 1.65,
    summary: 'Collapsing bellows, anvils, and wheelwright benches sharpening arms and repairing sledges.',
    icon: 'hammer',
    levelEffects: [
      'Lvl 1: +10% raid yield · repairs axles & horseshoes.',
      'Lvl 2: +20% raid yield · +10% mercenary combat strength.',
      'Lvl 3: +30% raid yield · iron-rimmed expedition sledges.',
      'Lvl 4: +42% raid yield · +25% mercenary combat strength.',
      'Lvl 5: +55% raid yield · master field cannon & tool workshop.',
    ],
  },
  {
    id: 3,
    name: 'Scribe Archive',
    shortName: 'Archive',
    maxLevel: 5,
    baseCost: 380,
    costGrowth: 1.62,
    summary: 'Waterproof chests of charts, star tables, treatises, and diplomatic cipher books.',
    icon: 'scroll',
    levelEffects: [
      'Lvl 1: +15% expedition survey speed · records camp chronicle.',
      'Lvl 2: +30% survey speed · +10% diplomatic contract rewards.',
      'Lvl 3: +45% survey speed · unlocks polar observatory surveys.',
      'Lvl 4: +65% survey speed · +20% research transfer when settled.',
      'Lvl 5: +85% survey speed · world-renowned traveling academy.',
    ],
  },
  {
    id: 4,
    name: 'Merchant Bazaars',
    shortName: 'Bazaars',
    maxLevel: 5,
    baseCost: 400,
    costGrowth: 1.64,
    summary: 'Folding awnings, brass scales, and bills of exchange turning every camp halt into a market.',
    icon: 'scale',
    levelEffects: [
      'Lvl 1: +20% trade stop profit · cheaper provisions.',
      'Lvl 2: +38% trade stop profit · passive toll trickle.',
      'Lvl 3: +55% trade stop profit · unlocks bonded caravan deals.',
      'Lvl 4: +75% trade stop profit · −20% module upgrade discount.',
      'Lvl 5: +100% trade stop profit · nomadic clearinghouse bank.',
    ],
  },
  {
    id: 5,
    name: 'War Banner',
    shortName: 'Banner',
    maxLevel: 5,
    baseCost: 450,
    costGrowth: 1.7,
    summary: 'Drums, heralds, and silk standards rallying veterans for sieges, raids, and restorations.',
    icon: 'flag',
    levelEffects: [
      'Lvl 1: +12% contract success · +5 morale recovery.',
      'Lvl 2: +24% contract success · +10% plunder haul.',
      'Lvl 3: +36% contract success · intimidates border garrisons.',
      'Lvl 4: +50% contract success · faster throne restoration.',
      'Lvl 5: +65% contract success · legendary free-company standard.',
    ],
  },
];

export function campModuleUpgradeCost(moduleId: CampModuleId, currentLevel: number): number {
  const mod = CAMP_MODULES[moduleId];
  if (!mod || currentLevel >= mod.maxLevel) return 0;
  return Math.round(mod.baseCost * Math.pow(mod.costGrowth, Math.max(0, currentLevel)));
}

export const CAMP_ACTIONS: readonly CampActionMeta[] = [
  {
    code: CampActionCode.AcceptContract,
    label: 'Accept Contract',
    summary: 'Sign a mercenary, escort, or survey charter for the host or neighboring realm.',
    costHint: 'Binds camp until complete',
    effectPills: ['Gold Reward', '+Renown', '+Contract Weeks'],
    favoredArchetypes: [3, 4],
  },
  {
    code: CampActionCode.ClaimOrComplete,
    label: 'Claim / Complete',
    summary: 'Collect payout on a finished contract or press your completed mission claim.',
    costHint: 'Requires active contract',
    effectPills: ['++Gold', '++Renown', '+Morale'],
  },
  {
    code: CampActionCode.TradeStop,
    label: 'Trade Stop',
    summary: 'Pitch the merchant awnings beside local markets to sell exotic wares and refill silver.',
    costHint: 'Uses small provisions',
    effectPills: ['+Gold', '+Merchant Goodwill'],
    favoredArchetypes: [1],
  },
  {
    code: CampActionCode.RaidFrontier,
    label: 'Raid Frontier',
    summary: 'Strike poorly guarded border tollhouses and supply trains for fast coin and mounts.',
    costHint: '−Host Relations · Risk Morale',
    effectPills: ['++Loot Gold', '+Renown', '−Peace'],
    favoredArchetypes: [0, 3],
  },
  {
    code: CampActionCode.ExpeditionSurvey,
    label: 'Expedition Survey',
    summary: 'Send sledge or canoe parties outward to chart terrain, currents, and unclaimed shelves.',
    costHint: '−Provisions',
    effectPills: ['+Expedition Progress', '+Renown', '+Science'],
    favoredArchetypes: [4],
  },
  {
    code: CampActionCode.ClaimThroneRestore,
    label: 'Claim Throne / Restore',
    summary: 'Press an exiled dynasty’s banner to seize your ancestral capital and settle as a realm.',
    costHint: 'High Renown & Morale',
    effectPills: ['Settles Realm', 'Restores Dynasty'],
    favoredArchetypes: [2],
  },
  {
    code: CampActionCode.AbandonContract,
    label: 'Abandon Contract',
    summary: 'Break the current charter and march free at a cost to reputation.',
    costHint: '−Renown · −Morale',
    effectPills: ['Clears Contract'],
  },
  {
    code: CampActionCode.ForageProvisions,
    label: 'Forage Provisions',
    summary: 'Hunt, fish, gather fuel, and rest mounts to top up camp stores for the next leg.',
    costHint: '1 turn halt',
    effectPills: ['++Provisions', '+Morale'],
    favoredArchetypes: [0, 4],
  },
];

export const WORLD_NEWS_META: Readonly<Record<WorldNewsKind, WorldNewsMeta>> = {
  war_declared: {
    kind: 'war_declared',
    label: 'War Declared',
    tone: 'neg',
    category: 'wars',
    icon: 'swords',
  },
  peace_signed: {
    kind: 'peace_signed',
    label: 'Peace Signed',
    tone: 'pos',
    category: 'diplomacy',
    icon: 'dove',
  },
  realm_annexed: {
    kind: 'realm_annexed',
    label: 'Realm Annexed',
    tone: 'warn',
    category: 'empires',
    icon: 'flag',
  },
  daughter_founded: {
    kind: 'daughter_founded',
    label: 'Daughter Realm Founded',
    tone: 'gold',
    category: 'empires',
    icon: 'crown',
  },
  daughter_independent: {
    kind: 'daughter_independent',
    label: 'Dominion Independence',
    tone: 'gold',
    category: 'empires',
    icon: 'sparkles',
  },
  regime_transition: {
    kind: 'regime_transition',
    label: 'Regime Transition',
    tone: 'warn',
    category: 'crises',
    icon: 'gavel',
  },
  camp_founded: {
    kind: 'camp_founded',
    label: 'Camp Founded',
    tone: 'info',
    category: 'camps',
    icon: 'tent',
  },
  camp_settled: {
    kind: 'camp_settled',
    label: 'Camp Settled',
    tone: 'pos',
    category: 'camps',
    icon: 'castle',
  },
  camp_exiled: {
    kind: 'camp_exiled',
    label: 'Court Exiled',
    tone: 'neg',
    category: 'camps',
    icon: 'compass',
  },
  expedition_milestone: {
    kind: 'expedition_milestone',
    label: 'Expedition Milestone',
    tone: 'info',
    category: 'expeditions',
    icon: 'compass',
  },
  coalition_formed: {
    kind: 'coalition_formed',
    label: 'Coalition Formed',
    tone: 'warn',
    category: 'diplomacy',
    icon: 'handshake',
  },
  great_wonder: {
    kind: 'great_wonder',
    label: 'Great Work Completed',
    tone: 'gold',
    category: 'empires',
    icon: 'sparkles',
  },
  trade_war: {
    kind: 'trade_war',
    label: 'Trade War',
    tone: 'warn',
    category: 'diplomacy',
    icon: 'scale',
  },
  crisis_event: {
    kind: 'crisis_event',
    label: 'Crisis Event',
    tone: 'neg',
    category: 'crises',
    icon: 'alert',
  },
  festival: {
    kind: 'festival',
    label: 'World Festival',
    tone: 'pos',
    category: 'diplomacy',
    icon: 'sparkles',
  },
  plague: {
    kind: 'plague',
    label: 'Epidemic Alert',
    tone: 'neg',
    category: 'crises',
    icon: 'alert',
  },
};

export const WORLD_NEWS_CATEGORIES: readonly { id: WorldNewsCategory | 'all'; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'wars', label: 'Wars' },
  { id: 'diplomacy', label: 'Diplomacy' },
  { id: 'empires', label: 'Empires' },
  { id: 'camps', label: 'Camps' },
  { id: 'expeditions', label: 'Expeditions' },
  { id: 'crises', label: 'Crises' },
];
