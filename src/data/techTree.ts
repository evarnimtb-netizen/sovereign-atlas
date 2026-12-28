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
  readonly unlockSummary: string;
  /** Grid column (0..5) and row (0..9) hints for clean UI tech tree rendering. */
  readonly col: number;
}

export const TECH_TREE: readonly TechNodeDef[] = [
  // ---- Branch 0: Production (0..9) ----
  {
    id: 0, key: 'guild_standardization', name: 'Guild Standardization',
    branch: 'production', branchId: TechBranchId.Production, era: 0, cost: 260,
    prereqs: [-1, -1], col: 0,
    unlockSummary: 'Baseline craft standards; +5% workshop throughput.',
  },
  {
    id: 1, key: 'four_field_rotation', name: 'Four-Field Crop Rotation',
    branch: 'production', branchId: TechBranchId.Production, era: 0, cost: 340,
    prereqs: [0, -1], col: 1,
    unlockSummary: 'Unlocks Norfolk Rotation (Grain/Fiber PM1) & Iron-Saw Logging.',
  },
  {
    id: 2, key: 'coke_blast_furnaces', name: 'Coke Blast Furnaces',
    branch: 'production', branchId: TechBranchId.Production, era: 1, cost: 520,
    prereqs: [1, -1], col: 2,
    unlockSummary: 'Unlocks Coal-smelted Iron & Steam-Pumped Deep Shafts.',
  },
  {
    id: 3, key: 'atmospheric_steam', name: 'Atmospheric Steam Engine',
    branch: 'production', branchId: TechBranchId.Production, era: 2, cost: 740,
    prereqs: [2, -1], col: 3,
    unlockSummary: 'Unlocks Steam-Hoist Mining, Steam Sawmills & early Steam Power.',
  },
  {
    id: 4, key: 'mechanical_power_looms', name: 'Mechanical Power Looms',
    branch: 'production', branchId: TechBranchId.Production, era: 2, cost: 780,
    prereqs: [3, -1], col: 4,
    unlockSummary: 'Unlocks Steam Power Looms (Textiles PM1) & Lathe Joinery.',
  },
  {
    id: 5, key: 'puddling_rolling_mills', name: 'Puddling & Rolling Mills',
    branch: 'production', branchId: TechBranchId.Production, era: 3, cost: 1080,
    prereqs: [3, -1], col: 5,
    unlockSummary: 'Unlocks Precision Machine Tools, Breech-Loaders & Timber Oil Derricks.',
  },
  {
    id: 6, key: 'bessemer_steelworks', name: 'Bessemer Steelworks',
    branch: 'production', branchId: TechBranchId.Production, era: 4, cost: 1450,
    prereqs: [5, -1], col: 6,
    unlockSummary: 'Unlocks Coke/Bessemer Steel Foundries & Steam Threshers.',
  },
  {
    id: 7, key: 'industrial_chemistry', name: 'Industrial Chemistry',
    branch: 'production', branchId: TechBranchId.Production, era: 4, cost: 1520,
    prereqs: [4, 5], col: 7,
    unlockSummary: 'Unlocks Chemical Rotary Paper Mills & Steam Oil Rotary Rigs.',
  },
  {
    id: 8, key: 'polyphase_electrification', name: 'Polyphase Electrification',
    branch: 'production', branchId: TechBranchId.Production, era: 5, cost: 1960,
    prereqs: [6, 7], col: 8,
    unlockSummary: 'Unlocks Power Plants, Electric Arc Steel & Electric Winding Mines.',
  },
  {
    id: 9, key: 'automated_assembly', name: 'Automated Assembly',
    branch: 'production', branchId: TechBranchId.Production, era: 6, cost: 2480,
    prereqs: [8, -1], col: 9,
    unlockSummary: 'Unlocks Era 3 Automated Mills, Oil/Hydro Grids & Modern Artillery.',
  },

  // ---- Branch 1: Logistics & Commerce (10..19) ----
  {
    id: 10, key: 'double_entry_bookkeeping', name: 'Double-Entry Bookkeeping',
    branch: 'logistics', branchId: TechBranchId.Logistics, era: 0, cost: 260,
    prereqs: [-1, -1], col: 0,
    unlockSummary: 'Giro accounting standards; reduces commercial friction.',
  },
  {
    id: 11, key: 'turnpike_trusts', name: 'Turnpike Trusts',
    branch: 'logistics', branchId: TechBranchId.Logistics, era: 0, cost: 340,
    prereqs: [10, -1], col: 1,
    unlockSummary: 'Unlocks Macadam Turnpikes (Road Depot PM1) & Bonded Warehouses.',
  },
  {
    id: 12, key: 'lock_summit_canals', name: 'Lock & Summit Canals',
    branch: 'logistics', branchId: TechBranchId.Logistics, era: 1, cost: 520,
    prereqs: [11, -1], col: 2,
    unlockSummary: 'Unlocks Masonry Locks & Steam Tugs (Canal PM1).',
  },
  {
    id: 13, key: 'chartered_bourses', name: 'Chartered Commodity Bourses',
    branch: 'logistics', branchId: TechBranchId.Logistics, era: 1, cost: 560,
    prereqs: [10, -1], col: 3,
    unlockSummary: 'Unlocks Covered Arcades & Lloyd-Style Marine Underwriting.',
  },
  {
    id: 14, key: 'joint_stock_banking', name: 'Joint-Stock Banking',
    branch: 'logistics', branchId: TechBranchId.Logistics, era: 2, cost: 760,
    prereqs: [13, -1], col: 4,
    unlockSummary: 'Unlocks Joint-Stock Clearing Houses (Bank PM1); deepens credit.',
  },
  {
    id: 15, key: 'steam_navigation_docks', name: 'Steam Navigation & Docks',
    branch: 'logistics', branchId: TechBranchId.Logistics, era: 3, cost: 1050,
    prereqs: [12, 3], col: 5,
    unlockSummary: 'Unlocks Iron Docks & Paddle Steamers (Port PM1).',
  },
  {
    id: 16, key: 'trunk_railways', name: 'Trunk Railway Networks',
    branch: 'logistics', branchId: TechBranchId.Logistics, era: 3, cost: 1120,
    prereqs: [12, 5], col: 6,
    unlockSummary: 'Unlocks Railway Depots & Steel Trunk Lines.',
  },
  {
    id: 17, key: 'telegraph_clearing', name: 'Telegraph Clearing',
    branch: 'logistics', branchId: TechBranchId.Logistics, era: 4, cost: 1480,
    prereqs: [14, 16], col: 7,
    unlockSummary: 'Unlocks Telegraph Finance Bourses & Mechanized Cold Silos.',
  },
  {
    id: 18, key: 'central_reserve_banking', name: 'Central Reserve Banking',
    branch: 'logistics', branchId: TechBranchId.Logistics, era: 5, cost: 1920,
    prereqs: [17, -1], col: 8,
    unlockSummary: 'Unlocks Cable Commodity Brokerages & Electrified Express Rail.',
  },
  {
    id: 19, key: 'oil_tankers_grid', name: 'Oil Tankers & Grid Logistics',
    branch: 'logistics', branchId: TechBranchId.Logistics, era: 6, cost: 2450,
    prereqs: [18, 8], col: 9,
    unlockSummary: 'Unlocks Modern Freight Terminals & Paved Motor Highways.',
  },

  // ---- Branch 2: Statecraft & Society (20..29) ----
  {
    id: 20, key: 'cadastral_surveys', name: 'Cadastral Land Surveys',
    branch: 'statecraft', branchId: TechBranchId.Statecraft, era: 0, cost: 260,
    prereqs: [-1, -1], col: 0,
    unlockSummary: 'Standard land assessment; reduces tax collection waste.',
  },
  {
    id: 21, key: 'printing_political_press', name: 'Printing & Political Press',
    branch: 'statecraft', branchId: TechBranchId.Statecraft, era: 0, cost: 340,
    prereqs: [20, -1], col: 1,
    unlockSummary: 'Boosts literacy growth & civic gazette reach.',
  },
  {
    id: 22, key: 'statistical_bureaus', name: 'Statistical Bureaus',
    branch: 'statecraft', branchId: TechBranchId.Statecraft, era: 1, cost: 520,
    prereqs: [20, -1], col: 2,
    unlockSummary: 'Unlocks Filing Bureaus & Cadastre (Admin Center PM1).',
  },
  {
    id: 23, key: 'public_primary_schooling', name: 'Public Primary Schooling',
    branch: 'statecraft', branchId: TechBranchId.Statecraft, era: 2, cost: 740,
    prereqs: [21, -1], col: 3,
    unlockSummary: 'Unlocks Empirical Science Academies & Rotary Press/Wards.',
  },
  {
    id: 24, key: 'constitutional_charters', name: 'Constitutional Charters',
    branch: 'statecraft', branchId: TechBranchId.Statecraft, era: 2, cost: 780,
    prereqs: [21, 22], col: 4,
    unlockSummary: 'Stabilizes Parliamentary & Constitutional coalitions.',
  },
  {
    id: 25, key: 'meritocratic_civil_service', name: 'Meritocratic Civil Service',
    branch: 'statecraft', branchId: TechBranchId.Statecraft, era: 3, cost: 1080,
    prereqs: [22, 24], col: 5,
    unlockSummary: 'Raises talent pool skill ceiling & state control reach.',
  },
  {
    id: 26, key: 'trade_union_recognition', name: 'Trade Union Recognition',
    branch: 'statecraft', branchId: TechBranchId.Statecraft, era: 4, cost: 1460,
    prereqs: [24, -1], col: 6,
    unlockSummary: 'Channeling industrial unrest into parliamentary bargaining.',
  },
  {
    id: 27, key: 'polytechnic_universities', name: 'Polytechnic Universities',
    branch: 'statecraft', branchId: TechBranchId.Statecraft, era: 4, cost: 1520,
    prereqs: [23, 25], col: 7,
    unlockSummary: 'Unlocks Research Polytechnics (University PM2) & Statistical Ministries.',
  },
  {
    id: 28, key: 'mass_franchise_parties', name: 'Mass Franchise & Parties',
    branch: 'statecraft', branchId: TechBranchId.Statecraft, era: 5, cost: 1940,
    prereqs: [26, 27], col: 8,
    unlockSummary: 'Unlocks Mass Press & Clinics; elevates Universal Suffrage legitimacy.',
  },
  {
    id: 29, key: 'social_insurance_state', name: 'Social Insurance State',
    branch: 'statecraft', branchId: TechBranchId.Statecraft, era: 6, cost: 2480,
    prereqs: [28, -1], col: 9,
    unlockSummary: 'Unlocks peak Public Welfare efficiency & modern civic stability.',
  },
] as const;

export const TECH_BY_ID: Readonly<Record<number, TechNodeDef>> = Object.fromEntries(
  TECH_TREE.map((t) => [t.id, t]),
);
