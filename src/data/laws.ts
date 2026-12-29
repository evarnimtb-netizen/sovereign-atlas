/**
 * Complete 16 Law Groups (1:1 bijection with Varn's 16 issue axes).
 * Every law option pairs a crisp plain-English summary (<= 10 words, ZERO mana jargon)
 * with explicit scannable `effects` chips referencing the exact stat/mechanic it changes.
 */

export type LawDomainId = 'power' | 'economy' | 'society';

export interface LawEffectChip {
  readonly label: string;
  readonly tone: 'pos' | 'neg' | 'neutral';
}

export interface LawOptionV9 {
  readonly index: number;
  readonly key: string;
  readonly name: string;
  readonly summary: string;
  readonly effects: readonly LawEffectChip[];
  readonly esoteric?: boolean;
}

export interface LawGroupV9 {
  readonly id: number;
  readonly key: string;
  readonly name: string;
  readonly domain: LawDomainId;
  readonly icon: string;
  readonly varnAxis: number;
  readonly options: readonly LawOptionV9[];
}

export interface LawDomainMeta {
  readonly id: LawDomainId;
  readonly label: string;
  readonly lawIds: readonly number[];
}

export const LAW_CATEGORY_COUNT_V9 = 16 as const;

/** Maps LawCategory (0..15) -> Varn axis (0..15). */
export const LAW_TO_VARN_AXIS: readonly number[] = [
  14, 4, 9, 5, 8, 6, 1, 0, 2, 3, 7, 10, 11, 12, 13, 15,
];

/** Maps Varn axis (0..15) -> LawCategory (0..15). */
export const VARN_AXIS_TO_LAW: readonly number[] = [
  7, 6, 8, 9, 1, 3, 5, 10, 4, 2, 11, 12, 13, 14, 0, 15,
];

export const LAW_DOMAINS: readonly LawDomainMeta[] = [
  { id: 'power', label: 'Power Structure', lawIds: [0, 1, 5, 8, 10] },
  { id: 'economy', label: 'Economy & Land', lawIds: [2, 3, 4, 7, 15] },
  { id: 'society', label: 'Society & Military', lawIds: [6, 9, 11, 12, 13, 14] },
];

