import { describe, expect, it } from 'vitest';
import {
  PEACE_CLAUSES,
  PeaceTermFlag,
  WAR_GOAL_LABELS,
  WAR_GOALS,
  WarGoalId,
  getWarGoalLabel,
} from '../data/warGoals.ts';

describe('canonical war goals & peace terms', () => {
  it('matches Rust warfare.rs GOAL_* IDs strictly', () => {
    expect(WAR_GOALS.map((g) => g.id)).toEqual([
      WarGoalId.Humiliate,
      WarGoalId.StateCession,
      WarGoalId.Reparations,
      WarGoalId.OpenMarket,
      WarGoalId.CustomsUnion,
    ]);
    expect(WAR_GOAL_LABELS).toEqual([
      'Humiliate',
      'State Cession',
      'War Reparations',
      'Open Market',
      'Forced Customs Union',
    ]);
    expect(getWarGoalLabel(1)).toBe('State Cession');
    expect(getWarGoalLabel(3)).toBe('Open Market');
  });

  it('defines distinct positive peace clause bitmask flags', () => {
    let seen = 0;
    for (const c of PEACE_CLAUSES) {
      expect(c.flag & seen).toBe(0);
      expect(c.cost).toBeGreaterThan(0);
      seen |= c.flag;
    }
    expect(seen).toBe(
      PeaceTermFlag.Reparations |
        PeaceTermFlag.OpenMarket |
        PeaceTermFlag.CustomsUnion |
        PeaceTermFlag.Humiliate,
    );
  });
});
