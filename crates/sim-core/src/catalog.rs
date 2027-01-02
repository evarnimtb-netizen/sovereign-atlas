//! Universal data catalogs (1667–1936).
//! Strictly mirrors `src/data/*.ts`. Zero country IDs, zero national spirits.

pub const GOOD_COUNT: usize = 68;
pub const BASKET_COUNT: usize = 6;
pub const GOOD_CATEGORY_COUNT: usize = 5;
pub const BUILDING_COUNT: usize = 27;
pub const PM_COUNT: usize = 3;
pub const PROFESSION_COUNT: usize = 12;
pub const IG_COUNT: usize = 8;
pub const LEGACY_LAW_CATEGORY_COUNT: usize = 7;
pub const LAW_CATEGORY_COUNT: usize = 16;
pub const IDEOLOGY_COUNT: usize = 12;

/// 1:1 bijection mapping LawCategory (0..15) -> Varn issue axis (0..15).
pub const LAW_TO_VARN_AXIS: [usize; LAW_CATEGORY_COUNT] = [
    14, 4, 9, 5, 8, 6, 1, 0, 2, 3, 7, 10, 11, 12, 13, 15,
];

/// 1:1 bijection mapping Varn issue axis (0..15) -> LawCategory (0..15).
pub const VARN_AXIS_TO_LAW: [usize; LAW_CATEGORY_COUNT] = [
    7, 6, 8, 9, 1, 3, 5, 10, 4, 2, 11, 12, 13, 14, 0, 15,
];
pub const TECH_ERA_COUNT: usize = 7;
pub const TECH_COUNT: usize = 30;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u8)]
pub enum TechBranch {
    Production = 0,
    Logistics = 1,
    Statecraft = 2,
}

#[derive(Clone, Copy, Debug)]
pub struct TechNodeDef {
    pub id: u8,
    pub key: &'static str,
    pub branch: TechBranch,
    pub era: u8,
    pub cost: f32,
    pub prereqs: [i8; 2],
    pub unlock_summary: &'static str,
}

pub const TECH_TREE: [TechNodeDef; TECH_COUNT] = [
    // Production (0..9)
    TechNodeDef { id: 0,  key: "guild_standardization",      branch: TechBranch::Production, era: 0, cost: 260.0,  prereqs: [-1, -1], unlock_summary: "Baseline craft standards; +5% workshop throughput." },
    TechNodeDef { id: 1,  key: "four_field_rotation",        branch: TechBranch::Production, era: 0, cost: 340.0,  prereqs: [0, -1],  unlock_summary: "Norfolk Rotation (Grain/Fiber PM1) & Iron-Saw Logging." },
    TechNodeDef { id: 2,  key: "coke_blast_furnaces",        branch: TechBranch::Production, era: 1, cost: 680.0,  prereqs: [1, -1],  unlock_summary: "Coal-smelted Iron & Steam-Pumped Deep Shafts." },
    TechNodeDef { id: 3,  key: "atmospheric_steam",          branch: TechBranch::Production, era: 2, cost: 1250.0, prereqs: [2, -1],  unlock_summary: "Steam-Hoist Mining, Steam Sawmills & early Steam Power." },
    TechNodeDef { id: 4,  key: "mechanical_power_looms",     branch: TechBranch::Production, era: 2, cost: 1320.0, prereqs: [3, -1],  unlock_summary: "Steam Power Looms (Textiles PM1) & Lathe Joinery." },
    TechNodeDef { id: 5,  key: "puddling_rolling_mills",     branch: TechBranch::Production, era: 3, cost: 2050.0, prereqs: [3, -1],  unlock_summary: "Precision Machine Tools, Breech-Loaders & Timber Oil Derricks." },
    TechNodeDef { id: 6,  key: "bessemer_steelworks",        branch: TechBranch::Production, era: 4, cost: 3200.0, prereqs: [5, -1],  unlock_summary: "Coke/Bessemer Steel Foundries, Steam Threshers & Beet Sugar (synthetic Sugar)." },
    TechNodeDef { id: 7,  key: "industrial_chemistry",       branch: TechBranch::Production, era: 4, cost: 3350.0, prereqs: [4, 5],   unlock_summary: "Chemical Paper, Oil Rigs & synthetic Aniline Dyes, Ersatz Coffee/Tea & Lighting Oil." },
    TechNodeDef { id: 8,  key: "polyphase_electrification",  branch: TechBranch::Production, era: 5, cost: 4600.0, prereqs: [6, 7],   unlock_summary: "Power Plants, Electric Arc Steel & synthetic Buna Rubber & Rayon Silk." },
    TechNodeDef { id: 9,  key: "automated_assembly",         branch: TechBranch::Production, era: 6, cost: 6200.0, prereqs: [8, -1],  unlock_summary: "Automated Mills, Modern Artillery & Laminated Resin Timber (synthetic Exotic Wood)." },
    // Logistics & Commerce (10..19)
    TechNodeDef { id: 10, key: "double_entry_bookkeeping",   branch: TechBranch::Logistics,  era: 0, cost: 260.0,  prereqs: [-1, -1], unlock_summary: "Giro accounting standards; reduces commercial friction." },
    TechNodeDef { id: 11, key: "turnpike_trusts",            branch: TechBranch::Logistics,  era: 0, cost: 340.0,  prereqs: [10, -1], unlock_summary: "Macadam Turnpikes (Road Depot PM1) & Bonded Warehouses." },
    TechNodeDef { id: 12, key: "lock_summit_canals",         branch: TechBranch::Logistics,  era: 1, cost: 680.0,  prereqs: [11, -1], unlock_summary: "Masonry Locks & Steam Tugs (Canal PM1)." },
    TechNodeDef { id: 13, key: "chartered_bourses",          branch: TechBranch::Logistics,  era: 1, cost: 740.0,  prereqs: [10, -1], unlock_summary: "Covered Arcades & Lloyd-Style Marine Underwriting." },
    TechNodeDef { id: 14, key: "joint_stock_banking",        branch: TechBranch::Logistics,  era: 2, cost: 1280.0, prereqs: [13, -1], unlock_summary: "Joint-Stock Clearing Houses (Bank PM1); deepens credit." },
    TechNodeDef { id: 15, key: "steam_navigation_docks",     branch: TechBranch::Logistics,  era: 3, cost: 2020.0, prereqs: [12, 3],  unlock_summary: "Iron Docks & Paddle Steamers (Port PM1)." },
    TechNodeDef { id: 16, key: "trunk_railways",             branch: TechBranch::Logistics,  era: 3, cost: 2150.0, prereqs: [12, 5],  unlock_summary: "Railway Depots & Steel Trunk Lines." },
    TechNodeDef { id: 17, key: "telegraph_clearing",         branch: TechBranch::Logistics,  era: 4, cost: 3250.0, prereqs: [14, 16], unlock_summary: "Telegraph Finance Bourses & Mechanized Cold Silos." },
    TechNodeDef { id: 18, key: "central_reserve_banking",    branch: TechBranch::Logistics,  era: 5, cost: 4550.0, prereqs: [17, -1], unlock_summary: "Cable Commodity Brokerages & Electrified Express Rail." },
    TechNodeDef { id: 19, key: "oil_tankers_grid",           branch: TechBranch::Logistics,  era: 6, cost: 6150.0, prereqs: [18, 8],  unlock_summary: "Modern Freight Terminals & Paved Motor Highways." },
    // Statecraft & Society (20..29)
    TechNodeDef { id: 20, key: "cadastral_surveys",          branch: TechBranch::Statecraft, era: 0, cost: 260.0,  prereqs: [-1, -1], unlock_summary: "Standard land assessment; reduces tax collection waste." },
    TechNodeDef { id: 21, key: "printing_political_press",   branch: TechBranch::Statecraft, era: 0, cost: 340.0,  prereqs: [20, -1], unlock_summary: "Boosts literacy growth & civic gazette reach." },
    TechNodeDef { id: 22, key: "statistical_bureaus",        branch: TechBranch::Statecraft, era: 1, cost: 680.0,  prereqs: [20, -1], unlock_summary: "Filing Bureaus & Cadastre (Admin Center PM1)." },
    TechNodeDef { id: 23, key: "public_primary_schooling",   branch: TechBranch::Statecraft, era: 2, cost: 1250.0, prereqs: [21, -1], unlock_summary: "Empirical Science Academies & Rotary Press/Wards." },
    TechNodeDef { id: 24, key: "constitutional_charters",    branch: TechBranch::Statecraft, era: 2, cost: 1320.0, prereqs: [21, 22], unlock_summary: "Stabilizes Parliamentary & Constitutional coalitions." },
    TechNodeDef { id: 25, key: "meritocratic_civil_service", branch: TechBranch::Statecraft, era: 3, cost: 2050.0, prereqs: [22, 24], unlock_summary: "Raises talent pool skill ceiling & state control reach." },
    TechNodeDef { id: 26, key: "trade_union_recognition",    branch: TechBranch::Statecraft, era: 4, cost: 3200.0, prereqs: [24, -1], unlock_summary: "Channels industrial unrest into parliamentary bargaining." },
    TechNodeDef { id: 27, key: "polytechnic_universities",   branch: TechBranch::Statecraft, era: 4, cost: 3350.0, prereqs: [23, 25], unlock_summary: "Research Polytechnics (University PM2) & Statistical Ministries." },
    TechNodeDef { id: 28, key: "mass_franchise_parties",     branch: TechBranch::Statecraft, era: 5, cost: 4580.0, prereqs: [26, 27], unlock_summary: "Mass Press & Clinics; elevates Universal Suffrage legitimacy." },
    TechNodeDef { id: 29, key: "social_insurance_state",     branch: TechBranch::Statecraft, era: 6, cost: 6200.0, prereqs: [28, -1], unlock_summary: "Peak Public Welfare efficiency & modern civic stability." },
];

// ---- GOODS ----

pub const GOOD_GRAIN: usize = 0;
pub const GOOD_WOOD: usize = 1;
pub const GOOD_COAL: usize = 2;
pub const GOOD_IRON: usize = 3;
pub const GOOD_FIBER: usize = 4;
pub const GOOD_OIL: usize = 5;
pub const GOOD_TOOLS: usize = 6;
pub const GOOD_STEEL: usize = 7;
pub const GOOD_PAPER: usize = 8;
pub const GOOD_ELECTRICITY: usize = 9;
pub const GOOD_CLOTHES: usize = 10;
pub const GOOD_FURNITURE: usize = 11;
pub const GOOD_LUXURY: usize = 12;
pub const GOOD_ARMS: usize = 13;
pub const GOOD_FISH: usize = 14;
pub const GOOD_MEAT: usize = 15;
pub const GOOD_SALT: usize = 16;
pub const GOOD_SUGAR: usize = 17;
pub const GOOD_WINE: usize = 18;
pub const GOOD_TOBACCO: usize = 19;
pub const GOOD_COFFEE: usize = 20;
pub const GOOD_TEA: usize = 21;
pub const GOOD_SPICES: usize = 22;
pub const GOOD_WOOL: usize = 23;
pub const GOOD_SILK: usize = 24;
pub const GOOD_DYES: usize = 25;
pub const GOOD_RUBBER: usize = 26;
pub const GOOD_STONE: usize = 27;
pub const GOOD_COPPER: usize = 28;
pub const GOOD_GLASS: usize = 29;
pub const GOOD_CERAMICS: usize = 30;
pub const GOOD_FURS: usize = 31;
pub const GOOD_SILVER: usize = 32;
pub const GOOD_NAVAL_STORES: usize = 33;
pub const GOOD_GUNPOWDER: usize = 34;
pub const GOOD_ENGINES: usize = 35;
pub const GOOD_CHEMICALS: usize = 36;
pub const GOOD_FERTILIZER: usize = 37;
pub const GOOD_REFINED_FUEL: usize = 38;
pub const GOOD_TELEPHONES: usize = 39;
pub const GOOD_ALUMINUM: usize = 40;
pub const GOOD_AUTOMOBILES: usize = 41;
pub const GOOD_RADIO: usize = 42;
pub const GOOD_AIRCRAFT: usize = 43;
pub const GOOD_COKE: usize = 44;
pub const GOOD_PIG_IRON: usize = 45;
pub const GOOD_MACHINED_PARTS: usize = 46;
pub const GOOD_RUBBER_GOODS: usize = 47;
pub const GOOD_ALLOYS: usize = 48;
pub const GOOD_PLASTICS: usize = 49;
pub const GOOD_ELECTRIC_PARTS: usize = 50;
pub const GOOD_PROPULSION: usize = 51;
pub const GOOD_EXOTIC_WOOD: usize = 52;
pub const GOOD_WHALE_OIL: usize = 53;
pub const GOOD_WHEAT: usize = 54;
pub const GOOD_FRUITS: usize = 55;
pub const GOOD_GRAPES: usize = 56;
pub const GOOD_SUGARCANE: usize = 57;
pub const GOOD_POTATOES: usize = 58;
pub const GOOD_OLIVES: usize = 59;
pub const GOOD_DAIRY: usize = 60;
pub const GOOD_HEMP_FLAX: usize = 61;
pub const GOOD_BEER: usize = 62;
pub const GOOD_NUTS_HERBS: usize = 63;
pub const GOOD_CANNABIS: usize = 64;
pub const GOOD_OPIUM: usize = 65;
pub const GOOD_COCOA: usize = 66;
pub const GOOD_COTTON: usize = 67;

/// `0=Staples, 1=Agrarian & Colonial, 2=Industrial Materials, 3=Manufactured & Luxury, 4=Military & Maritime`.
/// `basket`: `0=Basic Food, 1=Heating, 2=Apparel, 3=Household, 4=Table/Luxury, 5=Civic`, `255` = none.
#[derive(Clone, Copy, Debug)]
pub struct GoodDef {
    pub id: u8,
    pub key: &'static str,
    pub base_price: f32,
    pub transport_weight: f32,
    /// Legacy display-only relative demand weights for [lower, middle, upper] strata
    /// (live demand is driven by the 6 Pop Need Baskets).
    pub consumer_weights: [f32; 3],
    pub storable: bool,
    pub category: u8,
    pub basket: u8,
    /// Minimum country tech level at which this good becomes active (era gating).
    pub unlock_tech: u8,
}

const fn gd(
    id: u8,
    key: &'static str,
    base_price: f32,
    transport_weight: f32,
    consumer_weights: [f32; 3],
    storable: bool,
    category: u8,
    basket: u8,
    unlock_tech: u8,
) -> GoodDef {
    GoodDef { id, key, base_price, transport_weight, consumer_weights, storable, category, basket, unlock_tech }
}

