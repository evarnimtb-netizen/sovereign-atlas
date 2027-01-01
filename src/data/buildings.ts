import { GoodId } from './goods.ts';

export const BUILDING_COUNT = 27 as const;
export const PM_PER_BUILDING = 3 as const;

export const enum BuildingId {
  GrainFarm = 0,
  TimberCamp = 1,
  CoalMine = 2,
  IronMine = 3,
  FiberEstate = 4,
  OilWell = 5,
  Sawmill = 6,
  TextileMill = 7,
  FurnitureWorkshop = 8,
  ToolWorkshop = 9,
  SteelFoundry = 10,
  PaperMill = 11,
  PrecisionGuild = 12,
  ArmsFoundry = 13,
  PowerPlant = 14,
  RoadDepot = 15,
  PortDock = 16,
  CanalLock = 17,
  RailDepot = 18,
  UrbanMarket = 19,
  Warehouse = 20,
  BankExchange = 21,
  TradeCompany = 22,
  AdminCenter = 23,
  University = 24,
  Barracks = 25,
  PressHospital = 26,
}

export type BuildingPillar =
  | 'extraction'
  | 'industry'
  | 'logistics'
  | 'commerce'
  | 'civic';

export type BuildGroup =
  | 'infrastructure'
  | 'agriculture'
  | 'raw_resources'
  | 'refined_resources';

export interface BuildGroupMeta {
  readonly id: BuildGroup;
  readonly label: string;
  readonly shortLabel: string;
  readonly hint: string;
}

export const BUILD_GROUPS: readonly BuildGroupMeta[] = [
  { id: 'infrastructure', label: 'Infrastructure', shortLabel: 'Infra', hint: 'Roads, ports, rail, power, markets & state buildings' },
  { id: 'agriculture', label: 'Agriculture', shortLabel: 'Agri', hint: 'Food crops & textile fiber estates' },
  { id: 'raw_resources', label: 'Raw Resources', shortLabel: 'Raw', hint: 'Non-agricultural timber, coal, iron & oil extraction' },
  { id: 'refined_resources', label: 'Refined Resources', shortLabel: 'Refined', hint: 'Workshops, mills, foundries & complex manufacturing' },
] as const;

export const BUILDING_CONSTRUCTION_MATERIALS: Readonly<Record<number, readonly GoodFlow[]>> = {
  0: [{ goodId: GoodId.Wood, amount: 2.0 }, { goodId: GoodId.Stone, amount: 0.5 }],
  4: [{ goodId: GoodId.Wood, amount: 2.2 }, { goodId: GoodId.Stone, amount: 0.6 }],
  1: [{ goodId: GoodId.Wood, amount: 1.5 }, { goodId: GoodId.Stone, amount: 0.8 }, { goodId: GoodId.Tools, amount: 0.4 }],
  2: [{ goodId: GoodId.Wood, amount: 2.5 }, { goodId: GoodId.Stone, amount: 1.5 }, { goodId: GoodId.Tools, amount: 0.8 }],
  3: [{ goodId: GoodId.Wood, amount: 2.6 }, { goodId: GoodId.Stone, amount: 1.8 }, { goodId: GoodId.Tools, amount: 1.0 }],
  5: [{ goodId: GoodId.Wood, amount: 2.0 }, { goodId: GoodId.Iron, amount: 1.8 }, { goodId: GoodId.Tools, amount: 1.6 }, { goodId: GoodId.Steel, amount: 1.2 }],
  6: [{ goodId: GoodId.Wood, amount: 2.8 }, { goodId: GoodId.Stone, amount: 1.0 }, { goodId: GoodId.Tools, amount: 0.6 }],
  7: [{ goodId: GoodId.Wood, amount: 2.6 }, { goodId: GoodId.Stone, amount: 1.8 }, { goodId: GoodId.Tools, amount: 1.2 }, { goodId: GoodId.Iron, amount: 0.8 }],
  8: [{ goodId: GoodId.Wood, amount: 3.0 }, { goodId: GoodId.Stone, amount: 1.2 }, { goodId: GoodId.Tools, amount: 1.0 }],
  9: [{ goodId: GoodId.Wood, amount: 2.2 }, { goodId: GoodId.Stone, amount: 2.0 }, { goodId: GoodId.Iron, amount: 2.2 }, { goodId: GoodId.Tools, amount: 1.4 }],
  10: [{ goodId: GoodId.Wood, amount: 2.2 }, { goodId: GoodId.Stone, amount: 3.2 }, { goodId: GoodId.Iron, amount: 2.8 }, { goodId: GoodId.Tools, amount: 2.0 }, { goodId: GoodId.Steel, amount: 1.6 }],
  11: [{ goodId: GoodId.Wood, amount: 2.6 }, { goodId: GoodId.Stone, amount: 1.4 }, { goodId: GoodId.Tools, amount: 1.0 }],
  12: [{ goodId: GoodId.Wood, amount: 2.0 }, { goodId: GoodId.Stone, amount: 2.2 }, { goodId: GoodId.Iron, amount: 1.8 }, { goodId: GoodId.Tools, amount: 1.8 }, { goodId: GoodId.Glass, amount: 0.8 }],
  13: [{ goodId: GoodId.Wood, amount: 2.4 }, { goodId: GoodId.Stone, amount: 3.0 }, { goodId: GoodId.Iron, amount: 3.0 }, { goodId: GoodId.Tools, amount: 2.4 }, { goodId: GoodId.Steel, amount: 2.8 }],
  14: [{ goodId: GoodId.Stone, amount: 2.6 }, { goodId: GoodId.Iron, amount: 2.0 }, { goodId: GoodId.Tools, amount: 2.2 }, { goodId: GoodId.Steel, amount: 3.0 }],
  15: [{ goodId: GoodId.Wood, amount: 1.6 }, { goodId: GoodId.Stone, amount: 2.2 }],
  16: [{ goodId: GoodId.Wood, amount: 3.6 }, { goodId: GoodId.Stone, amount: 2.4 }, { goodId: GoodId.Tools, amount: 0.8 }, { goodId: GoodId.Iron, amount: 0.6 }],
  17: [{ goodId: GoodId.Wood, amount: 2.4 }, { goodId: GoodId.Stone, amount: 3.8 }, { goodId: GoodId.Tools, amount: 1.0 }],
  18: [{ goodId: GoodId.Wood, amount: 2.6 }, { goodId: GoodId.Stone, amount: 2.2 }, { goodId: GoodId.Tools, amount: 1.6 }, { goodId: GoodId.Steel, amount: 2.8 }],
  19: [{ goodId: GoodId.Wood, amount: 2.2 }, { goodId: GoodId.Stone, amount: 1.6 }],
  20: [{ goodId: GoodId.Wood, amount: 2.8 }, { goodId: GoodId.Stone, amount: 1.4 }],
  21: [{ goodId: GoodId.Wood, amount: 2.0 }, { goodId: GoodId.Stone, amount: 3.4 }, { goodId: GoodId.Iron, amount: 1.0 }, { goodId: GoodId.Steel, amount: 0.8 }],
  22: [{ goodId: GoodId.Wood, amount: 2.6 }, { goodId: GoodId.Stone, amount: 2.0 }, { goodId: GoodId.Tools, amount: 0.8 }],
  23: [{ goodId: GoodId.Wood, amount: 2.0 }, { goodId: GoodId.Stone, amount: 2.2 }, { goodId: GoodId.Paper, amount: 0.6 }],
  24: [{ goodId: GoodId.Wood, amount: 2.2 }, { goodId: GoodId.Stone, amount: 3.0 }, { goodId: GoodId.Paper, amount: 0.8 }, { goodId: GoodId.Glass, amount: 0.6 }],
  25: [{ goodId: GoodId.Wood, amount: 2.4 }, { goodId: GoodId.Stone, amount: 2.0 }, { goodId: GoodId.Iron, amount: 0.8 }],
  26: [{ goodId: GoodId.Wood, amount: 2.0 }, { goodId: GoodId.Stone, amount: 2.0 }, { goodId: GoodId.Glass, amount: 0.6 }],
};

export const isCommandEconomyLaw = (econLaw: number): boolean => econLaw === 4;

export type BuildingEra = 1 | 2 | 3;

export interface GoodFlow {
  readonly goodId: GoodId;
  readonly amount: number;
}

export interface ProfessionShare {
  /** Index into PROFESSIONS (0..11). */
  readonly professionId: number;
  readonly workers: number;
}

export interface ProductionMethodDef {
  readonly index: 0 | 1 | 2;
  readonly key: string;
  readonly name: string;
  readonly era: BuildingEra;
  /** Minimum national tech level (0..6) required to unlock. */
  readonly techReq: number;
  readonly inputs: readonly GoodFlow[];
  readonly outputs: readonly GoodFlow[];
  readonly workforce: readonly ProfessionShare[];
  /** Universal physical bonus magnitude (e.g. infra, port capacity, banking credit, innovation). */
  readonly effectValue: number;
}

export type PhysicalEffectKind =
  | 'none'
  | 'infrastructure'
  | 'port_capacity'
  | 'canal_bonus'
  | 'rail_throughput'
  | 'market_depth'
  | 'storage_cap'
  | 'credit_liquidity'
  | 'trade_efficiency'
  | 'admin_capacity'
  | 'innovation_literacy'
  | 'military_supply'
  | 'public_health_press';

