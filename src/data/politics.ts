export const PROFESSION_COUNT = 12 as const;
export const IG_COUNT = 8 as const;
export const LAW_CATEGORY_COUNT = 7 as const;
export const IDEOLOGY_COUNT = 12 as const;
export const PERSONAL_IDEOLOGY_COUNT = 12 as const;
export const ENVOY_TASK_COUNT = 7 as const;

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
  /** Preferred law index per LawCategory (0..15), -1 if neutral. */
  readonly preferredLaws: readonly number[];
  /** Opposed law index per LawCategory (0..15), -1 if neutral. */
  readonly opposedLaws: readonly number[];
}

// Law category order (1:1 with Rust `catalog.rs` `IDEOLOGIES`):
// [0 Gov, 1 Vote, 2 Econ, 3 Trade, 4 Tax, 5 Bur, 6 Labor, 7 Land, 8 Church, 9 Army, 10 Press, 11 Serf, 12 Edu, 13 Col, 14 Relief, 15 Bank]
export const IDEOLOGIES: readonly IdeologyDef[] = [
  { id: IdeologyId.Aristocratic, key: 'aristocratic', name: 'Aristocratic', preferredLaws: [1, 1, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1, 0, 0], opposedLaws: [4, 4, 4, 3, 4, 3, 4, 3, 3, 3, 3, 3, 3, 0, 3, 3] },
  { id: IdeologyId.Mercantile, key: 'mercantile', name: 'Mercantile', preferredLaws: [3, 2, 1, 2, 2, 2, 1, 1, 2, 1, 2, 2, 2, 2, 1, 2], opposedLaws: [0, 0, 4, 0, 4, 0, 4, 3, 0, 3, 0, 0, 0, 0, 3, 0] },
  { id: IdeologyId.Industrialist, key: 'industrialist', name: 'Industrialist', preferredLaws: [2, 2, 3, 3, 2, 3, 0, 1, 2, 1, 2, 3, 2, 2, 1, 3], opposedLaws: [1, 0, 0, 0, 4, 0, 4, 0, 0, 0, 0, 0, 0, 0, 3, 0] },
  { id: IdeologyId.Laborist, key: 'laborist', name: 'Laborist', preferredLaws: [4, 4, 4, 1, 4, 3, 4, 3, 3, 2, 3, 3, 3, 0, 3, 3], opposedLaws: [0, 0, 3, -1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 3, 0, 0] },
  { id: IdeologyId.Liberal, key: 'liberal', name: 'Liberal', preferredLaws: [2, 3, 3, 3, 3, 3, 2, 2, 3, 2, 3, 3, 3, 1, 2, 2], opposedLaws: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 3, 0, 0] },
  { id: IdeologyId.Republican, key: 'republican', name: 'Republican', preferredLaws: [4, 4, 2, 2, 3, 3, 3, 3, 3, 2, 3, 3, 3, 1, 2, 3], opposedLaws: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 3, 0, 0] },
  { id: IdeologyId.Traditionalist, key: 'traditionalist', name: 'Traditionalist', preferredLaws: [0, 0, 0, 1, 1, 0, 1, 0, 0, 0, 0, 0, 1, 1, 1, 0], opposedLaws: [4, 4, 3, 3, 4, 3, 4, 3, 3, 3, 3, 3, 3, 0, 3, 3] },
  { id: IdeologyId.Militarist, key: 'militarist', name: 'Militarist', preferredLaws: [0, 0, 1, 1, 2, 3, 1, 0, 1, 3, 1, 1, 2, 3, 2, 1], opposedLaws: [4, 4, 3, 3, -1, 0, 4, 3, 3, 0, 3, 0, 0, 0, 0, 0] },
  { id: IdeologyId.Agrarian, key: 'agrarian', name: 'Agrarian', preferredLaws: [2, 3, 0, 1, 3, 2, 2, 3, 1, 2, 2, 2, 2, 0, 2, 1], opposedLaws: [0, 1, 3, 3, 0, 1, 0, 0, 3, 3, 0, 0, 0, 3, 0, 2] },
  { id: IdeologyId.Statist, key: 'statist', name: 'Statist', preferredLaws: [0, 0, 4, 1, 3, 3, 3, 2, 2, 3, 1, 2, 3, 2, 3, 3], opposedLaws: [3, 2, 3, 3, 0, 1, 0, 0, 0, 0, 3, 0, 0, 0, 0, 0] },
  { id: IdeologyId.Reformist, key: 'reformist', name: 'Reformist', preferredLaws: [2, 3, 2, 2, 4, 3, 4, 3, 2, 2, 3, 3, 3, 1, 3, 3], opposedLaws: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 3, 0, 0] },
  { id: IdeologyId.Reactionary, key: 'reactionary', name: 'Reactionary', preferredLaws: [0, 0, 7, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], opposedLaws: [4, 4, 3, 3, 4, 3, 4, 3, 3, 3, 3, 3, 3, 3, 3, 3] },
] as const;

/**
 * Leader Personal Ideologies (0..11) — exact 1:1 lockstep with `crates/sim-core`.
 * Shapes the leader's own law stance inside their Interest Group or Political Party
 * (e.g. a Technocrat leading Intelligentsia opposes Democracy while pushing Science & Schools).
 */
export const enum PersonalIdeologyId {
  Technocrat = 0,
  Reformer = 1,
  Absolutist = 2,
  Radical = 3,
  MarketLiberal = 4,
  Protectionist = 5,
  Traditionalist = 6,
  Jingoist = 7,
  Pacifist = 8,
  Socialist = 9,
  Theocrat = 10,
  AgrarianPopulist = 11,
}

