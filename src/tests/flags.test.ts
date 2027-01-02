import { describe, expect, it } from 'vitest';
import { ASIA_POLITIES } from '../data/asiaPolities.ts';
import { WORLD_POLITIES } from '../data/worldPolities.ts';
import { COUNTRY_FLAGS, getRegimeFlagSpec, type FlagSpec } from '../data/flags.ts';
import { COUNTRIES_1667 } from '../data/scenario1667.ts';
import { COUNTRIES_1836 } from '../data/scenario1836.ts';

function sig(spec: FlagSpec): string {
  return `${spec.pattern}|${spec.colors.join(',')}|${spec.emblem}|${spec.hem}|${spec.trimAccent ?? ''}`;
}

const HEX_RE = /^#[0-9a-f]{6}$/i;

describe('Dynamic historical flags across all 398 global countries & regimes', () => {
  it('returns valid hex colors for every country across every governance law (0..8)', () => {
    expect(COUNTRY_FLAGS.length).toBe(398);
    expect(COUNTRIES_1667.length).toBe(398);
    for (const c of COUNTRY_FLAGS) {
      for (const law of [0, 1, 2, 3, 4, 5, 6, 7, 8]) {
        const spec = getRegimeFlagSpec(c.key, law, '1667', law === 4 ? 4 : 0);
        for (const col of spec.colors) {
          expect(col, `${c.key} law=${law} color=${col}`).toMatch(HEX_RE);
        }
        expect(spec.emblemColor, `${c.key} law=${law} emblemColor`).toMatch(HEX_RE);
      }
    }
  });

  it('changes flags distinctly between Monarchy, Republic, and Communist/Council for major powers', () => {
    const majors = [
      'france',
      'russia',
      'prussia',
      'austria',
      'spain',
      'england',
      'poland',
      'portugal',
      'savoy',
      'bavaria',
      'saxony',
      'venice',
    ];
    for (const key of majors) {
      const mon = sig(getRegimeFlagSpec(key, 0, '1667', 0));
      const rep = sig(getRegimeFlagSpec(key, 4, '1667', 1));
      const com = sig(getRegimeFlagSpec(key, 8, '1667', 4));
      const comAlt = sig(getRegimeFlagSpec(key, 4, '1667', 4));
      expect(rep, `${key}: monarchy vs republic`).not.toBe(mon);
      expect(com, `${key}: monarchy vs communist`).not.toBe(mon);
      expect(com, `${key}: republic vs communist`).not.toBe(rep);
      expect(comAlt, `${key}: council law=8 matches republic+state-directed`).toBe(com);
    }
  });

  it('gives distinct Communist/Council flags across major powers (never one generic banner)', () => {
    const keys = ['france', 'russia', 'prussia', 'austria', 'spain', 'england', 'poland', 'dutch', 'ottoman', 'sweden', 'bavaria', 'saxony'];
    const signatures = new Set(keys.map((k) => sig(getRegimeFlagSpec(k, 8, '1667', 4))));
    expect(signatures.size).toBe(keys.length);
  });

  it('uses historically accurate 1667 vs 1836 transitions for England, Spain, Netherlands, France, and Russia', () => {
    expect(getRegimeFlagSpec('france', 0, '1667').emblem).toBe('fleur_de_lis_field');
    expect(getRegimeFlagSpec('france', 4, '1667').pattern).toBe('v-tricolor');
    expect(getRegimeFlagSpec('russia', 0, '1667').colors[0]).toBe('#1c1b1a'); // Romanov black-yellow-white
    expect(getRegimeFlagSpec('russia', 4, '1667').colors).toEqual(['#f6f4ec', '#1d4ea2', '#be2628']);
    expect(getRegimeFlagSpec('england', 0, '1667').pattern).toBe('cross'); // St. George in 1667
    expect(getRegimeFlagSpec('england', 0, '1836').pattern).toBe('union-jack'); // Union Jack in 1836
    expect(getRegimeFlagSpec('spain', 0, '1667').pattern).toBe('saltire'); // Cross of Burgundy in 1667
    expect(getRegimeFlagSpec('spain', 2, '1836').pattern).toBe('fess'); // Rojigualda
    expect(getRegimeFlagSpec('dutch', 3, '1667').colors[0]).toBe('#e0701e'); // Prinsenvlag
    expect(getRegimeFlagSpec('dutch', 2, '1836').colors[0]).toBe('#ae1c28'); // Statenvlag
  });

  it('covers all 398 global countries (Europe + Asia + World) with zero missing or duplicate keys', () => {
    expect(COUNTRY_FLAGS.length).toBe(COUNTRIES_1667.length);
    expect(COUNTRIES_1667.length).toBe(398);
    expect(COUNTRIES_1836.length).toBe(398);

    const flagKeys = new Set(COUNTRY_FLAGS.map((f) => f.key));
    expect(flagKeys.size).toBe(398);

    for (let i = 0; i < 398; i++) {
      expect(COUNTRY_FLAGS[i].key, `index ${i} key mismatch`).toBe(COUNTRIES_1667[i].key);
      expect(flagKeys.has(COUNTRIES_1836[i].key), `missing 1836 key: ${COUNTRIES_1836[i].key}`).toBe(true);
    }

    for (const asia of ASIA_POLITIES) {
      expect(flagKeys.has(asia.key), `missing Asia key in COUNTRY_FLAGS: ${asia.key}`).toBe(true);
    }
    for (const wp of WORLD_POLITIES) {
      expect(flagKeys.has(wp.key), `missing World key in COUNTRY_FLAGS: ${wp.key}`).toBe(true);
    }

    // Spot-check historic 1836 Americas flag transitions
    expect(getRegimeFlagSpec('new_spain', 2, '1836').pattern).toBe('v-tricolor');
    expect(getRegimeFlagSpec('rio_de_janeiro', 2, '1836').pattern).toBe('lozenge');
    expect(getRegimeFlagSpec('rio_de_la_plata', 2, '1836').colors[0]).toBe('#74acdf');
    expect(getRegimeFlagSpec('chile', 2, '1836').pattern).toBe('h-bicolor');
  });
});
