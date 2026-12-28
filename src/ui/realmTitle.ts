import { getDynamicRealmTitle } from '../data/flags.ts';

const POLITY_NOUN = /\b(Empire|Kingdom|Republic|Monarchy|Commonwealth|Confederacy|Confederation|Union|Duchy|Electorate|Principality|States|Sultanate|Tsardom|Realm|Order)\b/gi;

/**
 * Wrapper over getDynamicRealmTitle that never double-prefixes a name which already contains
 * a polity noun (fixes "Kingdom of Russian Empire" -> "Russian Empire").
 */
export function realmTitleFor(
  name: string,
  governanceLaw: number,
  isGreatPower = false,
  isMerchantHub = false,
  isStateDirected = false,
): { fullTitle: string; governmentLabel: string } {
  const dyn = getDynamicRealmTitle(name, governanceLaw, isGreatPower, isMerchantHub, isStateDirected);
  const nounHits = dyn.fullTitle.match(POLITY_NOUN)?.length ?? 0;
  if (nounHits >= 2) {
    return { fullTitle: name, governmentLabel: dyn.governmentLabel };
  }
  return dyn;
}