pub const GOODS: [GoodDef; GOOD_COUNT] = [
    gd(0,  "grain",       20.0, 1.0, [0.55, 0.25, 0.08], true,  0, 0,   0),
    gd(1,  "wood",        20.0, 1.2, [0.12, 0.08, 0.03], true,  2, 1,   0),
    gd(2,  "coal",        30.0, 1.5, [0.05, 0.07, 0.04], true,  2, 1,   0),
    gd(3,  "iron",        36.0, 1.8, [0.00, 0.00, 0.00], true,  2, 255, 0),
    gd(4,  "fiber",       28.0, 0.9, [0.00, 0.00, 0.00], true,  1, 255, 0),
    gd(5,  "oil",         45.0, 1.4, [0.00, 0.02, 0.03], true,  2, 1,   4),
    gd(6,  "tools",       48.0, 1.0, [0.00, 0.03, 0.02], true,  2, 3,   0),
    gd(7,  "steel",       56.0, 1.6, [0.00, 0.00, 0.00], true,  2, 255, 0),
    gd(8,  "paper",       34.0, 0.7, [0.01, 0.08, 0.12], true,  3, 5,   0),
    gd(9,  "electricity", 40.0, 0.1, [0.01, 0.06, 0.08], false, 2, 1,   5),
    gd(10, "clothes",     38.0, 0.6, [0.20, 0.22, 0.12], true,  3, 2,   0),
    gd(11, "furniture",   42.0, 1.1, [0.06, 0.16, 0.14], true,  3, 3,   0),
    gd(12, "luxury",      72.0, 0.5, [0.00, 0.03, 0.24], true,  3, 4,   0),
    gd(13, "arms",        64.0, 1.3, [0.00, 0.00, 0.00], true,  4, 255, 0),
    gd(14, "fish",        22.0, 0.9, [0.00, 0.00, 0.00], true,  0, 0,   0),
    gd(15, "meat",        34.0, 0.9, [0.00, 0.00, 0.00], true,  0, 0,   0),
    gd(16, "salt",        26.0, 1.0, [0.00, 0.00, 0.00], true,  0, 0,   0),
    gd(17, "sugar",       42.0, 0.7, [0.00, 0.00, 0.00], true,  1, 4,   0),
    gd(18, "wine",        46.0, 0.9, [0.00, 0.00, 0.00], true,  1, 4,   0),
    gd(19, "tobacco",     44.0, 0.6, [0.00, 0.00, 0.00], true,  1, 4,   0),
    gd(20, "coffee",      50.0, 0.6, [0.00, 0.00, 0.00], true,  1, 4,   2),
    gd(21, "tea",         54.0, 0.4, [0.00, 0.00, 0.00], true,  1, 4,   2),
    gd(22, "spices",      78.0, 0.25, [0.00, 0.00, 0.00], true, 1, 4,   0),
    gd(23, "wool",        26.0, 0.8, [0.00, 0.00, 0.00], true,  1, 255, 0),
    gd(24, "silk",        80.0, 0.25, [0.00, 0.00, 0.00], true, 1, 2,   0),
    gd(25, "dyes",        52.0, 0.5, [0.00, 0.00, 0.00], true,  1, 255, 0),
    gd(26, "rubber",      48.0, 1.0, [0.00, 0.00, 0.00], true,  1, 255, 5),
    gd(27, "stone",       18.0, 2.0, [0.00, 0.00, 0.00], true,  2, 5,   0),
    gd(28, "copper",      40.0, 1.6, [0.00, 0.00, 0.00], true,  2, 255, 0),
    gd(29, "glass",       38.0, 1.0, [0.00, 0.00, 0.00], true,  3, 3,   0),
    gd(30, "ceramics",    36.0, 1.2, [0.00, 0.00, 0.00], true,  3, 3,   0),
    gd(31, "furs",        66.0, 0.4, [0.00, 0.00, 0.00], true,  3, 2,   0),
    gd(32, "silver",      90.0, 0.15, [0.00, 0.00, 0.00], true, 3, 4,   0),
    gd(33, "naval_stores", 30.0, 1.2, [0.00, 0.00, 0.00], true, 4, 255, 0),
    gd(34, "gunpowder",   46.0, 1.2, [0.00, 0.00, 0.00], true,  4, 255, 0),
    gd(35, "engines",     88.0, 1.8, [0.00, 0.00, 0.00], true,  3, 255, 2),
    gd(36, "chemicals",   46.0, 1.1, [0.00, 0.00, 0.00], true,  2, 255, 3),
    gd(37, "fertilizer",  38.0, 1.3, [0.00, 0.00, 0.00], true,  2, 255, 3),
    gd(38, "refined_fuel",58.0, 1.1, [0.00, 0.00, 0.00], true,  2, 1,   4),
    gd(39, "telephones",  74.0, 0.5, [0.00, 0.00, 0.00], true,  3, 5,   4),
    gd(40, "aluminum",    68.0, 0.7, [0.00, 0.00, 0.00], true,  2, 255, 5),
    gd(41, "automobiles", 110.0, 1.6,[0.00, 0.00, 0.00], true,  3, 4,   5),
    gd(42, "radio",          92.0, 0.4, [0.00, 0.00, 0.00], true,  3, 5,   6),
    gd(43, "aircraft",      135.0, 1.4, [0.00, 0.00, 0.00], true,  4, 255, 6),
    gd(44, "coke",           34.0, 1.3, [0.00, 0.00, 0.00], true,  2, 255, 1),
    gd(45, "pig_iron",       42.0, 1.7, [0.00, 0.00, 0.00], true,  2, 255, 1),
    gd(46, "machined_parts", 64.0, 1.1, [0.00, 0.00, 0.00], true,  2, 255, 3),
    gd(47, "rubber_goods",   60.0, 1.0, [0.00, 0.00, 0.00], true,  2, 255, 5),
    gd(48, "alloys",         78.0, 0.9, [0.00, 0.00, 0.00], true,  2, 255, 4),
    gd(49, "plastics",       62.0, 0.8, [0.00, 0.00, 0.00], true,  2, 255, 5),
    gd(50, "electric_parts", 82.0, 0.6, [0.00, 0.00, 0.00], true,  2, 255, 5),
    gd(51, "propulsion",    108.0, 1.5, [0.00, 0.00, 0.00], true,  3, 255, 5),
    gd(52, "exotic_wood",    68.0, 1.4, [0.00, 0.00, 0.00], true,  1, 3,   0),
    gd(53, "whale_oil",      54.0, 0.9, [0.00, 0.00, 0.00], true,  1, 1,   0),
    gd(54, "wheat",          24.0, 1.0, [0.00, 0.00, 0.00], true,  0, 0,   0),
    gd(55, "fruits",         26.0, 0.8, [0.00, 0.00, 0.00], true,  0, 0,   0),
    gd(56, "grapes",         22.0, 0.9, [0.00, 0.00, 0.00], true,  1, 0,   0),
    gd(57, "sugarcane",      20.0, 1.1, [0.00, 0.00, 0.00], true,  1, 255, 0),
    gd(58, "potatoes",       16.0, 1.2, [0.00, 0.00, 0.00], true,  0, 0,   1),
    gd(59, "olives",         30.0, 0.9, [0.00, 0.00, 0.00], true,  1, 0,   0),
    gd(60, "dairy",          28.0, 0.8, [0.00, 0.00, 0.00], true,  0, 0,   0),
    gd(61, "hemp_flax",      24.0, 0.9, [0.00, 0.00, 0.00], true,  1, 255, 0),
    gd(62, "beer",           32.0, 1.0, [0.00, 0.00, 0.00], true,  1, 4,   0),
    gd(63, "nuts_herbs",     36.0, 0.5, [0.00, 0.00, 0.00], true,  1, 4,   0),
    gd(64, "cannabis",       48.0, 0.4, [0.00, 0.00, 0.00], true,  1, 4,   0),
    gd(65, "opium",          86.0, 0.25,[0.00, 0.00, 0.00], true,  1, 4,   0),
    gd(66, "cocoa",          58.0, 0.5, [0.00, 0.00, 0.00], true,  1, 4,   0),
    gd(67, "cotton",         32.0, 0.8, [0.00, 0.00, 0.00], true,  1, 255, 1),
];

/// `true` when `good_id` is unlocked for a country at `tech` level (era gating).
#[inline]
pub fn good_unlocked(good_id: usize, tech: u8) -> bool {
    tech >= GOODS[good_id].unlock_tech
}

/// Bitmask of goods unlocked at `tech` (bit `g` set when active).
#[inline]
pub fn good_mask_for_tech(tech: u8) -> u128 {
    let mut m = 0u128;
    for g in 0..GOOD_COUNT {
        if tech >= GOODS[g].unlock_tech {
            m |= 1u128 << g;
        }
    }
    m
}

#[derive(Clone, Copy, Debug)]
pub struct BasketMember {
    pub good_id: u8,
    pub weight: f32,
}

const fn bm(good_id: u8, weight: f32) -> BasketMember {
    BasketMember { good_id, weight }
}

/// 6 Pop Need Baskets with automatic local-abundance substitution among members.
pub const BASKET_MEMBERS: [&[BasketMember]; BASKET_COUNT] = [
    // 0 Basic Food
    &[bm(0, 1.00), bm(54, 0.85), bm(58, 0.70), bm(55, 0.45), bm(60, 0.50), bm(56, 0.25), bm(59, 0.22), bm(14, 0.55), bm(15, 0.50), bm(16, 0.10)],
    // 1 Heating
    &[bm(1, 1.00), bm(2, 0.90), bm(5, 0.22), bm(9, 0.70), bm(38, 0.28), bm(53, 0.28), bm(59, 0.12)],
    // 2 Apparel
    &[bm(10, 1.00), bm(31, 0.30), bm(24, 0.10)],
    // 3 Household
    &[bm(11, 1.00), bm(29, 0.55), bm(30, 0.55), bm(6, 0.32), bm(52, 0.20)],
    // 4 Table / Luxury
    &[bm(12, 0.90), bm(18, 0.72), bm(62, 0.52), bm(17, 0.42), bm(19, 0.45), bm(20, 0.38), bm(21, 0.35), bm(66, 0.28), bm(22, 0.26), bm(63, 0.30), bm(64, 0.22), bm(65, 0.20), bm(32, 0.15), bm(41, 0.18)],
    // 5 Civic
    &[bm(8, 1.00), bm(27, 0.10), bm(29, 0.18), bm(39, 0.34), bm(42, 0.38)],
];

/// Share of each stratum's spending going to each basket (`[basket][stratum]`, columns sum to 1).
pub const BASKET_STRATUM_SHARE: [[f32; 3]; BASKET_COUNT] = [
    [0.44, 0.25, 0.10],
    [0.14, 0.10, 0.06],
    [0.19, 0.20, 0.17],
    [0.12, 0.20, 0.21],
    [0.03, 0.15, 0.34],
    [0.08, 0.10, 0.12],
];

/// Regional specialization families: extraction building output is split among member goods
/// proportional to the state's per-good deposit endowment (primary good first).
pub const EXTRACTION_FAMILY: [&[u8]; BUILDING_COUNT] = [
    &[0, 54, 58, 55, 56, 59, 60, 15, 18, 62, 63, 19], // 0 Grain Farm: grain, wheat, potatoes, fruits, grapes, olives, dairy, meat, wine, beer, nuts/herbs, tobacco
    &[1, 31, 33],                                     // 1 Timber: wood, furs, naval stores
    &[2, 16],                                         // 2 Coal Mine: coal, rock salt
    &[3, 28, 32, 27],                                 // 3 Iron Mine: iron, copper, silver, stone
    &[4, 61, 23, 24, 25, 64],                         // 4 Fiber Estate: fiber, flax/hemp, wool, silk, dyes, cannabis
    &[], &[], &[], &[], &[], &[], &[], &[], &[], &[], &[], &[], &[], &[], &[], &[], &[], &[], &[], &[], &[], &[],
];

// ---- BUILDINGS ----

pub const BLD_GRAIN_FARM: usize = 0;
pub const BLD_TIMBER_CAMP: usize = 1;
pub const BLD_COAL_MINE: usize = 2;
pub const BLD_IRON_MINE: usize = 3;
pub const BLD_FIBER_ESTATE: usize = 4;
pub const BLD_OIL_WELL: usize = 5;
pub const BLD_SAWMILL: usize = 6;
pub const BLD_TEXTILE_MILL: usize = 7;
pub const BLD_FURNITURE: usize = 8;
pub const BLD_TOOL_WORKS: usize = 9;
pub const BLD_STEEL_FOUNDRY: usize = 10;
pub const BLD_PAPER_MILL: usize = 11;
pub const BLD_PRECISION_GUILD: usize = 12;
pub const BLD_ARMS_FOUNDRY: usize = 13;
pub const BLD_POWER_PLANT: usize = 14;
pub const BLD_ROAD_DEPOT: usize = 15;
pub const BLD_PORT_DOCK: usize = 16;
pub const BLD_CANAL_LOCK: usize = 17;
pub const BLD_RAIL_DEPOT: usize = 18;
pub const BLD_URBAN_MARKET: usize = 19;
pub const BLD_WAREHOUSE: usize = 20;
pub const BLD_BANK_EXCHANGE: usize = 21;
pub const BLD_TRADE_COMPANY: usize = 22;
pub const BLD_ADMIN_CENTER: usize = 23;
pub const BLD_UNIVERSITY: usize = 24;
pub const BLD_BARRACKS: usize = 25;
pub const BLD_PRESS_HOSPITAL: usize = 26;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u8)]
pub enum BuildingPillar {
    Extraction = 0,
    Industry = 1,
    Logistics = 2,
    Commerce = 3,
    Civic = 4,
}

/// Player-facing Build Menu grouping (4 clean categories).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u8)]
pub enum BuildGroup {
    Infrastructure = 0,
    Agriculture = 1,
    RawResources = 2,
    RefinedResources = 3,
}

/// `true` when `laws[2]` (Economic System) puts the country into direct
/// State Ownership / Command Economy (non-monetary domestic allocation + FX trade bridge).
#[inline]
pub const fn is_command_economy(econ_law: u8) -> bool {
    econ_law == 4
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u8)]
pub enum EffectKind {
    None = 0,
    Infrastructure = 1,
    PortCapacity = 2,
    CanalBonus = 3,
    RailThroughput = 4,
    MarketDepth = 5,
    StorageCap = 6,
    CreditLiquidity = 7,
    TradeEfficiency = 8,
    AdminCapacity = 9,
    InnovationLiteracy = 10,
    MilitarySupply = 11,
    PublicHealthPress = 12,
}

#[derive(Clone, Copy, Debug)]
pub struct GoodFlow {
    pub good_id: u8,
    pub amount: f32,
}

#[derive(Clone, Copy, Debug)]
pub struct WorkforceSlot {
    pub profession_id: u8,
    pub workers: f32,
}

#[derive(Clone, Copy, Debug)]
pub struct PmDef {
    pub era: u8,
    pub tech_req: u8,
    pub inputs: &'static [GoodFlow],
    pub outputs: &'static [GoodFlow],
    pub workforce: &'static [WorkforceSlot],
    pub effect_value: f32,
}

#[derive(Clone, Copy, Debug)]
pub struct BuildingDef {
    pub id: u8,
    pub key: &'static str,
    pub pillar: BuildingPillar,
    pub build_group: BuildGroup,
    /// Complexity tier `1..=5` (drives construction cost & physical material requirements).
    pub complexity_tier: u8,
    pub construction_cost: f32,
    pub base_upkeep: f32,
    pub requires_coastal: bool,
    pub requires_river: bool,
    /// 0..=5 -> grain, wood, coal, iron, fiber, oil cap; 255 = uncapped.
    pub resource_cap_idx: u8,
    pub effect_kind: EffectKind,
    pub pms: [PmDef; PM_COUNT],
}

