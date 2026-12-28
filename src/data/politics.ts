export const PROFESSION_COUNT = 12 as const;
export const IG_COUNT = 8 as const;
export const LAW_CATEGORY_COUNT = 7 as const;
export const IDEOLOGY_COUNT = 12 as const;

export const enum ProfessionId {
  Aristocrats = 0,
  Capitalists = 1,
  Merchants = 2,
  Bureaucrats = 3,
  Academics = 4,
  Clergy = 5,
  OfficersSoldiers = 6,
  Artisans = 7,
  Clerks = 8,
  Machinists = 9,
  Farmers = 10,
  Laborers = 11,
}

export type Stratum = 'lower' | 'middle' | 'upper';

export interface ProfessionDef {
  readonly id: ProfessionId;
  readonly key: string;
  readonly name: string;
  readonly stratum: Stratum;
  readonly baseWage: number;
  readonly literacyDrift: number;
  readonly primaryIg: IgId;
  readonly secondaryIg: IgId;
  readonly secondaryShare: number;
}

export const enum IgId {
  Landowners = 0,
  Industrialists = 1,
  TradeUnions = 2,
  Intelligentsia = 3,
  PetiteBourgeoisie = 4,
  RuralFolk = 5,
  ArmedForces = 6,
  Traditionalists = 7,
}

export const PROFESSIONS: readonly ProfessionDef[] = [
  { id: ProfessionId.Aristocrats, key: 'aristocrats', name: 'Aristocrats', stratum: 'upper', baseWage: 4.5, literacyDrift: 0.72, primaryIg: IgId.Landowners, secondaryIg: IgId.ArmedForces, secondaryShare: 0.15 },
  { id: ProfessionId.Capitalists, key: 'capitalists', name: 'Capitalists', stratum: 'upper', baseWage: 5.5, literacyDrift: 0.85, primaryIg: IgId.Industrialists, secondaryIg: IgId.PetiteBourgeoisie, secondaryShare: 0.10 },
  { id: ProfessionId.Merchants, key: 'merchants', name: 'Merchants', stratum: 'middle', baseWage: 2.8, literacyDrift: 0.70, primaryIg: IgId.PetiteBourgeoisie, secondaryIg: IgId.Industrialists, secondaryShare: 0.30 },
  { id: ProfessionId.Bureaucrats, key: 'bureaucrats', name: 'Bureaucrats', stratum: 'middle', baseWage: 2.4, literacyDrift: 0.82, primaryIg: IgId.Intelligentsia, secondaryIg: IgId.Landowners, secondaryShare: 0.20 },
  { id: ProfessionId.Academics, key: 'academics', name: 'Academics & Engineers', stratum: 'middle', baseWage: 3.1, literacyDrift: 0.96, primaryIg: IgId.Intelligentsia, secondaryIg: IgId.Industrialists, secondaryShare: 0.25 },
  { id: ProfessionId.Clergy, key: 'clergy', name: 'Clergy', stratum: 'middle', baseWage: 2.1, literacyDrift: 0.76, primaryIg: IgId.Traditionalists, secondaryIg: IgId.Landowners, secondaryShare: 0.15 },
  { id: ProfessionId.OfficersSoldiers, key: 'officers_soldiers', name: 'Military', stratum: 'middle', baseWage: 1.9, literacyDrift: 0.45, primaryIg: IgId.ArmedForces, secondaryIg: IgId.Landowners, secondaryShare: 0.10 },
  { id: ProfessionId.Artisans, key: 'artisans', name: 'Artisans', stratum: 'middle', baseWage: 1.8, literacyDrift: 0.48, primaryIg: IgId.PetiteBourgeoisie, secondaryIg: IgId.TradeUnions, secondaryShare: 0.20 },
  { id: ProfessionId.Clerks, key: 'clerks', name: 'Clerks', stratum: 'middle', baseWage: 1.6, literacyDrift: 0.78, primaryIg: IgId.PetiteBourgeoisie, secondaryIg: IgId.Intelligentsia, secondaryShare: 0.35 },
  { id: ProfessionId.Machinists, key: 'machinists', name: 'Machinists', stratum: 'lower', baseWage: 1.4, literacyDrift: 0.56, primaryIg: IgId.TradeUnions, secondaryIg: IgId.PetiteBourgeoisie, secondaryShare: 0.15 },
  { id: ProfessionId.Farmers, key: 'farmers', name: 'Farmers & Peasants', stratum: 'lower', baseWage: 0.9, literacyDrift: 0.20, primaryIg: IgId.RuralFolk, secondaryIg: IgId.Traditionalists, secondaryShare: 0.20 },
  { id: ProfessionId.Laborers, key: 'laborers', name: 'Laborers', stratum: 'lower', baseWage: 0.75, literacyDrift: 0.16, primaryIg: IgId.TradeUnions, secondaryIg: IgId.RuralFolk, secondaryShare: 0.30 },
] as const;

export const enum IdeologyId {
  Aristocratic = 0,
  Mercantile = 1,
  Industrialist = 2,
  Laborist = 3,
  Liberal = 4,
  Republican = 5,
  Traditionalist = 6,
  Militarist = 7,
  Agrarian = 8,
  Statist = 9,
  Reformist = 10,
  Reactionary = 11,
}

