/**
 * v9.0 Wave 1 TypeScript contract for Fiscal, Trade, 3-Factor Military,
 * and Modular AI Delegation views exported by `crates/sim-core/src/wasm_api.rs`.
 */

export const enum GoodCategory {
  Staples = 0,
  Raw = 1,
  Industrial = 2,
  ColonialLuxury = 3,
  Military = 4,
}

export const GOOD_CATEGORY_LABELS: readonly string[] = [
  'Staples',
  'Raw Materials',
  'Industrial',
  'Colonial & Luxury',
  'Military',
];

export const enum NeedBasket {
  BasicFood = 0,
  Heating = 1,
  Household = 2,
  Clothing = 3,
  Intoxicants = 4,
  Luxury = 5,
}

export const NEED_BASKET_LABELS: readonly string[] = [
  'Basic Food',
  'Heating & Fuel',
  'Household',
  'Clothing',
  'Intoxicants & Stimulants',
  'Luxury',
];

export interface FiscalView {
  countryId: number;
  weeklyIncome: number;
  weeklyExpense: number;
  weeklyBalance: number;
  taxIncome: number;
  consumptionIncome: number;
  tariffIncome: number;
  adminExpense: number;
  militaryExpense: number;
  instExpense: number;
  welfareExpense: number;
  interestExpense: number;
  taxWastePct: number;
  taxEfficiency: number;
  adminWageScale: number;
  milWageScale: number;
  debt: number;
  creditLimit: number;
  interestRate: number;
  bankruptcyCooldown: number;
  canDeclareBankruptcy: boolean;
  /** Length 36: per-good consumption tax rate (0..0.40). */
  consumptionTaxes: number[];
}

export interface AiLogEntryView {
  week: number;
  domain: number;
  code: number;
  argA: number;
  argB: number;
}

export interface AiDoctrineView {
  primaryArchetype: number;
  primaryName: string;
  secondaryArchetype: number;
  secondaryName: string;
  strategicGoal: number;
  goalName: string;
  bottleneckGood: number;
  rivalFocus: number;
  deficitStreak: number;
  warPrepScore: number;
  /** Length 8 quantized (0..100): Maritime, Industrial, Agrarian, Financial, Militarist, Reformist, Colonial, Crisis. */
  weights: number[];
}

export interface AutomationView {
  countryId: number;
  mask: number;
  domains: {
    economy: boolean;
    trade: boolean;
    budget: boolean;
    military: boolean;
    diplomacy: boolean;
    research: boolean;
    politics: boolean;
  };
  guardrails: {
    noAutoDebt: boolean;
    noAutoWar: boolean;
  };
  lockedBuildingCount: number;
  lockedRouteIds: number[];
  doctrine?: AiDoctrineView;
  recentLog: AiLogEntryView[];
}

export interface MilitaryView {
  countryId: number;
  compositePower: number;
  manpowerSize: number;
  troopQuality: number;
  supplyLogistics: number;
  manpowerScale: number;
  qualityScale: number;
  supplyScale: number;
  militaryWageScale: number;
  weeklyMilitaryExpense: number;
}

/** Automation bitmask constants matching `crates/sim-core/src/state.rs`. */
export const AUTO_BIT_ECONOMY = 1 << 0;
export const AUTO_BIT_TRADE = 1 << 1;
export const AUTO_BIT_BUDGET = 1 << 2;
export const AUTO_BIT_MILITARY = 1 << 3;
export const AUTO_BIT_DIPLOMACY = 1 << 4;
export const AUTO_BIT_RESEARCH = 1 << 5;
export const AUTO_BIT_POLITICS = 1 << 6;
export const AUTO_GUARD_NO_DEBT = 1 << 8;
export const AUTO_GUARD_NO_WAR = 1 << 9;

// ---- v9.0 Wave 2: Varn Political Engine View ----

export type VarnTierName = 'full' | 'high' | 'standard' | 'micro';
export type VarnRegimeModeName = 'court' | 'oligarchic' | 'constitutional' | 'mass';

export interface VarnPartyView {
  id: number;
  name: string;
  pressName: string;
  slur: string;
  stateName: string;
  seats: number;
  inGov: boolean;
  sizePct: number;
  nextCongressWeeks: number;
}

export interface VarnWingView {
  id: number;
  name: string;
  slur: string;
  pressName: string;
  parentPartyId: number;
  axis: number;
  lawCategory: number;
  anger: number;
  maxAnger: number;
  delegatesPct: number;
  congressWeeksLeft: number;
}

export interface VarnFlashpointView {
  axis: number;
  lawCategory: number;
  label: string;
  intensity: number;
  publicLean: number;
  cabinetLean: number;
  causeText: string;
}

export interface VarnView {
  countryId: number;
  tier: VarnTierName;
  regimeMode: VarnRegimeModeName;
  regimeLabel: string;
  allowsParties?: boolean;
  courtLabel?: string;
  regimeNouns: {
    chamber: string;
    bloc: string;
    assembly: string;
  };
  totalSeats: number;
  govSeats: number;
  govMinority: boolean;
  coalitionStrain: number;
  polarization: number;
  nextCongressWeeks: number;
  parties: VarnPartyView[];
  activeWings: VarnWingView[];
  topFlashpoints: VarnFlashpointView[];
}
