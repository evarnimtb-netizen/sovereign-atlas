import { describe, expect, it } from 'vitest';
import { GameplayLoopTracker, type TrackerInput } from '../store/gameLoopTracker.ts';

function baseInput(overrides: Partial<TrackerInput> = {}): TrackerInput {
  return {
    nowMs: 1000,
    playerCountryId: 3,
    year: 1667,
    totalWeeks: 1,
    gdp: 100_000,
    prestige: 500,
    legitimacy: 60,
    techLevel: 0,
    laws: [0, 0, 0, 0],
    capitalStateId: 12,
    constructionQueue: [],
    activeLawEnactment: null,
    marketView: null,
    brewingCrises: [],
    ledgerView: null,
    getBuildingName: (id) => `Building ${id}`,
    getStateName: (id) => `State ${id}`,
    getGoodName: (id) => `Good ${id}`,
    getCountryName: (id) => `Country ${id}`,
    getLawLabel: (cat, opt) => `Law ${cat}.${opt}`,
    ...overrides,
  };
}

describe('GameplayLoopTracker', () => {
  it('stays silent on first snapshot and detects completed buildings with SFX cooldown', () => {
    const tracker = new GameplayLoopTracker();
    const first = tracker.update(
      baseInput({
        nowMs: 1000,
        totalWeeks: 1,
        constructionQueue: [
          {
            stateId: 12,
            buildingId: 10,
            targetLevels: 1,
            progress: 80,
            totalCost: 100,
            progressPct: 0.8,
            fromPrivate: false,
          },
        ],
      }),
    );
    expect(first.vfx).toHaveLength(0);
    expect(first.cards).toHaveLength(0);
    expect(first.playBuildSfx).toBe(false);

    const done = tracker.update(
      baseInput({
        nowMs: 2500,
        totalWeeks: 2,
        constructionQueue: [],
      }),
    );
    expect(done.vfx).toEqual([{ stateId: 12, kind: 'build', label: '+1 Building 10' }]);
    expect(done.playBuildSfx).toBe(true);

    // Queue another nearly-complete building and finish inside 1.2s cooldown
    tracker.update(
      baseInput({
        nowMs: 2600,
        totalWeeks: 3,
        constructionQueue: [
          {
            stateId: 15,
            buildingId: 9,
            targetLevels: 1,
            progress: 90,
            totalCost: 100,
            progressPct: 0.9,
            fromPrivate: false,
          },
        ],
      }),
    );
    const insideCooldown = tracker.update(
      baseInput({
        nowMs: 3000,
        totalWeeks: 4,
        constructionQueue: [],
      }),
    );
    expect(insideCooldown.vfx).toHaveLength(1);
    expect(insideCooldown.playBuildSfx).toBe(false);
  });

  it('emits Rival Overtake milestone card on upward GDP rank transition', () => {
    const tracker = new GameplayLoopTracker();
    tracker.update(
      baseInput({
        nowMs: 1000,
        totalWeeks: 1,
        ledgerView: {
          year: 1667,
          playerHistory: [],
          countries: [
            { countryId: 1, gdp: 200, prestige: 100, militaryPower: 100 } as never,
            { countryId: 2, gdp: 150, prestige: 90, militaryPower: 90 } as never,
            { countryId: 3, gdp: 120, prestige: 80, militaryPower: 80 } as never,
          ],
        },
      }),
    );

    const climb = tracker.update(
      baseInput({
        nowMs: 5000,
        totalWeeks: 2,
        ledgerView: {
          year: 1667,
          playerHistory: [],
          countries: [
            { countryId: 1, gdp: 200, prestige: 100, militaryPower: 100 } as never,
            { countryId: 2, gdp: 150, prestige: 90, militaryPower: 90 } as never,
            { countryId: 3, gdp: 170, prestige: 80, militaryPower: 80 } as never,
          ],
        },
      }),
    );
    expect(climb.cards.some((c) => c.title === 'Overtook Country 2 in GDP')).toBe(true);
    expect(climb.milestones.some((m) => m.kind === 'overtake')).toBe(true);
  });

  it('celebrates Crisis Comeback Momentum and Law Enactments', () => {
    const tracker = new GameplayLoopTracker();
    tracker.update(
      baseInput({
        nowMs: 1000,
        totalWeeks: 1,
        laws: [0, 0, 0, 0],
        activeLawEnactment: { categoryId: 2, optionId: 3 },
        brewingCrises: [
          {
            family: 1,
            kind: 2,
            stage: 2,
            title: 'Guild Strike',
            familyName: 'Labor',
            variantLabel: 'Walkout',
            reasonLabel: 'Wages',
            tension: 65,
            progress: 50,
            weeksLeft: 8,
          } as never,
        ],
      }),
    );

    const resolved = tracker.update(
      baseInput({
        nowMs: 9000,
        totalWeeks: 2,
        laws: [0, 0, 3, 0],
        activeLawEnactment: null,
        brewingCrises: [],
      }),
    );

    expect(resolved.cards.some((c) => c.kind === 'law' && c.detail.includes('Law 2.3'))).toBe(true);
    expect(resolved.cards.some((c) => c.kind === 'comeback' && c.title.includes('Guild Strike'))).toBe(true);
    expect(resolved.milestones).toHaveLength(2);
  });

  it('emits shortage relief and annual scorecard, and resets cleanly on country switch', () => {
    const tracker = new GameplayLoopTracker();
    tracker.update(
      baseInput({
        nowMs: 1000,
        year: 1667,
        totalWeeks: 51,
        gdp: 100_000,
        legitimacy: 60,
        marketView: {
          countryId: 3,
          avgMarketAccess: 1,
          avgShipCost: 1,
          routes: [],
          goods: [{ goodId: 3, price: 60, basePrice: 40, supply: 1, demand: 2, balance: -1, stockpile: 0, tariff: 0, imported: 0, exported: 0 }],
        },
      }),
    );

    const newYear = tracker.update(
      baseInput({
        nowMs: 4000,
        year: 1668,
        totalWeeks: 52,
        gdp: 108_000,
        legitimacy: 64,
        marketView: {
          countryId: 3,
          avgMarketAccess: 1,
          avgShipCost: 1,
          routes: [],
          goods: [{ goodId: 3, price: 42, basePrice: 40, supply: 2, demand: 2, balance: 0, stockpile: 0, tariff: 0, imported: 0, exported: 0 }],
        },
      }),
    );
    expect(newYear.cards.some((c) => c.kind === 'relief')).toBe(true);
    const yearCard = newYear.cards.find((c) => c.kind === 'year');
    expect(yearCard?.title).toBe('1667 Year in Review');
    expect(yearCard?.detail).toContain('GDP +8.0%');

    // Switching country must reset baselines and stay silent
    const switched = tracker.update(baseInput({ nowMs: 5000, playerCountryId: 7, totalWeeks: 53, techLevel: 9 }));
    expect(switched.cards).toHaveLength(0);
    expect(switched.vfx).toHaveLength(0);
  });
});