export interface IdeologyDef {
  readonly id: IdeologyId;
  readonly key: string;
  readonly name: string;
  /** Preferred law index per LawCategory (0..6), -1 if neutral. */
  readonly preferredLaws: readonly [number, number, number, number, number, number, number];
  /** Opposed law index per LawCategory (0..6), -1 if neutral. */
  readonly opposedLaws: readonly [number, number, number, number, number, number, number];
}

// Law category order: [Governance, Voting, EconomicSystem, TradePolicy, Taxation, Bureaucracy, LaborWelfare]
export const IDEOLOGIES: readonly IdeologyDef[] = [
  { id: IdeologyId.Aristocratic, key: 'aristocratic', name: 'Aristocratic', preferredLaws: [1, 1, 0, 1, 0, 0, 0], opposedLaws: [4, 4, 4, 3, 4, 3, 4] },
  { id: IdeologyId.Mercantile, key: 'mercantile', name: 'Mercantile', preferredLaws: [3, 2, 1, 2, 2, 2, 1], opposedLaws: [0, 0, 4, 0, 4, 0, 0] },
  { id: IdeologyId.Industrialist, key: 'industrialist', name: 'Industrialist', preferredLaws: [2, 2, 3, 3, 2, 3, 1], opposedLaws: [1, 0, 0, 0, 4, 0, 4] },
  { id: IdeologyId.Laborist, key: 'laborist', name: 'Laborist', preferredLaws: [4, 4, 4, 1, 4, 3, 4], opposedLaws: [0, 0, 3, -1, 0, 0, 0] },
  { id: IdeologyId.Liberal, key: 'liberal', name: 'Liberal', preferredLaws: [2, 3, 3, 3, 3, 3, 3], opposedLaws: [0, 0, 0, 0, 0, 0, 0] },
  { id: IdeologyId.Republican, key: 'republican', name: 'Republican', preferredLaws: [4, 4, 2, 2, 3, 3, 3], opposedLaws: [0, 0, 0, 0, 1, 0, 0] },
  { id: IdeologyId.Traditionalist, key: 'traditionalist', name: 'Traditionalist', preferredLaws: [0, 0, 0, 1, 1, 0, 2], opposedLaws: [4, 4, 3, 3, 4, 2, 1] },
  { id: IdeologyId.Militarist, key: 'militarist', name: 'Militarist', preferredLaws: [0, 0, 1, 1, 2, 3, 1], opposedLaws: [4, 4, 3, 3, -1, 2, 4] },
  { id: IdeologyId.Agrarian, key: 'agrarian', name: 'Agrarian', preferredLaws: [2, 3, 0, 1, 3, 2, 2], opposedLaws: [0, 1, 3, 3, 0, 1, 0] },
  { id: IdeologyId.Statist, key: 'statist', name: 'Statist', preferredLaws: [0, 0, 4, 1, 3, 3, 3], opposedLaws: [3, 2, 3, 3, 0, 1, 0] },
  { id: IdeologyId.Reformist, key: 'reformist', name: 'Reformist', preferredLaws: [2, 3, 2, 2, 4, 3, 4], opposedLaws: [0, 0, 0, 0, 0, 0, 0] },
  { id: IdeologyId.Reactionary, key: 'reactionary', name: 'Reactionary', preferredLaws: [0, 0, 0, 0, 0, 0, 0], opposedLaws: [4, 4, 4, 3, 4, 3, 4] },
] as const;

export interface InterestGroupTrait {
  readonly name: string;
  readonly effect: string;
}

export interface InterestGroupDef {
  readonly id: IgId;
  readonly key: string;
  readonly name: string;
  readonly color: string;
  readonly defaultIdeologies: readonly IdeologyId[];
  readonly description: string;
  readonly emblem: string;
  readonly traits: {
    readonly loyal: InterestGroupTrait;
    readonly angry: InterestGroupTrait;
  };
}

