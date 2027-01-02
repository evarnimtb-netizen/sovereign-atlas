import type { BookmarkId } from '../types/sim.ts';
import { ASIA_POLITIES } from './asiaPolities.ts';
import { WORLD_POLITIES, type WorldPolityMeta } from './worldPolities.ts';

export type GovernanceLawId = number;

export type FlagHem = 'pointed' | 'swallowtail' | 'triple-tongue';

export type FlagPatternKind =
  | 'solid'
  | 'h-bicolor'
  | 'v-bicolor'
  | 'h-tricolor'
  | 'v-tricolor'
  | 'fess'
  | 'cross'
  | 'nordic-cross'
  | 'greek-cross'
  | 'saltire'
  | 'union-jack'
  | 'bordered'
  | 'lozenge'
  | 'venice-gonfalon';

export type FlagEmblemKind =
  | 'none'
  | 'lion'
  | 'fleur'
  | 'fleur_de_lis'
  | 'fleur_de_lis_field'
  | 'gear_star'
  | 'crowned_eagle'
  | 'romanov_eagle'
  | 'polish_eagle'
  | 'republic_wreath'
  | 'eagle'
  | 'double-eagle'
  | 'crescent'
  | 'keys'
  | 'castle'
  | 'maltese'
  | 'crown-crosses'
  | 'medici'
  | 'libertas'
  | 'portugal-arms'
  | 'geneva-key-eagle'
  | 'crown'
  | 'escutcheon';

export type FlagCharge = FlagEmblemKind;

export interface FlagSpec {
  readonly pattern: FlagPatternKind;
  readonly colors: readonly [string, string, string];
  readonly emblem: FlagEmblemKind;
  readonly emblemColor: string;
  readonly hem: FlagHem;
  readonly identityStripe: string;
  /** Optional subtle border accent color (e.g., Bourbon gold trim on white field). */
  readonly trimAccent?: string;
  /** Optional parent flag rendered shrunk into the upper-left canton for dynamic daughter countries. */
  readonly cantonSpec?: FlagSpec;
}

export interface CountryFlagEntry {
  readonly countryId: number;
  readonly key: string;
  readonly default1667: FlagSpec;
  readonly modern1836?: FlagSpec;
  readonly republic?: FlagSpec;
}

/**
 * Parametric heraldry for all 28 playable European powers (`0..27`).
 * Zero external image assets — rendered crisp at any DPI via SVG in `CountryFlag.tsx`.
 */
