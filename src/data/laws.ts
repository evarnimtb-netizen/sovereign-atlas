/**
 * v9.0 Wave 2 — Complete 16 Law Groups (1:1 bijection with Varn's 16 issue axes).
 * Indices 0..6 preserve the legacy 7 categories verbatim; 7..15 add the 9 new categories.
 */

export type LawDomainId = 'power' | 'economy' | 'society';

export interface LawOptionV9 {
  readonly index: number;
  readonly key: string;
  readonly name: string;
  readonly summary: string;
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
      { index: 0, key: 'absolutism', name: 'Absolutist Monarchy', summary: 'Central crown authority; rapid decrees, high backlash.' },
      { index: 1, key: 'feudal_monarchy', name: 'Estate Monarchy', summary: 'Estates share crown power; stable nobles, weaker fiscal reach.' },
      { index: 2, key: 'constitutional_monarchy', name: 'Constitutional Monarchy', summary: 'Crown balanced by charter parliament; steady legitimacy.' },
      { index: 3, key: 'merchant_oligarchy', name: 'Merchant Oligarchy', summary: 'Civic patricians & charters; strong credit and trade.' },
      { index: 4, key: 'parliamentary_republic', name: 'Parliamentary Republic', summary: 'Broad coalition rule; high innovation and social mobility.' },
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
      { index: 0, key: 'autocracy', name: 'No Voting', summary: 'All power rests with the sovereign cabinet.' },
      { index: 1, key: 'landed_voting', name: 'Landed Franchise', summary: 'Titled estates elect representatives.' },
      { index: 2, key: 'census_suffrage', name: 'Wealth Suffrage', summary: 'Merchants & capitalists dominate the chamber.' },
      { index: 3, key: 'universal_male', name: 'Universal Male Suffrage', summary: 'Mass political mobilization and higher literacy pressure.' },
      { index: 4, key: 'universal_suffrage', name: 'Universal Suffrage', summary: 'Widest legitimacy base; lowest unrest from exclusion.' },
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
      { index: 0, key: 'traditionalism', name: 'Traditionalism & Guilds', summary: 'Rigid local guilds; low private reinvestment.' },
      { index: 1, key: 'mercantilism', name: 'Mercantilism', summary: 'Chartered monopolies & treasury bullion focus.' },
      { index: 2, key: 'interventionism', name: 'Interventionism', summary: 'Mixed state subsidies and private capital.' },
      { index: 3, key: 'laissez_faire', name: 'Laissez-Faire', summary: 'Peak private investment & fastest market clearing.' },
      { index: 4, key: 'state_directed', name: 'State-Directed Economy', summary: 'Direct state industrialization & heavy fiscal control.' },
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
      { index: 0, key: 'isolationism', name: 'Isolationism', summary: 'Minimal foreign trade; insulates domestic producers.' },
      { index: 1, key: 'protectionism', name: 'Protectionism', summary: 'High tariffs shelter infant industry and fill treasury.' },
      { index: 2, key: 'balanced_tariffs', name: 'Balanced Tariffs', summary: 'Moderate customs duties with open maritime lanes.' },
      { index: 3, key: 'free_trade', name: 'Free Trade', summary: 'Zero barriers; maximum route throughput & lower prices.' },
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
      { index: 0, key: 'consumption_poll', name: 'Consumption & Poll Tax', summary: 'Regressive excises; light on elites, heavy on poor.' },
      { index: 1, key: 'land_tribute', name: 'Land & Tribute Tax', summary: 'Tied to agrarian estates; erodes in industrial eras.' },
      { index: 2, key: 'per_capita', name: 'Per-Capita Tax', summary: 'Uniform civic assessment across all households.' },
      { index: 3, key: 'proportional', name: 'Proportional Tax', summary: 'Steady income tax scaling with real GDP growth.' },
      { index: 4, key: 'progressive', name: 'Progressive Tax', summary: 'High revenue yield & lower unrest, cooler reinvestment.' },
    ],
  },
  {
    id: 5,
    key: 'bureaucracy',
    name: 'Bureaucracy',
    domain: 'power',
    icon: 'quill',
    varnAxis: 6,
    options: [
      { index: 0, key: 'hereditary', name: 'Hereditary Offices', summary: 'Nobles hold provincial posts; low upkeep, high waste.' },
      { index: 1, key: 'patronage', name: 'Patronage', summary: 'Court factions appoint clerks; moderate loyalty.' },
      { index: 2, key: 'appointed', name: 'Appointed Clerks', summary: 'Salaried civil servants improve tax collection.' },
      { index: 3, key: 'meritocratic', name: 'Meritocratic Civil Service', summary: 'Exam-selected officials maximize tax efficiency & talent.' },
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
      { index: 0, key: 'unregulated', name: 'Unregulated Labor', summary: 'No worker protections; cheap labor, high unrest.' },
      { index: 1, key: 'poor_laws', name: 'Poor Laws', summary: 'Minimal municipal relief; curbs extreme destitution.' },
      { index: 2, key: 'factory_acts', name: 'Factory Regulations', summary: 'Limits hours & child labor; lifts worker SoL.' },
      { index: 3, key: 'social_insurance', name: 'Social Insurance', summary: 'Contributory pensions & workplace safety.' },
      { index: 4, key: 'comprehensive_welfare', name: 'Comprehensive Welfare', summary: 'Strongest social floor; high fiscal upkeep.' },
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
      { index: 0, key: 'hereditary_estates', name: 'Hereditary Estates', summary: 'Aristocratic manors dominate rural land & grain rents.' },
      { index: 1, key: 'commercial_estates', name: 'Commercialized Agriculture', summary: 'Enclosures and market-oriented estate management.' },
      { index: 2, key: 'tenant_protections', name: 'Tenant Protections', summary: 'Caps rural rents and secures peasant leases.' },
      { index: 3, key: 'homesteading', name: 'Homestead & Land Reform', summary: 'Distributes smallholdings; boosts peasant SoL & mobility.' },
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
      { index: 0, key: 'state_religion', name: 'State Religion', summary: 'Clergy enforce orthodoxy; high authority, slower secular inquiry.' },
      { index: 1, key: 'established_church', name: 'Established Church', summary: 'Privileged faith with tolerated minorities.' },
      { index: 2, key: 'freedom_conscience', name: 'Freedom of Conscience', summary: 'Civic toleration lifts literacy and urban migration.' },
      { index: 3, key: 'total_separation', name: 'Total Separation', summary: 'Secular state maximizes research and pluralist legitimacy.' },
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
      { index: 0, key: 'noble_levies', name: 'Noble Levies', summary: 'Feudal retainers; cheap peacetime upkeep, limited scale.' },
      { index: 1, key: 'professional_army', name: 'Professional Standing Army', summary: 'Trained career regiments with higher troop quality.' },
      { index: 2, key: 'national_militia', name: 'National Militia', summary: 'Defensive citizen cadres; lower standing cost.' },
      { index: 3, key: 'mass_conscription', name: 'Mass Conscription', summary: 'Deep wartime manpower pool; raises war-weariness.' },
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
      { index: 0, key: 'royal_censorship', name: 'Royal Censorship', summary: 'Crown suppresses pamphlets; +authority, -literacy growth.' },
      { index: 1, key: 'licensed_press', name: 'Licensed Press', summary: 'Chartered gazettes; moderate stability and innovation.' },
      { index: 2, key: 'right_of_assembly', name: 'Right of Assembly', summary: 'Open civic clubs; faster tech diffusion, livelier factions.' },
      { index: 3, key: 'protected_speech', name: 'Protected Free Speech', summary: 'Full press freedom; peak literacy & reform velocity.' },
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
      { index: 0, key: 'bonded_serfdom', name: 'Bonded Serfdom', summary: 'Peasants tied to estates; blocks urban migration and literacy.' },
      { index: 1, key: 'indentured_tenancy', name: 'Indentured Tenancies', summary: 'Customary dues remain; gradual rural-to-urban mobility.' },
      { index: 2, key: 'free_peasantry', name: 'Free Peasantry', summary: 'Emancipated farmers free to move to workshops and cities.' },
      { index: 3, key: 'full_civil_equality', name: 'Full Civil Equality', summary: 'Uniform legal personhood; peak social mobility & tax reach.' },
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
      { index: 0, key: 'no_schools', name: 'No Public Schools', summary: 'Private tutors only; zero upkeep, stagnant literacy.' },
      { index: 1, key: 'religious_schools', name: 'Parish Schools', summary: 'Clerical primary instruction; modest literacy at low cost.' },
      { index: 2, key: 'private_academies', name: 'Private Academies', summary: 'Fee-paying urban schools boost middle-class qualifications.' },
      { index: 3, key: 'public_schools', name: 'Public Universal Schools', summary: 'State-funded universal schooling; fastest literacy & tech.' },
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
      { index: 0, key: 'no_colonial', name: 'Continental Focus', summary: 'Focuses capital and fleets on domestic security.' },
      { index: 1, key: 'chartered_companies', name: 'Chartered Companies', summary: 'Merchant monopolies drive overseas trade profit.' },
      { index: 2, key: 'colonial_settlement', name: 'Maritime Settlement', summary: 'Expands port commerce and migration outlets.' },
      { index: 3, key: 'imperial_expansion', name: 'Imperial Expansion', summary: 'Aggressive overseas projection; boosts prestige & navy upkeep.' },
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
      { index: 0, key: 'private_charity', name: 'Private Charity', summary: 'No state relief; minimal treasury burden.' },
      { index: 1, key: 'parish_relief', name: 'Parish Relief', summary: 'Local alms cushion famines slightly.' },
      { index: 2, key: 'municipal_clinics', name: 'Municipal Clinics', summary: 'Urban infirmaries improve pop growth and lower unrest.' },
      { index: 3, key: 'public_health', name: 'Public Health System', summary: 'Universal care boosts population growth & SoL at fiscal cost.' },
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
      { index: 0, key: 'hard_money', name: 'Bullion Hard Money', summary: 'Specie standard; low inflation, tight credit limits.' },
      { index: 1, key: 'chartered_bank', name: 'Chartered National Bank', summary: 'Sovereign clearinghouse deepens credit & lowers APR.' },
      { index: 2, key: 'joint_stock_banking', name: 'Joint-Stock Free Banking', summary: 'Rapid private capital formation and industrial lending.' },
      { index: 3, key: 'central_reserve', name: 'Central Reserve Credit', summary: 'Modern lender of last resort; peak credit & investment flow.' },
    ],
  },
];
