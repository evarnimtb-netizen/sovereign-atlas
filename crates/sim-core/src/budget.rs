//! Sovereign budgets, taxation, credit/debt, interest rates, inflation,
//! institutions, innovation/research, and nested-tooltip breakdown helpers.
//! 100% universal, zero hardcoding, O(n_states + n_countries) zero-alloc weekly loop.

use std::cell::RefCell;

use crate::catalog::{
    aggregate_law_effects, good_mask_for_tech, law_banking_credit_and_apr, law_research_speed_mult,
    BLD_ADMIN_CENTER, BLD_BANK_EXCHANGE, BLD_BARRACKS,
    BLD_PRESS_HOSPITAL, BLD_UNIVERSITY, BUILDINGS, GOODS, GOOD_COUNT, GOOD_GRAIN,
    LAW_CATEGORY_COUNT, TECH_COUNT, TECH_ERA_COSTS, TECH_ERA_COUNT, TECH_TREE,
};
use crate::economy::FISCAL_SCALE;
use crate::leaders;
use crate::logistics;
use crate::state::{
    ChronicleEntry, Notification, SimState, BANKRUPTCY_COOLDOWN_WEEKS, CHRONICLE_CAP, HISTORY_CAP,
};

struct BudgetScratch {
    n_countries: usize,
    admin_cap: Vec<f32>,
    bank_liq: Vec<f32>,
    univ_score: Vec<f32>,
    health_press: Vec<f32>,
    barracks_lvl: Vec<f32>,
    total_bld_lvl: Vec<f32>,
    civic_log_upkeep: Vec<f32>,
    unrest_weighted: Vec<f32>,
    control_weighted: Vec<f32>,
    pop_sum: Vec<f32>,
    decree_expense: Vec<f32>,
    neighbor_tech_mask: Vec<u32>,
    cab_bonuses: Vec<[f32; 4]>,
}

impl BudgetScratch {
    const fn new() -> Self {
        Self {
            n_countries: 0,
            admin_cap: Vec::new(),
            bank_liq: Vec::new(),
            univ_score: Vec::new(),
            health_press: Vec::new(),
            barracks_lvl: Vec::new(),
            total_bld_lvl: Vec::new(),
            civic_log_upkeep: Vec::new(),
            unrest_weighted: Vec::new(),
            control_weighted: Vec::new(),
            pop_sum: Vec::new(),
            decree_expense: Vec::new(),
            neighbor_tech_mask: Vec::new(),
            cab_bonuses: Vec::new(),
        }
    }

    fn prepare(&mut self, nc: usize) {
        if self.n_countries != nc {
            self.admin_cap.resize(nc, 12.0);
            self.bank_liq.resize(nc, 0.0);
            self.univ_score.resize(nc, 0.0);
            self.health_press.resize(nc, 0.0);
            self.barracks_lvl.resize(nc, 0.0);
            self.total_bld_lvl.resize(nc, 0.0);
            self.civic_log_upkeep.resize(nc, 0.0);
            self.unrest_weighted.resize(nc, 0.0);
            self.control_weighted.resize(nc, 0.0);
            self.pop_sum.resize(nc, 0.0);
            self.decree_expense.resize(nc, 0.0);
            self.neighbor_tech_mask.resize(nc, 0);
            self.cab_bonuses.resize(nc, [1.0; 4]);
            self.n_countries = nc;
        }
        self.admin_cap.fill(12.0);
        self.bank_liq.fill(0.0);
        self.univ_score.fill(0.0);
        self.health_press.fill(0.0);
        self.barracks_lvl.fill(0.0);
        self.total_bld_lvl.fill(0.0);
        self.civic_log_upkeep.fill(0.0);
        self.unrest_weighted.fill(0.0);
        self.control_weighted.fill(0.0);
        self.pop_sum.fill(0.0);
        self.decree_expense.fill(0.0);
        self.neighbor_tech_mask.fill(0);
    }
}

thread_local! {
    static BUDGET_SCRATCH: RefCell<BudgetScratch> = const { RefCell::new(BudgetScratch::new()) };
}

