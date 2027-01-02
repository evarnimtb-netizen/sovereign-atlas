//! Weekly economy simulation: buildings, PMs, market clearing, pops, SoL, literacy, GDP.
//! 100% universal, zero per-tick allocations via reusable scratch buffers, bounded V3 prices.

use std::cell::RefCell;

use crate::catalog::{
    aggregate_law_effects, good_mask_for_tech, good_unlocked, law_building_output_mult,
    BASKET_COUNT, BASKET_MEMBERS,
    BASKET_STRATUM_SHARE, BLD_PRESS_HOSPITAL, BLD_ROAD_DEPOT, BLD_STEEL_FOUNDRY, BLD_TOOL_WORKS,
    BLD_UNIVERSITY, BLD_URBAN_MARKET, BLD_WAREHOUSE, BUILDINGS, BUILDING_COUNT, EXTRACTION_FAMILY,
    GOODS, GOOD_COFFEE, GOOD_COPPER, GOOD_COUNT, GOOD_DYES, GOOD_FISH, GOOD_FURS, GOOD_GRAIN,
    GOOD_IRON, GOOD_MEAT, GOOD_NAVAL_STORES, GOOD_RUBBER, GOOD_SALT, GOOD_SILK, GOOD_SILVER,
    GOOD_SPICES, GOOD_STONE, GOOD_SUGAR, GOOD_TEA, GOOD_TOBACCO, GOOD_WINE,
    GOOD_WOOD, GOOD_WOOL, LAW_CATEGORY_COUNT, LawEffects, PROFESSIONS, PROFESSION_COUNT,
};
use crate::logistics;
use crate::state::{AgreementKind, Notification, SimState};

/// Compile-time reciprocals `1.0 / GOODS[g].base_price` and `20.0 / GOODS[g].base_price`
/// to eliminate float divisions inside inner market & pop-consumption loops.
const GOOD_INV_BASE_PRICE: [f32; GOOD_COUNT] = {
    let mut arr = [0.0f32; GOOD_COUNT];
    let mut i = 0;
    while i < GOOD_COUNT {
        arr[i] = 1.0 / GOODS[i].base_price;
        i += 1;
    }
    arr
};

const GOOD_TWENTY_OVER_BASE: [f32; GOOD_COUNT] = {
    let mut arr = [0.0f32; GOOD_COUNT];
    let mut i = 0;
    while i < GOOD_COUNT {
        arr[i] = 20.0 / GOODS[i].base_price;
        i += 1;
    }
    arr
};

const GOOD_MIN_PRICE: [f32; GOOD_COUNT] = {
    let mut arr = [0.0f32; GOOD_COUNT];
    let mut i = 0;
    while i < GOOD_COUNT {
        arr[i] = 0.25 * GOODS[i].base_price;
        i += 1;
    }
    arr
};

const GOOD_MAX_PRICE: [f32; GOOD_COUNT] = {
    let mut arr = [0.0f32; GOOD_COUNT];
    let mut i = 0;
    while i < GOOD_COUNT {
        arr[i] = 1.75 * GOODS[i].base_price;
        i += 1;
    }
    arr
};

#[derive(Clone, Copy)]
struct ActiveBld {
    bld_id: u8,
    pm_idx: u8,
    eff_level: f32,
    occ: f32,
    throughput_p6: f32,
    fam_inv_wsum: f32,
}

/// Converts weekly trade-currency units (goods prices × flow) into Victoria 3-aligned sovereign treasury scale (`20x` unified scale).
/// Shared across economy, trade, and budget so all fiscal numbers stay coherent.
pub(crate) const FISCAL_SCALE: f32 = 0.50;
/// Sovereign currency (`£`) spent per construction work point so build durations stay unchanged.
pub(crate) const CASH_PER_CONST_PT: f32 = 20.0;

/// Converts weekly state_gdp / total_pop into annualized display £/cap
/// (52 weeks/yr × 10 to align 1k-worker building output with headcount pop scale).
pub const GDP_PER_CAP_ANNUAL_SCALE: f32 = 520.0;

/// Returns annualized display GDP per capita for a single state (strictly finite, >= 0.0).
#[inline]
pub fn state_gdp_per_capita(state: &SimState, state_id: usize) -> f32 {
    if state_id >= state.n_states {
        return 0.0;
    }
    let gdp = state.state_gdp[state_id];
    let pop = state.state_pop_total[state_id].max(1.0);
    let val = (gdp / pop) * GDP_PER_CAP_ANNUAL_SCALE;
    if val.is_finite() {
        val.max(0.0)
    } else {
        0.0
    }
}

/// Compile-time per-PM base wage bill per effective building level (`sum(wf.workers * base_wage * 0.1)`).
const PM_WAGE_BILL_PER_LVL: [[f32; 3]; BUILDING_COUNT] = {
    let mut out = [[0.0f32; 3]; BUILDING_COUNT];
    let mut b = 0;
    while b < BUILDING_COUNT {
        let mut pmi = 0;
        while pmi < 3 {
            let wf = BUILDINGS[b].pms[pmi].workforce;
            let mut sum = 0.0f32;
            let mut i = 0;
            while i < wf.len() {
                let p = wf[i].profession_id as usize;
                sum += wf[i].workers * (PROFESSIONS[p].base_wage * 0.1);
                i += 1;
            }
            out[b][pmi] = sum;
            pmi += 1;
        }
        b += 1;
    }
    out
};

/// Compile-time per-building service value-added factor (`0.0` for goods-producing buildings `< 15`).
const SERVICE_VA_PER_EFF: [f32; BUILDING_COUNT] = {
    let mut out = [0.0f32; BUILDING_COUNT];
    let mut b = 15;
    while b < BUILDING_COUNT {
        out[b] = match b {
            16 | 18 => 24.0,
            17 | 15 => 14.0,
            21 | 22 => 36.0,
            19 | 20 => 22.0,
            24 => 18.0,
            23 | 26 => 14.0,
            _ => 6.0,
        };
        b += 1;
    }
    out
};

/// Unique good IDs referenced across `BASKET_MEMBERS` (for flat zero-branch CPI dot-product).
const CPI_GOOD_COUNT: usize = 42;
const CPI_GOODS: [usize; CPI_GOOD_COUNT] = [
    0, 1, 2, 5, 6, 8, 9, 10, 11, 12, 14, 15, 16, 17, 18, 19, 20, 21, 22, 24, 27, 29, 30, 31, 32,
    38, 39, 41, 42, 52, 53, 54, 55, 56, 58, 59, 60, 62, 63, 64, 65, 66,
];

const CPI_MASK: u128 = {
    let mut m = 0u128;
    let mut i = 0;
    while i < CPI_GOODS.len() {
        m |= 1u128 << CPI_GOODS[i];
        i += 1;
    }
    m
};

const CPI_SLOT: [i8; GOOD_COUNT] = {
    let mut s = [-1i8; GOOD_COUNT];
    let mut i = 0;
    while i < CPI_GOODS.len() {
        s[CPI_GOODS[i]] = i as i8;
        i += 1;
    }
    s
};

/// All unique good IDs referenced in `BASKET_MEMBERS` (for fast sparse `inv_price_ratio` refresh).
const BASKET_GOOD_MASK: u128 = {
    let mut m = 0u128;
    let mut bk = 0;
    while bk < BASKET_COUNT {
        let mem = BASKET_MEMBERS[bk];
        let mut i = 0;
        while i < mem.len() {
            m |= 1u128 << (mem[i].good_id as usize);
            i += 1;
        }
        bk += 1;
    }
    m
};

#[derive(Clone, Copy)]
struct CountryTickParams {
    reinvest_frac: f32,
    pop_keep: f32,
    coop_worker_share: f32,
    pool_mult: f32,
    health_law_bonus: f32,
    disp_num: [f32; 3],
    cpi_const: [f32; 3],
    has_ctax: bool,
    can_sub_goods: bool,
    is_cmd: bool,
    no_synth_ban: bool,
    tech: u8,
    gmask: u128,
    comeback_prod_mult: f32,
    mobility: f32,
}

impl CountryTickParams {
    const ZERO: Self = Self {
        reinvest_frac: 0.15,
        pop_keep: 0.85,
        coop_worker_share: 0.0,
        pool_mult: 1.0,
        health_law_bonus: 0.0,
        disp_num: [1.0, 1.0, 1.0],
        cpi_const: [0.0, 0.0, 0.0],
        has_ctax: false,
        can_sub_goods: false,
        is_cmd: false,
        no_synth_ban: true,
        tech: 0,
        gmask: 0,
        comeback_prod_mult: 1.0,
        mobility: 1.0,
    };
}

/// Precomputed per-tech unlocked basket member table (eliminates `gmask` branching in Pass 2).
#[derive(Clone, Copy)]
struct TechBasket {
    len: usize,
    goods: [u8; 16],
    weights: [f32; 16],
    twenty_over_base: [f32; 16],
    default_share: f32,
}

impl TechBasket {
    const EMPTY: Self = Self {
        len: 0,
        goods: [0; 16],
        weights: [0.0; 16],
        twenty_over_base: [0.0; 16],
        default_share: 0.0,
    };
}

/// Reusable scratch buffers for zero-allocation weekly economy ticks.
struct EconScratch {
    n_states: usize,
    n_countries: usize,
    state_supply: Vec<f32>,
    state_demand: Vec<f32>,
    state_touched_mask: Vec<u128>,
    state_read_mask: Vec<u128>,
    country_storage_cap: Vec<f32>,
    country_root: Vec<usize>,
    country_union_supply: Vec<f32>,
    country_union_demand: Vec<f32>,
    country_union_stock: Vec<f32>,
    country_union_cap: Vec<f32>,
    const_rem_pub: Vec<f32>,
    const_rem_priv: Vec<f32>,
    const_completed: Vec<(u16, u16, u8, u16)>,
    country_law_fx: Vec<LawEffects>,
    country_law_bld_mult: Vec<f32>,
    country_prev_laws: Vec<[u8; LAW_CATEGORY_COUNT]>,
    country_laws_valid: Vec<u8>,
    country_has_ctax: Vec<u8>,
    country_params: Vec<CountryTickParams>,
    country_inv_price_ratio: Vec<f32>,
    country_bk_w: Vec<[[f32; 16]; BASKET_COUNT]>,
    country_bk_u: Vec<[[f32; 16]; BASKET_COUNT]>,
    country_base_cpi: Vec<[f32; 3]>,
    country_cpi_w0: Vec<[f32; CPI_GOOD_COUNT]>,
    country_cpi_w1: Vec<[f32; CPI_GOOD_COUNT]>,
    country_cpi_w2: Vec<[f32; CPI_GOOD_COUNT]>,
    tech_cpi_ready: [bool; 8],
    tech_cpi_w0: [[f32; CPI_GOOD_COUNT]; 8],
    tech_cpi_w1: [[f32; CPI_GOOD_COUNT]; 8],
    tech_cpi_w2: [[f32; CPI_GOOD_COUNT]; 8],
    tech_cpi_const: [[f32; 3]; 8],
    tech_baskets_ready: [bool; 8],
    tech_baskets: [[TechBasket; BASKET_COUNT]; 8],
    active_blds: Vec<ActiveBld>,
    state_active_end: Vec<usize>,
}

impl EconScratch {
    const fn new() -> Self {
        Self {
            n_states: 0,
            n_countries: 0,
            state_supply: Vec::new(),
            state_demand: Vec::new(),
            state_touched_mask: Vec::new(),
            state_read_mask: Vec::new(),
            country_storage_cap: Vec::new(),
            country_root: Vec::new(),
            country_union_supply: Vec::new(),
            country_union_demand: Vec::new(),
            country_union_stock: Vec::new(),
            country_union_cap: Vec::new(),
            const_rem_pub: Vec::new(),
            const_rem_priv: Vec::new(),
            const_completed: Vec::new(),
            country_law_fx: Vec::new(),
            country_law_bld_mult: Vec::new(),
            country_prev_laws: Vec::new(),
            country_laws_valid: Vec::new(),
            country_has_ctax: Vec::new(),
            country_params: Vec::new(),
            country_inv_price_ratio: Vec::new(),
            country_bk_w: Vec::new(),
            country_bk_u: Vec::new(),
            country_base_cpi: Vec::new(),
            country_cpi_w0: Vec::new(),
            country_cpi_w1: Vec::new(),
            country_cpi_w2: Vec::new(),
            tech_cpi_ready: [false; 8],
            tech_cpi_w0: [[0.0; CPI_GOOD_COUNT]; 8],
            tech_cpi_w1: [[0.0; CPI_GOOD_COUNT]; 8],
            tech_cpi_w2: [[0.0; CPI_GOOD_COUNT]; 8],
            tech_cpi_const: [[0.0; 3]; 8],
            tech_baskets_ready: [false; 8],
            tech_baskets: [[TechBasket::EMPTY; BASKET_COUNT]; 8],
            active_blds: Vec::new(),
            state_active_end: Vec::new(),
        }
    }

    fn ensure_tech_baskets(&mut self, tech: u8, gmask: u128) {
        let ti = (tech as usize).min(7);
        if self.tech_baskets_ready[ti] {
            return;
        }
        for bk in 0..BASKET_COUNT {
            let members = BASKET_MEMBERS[bk];
            let mut tb = TechBasket::EMPTY;
            tb.default_share = 1.0 / (members.len().max(1) as f32);
            for m in members {
                let g = m.good_id as usize;
                if (gmask & (1u128 << g)) != 0 && tb.len < 16 {
                    tb.goods[tb.len] = m.good_id;
                    tb.weights[tb.len] = m.weight;
                    tb.twenty_over_base[tb.len] = GOOD_TWENTY_OVER_BASE[g];
                    tb.len += 1;
                }
            }
            self.tech_baskets[ti][bk] = tb;
        }
        self.tech_baskets_ready[ti] = true;
    }

    fn prepare(&mut self, ns: usize, nc: usize) {
        let sg = ns.saturating_mul(GOOD_COUNT);
        let cg = nc.saturating_mul(GOOD_COUNT);

        if self.n_states != ns {
            self.state_supply.clear();
            self.state_supply.resize(sg, 0.0);
            self.state_demand.clear();
            self.state_demand.resize(sg, 0.0);
            self.state_touched_mask.clear();
            self.state_touched_mask.resize(ns, 0);
            self.state_read_mask.clear();
            self.state_read_mask.resize(ns, 0);
            self.state_active_end.resize(ns, 0);
            self.n_states = ns;
        }
        if self.n_countries != nc {
            let zero_fx = aggregate_law_effects(&[0u8; LAW_CATEGORY_COUNT]);
            self.country_storage_cap.resize(nc, 0.0);
            self.country_root.resize(nc, 0);
            self.country_union_supply.resize(cg, 0.0);
            self.country_union_demand.resize(cg, 0.0);
            self.country_union_stock.resize(cg, 0.0);
            self.country_union_cap.resize(nc, 0.0);
            self.const_rem_pub.resize(nc, 0.0);
            self.const_rem_priv.resize(nc, 0.0);
            self.country_law_fx.resize(nc, zero_fx);
            self.country_law_bld_mult.resize(nc.saturating_mul(BUILDING_COUNT), 1.0);
            self.country_prev_laws.clear();
            self.country_prev_laws.resize(nc, [0u8; LAW_CATEGORY_COUNT]);
            self.country_laws_valid.clear();
            self.country_laws_valid.resize(nc, 0);
            self.country_has_ctax.resize(nc, 0);
            self.country_params.resize(nc, CountryTickParams::ZERO);
            self.country_inv_price_ratio.resize(cg, 1.0);
            self.country_bk_w.resize(nc, [[0.0; 16]; BASKET_COUNT]);
            self.country_bk_u.resize(nc, [[0.0; 16]; BASKET_COUNT]);
            self.country_base_cpi.resize(nc, [1.0; 3]);
            self.country_cpi_w0.resize(nc, [0.0; CPI_GOOD_COUNT]);
            self.country_cpi_w1.resize(nc, [0.0; CPI_GOOD_COUNT]);
            self.country_cpi_w2.resize(nc, [0.0; CPI_GOOD_COUNT]);
            self.n_countries = nc;
        }

        self.country_storage_cap.fill(0.0);
        self.active_blds.clear();
    }
}

thread_local! {
    static SCRATCH: RefCell<EconScratch> = const { RefCell::new(EconScratch::new()) };
}

/// Invalidates cached per-country law flags in thread-local economy scratch on save load.
pub fn invalidate_scratch() {
    SCRATCH.with(|cell| {
        cell.borrow_mut().country_laws_valid.fill(0);
    });
}

#[inline]
pub(crate) fn clamp_price(price: f32, good_id: usize) -> f32 {
    if price.is_finite() {
        price.clamp(GOOD_MIN_PRICE[good_id], GOOD_MAX_PRICE[good_id])
    } else {
        GOODS[good_id].base_price
    }
}

