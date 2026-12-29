export type AtlasSkinId =
  | 'baroque-wood'
  | 'merchant-republic'
  | 'victorian-monarchy'
  | 'vanguard-steel'
  | 'modern-bakelite';

export type AtlasSkinPreference = 'auto' | AtlasSkinId;

export interface AtlasSkinMeta {
  readonly id: AtlasSkinId;
  readonly label: string;
  readonly short: string;
  readonly eraHint: string;
  readonly flagForm: 'banner' | 'flag';
}

export const ATLAS_SKIN_ORDER: readonly AtlasSkinId[] = [
  'baroque-wood',
  'merchant-republic',
  'victorian-monarchy',
  'vanguard-steel',
  'modern-bakelite',
] as const;

export const ATLAS_SKIN_META: Record<AtlasSkinId, AtlasSkinMeta> = {
  'baroque-wood': {
    id: 'baroque-wood',
    label: 'Baroque Wood',
    short: 'Baroque',
    eraHint: '1667–1764 · Carved Walnut & Wax Seals',
    flagForm: 'banner',
  },
  'merchant-republic': {
    id: 'merchant-republic',
    label: 'Merchant Republic',
    short: 'Republic',
    eraHint: '1667–1894 · Gilded Marble & Maritime Brass',
    flagForm: 'banner',
  },
  'victorian-monarchy': {
    id: 'victorian-monarchy',
    label: 'Victorian Empire',
    short: 'Victorian',
    eraHint: '1765–1894 · Mahogany, Brass & Steel Ledger',
    flagForm: 'banner',
  },
  'vanguard-steel': {
    id: 'vanguard-steel',
    label: 'Vanguard Steel',
    short: 'Vanguard',
    eraHint: 'Revolutionary State-Directed · Riveted Iron & Crimson',
    flagForm: 'flag',
  },
  'modern-bakelite': {
    id: 'modern-bakelite',
    label: 'Modern Bakelite',
    short: 'Modern',
    eraHint: '1895–1936 · Brushed Chrome & Art Deco Cream',
    flagForm: 'flag',
  },
};

/**
 * Resolves the active physical UI skin purely from universal era, tech, laws, and IG power.
 * Law indices: 0=Governance, 1=Voting, 2=EconomicSystem, 3=TradePolicy, 4=Taxation, 5=Bureaucracy, 6=LaborWelfare.
 */
export function resolveAtlasSkin(
  year: number,
  techLevel: number,
  laws: readonly number[],
  tradeUnionInGov: boolean,
  tradeUnionClout: number,
): AtlasSkinId {
  const gov = laws[0] ?? 0;
  const econ = laws[2] ?? 0;
  const labor = laws[6] ?? 0;

  if (
    gov === 8 ||
    (econ === 4 &&
      (tradeUnionInGov || gov === 4 || (labor === 4 && tradeUnionClout >= 0.16)))
  ) {
    return 'vanguard-steel';
  }
  if (gov === 7) {
    return 'modern-bakelite';
  }
  if (
    ((gov === 3 || gov === 6) && year < 1895) ||
    (gov === 4 && (econ === 1 || econ === 3) && year < 1895)
  ) {
    return 'merchant-republic';
  }
  if (year >= 1895 || techLevel >= 5) {
    return 'modern-bakelite';
  }
  if (year >= 1765 || techLevel >= 2) {
    return 'victorian-monarchy';
  }
  return 'baroque-wood';
}

/**
 * Determines whether the nation crest renders as a vertical castle-wall hanging banner
 * or a modern horizontal 3:2 flag in a metal bezel.
 */
export function resolveFlagForm(
  skin: AtlasSkinId,
  year: number,
  laws: readonly number[],
): 'banner' | 'flag' {
  if (skin === 'vanguard-steel' || skin === 'modern-bakelite') {
    return 'flag';
  }
  if (year >= 1875 && (laws[0] ?? 0) === 4) {
    return 'flag';
  }
  return 'banner';
}