/// Physical weekly construction materials required per queued level of building `bid`.
pub const BUILDING_CONSTRUCTION_MATERIALS: [&[GoodFlow]; BUILDING_COUNT] = [
    &[gf(GOOD_WOOD as u8, 2.0), gf(GOOD_STONE as u8, 0.3)], // 0 Grain Farm (T1)
    &[gf(GOOD_WOOD as u8, 1.5), gf(GOOD_STONE as u8, 0.5), gf(GOOD_TOOLS as u8, 0.6)], // 1 Timber (T1)
    &[gf(GOOD_WOOD as u8, 2.5), gf(GOOD_STONE as u8, 0.9), gf(GOOD_TOOLS as u8, 1.0)], // 2 Coal Mine (T2)
    &[gf(GOOD_WOOD as u8, 2.6), gf(GOOD_STONE as u8, 1.1), gf(GOOD_TOOLS as u8, 1.2)], // 3 Iron Mine (T2)
    &[gf(GOOD_WOOD as u8, 2.2), gf(GOOD_STONE as u8, 0.4)], // 4 Fiber Estate (T1)
    &[gf(GOOD_WOOD as u8, 2.0), gf(GOOD_IRON as u8, 1.8), gf(GOOD_TOOLS as u8, 1.8), gf(GOOD_STEEL as u8, 1.6)], // 5 Oil (T3)
    &[gf(GOOD_WOOD as u8, 2.8), gf(GOOD_STONE as u8, 0.6), gf(GOOD_TOOLS as u8, 0.8)], // 6 Sawmill (T1)
    &[gf(GOOD_WOOD as u8, 2.6), gf(GOOD_STONE as u8, 1.1), gf(GOOD_TOOLS as u8, 1.5), gf(GOOD_IRON as u8, 0.8)], // 7 Textile (T2)
    &[gf(GOOD_WOOD as u8, 3.0), gf(GOOD_STONE as u8, 0.8), gf(GOOD_TOOLS as u8, 1.3)], // 8 Furniture (T2)
    &[gf(GOOD_WOOD as u8, 2.2), gf(GOOD_STONE as u8, 1.2), gf(GOOD_IRON as u8, 2.2), gf(GOOD_TOOLS as u8, 1.8)], // 9 Tool Works (T3)
    &[gf(GOOD_WOOD as u8, 2.2), gf(GOOD_STONE as u8, 1.9), gf(GOOD_IRON as u8, 2.8), gf(GOOD_TOOLS as u8, 2.4), gf(GOOD_STEEL as u8, 2.2)], // 10 Steel Foundry (T4)
    &[gf(GOOD_WOOD as u8, 2.6), gf(GOOD_STONE as u8, 0.9), gf(GOOD_TOOLS as u8, 1.2)], // 11 Paper Mill (T2)
    &[gf(GOOD_WOOD as u8, 2.0), gf(GOOD_STONE as u8, 1.3), gf(GOOD_IRON as u8, 1.8), gf(GOOD_TOOLS as u8, 2.2), gf(GOOD_GLASS as u8, 0.8)], // 12 Precision (T3)
    &[gf(GOOD_WOOD as u8, 2.4), gf(GOOD_STONE as u8, 1.8), gf(GOOD_IRON as u8, 3.0), gf(GOOD_TOOLS as u8, 2.8), gf(GOOD_STEEL as u8, 3.6)], // 13 Arsenal & Motor (T5)
    &[gf(GOOD_STONE as u8, 1.6), gf(GOOD_IRON as u8, 2.0), gf(GOOD_TOOLS as u8, 2.6), gf(GOOD_STEEL as u8, 3.8)], // 14 Power Plant (T5)
    &[gf(GOOD_WOOD as u8, 1.6), gf(GOOD_STONE as u8, 1.3)], // 15 Road (T1)
    &[gf(GOOD_WOOD as u8, 3.6), gf(GOOD_STONE as u8, 1.4), gf(GOOD_TOOLS as u8, 1.0), gf(GOOD_IRON as u8, 0.6)], // 16 Port (T3)
    &[gf(GOOD_WOOD as u8, 2.4), gf(GOOD_STONE as u8, 2.2), gf(GOOD_TOOLS as u8, 1.2)], // 17 Canal (T3)
    &[gf(GOOD_WOOD as u8, 2.6), gf(GOOD_STONE as u8, 1.3), gf(GOOD_TOOLS as u8, 2.0), gf(GOOD_STEEL as u8, 3.8)], // 18 Rail (T4)
    &[gf(GOOD_WOOD as u8, 2.2), gf(GOOD_STONE as u8, 1.0)], // 19 Market (T1)
    &[gf(GOOD_WOOD as u8, 2.8), gf(GOOD_STONE as u8, 0.9)], // 20 Warehouse (T1)
    &[gf(GOOD_WOOD as u8, 2.0), gf(GOOD_STONE as u8, 2.0), gf(GOOD_IRON as u8, 1.0), gf(GOOD_STEEL as u8, 1.2)], // 21 Bank (T4)
    &[gf(GOOD_WOOD as u8, 2.6), gf(GOOD_STONE as u8, 1.2), gf(GOOD_TOOLS as u8, 1.0)], // 22 Trade Co (T3)
    &[gf(GOOD_WOOD as u8, 2.0), gf(GOOD_STONE as u8, 1.3), gf(GOOD_PAPER as u8, 0.6)], // 23 Admin (T2)
    &[gf(GOOD_WOOD as u8, 2.2), gf(GOOD_STONE as u8, 1.8), gf(GOOD_PAPER as u8, 0.8), gf(GOOD_GLASS as u8, 0.6)], // 24 University (T3)
    &[gf(GOOD_WOOD as u8, 2.4), gf(GOOD_STONE as u8, 1.2), gf(GOOD_IRON as u8, 0.8)], // 25 Barracks (T2)
    &[gf(GOOD_WOOD as u8, 2.0), gf(GOOD_STONE as u8, 1.2), gf(GOOD_GLASS as u8, 0.6)], // 26 Press/Hospital (T2)
];

#[inline]
pub fn building_construction_materials(bid: usize) -> &'static [GoodFlow] {
    if bid < BUILDING_COUNT {
        BUILDING_CONSTRUCTION_MATERIALS[bid]
    } else {
        BUILDING_CONSTRUCTION_MATERIALS[15]
    }
}

const fn gf(good_id: u8, amount: f32) -> GoodFlow {
    GoodFlow { good_id, amount }
}

const fn wf(profession_id: u8, workers: f32) -> WorkforceSlot {
    WorkforceSlot { profession_id, workers }
}