#[inline]
pub(crate) fn v3_price(buy: f32, sell: f32, good_id: usize) -> f32 {
    let base = GOODS[good_id].base_price;
    let b = buy.max(0.0);
    let s = sell.max(0.0);
    let denom = b.max(s).max(1.0);
    let ratio = ((b - s) / denom).clamp(-1.0, 1.0);
    clamp_price(base * (1.0 + 0.75 * ratio), good_id)
}

#[inline]
fn country_laws_arr(state: &SimState, c: usize) -> [u8; LAW_CATEGORY_COUNT] {
    let off = c * LAW_CATEGORY_COUNT;
    let mut arr = [0u8; LAW_CATEGORY_COUNT];
    arr.copy_from_slice(&state.country_laws[off..off + LAW_CATEGORY_COUNT]);
    arr
}

fn find_root(roots: &mut [usize], mut x: usize) -> usize {
    while roots[x] != x {
        let p = roots[x];
        roots[x] = roots[p];
        x = p;
    }
    x
}

fn build_market_roots(state: &SimState, roots: &mut [usize]) {
    let nc = state.n_countries;
    for c in 0..nc {
        roots[c] = c;
    }
    for ag in &state.agreements {
        if !ag.active || ag.kind != AgreementKind::CustomsUnion {
            continue;
        }
        let a = ag.country_a as usize;
        let b = ag.country_b as usize;
        if a >= nc || b >= nc {
            continue;
        }
        let ra = find_root(roots, a);
        let rb = find_root(roots, b);
        if ra < rb {
            roots[rb] = ra;
        } else if rb < ra {
            roots[ra] = rb;
        }
    }
    for c in 0..nc {
        let r = find_root(roots, c);
        roots[c] = r;
    }
}

#[inline]
fn resolve_pm_idx(bld_id: usize, requested: u8, tech_level: u8) -> usize {
    if requested == 0 {
        return 0;
    }
    let req = (requested as usize).min(2);
    let pms = &BUILDINGS[bld_id].pms;
    if pms[req].tech_req <= tech_level {
        return req;
    }
    let mut best = 0usize;
    for i in 1..3 {
        if pms[i].tech_req <= tech_level && i <= req {
            best = i;
        }
    }
    best
}

fn push_notification(
    state: &mut SimState,
    severity: u8,
    code: u16,
    country_id: i16,
    state_id: i16,
) {
    let id = state.alloc_id();
    let week = state.total_weeks;
    state.notifications.push(Notification {
        id,
        week,
        severity,
        code,
        country_id,
        state_id,
    });
    if state.notifications.len() > 64 {
        let excess = state.notifications.len() - 64;
        state.notifications.drain(0..excess);
    }
}

/// Universal initial ownership shares `[aristocracy, merchants, capitalists, state, foreign]`
/// derived strictly from physical building sector + `laws[2]` Economic System (zero country IDs).
#[inline]
pub fn default_sector_ownership(building_id: usize, econ_law: u8) -> [f32; 5] {
    if econ_law == 4 {
        // State-Directed economy
        return [0.0, 0.0, 0.0, 1.0, 0.0];
    }
    match building_id {
        // Pure state civic & defense institutions
        23 | 25 => [0.0, 0.0, 0.0, 1.0, 0.0],
        // Arms foundries: state arsenal + industrial contractors
        13 => [0.05, 0.10, 0.20, 0.65, 0.0],
        // Universities, Press & Hospitals: state + civic/merchant endowment
        24 | 26 => [0.10, 0.15, 0.05, 0.70, 0.0],
        // Roads & Canals: state + merchant turnpike trusts
        15 | 17 => [0.10, 0.25, 0.15, 0.50, 0.0],
        // Agrarian estates (Grain, Timber, Fiber)
        0 | 1 | 4 => match econ_law {
            0 => [0.82, 0.12, 0.02, 0.04, 0.0],
            1 => [0.65, 0.22, 0.08, 0.05, 0.0],
            2 => [0.48, 0.24, 0.18, 0.10, 0.0],
            5 => [0.62, 0.18, 0.05, 0.15, 0.0], // Colbertist estates + crown monopolies
            6 => [0.22, 0.58, 0.15, 0.05, 0.0], // Distributist cooperative commons
            _ => [0.35, 0.25, 0.40, 0.00, 0.0],
        },
        // Mines & Oil extraction
        2 | 3 | 5 => match econ_law {
            0 => [0.65, 0.20, 0.10, 0.05, 0.0],
            1 => [0.45, 0.25, 0.20, 0.10, 0.0],
            2 => [0.25, 0.20, 0.45, 0.10, 0.0],
            5 => [0.20, 0.25, 0.15, 0.40, 0.0], // Colbertist royal mines
            6 => [0.10, 0.60, 0.25, 0.05, 0.0], // Distributist guild shafts
            _ => [0.15, 0.20, 0.65, 0.00, 0.0],
        },
        // Ports, Markets, Warehouses, Banks & Trade Companies
        16 | 19 | 20 | 21 | 22 => match econ_law {
            0 => [0.20, 0.65, 0.10, 0.05, 0.0],
            1 => [0.10, 0.65, 0.15, 0.10, 0.0],
            2 => [0.05, 0.55, 0.30, 0.10, 0.0],
            5 => [0.08, 0.47, 0.10, 0.35, 0.0], // Colbertist chartered royal trading houses
            6 => [0.05, 0.72, 0.18, 0.05, 0.0], // Distributist guild halls
            _ => [0.05, 0.50, 0.45, 0.00, 0.0],
        },
        // Workshops, Factories, Steel, Power & Railways
        _ => match econ_law {
            0 => [0.20, 0.55, 0.20, 0.05, 0.0],
            1 => [0.10, 0.45, 0.35, 0.10, 0.0],
            2 => [0.05, 0.25, 0.60, 0.10, 0.0],
            5 => [0.08, 0.32, 0.15, 0.45, 0.0], // Colbertist Royal Manufactories
            6 => [0.05, 0.68, 0.22, 0.05, 0.0], // Distributist Guild Commons
            _ => [0.02, 0.18, 0.80, 0.00, 0.0],
        },
    }
}

/// Ownership shares `[aristocracy, merchants, capitalists, state, foreign]` for a newly completed
/// private investment-pool building level (universal by sector + Economic System law).
#[inline]
pub fn private_build_ownership(building_id: usize, econ_law: u8) -> [f32; 5] {
    match building_id {
        0 | 1 | 4 => {
            if econ_law >= 3 {
                [0.45, 0.25, 0.30, 0.0, 0.0]
            } else {
                [0.75, 0.15, 0.10, 0.0, 0.0]
            }
        }
        16 | 19 | 20 | 21 | 22 => [0.05, 0.70, 0.25, 0.0, 0.0],
        2 | 3 | 5 | 6..=14 | 18 => [0.05, 0.20, 0.75, 0.0, 0.0],
        _ => [0.10, 0.50, 0.25, 0.15, 0.0],
    }
}

/// Seeds regional good endowment weights (`state_good_endow`) across all `n_states * GOOD_COUNT`
/// purely from physical geography (terrain, coast, harbor, river, resource caps). Zero country IDs.
pub fn seed_regional_good_endowments(state: &mut SimState) {
    let ns = state.n_states;
    let total = ns.saturating_mul(GOOD_COUNT);
    if state.state_good_endow.len() != total {
        state.state_good_endow.resize(total, 0.0);
    }
    state.state_good_endow.fill(0.0);

    for s in 0..ns {
        let base = s * GOOD_COUNT;
        let terrain = state.state_terrain[s]; // 0=plains,1=hills,2=mountains,3=forest,4=marsh,5=steppe
        let climate = state.state_climate.get(s).copied().unwrap_or(0); // 0=temperate,1=arid/med,2=subtropical/monsoon,3=tropical/equatorial,4=boreal
        let coastal = state.state_coastal[s] != 0;
        let river = state.state_river[s] != 0;
        let harbor = state.state_harbor[s].clamp(0.0, 1.0);
        let cap_grain = state.state_res_caps[s * 6].max(0.0);
        let cap_fiber = state.state_res_caps[s * 6 + 4].max(0.0);

        // Flat (n_states * GOOD_COUNT) — regional endowment derived purely from physical geography & climate.
        // Temperate Europe (climate 0) cannot extract tropical/monsoon goods domestically until synthetics unlock;
        // Arid (1), Subtropical/Monsoon (2), Tropical (3), and Boreal (4) zones unlock matching native crops!
        state.state_good_endow[base + GOOD_GRAIN] = match climate {
            4 => 0.55 + if river { 0.15 } else { 0.0 },
            3 => 0.85 + if river { 0.30 } else { 0.0 },
            _ => 1.15 + if terrain == 0 { 0.35 } else { 0.0 } + if river { 0.20 } else { 0.0 },
        };
        state.state_good_endow[base + GOOD_MEAT] =
            if matches!(terrain, 0 | 1 | 5) { 0.38 } else { 0.16 };
        state.state_good_endow[base + GOOD_FISH] = if coastal {
            0.55 + 0.35 * harbor
        } else if river {
            0.14
        } else {
            0.02
        };
        state.state_good_endow[base + GOOD_WINE] = match climate {
            2 | 3 | 4 => 0.04,
            _ if terrain == 1 => 0.34,
            _ if terrain == 0 && cap_grain >= 2.0 => 0.20,
            _ => 0.06,
        };
        state.state_good_endow[base + GOOD_SUGAR] = match climate {
            3 => 0.52 + if river || coastal { 0.18 } else { 0.0 },
            2 if matches!(terrain, 0 | 1) => 0.34 + if river { 0.12 } else { 0.0 },
            _ => 0.0,
        };
        state.state_good_endow[base + crate::catalog::GOOD_SUGARCANE] = match climate {
            3 => 0.72 + if river || coastal { 0.20 } else { 0.0 },
            2 if matches!(terrain, 0 | 1) => 0.48 + if river { 0.14 } else { 0.0 },
            _ => 0.0,
        };
        state.state_good_endow[base + GOOD_TOBACCO] = match climate {
            3 => 0.28,
            2 => 0.24,
            1 if river || coastal => 0.14,
            _ if matches!(terrain, 0 | 1) && cap_fiber >= 1.5 => 0.06,
            _ => 0.0,
        };
        state.state_good_endow[base + GOOD_SPICES] = match climate {
            3 => 0.85 + if coastal { 0.35 } else { 0.0 },
            2 if coastal => 0.28,
            1 if coastal => 0.10,
            _ => 0.0,
        };
        state.state_good_endow[base + GOOD_COFFEE] = match climate {
            3 if matches!(terrain, 1 | 2) => 0.58,
            3 => 0.26,
            1 if coastal && matches!(terrain, 1 | 2) => 0.42, // Yemeni/Red Sea coffee highlands
            _ => 0.0,
        };
        state.state_good_endow[base + GOOD_TEA] = match climate {
            2 if matches!(terrain, 1 | 2 | 3) => 0.78,
            2 => 0.36,
            3 if matches!(terrain, 1 | 2) => 0.44,
            _ => 0.0,
        };
        // Temperate, Mediterranean & Asian agricultural crops
        state.state_good_endow[base + crate::catalog::GOOD_WHEAT] = match climate {
            3 => 0.14,
            4 => 0.34,
            _ if terrain == 0 => 0.92,
            _ if terrain == 1 => 0.48,
            _ => 0.22,
        };
        state.state_good_endow[base + crate::catalog::GOOD_FRUITS] = match climate {
            3 => 0.62 + if coastal { 0.14 } else { 0.0 },
            2 => 0.58 + if river { 0.16 } else { 0.0 },
            1 => 0.44 + if river || coastal { 0.14 } else { 0.0 },
            _ if matches!(terrain, 0 | 1) => 0.42 + if river { 0.14 } else { 0.0 },
            _ => 0.14,
        };
        state.state_good_endow[base + crate::catalog::GOOD_GRAPES] = match climate {
            2 | 3 | 4 => 0.04,
            _ if terrain == 1 => 0.44,
            _ if terrain == 0 && cap_grain >= 2.0 => 0.22,
            _ => 0.05,
        };
        state.state_good_endow[base + crate::catalog::GOOD_POTATOES] = match climate {
            3 => 0.18,
            _ if matches!(terrain, 0 | 1 | 3) => 0.56,
            _ => 0.24,
        };
        state.state_good_endow[base + crate::catalog::GOOD_OLIVES] = match climate {
            1 if coastal || terrain == 1 => 0.46,
            0 if coastal && matches!(terrain, 0 | 1) => 0.36,
            0 if terrain == 1 => 0.12,
            _ => 0.0,
        };
        state.state_good_endow[base + crate::catalog::GOOD_DAIRY] =
            if matches!(terrain, 0 | 1 | 5) && climate != 3 { 0.46 } else { 0.20 };
        state.state_good_endow[base + crate::catalog::GOOD_BEER] =
            if climate == 0 && matches!(terrain, 0 | 1) { 0.32 } else if climate != 3 { 0.12 } else { 0.04 };
        state.state_good_endow[base + crate::catalog::GOOD_NUTS_HERBS] = match climate {
            2 | 3 => 0.36,
            _ if matches!(terrain, 1 | 3) => 0.26,
            _ => 0.12,
        };
        state.state_good_endow[base + crate::catalog::GOOD_OPIUM] = match climate {
            2 if matches!(terrain, 0 | 1) => 0.46,
            1 if matches!(terrain, 1 | 2 | 5) => 0.38,
            _ => 0.0,
        };
        state.state_good_endow[base + crate::catalog::GOOD_COCOA] = match climate {
            3 => 0.24,
            _ => 0.0,
        };
        state.state_good_endow[base + crate::catalog::GOOD_COTTON] = match climate {
            2 => 0.68 + if river { 0.20 } else { 0.0 },
            1 if river => 0.54,
            1 if matches!(terrain, 0 | 1) => 0.22,
            3 => 0.32,
            _ => 0.0,
        };

        // Building 1 (Timber Camp) regional family — Rubber & Exotic Wood unlock in Tropical/Monsoon!
        state.state_good_endow[base + GOOD_WOOD] = 1.15;
        state.state_good_endow[base + GOOD_NAVAL_STORES] =
            if coastal || terrain == 3 { 0.30 } else { 0.12 };
        state.state_good_endow[base + GOOD_FURS] = match climate {
            4 => 0.88,
            3 => 0.02,
            _ if matches!(terrain, 2 | 3 | 5) => 0.32,
            _ => 0.09,
        };
        state.state_good_endow[base + GOOD_RUBBER] = match climate {
            3 => 0.66 + if terrain == 3 || coastal { 0.22 } else { 0.0 },
            _ => 0.0,
        };
        state.state_good_endow[base + crate::catalog::GOOD_EXOTIC_WOOD] = match climate {
            3 => 0.72 + if terrain == 3 { 0.22 } else { 0.0 },
            2 if matches!(terrain, 1 | 3) => 0.34,
            _ => 0.0,
        };
        state.state_good_endow[base + crate::catalog::GOOD_WHALE_OIL] =
            if coastal && harbor >= 0.45 { 0.08 } else { 0.0 };

        // Building 2 (Coal Mine) regional family
        state.state_good_endow[base + crate::catalog::GOOD_COAL] = 1.15;
        state.state_good_endow[base + GOOD_SALT] =
            if coastal || terrain == 1 { 0.36 } else { 0.16 };
        state.state_good_endow[base + GOOD_STONE] =
            if matches!(terrain, 1 | 2) { 1.05 } else { 0.65 };

        // Building 3 (Iron Mine) regional family
        state.state_good_endow[base + GOOD_IRON] = 1.15;
        state.state_good_endow[base + GOOD_COPPER] =
            if matches!(terrain, 1 | 2) { 0.62 } else { 0.32 };
        state.state_good_endow[base + GOOD_SILVER] = if terrain == 2 {
            0.26
        } else if terrain == 1 {
            0.15
        } else {
            0.05
        };

        // Building 4 (Fiber Estate) regional family
        state.state_good_endow[base + crate::catalog::GOOD_FIBER] = 1.10;
        state.state_good_endow[base + GOOD_WOOL] =
            if matches!(terrain, 0 | 1 | 5) { 0.44 } else { 0.18 };
        state.state_good_endow[base + crate::catalog::GOOD_HEMP_FLAX] =
            if matches!(terrain, 0 | 1 | 4) { 0.28 } else { 0.12 };
        state.state_good_endow[base + crate::catalog::GOOD_CANNABIS] =
            if coastal && matches!(terrain, 0 | 1 | 5) { 0.10 } else if river { 0.04 } else { 0.0 };
        // Trace Mediterranean mulberry Silk & natural Dyes only on top harbors/river valleys;
        // mass Silk & Pigments require Trade Companies or Era 4-5 synthetic chemistry!
        state.state_good_endow[base + GOOD_SILK] =
            if river && coastal { 0.08 } else { 0.0 };
        state.state_good_endow[base + GOOD_DYES] =
            if coastal && harbor >= 0.55 { 0.08 } else { 0.0 };
    }
}

