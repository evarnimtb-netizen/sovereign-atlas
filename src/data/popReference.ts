import { GoodId } from './goods.ts';
import { ProfessionId, type Stratum } from './politics.ts';

export interface NeedBasketMemberRef {
  readonly goodId: GoodId;
  readonly weight: number;
}

export interface NeedBasketDef {
  readonly id: number;
  readonly name: string;
  readonly shares: readonly [lower: number, middle: number, upper: number];
  readonly members: readonly NeedBasketMemberRef[];
}

/**
 * Exact 1:1 mirror of `BASKET_MEMBERS` and `BASKET_STRATUM_SHARE` in `crates/sim-core/src/catalog.rs`.
 * Stratum index: 0 = lower, 1 = middle, 2 = upper.
 */
export const POP_NEED_BASKETS: readonly NeedBasketDef[] = [
  {
    id: 0,
    name: 'Basic Food',
    shares: [0.52, 0.30, 0.12],
    members: [
      { goodId: GoodId.Grain, weight: 1.0 },
      { goodId: GoodId.Fish, weight: 0.65 },
      { goodId: GoodId.Meat, weight: 0.55 },
      { goodId: GoodId.Salt, weight: 0.10 },
    ],
  },
  {
    id: 1,
    name: 'Heating & Fuel',
    shares: [0.14, 0.10, 0.06],
    members: [
      { goodId: GoodId.Wood, weight: 1.0 },
      { goodId: GoodId.Coal, weight: 0.90 },
      { goodId: GoodId.Oil, weight: 0.45 },
      { goodId: GoodId.Electricity, weight: 0.70 },
      { goodId: GoodId.RefinedFuel, weight: 0.55 },
    ],
  },
  {
    id: 2,
    name: 'Apparel',
    shares: [0.18, 0.20, 0.18],
    members: [
      { goodId: GoodId.Clothes, weight: 1.0 },
      { goodId: GoodId.Furs, weight: 0.30 },
      { goodId: GoodId.Silk, weight: 0.25 },
    ],
  },
  {
    id: 3,
    name: 'Household',
    shares: [0.08, 0.18, 0.20],
    members: [
      { goodId: GoodId.Furniture, weight: 1.0 },
      { goodId: GoodId.Glass, weight: 0.55 },
      { goodId: GoodId.Ceramics, weight: 0.55 },
      { goodId: GoodId.Tools, weight: 0.20 },
    ],
  },
  {
    id: 4,
    name: 'Table & Luxury',
    shares: [0.02, 0.14, 0.34],
    members: [
      { goodId: GoodId.Luxury, weight: 0.90 },
      { goodId: GoodId.Wine, weight: 0.85 },
      { goodId: GoodId.Sugar, weight: 0.55 },
      { goodId: GoodId.Tobacco, weight: 0.50 },
      { goodId: GoodId.Coffee, weight: 0.50 },
      { goodId: GoodId.Tea, weight: 0.45 },
      { goodId: GoodId.Spices, weight: 0.35 },
      { goodId: GoodId.Silver, weight: 0.15 },
      { goodId: GoodId.Automobiles, weight: 0.65 },
    ],
  },
  {
    id: 5,
    name: 'Civic & Press',
    shares: [0.06, 0.08, 0.10],
    members: [
      { goodId: GoodId.Paper, weight: 1.0 },
      { goodId: GoodId.Stone, weight: 0.35 },
      { goodId: GoodId.Glass, weight: 0.15 },
      { goodId: GoodId.Telephones, weight: 0.60 },
      { goodId: GoodId.Radio, weight: 0.70 },
    ],
  },
] as const;

export function stratumIndex(stratum: Stratum): 0 | 1 | 2 {
  return stratum === 'upper' ? 2 : stratum === 'middle' ? 1 : 0;
}

export type OwnershipClassKey = 'aristocracy' | 'capitalists' | 'merchants' | 'none';

export interface ProfessionProfile {
  readonly id: ProfessionId;
  readonly roleSummary: string;
  readonly ownershipKey: OwnershipClassKey;
  readonly incomeSources: readonly string[];
  readonly culturalEthos: string;
  readonly signatureGoods: readonly GoodId[];
  readonly promotesFrom: readonly ProfessionId[];
  readonly promotesTo: readonly ProfessionId[];
  readonly policySensitivity: string;
}