export interface BuildingDef {
  readonly id: BuildingId;
  readonly key: string;
  readonly name: string;
  readonly pillar: BuildingPillar;
  readonly buildGroup: BuildGroup;
  readonly complexityTier: 1 | 2 | 3 | 4 | 5;
  readonly constructionCost: number;
  readonly constructionWood: number;
  readonly constructionSteel: number;
  readonly baseUpkeep: number;
  readonly requiresCoastal: boolean;
  readonly requiresRiver: boolean;
  readonly resourceCapKey:
    | 'grainCap'
    | 'woodCap'
    | 'coalCap'
    | 'ironCap'
    | 'fiberCap'
    | 'oilCap'
    | null;
  readonly effectKind: PhysicalEffectKind;
  /** Plain-English 1-line role summary (<= 9 words). */
  readonly shortRole: string;
  /** Explicit scannable effect badge (e.g. 'Produces Grain', '+Infrastructure'). */
  readonly effectLabel: string;
  readonly pms: readonly [ProductionMethodDef, ProductionMethodDef, ProductionMethodDef];
}

// Profession IDs:
// 0 Aristocrats, 1 Capitalists, 2 Merchants, 3 Bureaucrats, 4 Academics, 5 Clergy,
// 6 Officers/Soldiers, 7 Artisans, 8 Clerks, 9 Machinists, 10 Farmers, 11 Laborers