/// Seeds initial building ownership across all `n_states * BUILDING_COUNT` slots purely from
/// universal sector + each owning country's `laws[2]` Economic System.
pub fn seed_initial_building_ownership(state: &mut SimState) {
    let ns = state.n_states;
    let nc = state.n_countries;
    for s in 0..ns {
        let owner = state.state_owner[s];
        let econ_law = if owner >= 0 && (owner as usize) < nc {
            state.country_laws[SimState::law_idx(owner as usize, 2)]
        } else {
            0
        };
        for b in 0..BUILDING_COUNT {
            let bi = SimState::bld_idx(s, b);
            let shares = default_sector_ownership(b, econ_law);
            state.set_building_ownership(bi, shares, u16::MAX);
        }
    }
}

/// Runs one weekly production, hiring, market-clearing, and pop-consumption cycle.
pub fn tick_economy_week(state: &mut SimState) {
    let ns = state.n_states;
    let nc = state.n_countries;
    if ns == 0 || nc == 0 {
        return;
    }

    SCRATCH.with(|cell| {
        let mut sc = cell.borrow_mut();
        sc.prepare(ns, nc);

        build_market_roots(state, &mut sc.country_root);

        // Vectorized zeroing of national market flow accumulators.
        state.mkt_supply.fill(0.0);
        state.mkt_demand.fill(0.0);
        state.mkt_imported.fill(0.0);
        state.mkt_exported.fill(0.0);
        state.country_consumption_income.fill(0.0);

        // Save previous prices, refresh era good masks, precompute per-country laws/CPI/bld-mults.
        let mut any_union = false;
        for c in 0..nc {
            if sc.country_root[c] != c {
                any_union = true;
            }
            let laws = country_laws_arr(state, c);
            let law_fx = if sc.country_laws_valid[c] != 0 && sc.country_prev_laws[c] == laws {
                sc.country_law_fx[c]
            } else {
                let fx = aggregate_law_effects(&laws);
                sc.country_law_fx[c] = fx;
                let bm_off = c * BUILDING_COUNT;
                for b in 0..BUILDING_COUNT {
                    sc.country_law_bld_mult[bm_off + b] = law_building_output_mult(&laws, b);
                }
                sc.country_prev_laws[c] = laws;
                sc.country_laws_valid[c] = 1;
                fx
            };
            let tech_lvl = state.country_tech_level[c];
            let gmask = good_mask_for_tech(tech_lvl);
            state.country_good_mask[c] = gmask;
            sc.ensure_tech_baskets(tech_lvl, gmask);

            let c_base = c * GOOD_COUNT;
            let mut has_ctax = 0u8;
            let mut has_sub = false;
            {
                let mp = &mut state.mkt_price[c_base..c_base + GOOD_COUNT];
                let mpp = &mut state.mkt_prev_price[c_base..c_base + GOOD_COUNT];
                let mct = &state.mkt_consumption_tax[c_base..c_base + GOOD_COUNT];
                let mt = &state.mkt_tariff[c_base..c_base + GOOD_COUNT];
                for g in 0..GOOD_COUNT {
                    let prev = clamp_price(mp[g], g);
                    mpp[g] = prev;
                    mp[g] = prev;
                    if mct[g] > 0.0 {
                        has_ctax = 1;
                    }
                    if mt[g] < 0.0 {
                        has_sub = true;
                    }
                }
            }
            sc.country_has_ctax[c] = has_ctax;

            let can_sub_goods = has_sub
                && (state.country_credit_limit[c] <= 0.0
                    || (state.country_treasury[c] + state.country_credit_limit[c]
                        - state.country_debt[c])
                        > 200.0);
            let gov_law = laws[0];
            let econ_law = laws[2];
            let tax_law = laws[4];
            let relief_law = laws[14] as f32;
            let (reinvest_frac, base_coop_share) = match econ_law {
                0 => (0.12f32, 0.00f32), // Traditionalism & Guilds
                1 => (0.25, 0.00),       // Mercantilism
                2 => (0.32, 0.00),       // Interventionism
                3 => (0.45, 0.00),       // Laissez-Faire
                5 => (0.26, 0.00),       // Colbertist Royal Manufactories
                6 => (0.24, 0.22),       // Distributist Guild Commons
                7 => (0.04, 0.00),       // Agrarian Ban on Industry
                _ => (0.15, 0.10),       // State-Directed
            };
            let coop_worker_share = if gov_law == 8 {
                base_coop_share.max(0.32)
            } else {
                base_coop_share
            };
            let tax_rate = state.country_tax_rate[c].clamp(0.0, 0.70);
            let (i0, i1, i2) = match tax_law {
                0 => (0.78f32, 0.48f32, 0.22f32),
                1 => (0.58, 0.45, 0.35),
                4 => (0.22, 0.42, 0.72),
                5 => (0.64, 0.48, 0.30),
                6 => (0.32, 0.26, 0.78),
                _ => (0.52, 0.52, 0.52),
            };
            let inst = state.country_institutions[c];
            let health_law_bonus = law_fx.welfare_cost * 12.0
                + relief_law * 0.35
                + inst[1] as f32 * 0.25
                + inst[3] as f32 * 0.35;

            let ti = (tech_lvl as usize).min(7);
            let cpi_const = if has_ctax == 0 {
                if !sc.tech_cpi_ready[ti] {
                    let mut tmp0 = [0.0f32; GOOD_COUNT];
                    let mut tmp1 = [0.0f32; GOOD_COUNT];
                    let mut tmp2 = [0.0f32; GOOD_COUNT];
                    for bk in 0..BASKET_COUNT {
                        let members = BASKET_MEMBERS[bk];
                        let mut w_tot = 0.0f32;
                        for m in members {
                            let g = m.good_id as usize;
                            if (gmask & (1u128 << g)) != 0 {
                                w_tot += m.weight;
                            }
                        }
                        if w_tot > 0.0001 {
                            let inv_wt = 1.0 / w_tot;
                            let s0 = BASKET_STRATUM_SHARE[bk][0] * inv_wt;
                            let s1 = BASKET_STRATUM_SHARE[bk][1] * inv_wt;
                            let s2 = BASKET_STRATUM_SHARE[bk][2] * inv_wt;
                            for m in members {
                                let g = m.good_id as usize;
                                if (gmask & (1u128 << g)) == 0 {
                                    continue;
                                }
                                let gw = m.weight * GOOD_INV_BASE_PRICE[g];
                                tmp0[g] += s0 * gw;
                                tmp1[g] += s1 * gw;
                                tmp2[g] += s2 * gw;
                            }
                        } else {
                            sc.tech_cpi_const[ti][0] += BASKET_STRATUM_SHARE[bk][0];
                            sc.tech_cpi_const[ti][1] += BASKET_STRATUM_SHARE[bk][1];
                            sc.tech_cpi_const[ti][2] += BASKET_STRATUM_SHARE[bk][2];
                        }
                    }
                    for (slot, &g) in CPI_GOODS.iter().enumerate() {
                        sc.tech_cpi_w0[ti][slot] = tmp0[g];
                        sc.tech_cpi_w1[ti][slot] = tmp1[g];
                        sc.tech_cpi_w2[ti][slot] = tmp2[g];
                    }
                    sc.tech_cpi_ready[ti] = true;
                }
                sc.tech_cpi_const[ti]
            } else {
                let mut tmp0 = [0.0f32; GOOD_COUNT];
                let mut tmp1 = [0.0f32; GOOD_COUNT];
                let mut tmp2 = [0.0f32; GOOD_COUNT];
                let mut cc = [0.0f32; 3];
                for bk in 0..BASKET_COUNT {
                    let members = BASKET_MEMBERS[bk];
                    let mut w_tot = 0.0f32;
                    for m in members {
                        let g = m.good_id as usize;
                        if (gmask & (1u128 << g)) != 0 {
                            w_tot += m.weight;
                        }
                    }
                    if w_tot > 0.0001 {
                        let inv_wt = 1.0 / w_tot;
                        let s0 = BASKET_STRATUM_SHARE[bk][0] * inv_wt;
                        let s1 = BASKET_STRATUM_SHARE[bk][1] * inv_wt;
                        let s2 = BASKET_STRATUM_SHARE[bk][2] * inv_wt;
                        for m in members {
                            let g = m.good_id as usize;
                            if (gmask & (1u128 << g)) == 0 {
                                continue;
                            }
                            let ctax_mult = 1.0 + state.mkt_consumption_tax[c_base + g].clamp(0.0, 0.40);
                            let gw = m.weight * GOOD_INV_BASE_PRICE[g] * ctax_mult;
                            tmp0[g] += s0 * gw;
                            tmp1[g] += s1 * gw;
                            tmp2[g] += s2 * gw;
                        }
                    } else {
                        cc[0] += BASKET_STRATUM_SHARE[bk][0];
                        cc[1] += BASKET_STRATUM_SHARE[bk][1];
                        cc[2] += BASKET_STRATUM_SHARE[bk][2];
                    }
                }
                for (slot, &g) in CPI_GOODS.iter().enumerate() {
                    sc.country_cpi_w0[c][slot] = tmp0[g];
                    sc.country_cpi_w1[c][slot] = tmp1[g];
                    sc.country_cpi_w2[c][slot] = tmp2[g];
                }
                cc
            };

            let comeback_prod_mult = if state.country_comeback_weeks.get(c).copied().unwrap_or(0) > 0 {
                1.06
            } else {
                1.0
            };

            sc.country_params[c] = CountryTickParams {
                reinvest_frac,
                pop_keep: 1.0 - reinvest_frac,
                coop_worker_share,
                pool_mult: (1.0 + law_fx.investment_pool_rate).clamp(0.05, 1.8),
                health_law_bonus,
                disp_num: [
                    (1.0 - tax_rate * i0).clamp(0.35, 1.0),
                    (1.0 - tax_rate * i1).clamp(0.35, 1.0),
                    (1.0 - tax_rate * i2).clamp(0.35, 1.0),
                ],
                cpi_const,
                has_ctax: has_ctax != 0,
                can_sub_goods,
                is_cmd: crate::catalog::is_command_economy(econ_law),
                no_synth_ban: econ_law != 7,
                tech: tech_lvl,
                gmask,
                comeback_prod_mult,
                mobility: (1.0 + law_fx.mobility_mod).clamp(0.35, 1.6),
            };
        }

        // Precompute inverse basket price ratio + per-country basket base weights (eliminates indirect lookups in Pass 2!).
        for c in 0..nc {
            let root = sc.country_root[c];
            let r_base = root * GOOD_COUNT;
            let c_base = c * GOOD_COUNT;
            let cp = sc.country_params[c];
            let has_ctax = cp.has_ctax;
            let mut m = BASKET_GOOD_MASK & cp.gmask;
            while m != 0 {
                let g = m.trailing_zeros() as usize;
                m &= m - 1;
                let prev_p = state.mkt_prev_price[r_base + g].max(1.0);
                let eff_p = if has_ctax {
                    prev_p * (1.0 + state.mkt_consumption_tax[c_base + g].clamp(0.0, 0.40))
                } else {
                    prev_p
                };
                sc.country_inv_price_ratio[c_base + g] =
                    1.0 / (eff_p * GOOD_INV_BASE_PRICE[g]).clamp(0.4, 2.5);
            }
            let EconScratch {
                ref tech_baskets,
                ref country_inv_price_ratio,
                ref mut country_bk_w,
                ref mut country_bk_u,
                ..
            } = *sc;
            let ti = (cp.tech as usize).min(7);
            let baskets = &tech_baskets[ti];
            let inv_pr = &country_inv_price_ratio[c_base..c_base + GOOD_COUNT];
            let cbw = &mut country_bk_w[c];
            let cbu = &mut country_bk_u[c];
            for bk in 0..BASKET_COUNT {
                let tb = &baskets[bk];
                let dst = &mut cbw[bk];
                let dst_u = &mut cbu[bk];
                for idx in 0..tb.len {
                    let w = tb.weights[idx] * inv_pr[tb.goods[idx] as usize];
                    dst[idx] = w;
                    dst_u[idx] = w * tb.twenty_over_base[idx];
                }
            }
        }

        // Active construction material demand scaled by each building's real complexity tier!
        if !state.construction_queue.is_empty() {
            for item in &state.construction_queue {
                let c = item.country_id as usize;
                if c >= nc {
                    continue;
                }
                let gmask = state.country_good_mask[c];
                let base = (item.target_levels as f32).max(1.0);
                let c_off = c * GOOD_COUNT;
                let mats = crate::catalog::building_construction_materials(item.building_id as usize);
                for m in mats {
                    let g = m.good_id as usize;
                    if (gmask & (1u128 << g)) != 0 {
                        state.mkt_demand[c_off + g] += m.amount * base;
                    }
                }
            }
        }

        // ---- Pass 1: Production, Staffing, Resource Caps, EOS, Warehouses ----
        const STRATUM_SPEND: [f32; 3] = [0.55, 1.35, 3.40];
        let mut ext_fg = [0usize; 24];
        let mut ext_w = [0.0f32; 24];
        {
            let EconScratch {
                ref country_root,
                ref country_params,
                ref country_law_bld_mult,
                ref country_bk_w,
                ref country_bk_u,
                ref tech_baskets,
                ref mut country_storage_cap,
                ref mut state_supply,
                ref mut state_demand,
                ref mut state_touched_mask,
                ref mut state_read_mask,
                ref mut active_blds,
                ref mut state_active_end,
                ..
            } = *sc;
        for s in 0..ns {
            let owner_i32 = state.state_owner[s];
            if owner_i32 < 0 || owner_i32 as usize >= nc {
                state_active_end[s] = active_blds.len();
                state_read_mask[s] = 0;
                continue;
            }
            let owner = owner_i32 as usize;
            let root = country_root[owner];
            let cp = country_params[owner];
            let has_ctax = cp.has_ctax;
            let mobility = cp.mobility;
            let tech = cp.tech;
            let ti = (tech as usize).min(7);
            let gmask = cp.gmask;
            let owner_is_cmd = cp.is_cmd;
            let can_sub_goods = cp.can_sub_goods;

            let access = state.state_market_access[s].clamp(0.05, 1.0);
            let dev_mult = (1.0 - 0.55 * state.state_devastation[s].clamp(0.0, 1.0)).max(0.25);
            let lit = state.state_avg_lit[s].clamp(0.02, 1.0);
            let total_pop = state.state_pop_total[s].max(1000.0);

            let b_base = s * BUILDING_COUNT;
            let bm_off = owner * BUILDING_COUNT;
            let s_g_off = s * GOOD_COUNT;
            let o_g_off = owner * GOOD_COUNT;
            let r_g_off = root * GOOD_COUNT;
            let p_base = s * PROFESSION_COUNT;

            let urban_lvl = state.bld_level[b_base + BLD_URBAN_MARKET].max(0.0);
            let eos_cap = (0.15 + 0.03 * urban_lvl + 0.05 * tech as f32).min(0.50);

            let wh_bi = b_base + BLD_WAREHOUSE;
            let wh_pm = resolve_pm_idx(BLD_WAREHOUSE, state.bld_pm[wh_bi], tech);
            let wh_cap = 60.0
                + state.bld_level[wh_bi].max(0.0)
                    * BUILDINGS[BLD_WAREHOUSE].pms[wh_pm].effect_value
                    * 12.0
                    * (0.25 + 0.75 * state.bld_occupancy[wh_bi].clamp(0.0, 1.0));
            country_storage_cap[owner] += wh_cap;

            let qual_pool_skilled = total_pop * 0.03 * lit * mobility;
            let qual_pool_unskilled = total_pop * 0.14;
            let access_mult = 0.65 + 0.35 * access;
            let decree_prod_mult = if state.state_decree[s] == 2 { 1.12 } else { 1.0 };
            let base_mult = dev_mult * access_mult * decree_prod_mult * cp.comeback_prod_mult;
            let tech_ind_mult = match tech {
                0 => 1.00f32,
                1 => 1.14,
                2 => 1.32,
                3 => 1.64,
                4 => 2.08,
                5 => 2.62,
                _ => 3.30,
            };
            let tech_svc_mult = 1.0 + tech as f32 * 0.08;

            let mut touched = 0u128;
            let mut bld_io_mask = 0u128;
            let law_bld_mults = &country_law_bld_mult[bm_off..bm_off + BUILDING_COUNT];
            let endow_slice = &state.state_good_endow[s_g_off..s_g_off + GOOD_COUNT];
            let mut s_sup = [0.0f32; GOOD_COUNT];
            let mut s_dem = [0.0f32; GOOD_COUNT];
            let o_sup = &mut state.mkt_supply[o_g_off..o_g_off + GOOD_COUNT];
            let o_dem = &mut state.mkt_demand[o_g_off..o_g_off + GOOD_COUNT];
            let o_tar = &state.mkt_tariff[o_g_off..o_g_off + GOOD_COUNT];
            let r_prev = &state.mkt_prev_price[r_g_off..r_g_off + GOOD_COUNT];

            for b in 0..BUILDING_COUNT {
                let bi = b_base + b;
                let raw_level = state.bld_level[bi];
                if raw_level <= 0.001 {
                    if state.bld_occupancy[bi] != 0.0 || state.bld_employment[bi] != 0.0 || state.bld_profit[bi] != 0.0 {
                        state.bld_employment[bi] = 0.0;
                        state.bld_occupancy[bi] = 0.0;
                        state.bld_profit[bi] = 0.0;
                    }
                    continue;
                }
                let def = &BUILDINGS[b];
                let eff_level = if def.resource_cap_idx < 6 {
                    let cap = state.state_res_caps[s * 6 + def.resource_cap_idx as usize].max(0.0);
                    raw_level.min(cap)
                } else {
                    raw_level
                };
                if eff_level <= 0.001 {
                    state.bld_employment[bi] = 0.0;
                    state.bld_occupancy[bi] = 0.0;
                    state.bld_profit[bi] = 0.0;
                    continue;
                }

                let pm_idx = resolve_pm_idx(b, state.bld_pm[bi], tech);
                let pm = &def.pms[pm_idx];

                let mut total_target_workers = 0.0f32;
                let mut weighted_fill = 0.0f32;
                for wf in pm.workforce {
                    let p = wf.profession_id as usize;
                    let need = eff_level * wf.workers;
                    total_target_workers += need;
                    let avail = state.pop_count[p_base + p].max(0.0)
                        + if p <= 8 { qual_pool_skilled } else { qual_pool_unskilled };
                    let fill = if avail >= need {
                        1.0
                    } else {
                        let min_floor = if p <= 8 { 0.18 } else { 0.25 };
                        (avail / need.max(1.0)).max(min_floor)
                    };
                    weighted_fill += need * fill;
                }
                let mut target_occ = if total_target_workers > 0.0 {
                    weighted_fill / total_target_workers
                } else {
                    1.0
                };
                if state.bld_subsidy[bi] != 0 || owner_is_cmd {
                    target_occ = target_occ.max(if owner_is_cmd { 0.92 } else { 0.95 });
                } else if state.bld_profit[bi] < -20.0 * eff_level {
                    target_occ *= 0.90;
                }
                let occ = (0.70 * state.bld_occupancy[bi].clamp(0.0, 1.0) + 0.30 * target_occ)
                    .clamp(0.10, 1.0);
                state.bld_occupancy[bi] = occ;
                state.bld_employment[bi] = total_target_workers * occ;

                let mut max_input_ratio = 0.0f32;
                for inp in pm.inputs {
                    let g = inp.good_id as usize;
                    if (gmask & (1u128 << g)) == 0 {
                        continue;
                    }
                    let ratio = r_prev[g] * GOOD_INV_BASE_PRICE[g];
                    if ratio > max_input_ratio {
                        max_input_ratio = ratio;
                    }
                }
                let input_throttle = if owner_is_cmd {
                    if max_input_ratio > 1.35 {
                        (1.0 - 0.65 * (max_input_ratio - 1.35)).clamp(0.40, 1.0)
                    } else {
                        1.0
                    }
                } else if max_input_ratio > 1.50 {
                    (1.0 - 0.5 * (max_input_ratio - 1.50)).clamp(0.65, 1.0)
                } else {
                    1.0
                };

                let eos_mult = 1.0 + ((eff_level - 1.0).max(0.0) * 0.02).min(eos_cap);
                let tech_prod_mult = if b < 15 { tech_ind_mult } else { tech_svc_mult };
                let era_lit_mult = 1.0 + 0.18 * lit * pm_idx as f32;
                let throughput_p6 =
                    eff_level * occ * eos_mult * base_mult * era_lit_mult * tech_prod_mult * law_bld_mults[b];
                let throughput = throughput_p6 * input_throttle;

                for inp in pm.inputs {
                    let g = inp.good_id as usize;
                    let bit = 1u128 << g;
                    if (gmask & bit) == 0 {
                        continue;
                    }
                    let amt = inp.amount * throughput;
                    s_dem[g] += amt;
                    o_dem[g] += amt;
                    touched |= bit;
                    bld_io_mask |= bit;
                }
                let fam = if b < 5 { EXTRACTION_FAMILY[b] } else { &[] };
                let mut fam_inv_wsum = 0.0f32;
                for out in pm.outputs {
                    let g = out.good_id as usize;
                    let bit = 1u128 << g;
                    if (gmask & bit) == 0 {
                        continue;
                    }
                    let total_amt = out.amount * throughput;
                    if !fam.is_empty() && fam[0] as usize == g {
                        let mut wsum = 0.0f32;
                        let mut en = 0usize;
                        for &fg in fam {
                            let fgu = fg as usize;
                            if (gmask & (1u128 << fgu)) != 0 {
                                let w = endow_slice[fgu];
                                if w > 0.0 {
                                    wsum += w;
                                    if en < 24 {
                                        ext_fg[en] = fgu;
                                        ext_w[en] = w;
                                        en += 1;
                                    }
                                }
                            }
                        }
                        if wsum > 0.001 {
                            fam_inv_wsum = 1.0 / wsum;
                            let scale = total_amt * fam_inv_wsum;
                            for ei in 0..en {
                                let fgu = ext_fg[ei];
                                let fbit = 1u128 << fgu;
                                let sub_mult = if can_sub_goods && o_tar[fgu] < 0.0 {
                                    1.0 + (-o_tar[fgu]).min(0.30) * 0.45
                                } else {
                                    1.0
                                };
                                let share_amt = ext_w[ei] * scale * sub_mult;
                                s_sup[fgu] += share_amt;
                                o_sup[fgu] += share_amt;
                                touched |= fbit;
                                bld_io_mask |= fbit;
                            }
                        } else {
                            let sub_mult = if can_sub_goods && o_tar[g] < 0.0 {
                                1.0 + (-o_tar[g]).min(0.30) * 0.45
                            } else {
                                1.0
                            };
                            let boosted = total_amt * sub_mult;
                            s_sup[g] += boosted;
                            o_sup[g] += boosted;
                            touched |= bit;
                            bld_io_mask |= bit;
                        }
                    } else {
                        let sub_mult = if can_sub_goods && o_tar[g] < 0.0 {
                            1.0 + (-o_tar[g]).min(0.30) * 0.45
                        } else {
                            1.0
                        };
                        let boosted = total_amt * sub_mult;
                        s_sup[g] += boosted;
                        o_sup[g] += boosted;
                        touched |= bit;
                        bld_io_mask |= bit;
                    }
                }

                active_blds.push(ActiveBld {
                    bld_id: b as u8,
                    pm_idx: pm_idx as u8,
                    eff_level,
                    occ,
                    throughput_p6,
                    fam_inv_wsum,
                });
            }
            state_active_end[s] = active_blds.len();
            state_read_mask[s] = bld_io_mask | CPI_MASK;

            // ---- Mid/Late-Game Synthetic Alternatives ----
            if cp.no_synth_ban && tech >= 4 {
                let tech_bits = state.country_tech_unlocked[owner];
                let chem_lvls = state.bld_level[b_base + crate::catalog::BLD_PAPER_MILL].max(0.0);
                let tex_lvls = state.bld_level[b_base + crate::catalog::BLD_TEXTILE_MILL].max(0.0);
                let fur_lvls = state.bld_level[b_base + crate::catalog::BLD_FURNITURE].max(0.0);
                let farm_lvls = state.bld_level[b_base + crate::catalog::BLD_GRAIN_FARM].max(0.0);
                if (tech_bits & (1u32 << 6)) != 0 && farm_lvls >= 0.5 {
                    let amt = (farm_lvls * 1.4).min(18.0);
                    o_dem[GOOD_GRAIN] += amt * 0.45;
                    o_dem[crate::catalog::GOOD_COAL] += amt * 0.25;
                    s_sup[GOOD_SUGAR] += amt;
                    o_sup[GOOD_SUGAR] += amt;
                    touched |= 1u128 << GOOD_SUGAR;
                }
                if (tech_bits & (1u32 << 7)) != 0 && (chem_lvls >= 0.5 || tex_lvls >= 0.5) {
                    let scale = (chem_lvls + tex_lvls * 0.5).min(14.0);
                    let d_amt = scale * 1.3;
                    let bev_amt = scale * 0.9;
                    let sea_amt = scale * 1.0;
                    let syn_fuel = scale * 1.6;
                    o_dem[crate::catalog::GOOD_CHEMICALS] += scale * 0.9;
                    o_dem[crate::catalog::GOOD_COAL] += scale * 0.8;
                    o_dem[GOOD_GRAIN] += bev_amt * 0.35;
                    s_sup[GOOD_DYES] += d_amt;
                    o_sup[GOOD_DYES] += d_amt;
                    s_sup[GOOD_COFFEE] += bev_amt;
                    o_sup[GOOD_COFFEE] += bev_amt;
                    s_sup[GOOD_TEA] += bev_amt;
                    o_sup[GOOD_TEA] += bev_amt;
                    s_sup[crate::catalog::GOOD_WHALE_OIL] += sea_amt;
                    o_sup[crate::catalog::GOOD_WHALE_OIL] += sea_amt;
                    s_sup[crate::catalog::GOOD_REFINED_FUEL] += syn_fuel;
                    o_sup[crate::catalog::GOOD_REFINED_FUEL] += syn_fuel;
                    touched |= (1u128 << GOOD_DYES)
                        | (1u128 << GOOD_COFFEE)
                        | (1u128 << GOOD_TEA)
                        | (1u128 << crate::catalog::GOOD_WHALE_OIL)
                        | (1u128 << crate::catalog::GOOD_REFINED_FUEL);
                }
                if (tech_bits & (1u32 << 8)) != 0 && (chem_lvls >= 0.5 || tex_lvls >= 0.5) {
                    let scale = (chem_lvls + tex_lvls * 0.6).min(16.0);
                    let rub_amt = scale * 0.55;
                    let silk_amt = scale * 1.40;
                    o_dem[crate::catalog::GOOD_CHEMICALS] += scale * 1.0;
                    o_dem[GOOD_WOOD] += silk_amt * 0.4;
                    o_dem[crate::catalog::GOOD_ELECTRICITY] += scale * 0.35;
                    s_sup[GOOD_RUBBER] += rub_amt;
                    o_sup[GOOD_RUBBER] += rub_amt;
                    s_sup[GOOD_SILK] += silk_amt;
                    o_sup[GOOD_SILK] += silk_amt;
                    touched |= (1u128 << GOOD_RUBBER) | (1u128 << GOOD_SILK);
                }
                if (tech_bits & (1u32 << 9)) != 0 && fur_lvls >= 0.5 {
                    let exo_amt = (fur_lvls * 1.3).min(16.0);
                    o_dem[GOOD_WOOD] += exo_amt * 0.5;
                    o_dem[crate::catalog::GOOD_PLASTICS] += exo_amt * 0.3;
                    s_sup[crate::catalog::GOOD_EXOTIC_WOOD] += exo_amt;
                    o_sup[crate::catalog::GOOD_EXOTIC_WOOD] += exo_amt;
                    touched |= 1u128 << crate::catalog::GOOD_EXOTIC_WOOD;
                }
            }

            // ---- Pass 2: Pop Consumption Demand (precomputed per-tech baskets, zero gmask branching!) ----
            let mut stratum_val = [0.0f32; 3];
            let p_counts = &state.pop_count[p_base..p_base + PROFESSION_COUNT];
            let p_sols = &state.pop_sol[p_base..p_base + PROFESSION_COUNT];
            for p in 0..PROFESSION_COUNT {
                let count = p_counts[p];
                if count <= 0.1 {
                    continue;
                }
                let stratum = PROFESSIONS[p].stratum as usize;
                let sol_mult = (0.5 + 0.05 * p_sols[p]).clamp(0.4, 2.5);
                stratum_val[stratum] += (count * 0.001) * STRATUM_SPEND[stratum] * sol_mult;
            }

            let cbw = &country_bk_w[owner];
            let cbu = &country_bk_u[owner];
            let baskets = &tech_baskets[ti];
            let mut state_ctax_rev = 0.0f32;
            let o_ctax = if has_ctax {
                Some(&state.mkt_consumption_tax[o_g_off..o_g_off + GOOD_COUNT])
            } else {
                None
            };
            let need_local = access < 0.9999;
            for bk in 0..BASKET_COUNT {
                let bk_val = stratum_val[0] * BASKET_STRATUM_SHARE[bk][0]
                    + stratum_val[1] * BASKET_STRATUM_SHARE[bk][1]
                    + stratum_val[2] * BASKET_STRATUM_SHARE[bk][2];
                if bk_val <= 0.0 {
                    continue;
                }
                let tb = &baskets[bk];
                let un = tb.len;
                if un == 0 {
                    continue;
                }
                let bw = &cbw[bk];
                let bu = &cbu[bk];
                let mut local_avails = [0.0f32; 16];
                let mut avail_sum = 0.0f32;
                for idx in 0..un {
                    let g = tb.goods[idx] as usize;
                    let la = s_sup[g] + 0.05 * o_sup[g];
                    local_avails[idx] = la;
                    avail_sum += la;
                }

                let mut wsum = 0.0f32;
                let (c0, c1) = if avail_sum > 0.01 {
                    (0.35f32, 0.65f32 / avail_sum)
                } else {
                    (0.35f32 + 0.65f32 * tb.default_share, 0.0f32)
                };
                if c1 > 0.0 {
                    for idx in 0..un {
                        wsum += bw[idx] * (c0 + c1 * local_avails[idx]);
                    }
                } else {
                    for idx in 0..un {
                        wsum += bw[idx] * c0;
                    }
                }
                if wsum > 0.0001 {
                    let bk_scale = bk_val / wsum;
                    let sc0 = bk_scale * c0;
                    let sc1 = bk_scale * c1;
                    if let Some(ctax_slice) = o_ctax {
                        for idx in 0..un {
                            let g = tb.goods[idx] as usize;
                            let units = bu[idx] * (sc0 + sc1 * local_avails[idx]);
                            if units <= 0.0 {
                                continue;
                            }
                            if need_local {
                                s_dem[g] += units;
                                touched |= 1u128 << g;
                            }
                            o_dem[g] += units;
                            let ctax = ctax_slice[g].clamp(0.0, 0.40);
                            if ctax > 0.0 {
                                state_ctax_rev += units * r_prev[g].max(1.0) * ctax * FISCAL_SCALE;
                            }
                        }
                    } else if need_local {
                        for idx in 0..un {
                            let g = tb.goods[idx] as usize;
                            let units = bu[idx] * (sc0 + sc1 * local_avails[idx]);
                            s_dem[g] += units;
                            o_dem[g] += units;
                            touched |= 1u128 << g;
                        }
                    } else {
                        for idx in 0..un {
                            let g = tb.goods[idx] as usize;
                            let units = bu[idx] * (sc0 + sc1 * local_avails[idx]);
                            o_dem[g] += units;
                        }
                    }
                }
            }
            // Flush ONLY touched goods that Pass 6 will actually read when access < 1.0!
            let store_mask = if need_local { touched & (bld_io_mask | CPI_MASK) } else { 0 };
            state_touched_mask[s] = store_mask;
            if store_mask != 0 {
                let dst_sup = &mut state_supply[s_g_off..s_g_off + GOOD_COUNT];
                let dst_dem = &mut state_demand[s_g_off..s_g_off + GOOD_COUNT];
                let mut m = store_mask;
                while m != 0 {
                    let g = m.trailing_zeros() as usize;
                    m &= m - 1;
                    dst_sup[g] = s_sup[g];
                    dst_dem[g] = s_dem[g];
                }
            }
            if has_ctax {
                state.country_consumption_income[owner] += state_ctax_rev;
            }
        }
        }

        // Inject live physical supply from overseas colonies before union folding & price clearing.
        crate::colonization::inject_colonial_supply(state);

        // ---- Pass 3 & 4: Fold national flows into Union totals + Warehouse Buffering + Bounded Market Clearing ----
        if !any_union {
            // Fast in-place path when zero Customs Unions are active; iterate unlocked goods via bitset!
            for c in 0..nc {
                let cap = sc.country_storage_cap[c].max(60.0);
                let gmask = state.country_good_mask[c];
                let c_off = c * GOOD_COUNT;
                let sup_sl = &mut state.mkt_supply[c_off..c_off + GOOD_COUNT];
                let dem_sl = &mut state.mkt_demand[c_off..c_off + GOOD_COUNT];
                let stk_sl = &mut state.mkt_stockpile[c_off..c_off + GOOD_COUNT];
                let prc_sl = &mut state.mkt_price[c_off..c_off + GOOD_COUNT];
                let prv_sl = &state.mkt_prev_price[c_off..c_off + GOOD_COUNT];

                let mut locked = (!gmask) & ((1u128 << GOOD_COUNT) - 1);
                while locked != 0 {
                    let g = locked.trailing_zeros() as usize;
                    locked &= locked - 1;
                    prc_sl[g] = GOODS[g].base_price;
                    if !GOODS[g].storable {
                        stk_sl[g] = 0.0;
                    }
                }

                let mut m = gmask;
                while m != 0 {
                    let g = m.trailing_zeros() as usize;
                    m &= m - 1;
                    let mut supply = sup_sl[g];
                    let mut demand = dem_sl[g];
                    if GOODS[g].storable {
                        let mut stock = stk_sl[g].clamp(0.0, cap);
                        let diff = supply - demand;
                        if diff > 0.0 && stock < cap {
                            let store = (diff * 0.35).min(cap - stock);
                            stock += store;
                            demand += store;
                        } else if diff < 0.0 && stock > 0.0 {
                            let release = ((-diff) * 0.45).min(stock);
                            stock -= release;
                            supply += release;
                        }
                        stk_sl[g] = stock.clamp(0.0, cap);
                    } else {
                        stk_sl[g] = 0.0;
                    }
                    prc_sl[g] = if demand < 0.01 && supply < 0.01 {
                        GOODS[g].base_price
                    } else {
                        let eq = v3_price(demand, supply, g);
                        clamp_price(0.65 * eq + 0.35 * prv_sl[g], g)
                    };
                }
            }
        } else {
            sc.country_union_supply.fill(0.0);
            sc.country_union_demand.fill(0.0);
            sc.country_union_stock.fill(0.0);
            sc.country_union_cap.fill(0.0);
            for c in 0..nc {
                let root = sc.country_root[c];
                sc.country_union_cap[root] += sc.country_storage_cap[c];
                let c_off = c * GOOD_COUNT;
                let r_off = root * GOOD_COUNT;
                for g in 0..GOOD_COUNT {
                    sc.country_union_supply[r_off + g] += state.mkt_supply[c_off + g];
                    sc.country_union_demand[r_off + g] += state.mkt_demand[c_off + g];
                    sc.country_union_stock[r_off + g] += state.mkt_stockpile[c_off + g].max(0.0);
                }
            }

            for r in 0..nc {
                if sc.country_root[r] != r {
                    continue;
                }
                let cap = sc.country_union_cap[r].max(60.0);
                let r_off = r * GOOD_COUNT;
                for g in 0..GOOD_COUNT {
                    let gi = r_off + g;
                    if !GOODS[g].storable {
                        state.mkt_stockpile[gi] = 0.0;
                        continue;
                    }
                    let supply = sc.country_union_supply[gi];
                    let demand = sc.country_union_demand[gi];
                    let mut stock = sc.country_union_stock[gi].clamp(0.0, cap);
                    let diff = supply - demand;
                    if diff > 0.0 && stock < cap {
                        let store = (diff * 0.35).min(cap - stock);
                        stock += store;
                        sc.country_union_demand[gi] += store;
                    } else if diff < 0.0 && stock > 0.0 {
                        let release = ((-diff) * 0.45).min(stock);
                        stock -= release;
                        sc.country_union_supply[gi] += release;
                    }
                    sc.country_union_stock[gi] = stock.clamp(0.0, cap);
                }
            }

            for c in 0..nc {
                let root = sc.country_root[c];
                let gmask = state.country_good_mask[c];
                let member_share = if sc.country_storage_cap[c] > 0.0 && sc.country_union_cap[root] > 0.0
                {
                    (sc.country_storage_cap[c] / sc.country_union_cap[root]).clamp(0.0, 1.0)
                } else {
                    1.0
                };
                let c_off = c * GOOD_COUNT;
                let r_off = root * GOOD_COUNT;
                for g in 0..GOOD_COUNT {
                    let gi = r_off + g;
                    let mi = c_off + g;
                    let buy = sc.country_union_demand[gi];
                    let sell = sc.country_union_supply[gi];
                    let price = if (buy < 0.01 && sell < 0.01) || (gmask & (1u128 << g)) == 0 {
                        GOODS[g].base_price
                    } else {
                        let eq = v3_price(buy, sell, g);
                        let prev = state.mkt_prev_price[mi];
                        clamp_price(0.65 * eq + 0.35 * prev, g)
                    };
                    state.mkt_price[mi] = price;
                    if root != c {
                        state.mkt_supply[mi] = sell;
                        state.mkt_demand[mi] = buy;
                    }
                    state.mkt_stockpile[mi] = sc.country_union_stock[gi] * member_share;
                }
            }
        }

        // ---- Pass 5 (L1 stack local prices!) + Pass 6 (country-cached base CPI + sparse delta!): Profits, Wages, Dividends, GDP ----
        // Precompute exact base national CPI once per country (`nc` times instead of `ns` times!).
        for c in 0..nc {
            let cp = sc.country_params[c];
            let ti = (cp.tech as usize).min(7);
            let (w0, w1, w2) = if cp.has_ctax {
                (&sc.country_cpi_w0[c], &sc.country_cpi_w1[c], &sc.country_cpi_w2[c])
            } else {
                (&sc.tech_cpi_w0[ti], &sc.tech_cpi_w1[ti], &sc.tech_cpi_w2[ti])
            };
            let nat = &state.mkt_price[c * GOOD_COUNT..(c + 1) * GOOD_COUNT];
            let mut cpi0 = cp.cpi_const[0];
            let mut cpi1 = cp.cpi_const[1];
            let mut cpi2 = cp.cpi_const[2];
            for (slot, &g) in CPI_GOODS.iter().enumerate() {
                let p = nat[g];
                cpi0 += w0[slot] * p;
                cpi1 += w1[slot] * p;
                cpi2 += w2[slot] * p;
            }
            sc.country_base_cpi[c] = [cpi0, cpi1, cpi2];
        }
        let EconScratch {
            ref state_active_end,
            ref active_blds,
            ref country_params,
            ref country_base_cpi,
            ref state_read_mask,
            ref state_touched_mask,
            ref state_supply,
            ref state_demand,
            ref country_cpi_w0,
            ref country_cpi_w1,
            ref country_cpi_w2,
            ref tech_cpi_w0,
            ref tech_cpi_w1,
            ref tech_cpi_w2,
            ..
        } = *sc;
        let mut active_start = 0usize;
        let mut loc_p = [0.0f32; GOOD_COUNT];
        for s in 0..ns {
            let active_end = state_active_end[s];
            let owner_i32 = state.state_owner[s];
            if owner_i32 < 0 || owner_i32 as usize >= nc {
                active_start = active_end;
                continue;
            }
            let owner = owner_i32 as usize;
            let cp = country_params[owner];
            let access = state.state_market_access[s].clamp(0.05, 1.0);
            let one_minus_access = 1.0 - access;
            let dev_mult = (1.0 - 0.55 * state.state_devastation[s].clamp(0.0, 1.0)).max(0.25);
            let access_mult = 0.65 + 0.35 * access;
            let service_base = dev_mult * access_mult * 0.55;
            let owner_is_cmd = cp.is_cmd;
            let gmask = cp.gmask;
            let ti = (cp.tech as usize).min(7);

            let reinvest_frac = cp.reinvest_frac;
            let coop_worker_share = cp.coop_worker_share;
            let pool_mult = cp.pool_mult;
            let pop_keep = cp.pop_keep;

            let b_base = s * BUILDING_COUNT;
            let s_g_off = s * GOOD_COUNT;
            let o_g_off = owner * GOOD_COUNT;
            let sp_base = s * PROFESSION_COUNT;

            // Compute local price directly into L1 stack buffer AND sparse CPI delta in ONE pass!
            // Zero full 68-good copy: only goods in `touched` differ from `nat` (Pass 6 checks `touched` mask? No, fill read_mask!).
            let nat = &state.mkt_price[o_g_off..o_g_off + GOOD_COUNT];
            let [mut cpi0, mut cpi1, mut cpi2] = country_base_cpi[owner];
            let touched = state_touched_mask[s] & state_read_mask[s];
            let loc_p_slice: &[f32] = if access >= 0.9999 || touched == 0 {
                nat
            } else {
                loc_p.copy_from_slice(nat);
                let (w0, w1, w2) = if cp.has_ctax {
                    (&country_cpi_w0[owner], &country_cpi_w1[owner], &country_cpi_w2[owner])
                } else {
                    (&tech_cpi_w0[ti], &tech_cpi_w1[ti], &tech_cpi_w2[ti])
                };
                let sup = &state_supply[s_g_off..s_g_off + GOOD_COUNT];
                let dem = &state_demand[s_g_off..s_g_off + GOOD_COUNT];
                let mut m = touched & gmask;
                while m != 0 {
                    let g = m.trailing_zeros() as usize;
                    m &= m - 1;
                    let ls = sup[g];
                    let ld = dem[g];
                    if ls >= 0.01 || ld >= 0.01 {
                        let denom = ld.max(ls).max(1.0);
                        let ratio = ((ld - ls) / denom).clamp(-1.0, 1.0);
                        let local_eq = GOODS[g].base_price * (1.0 + 0.75 * ratio);
                        let nat_p = nat[g];
                        let lp = access * nat_p + one_minus_access * local_eq;
                        loc_p[g] = lp;
                        let slot = CPI_SLOT[g];
                        if slot >= 0 {
                            let su = slot as usize;
                            let dp = lp - nat_p;
                            cpi0 += w0[su] * dp;
                            cpi1 += w1[su] * dp;
                            cpi2 += w2[su] * dp;
                        }
                    }
                }
                &loc_p
            };

            let endow_slice = &state.state_good_endow[s_g_off..s_g_off + GOOD_COUNT];
            let mut gdp_acc = 0.0f32;
            let mut prof_workers = [0.0f32; PROFESSION_COUNT];
            let mut prof_dividends = [0.0f32; PROFESSION_COUNT];

            for a_idx in active_start..active_end {
                let ab = active_blds[a_idx];
                let b = ab.bld_id as usize;
                let bi = b_base + b;
                let def = &BUILDINGS[b];
                let pm = &def.pms[ab.pm_idx as usize];
                let eff_level = ab.eff_level;
                let occ = ab.occ;
                let throughput = ab.throughput_p6;

                let fam = if b < 5 { EXTRACTION_FAMILY[b] } else { &[] };
                let fam_inv = ab.fam_inv_wsum;
                let mut rev_unit = 0.0f32;
                for out in pm.outputs {
                    let g = out.good_id as usize;
                    if (gmask & (1u128 << g)) == 0 {
                        continue;
                    }
                    if fam_inv > 0.0 && !fam.is_empty() && fam[0] as usize == g {
                        let scale = out.amount * fam_inv;
                        let mut fam_rev = 0.0f32;
                        for &fg in fam {
                            let fgu = fg as usize;
                            if (gmask & (1u128 << fgu)) == 0 {
                                continue;
                            }
                            let w = endow_slice[fgu].max(0.0);
                            if w > 0.0 {
                                fam_rev += w * loc_p_slice[fgu];
                            }
                        }
                        rev_unit += scale * fam_rev;
                    } else {
                        rev_unit += out.amount * loc_p_slice[g];
                    }
                }
                let mut revenue = rev_unit * throughput;
                let mut inp_unit = 0.0f32;
                for inp in pm.inputs {
                    let g = inp.good_id as usize;
                    if (gmask & (1u128 << g)) == 0 {
                        continue;
                    }
                    inp_unit += inp.amount * loc_p_slice[g];
                }
                let input_cost = inp_unit * throughput;

                let lvl_occ = eff_level * occ;
                let wage_bill = lvl_occ * PM_WAGE_BILL_PER_LVL[b][ab.pm_idx as usize];
                for wf in pm.workforce {
                    let p = wf.profession_id as usize;
                    prof_workers[p] += lvl_occ * wf.workers;
                }

                let per_eff = SERVICE_VA_PER_EFF[b];
                let service_va = if per_eff > 0.0 {
                    lvl_occ * pm.effect_value * per_eff * service_base
                } else {
                    0.0
                };
                if (19..=22).contains(&b) {
                    revenue += service_va;
                }

                let upkeep = lvl_occ * def.base_upkeep;
                let profit = revenue - input_cost - wage_bill - upkeep;
                state.bld_profit[bi] = if profit.is_finite() { profit } else { 0.0 };

                gdp_acc += if b < 15 {
                    (revenue - input_cost).max(0.0)
                } else {
                    service_va
                };

                if owner_is_cmd {
                    if profit > 0.0 {
                        let ration = profit * 0.30;
                        prof_dividends[9] += ration * 0.35;
                        prof_dividends[10] += ration * 0.35;
                        prof_dividends[11] += ration * 0.30;
                    }
                } else if profit < 0.0 && state.bld_subsidy[bi] != 0 {
                    state.country_treasury[owner] += profit * FISCAL_SCALE;
                } else if profit > 0.0 {
                    let sh_arist = state.bld_own_aristocracy[bi].clamp(0.0, 1.0);
                    let sh_merch = state.bld_own_merchants[bi].clamp(0.0, 1.0);
                    let sh_cap = state.bld_own_capitalists[bi].clamp(0.0, 1.0);
                    let sh_state = state.bld_own_state[bi].clamp(0.0, 1.0);
                    let sh_foreign = state.bld_own_foreign[bi].clamp(0.0, 1.0);

                    let priv_total = sh_arist + sh_merch + sh_cap;
                    if priv_total > 0.0 {
                        let pk = profit * pop_keep;
                        prof_dividends[0] += pk * sh_arist;
                        prof_dividends[1] += pk * sh_cap;
                        prof_dividends[2] += pk * sh_merch;
                        state.country_investment_pool[owner] +=
                            profit * priv_total * reinvest_frac * pool_mult * FISCAL_SCALE;
                    }

                    if sh_state > 0.0 {
                        let st_worker = sh_state * coop_worker_share;
                        let st_pool = sh_state * 0.15;
                        let st_treas = (sh_state - st_worker - st_pool).max(0.0);
                        if st_worker > 0.0 {
                            let pw = profit * st_worker;
                            prof_dividends[9] += pw * 0.4;
                            prof_dividends[10] += pw * 0.3;
                            prof_dividends[11] += pw * 0.3;
                        }
                        state.country_treasury[owner] += profit * st_treas * FISCAL_SCALE;
                        state.country_investment_pool[owner] +=
                            profit * st_pool * pool_mult * FISCAL_SCALE;
                    }

                    if sh_foreign > 0.0 {
                        let fc = state.bld_foreign_country[bi] as usize;
                        if fc < nc {
                            state.country_treasury[fc] += profit * sh_foreign * 0.65 * FISCAL_SCALE;
                            state.country_investment_pool[fc] +=
                                profit * sh_foreign * 0.35 * FISCAL_SCALE;
                        } else {
                            state.country_treasury[owner] += profit * sh_foreign * FISCAL_SCALE;
                        }
                    }
                }
            }
            active_start = active_end;

            let subsistence = state.state_pop_total[s].max(0.0) * 0.0005;
            let mon_gdp_mult = if state.has_any_monument {
                1.0 + state.state_monuments[s].state_gdp_pct
            } else {
                1.0
            };
            state.state_gdp[s] = (gdp_acc * mon_gdp_mult + subsistence).max(1.0);

            let tax_relief_decree = if state.state_decree[s] == 5 { 0.80 } else { 0.0 };
            let health_sol_bonus = state.bld_level[b_base + BLD_PRESS_HOSPITAL].max(0.0) * 0.35
                + cp.health_law_bonus
                + tax_relief_decree;

            let disp_over_cpi: [f32; 3] = [
                cp.disp_num[0] / cpi0.clamp(0.45, 2.2),
                cp.disp_num[1] / cpi1.clamp(0.45, 2.2),
                cp.disp_num[2] / cpi2.clamp(0.45, 2.2),
            ];

            for p in 0..PROFESSION_COUNT {
                let pi = sp_base + p;
                let workers = prof_workers[p];
                let avg_wage = if workers > 1.0 {
                    PROFESSIONS[p].base_wage
                } else {
                    PROFESSIONS[p].base_wage * 0.65
                };
                let new_wage = (0.75 * state.pop_wage[pi] + 0.25 * avg_wage).clamp(0.25, 25.0);
                state.pop_wage[pi] = new_wage;

                let count_k = (state.pop_count[pi] * 0.001).max(1.0);
                let div_per_1k = prof_dividends[p] / count_k;
                let wealth = (state.pop_wealth[pi] * 0.96 + (avg_wage * 0.2 + div_per_1k * 0.05))
                    .clamp(0.5, 200.0);
                state.pop_wealth[pi] = wealth;

                let st_idx = PROFESSIONS[p].stratum as usize;
                let target_sol =
                    ((new_wage * 5.6 + wealth * 0.11) * disp_over_cpi[st_idx] + health_sol_bonus)
                        .clamp(1.5, 28.0);
                state.pop_sol[pi] = (0.85 * state.pop_sol[pi] + 0.15 * target_sol).clamp(1.0, 28.0);
            }
        }
    });
}

