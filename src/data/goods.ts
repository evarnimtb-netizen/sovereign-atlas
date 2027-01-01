import { GoodCategory, NeedBasket } from '../types/simV9.ts';

export const GOOD_COUNT = 68 as const;

export const enum GoodId {
  Grain = 0,
  Wood = 1,
  Coal = 2,
  Iron = 3,
  Fiber = 4,
  Oil = 5,
  Tools = 6,
  Steel = 7,
  Paper = 8,
  Electricity = 9,
  Clothes = 10,
  Furniture = 11,
  Luxury = 12,
  Arms = 13,
  Fish = 14,
  Meat = 15,
  Salt = 16,
  Sugar = 17,
  Wine = 18,
  Tobacco = 19,
  Coffee = 20,
  Tea = 21,
  Spices = 22,
  Wool = 23,
  Silk = 24,
  Dyes = 25,
  Rubber = 26,
  Stone = 27,
  Copper = 28,
  Glass = 29,
  Ceramics = 30,
  Furs = 31,
  Silver = 32,
  NavalStores = 33,
  Gunpowder = 34,
  Engines = 35,
  Chemicals = 36,
  Fertilizer = 37,
  RefinedFuel = 38,
  Telephones = 39,
  Aluminum = 40,
  Automobiles = 41,
  Radio = 42,
  Aircraft = 43,
  Coke = 44,
  PigIron = 45,
  MachinedParts = 46,
  RubberGoods = 47,
  Alloys = 48,
  Plastics = 49,
  ElectricParts = 50,
  Propulsion = 51,
  ExoticWood = 52,
  WhaleOil = 53,
  Wheat = 54,
  Fruits = 55,
  Grapes = 56,
  Sugarcane = 57,
  Potatoes = 58,
  Olives = 59,
  Dairy = 60,
  HempFlax = 61,
  Beer = 62,
  NutsHerbs = 63,
  Cannabis = 64,
  Opium = 65,
  Cocoa = 66,
  Cotton = 67,
}

export type GoodTag =
  | 'staple'
  | 'fuel'
  | 'raw'
  | 'industrial'
  | 'consumer'
  | 'luxury'
  | 'military'
  | 'local_grid'
  | 'era2'
  | 'era3'
  | 'colonial';

export interface GoodDef {
  readonly id: GoodId;
  readonly key: string;
  readonly name: string;
  readonly category: GoodCategory;
  /** 0..5 = NeedBasket, 255 = industrial/military (no direct pop basket). */
  readonly basket: NeedBasket | 255;
  readonly unlockTech: number;
  readonly basePrice: number;
  readonly transportWeight: number;
  /** Relative demand share for lower/middle/upper strata (0..1). */
  readonly consumerWeights: readonly [lower: number, middle: number, upper: number];
  readonly storable: boolean;
  readonly tags: readonly GoodTag[];
  readonly color: string;
  /** Short plain-English reference of what this good feeds or builds. */
  readonly shortUse?: string;
  /** Regional origin for colonial/overseas goods until synthetic chemistry unlocks. */
  readonly origin?: 'colonial';
  /** Synthetic alternative unlocked by mid/late-game research. */
  readonly syntheticAlt?: string;
}