pub const BUILDINGS: [BuildingDef; BUILDING_COUNT] = [
    // 0: Grain Farm
    BuildingDef {
        id: 0, key: "grain_farm", pillar: BuildingPillar::Extraction, build_group: BuildGroup::Agriculture, complexity_tier: 1,
        construction_cost: 55.0, base_upkeep: 2.0, requires_coastal: false, requires_river: false,
        resource_cap_idx: 0, effect_kind: EffectKind::None,
        pms: [
            PmDef { era: 1, tech_req: 0, inputs: &[], outputs: &[gf(0, 24.0)], workforce: &[wf(0, 20.0), wf(10, 680.0), wf(11, 300.0)], effect_value: 0.0 },
            PmDef { era: 2, tech_req: 1, inputs: &[gf(6, 4.5)], outputs: &[gf(0, 40.0)], workforce: &[wf(0, 15.0), wf(10, 620.0), wf(11, 265.0)], effect_value: 0.0 },
            PmDef { era: 3, tech_req: 4, inputs: &[gf(6, 9.0), gf(2, 4.0), gf(37, 3.0)], outputs: &[gf(0, 72.0)], workforce: &[wf(1, 10.0), wf(9, 80.0), wf(10, 460.0), wf(11, 150.0)], effect_value: 0.0 },
        ],
    },
    // 1: Logging Camp
    BuildingDef {
        id: 1, key: "timber_camp", pillar: BuildingPillar::Extraction, build_group: BuildGroup::RawResources, complexity_tier: 1,
        construction_cost: 70.0, base_upkeep: 2.0, requires_coastal: false, requires_river: false,
        resource_cap_idx: 1, effect_kind: EffectKind::None,
        pms: [
            PmDef { era: 1, tech_req: 0, inputs: &[], outputs: &[gf(1, 18.0)], workforce: &[wf(0, 10.0), wf(11, 790.0)], effect_value: 0.0 },
            PmDef { era: 2, tech_req: 1, inputs: &[gf(6, 4.5)], outputs: &[gf(1, 30.0)], workforce: &[wf(1, 10.0), wf(9, 40.0), wf(11, 650.0)], effect_value: 0.0 },
            PmDef { era: 3, tech_req: 4, inputs: &[gf(6, 8.0), gf(2, 4.0)], outputs: &[gf(1, 46.0)], workforce: &[wf(1, 15.0), wf(9, 110.0), wf(11, 475.0)], effect_value: 0.0 },
        ],
    },
    // 2: Coal Mine
    BuildingDef {
        id: 2, key: "coal_mine", pillar: BuildingPillar::Extraction, build_group: BuildGroup::RawResources, complexity_tier: 2,
        construction_cost: 105.0, base_upkeep: 4.0, requires_coastal: false, requires_river: false,
        resource_cap_idx: 2, effect_kind: EffectKind::None,
        pms: [
            PmDef { era: 1, tech_req: 0, inputs: &[gf(1, 4.0), gf(34, 1.0)], outputs: &[gf(2, 22.0)], workforce: &[wf(0, 15.0), wf(11, 785.0)], effect_value: 0.0 },
            PmDef { era: 2, tech_req: 2, inputs: &[gf(6, 7.5), gf(1, 5.0), gf(27, 2.0), gf(34, 2.0)], outputs: &[gf(2, 46.0), gf(44, 6.0)], workforce: &[wf(1, 20.0), wf(9, 120.0), wf(11, 660.0)], effect_value: 0.0 },
            PmDef { era: 3, tech_req: 5, inputs: &[gf(6, 11.5), gf(9, 5.0), gf(27, 3.0), gf(34, 3.0)], outputs: &[gf(2, 76.0), gf(44, 10.0)], workforce: &[wf(1, 25.0), wf(4, 25.0), wf(9, 220.0), wf(11, 480.0)], effect_value: 0.0 },
        ],
    },
    // 3: Iron Mine
    BuildingDef {
        id: 3, key: "iron_mine", pillar: BuildingPillar::Extraction, build_group: BuildGroup::RawResources, complexity_tier: 2,
        construction_cost: 115.0, base_upkeep: 4.0, requires_coastal: false, requires_river: false,
        resource_cap_idx: 3, effect_kind: EffectKind::None,
        pms: [
            PmDef { era: 1, tech_req: 0, inputs: &[gf(1, 4.0), gf(34, 1.0)], outputs: &[gf(3, 16.0)], workforce: &[wf(0, 15.0), wf(11, 785.0)], effect_value: 0.0 },
            PmDef { era: 2, tech_req: 2, inputs: &[gf(6, 7.5), gf(2, 4.0), gf(34, 2.0)], outputs: &[gf(3, 36.0)], workforce: &[wf(1, 20.0), wf(9, 120.0), wf(11, 660.0)], effect_value: 0.0 },
            PmDef { era: 3, tech_req: 5, inputs: &[gf(6, 11.5), gf(9, 6.0), gf(34, 3.0)], outputs: &[gf(3, 62.0)], workforce: &[wf(1, 25.0), wf(4, 25.0), wf(9, 220.0), wf(11, 460.0)], effect_value: 0.0 },
        ],
    },
    // 4: Fiber Estate
    BuildingDef {
        id: 4, key: "fiber_estate", pillar: BuildingPillar::Extraction, build_group: BuildGroup::Agriculture, complexity_tier: 1,
        construction_cost: 65.0, base_upkeep: 2.0, requires_coastal: false, requires_river: false,
        resource_cap_idx: 4, effect_kind: EffectKind::None,
        pms: [
            PmDef { era: 1, tech_req: 0, inputs: &[], outputs: &[gf(4, 18.0)], workforce: &[wf(0, 20.0), wf(10, 640.0), wf(11, 240.0)], effect_value: 0.0 },
            PmDef { era: 2, tech_req: 1, inputs: &[gf(6, 4.0)], outputs: &[gf(4, 30.0)], workforce: &[wf(0, 15.0), wf(10, 580.0), wf(11, 205.0)], effect_value: 0.0 },
            PmDef { era: 3, tech_req: 4, inputs: &[gf(6, 7.5), gf(2, 3.0), gf(37, 2.5)], outputs: &[gf(4, 54.0)], workforce: &[wf(1, 15.0), wf(9, 90.0), wf(10, 420.0), wf(11, 175.0)], effect_value: 0.0 },
        ],
    },
    // 5: Oil Well
    BuildingDef {
        id: 5, key: "oil_well", pillar: BuildingPillar::Extraction, build_group: BuildGroup::RawResources, complexity_tier: 3,
        construction_cost: 175.0, base_upkeep: 8.0, requires_coastal: false, requires_river: false,
        resource_cap_idx: 5, effect_kind: EffectKind::None,
        pms: [
            PmDef { era: 2, tech_req: 3, inputs: &[gf(6, 4.0), gf(1, 4.0)], outputs: &[gf(5, 24.0)], workforce: &[wf(1, 20.0), wf(9, 80.0), wf(11, 400.0)], effect_value: 0.0 },
            PmDef { era: 3, tech_req: 4, inputs: &[gf(6, 6.0), gf(7, 4.0)], outputs: &[gf(5, 64.0), gf(38, 22.0), gf(49, 6.0)], workforce: &[wf(1, 25.0), wf(4, 25.0), wf(9, 160.0), wf(11, 340.0)], effect_value: 0.0 },
            PmDef { era: 3, tech_req: 5, inputs: &[gf(6, 8.0), gf(9, 8.0), gf(36, 4.0)], outputs: &[gf(5, 108.0), gf(38, 36.0), gf(49, 12.0), gf(47, 8.0)], workforce: &[wf(1, 30.0), wf(4, 40.0), wf(9, 210.0), wf(11, 260.0)], effect_value: 0.0 },
        ],
    },
    // 6: Sawmill
    BuildingDef {
        id: 6, key: "sawmill", pillar: BuildingPillar::Industry, build_group: BuildGroup::RefinedResources, complexity_tier: 1,
        construction_cost: 95.0, base_upkeep: 3.0, requires_coastal: false, requires_river: false,
        resource_cap_idx: 255, effect_kind: EffectKind::None,
        pms: [
            PmDef { era: 1, tech_req: 0, inputs: &[gf(1, 10.0), gf(33, 0.5)], outputs: &[gf(1, 16.0), gf(6, 1.5)], workforce: &[wf(7, 160.0), wf(11, 440.0)], effect_value: 0.0 },
            PmDef { era: 2, tech_req: 2, inputs: &[gf(1, 14.0), gf(2, 4.0), gf(33, 0.8)], outputs: &[gf(1, 24.0), gf(6, 3.0)], workforce: &[wf(1, 15.0), wf(9, 140.0), wf(11, 420.0)], effect_value: 0.0 },
            PmDef { era: 3, tech_req: 5, inputs: &[gf(1, 18.0), gf(9, 5.0), gf(33, 1.0)], outputs: &[gf(1, 34.0), gf(6, 4.5)], workforce: &[wf(1, 20.0), wf(4, 20.0), wf(9, 200.0), wf(11, 300.0)], effect_value: 0.0 },
        ],
    },
    // 7: Textile Mill
    BuildingDef {
        id: 7, key: "textile_mill", pillar: BuildingPillar::Industry, build_group: BuildGroup::RefinedResources, complexity_tier: 2,
        construction_cost: 155.0, base_upkeep: 5.0, requires_coastal: false, requires_river: false,
        resource_cap_idx: 255, effect_kind: EffectKind::None,
        pms: [
            PmDef { era: 1, tech_req: 0, inputs: &[gf(4, 7.0), gf(61, 2.8), gf(23, 4.0), gf(25, 1.0)], outputs: &[gf(10, 16.0)], workforce: &[wf(2, 20.0), wf(7, 340.0), wf(11, 340.0)], effect_value: 0.0 },
            PmDef { era: 2, tech_req: 1, inputs: &[gf(4, 12.0), gf(61, 4.2), gf(23, 7.0), gf(25, 2.0), gf(2, 5.0), gf(6, 4.0)], outputs: &[gf(10, 34.0)], workforce: &[wf(1, 20.0), wf(8, 40.0), wf(9, 160.0), wf(11, 480.0)], effect_value: 0.0 },
            PmDef { era: 3, tech_req: 4, inputs: &[gf(4, 18.0), gf(61, 5.5), gf(23, 8.0), gf(25, 4.0), gf(36, 3.0), gf(9, 6.0), gf(6, 6.5), gf(35, 2.0)], outputs: &[gf(10, 56.0)], workforce: &[wf(1, 25.0), wf(4, 20.0), wf(8, 50.0), wf(9, 260.0), wf(11, 345.0)], effect_value: 0.0 },
        ],
    },
    // 8: Furniture Workshop
    BuildingDef {
        id: 8, key: "furniture_workshop", pillar: BuildingPillar::Industry, build_group: BuildGroup::RefinedResources, complexity_tier: 2,
        construction_cost: 135.0, base_upkeep: 4.0, requires_coastal: false, requires_river: false,
        resource_cap_idx: 255, effect_kind: EffectKind::None,
        pms: [
            PmDef { era: 1, tech_req: 0, inputs: &[gf(1, 12.0), gf(4, 3.0), gf(27, 2.0), gf(33, 0.6), gf(52, 1.5)], outputs: &[gf(11, 14.0), gf(30, 4.0), gf(29, 2.0)], workforce: &[wf(7, 400.0), wf(11, 250.0)], effect_value: 0.0 },
            PmDef { era: 2, tech_req: 2, inputs: &[gf(1, 18.0), gf(6, 5.5), gf(2, 3.0), gf(27, 3.0), gf(33, 0.8), gf(52, 2.5)], outputs: &[gf(11, 26.0), gf(30, 6.0), gf(29, 6.0)], workforce: &[wf(1, 20.0), wf(7, 140.0), wf(9, 180.0), wf(11, 310.0)], effect_value: 0.0 },
            PmDef { era: 3, tech_req: 5, inputs: &[gf(1, 24.0), gf(7, 6.0), gf(26, 4.0), gf(36, 3.0), gf(9, 5.0), gf(27, 4.0), gf(52, 2.5)], outputs: &[gf(11, 42.0), gf(30, 8.0), gf(29, 12.0), gf(47, 10.0)], workforce: &[wf(1, 25.0), wf(8, 50.0), wf(9, 260.0), wf(11, 280.0)], effect_value: 0.0 },
        ],
    },
    // 9: Tool Workshop
    BuildingDef {
        id: 9, key: "tool_workshop", pillar: BuildingPillar::Industry, build_group: BuildGroup::RefinedResources, complexity_tier: 3,
        construction_cost: 195.0, base_upkeep: 6.0, requires_coastal: false, requires_river: false,
        resource_cap_idx: 255, effect_kind: EffectKind::None,
        pms: [
            PmDef { era: 1, tech_req: 0, inputs: &[gf(1, 8.0), gf(3, 8.0), gf(7, 2.5), gf(28, 1.5)], outputs: &[gf(6, 8.0)], workforce: &[wf(7, 350.0), wf(11, 300.0)], effect_value: 0.0 },
            PmDef { era: 2, tech_req: 2, inputs: &[gf(45, 8.0), gf(3, 8.0), gf(2, 6.0), gf(7, 7.5), gf(28, 2.5)], outputs: &[gf(6, 18.0), gf(46, 12.0), gf(35, 42.0)], workforce: &[wf(1, 25.0), wf(4, 40.0), wf(9, 260.0), wf(11, 325.0)], effect_value: 0.0 },
            PmDef { era: 3, tech_req: 5, inputs: &[gf(45, 10.0), gf(7, 20.0), gf(48, 5.0), gf(28, 4.0), gf(26, 3.0), gf(9, 8.0), gf(40, 3.0)], outputs: &[gf(6, 30.0), gf(46, 22.0), gf(35, 72.0), gf(51, 10.0)], workforce: &[wf(1, 30.0), wf(4, 90.0), wf(9, 310.0), wf(11, 240.0)], effect_value: 0.0 },
        ],
    },
    // 10: Steel Foundry
    BuildingDef {
        id: 10, key: "steel_foundry", pillar: BuildingPillar::Industry, build_group: BuildGroup::RefinedResources, complexity_tier: 4,
        construction_cost: 255.0, base_upkeep: 7.0, requires_coastal: false, requires_river: false,
        resource_cap_idx: 255, effect_kind: EffectKind::None,
        pms: [
            PmDef { era: 1, tech_req: 0, inputs: &[gf(3, 10.0), gf(1, 8.0), gf(27, 2.0)], outputs: &[gf(7, 8.0)], workforce: &[wf(7, 220.0), wf(11, 480.0)], effect_value: 0.0 },
            PmDef { era: 2, tech_req: 2, inputs: &[gf(3, 14.0), gf(44, 8.0), gf(2, 6.0), gf(6, 4.0), gf(27, 3.0)], outputs: &[gf(45, 14.0), gf(7, 20.0), gf(36, 7.0)], workforce: &[wf(1, 25.0), wf(4, 35.0), wf(9, 200.0), wf(11, 490.0)], effect_value: 0.0 },
            PmDef { era: 3, tech_req: 5, inputs: &[gf(3, 18.0), gf(44, 10.0), gf(2, 6.0), gf(6, 6.5), gf(27, 4.0), gf(36, 4.0), gf(9, 10.0)], outputs: &[gf(45, 16.0), gf(7, 38.0), gf(48, 12.0), gf(35, 24.0), gf(37, 6.0), gf(40, 8.0)], workforce: &[wf(1, 30.0), wf(4, 70.0), wf(9, 280.0), wf(11, 360.0)], effect_value: 0.0 },
        ],
    },
    // 11: Paper Mill
    BuildingDef {
        id: 11, key: "paper_mill", pillar: BuildingPillar::Industry, build_group: BuildGroup::RefinedResources, complexity_tier: 2,
        construction_cost: 125.0, base_upkeep: 4.0, requires_coastal: false, requires_river: false,
        resource_cap_idx: 255, effect_kind: EffectKind::None,
        pms: [
            PmDef { era: 1, tech_req: 0, inputs: &[gf(4, 4.0), gf(61, 1.5), gf(1, 6.0)], outputs: &[gf(8, 14.0)], workforce: &[wf(7, 260.0), wf(8, 60.0), wf(11, 330.0)], effect_value: 0.0 },
            PmDef { era: 2, tech_req: 2, inputs: &[gf(1, 14.0), gf(61, 1.2), gf(2, 4.0), gf(6, 3.0)], outputs: &[gf(8, 28.0), gf(36, 6.0)], workforce: &[wf(1, 20.0), wf(8, 80.0), wf(9, 160.0), wf(11, 340.0)], effect_value: 0.0 },
            PmDef { era: 3, tech_req: 4, inputs: &[gf(1, 20.0), gf(9, 5.0), gf(5, 3.0)], outputs: &[gf(8, 44.0), gf(36, 10.0), gf(49, 6.0)], workforce: &[wf(1, 25.0), wf(4, 30.0), wf(8, 90.0), wf(9, 220.0), wf(11, 250.0)], effect_value: 0.0 },
        ],
    },
    // 12: Precision & Luxury Guild
    BuildingDef {
        id: 12, key: "precision_guild", pillar: BuildingPillar::Industry, build_group: BuildGroup::RefinedResources, complexity_tier: 3,
        construction_cost: 225.0, base_upkeep: 6.0, requires_coastal: false, requires_river: false,
        resource_cap_idx: 255, effect_kind: EffectKind::None,
        pms: [
            PmDef { era: 1, tech_req: 0, inputs: &[gf(4, 6.0), gf(1, 6.0), gf(3, 4.0), gf(7, 1.5), gf(32, 1.5), gf(53, 1.5)], outputs: &[gf(12, 12.0)], workforce: &[wf(2, 30.0), wf(7, 440.0), wf(11, 180.0)], effect_value: 0.0 },
            PmDef { era: 2, tech_req: 2, inputs: &[gf(7, 7.5), gf(6, 5.0), gf(4, 8.0), gf(28, 2.0), gf(29, 2.0), gf(32, 2.0), gf(53, 2.0)], outputs: &[gf(12, 24.0), gf(39, 14.0), gf(46, 5.0)], workforce: &[wf(1, 30.0), wf(4, 60.0), wf(7, 220.0), wf(9, 160.0), wf(11, 180.0)], effect_value: 0.0 },
            PmDef { era: 3, tech_req: 5, inputs: &[gf(7, 12.0), gf(6, 7.0), gf(29, 4.0), gf(28, 6.0), gf(49, 4.0), gf(48, 3.0), gf(9, 6.0), gf(40, 4.0)], outputs: &[gf(12, 38.0), gf(39, 22.0), gf(50, 14.0), gf(42, 20.0)], workforce: &[wf(1, 35.0), wf(4, 100.0), wf(9, 280.0), wf(11, 200.0)], effect_value: 0.0 },
        ],
    },
    // 13: Arms Foundry (Ordnance, Automobiles & Aircraft)
    BuildingDef {
        id: 13, key: "arms_foundry", pillar: BuildingPillar::Industry, build_group: BuildGroup::RefinedResources, complexity_tier: 5,
        construction_cost: 295.0, base_upkeep: 7.0, requires_coastal: false, requires_river: false,
        resource_cap_idx: 255, effect_kind: EffectKind::None,
        pms: [
            PmDef { era: 1, tech_req: 0, inputs: &[gf(3, 8.0), gf(7, 2.5), gf(1, 8.0), gf(16, 2.0), gf(28, 2.0)], outputs: &[gf(13, 4.0), gf(34, 3.5)], workforce: &[wf(6, 40.0), wf(7, 300.0), wf(11, 360.0)], effect_value: 0.0 },
            PmDef { era: 2, tech_req: 2, inputs: &[gf(45, 6.0), gf(7, 12.0), gf(2, 6.0), gf(6, 5.0), gf(46, 4.0), gf(16, 3.0), gf(28, 3.0)], outputs: &[gf(13, 11.0), gf(34, 6.5)], workforce: &[wf(1, 20.0), wf(4, 40.0), wf(9, 240.0), wf(11, 360.0)], effect_value: 0.0 },
            PmDef { era: 3, tech_req: 5, inputs: &[gf(35, 6.0), gf(51, 3.5), gf(3, 8.0), gf(6, 7.0), gf(26, 4.0), gf(47, 4.0), gf(7, 18.0), gf(46, 6.0), gf(48, 4.0), gf(29, 3.0), gf(49, 3.0), gf(50, 3.0), gf(40, 4.0), gf(5, 5.0), gf(36, 4.0), gf(9, 6.0), gf(16, 3.0)], outputs: &[gf(13, 20.0), gf(34, 9.0), gf(41, 85.0), gf(43, 12.0)], workforce: &[wf(1, 30.0), wf(4, 70.0), wf(9, 300.0), wf(11, 300.0)], effect_value: 0.0 },
        ],
    },
    // 14: Power Plant
    BuildingDef {
        id: 14, key: "power_plant", pillar: BuildingPillar::Industry, build_group: BuildGroup::Infrastructure, complexity_tier: 5,
        construction_cost: 270.0, base_upkeep: 10.0, requires_coastal: false, requires_river: false,
        resource_cap_idx: 255, effect_kind: EffectKind::None,
        pms: [
            PmDef { era: 3, tech_req: 4, inputs: &[gf(2, 10.0), gf(6, 3.0), gf(28, 1.5)], outputs: &[gf(9, 16.0)], workforce: &[wf(1, 20.0), wf(4, 40.0), wf(9, 180.0), wf(11, 200.0)], effect_value: 0.0 },
            PmDef { era: 3, tech_req: 5, inputs: &[gf(2, 14.0), gf(6, 5.0), gf(46, 3.0), gf(28, 2.0)], outputs: &[gf(9, 28.0)], workforce: &[wf(1, 25.0), wf(4, 60.0), wf(9, 240.0), wf(11, 180.0)], effect_value: 0.0 },
            PmDef { era: 3, tech_req: 6, inputs: &[gf(5, 14.0), gf(38, 5.0), gf(6, 6.0), gf(46, 4.0), gf(50, 4.0), gf(51, 2.5), gf(26, 2.0)], outputs: &[gf(9, 48.0)], workforce: &[wf(1, 30.0), wf(4, 90.0), wf(9, 260.0), wf(11, 140.0)], effect_value: 0.0 },
        ],
    },
    // 15: Road Depot
    BuildingDef {
        id: 15, key: "road_depot", pillar: BuildingPillar::Logistics, build_group: BuildGroup::Infrastructure, complexity_tier: 1,
        construction_cost: 65.0, base_upkeep: 5.0, requires_coastal: false, requires_river: false,
        resource_cap_idx: 255, effect_kind: EffectKind::Infrastructure,
        pms: [
            PmDef { era: 1, tech_req: 0, inputs: &[gf(1, 3.0), gf(0, 2.0), gf(27, 2.0), gf(33, 0.4)], outputs: &[], workforce: &[wf(8, 60.0), wf(11, 340.0)], effect_value: 6.0 },
            PmDef { era: 2, tech_req: 1, inputs: &[gf(6, 3.0), gf(1, 4.0), gf(27, 3.0), gf(33, 0.6)], outputs: &[], workforce: &[wf(8, 80.0), wf(9, 60.0), wf(11, 300.0)], effect_value: 12.0 },
            PmDef { era: 3, tech_req: 5, inputs: &[gf(5, 6.0), gf(38, 4.0), gf(6, 4.0), gf(46, 3.0), gf(47, 3.0), gf(41, 2.0)], outputs: &[], workforce: &[wf(8, 90.0), wf(9, 160.0), wf(11, 200.0)], effect_value: 28.0 },
        ],
    },
    // 16: Port & Shipyards
    BuildingDef {
        id: 16, key: "port_dock", pillar: BuildingPillar::Logistics, build_group: BuildGroup::Infrastructure, complexity_tier: 3,
        construction_cost: 145.0, base_upkeep: 8.0, requires_coastal: true, requires_river: false,
        resource_cap_idx: 255, effect_kind: EffectKind::PortCapacity,
        pms: [
            PmDef { era: 1, tech_req: 0, inputs: &[gf(1, 8.0), gf(4, 3.0), gf(61, 2.5), gf(33, 3.5)], outputs: &[gf(14, 22.0), gf(16, 3.0)], workforce: &[wf(2, 40.0), wf(7, 120.0), wf(11, 390.0)], effect_value: 12.0 },
            PmDef { era: 2, tech_req: 2, inputs: &[gf(2, 8.0), gf(7, 4.0), gf(61, 2.0), gf(33, 4.5)], outputs: &[gf(14, 34.0), gf(16, 5.0)], workforce: &[wf(2, 50.0), wf(9, 180.0), wf(11, 370.0)], effect_value: 24.0 },
            PmDef { era: 3, tech_req: 5, inputs: &[gf(5, 8.0), gf(38, 5.0), gf(7, 8.0), gf(46, 4.0), gf(51, 2.5), gf(9, 4.0)], outputs: &[gf(14, 48.0), gf(16, 6.0)], workforce: &[wf(1, 25.0), wf(8, 80.0), wf(9, 240.0), wf(11, 280.0)], effect_value: 46.0 },
        ],
    },
    // 17: Canal & River Locks
    BuildingDef {
        id: 17, key: "canal_lock", pillar: BuildingPillar::Logistics, build_group: BuildGroup::Infrastructure, complexity_tier: 3,
        construction_cost: 165.0, base_upkeep: 6.0, requires_coastal: false, requires_river: true,
        resource_cap_idx: 255, effect_kind: EffectKind::CanalBonus,
        pms: [
            PmDef { era: 1, tech_req: 0, inputs: &[gf(1, 5.0)], outputs: &[], workforce: &[wf(8, 40.0), wf(11, 360.0)], effect_value: 10.0 },
            PmDef { era: 2, tech_req: 2, inputs: &[gf(2, 5.0), gf(6, 3.0)], outputs: &[], workforce: &[wf(8, 50.0), wf(9, 120.0), wf(11, 280.0)], effect_value: 18.0 },
            PmDef { era: 3, tech_req: 5, inputs: &[gf(9, 6.0), gf(7, 4.0)], outputs: &[], workforce: &[wf(4, 30.0), wf(8, 60.0), wf(9, 180.0), wf(11, 180.0)], effect_value: 28.0 },
        ],
    },
    // 18: Railway Depot
    BuildingDef {
        id: 18, key: "rail_depot", pillar: BuildingPillar::Logistics, build_group: BuildGroup::Infrastructure, complexity_tier: 4,
        construction_cost: 245.0, base_upkeep: 11.0, requires_coastal: false, requires_river: false,
        resource_cap_idx: 255, effect_kind: EffectKind::RailThroughput,
        pms: [
            PmDef { era: 2, tech_req: 2, inputs: &[gf(2, 10.0), gf(7, 5.0), gf(35, 1.5)], outputs: &[], workforce: &[wf(1, 20.0), wf(8, 60.0), wf(9, 180.0), wf(11, 340.0)], effect_value: 22.0 },
            PmDef { era: 2, tech_req: 3, inputs: &[gf(2, 14.0), gf(7, 8.0), gf(6, 3.0), gf(46, 4.0), gf(35, 2.5)], outputs: &[], workforce: &[wf(1, 25.0), wf(8, 80.0), wf(9, 240.0), wf(11, 300.0)], effect_value: 36.0 },
            PmDef { era: 3, tech_req: 5, inputs: &[gf(9, 10.0), gf(7, 10.0), gf(46, 6.0), gf(47, 2.0), gf(35, 3.0), gf(51, 2.5)], outputs: &[], workforce: &[wf(1, 25.0), wf(4, 40.0), wf(8, 90.0), wf(9, 280.0), wf(11, 210.0)], effect_value: 58.0 },
        ],
    },
    // 19: Urban Market & Guildhall
    BuildingDef {
        id: 19, key: "urban_market", pillar: BuildingPillar::Commerce, build_group: BuildGroup::Infrastructure, complexity_tier: 1,
        construction_cost: 85.0, base_upkeep: 4.0, requires_coastal: false, requires_river: false,
        resource_cap_idx: 255, effect_kind: EffectKind::MarketDepth,
        pms: [
            PmDef { era: 1, tech_req: 0, inputs: &[gf(8, 2.0)], outputs: &[], workforce: &[wf(2, 140.0), wf(7, 180.0), wf(8, 80.0)], effect_value: 8.0 },
            PmDef { era: 2, tech_req: 2, inputs: &[gf(8, 4.0), gf(6, 2.0)], outputs: &[], workforce: &[wf(2, 180.0), wf(8, 180.0), wf(11, 100.0)], effect_value: 16.0 },
            PmDef { era: 3, tech_req: 4, inputs: &[gf(8, 6.0), gf(9, 4.0)], outputs: &[], workforce: &[wf(1, 20.0), wf(2, 200.0), wf(8, 240.0)], effect_value: 26.0 },
        ],
    },
    // 20: Warehouse & Entrepôt
    BuildingDef {
        id: 20, key: "warehouse", pillar: BuildingPillar::Commerce, build_group: BuildGroup::Infrastructure, complexity_tier: 1,
        construction_cost: 90.0, base_upkeep: 4.0, requires_coastal: false, requires_river: false,
        resource_cap_idx: 255, effect_kind: EffectKind::StorageCap,
        pms: [
            PmDef { era: 1, tech_req: 0, inputs: &[gf(1, 3.0)], outputs: &[], workforce: &[wf(2, 60.0), wf(8, 80.0), wf(11, 260.0)], effect_value: 10.0 },
            PmDef { era: 2, tech_req: 1, inputs: &[gf(6, 2.0), gf(8, 2.0)], outputs: &[], workforce: &[wf(2, 80.0), wf(8, 120.0), wf(11, 240.0)], effect_value: 20.0 },
            PmDef { era: 3, tech_req: 4, inputs: &[gf(9, 5.0), gf(7, 3.0)], outputs: &[], workforce: &[wf(2, 90.0), wf(8, 130.0), wf(9, 120.0), wf(11, 140.0)], effect_value: 34.0 },
        ],
    },
    // 21: Bank & Exchange
    BuildingDef {
        id: 21, key: "bank_exchange", pillar: BuildingPillar::Commerce, build_group: BuildGroup::Infrastructure, complexity_tier: 4,
        construction_cost: 210.0, base_upkeep: 8.0, requires_coastal: false, requires_river: false,
        resource_cap_idx: 255, effect_kind: EffectKind::CreditLiquidity,
        pms: [
            PmDef { era: 1, tech_req: 0, inputs: &[gf(8, 5.0)], outputs: &[], workforce: &[wf(1, 20.0), wf(2, 120.0), wf(8, 180.0)], effect_value: 10.0 },
            PmDef { era: 2, tech_req: 2, inputs: &[gf(8, 10.0), gf(11, 3.0)], outputs: &[], workforce: &[wf(1, 45.0), wf(2, 130.0), wf(8, 240.0)], effect_value: 22.0 },
            PmDef { era: 3, tech_req: 4, inputs: &[gf(8, 14.0), gf(9, 4.0), gf(39, 2.5), gf(50, 2.0)], outputs: &[], workforce: &[wf(1, 70.0), wf(4, 40.0), wf(8, 300.0)], effect_value: 40.0 },
        ],
    },
    // 22: Trading House & Insurance
    BuildingDef {
        id: 22, key: "trade_company", pillar: BuildingPillar::Commerce, build_group: BuildGroup::Infrastructure, complexity_tier: 3,
        construction_cost: 170.0, base_upkeep: 6.0, requires_coastal: false, requires_river: false,
        resource_cap_idx: 255, effect_kind: EffectKind::TradeEfficiency,
        pms: [
            PmDef { era: 1, tech_req: 0, inputs: &[gf(8, 4.0), gf(32, 2.0)], outputs: &[gf(22, 3.0), gf(17, 4.0), gf(57, 1.5), gf(19, 3.0), gf(66, 2.5), gf(64, 1.5), gf(65, 1.8), gf(24, 1.5), gf(52, 3.5), gf(53, 3.5), gf(25, 2.0)], workforce: &[wf(2, 140.0), wf(8, 140.0)], effect_value: 8.0 },
            PmDef { era: 2, tech_req: 2, inputs: &[gf(8, 8.0), gf(12, 2.0), gf(32, 3.0)], outputs: &[gf(22, 5.0), gf(17, 6.0), gf(57, 2.5), gf(19, 5.0), gf(20, 4.0), gf(21, 4.0), gf(66, 3.5), gf(67, 2.0), gf(64, 2.5), gf(65, 2.8), gf(24, 4.0), gf(25, 3.0), gf(37, 4.0), gf(52, 5.0), gf(53, 4.5)], workforce: &[wf(1, 25.0), wf(2, 160.0), wf(8, 195.0)], effect_value: 16.0 },
            PmDef { era: 3, tech_req: 5, inputs: &[gf(8, 12.0), gf(9, 4.0), gf(32, 3.0)], outputs: &[gf(22, 6.0), gf(17, 8.0), gf(57, 3.5), gf(19, 6.0), gf(20, 6.0), gf(21, 6.0), gf(66, 4.5), gf(67, 3.0), gf(64, 3.0), gf(65, 3.0), gf(24, 6.0), gf(25, 3.5), gf(26, 2.5), gf(37, 7.0), gf(47, 4.0), gf(52, 6.0), gf(53, 5.0)], workforce: &[wf(1, 40.0), wf(2, 180.0), wf(8, 220.0)], effect_value: 28.0 },
        ],
    },
    // 23: Chancery & Administration
    BuildingDef {
        id: 23, key: "admin_center", pillar: BuildingPillar::Civic, build_group: BuildGroup::Infrastructure, complexity_tier: 2,
        construction_cost: 110.0, base_upkeep: 10.0, requires_coastal: false, requires_river: false,
        resource_cap_idx: 255, effect_kind: EffectKind::AdminCapacity,
        pms: [
            PmDef { era: 1, tech_req: 0, inputs: &[gf(8, 6.0)], outputs: &[], workforce: &[wf(3, 140.0), wf(8, 220.0)], effect_value: 12.0 },
            PmDef { era: 2, tech_req: 2, inputs: &[gf(8, 12.0), gf(11, 3.0)], outputs: &[], workforce: &[wf(3, 200.0), wf(8, 280.0)], effect_value: 24.0 },
            PmDef { era: 3, tech_req: 4, inputs: &[gf(8, 18.0), gf(9, 5.0), gf(39, 2.5), gf(50, 2.0)], outputs: &[], workforce: &[wf(3, 260.0), wf(4, 40.0), wf(8, 280.0)], effect_value: 44.0 },
        ],
    },
    // 24: University & Academy
    BuildingDef {
        id: 24, key: "university", pillar: BuildingPillar::Civic, build_group: BuildGroup::Infrastructure, complexity_tier: 3,
        construction_cost: 185.0, base_upkeep: 12.0, requires_coastal: false, requires_river: false,
        resource_cap_idx: 255, effect_kind: EffectKind::InnovationLiteracy,
        pms: [
            PmDef { era: 1, tech_req: 0, inputs: &[gf(8, 6.0)], outputs: &[], workforce: &[wf(4, 120.0), wf(5, 120.0), wf(8, 100.0)], effect_value: 8.0 },
            PmDef { era: 2, tech_req: 2, inputs: &[gf(8, 12.0), gf(6, 3.0)], outputs: &[], workforce: &[wf(4, 260.0), wf(5, 40.0), wf(8, 120.0)], effect_value: 16.0 },
            PmDef { era: 3, tech_req: 4, inputs: &[gf(8, 18.0), gf(9, 6.0), gf(6, 4.0), gf(39, 2.5), gf(50, 2.0)], outputs: &[], workforce: &[wf(4, 340.0), wf(8, 140.0)], effect_value: 32.0 },
        ],
    },
    // 25: Barracks & Garrison
    BuildingDef {
        id: 25, key: "barracks", pillar: BuildingPillar::Civic, build_group: BuildGroup::Infrastructure, complexity_tier: 2,
        construction_cost: 115.0, base_upkeep: 12.0, requires_coastal: false, requires_river: false,
        resource_cap_idx: 255, effect_kind: EffectKind::MilitarySupply,
        pms: [
            PmDef { era: 1, tech_req: 0, inputs: &[gf(0, 6.0), gf(13, 6.0), gf(10, 3.0), gf(34, 3.0)], outputs: &[], workforce: &[wf(6, 800.0)], effect_value: 10.0 },
            PmDef { era: 2, tech_req: 2, inputs: &[gf(0, 8.0), gf(13, 14.0), gf(10, 4.0), gf(34, 5.5)], outputs: &[], workforce: &[wf(6, 800.0)], effect_value: 20.0 },
            PmDef { era: 3, tech_req: 5, inputs: &[gf(0, 10.0), gf(13, 24.0), gf(5, 4.0), gf(38, 3.0), gf(34, 8.0), gf(51, 2.0), gf(43, 2.5)], outputs: &[], workforce: &[wf(6, 800.0)], effect_value: 40.0 },
        ],
    },
    // 26: Printing Press & Infirmary
    BuildingDef {
        id: 26, key: "press_hospital", pillar: BuildingPillar::Civic, build_group: BuildGroup::Infrastructure, complexity_tier: 2,
        construction_cost: 120.0, base_upkeep: 9.0, requires_coastal: false, requires_river: false,
        resource_cap_idx: 255, effect_kind: EffectKind::PublicHealthPress,
        pms: [
            PmDef { era: 1, tech_req: 0, inputs: &[gf(8, 6.0)], outputs: &[], workforce: &[wf(4, 80.0), wf(5, 60.0), wf(8, 160.0)], effect_value: 8.0 },
            PmDef { era: 2, tech_req: 2, inputs: &[gf(8, 12.0), gf(10, 4.0)], outputs: &[], workforce: &[wf(4, 150.0), wf(8, 210.0)], effect_value: 16.0 },
            PmDef { era: 3, tech_req: 4, inputs: &[gf(8, 18.0), gf(9, 5.0), gf(36, 3.0), gf(49, 2.5), gf(50, 2.0), gf(42, 2.5)], outputs: &[], workforce: &[wf(4, 220.0), wf(8, 240.0)], effect_value: 32.0 },
        ],
    },
];