/// On-demand per-state production/consumption row for Victoria 3 Goods Detail panel.
#[derive(Clone, Copy, Debug)]
pub struct GoodDetailStateRow {
    pub state_id: u16,
    pub amount: f32,
    pub local_price: f32,
}

/// On-demand query returning `(market_price, base_price, total_buy, total_sell, imported,
/// exported, avg_local_price, top_producers, top_consumers)` for a country & good.
/// Never called in the weekly hot loop.
pub fn collect_good_detail(
    state: &SimState,
    country_id: usize,
    good_id: usize,
) -> (
    f32,
    f32,
    f32,
    f32,
    f32,
    f32,
    f32,
    Vec<GoodDetailStateRow>,
    Vec<GoodDetailStateRow>,
) {
    if country_id >= state.n_countries || good_id >= GOOD_COUNT {
        return (0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, Vec::new(), Vec::new());
    }
    let mi = SimState::mkt_idx(country_id, good_id);
    let base_price = GOODS[good_id].base_price;
    let market_price = clamp_price(state.mkt_price[mi], good_id);
    let total_buy = state.mkt_demand[mi].max(0.0);
    let total_sell = state.mkt_supply[mi].max(0.0);
    let imported = state.mkt_imported[mi].max(0.0);
    let exported = state.mkt_exported[mi].max(0.0);

    let cid = country_id as i32;
    let tech = state.country_tech_level[country_id];
    let c_laws = country_laws_arr(state, country_id);

    let mut producers: Vec<GoodDetailStateRow> = Vec::new();
    let mut consumers: Vec<GoodDetailStateRow> = Vec::new();
    let mut local_price_sum = 0.0f32;
    let mut owned_cnt = 0u32;

    for s in 0..state.n_states {
        if state.state_owner[s] != cid {
            continue;
        }
        owned_cnt += 1;
        let access = state.state_market_access[s].clamp(0.05, 1.0);
        let dev_mult = (1.0 - 0.55 * state.state_devastation[s].clamp(0.0, 1.0)).max(0.25);
        let lit = state.state_avg_lit[s].clamp(0.02, 1.0);
        let urban_lvl = state.bld_level[SimState::bld_idx(s, BLD_URBAN_MARKET)].max(0.0);
        let eos_cap = (0.15 + 0.03 * urban_lvl + 0.05 * tech as f32).min(0.50);

        let mut ls = 0.0f32;
        let mut ld = 0.0f32;

        for b in 0..BUILDING_COUNT {
            let bi = SimState::bld_idx(s, b);
            let raw_level = state.bld_level[bi];
            if raw_level <= 0.001 {
                continue;
            }
            let def = &BUILDINGS[b];
            let eff_level = if def.resource_cap_idx < 6 {
                raw_level.min(state.state_res_caps[s * 6 + def.resource_cap_idx as usize].max(0.0))
            } else {
                raw_level
            };
            if eff_level <= 0.001 {
                continue;
            }
            let occ = state.bld_occupancy[bi].clamp(0.10, 1.0);
            let pm_idx = resolve_pm_idx(b, state.bld_pm[bi], tech);
            let pm = &def.pms[pm_idx];
            let eos_mult = 1.0 + ((eff_level - 1.0).max(0.0) * 0.02).min(eos_cap);
            let access_mult = 0.65 + 0.35 * access;
            let era_lit_mult = 1.0 + 0.12 * lit * pm_idx as f32;
            let law_bld_mult = law_building_output_mult(&c_laws, b);
            let throughput = eff_level * occ * eos_mult * dev_mult * access_mult * era_lit_mult * law_bld_mult;

            let gmask = state.country_good_mask[country_id];
            let fam = EXTRACTION_FAMILY[b];
            for out in pm.outputs {
                let og = out.good_id as usize;
                if (gmask & (1u128 << og)) == 0 {
                    continue;
                }
                if !fam.is_empty() && fam[0] as usize == og {
                    let mut wsum = 0.0f32;
                    let mut target_w = 0.0f32;
                    for &fg in fam {
                        let fgu = fg as usize;
                        if (gmask & (1u128 << fgu)) != 0 {
                            let w = state.state_good_endow[s * GOOD_COUNT + fgu].max(0.0);
                            wsum += w;
                            if fgu == good_id {
                                target_w = w;
                            }
                        }
                    }
                    if wsum > 0.001 && target_w > 0.0 {
                        ls += out.amount * throughput * (target_w / wsum);
                    } else if og == good_id {
                        ls += out.amount * throughput;
                    }
                } else if og == good_id {
                    ls += out.amount * throughput;
                }
            }
            for inp in pm.inputs {
                if inp.good_id as usize == good_id && (gmask & (1u128 << good_id)) != 0 {
                    ld += inp.amount * throughput;
                }
            }
        }

        // Pop consumption demand (honoring era-gated goods & 6 Need Baskets).
        if good_unlocked(good_id, tech) {
            let bk = GOODS[good_id].basket as usize;
            if bk < BASKET_COUNT {
                let members = BASKET_MEMBERS[bk];
                let mut w_tot = 0.0f32;
                let mut g_w = 0.0f32;
                for m in members {
                    let mg = m.good_id as usize;
                    if good_unlocked(mg, tech) {
                        w_tot += m.weight;
                        if mg == good_id {
                            g_w = m.weight;
                        }
                    }
                }
                if w_tot > 0.0001 && g_w > 0.0 {
                    let mem_share = g_w / w_tot;
                    for p in 0..PROFESSION_COUNT {
                        let pi = SimState::pop_idx(s, p);
                        let count = state.pop_count[pi].max(0.0);
                        if count <= 0.1 {
                            continue;
                        }
                        let stratum = PROFESSIONS[p].stratum as usize;
                        let bk_share = BASKET_STRATUM_SHARE[bk][stratum];
                        if bk_share <= 0.0 {
                            continue;
                        }
                        let stratum_spend = match stratum {
                            0 => 0.55,
                            1 => 1.35,
                            _ => 3.40,
                        };
                        let sol_mult = (0.5 + 0.5 * (state.pop_sol[pi] / 10.0)).clamp(0.4, 2.5);
                        let basket_value = (count / 1000.0) * stratum_spend * sol_mult;
                        ld += basket_value * bk_share * mem_share * (20.0 / base_price);
                    }
                }
            }
        }

        let local_price = if ls < 0.01 && ld < 0.01 {
            market_price
        } else {
            let local_eq = v3_price(ld, ls, good_id);
            clamp_price(access * market_price + (1.0 - access) * local_eq, good_id)
        };
        local_price_sum += local_price;

        if ls > 0.01 {
            producers.push(GoodDetailStateRow {
                state_id: s as u16,
                amount: ls,
                local_price,
            });
        }
        if ld > 0.01 {
            consumers.push(GoodDetailStateRow {
                state_id: s as u16,
                amount: ld,
                local_price,
            });
        }
    }

    producers.sort_by(|a, b| b.amount.partial_cmp(&a.amount).unwrap_or(std::cmp::Ordering::Equal));
    consumers.sort_by(|a, b| b.amount.partial_cmp(&a.amount).unwrap_or(std::cmp::Ordering::Equal));
    producers.truncate(8);
    consumers.truncate(8);

    let avg_local_price = if owned_cnt > 0 {
        local_price_sum / owned_cnt as f32
    } else {
        market_price
    };

    (
        market_price,
        base_price,
        total_buy,
        total_sell,
        imported,
        exported,
        avg_local_price,
        producers,
        consumers,
    )
}