export interface PersonalIdeologyDef {
  readonly id: PersonalIdeologyId;
  readonly key: string;
  readonly name: string;
  readonly icon: string;
  readonly color: string;
  /** Plain-English 1-line summary (<= 9 words). */
  readonly shortSummary: string;
  /** Concrete laws this leader pushes their IG/party to back. */
  readonly supports: readonly string[];
  /** Concrete laws this leader pushes their IG/party to block. */
  readonly opposes: readonly string[];
  /** Scannable gameplay effect chips. */
  readonly effects: readonly string[];
}

export const PERSONAL_IDEOLOGIES: readonly PersonalIdeologyDef[] = [
  {
    id: PersonalIdeologyId.Technocrat,
    key: 'technocrat',
    name: 'Technocrat',
    icon: '⚙',
    color: '#1d4ed8',
    shortSummary: 'Rule by experts; opposes democracy, backs science.',
    supports: ['Meritocratic Civil Service', 'Public Universal Schools', 'State-Directed Economy'],
    opposes: ['Universal Suffrage', 'Parliamentary Republic', 'No Voting'],
    effects: ['+Research & Schools support', 'Blocks Mass Voting', 'Prefers Meritocracy'],
  },
  {
    id: PersonalIdeologyId.Reformer,
    key: 'reformer',
    name: 'Reformer',
    icon: '✦',
    color: '#0f766e',
    shortSummary: 'Pushes voting, free press, and worker rights.',
    supports: ['Universal Male Suffrage', 'Protected Free Speech', 'Factory Regulations'],
    opposes: ['Bonded Serfdom', 'Royal Censorship', 'No Voting'],
    effects: ['Backs Voting & Press', 'Fights Serfdom', 'Eases Reform Unrest'],
  },
  {
    id: PersonalIdeologyId.Absolutist,
    key: 'absolutist',
    name: 'Absolutist',
    icon: '♛',
    color: '#7e22ce',
    shortSummary: 'Unchecked crown rule; blocks parliaments and elections.',
    supports: ['Absolutist Monarchy', 'No Voting', 'Royal Censorship'],
    opposes: ['Parliamentary Republic', 'Universal Suffrage', 'Protected Free Speech'],
    effects: ['Backs Crown Rule', 'Blocks Elections', 'Tightens Censorship'],
  },
  {
    id: PersonalIdeologyId.Radical,
    key: 'radical',
    name: 'Radical',
    icon: '⚑',
    color: '#b91c1c',
    shortSummary: 'Demands a republic, universal voting, and free speech.',
    supports: ['Parliamentary Republic', 'Universal Suffrage', 'Protected Free Speech'],
    opposes: ['Absolutist Monarchy', 'State Religion', 'Bonded Serfdom'],
    effects: ['Pushes Republic', 'Backs Universal Voting', 'Opposes Monarchy & Church'],
  },
  {
    id: PersonalIdeologyId.MarketLiberal,
    key: 'market_liberal',
    name: 'Market Liberal',
    icon: '⚖',
    color: '#92400e',
    shortSummary: 'Open markets, zero tariffs, and private business.',
    supports: ['Free Trade', 'Laissez-Faire', 'Free Peasantry'],
    opposes: ['Mercantilism', 'State-Directed Economy', 'Isolationism'],
    effects: ['Backs Free Trade', 'Boosts Private Capital', 'Opposes Tariffs'],
  },
  {
    id: PersonalIdeologyId.Protectionist,
    key: 'protectionist',
    name: 'Protectionist',
    icon: '⛨',
    color: '#9a4a00',
    shortSummary: 'Uses tariffs and subsidies to shield domestic industry.',
    supports: ['Protectionism', 'Mercantilism', 'Interventionism'],
    opposes: ['Free Trade', 'Laissez-Faire'],
    effects: ['Backs High Tariffs', 'Shields Local Factories', 'Opposes Free Trade'],
  },
  {
    id: PersonalIdeologyId.Traditionalist,
    key: 'traditionalist',
    name: 'Traditionalist',
    icon: '❖',
    color: '#5b21b6',
    shortSummary: 'Defends noble offices, church schools, and old order.',
    supports: ['State Religion', 'Hereditary Offices', 'Traditionalism & Guilds'],
    opposes: ['Total Separation', 'Comprehensive Welfare', 'Parliamentary Republic'],
    effects: ['Defends Nobles & Clergy', 'Blocks Secularism', 'Slows Rapid Change'],
  },
  {
    id: PersonalIdeologyId.Jingoist,
    key: 'jingoist',
    name: 'Jingoist',
    icon: '⚔',
    color: '#991b1b',
    shortSummary: 'Backs large armies, conscription, and overseas expansion.',
    supports: ['Professional Standing Army', 'Mass Conscription', 'Imperial Expansion'],
    opposes: ['National Militia', 'Continental Focus'],
    effects: ['Backs Standing Armies', 'Pushes Expansion', 'Opposes Demobilization'],
  },
  {
    id: PersonalIdeologyId.Pacifist,
    key: 'pacifist',
    name: 'Pacifist',
    icon: '✿',
    color: '#047857',
    shortSummary: 'Favors small militias, open trade, and peace.',
    supports: ['National Militia', 'Free Trade', 'Continental Focus'],
    opposes: ['Mass Conscription', 'Imperial Expansion'],
    effects: ['Cuts Army Upkeep', 'Opposes Conscription', 'Favors Diplomacy'],
  },
  {
    id: PersonalIdeologyId.Socialist,
    key: 'socialist',
    name: 'Socialist',
    icon: '⚒',
    color: '#be123c',
    shortSummary: 'Pushes state industry, worker protections, and welfare.',
    supports: ['Comprehensive Welfare', 'State-Directed Economy', 'Progressive Tax'],
    opposes: ['Laissez-Faire', 'Absolutist Monarchy', 'Unregulated Labor'],
    effects: ['Backs Worker Welfare', 'Taxes Upper Strata', 'Opposes Laissez-Faire'],
  },
  {
    id: PersonalIdeologyId.Theocrat,
    key: 'theocrat',
    name: 'Theocrat',
    icon: '✚',
    color: '#6d28d9',
    shortSummary: 'Enforces state religion, parish schools, and censorship.',
    supports: ['State Religion', 'Parish Schools', 'Royal Censorship'],
    opposes: ['Total Separation', 'Freedom of Conscience', 'Protected Free Speech'],
    effects: ['Backs State Church', 'Blocks Secular Schools', 'Favors Censorship'],
  },
  {
    id: PersonalIdeologyId.AgrarianPopulist,
    key: 'agrarian_populist',
    name: 'Agrarian Populist',
    icon: '❦',
    color: '#3f6212',
    shortSummary: 'Champions peasant landownership, farm relief, and low taxes.',
    supports: ['Homestead & Land Reform', 'Free Peasantry', 'Parish Relief'],
    opposes: ['Bonded Serfdom', 'Hereditary Estates', 'Laissez-Faire'],
    effects: ['Backs Peasant Land', 'Fights Serfdom', 'Opposes Heavy Taxes'],
  },
] as const;