// ---- PROFESSIONS (12 fixed slots) ----

#[derive(Clone, Copy, Debug)]
pub struct ProfessionDef {
    pub id: u8,
    pub stratum: u8, // 0=lower, 1=middle, 2=upper
    pub base_wage: f32,
    pub literacy_drift: f32,
    pub primary_ig: u8,
    pub secondary_ig: u8,
    pub secondary_share: f32,
}

pub const PROFESSIONS: [ProfessionDef; PROFESSION_COUNT] = [
    ProfessionDef { id: 0,  stratum: 2, base_wage: 4.50, literacy_drift: 0.72, primary_ig: 0, secondary_ig: 6, secondary_share: 0.15 }, // Aristocrats
    ProfessionDef { id: 1,  stratum: 2, base_wage: 5.50, literacy_drift: 0.85, primary_ig: 1, secondary_ig: 4, secondary_share: 0.10 }, // Capitalists
    ProfessionDef { id: 2,  stratum: 1, base_wage: 2.80, literacy_drift: 0.70, primary_ig: 4, secondary_ig: 1, secondary_share: 0.30 }, // Merchants
    ProfessionDef { id: 3,  stratum: 1, base_wage: 2.40, literacy_drift: 0.82, primary_ig: 3, secondary_ig: 0, secondary_share: 0.20 }, // Bureaucrats
    ProfessionDef { id: 4,  stratum: 1, base_wage: 3.10, literacy_drift: 0.96, primary_ig: 3, secondary_ig: 1, secondary_share: 0.25 }, // Academics & Engineers
    ProfessionDef { id: 5,  stratum: 1, base_wage: 2.10, literacy_drift: 0.76, primary_ig: 7, secondary_ig: 0, secondary_share: 0.15 }, // Clergy
    ProfessionDef { id: 6,  stratum: 1, base_wage: 1.90, literacy_drift: 0.45, primary_ig: 6, secondary_ig: 0, secondary_share: 0.10 }, // Officers & Soldiers
    ProfessionDef { id: 7,  stratum: 1, base_wage: 1.80, literacy_drift: 0.48, primary_ig: 4, secondary_ig: 2, secondary_share: 0.20 }, // Artisans
    ProfessionDef { id: 8,  stratum: 1, base_wage: 1.60, literacy_drift: 0.78, primary_ig: 4, secondary_ig: 3, secondary_share: 0.35 }, // Clerks
    ProfessionDef { id: 9,  stratum: 0, base_wage: 1.40, literacy_drift: 0.56, primary_ig: 2, secondary_ig: 4, secondary_share: 0.15 }, // Machinists
    ProfessionDef { id: 10, stratum: 0, base_wage: 0.90, literacy_drift: 0.20, primary_ig: 5, secondary_ig: 7, secondary_share: 0.20 }, // Farmers & Peasants
    ProfessionDef { id: 11, stratum: 0, base_wage: 0.75, literacy_drift: 0.16, primary_ig: 2, secondary_ig: 5, secondary_share: 0.30 }, // Laborers
];

