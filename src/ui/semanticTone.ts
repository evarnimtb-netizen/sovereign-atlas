import type { CountrySnapshot } from '../types/sim.ts';

/**
 * Semantic player-benefit tone:
 * - `pos`     = clearly good for the player/realm (emerald)
 * - `neutral` = normal, flat, or temporary discretionary spend (warm cream/parchment)
 * - `warn`    = caution / trade-off / overflow (amber/gold)
 * - `neg`     = genuinely bad for the player/realm (crimson)
 */
export type SemanticTone = 'pos' | 'neutral' | 'warn' | 'neg';

/** Mirrors `CASH_PER_CONST_PT` in `crates/sim-core/src/economy.rs`. */
export const CASH_PER_CONST_PT = 20;

/**
 * Estimates weekly Treasury cash spent directly on state construction queue items.
 * Under Command Economy, domestic construction uses physical materials (£0 cash).
 */
export function estimateWeeklyStateConstructionSpend(country: CountrySnapshot | null): number {
  if (!country) return 0;
  const isCmdEcon = country.isCommandEconomy ?? country.laws[2] === 4;
  if (isCmdEcon) return 0;
  const pubShare = country.constructionPubShare ?? 0.45;
  const govPts = Math.max(0, country.constructionPubPts ?? country.constructionPoints * pubShare);
  const queue = country.constructionQueue ?? [];
  const govItems = queue.filter((q) => !q.fromPrivate);
  if (govItems.length === 0) {
    const govLen = country.constructionGovLen ?? 0;
    if (govLen <= 0) return 0;
    return Math.min(govPts, govLen * 30) * CASH_PER_CONST_PT;
  }
  let remPts = govPts;
  let totalPtsSpent = 0;
  for (const item of govItems) {
    if (remPts <= 0.05) break;
    const needed = Math.max(0, item.totalCost - item.progress);
    const spend = Math.min(remPts, needed, 30);
    totalPtsSpent += spend;
    remPts -= spend;
  }
  return totalPtsSpent * CASH_PER_CONST_PT;
}

export interface TreasuryStatus {
  /** Net cashflow before discretionary state construction spend. */
  structuralNet: number;
  /** Estimated weekly state construction cash spend. */
  constructionSpend: number;
  /** Effective weekly cashflow after state construction spend. */
  effectiveNet: number;
  /** True when liquid treasury sits at or above the gold-reserve soft cap. */
  reserveOverflow: boolean;
  /**
   * Player-benefit tone for Treasury:
   * - `pos`     (green)   : earning money after construction
   * - `warn`    (amber)   : earning money, but overflowing reserve cap (-75% efficiency)
   * - `neutral` (cream)   : temporary deficit solely from construction/state investments
   * - `neg`     (red)     : losing money even with ALL construction & investments off
   */
  tone: SemanticTone;
}

export function evaluateTreasuryStatus(country: CountrySnapshot | null): TreasuryStatus {
  if (!country) {
    return {
      structuralNet: 0,
      constructionSpend: 0,
      effectiveNet: 0,
      reserveOverflow: false,
      tone: 'neutral',
    };
  }
  const structuralNet = country.weeklyBalance;
  const constructionSpend = estimateWeeklyStateConstructionSpend(country);
  const effectiveNet = structuralNet - constructionSpend;
  const reserveCap = Math.max(5_000, country.goldReserveCap ?? country.creditLimit * 0.45);
  const reserveOverflow = country.treasury >= reserveCap * 0.999;

  let tone: SemanticTone;
  if (effectiveNet >= 0) {
    tone = reserveOverflow ? 'warn' : 'pos';
  } else if (structuralNet >= 0) {
    // Only negative because of active state construction / investments.
    tone = 'neutral';
  } else {
    // True structural deficit even with all construction turned off.
    tone = 'neg';
  }

  return { structuralNet, constructionSpend, effectiveNet, reserveOverflow, tone };
}

/**
 * Higher-is-worse metric (unrest, inflation, tax waste, debt ratio, tension).
 */
export function badMetricTone(
  value: number,
  warnAt: number,
  negAt: number,
  posAt?: number,
): SemanticTone {
  if (value >= negAt) return 'neg';
  if (value >= warnAt) return 'warn';
  if (posAt !== undefined && value <= posAt) return 'pos';
  return 'neutral';
}

/**
 * Higher-is-better metric (legitimacy, control, market access, material coverage, literacy, SoL).
 */
export function goodMetricTone(
  value: number,
  posAt: number,
  warnBelow: number,
  negBelow: number,
): SemanticTone {
  if (value < negBelow) return 'neg';
  if (value < warnBelow) return 'warn';
  if (value >= posAt) return 'pos';
  return 'neutral';
}

/**
 * Trend tone for metrics where falling is good (debt, inflation, unrest, tax waste).
 */
export function badMetricDeltaTone(delta: number, eps = 0.001): SemanticTone {
  if (delta < -eps) return 'pos';
  if (delta > eps) return 'neg';
  return 'neutral';
}

/**
 * Trend tone for metrics where rising is good (GDP, SoL, literacy, treasury).
 */
export function goodMetricDeltaTone(delta: number, eps = 0.001): SemanticTone {
  if (delta > eps) return 'pos';
  if (delta < -eps) return 'neg';
  return 'neutral';
}

/**
 * Commodity market price delta relative to base price:
 * expensive scarcity hurts consumers/factories; modest discount helps them.
 */
export function priceDeltaTone(relDelta: number): SemanticTone {
  if (relDelta >= 0.30) return 'neg';
  if (relDelta >= 0.12) return 'warn';
  if (relDelta <= -0.10) return 'pos';
  return 'neutral';
}

/** Converts a SemanticTone to existing CSS utility class (`pos`, `warn-txt`, `neg`, or empty). */
export function toneTextClass(tone: SemanticTone): string {
  switch (tone) {
    case 'pos':
      return 'pos';
    case 'warn':
      return 'warn-txt';
    case 'neg':
      return 'neg';
    case 'neutral':
    default:
      return '';
  }
}

/** Converts a SemanticTone to a TopBar delta class. */
export function toneDeltaClass(tone: SemanticTone): string {
  switch (tone) {
    case 'pos':
      return 'is-pos';
    case 'warn':
      return 'is-warn';
    case 'neg':
      return 'is-neg';
    case 'neutral':
    default:
      return 'is-neutral';
  }
}
