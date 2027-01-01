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
  /** Minimum country tech era (0..6) required to enact this law. */
  readonly minTechEra?: number;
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
        minTechEra: 4,
      },
      {
        index: 8, key: 'syndicalist_commune', name: 'Syndicalist Council Commune',
        summary: 'Federated worker councils; Trade Unions lead collective economy.',
        effects: [{ label: '+50% Trade Union Clout', tone: 'neutral' }, { label: '+14% Mobility', tone: 'pos' }, { label: '+4% Welfare Cost', tone: 'neg' }],
        esoteric: true,
        minTechEra: 4,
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
        minTechEra: 2,
      },
      {
        index: 4, key: 'universal_suffrage', name: 'Universal Suffrage',
        summary: 'Every citizen votes; highest legitimacy, lowest exclusion unrest.',
        effects: [{ label: '+12% Legitimacy', tone: 'pos' }, { label: '+9% Literacy', tone: 'pos' }, { label: '+12% Mobility', tone: 'pos' }],
        minTechEra: 5,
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
        summary: 'Old guild rules; heavy drag on factories, taxes, and research.',
        effects: [{ label: '-22% to -32% Factory Output', tone: 'neg' }, { label: '-18% Research Speed', tone: 'neg' }, { label: '-10% Tax Reach', tone: 'neg' }],
      },
      {
        index: 1, key: 'mercantilism', name: 'Mercantilism',
        summary: 'Trade charters; +10% tariffs, moderate private capital.',
        effects: [{ label: '+10% Tariffs', tone: 'pos' }, { label: '18% Reinvestment', tone: 'neutral' }, { label: '-10% Heavy Industry', tone: 'neg' }],
      },
      {
        index: 2, key: 'interventionism', name: 'Interventionism',
        summary: 'State subsidies plus private factories; balanced growth.',
        effects: [{ label: '+6% Heavy Industry', tone: 'pos' }, { label: '25% Reinvestment', tone: 'pos' }, { label: '35% State Build Share', tone: 'neutral' }],
      },
      {
        index: 3, key: 'laissez_faire', name: 'Laissez-Faire',
        summary: 'Peak private industry and capital growth; light state role.',
        effects: [{ label: '+14% Heavy Industry', tone: 'pos' }, { label: '38% Reinvestment', tone: 'pos' }, { label: '+6% Research Speed', tone: 'pos' }],
      },
      {
        index: 4, key: 'state_directed', name: 'State-Directed Economy',
        summary: 'State funds 75% of construction; peak tax capture.',
        effects: [{ label: '+10% Heavy Industry', tone: 'pos' }, { label: '75% State Build Share', tone: 'neutral' }, { label: '+12% Tax Reach', tone: 'pos' }],
        minTechEra: 4,
      },
      {
        index: 5, key: 'colbertist_manufactories', name: 'Colbertist Royal Manufactories',
        summary: 'Crown luxury monopolies with tariff shield.',
        effects: [{ label: '+16% Textile/Craft Output', tone: 'pos' }, { label: '+12% Tariff Shield', tone: 'pos' }, { label: '+8% Tax Reach', tone: 'pos' }],
        esoteric: true,
      },
      {
        index: 6, key: 'distributist_commons', name: 'Distributist Guild Commons',
        summary: 'Artisan cooperatives spread ownership and lift middle-class SoL.',
        effects: [{ label: '+4% Craft Output', tone: 'pos' }, { label: '-10% Heavy Industry', tone: 'neg' }, { label: '+6% Legitimacy', tone: 'pos' }],
        esoteric: true,
      },
      {
        index: 7, key: 'agrarian_industry_ban', name: 'Agrarian Ban on Industry',
        summary: 'Bans factories and machines; resets economy back toward medieval farms.',
        effects: [{ label: '-78% Heavy Industry', tone: 'neg' }, { label: '-52% Research Speed', tone: 'neg' }, { label: '+8% Farm Output', tone: 'pos' }],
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
        summary: 'Statutory port closure; only trace smuggling enters, slows tech.',
        effects: [{ label: 'Closed Ports (-80% Flow)', tone: 'neutral' }, { label: '-5% Private Invest', tone: 'neg' }, { label: '-4% Literacy', tone: 'neg' }],
      },
      {
        index: 1, key: 'protectionism', name: 'Protectionism',
        summary: 'High duties (22% base, up to 50%) shield domestic industry.',
        effects: [{ label: '+22% Base Duty', tone: 'pos' }, { label: 'Up to 50% Tariff', tone: 'neutral' }],
      },
      {
        index: 2, key: 'balanced_tariffs', name: 'Balanced Tariffs',
        summary: 'Moderate 10–15% customs duties (Cobden-Chevalier style).',
        effects: [{ label: '10% Base Duty', tone: 'neutral' }, { label: '+2% Private Invest', tone: 'pos' }],
      },
      {
        index: 3, key: 'free_trade', name: 'Free Trade',
        summary: 'Revenue-only duties (0–5% import cap, 0% export duty).',
        effects: [{ label: '0–5% Import Cap', tone: 'pos' }, { label: '0% Export Duty', tone: 'pos' }, { label: '+6% Private Invest', tone: 'pos' }],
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
        minTechEra: 3,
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
        summary: 'No worker rules; cheap wages boost profit, slightly more unrest.',
        effects: [{ label: '+5% Private Invest', tone: 'pos' }, { label: '+2% Mobility', tone: 'pos' }, { label: '-2% Literacy', tone: 'neg' }],
      },
      {
        index: 1, key: 'poor_laws', name: 'Poor Laws',
        summary: 'Basic local relief curbs extreme starvation.',
        effects: [{ label: '-Unrest in Famine', tone: 'pos' }, { label: '+1% Welfare Cost', tone: 'neg' }],
      },
      {
        index: 2, key: 'factory_acts', name: 'Factory Regulations',
        summary: 'Limits hours & child labor; lifts worker SoL.',
        effects: [{ label: '+3% Literacy', tone: 'pos' }, { label: '-Strikes', tone: 'pos' }, { label: '+3% Welfare Cost', tone: 'neg' }],
      },
      {
        index: 3, key: 'social_insurance', name: 'Social Insurance',
        summary: 'Worker pensions and safety rules steady cities.',
        effects: [{ label: '+5% Legitimacy', tone: 'pos' }, { label: '+5% Literacy', tone: 'pos' }, { label: '+5% Welfare Cost', tone: 'neg' }],
        minTechEra: 3,
      },
      {
        index: 4, key: 'comprehensive_welfare', name: 'Comprehensive Welfare',
        summary: 'Full safety net; highest stability, heavy treasury cost.',
        effects: [{ label: '+8% Legitimacy', tone: 'pos' }, { label: '+8% Literacy', tone: 'pos' }, { label: '+9% Welfare Cost', tone: 'neg' }],
        minTechEra: 4,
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
        summary: 'Nobles own rural land; lower farm output, strong aristocrat clout.',
        effects: [{ label: '-10% Farm Output', tone: 'neg' }, { label: '+22% Landowner Clout', tone: 'neutral' }],
      },
      {
        index: 1, key: 'commercial_estates', name: 'Commercialized Agriculture',
        summary: 'Market estates strongly boost farm output and profits.',
        effects: [{ label: '+14% Farm Output', tone: 'pos' }, { label: '+3% Investment', tone: 'pos' }],
      },
      {
        index: 2, key: 'tenant_protections', name: 'Tenant Protections',
        summary: 'Caps land rents and secures peasant leases.',
        effects: [{ label: '+4% Farm Output', tone: 'pos' }, { label: '+4% Mobility', tone: 'pos' }],
      },
      {
        index: 3, key: 'homesteading', name: 'Homestead & Land Reform',
        summary: 'Free smallholdings raise farm yield and empower Rural Folk.',
        effects: [{ label: '+12% Farm Output', tone: 'pos' }, { label: '+18% Rural Folk Clout', tone: 'neutral' }, { label: '-22% Landowner Clout', tone: 'neutral' }],
      },
      {
        index: 4, key: 'mir_communes', name: 'Mir / Obshchina Peasant Communes',
        summary: 'Collective village land sharing; calms countryside, slows migration.',
        effects: [{ label: '-6% Farm Output', tone: 'neg' }, { label: '-Rural Unrest', tone: 'pos' }, { label: '-18% Urban Migration', tone: 'neg' }],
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
        summary: 'Clergy back stability and crown rule; slower secular research.',
        effects: [{ label: '+25% Clergy Clout', tone: 'neutral' }, { label: '-14% Research Speed', tone: 'neg' }],
      },
      {
        index: 1, key: 'established_church', name: 'Established Church',
        summary: 'Official faith with tolerated minorities.',
        effects: [{ label: '+2% Legitimacy', tone: 'pos' }, { label: '-5% Research Speed', tone: 'neg' }],
      },
      {
        index: 2, key: 'freedom_conscience', name: 'Freedom of Conscience',
        summary: 'Religious toleration lifts research, literacy, and migration.',
        effects: [{ label: '+6% Research Speed', tone: 'pos' }, { label: '+4% Mobility', tone: 'pos' }],
      },
      {
        index: 3, key: 'total_separation', name: 'Total Separation',
        summary: 'Secular state maximizes research and curbs clerical clout.',
        effects: [{ label: '+15% Research Speed', tone: 'pos' }, { label: '-28% Clergy Clout', tone: 'neutral' }],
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
        summary: 'Peasants bound to land; severely cuts factories and mobility.',
        effects: [{ label: '-22% Factory Output', tone: 'neg' }, { label: '-25% Mobility', tone: 'neg' }, { label: '-5% Literacy', tone: 'neg' }],
      },
      {
        index: 1, key: 'indentured_tenancy', name: 'Indentured Tenancies',
        summary: 'Customary dues slow factory output and urbanization.',
        effects: [{ label: '-8% Factory Output', tone: 'neg' }, { label: '-8% Mobility', tone: 'neg' }],
      },
      {
        index: 2, key: 'free_peasantry', name: 'Free Peasantry',
        summary: 'Free farmers can move to workshops and mines.',
        effects: [{ label: '+6% Mobility', tone: 'pos' }, { label: 'Normal Factory Output', tone: 'neutral' }],
      },
      {
        index: 3, key: 'full_civil_equality', name: 'Full Civil Equality',
        summary: 'Equal legal rights; peak factory yield, mobility, and taxes.',
        effects: [{ label: '+6% Factory Output', tone: 'pos' }, { label: '+10% Mobility', tone: 'pos' }, { label: '+4% Tax Reach', tone: 'pos' }],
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
        minTechEra: 4,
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
        summary: 'Gold/silver standard; tight credit limit and costlier loans.',
        effects: [{ label: '-28% Credit Limit', tone: 'neg' }, { label: '+0.8% Loan APR', tone: 'neg' }],
      },
      {
        index: 1, key: 'chartered_bank', name: 'Chartered National Bank',
        summary: 'National bank anchors standard credit and lower interest.',
        effects: [{ label: '100% Credit Limit', tone: 'neutral' }, { label: '-0.4% Loan APR', tone: 'pos' }],
      },
      {
        index: 2, key: 'joint_stock_banking', name: 'Joint-Stock Free Banking',
        summary: 'Private banks expand credit for rapid factory lending.',
        effects: [{ label: '+20% Credit Limit', tone: 'pos' }, { label: '-0.9% Loan APR', tone: 'pos' }, { label: '+6% Investment', tone: 'pos' }],
      },
      {
        index: 3, key: 'central_reserve', name: 'Central Reserve Credit',
        summary: 'Modern central bank; peak credit limit and cheap loans.',
        effects: [{ label: '+45% Credit Limit', tone: 'pos' }, { label: '-1.6% Loan APR', tone: 'pos' }],
        minTechEra: 4,
      },
      {
        index: 4, key: 'public_giro_bank', name: 'Public Giro Bank & Monti di Pietà',
        summary: 'Civic clearing bank slashes loan interest and aids trade.',
        effects: [{ label: '+18% Credit Limit', tone: 'pos' }, { label: '-1.8% Loan APR', tone: 'pos' }, { label: '-3% Trade Friction', tone: 'pos' }],
        esoteric: true,
      },
      {
        index: 5, key: 'land_assignats', name: 'Land-Backed Assignats',
        summary: 'Revolutionary fiat notes expand credit with inflation risk.',
        effects: [{ label: '+38% Credit Limit', tone: 'pos' }, { label: '+2.5% Loan APR', tone: 'neg' }, { label: '+3.5% Inflation', tone: 'neg' }],
        esoteric: true,
        minTechEra: 2,
      },
    ],
  },
];