export const COUNTRY_FLAGS: readonly CountryFlagEntry[] = [
  // 0: Republic of Venice
  {
    countryId: 0,
    key: 'venice',
    default1667: {
      pattern: 'venice-gonfalon',
      colors: ['#961d24', '#d8aa3c', '#2b5f70'],
      emblem: 'lion',
      emblemColor: '#e6bd4e',
      hem: 'triple-tongue',
      identityStripe: '#2f6f7e',
    },
  },
  // 1: Republic of Genoa
  {
    countryId: 1,
    key: 'genoa',
    default1667: {
      pattern: 'cross',
      colors: ['#f2ece0', '#a62126', '#d6a93e'],
      emblem: 'none',
      emblemColor: '#d6a93e',
      hem: 'triple-tongue',
      identityStripe: '#a84a3d',
    },
  },
  // 2: Dutch Republic (1667 Prinsenvlag Orange-White-Blue -> 1836 Statenvlag Red-White-Blue)
  {
    countryId: 2,
    key: 'dutch',
    default1667: {
      pattern: 'h-tricolor',
      colors: ['#e0701e', '#f5f2ea', '#24558f'],
      emblem: 'none',
      emblemColor: '#d8aa3c',
      hem: 'swallowtail',
      identityStripe: '#c47a2c',
    },
    modern1836: {
      pattern: 'h-tricolor',
      colors: ['#ae1c28', '#f5f2ea', '#21468b'],
      emblem: 'none',
      emblemColor: '#d8aa3c',
      hem: 'pointed',
      identityStripe: '#c47a2c',
    },
    republic: {
      pattern: 'h-tricolor',
      colors: ['#ae1c28', '#f5f2ea', '#21468b'],
      emblem: 'none',
      emblemColor: '#d8aa3c',
      hem: 'swallowtail',
      identityStripe: '#c47a2c',
    },
  },
  // 3: Kingdom of France (1667 Bourbon Ivory-White with Golden Fleurs-de-Lis -> 1836/Republic Tricolore)
  {
    countryId: 3,
    key: 'france',
    default1667: {
      pattern: 'solid',
      colors: ['#f6f1e1', '#d4a634', '#1f4482'],
      emblem: 'fleur_de_lis_field',
      emblemColor: '#d4a634',
      hem: 'pointed',
      identityStripe: '#3e5f8a',
      trimAccent: '#c99b2e',
    },
    modern1836: {
      pattern: 'v-tricolor',
      colors: ['#1c3f8a', '#f5f2e8', '#b82a2a'],
      emblem: 'none',
      emblemColor: '#d4a634',
      hem: 'pointed',
      identityStripe: '#3e5f8a',
    },
    republic: {
      pattern: 'v-tricolor',
      colors: ['#1c3f8a', '#f5f2e8', '#b82a2a'],
      emblem: 'none',
      emblemColor: '#d4a634',
      hem: 'pointed',
      identityStripe: '#3e5f8a',
    },
  },
  // 4: Kingdom of England / Great Britain (1667 St. George -> 1836 Union Jack)
  {
    countryId: 4,
    key: 'england',
    default1667: {
      pattern: 'cross',
      colors: ['#f2ece0', '#af2228', '#d8aa3c'],
      emblem: 'none',
      emblemColor: '#d8aa3c',
      hem: 'pointed',
      identityStripe: '#8f343c',
    },
    modern1836: {
      pattern: 'union-jack',
      colors: ['#1a3163', '#f2ece0', '#b22228'],
      emblem: 'none',
      emblemColor: '#d8aa3c',
      hem: 'pointed',
      identityStripe: '#8f343c',
    },
  },
  // 5: Kingdom of Spain (1667 Cross of Burgundy -> 1836 Rojigualda)
  {
    countryId: 5,
    key: 'spain',
    default1667: {
      pattern: 'saltire',
      colors: ['#f2ece0', '#a62224', '#d8aa3c'],
      emblem: 'crown',
      emblemColor: '#d8aa3c',
      hem: 'pointed',
      identityStripe: '#b8933d',
    },
    modern1836: {
      pattern: 'fess',
      colors: ['#a82226', '#dfb138', '#a82226'],
      emblem: 'escutcheon',
      emblemColor: '#8e1e22',
      hem: 'pointed',
      identityStripe: '#b8933d',
    },
  },
  // 6: Kingdom of Portugal
  {
    countryId: 6,
    key: 'portugal',
    default1667: {
      pattern: 'bordered',
      colors: ['#f2ece0', '#1f4a82', '#d8aa3c'],
      emblem: 'portugal-arms',
      emblemColor: '#1f4a82',
      hem: 'pointed',
      identityStripe: '#3e7a5a',
    },
    modern1836: {
      pattern: 'v-bicolor',
      colors: ['#1f4a82', '#f2ece0', '#d8aa3c'],
      emblem: 'portugal-arms',
      emblemColor: '#d8aa3c',
      hem: 'pointed',
      identityStripe: '#3e7a5a',
    },
  },
  // 7: Habsburg Monarchy (Austria) — Black-over-Gold with crisp outlined Imperial Eagle
  {
    countryId: 7,
    key: 'austria',
    default1667: {
      pattern: 'h-bicolor',
      colors: ['#1c1b1a', '#e2b638', '#9c2426'],
      emblem: 'double-eagle',
      emblemColor: '#1b1918',
      hem: 'pointed',
      identityStripe: '#c2a96b',
    },
  },
  // 8: Brandenburg-Prussia
  {
    countryId: 8,
    key: 'prussia',
    default1667: {
      pattern: 'fess',
      colors: ['#1d1e20', '#f2ece0', '#1d1e20'],
      emblem: 'crowned_eagle',
      emblemColor: '#1d1e20',
      hem: 'pointed',
      identityStripe: '#4a5568',
    },
  },
  // 9: Electorate of Bavaria
  {
    countryId: 9,
    key: 'bavaria',
    default1667: {
      pattern: 'lozenge',
      colors: ['#f2ece0', '#347ab5', '#d8aa3c'],
      emblem: 'none',
      emblemColor: '#d8aa3c',
      hem: 'pointed',
      identityStripe: '#5b84b1',
    },
  },
  // 10: Electorate of Saxony
  {
    countryId: 10,
    key: 'saxony',
    default1667: {
      pattern: 'h-bicolor',
      colors: ['#f2ece0', '#2d6e42', '#d8aa38'],
      emblem: 'crown',
      emblemColor: '#d8aa38',
      hem: 'pointed',
      identityStripe: '#6b7f52',
    },
  },
  // 11: Kingdom of Sweden
  {
    countryId: 11,
    key: 'sweden',
    default1667: {
      pattern: 'nordic-cross',
      colors: ['#1f558c', '#e2b63c', '#1f558c'],
      emblem: 'none',
      emblemColor: '#e2b63c',
      hem: 'swallowtail',
      identityStripe: '#486b94',
    },
  },
  // 12: Denmark-Norway
  {
    countryId: 12,
    key: 'denmark',
    default1667: {
      pattern: 'nordic-cross',
      colors: ['#a8242a', '#f2ece0', '#a8242a'],
      emblem: 'none',
      emblemColor: '#f2ece0',
      hem: 'swallowtail',
      identityStripe: '#9c4347',
    },
  },
  // 13: Polish-Lithuanian Commonwealth (1667 Crimson-White-Crimson Royal Triband -> Republic White-over-Crimson)
  {
    countryId: 13,
    key: 'poland',
    default1667: {
      pattern: 'fess',
      colors: ['#b81e30', '#f5f2ea', '#b81e30'],
      emblem: 'polish_eagle',
      emblemColor: '#f6f4ee',
      hem: 'pointed',
      identityStripe: '#9a4c6e',
    },
    republic: {
      pattern: 'h-bicolor',
      colors: ['#f5f2ea', '#c22034', '#d8aa3c'],
      emblem: 'none',
      emblemColor: '#d8aa3c',
      hem: 'pointed',
      identityStripe: '#9a4c6e',
    },
  },
  // 14: Tsardom / Empire of Russia — 1667/Absolutist Romanov Black-Yellow-White Imperial Banner;
  //     1836 Constitutional White-Blue-Red + Eagle; Republic clean White-Blue-Red Tricolor!
  {
    countryId: 14,
    key: 'russia',
    default1667: {
      pattern: 'h-tricolor',
      colors: ['#1c1b1a', '#e6b830', '#f6f4ec'],
      emblem: 'romanov_eagle',
      emblemColor: '#1c1b1a',
      hem: 'pointed',
      identityStripe: '#496b4e',
    },
    modern1836: {
      pattern: 'h-tricolor',
      colors: ['#f6f4ec', '#1d4ea2', '#be2628'],
      emblem: 'romanov_eagle',
      emblemColor: '#1c1b1a',
      hem: 'pointed',
      identityStripe: '#496b4e',
    },
    republic: {
      pattern: 'h-tricolor',
      colors: ['#f6f4ec', '#1d4ea2', '#be2628'],
      emblem: 'none',
      emblemColor: '#e2b642',
      hem: 'pointed',
      identityStripe: '#496b4e',
    },
  },
  // 15: Ottoman Empire — Deep Imperial Crimson with crisp White Crescent & Star
  {
    countryId: 15,
    key: 'ottoman',
    default1667: {
      pattern: 'solid',
      colors: ['#b51d25', '#e4bc4e', '#235e44'],
      emblem: 'crescent',
      emblemColor: '#f8f5ec',
      hem: 'pointed',
      identityStripe: '#587f68',
    },
  },
  // 16: Papal States
  {
    countryId: 16,
    key: 'papal',
    default1667: {
      pattern: 'v-bicolor',
      colors: ['#dfb13a', '#f2ece0', '#a6262a'],
      emblem: 'keys',
      emblemColor: '#8c6522',
      hem: 'pointed',
      identityStripe: '#8d7c66',
    },
  },
  // 17: Duchy of Savoy / Piedmont-Sardinia
  {
    countryId: 17,
    key: 'savoy',
    default1667: {
      pattern: 'cross',
      colors: ['#a6252b', '#f2ece0', '#2b5588'],
      emblem: 'none',
      emblemColor: '#f2ece0',
      hem: 'pointed',
      identityStripe: '#657d99',
    },
    modern1836: {
      pattern: 'bordered',
      colors: ['#244c84', '#a6252b', '#f2ece0'],
      emblem: 'escutcheon',
      emblemColor: '#f2ece0',
      hem: 'pointed',
      identityStripe: '#657d99',
    },
  },
  // 18: Swiss Confederacy
  {
    countryId: 18,
    key: 'switzerland',
    default1667: {
      pattern: 'greek-cross',
      colors: ['#b0252a', '#f2ece0', '#b0252a'],
      emblem: 'none',
      emblemColor: '#f2ece0',
      hem: 'swallowtail',
      identityStripe: '#8b5a5a',
    },
  },
  // 19: Republic of Ragusa (Dubrovnik) — Authentic White field with Crimson border & LIBERTAS
  {
    countryId: 19,
    key: 'ragusa',
    default1667: {
      pattern: 'bordered',
      colors: ['#f5f0e4', '#9e1f26', '#d8aa3c'],
      emblem: 'libertas',
      emblemColor: '#1c3b6b',
      hem: 'triple-tongue',
      identityStripe: '#3f6e6e',
    },
  },
  // 20: Free City of Hamburg
  {
    countryId: 20,
    key: 'hamburg',
    default1667: {
      pattern: 'solid',
      colors: ['#a4272a', '#f2ece0', '#d8aa3c'],
      emblem: 'castle',
      emblemColor: '#f2ece0',
      hem: 'triple-tongue',
      identityStripe: '#9c5243',
    },
  },
  // 21: Free City of Lubeck
  {
    countryId: 21,
    key: 'lubeck',
    default1667: {
      pattern: 'h-bicolor',
      colors: ['#f2ece0', '#a4272a', '#1e1d1c'],
      emblem: 'double-eagle',
      emblemColor: '#1e1d1c',
      hem: 'triple-tongue',
      identityStripe: '#a3643d',
    },
  },
  // 22: Grand Duchy of Tuscany
  {
    countryId: 22,
    key: 'tuscany',
    default1667: {
      pattern: 'bordered',
      colors: ['#f2ece0', '#a82a2a', '#d8aa3c'],
      emblem: 'medici',
      emblemColor: '#b0262a',
      hem: 'swallowtail',
      identityStripe: '#b67448',
    },
  },
  // 23: Free City of Frankfurt
  {
    countryId: 23,
    key: 'frankfurt',
    default1667: {
      pattern: 'solid',
      colors: ['#a4272c', '#f2ece0', '#dfb13a'],
      emblem: 'eagle',
      emblemColor: '#f2ece0',
      hem: 'pointed',
      identityStripe: '#8f6c82',
    },
  },
  // 24: Free City of Danzig
  {
    countryId: 24,
    key: 'danzig',
    default1667: {
      pattern: 'solid',
      colors: ['#a2242c', '#f2ece0', '#e0b43e'],
      emblem: 'crown-crosses',
      emblemColor: '#f2ece0',
      hem: 'swallowtail',
      identityStripe: '#5f6f7f',
    },
  },
  // 25: Republic of Lucca
  {
    countryId: 25,
    key: 'lucca',
    default1667: {
      pattern: 'h-bicolor',
      colors: ['#f2ece0', '#a4272d', '#d8aa3c'],
      emblem: 'libertas',
      emblemColor: '#d8aa3c',
      hem: 'swallowtail',
      identityStripe: '#9e7c5a',
    },
  },
  // 26: Republic of Geneva
  {
    countryId: 26,
    key: 'geneva',
    default1667: {
      pattern: 'v-bicolor',
      colors: ['#dfb038', '#a6252b', '#1d1d1d'],
      emblem: 'geneva-key-eagle',
      emblemColor: '#1d1d1d',
      hem: 'swallowtail',
      identityStripe: '#735a7e',
    },
  },
  // 27: Knights of Malta
  {
    countryId: 27,
    key: 'malta',
    default1667: {
      pattern: 'solid',
      colors: ['#9e1f26', '#f2ece0', '#d8aa3c'],
      emblem: 'maltese',
      emblemColor: '#f2ece0',
      hem: 'swallowtail',
      identityStripe: '#8e3b3e',
    },
  },
  // 28..92: 65 Asian polities (parametric SVG heraldry — zero external image assets)
  ...ASIA_POLITIES.map((p, idx): CountryFlagEntry => {
    const pattern: FlagPatternKind =
      p.flagMotif === 'stripes' ? 'h-tricolor'
      : p.flagMotif === 'tri' ? 'v-tricolor'
      : p.flagMotif === 'chevron' ? 'h-bicolor'
      : p.flagMotif === 'diamond' ? 'lozenge'
      : 'bordered';
    const emblem: FlagEmblemKind =
      p.flagMotif === 'crescent' ? 'crescent'
      : p.flagMotif === 'lion' ? 'lion'
      : p.flagMotif === 'dragon' ? 'double-eagle'
      : p.flagMotif === 'sun' ? 'gear_star'
      : p.flagMotif === 'star' ? 'gear_star'
      : p.flagMotif === 'lotus' ? 'fleur'
      : p.flagMotif === 'wheel' ? 'republic_wreath'
      : p.flagMotif === 'sword' ? 'crown'
      : 'none';
    const hem: FlagHem = p.region === 'se_asia_maritime' || p.region === 'east_asia' ? 'swallowtail' : 'pointed';
    return {
      countryId: 28 + idx,
      key: p.key,
      default1667: {
        pattern,
        colors: [p.flagPrimary, p.flagSecondary, p.flagAccent],
        emblem,
        emblemColor: p.flagSecondary,
        hem,
        identityStripe: p.color,
        trimAccent: p.flagAccent,
      },
    };
  }),
  // 93..397: 305 global polities across Africa, Americas & Oceania (parametric SVG heraldry)
  ...WORLD_POLITIES.map((p: WorldPolityMeta, idx: number): CountryFlagEntry => {
    const pattern: FlagPatternKind =
      p.flagMotif === 'stripes' ? 'h-tricolor'
      : p.flagMotif === 'tri' ? 'v-tricolor'
      : p.flagMotif === 'chevron' ? 'h-bicolor'
      : p.flagMotif === 'diamond' ? 'lozenge'
      : p.flagMotif === 'lion' || p.flagMotif === 'star' ? 'solid'
      : 'bordered';
    const emblem: FlagEmblemKind =
      p.flagMotif === 'crescent' ? 'crescent'
      : p.flagMotif === 'lion' ? 'lion'
      : p.flagMotif === 'dragon' ? 'double-eagle'
      : p.flagMotif === 'sun' ? 'gear_star'
      : p.flagMotif === 'star' ? 'gear_star'
      : p.flagMotif === 'lotus' ? 'fleur'
      : p.flagMotif === 'wheel' ? 'republic_wreath'
      : p.flagMotif === 'sword' ? 'crown'
      : 'none';
    const hem: FlagHem =
      p.continent === 'oceania' ? 'swallowtail'
      : p.region === 'west_africa' || p.region === 'east_africa' ? 'swallowtail'
      : 'pointed';

    // Authentic 1836 national flag transitions for major independent Americas polities
    let modern1836: FlagSpec | undefined;
    switch (p.key) {
      case 'new_spain': // Republic of Mexico (green-white-red vertical tricolor + eagle)
        modern1836 = {
          pattern: 'v-tricolor',
          colors: ['#006847', '#f5f2ea', '#ce1126'],
          emblem: 'eagle',
          emblemColor: '#7d5228',
          hem: 'pointed',
          identityStripe: p.color,
        };
        break;
      case 'rio_de_janeiro': // Empire of Brazil (emerald green + gold lozenge + crown)
        modern1836 = {
          pattern: 'lozenge',
          colors: ['#1e7a42', '#e5c13e', '#1c4488'],
          emblem: 'crown',
          emblemColor: '#1c4488',
          hem: 'pointed',
          identityStripe: p.color,
        };
        break;
      case 'rio_de_la_plata': // Argentine Confederation (celeste-white-celeste + Sun of May)
        modern1836 = {
          pattern: 'h-tricolor',
          colors: ['#74acdf', '#f6f4ee', '#74acdf'],
          emblem: 'gear_star',
          emblemColor: '#d9a426',
          hem: 'pointed',
          identityStripe: p.color,
        };
        break;
      case 'new_granada': // Republic of New Granada / Colombia (yellow-blue-red)
        modern1836 = {
          pattern: 'h-tricolor',
          colors: ['#e8bd2e', '#1c3e8a', '#b5222a'],
          emblem: 'none',
          emblemColor: '#e8bd2e',
          hem: 'pointed',
          identityStripe: p.color,
        };
        break;
      case 'venezuela': // Republic of Venezuela (yellow-blue-red + star)
        modern1836 = {
          pattern: 'h-tricolor',
          colors: ['#e8bd2e', '#1c3e8a', '#b5222a'],
          emblem: 'gear_star',
          emblemColor: '#f5f2ea',
          hem: 'pointed',
          identityStripe: p.color,
        };
        break;
      case 'chile': // Republic of Chile (white-over-red bicolor + Lone Star)
        modern1836 = {
          pattern: 'h-bicolor',
          colors: ['#f5f2ea', '#b82428', '#1c3f8a'],
          emblem: 'gear_star',
          emblemColor: '#1c3f8a',
          hem: 'pointed',
          identityStripe: p.color,
        };
        break;
      case 'peru': // Republic of Peru (red-white-red vertical tricolor)
        modern1836 = {
          pattern: 'v-tricolor',
          colors: ['#b81e28', '#f5f2ea', '#b81e28'],
          emblem: 'republic_wreath',
          emblemColor: '#2f6a44',
          hem: 'pointed',
          identityStripe: p.color,
        };
        break;
      case 'saint_domingue': // Republic of Haiti (blue-over-red horizontal bicolor)
        modern1836 = {
          pattern: 'h-bicolor',
          colors: ['#1c3c84', '#b52028', '#e5bc54'],
          emblem: 'escutcheon',
          emblemColor: '#f5f2ea',
          hem: 'pointed',
          identityStripe: p.color,
        };
        break;
      case 'paraguay': // Republic of Paraguay (red-white-blue horizontal tricolor)
        modern1836 = {
          pattern: 'h-tricolor',
          colors: ['#b82428', '#f5f2ea', '#1c3f8a'],
          emblem: 'gear_star',
          emblemColor: '#d9a426',
          hem: 'pointed',
          identityStripe: p.color,
        };
        break;
      case 'banda_oriental': // Republic of Uruguay (blue-white stripes + golden sun)
        modern1836 = {
          pattern: 'h-tricolor',
          colors: ['#f5f2ea', '#1c4f9a', '#f5f2ea'],
          emblem: 'gear_star',
          emblemColor: '#d9a426',
          hem: 'pointed',
          identityStripe: p.color,
        };
        break;
      case 'texas': // Republic of Texas (blue-red + Lone Star)
        modern1836 = {
          pattern: 'v-bicolor',
          colors: ['#1c356e', '#b82428', '#f5f2ea'],
          emblem: 'gear_star',
          emblemColor: '#f5f2ea',
          hem: 'pointed',
          identityStripe: p.color,
        };
        break;
    }

    return {
      countryId: 28 + ASIA_POLITIES.length + idx,
      key: p.key,
      default1667: {
        pattern,
        colors: [p.flagPrimary, p.flagSecondary, p.flagAccent],
        emblem,
        emblemColor: p.flagSecondary,
        hem,
        identityStripe: p.color,
        trimAccent: p.flagAccent,
      },
      ...(modern1836 ? { modern1836 } : {}),
    };
  }),
] as const;