export function getPersonalIdeology(id: number): PersonalIdeologyDef {
  return PERSONAL_IDEOLOGIES[id] ?? PERSONAL_IDEOLOGIES[PersonalIdeologyId.Reformer];
}

/**
 * Automated Diplomacy Envoy Tasks (0..6) — exact 1:1 lockstep with `crates/sim-core`.
 */
export const enum EnvoyTaskMode {
  Manual = 0,
  ImproveNeighbors = 1,
  ImproveAlliesSubjects = 2,
  ImproveGreatPowers = 3,
  CalmOutraged = 4,
  UndermineRivals = 5,
  PromoteTrade = 6,
}

export interface EnvoyTaskDef {
  readonly id: EnvoyTaskMode;
  readonly key: string;
  readonly label: string;
  readonly shortLabel: string;
  /** 1-line plain-English explanation of what the envoy does automatically. */
  readonly effect: string;
}

export const ENVOY_TASKS: readonly EnvoyTaskDef[] = [
  {
    id: EnvoyTaskMode.Manual,
    key: 'manual',
    label: 'Manual (Idle)',
    shortLabel: 'Manual',
    effect: 'Stands ready; no automatic diplomatic mission.',
  },
  {
    id: EnvoyTaskMode.ImproveNeighbors,
    key: 'improve_neighbors',
    label: 'Improve with Neighbors',
    shortLabel: 'Neighbors',
    effect: '+2.5 Opinion/mo with bordering nations (up to +75).',
  },
  {
    id: EnvoyTaskMode.ImproveAlliesSubjects,
    key: 'improve_allies',
    label: 'Improve with Allies & Subjects',
    shortLabel: 'Allies',
    effect: '+2.8 Opinion/mo with allies & vassals; stops breakaways.',
  },
  {
    id: EnvoyTaskMode.ImproveGreatPowers,
    key: 'improve_great_powers',
    label: 'Improve with Great Powers',
    shortLabel: 'Great Powers',
    effect: '+2.2 Opinion/mo with top European powers.',
  },
  {
    id: EnvoyTaskMode.CalmOutraged,
    key: 'calm_outraged',
    label: 'Calm Outraged Realms',
    shortLabel: 'Calm Outraged',
    effect: '+2.6 Opinion/mo with hostile or threatened countries.',
  },
  {
    id: EnvoyTaskMode.UndermineRivals,
    key: 'undermine_rivals',
    label: 'Undermine Rivals',
    shortLabel: 'Undermine',
    effect: '-2.0 Opinion/mo & diplomatic pressure on rival powers.',
  },
  {
    id: EnvoyTaskMode.PromoteTrade,
    key: 'promote_trade',
    label: 'Promote Trade Partners',
    shortLabel: 'Trade Pacts',
    effect: '+2.4 Opinion/mo with wealthy ports & trade partners.',
  },
] as const;