export const INTEREST_GROUPS: readonly InterestGroupDef[] = [
  {
    id: IgId.Landowners,
    key: 'landowners',
    name: 'Landowners',
    color: '#8d6e63',
    defaultIdeologies: [IdeologyId.Aristocratic, IdeologyId.Traditionalist],
    description: 'Hereditary nobles and great agrarian proprietors who draw clout from rural estates and titled offices.',
    emblem: 'crown',
    traits: {
      loyal: { name: 'Noble Patronage', effect: '+10% agrarian investment & steadier provincial control' },
      angry: { name: 'Tax Boycott', effect: '-12% estate tax yield & heightened rural friction' },
    },
  },
  {
    id: IgId.Industrialists,
    key: 'industrialists',
    name: 'Industrialists',
    color: '#c4902c',
    defaultIdeologies: [IdeologyId.Industrialist, IdeologyId.Mercantile],
    description: 'Factory proprietors, railway syndicates, and clearinghouse bankers driving private capital formation.',
    emblem: 'gear',
    traits: {
      loyal: { name: 'Engine of Progress', effect: '+15% private investment pool & cheaper sovereign credit' },
      angry: { name: 'Capital Flight', effect: '-15% private reinvestment & slower industrial throughput' },
    },
  },
  {
    id: IgId.TradeUnions,
    key: 'trade_unions',
    name: 'Trade Unions',
    color: '#9e4747',
    defaultIdeologies: [IdeologyId.Laborist, IdeologyId.Reformist],
    description: 'Organized machinists, miners, and urban laborers championing factory protections and social welfare.',
    emblem: 'anvil',
    traits: {
      loyal: { name: 'Solidarity Shifts', effect: '+10% manufacturing output & calm industrial districts' },
      angry: { name: 'General Strike', effect: '-15% factory occupancy & sharp urban radicalism' },
    },
  },
  {
    id: IgId.Intelligentsia,
    key: 'intelligentsia',
    name: 'Intelligentsia',
    color: '#4c7b99',
    defaultIdeologies: [IdeologyId.Liberal, IdeologyId.Reformist],
    description: 'Academics, engineers, jurists, and civil clerks pushing literacy, meritocracy, and constitutional charters.',
    emblem: 'quill',
    traits: {
      loyal: { name: 'Avant-Garde Inquiry', effect: '+12% monthly innovation & faster tech spread' },
      angry: { name: 'Pamphlet Agitation', effect: '-10% administrative efficiency & reform unrest' },
    },
  },
  {
    id: IgId.PetiteBourgeoisie,
    key: 'petite_bourgeoisie',
    name: 'Petite Bourgeoisie',
    color: '#6b7e5c',
    defaultIdeologies: [IdeologyId.Mercantile, IdeologyId.Agrarian],
    description: 'Urban shopkeepers, master artisans, and guild factors anchoring municipal commerce and civic credit.',
    emblem: 'scales',
    traits: {
      loyal: { name: 'Treasury Bonds', effect: '-0.8% sovereign interest APR & stronger local trade' },
      angry: { name: 'Guild Closure', effect: '-10% urban market depth & commercial tax drag' },
    },
  },
  {
    id: IgId.RuralFolk,
    key: 'rural_folk',
    name: 'Rural Folk',
    color: '#7d8a4b',
    defaultIdeologies: [IdeologyId.Agrarian, IdeologyId.Traditionalist],
    description: 'Smallholders, tenant farmers, and village communes focused on staple grain security and low poll taxes.',
    emblem: 'wheat',
    traits: {
      loyal: { name: 'Bountiful Harvest', effect: '+10% grain & fiber output across rural provinces' },
      angry: { name: 'Peasant Jacquerie', effect: '-10% provincial control & rising countryside unrest' },
    },
  },
  {
    id: IgId.ArmedForces,
    key: 'armed_forces',
    name: 'Armed Forces',
    color: '#5b6673',
    defaultIdeologies: [IdeologyId.Militarist, IdeologyId.Statist],
    description: 'Career officers, garrison regiments, and naval captains guarding borders, supply depots, and strategic prestige.',
    emblem: 'shield',
    traits: {
      loyal: { name: 'Disciplined Corps', effect: '+12% theater combat projection & steadier war support' },
      angry: { name: 'Barracks Discontent', effect: '-12% military supply readiness & legitimacy strain' },
    },
  },
  {
    id: IgId.Traditionalists,
    key: 'traditionalists',
    name: 'Traditionalists',
    color: '#7c647d',
    defaultIdeologies: [IdeologyId.Traditionalist, IdeologyId.Reactionary],
    description: 'Clergy, parish charities, and court traditionalists defending inherited authority and communal order.',
    emblem: 'pillar',
    traits: {
      loyal: { name: 'Civic Concord', effect: '+8% legitimacy & lower turmoil during reform debates' },
      angry: { name: 'Pulpit Condemnation', effect: '-8% legitimacy & heightened opposition to new laws' },
    },
  },
] as const;

export const enum LawCategoryId {
  Governance = 0,
  Voting = 1,
  EconomicSystem = 2,
  TradePolicy = 3,
  Taxation = 4,
  Bureaucracy = 5,
  LaborWelfare = 6,
}

export interface LawOptionDef {
  readonly index: number;
  readonly key: string;
  readonly name: string;
  readonly summary: string;
  /** Universal numeric modifiers applied symmetrically to all countries. */
  readonly legitimacyBonus: number;
  readonly authorityMod: number;
  readonly taxEfficiency: number;
  readonly tariffRate: number;
  readonly investmentPoolRate: number;
  readonly stateConstructionShare: number;
  readonly literacyMod: number;
  readonly welfareCost: number;
  readonly mobilityMod: number;
}

export interface LawCategoryDef {
  readonly id: LawCategoryId;
  readonly key: string;
  readonly name: string;
  readonly options: readonly LawOptionDef[];
}