const KEY_ALIASES: Readonly<Record<string, string>> = {
  FRA: 'france',
  RUS: 'russia',
  PRU: 'prussia',
  AUT: 'austria',
  SPA: 'spain',
  GBR: 'england',
  ENG: 'england',
  TUR: 'ottoman',
  OTT: 'ottoman',
  POL: 'poland',
  SWE: 'sweden',
  NED: 'dutch',
  HOL: 'dutch',
  VEN: 'venice',
  GEN: 'genoa',
  PAP: 'papal',
  BAV: 'bavaria',
  SAX: 'saxony',
  SAR: 'savoy',
  SAV: 'savoy',
  NAP: 'spain',
  POR: 'portugal',
  DEN: 'denmark',
  SWI: 'switzerland',
  RAG: 'ragusa',
  HAM: 'hamburg',
  LUB: 'lubeck',
  TUS: 'tuscany',
  FRK: 'frankfurt',
  DNZ: 'danzig',
  LUC: 'lucca',
  GNV: 'geneva',
  MLT: 'malta',
};

const ENTRY_BY_KEY: ReadonlyMap<string, CountryFlagEntry> = new Map(
  COUNTRY_FLAGS.map((e) => [e.key, e]),
);

function resolveEntry(countryKeyOrId: string | number): CountryFlagEntry {
  if (typeof countryKeyOrId === 'number') {
    return COUNTRY_FLAGS[countryKeyOrId] ?? COUNTRY_FLAGS[0];
  }
  const upper = countryKeyOrId.trim().toUpperCase();
  const alias = KEY_ALIASES[upper];
  if (alias) {
    return ENTRY_BY_KEY.get(alias) ?? COUNTRY_FLAGS[0];
  }
  return ENTRY_BY_KEY.get(countryKeyOrId.trim().toLowerCase()) ?? COUNTRY_FLAGS[0];
}

