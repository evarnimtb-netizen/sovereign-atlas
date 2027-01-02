import { getDynamicRealmTitle } from '../data/flags.ts';

const POLITY_NOUN = /\b(Empire|Kingdom|Republic|Monarchy|Commonwealth|Confederacy|Confederation|Union|Duchy|Grand Duchy|Archduchy|Electorate|Principality|States|Sultanate|Khanate|Shogunate|Caliphate|Emirate|Imamate|Beylik|Horde|Tsardom|Realm|Order|Switzerland|Frankfurt)\b/gi;

/**
 * Wrapper over getDynamicRealmTitle that never double-prefixes a name which already contains
 * a polity noun (fixes "Kingdom of Russian Empire" -> "Russian Empire", "Kingdom of Khanate of Bukhara" -> "Khanate of Bukhara").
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
  if (nounHits >= 2 || /\b(Khanate|Shogunate|Sultanate|Emirate|Imamate|Caliphate|Beylik|Horde)\b/i.test(name)) {
    return { fullTitle: name, governmentLabel: dyn.governmentLabel };
  }
  return dyn;
}