/// Computes live Build Lens ROI scores (`0..1` normalized) and eligibility mask (`0/1`)
/// into `state.export_lens` and `state.export_lens_elig` for `country_id` & `building_id`.
/// Returns `(min, max)` over the normalized buffer.
pub fn fill_build_lens_roi(
    state: &mut SimState,
    country_id: usize,
    building_id: usize,
) -> (f32, f32) {
    let ns = state.n_states;
    if state.export_lens.len() != ns {
        state.export_lens.resize(ns, 0.0);
    }
    if state.export_lens_elig.len() != ns {
        state.export_lens_elig.resize(ns, 0);
    }
    state.export_lens.fill(0.0);
    state.export_lens_elig.fill(0);

    if ns == 0 || country_id >= state.n_countries || building_id >= BUILDING_COUNT {
        return (0.0, 0.0);
    }

    let def = &BUILDINGS[building_id];
    let tech = state.country_tech_level[country_id];
    if def.pms[0].tech_req > tech {
        return (0.0, 0.0);
    }
    let pm = &def.pms[0];
    let cid = country_id as i32;

    let mut raw_min = f32::INFINITY;
    let mut raw_max = f32::NEG_INFINITY;
    let mut elig_count = 0usize;

    for s in 0..ns {
        if state.state_owner[s] != cid {
            continue;
        }
        if def.requires_coastal && state.state_coastal[s] == 0 {
            continue;
        }
        if def.requires_river && state.state_river[s] == 0 {
            continue;
        }
        let cur_lvl = state.bld_level[SimState::bld_idx(s, building_id)].max(0.0);
        if def.resource_cap_idx < 6 {
            let cap = state.state_res_caps[s * 6 + def.resource_cap_idx as usize].max(0.0);
            if cur_lvl + 0.01 >= cap {
                continue;
            }
        }

        state.export_lens_elig[s] = 1;
        elig_count += 1;

        let access = state.state_market_access[s].clamp(0.05, 1.0);
        let infra = state.state_infra[s].max(0.5);
        let used = state.state_infra_used[s].max(0.1);
        let infra_pressure = (used / infra).clamp(0.1, 3.0);
        let lit = state.state_avg_lit[s].clamp(0.02, 1.0);
        let unrest = state.state_unrest[s].clamp(0.0, 1.0);

        let raw_score = if building_id < 15 {
            // Extraction & Industry: expected marginal profit / construction cost.
            let mut rev = 0.0f32;
            let mut scarcity_boost = 1.0f32;
            for out in pm.outputs {
                let g = out.good_id as usize;
                let p = clamp_price(state.mkt_price[SimState::mkt_idx(country_id, g)], g);
                rev += out.amount * p;
                scarcity_boost = scarcity_boost.max(p / GOODS[g].base_price);
            }
            let mut cost = def.base_upkeep;
            for inp in pm.inputs {
                let g = inp.good_id as usize;
                cost += inp.amount * clamp_price(state.mkt_price[SimState::mkt_idx(country_id, g)], g);
            }
            for wf in pm.workforce {
                cost += wf.workers * (PROFESSIONS[wf.profession_id as usize].base_wage / 10.0);
            }
            let roi = ((rev - cost) / def.construction_cost.max(1.0))
                * (0.65 + 0.35 * access)
                * scarcity_boost;
            roi.max(0.02)
        } else if building_id <= 18 {
            // Logistics: prioritize infrastructure deficits, isolated provinces, harbors/rivers.
            let harbor_b = if building_id == 16 {
                state.state_harbor[s].max(0.2) * 1.6
            } else {
                0.0
            };
            let river_b = if building_id == 17 { 0.8 } else { 0.0 };
            let rail_b = if building_id == 18 { 0.4 + infra_pressure * 0.5 } else { 0.0 };
            (infra_pressure * 1.2 + (1.0 - access) * 2.0 + harbor_b + river_b + rail_b).max(0.1)
        } else if building_id <= 22 {
            // Commerce: hubs with trade volume, ports, access, and literacy.
            let trade_b = (state.state_trade_vol[s] / 40.0).min(2.0);
            let port_b = state.bld_level[SimState::bld_idx(s, 16)] * 0.25;
            (0.4 + trade_b + port_b + access * 0.8 + lit * 0.7).max(0.1)
        } else {
            // Civic: admin deficit, literacy push, unrest/health relief, military posture.
            match building_id {
                23 => {
                    let b_def = (-state.country_bureaucracy[country_id]).max(0.0) / 25.0;
                    (0.5 + b_def + state.state_pop_total[s] / 250_000.0).max(0.1)
                }
                24 => (0.4 + (1.0 - lit) * 0.8 + lit * 0.6 + state.state_pop_total[s] / 300_000.0).max(0.1),
                26 => (0.4 + unrest * 1.8 + (1.0 - lit) * 0.5).max(0.1),
                _ => (0.4 + state.state_pop_total[s] / 250_000.0).max(0.1),
            }
        };

        let val = if raw_score.is_finite() { raw_score } else { 0.05 };
        state.export_lens[s] = val;
        if val < raw_min {
            raw_min = val;
        }
        if val > raw_max {
            raw_max = val;
        }
    }

    if elig_count == 0 {
        return (0.0, 0.0);
    }

    let span = raw_max - raw_min;
    for s in 0..ns {
        if state.export_lens_elig[s] != 0 {
            let norm = if span > 1e-4 {
                0.08 + 0.92 * ((state.export_lens[s] - raw_min) / span).clamp(0.0, 1.0)
            } else {
                1.0
            };
            state.export_lens[s] = norm;
        }
    }
    (0.0, 1.0)
}