function stripPolityPrefix(countryName: string): string {
  const trimmed = countryName.trim();
  const special: Record<string, string> = {
    'Dutch Republic': 'Netherlands',
    'Swiss Confederacy': 'Switzerland',
    'Habsburg Monarchy': 'Austria',
    'Habsburg Empire': 'Austria',
    'Ottoman Empire': 'Ottoman Realm',
    'Papal States': 'Rome',
    'Polish-Lithuanian Commonwealth': 'Poland-Lithuania',
    'Brandenburg-Prussia': 'Prussia',
    'Denmark-Norway': 'Denmark-Norway',
    'United Kingdom of Great Britain': 'Great Britain',
    'July Monarchy of France': 'France',
  };
  if (special[trimmed]) return special[trimmed];
  return trimmed
    .replace(
      /^(Most Serene Republic of |United Kingdom of |Grand Duchy of |Constitutional Kingdom of |People's Council of |Free City of |Republic of |Kingdom of |Electorate of |Duchy of |Tsardom of |Empire of |Knights of |Holy Realm of )/i,
      '',
    )
    .trim();
}

/**
 * 100% Universal Dynamic Realm Title generator driven strictly by `laws[0]` Governance Law
 * (and optional Great Power / Merchant Hub / State-Directed economy context).
 * `laws[0]` indices from `src/data/politics.ts`:
 *   0 = Absolutist Monarchy, 1 = Estate Monarchy, 2 = Constitutional Monarchy,
 *   3 = Merchant Oligarchy, 4 = Parliamentary Republic (or Council Republic when State-Directed).
 */
export function getDynamicRealmTitle(
  countryName: string,
  governanceLaw: GovernanceLawId,
  isGreatPower = false,
  isMerchantHub = false,
  isStateDirected = false,
): { fullTitle: string; governmentLabel: string } {
  const base = stripPolityPrefix(countryName);
  switch (governanceLaw) {
    case 0:
      return {
        fullTitle: isGreatPower ? `Empire of ${base}` : `Kingdom of ${base}`,
        governmentLabel: isGreatPower ? 'Imperial Autocracy' : 'Absolutist Monarchy',
      };
    case 1:
      return {
        fullTitle: `Kingdom of ${base}`,
        governmentLabel: 'Estate Monarchy',
      };
    case 2:
      return {
        fullTitle: isGreatPower ? `Constitutional Empire of ${base}` : `Kingdom of ${base}`,
        governmentLabel: 'Constitutional Monarchy',
      };
    case 3:
      return {
        fullTitle: isMerchantHub && /^venice$/i.test(base)
          ? `Most Serene Republic of ${base}`
          : /republic|confederation|free city/i.test(countryName)
            ? countryName
            : `Merchant Republic of ${base}`,
        governmentLabel: isMerchantHub && /^venice$/i.test(base) ? 'Serene Republic' : 'Merchant Oligarchy',
      };
    case 4:
      if (isStateDirected) {
        return {
          fullTitle: `People's Council of ${base}`,
          governmentLabel: "People's Council",
        };
      }
      return {
        fullTitle: `Republic of ${base}`,
        governmentLabel: 'Parliamentary Republic',
      };
    case 5:
      return {
        fullTitle: base === 'Poland-Lithuania' ? 'Polish-Lithuanian Commonwealth' : `Commonwealth of ${base}`,
        governmentLabel: 'Noble Commonwealth (Sejm)',
      };
    case 6:
      return {
        fullTitle: /^venice$/i.test(base)
          ? `Most Serene Republic of ${base}`
          : /republic|confederation|free city/i.test(countryName)
            ? countryName
            : `Merchant Republic of ${base}`,
        governmentLabel: /^venice$/i.test(base) ? 'Serene Doge & Council of Ten' : 'Merchant Republic',
      };
    case 7:
      return {
        fullTitle: `Directorate of ${base}`,
        governmentLabel: 'Technocratic Directorate',
      };
    case 8:
      return {
        fullTitle: `Council Commune of ${base}`,
        governmentLabel: 'Syndicalist Council Commune',
      };
    default:
      return {
        fullTitle: `Realm of ${base}`,
        governmentLabel: 'Sovereign Realm',
      };
  }
}

/**
 * Resolves a country's dynamic flag from its current Governance Law (`laws[0]`) and optional
 * Economic System (`laws[2] === 4` -> Revolutionary Vanguard Council banner).
 * Guarantees that changing `laws[0]` ALWAYS visibly updates the nation's flag cleanly!
 */
export function getRegimeFlagSpec(
  countryKeyOrId: string | number,
  governanceLaw?: GovernanceLawId,
  bookmark: BookmarkId = '1667',
  econLaw?: number,
): FlagSpec {
  const entry = resolveEntry(countryKeyOrId);
  const base =
    bookmark === '1836' && entry.modern1836 ? entry.modern1836 : entry.default1667;

  if (governanceLaw === undefined) {
    return base;
  }

  const isCouncil = (governanceLaw === 4 && econLaw === 4) || governanceLaw === 8;
  if (isCouncil) {
    // Historically distinct Council / Communist / Revolutionary Commune banners per realm!
    // Never collapses France, Russia, Spain, Germany, Britain, Poland, or Ottomans into one generic flag.
    switch (entry.key) {
      case 'france':
        // Paris Commune (1871) crimson standard with subtle Republican blue trim & golden gear-star
        return {
          pattern: 'solid',
          colors: ['#9e1c20', '#f2cc60', '#1c3f8a'],
          emblem: 'gear_star',
          emblemColor: '#f2cc60',
          hem: 'pointed',
          identityStripe: '#3e5f8a',
          trimAccent: '#1c3f8a',
        };
      case 'russia':
        // RSFSR / Soviet Union iconic crimson field with gold star & gear
        return {
          pattern: 'solid',
          colors: ['#b0171d', '#f4cb42', '#b0171d'],
          emblem: 'gear_star',
          emblemColor: '#f4cb42',
          hem: 'pointed',
          identityStripe: '#496b4e',
          trimAccent: '#d9aa2b',
        };
      case 'spain':
        // Republican-Socialist / CNT-aligned Red-Gold-Purple tricolor with golden gear-star
        return {
          pattern: 'h-tricolor',
          colors: ['#a81e24', '#dfb138', '#5e2b6e'],
          emblem: 'gear_star',
          emblemColor: '#f4cb42',
          hem: 'pointed',
          identityStripe: '#b8933d',
        };
      case 'prussia':
        // Spartacist / German Council Republic: crimson-black-gold horizontal tricolor with golden gear-star
        return {
          pattern: 'h-tricolor',
          colors: ['#9e1b20', '#1d1e20', '#dfb138'],
          emblem: 'gear_star',
          emblemColor: '#f4cb42',
          hem: 'pointed',
          identityStripe: '#4a5568',
        };
      case 'austria':
        // Austrian Workers' Council: deep red-white-red with central golden gear-star
        return {
          pattern: 'fess',
          colors: ['#a61c22', '#f4efe2', '#a61c22'],
          emblem: 'gear_star',
          emblemColor: '#a61c22',
          hem: 'pointed',
          identityStripe: '#c2a96b',
        };
      case 'poland':
        // Polish Workers' Council: iconic white-over-crimson with crimson-gold gear-star
        return {
          pattern: 'h-bicolor',
          colors: ['#f5f2ea', '#b51c26', '#f2cc60'],
          emblem: 'gear_star',
          emblemColor: '#d9382e',
          hem: 'pointed',
          identityStripe: '#9a4c6e',
        };
      case 'england':
        // British Socialist Commonwealth: crimson banner with Chartist emerald trim & golden gear-star
        return {
          pattern: 'solid',
          colors: ['#9c1920', '#f4cb42', '#1d5c3a'],
          emblem: 'gear_star',
          emblemColor: '#f4cb42',
          hem: 'pointed',
          identityStripe: '#8f343c',
          trimAccent: '#1d5c3a',
        };
      case 'dutch':
        // Batavian / Dutch Workers' Council: crimson with cobalt-blue trim
        return {
          pattern: 'h-tricolor',
          colors: ['#ae1c28', '#f5f2ea', '#21468b'],
          emblem: 'gear_star',
          emblemColor: '#d9382e',
          hem: 'pointed',
          identityStripe: '#c47a2c',
        };
      case 'savoy':
      case 'papal':
      case 'tuscany':
      case 'venice':
      case 'genoa':
      case 'lucca':
        // Italian Biennio Rosso Socialist Republic: crimson-trimmed green-white-red or crimson with green border
        return {
          pattern: 'v-tricolor',
          colors: ['#1e683e', '#f4efe2', '#a81c22'],
          emblem: 'gear_star',
          emblemColor: '#b51c26',
          hem: 'pointed',
          identityStripe: base.identityStripe,
        };
      case 'ottoman':
        // Anatolian People's Republic: deep crimson with white crescent & gold trim
        return {
          pattern: 'solid',
          colors: ['#aa1a20', '#f6f2e8', '#e6ba46'],
          emblem: 'crescent',
          emblemColor: '#f6f2e8',
          hem: 'pointed',
          identityStripe: '#587f68',
          trimAccent: '#e6ba46',
        };
      case 'sweden':
      case 'denmark':
        // Nordic Socialist Standard: crimson with realm identity trim & golden gear-star
        return {
          pattern: 'nordic-cross',
          colors: ['#9e1c20', entry.key === 'sweden' ? '#e6ba46' : '#f5f2ea', '#9e1c20'],
          emblem: 'gear_star',
          emblemColor: entry.key === 'sweden' ? '#f5f2ea' : '#f2cc60',
          hem: 'pointed',
          identityStripe: base.identityStripe,
        };
      case 'portugal':
        return {
          pattern: 'v-bicolor',
          colors: ['#1e663e', '#a81e24', '#f4cb42'],
          emblem: 'gear_star',
          emblemColor: '#f4cb42',
          hem: 'pointed',
          identityStripe: '#3e7a5a',
        };
      case 'bavaria':
        // 1919 Bavarian Soviet Republic: crimson banner with sky-blue trim
        return {
          pattern: 'solid',
          colors: ['#9e1c20', '#f2cc60', '#347ab5'],
          emblem: 'gear_star',
          emblemColor: '#f2cc60',
          hem: 'pointed',
          identityStripe: '#5b84b1',
          trimAccent: '#347ab5',
        };
      case 'saxony':
        return {
          pattern: 'h-bicolor',
          colors: ['#9e1c20', '#2d6e42', '#f2cc60'],
          emblem: 'gear_star',
          emblemColor: '#f2cc60',
          hem: 'pointed',
          identityStripe: '#6b7f52',
        };
      default:
        return {
          pattern: 'solid',
          colors: ['#9e1c1c', '#e6ba46', base.identityStripe],
          emblem: 'gear_star',
          emblemColor: '#f2cc60',
          hem: 'pointed',
          identityStripe: base.identityStripe,
          trimAccent: base.identityStripe,
        };
    }
  }

  // Esoteric historical governance laws (5 = Noble Sejm, 6 = Serene Doge & Council of Ten, 7 = Technocratic Directorate)
  if (governanceLaw === 5) {
    // Aristocratic Commonwealth (e.g. Polish-Lithuanian Sejm): retain noble royal standard
    return entry.default1667;
  }
  if (governanceLaw === 6) {
    // Serene Mercantile Oligarchy (e.g. Venetian Doge & Council of Ten): retain historic serene banner
    return {
      ...entry.default1667,
      hem: entry.default1667.hem === 'pointed' ? 'swallowtail' : entry.default1667.hem,
    };
  }
  if (governanceLaw === 7) {
    // Technocratic Directorate: industrial slate-indigo geometric standard with brass compass/wreath
    return {
      pattern: 'fess',
      colors: ['#1e3550', '#d8b468', '#1e3550'],
      emblem: 'republic_wreath',
      emblemColor: '#1e3550',
      hem: base.hem,
      identityStripe: base.identityStripe,
    };
  }

  const key = entry.key;

  // Authentic regime-specific variants for major European powers
  if (key === 'france') {
    if (governanceLaw === 0) {
      // Bourbon Royal Standard: crisp ivory-white field with golden fleurs-de-lis!
      return {
        pattern: 'solid',
        colors: ['#f6f1e1', '#d4a634', '#1f4482'],
        emblem: 'fleur_de_lis_field',
        emblemColor: '#d4a634',
        hem: 'pointed',
        identityStripe: '#3e5f8a',
        trimAccent: '#c99b2e',
      };
    }
    if (governanceLaw === 1) {
      // Estate / Royal Azure with white cross & golden fleur-de-lis
      return {
        pattern: 'cross',
        colors: ['#1e3f7a', '#f6f1e1', '#d4a634'],
        emblem: 'fleur_de_lis',
        emblemColor: '#d4a634',
        hem: 'pointed',
        identityStripe: '#3e5f8a',
      };
    }
    // Constitutional Monarchy (July Monarchy), Oligarchy, or Parliamentary Republic -> Classic Tricolore!
    return {
      pattern: 'v-tricolor',
      colors: ['#1c3f8a', '#f5f2e8', '#b82a2a'],
      emblem: 'none',
      emblemColor: '#d4a634',
      hem: 'pointed',
      identityStripe: '#3e5f8a',
    };
  }

  if (key === 'russia') {
    if (governanceLaw === 0) {
      // Absolutist Romanov Empire (1858–1883 / Tsarist): Black-Yellow-White Imperial Tricolor + Double Eagle
      return {
        pattern: 'h-tricolor',
        colors: ['#1c1b1a', '#e6b830', '#f6f4ec'],
        emblem: 'romanov_eagle',
        emblemColor: '#1c1b1a',
        hem: 'pointed',
        identityStripe: '#496b4e',
      };
    }
    if (governanceLaw === 1) {
      // Estate / Petrine Monarchy: White-Blue-Red Ensign + Romanov Eagle
      return {
        pattern: 'h-tricolor',
        colors: ['#f6f4ec', '#1d4ea2', '#be2628'],
        emblem: 'romanov_eagle',
        emblemColor: '#1c1b1a',
        hem: 'pointed',
        identityStripe: '#496b4e',
      };
    }
    if (governanceLaw === 2) {
      // Constitutional Russian Monarchy: White-Blue-Red Tricolor with golden imperial crown
      return {
        pattern: 'h-tricolor',
        colors: ['#f6f4ec', '#1d4ea2', '#be2628'],
        emblem: 'crown',
        emblemColor: '#e2b642',
        hem: 'pointed',
        identityStripe: '#496b4e',
      };
    }
    // Civic / Parliamentary Republic: clean iconic White-Blue-Red tricolor
    return {
      pattern: 'h-tricolor',
      colors: ['#f6f4ec', '#1d4ea2', '#be2628'],
      emblem: 'none',
      emblemColor: '#e2b642',
      hem: 'pointed',
      identityStripe: '#496b4e',
    };
  }

  if (key === 'spain') {
    if (governanceLaw <= 1) {
      return entry.default1667; // Cross of Burgundy + Crown
    }
    if (governanceLaw === 2) {
      return entry.modern1836 ?? entry.default1667; // Rojigualda + Escutcheon
    }
    // Spanish Republic: Red-Gold-Purple tricolor!
    return {
      pattern: 'h-tricolor',
      colors: ['#a82226', '#dfb138', '#5e2b6e'],
      emblem: 'republic_wreath',
      emblemColor: '#6d1c22',
      hem: 'pointed',
      identityStripe: '#b8933d',
    };
  }

  if (key === 'england') {
    if (governanceLaw <= 2) {
      return base;
    }
    // British Commonwealth / Republic: St. George & Harp / Civic Wreath
    return {
      pattern: 'h-tricolor',
      colors: ['#a82226', '#f2ece0', '#1d5c3a'],
      emblem: 'republic_wreath',
      emblemColor: '#d4a634',
      hem: 'pointed',
      identityStripe: '#8f343c',
    };
  }

  if (key === 'prussia') {
    if (governanceLaw <= 2) {
      return entry.default1667; // Black-White-Black + Crowned Eagle
    }
    // Civic German / Prussian Republic: Black-Red-Gold tricolor!
    return {
      pattern: 'h-tricolor',
      colors: ['#1d1e20', '#a82428', '#dfb138'],
      emblem: 'none',
      emblemColor: '#dfb138',
      hem: 'pointed',
      identityStripe: '#4a5568',
    };
  }

  if (key === 'austria') {
    if (governanceLaw <= 2) {
      return entry.default1667; // Habsburg Black-Gold + Double Eagle
    }
    // Austrian Republic: Red-White-Red fess
    return {
      pattern: 'fess',
      colors: ['#a8242a', '#f4efe2', '#a8242a'],
      emblem: 'none',
      emblemColor: '#d8aa38',
      hem: 'pointed',
      identityStripe: '#c2a96b',
    };
  }

  if (key === 'portugal') {
    if (governanceLaw <= 2) {
      return base;
    }
    // Portuguese Republic: Green-Red vertical bicolor
    return {
      pattern: 'v-bicolor',
      colors: ['#1e663e', '#a82226', '#dfb138'],
      emblem: 'portugal-arms',
      emblemColor: '#dfb138',
      hem: 'pointed',
      identityStripe: '#3e7a5a',
    };
  }

  if (key === 'poland') {
    if (governanceLaw <= 2) {
      return entry.default1667;
    }
    return entry.republic ?? {
      pattern: 'h-bicolor',
      colors: ['#f2ece0', '#a62634', '#d8aa3c'],
      emblem: 'none',
      emblemColor: '#d8aa3c',
      hem: 'pointed',
      identityStripe: '#9a4c6e',
    };
  }

  if (key === 'dutch') {
    if (bookmark === '1667' && governanceLaw === 3) {
      // Historic 1667 Dutch Republic Prinsenvlag (Orange-White-Blue)
      return entry.default1667;
    }
    if (governanceLaw <= 1) {
      // Royal House of Orange (Prinsenvlag + Crown)
      return {
        pattern: 'h-tricolor',
        colors: ['#e0701e', '#f5f2ea', '#24558f'],
        emblem: 'crown',
        emblemColor: '#e0b43e',
        hem: 'pointed',
        identityStripe: '#c47a2c',
      };
    }
    // 1836 Kingdom of the Netherlands (Statenvlag Red-White-Blue) or Republic
    return entry.modern1836 ?? entry.republic ?? entry.default1667;
  }

  if (key === 'ottoman') {
    if (governanceLaw <= 2) {
      return entry.default1667;
    }
    // Republic: crisp crimson-white crescent without imperial gold trim
    return {
      pattern: 'solid',
      colors: ['#b01e24', '#f4efe4', '#b01e24'],
      emblem: 'crescent',
      emblemColor: '#f6f2e8',
      hem: 'pointed',
      identityStripe: '#587f68',
    };
  }

  if (key === 'savoy') {
    if (governanceLaw <= 2) {
      return base;
    }
    // Italian Republic tricolor
    return {
      pattern: 'v-tricolor',
      colors: ['#246b42', '#f4efe2', '#b02428'],
      emblem: 'none',
      emblemColor: '#d4a634',
      hem: 'pointed',
      identityStripe: '#657d99',
    };
  }

  if (key === 'papal') {
    if (governanceLaw <= 1) {
      return entry.default1667;
    }
    // Roman Republic: Italian tricolor / Roman civic wreath
    return {
      pattern: 'v-tricolor',
      colors: ['#246b42', '#f4efe2', '#b02428'],
      emblem: 'republic_wreath',
      emblemColor: '#9c2224',
      hem: 'pointed',
      identityStripe: '#8d7c66',
    };
  }

  if (key === 'bavaria') {
    if (governanceLaw <= 2) {
      return entry.default1667; // Classic Wittelsbach blue-and-white lozenges
    }
    // Bavarian Republic (1919): clean white-over-sky-blue bicolor
    return {
      pattern: 'h-bicolor',
      colors: ['#f5f2ea', '#2c78b8', '#d8aa3c'],
      emblem: 'none',
      emblemColor: '#2c78b8',
      hem: 'pointed',
      identityStripe: '#5b84b1',
    };
  }

  if (key === 'saxony') {
    if (governanceLaw <= 2) {
      return entry.default1667;
    }
    // Free State of Saxony: clean white-over-green bicolor (no royal crown)
    return {
      pattern: 'h-bicolor',
      colors: ['#f5f2ea', '#2d6e42', '#d8aa3c'],
      emblem: 'none',
      emblemColor: '#2d6e42',
      hem: 'pointed',
      identityStripe: '#6b7f52',
    };
  }

  if (key === 'sweden' || key === 'denmark') {
    if (governanceLaw <= 2) {
      return entry.default1667; // Historic royal swallowtail war/realm ensign
    }
    // Republic: crisp square-ended Nordic cross (no royal swallowtail)
    return {
      ...entry.default1667,
      hem: 'pointed',
    };
  }

  if (key === 'venice') {
    if (governanceLaw <= 1) {
      return {
        ...entry.default1667,
        trimAccent: '#e6bd4e',
      };
    }
    if (governanceLaw === 4) {
      // 1848 Republic of San Marco: Italian tricolor with winged Lion!
      return {
        pattern: 'v-tricolor',
        colors: ['#246b42', '#f4efe2', '#a82226'],
        emblem: 'lion',
        emblemColor: '#d8aa3c',
        hem: 'pointed',
        identityStripe: '#2f6f7e',
      };
    }
    return entry.default1667;
  }

  if (key === 'tuscany') {
    if (governanceLaw <= 2) {
      return entry.default1667; // Grand Duchy Medici banner
    }
    return {
      pattern: 'v-tricolor',
      colors: ['#246b42', '#f4efe2', '#b02428'],
      emblem: 'none',
      emblemColor: '#d4a634',
      hem: 'pointed',
      identityStripe: '#b67448',
    };
  }

  // Clean universal rule for ALL remaining countries so changing laws[0] ALWAYS updates the flag!
  if (governanceLaw <= 1) {
    // Absolutist / Estate Monarchy: add golden royal crown if plain
    return {
      ...base,
      emblem: base.emblem === 'none' ? 'crown' : base.emblem,
      emblemColor: base.emblem === 'none' ? '#dfb138' : base.emblemColor,
      hem: 'pointed',
    };
  }
  if (governanceLaw === 2) {
    // Constitutional Monarchy: keep traditional base cleanly
    return base;
  }
  if (governanceLaw === 3) {
    // Merchant Oligarchy: guild swallowtail/triple-tongue hem, remove royal crowns
    return {
      ...base,
      emblem: base.emblem === 'crown' ? 'none' : base.emblem,
      hem: base.hem === 'pointed' ? 'swallowtail' : base.hem,
    };
  }
  // Parliamentary Republic (4): remove crowns/double-eagles into clean civic banner with wreath
  const stripRoyal =
    base.emblem === 'crown' ||
    base.emblem === 'crowned_eagle' ||
    base.emblem === 'double-eagle';
  return {
    ...base,
    emblem: stripRoyal ? 'republic_wreath' : base.emblem,
    emblemColor: stripRoyal ? '#d8aa3c' : base.emblemColor,
  };
}

export function getCountryFlagSpec(
  countryId: number,
  bookmark: BookmarkId = '1667',
  isRepublic = false,
): FlagSpec {
  const dyn = dynamicDaughterFlags.get(countryId);
  if (dyn) {
    const parentSpec = getCountryFlagSpec(dyn.parentId, bookmark, false);
    return buildDaughterFlagSpec(parentSpec, dyn.childIndex, dyn.tier);
  }
  const entry = COUNTRY_FLAGS[countryId] ?? COUNTRY_FLAGS[0];
  if (isRepublic && entry.republic) {
    return entry.republic;
  }
  if (bookmark === '1836' && entry.modern1836) {
    return entry.modern1836;
  }
  return entry.default1667;
}

const dynamicDaughterFlags = new Map<
  number,
  { parentId: number; childIndex: number; tier: number }
>();

/** Registers dynamic daughter heraldry so `CountryFlag` renders its inherited canton flag everywhere. */
export function registerDynamicDaughterFlag(
  childId: number,
  parentId: number,
  childIndex: number,
  tier: number,
): void {
  dynamicDaughterFlags.set(childId, { parentId, childIndex, tier });
}

export function clearDynamicDaughterFlags(): void {
  dynamicDaughterFlags.clear();
}

const ENSIGN_FIELDS: readonly [string, string, string][] = [
  ['#1e3a5f', '#2c5282', '#d8aa3c'], // maritime deep blue
  ['#7f2428', '#9c2d31', '#e5c158'], // classic red ensign
  ['#24503c', '#2f684e', '#dfb138'], // charter green
  ['#4e3554', '#67466e', '#e3c46a'], // imperial plum
  ['#8c5a20', '#ab712c', '#f2e4bd'], // mercantile ochre
  ['#2e4f5c', '#3c6878', '#d9b55c'], // slate teal
];

/** Builds a derived SVG `FlagSpec` with the parent flag shrunk into the canton over a crisp ensign field. */
export function buildDaughterFlagSpec(
  parentSpec: FlagSpec,
  childIndex: number,
  tier: number,
): FlagSpec {
  const palette = ENSIGN_FIELDS[(childIndex + tier) % ENSIGN_FIELDS.length];
  const pattern: FlagPatternKind = tier === 0 ? 'h-bicolor' : tier === 2 ? 'bordered' : 'solid';
  const colors: readonly [string, string, string] =
    pattern === 'h-bicolor'
      ? [palette[0], palette[1], palette[2]]
      : pattern === 'bordered'
        ? [palette[0], palette[2], palette[1]]
        : [palette[0], palette[1], palette[2]];
  return {
    pattern,
    colors,
    emblem: tier === 0 ? 'gear_star' : tier === 3 ? 'republic_wreath' : 'crown',
    emblemColor: palette[2],
    hem: tier === 0 ? 'swallowtail' : 'pointed',
    identityStripe: palette[0],
    trimAccent: palette[2],
    cantonSpec: { ...parentSpec, cantonSpec: undefined },
  };
}