export const PROFESSION_PROFILES: readonly ProfessionProfile[] = [
  {
    id: ProfessionId.Aristocrats,
    roleSummary: 'Noble estate owners collecting farm rents and timber profits.',
    ownershipKey: 'aristocracy',
    incomeSources: ['Farm & estate profits', 'Land rents', 'Officer posts'],
    culturalEthos: 'Buys luxuries, wine & silk; defends noble privilege.',
    signatureGoods: [GoodId.Luxury, GoodId.Wine, GoodId.Silk, GoodId.Silver, GoodId.Furs],
    promotesFrom: [ProfessionId.Merchants, ProfessionId.OfficersSoldiers],
    promotesTo: [],
    policySensitivity: 'Backs Monarchy & Landed Voting; opposes Progressive Tax & Land Reform.',
  },
  {
    id: ProfessionId.Capitalists,
    roleSummary: 'Factory and bank owners reinvesting profits into new buildings.',
    ownershipKey: 'capitalists',
    incomeSources: ['Factory & mine profits', 'Bank equity', 'Private Investment Pool'],
    culturalEthos: 'Pro-modernization; buys luxuries, coffee & paper.',
    signatureGoods: [GoodId.Luxury, GoodId.Coffee, GoodId.Wine, GoodId.Glass, GoodId.Paper],
    promotesFrom: [ProfessionId.Merchants, ProfessionId.Academics],
    promotesTo: [],
    policySensitivity: 'Backs Laissez-Faire & Free Trade; opposes Progressive Tax & State Economy.',
  },
  {
    id: ProfessionId.Merchants,
    roleSummary: 'Traders and shipbrokers running markets, ports, and warehouses.',
    ownershipKey: 'merchants',
    incomeSources: ['Market & port profits', 'Trade route brokerage'],
    culturalEthos: 'Urban burghers buying spices, sugar, wine & furniture.',
    signatureGoods: [GoodId.Spices, GoodId.Sugar, GoodId.Wine, GoodId.Furniture, GoodId.Clothes],
    promotesFrom: [ProfessionId.Artisans, ProfessionId.Clerks],
    promotesTo: [ProfessionId.Capitalists, ProfessionId.Aristocrats],
    policySensitivity: 'Sensitive to tariffs & port access; backs Balanced Trade & Wealth Voting.',
  },
  {
    id: ProfessionId.Bureaucrats,
    roleSummary: 'State officials collecting taxes and keeping provincial control high.',
    ownershipKey: 'none',
    incomeSources: ['State Administration wages'],
    culturalEthos: 'Paper-driven civil servants relying on steady state salaries.',
    signatureGoods: [GoodId.Paper, GoodId.Clothes, GoodId.Furniture, GoodId.Coffee, GoodId.Ceramics],
    promotesFrom: [ProfessionId.Clerks, ProfessionId.Academics],
    promotesTo: [ProfessionId.Aristocrats],
    policySensitivity: 'Shaped by Admin Wage slider & Civil Administration laws.',
  },
  {
    id: ProfessionId.Academics,
    roleSummary: 'Scholars and engineers generating Research Points and skilled workers.',
    ownershipKey: 'none',
    incomeSources: ['University & press wages', 'Engineering salaries'],
    culturalEthos: 'Science & reform advocates; high paper & coffee demand.',
    signatureGoods: [GoodId.Paper, GoodId.Coffee, GoodId.Tea, GoodId.Glass, GoodId.Luxury],
    promotesFrom: [ProfessionId.Clerks, ProfessionId.Clergy],
    promotesTo: [ProfessionId.Capitalists, ProfessionId.Bureaucrats],
    policySensitivity: 'Backs Free Press, Public Schools & Research funding.',
  },
  {
    id: ProfessionId.Clergy,
    roleSummary: 'Parish priests and teachers providing early literacy and order.',
    ownershipKey: 'none',
    incomeSources: ['Parish stipends', 'Church endowments'],
    culturalEthos: 'Defends faith, local charity, and traditional schools.',
    signatureGoods: [GoodId.Paper, GoodId.Wine, GoodId.Clothes, GoodId.Wood, GoodId.Grain],
    promotesFrom: [ProfessionId.Farmers, ProfessionId.Clerks],
    promotesTo: [ProfessionId.Academics, ProfessionId.Bureaucrats],
    policySensitivity: 'Backs State Religion & Parish Schools; loses clout under Total Separation.',
  },
  {
    id: ProfessionId.OfficersSoldiers,
    roleSummary: 'Soldiers and officers staffing barracks to defend borders.',
    ownershipKey: 'none',
    incomeSources: ['State Military wages'],
    culturalEthos: 'Values army funding, prestige, meat & tobacco rations.',
    signatureGoods: [GoodId.Meat, GoodId.Wine, GoodId.Tobacco, GoodId.Clothes, GoodId.Grain],
    promotesFrom: [ProfessionId.Farmers, ProfessionId.Laborers],
    promotesTo: [ProfessionId.Aristocrats],
    policySensitivity: 'Shaped by Military Wage slider, Army Laws & Arms supply.',
  },
  {
    id: ProfessionId.Artisans,
    roleSummary: 'Skilled craftspeople making clothes, tools, and furniture in workshops.',
    ownershipKey: 'none',
    incomeSources: ['Workshop wages', 'Craft sales'],
    culturalEthos: 'Guild craftsmen threatened when cheap imports or factories arrive.',
    signatureGoods: [GoodId.Tools, GoodId.Clothes, GoodId.Furniture, GoodId.Wine, GoodId.Grain],
    promotesFrom: [ProfessionId.Laborers, ProfessionId.Farmers],
    promotesTo: [ProfessionId.Merchants, ProfessionId.Machinists],
    policySensitivity: 'Hurt by cheap Free Trade imports; shifts to Trade Unions in Era 2+.',
  },
  {
    id: ProfessionId.Clerks,
    roleSummary: 'Office workers staffing banks, markets, ports, and chanceries.',
    ownershipKey: 'none',
    incomeSources: ['Bank, port & office wages'],
    culturalEthos: 'Literate city workers buying paper, clothes & furniture.',
    signatureGoods: [GoodId.Paper, GoodId.Clothes, GoodId.Furniture, GoodId.Tea, GoodId.Coffee],
    promotesFrom: [ProfessionId.Artisans, ProfessionId.Laborers],
    promotesTo: [ProfessionId.Bureaucrats, ProfessionId.Merchants, ProfessionId.Academics],
    policySensitivity: 'Grows fast with urban literacy; hurt by high consumer taxes.',
  },
  {
    id: ProfessionId.Machinists,
    roleSummary: 'Skilled technicians running steam factories, foundries, and railways.',
    ownershipKey: 'none',
    incomeSources: ['Factory & rail wages'],
    culturalEthos: 'Industrial workers forming the core of Trade Unions.',
    signatureGoods: [GoodId.Coal, GoodId.Clothes, GoodId.Meat, GoodId.Tobacco, GoodId.Tools],
    promotesFrom: [ProfessionId.Laborers, ProfessionId.Artisans],
    promotesTo: [ProfessionId.Academics, ProfessionId.Clerks],
    policySensitivity: 'Backs Factory Protections & Welfare; strikes when food prices spike.',
  },
  {
    id: ProfessionId.Farmers,
    roleSummary: 'Smallholders and tenant farmers growing grain and raw fiber.',
    ownershipKey: 'none',
    incomeSources: ['Farm wages', 'Local crop sales'],
    culturalEthos: 'Rural majority needing cheap grain, wood & basic clothes.',
    signatureGoods: [GoodId.Grain, GoodId.Wood, GoodId.Clothes, GoodId.Salt, GoodId.Fish],
    promotesFrom: [ProfessionId.Laborers],
    promotesTo: [ProfessionId.Artisans, ProfessionId.Clergy, ProfessionId.OfficersSoldiers],
    policySensitivity: 'Backs Free Peasantry & Homesteading; hates Serfdom & Poll Taxes.',
  },
  {
    id: ProfessionId.Laborers,
    roleSummary: 'Unskilled workers staffing mines, docks, roads, and factories.',
    ownershipKey: 'none',
    incomeSources: ['Base mine, dock & factory wages'],
    culturalEthos: 'Needs cheap bread, fuel & clothes; revolts if SoL drops under 8.',
    signatureGoods: [GoodId.Grain, GoodId.Fish, GoodId.Wood, GoodId.Coal, GoodId.Clothes],
    promotesFrom: [],
    promotesTo: [ProfessionId.Machinists, ProfessionId.Artisans, ProfessionId.Farmers],
    policySensitivity: 'Hurt most by staple price spikes and high tax rates.',
  },
] as const;