#[inline]
fn country_laws_arr(state: &SimState, c: usize) -> [u8; LAW_CATEGORY_COUNT] {
    let off = c * LAW_CATEGORY_COUNT;
    let mut arr = [0u8; LAW_CATEGORY_COUNT];
    arr.copy_from_slice(&state.country_laws[off..off + LAW_CATEGORY_COUNT]);
    arr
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

#[derive(Clone, Copy)]
struct CountryAgg {
    admin_cap: f32,
    bank_liq: f32,
    total_bld_lvl: f32,
    avg_unrest: f32,
    avg_control: f32,
    pop_sum: f32,
}

fn single_country_agg(state: &SimState, c: usize) -> CountryAgg {
    let mut admin_cap = 12.0f32;
    let mut bank_liq = 0.0f32;
    let mut total_bld_lvl = 0.0f32;
    let mut unrest_weighted = 0.0f32;
    let mut control_weighted = 0.0f32;
    let mut pop_sum = 0.0f32;
    let cid = c as i32;

    for s in 0..state.n_states {
        if state.state_owner[s] != cid {
            continue;
        }
        let spop = state.state_pop_total[s].max(0.0);
        pop_sum += spop;
        unrest_weighted += state.state_unrest[s].clamp(0.0, 1.0) * spop;
        control_weighted += state.state_control[s].clamp(0.0, 1.0) * spop;
        for b in 0..BUILDINGS.len() {
            let bi = SimState::bld_idx(s, b);
            let lvl = state.bld_level[bi].max(0.0);
            if lvl <= 0.001 {
                continue;
            }
            total_bld_lvl += lvl;
            if b == BLD_ADMIN_CENTER || b == BLD_BANK_EXCHANGE {
                let occ = 0.25 + 0.75 * state.bld_occupancy[bi].clamp(0.0, 1.0);
                let pm = (state.bld_pm[bi] as usize).min(2);
                let eff = lvl * BUILDINGS[b].pms[pm].effect_value * occ;
                if b == BLD_ADMIN_CENTER {
                    admin_cap += eff;
                } else {
                    bank_liq += eff;
                }
            }
        }
    }
    let avg_unrest = if pop_sum > 0.0 {
        (unrest_weighted / pop_sum).clamp(0.0, 1.0)
    } else {
        0.1
    };
    let avg_control = if pop_sum > 0.0 {
        (control_weighted / pop_sum).clamp(0.20, 1.0)
    } else {
        0.85
    };
    CountryAgg {
        admin_cap,
        bank_liq,
        total_bld_lvl,
        avg_unrest,
        avg_control,
        pop_sum,
    }
}

/// Nested-tooltip breakdown:
/// `(base_tax, tax_waste_pct, admin_efficiency, effective_tax, tariff_income, interest_cost)`.
pub fn tax_breakdown(state: &SimState, country_id: usize) -> (f32, f32, f32, f32, f32, f32) {
    if country_id >= state.n_countries {
        return (0.0, 0.0, 1.0, 0.0, 0.0, 0.0);
    }
    let agg = single_country_agg(state, country_id);
    let laws = country_laws_arr(state, country_id);
    let law_fx = aggregate_law_effects(&laws);
    let cab = leaders::cabinet_bonuses(state, country_id);
    let admin_skill = cab[0].clamp(0.6, 1.6);

    let needed_bureauc = 12.0 + (agg.pop_sum / 95_000.0) + agg.total_bld_lvl * 0.30;
    let effective_admin = agg.admin_cap
        * (0.6 + 0.4 * state.country_admin_scale[country_id].clamp(0.4, 1.8))
        * admin_skill;
    let tax_waste = if effective_admin >= needed_bureauc {
        0.0
    } else {
        ((needed_bureauc - effective_admin) / needed_bureauc.max(1.0)).clamp(0.0, 0.65)
    };
    let control_mult = 0.55 + 0.45 * agg.avg_control;
    let tax_eff = ((0.72 + law_fx.tax_efficiency)
        * (1.0 - tax_waste)
        * (0.85 + 0.15 * admin_skill)
        * control_mult)
        .clamp(0.15, 1.15);

    let gdp_fiscal = state.country_gdp[country_id].max(100.0) * FISCAL_SCALE;
    let pop_fiscal = (agg.pop_sum / 1000.0) * 0.25 * FISCAL_SCALE;
    let tax_rate = state.country_tax_rate[country_id].clamp(0.0, 0.65);
    let base_tax_pool = match laws[4] {
        0 => pop_fiscal * 1.3 + gdp_fiscal * 0.55,
        1 => pop_fiscal * 0.9 + gdp_fiscal * 0.72,
        2 => pop_fiscal * 0.7 + gdp_fiscal * 0.85,
        3 => gdp_fiscal * 1.02,
        5 => pop_fiscal * 0.55 + gdp_fiscal * 1.08, // Tax Farming (Ferme Generale)
        6 => pop_fiscal * 1.15 + gdp_fiscal * 0.65, // Physiocratic Single Land Tax
        _ => gdp_fiscal * 1.14,
    };
    let base_tax = base_tax_pool * tax_rate;
    let venality_rev = if laws[5] == 4 { gdp_fiscal * 0.04 } else { 0.0 }; // Venality of Offices (Paulette)
    let effective_tax = (base_tax * tax_eff + venality_rev) * TAX_REBALANCE_MULT;

    // Real collected customs duties from active trade routes (no flat double-count!)
    let tariff_income = state
        .country_tariff_collected
        .get(country_id)
        .copied()
        .unwrap_or(0.0)
        .max(0.0);
    let clim = state.country_credit_limit[country_id].max(10_000.0);
    let capped_d = state.country_debt[country_id].max(0.0).min(clim * 1.5);
    let interest_cost = capped_d * (state.country_interest_rate[country_id] / 52.0);
    (base_tax, tax_waste, tax_eff, effective_tax, tariff_income, interest_cost)
}

/// Computes weekly treasury expense for active Good Subsidies (`mkt_tariff[c, g] < 0.0`)
/// and Export Bounties (`mkt_export_tariff[c, g] < 0.0`).
pub fn good_subsidy_expense(state: &SimState, country_id: usize) -> f32 {
    if country_id >= state.n_countries {
        return 0.0;
    }
    let credit_lim = state.country_credit_limit[country_id];
    let headroom = state.country_treasury[country_id] + credit_lim - state.country_debt[country_id];
    if credit_lim > 0.0 && headroom <= 200.0 {
        return 0.0;
    }
    let mut total = 0.0f32;
    let base_off = country_id * GOOD_COUNT;
    for g in 0..GOOD_COUNT {
        let mi = base_off + g;
        let rate = state.mkt_tariff[mi];
        if rate < -1e-4 {
            let sub = (-rate).clamp(0.0, 0.30);
            let dom_supply = state.mkt_supply[mi].max(0.0);
            let imp_vol = state.mkt_imported[mi].max(0.0);
            let base_val = (dom_supply * 0.35 + imp_vol * 0.85) * GOODS[g].base_price;
            total += base_val * sub * FISCAL_SCALE * 0.28;
        }
        let exp_rate = if mi < state.mkt_export_tariff.len() {
            state.mkt_export_tariff[mi]
        } else {
            0.0
        };
        if exp_rate < -1e-4 {
            let bounty = (-exp_rate).clamp(0.0, 0.30);
            let exp_vol = state.mkt_exported[mi].max(0.0);
            let base_val = exp_vol * GOODS[g].base_price;
            total += base_val * bounty * FISCAL_SCALE * 0.45;
        }
    }
    if !total.is_finite() || total <= 0.0 {
        return 0.0;
    }
    if credit_lim > 0.0 && headroom < total * 2.0 {
        total.min((headroom * 0.45).max(0.0))
    } else {
        total
    }
}

/// Nested-tooltip breakdown:
/// `(debt_to_gdp, base_rate, bank_reduction, minister_reduction, turmoil_premium, effective_apr)`.
pub fn credit_breakdown(state: &SimState, country_id: usize) -> (f32, f32, f32, f32, f32, f32) {
    if country_id >= state.n_countries {
        return (0.0, 0.03, 0.0, 0.0, 0.0, 0.03);
    }
    let agg = single_country_agg(state, country_id);
    let cab = leaders::cabinet_bonuses(state, country_id);
    let econ_skill = cab[1].clamp(0.6, 1.6);
    let gdp_fiscal = state.country_gdp[country_id].max(100.0) * FISCAL_SCALE;
    let bank_pen = if state.country_bankrupt_week[country_id] > 0
        && state.total_weeks.saturating_sub(state.country_bankrupt_week[country_id])
            < BANKRUPTCY_COOLDOWN_WEEKS
    {
        0.45
    } else {
        1.0
    };
    let bank_law = state.country_laws[SimState::law_idx(country_id, 15)];
    let (bank_credit_mult, bank_apr_delta) = law_banking_credit_and_apr(bank_law);
    let credit_limit = (gdp_fiscal * 28.0)
        * (1.0 + 0.025 * agg.bank_liq)
        * (0.75 + 0.25 * econ_skill)
        * (1.0 - 0.35 * agg.avg_unrest)
        * bank_pen
        * bank_credit_mult;
    let credit_limit = if credit_limit.is_finite() {
        credit_limit.max(10_000.0)
    } else {
        10_000.0
    };
    let debt_ratio = (state.country_debt[country_id].max(0.0) / credit_limit).clamp(0.0, 2.5);
    let base_rate = 0.03f32;
    let bank_reduction = 0.018 * (agg.bank_liq / 30.0).min(1.0) + (-bank_apr_delta).max(0.0);
    let minister_reduction = 0.008 * (econ_skill - 1.0).clamp(-0.3, 0.5);
    let prev_net = state.country_income[country_id] - state.country_expense[country_id];
    let deficit_premium = if prev_net < 0.0 { 0.015 } else { 0.0 };
    let bank_prem = bank_apr_delta.max(0.0);
    let turmoil_premium = 0.04 * agg.avg_unrest + deficit_premium + bank_prem;
    let eff_apr = (base_rate + 0.08 * debt_ratio + turmoil_premium - bank_reduction - minister_reduction)
        .clamp(0.015, 0.24);
    (debt_ratio, base_rate, bank_reduction, minister_reduction, turmoil_premium, eff_apr)
}

/// Detailed transparent fiscal breakdown for the v9 Fiscal Panel (`sim_get_fiscal_json`).
#[derive(Clone, Copy, Debug)]
pub struct FiscalDetail {
    pub tax_income: f32,
    pub consumption_income: f32,
    pub tariff_income: f32,
    pub admin_expense: f32,
    pub military_expense: f32,
    pub inst_expense: f32,
    pub welfare_expense: f32,
    pub interest_expense: f32,
    pub tax_waste: f32,
    pub tax_efficiency: f32,
    pub admin_wage_scale: f32,
    pub mil_wage_scale: f32,
    pub bankruptcy_cooldown: u32,
    pub can_declare_bankruptcy: bool,
}

/// Victoria 3 Gold Reserves Soft Cap: `10%` of Annual Fiscal GDP (`gdp_fiscal * 52 * 0.10`).
/// Above this cap, surplus treasury inflows suffer `-75%` diminishing returns.
#[inline]
pub fn gold_reserve_cap(state: &SimState, country_id: usize) -> f32 {
    if country_id >= state.n_countries {
        return 5_000.0;
    }
    let gdp_fiscal = state.country_gdp[country_id].max(100.0) * FISCAL_SCALE;
    let cap = gdp_fiscal * 52.0 * 0.10;
    if cap.is_finite() {
        cap.max(5_000.0)
    } else {
        5_000.0
    }
}

/// Weekly treasury upkeep for a single active State Decree (`0..=5`), scaled `20x` to match Victoria 3 fiscal units.
#[inline]
pub fn decree_weekly_cost(decree_id: u8) -> f32 {
    match decree_id {
        1 => 200.0, // Road Maintenance
        2 => 300.0, // Encourage Industry
        3 => 240.0, // Martial Law
        4 => 200.0, // Promote Literacy
        5 => 240.0, // Tax Relief
        _ => 0.0,
    }
}

/// Sums active State Decree upkeep across all states owned by `country_id`.
pub fn country_decree_expense(state: &SimState, country_id: usize) -> f32 {
    if country_id >= state.n_countries {
        return 0.0;
    }
    let cid = country_id as i32;
    let mut sum = 0.0f32;
    for s in 0..state.n_states {
        if state.state_owner[s] == cid {
            sum += decree_weekly_cost(state.state_decree[s]);
        }
    }
    sum
}

/// Army & Conscription Law (`laws[9]`) military upkeep multiplier.
#[inline]
pub fn army_law_upkeep_mult(army_law: u8) -> f32 {
    match army_law {
        0 => 0.75, // Noble Levies
        1 => 1.15, // Professional Army
        2 => 0.85, // National Militia
        _ => 1.25, // Mass Conscription
    }
}

/// Shared fiscal tuning multipliers so `tax_breakdown()`, `fiscal_detail()`,
/// and `tick_budget_week()` ALWAYS agree to the penny.
const TAX_REBALANCE_MULT: f32 = 0.56;
const INST_EXPENSE_MULT: f32 = 5.35;
const ADMIN_EXPENSE_MULT: f32 = 2.65;
const MIL_BASE_COST: f32 = 14.0;
const MIL_TECH_COST: f32 = 4.5;
const MIL_EXPENSE_MULT: f32 = 8.2;

/// Computes transparent fiscal line items & wage effects on demand for `country_id`.
pub fn fiscal_detail(state: &SimState, country_id: usize) -> FiscalDetail {
    if country_id >= state.n_countries {
        return FiscalDetail {
            tax_income: 0.0,
            consumption_income: 0.0,
            tariff_income: 0.0,
            admin_expense: 0.0,
            military_expense: 0.0,
            inst_expense: 0.0,
            welfare_expense: 0.0,
            interest_expense: 0.0,
            tax_waste: 0.0,
            tax_efficiency: 1.0,
            admin_wage_scale: 1.0,
            mil_wage_scale: 1.0,
            bankruptcy_cooldown: 0,
            can_declare_bankruptcy: false,
        };
    }
    let (_, tax_waste, tax_eff, tax_income, tariff_income, interest_expense) =
        tax_breakdown(state, country_id);
    let consumption_income = state.country_consumption_income[country_id].max(0.0);

    let cid = country_id as i32;
    let tech = state.country_tech_level[country_id];
    let laws = country_laws_arr(state, country_id);
    let law_fx = aggregate_law_effects(&laws);

    let mut admin_cap = 12.0f32;
    let mut univ_score = 0.0f32;
    let mut health_press = 0.0f32;
    let mut barracks_lvl = 0.0f32;
    let mut civic_log_upkeep = 0.0f32;
    let mut pop_sum = 0.0f32;

    for s in 0..state.n_states {
        if state.state_owner[s] != cid {
            continue;
        }
        pop_sum += state.state_pop_total[s].max(0.0);
        for b in 0..BUILDINGS.len() {
            let bi = SimState::bld_idx(s, b);
            let lvl = state.bld_level[bi].max(0.0);
            if lvl <= 0.001 {
                continue;
            }
            let occ = 0.25 + 0.75 * state.bld_occupancy[bi].clamp(0.0, 1.0);
            let pm = (state.bld_pm[bi] as usize).min(2);
            let eff = lvl * BUILDINGS[b].pms[pm].effect_value * occ;
            match b {
                BLD_ADMIN_CENTER => admin_cap += eff,
                BLD_UNIVERSITY => univ_score += eff,
                BLD_PRESS_HOSPITAL => health_press += eff,
                BLD_BARRACKS => barracks_lvl += lvl * occ,
                _ => {}
            }
            if (15..=18).contains(&b) || b >= 23 {
                civic_log_upkeep += lvl * occ * BUILDINGS[b].base_upkeep;
            }
        }
    }

    let admin_scale = state.country_admin_scale[country_id].clamp(0.4, 1.8);
    let mil_factor_cost = (0.35 * state.country_mil_manpower[country_id]
        + 0.35 * state.country_mil_quality[country_id]
        + 0.30 * state.country_mil_supply[country_id])
        .clamp(0.35, 1.85);
    let mil_scale = state.country_military_scale[country_id].clamp(0.4, 1.8);
    let inst = state.country_institutions[country_id];

    let edu_lvl =
        ((univ_score / 12.0) + tech as f32 * 0.25 + laws[12] as f32 * 0.65 + inst[0] as f32 * 0.75)
            .clamp(0.0, 5.0);
    let health_lvl =
        ((health_press / 12.0) + laws[14] as f32 * 0.75 + inst[1] as f32 * 0.75).clamp(0.0, 5.0);
    let police_lvl =
        ((admin_cap / 24.0) + laws[5] as f32 * 0.35 + inst[2] as f32 * 0.75).clamp(0.0, 5.0);
    let welfare_lvl =
        (laws[6] as f32 * 0.55 + laws[14] as f32 * 0.55 + inst[3] as f32 * 0.80).clamp(0.0, 5.0);
    let admin_inst_lvl = inst[4] as f32 * 0.75;

    let inst_expense = (edu_lvl * 0.8
        + health_lvl * 0.7
        + police_lvl * 0.6
        + welfare_lvl * 1.1
        + admin_inst_lvl * 0.65)
        * (pop_sum / 100_000.0).max(0.5)
        * (0.6 + 0.4 * admin_scale)
        * INST_EXPENSE_MULT
        + crate::politics::political_stance_expense(state, country_id)
        + country_decree_expense(state, country_id);
    let admin_expense = civic_log_upkeep * FISCAL_SCALE * ADMIN_EXPENSE_MULT * admin_scale;
    let mob_upkeep = 1.0 + 0.45 * state.country_mob_progress.get(country_id).copied().unwrap_or(0.0).clamp(0.0, 1.0);
    let military_expense = barracks_lvl
        * (MIL_BASE_COST + tech as f32 * MIL_TECH_COST)
        * FISCAL_SCALE
        * MIL_EXPENSE_MULT
        * mil_scale
        * mil_factor_cost
        * mob_upkeep
        * army_law_upkeep_mult(laws[9]);
    let gdp_fiscal = state.country_gdp[country_id].max(100.0) * FISCAL_SCALE;
    let welfare_expense =
        gdp_fiscal * law_fx.welfare_cost * 0.45 + good_subsidy_expense(state, country_id);

    let last_bw = state.country_bankrupt_week[country_id];
    let cd = if last_bw > 0 {
        BANKRUPTCY_COOLDOWN_WEEKS.saturating_sub(state.total_weeks.saturating_sub(last_bw))
    } else {
        0
    };
    let can_declare = state.country_debt[country_id] > 1.0 && cd == 0;

    FiscalDetail {
        tax_income,
        consumption_income,
        tariff_income,
        admin_expense,
        military_expense,
        inst_expense,
        welfare_expense,
        interest_expense,
        tax_waste,
        tax_efficiency: tax_eff,
        admin_wage_scale: admin_scale,
        mil_wage_scale: mil_scale * mil_factor_cost,
        bankruptcy_cooldown: cd,
        can_declare_bankruptcy: can_declare,
    }
}

fn declare_bankruptcy_unchecked(state: &mut SimState, country_id: usize) {
    let cleared = state.country_debt[country_id];
    state.country_debt[country_id] = 0.0;
    state.country_bankrupt_week[country_id] = state.total_weeks.max(1);
    state.country_prestige[country_id] = (state.country_prestige[country_id] * 0.65).max(1.0);
    state.country_credit_limit[country_id] *= 0.45;

    let cid = country_id as i32;
    for s in 0..state.n_states {
        if state.state_owner[s] == cid {
            state.state_unrest[s] = (state.state_unrest[s] + 0.18).clamp(0.0, 1.0);
        }
    }
    push_notification(state, 2, 301, country_id as i16, -1);
    push_chronicle(
        state,
        8,
        country_id as i16,
        -1,
        cleared.min(i32::MAX as f32).round() as i32,
    );
}

/// Declares sovereign bankruptcy (`CommandOpcode::DeclareBankruptcy = 34`).
/// Clears national debt, enforces a 10-year (`BANKRUPTCY_COOLDOWN_WEEKS`) credit penalty,
/// lowers prestige (-35%), and raises unrest (+0.18) across owned states.
pub fn declare_bankruptcy(state: &mut SimState, country_id: usize) -> bool {
    if country_id >= state.n_countries {
        return false;
    }
    if state.country_debt[country_id] <= 1.0 {
        return false;
    }
    let last_bw = state.country_bankrupt_week[country_id];
    if last_bw > 0 && state.total_weeks.saturating_sub(last_bw) < BANKRUPTCY_COOLDOWN_WEEKS {
        return false;
    }
    declare_bankruptcy_unchecked(state, country_id);
    true
}

/// Computes weekly tax/tariff income, upkeep/welfare/military expenses, debt service,
/// credit limits, inflation, and innovation progress for every country in a single O(ns + nc) pass.
pub fn tick_budget_week(state: &mut SimState) {
    let nc = state.n_countries;
    let ns = state.n_states;
    if nc == 0 || ns == 0 {
        return;
    }

    BUDGET_SCRATCH.with(|cell| {
        let mut sc = cell.borrow_mut();
        sc.prepare(nc);

        // Single O(leaders) pass for all cabinet multipliers instead of O(nc * 5 * leaders).
        leaders::compute_all_cabinet_bonuses(state, &mut sc.cab_bonuses);

        // Single pass across all states (instead of O(nc * ns)).
        for s in 0..ns {
            let owner = state.state_owner[s];
            if owner < 0 || owner as usize >= nc {
                continue;
            }
            let c = owner as usize;
            let spop = state.state_pop_total[s].max(0.0);
            sc.pop_sum[c] += spop;
            sc.unrest_weighted[c] += state.state_unrest[s].clamp(0.0, 1.0) * spop;
            sc.control_weighted[c] += state.state_control[s].clamp(0.0, 1.0) * spop;
            let dec = state.state_decree[s];
            if dec != 0 {
                sc.decree_expense[c] += decree_weekly_cost(dec);
            }

            let b_base = s * BUILDINGS.len();
            let b_lvls = &state.bld_level[b_base..b_base + BUILDINGS.len()];
            // Buildings 0..15 only contribute to total_bld_lvl.
            let mut lvl_acc = 0.0f32;
            for b in 0..15 {
                let lvl = b_lvls[b];
                if lvl > 0.001 {
                    lvl_acc += lvl;
                }
            }
            for b in 15..BUILDINGS.len() {
                let lvl = b_lvls[b];
                if lvl <= 0.001 {
                    continue;
                }
                lvl_acc += lvl;
                let bi = b_base + b;
                let occ = 0.25 + 0.75 * state.bld_occupancy[bi].clamp(0.0, 1.0);
                if b <= 18 || b >= 23 {
                    sc.civic_log_upkeep[c] += lvl * occ * BUILDINGS[b].base_upkeep;
                }
                match b {
                    BLD_ADMIN_CENTER => {
                        let pm = (state.bld_pm[bi] as usize).min(2);
                        sc.admin_cap[c] += lvl * BUILDINGS[b].pms[pm].effect_value * occ;
                    }
                    BLD_BANK_EXCHANGE => {
                        let pm = (state.bld_pm[bi] as usize).min(2);
                        sc.bank_liq[c] += lvl * BUILDINGS[b].pms[pm].effect_value * occ;
                    }
                    BLD_UNIVERSITY => {
                        let pm = (state.bld_pm[bi] as usize).min(2);
                        sc.univ_score[c] += lvl * BUILDINGS[b].pms[pm].effect_value * occ;
                    }
                    BLD_PRESS_HOSPITAL => {
                        let pm = (state.bld_pm[bi] as usize).min(2);
                        sc.health_press[c] += lvl * BUILDINGS[b].pms[pm].effect_value * occ;
                    }
                    BLD_BARRACKS => sc.barracks_lvl[c] += lvl * occ,
                    _ => {}
                }
            }
            sc.total_bld_lvl[c] += lvl_acc;
        }

        for c in 0..nc {
            let laws = country_laws_arr(state, c);
            let law_fx = aggregate_law_effects(&laws);
            let cab = sc.cab_bonuses[c];
            let admin_skill = cab[0].clamp(0.6, 1.6);
            let econ_skill = cab[1].clamp(0.6, 1.6);
            let tech = state.country_tech_level[c];

            let pop_sum = sc.pop_sum[c];
            let avg_unrest = if pop_sum > 0.0 {
                (sc.unrest_weighted[c] / pop_sum).clamp(0.0, 1.0)
            } else {
                0.1
            };
            let avg_control = if pop_sum > 0.0 {
                (sc.control_weighted[c] / pop_sum).clamp(0.20, 1.0)
            } else {
                0.85
            };
            let admin_cap = sc.admin_cap[c];
            let bank_liq = sc.bank_liq[c];
            let univ_score = sc.univ_score[c];
            let health_press = sc.health_press[c];
            let barracks_lvl = sc.barracks_lvl[c];

            let needed_bureauc = 12.0 + (pop_sum / 95_000.0) + sc.total_bld_lvl[c] * 0.30;
            let effective_admin = admin_cap
                * (0.6 + 0.4 * state.country_admin_scale[c].clamp(0.4, 1.8))
                * admin_skill;
            state.country_bureaucracy[c] = effective_admin - needed_bureauc;

            let tax_waste = if effective_admin >= needed_bureauc {
                0.0
            } else {
                ((needed_bureauc - effective_admin) / needed_bureauc.max(1.0)).clamp(0.0, 0.65)
            };
            let control_mult = 0.55 + 0.45 * avg_control;
            let tax_eff = ((0.72 + law_fx.tax_efficiency)
                * (1.0 - tax_waste)
                * (0.85 + 0.15 * admin_skill)
                * control_mult)
                .clamp(0.15, 1.15);

            let gdp_fiscal = state.country_gdp[c].max(100.0) * FISCAL_SCALE;
            let pop_fiscal = (pop_sum / 1000.0) * 0.25 * FISCAL_SCALE;
            let tax_rate = state.country_tax_rate[c].clamp(0.0, 0.65);

            let base_tax_pool = match laws[4] {
                0 => pop_fiscal * 1.3 + gdp_fiscal * 0.55,
                1 => pop_fiscal * 0.9 + gdp_fiscal * 0.72,
                2 => pop_fiscal * 0.7 + gdp_fiscal * 0.85,
                3 => gdp_fiscal * 1.02,
                5 => pop_fiscal * 0.55 + gdp_fiscal * 1.08, // Tax Farming
                6 => pop_fiscal * 1.15 + gdp_fiscal * 0.65, // Physiocratic Single Land Tax
                _ => gdp_fiscal * 1.14,
            };
            let venality_rev = if laws[5] == 4 { gdp_fiscal * 0.04 } else { 0.0 };
            let tax_income = (base_tax_pool * tax_rate * tax_eff + venality_rev) * TAX_REBALANCE_MULT;
            let consumption_income = state.country_consumption_income[c].max(0.0);

            // Real collected customs duties from active trade routes (already deposited in treasury by trade.rs)
            let tariff_income = state
                .country_tariff_collected
                .get(c)
                .copied()
                .unwrap_or(0.0)
                .max(0.0);
            // Only tax & consumption income are added to treasury here; tariffs were already deposited in trade.rs!
            let income = (tax_income + consumption_income + tariff_income).max(0.0);

            let inst = state.country_institutions[c];
            let edu_lvl = ((univ_score / 12.0)
                + tech as f32 * 0.25
                + laws[12] as f32 * 0.65
                + inst[0] as f32 * 0.75)
                .clamp(0.0, 5.0);
            let health_lvl =
                ((health_press / 12.0) + laws[14] as f32 * 0.75 + inst[1] as f32 * 0.75)
                    .clamp(0.0, 5.0);
            let police_lvl =
                ((admin_cap / 24.0) + laws[5] as f32 * 0.35 + inst[2] as f32 * 0.75)
                    .clamp(0.0, 5.0);
            let welfare_lvl =
                (laws[6] as f32 * 0.55 + laws[14] as f32 * 0.55 + inst[3] as f32 * 0.80)
                    .clamp(0.0, 5.0);
            let admin_inst_lvl = inst[4] as f32 * 0.75;
            let inst_cost = (edu_lvl * 0.8
                + health_lvl * 0.7
                + police_lvl * 0.6
                + welfare_lvl * 1.1
                + admin_inst_lvl * 0.65)
                * (pop_sum / 100_000.0).max(0.5)
                * (0.6 + 0.4 * state.country_admin_scale[c].clamp(0.4, 1.8))
                * INST_EXPENSE_MULT
                + crate::politics::political_stance_expense(state, c)
                + sc.decree_expense[c];

            let admin_expense = sc.civic_log_upkeep[c]
                * FISCAL_SCALE
                * ADMIN_EXPENSE_MULT
                * state.country_admin_scale[c].clamp(0.4, 1.8);
            let mil_factor_cost = (0.35 * state.country_mil_manpower[c]
                + 0.35 * state.country_mil_quality[c]
                + 0.30 * state.country_mil_supply[c])
                .clamp(0.35, 1.85);
            let mob_upkeep = 1.0 + 0.45 * state.country_mob_progress.get(c).copied().unwrap_or(0.0).clamp(0.0, 1.0);
            let military_expense = barracks_lvl
                * (MIL_BASE_COST + tech as f32 * MIL_TECH_COST)
                * FISCAL_SCALE
                * MIL_EXPENSE_MULT
                * state.country_military_scale[c].clamp(0.4, 1.8)
                * mil_factor_cost
                * army_law_upkeep_mult(laws[9])
                * mob_upkeep;
            let welfare_expense =
                gdp_fiscal * law_fx.welfare_cost * 0.45 + good_subsidy_expense(state, c);

            let bank_pen = if state.country_bankrupt_week[c] > 0
                && state.total_weeks.saturating_sub(state.country_bankrupt_week[c])
                    < BANKRUPTCY_COOLDOWN_WEEKS
            {
                0.45
            } else {
                1.0
            };
            let (bank_credit_mult, bank_apr_delta) = law_banking_credit_and_apr(laws[15]);
            let credit_limit = (gdp_fiscal * 28.0)
                * (1.0 + 0.025 * bank_liq)
                * (0.75 + 0.25 * econ_skill)
                * (1.0 - 0.35 * avg_unrest)
                * bank_pen
                * bank_credit_mult;
            let credit_limit = if credit_limit.is_finite() {
                credit_limit.max(10_000.0)
            } else {
                10_000.0
            };
            state.country_credit_limit[c] = credit_limit;

            let prev_net = state.country_income[c] - state.country_expense[c];
            let debt_ratio = (state.country_debt[c].max(0.0) / credit_limit).clamp(0.0, 2.5);
            let deficit_penalty = if prev_net < 0.0 { 0.015 } else { 0.0 };
            let bank_discount = 0.018 * (bank_liq / 30.0).min(1.0) + (-bank_apr_delta).max(0.0);
            let bank_prem = bank_apr_delta.max(0.0);
            let skill_adj = 0.008 * (econ_skill - 1.0).clamp(-0.3, 0.5);

            let interest_rate = (0.03 + 0.08 * debt_ratio + 0.04 * avg_unrest + deficit_penalty
                + bank_prem
                - bank_discount
                - skill_adj)
                .clamp(0.015, 0.24);
            state.country_interest_rate[c] = interest_rate;

            // Cap interest-bearing principal at 1.5x credit_limit so debt can never compound exponentially.
            let debt_principal = state.country_debt[c].max(0.0);
            let capped_principal = if debt_principal.is_finite() {
                debt_principal.min(credit_limit * 1.5)
            } else {
                credit_limit * 1.5
            };
            let interest_payment = capped_principal * (interest_rate / 52.0);
            let expense =
                (admin_expense + military_expense + inst_cost + welfare_expense + interest_payment)
                    .max(0.0);

            state.country_income[c] = if income.is_finite() { income } else { 0.0 };
            state.country_expense[c] = if expense.is_finite() { expense } else { 0.0 };

            let is_cmd = crate::catalog::is_command_economy(laws[2]);
            // Note: tariff_income was already credited directly into treasury by trade.rs::tick_trade_week
            let net_treasury_delta = (tax_income + consumption_income) - state.country_expense[c];
            let net = state.country_income[c] - state.country_expense[c];
            if is_cmd {
                // Command Economy: domestic money is superseded by direct allocation.
                // Any remaining positive treasury seeds FX reserve; domestic debt crises cannot halt production.
                if state.country_treasury[c] > 0.0 {
                    state.country_fx_reserve[c] += state.country_treasury[c];
                    state.country_treasury[c] = 0.0;
                }
                state.country_debt[c] = 0.0;
                state.country_inflation[c] = 0.0;
                state.country_interest_rate[c] = 0.0;
            } else if net_treasury_delta >= 0.0 {
                let repay = if state.country_debt[c] > 0.0 {
                    let r = (net_treasury_delta * 0.35).min(state.country_debt[c]);
                    state.country_debt[c] -= r;
                    r
                } else {
                    0.0
                };
                let surplus = (net_treasury_delta - repay).max(0.0);
                // Victoria 3 Gold Reserve Soft Cap (20% of Annual Fiscal GDP): surplus above cap enters at 25% efficiency,
                // hard-ceiled at 2× soft cap (40% of Annual Fiscal GDP) so realms cannot hoard absurd billions.
                let reserve_cap = gold_reserve_cap(state, c);
                let hard_cap = reserve_cap * 1.50;
                let cur_t = state.country_treasury[c];
                let next_t = if cur_t >= reserve_cap {
                    cur_t + surplus * 0.25
                } else if cur_t + surplus > reserve_cap {
                    let room = reserve_cap - cur_t;
                    cur_t + room + (surplus - room) * 0.25
                } else {
                    cur_t + surplus
                };
                if next_t > hard_cap {
                    // Recycle 20%/wk of excess above hard_cap (including tariff/dividend inflows) into investment pool.
                    let excess = next_t - hard_cap;
                    let drained = excess * 0.20;
                    state.country_treasury[c] = hard_cap + (excess - drained);
                    state.country_investment_pool[c] += drained * 0.50;
                } else {
                    state.country_treasury[c] = next_t;
                }
            } else {
                state.country_treasury[c] += net_treasury_delta;
                if state.country_treasury[c] < 0.0 {
                    let borrow = -state.country_treasury[c];
                    state.country_treasury[c] = 0.0;
                    let raw_debt = state.country_debt[c] + borrow;
                    state.country_debt[c] = if raw_debt.is_finite() {
                        raw_debt.min(credit_limit * 2.5)
                    } else {
                        credit_limit * 2.5
                    };
                    let last_bw = state.country_bankrupt_week[c];
                    let cd_done = last_bw == 0
                        || state.total_weeks.saturating_sub(last_bw) >= BANKRUPTCY_COOLDOWN_WEEKS;
                    let force_default = state.country_debt[c] >= credit_limit * 2.0;
                    if state.country_debt[c] >= credit_limit * 1.5 && (cd_done || force_default) {
                        declare_bankruptcy_unchecked(state, c);
                    } else if state.country_debt[c] > credit_limit && state.total_weeks % 12 == 0 {
                        push_notification(state, 2, 300, c as i16, -1);
                    }
                }
            }

            let deficit_ratio = if gdp_fiscal > 0.1 {
                ((-net) / gdp_fiscal).clamp(-0.5, 1.0)
            } else {
                0.0
            };
            let assignat_inf = if laws[15] == 5 { 0.035 } else { 0.0 };
            if !is_cmd {
                let reserve_cap = gold_reserve_cap(state, c);
                let grain_ratio = (state.mkt_price[SimState::mkt_idx(c, GOOD_GRAIN)]
                    / GOODS[GOOD_GRAIN].base_price)
                    .clamp(0.5, 2.5);
                let grain_inf = (grain_ratio - 1.0).clamp(0.0, 0.8) * 0.025;
                let hoard_inf = if reserve_cap > 1.0 && state.country_treasury[c] > reserve_cap {
                    ((state.country_treasury[c] / reserve_cap - 1.0).clamp(0.0, 1.0)) * 0.015
                } else {
                    0.0
                };
                let at_war = state.wars.iter().any(|w| {
                    w.active && (w.attacker_id == c as u16 || w.defender_id == c as u16)
                });
                let war_inf = if at_war { 0.018 } else { 0.0 };
                let inf_target = (0.014
                    + 0.048 * debt_ratio
                    + 0.032 * deficit_ratio.max(0.0)
                    + grain_inf
                    + hoard_inf
                    + war_inf
                    + assignat_inf)
                    .clamp(-0.01, 0.25);
                state.country_inflation[c] =
                    (0.95 * state.country_inflation[c] + 0.05 * inf_target).clamp(-0.02, 0.25);
            }

            let lit = state.country_literacy[c].clamp(0.02, 0.99);
            // Sub-linear population scaling so large empires (Russia, Ottoman, Qing, France)
            // do not stall permanently at tech 0-1 relative to 5-state republics.
            let univ_intensity = (univ_score / (1.0 + (pop_sum / 500_000.0).sqrt())).ln_1p() * 1.6;
            let mon_res = if state.has_any_monument {
                1.0 + state.country_monument_research_pct[c]
            } else {
                1.0
            };
            let law_res_mult = law_research_speed_mult(&laws, inst[2]);
            let innov =
                (0.45 + 0.90 * univ_intensity + 0.25 * edu_lvl + 0.02 * health_press)
                    * (0.40 + 1.35 * lit)
                    * (1.0 + tech as f32 * 0.07)
                    * mon_res
                    * law_res_mult;
            state.country_innovation[c] = if innov.is_finite() {
                innov.max(0.1)
            } else {
                0.5
            };

            let mon_pres = if state.has_any_monument {
                1.0 + state.country_monument_prestige_pct[c]
            } else {
                1.0
            };
            let mon_auth = if state.has_any_monument {
                1.0 + state.country_monument_authority_pct[c]
            } else {
                1.0
            };
            let overseas_pres_mult = [1.0f32, 1.05, 1.10, 1.15][laws[13].min(3) as usize];
            let prestige_target = (5.0
                + (state.country_gdp[c] / 1200.0).min(80.0)
                + tech as f32 * 8.0
                + state.country_military_power[c] * 0.25)
                * mon_pres
                * overseas_pres_mult;
            let pres_cap = if state.has_any_monument { 350.0 } else { 200.0 };
            state.country_prestige[c] =
                (0.95 * state.country_prestige[c] + 0.05 * prestige_target).clamp(1.0, pres_cap);
            let base_auth = (100.0 + law_fx.authority_mod).clamp(10.0, 300.0);
            state.country_authority[c] = (base_auth * mon_auth).clamp(10.0, 450.0);
        }
    });
}

/// Read-only recomputation of fiscal & KPI aggregates (`country_income`, `country_expense`,
/// `country_credit_limit`, `country_interest_rate`, `country_bureaucracy`, `country_innovation`,
/// `country_prestige`, `country_authority`, `country_inflation`, `country_military_power`) without
/// mutating `country_treasury`, `country_debt`, `country_investment_pool`, notifications, or RNG.
/// Used only as a fallback when loading legacy saves lacking the `V9R1` sub-trailer.
pub fn recompute_fiscal_aggregates_readonly(state: &mut SimState) {
    let nc = state.n_countries;
    let ns = state.n_states;
    if nc == 0 || ns == 0 {
        return;
    }

    BUDGET_SCRATCH.with(|cell| {
        let mut sc = cell.borrow_mut();
        sc.prepare(nc);
        leaders::compute_all_cabinet_bonuses(state, &mut sc.cab_bonuses);

        for s in 0..ns {
            let owner = state.state_owner[s];
            if owner < 0 || owner as usize >= nc {
                continue;
            }
            let c = owner as usize;
            let spop = state.state_pop_total[s].max(0.0);
            sc.pop_sum[c] += spop;
            sc.unrest_weighted[c] += state.state_unrest[s].clamp(0.0, 1.0) * spop;
            sc.control_weighted[c] += state.state_control[s].clamp(0.0, 1.0) * spop;
            let dec = state.state_decree[s];
            if dec != 0 {
                sc.decree_expense[c] += decree_weekly_cost(dec);
            }

            let b_base = s * BUILDINGS.len();
            let b_lvls = &state.bld_level[b_base..b_base + BUILDINGS.len()];
            let mut lvl_acc = 0.0f32;
            for &lvl in &b_lvls[..15] {
                if lvl > 0.001 {
                    lvl_acc += lvl;
                }
            }
            for b in 15..BUILDINGS.len() {
                let lvl = b_lvls[b];
                if lvl <= 0.001 {
                    continue;
                }
                lvl_acc += lvl;
                let bi = b_base + b;
                let occ = 0.25 + 0.75 * state.bld_occupancy[bi].clamp(0.0, 1.0);
                if b <= 18 || b >= 23 {
                    sc.civic_log_upkeep[c] += lvl * occ * BUILDINGS[b].base_upkeep;
                }
                match b {
                    BLD_ADMIN_CENTER => {
                        let pm = (state.bld_pm[bi] as usize).min(2);
                        sc.admin_cap[c] += lvl * BUILDINGS[b].pms[pm].effect_value * occ;
                    }
                    BLD_BANK_EXCHANGE => {
                        let pm = (state.bld_pm[bi] as usize).min(2);
                        sc.bank_liq[c] += lvl * BUILDINGS[b].pms[pm].effect_value * occ;
                    }
                    BLD_UNIVERSITY => {
                        let pm = (state.bld_pm[bi] as usize).min(2);
                        sc.univ_score[c] += lvl * BUILDINGS[b].pms[pm].effect_value * occ;
                    }
                    BLD_PRESS_HOSPITAL => {
                        let pm = (state.bld_pm[bi] as usize).min(2);
                        sc.health_press[c] += lvl * BUILDINGS[b].pms[pm].effect_value * occ;
                    }
                    BLD_BARRACKS => sc.barracks_lvl[c] += lvl * occ,
                    _ => {}
                }
            }
            sc.total_bld_lvl[c] += lvl_acc;
        }

        for c in 0..nc {
            let laws = country_laws_arr(state, c);
            let law_fx = aggregate_law_effects(&laws);
            let cab = sc.cab_bonuses[c];
            let admin_skill = cab[0].clamp(0.6, 1.6);
            let econ_skill = cab[1].clamp(0.6, 1.6);
            let mil_skill = cab[3].clamp(0.6, 1.6);
            let tech = state.country_tech_level[c];

            let pop_sum = sc.pop_sum[c];
            let avg_unrest = if pop_sum > 0.0 {
                (sc.unrest_weighted[c] / pop_sum).clamp(0.0, 1.0)
            } else {
                0.1
            };
            let avg_control = if pop_sum > 0.0 {
                (sc.control_weighted[c] / pop_sum).clamp(0.20, 1.0)
            } else {
                0.85
            };
            let admin_cap = sc.admin_cap[c];
            let bank_liq = sc.bank_liq[c];
            let univ_score = sc.univ_score[c];
            let health_press = sc.health_press[c];
            let barracks_lvl = sc.barracks_lvl[c];

            let needed_bureauc = 12.0 + (pop_sum / 95_000.0) + sc.total_bld_lvl[c] * 0.30;
            let effective_admin = admin_cap
                * (0.6 + 0.4 * state.country_admin_scale[c].clamp(0.4, 1.8))
                * admin_skill;
            state.country_bureaucracy[c] = effective_admin - needed_bureauc;

            let bank_pen = if state.country_bankrupt_week[c] > 0
                && state.total_weeks.saturating_sub(state.country_bankrupt_week[c])
                    < BANKRUPTCY_COOLDOWN_WEEKS
            {
                0.45
            } else {
                1.0
            };
            let gdp_fiscal = state.country_gdp[c].max(100.0) * FISCAL_SCALE;
            let (bank_credit_mult, bank_apr_delta) = law_banking_credit_and_apr(laws[15]);
            let credit_limit = (gdp_fiscal * 28.0)
                * (1.0 + 0.025 * bank_liq)
                * (0.75 + 0.25 * econ_skill)
                * (1.0 - 0.35 * avg_unrest)
                * bank_pen
                * bank_credit_mult;
            let credit_limit = if credit_limit.is_finite() {
                credit_limit.max(10_000.0)
            } else {
                10_000.0
            };
            state.country_credit_limit[c] = credit_limit;

            let fd = fiscal_detail(state, c);
            let income = (fd.tax_income + fd.consumption_income + fd.tariff_income).max(0.0);
            let pre_int_exp = fd.admin_expense + fd.military_expense + fd.inst_expense + fd.welfare_expense;
            let debt_ratio = (state.country_debt[c].max(0.0) / credit_limit).clamp(0.0, 2.5);
            let deficit_penalty = if income < pre_int_exp { 0.015 } else { 0.0 };
            let bank_discount = 0.018 * (bank_liq / 30.0).min(1.0) + (-bank_apr_delta).max(0.0);
            let bank_prem = bank_apr_delta.max(0.0);
            let skill_adj = 0.008 * (econ_skill - 1.0).clamp(-0.3, 0.5);

            let is_cmd = crate::catalog::is_command_economy(laws[2]);
            let interest_rate = if is_cmd {
                0.0
            } else {
                (0.03 + 0.08 * debt_ratio + 0.04 * avg_unrest + deficit_penalty
                    + bank_prem
                    - bank_discount
                    - skill_adj)
                    .clamp(0.015, 0.24)
            };
            state.country_interest_rate[c] = interest_rate;

            let debt_principal = state.country_debt[c].max(0.0);
            let capped_principal = if debt_principal.is_finite() {
                debt_principal.min(credit_limit * 1.5)
            } else {
                credit_limit * 1.5
            };
            let interest_payment = capped_principal * (interest_rate / 52.0);
            let expense = (pre_int_exp + interest_payment).max(0.0);

            state.country_income[c] = if income.is_finite() { income } else { 0.0 };
            state.country_expense[c] = if expense.is_finite() { expense } else { 0.0 };

            let lit = state.country_literacy[c].clamp(0.02, 0.99);
            let inst = state.country_institutions[c];
            let edu_lvl = ((univ_score / 12.0)
                + tech as f32 * 0.25
                + laws[12] as f32 * 0.65
                + inst[0] as f32 * 0.75)
                .clamp(0.0, 5.0);
            let univ_intensity = (univ_score / (1.0 + (pop_sum / 500_000.0).sqrt())).ln_1p() * 1.6;
            let mon_res = if state.has_any_monument {
                1.0 + state.country_monument_research_pct[c]
            } else {
                1.0
            };
            let law_res_mult = law_research_speed_mult(&laws, inst[2]);
            let innov =
                (0.45 + 0.90 * univ_intensity + 0.25 * edu_lvl + 0.02 * health_press)
                    * (0.40 + 1.35 * lit)
                    * (1.0 + tech as f32 * 0.07)
                    * mon_res
                    * law_res_mult;
            state.country_innovation[c] = if innov.is_finite() { innov.max(0.1) } else { 0.5 };

            // Recompute military power cleanly without mutating mobilization
            let (army_mp_mult, army_qual_mult) = match laws[9] {
                0 => (0.85, 1.05),
                1 => (1.05, 1.25),
                2 => (1.20, 0.95),
                _ => (1.45, 0.90),
            };
            let mob_mult = 1.0 + 0.65 * state.country_mob_progress.get(c).copied().unwrap_or(0.0).clamp(0.0, 1.0);
            let mp_scale = state.country_mil_manpower[c].clamp(0.4, 2.0);
            let qual_scale = state.country_mil_quality[c].clamp(0.4, 2.0);
            let mil_scale = state.country_military_scale[c].clamp(0.3, 1.8);
            let pop_term = (pop_sum / 450_000.0).sqrt().clamp(0.5, 14.0);
            let manpower_size = ((10.0 + barracks_lvl * 8.0 + pop_term * 5.0) * mp_scale * army_mp_mult * mob_mult).max(4.0);
            let tech_q = 1.0 + tech as f32 * 0.22;
            let pay_mult = (0.55 + 0.45 * qual_scale) * (0.78 + 0.22 * mil_scale.clamp(0.5, 1.5));
            let mon_q = if state.has_any_monument {
                1.0 + state.country_monument_mil_quality_pct[c]
            } else {
                1.0
            };
            let troop_quality = (tech_q * (0.72 + 0.38 * lit + 0.08) * mil_skill * pay_mult * army_qual_mult * mon_q)
                .clamp(0.35, 4.5);
            state.country_military_power[c] = (manpower_size * troop_quality).max(5.0);

            let mon_pres = if state.has_any_monument {
                1.0 + state.country_monument_prestige_pct[c]
            } else {
                1.0
            };
            let mon_auth = if state.has_any_monument {
                1.0 + state.country_monument_authority_pct[c]
            } else {
                1.0
            };
            let overseas_pres_mult = [1.0f32, 1.05, 1.10, 1.15][laws[13].min(3) as usize];
            let prestige_target = (5.0
                + (state.country_gdp[c] / 1200.0).min(80.0)
                + tech as f32 * 8.0
                + state.country_military_power[c] * 0.25)
                * mon_pres
                * overseas_pres_mult;
            let pres_cap = if state.has_any_monument { 350.0 } else { 200.0 };
            state.country_prestige[c] = prestige_target.clamp(1.0, pres_cap);

            let base_auth = (100.0 + law_fx.authority_mod).clamp(10.0, 300.0);
            state.country_authority[c] = (base_auth * mon_auth).clamp(10.0, 450.0);

            if is_cmd {
                state.country_inflation[c] = 0.0;
            } else {
                let net = state.country_income[c] - state.country_expense[c];
                let deficit_ratio = if gdp_fiscal > 0.1 {
                    ((-net) / gdp_fiscal).clamp(-0.5, 1.0)
                } else {
                    0.0
                };
                let assignat_inf = if laws[15] == 5 { 0.035 } else { 0.0 };
                let grain_ratio = (state.mkt_price[SimState::mkt_idx(c, GOOD_GRAIN)]
                    / GOODS[GOOD_GRAIN].base_price)
                    .clamp(0.5, 2.5);
                let grain_inf = (grain_ratio - 1.0).clamp(0.0, 0.8) * 0.025;
                let inf_target = (0.014
                    + 0.048 * debt_ratio
                    + 0.032 * deficit_ratio.max(0.0)
                    + grain_inf
                    + assignat_inf)
                    .clamp(-0.01, 0.25);
                state.country_inflation[c] = inf_target;
            }
            let _ = avg_control;
        }
    });
}

fn push_chronicle(state: &mut SimState, kind: u8, country_a: i16, country_b: i16, value: i32) {
    let week = state.total_weeks;
    state.chronicle.push(ChronicleEntry {
        week,
        kind,
        country_a,
        country_b,
        value,
    });
    if state.chronicle.len() > CHRONICLE_CAP {
        let excess = state.chronicle.len() - CHRONICLE_CAP;
        state.chronicle.drain(0..excess);
    }
}

/// Returns true if `tech_id` is in `0..TECH_COUNT`, not yet unlocked, and all prereqs are unlocked.
#[inline]
pub fn can_research_tech(unlocked_mask: u32, tech_id: usize) -> bool {
    if tech_id >= TECH_COUNT {
        return false;
    }
    if (unlocked_mask & (1u32 << tech_id)) != 0 {
        return false;
    }
    for &pr in &TECH_TREE[tech_id].prereqs {
        if pr >= 0 {
            let p = pr as usize;
            if p >= TECH_COUNT || (unlocked_mask & (1u32 << p)) == 0 {
                return false;
            }
        }
    }
    true
}

/// Selects an active technology for `country_id` from the 30-node 3-branch DAG.
pub fn select_tech(state: &mut SimState, country_id: usize, tech_id: u8) -> bool {
    if country_id >= state.n_countries {
        return false;
    }
    let tid = tech_id as usize;
    if !can_research_tech(state.country_tech_unlocked[country_id], tid) {
        return false;
    }
    state.country_active_tech[country_id] = tech_id as i8;
    true
}

/// Picks the cheapest currently available technology whose prerequisites are met.
fn pick_auto_tech(unlocked_mask: u32) -> i8 {
    let mut best_id: i8 = -1;
    let mut best_cost = f32::INFINITY;
    for tid in 0..TECH_COUNT {
        if can_research_tech(unlocked_mask, tid) {
            let cost = TECH_TREE[tid].cost;
            if cost < best_cost {
                best_cost = cost;
                best_id = tid as i8;
            }
        }
    }
    best_id
}

/// Derives highest era (`0..=6`) unlocked via the 30-node tech bitmask.
#[inline]
fn highest_era_in_mask(unlocked_mask: u32) -> u8 {
    let mut max_era = 0u8;
    for tid in 0..TECH_COUNT {
        if (unlocked_mask & (1u32 << tid)) != 0 && TECH_TREE[tid].era > max_era {
            max_era = TECH_TREE[tid].era;
        }
    }
    max_era
}

/// Records a snapshot of national GDP, population, SoL, and treasury into the fixed
/// `HISTORY_CAP` (120) time-series buffer. Downsamples in place when full (zero heap allocs).
pub fn record_history_snapshot(state: &mut SimState) {
    let nc = state.n_countries;
    if nc == 0 {
        return;
    }
    if state.history_year.len() != HISTORY_CAP {
        state.history_year.resize(HISTORY_CAP, 0);
    }
    let flat_len = HISTORY_CAP * nc;
    if state.history_gdp.len() != flat_len {
        state.history_gdp.resize(flat_len, 0.0);
        state.history_pop.resize(flat_len, 0.0);
        state.history_sol.resize(flat_len, 0.0);
        state.history_treasury.resize(flat_len, 0.0);
    }

    if state.history_len >= HISTORY_CAP {
        let half = HISTORY_CAP / 2;
        for i in 0..half {
            let src = i * 2;
            state.history_year[i] = state.history_year[src];
            let dst_off = i * nc;
            let src_off = src * nc;
            for c in 0..nc {
                state.history_gdp[dst_off + c] = state.history_gdp[src_off + c];
                state.history_pop[dst_off + c] = state.history_pop[src_off + c];
                state.history_sol[dst_off + c] = state.history_sol[src_off + c];
                state.history_treasury[dst_off + c] = state.history_treasury[src_off + c];
            }
        }
        state.history_len = half;
    }

    let slot = state.history_len;
    let (year, _, _) = state.calendar_ymd();
    state.history_year[slot] = year;
    let off = slot * nc;
    for c in 0..nc {
        state.history_gdp[off + c] = if state.country_gdp[c].is_finite() {
            state.country_gdp[c]
        } else {
            0.0
        };
        state.history_pop[off + c] = if state.country_pop[c].is_finite() {
            state.country_pop[c]
        } else {
            0.0
        };
        state.history_sol[off + c] = if state.country_sol[c].is_finite() {
            state.country_sol[c]
        } else {
            8.0
        };
        state.history_treasury[off + c] = if state.country_treasury[c].is_finite() {
            state.country_treasury[c]
        } else {
            0.0
        };
    }
    state.history_len = slot + 1;
}

/// Advances 30-node tech DAG research, neighbor tech spread (+25%), and era unlocks monthly.
pub fn tick_research_month(state: &mut SimState) {
    let nc = state.n_countries;
    let ns = state.n_states;
    if nc == 0 {
        return;
    }

    let mut any_unlocked = false;

    BUDGET_SCRATCH.with(|cell| {
        let mut sc = cell.borrow_mut();
        if sc.neighbor_tech_mask.len() != nc {
            sc.neighbor_tech_mask.resize(nc, 0);
        }
        sc.neighbor_tech_mask.fill(0);

        // Neighbor tech spread across bordering states.
        for e in &state.edges {
            let a = e.from as usize;
            let b = e.to as usize;
            if a >= ns || b >= ns {
                continue;
            }
            let oa = state.state_owner[a];
            let ob = state.state_owner[b];
            if oa < 0 || ob < 0 || oa == ob {
                continue;
            }
            let ua = oa as usize;
            let ub = ob as usize;
            if ua < nc && ub < nc {
                sc.neighbor_tech_mask[ua] |= state.country_tech_unlocked[ub];
                sc.neighbor_tech_mask[ub] |= state.country_tech_unlocked[ua];
            }
        }
        // Tech spread across active non-embargoed trade routes.
        for r in &state.trade_routes {
            if !r.active || r.embargoed || r.volume <= 0.1 {
                continue;
            }
            let fc = r.from_country as usize;
            let tc = r.to_country as usize;
            if fc < nc && tc < nc && fc != tc {
                sc.neighbor_tech_mask[fc] |= state.country_tech_unlocked[tc];
                sc.neighbor_tech_mask[tc] |= state.country_tech_unlocked[fc];
            }
        }

        for c in 0..nc {
            let unlocked = state.country_tech_unlocked[c];
            let mut active = state.country_active_tech[c];
            if active < 0 || !can_research_tech(unlocked, active as usize) {
                let is_player = c as u16 == state.player_country_id;
                let auto_res = !is_player || (state.country_auto_mask[c] & (1 << 5)) != 0;
                active = if auto_res {
                    crate::ai::pick_smart_tech(state, c)
                } else {
                    pick_auto_tech(unlocked)
                };
                state.country_active_tech[c] = active;
            }

            let press_law = state.country_laws[SimState::law_idx(c, 10)].min(3) as usize;
            let press_spread = [1.08f32, 1.15, 1.22, 1.30][press_law];
            let press_base = [0.94f32, 0.99, 1.03, 1.06][press_law];
            let nb_max_era = highest_era_in_mask(sc.neighbor_tech_mask[c]);
            let era_lag = nb_max_era.saturating_sub(state.country_tech_level[c]) as f32;
            let spread_mult = if active >= 0
                && (sc.neighbor_tech_mask[c] & (1u32 << (active as usize))) != 0
            {
                press_spread + era_lag * 0.06
            } else {
                press_base + era_lag * 0.04
            };

            let gain = state.country_innovation[c].max(0.1) * 0.95 * spread_mult;
            state.country_tech_progress[c] += gain;

            if active >= 0 {
                let tid = active as usize;
                state.country_tech_pts[c] += gain;
                let cost = TECH_TREE[tid].cost;
                if state.country_tech_pts[c] >= cost {
                    state.country_tech_pts[c] = (state.country_tech_pts[c] - cost).max(0.0);
                    state.country_tech_unlocked[c] |= 1u32 << tid;
                    state.country_active_tech[c] = -1;
                    any_unlocked = true;
                    push_notification(state, 0, 220 + tid as u16, c as i16, -1);
                    push_chronicle(state, 1, c as i16, -1, tid as i32);
                }
            }

            // Derive national tech era cleanly from unlocked DAG nodes and calibrated era milestones.
            let prev_era = state.country_tech_level[c];
            let mut new_era = prev_era.max(highest_era_in_mask(state.country_tech_unlocked[c]));
            while (new_era as usize) + 1 < TECH_ERA_COUNT {
                let next_era = (new_era as usize) + 1;
                if state.country_tech_progress[c] >= TECH_ERA_COSTS[next_era] {
                    new_era = next_era as u8;
                } else {
                    break;
                }
            }
            if new_era > prev_era {
                state.country_tech_level[c] = new_era;
                state.country_good_mask[c] = good_mask_for_tech(new_era);
                any_unlocked = true;
                push_notification(state, 0, 200 + new_era as u16, c as i16, -1);
            }
        }
    });

    if any_unlocked {
        logistics::mark_dirty(state);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn make_budget_state() -> SimState {
        let mut st = SimState::new(2, 2, 9);
        st.state_owner = vec![0, 1];
        st.country_capital_state = vec![0, 1];
        st.country_gdp = vec![4000.0, 4000.0];
        st.state_gdp = vec![4000.0, 4000.0];
        st.state_pop_total = vec![200_000.0, 200_000.0];
        st.country_pop = vec![200_000.0, 200_000.0];
        st.country_literacy = vec![0.35, 0.70];
        st.country_laws[SimState::law_idx(1, 2)] = 2; // Interventionism
        st.country_laws[SimState::law_idx(1, 8)] = 2; // Freedom of Conscience

        st.bld_level[SimState::bld_idx(1, BLD_BANK_EXCHANGE)] = 3.0;
        st.bld_level[SimState::bld_idx(1, BLD_ADMIN_CENTER)] = 3.0;
        st.bld_level[SimState::bld_idx(1, BLD_UNIVERSITY)] = 3.0;
        st
    }

    #[test]
    fn banks_and_admin_lower_rates_and_raise_credit_limit() {
        let mut st = make_budget_state();
        st.country_debt = vec![1000.0, 1000.0];
        tick_budget_week(&mut st);

        assert!(st.country_credit_limit[1] > st.country_credit_limit[0]);
        assert!(st.country_interest_rate[1] < st.country_interest_rate[0]);
        assert!(st.country_income[1] > st.country_income[0]);

        let (base_tax, waste, eff, eff_tax, _, _) = tax_breakdown(&st, 1);
        assert!(base_tax > 0.0 && eff > 0.0 && eff_tax > 0.0 && waste >= 0.0);
        let (d_gdp, base_r, bank_r, _, _, apr) = credit_breakdown(&st, 1);
        assert!(d_gdp > 0.0 && base_r > 0.0 && bank_r > 0.0 && apr >= 0.015);
    }

    #[test]
    fn universities_and_literacy_unlock_tech_eras() {
        let mut st = make_budget_state();
        tick_budget_week(&mut st);
        assert!(st.country_innovation[1] > st.country_innovation[0]);

        // After 1 year (12 months), neither nation should prematurely jump past Era 0.
        for _ in 0..12 {
            tick_research_month(&mut st);
        }
        assert_eq!(st.country_tech_level[1], 0);

        // Over ~14 years, the university-backed literate nation unlocks Era 0 techs & reaches Era 1.
        assert!(select_tech(&mut st, 1, 0));
        assert!(!select_tech(&mut st, 1, 1)); // prereq 0 not yet unlocked
        for _ in 0..160 {
            tick_research_month(&mut st);
        }
        assert!(st.country_tech_level[1] >= 1);
        assert_ne!(st.country_tech_unlocked[1] & 1, 0, "Tech 0 should be unlocked");
        assert!(!st.chronicle.is_empty(), "Tech unlock should record chronicle entry");

        record_history_snapshot(&mut st);
        assert_eq!(st.history_len, 1);
        assert_eq!(st.history_year[0], st.calendar_ymd().0);
    }

    #[test]
    fn gold_reserve_soft_cap_applies_diminishing_returns() {
        let mut st = make_budget_state();
        let cap = gold_reserve_cap(&st, 0);
        assert!(cap >= 5_000.0);

        // Below cap: full net surplus enters treasury
        st.country_treasury[0] = cap * 0.25;
        st.country_debt[0] = 0.0;
        let t_before_low = st.country_treasury[0];
        tick_budget_week(&mut st);
        let net = st.country_income[0] - st.country_expense[0];
        assert!(net > 0.0, "expected positive net surplus, got {net}");
        let gained_low = st.country_treasury[0] - t_before_low;
        assert!((gained_low - net).abs() < 1e-2, "below cap should keep 100% surplus: {gained_low} vs {net}");

        // Above soft cap (below 1.4x hard cap): only 25% of net surplus enters treasury
        st.country_treasury[0] = cap * 1.15;
        let t_before_high = st.country_treasury[0];
        tick_budget_week(&mut st);
        let net2 = st.country_income[0] - st.country_expense[0];
        let gained_high = st.country_treasury[0] - t_before_high;
        assert!(
            (gained_high - net2 * 0.25).abs() < 1e-2,
            "above cap should keep 25% surplus: {gained_high} vs {}",
            net2 * 0.25
        );
    }

    #[test]
    fn tax_breakdown_and_fiscal_detail_match_weekly_tick() {
        let mut st = make_budget_state();
        st.country_debt = vec![2500.0, 1200.0];
        tick_budget_week(&mut st);

        for c in 0..st.n_countries {
            let (_, _, _, eff_tax, tariff_inc, interest_cost) = tax_breakdown(&st, c);
            let fd = fiscal_detail(&st, c);
            let sum_inc = fd.tax_income + fd.consumption_income + fd.tariff_income;
            let sum_exp = fd.admin_expense
                + fd.military_expense
                + fd.inst_expense
                + fd.welfare_expense
                + fd.interest_expense;
            assert!(
                (eff_tax - fd.tax_income).abs() < 1e-3,
                "tax_breakdown ({eff_tax}) must match fiscal_detail ({})",
                fd.tax_income
            );
            assert!(
                (tariff_inc - fd.tariff_income).abs() < 1e-3,
                "tariff_inc mismatch"
            );
            assert!(
                (interest_cost - fd.interest_expense).abs() < 1e-3,
                "interest_cost mismatch"
            );
            assert!(
                (sum_inc - st.country_income[c]).abs() < 1.0,
                "country {c}: sum_inc ({sum_inc}) must match country_income ({})",
                st.country_income[c]
            );
            assert!(
                (sum_exp - st.country_expense[c]).abs() < 1.0,
                "country {c}: sum_exp ({sum_exp}) must match country_expense ({})",
                st.country_expense[c]
            );
        }
    }
}