export const LAW_CATEGORIES: readonly LawCategoryDef[] = [
  {
    id: LawCategoryId.Governance,
    key: 'governance',
    name: 'Governance',
    options: [
      { index: 0, key: 'absolutism', name: 'Absolutist Monarchy', summary: 'Central crown authority; rapid decree speed, high backlash.', legitimacyBonus: 0.08, authorityMod: 30, taxEfficiency: 0.05, tariffRate: 0, investmentPoolRate: 0, stateConstructionShare: 0.15, literacyMod: -0.02, welfareCost: 0, mobilityMod: -0.05 },
      { index: 1, key: 'feudal_monarchy', name: 'Estate Monarchy', summary: 'Estates share crown power; stable nobles, weaker fiscal reach.', legitimacyBonus: 0.05, authorityMod: 10, taxEfficiency: -0.08, tariffRate: 0, investmentPoolRate: 0, stateConstructionShare: 0, literacyMod: -0.03, welfareCost: 0, mobilityMod: -0.10 },
      { index: 2, key: 'constitutional_monarchy', name: 'Constitutional Monarchy', summary: 'Crown balanced by charter parliament; steady legitimacy.', legitimacyBonus: 0.10, authorityMod: 0, taxEfficiency: 0.06, tariffRate: 0, investmentPoolRate: 0.03, stateConstructionShare: 0, literacyMod: 0.03, welfareCost: 0, mobilityMod: 0.04 },
      { index: 3, key: 'merchant_oligarchy', name: 'Merchant Oligarchy', summary: 'Civic patricians & charters; strong credit and trade.', legitimacyBonus: 0.08, authorityMod: 5, taxEfficiency: 0.08, tariffRate: -0.04, investmentPoolRate: 0.08, stateConstructionShare: 0, literacyMod: 0.05, welfareCost: 0, mobilityMod: 0.08 },
      { index: 4, key: 'parliamentary_republic', name: 'Parliamentary Republic', summary: 'Broad coalition rule; high innovation and social mobility.', legitimacyBonus: 0.06, authorityMod: -15, taxEfficiency: 0.10, tariffRate: 0, investmentPoolRate: 0.04, stateConstructionShare: 0, literacyMod: 0.08, welfareCost: 0.02, mobilityMod: 0.14 },
    ],
  },
  {
    id: LawCategoryId.Voting,
    key: 'voting',
    name: 'Voting',
    options: [
      { index: 0, key: 'autocracy', name: 'No Voting', summary: 'All power rests with the sovereign cabinet.', legitimacyBonus: 0.04, authorityMod: 25, taxEfficiency: 0, tariffRate: 0, investmentPoolRate: 0, stateConstructionShare: 0, literacyMod: 0, welfareCost: 0, mobilityMod: -0.06 },
      { index: 1, key: 'landed_voting', name: 'Landed Franchise', summary: 'Titled estates elect representatives.', legitimacyBonus: 0.05, authorityMod: 10, taxEfficiency: 0.02, tariffRate: 0, investmentPoolRate: 0.02, stateConstructionShare: 0, literacyMod: 0.01, welfareCost: 0, mobilityMod: 0 },
      { index: 2, key: 'census_suffrage', name: 'Wealth Suffrage', summary: 'Merchants & capitalists dominate the chamber.', legitimacyBonus: 0.06, authorityMod: 0, taxEfficiency: 0.05, tariffRate: 0, investmentPoolRate: 0.06, stateConstructionShare: 0, literacyMod: 0.04, welfareCost: 0, mobilityMod: 0.05 },
      { index: 3, key: 'universal_male', name: 'Universal Male Suffrage', summary: 'Mass political mobilization and higher literacy pressure.', legitimacyBonus: 0.08, authorityMod: -10, taxEfficiency: 0.06, tariffRate: 0, investmentPoolRate: 0.02, stateConstructionShare: 0, literacyMod: 0.06, welfareCost: 0.02, mobilityMod: 0.08 },
      { index: 4, key: 'universal_suffrage', name: 'Universal Suffrage', summary: 'Widest legitimacy base; lowest unrest from exclusion.', legitimacyBonus: 0.12, authorityMod: -15, taxEfficiency: 0.08, tariffRate: 0, investmentPoolRate: 0.01, stateConstructionShare: 0, literacyMod: 0.09, welfareCost: 0.03, mobilityMod: 0.12 },
    ],
  },
  {
    id: LawCategoryId.EconomicSystem,
    key: 'economic_system',
    name: 'Economic System',
    options: [
      { index: 0, key: 'traditionalism', name: 'Traditionalism & Guilds', summary: 'Rigid local guilds; low private reinvestment.', legitimacyBonus: 0.02, authorityMod: 5, taxEfficiency: -0.10, tariffRate: 0.05, investmentPoolRate: 0.08, stateConstructionShare: 0.15, literacyMod: -0.02, welfareCost: 0, mobilityMod: -0.15 },
      { index: 1, key: 'mercantilism', name: 'Mercantilism', summary: 'Chartered monopolies & treasury bullion focus.', legitimacyBonus: 0.03, authorityMod: 10, taxEfficiency: 0.02, tariffRate: 0.10, investmentPoolRate: 0.18, stateConstructionShare: 0.25, literacyMod: 0, welfareCost: 0, mobilityMod: 0 },
      { index: 2, key: 'interventionism', name: 'Interventionism', summary: 'Mixed state subsidies and private capital.', legitimacyBonus: 0.04, authorityMod: 0, taxEfficiency: 0.06, tariffRate: 0.05, investmentPoolRate: 0.25, stateConstructionShare: 0.35, literacyMod: 0.02, welfareCost: 0.01, mobilityMod: 0.06 },
      { index: 3, key: 'laissez_faire', name: 'Laissez-Faire', summary: 'Peak private investment & fastest market clearing.', legitimacyBonus: 0.02, authorityMod: -10, taxEfficiency: 0.08, tariffRate: -0.05, investmentPoolRate: 0.38, stateConstructionShare: 0.05, literacyMod: 0.03, welfareCost: 0, mobilityMod: 0.14 },
      { index: 4, key: 'state_directed', name: 'State-Directed Economy', summary: 'Direct state industrialization & heavy fiscal control.', legitimacyBonus: 0.02, authorityMod: 20, taxEfficiency: 0.12, tariffRate: 0.08, investmentPoolRate: 0.12, stateConstructionShare: 0.75, literacyMod: 0.02, welfareCost: 0.04, mobilityMod: 0.04 },
    ],
  },
  {
    id: LawCategoryId.TradePolicy,
    key: 'trade_policy',
    name: 'Trade Policy',
    options: [
      { index: 0, key: 'isolationism', name: 'Isolationism', summary: 'Minimal foreign trade; insulates domestic producers.', legitimacyBonus: 0.02, authorityMod: 10, taxEfficiency: 0, tariffRate: 0.45, investmentPoolRate: -0.05, stateConstructionShare: 0, literacyMod: -0.04, welfareCost: 0, mobilityMod: -0.08 },
      { index: 1, key: 'protectionism', name: 'Protectionism', summary: 'High tariffs shelter infant industry and fill treasury.', legitimacyBonus: 0.02, authorityMod: 5, taxEfficiency: 0, tariffRate: 0.22, investmentPoolRate: 0, stateConstructionShare: 0, literacyMod: 0, welfareCost: 0, mobilityMod: 0 },
      { index: 2, key: 'balanced_tariffs', name: 'Balanced Tariffs', summary: 'Moderate customs duties with open maritime lanes.', legitimacyBonus: 0.03, authorityMod: 0, taxEfficiency: 0, tariffRate: 0.10, investmentPoolRate: 0.02, stateConstructionShare: 0, literacyMod: 0.01, welfareCost: 0, mobilityMod: 0.02 },
      { index: 3, key: 'free_trade', name: 'Free Trade', summary: 'Zero barriers; maximum route throughput & lower prices.', legitimacyBonus: 0.02, authorityMod: -5, taxEfficiency: 0.02, tariffRate: 0.0, investmentPoolRate: 0.06, stateConstructionShare: 0, literacyMod: 0.03, welfareCost: 0, mobilityMod: 0.06 },
    ],
  },
  {
    id: LawCategoryId.Taxation,
    key: 'taxation',
    name: 'Taxation',
    options: [
      { index: 0, key: 'consumption_poll', name: 'Consumption & Poll Tax', summary: 'Regressive excises; light on elites, heavy on poor.', legitimacyBonus: 0, authorityMod: 5, taxEfficiency: -0.05, tariffRate: 0, investmentPoolRate: 0.05, stateConstructionShare: 0, literacyMod: -0.01, welfareCost: 0, mobilityMod: -0.02 },
      { index: 1, key: 'land_tribute', name: 'Land & Tribute Tax', summary: 'Tied to agrarian estates; erodes in industrial eras.', legitimacyBonus: 0.01, authorityMod: 0, taxEfficiency: 0.0, tariffRate: 0, investmentPoolRate: 0.02, stateConstructionShare: 0, literacyMod: 0, welfareCost: 0, mobilityMod: -0.03 },
      { index: 2, key: 'per_capita', name: 'Per-Capita Tax', summary: 'Uniform civic assessment across all households.', legitimacyBonus: 0.02, authorityMod: 0, taxEfficiency: 0.06, tariffRate: 0, investmentPoolRate: 0.02, stateConstructionShare: 0, literacyMod: 0.01, welfareCost: 0, mobilityMod: 0.02 },
      { index: 3, key: 'proportional', name: 'Proportional Tax', summary: 'Steady income tax scaling with real GDP growth.', legitimacyBonus: 0.04, authorityMod: -5, taxEfficiency: 0.14, tariffRate: 0, investmentPoolRate: 0, stateConstructionShare: 0, literacyMod: 0.02, welfareCost: 0, mobilityMod: 0.04 },
      { index: 4, key: 'progressive', name: 'Progressive Tax', summary: 'High revenue yield & lower unrest, cooler private reinvestment.', legitimacyBonus: 0.06, authorityMod: -10, taxEfficiency: 0.22, tariffRate: 0, investmentPoolRate: -0.06, stateConstructionShare: 0, literacyMod: 0.04, welfareCost: 0.02, mobilityMod: 0.08 },
    ],
  },
  {
    id: LawCategoryId.Bureaucracy,
    key: 'bureaucracy',
    name: 'Bureaucracy',
    options: [
      { index: 0, key: 'hereditary', name: 'Hereditary Nobility', summary: 'Low cash upkeep, high corruption and weak tax yield.', legitimacyBonus: 0.02, authorityMod: 5, taxEfficiency: -0.14, tariffRate: 0, investmentPoolRate: 0, stateConstructionShare: 0, literacyMod: -0.03, welfareCost: 0, mobilityMod: -0.10 },
      { index: 1, key: 'venal_offices', name: 'Venal Offices', summary: 'Offices sold for cash; corrupt but flexible patronage.', legitimacyBonus: 0, authorityMod: 0, taxEfficiency: -0.06, tariffRate: 0, investmentPoolRate: 0.04, stateConstructionShare: 0, literacyMod: -0.01, welfareCost: 0, mobilityMod: -0.02 },
      { index: 2, key: 'elected_councils', name: 'Elected Councils', summary: 'Local accountability; strong urban commerce.', legitimacyBonus: 0.05, authorityMod: -8, taxEfficiency: 0.04, tariffRate: 0, investmentPoolRate: 0.03, stateConstructionShare: 0, literacyMod: 0.04, welfareCost: 0.01, mobilityMod: 0.06 },
      { index: 3, key: 'meritocratic', name: 'Meritocratic Civil Service', summary: 'Exam-based officials; peak state efficiency.', legitimacyBonus: 0.06, authorityMod: 5, taxEfficiency: 0.16, tariffRate: 0, investmentPoolRate: 0.02, stateConstructionShare: 0, literacyMod: 0.06, welfareCost: 0.01, mobilityMod: 0.10 },
    ],
  },
  {
    id: LawCategoryId.LaborWelfare,
    key: 'labor_welfare',
    name: 'Labor & Welfare',
    options: [
      { index: 0, key: 'serfdom', name: 'Serfdom & Bondage', summary: 'Cheap forced labor; cripples mobility and industrialization.', legitimacyBonus: -0.04, authorityMod: 10, taxEfficiency: -0.06, tariffRate: 0, investmentPoolRate: 0.02, stateConstructionShare: 0, literacyMod: -0.08, welfareCost: 0, mobilityMod: -0.35 },
      { index: 1, key: 'no_protections', name: 'No Protections', summary: 'Low wages boost profits at the cost of rising unrest.', legitimacyBonus: 0, authorityMod: 0, taxEfficiency: 0, tariffRate: 0, investmentPoolRate: 0.05, stateConstructionShare: 0, literacyMod: 0, welfareCost: 0, mobilityMod: 0.02 },
      { index: 2, key: 'poor_laws', name: 'Poor Laws & Guild Charity', summary: 'Modest parish relief cushions famine shocks.', legitimacyBonus: 0.03, authorityMod: 0, taxEfficiency: 0, tariffRate: 0, investmentPoolRate: 0, stateConstructionShare: 0, literacyMod: 0.02, welfareCost: 0.03, mobilityMod: 0.02 },
      { index: 3, key: 'regulatory', name: 'Factory Protections', summary: 'Safer conditions, rising literacy, calmer workers.', legitimacyBonus: 0.05, authorityMod: -5, taxEfficiency: 0.02, tariffRate: 0, investmentPoolRate: -0.02, stateConstructionShare: 0, literacyMod: 0.05, welfareCost: 0.05, mobilityMod: 0.06 },
      { index: 4, key: 'public_welfare', name: 'Public Welfare & Pensions', summary: 'Strongest social stability and human capital.', legitimacyBonus: 0.08, authorityMod: -10, taxEfficiency: 0.04, tariffRate: 0, investmentPoolRate: -0.05, stateConstructionShare: 0, literacyMod: 0.08, welfareCost: 0.09, mobilityMod: 0.10 },
    ],
  },
] as const;