/// Returns `(primary_issue_code, suggested_building_id, market_access, infra_balance, qual_ratio)`
/// for nested tooltip bottleneck diagnostics.
/// Issue codes: `0=balanced, 1=low_infrastructure, 2=isolated_market, 3=low_qualifications,
///               4=input_shortage, 5=war_devastation`.
pub fn state_market_bottleneck(state: &SimState, state_id: usize) -> (u8, u8, f32, f32, f32) {
    if state_id >= state.n_states {
        return (0, 15, 0.5, 0.0, 1.0);
    }
    let access = state.state_market_access[state_id].clamp(0.0, 1.0);
    let infra_balance = state.state_infra[state_id] - state.state_infra_used[state_id];
    let lit = state.state_avg_lit[state_id].clamp(0.02, 1.0);
    let dev = state.state_devastation[state_id].clamp(0.0, 1.0);
    let qual_ratio = (lit * 1.45).clamp(0.1, 1.0);

    let owner = state.state_owner[state_id];
    let has_shortage = if owner >= 0 && (owner as usize) < state.n_countries {
        let c = owner as usize;
        let mut worst = 1.0f32;
        for g in 0..GOOD_COUNT {
            let ratio = state.mkt_price[SimState::mkt_idx(c, g)] / GOODS[g].base_price;
            if ratio > worst {
                worst = ratio;
            }
        }
        worst >= 1.50
    } else {
        false
    };

    let (code, sug) = if dev >= 0.25 {
        (5, 26) // devastation -> press/hospital relief
    } else if infra_balance < -1.0 {
        let b = if state.state_coastal[state_id] != 0 {
            16 // Port
        } else if state.state_river[state_id] > 0 {
            17 // Canal
        } else {
            15 // Road Depot
        };
        (1, b)
    } else if access < 0.58 {
        let b = if state.state_coastal[state_id] != 0 { 16 } else { 15 };
        (2, b)
    } else if qual_ratio < 0.45 {
        (3, 24) // University
    } else if has_shortage {
        (4, 20) // Warehouse / Entrepôt
    } else {
        (0, 19) // Balanced -> Urban Market
    };

    (code, sug, access, infra_balance, qual_ratio)
}