export const GOODS: readonly GoodDef[] = [
  { id: GoodId.Grain, key: 'grain', name: 'Grain', category: 0, basket: 0, unlockTech: 0, basePrice: 20, transportWeight: 1.0, consumerWeights: [0.55, 0.25, 0.08], storable: true, tags: ['staple', 'raw'], color: '#c9a64b', shortUse: 'Staple food for all pops & army rations' },
  { id: GoodId.Wood, key: 'wood', name: 'Timber', category: 2, basket: 1, unlockTech: 0, basePrice: 20, transportWeight: 1.2, consumerWeights: [0.12, 0.08, 0.03], storable: true, tags: ['raw', 'fuel'], color: '#8c6239', shortUse: 'Construction, heating, ships & workshops' },
  { id: GoodId.Coal, key: 'coal', name: 'Coal', category: 2, basket: 1, unlockTech: 0, basePrice: 30, transportWeight: 1.5, consumerWeights: [0.05, 0.07, 0.04], storable: true, tags: ['raw', 'fuel'], color: '#464a4f', shortUse: 'Fuel for steel, railways, steam & power' },
  { id: GoodId.Iron, key: 'iron', name: 'Iron Ore', category: 2, basket: 255, unlockTech: 0, basePrice: 36, transportWeight: 1.8, consumerWeights: [0, 0, 0], storable: true, tags: ['raw', 'industrial'], color: '#7a6862', shortUse: 'Smelted into tools, steel & early arms' },
  { id: GoodId.Fiber, key: 'fiber', name: 'Fiber', category: 1, basket: 255, unlockTech: 0, basePrice: 28, transportWeight: 0.9, consumerWeights: [0, 0, 0], storable: true, tags: ['raw', 'industrial'], color: '#c8bfb0', shortUse: 'Woven into clothes, sails & rag paper' },
  { id: GoodId.Oil, key: 'oil', name: 'Crude Oil', category: 2, basket: 1, unlockTech: 4, basePrice: 45, transportWeight: 1.4, consumerWeights: [0, 0.02, 0.03], storable: true, tags: ['raw', 'fuel', 'era2'], color: '#34302c', shortUse: 'Late-era power grids, ports & artillery' },
  { id: GoodId.Tools, key: 'tools', name: 'Tools', category: 2, basket: 3, unlockTech: 0, basePrice: 48, transportWeight: 1.0, consumerWeights: [0, 0.03, 0.02], storable: true, tags: ['industrial'], color: '#6b7e8c', shortUse: 'Required by upgraded farms, mines & factories' },
  { id: GoodId.Steel, key: 'steel', name: 'Steel', category: 2, basket: 255, unlockTech: 0, basePrice: 56, transportWeight: 1.6, consumerWeights: [0, 0, 0], storable: true, tags: ['industrial'], color: '#5a6e7f', shortUse: 'Builds railways, modern factories & arms' },
  { id: GoodId.Paper, key: 'paper', name: 'Paper', category: 3, basket: 5, unlockTech: 0, basePrice: 34, transportWeight: 0.7, consumerWeights: [0.01, 0.08, 0.12], storable: true, tags: ['industrial', 'consumer'], color: '#d9ceb8', shortUse: 'Used by offices, schools, banks & press' },
  { id: GoodId.Electricity, key: 'electricity', name: 'Electricity', category: 2, basket: 1, unlockTech: 5, basePrice: 40, transportWeight: 0.1, consumerWeights: [0.01, 0.06, 0.08], storable: false, tags: ['fuel', 'local_grid', 'era3'], color: '#d6a944', shortUse: 'Local power for Era-3 factories & rail' },
  { id: GoodId.Clothes, key: 'clothes', name: 'Clothes', category: 3, basket: 2, unlockTech: 0, basePrice: 38, transportWeight: 0.6, consumerWeights: [0.20, 0.22, 0.12], storable: true, tags: ['staple', 'consumer'], color: '#8f5d6b', shortUse: 'Everyday apparel for all pops & troops' },
  { id: GoodId.Furniture, key: 'furniture', name: 'Furniture', category: 3, basket: 3, unlockTech: 0, basePrice: 42, transportWeight: 1.1, consumerWeights: [0.06, 0.16, 0.14], storable: true, tags: ['consumer'], color: '#9a714a', shortUse: 'Household goods raising Standard of Living' },
  { id: GoodId.Luxury, key: 'luxury', name: 'Precision & Luxury', category: 3, basket: 4, unlockTech: 0, basePrice: 72, transportWeight: 0.5, consumerWeights: [0, 0.03, 0.24], storable: true, tags: ['luxury', 'consumer'], color: '#a38b4e', shortUse: 'High-value goods for upper strata & export' },
  { id: GoodId.Arms, key: 'arms', name: 'Arms & Munitions', category: 4, basket: 255, unlockTech: 0, basePrice: 64, transportWeight: 1.3, consumerWeights: [0, 0, 0], storable: true, tags: ['military', 'industrial'], color: '#7e4842', shortUse: 'Equips barracks & wartime armies' },
  { id: GoodId.Fish, key: 'fish', name: 'Fish', category: 0, basket: 0, unlockTech: 0, basePrice: 22, transportWeight: 0.9, consumerWeights: [0, 0, 0], storable: true, tags: ['staple'], color: '#58829e' },
  { id: GoodId.Meat, key: 'meat', name: 'Livestock & Meat', category: 0, basket: 0, unlockTech: 0, basePrice: 34, transportWeight: 0.9, consumerWeights: [0, 0, 0], storable: true, tags: ['staple'], color: '#a65a4e' },
  { id: GoodId.Salt, key: 'salt', name: 'Salt', category: 0, basket: 0, unlockTech: 0, basePrice: 26, transportWeight: 1.0, consumerWeights: [0, 0, 0], storable: true, tags: ['staple', 'raw'], color: '#d8d5cc' },
  { id: GoodId.Sugar, key: 'sugar', name: 'Sugar', category: 1, basket: 4, unlockTech: 0, basePrice: 42, transportWeight: 0.7, consumerWeights: [0, 0, 0], storable: true, tags: ['consumer', 'colonial'], color: '#e5dcc5', origin: 'colonial', syntheticAlt: 'Beet Sugar (Tech: Bessemer & Agro-Industry, Era 4)' },
  { id: GoodId.Wine, key: 'wine', name: 'Wine & Spirits', category: 1, basket: 4, unlockTech: 0, basePrice: 46, transportWeight: 0.9, consumerWeights: [0, 0, 0], storable: true, tags: ['consumer'], color: '#7d3848' },
  { id: GoodId.Tobacco, key: 'tobacco', name: 'Tobacco', category: 1, basket: 4, unlockTech: 0, basePrice: 44, transportWeight: 0.6, consumerWeights: [0, 0, 0], storable: true, tags: ['consumer', 'colonial'], color: '#8a6840', origin: 'colonial', shortUse: 'Americas/Asia cash crop traded by overseas houses' },
  { id: GoodId.Coffee, key: 'coffee', name: 'Coffee', category: 1, basket: 4, unlockTech: 2, basePrice: 50, transportWeight: 0.6, consumerWeights: [0, 0, 0], storable: true, tags: ['consumer', 'era2', 'colonial'], color: '#5c3f2e', origin: 'colonial', syntheticAlt: 'Chicory & Aromatic Blend (Tech: Industrial Chemistry, Era 4)' },
  { id: GoodId.Tea, key: 'tea', name: 'Tea', category: 1, basket: 4, unlockTech: 2, basePrice: 54, transportWeight: 0.4, consumerWeights: [0, 0, 0], storable: true, tags: ['consumer', 'era2', 'colonial'], color: '#6b8550', origin: 'colonial', syntheticAlt: 'Herbal & Synthetic Aromatics (Tech: Industrial Chemistry, Era 4)' },
  { id: GoodId.Spices, key: 'spices', name: 'Spices', category: 1, basket: 4, unlockTech: 0, basePrice: 78, transportWeight: 0.25, consumerWeights: [0, 0, 0], storable: true, tags: ['luxury', 'colonial'], color: '#b56735', origin: 'colonial', shortUse: 'Asia/Oceania luxury imported via Trade Companies' },
  { id: GoodId.Wool, key: 'wool', name: 'Wool', category: 1, basket: 255, unlockTech: 0, basePrice: 26, transportWeight: 0.8, consumerWeights: [0, 0, 0], storable: true, tags: ['raw'], color: '#cfc7b4' },
  { id: GoodId.Silk, key: 'silk', name: 'Silk', category: 1, basket: 2, unlockTech: 0, basePrice: 80, transportWeight: 0.25, consumerWeights: [0, 0, 0], storable: true, tags: ['luxury', 'raw', 'colonial'], color: '#b88ea8', origin: 'colonial', syntheticAlt: 'Viscose Rayon Silk (Tech: Electrification, Era 5)' },
  { id: GoodId.Dyes, key: 'dyes', name: 'Dyes & Pigments', category: 1, basket: 255, unlockTech: 0, basePrice: 52, transportWeight: 0.5, consumerWeights: [0, 0, 0], storable: true, tags: ['raw', 'industrial', 'colonial'], color: '#4d5d94', origin: 'colonial', syntheticAlt: 'Aniline Coal-Tar Dyes (Tech: Industrial Chemistry, Era 4)' },
  { id: GoodId.Rubber, key: 'rubber', name: 'Natural Rubber', category: 1, basket: 255, unlockTech: 5, basePrice: 48, transportWeight: 1.0, consumerWeights: [0, 0, 0], storable: true, tags: ['raw', 'industrial', 'era3', 'colonial'], color: '#4a4742', origin: 'colonial', syntheticAlt: 'Buna Synthetic Rubber (Tech: Electrification, Era 5)' },
  { id: GoodId.Stone, key: 'stone', name: 'Stone & Marble', category: 2, basket: 5, unlockTech: 0, basePrice: 18, transportWeight: 2.0, consumerWeights: [0, 0, 0], storable: true, tags: ['raw'], color: '#8f8d85' },
  { id: GoodId.Copper, key: 'copper', name: 'Copper', category: 2, basket: 255, unlockTech: 0, basePrice: 40, transportWeight: 1.6, consumerWeights: [0, 0, 0], storable: true, tags: ['raw', 'industrial'], color: '#b56e45' },
  { id: GoodId.Glass, key: 'glass', name: 'Glassware', category: 3, basket: 3, unlockTech: 0, basePrice: 38, transportWeight: 1.0, consumerWeights: [0, 0, 0], storable: true, tags: ['industrial', 'consumer'], color: '#84b0ba' },
  { id: GoodId.Ceramics, key: 'ceramics', name: 'Ceramics & Porcelain', category: 3, basket: 3, unlockTech: 0, basePrice: 36, transportWeight: 1.2, consumerWeights: [0, 0, 0], storable: true, tags: ['industrial', 'consumer'], color: '#c4b8a5' },
  { id: GoodId.Furs, key: 'furs', name: 'Furs', category: 3, basket: 2, unlockTech: 0, basePrice: 66, transportWeight: 0.4, consumerWeights: [0, 0, 0], storable: true, tags: ['luxury', 'raw'], color: '#785a44' },
  { id: GoodId.Silver, key: 'silver', name: 'Bullion & Silver', category: 3, basket: 4, unlockTech: 0, basePrice: 90, transportWeight: 0.15, consumerWeights: [0, 0, 0], storable: true, tags: ['luxury', 'raw'], color: '#b9c0c7' },
  { id: GoodId.NavalStores, key: 'naval_stores', name: 'Naval Stores', category: 4, basket: 255, unlockTech: 0, basePrice: 30, transportWeight: 1.2, consumerWeights: [0, 0, 0], storable: true, tags: ['military', 'raw'], color: '#5c6b57' },
  { id: GoodId.Gunpowder, key: 'gunpowder', name: 'Gunpowder', category: 4, basket: 255, unlockTech: 0, basePrice: 46, transportWeight: 1.2, consumerWeights: [0, 0, 0], storable: true, tags: ['military', 'industrial'], color: '#615a56' },
  { id: GoodId.Engines, key: 'engines', name: 'Steam Engines', category: 3, basket: 255, unlockTech: 2, basePrice: 88, transportWeight: 1.8, consumerWeights: [0, 0, 0], storable: true, tags: ['industrial', 'era2'], color: '#556878' },
  { id: GoodId.Chemicals, key: 'chemicals', name: 'Chemicals & Acid', category: 2, basket: 255, unlockTech: 3, basePrice: 46, transportWeight: 1.1, consumerWeights: [0, 0, 0], storable: true, tags: ['industrial', 'era2'], color: '#3f8f7a', shortUse: 'Synthetic dyes, pulp paper, medicine & explosives' },
  { id: GoodId.Fertilizer, key: 'fertilizer', name: 'Fertilizer', category: 2, basket: 255, unlockTech: 3, basePrice: 38, transportWeight: 1.3, consumerWeights: [0, 0, 0], storable: true, tags: ['industrial', 'era2'], color: '#9bb56c', shortUse: 'Boosts Era-3 Grain & Fiber farm yields' },
  { id: GoodId.RefinedFuel, key: 'refined_fuel', name: 'Refined Fuel', category: 2, basket: 1, unlockTech: 4, basePrice: 58, transportWeight: 1.1, consumerWeights: [0, 0, 0], storable: true, tags: ['fuel', 'industrial', 'era2'], color: '#c48332', shortUse: 'Powers trucks, motor ships, grids & armies' },
  { id: GoodId.Telephones, key: 'telephones', name: 'Telegraph & Telephones', category: 3, basket: 5, unlockTech: 4, basePrice: 74, transportWeight: 0.5, consumerWeights: [0, 0, 0], storable: true, tags: ['consumer', 'industrial', 'era2'], color: '#b58d3f', shortUse: 'Civic need & Era-3 offices, banks & universities' },
  { id: GoodId.Aluminum, key: 'aluminum', name: 'Aluminum', category: 2, basket: 255, unlockTech: 5, basePrice: 68, transportWeight: 0.7, consumerWeights: [0, 0, 0], storable: true, tags: ['industrial', 'era3'], color: '#a8b7c4', shortUse: 'Lightweight metal for cars, radios & aircraft' },
  { id: GoodId.Automobiles, key: 'automobiles', name: 'Automobiles', category: 3, basket: 4, unlockTech: 5, basePrice: 110, transportWeight: 1.6, consumerWeights: [0, 0, 0], storable: true, tags: ['luxury', 'consumer', 'era3'], color: '#8f3038', shortUse: 'Upper-strata luxury & motorized road freight' },
  { id: GoodId.Radio, key: 'radio', name: 'Radio & Electronics', category: 3, basket: 5, unlockTech: 6, basePrice: 92, transportWeight: 0.4, consumerWeights: [0, 0, 0], storable: true, tags: ['consumer', 'era3'], color: '#cf7c38', shortUse: 'Era-6 civic need, mass media & broadcasts' },
  { id: GoodId.Aircraft, key: 'aircraft', name: 'Aircraft', category: 4, basket: 255, unlockTech: 6, basePrice: 135, transportWeight: 1.4, consumerWeights: [0, 0, 0], storable: true, tags: ['military', 'industrial', 'era3'], color: '#6b7f96', shortUse: 'Modern Era military wings & prestige export' },
  { id: GoodId.Coke, key: 'coke', name: 'Coke', category: 2, basket: 255, unlockTech: 1, basePrice: 34, transportWeight: 1.3, consumerWeights: [0, 0, 0], storable: true, tags: ['fuel', 'industrial', 'era2'], color: '#504b47', shortUse: 'Baked coal fuel for blast furnaces & steel foundries' },
  { id: GoodId.PigIron, key: 'pig_iron', name: 'Pig Iron', category: 2, basket: 255, unlockTech: 1, basePrice: 42, transportWeight: 1.7, consumerWeights: [0, 0, 0], storable: true, tags: ['industrial', 'era2'], color: '#6a5b57', shortUse: 'Refined iron for machine works, tools & arms' },
  { id: GoodId.MachinedParts, key: 'machined_parts', name: 'Machined Parts', category: 2, basket: 255, unlockTech: 3, basePrice: 64, transportWeight: 1.1, consumerWeights: [0, 0, 0], storable: true, tags: ['industrial', 'era2'], color: '#788896', shortUse: 'Gears & bearings for rail, turbines, cars & planes' },
  { id: GoodId.RubberGoods, key: 'rubber_goods', name: 'Tires & Rubberware', category: 2, basket: 255, unlockTech: 5, basePrice: 60, transportWeight: 1.0, consumerWeights: [0, 0, 0], storable: true, tags: ['industrial', 'era3'], color: '#3e3d3a', shortUse: 'Vulcanized tires & seals for vehicles, rail & aircraft' },
  { id: GoodId.Alloys, key: 'alloys', name: 'Specialty Alloys', category: 2, basket: 255, unlockTech: 4, basePrice: 78, transportWeight: 0.9, consumerWeights: [0, 0, 0], storable: true, tags: ['industrial', 'era2'], color: '#7d8fa3', shortUse: 'High-strength metal for turbines, instruments & aircraft' },
  { id: GoodId.Plastics, key: 'plastics', name: 'Plastics & Bakelite', category: 2, basket: 255, unlockTech: 5, basePrice: 62, transportWeight: 0.8, consumerWeights: [0, 0, 0], storable: true, tags: ['industrial', 'era3'], color: '#a8673e', shortUse: 'Molded resin for electronics, vehicles, clinics & radios' },
  { id: GoodId.ElectricParts, key: 'electric_parts', name: 'Electrical Components', category: 2, basket: 255, unlockTech: 5, basePrice: 82, transportWeight: 0.6, consumerWeights: [0, 0, 0], storable: true, tags: ['industrial', 'era3'], color: '#c48f45', shortUse: 'Coils & vacuum tubes for power grids, cars & offices' },
  { id: GoodId.Propulsion, key: 'propulsion', name: 'Engines & Turbines', category: 3, basket: 255, unlockTech: 5, basePrice: 108, transportWeight: 1.5, consumerWeights: [0, 0, 0], storable: true, tags: ['industrial', 'era3'], color: '#5c6b7a', shortUse: 'Internal-combustion motors & turbines for cars, ships & aircraft' },
  { id: GoodId.ExoticWood, key: 'exotic_wood', name: 'Exotic Wood', category: 1, basket: 3, unlockTech: 0, basePrice: 68, transportWeight: 1.4, consumerWeights: [0, 0, 0], storable: true, tags: ['raw', 'luxury', 'colonial'], color: '#7a3a26', origin: 'colonial', shortUse: 'Mahogany, teak & ebony for fine furniture & ocean trade', syntheticAlt: 'Laminated Resin Timber (Tech: Automated Assembly, Era 6)' },
  { id: GoodId.WhaleOil, key: 'whale_oil', name: 'Whale Oil', category: 1, basket: 1, unlockTech: 0, basePrice: 54, transportWeight: 0.9, consumerWeights: [0, 0, 0], storable: true, tags: ['raw', 'luxury', 'colonial'], color: '#c4a24d', origin: 'colonial', shortUse: 'Lamp oil, tallow & fine lubricant for lighting & workshops', syntheticAlt: 'Mineral Lighting Oil (Tech: Industrial Chemistry, Era 4)' },
  { id: GoodId.Wheat, key: 'wheat', name: 'Wheat', category: 0, basket: 0, unlockTech: 0, basePrice: 24, transportWeight: 1.0, consumerWeights: [0, 0, 0], storable: true, tags: ['staple', 'raw'], color: '#d4b25c', shortUse: 'High-value bread grain for cities, bakeries & troops' },
  { id: GoodId.Fruits, key: 'fruits', name: 'Fruits', category: 0, basket: 0, unlockTech: 0, basePrice: 26, transportWeight: 0.8, consumerWeights: [0, 0, 0], storable: true, tags: ['staple', 'consumer'], color: '#c96f4a', shortUse: 'Orchard apples, citrus & preserves lifting living standards' },
  { id: GoodId.Grapes, key: 'grapes', name: 'Grapes', category: 1, basket: 0, unlockTech: 0, basePrice: 22, transportWeight: 0.9, consumerWeights: [0, 0, 0], storable: true, tags: ['raw', 'consumer'], color: '#7a4569', shortUse: 'Vineyard crop feeding domestic wine & spirits trade' },
  { id: GoodId.Sugarcane, key: 'sugarcane', name: 'Sugarcane', category: 1, basket: 255, unlockTech: 0, basePrice: 20, transportWeight: 1.1, consumerWeights: [0, 0, 0], storable: true, tags: ['raw', 'colonial'], color: '#8ca159', origin: 'colonial', shortUse: 'Tropical plantation cane refined into colonial sugar', syntheticAlt: 'Sugar Beets (Era 4 Agro-Industry)' },
  { id: GoodId.Potatoes, key: 'potatoes', name: 'Potatoes', category: 0, basket: 0, unlockTech: 1, basePrice: 16, transportWeight: 1.2, consumerWeights: [0, 0, 0], storable: true, tags: ['staple', 'raw', 'era2'], color: '#b59362', shortUse: 'High-yield New World tuber fueling European population growth' },
  { id: GoodId.Olives, key: 'olives', name: 'Olives & Oil', category: 1, basket: 0, unlockTech: 0, basePrice: 30, transportWeight: 0.9, consumerWeights: [0, 0, 0], storable: true, tags: ['staple', 'raw'], color: '#7c8246', shortUse: 'Mediterranean staple oil for food, soap & lamp lighting' },
  { id: GoodId.Dairy, key: 'dairy', name: 'Dairy', category: 0, basket: 0, unlockTech: 0, basePrice: 28, transportWeight: 0.8, consumerWeights: [0, 0, 0], storable: true, tags: ['staple', 'consumer'], color: '#efe5cb', shortUse: 'Milk, butter & cheese from rural pastures' },
  { id: GoodId.HempFlax, key: 'hemp_flax', name: 'Flax & Hemp', category: 1, basket: 255, unlockTech: 0, basePrice: 24, transportWeight: 0.9, consumerWeights: [0, 0, 0], storable: true, tags: ['raw', 'industrial'], color: '#9f9b6f', shortUse: 'Bast fiber for linen cloth, canvas sails & naval cordage' },
  { id: GoodId.Beer, key: 'beer', name: 'Beer & Ale', category: 1, basket: 4, unlockTech: 0, basePrice: 32, transportWeight: 1.0, consumerWeights: [0, 0, 0], storable: true, tags: ['consumer'], color: '#b87d32', shortUse: 'Brewed grain tavern drink consumed across Northern Europe' },
  { id: GoodId.NutsHerbs, key: 'nuts_herbs', name: 'Nuts & Herbs', category: 1, basket: 4, unlockTech: 0, basePrice: 36, transportWeight: 0.5, consumerWeights: [0, 0, 0], storable: true, tags: ['consumer', 'luxury'], color: '#8f6b47', shortUse: 'Almonds, chestnuts, saffron & apothecary herbs' },
  { id: GoodId.Cannabis, key: 'cannabis', name: 'Cannabis & Hashish', category: 1, basket: 4, unlockTech: 0, basePrice: 48, transportWeight: 0.4, consumerWeights: [0, 0, 0], storable: true, tags: ['consumer', 'luxury', 'colonial'], color: '#587844', origin: 'colonial', shortUse: 'Medicinal tincture, hashish & Levantine/colonial resin trade' },
  { id: GoodId.Opium, key: 'opium', name: 'Opium', category: 1, basket: 4, unlockTech: 0, basePrice: 86, transportWeight: 0.25, consumerWeights: [0, 0, 0], storable: true, tags: ['luxury', 'colonial'], color: '#9e4747', origin: 'colonial', shortUse: 'High-value laudanum, apothecary medicine & East Indies trade good' },
  { id: GoodId.Cocoa, key: 'cocoa', name: 'Cocoa', category: 1, basket: 4, unlockTech: 0, basePrice: 58, transportWeight: 0.5, consumerWeights: [0, 0, 0], storable: true, tags: ['consumer', 'luxury', 'colonial'], color: '#6b422e', origin: 'colonial', shortUse: 'Colonial bean prized by European courts & chocolate houses' },
  { id: GoodId.Cotton, key: 'cotton', name: 'Cotton', category: 1, basket: 255, unlockTech: 1, basePrice: 32, transportWeight: 0.8, consumerWeights: [0, 0, 0], storable: true, tags: ['raw', 'industrial', 'colonial'], color: '#eae6dc', origin: 'colonial', shortUse: 'Primary industrial fiber driving mechanized textile mills' },
] as const;

export const GOOD_BY_KEY: Record<string, GoodDef> = Object.fromEntries(
  GOODS.map((g) => [g.key, g]),
);