// ---- IDEOLOGIES (12) ----

#[derive(Clone, Copy, Debug)]
pub struct IdeologyDef {
    pub id: u8,
    pub preferred: [i8; LAW_CATEGORY_COUNT],
    pub opposed: [i8; LAW_CATEGORY_COUNT],
}

pub const IDEOLOGIES: [IdeologyDef; IDEOLOGY_COUNT] = [
    // Categories: [0 Gov, 1 Vote, 2 Econ, 3 Trade, 4 Tax, 5 Bur, 6 Labor, 7 Land, 8 Church, 9 Army, 10 Press, 11 Serf, 12 Edu, 13 Col, 14 Relief, 15 Bank]
    IdeologyDef { id: 0,  preferred: [1, 1, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1, 0, 0], opposed: [4, 4, 4, 3, 4, 3, 4, 3, 3, 3, 3, 3, 3, 0, 3, 3] }, // Aristocratic
    IdeologyDef { id: 1,  preferred: [3, 2, 1, 2, 2, 2, 1, 1, 2, 1, 2, 2, 2, 2, 1, 2], opposed: [0, 0, 4, 0, 4, 0, 4, 3, 0, 3, 0, 0, 0, 0, 3, 0] }, // Mercantile
    IdeologyDef { id: 2,  preferred: [2, 2, 3, 3, 2, 3, 0, 1, 2, 1, 2, 3, 2, 2, 1, 3], opposed: [1, 0, 0, 0, 4, 0, 4, 0, 0, 0, 0, 0, 0, 0, 3, 0] }, // Industrialist
    IdeologyDef { id: 3,  preferred: [4, 4, 4, 1, 4, 3, 4, 3, 3, 2, 3, 3, 3, 0, 3, 3], opposed: [0, 0, 3, -1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 3, 0, 0] }, // Laborist
    IdeologyDef { id: 4,  preferred: [2, 3, 3, 3, 3, 3, 2, 2, 3, 2, 3, 3, 3, 1, 2, 2], opposed: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 3, 0, 0] }, // Liberal
    IdeologyDef { id: 5,  preferred: [4, 4, 2, 2, 3, 3, 3, 3, 3, 2, 3, 3, 3, 1, 2, 3], opposed: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 3, 0, 0] }, // Republican
    IdeologyDef { id: 6,  preferred: [0, 0, 0, 1, 1, 0, 1, 0, 0, 0, 0, 0, 1, 1, 1, 0], opposed: [4, 4, 3, 3, 4, 3, 4, 3, 3, 3, 3, 3, 3, 0, 3, 3] }, // Traditionalist
    IdeologyDef { id: 7,  preferred: [0, 0, 1, 1, 2, 3, 1, 0, 1, 3, 1, 1, 2, 3, 2, 1], opposed: [4, 4, 3, 3, -1, 0, 4, 3, 3, 0, 3, 0, 0, 0, 0, 0] }, // Militarist
    IdeologyDef { id: 8,  preferred: [2, 3, 0, 1, 3, 2, 2, 3, 1, 2, 2, 2, 2, 0, 2, 1], opposed: [0, 1, 3, 3, 0, 1, 0, 0, 3, 3, 0, 0, 0, 3, 0, 2] }, // Agrarian
    IdeologyDef { id: 9,  preferred: [0, 0, 4, 1, 3, 3, 3, 2, 2, 3, 1, 2, 3, 2, 3, 3], opposed: [3, 2, 3, 3, 0, 1, 0, 0, 0, 0, 3, 0, 0, 0, 0, 0] }, // Statist
    IdeologyDef { id: 10, preferred: [2, 3, 2, 2, 4, 3, 4, 3, 2, 2, 3, 3, 3, 1, 3, 3], opposed: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 3, 0, 0] }, // Reformist
    IdeologyDef { id: 11, preferred: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], opposed: [4, 4, 3, 3, 4, 3, 4, 3, 3, 3, 3, 3, 3, 3, 3, 3] }, // Reactionary (backs Traditionalism & Guilds)
];

/// Default primary ideology ID for each of the 8 Interest Groups.
pub const IG_DEFAULT_IDEOLOGY: [u8; IG_COUNT] = [0, 2, 3, 4, 1, 8, 7, 6];

// ---- LEADER PERSONAL IDEOLOGIES (0..11, locked to UI `PERSONAL_IDEOLOGIES`) ----
// 0=Technocrat, 1=Reformer, 2=Absolutist, 3=Radical, 4=Market Liberal, 5=Protectionist,
// 6=Traditionalist, 7=Jingoist, 8=Pacifist, 9=Socialist, 10=Theocrat, 11=Agrarian Populist.

pub const PERSONAL_IDEOLOGY_COUNT: usize = 12;

/// Returns how strongly a leader's Personal Ideology (`0..11`) approves (`-1.0..+1.0`) of
/// `law_val` in `category` (`0..15`). Returns `0.0` when neutral on this category.
#[inline]
pub fn personal_ideology_law_stance(pidg: usize, category: usize, law_val: u8) -> f32 {
    match pidg {
        // 0: Technocrat — backs Technocratic Directorate, Meritocracy/Cameralism, Public Schools;
        //    strongly OPPOSES Universal Suffrage / Democracy & Autocracy!
        0 => match category {
            0 => match law_val { 7 => 1.0, 2 | 3 => 0.85, 0 | 5 => -0.9, 4 => -0.4, _ => 0.0 },
            1 => match law_val { 3 | 4 => -1.0, 2 | 6 => 0.65, 5 => 0.4, 0 => -0.5, _ => 0.15 },
            2 => match law_val { 2 | 5 => 0.85, 3 => 0.35, 0 => -0.7, _ => 0.0 },
            5 => match law_val { 3 | 5 => 1.0, 0 | 4 => -1.0, _ => 0.0 },
            12 => match law_val { 3 => 1.0, 2 => 0.6, 0 => -0.9, _ => 0.0 },
            15 => match law_val { 2 | 4 => 0.8, 0 => -0.6, _ => 0.0 },
            _ => 0.0,
        },
        // 1: Reformer — backs Voting, Free Press, Labor Rights; opposes Serfdom & Censorship
        1 => match category {
            0 => match law_val { 2 | 4 => 0.7, 0 => -0.8, _ => 0.0 },
            1 => match law_val { 3 | 4 => 0.95, 0 => -0.9, _ => 0.1 },
            6 => match law_val { 3 | 4 => 0.9, 0 => -0.95, _ => 0.0 },
            10 => match law_val { 3 => 1.0, 2 => 0.5, 0 => -1.0, _ => 0.0 },
            11 => match law_val { 3 => 1.0, 2 => 0.5, 0 => -1.0, _ => 0.0 },
            _ => 0.0,
        },
        // 2: Absolutist — backs Monarchy/Autocracy & Censorship; opposes Parliament/Voting
        2 => match category {
            0 => match law_val { 0 => 1.0, 1 => 0.4, 2 | 3 | 4 => -0.95, _ => 0.0 },
            1 => match law_val { 0 => 1.0, 3 | 4 => -1.0, 2 => -0.5, _ => 0.0 },
            10 => match law_val { 0 => 0.95, 3 => -0.95, _ => 0.0 },
            _ => 0.0,
        },
        // 3: Radical — backs Republic, Universal Suffrage, Free Speech; opposes Monarchy & State Church
        3 => match category {
            0 => match law_val { 4 => 1.0, 0 | 1 => -1.0, _ => 0.0 },
            1 => match law_val { 4 => 1.0, 3 => 0.65, 0 | 1 => -1.0, _ => 0.0 },
            8 => match law_val { 3 => 1.0, 0 => -1.0, _ => 0.0 },
            10 => match law_val { 3 => 1.0, 0 => -1.0, _ => 0.0 },
            11 => match law_val { 3 => 0.9, 0 => -1.0, _ => 0.0 },
            _ => 0.0,
        },
        // 4: Market Liberal — backs Free Trade, Laissez-Faire, Physiocratic Land Tax, Giro Banks
        4 => match category {
            2 => match law_val { 3 => 1.0, 6 => 0.4, 1 | 5 => -0.7, 4 => -1.0, 0 => -0.6, _ => 0.0 },
            3 => match law_val { 3 => 1.0, 2 => 0.4, 0 | 1 => -0.95, _ => 0.0 },
            4 => match law_val { 6 => 0.85, 5 => -0.6, _ => 0.0 },
            11 => match law_val { 3 => 0.85, 0 => -0.9, _ => 0.0 },
            15 => match law_val { 2 | 3 | 4 => 0.65, 5 => -0.55, 0 => -0.5, _ => 0.0 },
            _ => 0.0,
        },
        // 5: Protectionist — backs Tariffs/Mercantilism/Colbertism & Interventionism; opposes Free Trade
        5 => match category {
            2 => match law_val { 1 | 2 | 5 => 0.9, 3 => -0.65, _ => 0.0 },
            3 => match law_val { 1 => 1.0, 0 => 0.6, 3 => -1.0, _ => 0.0 },
            15 => match law_val { 2 | 4 => 0.65, _ => 0.0 },
            _ => 0.0,
        },
        // 6: Traditionalist — backs State Church, Hereditary/Venal Bureaucracy, Noble Sejm, Mir Communes
        6 => match category {
            0 => match law_val { 5 | 6 => 0.75, 7 | 8 => -0.95, _ => 0.0 },
            2 => match law_val { 0 | 6 => 0.85, 4 => -1.0, _ => 0.0 },
            4 => match law_val { 6 => -0.85, _ => 0.0 },
            5 => match law_val { 0 | 4 => 0.95, 3 | 5 => -0.85, _ => 0.0 },
            7 => match law_val { 0 | 4 => 0.85, 3 => -0.8, _ => 0.0 },
            8 => match law_val { 0 => 1.0, 3 => -1.0, _ => 0.0 },
            11 => match law_val { 0 => 0.7, 3 => -0.6, _ => 0.0 },
            _ => 0.0,
        },
        // 7: Jingoist — backs Professional/Mass Army & Colonialism; opposes Small Militia/Pacifism
        7 => match category {
            9 => match law_val { 2 | 3 => 1.0, 0 => -1.0, _ => 0.0 },
            13 => match law_val { 2 | 3 => 1.0, 0 => -0.95, _ => 0.0 },
            0 => match law_val { 0 => 0.5, _ => 0.0 },
            _ => 0.0,
        },
        // 8: Pacifist — backs Small Militia & Free Trade; opposes Conscription & Colonial Expansion
        8 => match category {
            9 => match law_val { 0 => 1.0, 3 => -1.0, 2 => -0.6, _ => 0.0 },
            13 => match law_val { 0 => 1.0, 3 => -1.0, 2 => -0.7, _ => 0.0 },
            3 => match law_val { 3 => 0.8, 0 => -0.6, _ => 0.0 },
            _ => 0.0,
        },
        // 9: Socialist — backs Syndicalist Council Commune, Cooperative Economy, Welfare, Labor Laws
        9 => match category {
            0 => match law_val { 8 => 1.0, 4 => 0.8, 0 | 5 => -1.0, _ => 0.0 },
            1 => match law_val { 4 | 6 => 0.75, 0 => -1.0, _ => 0.0 },
            2 => match law_val { 4 => 1.0, 6 => 0.7, 3 => -1.0, 0 => -0.7, _ => 0.0 },
            4 => match law_val { 4 => 0.95, 0 | 5 => -0.95, _ => 0.0 },
            6 => match law_val { 4 => 1.0, 3 => 0.6, 0 | 1 => -1.0, _ => 0.0 },
            14 => match law_val { 3 => 1.0, 0 => -0.95, _ => 0.0 },
            _ => 0.0,
        },
        // 10: Theocrat — backs State Religion, Religious Schools, Censorship; opposes Separation
        10 => match category {
            8 => match law_val { 0 => 1.0, 1 => 0.3, 3 => -1.0, 2 => -0.6, _ => 0.0 },
            12 => match law_val { 1 => 1.0, 3 => -1.0, _ => 0.0 },
            10 => match law_val { 0 => 0.9, 3 => -0.9, _ => 0.0 },
            _ => 0.0,
        },
        // 11: Agrarian Populist — backs Homesteading, Peasant Relief, Low Taxes; opposes Serfdom & Monopolies
        11 => match category {
            2 => match law_val { 0 => 0.6, 3 => -0.85, _ => 0.0 },
            4 => match law_val { 1 => 0.7, 0 => -0.7, _ => 0.0 },
            7 => match law_val { 3 => 1.0, 2 => 0.6, 0 => -1.0, _ => 0.0 },
            11 => match law_val { 3 => 1.0, 0 => -1.0, _ => 0.0 },
            14 => match law_val { 2 | 3 => 0.85, 0 => -0.6, _ => 0.0 },
            _ => 0.0,
        },
        _ => 0.0,
    }
}

/// Returns `(supports_laws, opposes_laws)` plain-English law chips for a Personal Ideology (`0..11`).
pub fn personal_ideology_law_chips(pidg: usize) -> (&'static [&'static str], &'static [&'static str]) {
    match pidg {
        0 => (&["Technocracy", "Public Schools", "Industrial Research"], &["Universal Suffrage", "Autocracy"]),
        1 => (&["Broad Suffrage", "Free Press", "Labor Rights"], &["Serfdom", "Press Censorship"]),
        2 => (&["Autocracy", "Monarchy", "State Censorship"], &["Parliamentary Republic", "Universal Suffrage"]),
        3 => (&["Republic", "Universal Suffrage", "Free Speech"], &["Absolutism", "State Church"]),
        4 => (&["Free Trade", "Laissez-Faire", "Free Labor"], &["Mercantilism", "State-Directed Economy"]),
        5 => (&["Protective Tariffs", "Mercantilism", "Interventionism"], &["Free Trade"]),
        6 => (&["State Church", "Hereditary Bureaucracy", "Agrarianism"], &["Secular State", "State Socialism"]),
        7 => (&["Mass Army", "Colonial Expansion", "Professional Corps"], &["Small Militia", "Anti-Colonialism"]),
        8 => (&["Small Militia", "Free Trade", "Diplomacy"], &["Mass Conscription", "Colonial Expansion"]),
        9 => (&["Cooperative Economy", "Social Welfare", "Labor Laws"], &["Laissez-Faire", "Absolutism"]),
        10 => (&["State Religion", "Religious Schools", "Censorship"], &["Church Separation", "Secular Schools"]),
        _ => (&["Homesteading", "Peasant Relief", "Low Taxes"], &["Serfdom", "Industrial Monopolies"]),
    }
}

