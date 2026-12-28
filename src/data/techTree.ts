export const TECH_COUNT = 30 as const;

export type TechBranch = 'production' | 'logistics' | 'statecraft';

export const enum TechBranchId {
  Production = 0,
  Logistics = 1,
  Statecraft = 2,
}

export interface TechNodeDef {
  readonly id: number;
  readonly key: string;
  readonly name: string;
  readonly branch: TechBranch;
  readonly branchId: TechBranchId;
  readonly era: 0 | 1 | 2 | 3 | 4 | 5 | 6;
  /** Innovation points needed to unlock (calibrated for ~240–270 year full campaign). */
  readonly cost: number;
  /** Up to two prerequisite tech IDs (-1 if none). */
  readonly prereqs: readonly [number, number];
  /** Crisp 1-line plain-English summary (<= 10 words). */
  readonly unlockSummary: string;
  /** Explicit scannable gameplay effect / unlock chips. */
  readonly effects: readonly string[];
  /** Grid column (0..9) hint for clean UI tech tree rendering. */
  readonly col: number;
}

export const TECH_TREE: readonly TechNodeDef[] = [
  // ---- Branch 0: Production (0..9) ----
  {
    id: 0, key: 'guild_standardization', name: 'Guild Standardization',
    branch: 'production', branchId: TechBranchId.Production, era: 0, cost: 260,
    prereqs: [-1, -1], col: 0,
    unlockSummary: 'Raises early workshop output across all provinces.',
    effects: ['+5% Workshop Output'],
  },
  {
    id: 1, key: 'four_field_rotation', name: 'Four-Field Crop Rotation',
    branch: 'production', branchId: TechBranchId.Production, era: 0, cost: 340,
    prereqs: [0, -1], col: 1,
    unlockSummary: 'Boosts grain farms, fiber estates, and logging camps.',
    effects: ['Unlocks Grain & Fiber PM1', 'Unlocks Iron-Saw Logging'],
  },
  {
    id: 2, key: 'coke_blast_furnaces', name: 'Coke Blast Furnaces',
    branch: 'production', branchId: TechBranchId.Production, era: 1, cost: 520,
    prereqs: [1, -1], col: 2,
    unlockSummary: 'Doubles coal mine output and unlocks coke iron.',
    effects: ['Unlocks Deep Coal Shafts', '+Iron & Coal Output'],
  },
  {
    id: 3, key: 'atmospheric_steam', name: 'Atmospheric Steam Engine',
    branch: 'production', branchId: TechBranchId.Production, era: 2, cost: 740,
    prereqs: [2, -1], col: 3,
    unlockSummary: 'Adds steam power to mines and sawmills.',
    effects: ['Unlocks Steam-Hoist Mines', 'Unlocks Steam Sawmills'],
  },
  {
    id: 4, key: 'mechanical_power_looms', name: 'Mechanical Power Looms',
    branch: 'production', branchId: TechBranchId.Production, era: 2, cost: 780,
    prereqs: [3, -1], col: 4,
    unlockSummary: 'Mechanizes textile mills and furniture workshops.',
    effects: ['Unlocks Steam Power Looms', 'Unlocks Steam Joinery'],
  },
  {
    id: 5, key: 'puddling_rolling_mills', name: 'Puddling & Rolling Mills',
    branch: 'production', branchId: TechBranchId.Production, era: 3, cost: 1080,
    prereqs: [3, -1], col: 5,
    unlockSummary: 'Upgrades tools, modern rifles, and early oil rigs.',
    effects: ['Unlocks Machine Tools', 'Unlocks Breech-Loaders', 'Unlocks Oil Derricks'],
  },
  {
    id: 6, key: 'bessemer_steelworks', name: 'Bessemer Steelworks',
    branch: 'production', branchId: TechBranchId.Production, era: 4, cost: 1450,
    prereqs: [5, -1], col: 6,
    unlockSummary: 'Mass-produces cheap steel and steam farm threshers.',
    effects: ['Unlocks Bessemer Steel', 'Unlocks Steam Threshers'],
  },
  {
    id: 7, key: 'industrial_chemistry', name: 'Industrial Chemistry',
    branch: 'production', branchId: TechBranchId.Production, era: 4, cost: 1520,
    prereqs: [4, 5], col: 7,
    unlockSummary: 'Upgrades chemical paper mills and rotary oil rigs.',
    effects: ['Unlocks Rotary Paper Mills', 'Unlocks Rotary Oil Rigs'],
  },
  {
    id: 8, key: 'polyphase_electrification', name: 'Polyphase Electrification',
    branch: 'production', branchId: TechBranchId.Production, era: 5, cost: 1960,
    prereqs: [6, 7], col: 8,
    unlockSummary: 'Unlocks power plants and electric heavy industry.',
    effects: ['Unlocks Power Plants', 'Unlocks Electric Arc Steel', 'Unlocks Electric Mines'],
  },
  {
    id: 9, key: 'automated_assembly', name: 'Automated Assembly',
    branch: 'production', branchId: TechBranchId.Production, era: 6, cost: 2480,
    prereqs: [8, -1], col: 9,
    unlockSummary: 'Peak Era-3 factories, oil grids, and modern artillery.',
    effects: ['Unlocks Automated Mills', 'Unlocks Oil/Hydro Grids', 'Unlocks Modern Artillery'],
  },

  // ---- Branch 1: Logistics & Commerce (10..19) ----
  {
    id: 10, key: 'double_entry_bookkeeping', name: 'Double-Entry Bookkeeping',
    branch: 'logistics', branchId: TechBranchId.Logistics, era: 0, cost: 260,
    prereqs: [-1, -1], col: 0,
    unlockSummary: 'Cuts trade friction across domestic and foreign markets.',
    effects: ['-Trade Friction', '+Merchant Efficiency'],
  },
  {
    id: 11, key: 'turnpike_trusts', name: 'Turnpike Trusts',
    branch: 'logistics', branchId: TechBranchId.Logistics, era: 0, cost: 340,
    prereqs: [10, -1], col: 1,
    unlockSummary: 'Doubles road infrastructure and brick warehouse capacity.',
    effects: ['Unlocks Macadam Turnpikes', 'Unlocks Bonded Warehouses'],
  },
  {
    id: 12, key: 'lock_summit_canals', name: 'Lock & Summit Canals',
    branch: 'logistics', branchId: TechBranchId.Logistics, era: 1, cost: 520,
    prereqs: [11, -1], col: 2,
    unlockSummary: 'Upgrades river canals with masonry locks and steam tugs.',
    effects: ['Unlocks Canal Lock PM1', '+River Infrastructure'],
  },
  {
    id: 13, key: 'chartered_bourses', name: 'Chartered Commodity Bourses',
    branch: 'logistics', branchId: TechBranchId.Logistics, era: 1, cost: 560,
    prereqs: [10, -1], col: 3,
    unlockSummary: 'Expands urban markets and marine trade insurance.',
    effects: ['Unlocks Covered Arcades', 'Unlocks Marine Insurance'],
  },
  {
    id: 14, key: 'joint_stock_banking', name: 'Joint-Stock Banking',
    branch: 'logistics', branchId: TechBranchId.Logistics, era: 2, cost: 760,
    prereqs: [13, -1], col: 4,
    unlockSummary: 'Deepens national credit limit and lowers loan interest.',
    effects: ['Unlocks Clearing Banks', '+Credit Limit', '-Loan APR'],
  },
  {
    id: 15, key: 'steam_navigation_docks', name: 'Steam Navigation & Docks',
    branch: 'logistics', branchId: TechBranchId.Logistics, era: 3, cost: 1050,
    prereqs: [12, 3], col: 5,
    unlockSummary: 'Doubles coastal port capacity with iron steam docks.',
    effects: ['Unlocks Steam Docks (Port PM1)', '+Sea Trade Volume'],
  },
  {
    id: 16, key: 'trunk_railways', name: 'Trunk Railway Networks',
    branch: 'logistics', branchId: TechBranchId.Logistics, era: 3, cost: 1120,
    prereqs: [12, 5], col: 6,
    unlockSummary: 'Unlocks railway depots for massive inland market access.',
    effects: ['Unlocks Railway Depots', '+36 Rail Infrastructure'],
  },
  {
    id: 17, key: 'telegraph_clearing', name: 'Telegraph Clearing',
    branch: 'logistics', branchId: TechBranchId.Logistics, era: 4, cost: 1480,
    prereqs: [14, 16], col: 7,
    unlockSummary: 'Speeds up national finance and cold-storage silos.',
    effects: ['Unlocks Telegraph Bourses', 'Unlocks Cold Silos'],
  },
  {
    id: 18, key: 'central_reserve_banking', name: 'Central Reserve Banking',
    branch: 'logistics', branchId: TechBranchId.Logistics, era: 5, cost: 1920,
    prereqs: [17, -1], col: 8,
    unlockSummary: 'Unlocks electric express railways and cable brokerages.',
    effects: ['Unlocks Electric Rail', 'Unlocks Cable Brokerages'],
  },
  {
    id: 19, key: 'oil_tankers_grid', name: 'Oil Tankers & Grid Logistics',
    branch: 'logistics', branchId: TechBranchId.Logistics, era: 6, cost: 2450,
    prereqs: [18, 8], col: 9,
    unlockSummary: 'Peak modern freight ports and paved motor highways.',
    effects: ['Unlocks Modern Ports', 'Unlocks Motor Highways'],
  },

  // ---- Branch 2: Statecraft & Society (20..29) ----
  {
    id: 20, key: 'cadastral_surveys', name: 'Cadastral Land Surveys',
    branch: 'statecraft', branchId: TechBranchId.Statecraft, era: 0, cost: 260,
    prereqs: [-1, -1], col: 0,
    unlockSummary: 'Maps land values to cut tax collection waste.',
    effects: ['+Tax Collection Reach', '-Tax Waste'],
  },
  {
    id: 21, key: 'printing_political_press', name: 'Printing & Political Press',
    branch: 'statecraft', branchId: TechBranchId.Statecraft, era: 0, cost: 340,
    prereqs: [20, -1], col: 1,
    unlockSummary: 'Accelerates pop literacy and spreads new ideas.',
    effects: ['+Literacy Growth', '+Tech Spread'],
  },
  {
    id: 22, key: 'statistical_bureaus', name: 'Statistical Bureaus',
    branch: 'statecraft', branchId: TechBranchId.Statecraft, era: 1, cost: 520,
    prereqs: [20, -1], col: 2,
    unlockSummary: 'Upgrades Chancery offices to lift state control.',
    effects: ['Unlocks Filing Bureaus', '+State Control'],
  },
  {
    id: 23, key: 'public_primary_schooling', name: 'Public Primary Schooling',
    branch: 'statecraft', branchId: TechBranchId.Statecraft, era: 2, cost: 740,
    prereqs: [21, -1], col: 3,
    unlockSummary: 'Upgrades universities and hospitals for faster research.',
    effects: ['Unlocks Science Academies', 'Unlocks Rotary Hospitals'],
  },
  {
    id: 24, key: 'constitutional_charters', name: 'Constitutional Charters',
    branch: 'statecraft', branchId: TechBranchId.Statecraft, era: 2, cost: 780,
    prereqs: [21, 22], col: 4,
    unlockSummary: 'Boosts government legitimacy for parliamentary coalitions.',
    effects: ['+Coalition Legitimacy', '+1 Diplomatic Envoy (GP)'],
  },
  {
    id: 25, key: 'meritocratic_civil_service', name: 'Meritocratic Civil Service',
    branch: 'statecraft', branchId: TechBranchId.Statecraft, era: 3, cost: 1080,
    prereqs: [22, 24], col: 5,
    unlockSummary: 'Lifts state control and speeds up tax collection.',
    effects: ['+State Control Reach', '+Leader Skill Ceiling'],
  },
  {
    id: 26, key: 'trade_union_recognition', name: 'Trade Union Recognition',
    branch: 'statecraft', branchId: TechBranchId.Statecraft, era: 4, cost: 1460,
    prereqs: [24, -1], col: 6,
    unlockSummary: 'Lowers factory strike unrest in industrial cities.',
    effects: ['-Industrial Unrest', '+Union Bargaining'],
  },
  {
    id: 27, key: 'polytechnic_universities', name: 'Polytechnic Universities',
    branch: 'statecraft', branchId: TechBranchId.Statecraft, era: 4, cost: 1520,
    prereqs: [23, 25], col: 7,
    unlockSummary: 'Unlocks top-tier research polytechnics and ministries.',
    effects: ['Unlocks Research Polytechnics', 'Unlocks Statistical Ministries'],
  },
  {
    id: 28, key: 'mass_franchise_parties', name: 'Mass Franchise & Parties',
    branch: 'statecraft', branchId: TechBranchId.Statecraft, era: 5, cost: 1940,
    prereqs: [26, 27], col: 8,
    unlockSummary: 'Unlocks mass clinics and lifts democratic legitimacy.',
    effects: ['Unlocks Mass Clinics', '+Universal Suffrage Legitimacy'],
  },
  {
    id: 29, key: 'social_insurance_state', name: 'Social Insurance State',
    branch: 'statecraft', branchId: TechBranchId.Statecraft, era: 6, cost: 2480,
    prereqs: [28, -1], col: 9,
    unlockSummary: 'Maximizes public welfare efficiency and civic stability.',
    effects: ['+Welfare Efficiency', '-National Unrest'],
  },
] as const;

export const TECH_BY_ID: Readonly<Record<number, TechNodeDef>> = Object.fromEntries(
  TECH_TREE.map((t) => [t.id, t]),
);
