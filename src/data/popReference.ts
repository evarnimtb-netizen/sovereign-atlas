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
    roleSummary: 'Hereditary estate proprietors, titled courtiers, and provincial magnates drawing rents from agriculture, timber, and royal offices.',
    ownershipKey: 'aristocracy',
    incomeSources: ['Agrarian & estate dividends', 'Crown stipends & land rents', 'Officer commissions'],
    culturalEthos: 'Values ancestral privilege, court patronage, traditional estates, fine silk & porcelain, and landed political authority.',
    signatureGoods: [GoodId.Luxury, GoodId.Wine, GoodId.Silk, GoodId.Silver, GoodId.Furs],
    promotesFrom: [ProfessionId.Merchants, ProfessionId.OfficersSoldiers],
    promotesTo: [],
    policySensitivity: 'Strongly defends Estate Monarchy, Landed Voting, and Traditionalism; resists Graduated Taxes and Land Reform.',
  },
  {
    id: ProfessionId.Capitalists,
    roleSummary: 'Factory owners, industrial syndicate partners, and clearinghouse financiers reinvesting private profits into mechanization and trade.',
    ownershipKey: 'capitalists',
    incomeSources: ['Industrial & foundry dividends', 'Banking & exchange equity', 'Private Investment Pool'],
    culturalEthos: 'Cosmopolitan, contract-minded, and fiercely pro-modernization; favors salons, precision luxuries, coffeehouses, and urban print.',
    signatureGoods: [GoodId.Luxury, GoodId.Coffee, GoodId.Wine, GoodId.Glass, GoodId.Paper],
    promotesFrom: [ProfessionId.Merchants, ProfessionId.Academics],
    promotesTo: [],
    policySensitivity: 'Champions Laissez-Faire, Free Trade, and Wealth Suffrage; opposes high corporate/graduated taxes and State-Directed control.',
  },
  {
    id: ProfessionId.Merchants,
    roleSummary: 'Chartered traders, guild burghers, shipbrokers, and urban wholesalers managing warehouses, customs, and regional commerce.',
    ownershipKey: 'merchants',
    incomeSources: ['Commercial & logistics dividends', 'Port & warehouse brokerage', 'Urban guild trade'],
    culturalEthos: 'Civic pride, municipal charters, merchant coffeehouses, imported colonial spices/sugar, and respectable burgher furnishings.',
    signatureGoods: [GoodId.Spices, GoodId.Sugar, GoodId.Wine, GoodId.Furniture, GoodId.Clothes],
    promotesFrom: [ProfessionId.Artisans, ProfessionId.Clerks],
    promotesTo: [ProfessionId.Capitalists, ProfessionId.Aristocrats],
    policySensitivity: 'Sensitive to tariffs, port access, and commercial monopolies; backs Mercantile or Balanced Trade and Wealth Suffrage.',
  },
  {
    id: ProfessionId.Bureaucrats,
    roleSummary: 'Chancery clerks, tax assessors, magistrates, and provincial intendants sustaining state control and administrative capacity.',
    ownershipKey: 'none',
    incomeSources: ['Administration wages (State Budget)', 'Chancery & judicial fees'],
    culturalEthos: 'Orderly, paper-bound, and merit-conscious; prizes printed decrees, civic architecture, formal dress, and steady state salaries.',
    signatureGoods: [GoodId.Paper, GoodId.Clothes, GoodId.Furniture, GoodId.Coffee, GoodId.Ceramics],
    promotesFrom: [ProfessionId.Clerks, ProfessionId.Academics],
    promotesTo: [ProfessionId.Aristocrats],
    policySensitivity: 'Directly impacted by Administration Wage sliders and Bureaucracy laws (Appointed vs Hereditary vs Elected).',
  },
  {
    id: ProfessionId.Academics,
    roleSummary: 'University scholars, natural philosophers, civil engineers, and inventors generating national Innovation and industrial qualifications.',
    ownershipKey: 'none',
    incomeSources: ['University & press salaries', 'Industrial engineering consultancies'],
    culturalEthos: 'Enlightenment discourse, pamphlets, scientific instruments, bookshops, and secular civic reform across European capitals.',
    signatureGoods: [GoodId.Paper, GoodId.Coffee, GoodId.Tea, GoodId.Glass, GoodId.Luxury],
    promotesFrom: [ProfessionId.Clerks, ProfessionId.Clergy],
    promotesTo: [ProfessionId.Capitalists, ProfessionId.Bureaucrats],
    policySensitivity: 'Pushes for Press Freedom, Public Schools, Parliamentary representation, and higher Literacy investment.',
  },
  {
    id: ProfessionId.Clergy,
    roleSummary: 'Parish priests, cathedral chapters, monastic orders, and seminary educators shaping rural literacy and moral authority.',
    ownershipKey: 'none',
    incomeSources: ['Church endowments & tithes', 'Parish schools & charity stipends'],
    culturalEthos: 'Tradition, liturgical heritage, communal charity, wine & candles, and opposition to aggressive secularization.',
    signatureGoods: [GoodId.Paper, GoodId.Wine, GoodId.Clothes, GoodId.Wood, GoodId.Grain],
    promotesFrom: [ProfessionId.Farmers, ProfessionId.Clerks],
    promotesTo: [ProfessionId.Academics, ProfessionId.Bureaucrats],
    policySensitivity: 'Defends State Religion and Church Schools; loses clout rapidly under Total Separation and secular public education.',
  },
  {
    id: ProfessionId.OfficersSoldiers,
    roleSummary: 'Commissioned officers, garrison regulars, artillerymen, and naval crews safeguarding borders and enforcing provincial order.',
    ownershipKey: 'none',
    incomeSources: ['Military wages (State Budget)', 'Barracks & supply stipends'],
    culturalEthos: 'Honor codes, regimental esprit de corps, martial discipline, tobacco & spirits rations, and pride in national prestige.',
    signatureGoods: [GoodId.Meat, GoodId.Wine, GoodId.Tobacco, GoodId.Clothes, GoodId.Grain],
    promotesFrom: [ProfessionId.Farmers, ProfessionId.Laborers],
    promotesTo: [ProfessionId.Aristocrats],
    policySensitivity: 'Directly shaped by Military Wage sliders, Army Model laws, and battlefield supply logistics.',
  },
  {
    id: ProfessionId.Artisans,
    roleSummary: 'Master craftsmen, tailors, cabinetmakers, smiths, and workshop journeymen crafting consumer goods and precision wares.',
    ownershipKey: 'none',
    incomeSources: ['Workshop & guild wages', 'Custom craft sales'],
    culturalEthos: 'Strong guild craft pride, urban neighborhoods, tavern sociability, and anxiety when mechanized factories undercut handwork.',
    signatureGoods: [GoodId.Tools, GoodId.Clothes, GoodId.Furniture, GoodId.Wine, GoodId.Grain],
    promotesFrom: [ProfessionId.Laborers, ProfessionId.Farmers],
    promotesTo: [ProfessionId.Merchants, ProfessionId.Machinists],
    policySensitivity: 'Hurt by cheap foreign imports under Free Trade; shifts toward Trade Unions if factory mechanization displaces workshops.',
  },
  {
    id: ProfessionId.Clerks,
    roleSummary: 'Bookkeepers, bank tellers, postal agents, and shipping scribes staffing urban markets, banks, ports, and offices.',
    ownershipKey: 'none',
    incomeSources: ['Commercial & civic salaries', 'Accounting & port offices'],
    culturalEthos: 'Aspirational urban middle class valuing literacy, newspapers, modest parlor furnishings, tea/coffee, and clean attire.',
    signatureGoods: [GoodId.Paper, GoodId.Clothes, GoodId.Furniture, GoodId.Tea, GoodId.Coffee],
    promotesFrom: [ProfessionId.Artisans, ProfessionId.Laborers],
    promotesTo: [ProfessionId.Bureaucrats, ProfessionId.Merchants, ProfessionId.Academics],
    policySensitivity: 'Expands rapidly with urban literacy; sensitive to consumption taxes on clothes, furniture, and paper.',
  },
  {
    id: ProfessionId.Machinists,
    roleSummary: 'Skilled steam-engine operators, foundrymen, rail mechanics, and textile mill technicians powering industrial manufacturing.',
    ownershipKey: 'none',
    incomeSources: ['Industrial factory & rail wages', 'Overtime & unionized shifts'],
    culturalEthos: 'Pragmatic industrial working-class solidarity, mechanics institutes, cheap heating fuel, and political labor organization.',
    signatureGoods: [GoodId.Coal, GoodId.Clothes, GoodId.Meat, GoodId.Tobacco, GoodId.Tools],
    promotesFrom: [ProfessionId.Laborers, ProfessionId.Artisans],
    promotesTo: [ProfessionId.Academics, ProfessionId.Clerks],
    policySensitivity: 'Backbone of Trade Unions once Tech Era 2+ arrives; agitated by poor safety, high staple prices, and regressive taxes.',
  },
  {
    id: ProfessionId.Farmers,
    roleSummary: 'Smallholders, tenant cultivators, vintners, and rural shepherds feeding the realm and harvesting agrarian raw materials.',
    ownershipKey: 'none',
    incomeSources: ['Agrarian & estate wages', 'Subsistence & local market crops'],
    culturalEthos: 'Deep attachment to local parish, harvest cycles, timber hearths, and customary land rights; wary of heavy urban taxes.',
    signatureGoods: [GoodId.Grain, GoodId.Wood, GoodId.Clothes, GoodId.Salt, GoodId.Fish],
    promotesFrom: [ProfessionId.Laborers],
    promotesTo: [ProfessionId.Artisans, ProfessionId.Clergy, ProfessionId.OfficersSoldiers],
    policySensitivity: 'Highly sensitive to Grain/Food prices, Serfdom vs Homesteading laws, and Land/Poll taxation.',
  },
  {
    id: ProfessionId.Laborers,
    roleSummary: 'Unskilled mine hands, dockworkers, quarrymen, road navvies, and factory hands performing the heaviest physical labor.',
    ownershipKey: 'none',
    incomeSources: ['Mine, dock & factory base wages', 'Public construction projects'],
    culturalEthos: 'Survival-first household economy focused on affordable bread, winter heating, and basic clothing; volatile when SoL drops below 8.',
    signatureGoods: [GoodId.Grain, GoodId.Fish, GoodId.Wood, GoodId.Coal, GoodId.Clothes],
    promotesFrom: [],
    promotesTo: [ProfessionId.Machinists, ProfessionId.Artisans, ProfessionId.Farmers],
    policySensitivity: 'Most vulnerable to Consumption Excises on staples and price spikes in Grain, Wood, or Clothes.',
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
      civicTradition: 'Centralized royal intendants balanced by urban salons, academies, and provincial parlements.',
    };
  }
  if (k.includes('switz') || k.includes('helv') || k === 'ch') {
    return {
      name: 'Alpine Cantonal Confederation',
      heritage: 'Reformed & Catholic Alpine Cantons',
      preferredGoods: [GoodId.Meat, GoodId.Luxury, GoodId.Wine, GoodId.Clothes],
      civicTradition: 'Decentralized municipal cantons, burgher militias, and high-precision craft workshops.',
    };
  }
  if (k.includes('brit') || k.includes('eng') || k.includes('scot') || k.includes('uk')) {
    return {
      name: 'British Parliamentary & Maritime Sphere',
      heritage: 'Anglican / Presbyterian Atlantic',
      preferredGoods: [GoodId.Tea, GoodId.Sugar, GoodId.Clothes, GoodId.Coal],
      civicTradition: 'Chartered maritime companies, parliamentary finance, and rapid commercial enclosure.',
    };
  }
  if (k.includes('neth') || k.includes('dutch') || k.includes('hansa') || k.includes('belg')) {
    return {
      name: 'Low Countries & Hanseatic Patriciate',
      heritage: 'Calvinist & Maritime Burgher',
      preferredGoods: [GoodId.Spices, GoodId.Coffee, GoodId.Fish, GoodId.Ceramics],
      civicTradition: 'Regent merchant oligarchies, stock exchanges, polder water-boards, and global shipping.',
    };
  }
  if (k.includes('ottoman') || k.includes('turk')) {
    return {
      name: 'Ottoman Imperial & Millet Sphere',
      heritage: 'Sunni Imperial & Multi-Confessional Millets',
      preferredGoods: [GoodId.Coffee, GoodId.Silk, GoodId.Spices, GoodId.Tobacco],
      civicTradition: 'Sultanic divan, provincial eyalet tax farms, caravan trade guilds, and millet autonomy.',
    };
  }
  if (k.includes('rus') || k.includes('musc') || lon >= 26) {
    return {
      name: 'Eastern Orthodox & Steppe Sphere',
      heritage: 'Eastern Orthodox & Imperial Service Estates',
      preferredGoods: [GoodId.Furs, GoodId.Tea, GoodId.Grain, GoodId.Wood],
      civicTradition: 'Service nobility, agrarian communes, river fair towns, and state-chartered manufactories.',
    };
  }
  if (k.includes('spain') || k.includes('port') || k.includes('cast') || (lat < 43.5 && lon < 3)) {
    return {
      name: 'Iberian Crown & Atlantic Sphere',
      heritage: 'Catholic Iberian & Colonial Entrepôt',
      preferredGoods: [GoodId.Silver, GoodId.Wine, GoodId.Sugar, GoodId.Tobacco],
      civicTradition: 'Royal councils, transatlantic bullion houses, landed grandees, and coastal port guilds.',
    };
  }
  if (k.includes('ven') || k.includes('ital') || k.includes('pap') || k.includes('nap') || k.includes('sav') || k.includes('gen') || (lat < 45.8 && lon >= 6 && lon <= 18)) {
    return {
      name: 'Italian Civic & Mediterranean Sphere',
      heritage: 'Catholic Renaissance & Maritime Republics',
      preferredGoods: [GoodId.Wine, GoodId.Silk, GoodId.Glass, GoodId.Stone],
      civicTradition: 'Urban patriciates, banking houses, artisan glass & silk guilds, and Mediterranean shipping.',
    };
  }
  if (k.includes('swed') || k.includes('den') || k.includes('nor') || lat >= 55.5) {
    return {
      name: 'Nordic Lutheran Estates',
      heritage: 'Lutheran Crown & Freeholder Estates',
      preferredGoods: [GoodId.Fish, GoodId.Furs, GoodId.Wood, GoodId.Iron],
      civicTradition: 'Four-estate diets (including free peasants), parish literacy, and Baltic iron/timber exports.',
    };
  }
  return {
    name: 'Mittel-European Imperial Sphere',
    heritage: 'Imperial German / Central European Estates',
    preferredGoods: [GoodId.Grain, GoodId.Wine, GoodId.Glass, GoodId.Paper],
    civicTradition: 'Free imperial cities, aristocratic diets, guild-chartered crafts, and cameralist bureaus.',
  };
}