export function getEnvoyTask(mode: number): EnvoyTaskDef {
  return ENVOY_TASKS[mode] ?? ENVOY_TASKS[EnvoyTaskMode.Manual];
}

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
    description: 'Nobles & estate owners backing monarchy and rural rents.',
    emblem: 'crown',
    traits: {
      loyal: { name: 'Noble Patronage', effect: '+10% Farm Investment · +Control' },
      angry: { name: 'Tax Boycott', effect: '-12% Estate Tax · +Rural Unrest' },
    },
  },
  {
    id: IgId.Industrialists,
    key: 'industrialists',
    name: 'Industrialists',
    color: '#c4902c',
    defaultIdeologies: [IdeologyId.Industrialist, IdeologyId.Mercantile],
    description: 'Factory owners & bankers driving private capital growth.',
    emblem: 'gear',
    traits: {
      loyal: { name: 'Engine of Progress', effect: '+15% Private Investment · Lower Loan APR' },
      angry: { name: 'Capital Flight', effect: '-15% Private Investment · -Factory Output' },
    },
  },
  {
    id: IgId.TradeUnions,
    key: 'trade_unions',
    name: 'Trade Unions',
    color: '#9e4747',
    defaultIdeologies: [IdeologyId.Laborist, IdeologyId.Reformist],
    description: 'Factory workers & miners pushing wages and labor laws.',
    emblem: 'anvil',
    traits: {
      loyal: { name: 'Solidarity Shifts', effect: '+10% Factory Output · -Urban Unrest' },
      angry: { name: 'General Strike', effect: '-15% Factory Output · +Urban Radicals' },
    },
  },
  {
    id: IgId.Intelligentsia,
    key: 'intelligentsia',
    name: 'Intelligentsia',
    color: '#4c7b99',
    defaultIdeologies: [IdeologyId.Liberal, IdeologyId.Reformist],
    description: 'Scholars, engineers & clerks driving science and reform.',
    emblem: 'quill',
    traits: {
      loyal: { name: 'Avant-Garde Inquiry', effect: '+12% Research Speed · +Tech Spread' },
      angry: { name: 'Pamphlet Agitation', effect: '-10% Tax Collection · +Reform Unrest' },
    },
  },
  {
    id: IgId.PetiteBourgeoisie,
    key: 'petite_bourgeoisie',
    name: 'Petite Bourgeoisie',
    color: '#6b7e5c',
    defaultIdeologies: [IdeologyId.Mercantile, IdeologyId.Agrarian],
    description: 'Merchants, shopkeepers & artisans powering city trade.',
    emblem: 'scales',
    traits: {
      loyal: { name: 'Treasury Bonds', effect: '-0.8% Loan Interest · +Local Trade' },
      angry: { name: 'Guild Closure', effect: '-10% Market Depth · -Commercial Tax' },
    },
  },
  {
    id: IgId.RuralFolk,
    key: 'rural_folk',
    name: 'Rural Folk',
    color: '#7d8a4b',
    defaultIdeologies: [IdeologyId.Agrarian, IdeologyId.Traditionalist],
    description: 'Farmers & peasants seeking cheap grain and low taxes.',
    emblem: 'wheat',
    traits: {
      loyal: { name: 'Bountiful Harvest', effect: '+10% Grain & Fiber Output' },
      angry: { name: 'Peasant Jacquerie', effect: '-10% State Control · +Rural Unrest' },
    },
  },
  {
    id: IgId.ArmedForces,
    key: 'armed_forces',
    name: 'Armed Forces',
    color: '#5b6673',
    defaultIdeologies: [IdeologyId.Militarist, IdeologyId.Statist],
    description: 'Officers & soldiers guarding borders and army strength.',
    emblem: 'shield',
    traits: {
      loyal: { name: 'Disciplined Corps', effect: '+12% Army Combat Power · +War Support' },
      angry: { name: 'Barracks Discontent', effect: '-12% Army Readiness · -Legitimacy' },
    },
  },
  {
    id: IgId.Traditionalists,
    key: 'traditionalists',
    name: 'Traditionalists',
    color: '#7c647d',
    defaultIdeologies: [IdeologyId.Traditionalist, IdeologyId.Reactionary],
    description: 'Clergy & conservatives defending faith and inherited order.',
    emblem: 'pillar',
    traits: {
      loyal: { name: 'Civic Concord', effect: '+8% Legitimacy · -Law Debate Unrest' },
      angry: { name: 'Pulpit Condemnation', effect: '-8% Legitimacy · +Law Opposition' },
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
  /** Legacy internal weight kept for backwards-compat; NOT a spendable mana pool. */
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
      { index: 0, key: 'absolutism', name: 'Absolutist Monarchy', summary: 'Crown rules directly; high state control, higher unrest.', legitimacyBonus: 0.08, authorityMod: 0, taxEfficiency: 0.05, tariffRate: 0, investmentPoolRate: 0, stateConstructionShare: 0.15, literacyMod: -0.02, welfareCost: 0, mobilityMod: -0.05 },
      { index: 1, key: 'feudal_monarchy', name: 'Estate Monarchy', summary: 'Nobles share rule; calms elites, lowers tax reach.', legitimacyBonus: 0.05, authorityMod: 0, taxEfficiency: -0.08, tariffRate: 0, investmentPoolRate: 0, stateConstructionShare: 0, literacyMod: -0.03, welfareCost: 0, mobilityMod: -0.10 },
      { index: 2, key: 'constitutional_monarchy', name: 'Constitutional Monarchy', summary: 'Crown plus parliament; steady legitimacy and tax growth.', legitimacyBonus: 0.10, authorityMod: 0, taxEfficiency: 0.06, tariffRate: 0, investmentPoolRate: 0.03, stateConstructionShare: 0, literacyMod: 0.03, welfareCost: 0, mobilityMod: 0.04 },
      { index: 3, key: 'merchant_oligarchy', name: 'Merchant Oligarchy', summary: 'Merchant council rule; boosts trade, banks, and credit.', legitimacyBonus: 0.08, authorityMod: 0, taxEfficiency: 0.08, tariffRate: -0.04, investmentPoolRate: 0.08, stateConstructionShare: 0, literacyMod: 0.05, welfareCost: 0, mobilityMod: 0.08 },
      { index: 4, key: 'parliamentary_republic', name: 'Parliamentary Republic', summary: 'Elected coalition rule; boosts science, taxes, and mobility.', legitimacyBonus: 0.06, authorityMod: 0, taxEfficiency: 0.10, tariffRate: 0, investmentPoolRate: 0.04, stateConstructionShare: 0, literacyMod: 0.08, welfareCost: 0.02, mobilityMod: 0.14 },
    ],
  },
  {
    id: LawCategoryId.Voting,
    key: 'voting',
    name: 'Voting',
    options: [
      { index: 0, key: 'autocracy', name: 'No Voting', summary: 'Cabinet appointed by ruler; no election mandate.', legitimacyBonus: 0.04, authorityMod: 0, taxEfficiency: 0, tariffRate: 0, investmentPoolRate: 0, stateConstructionShare: 0, literacyMod: 0, welfareCost: 0, mobilityMod: -0.06 },
      { index: 1, key: 'landed_voting', name: 'Landed Franchise', summary: 'Only landowners vote; empowers aristocrats.', legitimacyBonus: 0.05, authorityMod: 0, taxEfficiency: 0.02, tariffRate: 0, investmentPoolRate: 0.02, stateConstructionShare: 0, literacyMod: 0.01, welfareCost: 0, mobilityMod: 0 },
      { index: 2, key: 'census_suffrage', name: 'Wealth Suffrage', summary: 'Wealthy taxpayers vote; empowers merchants and industrialists.', legitimacyBonus: 0.06, authorityMod: 0, taxEfficiency: 0.05, tariffRate: 0, investmentPoolRate: 0.06, stateConstructionShare: 0, literacyMod: 0.04, welfareCost: 0, mobilityMod: 0.05 },
      { index: 3, key: 'universal_male', name: 'Universal Male Suffrage', summary: 'All adult men vote; raises legitimacy and literacy.', legitimacyBonus: 0.08, authorityMod: 0, taxEfficiency: 0.06, tariffRate: 0, investmentPoolRate: 0.02, stateConstructionShare: 0, literacyMod: 0.06, welfareCost: 0.02, mobilityMod: 0.08 },
      { index: 4, key: 'universal_suffrage', name: 'Universal Suffrage', summary: 'Every citizen votes; highest legitimacy, lowest exclusion unrest.', legitimacyBonus: 0.12, authorityMod: 0, taxEfficiency: 0.08, tariffRate: 0, investmentPoolRate: 0.01, stateConstructionShare: 0, literacyMod: 0.09, welfareCost: 0.03, mobilityMod: 0.12 },
    ],
  },
  {
    id: LawCategoryId.EconomicSystem,
    key: 'economic_system',
    name: 'Economic System',
    options: [
      { index: 0, key: 'traditionalism', name: 'Traditionalism & Guilds', summary: 'Local guilds restrict change; weak private investment.', legitimacyBonus: 0.02, authorityMod: 0, taxEfficiency: -0.10, tariffRate: 0.05, investmentPoolRate: 0.08, stateConstructionShare: 0.15, literacyMod: -0.02, welfareCost: 0, mobilityMod: -0.15 },
      { index: 1, key: 'mercantilism', name: 'Mercantilism', summary: 'State trade charters; +10% tariffs, moderate private capital.', legitimacyBonus: 0.03, authorityMod: 0, taxEfficiency: 0.02, tariffRate: 0.10, investmentPoolRate: 0.18, stateConstructionShare: 0.25, literacyMod: 0, welfareCost: 0, mobilityMod: 0 },
      { index: 2, key: 'interventionism', name: 'Interventionism', summary: 'State subsidies plus private factories; balanced growth.', legitimacyBonus: 0.04, authorityMod: 0, taxEfficiency: 0.06, tariffRate: 0.05, investmentPoolRate: 0.25, stateConstructionShare: 0.35, literacyMod: 0.02, welfareCost: 0.01, mobilityMod: 0.06 },
      { index: 3, key: 'laissez_faire', name: 'Laissez-Faire', summary: 'Private capitalists build fastest; minimal state spending.', legitimacyBonus: 0.02, authorityMod: 0, taxEfficiency: 0.08, tariffRate: -0.05, investmentPoolRate: 0.38, stateConstructionShare: 0.05, literacyMod: 0.03, welfareCost: 0, mobilityMod: 0.14 },
      { index: 4, key: 'state_directed', name: 'State-Directed Economy', summary: 'Treasury builds 75% of industry; highest tax capture.', legitimacyBonus: 0.02, authorityMod: 0, taxEfficiency: 0.12, tariffRate: 0.08, investmentPoolRate: 0.12, stateConstructionShare: 0.75, literacyMod: 0.02, welfareCost: 0.04, mobilityMod: 0.04 },
    ],
  },
  {
    id: LawCategoryId.TradePolicy,
    key: 'trade_policy',
    name: 'Trade Policy',
    options: [
      { index: 0, key: 'isolationism', name: 'Isolationism', summary: 'Blocks foreign trade; protects local workshops, slows tech.', legitimacyBonus: 0.02, authorityMod: 0, taxEfficiency: 0, tariffRate: 0.45, investmentPoolRate: -0.05, stateConstructionShare: 0, literacyMod: -0.04, welfareCost: 0, mobilityMod: -0.08 },
      { index: 1, key: 'protectionism', name: 'Protectionism', summary: 'High 22% tariffs fund treasury and shield factories.', legitimacyBonus: 0.02, authorityMod: 0, taxEfficiency: 0, tariffRate: 0.22, investmentPoolRate: 0, stateConstructionShare: 0, literacyMod: 0, welfareCost: 0, mobilityMod: 0 },
      { index: 2, key: 'balanced_tariffs', name: 'Balanced Tariffs', summary: 'Moderate 10% customs duties with steady sea trade.', legitimacyBonus: 0.03, authorityMod: 0, taxEfficiency: 0, tariffRate: 0.10, investmentPoolRate: 0.02, stateConstructionShare: 0, literacyMod: 0.01, welfareCost: 0, mobilityMod: 0.02 },
      { index: 3, key: 'free_trade', name: 'Free Trade', summary: '0% tariffs; peak trade volume and cheaper goods.', legitimacyBonus: 0.02, authorityMod: 0, taxEfficiency: 0.02, tariffRate: 0.0, investmentPoolRate: 0.06, stateConstructionShare: 0, literacyMod: 0.03, welfareCost: 0, mobilityMod: 0.06 },
    ],
  },
  {
    id: LawCategoryId.Taxation,
    key: 'taxation',
    name: 'Taxation',
    options: [
      { index: 0, key: 'consumption_poll', name: 'Consumption & Poll Tax', summary: 'Flat head tax; hits poor households, spares elites.', legitimacyBonus: 0, authorityMod: 0, taxEfficiency: -0.05, tariffRate: 0, investmentPoolRate: 0.05, stateConstructionShare: 0, literacyMod: -0.01, welfareCost: 0, mobilityMod: -0.02 },
      { index: 1, key: 'land_tribute', name: 'Land & Tribute Tax', summary: 'Taxes farms and estates; fades as industry grows.', legitimacyBonus: 0.01, authorityMod: 0, taxEfficiency: 0.0, tariffRate: 0, investmentPoolRate: 0.02, stateConstructionShare: 0, literacyMod: 0, welfareCost: 0, mobilityMod: -0.03 },
      { index: 2, key: 'per_capita', name: 'Per-Capita Tax', summary: 'Even household tax; +6% tax efficiency.', legitimacyBonus: 0.02, authorityMod: 0, taxEfficiency: 0.06, tariffRate: 0, investmentPoolRate: 0.02, stateConstructionShare: 0, literacyMod: 0.01, welfareCost: 0, mobilityMod: 0.02 },
      { index: 3, key: 'proportional', name: 'Proportional Tax', summary: 'Income tax scaling with GDP; +14% tax yield.', legitimacyBonus: 0.04, authorityMod: 0, taxEfficiency: 0.14, tariffRate: 0, investmentPoolRate: 0, stateConstructionShare: 0, literacyMod: 0.02, welfareCost: 0, mobilityMod: 0.04 },
      { index: 4, key: 'progressive', name: 'Progressive Tax', summary: 'Taxes rich most; +22% tax yield, calms workers.', legitimacyBonus: 0.06, authorityMod: 0, taxEfficiency: 0.22, tariffRate: 0, investmentPoolRate: -0.06, stateConstructionShare: 0, literacyMod: 0.04, welfareCost: 0.02, mobilityMod: 0.08 },
    ],
  },
  {
    id: LawCategoryId.Bureaucracy,
    key: 'bureaucracy',
    name: 'Civil Administration',
    options: [
      { index: 0, key: 'hereditary', name: 'Hereditary Offices', summary: 'Nobles hold posts; -14% tax reach from waste.', legitimacyBonus: 0.02, authorityMod: 0, taxEfficiency: -0.14, tariffRate: 0, investmentPoolRate: 0, stateConstructionShare: 0, literacyMod: -0.03, welfareCost: 0, mobilityMod: -0.10 },
      { index: 1, key: 'patronage', name: 'Patronage', summary: 'Court appoints clerks; moderate loyalty, -6% tax reach.', legitimacyBonus: 0, authorityMod: 0, taxEfficiency: -0.06, tariffRate: 0, investmentPoolRate: 0.04, stateConstructionShare: 0, literacyMod: -0.01, welfareCost: 0, mobilityMod: -0.02 },
      { index: 2, key: 'appointed', name: 'Appointed Clerks', summary: 'Salaried civil servants improve tax collection.', legitimacyBonus: 0.05, authorityMod: 0, taxEfficiency: 0.04, tariffRate: 0, investmentPoolRate: 0.03, stateConstructionShare: 0, literacyMod: 0.04, welfareCost: 0.01, mobilityMod: 0.06 },
      { index: 3, key: 'meritocratic', name: 'Meritocratic Civil Service', summary: 'Exam-hired officials; +16% tax yield and +6% literacy.', legitimacyBonus: 0.06, authorityMod: 0, taxEfficiency: 0.16, tariffRate: 0, investmentPoolRate: 0.02, stateConstructionShare: 0, literacyMod: 0.06, welfareCost: 0.01, mobilityMod: 0.10 },
    ],
  },
  {
    id: LawCategoryId.LaborWelfare,
    key: 'labor_welfare',
    name: 'Labor & Welfare',
    options: [
      { index: 0, key: 'unregulated', name: 'Unregulated Labor', summary: 'No worker rules; cheap wages boost profit, slightly more unrest.', legitimacyBonus: -0.02, authorityMod: 0, taxEfficiency: 0, tariffRate: 0, investmentPoolRate: 0.05, stateConstructionShare: 0, literacyMod: -0.02, welfareCost: 0, mobilityMod: 0.02 },
      { index: 1, key: 'poor_laws', name: 'Poor Laws', summary: 'Basic local relief softens famine and poverty.', legitimacyBonus: 0, authorityMod: 0, taxEfficiency: 0, tariffRate: 0, investmentPoolRate: 0.03, stateConstructionShare: 0, literacyMod: 0, welfareCost: 0.01, mobilityMod: 0.02 },
      { index: 2, key: 'factory_acts', name: 'Factory Regulations', summary: 'Limits hours & child labor; lifts worker SoL.', legitimacyBonus: 0.03, authorityMod: 0, taxEfficiency: 0.01, tariffRate: 0, investmentPoolRate: 0, stateConstructionShare: 0, literacyMod: 0.03, welfareCost: 0.03, mobilityMod: 0.04 },
      { index: 3, key: 'social_insurance', name: 'Social Insurance', summary: 'Worker pensions and safety rules steady cities.', legitimacyBonus: 0.05, authorityMod: 0, taxEfficiency: 0.02, tariffRate: 0, investmentPoolRate: -0.02, stateConstructionShare: 0, literacyMod: 0.05, welfareCost: 0.05, mobilityMod: 0.06 },
      { index: 4, key: 'comprehensive_welfare', name: 'Comprehensive Welfare', summary: 'Full safety net; highest stability, heavy treasury cost.', legitimacyBonus: 0.08, authorityMod: 0, taxEfficiency: 0.04, tariffRate: 0, investmentPoolRate: -0.05, stateConstructionShare: 0, literacyMod: 0.08, welfareCost: 0.09, mobilityMod: 0.10 },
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
  /** Legacy numeric index kept for compatibility; UI displays `weeklyUpkeep` (£/wk). */
  readonly bureaucracyCost: number;
  /** Real weekly treasury upkeep (£/wk base). */
  readonly weeklyUpkeep: number;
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
    shortDesc: 'Public schools, literacy & skilled workers',
    tiers: [
      {
        level: 0,
        name: 'Private Tutors Only',
        stance: 'inactive',
        bureaucracyCost: 0,
        weeklyUpkeep: 0,
        summary: 'No public schools; slow literacy growth.',
        effects: [{ label: '£0/wk Treasury Upkeep' }],
      },
      {
        level: 1,
        name: 'Parish Primers',
        stance: 'free',
        bureaucracyCost: 5,
        weeklyUpkeep: 10,
        summary: 'Village reading classes for rural families.',
        effects: [{ label: '+4% Literacy Growth', positive: true }, { label: '+3% Qualifications', positive: true }],
      },
      {
        level: 2,
        name: 'Guild Academies',
        stance: 'civic',
        bureaucracyCost: 10,
        weeklyUpkeep: 20,
        summary: 'Town schools training clerks and craftsmen.',
        effects: [{ label: '+9% Literacy Growth', positive: true }, { label: '+8% Qualifications', positive: true }],
      },
      {
        level: 3,
        name: 'Public Primary Schools',
        stance: 'structured',
        bureaucracyCost: 16,
        weeklyUpkeep: 32,
        summary: 'Universal primary schools across all provinces.',
        effects: [{ label: '+15% Literacy Growth', positive: true }, { label: '+14% Qualifications', positive: true }],
      },
      {
        level: 4,
        name: 'National Universities',
        stance: 'structured',
        bureaucracyCost: 24,
        weeklyUpkeep: 48,
        summary: 'State colleges speeding up science and engineering.',
        effects: [
          { label: '+22% Literacy Growth', positive: true },
          { label: '+16% Research Speed', positive: true },
          { label: '+20% Qualifications', positive: true },
        ],
      },
      {
        level: 5,
        name: 'Polytechnic Research Network',
        stance: 'civic',
        bureaucracyCost: 34,
        weeklyUpkeep: 68,
        summary: 'Top technical institutes driving peak innovation.',
        effects: [
          { label: '+30% Literacy Growth', positive: true },
          { label: '+26% Research Speed', positive: true },
          { label: '+25% Social Mobility', positive: true },
        ],
      },
    ],
  },
  {
    id: 1,
    key: 'healthcare',
    name: 'Healthcare',
    shortDesc: 'Sanitation, pop growth & SoL floor',
    tiers: [
      {
        level: 0,
        name: 'Unfunded Medicine',
        stance: 'inactive',
        bureaucracyCost: 0,
        weeklyUpkeep: 0,
        summary: 'No public care; families rely on apothecaries.',
        effects: [{ label: '£0/wk Treasury Upkeep' }],
      },
      {
        level: 1,
        name: 'Charity Almshouses',
        stance: 'free',
        bureaucracyCost: 5,
        weeklyUpkeep: 10,
        summary: 'Basic town hospices aiding the sick.',
        effects: [{ label: '+0.4 SoL Floor', positive: true }, { label: '-6% Mortality', positive: true }],
      },
      {
        level: 2,
        name: 'Municipal Infirmaries',
        stance: 'civic',
        bureaucracyCost: 10,
        weeklyUpkeep: 20,
        summary: 'City surgeons and quarantine boards curb disease.',
        effects: [{ label: '+0.8 SoL Floor', positive: true }, { label: '-14% Mortality', positive: true }],
      },
      {
        level: 3,
        name: 'Public Sanitation Corps',
        stance: 'structured',
        bureaucracyCost: 16,
        weeklyUpkeep: 32,
        summary: 'Clean water, sewers, and vaccines in cities.',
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
        weeklyUpkeep: 48,
        summary: 'Modern clinics staffed in every province.',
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
        weeklyUpkeep: 68,
        summary: 'Full public healthcare maximizing pop growth.',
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
    shortDesc: 'Cuts turmoil & controls unrest',
    tiers: [
      {
        level: 0,
        name: 'Local Watchmen Only',
        stance: 'inactive',
        bureaucracyCost: 0,
        weeklyUpkeep: 0,
        summary: 'Unpaid town watch; no national police.',
        effects: [{ label: '£0/wk Treasury Upkeep' }],
      },
      {
        level: 1,
        name: 'Free Civic Watch',
        stance: 'free',
        bureaucracyCost: 5,
        weeklyUpkeep: 10,
        summary: 'Local constables answering to open courts.',
        effects: [
          { label: '-6% Unrest', positive: true },
          { label: '+4% Civic Liberty', positive: true },
        ],
      },
      {
        level: 2,
        name: 'Impartial Magistracy',
        stance: 'civic',
        bureaucracyCost: 10,
        weeklyUpkeep: 20,
        summary: 'Fair courts and steady commercial law.',
        effects: [
          { label: '-12% Unrest', positive: true },
          { label: '+6% Legitimacy', positive: true },
        ],
      },
      {
        level: 3,
        name: 'State Guard & Gendarmerie',
        stance: 'structured',
        bureaucracyCost: 16,
        weeklyUpkeep: 32,
        summary: 'Uniformed state guard patrolling roads and cities; favored by Petite Bourgeoisie.',
        effects: [
          { label: '-20% Unrest', positive: true },
          { label: '-6% Radicals', positive: true },
          { label: 'Favored by Petite Bourgeoisie', positive: true },
        ],
      },
      {
        level: 4,
        name: 'Oppressive Secret Police',
        stance: 'stern',
        bureaucracyCost: 24,
        weeklyUpkeep: 48,
        summary: 'Informants and censorship crush organized dissent.',
        effects: [
          { label: '-34% Unrest', positive: true },
          { label: '+10% State Control', positive: true },
          { label: '-12% Political Freedom', warning: true },
        ],
      },
      {
        level: 5,
        name: 'Totalitarian Surveillance',
        stance: 'totalitarian',
        bureaucracyCost: 34,
        weeklyUpkeep: 68,
        summary: 'Total state surveillance; crushes unrest, hurts science.',
        effects: [
          { label: '-50% Unrest', positive: true },
          { label: '+20% State Control', positive: true },
          { label: '-22% Research & Liberty', warning: true },
        ],
      },
    ],
  },
  {
    id: 3,
    key: 'welfare',
    name: 'Social Welfare',
    shortDesc: 'Poverty relief, pensions & stability',
    tiers: [
      {
        level: 0,
        name: 'No State Relief',
        stance: 'inactive',
        bureaucracyCost: 0,
        weeklyUpkeep: 0,
        summary: 'No public relief for poor households.',
        effects: [{ label: '£0/wk Treasury Upkeep' }],
      },
      {
        level: 1,
        name: 'Parish Relief',
        stance: 'free',
        bureaucracyCost: 5,
        weeklyUpkeep: 10,
        summary: 'Local bread aid cushions rural winters.',
        effects: [{ label: '-8% Poverty Unrest', positive: true }, { label: '+0.3 Lower SoL', positive: true }],
      },
      {
        level: 2,
        name: 'Friendly Societies',
        stance: 'civic',
        bureaucracyCost: 10,
        weeklyUpkeep: 20,
        summary: 'Mutual funds aid injured guild workers.',
        effects: [{ label: '-14% Poverty Unrest', positive: true }, { label: '+0.6 Lower SoL', positive: true }],
      },
      {
        level: 3,
        name: 'Worker Pensions',
        stance: 'structured',
        bureaucracyCost: 16,
        weeklyUpkeep: 32,
        summary: 'Pensions stabilize industrial city districts.',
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
        weeklyUpkeep: 48,
        summary: 'Jobless and family benefits lift demand.',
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
        weeklyUpkeep: 68,
        summary: 'Full social security ending extreme poverty.',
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
    shortDesc: 'State control, tax reach & separatism',
    tiers: [
      {
        level: 0,
        name: 'Autonomous Estates',
        stance: 'inactive',
        bureaucracyCost: 0,
        weeklyUpkeep: 0,
        summary: 'Provinces run themselves with low central reach.',
        effects: [{ label: '£0/wk Treasury Upkeep' }],
      },
      {
        level: 1,
        name: 'Local Self-Rule',
        stance: 'free',
        bureaucracyCost: 5,
        weeklyUpkeep: 10,
        summary: 'Town councils boost regional harmony and taxes.',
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
        weeklyUpkeep: 20,
        summary: 'Appointed governors cut tax waste across provinces.',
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
        weeklyUpkeep: 32,
        summary: 'Frontier garrisons deter revolts and guard roads.',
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
        weeklyUpkeep: 48,
        summary: 'Martial law holds restive provinces, hurts economy.',
        effects: [
          { label: '+22% State Control', positive: true },
          { label: '-28% Separatism', positive: true },
          { label: '-14% Local Output', warning: true },
        ],
      },
      {
        level: 5,
        name: 'Total Assimilation Regime',
        stance: 'totalitarian',
        bureaucracyCost: 34,
        weeklyUpkeep: 68,
        summary: 'Forced uniformity crushes separatism, hurts mobility.',
        effects: [
          { label: '+32% State Control', positive: true },
          { label: '-45% Separatism', positive: true },
          { label: '-20% Civic Trust', warning: true },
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
