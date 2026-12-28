import { GoodCategory, NeedBasket } from '../types/simV9.ts';

export const GOOD_COUNT = 36 as const;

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
  | 'era3';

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
  { id: GoodId.Sugar, key: 'sugar', name: 'Sugar', category: 1, basket: 4, unlockTech: 0, basePrice: 42, transportWeight: 0.7, consumerWeights: [0, 0, 0], storable: true, tags: ['consumer'], color: '#e5dcc5' },
  { id: GoodId.Wine, key: 'wine', name: 'Wine & Spirits', category: 1, basket: 4, unlockTech: 0, basePrice: 46, transportWeight: 0.9, consumerWeights: [0, 0, 0], storable: true, tags: ['consumer'], color: '#7d3848' },
  { id: GoodId.Tobacco, key: 'tobacco', name: 'Tobacco', category: 1, basket: 4, unlockTech: 0, basePrice: 44, transportWeight: 0.6, consumerWeights: [0, 0, 0], storable: true, tags: ['consumer'], color: '#8a6840' },
  { id: GoodId.Coffee, key: 'coffee', name: 'Coffee', category: 1, basket: 4, unlockTech: 2, basePrice: 50, transportWeight: 0.6, consumerWeights: [0, 0, 0], storable: true, tags: ['consumer', 'era2'], color: '#5c3f2e' },
  { id: GoodId.Tea, key: 'tea', name: 'Tea', category: 1, basket: 4, unlockTech: 2, basePrice: 54, transportWeight: 0.4, consumerWeights: [0, 0, 0], storable: true, tags: ['consumer', 'era2'], color: '#6b8550' },
  { id: GoodId.Spices, key: 'spices', name: 'Spices', category: 1, basket: 4, unlockTech: 0, basePrice: 78, transportWeight: 0.25, consumerWeights: [0, 0, 0], storable: true, tags: ['luxury'], color: '#b56735' },
  { id: GoodId.Wool, key: 'wool', name: 'Wool', category: 1, basket: 255, unlockTech: 0, basePrice: 26, transportWeight: 0.8, consumerWeights: [0, 0, 0], storable: true, tags: ['raw'], color: '#cfc7b4' },
  { id: GoodId.Silk, key: 'silk', name: 'Silk', category: 1, basket: 2, unlockTech: 0, basePrice: 80, transportWeight: 0.25, consumerWeights: [0, 0, 0], storable: true, tags: ['luxury', 'raw'], color: '#b88ea8' },
  { id: GoodId.Dyes, key: 'dyes', name: 'Dyes', category: 1, basket: 255, unlockTech: 0, basePrice: 52, transportWeight: 0.5, consumerWeights: [0, 0, 0], storable: true, tags: ['raw', 'industrial'], color: '#4d5d94' },
  { id: GoodId.Rubber, key: 'rubber', name: 'Rubber', category: 1, basket: 255, unlockTech: 5, basePrice: 48, transportWeight: 1.0, consumerWeights: [0, 0, 0], storable: true, tags: ['raw', 'industrial', 'era3'], color: '#4a4742' },
  { id: GoodId.Stone, key: 'stone', name: 'Stone & Marble', category: 2, basket: 5, unlockTech: 0, basePrice: 18, transportWeight: 2.0, consumerWeights: [0, 0, 0], storable: true, tags: ['raw'], color: '#8f8d85' },
  { id: GoodId.Copper, key: 'copper', name: 'Copper', category: 2, basket: 255, unlockTech: 0, basePrice: 40, transportWeight: 1.6, consumerWeights: [0, 0, 0], storable: true, tags: ['raw', 'industrial'], color: '#b56e45' },
  { id: GoodId.Glass, key: 'glass', name: 'Glassware', category: 3, basket: 3, unlockTech: 0, basePrice: 38, transportWeight: 1.0, consumerWeights: [0, 0, 0], storable: true, tags: ['industrial', 'consumer'], color: '#84b0ba' },
  { id: GoodId.Ceramics, key: 'ceramics', name: 'Ceramics & Porcelain', category: 3, basket: 3, unlockTech: 0, basePrice: 36, transportWeight: 1.2, consumerWeights: [0, 0, 0], storable: true, tags: ['industrial', 'consumer'], color: '#c4b8a5' },
  { id: GoodId.Furs, key: 'furs', name: 'Furs', category: 3, basket: 2, unlockTech: 0, basePrice: 66, transportWeight: 0.4, consumerWeights: [0, 0, 0], storable: true, tags: ['luxury', 'raw'], color: '#785a44' },
  { id: GoodId.Silver, key: 'silver', name: 'Bullion & Silver', category: 3, basket: 4, unlockTech: 0, basePrice: 90, transportWeight: 0.15, consumerWeights: [0, 0, 0], storable: true, tags: ['luxury', 'raw'], color: '#b9c0c7' },
  { id: GoodId.NavalStores, key: 'naval_stores', name: 'Naval Stores', category: 4, basket: 255, unlockTech: 0, basePrice: 30, transportWeight: 1.2, consumerWeights: [0, 0, 0], storable: true, tags: ['military', 'raw'], color: '#5c6b57' },
  { id: GoodId.Gunpowder, key: 'gunpowder', name: 'Gunpowder', category: 4, basket: 255, unlockTech: 0, basePrice: 46, transportWeight: 1.2, consumerWeights: [0, 0, 0], storable: true, tags: ['military', 'industrial'], color: '#615a56' },
  { id: GoodId.Engines, key: 'engines', name: 'Steam Engines', category: 3, basket: 255, unlockTech: 2, basePrice: 88, transportWeight: 1.8, consumerWeights: [0, 0, 0], storable: true, tags: ['industrial', 'era2'], color: '#556878' },
] as const;

export const GOOD_BY_KEY: Record<string, GoodDef> = Object.fromEntries(
  GOODS.map((g) => [g.key, g]),
);