export const LAW_GROUPS_16: readonly LawGroupV9[] = [
  {
    id: 0,
    key: 'governance',
    name: 'Governance',
    domain: 'power',
    icon: 'crown',
    varnAxis: 14,
    options: [
      {
        index: 0, key: 'absolutism', name: 'Absolutist Monarchy',
        summary: 'Crown rules directly; high state control, slower literacy.',
        effects: [{ label: '+8% Legitimacy', tone: 'pos' }, { label: '+5% Tax Reach', tone: 'pos' }, { label: '-5% Mobility', tone: 'neg' }],
      },
      {
        index: 1, key: 'feudal_monarchy', name: 'Estate Monarchy',
        summary: 'Nobles share power; calms elites, cuts tax reach.',
        effects: [{ label: '+5% Legitimacy', tone: 'pos' }, { label: '-8% Tax Reach', tone: 'neg' }, { label: '-10% Mobility', tone: 'neg' }],
      },
      {
        index: 2, key: 'constitutional_monarchy', name: 'Constitutional Monarchy',
        summary: 'Crown plus parliament; steady legitimacy and tax growth.',
        effects: [{ label: '+10% Legitimacy', tone: 'pos' }, { label: '+6% Tax Reach', tone: 'pos' }, { label: '+3% Literacy', tone: 'pos' }],
      },
      {
        index: 3, key: 'merchant_oligarchy', name: 'Merchant Oligarchy',
        summary: 'Merchant council rule; boosts trade and private capital.',
        effects: [{ label: '+8% Private Invest', tone: 'pos' }, { label: '+8% Tax Reach', tone: 'pos' }, { label: '+5% Literacy', tone: 'pos' }],
      },
      {
        index: 4, key: 'parliamentary_republic', name: 'Parliamentary Republic',
        summary: 'Elected coalition rule; peak research and social mobility.',
        effects: [{ label: '+10% Tax Reach', tone: 'pos' }, { label: '+8% Literacy', tone: 'pos' }, { label: '+14% Mobility', tone: 'pos' }],
      },
      {
        index: 5, key: 'noble_sejm', name: 'Noble Sejm & Liberum Veto',
        summary: 'Noble diet with single-vote veto; empowers landlords, slows laws.',
        effects: [{ label: '+55% Landowner Clout', tone: 'neutral' }, { label: '+Noble Loyalty', tone: 'pos' }, { label: '-14% Law Pass Odds', tone: 'neg' }],
        esoteric: true,
      },
      {
        index: 6, key: 'serene_doge', name: 'Serene Doge & Council of Ten',
        summary: 'Secretive Venetian oligarchy; high stability, suppresses unrest.',
        effects: [{ label: '+11% Legitimacy', tone: 'pos' }, { label: '-Unrest Drift', tone: 'pos' }, { label: '+7% Private Invest', tone: 'pos' }],
        esoteric: true,
      },
      {
        index: 7, key: 'technocratic_directorate', name: 'Technocratic Directorate',
        summary: 'Rule by engineers and academies; surges research and industry.',
        effects: [{ label: '+22% Research Speed', tone: 'pos' }, { label: '+14% Tax Reach', tone: 'pos' }, { label: '+40% Intelligentsia Clout', tone: 'neutral' }],
        esoteric: true,
      },
      {
        index: 8, key: 'syndicalist_commune', name: 'Syndicalist Council Commune',
        summary: 'Federated worker councils; Trade Unions lead collective economy.',
        effects: [{ label: '+50% Trade Union Clout', tone: 'neutral' }, { label: '+14% Mobility', tone: 'pos' }, { label: '+4% Welfare Cost', tone: 'neg' }],
        esoteric: true,
      },
    ],
  },
  {
    id: 1,
    key: 'voting',
    name: 'Voting',
    domain: 'power',
    icon: 'ballot',
    varnAxis: 4,
    options: [
      {
        index: 0, key: 'autocracy', name: 'No Voting',
        summary: 'Ruler appoints cabinet; zero election mandate.',
        effects: [{ label: '+4% Base Legitimacy', tone: 'neutral' }, { label: '-6% Mobility', tone: 'neg' }],
      },
      {
        index: 1, key: 'landed_voting', name: 'Landed Franchise',
        summary: 'Only estate owners vote; empowers landowners.',
        effects: [{ label: '+5% Legitimacy', tone: 'pos' }, { label: '+Landowners Clout', tone: 'neutral' }],
      },
      {
        index: 2, key: 'census_suffrage', name: 'Wealth Suffrage',
        summary: 'Rich taxpayers vote; empowers merchants and industrialists.',
        effects: [{ label: '+6% Private Invest', tone: 'pos' }, { label: '+5% Tax Reach', tone: 'pos' }, { label: '+4% Literacy', tone: 'pos' }],
      },
      {
        index: 3, key: 'universal_male', name: 'Universal Male Suffrage',
        summary: 'All adult men vote; boosts legitimacy and literacy.',
        effects: [{ label: '+8% Legitimacy', tone: 'pos' }, { label: '+6% Literacy', tone: 'pos' }, { label: '+8% Mobility', tone: 'pos' }],
      },
      {
        index: 4, key: 'universal_suffrage', name: 'Universal Suffrage',
        summary: 'Every citizen votes; highest legitimacy, lowest exclusion unrest.',
        effects: [{ label: '+12% Legitimacy', tone: 'pos' }, { label: '+9% Literacy', tone: 'pos' }, { label: '+12% Mobility', tone: 'pos' }],
      },
      {
        index: 5, key: 'venetian_sortition', name: 'Venetian Sortition (Ballot by Lot)',
        summary: 'Multi-stage lottery bars parties; slashes faction clash.',
        effects: [{ label: 'No Political Parties', tone: 'neutral' }, { label: '-50% Coalition Clash', tone: 'pos' }, { label: '+9% Legitimacy', tone: 'pos' }],
        esoteric: true,
      },
      {
        index: 6, key: 'corporatist_chambers', name: 'Corporatist Guild Chambers',
        summary: 'Seats allocated by trade syndicates; empowers urban guilds.',
        effects: [{ label: 'Enables Guild Parties', tone: 'pos' }, { label: '+Middle-Class Clout', tone: 'pos' }, { label: '+6% Tax Reach', tone: 'pos' }],
        esoteric: true,
      },
    ],
  },
  {
    id: 2,
    key: 'economic_system',
    name: 'Economic System',
    domain: 'economy',
    icon: 'gear',
    varnAxis: 9,
    options: [
      {
        index: 0, key: 'traditionalism', name: 'Traditionalism & Guilds',
        summary: 'Old guild rules; weak investment and slow mobility.',
        effects: [{ label: '-10% Tax Reach', tone: 'neg' }, { label: '-15% Mobility', tone: 'neg' }],
      },
      {
        index: 1, key: 'mercantilism', name: 'Mercantilism',
        summary: 'Trade charters; +10% tariffs, moderate private capital.',
        effects: [{ label: '+10% Tariffs', tone: 'pos' }, { label: '18% Private Invest', tone: 'neutral' }],
      },
      {
        index: 2, key: 'interventionism', name: 'Interventionism',
        summary: 'State subsidies plus private factories; balanced growth.',
        effects: [{ label: '+6% Tax Reach', tone: 'pos' }, { label: '25% Private Invest', tone: 'pos' }, { label: '35% State Build', tone: 'neutral' }],
      },
      {
        index: 3, key: 'laissez_faire', name: 'Laissez-Faire',
        summary: 'Private capitalists build fastest; lowest state spending.',
        effects: [{ label: '38% Private Invest', tone: 'pos' }, { label: '+14% Mobility', tone: 'pos' }, { label: '+8% Tax Reach', tone: 'pos' }],
      },
      {
        index: 4, key: 'state_directed', name: 'State-Directed Economy',
        summary: 'State funds 75% of construction; peak tax capture.',
        effects: [{ label: '+12% Tax Reach', tone: 'pos' }, { label: '75% State Build', tone: 'neutral' }, { label: '+4% Welfare Cost', tone: 'neg' }],
      },
      {
        index: 5, key: 'colbertist_manufactories', name: 'Colbertist Royal Manufactories',
        summary: 'Crown luxury monopolies with export bounties and tariff shield.',
        effects: [{ label: '+12% Tariff Shield', tone: 'pos' }, { label: '45% State Build', tone: 'neutral' }, { label: '+8% Tax Reach', tone: 'pos' }],
        esoteric: true,
      },
      {
        index: 6, key: 'distributist_commons', name: 'Distributist Guild Commons',
        summary: 'Artisan cooperatives spread ownership and lift middle-class SoL.',
        effects: [{ label: '+6% Legitimacy', tone: 'pos' }, { label: '22% Cooperative Invest', tone: 'pos' }, { label: '+4% Literacy', tone: 'pos' }],
        esoteric: true,
      },
    ],
  },
  {
    id: 3,
    key: 'trade_policy',
    name: 'Trade Policy',
    domain: 'economy',
    icon: 'anchor',
    varnAxis: 5,
    options: [
      {
        index: 0, key: 'isolationism', name: 'Isolationism',
        summary: 'Blocks foreign trade; shields workshops, slows tech.',
        effects: [{ label: '45% Tariff Wall', tone: 'neutral' }, { label: '-5% Private Invest', tone: 'neg' }, { label: '-4% Literacy', tone: 'neg' }],
      },
      {
        index: 1, key: 'protectionism', name: 'Protectionism',
        summary: 'High 22% tariffs fund treasury and shield factories.',
        effects: [{ label: '+22% Tariff Income', tone: 'pos' }, { label: 'Shields Local Goods', tone: 'neutral' }],
      },
      {
        index: 2, key: 'balanced_tariffs', name: 'Balanced Tariffs',
        summary: 'Moderate 10% customs duties with open sea lanes.',
        effects: [{ label: '10% Tariffs', tone: 'neutral' }, { label: '+2% Private Invest', tone: 'pos' }],
      },
      {
        index: 3, key: 'free_trade', name: 'Free Trade',
        summary: 'Zero tariffs; peak trade volume and cheaper goods.',
        effects: [{ label: '0% Tariffs', tone: 'neutral' }, { label: '+6% Private Invest', tone: 'pos' }, { label: '+6% Mobility', tone: 'pos' }],
      },
    ],
  },
  {
    id: 4,
    key: 'taxation',
    name: 'Taxation',
    domain: 'economy',
    icon: 'coin',
    varnAxis: 8,
    options: [
      {
        index: 0, key: 'consumption_poll', name: 'Consumption & Poll Tax',
        summary: 'Flat head tax; hits poor households, spares elites.',
        effects: [{ label: '+5% Private Invest', tone: 'pos' }, { label: '-5% Tax Reach', tone: 'neg' }, { label: '+Poor Unrest', tone: 'neg' }],
      },
      {
        index: 1, key: 'land_tribute', name: 'Land & Tribute Tax',
        summary: 'Taxes farms and estates; fades as industry grows.',
        effects: [{ label: '+2% Private Invest', tone: 'pos' }, { label: '-3% Mobility', tone: 'neg' }],
      },
      {
        index: 2, key: 'per_capita', name: 'Per-Capita Tax',
        summary: 'Uniform household tax; solid early revenue.',
        effects: [{ label: '+6% Tax Yield', tone: 'pos' }, { label: '+2% Mobility', tone: 'pos' }],
      },
      {
        index: 3, key: 'proportional', name: 'Proportional Tax',
        summary: 'Income tax scaling with GDP; strong steady yield.',
        effects: [{ label: '+14% Tax Yield', tone: 'pos' }, { label: '+4% Legitimacy', tone: 'pos' }],
      },
      {
        index: 4, key: 'progressive', name: 'Progressive Tax',
        summary: 'Taxes rich most; peak tax yield, calms workers.',
        effects: [{ label: '+22% Tax Yield', tone: 'pos' }, { label: '+6% Legitimacy', tone: 'pos' }, { label: '-6% Private Invest', tone: 'neg' }],
      },
      {
        index: 5, key: 'tax_farming', name: 'Tax Farming (Ferme Générale)',
        summary: 'Private financiers collect taxes; fast cash, angers peasants.',
        effects: [{ label: '+16% Tax Yield', tone: 'pos' }, { label: '+25% Merchant Clout', tone: 'neutral' }, { label: '+Peasant Unrest', tone: 'neg' }],
        esoteric: true,
      },
      {
        index: 6, key: 'physiocratic_land_tax', name: 'Physiocratic Single Land Tax',
        summary: 'Taxes only land rent; booms urban industry, angers landlords.',
        effects: [{ label: '+11% Private Invest', tone: 'pos' }, { label: '+10% Mobility', tone: 'pos' }, { label: '-Landowner Approval', tone: 'neg' }],
        esoteric: true,
      },
    ],
  },
  {
    id: 5,
    key: 'bureaucracy',
    name: 'Civil Administration',
    domain: 'power',
    icon: 'quill',
    varnAxis: 6,
    options: [
      {
        index: 0, key: 'hereditary', name: 'Hereditary Offices',
        summary: 'Nobles hold posts; low upkeep, high tax waste.',
        effects: [{ label: 'Low Salary Cost', tone: 'pos' }, { label: '-14% Tax Reach', tone: 'neg' }],
      },
      {
        index: 1, key: 'patronage', name: 'Patronage',
        summary: 'Court appoints clerks; moderate loyalty, some waste.',
        effects: [{ label: '+4% Private Invest', tone: 'pos' }, { label: '-6% Tax Reach', tone: 'neg' }],
      },
      {
        index: 2, key: 'appointed', name: 'Appointed Clerks',
        summary: 'Salaried civil servants improve tax collection.',
        effects: [{ label: '+4% Tax Reach', tone: 'pos' }, { label: '+4% Literacy', tone: 'pos' }],
      },
      {
        index: 3, key: 'meritocratic', name: 'Meritocratic Civil Service',
        summary: 'Exam-hired officials maximize tax yield and state control.',
        effects: [{ label: '+16% Tax Reach', tone: 'pos' }, { label: '+6% Literacy', tone: 'pos' }, { label: '+10% Mobility', tone: 'pos' }],
      },
      {
        index: 4, key: 'venality_of_offices', name: 'Venality of Offices (Paulette)',
        summary: 'Sells judicial posts for steady cash and noble loyalty.',
        effects: [{ label: '+4% Office-Sale Cash', tone: 'pos' }, { label: '+Landowner Loyalty', tone: 'pos' }, { label: '-5% Tax Reach', tone: 'neg' }],
        esoteric: true,
      },
      {
        index: 5, key: 'cameralist_boards', name: 'Cameralist Collegiate Boards',
        summary: 'Rational state colleges maximize fiscal order and control.',
        effects: [{ label: '+18% Tax Reach', tone: 'pos' }, { label: '+5% Literacy', tone: 'pos' }, { label: '+8% State Build', tone: 'pos' }],
        esoteric: true,
      },
    ],
  },
  {
    id: 6,
    key: 'labor_welfare',
    name: 'Labor & Welfare',
    domain: 'society',
    icon: 'anvil',
    varnAxis: 1,
    options: [
      {
        index: 0, key: 'unregulated', name: 'Unregulated Labor',
        summary: 'No worker rules; cheap wages, rising factory unrest.',
        effects: [{ label: '+5% Private Invest', tone: 'pos' }, { label: '+Worker Unrest', tone: 'neg' }],
      },
      {
        index: 1, key: 'poor_laws', name: 'Poor Laws',
        summary: 'Basic local relief curbs extreme starvation.',
        effects: [{ label: '-Unrest in Famine', tone: 'pos' }, { label: '+3% Welfare Cost', tone: 'neg' }],
      },
      {
        index: 2, key: 'factory_acts', name: 'Factory Regulations',
        summary: 'Limits hours & child labor; lifts worker SoL.',
        effects: [{ label: '+5% Literacy', tone: 'pos' }, { label: '-Strikes', tone: 'pos' }, { label: '+5% Welfare Cost', tone: 'neg' }],
      },
      {
        index: 3, key: 'social_insurance', name: 'Social Insurance',
        summary: 'Worker pensions and safety rules steady cities.',
        effects: [{ label: '+6% Legitimacy', tone: 'pos' }, { label: '+Worker SoL', tone: 'pos' }, { label: '+7% Welfare Cost', tone: 'neg' }],
      },
      {
        index: 4, key: 'comprehensive_welfare', name: 'Comprehensive Welfare',
        summary: 'Full safety net; highest stability, heavy treasury cost.',
        effects: [{ label: '+8% Legitimacy', tone: 'pos' }, { label: '+8% Literacy', tone: 'pos' }, { label: '+9% Welfare Cost', tone: 'neg' }],
      },
    ],
  },
  {
    id: 7,
    key: 'land_reform',
    name: 'Land & Estates',
    domain: 'economy',
    icon: 'wheat',
    varnAxis: 0,
    options: [
      {
        index: 0, key: 'hereditary_estates', name: 'Hereditary Estates',
        summary: 'Nobles own rural land; strong aristocratic clout.',
        effects: [{ label: '+Landowners Clout', tone: 'neutral' }, { label: '-Peasant Mobility', tone: 'neg' }],
      },
      {
        index: 1, key: 'commercial_estates', name: 'Commercialized Agriculture',
        summary: 'Market estates boost farm output and profits.',
        effects: [{ label: '+Farm Output', tone: 'pos' }, { label: '+Rural Investment', tone: 'pos' }],
      },
      {
        index: 2, key: 'tenant_protections', name: 'Tenant Protections',
        summary: 'Caps land rents and secures peasant leases.',
        effects: [{ label: '+Farmer SoL', tone: 'pos' }, { label: '-Rural Unrest', tone: 'pos' }],
      },
      {
        index: 3, key: 'homesteading', name: 'Homestead & Land Reform',
        summary: 'Farmers own smallholdings; lifts peasant SoL and mobility.',
        effects: [{ label: '+Peasant SoL', tone: 'pos' }, { label: '+Social Mobility', tone: 'pos' }, { label: '-Landowners Clout', tone: 'neutral' }],
      },
      {
        index: 4, key: 'mir_communes', name: 'Mir / Obshchina Peasant Communes',
        summary: 'Collective village land sharing; calms countryside, slows migration.',
        effects: [{ label: '-Rural Unrest', tone: 'pos' }, { label: '+3% Legitimacy', tone: 'pos' }, { label: '-18% Urban Migration', tone: 'neg' }],
        esoteric: true,
      },
    ],
  },
  {
    id: 8,
    key: 'church_state',
    name: 'Church & State',
    domain: 'power',
    icon: 'pillar',
    varnAxis: 2,
    options: [
      {
        index: 0, key: 'state_religion', name: 'State Religion',
        summary: 'Clergy back state stability; slower secular science.',
        effects: [{ label: '+Traditionalist Loyalty', tone: 'pos' }, { label: '-Research Speed', tone: 'neg' }],
      },
      {
        index: 1, key: 'established_church', name: 'Established Church',
        summary: 'Official faith with tolerated minorities.',
        effects: [{ label: '+Moderate Stability', tone: 'pos' }, { label: 'Balanced Clout', tone: 'neutral' }],
      },
      {
        index: 2, key: 'freedom_conscience', name: 'Freedom of Conscience',
        summary: 'Religious toleration lifts literacy and urban migration.',
        effects: [{ label: '+Literacy Growth', tone: 'pos' }, { label: '+Urban Migration', tone: 'pos' }],
      },
      {
        index: 3, key: 'total_separation', name: 'Total Separation',
        summary: 'Secular state maximizes research and pluralist legitimacy.',
        effects: [{ label: '+Research Speed', tone: 'pos' }, { label: '+Pluralist Legitimacy', tone: 'pos' }],
      },
    ],
  },
  {
    id: 9,
    key: 'army_model',
    name: 'Army & Conscription',
    domain: 'society',
    icon: 'shield',
    varnAxis: 3,
    options: [
      {
        index: 0, key: 'noble_levies', name: 'Noble Levies',
        summary: 'Feudal troops; cheap upkeep, small fighting force.',
        effects: [{ label: '-Army Upkeep', tone: 'pos' }, { label: '-Combat Quality', tone: 'neg' }],
      },
      {
        index: 1, key: 'professional_army', name: 'Professional Standing Army',
        summary: 'Trained career soldiers with high combat power.',
        effects: [{ label: '+Army Quality', tone: 'pos' }, { label: '+Military Upkeep', tone: 'neg' }],
      },
      {
        index: 2, key: 'national_militia', name: 'National Militia',
        summary: 'Citizen defense forces; low peacetime treasury cost.',
        effects: [{ label: '+Home Defense', tone: 'pos' }, { label: '-Peacetime Upkeep', tone: 'pos' }],
      },
      {
        index: 3, key: 'mass_conscription', name: 'Mass Conscription',
        summary: 'Huge wartime manpower; raises war weariness.',
        effects: [{ label: '+Max Manpower', tone: 'pos' }, { label: '+War Exhaustion', tone: 'neg' }],
      },
    ],
  },
  {
    id: 10,
    key: 'free_speech',
    name: 'Press & Speech',
    domain: 'power',
    icon: 'scroll',
    varnAxis: 7,
    options: [
      {
        index: 0, key: 'royal_censorship', name: 'Royal Censorship',
        summary: 'State censors press; curbs radicals, slows literacy.',
        effects: [{ label: '-Radical Spread', tone: 'pos' }, { label: '-Literacy Growth', tone: 'neg' }],
      },
      {
        index: 1, key: 'licensed_press', name: 'Licensed Press',
        summary: 'Chartered papers; balanced stability and news.',
        effects: [{ label: 'Steady Stability', tone: 'neutral' }, { label: '+Modest Literacy', tone: 'pos' }],
      },
      {
        index: 2, key: 'right_of_assembly', name: 'Right of Assembly',
        summary: 'Open civic clubs; faster tech spread and active politics.',
        effects: [{ label: '+Tech Spread', tone: 'pos' }, { label: '+Political Engagement', tone: 'neutral' }],
      },
      {
        index: 3, key: 'protected_speech', name: 'Protected Free Speech',
        summary: 'Full press freedom; peak literacy and tech speed.',
        effects: [{ label: '+Peak Literacy', tone: 'pos' }, { label: '+Research Speed', tone: 'pos' }],
      },
    ],
  },
  {
    id: 11,
    key: 'serfdom',
    name: 'Serfdom & Freedom',
    domain: 'society',
    icon: 'chains',
    varnAxis: 10,
    options: [
      {
        index: 0, key: 'bonded_serfdom', name: 'Bonded Serfdom',
        summary: 'Peasants bound to land; blocks factories and literacy.',
        effects: [{ label: '-35% Mobility', tone: 'neg' }, { label: '-8% Literacy', tone: 'neg' }],
      },
      {
        index: 1, key: 'indentured_tenancy', name: 'Indentured Tenancies',
        summary: 'Customary dues remain; slow shift to cities.',
        effects: [{ label: '-15% Mobility', tone: 'neg' }, { label: 'Slow Urbanization', tone: 'neutral' }],
      },
      {
        index: 2, key: 'free_peasantry', name: 'Free Peasantry',
        summary: 'Free farmers can move to workshops and mines.',
        effects: [{ label: '+Urban Migration', tone: 'pos' }, { label: '+Factory Hiring', tone: 'pos' }],
      },
      {
        index: 3, key: 'full_civil_equality', name: 'Full Civil Equality',
        summary: 'Equal legal rights; peak mobility and tax reach.',
        effects: [{ label: '+Peak Mobility', tone: 'pos' }, { label: '+Tax Reach', tone: 'pos' }, { label: '+Literacy', tone: 'pos' }],
      },
    ],
  },
  {
    id: 12,
    key: 'education',
    name: 'Education & Schools',
    domain: 'society',
    icon: 'book',
    varnAxis: 11,
    options: [
      {
        index: 0, key: 'no_schools', name: 'No Public Schools',
        summary: 'Private tutors only; zero upkeep, stagnant literacy.',
        effects: [{ label: '£0 School Upkeep', tone: 'pos' }, { label: '-Literacy Growth', tone: 'neg' }],
      },
      {
        index: 1, key: 'religious_schools', name: 'Parish Schools',
        summary: 'Church primary schools; modest literacy at low cost.',
        effects: [{ label: '+Modest Literacy', tone: 'pos' }, { label: '+Clergy Clout', tone: 'neutral' }],
      },
      {
        index: 2, key: 'private_academies', name: 'Private Academies',
        summary: 'Paid town schools train clerks and engineers.',
        effects: [{ label: '+Middle-Class Skills', tone: 'pos' }, { label: 'Low State Cost', tone: 'pos' }],
      },
      {
        index: 3, key: 'public_schools', name: 'Public Universal Schools',
        summary: 'State schools for all; fastest literacy and research.',
        effects: [{ label: '+Peak Literacy', tone: 'pos' }, { label: '+Research Speed', tone: 'pos' }, { label: '+School Upkeep', tone: 'neg' }],
      },
    ],
  },
  {
    id: 13,
    key: 'colonial_policy',
    name: 'Overseas Policy',
    domain: 'society',
    icon: 'compass',
    varnAxis: 12,
    options: [
      {
        index: 0, key: 'no_colonial', name: 'Continental Focus',
        summary: 'Keeps budget and fleets focused on home defense.',
        effects: [{ label: '-Naval Upkeep', tone: 'pos' }, { label: '+Home Focus', tone: 'neutral' }],
      },
      {
        index: 1, key: 'chartered_companies', name: 'Chartered Companies',
        summary: 'Merchant charters boost overseas trade profits.',
        effects: [{ label: '+Trade Capacity', tone: 'pos' }, { label: '+Merchant Profit', tone: 'pos' }],
      },
      {
        index: 2, key: 'colonial_settlement', name: 'Maritime Settlement',
        summary: 'Expands port commerce and overseas shipping.',
        effects: [{ label: '+Port Trade', tone: 'pos' }, { label: '+Prestige', tone: 'pos' }],
      },
      {
        index: 3, key: 'imperial_expansion', name: 'Imperial Expansion',
        summary: 'Aggressive overseas reach; high prestige, higher navy cost.',
        effects: [{ label: '+15% Prestige', tone: 'pos' }, { label: '+Trade Reach', tone: 'pos' }, { label: '+Navy Upkeep', tone: 'neg' }],
      },
    ],
  },
  {
    id: 14,
    key: 'public_relief',
    name: 'Public Relief & Health',
    domain: 'society',
    icon: 'heart',
    varnAxis: 13,
    options: [
      {
        index: 0, key: 'private_charity', name: 'Private Charity',
        summary: 'No state relief; zero treasury burden.',
        effects: [{ label: '£0 Health Upkeep', tone: 'pos' }, { label: 'Higher Mortality', tone: 'neg' }],
      },
      {
        index: 1, key: 'parish_relief', name: 'Parish Relief',
        summary: 'Local alms cushion lean harvests slightly.',
        effects: [{ label: '-Famine Shock', tone: 'pos' }, { label: 'Low Upkeep', tone: 'neutral' }],
      },
      {
        index: 2, key: 'municipal_clinics', name: 'Municipal Clinics',
        summary: 'Town hospitals boost pop growth and calm cities.',
        effects: [{ label: '+Pop Growth', tone: 'pos' }, { label: '-Urban Unrest', tone: 'pos' }],
      },
      {
        index: 3, key: 'public_health', name: 'Public Health System',
        summary: 'Universal care lifts pop growth and SoL.',
        effects: [{ label: '+Peak Pop Growth', tone: 'pos' }, { label: '+SoL Floor', tone: 'pos' }, { label: '+Health Upkeep', tone: 'neg' }],
      },
    ],
  },
  {
    id: 15,
    key: 'banking_credit',
    name: 'Banking & Credit',
    domain: 'economy',
    icon: 'bank',
    varnAxis: 15,
    options: [
      {
        index: 0, key: 'hard_money', name: 'Bullion Hard Money',
        summary: 'Gold/silver standard; low inflation, tight credit.',
        effects: [{ label: 'Low Inflation', tone: 'pos' }, { label: '-Credit Limit', tone: 'neg' }],
      },
      {
        index: 1, key: 'chartered_bank', name: 'Chartered National Bank',
        summary: 'National bank deepens credit and lowers loan interest.',
        effects: [{ label: '+Credit Limit', tone: 'pos' }, { label: '-Loan Interest', tone: 'pos' }],
      },
      {
        index: 2, key: 'joint_stock_banking', name: 'Joint-Stock Free Banking',
        summary: 'Private banks fuel rapid factory lending.',
        effects: [{ label: '+Private Capital', tone: 'pos' }, { label: '+Industrial Loans', tone: 'pos' }],
      },
      {
        index: 3, key: 'central_reserve', name: 'Central Reserve Credit',
        summary: 'Modern central bank; peak credit and lowest interest.',
        effects: [{ label: '+Peak Credit Limit', tone: 'pos' }, { label: '-Lowest Interest APR', tone: 'pos' }],
      },
      {
        index: 4, key: 'public_giro_bank', name: 'Public Giro Bank & Monti di Pietà',
        summary: 'Civic clearing bank slashes loan interest and aids trade.',
        effects: [{ label: '-1.8% Loan APR', tone: 'pos' }, { label: '-3% Trade Friction', tone: 'pos' }, { label: '+5% Private Invest', tone: 'pos' }],
        esoteric: true,
      },
      {
        index: 5, key: 'land_assignats', name: 'Land-Backed Assignats',
        summary: 'Revolutionary fiat notes expand credit with inflation risk.',
        effects: [{ label: '+38% Credit Limit', tone: 'pos' }, { label: '+8% Private Invest', tone: 'pos' }, { label: '+Inflation & Unrest', tone: 'neg' }],
        esoteric: true,
      },
    ],
  },
];