/// Advances active construction queues using national construction points and investment pool.
pub fn tick_construction_week(state: &mut SimState) {
    let nc = state.n_countries;
    let ns = state.n_states;
    if nc == 0 || ns == 0 {
        return;
    }

    // Recompute national construction point capacity in a SINGLE O(ns + nc) pass.
    // Lower flat base + per-state base prevents 1-state minors from outbuilding 50-state empires per capita.
    for c in 0..nc {
        state.country_construction_pts[c] = 2.5 + state.country_tech_level[c] as f32 * 2.5;
    }
    for s in 0..ns {
        let owner = state.state_owner[s];
        if owner < 0 || owner as usize >= nc {
            continue;
        }
        let c = owner as usize;
        let b_base = s * BUILDING_COUNT;
        state.country_construction_pts[c] += 0.45
            + state.bld_level[b_base + BLD_ROAD_DEPOT] * 1.2
            + state.bld_level[b_base + BLD_URBAN_MARKET] * 0.8
            + state.bld_level[b_base + BLD_TOOL_WORKS] * 1.0
            + state.bld_level[b_base + BLD_STEEL_FOUNDRY] * 1.4;
    }
    for c in 0..nc {
        let scale = 0.6 + 0.4 * state.country_infra_scale[c].clamp(0.4, 1.8);
        let comeback_const = if state.country_comeback_weeks.get(c).copied().unwrap_or(0) > 0 {
            1.12
        } else {
            1.0
        };
        state.country_construction_pts[c] =
            (state.country_construction_pts[c] * scale * comeback_const).clamp(2.0, 600.0);
    }

    if state.construction_queue.is_empty() {
        return;
    }

    SCRATCH.with(|cell| {
        let mut sc = cell.borrow_mut();
        if sc.const_rem_pub.len() != nc {
            sc.const_rem_pub.resize(nc, 0.0);
            sc.const_rem_priv.resize(nc, 0.0);
        }
        sc.const_completed.clear();
        for c in 0..nc {
            let laws = country_laws_arr(state, c);
            let law_fx = aggregate_law_effects(&laws);
            let is_cmd = crate::catalog::is_command_economy(laws[2]);
            let pub_share = if is_cmd {
                1.0
            } else {
                (0.35 + law_fx.state_construction_share).clamp(0.15, 0.90)
            };
            let total = state.country_construction_pts[c];
            sc.const_rem_pub[c] = total * pub_share;
            sc.const_rem_priv[c] = total * (1.0 - pub_share);
            if c < state.country_plan_mat_cov.len() {
                state.country_plan_mat_cov[c] = 1.0;
            }
        }

        // Compute physical construction material coverage for Command Economy direct allocation builds.
        for c in 0..nc {
            if !crate::catalog::is_command_economy(state.country_laws[SimState::law_idx(c, 2)]) {
                continue;
            }
            let gmask = state.country_good_mask[c];
            let mut need_tot = 0.0f32;
            let mut cov_tot = 0.0f32;
            let c_off = c * GOOD_COUNT;
            for item in &state.construction_queue {
                if item.country_id as usize != c {
                    continue;
                }
                let base = (item.target_levels as f32).max(1.0);
                for m in crate::catalog::building_construction_materials(item.building_id as usize) {
                    let g = m.good_id as usize;
                    if (gmask & (1u128 << g)) == 0 {
                        continue;
                    }
                    let need = m.amount * base;
                    let avail = state.mkt_supply[c_off + g].max(0.0) + state.mkt_stockpile[c_off + g].max(0.0) * 0.25;
                    let dem = state.mkt_demand[c_off + g].max(need).max(0.1);
                    let ratio = (avail / dem).clamp(0.25, 1.0);
                    need_tot += need;
                    cov_tot += need * ratio;
                }
            }
            if c < state.country_plan_mat_cov.len() {
                state.country_plan_mat_cov[c] = if need_tot > 0.01 {
                    (cov_tot / need_tot).clamp(0.25, 1.0)
                } else {
                    1.0
                };
            }
        }

        let mut dirtied_logistics = false;

        for pass in 0..2 {
            let mut i = 0usize;
            while i < state.construction_queue.len() {
                let mut item = state.construction_queue[i];
                let c = item.country_id as usize;
                let s = item.state_id as usize;
                if c >= nc || s >= ns || item.target_levels == 0 || item.total_cost <= 0.0 {
                    state.construction_queue.remove(i);
                    continue;
                }

                let is_cmd = crate::catalog::is_command_economy(state.country_laws[SimState::law_idx(c, 2)]);
                if is_cmd {
                    item.from_private = false;
                }

                let avail_pts = if pass == 0 {
                    if item.from_private {
                        sc.const_rem_priv[c]
                    } else {
                        sc.const_rem_pub[c]
                    }
                } else if item.from_private {
                    sc.const_rem_pub[c]
                } else {
                    sc.const_rem_priv[c]
                };

                if avail_pts <= 0.05 {
                    i += 1;
                    continue;
                }

                let needed = (item.total_cost - item.progress).max(0.0);
                let mut spend = avail_pts.min(needed).min(30.0);

                if is_cmd {
                    // Direct material-backed state construction: £0 cash required, throttled strictly by physical material coverage!
                    let mat_cov = state.country_plan_mat_cov.get(c).copied().unwrap_or(1.0).clamp(0.25, 1.0);
                    spend *= mat_cov;
                } else if item.from_private {
                    let avail_pool_pts =
                        (state.country_investment_pool[c].max(0.0)) / CASH_PER_CONST_PT;
                    spend = spend.min(avail_pool_pts);
                    state.country_investment_pool[c] -= spend * CASH_PER_CONST_PT;
                } else {
                    let headroom_pts = (state.country_treasury[c] + state.country_credit_limit[c]
                        - state.country_debt[c])
                        .max(0.0)
                        / CASH_PER_CONST_PT;
                    spend = spend.min(headroom_pts);
                    state.country_treasury[c] -= spend * CASH_PER_CONST_PT;
                    if state.country_treasury[c] < 0.0 {
                        state.country_debt[c] += -state.country_treasury[c];
                        state.country_treasury[c] = 0.0;
                    }
                }

                if spend > 0.0 {
                    item.progress += spend;
                    let use_priv =
                        (pass == 0 && item.from_private) || (pass == 1 && !item.from_private);
                    if use_priv {
                        sc.const_rem_priv[c] = (sc.const_rem_priv[c] - spend).max(0.0);
                    } else {
                        sc.const_rem_pub[c] = (sc.const_rem_pub[c] - spend).max(0.0);
                    }
                }

                if item.progress + 1e-3 >= item.total_cost {
                    let bi = SimState::bld_idx(s, item.building_id as usize);
                    let old_lvl = state.bld_level[bi].max(0.0);
                    let added = item.target_levels as f32;
                    let econ_law = state.country_laws[SimState::law_idx(c, 2)];
                    let add_shares = if item.from_private {
                        private_build_ownership(item.building_id as usize, econ_law)
                    } else {
                        [0.0, 0.0, 0.0, 1.0, 0.0]
                    };
                    state.blend_building_ownership(bi, old_lvl, added, add_shares, None);
                    state.bld_level[bi] = old_lvl + added;
                    state.bld_occupancy[bi] = state.bld_occupancy[bi].max(0.35);
                    if matches!(item.building_id, 15..=19) {
                        dirtied_logistics = true;
                    }
                    sc.const_completed.push((
                        item.country_id,
                        item.state_id,
                        item.building_id,
                        item.target_levels,
                    ));
                    state.construction_queue.remove(i);
                } else {
                    state.construction_queue[i] = item;
                    i += 1;
                }
            }
        }

        for idx in 0..sc.const_completed.len() {
            let (cid, sid, bid, _) = sc.const_completed[idx];
            push_notification(state, 0, 100 + bid as u16, cid as i16, sid as i16);
        }

        if dirtied_logistics {
            logistics::mark_dirty(state);
        }
    });
}

/// Updates monthly pop growth, literacy drift, occupational mobility, and unrest.
pub fn tick_pops_month(state: &mut SimState) {
    let ns = state.n_states;
    let nc = state.n_countries;
    if ns == 0 || nc == 0 {
        return;
    }

    SCRATCH.with(|cell| {
        let mut sc = cell.borrow_mut();
        if sc.country_law_fx.len() != nc {
            let zero_fx = aggregate_law_effects(&[0u8; LAW_CATEGORY_COUNT]);
            sc.country_law_fx.resize(nc, zero_fx);
        }
        for c in 0..nc {
            let laws = country_laws_arr(state, c);
            sc.country_law_fx[c] = aggregate_law_effects(&laws);
        }

        for s in 0..ns {
            let owner_i32 = state.state_owner[s];
            if owner_i32 < 0 || owner_i32 as usize >= nc {
                continue;
            }
            let owner = owner_i32 as usize;
            let law_fx = sc.country_law_fx[owner];
            let mobility = (1.0 + law_fx.mobility_mod).clamp(0.25, 1.8);

            let b_base = s * BUILDING_COUNT;
            let health_lvl = state.bld_level[b_base + BLD_PRESS_HOSPITAL].max(0.0);
            let univ_lvl = state.bld_level[b_base + BLD_UNIVERSITY].max(0.0);
            let dev = state.state_devastation[s].clamp(0.0, 1.0);
            let inflation = state.country_inflation[owner].clamp(-0.05, 0.30);
            let edu_law = state.country_laws[SimState::law_idx(owner, 12)] as f32;
            let relief_law = state.country_laws[SimState::law_idx(owner, 14)] as f32;
            let inst = state.country_institutions[owner];
            let decree = state.state_decree[s];

            let mon_lit = if state.has_any_monument {
                state.state_monuments[s].literacy_gain
            } else {
                0.0
            };
            let decree_lit_bonus = if decree == 4 { 0.08 } else { 0.0 };
            let lit_target_boost = (law_fx.literacy_mod
                + 0.03 * univ_lvl
                + 0.02 * health_lvl
                + 0.04 * edu_law
                + 0.03 * inst[0] as f32
                + decree_lit_bonus
                + mon_lit)
                .clamp(-0.15, 0.55);
            let lit_rate = (0.012 + 0.004 * univ_lvl + 0.003 * health_lvl + 0.002 * inst[0] as f32)
                * if decree == 4 { 1.20 } else { 1.0 };
            let decree_unrest_mod = match decree {
                3 => -0.12, // Martial Law
                5 => -0.08, // Tax Relief
                _ => 0.0,
            };
            let unrest_const = 0.30
                + 0.45 * dev
                + 0.90 * inflation.max(0.0)
                - 0.02 * health_lvl
                - 0.60 * law_fx.welfare_cost
                - 0.025 * inst[2] as f32
                + decree_unrest_mod;

            // Historical demographic transition: ~4.0x-5.5x European growth over 1667-1936,
            // peaking around SoL 11-13, tapering cleanly in affluent industrialized realms.
            let health_growth_bonus =
                health_lvl * 0.00005 + relief_law * 0.00004 + inst[1] as f32 * 0.00004;
            let grain_ratio = (state.mkt_price[SimState::mkt_idx(owner, GOOD_GRAIN)]
                / GOODS[GOOD_GRAIN].base_price)
                .clamp(0.5, 2.5);
            let grain_mult = if grain_ratio > 1.15 {
                (1.0 - (grain_ratio - 1.15) * 0.85).clamp(0.35, 1.0)
            } else {
                1.0
            };
            let famine_drag = if grain_ratio > 1.75 {
                (grain_ratio - 1.75) * 0.0012
            } else {
                0.0
            };

            let p_base = s * PROFESSION_COUNT;
            for p in 0..PROFESSION_COUNT {
                let pi = p_base + p;
                let sol = state.pop_sol[pi];
                let growth = if sol >= 5.0 {
                    let base_g = if sol <= 12.0 {
                        0.00032 + (sol - 5.0) * 0.000058
                    } else {
                        (0.000726 - (sol - 12.0) * 0.000052).max(0.00018)
                    };
                    (base_g + health_growth_bonus) * grain_mult - famine_drag - dev * 0.0030
                } else {
                    -0.0008 * (5.0 - sol).min(4.0) * 0.25 - famine_drag - dev * 0.0038
                };
                state.pop_count[pi] = (state.pop_count[pi] * (1.0 + growth)).max(0.0);

                let lit_target = (PROFESSIONS[p].literacy_drift + lit_target_boost).clamp(0.02, 0.99);
                state.pop_literacy[pi] =
                    (state.pop_literacy[pi] + (lit_target - state.pop_literacy[pi]) * lit_rate)
                        .clamp(0.02, 0.99);

                let unrest_target = (unrest_const - 0.028 * sol).clamp(0.01, 0.95);
                state.pop_unrest[pi] =
                    (0.88 * state.pop_unrest[pi] + 0.12 * unrest_target).clamp(0.0, 1.0);
            }

            let flow_frac = 0.0015 * mobility * state.state_avg_lit[s].clamp(0.05, 1.0);
            let peasants_i = p_base + 10;
            let laborers_i = p_base + 11;
            let machinists_i = p_base + 9;
            let clerks_i = p_base + 8;
            let artisans_i = p_base + 7;

            let shift_lab = state.pop_count[laborers_i] * flow_frac;
            state.pop_count[laborers_i] -= shift_lab;
            state.pop_count[machinists_i] += shift_lab * 0.6;
            state.pop_count[clerks_i] += shift_lab * 0.4;

            let shift_peas = state.pop_count[peasants_i] * (flow_frac * 0.5);
            state.pop_count[peasants_i] -= shift_peas;
            state.pop_count[artisans_i] += shift_peas * 0.5;
            state.pop_count[laborers_i] += shift_peas * 0.5;
        }
    });

    recompute_aggregates(state);
    // Avoid forcing full 220-country Dijkstra rebuild every month purely from ~0.04% pop drift;
    // logistics still marks dirty immediately on construction, owner changes, wars, embargoes, decrees, and institutions.
}

/// Read-only recomputation of `state.state_gdp` from live buildings, endowments, prices,
/// and modifiers without mutating treasury, investment pools, pops, or RNG.
/// Used only as a fallback when loading legacy saves lacking the `V9R1` sub-trailer.
pub fn recompute_state_gdp_readonly(state: &mut SimState) {
    let ns = state.n_states;
    let nc = state.n_countries;
    if ns == 0 || nc == 0 {
        return;
    }

    for s in 0..ns {
        let mut pop_sum = 0.0f32;
        for p in 0..PROFESSION_COUNT {
            pop_sum += state.pop_count[SimState::pop_idx(s, p)].max(0.0);
        }
        state.state_pop_total[s] = pop_sum;

        let owner_i32 = state.state_owner[s];
        if owner_i32 < 0 || owner_i32 as usize >= nc {
            state.state_gdp[s] = 1.0;
            continue;
        }
        let owner = owner_i32 as usize;
        let tech = state.country_tech_level[owner];
        let gmask = good_mask_for_tech(tech);
        let laws = country_laws_arr(state, owner);
        let access = state.state_market_access[s].clamp(0.05, 1.0);
        let dev_mult = (1.0 - 0.55 * state.state_devastation[s].clamp(0.0, 1.0)).max(0.25);
        let lit = state.state_avg_lit[s].clamp(0.02, 1.0);
        let access_mult = 0.65 + 0.35 * access;
        let service_base = dev_mult * access_mult * 0.55;
        let decree_prod_mult = if state.state_decree[s] == 2 { 1.12 } else { 1.0 };
        let comeback_prod_mult = if state.country_comeback_weeks.get(owner).copied().unwrap_or(0) > 0 {
            1.06
        } else {
            1.0
        };
        let base_mult = dev_mult * access_mult * decree_prod_mult * comeback_prod_mult;
        let tech_ind_mult = match tech {
            0 => 1.00f32,
            1 => 1.14,
            2 => 1.32,
            3 => 1.64,
            4 => 2.08,
            5 => 2.62,
            _ => 3.30,
        };
        let tech_svc_mult = 1.0 + tech as f32 * 0.08;
        let urban_lvl = state.bld_level[s * BUILDING_COUNT + BLD_URBAN_MARKET].max(0.0);
        let eos_cap = (0.15 + 0.03 * urban_lvl + 0.05 * tech as f32).min(0.50);

        let b_base = s * BUILDING_COUNT;
        let s_g_off = s * GOOD_COUNT;
        let o_g_off = owner * GOOD_COUNT;
        let nat = &state.mkt_price[o_g_off..o_g_off + GOOD_COUNT];
        let endow_slice = &state.state_good_endow[s_g_off..s_g_off + GOOD_COUNT];

        let mut gdp_acc = 0.0f32;
        for b in 0..BUILDING_COUNT {
            let bi = b_base + b;
            let raw_level = state.bld_level[bi];
            if raw_level <= 0.001 {
                continue;
            }
            let def = &BUILDINGS[b];
            let eff_level = if def.resource_cap_idx < 6 {
                raw_level.min(state.state_res_caps[s * 6 + def.resource_cap_idx as usize].max(0.0))
            } else {
                raw_level
            };
            if eff_level <= 0.001 {
                continue;
            }
            let pm_idx = resolve_pm_idx(b, state.bld_pm[bi], tech);
            let pm = &def.pms[pm_idx];
            let occ = state.bld_occupancy[bi].clamp(0.10, 1.0);
            let eos_mult = 1.0 + ((eff_level - 1.0).max(0.0) * 0.02).min(eos_cap);
            let tech_prod_mult = if b < 15 { tech_ind_mult } else { tech_svc_mult };
            let era_lit_mult = 1.0 + 0.18 * lit * pm_idx as f32;
            let throughput = eff_level
                * occ
                * eos_mult
                * base_mult
                * era_lit_mult
                * tech_prod_mult
                * law_building_output_mult(&laws, b);

            if b < 15 {
                let fam = if b < 5 { EXTRACTION_FAMILY[b] } else { &[] };
                let mut rev_unit = 0.0f32;
                for out in pm.outputs {
                    let g = out.good_id as usize;
                    if (gmask & (1u128 << g)) == 0 {
                        continue;
                    }
                    if !fam.is_empty() && fam[0] as usize == g {
                        let mut wsum = 0.0f32;
                        let mut fam_rev = 0.0f32;
                        for &fg in fam {
                            let fgu = fg as usize;
                            if (gmask & (1u128 << fgu)) != 0 {
                                let w = endow_slice[fgu].max(0.0);
                                if w > 0.0 {
                                    wsum += w;
                                    fam_rev += w * clamp_price(nat[fgu], fgu);
                                }
                            }
                        }
                        if wsum > 0.001 {
                            rev_unit += out.amount * (fam_rev / wsum);
                        } else {
                            rev_unit += out.amount * clamp_price(nat[g], g);
                        }
                    } else {
                        rev_unit += out.amount * clamp_price(nat[g], g);
                    }
                }
                let mut inp_unit = 0.0f32;
                for inp in pm.inputs {
                    let g = inp.good_id as usize;
                    if (gmask & (1u128 << g)) != 0 {
                        inp_unit += inp.amount * clamp_price(nat[g], g);
                    }
                }
                let va = ((rev_unit - inp_unit) * throughput).max(0.0);
                if va.is_finite() {
                    gdp_acc += va;
                }
            } else {
                let per_eff = SERVICE_VA_PER_EFF[b];
                if per_eff > 0.0 {
                    let sva = eff_level * occ * pm.effect_value * per_eff * service_base;
                    if sva.is_finite() {
                        gdp_acc += sva;
                    }
                }
            }
        }

        let subsistence = pop_sum * 0.0005;
        let mon_gdp_mult = if state.has_any_monument {
            1.0 + state.state_monuments[s].state_gdp_pct
        } else {
            1.0
        };
        let sgdp = gdp_acc * mon_gdp_mult + subsistence;
        state.state_gdp[s] = if sgdp.is_finite() { sgdp.max(1.0) } else { 1.0 };
    }
}