// ---- LAWS (7 categories) ----

#[derive(Clone, Copy, Debug)]
pub struct LawEffects {
    pub legitimacy_bonus: f32,
    pub authority_mod: f32,
    pub tax_efficiency: f32,
    pub tariff_rate: f32,
    pub investment_pool_rate: f32,
    pub state_construction_share: f32,
    pub literacy_mod: f32,
    pub welfare_cost: f32,
    pub mobility_mod: f32,
}

const fn law(
    legitimacy_bonus: f32,
    authority_mod: f32,
    tax_efficiency: f32,
    tariff_rate: f32,
    investment_pool_rate: f32,
    state_construction_share: f32,
    literacy_mod: f32,
    welfare_cost: f32,
    mobility_mod: f32,
) -> LawEffects {
    LawEffects {
        legitimacy_bonus,
        authority_mod,
        tax_efficiency,
        tariff_rate,
        investment_pool_rate,
        state_construction_share,
        literacy_mod,
        welfare_cost,
        mobility_mod,
    }
}

pub const LAW_GOVERNANCE: [LawEffects; 9] = [
    law(0.08,  30.0,  0.05,  0.00, 0.00, 0.15, -0.02, 0.00, -0.05), // 0 Absolutist Monarchy
    law(0.05,  10.0, -0.08,  0.00, 0.00, 0.00, -0.03, 0.00, -0.10), // 1 Estate Monarchy
    law(0.10,   0.0,  0.06,  0.00, 0.03, 0.00,  0.03, 0.00,  0.04), // 2 Constitutional Monarchy
    law(0.08,   5.0,  0.08, -0.04, 0.08, 0.00,  0.05, 0.00,  0.08), // 3 Merchant Oligarchy
    law(0.06, -15.0,  0.10,  0.00, 0.04, 0.00,  0.08, 0.02,  0.14), // 4 Parliamentary Republic
    law(0.06, -10.0, -0.06,  0.00, 0.00, 0.00, -0.01, 0.00, -0.08), // 5 Noble Sejm & Liberum Veto
    law(0.11,  15.0,  0.08, -0.04, 0.07, 0.05,  0.04, 0.00,  0.03), // 6 Serene Doge & Council of Ten
    law(0.07,  10.0,  0.14,  0.00, 0.05, 0.20,  0.11, 0.01,  0.08), // 7 Technocratic Directorate
    law(0.09, -15.0,  0.08,  0.00, 0.04, 0.35,  0.07, 0.04,  0.14), // 8 Syndicalist Council Commune
];

pub const LAW_VOTING: [LawEffects; 7] = [
    law(0.04,  25.0, 0.00, 0.00, 0.00, 0.00, 0.00, 0.00, -0.06), // 0 No Voting (allowsParties=false)
    law(0.05,  10.0, 0.02, 0.00, 0.02, 0.00, 0.01, 0.00,  0.00), // 1 Landed Franchise
    law(0.06,   0.0, 0.05, 0.00, 0.06, 0.00, 0.04, 0.00,  0.05), // 2 Wealth Suffrage
    law(0.08, -10.0, 0.06, 0.00, 0.02, 0.00, 0.06, 0.02,  0.08), // 3 Universal Male
    law(0.12, -15.0, 0.08, 0.00, 0.01, 0.00, 0.09, 0.03,  0.12), // 4 Universal Suffrage
    law(0.09,   8.0, 0.04, 0.00, 0.04, 0.00, 0.02, 0.00,  0.02), // 5 Venetian Sortition (allowsParties=false)
    law(0.07,   5.0, 0.06, 0.02, 0.05, 0.05, 0.03, 0.01,  0.03), // 6 Corporatist Guild Chambers (allowsParties=true)
];

pub const LAW_ECONOMIC: [LawEffects; 8] = [
    law(0.02,   5.0, -0.10,  0.05,  0.08, 0.15, -0.02, 0.00, -0.15), // 0 Traditionalism & Guilds
    law(0.03,  10.0,  0.02,  0.10,  0.18, 0.25,  0.00, 0.00,  0.00), // 1 Mercantilism
    law(0.04,   0.0,  0.06,  0.05,  0.25, 0.35,  0.02, 0.01,  0.06), // 2 Interventionism
    law(0.02, -10.0,  0.08, -0.05,  0.38, 0.05,  0.03, 0.00,  0.14), // 3 Laissez-Faire
    law(0.02,  20.0,  0.12,  0.08,  0.12, 0.75,  0.02, 0.04,  0.04), // 4 State-Directed
    law(0.04,  12.0,  0.08,  0.12,  0.16, 0.45,  0.02, 0.01,  0.02), // 5 Colbertist Royal Manufactories
    law(0.06,  -4.0,  0.03,  0.02,  0.22, 0.15,  0.04, 0.02,  0.06), // 6 Distributist Guild Commons
    law(0.01,  18.0, -0.22,  0.18, -0.25, 0.05, -0.10, 0.00, -0.35), // 7 Agrarian Ban on Industry (esoteric)
];

pub const LAW_TRADE: [LawEffects; 4] = [
    law(0.02,  10.0, 0.00, 0.45, -0.05, 0.0, -0.04, 0.0, -0.08),
    law(0.02,   5.0, 0.00, 0.22,  0.00, 0.0,  0.00, 0.0,  0.00),
    law(0.03,   0.0, 0.00, 0.10,  0.02, 0.0,  0.01, 0.0,  0.02),
    law(0.02,  -5.0, 0.02, 0.00,  0.06, 0.0,  0.03, 0.0,  0.06),
];

pub const LAW_TAXATION: [LawEffects; 7] = [
    law( 0.00,   5.0, -0.05,  0.00,  0.05, 0.0, -0.01, 0.00, -0.02), // 0 Consumption & Poll
    law( 0.01,   0.0,  0.00,  0.00,  0.02, 0.0,  0.00, 0.00, -0.03), // 1 Land & Tribute
    law( 0.02,   0.0,  0.06,  0.00,  0.02, 0.0,  0.01, 0.00,  0.02), // 2 Per-Capita
    law( 0.04,  -5.0,  0.14,  0.00,  0.00, 0.0,  0.02, 0.00,  0.04), // 3 Proportional
    law( 0.06, -10.0,  0.22,  0.00, -0.06, 0.0,  0.04, 0.02,  0.08), // 4 Progressive
    law(-0.04,   6.0,  0.16,  0.00,  0.07, 0.0, -0.02, 0.00, -0.04), // 5 Tax Farming (Ferme Generale)
    law( 0.03,  -4.0,  0.08, -0.04,  0.11, 0.0,  0.04, 0.00,  0.10), // 6 Physiocratic Single Land Tax
];

pub const LAW_BUREAUCRACY: [LawEffects; 6] = [
    law(0.02,  5.0, -0.14, 0.00, 0.00, 0.00, -0.03, 0.00, -0.10), // 0 Hereditary
    law(0.00,  0.0, -0.06, 0.00, 0.04, 0.00, -0.01, 0.00, -0.02), // 1 Patronage
    law(0.05, -8.0,  0.04, 0.00, 0.03, 0.00,  0.04, 0.01,  0.06), // 2 Appointed
    law(0.06,  5.0,  0.16, 0.00, 0.02, 0.00,  0.06, 0.01,  0.10), // 3 Meritocratic
    law(0.02,  4.0, -0.05, 0.00, 0.05, 0.00,  0.00, 0.00, -0.05), // 4 Venality of Offices (Paulette)
    law(0.05,  8.0,  0.18, 0.02, 0.03, 0.08,  0.05, 0.01,  0.06), // 5 Cameralist Collegiate Boards
];

pub const LAW_LABOR: [LawEffects; 5] = [
    law(-0.02,  4.0,  0.00, 0.0,  0.05, 0.0, -0.02, 0.00,  0.02), // 0 Unregulated Labor (cheap wages; real serfdom lives in cat 11)
    law( 0.00,  0.0,  0.00, 0.0,  0.03, 0.0,  0.00, 0.01,  0.02), // 1 Poor Laws
    law( 0.03,  0.0,  0.01, 0.0,  0.00, 0.0,  0.03, 0.03,  0.04), // 2 Factory Regulations
    law( 0.05, -5.0,  0.02, 0.0, -0.02, 0.0,  0.05, 0.05,  0.06), // 3 Social Insurance
    law( 0.08, -10.0, 0.04, 0.0, -0.05, 0.0,  0.08, 0.09,  0.10), // 4 Comprehensive Welfare
];

// ---- NEW v9.0 LAW CATEGORIES (7..15) ----

pub const LAW_LAND: [LawEffects; 5] = [
    law( 0.02,  5.0, -0.02, 0.0,  0.00, 0.0, -0.01, 0.00, -0.06), // 0 Hereditary Estates
    law( 0.01,  0.0,  0.02, 0.0,  0.03, 0.0,  0.00, 0.00,  0.02), // 1 Commercialized Agriculture
    law( 0.02,  0.0,  0.02, 0.0,  0.01, 0.0,  0.01, 0.00,  0.04), // 2 Tenant Protections
    law( 0.04, -5.0,  0.03, 0.0,  0.02, 0.0,  0.02, 0.00,  0.08), // 3 Homesteading
    law( 0.03,  4.0,  0.00, 0.0, -0.01, 0.0, -0.01, 0.01, -0.18), // 4 Mir / Obshchina Peasant Communes
];

pub const LAW_CHURCH: [LawEffects; 4] = [
    law( 0.03, 10.0,  0.00, 0.0,  0.00, 0.0, -0.03, 0.00, -0.04),
    law( 0.02,  5.0,  0.00, 0.0,  0.00, 0.0, -0.01, 0.00,  0.00),
    law( 0.02,  0.0,  0.01, 0.0,  0.01, 0.0,  0.02, 0.00,  0.04),
    law( 0.01, -5.0,  0.02, 0.0,  0.02, 0.0,  0.04, 0.00,  0.06),
];

pub const LAW_ARMY: [LawEffects; 4] = [
    law( 0.01,  5.0, -0.01, 0.0,  0.00, 0.0,  0.00, 0.00, -0.02),
    law( 0.02,  0.0,  0.00, 0.0,  0.00, 0.0,  0.01, 0.01,  0.00),
    law( 0.02, -5.0,  0.01, 0.0,  0.01, 0.0,  0.01, 0.00,  0.02),
    law(-0.01,  5.0,  0.00, 0.0, -0.01, 0.0,  0.00, 0.02, -0.02),
];

pub const LAW_SPEECH: [LawEffects; 4] = [
    law( 0.01, 10.0,  0.00, 0.0,  0.00, 0.0, -0.03, 0.00, -0.03),
    law( 0.01,  4.0,  0.00, 0.0,  0.00, 0.0,  0.00, 0.00,  0.00),
    law( 0.02, -3.0,  0.01, 0.0,  0.01, 0.0,  0.02, 0.00,  0.03),
    law( 0.03, -6.0,  0.02, 0.0,  0.02, 0.0,  0.04, 0.00,  0.05),
];

pub const LAW_SERFDOM: [LawEffects; 4] = [
    law(-0.02,  8.0, -0.04, 0.0,  0.00, 0.0, -0.05, 0.00, -0.25),
    law( 0.00,  2.0, -0.01, 0.0,  0.01, 0.0, -0.02, 0.00, -0.08),
    law( 0.02,  0.0,  0.02, 0.0,  0.02, 0.0,  0.02, 0.00,  0.06),
    law( 0.04, -4.0,  0.04, 0.0,  0.03, 0.0,  0.04, 0.00,  0.10),
];

pub const LAW_EDUCATION: [LawEffects; 4] = [
    law( 0.00,  0.0,  0.00, 0.0,  0.00, 0.0, -0.03, 0.00,  0.00),
    law( 0.01,  2.0,  0.00, 0.0,  0.00, 0.0,  0.01, 0.01,  0.00),
    law( 0.01,  0.0,  0.01, 0.0,  0.01, 0.0,  0.04, 0.01,  0.03),
    law( 0.03, -2.0,  0.02, 0.0,  0.01, 0.0,  0.08, 0.03,  0.06),
];

pub const LAW_COLONIAL: [LawEffects; 4] = [
    law( 0.01,  0.0,  0.00, 0.00, 0.00, 0.0,  0.00, 0.00,  0.00),
    law( 0.01,  2.0,  0.01, 0.02, 0.02, 0.0,  0.00, 0.00,  0.01),
    law( 0.01,  0.0,  0.01, 0.00, 0.02, 0.0,  0.01, 0.01,  0.03),
    law( 0.00,  4.0,  0.00, 0.02, 0.01, 0.0,  0.00, 0.02,  0.02),
];

pub const LAW_RELIEF: [LawEffects; 4] = [
    law( 0.00,  0.0,  0.00, 0.0,  0.01, 0.0,  0.00, 0.00,  0.00),
    law( 0.01,  0.0,  0.00, 0.0,  0.00, 0.0,  0.00, 0.01,  0.01),
    law( 0.02,  0.0,  0.01, 0.0,  0.00, 0.0,  0.01, 0.02,  0.03),
    law( 0.04, -2.0,  0.01, 0.0, -0.01, 0.0,  0.02, 0.04,  0.05),
];

pub const LAW_BANKING: [LawEffects; 6] = [
    law( 0.00,  2.0, -0.01,  0.00,  0.00, 0.00,  0.00, 0.00, -0.02), // 0 Bullion Hard Money
    law( 0.01,  0.0,  0.02,  0.00,  0.03, 0.00,  0.00, 0.00,  0.02), // 1 Chartered National Bank
    law( 0.01, -2.0,  0.03,  0.00,  0.06, 0.00,  0.01, 0.00,  0.04), // 2 Joint-Stock Free Banking
    law( 0.02,  0.0,  0.04,  0.00,  0.05, 0.00,  0.01, 0.00,  0.05), // 3 Central Reserve Credit
    law( 0.03,  2.0,  0.04, -0.03,  0.05, 0.00,  0.01, 0.01,  0.04), // 4 Public Giro Bank & Monti di Pieta
    law(-0.02, -4.0,  0.02,  0.00,  0.08, 0.10,  0.01, 0.00,  0.04), // 5 Land-Backed Assignats
];

pub const LAW_OPTION_COUNTS: [usize; LAW_CATEGORY_COUNT] = [
    9, 7, 8, 4, 7, 6, 5,
    5, 4, 4, 4, 4, 4, 4, 4, 6,
];

pub fn get_law_effects(category: usize, option: u8) -> LawEffects {
    match category {
        0 => LAW_GOVERNANCE[(option as usize).min(LAW_GOVERNANCE.len() - 1)],
        1 => LAW_VOTING[(option as usize).min(LAW_VOTING.len() - 1)],
        2 => LAW_ECONOMIC[(option as usize).min(LAW_ECONOMIC.len() - 1)],
        3 => LAW_TRADE[(option as usize).min(LAW_TRADE.len() - 1)],
        4 => LAW_TAXATION[(option as usize).min(LAW_TAXATION.len() - 1)],
        5 => LAW_BUREAUCRACY[(option as usize).min(LAW_BUREAUCRACY.len() - 1)],
        6 => LAW_LABOR[(option as usize).min(LAW_LABOR.len() - 1)],
        7 => LAW_LAND[(option as usize).min(LAW_LAND.len() - 1)],
        8 => LAW_CHURCH[(option as usize).min(LAW_CHURCH.len() - 1)],
        9 => LAW_ARMY[(option as usize).min(LAW_ARMY.len() - 1)],
        10 => LAW_SPEECH[(option as usize).min(LAW_SPEECH.len() - 1)],
        11 => LAW_SERFDOM[(option as usize).min(LAW_SERFDOM.len() - 1)],
        12 => LAW_EDUCATION[(option as usize).min(LAW_EDUCATION.len() - 1)],
        13 => LAW_COLONIAL[(option as usize).min(LAW_COLONIAL.len() - 1)],
        14 => LAW_RELIEF[(option as usize).min(LAW_RELIEF.len() - 1)],
        15 => LAW_BANKING[(option as usize).min(LAW_BANKING.len() - 1)],
        _ => LAW_GOVERNANCE[0],
    }
}