export type InstitutionStance = 'inactive' | 'free' | 'civic' | 'structured' | 'stern' | 'totalitarian';

export interface InstitutionEffect {
  readonly label: string;
  readonly positive?: boolean;
  readonly warning?: boolean;
}

export interface InstitutionTierDef {
  readonly level: number;
  readonly name: string;
  readonly stance: InstitutionStance;
  readonly bureaucracyCost: number;
  readonly summary: string;
  readonly effects: readonly InstitutionEffect[];
}

export interface InstitutionDef {
  readonly id: number;
  readonly key: string;
  readonly name: string;
  readonly shortDesc: string;
  readonly tiers: readonly InstitutionTierDef[]; // Levels 0..5
}

export const INSTITUTIONS: readonly InstitutionDef[] = [
  {
    id: 0,
    key: 'education',
    name: 'Education',
    shortDesc: 'Public schooling, literacy & technical qualifications',
    tiers: [
      {
        level: 0,
        name: 'Private Tutors Only',
        stance: 'inactive',
        bureaucracyCost: 0,
        summary: 'No state schooling; literacy spreads slowly through noble tutors and guilds.',
        effects: [{ label: '0 Bureaucracy upkeep' }],
      },
      {
        level: 1,
        name: 'Parish Primers',
        stance: 'free',
        bureaucracyCost: 5,
        summary: 'Basic reading and arithmetic taught in local village halls and parishes.',
        effects: [{ label: '+4% Literacy Growth', positive: true }, { label: '+3% Qualifications', positive: true }],
      },
      {
        level: 2,
        name: 'Guild Academies',
        stance: 'civic',
        bureaucracyCost: 10,
        summary: 'Chartered craft and bookkeeping schools training urban clerks and artisans.',
        effects: [{ label: '+9% Literacy Growth', positive: true }, { label: '+8% Qualifications', positive: true }],
      },
      {
        level: 3,
        name: 'Public Primary Schools',
        stance: 'structured',
        bureaucracyCost: 16,
        summary: 'Universal primary education lifting rural and industrial workforces alike.',
        effects: [{ label: '+15% Literacy Growth', positive: true }, { label: '+14% Qualifications', positive: true }],
      },
      {
        level: 4,
        name: 'National Universities',
        stance: 'structured',
        bureaucracyCost: 24,
        summary: 'State-endowed colleges and laboratories accelerating engineering and science.',
        effects: [
          { label: '+22% Literacy Growth', positive: true },
          { label: '+16% Innovation', positive: true },
          { label: '+20% Qualifications', positive: true },
        ],
      },
      {
        level: 5,
        name: 'Polytechnic Research Network',
        stance: 'civic',
        bureaucracyCost: 34,
        summary: 'Nationwide technical institutes powering rapid industrial discovery and mobility.',
        effects: [
          { label: '+30% Literacy Growth', positive: true },
          { label: '+26% Innovation', positive: true },
          { label: '+25% Social Mobility', positive: true },
        ],
      },
    ],
  },
  {
    id: 1,
    key: 'healthcare',
    name: 'Healthcare',
    shortDesc: 'Public sanitation, longevity & Standard of Living floor',
    tiers: [
      {
        level: 0,
        name: 'Unfunded Medicine',
        stance: 'inactive',
        bureaucracyCost: 0,
        summary: 'Citizens rely solely on family care and local apothecaries.',
        effects: [{ label: '0 Bureaucracy upkeep' }],
      },
      {
        level: 1,
        name: 'Charity Almshouses',
        stance: 'free',
        bureaucracyCost: 5,
        summary: 'Modest municipal hospices sheltering the sick and indigent.',
        effects: [{ label: '+0.4 SoL Floor', positive: true }, { label: '-6% Mortality', positive: true }],
      },
      {
        level: 2,
        name: 'Municipal Infirmaries',
        stance: 'civic',
        bureaucracyCost: 10,
        summary: 'Town surgeons and quarantine boards curbing urban epidemics.',
        effects: [{ label: '+0.8 SoL Floor', positive: true }, { label: '-14% Mortality', positive: true }],
      },
      {
        level: 3,
        name: 'Public Sanitation Corps',
        stance: 'structured',
        bureaucracyCost: 16,
        summary: 'Clean waterworks, sewers, and vaccination drives across every city.',
        effects: [
          { label: '+1.3 SoL Floor', positive: true },
          { label: '-22% Mortality', positive: true },
          { label: '+8% Pop Growth', positive: true },
        ],
      },
      {
        level: 4,
        name: 'National Public Hospitals',
        stance: 'structured',
        bureaucracyCost: 24,
        summary: 'Trained medical corps staffing modern clinics in every province.',
        effects: [
          { label: '+1.9 SoL Floor', positive: true },
          { label: '-32% Mortality', positive: true },
          { label: '+14% Pop Growth', positive: true },
        ],
      },
      {
        level: 5,
        name: 'Universal Medicine',
        stance: 'civic',
        bureaucracyCost: 34,
        summary: 'Comprehensive public healthcare guaranteeing peak life expectancy and vitality.',
        effects: [
          { label: '+2.5 SoL Floor', positive: true },
          { label: '-42% Mortality', positive: true },
          { label: '+20% Pop Growth', positive: true },
        ],
      },
    ],
  },
  {
    id: 2,
    key: 'policing',
    name: 'Law Enforcement',
    shortDesc: 'From impartial civic watch to panopticon surveillance',
    tiers: [
      {
        level: 0,
        name: 'Local Watchmen Only',
        stance: 'inactive',
        bureaucracyCost: 0,
        summary: 'No national police force; order rests on unpaid town watchmen.',
        effects: [{ label: '0 Bureaucracy upkeep' }],
      },
      {
        level: 1,
        name: 'Free Civic Watch',
        stance: 'free',
        bureaucracyCost: 5,
        summary: 'Impartial neighborhood constables accountable to local juries and open courts.',
        effects: [
          { label: '-6% Turmoil', positive: true },
          { label: '+4% Civic Liberty', positive: true },
        ],
      },
      {
        level: 2,
        name: 'Impartial Magistracy',
        stance: 'civic',
        bureaucracyCost: 10,
        summary: 'Fair rule of law, transparent tribunals, and predictable commercial justice.',
        effects: [
          { label: '-12% Turmoil', positive: true },
          { label: '+6% Legitimacy', positive: true },
        ],
      },
      {
        level: 3,
        name: 'Metropolitan Gendarmerie',
        stance: 'structured',
        bureaucracyCost: 16,
        summary: 'Centralized uniformed constabulary patrolling highways, ports, and factory wards.',
        effects: [
          { label: '-20% Turmoil', positive: true },
          { label: '-6% Radicalism', positive: true },
        ],
      },
      {
        level: 4,
        name: 'Oppressive Secret Police',
        stance: 'stern',
        bureaucracyCost: 24,
        summary: 'Informant networks, censored press, and arbitrary detention crush organized dissent.',
        effects: [
          { label: '-34% Turmoil', positive: true },
          { label: '+10% Authority', positive: true },
          { label: '-12% Political Freedom', warning: true },
        ],
      },
      {
        level: 5,
        name: 'Totalitarian Surveillance ("1984")',
        stance: 'totalitarian',
        bureaucracyCost: 34,
        summary: 'Omnipresent thought-police and panopticon dossier state policing every household.',
        effects: [
          { label: '-50% Turmoil', positive: true },
          { label: '+20% State Control', positive: true },
          { label: '-22% Innovation & Liberty', warning: true },
        ],
      },
    ],
  },
  {
    id: 3,
    key: 'welfare',
    name: 'Social Welfare',
    shortDesc: 'Poverty relief, worker pensions & famine insurance',
    tiers: [
      {
        level: 0,
        name: 'No State Relief',
        stance: 'inactive',
        bureaucracyCost: 0,
        summary: 'Unemployed or impoverished pops depend strictly on family savings.',
        effects: [{ label: '0 Bureaucracy upkeep' }],
      },
      {
        level: 1,
        name: 'Parish Relief',
        stance: 'free',
        bureaucracyCost: 5,
        summary: 'Local bread stipends cushion the poorest rural households during lean winters.',
        effects: [{ label: '-8% Poverty Unrest', positive: true }, { label: '+0.3 Lower SoL', positive: true }],
      },
      {
        level: 2,
        name: 'Friendly Societies',
        stance: 'civic',
        bureaucracyCost: 10,
        summary: 'State-backed mutual aid funds protecting guild workers against injury.',
        effects: [{ label: '-14% Poverty Unrest', positive: true }, { label: '+0.6 Lower SoL', positive: true }],
      },
      {
        level: 3,
        name: 'Worker Pensions',
        stance: 'structured',
        bureaucracyCost: 16,
        summary: 'Old-age and workplace compensation stabilizing industrial cities.',
        effects: [
          { label: '-22% Poverty Unrest', positive: true },
          { label: '+1.0 Lower SoL', positive: true },
        ],
      },
      {
        level: 4,
        name: 'Social Insurance',
        stance: 'structured',
        bureaucracyCost: 24,
        summary: 'Comprehensive unemployment and family benefits sustaining domestic consumption.',
        effects: [
          { label: '-30% Poverty Unrest', positive: true },
          { label: '+1.5 Lower SoL', positive: true },
          { label: '+5% Consumer Demand', positive: true },
        ],
      },
      {
        level: 5,
        name: 'Universal Welfare State',
        stance: 'civic',
        bureaucracyCost: 34,
        summary: 'Cradle-to-grave social security eliminating destitution across every province.',
        effects: [
          { label: '-40% Poverty Unrest', positive: true },
          { label: '+2.2 Lower SoL', positive: true },
          { label: '+10% Consumer Demand', positive: true },
        ],
      },
    ],
  },
  {
    id: 4,
    key: 'home_affairs',
    name: 'Home Affairs',
    shortDesc: 'From local self-rule to occupational assimilation',
    tiers: [
      {
        level: 0,
        name: 'Autonomous Estates',
        stance: 'inactive',
        bureaucracyCost: 0,
        summary: 'Provinces govern their own customs with minimal interference from the capital.',
        effects: [{ label: '0 Bureaucracy upkeep' }],
      },
      {
        level: 1,
        name: 'Local Self-Rule',
        stance: 'free',
        bureaucracyCost: 5,
        summary: 'Chartered municipal assemblies preserve regional harmony and voluntary tax loyalty.',
        effects: [
          { label: '+5% Regional Harmony', positive: true },
          { label: '+4% Tax Compliance', positive: true },
        ],
      },
      {
        level: 2,
        name: 'Provincial Governors',
        stance: 'civic',
        bureaucracyCost: 10,
        summary: 'Appointed royal or parliamentary intendants standardize courts and road levies.',
        effects: [
          { label: '+8% State Control', positive: true },
          { label: '-6% Tax Waste', positive: true },
        ],
      },
      {
        level: 3,
        name: 'Pacification Garrisons',
        stance: 'structured',
        bureaucracyCost: 16,
        summary: 'Permanent frontier regiments deter separatism and safeguard supply corridors.',
        effects: [
          { label: '+14% State Control', positive: true },
          { label: '-15% Separatism', positive: true },
        ],
      },
      {
        level: 4,
        name: 'Occupational Directorate',
        stance: 'stern',
        bureaucracyCost: 24,
        summary: 'Martial-law governors rule restive provinces by decree, requisition, and curfew.',
        effects: [
          { label: '+22% State Control', positive: true },
          { label: '-28% Separatism', positive: true },
          { label: '-14% Local Prosperity', warning: true },
        ],
      },
      {
        level: 5,
        name: 'Total Assimilation Regime',
        stance: 'totalitarian',
        bureaucracyCost: 34,
        summary: 'Centralized cultural and administrative erasure enforces absolute uniformity.',
        effects: [
          { label: '+32% State Control', positive: true },
          { label: '-45% Separatism', positive: true },
          { label: '-20% Civic Trust & Mobility', warning: true },
        ],
      },
    ],
  },
] as const;

export const TECH_ERAS = [
  { level: 0, name: 'Chartered Proto-Industry', yearHint: 1667, cost: 0 },
  { level: 1, name: 'Agrarian & Turnpike Era', yearHint: 1720, cost: 900 },
  { level: 2, name: 'First Industrial Revolution', yearHint: 1775, cost: 2100 },
  { level: 3, name: 'Steam & Trunk Railways', yearHint: 1830, cost: 3700 },
  { level: 4, name: 'Second Industrial Revolution', yearHint: 1875, cost: 5800 },
  { level: 5, name: 'Electricity & Steel Era', yearHint: 1900, cost: 8600 },
  { level: 6, name: 'Mass Production Era', yearHint: 1922, cost: 12200 },
] as const;