export const BUILDINGS: readonly BuildingDef[] = [
  // ---- EXTRACTION (0..5) ----
  {
    id: BuildingId.GrainFarm,
    key: 'grain_farm',
    name: 'Grain Farm',
    pillar: 'extraction',
    buildGroup: 'agriculture',
    complexityTier: 1,
    constructionCost: 55,
    constructionWood: 20,
    constructionSteel: 0,
    baseUpkeep: 2,
    requiresCoastal: false,
    requiresRiver: false,
    resourceCapKey: 'grainCap',
    effectKind: 'none',
    shortRole: 'Grows staple grain to feed pops & lower food costs.',
    effectLabel: 'Produces Grain',
    pms: [
      { index: 0, key: 'three_field', name: 'Three-Field Estates', era: 1, techReq: 0, inputs: [], outputs: [{ goodId: GoodId.Grain, amount: 18 }], workforce: [{ professionId: 0, workers: 20 }, { professionId: 10, workers: 680 }, { professionId: 11, workers: 300 }], effectValue: 0 },
      { index: 1, key: 'crop_rotation', name: 'Norfolk Rotation & Iron Plows', era: 2, techReq: 1, inputs: [{ goodId: GoodId.Tools, amount: 3 }], outputs: [{ goodId: GoodId.Grain, amount: 30 }], workforce: [{ professionId: 0, workers: 15 }, { professionId: 10, workers: 620 }, { professionId: 11, workers: 265 }], effectValue: 0 },
      { index: 2, key: 'mechanized_farm', name: 'Steam Threshers & Fertilizers', era: 3, techReq: 4, inputs: [{ goodId: GoodId.Tools, amount: 7 }, { goodId: GoodId.Coal, amount: 4 }, { goodId: GoodId.Fertilizer, amount: 3 }], outputs: [{ goodId: GoodId.Grain, amount: 54 }], workforce: [{ professionId: 1, workers: 10 }, { professionId: 9, workers: 80 }, { professionId: 10, workers: 460 }, { professionId: 11, workers: 150 }], effectValue: 0 },
    ],
  },
  {
    id: BuildingId.TimberCamp,
    key: 'timber_camp',
    name: 'Logging Camp',
    pillar: 'extraction',
    buildGroup: 'raw_resources',
    complexityTier: 1,
    constructionCost: 70,
    constructionWood: 10,
    constructionSteel: 0,
    baseUpkeep: 2,
    requiresCoastal: false,
    requiresRiver: false,
    resourceCapKey: 'woodCap',
    effectKind: 'none',
    shortRole: 'Harvests timber for building construction & heating.',
    effectLabel: 'Produces Timber',
    pms: [
      { index: 0, key: 'axe_crews', name: 'Hand-Axe Crews', era: 1, techReq: 0, inputs: [], outputs: [{ goodId: GoodId.Wood, amount: 18 }], workforce: [{ professionId: 0, workers: 10 }, { professionId: 11, workers: 790 }], effectValue: 0 },
      { index: 1, key: 'saw_teams', name: 'Iron-Saw Logging', era: 2, techReq: 1, inputs: [{ goodId: GoodId.Tools, amount: 3 }], outputs: [{ goodId: GoodId.Wood, amount: 30 }], workforce: [{ professionId: 1, workers: 10 }, { professionId: 9, workers: 40 }, { professionId: 11, workers: 650 }], effectValue: 0 },
      { index: 2, key: 'rail_logging', name: 'Steam Winch Forestry', era: 3, techReq: 4, inputs: [{ goodId: GoodId.Tools, amount: 6 }, { goodId: GoodId.Coal, amount: 4 }], outputs: [{ goodId: GoodId.Wood, amount: 46 }], workforce: [{ professionId: 1, workers: 15 }, { professionId: 9, workers: 110 }, { professionId: 11, workers: 475 }], effectValue: 0 },
    ],
  },
  {
    id: BuildingId.CoalMine,
    key: 'coal_mine',
    name: 'Coal Mine',
    pillar: 'extraction',
    buildGroup: 'raw_resources',
    complexityTier: 2,
    constructionCost: 105,
    constructionWood: 30,
    constructionSteel: 5,
    baseUpkeep: 4,
    requiresCoastal: false,
    requiresRiver: false,
    resourceCapKey: 'coalCap',
    effectKind: 'none',
    shortRole: 'Mines coal to fuel steam engines, steel & railways.',
    effectLabel: 'Produces Coal',
    pms: [
      { index: 0, key: 'shallow_shafts', name: 'Shallow Drift Shafts', era: 1, techReq: 0, inputs: [{ goodId: GoodId.Wood, amount: 4 }], outputs: [{ goodId: GoodId.Coal, amount: 14 }], workforce: [{ professionId: 0, workers: 15 }, { professionId: 11, workers: 785 }], effectValue: 0 },
      { index: 1, key: 'atmospheric_pump', name: 'Steam-Pumped Deep Shafts', era: 2, techReq: 2, inputs: [{ goodId: GoodId.Tools, amount: 5 }, { goodId: GoodId.Wood, amount: 5 }, { goodId: GoodId.Stone, amount: 2 }], outputs: [{ goodId: GoodId.Coal, amount: 30 }, { goodId: GoodId.Coke, amount: 8 }], workforce: [{ professionId: 1, workers: 20 }, { professionId: 9, workers: 120 }, { professionId: 11, workers: 660 }], effectValue: 0 },
      { index: 2, key: 'dynamite_electric', name: 'Electric Winding & Haulage', era: 3, techReq: 5, inputs: [{ goodId: GoodId.Tools, amount: 8 }, { goodId: GoodId.Electricity, amount: 5 }, { goodId: GoodId.Stone, amount: 3 }], outputs: [{ goodId: GoodId.Coal, amount: 52 }, { goodId: GoodId.Coke, amount: 14 }], workforce: [{ professionId: 1, workers: 25 }, { professionId: 4, workers: 25 }, { professionId: 9, workers: 220 }, { professionId: 11, workers: 480 }], effectValue: 0 },
    ],
  },
  {
    id: BuildingId.IronMine,
    key: 'iron_mine',
    name: 'Iron Mine',
    pillar: 'extraction',
    buildGroup: 'raw_resources',
    complexityTier: 2,
    constructionCost: 115,
    constructionWood: 30,
    constructionSteel: 6,
    baseUpkeep: 4,
    requiresCoastal: false,
    requiresRiver: false,
    resourceCapKey: 'ironCap',
    effectKind: 'none',
    shortRole: 'Extracts iron ore for tools, steel & weapons.',
    effectLabel: 'Produces Iron Ore',
    pms: [
      { index: 0, key: 'bog_iron', name: 'Open-Pit & Drift Ore', era: 1, techReq: 0, inputs: [{ goodId: GoodId.Wood, amount: 4 }], outputs: [{ goodId: GoodId.Iron, amount: 13 }], workforce: [{ professionId: 0, workers: 15 }, { professionId: 11, workers: 785 }], effectValue: 0 },
      { index: 1, key: 'steam_hoist', name: 'Steam-Hoist Mining', era: 2, techReq: 2, inputs: [{ goodId: GoodId.Tools, amount: 5 }, { goodId: GoodId.Coal, amount: 4 }], outputs: [{ goodId: GoodId.Iron, amount: 28 }], workforce: [{ professionId: 1, workers: 20 }, { professionId: 9, workers: 120 }, { professionId: 11, workers: 660 }], effectValue: 0 },
      { index: 2, key: 'pneumatic_drill', name: 'Pneumatic Drilling', era: 3, techReq: 5, inputs: [{ goodId: GoodId.Tools, amount: 8 }, { goodId: GoodId.Electricity, amount: 6 }], outputs: [{ goodId: GoodId.Iron, amount: 48 }], workforce: [{ professionId: 1, workers: 25 }, { professionId: 4, workers: 25 }, { professionId: 9, workers: 220 }, { professionId: 11, workers: 460 }], effectValue: 0 },
    ],
  },
  {
    id: BuildingId.FiberEstate,
    key: 'fiber_estate',
    name: 'Fiber Estate',
    pillar: 'extraction',
    buildGroup: 'agriculture',
    complexityTier: 1,
    constructionCost: 65,
    constructionWood: 20,
    constructionSteel: 0,
    baseUpkeep: 2,
    requiresCoastal: false,
    requiresRiver: false,
    resourceCapKey: 'fiberCap',
    effectKind: 'none',
    shortRole: 'Produces flax & wool to supply textile mills.',
    effectLabel: 'Produces Fiber',
    pms: [
      { index: 0, key: 'pastoral_flax', name: 'Flax & Wool Pastures', era: 1, techReq: 0, inputs: [], outputs: [{ goodId: GoodId.Fiber, amount: 16 }], workforce: [{ professionId: 0, workers: 20 }, { professionId: 10, workers: 640 }, { professionId: 11, workers: 240 }], effectValue: 0 },
      { index: 1, key: 'enclosed_estates', name: 'Enclosed Breeding Estates', era: 2, techReq: 1, inputs: [{ goodId: GoodId.Tools, amount: 3 }], outputs: [{ goodId: GoodId.Fiber, amount: 28 }], workforce: [{ professionId: 0, workers: 15 }, { professionId: 10, workers: 580 }, { professionId: 11, workers: 205 }], effectValue: 0 },
      { index: 2, key: 'industrial_fiber', name: 'Scientific Fiber Estates', era: 3, techReq: 4, inputs: [{ goodId: GoodId.Tools, amount: 6 }, { goodId: GoodId.Coal, amount: 3 }, { goodId: GoodId.Fertilizer, amount: 2.5 }], outputs: [{ goodId: GoodId.Fiber, amount: 50 }], workforce: [{ professionId: 1, workers: 15 }, { professionId: 9, workers: 90 }, { professionId: 10, workers: 420 }, { professionId: 11, workers: 175 }], effectValue: 0 },
    ],
  },
  {
    id: BuildingId.OilWell,
    key: 'oil_well',
    name: 'Oil Derrick',
    pillar: 'extraction',
    buildGroup: 'raw_resources',
    complexityTier: 3,
    constructionCost: 175,
    constructionWood: 20,
    constructionSteel: 25,
    baseUpkeep: 8,
    requiresCoastal: false,
    requiresRiver: false,
    resourceCapKey: 'oilCap',
    effectKind: 'none',
    shortRole: 'Pumps crude oil for late-era power, rail & artillery.',
    effectLabel: 'Produces Crude Oil',
    pms: [
      { index: 0, key: 'hand_drilled', name: 'Timber Derricks', era: 2, techReq: 3, inputs: [{ goodId: GoodId.Tools, amount: 4 }, { goodId: GoodId.Wood, amount: 4 }], outputs: [{ goodId: GoodId.Oil, amount: 16 }], workforce: [{ professionId: 1, workers: 20 }, { professionId: 9, workers: 80 }, { professionId: 11, workers: 400 }], effectValue: 0 },
      { index: 1, key: 'steam_rig', name: 'Steam Rotary Rigs', era: 3, techReq: 4, inputs: [{ goodId: GoodId.Tools, amount: 6 }, { goodId: GoodId.Steel, amount: 4 }], outputs: [{ goodId: GoodId.Oil, amount: 30 }, { goodId: GoodId.RefinedFuel, amount: 12 }, { goodId: GoodId.Plastics, amount: 4 }], workforce: [{ professionId: 1, workers: 25 }, { professionId: 4, workers: 25 }, { professionId: 9, workers: 160 }, { professionId: 11, workers: 340 }], effectValue: 0 },
      { index: 2, key: 'electric_pump', name: 'Electric Subsurface Pumping', era: 3, techReq: 5, inputs: [{ goodId: GoodId.Tools, amount: 8 }, { goodId: GoodId.Electricity, amount: 8 }, { goodId: GoodId.Chemicals, amount: 4 }], outputs: [{ goodId: GoodId.Oil, amount: 48 }, { goodId: GoodId.RefinedFuel, amount: 22 }, { goodId: GoodId.Plastics, amount: 12 }, { goodId: GoodId.RubberGoods, amount: 6 }], workforce: [{ professionId: 1, workers: 30 }, { professionId: 4, workers: 40 }, { professionId: 9, workers: 210 }, { professionId: 11, workers: 260 }], effectValue: 0 },
    ],
  },

  // ---- INDUSTRY (6..14) ----
  {
    id: BuildingId.Sawmill,
    key: 'sawmill',
    name: 'Sawmill',
    pillar: 'industry',
    buildGroup: 'refined_resources',
    complexityTier: 1,
    constructionCost: 95,
    constructionWood: 25,
    constructionSteel: 2,
    baseUpkeep: 3,
    requiresCoastal: false,
    requiresRiver: false,
    resourceCapKey: null,
    effectKind: 'none',
    shortRole: 'Mills timber into extra lumber & basic tools.',
    effectLabel: 'Produces Timber + Tools',
    pms: [
      { index: 0, key: 'water_saw', name: 'Waterwheel Sawmills', era: 1, techReq: 0, inputs: [{ goodId: GoodId.Wood, amount: 10 }], outputs: [{ goodId: GoodId.Wood, amount: 16 }, { goodId: GoodId.Tools, amount: 4 }], workforce: [{ professionId: 7, workers: 160 }, { professionId: 11, workers: 440 }], effectValue: 0 },
      { index: 1, key: 'steam_saw', name: 'Steam Band Saws', era: 2, techReq: 2, inputs: [{ goodId: GoodId.Wood, amount: 14 }, { goodId: GoodId.Coal, amount: 4 }], outputs: [{ goodId: GoodId.Wood, amount: 24 }, { goodId: GoodId.Tools, amount: 8 }], workforce: [{ professionId: 1, workers: 15 }, { professionId: 9, workers: 140 }, { professionId: 11, workers: 420 }], effectValue: 0 },
      { index: 2, key: 'electric_mill', name: 'Automated Timber Mill', era: 3, techReq: 5, inputs: [{ goodId: GoodId.Wood, amount: 18 }, { goodId: GoodId.Electricity, amount: 5 }], outputs: [{ goodId: GoodId.Wood, amount: 34 }, { goodId: GoodId.Tools, amount: 12 }], workforce: [{ professionId: 1, workers: 20 }, { professionId: 4, workers: 20 }, { professionId: 9, workers: 200 }, { professionId: 11, workers: 300 }], effectValue: 0 },
    ],
  },
  {
    id: BuildingId.TextileMill,
    key: 'textile_mill',
    name: 'Textile Manufactory',
    pillar: 'industry',
    buildGroup: 'refined_resources',
    complexityTier: 2,
    constructionCost: 155,
    constructionWood: 25,
    constructionSteel: 5,
    baseUpkeep: 5,
    requiresCoastal: false,
    requiresRiver: false,
    resourceCapKey: null,
    effectKind: 'none',
    shortRole: 'Weaves fiber into clothes for all pop strata.',
    effectLabel: 'Produces Clothes',
    pms: [
      { index: 0, key: 'guild_looms', name: 'Guild Handlooms', era: 1, techReq: 0, inputs: [{ goodId: GoodId.Fiber, amount: 12 }], outputs: [{ goodId: GoodId.Clothes, amount: 16 }], workforce: [{ professionId: 2, workers: 20 }, { professionId: 7, workers: 340 }, { professionId: 11, workers: 340 }], effectValue: 0 },
      { index: 1, key: 'power_looms', name: 'Steam Power Looms', era: 2, techReq: 1, inputs: [{ goodId: GoodId.Fiber, amount: 22 }, { goodId: GoodId.Coal, amount: 5 }, { goodId: GoodId.Tools, amount: 3 }], outputs: [{ goodId: GoodId.Clothes, amount: 34 }], workforce: [{ professionId: 1, workers: 20 }, { professionId: 8, workers: 40 }, { professionId: 9, workers: 160 }, { professionId: 11, workers: 480 }], effectValue: 0 },
      { index: 2, key: 'electric_looms', name: 'Electric Integrated Mills', era: 3, techReq: 4, inputs: [{ goodId: GoodId.Fiber, amount: 30 }, { goodId: GoodId.Chemicals, amount: 3 }, { goodId: GoodId.Electricity, amount: 6 }, { goodId: GoodId.Tools, amount: 5 }], outputs: [{ goodId: GoodId.Clothes, amount: 56 }], workforce: [{ professionId: 1, workers: 25 }, { professionId: 4, workers: 20 }, { professionId: 8, workers: 50 }, { professionId: 9, workers: 260 }, { professionId: 11, workers: 345 }], effectValue: 0 },
    ],
  },
  {
    id: BuildingId.FurnitureWorkshop,
    key: 'furniture_workshop',
    name: 'Furniture Workshop',
    pillar: 'industry',
    buildGroup: 'refined_resources',
    complexityTier: 2,
    constructionCost: 135,
    constructionWood: 25,
    constructionSteel: 2,
    baseUpkeep: 4,
    requiresCoastal: false,
    requiresRiver: false,
    resourceCapKey: null,
    effectKind: 'none',
    shortRole: 'Crafts household furniture to lift Standard of Living.',
    effectLabel: 'Produces Furniture',
    pms: [
      { index: 0, key: 'joinery_guilds', name: 'Master Joinery Guilds', era: 1, techReq: 0, inputs: [{ goodId: GoodId.Wood, amount: 12 }, { goodId: GoodId.Fiber, amount: 3 }, { goodId: GoodId.ExoticWood, amount: 1.5 }], outputs: [{ goodId: GoodId.Furniture, amount: 14 }], workforce: [{ professionId: 7, workers: 400 }, { professionId: 11, workers: 250 }], effectValue: 0 },
      { index: 1, key: 'steam_joinery', name: 'Lathe & Steam Joinery', era: 2, techReq: 2, inputs: [{ goodId: GoodId.Wood, amount: 18 }, { goodId: GoodId.Tools, amount: 4 }, { goodId: GoodId.Coal, amount: 3 }, { goodId: GoodId.Stone, amount: 3 }, { goodId: GoodId.ExoticWood, amount: 2.5 }], outputs: [{ goodId: GoodId.Furniture, amount: 26 }, { goodId: GoodId.Ceramics, amount: 6 }, { goodId: GoodId.Glass, amount: 6 }], workforce: [{ professionId: 1, workers: 20 }, { professionId: 7, workers: 140 }, { professionId: 9, workers: 180 }, { professionId: 11, workers: 310 }], effectValue: 0 },
      { index: 2, key: 'assembly_furniture', name: 'Standardized Line Production', era: 3, techReq: 5, inputs: [{ goodId: GoodId.Wood, amount: 24 }, { goodId: GoodId.Steel, amount: 5 }, { goodId: GoodId.Rubber, amount: 4 }, { goodId: GoodId.Chemicals, amount: 3 }, { goodId: GoodId.Electricity, amount: 5 }, { goodId: GoodId.Stone, amount: 4 }, { goodId: GoodId.ExoticWood, amount: 2.5 }], outputs: [{ goodId: GoodId.Furniture, amount: 42 }, { goodId: GoodId.Ceramics, amount: 8 }, { goodId: GoodId.Glass, amount: 12 }, { goodId: GoodId.RubberGoods, amount: 10 }], workforce: [{ professionId: 1, workers: 25 }, { professionId: 8, workers: 50 }, { professionId: 9, workers: 260 }, { professionId: 11, workers: 280 }], effectValue: 0 },
    ],
  },
  {
    id: BuildingId.ToolWorkshop,
    key: 'tool_workshop',
    name: 'Tool & Machine Works',
    pillar: 'industry',
    buildGroup: 'refined_resources',
    complexityTier: 3,
    constructionCost: 195,
    constructionWood: 25,
    constructionSteel: 12,
    baseUpkeep: 6,
    requiresCoastal: false,
    requiresRiver: false,
    resourceCapKey: null,
    effectKind: 'none',
    shortRole: 'Forges tools, machined parts, steam engines & turbines.',
    effectLabel: 'Produces Tools + Engines',
    pms: [
      { index: 0, key: 'smithies', name: 'Guild Smithies', era: 1, techReq: 0, inputs: [{ goodId: GoodId.Wood, amount: 8 }, { goodId: GoodId.Iron, amount: 8 }, { goodId: GoodId.Copper, amount: 1.5 }], outputs: [{ goodId: GoodId.Tools, amount: 14 }], workforce: [{ professionId: 7, workers: 350 }, { professionId: 11, workers: 300 }], effectValue: 0 },
      { index: 1, key: 'machine_tools', name: 'Precision Machine Tools', era: 2, techReq: 2, inputs: [{ goodId: GoodId.PigIron, amount: 8 }, { goodId: GoodId.Iron, amount: 8 }, { goodId: GoodId.Coal, amount: 6 }, { goodId: GoodId.Steel, amount: 6 }, { goodId: GoodId.Copper, amount: 2.5 }], outputs: [{ goodId: GoodId.Tools, amount: 32 }, { goodId: GoodId.MachinedParts, amount: 12 }, { goodId: GoodId.Engines, amount: 8 }], workforce: [{ professionId: 1, workers: 25 }, { professionId: 4, workers: 40 }, { professionId: 9, workers: 260 }, { professionId: 11, workers: 325 }], effectValue: 0 },
      { index: 2, key: 'electrical_machinery', name: 'Electrical Engineering Works', era: 3, techReq: 5, inputs: [{ goodId: GoodId.PigIron, amount: 10 }, { goodId: GoodId.Steel, amount: 18 }, { goodId: GoodId.Alloys, amount: 5 }, { goodId: GoodId.Copper, amount: 4 }, { goodId: GoodId.Rubber, amount: 3 }, { goodId: GoodId.Electricity, amount: 8 }, { goodId: GoodId.Aluminum, amount: 3 }], outputs: [{ goodId: GoodId.Tools, amount: 52 }, { goodId: GoodId.MachinedParts, amount: 22 }, { goodId: GoodId.Engines, amount: 16 }, { goodId: GoodId.Propulsion, amount: 10 }], workforce: [{ professionId: 1, workers: 30 }, { professionId: 4, workers: 90 }, { professionId: 9, workers: 310 }, { professionId: 11, workers: 240 }], effectValue: 0 },
    ],
  },
  {
    id: BuildingId.SteelFoundry,
    key: 'steel_foundry',
    name: 'Steel Foundry',
    pillar: 'industry',
    buildGroup: 'refined_resources',
    complexityTier: 4,
    constructionCost: 255,
    constructionWood: 25,
    constructionSteel: 15,
    baseUpkeep: 7,
    requiresCoastal: false,
    requiresRiver: false,
    resourceCapKey: null,
    effectKind: 'none',
    shortRole: 'Smelts iron, coke & tools into pig iron, steel & alloys.',
    effectLabel: 'Produces Pig Iron + Steel',
    pms: [
      { index: 0, key: 'charcoal_blister', name: 'Charcoal & Blister Steel', era: 1, techReq: 0, inputs: [{ goodId: GoodId.Iron, amount: 10 }, { goodId: GoodId.Wood, amount: 8 }, { goodId: GoodId.Stone, amount: 2 }], outputs: [{ goodId: GoodId.Steel, amount: 13 }], workforce: [{ professionId: 7, workers: 220 }, { professionId: 11, workers: 480 }], effectValue: 0 },
      { index: 1, key: 'bessemer', name: 'Coke & Bessemer Converters', era: 2, techReq: 2, inputs: [{ goodId: GoodId.Iron, amount: 14 }, { goodId: GoodId.Coke, amount: 8 }, { goodId: GoodId.Coal, amount: 6 }, { goodId: GoodId.Tools, amount: 3 }, { goodId: GoodId.Stone, amount: 3 }], outputs: [{ goodId: GoodId.PigIron, amount: 14 }, { goodId: GoodId.Steel, amount: 28 }, { goodId: GoodId.Chemicals, amount: 5 }], workforce: [{ professionId: 1, workers: 25 }, { professionId: 4, workers: 35 }, { professionId: 9, workers: 200 }, { professionId: 11, workers: 490 }], effectValue: 0 },
      { index: 2, key: 'electric_arc', name: 'Open-Hearth & Electric Arc', era: 3, techReq: 5, inputs: [{ goodId: GoodId.Iron, amount: 18 }, { goodId: GoodId.Coke, amount: 10 }, { goodId: GoodId.Coal, amount: 6 }, { goodId: GoodId.Tools, amount: 5 }, { goodId: GoodId.Stone, amount: 4 }, { goodId: GoodId.Chemicals, amount: 4 }, { goodId: GoodId.Electricity, amount: 10 }], outputs: [{ goodId: GoodId.PigIron, amount: 16 }, { goodId: GoodId.Steel, amount: 48 }, { goodId: GoodId.Alloys, amount: 12 }, { goodId: GoodId.Fertilizer, amount: 6 }, { goodId: GoodId.Aluminum, amount: 8 }], workforce: [{ professionId: 1, workers: 30 }, { professionId: 4, workers: 70 }, { professionId: 9, workers: 280 }, { professionId: 11, workers: 360 }], effectValue: 0 },
    ],
  },
  {
    id: BuildingId.PaperMill,
    key: 'paper_mill',
    name: 'Paper Mill',
    pillar: 'industry',
    buildGroup: 'refined_resources',
    complexityTier: 2,
    constructionCost: 125,
    constructionWood: 22,
    constructionSteel: 4,
    baseUpkeep: 4,
    requiresCoastal: false,
    requiresRiver: false,
    resourceCapKey: null,
    effectKind: 'none',
    shortRole: 'Supplies paper, chemicals & cellulose plastics.',
    effectLabel: 'Produces Paper + Chemicals',
    pms: [
      { index: 0, key: 'rag_vat', name: 'Rag-Pulp Vat Mills', era: 1, techReq: 0, inputs: [{ goodId: GoodId.Fiber, amount: 6 }, { goodId: GoodId.Wood, amount: 6 }], outputs: [{ goodId: GoodId.Paper, amount: 14 }], workforce: [{ professionId: 7, workers: 260 }, { professionId: 8, workers: 60 }, { professionId: 11, workers: 330 }], effectValue: 0 },
      { index: 1, key: 'fourdrinier', name: 'Wood-Pulp Fourdrinier', era: 2, techReq: 2, inputs: [{ goodId: GoodId.Wood, amount: 14 }, { goodId: GoodId.Coal, amount: 4 }, { goodId: GoodId.Tools, amount: 2 }], outputs: [{ goodId: GoodId.Paper, amount: 28 }, { goodId: GoodId.Chemicals, amount: 4 }], workforce: [{ professionId: 1, workers: 20 }, { professionId: 8, workers: 80 }, { professionId: 9, workers: 160 }, { professionId: 11, workers: 340 }], effectValue: 0 },
      { index: 2, key: 'bleached_rotary', name: 'Chemical Rotary Paper Mills', era: 3, techReq: 4, inputs: [{ goodId: GoodId.Wood, amount: 20 }, { goodId: GoodId.Electricity, amount: 5 }, { goodId: GoodId.Oil, amount: 3 }], outputs: [{ goodId: GoodId.Paper, amount: 44 }, { goodId: GoodId.Chemicals, amount: 7 }, { goodId: GoodId.Plastics, amount: 6 }], workforce: [{ professionId: 1, workers: 25 }, { professionId: 4, workers: 30 }, { professionId: 8, workers: 90 }, { professionId: 9, workers: 220 }, { professionId: 11, workers: 250 }], effectValue: 0 },
    ],
  },
  {
    id: BuildingId.PrecisionGuild,
    key: 'precision_guild',
    name: 'Precision & Luxury Guild',
    pillar: 'industry',
    buildGroup: 'refined_resources',
    complexityTier: 3,
    constructionCost: 225,
    constructionWood: 20,
    constructionSteel: 8,
    baseUpkeep: 6,
    requiresCoastal: false,
    requiresRiver: false,
    resourceCapKey: null,
    effectKind: 'none',
    shortRole: 'Crafts luxury wares, electronics, telephones & radios.',
    effectLabel: 'Produces Luxury + Electronics',
    pms: [
      { index: 0, key: 'glass_optics', name: 'Glass, Silk & Instrument Guilds', era: 1, techReq: 0, inputs: [{ goodId: GoodId.Fiber, amount: 6 }, { goodId: GoodId.Wood, amount: 6 }, { goodId: GoodId.Iron, amount: 4 }, { goodId: GoodId.Silver, amount: 1.5 }, { goodId: GoodId.WhaleOil, amount: 1.5 }], outputs: [{ goodId: GoodId.Luxury, amount: 12 }], workforce: [{ professionId: 2, workers: 30 }, { professionId: 7, workers: 440 }, { professionId: 11, workers: 180 }], effectValue: 0 },
      { index: 1, key: 'chronometers', name: 'Chronometers & Fine Optics', era: 2, techReq: 2, inputs: [{ goodId: GoodId.Steel, amount: 6 }, { goodId: GoodId.Tools, amount: 4 }, { goodId: GoodId.Fiber, amount: 8 }, { goodId: GoodId.Copper, amount: 2 }, { goodId: GoodId.Glass, amount: 2 }, { goodId: GoodId.Silver, amount: 2 }, { goodId: GoodId.WhaleOil, amount: 2 }], outputs: [{ goodId: GoodId.Luxury, amount: 24 }, { goodId: GoodId.Telephones, amount: 6 }, { goodId: GoodId.MachinedParts, amount: 5 }], workforce: [{ professionId: 1, workers: 30 }, { professionId: 4, workers: 60 }, { professionId: 7, workers: 220 }, { professionId: 9, workers: 160 }, { professionId: 11, workers: 180 }], effectValue: 0 },
      { index: 2, key: 'precision_optics', name: 'Electronics, Radios & Fine Goods', era: 3, techReq: 5, inputs: [{ goodId: GoodId.Steel, amount: 10 }, { goodId: GoodId.Tools, amount: 6 }, { goodId: GoodId.Glass, amount: 4 }, { goodId: GoodId.Copper, amount: 6 }, { goodId: GoodId.Plastics, amount: 4 }, { goodId: GoodId.Alloys, amount: 3 }, { goodId: GoodId.Electricity, amount: 6 }, { goodId: GoodId.Aluminum, amount: 4 }], outputs: [{ goodId: GoodId.Luxury, amount: 38 }, { goodId: GoodId.Telephones, amount: 10 }, { goodId: GoodId.ElectricParts, amount: 14 }, { goodId: GoodId.Radio, amount: 10 }], workforce: [{ professionId: 1, workers: 35 }, { professionId: 4, workers: 100 }, { professionId: 9, workers: 280 }, { professionId: 11, workers: 200 }], effectValue: 0 },
    ],
  },
  {
    id: BuildingId.ArmsFoundry,
    key: 'arms_foundry',
    name: 'Arsenal & Motor Works',
    pillar: 'industry',
    buildGroup: 'refined_resources',
    complexityTier: 5,
    constructionCost: 295,
    constructionWood: 25,
    constructionSteel: 16,
    baseUpkeep: 7,
    requiresCoastal: false,
    requiresRiver: false,
    resourceCapKey: null,
    effectKind: 'none',
    shortRole: 'Builds rifles, artillery, automobiles & aircraft.',
    effectLabel: 'Produces Arms + Vehicles + Aircraft',
    pms: [
      { index: 0, key: 'flintlock_forge', name: 'Flintlock & Cannon Foundries', era: 1, techReq: 0, inputs: [{ goodId: GoodId.Iron, amount: 8 }, { goodId: GoodId.Wood, amount: 8 }, { goodId: GoodId.Salt, amount: 2 }, { goodId: GoodId.Copper, amount: 2 }], outputs: [{ goodId: GoodId.Arms, amount: 12 }, { goodId: GoodId.Gunpowder, amount: 8 }], workforce: [{ professionId: 6, workers: 40 }, { professionId: 7, workers: 300 }, { professionId: 11, workers: 360 }], effectValue: 0 },
      { index: 1, key: 'breechloaders', name: 'Breech-Loader Armories', era: 2, techReq: 2, inputs: [{ goodId: GoodId.PigIron, amount: 6 }, { goodId: GoodId.Steel, amount: 10 }, { goodId: GoodId.Coal, amount: 6 }, { goodId: GoodId.Tools, amount: 4 }, { goodId: GoodId.MachinedParts, amount: 4 }, { goodId: GoodId.Salt, amount: 3 }, { goodId: GoodId.Copper, amount: 3 }], outputs: [{ goodId: GoodId.Arms, amount: 30 }, { goodId: GoodId.Gunpowder, amount: 14 }], workforce: [{ professionId: 1, workers: 20 }, { professionId: 4, workers: 40 }, { professionId: 9, workers: 240 }, { professionId: 11, workers: 360 }], effectValue: 0 },
      { index: 2, key: 'artillery_shell', name: 'Heavy Assembly, Auto & Aircraft', era: 3, techReq: 5, inputs: [{ goodId: GoodId.Engines, amount: 6 }, { goodId: GoodId.Propulsion, amount: 3.5 }, { goodId: GoodId.Iron, amount: 8 }, { goodId: GoodId.Tools, amount: 6 }, { goodId: GoodId.Rubber, amount: 4 }, { goodId: GoodId.RubberGoods, amount: 4 }, { goodId: GoodId.Steel, amount: 16 }, { goodId: GoodId.MachinedParts, amount: 6 }, { goodId: GoodId.Alloys, amount: 4 }, { goodId: GoodId.Glass, amount: 3 }, { goodId: GoodId.Plastics, amount: 3 }, { goodId: GoodId.ElectricParts, amount: 3 }, { goodId: GoodId.Aluminum, amount: 4 }, { goodId: GoodId.Oil, amount: 5 }, { goodId: GoodId.Chemicals, amount: 4 }, { goodId: GoodId.Electricity, amount: 6 }, { goodId: GoodId.Salt, amount: 3 }], outputs: [{ goodId: GoodId.Arms, amount: 48 }, { goodId: GoodId.Gunpowder, amount: 16 }, { goodId: GoodId.Automobiles, amount: 20 }, { goodId: GoodId.Aircraft, amount: 12 }], workforce: [{ professionId: 1, workers: 30 }, { professionId: 4, workers: 70 }, { professionId: 9, workers: 300 }, { professionId: 11, workers: 300 }], effectValue: 0 },
    ],
  },
  {
    id: BuildingId.PowerPlant,
    key: 'power_plant',
    name: 'Power Plant',
    pillar: 'industry',
    buildGroup: 'infrastructure',
    complexityTier: 5,
    constructionCost: 270,
    constructionWood: 15,
    constructionSteel: 30,
    baseUpkeep: 10,
    requiresCoastal: false,
    requiresRiver: false,
    resourceCapKey: null,
    effectKind: 'none',
    shortRole: 'Generates local electricity for Era-3 factories & rail.',
    effectLabel: 'Produces Electricity',
    pms: [
      { index: 0, key: 'early_dynamo', name: 'Coal Dynamo Station', era: 3, techReq: 4, inputs: [{ goodId: GoodId.Coal, amount: 12 }, { goodId: GoodId.Tools, amount: 3 }, { goodId: GoodId.Copper, amount: 1.5 }], outputs: [{ goodId: GoodId.Electricity, amount: 24 }], workforce: [{ professionId: 1, workers: 20 }, { professionId: 4, workers: 40 }, { professionId: 9, workers: 180 }, { professionId: 11, workers: 200 }], effectValue: 0 },
      { index: 1, key: 'steam_turbine', name: 'Steam Turbine Grid', era: 3, techReq: 5, inputs: [{ goodId: GoodId.Coal, amount: 16 }, { goodId: GoodId.Tools, amount: 5 }, { goodId: GoodId.MachinedParts, amount: 3 }, { goodId: GoodId.Copper, amount: 2 }], outputs: [{ goodId: GoodId.Electricity, amount: 44 }], workforce: [{ professionId: 1, workers: 25 }, { professionId: 4, workers: 60 }, { professionId: 9, workers: 240 }, { professionId: 11, workers: 180 }], effectValue: 0 },
      { index: 2, key: 'oil_hydro_grid', name: 'Oil & Hydro Grid', era: 3, techReq: 6, inputs: [{ goodId: GoodId.Oil, amount: 14 }, { goodId: GoodId.RefinedFuel, amount: 5 }, { goodId: GoodId.Tools, amount: 6 }, { goodId: GoodId.MachinedParts, amount: 4 }, { goodId: GoodId.ElectricParts, amount: 4 }, { goodId: GoodId.Propulsion, amount: 2.5 }, { goodId: GoodId.Rubber, amount: 2 }], outputs: [{ goodId: GoodId.Electricity, amount: 78 }], workforce: [{ professionId: 1, workers: 30 }, { professionId: 4, workers: 90 }, { professionId: 9, workers: 260 }, { professionId: 11, workers: 140 }], effectValue: 0 },
    ],
  },

  // ---- LOGISTICS (15..18) ----
  {
    id: BuildingId.RoadDepot,
    key: 'road_depot',
    name: 'Roads & Post Stations',
    pillar: 'logistics',
    buildGroup: 'infrastructure',
    complexityTier: 1,
    constructionCost: 65,
    constructionWood: 20,
    constructionSteel: 2,
    baseUpkeep: 5,
    requiresCoastal: false,
    requiresRiver: false,
    resourceCapKey: null,
    effectKind: 'infrastructure',
    shortRole: 'Cheap overland network for wheeled carts, coaches, and later motor lorries. Kept alongside rail.',
    effectLabel: '+Road Infrastructure (Wheeled)',
    pms: [
      { index: 0, key: 'cobble_post', name: 'Post Roads & Carters', era: 1, techReq: 0, inputs: [{ goodId: GoodId.Wood, amount: 3 }, { goodId: GoodId.Grain, amount: 2 }], outputs: [], workforce: [{ professionId: 8, workers: 60 }, { professionId: 11, workers: 340 }], effectValue: 6 },
      { index: 1, key: 'macadam_turnpike', name: 'Macadam Turnpikes', era: 2, techReq: 1, inputs: [{ goodId: GoodId.Tools, amount: 3 }, { goodId: GoodId.Wood, amount: 4 }], outputs: [], workforce: [{ professionId: 8, workers: 80 }, { professionId: 9, workers: 60 }, { professionId: 11, workers: 300 }], effectValue: 12 },
      { index: 2, key: 'motor_highways', name: 'Paved Motor Highways', era: 3, techReq: 5, inputs: [{ goodId: GoodId.Oil, amount: 6 }, { goodId: GoodId.RefinedFuel, amount: 4 }, { goodId: GoodId.Tools, amount: 4 }, { goodId: GoodId.MachinedParts, amount: 3 }, { goodId: GoodId.RubberGoods, amount: 3 }, { goodId: GoodId.Automobiles, amount: 2 }], outputs: [], workforce: [{ professionId: 8, workers: 90 }, { professionId: 9, workers: 160 }, { professionId: 11, workers: 200 }], effectValue: 28 },
    ],
  },
  {
    id: BuildingId.PortDock,
    key: 'port_dock',
    name: 'Port & Shipyards',
    pillar: 'logistics',
    buildGroup: 'infrastructure',
    complexityTier: 3,
    constructionCost: 145,
    constructionWood: 40,
    constructionSteel: 8,
    baseUpkeep: 8,
    requiresCoastal: true,
    requiresRiver: false,
    resourceCapKey: null,
    effectKind: 'port_capacity',
    shortRole: 'Adds sea trade convoys & coastal market access.',
    effectLabel: '+Port Trade Capacity',
    pms: [
      { index: 0, key: 'sail_quays', name: 'Timber Quays & Sail Fleets', era: 1, techReq: 0, inputs: [{ goodId: GoodId.Wood, amount: 8 }, { goodId: GoodId.Fiber, amount: 4 }], outputs: [], workforce: [{ professionId: 2, workers: 40 }, { professionId: 7, workers: 120 }, { professionId: 11, workers: 390 }], effectValue: 12 },
      { index: 1, key: 'steam_docks', name: 'Iron Docks & Paddle Steamers', era: 2, techReq: 2, inputs: [{ goodId: GoodId.Coal, amount: 8 }, { goodId: GoodId.Steel, amount: 4 }], outputs: [], workforce: [{ professionId: 2, workers: 50 }, { professionId: 9, workers: 180 }, { professionId: 11, workers: 370 }], effectValue: 24 },
      { index: 2, key: 'crane_steamers', name: 'Modern Freight Terminals', era: 3, techReq: 5, inputs: [{ goodId: GoodId.Oil, amount: 8 }, { goodId: GoodId.RefinedFuel, amount: 5 }, { goodId: GoodId.Steel, amount: 8 }, { goodId: GoodId.MachinedParts, amount: 4 }, { goodId: GoodId.Propulsion, amount: 2.5 }, { goodId: GoodId.Electricity, amount: 4 }], outputs: [], workforce: [{ professionId: 1, workers: 25 }, { professionId: 8, workers: 80 }, { professionId: 9, workers: 240 }, { professionId: 11, workers: 280 }], effectValue: 46 },
    ],
  },
  {
    id: BuildingId.CanalLock,
    key: 'canal_lock',
    name: 'Canals & River Locks',
    pillar: 'logistics',
    buildGroup: 'infrastructure',
    complexityTier: 3,
    constructionCost: 165,
    constructionWood: 30,
    constructionSteel: 10,
    baseUpkeep: 6,
    requiresCoastal: false,
    requiresRiver: true,
    resourceCapKey: null,
    effectKind: 'canal_bonus',
    shortRole: 'Boosts river freight capacity & cuts transport cost.',
    effectLabel: '+River Infrastructure',
    pms: [
      { index: 0, key: 'towpath_barge', name: 'Timber Locks & Towpaths', era: 1, techReq: 0, inputs: [{ goodId: GoodId.Wood, amount: 5 }], outputs: [], workforce: [{ professionId: 8, workers: 40 }, { professionId: 11, workers: 360 }], effectValue: 10 },
      { index: 1, key: 'masonry_locks', name: 'Masonry Locks & Steam Tugs', era: 2, techReq: 2, inputs: [{ goodId: GoodId.Coal, amount: 5 }, { goodId: GoodId.Tools, amount: 3 }], outputs: [], workforce: [{ professionId: 8, workers: 50 }, { professionId: 9, workers: 120 }, { professionId: 11, workers: 280 }], effectValue: 18 },
      { index: 2, key: 'electrified_canal', name: 'Electrified Deep Canals', era: 3, techReq: 5, inputs: [{ goodId: GoodId.Electricity, amount: 6 }, { goodId: GoodId.Steel, amount: 4 }], outputs: [], workforce: [{ professionId: 4, workers: 30 }, { professionId: 8, workers: 60 }, { professionId: 9, workers: 180 }, { professionId: 11, workers: 180 }], effectValue: 28 },
    ],
  },
  {
    id: BuildingId.RailDepot,
    key: 'rail_depot',
    name: 'Railway Depot',
    pillar: 'logistics',
    buildGroup: 'infrastructure',
    complexityTier: 4,
    constructionCost: 245,
    constructionWood: 25,
    constructionSteel: 30,
    baseUpkeep: 11,
    requiresCoastal: false,
    requiresRiver: false,
    resourceCapKey: null,
    effectKind: 'rail_throughput',
    shortRole: 'Dedicated steel rail line for locomotives & heavy rail freight. Separate from roads — never replaces them.',
    effectLabel: '+Rail Infrastructure (Trains)',
    pms: [
      { index: 0, key: 'early_steam_rail', name: 'Coal Locomotives', era: 2, techReq: 2, inputs: [{ goodId: GoodId.Coal, amount: 10 }, { goodId: GoodId.Steel, amount: 5 }], outputs: [], workforce: [{ professionId: 1, workers: 20 }, { professionId: 8, workers: 60 }, { professionId: 9, workers: 180 }, { professionId: 11, workers: 340 }], effectValue: 22 },
      { index: 1, key: 'steel_trunk', name: 'Steel Trunk Lines', era: 2, techReq: 3, inputs: [{ goodId: GoodId.Coal, amount: 14 }, { goodId: GoodId.Steel, amount: 8 }, { goodId: GoodId.Tools, amount: 3 }, { goodId: GoodId.MachinedParts, amount: 4 }, { goodId: GoodId.Engines, amount: 2.5 }], outputs: [], workforce: [{ professionId: 1, workers: 25 }, { professionId: 8, workers: 80 }, { professionId: 9, workers: 240 }, { professionId: 11, workers: 300 }], effectValue: 36 },
      { index: 2, key: 'electric_rail', name: 'Electrified Express Rail', era: 3, techReq: 5, inputs: [{ goodId: GoodId.Electricity, amount: 10 }, { goodId: GoodId.Steel, amount: 10 }, { goodId: GoodId.MachinedParts, amount: 6 }, { goodId: GoodId.RubberGoods, amount: 2 }, { goodId: GoodId.Engines, amount: 3 }, { goodId: GoodId.Propulsion, amount: 2.5 }], outputs: [], workforce: [{ professionId: 1, workers: 25 }, { professionId: 4, workers: 40 }, { professionId: 8, workers: 90 }, { professionId: 9, workers: 280 }, { professionId: 11, workers: 210 }], effectValue: 58 },
    ],
  },

  // ---- COMMERCE (19..22) ----
  {
    id: BuildingId.UrbanMarket,
    key: 'urban_market',
    name: 'Urban Market & Guildhall',
    pillar: 'commerce',
    buildGroup: 'infrastructure',
    complexityTier: 1,
    constructionCost: 85,
    constructionWood: 22,
    constructionSteel: 4,
    baseUpkeep: 4,
    requiresCoastal: false,
    requiresRiver: false,
    resourceCapKey: null,
    effectKind: 'market_depth',
    shortRole: 'Deepens local trade & cuts local price swings.',
    effectLabel: '+Market Depth',
    pms: [
      { index: 0, key: 'charter_fairs', name: 'Charter Fairs & Stalls', era: 1, techReq: 0, inputs: [{ goodId: GoodId.Paper, amount: 2 }], outputs: [], workforce: [{ professionId: 2, workers: 140 }, { professionId: 7, workers: 180 }, { professionId: 8, workers: 80 }], effectValue: 8 },
      { index: 1, key: 'covered_arcades', name: 'Covered Arcades & Retail', era: 2, techReq: 2, inputs: [{ goodId: GoodId.Paper, amount: 4 }, { goodId: GoodId.Tools, amount: 2 }], outputs: [], workforce: [{ professionId: 2, workers: 180 }, { professionId: 8, workers: 180 }, { professionId: 11, workers: 100 }], effectValue: 16 },
      { index: 2, key: 'department_stores', name: 'Department Stores & Exchanges', era: 3, techReq: 4, inputs: [{ goodId: GoodId.Paper, amount: 6 }, { goodId: GoodId.Electricity, amount: 4 }], outputs: [], workforce: [{ professionId: 1, workers: 20 }, { professionId: 2, workers: 200 }, { professionId: 8, workers: 240 }], effectValue: 26 },
    ],
  },
  {
    id: BuildingId.Warehouse,
    key: 'warehouse',
    name: 'Entrepôt & Warehouse',
    pillar: 'commerce',
    buildGroup: 'infrastructure',
    complexityTier: 1,
    constructionCost: 90,
    constructionWood: 28,
    constructionSteel: 4,
    baseUpkeep: 4,
    requiresCoastal: false,
    requiresRiver: false,
    resourceCapKey: null,
    effectKind: 'storage_cap',
    shortRole: 'Stockpiles goods to buffer shortages & price spikes.',
    effectLabel: '+Goods Storage',
    pms: [
      { index: 0, key: 'timber_entrepot', name: 'Timber Entrepôts', era: 1, techReq: 0, inputs: [{ goodId: GoodId.Wood, amount: 3 }], outputs: [], workforce: [{ professionId: 2, workers: 60 }, { professionId: 8, workers: 80 }, { professionId: 11, workers: 260 }], effectValue: 10 },
      { index: 1, key: 'bonded_brick', name: 'Bonded Brick Warehouses', era: 2, techReq: 1, inputs: [{ goodId: GoodId.Tools, amount: 2 }, { goodId: GoodId.Paper, amount: 2 }], outputs: [], workforce: [{ professionId: 2, workers: 80 }, { professionId: 8, workers: 120 }, { professionId: 11, workers: 240 }], effectValue: 20 },
      { index: 2, key: 'cold_silos', name: 'Mechanized Silos & Cold Storage', era: 3, techReq: 4, inputs: [{ goodId: GoodId.Electricity, amount: 5 }, { goodId: GoodId.Steel, amount: 3 }], outputs: [], workforce: [{ professionId: 2, workers: 90 }, { professionId: 8, workers: 130 }, { professionId: 9, workers: 120 }, { professionId: 11, workers: 140 }], effectValue: 34 },
    ],
  },
  {
    id: BuildingId.BankExchange,
    key: 'bank_exchange',
    name: 'Bank & Exchange',
    pillar: 'commerce',
    buildGroup: 'infrastructure',
    complexityTier: 4,
    constructionCost: 210,
    constructionWood: 20,
    constructionSteel: 10,
    baseUpkeep: 8,
    requiresCoastal: false,
    requiresRiver: false,
    resourceCapKey: null,
    effectKind: 'credit_liquidity',
    shortRole: 'Raises national credit limit & lowers loan interest.',
    effectLabel: '+Credit Limit & -APR',
    pms: [
      { index: 0, key: 'merchant_giro', name: 'Giro & Merchant Banks', era: 1, techReq: 0, inputs: [{ goodId: GoodId.Paper, amount: 5 }], outputs: [], workforce: [{ professionId: 1, workers: 20 }, { professionId: 2, workers: 120 }, { professionId: 8, workers: 180 }], effectValue: 10 },
      { index: 1, key: 'joint_stock_bank', name: 'Joint-Stock Clearing Houses', era: 2, techReq: 2, inputs: [{ goodId: GoodId.Paper, amount: 10 }, { goodId: GoodId.Furniture, amount: 3 }], outputs: [], workforce: [{ professionId: 1, workers: 45 }, { professionId: 2, workers: 130 }, { professionId: 8, workers: 240 }], effectValue: 22 },
      { index: 2, key: 'central_clearing', name: 'Telegraph Finance & Bourses', era: 3, techReq: 4, inputs: [{ goodId: GoodId.Paper, amount: 14 }, { goodId: GoodId.Electricity, amount: 4 }, { goodId: GoodId.Telephones, amount: 2.5 }, { goodId: GoodId.ElectricParts, amount: 2 }], outputs: [], workforce: [{ professionId: 1, workers: 70 }, { professionId: 4, workers: 40 }, { professionId: 8, workers: 300 }], effectValue: 40 },
    ],
  },
  {
    id: BuildingId.TradeCompany,
    key: 'trade_company',
    name: 'Trading House & Insurance',
    pillar: 'commerce',
    buildGroup: 'infrastructure',
    complexityTier: 3,
    constructionCost: 170,
    constructionWood: 22,
    constructionSteel: 6,
    baseUpkeep: 6,
    requiresCoastal: false,
    requiresRiver: false,
    resourceCapKey: null,
    effectKind: 'trade_efficiency',
    shortRole: 'Cuts trade route costs & lifts export profits.',
    effectLabel: '+Trade Efficiency',
    pms: [
      { index: 0, key: 'charter_factors', name: 'Chartered Factors', era: 1, techReq: 0, inputs: [{ goodId: GoodId.Paper, amount: 4 }, { goodId: GoodId.Silver, amount: 2 }], outputs: [{ goodId: GoodId.Spices, amount: 3 }, { goodId: GoodId.Sugar, amount: 4 }, { goodId: GoodId.Tobacco, amount: 3 }, { goodId: GoodId.ExoticWood, amount: 3.5 }, { goodId: GoodId.WhaleOil, amount: 3.5 }, { goodId: GoodId.Dyes, amount: 2 }], workforce: [{ professionId: 2, workers: 140 }, { professionId: 8, workers: 140 }], effectValue: 8 },
      { index: 1, key: 'marine_insurance', name: 'Lloyd-Style Underwriting', era: 2, techReq: 2, inputs: [{ goodId: GoodId.Paper, amount: 8 }, { goodId: GoodId.Luxury, amount: 2 }, { goodId: GoodId.Silver, amount: 3 }], outputs: [{ goodId: GoodId.Spices, amount: 5 }, { goodId: GoodId.Sugar, amount: 6 }, { goodId: GoodId.Tobacco, amount: 5 }, { goodId: GoodId.Coffee, amount: 4 }, { goodId: GoodId.Tea, amount: 4 }, { goodId: GoodId.Silk, amount: 2 }, { goodId: GoodId.Dyes, amount: 3 }, { goodId: GoodId.Fertilizer, amount: 4 }, { goodId: GoodId.ExoticWood, amount: 5 }, { goodId: GoodId.WhaleOil, amount: 4.5 }], workforce: [{ professionId: 1, workers: 25 }, { professionId: 2, workers: 160 }, { professionId: 8, workers: 195 }], effectValue: 16 },
      { index: 2, key: 'global_brokerage', name: 'Cable Commodity Brokerages', era: 3, techReq: 5, inputs: [{ goodId: GoodId.Paper, amount: 12 }, { goodId: GoodId.Electricity, amount: 4 }, { goodId: GoodId.Silver, amount: 3 }], outputs: [{ goodId: GoodId.Spices, amount: 6 }, { goodId: GoodId.Sugar, amount: 8 }, { goodId: GoodId.Tobacco, amount: 6 }, { goodId: GoodId.Coffee, amount: 6 }, { goodId: GoodId.Tea, amount: 6 }, { goodId: GoodId.Silk, amount: 3 }, { goodId: GoodId.Dyes, amount: 3.5 }, { goodId: GoodId.Rubber, amount: 5 }, { goodId: GoodId.Fertilizer, amount: 7 }, { goodId: GoodId.RubberGoods, amount: 4 }, { goodId: GoodId.ExoticWood, amount: 6 }, { goodId: GoodId.WhaleOil, amount: 5 }], workforce: [{ professionId: 1, workers: 40 }, { professionId: 2, workers: 180 }, { professionId: 8, workers: 220 }], effectValue: 28 },
    ],
  },

  // ---- CIVIC (23..26) ----
  {
    id: BuildingId.AdminCenter,
    key: 'admin_center',
    name: 'Chancery & Administration',
    pillar: 'civic',
    buildGroup: 'infrastructure',
    complexityTier: 2,
    constructionCost: 110,
    constructionWood: 20,
    constructionSteel: 6,
    baseUpkeep: 10,
    requiresCoastal: false,
    requiresRiver: false,
    resourceCapKey: null,
    effectKind: 'admin_capacity',
    shortRole: 'Raises provincial state control & tax collection reach.',
    effectLabel: '+State Control & Tax Reach',
    pms: [
      { index: 0, key: 'scribal_chancery', name: 'Scribal Chancery', era: 1, techReq: 0, inputs: [{ goodId: GoodId.Paper, amount: 6 }], outputs: [], workforce: [{ professionId: 3, workers: 140 }, { professionId: 8, workers: 220 }], effectValue: 12 },
      { index: 1, key: 'filing_bureaus', name: 'Filing Bureaus & Cadastre', era: 2, techReq: 2, inputs: [{ goodId: GoodId.Paper, amount: 12 }, { goodId: GoodId.Furniture, amount: 3 }], outputs: [], workforce: [{ professionId: 3, workers: 200 }, { professionId: 8, workers: 280 }], effectValue: 24 },
      { index: 2, key: 'telegraph_ministries', name: 'Statistical Ministries', era: 3, techReq: 4, inputs: [{ goodId: GoodId.Paper, amount: 18 }, { goodId: GoodId.Electricity, amount: 5 }, { goodId: GoodId.Telephones, amount: 2.5 }, { goodId: GoodId.ElectricParts, amount: 2 }], outputs: [], workforce: [{ professionId: 3, workers: 260 }, { professionId: 4, workers: 40 }, { professionId: 8, workers: 280 }], effectValue: 44 },
    ],
  },
  {
    id: BuildingId.University,
    key: 'university',
    name: 'University & Academy',
    pillar: 'civic',
    buildGroup: 'infrastructure',
    complexityTier: 3,
    constructionCost: 185,
    constructionWood: 22,
    constructionSteel: 6,
    baseUpkeep: 12,
    requiresCoastal: false,
    requiresRiver: false,
    resourceCapKey: null,
    effectKind: 'innovation_literacy',
    shortRole: 'Generates research points & accelerates pop literacy.',
    effectLabel: '+Research & Literacy',
    pms: [
      { index: 0, key: 'scholastic_colleges', name: 'Scholastic Colleges', era: 1, techReq: 0, inputs: [{ goodId: GoodId.Paper, amount: 6 }], outputs: [], workforce: [{ professionId: 4, workers: 120 }, { professionId: 5, workers: 120 }, { professionId: 8, workers: 100 }], effectValue: 8 },
      { index: 1, key: 'empirical_academies', name: 'Empirical Science Academies', era: 2, techReq: 2, inputs: [{ goodId: GoodId.Paper, amount: 12 }, { goodId: GoodId.Tools, amount: 3 }], outputs: [], workforce: [{ professionId: 4, workers: 260 }, { professionId: 5, workers: 40 }, { professionId: 8, workers: 120 }], effectValue: 16 },
      { index: 2, key: 'research_institutes', name: 'Research Polytechnics', era: 3, techReq: 4, inputs: [{ goodId: GoodId.Paper, amount: 18 }, { goodId: GoodId.Electricity, amount: 6 }, { goodId: GoodId.Tools, amount: 4 }, { goodId: GoodId.Telephones, amount: 2.5 }, { goodId: GoodId.ElectricParts, amount: 2 }], outputs: [], workforce: [{ professionId: 4, workers: 340 }, { professionId: 8, workers: 140 }], effectValue: 32 },
    ],
  },
  {
    id: BuildingId.Barracks,
    key: 'barracks',
    name: 'Barracks & Garrison',
    pillar: 'civic',
    buildGroup: 'infrastructure',
    complexityTier: 2,
    constructionCost: 115,
    constructionWood: 22,
    constructionSteel: 8,
    baseUpkeep: 12,
    requiresCoastal: false,
    requiresRiver: false,
    resourceCapKey: null,
    effectKind: 'military_supply',
    shortRole: 'Trains regiments & raises regional military power.',
    effectLabel: '+Army Strength & Supply',
    pms: [
      { index: 0, key: 'line_regiments', name: 'Line Regiments', era: 1, techReq: 0, inputs: [{ goodId: GoodId.Grain, amount: 6 }, { goodId: GoodId.Arms, amount: 4 }, { goodId: GoodId.Clothes, amount: 3 }], outputs: [], workforce: [{ professionId: 6, workers: 800 }], effectValue: 10 },
      { index: 1, key: 'rifled_corps', name: 'Rifled Corps & Field Artillery', era: 2, techReq: 2, inputs: [{ goodId: GoodId.Grain, amount: 8 }, { goodId: GoodId.Arms, amount: 10 }, { goodId: GoodId.Clothes, amount: 4 }], outputs: [], workforce: [{ professionId: 6, workers: 800 }], effectValue: 20 },
      { index: 2, key: 'modern_divisions', name: 'Combined-Arms Divisions', era: 3, techReq: 5, inputs: [{ goodId: GoodId.Grain, amount: 10 }, { goodId: GoodId.Arms, amount: 18 }, { goodId: GoodId.Oil, amount: 4 }, { goodId: GoodId.RefinedFuel, amount: 3 }, { goodId: GoodId.Gunpowder, amount: 6 }, { goodId: GoodId.Propulsion, amount: 2 }, { goodId: GoodId.Aircraft, amount: 2.5 }], outputs: [], workforce: [{ professionId: 6, workers: 800 }], effectValue: 40 },
    ],
  },
  {
    id: BuildingId.PressHospital,
    key: 'press_hospital',
    name: 'Printing Press & Infirmary',
    pillar: 'civic',
    buildGroup: 'infrastructure',
    complexityTier: 2,
    constructionCost: 120,
    constructionWood: 20,
    constructionSteel: 6,
    baseUpkeep: 9,
    requiresCoastal: false,
    requiresRiver: false,
    resourceCapKey: null,
    effectKind: 'public_health_press',
    shortRole: 'Lifts pop growth, literacy & cuts urban mortality.',
    effectLabel: '+Pop Growth & Literacy',
    pms: [
      { index: 0, key: 'pamphlets_apothecaries', name: 'Gazettes & Apothecaries', era: 1, techReq: 0, inputs: [{ goodId: GoodId.Paper, amount: 6 }], outputs: [], workforce: [{ professionId: 4, workers: 80 }, { professionId: 5, workers: 60 }, { professionId: 8, workers: 160 }], effectValue: 8 },
      { index: 1, key: 'rotary_hospitals', name: 'Rotary Press & Charity Wards', era: 2, techReq: 2, inputs: [{ goodId: GoodId.Paper, amount: 12 }, { goodId: GoodId.Clothes, amount: 4 }], outputs: [], workforce: [{ professionId: 4, workers: 150 }, { professionId: 8, workers: 210 }], effectValue: 16 },
      { index: 2, key: 'mass_media_clinics', name: 'Mass Press & Public Clinics', era: 3, techReq: 4, inputs: [{ goodId: GoodId.Paper, amount: 18 }, { goodId: GoodId.Electricity, amount: 5 }, { goodId: GoodId.Chemicals, amount: 3 }, { goodId: GoodId.Plastics, amount: 2.5 }, { goodId: GoodId.ElectricParts, amount: 2 }, { goodId: GoodId.Radio, amount: 2.5 }], outputs: [], workforce: [{ professionId: 4, workers: 220 }, { professionId: 8, workers: 240 }], effectValue: 32 },
    ],
  },
] as const;

export const BUILDING_BY_KEY: Record<string, BuildingDef> = Object.fromEntries(
  BUILDINGS.map((b) => [b.key, b]),
);