/// Derives sensible universal defaults for the 9 new law categories (7..15) from legacy laws (0..6) & tech level.
pub fn default_extended_laws(legacy: &[u8; LEGACY_LAW_CATEGORY_COUNT], tech: u8) -> [u8; 9] {
    let gov = legacy[0];
    let econ = legacy[2];
    let labor = legacy[6];
    let land = if gov >= 2 || econ >= 2 { 1 } else { 0 };
    let church = if gov >= 3 { 2 } else if tech >= 2 { 1 } else { 0 };
    let army = if tech >= 2 { 1 } else { 0 };
    let speech = if gov >= 3 { 2 } else if gov == 2 { 1 } else { 0 };
    let serfdom = if gov == 0 && econ == 0 && labor == 0 {
        0 // Bonded Serfdom (Russia, traditional Eastern realms)
    } else if gov == 5 {
        0 // Bonded Serfdom (Poland-Lithuania Magnate Estates)
    } else if matches!(gov, 0 | 1) && labor <= 1 {
        1 // Indentured Tenancies / Seigneurial Dues (1667 France, Spain, Austria, Denmark)
    } else if gov >= 2 || labor >= 2 {
        2 // Free Peasantry (England, Dutch, Venice, Switzerland, Free Cities)
    } else {
        1
    };
    let edu = if tech >= 3 { 2 } else if tech >= 1 { 1 } else { 0 };
    let colonial = if econ >= 1 { 1 } else { 0 };
    let relief = if labor >= 2 { 2 } else if labor >= 1 { 1 } else { 0 };
    let banking = if gov == 6 {
        4 // Public Giro Bank & Monti di Pieta (historic Venetian/Italian merchant republics)
    } else if econ >= 2 && econ != 5 && econ != 7 || gov == 3 {
        2
    } else if econ >= 1 {
        1
    } else {
        0
    };
    [land, church, army, speech, serfdom, edu, colonial, relief, banking]
}

pub fn aggregate_law_effects(laws: &[u8; LAW_CATEGORY_COUNT]) -> LawEffects {
    let mut acc = law(0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
    for cat in 0..LAW_CATEGORY_COUNT {
        let e = get_law_effects(cat, laws[cat]);
        acc.legitimacy_bonus += e.legitimacy_bonus;
        acc.authority_mod += e.authority_mod;
        acc.tax_efficiency += e.tax_efficiency;
        acc.tariff_rate += e.tariff_rate;
        acc.investment_pool_rate += e.investment_pool_rate;
        acc.state_construction_share += e.state_construction_share;
        acc.literacy_mod += e.literacy_mod;
        acc.welfare_cost += e.welfare_cost;
        acc.mobility_mod += e.mobility_mod;
    }
    acc
}

/// Real systemic building-output multiplier derived from Economic System (`2`),
/// Land Reform (`7`), and Serfdom (`11`). Preserves sharp asymmetry between
/// agrarian/traditionalist/industry-banning realms and modern industrial economies.
#[inline]
pub fn law_building_output_mult(laws: &[u8; LAW_CATEGORY_COUNT], bld_id: usize) -> f32 {
    let econ = laws[2];
    let land = laws[7];
    let serf = laws[11];
    let is_agri = matches!(bld_id, BLD_GRAIN_FARM | BLD_TIMBER_CAMP | BLD_FIBER_ESTATE);
    let is_extract = matches!(bld_id, BLD_COAL_MINE | BLD_IRON_MINE | BLD_OIL_WELL);
    let is_heavy_ind = matches!(
        bld_id,
        BLD_TOOL_WORKS | BLD_STEEL_FOUNDRY | BLD_ARMS_FOUNDRY | BLD_POWER_PLANT
    );
    let is_light_ind = matches!(bld_id, BLD_SAWMILL | BLD_TEXTILE_MILL | BLD_FURNITURE | BLD_PAPER_MILL | BLD_PRECISION_GUILD);
    let is_luxury_craft = matches!(bld_id, BLD_TEXTILE_MILL | BLD_FURNITURE | BLD_PRECISION_GUILD);

    let mut mult = 1.0f32;
    if is_agri {
        mult *= match land {
            0 => 0.90, // Hereditary Estates
            1 => 1.14, // Commercialized Agriculture
            2 => 1.04, // Tenant Protections
            3 => 1.12, // Homesteading
            4 => 0.94, // Mir Communes
            _ => 1.00,
        };
        if econ == 7 {
            mult *= 1.08; // Agrarian Ban shifts labor back to fields
        } else if econ == 0 {
            mult *= 0.96;
        }
    } else if is_heavy_ind || is_light_ind || is_extract {
        mult *= match econ {
            0 => if is_heavy_ind { 0.68 } else if is_light_ind { 0.78 } else { 0.88 }, // Traditionalism & Guilds
            1 => if is_heavy_ind { 0.90 } else { 0.96 }, // Mercantilism
            2 => if is_heavy_ind { 1.06 } else { 1.03 }, // Interventionism
            3 => if is_heavy_ind { 1.14 } else if is_light_ind { 1.10 } else { 1.06 }, // Laissez-Faire
            4 => if is_heavy_ind { 1.10 } else { 1.02 }, // State-Directed
            5 => if is_luxury_craft { 1.16 } else { 0.98 }, // Colbertist Royal Manufactories
            6 => if is_heavy_ind { 0.90 } else { 1.04 }, // Distributist Guild Commons
            7 => if is_heavy_ind { 0.22 } else if is_light_ind { 0.35 } else { 0.50 }, // Agrarian Ban on Industry!
            _ => 1.00,
        };
        if is_heavy_ind || is_light_ind {
            mult *= match serf {
                0 => 0.78, // Bonded Serfdom blocks skilled factory labor
                1 => 0.92, // Indentured Tenancy
                2 => 1.00, // Free Peasantry
                3 => 1.06, // Full Civil Equality
                _ => 1.00,
            };
        }
    }
    mult.clamp(0.18, 1.35)
}

/// Real research/innovation multiplier from Governance (`0`), Economic System (`2`),
/// Church & State (`8`), and Law Enforcement / Secret Police institution (`inst[2]`).
#[inline]
pub fn law_research_speed_mult(laws: &[u8; LAW_CATEGORY_COUNT], policing_lvl: u8) -> f32 {
    let mut m = 1.0f32;
    if laws[0] == 7 {
        m *= 1.22; // Technocratic Directorate
    }
    m *= match laws[2] {
        0 => 0.82, // Traditionalism slows innovation
        7 => 0.48, // Agrarian Ban on Industry craters modern research
        3 => 1.06, // Laissez-Faire commercial R&D
        _ => 1.00,
    };
    m *= match laws[8] {
        0 => 0.86, // State Religion censors secular inquiry
        1 => 0.95, // Established Church
        2 => 1.06, // Freedom of Conscience
        3 => 1.15, // Total Separation
        _ => 1.00,
    };
    m *= match policing_lvl {
        4 => 0.88, // Secret Police (-12% matching UI warning)
        5 => 0.78, // Totalitarian Surveillance (-22% matching UI warning)
        _ => 1.00,
    };
    m.clamp(0.35, 1.65)
}

/// Credit-limit multiplier and APR delta from Banking & Credit (`laws[15]`).
#[inline]
pub fn law_banking_credit_and_apr(bank_law: u8) -> (f32, f32) {
    match bank_law {
        0 => (0.72,  0.008), // Bullion Hard Money: tight credit, higher real borrowing cost
        1 => (1.00, -0.004), // Chartered National Bank
        2 => (1.20, -0.009), // Joint-Stock Free Banking
        3 => (1.45, -0.016), // Central Reserve Credit
        4 => (1.18, -0.018), // Public Giro Bank & Monti di Pieta
        5 => (1.38,  0.025), // Land-Backed Assignats (inflationary fiat risk)
        _ => (1.00,  0.000),
    }
}

/// Explicit esoteric-law stance for base Interest Groups (`0..7`) so esoteric options
/// (including `Industry Ban`, `Syndicalist Commune`, `Noble Sejm`, `Tax Farming`, etc.)
/// generate coherent IG support, opposition, approval hits, and veto votes.
#[inline]
pub fn esoteric_ig_law_stance(ig_id: usize, category: usize, law_val: u8) -> Option<f32> {
    match (category, law_val) {
        // Cat 0: Governance
        (0, 5) => Some(match ig_id { 0 => 0.95, 7 => 0.40, 1 | 2 | 3 | 4 => -0.75, _ => -0.25 }), // Noble Sejm
        (0, 6) => Some(match ig_id { 4 => 0.70, 1 => 0.45, 2 => -0.65, 3 => -0.35, _ => 0.0 }),    // Serene Doge
        (0, 7) => Some(match ig_id { 3 => 0.95, 1 => 0.55, 0 | 7 => -0.75, 5 => -0.40, _ => 0.0 }), // Technocratic Directorate
        (0, 8) => Some(match ig_id { 2 => 1.00, 3 => 0.35, 0 | 1 | 7 => -0.95, 4 => -0.65, _ => -0.20 }), // Syndicalist Commune
        // Cat 1: Voting
        (1, 5) => Some(match ig_id { 0 => 0.55, 4 => 0.40, 2 => -0.75, 3 => -0.45, _ => 0.0 }),    // Venetian Sortition
        (1, 6) => Some(match ig_id { 4 => 0.80, 1 => 0.35, 2 => 0.45, 0 => -0.35, 3 => -0.35, _ => 0.0 }), // Corporatist Guild Chambers
        // Cat 2: Economic System
        (2, 5) => Some(match ig_id { 0 => 0.35, 4 => 0.45, 6 => 0.30, 1 => -0.25, 2 => -0.30, _ => 0.0 }), // Colbertist Manufactories
        (2, 6) => Some(match ig_id { 4 => 0.80, 5 => 0.55, 2 => 0.35, 1 => -0.75, 0 => -0.30, _ => 0.0 }), // Distributist Guild Commons
        (2, 7) => Some(match ig_id { 0 => 0.70, 7 => 0.65, 5 => 0.35, 1 => -1.00, 2 => -0.95, 3 => -0.90, 4 => -0.55, _ => -0.30 }), // Agrarian Ban on Industry!
        // Cat 4: Taxation
        (4, 5) => Some(match ig_id { 1 => 0.45, 4 => 0.65, 5 => -0.85, 2 => -0.65, 3 => -0.45, _ => 0.0 }), // Tax Farming
        (4, 6) => Some(match ig_id { 1 => 0.75, 4 => 0.55, 3 => 0.65, 0 => -0.95, 5 => -0.30, _ => 0.0 }),  // Physiocratic Single Land Tax
        // Cat 5: Bureaucracy
        (5, 4) => Some(match ig_id { 0 => 0.75, 4 => 0.45, 3 => -0.75, 2 => -0.40, _ => 0.0 }),    // Venality of Offices
        (5, 5) => Some(match ig_id { 3 => 0.85, 1 => 0.55, 6 => 0.45, 0 => -0.65, _ => 0.0 }),     // Cameralist Collegiate Boards
        // Cat 7: Land Reform
        (7, 4) => Some(match ig_id { 5 => 0.55, 7 => 0.40, 0 => -0.25, 1 => -0.65, _ => 0.0 }),    // Mir Communes
        // Cat 15: Banking & Credit
        (15, 4) => Some(match ig_id { 4 => 0.80, 1 => 0.55, 3 => 0.40, 0 => -0.30, _ => 0.0 }),    // Public Giro Bank
        (15, 5) => Some(match ig_id { 3 => 0.35, 5 => 0.25, 1 => -0.60, 4 => -0.55, 0 => -0.75, _ => -0.20 }), // Land-Backed Assignats
        _ => None,
    }
}

/// Minimum country tech era (`0..=6`) required to *enact* anachronistic late-era laws.
/// Existing starting laws are never revoked; this gates new enactments only.
#[inline]
pub fn law_required_tech_era(category: usize, option: u8) -> u8 {
    match (category, option) {
        (0, 7) | (0, 8) => 4, // Technocratic Directorate & Syndicalist Council Commune (20th c.)
        (1, 4) => 5,          // Universal Suffrage (women + men, c. 1906+)
        (1, 3) => 2,          // Universal Male Suffrage (Revolutionary / Industrial era)
        (2, 4) => 4,          // State-Directed / Planned Economy (modern central planning)
        (4, 4) => 3,          // Progressive Income Tax (late 19th c.)
        (6, 3) => 3,          // Social Insurance (Bismarckian era)
        (6, 4) => 4,          // Comprehensive Welfare State
        (14, 3) => 4,         // Universal Public Health System
        (15, 3) => 4,         // Central Reserve Credit
        (15, 5) => 2,         // Land-Backed Assignats (1789 Revolutionary fiat)
        _ => 0,
    }
}

pub const TECH_ERA_COSTS: [f32; TECH_ERA_COUNT] = [0.0, 900.0, 3400.0, 8200.0, 16200.0, 27500.0, 42000.0];

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn catalog_indices_match_positions() {
        for (i, g) in GOODS.iter().enumerate() {
            assert_eq!(g.id as usize, i);
            assert!(g.base_price > 0.0);
            assert!(g.transport_weight > 0.0);
        }
        for (i, b) in BUILDINGS.iter().enumerate() {
            assert_eq!(b.id as usize, i);
            assert!(b.construction_cost > 0.0);
            for pm in &b.pms {
                assert!(pm.era >= 1 && pm.era <= 3);
                for inp in pm.inputs {
                    assert!((inp.good_id as usize) < GOOD_COUNT);
                    assert!(inp.amount > 0.0);
                }
                for out in pm.outputs {
                    assert!((out.good_id as usize) < GOOD_COUNT);
                    assert!(out.amount > 0.0);
                }
                for w in pm.workforce {
                    assert!((w.profession_id as usize) < PROFESSION_COUNT);
                    assert!(w.workers > 0.0);
                }
            }
        }
        for (i, p) in PROFESSIONS.iter().enumerate() {
            assert_eq!(p.id as usize, i);
            assert!((p.primary_ig as usize) < IG_COUNT);
            assert!((p.secondary_ig as usize) < IG_COUNT);
        }
        for (i, idg) in IDEOLOGIES.iter().enumerate() {
            assert_eq!(idg.id as usize, i);
        }
        for (i, tech) in TECH_TREE.iter().enumerate() {
            assert_eq!(tech.id as usize, i);
            assert!(tech.cost > 0.0);
            assert!(tech.era <= 6);
            for &pr in &tech.prereqs {
                assert!(pr == -1 || (pr >= 0 && (pr as usize) < TECH_COUNT && (pr as usize) != i));
            }
        }
    }
}
