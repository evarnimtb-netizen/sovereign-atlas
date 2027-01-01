/**
 * Canonical War & Diplomatic Play goal IDs strictly matching `crates/sim-core/src/warfare.rs`:
 * - 0 = GOAL_HUMILIATE
 * - 1 = GOAL_STATE_CESSION
 * - 2 = GOAL_REPARATIONS
 * - 3 = GOAL_OPEN_MARKET
 * - 4 = GOAL_CUSTOMS_UNION
 */
export const enum WarGoalId {
  Humiliate = 0,
  StateCession = 1,
  Reparations = 2,
  OpenMarket = 3,
  CustomsUnion = 4,
}

export interface WarGoalMeta {
  id: WarGoalId;
  label: string;
  shortLabel: string;
}

export const WAR_GOALS: readonly WarGoalMeta[] = [
  { id: WarGoalId.Humiliate, label: 'Humiliate', shortLabel: 'Humiliate' },
  { id: WarGoalId.StateCession, label: 'State Cession', shortLabel: 'Cession' },
  { id: WarGoalId.Reparations, label: 'War Reparations', shortLabel: 'Reparations' },
  { id: WarGoalId.OpenMarket, label: 'Open Market', shortLabel: 'Open Market' },
  { id: WarGoalId.CustomsUnion, label: 'Forced Customs Union', shortLabel: 'Customs Union' },
];

export const WAR_GOAL_LABELS: readonly string[] = WAR_GOALS.map((g) => g.label);

export function getWarGoalLabel(goalKind: number): string {
  if (goalKind === 5) return 'Colonial Dispute';
  return WAR_GOAL_LABELS[goalKind] ?? 'Demand';
}

/** Peace Treaty clause bitmask matching `PEACE_TERM_*` in `crates/sim-core/src/warfare.rs`. */
export const enum PeaceTermFlag {
  Reparations = 1 << 0,
  OpenMarket = 1 << 1,
  CustomsUnion = 1 << 2,
  Humiliate = 1 << 3,
}

export interface PeaceClauseMeta {
  flag: PeaceTermFlag;
  label: string;
  cost: number;
  hint: string;
}

export const PEACE_CLAUSES: readonly PeaceClauseMeta[] = [
  {
    flag: PeaceTermFlag.Reparations,
    label: 'War Reparations',
    cost: 22,
    hint: 'Transfers up to 5 years of GDP (capped £3k–£40k) from the defeated treasury.',
  },
  {
    flag: PeaceTermFlag.OpenMarket,
    label: 'Open Market',
    cost: 18,
    hint: 'Zeroes enemy tariffs and compels Free Trade.',
  },
  {
    flag: PeaceTermFlag.CustomsUnion,
    label: 'Customs Union',
    cost: 26,
    hint: 'Draws the defeated realm into your common tariff market.',
  },
  {
    flag: PeaceTermFlag.Humiliate,
    label: 'Humiliate',
    cost: 14,
    hint: 'Breaks rival prestige (+25 / −15).',
  },
];