/// Recomputes aggregate state and national GDP, SoL, literacy, and population metrics.
pub fn recompute_aggregates(state: &mut SimState) {
    let ns = state.n_states;
    let nc = state.n_countries;

    state.country_gdp.fill(0.0);
    state.country_pop.fill(0.0);
    state.country_sol.fill(0.0);
    state.country_literacy.fill(0.0);
    state.country_avg_access.fill(0.0);

    for s in 0..ns {
        let mut pop_sum = 0.0f32;
        let mut sol_sum = 0.0f32;
        let mut lit_sum = 0.0f32;
        let mut unr_sum = 0.0f32;
        for p in 0..PROFESSION_COUNT {
            let pi = SimState::pop_idx(s, p);
            let cnt = state.pop_count[pi].max(0.0);
            pop_sum += cnt;
            sol_sum += cnt * state.pop_sol[pi];
            lit_sum += cnt * state.pop_literacy[pi];
            unr_sum += cnt * state.pop_unrest[pi];
        }
        state.state_pop_total[s] = pop_sum;
        if pop_sum > 0.0 {
            state.state_avg_sol[s] = (sol_sum / pop_sum).clamp(1.0, 28.0);
            state.state_avg_lit[s] = (lit_sum / pop_sum).clamp(0.02, 0.99);
            state.state_unrest[s] = (unr_sum / pop_sum).clamp(0.0, 1.0);
        }

        let owner = state.state_owner[s];
        if owner >= 0 && (owner as usize) < nc {
            let c = owner as usize;
            let gdp = if state.state_gdp[s].is_finite() {
                state.state_gdp[s].max(0.0)
            } else {
                0.0
            };
            state.country_gdp[c] += gdp;
            state.country_pop[c] += pop_sum;
            state.country_sol[c] += state.state_avg_sol[s] * pop_sum;
            state.country_literacy[c] += state.state_avg_lit[s] * pop_sum;
            state.country_avg_access[c] += state.state_market_access[s] * pop_sum;
        }
    }

    for c in 0..nc {
        let p = state.country_pop[c];
        if p > 0.0 {
            state.country_sol[c] = (state.country_sol[c] / p).clamp(1.0, 28.0);
            state.country_literacy[c] = (state.country_literacy[c] / p).clamp(0.02, 0.99);
            state.country_avg_access[c] = (state.country_avg_access[c] / p).clamp(0.05, 1.0);
        } else {
            state.country_sol[c] = 8.0;
            state.country_literacy[c] = 0.25;
            state.country_avg_access[c] = 0.5;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::catalog::{BLD_GRAIN_FARM, BLD_TEXTILE_MILL, GOOD_CLOTHES, GOOD_GRAIN};
    use crate::state::ConstructionItem;

    fn seed_test_state() -> SimState {
        let mut st = SimState::new(2, 2, 123);
        st.state_owner = vec![0, 1];
        st.country_capital_state = vec![0, 1];
        for s in 0..2 {
            st.pop_count[SimState::pop_idx(s, 0)] = 2_000.0;
            st.pop_count[SimState::pop_idx(s, 1)] = 1_000.0;
            st.pop_count[SimState::pop_idx(s, 7)] = 10_000.0;
            st.pop_count[SimState::pop_idx(s, 10)] = 60_000.0;
            st.pop_count[SimState::pop_idx(s, 11)] = 30_000.0;
            st.bld_level[SimState::bld_idx(s, BLD_GRAIN_FARM)] = 2.0;
            st.bld_level[SimState::bld_idx(s, BLD_TEXTILE_MILL)] = 1.0;
            st.state_res_caps[s * 6] = 2.0; // cap grain farm at 2.0
        }
        recompute_aggregates(&mut st);
        st
    }

    #[test]
    fn prices_stay_strictly_bounded_and_finite() {
        let mut st = seed_test_state();
        // Force extreme oversupply in country 0 and huge shortage in country 1.
        st.bld_level[SimState::bld_idx(0, BLD_GRAIN_FARM)] = 20.0;
        st.state_res_caps[0] = 20.0;
        st.bld_level[SimState::bld_idx(1, BLD_GRAIN_FARM)] = 0.0;

        for _ in 0..10 {
            tick_economy_week(&mut st);
            for c in 0..2 {
                for g in 0..GOOD_COUNT {
                    let p = st.mkt_price[SimState::mkt_idx(c, g)];
                    let base = GOODS[g].base_price;
                    assert!(p.is_finite(), "Non-finite price for good {g}");
                    assert!(
                        p >= 0.25 * base - 1e-4 && p <= 1.75 * base + 1e-4,
                        "Price {p} out of bounds for good {g} (base {base})"
                    );
                }
            }
        }
        assert!(
            st.mkt_price[SimState::mkt_idx(0, GOOD_GRAIN)]
                < st.mkt_price[SimState::mkt_idx(1, GOOD_GRAIN)]
        );
        assert!(st.mkt_price[SimState::mkt_idx(0, GOOD_CLOTHES)].is_finite());
    }

    #[test]
    fn resource_cap_and_construction_completion() {
        let mut st = seed_test_state();
        st.bld_level[SimState::bld_idx(0, BLD_GRAIN_FARM)] = 10.0;
        st.state_res_caps[0] = 1.0;
        st.country_treasury[0] = 1000.0;
        st.construction_queue.push(ConstructionItem {
            country_id: 0,
            state_id: 0,
            building_id: BLD_ROAD_DEPOT as u8,
            target_levels: 1,
            progress: 138.0,
            total_cost: 140.0,
            from_private: false,
        });
        st.logistics_dirty = false;
        tick_construction_week(&mut st);
        assert!(st.construction_queue.is_empty());
        assert_eq!(st.bld_level[SimState::bld_idx(0, BLD_ROAD_DEPOT)], 1.0);
        assert!(st.logistics_dirty, "Completing road depot must mark logistics dirty");
    }

    #[test]
    fn economic_system_directs_dividends() {
        let mut st_lf = seed_test_state();
        st_lf.country_laws[SimState::law_idx(0, 2)] = 3; // Laissez-Faire
        seed_initial_building_ownership(&mut st_lf);
        let mut st_tr = seed_test_state();
        st_tr.country_laws[SimState::law_idx(0, 2)] = 0; // Traditionalism
        seed_initial_building_ownership(&mut st_tr);

        tick_economy_week(&mut st_lf);
        tick_economy_week(&mut st_tr);

        assert!(
            st_lf.country_investment_pool[0] > st_tr.country_investment_pool[0],
            "Laissez-Faire should grow private investment pool faster than Traditionalism"
        );
    }

    #[test]
    fn commercial_hub_gdp_per_capita_exceeds_agrarian_state() {
        let mut st = seed_test_state();
        st.bld_level[SimState::bld_idx(0, 16)] = 3.0; // Port Dock
        st.bld_level[SimState::bld_idx(0, 21)] = 3.0; // Bank & Exchange
        st.bld_level[SimState::bld_idx(0, 22)] = 2.0; // Trade Company
        st.bld_level[SimState::bld_idx(0, 19)] = 2.0; // Urban Market
        tick_economy_week(&mut st);

        let hub_pc = state_gdp_per_capita(&st, 0);
        let agr_pc = state_gdp_per_capita(&st, 1);
        assert!(hub_pc > agr_pc * 1.4, "hub {hub_pc} should strongly exceed agrarian {agr_pc}");
        assert!(hub_pc >= 2.0 && agr_pc >= 0.5, "readable display scale: hub={hub_pc}, agr={agr_pc}");
    }

    #[test]
    fn build_lens_roi_and_bottleneck_helpers() {
        let mut st = seed_test_state();
        st.state_coastal[0] = 1;
        st.state_coastal[1] = 0;
        let (_mn, mx) = fill_build_lens_roi(&mut st, 0, 16); // Port Dock
        assert_eq!(st.export_lens_elig[0], 1);
        assert_eq!(st.export_lens_elig[1], 0); // owned by country 1
        assert!(mx > 0.0 && st.export_lens[0] >= 0.08 && st.export_lens[0] <= 1.0);

        st.state_infra[0] = 2.0;
        st.state_infra_used[0] = 10.0;
        let (code, sug, _acc, bal, _q) = state_market_bottleneck(&st, 0);
        assert_eq!(code, 1); // low_infrastructure
        assert_eq!(sug, 16); // coastal -> Port Dock
        assert!(bal < -1.0);

        tick_economy_week(&mut st);
        let (mp, bp, buy, sell, _imp, _exp, avg_lp, prods, cons) =
            collect_good_detail(&st, 0, GOOD_GRAIN);
        assert!(mp.is_finite() && bp == GOODS[GOOD_GRAIN].base_price);
        assert!(buy > 0.0 && sell > 0.0 && avg_lp.is_finite());
        assert_eq!(prods.len(), 1);
        assert_eq!(cons.len(), 1);
    }
    #[test]
    fn build_groups_cost_monotonicity_and_command_economy_fx() {
        use crate::catalog::{BuildGroup, GOOD_WOOD, is_command_economy};
        use crate::trade;
        use crate::engine::{load_full_bytes, save_full_bytes};
        use crate::state::{EdgeKind, GraphEdge};

        // 1. All 27 buildings mapped cleanly into 4 groups; complex factories > raw/agri
        let mut counts = [0usize; 4];
        for b in &BUILDINGS {
            counts[b.build_group as usize] += 1;
            assert!(b.complexity_tier >= 1 && b.complexity_tier <= 5);
        }
        assert_eq!(counts[BuildGroup::Infrastructure as usize], 13);
        assert_eq!(counts[BuildGroup::Agriculture as usize], 2);
        assert_eq!(counts[BuildGroup::RawResources as usize], 4);
        assert_eq!(counts[BuildGroup::RefinedResources as usize], 8);
        assert!(BUILDINGS[13].construction_cost > BUILDINGS[10].construction_cost); // Arsenal > Steel
        assert!(BUILDINGS[10].construction_cost > BUILDINGS[9].construction_cost);  // Steel > Tools
        assert!(BUILDINGS[9].construction_cost > BUILDINGS[6].construction_cost);   // Tools > Sawmill
        assert!(BUILDINGS[6].construction_cost > BUILDINGS[0].construction_cost);   // Sawmill > Grain Farm

        // 2. Command Economy builds with £0 domestic treasury!
        let mut st = seed_test_state();
        st.country_laws[SimState::law_idx(0, 2)] = 4; // State-Directed / Command Economy
        assert!(is_command_economy(st.country_laws[SimState::law_idx(0, 2)]));
        st.country_treasury[0] = 0.0;
        st.country_debt[0] = 0.0;
        st.country_investment_pool[0] = 0.0;
        st.country_fx_reserve[0] = 0.0;
        st.mkt_supply[SimState::mkt_idx(0, GOOD_WOOD)] = 100.0;
        st.mkt_demand[SimState::mkt_idx(0, GOOD_WOOD)] = 10.0;
        st.construction_queue.push(ConstructionItem {
            country_id: 0,
            state_id: 0,
            building_id: BLD_ROAD_DEPOT as u8,
            target_levels: 1,
            progress: 0.0,
            total_cost: BUILDINGS[BLD_ROAD_DEPOT].construction_cost,
            from_private: true, // must be folded into State Plan lane
        });
        tick_construction_week(&mut st);
        assert!(st.construction_queue[0].progress > 0.0, "Command Economy must build with £0 cash");
        assert_eq!(st.country_treasury[0], 0.0);
        assert_eq!(st.country_debt[0], 0.0);

        // 3. FX Trade Bridge: exports earn FX; Isolationism (Juche) halts trade cleanly
        st.edges.push(GraphEdge { from: 0, to: 1, distance_km: 100.0, terrain_mult: 1.0, kind: EdgeKind::Land });
        st.rebuild_adjacency();
        logistics::recompute_logistics_if_dirty(&mut st);
        st.mkt_price[SimState::mkt_idx(0, GOOD_GRAIN)] = 12.0;
        st.mkt_price[SimState::mkt_idx(1, GOOD_GRAIN)] = 32.0;
        st.country_laws[SimState::law_idx(0, 3)] = 3; // Free Trade
        trade::open_trade_route(&mut st, 0, 1, GOOD_GRAIN as u8, 8.0).unwrap();
        trade::tick_trade_week(&mut st);
        assert!(st.country_fx_reserve[0] > 0.0, "Exports must earn FX reserve");
        assert!(st.country_fx_weekly_net[0] > 0.0);
        let saved = save_full_bytes(&st);

        // Switch to Isolationism -> Juche autarky halts trade immediately
        st.country_laws[SimState::law_idx(0, 3)] = 0;
        trade::tick_trade_week(&mut st);
        assert_eq!(st.trade_routes[0].volume, 0.0, "Juche mode must shut foreign trade routes");
        assert_eq!(st.country_fx_weekly_net[0], 0.0);

        // 4. V9X1 Save/Load round-trip preserves FX fields
        let mut loaded = seed_test_state();
        load_full_bytes(&mut loaded, &saved).expect("V9X1 load");
        assert!((loaded.country_fx_reserve[0] - st.country_fx_reserve[0]).abs() < 1e-3);
        assert!(loaded.country_fx_weekly_net[0] > 0.0);
    }

    #[test]
    fn climate_zones_unlock_asian_crops_without_changing_temperate_europe() {
        let mut st = SimState::new(5, 1, 1667);
        for s in 0..5 {
            st.state_terrain[s] = 1; // hills
            st.state_coastal[s] = 1;
            st.state_river[s] = 1;
            st.state_climate[s] = s as u8; // 0=temp, 1=arid, 2=monsoon, 3=tropical, 4=boreal
        }
        seed_regional_good_endowments(&mut st);

        // Temperate (climate 0): keeps European colonial crop exclusion intact
        assert_eq!(st.state_good_endow[GOOD_TEA], 0.0);
        assert_eq!(st.state_good_endow[GOOD_SPICES], 0.0);
        assert_eq!(st.state_good_endow[GOOD_RUBBER], 0.0);
        assert_eq!(st.state_good_endow[crate::catalog::GOOD_SUGARCANE], 0.0);
        assert_eq!(st.state_good_endow[crate::catalog::GOOD_OPIUM], 0.0);
        assert_eq!(st.state_good_endow[crate::catalog::GOOD_COTTON], 0.0);

        // Monsoon / Subtropical (climate 2): tea, sugarcane, cotton, opium
        let m = 2 * GOOD_COUNT;
        assert!(st.state_good_endow[m + GOOD_TEA] > 0.5);
        assert!(st.state_good_endow[m + crate::catalog::GOOD_SUGARCANE] > 0.4);
        assert!(st.state_good_endow[m + crate::catalog::GOOD_COTTON] > 0.6);
        assert!(st.state_good_endow[m + crate::catalog::GOOD_OPIUM] > 0.3);

        // Tropical (climate 3): spices, rubber, exotic wood, coffee, sugarcane
        let t = 3 * GOOD_COUNT;
        assert!(st.state_good_endow[t + GOOD_SPICES] > 0.8);
        assert!(st.state_good_endow[t + GOOD_RUBBER] > 0.6);
        assert!(st.state_good_endow[t + crate::catalog::GOOD_EXOTIC_WOOD] > 0.5);
        assert!(st.state_good_endow[t + GOOD_COFFEE] > 0.4);

        // Boreal (climate 4): rich furs, zero tropical crops
        let b = 4 * GOOD_COUNT;
        assert!(st.state_good_endow[b + GOOD_FURS] > 0.7);
        assert_eq!(st.state_good_endow[b + GOOD_SPICES], 0.0);

        // Round-trip climate via V9G1 save trailer
        let saved = crate::engine::save_full_bytes(&st);
        let mut loaded = SimState::new(5, 1, 1667);
        crate::engine::load_full_bytes(&mut loaded, &saved).expect("V9G1 load");
        assert_eq!(loaded.state_climate, vec![0, 1, 2, 3, 4]);
    }

    #[test]
    fn cpi_covers_all_42_basket_goods() {
        assert_eq!(CPI_GOODS.len(), 42);
        assert_eq!(CPI_MASK & BASKET_GOOD_MASK, BASKET_GOOD_MASK);
        assert_eq!(BASKET_GOOD_MASK.count_ones(), 42);
        for &g in &CPI_GOODS {
            assert!(CPI_SLOT[g] >= 0);
            assert_eq!(CPI_GOODS[CPI_SLOT[g] as usize], g);
        }
    }
}