export interface CulturalSphereInfo {
  readonly name: string;
  readonly heritage: string;
  readonly preferredGoods: readonly GoodId[];
  readonly civicTradition: string;
}

export function resolveCulturalSphere(countryKey: string, lat = 48, lon = 10): CulturalSphereInfo {
  const k = countryKey.toLowerCase();
  if (k.includes('france') || k.includes('fra')) {
    return {
      name: 'Gallic Court & Civic Sphere',
      heritage: 'Catholic / Enlightenment Francophone',
      preferredGoods: [GoodId.Wine, GoodId.Silk, GoodId.Luxury, GoodId.Paper],
      civicTradition: 'Strong central state balanced by academies and city salons.',
    };
  }
  if (k.includes('switz') || k.includes('helv') || k === 'ch') {
    return {
      name: 'Alpine Cantonal Confederation',
      heritage: 'Reformed & Catholic Alpine Cantons',
      preferredGoods: [GoodId.Meat, GoodId.Luxury, GoodId.Wine, GoodId.Clothes],
      civicTradition: 'Self-governing cantons, citizen militias, and precision craft workshops.',
    };
  }
  if (k.includes('brit') || k.includes('eng') || k.includes('scot') || k.includes('uk')) {
    return {
      name: 'British Parliamentary & Maritime Sphere',
      heritage: 'Anglican / Presbyterian Atlantic',
      preferredGoods: [GoodId.Tea, GoodId.Sugar, GoodId.Clothes, GoodId.Coal],
      civicTradition: 'Parliamentary finance, trade companies, and fast maritime commerce.',
    };
  }
  if (k.includes('neth') || k.includes('dutch') || k.includes('hansa') || k.includes('belg')) {
    return {
      name: 'Low Countries & Hanseatic Patriciate',
      heritage: 'Calvinist & Maritime Burgher',
      preferredGoods: [GoodId.Spices, GoodId.Coffee, GoodId.Fish, GoodId.Ceramics],
      civicTradition: 'Merchant councils, stock exchanges, and global sea shipping.',
    };
  }
  if (k.includes('ottoman') || k.includes('turk')) {
    return {
      name: 'Ottoman Imperial & Millet Sphere',
      heritage: 'Sunni Imperial & Multi-Confessional Millets',
      preferredGoods: [GoodId.Coffee, GoodId.Silk, GoodId.Spices, GoodId.Tobacco],
      civicTradition: 'Imperial court, regional governors, guilds, and autonomous communities.',
    };
  }
  if (k.includes('rus') || k.includes('musc') || lon >= 26) {
    return {
      name: 'Eastern Orthodox & Steppe Sphere',
      heritage: 'Eastern Orthodox & Imperial Service Estates',
      preferredGoods: [GoodId.Furs, GoodId.Tea, GoodId.Grain, GoodId.Wood],
      civicTradition: 'Service nobles, rural communes, and state-backed workshops.',
    };
  }
  if (k.includes('spain') || k.includes('port') || k.includes('cast') || (lat < 43.5 && lon < 3)) {
    return {
      name: 'Iberian Crown & Atlantic Sphere',
      heritage: 'Catholic Iberian & Colonial Entrepôt',
      preferredGoods: [GoodId.Silver, GoodId.Wine, GoodId.Sugar, GoodId.Tobacco],
      civicTradition: 'Royal councils, Atlantic trade ports, and landed estates.',
    };
  }
  if (k.includes('ven') || k.includes('ital') || k.includes('pap') || k.includes('nap') || k.includes('sav') || k.includes('gen') || (lat < 45.8 && lon >= 6 && lon <= 18)) {
    return {
      name: 'Italian Civic & Mediterranean Sphere',
      heritage: 'Catholic Renaissance & Maritime Republics',
      preferredGoods: [GoodId.Wine, GoodId.Silk, GoodId.Glass, GoodId.Stone],
      civicTradition: 'City banking houses, luxury craft guilds, and Mediterranean fleets.',
    };
  }
  if (k.includes('swed') || k.includes('den') || k.includes('nor') || lat >= 55.5) {
    return {
      name: 'Nordic Lutheran Estates',
      heritage: 'Lutheran Crown & Freeholder Estates',
      preferredGoods: [GoodId.Fish, GoodId.Furs, GoodId.Wood, GoodId.Iron],
      civicTradition: 'Four-estate diets, high rural literacy, and iron/timber exports.',
    };
  }
  return {
    name: 'Mittel-European Imperial Sphere',
    heritage: 'Imperial German / Central European Estates',
    preferredGoods: [GoodId.Grain, GoodId.Wine, GoodId.Glass, GoodId.Paper],
    civicTradition: 'Free cities, noble diets, craft guilds, and trained civil clerks.',
  };
}
