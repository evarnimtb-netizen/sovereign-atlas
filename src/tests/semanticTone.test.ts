import { describe, expect, it } from 'vitest';
import {
  badMetricDeltaTone,
  badMetricTone,
  estimateWeeklyStateConstructionSpend,
  evaluateTreasuryStatus,
  goodMetricDeltaTone,
  goodMetricTone,
  priceDeltaTone,
} from '../ui/semanticTone.ts';
import { fmtSignedMoney } from '../store/gameStore.ts';
import type { CountrySnapshot } from '../types/sim.ts';

function mockCountry(overrides: Partial<CountrySnapshot> = {}): CountrySnapshot {
  return {
    countryId: 0,
    key: 'VEN',
    name: 'Venice',
    color: '#9e2b25',
    treasury: 5000,
    goldReserveCap: 50000,
    debt: 0,
    creditLimit: 100000,
    interestRate: 0.04,
    weeklyIncome: 1000,
    weeklyExpense: 800,
    weeklyBalance: 200,
    gdp: 10000,
    population: 1000000,
    sol: 12,
    literacy: 0.5,
    avgMarketAccess: 0.9,
    legitimacy: 0.7,
    authority: 100,
    bureaucracy: 100,
    innovation: 1,
    techLevel: 0,
    techProgress: 0.2,
    prestige: 20,
    inflation: 0.01,
    investmentPool: 2000,
    constructionPoints: 10,
    constructionPubShare: 0.65,
    constructionPubPts: 6.5,
    constructionPrivPts: 3.5,
    constructionGovLen: 0,
    constructionPrivLen: 0,
    constructionQueueLen: 0,
    constructionQueue: [],
    militaryPower: 10,
    taxRate: 0.24,
    tariffLevel: 0.1,
    laws: [0, 0, 1, 1, 0, 0, 0],
    activeEnactment: null,
    ...overrides,
  };
}

describe('semanticTone (player-benefit color coding)', () => {
  it('classifies Treasury into green / amber-overflow / neutral-construction / red-structural', () => {
    // Earning money cleanly -> pos (green)
    expect(evaluateTreasuryStatus(mockCountry({ weeklyBalance: 200 })).tone).toBe('pos');

    // Earning money while overflowing reserve cap -> warn (amber)
    expect(
      evaluateTreasuryStatus(mockCountry({ treasury: 50000, goldReserveCap: 50000, weeklyBalance: 200 })).tone,
    ).toBe('warn');

    // Positive structural balance (+100) dragged negative by active construction (6.5 pts * £20 = £130) -> neutral
    const investing = mockCountry({
      weeklyBalance: 100,
      constructionPubPts: 6.5,
      constructionGovLen: 1,
      constructionQueue: [
        {
          stateId: 0,
          buildingId: 0,
          targetLevels: 1,
          progress: 0,
          totalCost: 100,
          progressPct: 0,
          fromPrivate: false,
        },
      ],
    });
    const invStatus = evaluateTreasuryStatus(investing);
    expect(invStatus.constructionSpend).toBe(130);
    expect(invStatus.effectiveNet).toBe(-30);
    expect(invStatus.structuralNet).toBe(100);
    expect(invStatus.tone).toBe('neutral');

    // Negative structural balance even with zero construction -> neg (red)
    expect(evaluateTreasuryStatus(mockCountry({ weeklyBalance: -150 })).tone).toBe('neg');
  });

  it('treats Command Economy construction cash spend as £0', () => {
    const cmd = mockCountry({
      isCommandEconomy: true,
      laws: [0, 0, 4, 0, 0, 0, 0],
      constructionGovLen: 3,
    });
    expect(estimateWeeklyStateConstructionSpend(cmd)).toBe(0);
  });

  it('inverts signs properly for bad vs good metrics and prices', () => {
    // Falling inflation / debt / unrest is GOOD (green); rising is BAD (red)
    expect(badMetricDeltaTone(-0.02)).toBe('pos');
    expect(badMetricDeltaTone(0.02)).toBe('neg');
    expect(goodMetricDeltaTone(10)).toBe('pos');
    expect(goodMetricDeltaTone(-10)).toBe('neg');

    // High inflation / unrest is neg, low is pos
    expect(badMetricTone(0.08, 0.03, 0.06, 0.015)).toBe('neg');
    expect(badMetricTone(0.01, 0.03, 0.06, 0.015)).toBe('pos');

    // High legitimacy is pos, low is neg
    expect(goodMetricTone(0.75, 0.65, 0.5, 0.4)).toBe('pos');
    expect(goodMetricTone(0.35, 0.65, 0.5, 0.4)).toBe('neg');

    // Scarcity (+35%) hurts player -> neg; surplus (-15%) helps buyers -> pos
    expect(priceDeltaTone(0.35)).toBe('neg');
    expect(priceDeltaTone(0.18)).toBe('warn');
    expect(priceDeltaTone(-0.15)).toBe('pos');
    expect(priceDeltaTone(0.02)).toBe('neutral');
  });

  it('formats signed money cleanly with typographic minus before currency symbol', () => {
    expect(fmtSignedMoney(-262, '£', '/wk')).toBe('−£262/wk');
    expect(fmtSignedMoney(906, '£', '/wk')).toBe('+£906/wk');
    expect(fmtSignedMoney(0, '£', '/wk')).toBe('£0/wk');
    expect(fmtSignedMoney(-0.2, '£', '/wk')).toBe('£0/wk');
    expect(fmtSignedMoney(-12500, '₠', '/wk')).toBe('−₠12.5k/wk');
    expect(fmtSignedMoney(Number.NaN)).toBe('£0');
  });
});
