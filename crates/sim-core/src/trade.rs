//! Bilateral trade routes, customs unions, embargoes, tariffs, entrepôt re-export,
//! and trade arc exports. 100% universal, zero hardcoded country bonuses.
//! Zero per-tick heap allocations via reusable `TradeScratch` buffers (O(n_states + n_routes)).

use std::cell::RefCell;

use crate::catalog::{
    get_law_effects, good_unlocked, BLD_BANK_EXCHANGE, BLD_PORT_DOCK, BLD_ROAD_DEPOT,
    BLD_TRADE_COMPANY, BLD_WAREHOUSE, GOODS, GOOD_COUNT, LAW_CATEGORY_COUNT,
};
use crate::economy::{clamp_price, FISCAL_SCALE};
use crate::logistics;
use crate::state::{AgreementKind, SimState, TradeRoute};

const MIN_ROUTE_VOLUME: f32 = 0.0;
const BASE_CONVOY_CAP: f32 = 40.0;
pub const MIN_TARIFF_RATE: f32 = -0.30;
pub const MAX_TARIFF_RATE: f32 = 0.75;

struct TradeScratch {
    n_countries: usize,
    convoy_cap: Vec<f32>,
    fric_mult: Vec<f32>,
    warehouse: Vec<f32>,
    has_inbound: Vec<u8>,
    blocked_pair: Vec<u8>,
    waived_pair: Vec<u8>,
    cu_pair: Vec<u8>,
}

impl TradeScratch {
    const fn new() -> Self {
        Self {
            n_countries: 0,
            convoy_cap: Vec::new(),
            fric_mult: Vec::new(),
            warehouse: Vec::new(),
            has_inbound: Vec::new(),
            blocked_pair: Vec::new(),
            waived_pair: Vec::new(),
            cu_pair: Vec::new(),
        }
    }

    fn prepare(&mut self, nc: usize) {
        let cc = nc.saturating_mul(nc);
        let cg = nc.saturating_mul(GOOD_COUNT);
        if self.n_countries != nc {
            self.convoy_cap.resize(nc, BASE_CONVOY_CAP);
            self.fric_mult.resize(nc, 1.0);
            self.warehouse.resize(nc, 0.0);
            self.has_inbound.resize(cg, 0);
            self.blocked_pair.resize(cc, 0);
            self.waived_pair.resize(cc, 0);
            self.cu_pair.resize(cc, 0);
            self.n_countries = nc;
        }
        self.convoy_cap.fill(BASE_CONVOY_CAP);
        self.fric_mult.fill(0.0); // temporarily holds bourse score
        self.warehouse.fill(0.0);
        self.has_inbound.fill(0);
        self.blocked_pair.fill(0);
        self.waived_pair.fill(0);
        self.cu_pair.fill(0);
    }
}

thread_local! {
    static TRADE_SCRATCH: RefCell<TradeScratch> = const { RefCell::new(TradeScratch::new()) };
}

#[inline]
fn commerce_metrics(state: &SimState, country_id: usize) -> (f32, f32, f32) {
    let mut convoy = BASE_CONVOY_CAP + state.country_tech_level[country_id] as f32 * 15.0;
    let mut bourse = 0.0f32;
    let mut warehouse = 0.0f32;
    let cid = country_id as i32;

    for s in 0..state.n_states {
        if state.state_owner[s] != cid {
            continue;
        }
        let port = state.bld_level[SimState::bld_idx(s, BLD_PORT_DOCK)].max(0.0);
        let trade_co = state.bld_level[SimState::bld_idx(s, BLD_TRADE_COMPANY)].max(0.0);
        let bank = state.bld_level[SimState::bld_idx(s, BLD_BANK_EXCHANGE)].max(0.0);
        let road = state.bld_level[SimState::bld_idx(s, BLD_ROAD_DEPOT)].max(0.0);
        let wh = state.bld_level[SimState::bld_idx(s, BLD_WAREHOUSE)].max(0.0);
        let is_fp = state.state_free_port[s] != 0 && state.state_coastal[s] != 0;

        convoy += port * (if is_fp { 45.0 } else { 36.0 })
            + (if is_fp { 14.0 } else { 0.0 })
            + trade_co * 24.0
            + road * 6.0;
        bourse += bank * 1.2 + trade_co * 1.5 + if is_fp { 1.6 } else { 0.0 };
        warehouse += wh * 1.0 + trade_co * 0.6;
    }

    let overseas_law = state.country_laws[country_id * LAW_CATEGORY_COUNT + 13].min(3) as usize;
    let overseas_convoy_mult = [1.0f32, 1.12, 1.22, 1.35][overseas_law];
    let admin_inst_mult = 1.0 + state.country_institutions[country_id][4] as f32 * 0.06;
    let mon_trade = if state.has_any_monument {
        state.country_monument_trade_pct[country_id]
    } else {
        0.0
    };
    let convoy = (convoy * overseas_convoy_mult * admin_inst_mult * (1.0 + mon_trade)).max(20.0);
    let friction_mult =
        (1.0 / (1.0 + 0.08 * bourse + 0.04 * overseas_law as f32 + 0.5 * mon_trade))
            .clamp(0.25, 1.0);
    (convoy, friction_mult, warehouse)
}

/// Returns true if an active agreement of `kind` exists between two countries.
pub fn has_agreement(state: &SimState, a: u16, b: u16, kind: AgreementKind) -> bool {
    state.agreements.iter().any(|ag| {
        ag.active
            && ag.kind == kind
            && ((ag.country_a == a && ag.country_b == b)
                || (ag.country_a == b && ag.country_b == a))
    })
}

/// Opens a new bilateral trade route between two countries.
pub fn open_trade_route(
    state: &mut SimState,
    from_country: u16,
    to_country: u16,
    good_id: u8,
    initial_volume: f32,
) -> Option<u32> {
    if from_country == to_country
        || from_country as usize >= state.n_countries
        || to_country as usize >= state.n_countries
        || good_id as usize >= GOOD_COUNT
    {
        return None;
    }
    if !good_unlocked(good_id as usize, state.country_tech_level[from_country as usize])
        || !good_unlocked(good_id as usize, state.country_tech_level[to_country as usize])
    {
        return None;
    }
    let id = state.alloc_id();
    let embargoed = has_agreement(state, from_country, to_country, AgreementKind::Embargo)
        || logistics::are_at_war(state, from_country as i32, to_country as i32);
    state.trade_routes.push(TradeRoute {
        id,
        from_country,
        to_country,
        good_id,
        volume: if embargoed {
            0.0
        } else {
            initial_volume.clamp(0.0, 200.0)
        },
        profit: 0.0,
        tariff_paid: 0.0,
        active: true,
        embargoed,
    });
    Some(id)
}

/// Closes an active trade route cleanly.
pub fn close_trade_route(state: &mut SimState, route_id: u32) -> bool {
    if let Some(r) = state.trade_routes.iter_mut().find(|r| r.id == route_id) {
        r.active = false;
        r.volume = 0.0;
        r.profit = 0.0;
        r.tariff_paid = 0.0;
        true
    } else {
        false
    }
}

/// Sets per-good import tariff / subsidy stance (`-0.30..0.0` = Import Subsidy/Rebate, `0.0` = Free, `0.0..0.75` = Import Duty).
pub fn set_good_tariff(state: &mut SimState, country_id: usize, good_id: usize, tariff: f32) {
    if country_id < state.n_countries && good_id < GOOD_COUNT {
        state.mkt_tariff[SimState::mkt_idx(country_id, good_id)] =
            tariff.clamp(MIN_TARIFF_RATE, MAX_TARIFF_RATE);
    }
}

/// Sets per-good export duty / bounty stance (`-0.30..0.0` = Export Bounty, `0.0` = Free, `0.0..0.75` = Export Duty).
pub fn set_good_export_tariff(state: &mut SimState, country_id: usize, good_id: usize, tariff: f32) {
    if country_id < state.n_countries && good_id < GOOD_COUNT {
        let idx = SimState::mkt_idx(country_id, good_id);
        if idx < state.mkt_export_tariff.len() {
            state.mkt_export_tariff[idx] = tariff.clamp(MIN_TARIFF_RATE, MAX_TARIFF_RATE);
        }
    }
}

/// Bulk-sets import tariff / subsidy stance (`-0.30..=0.75`) across a category (`0..=4`) or all goods (`category == 255`).
pub fn set_bulk_tariff(state: &mut SimState, country_id: usize, category: u8, tariff: f32) {
    if country_id >= state.n_countries {
        return;
    }
    let clamped = tariff.clamp(MIN_TARIFF_RATE, MAX_TARIFF_RATE);
    for g in 0..GOOD_COUNT {
        if category == 255 || GOODS[g].category == category {
            state.mkt_tariff[SimState::mkt_idx(country_id, g)] = clamped;
        }
    }
}

/// Bulk-sets export duty / bounty stance (`-0.30..=0.75`) across a category (`0..=4`) or all goods (`category == 255`).
pub fn set_bulk_export_tariff(state: &mut SimState, country_id: usize, category: u8, tariff: f32) {
    if country_id >= state.n_countries {
        return;
    }
    let clamped = tariff.clamp(MIN_TARIFF_RATE, MAX_TARIFF_RATE);
    for g in 0..GOOD_COUNT {
        if category == 255 || GOODS[g].category == category {
            let idx = SimState::mkt_idx(country_id, g);
            if idx < state.mkt_export_tariff.len() {
                state.mkt_export_tariff[idx] = clamped;
            }
        }
    }
}

#[inline]
pub fn effective_import_tariff(state: &SimState, country_id: usize, good_id: usize) -> f32 {
    let good_tariff = state.mkt_tariff[SimState::mkt_idx(country_id, good_id)]
        .clamp(MIN_TARIFF_RATE, MAX_TARIFF_RATE);
    if good_tariff < 0.0 {
        let credit_lim = state.country_credit_limit[country_id];
        let headroom =
            state.country_treasury[country_id] + credit_lim - state.country_debt[country_id];
        if credit_lim <= 0.0 || headroom > 200.0 {
            return good_tariff.clamp(MIN_TARIFF_RATE, 0.0);
        }
        return 0.0;
    }
    let trade_law = state.country_laws[country_id * LAW_CATEGORY_COUNT + 3];
    if trade_law == 3 {
        // Historical Free Trade (post-1846 Britain / Cobden-Chevalier): revenue duties capped at 5% max.
        return good_tariff.clamp(0.0, 0.05);
    }
    let law_rate = get_law_effects(3, trade_law).tariff_rate.max(0.0);
    let mut extra_tariff = 0.0f32;
    for cat in 0..LAW_CATEGORY_COUNT {
        if cat != 3 {
            extra_tariff += get_law_effects(cat, state.country_laws[country_id * LAW_CATEGORY_COUNT + cat]).tariff_rate;
        }
    }
    let eff = (0.75 * good_tariff + 0.25 * (law_rate + extra_tariff).max(0.0)).clamp(0.0, MAX_TARIFF_RATE);
    eff
}

#[inline]
pub fn effective_export_tariff(state: &SimState, country_id: usize, good_id: usize) -> f32 {
    let idx = SimState::mkt_idx(country_id, good_id);
    let raw = if idx < state.mkt_export_tariff.len() {
        state.mkt_export_tariff[idx].clamp(MIN_TARIFF_RATE, MAX_TARIFF_RATE)
    } else {
        0.0
    };
    if raw < 0.0 {
        let credit_lim = state.country_credit_limit[country_id];
        let headroom =
            state.country_treasury[country_id] + credit_lim - state.country_debt[country_id];
        if credit_lim <= 0.0 || headroom > 200.0 {
            return raw.clamp(MIN_TARIFF_RATE, 0.0);
        }
        return 0.0;
    }
    let trade_law = state.country_laws[country_id * LAW_CATEGORY_COUNT + 3];
    if trade_law == 3 {
        // Free Trade eliminates export taxes (free export of domestic goods).
        return 0.0;
    }
    raw
}

/// Returns `(unit_margin, unit_transport_cost, unit_tariff)` for a route pair.
pub fn trade_route_margin(
    state: &SimState,
    from_country: usize,
    to_country: usize,
    good_id: usize,
) -> (f32, f32, f32) {
    if from_country == to_country
        || from_country >= state.n_countries
        || to_country >= state.n_countries
        || good_id >= GOOD_COUNT
    {
        return (0.0, 0.0, 0.0);
    }
    let fc = from_country as u16;
    let tc = to_country as u16;
    let (_, fric_a, _) = commerce_metrics(state, from_country);
    let (_, fric_b, _) = commerce_metrics(state, to_country);
    let avg_fric = 0.5 * (fric_a + fric_b);

    let in_cu = has_agreement(state, fc, tc, AgreementKind::CustomsUnion);
    let has_pact = has_agreement(state, fc, tc, AgreementKind::TradePact);

    let pact_mult = if in_cu {
        0.65
    } else if has_pact {
        0.72
    } else {
        1.0
    };

    let raw_ship = logistics::country_pair_ship_cost(state, from_country, to_country)
        * GOODS[good_id].transport_weight
        * 0.45;
    let transport_cost = (raw_ship * avg_fric * pact_mult).max(0.05);

    let p_src = clamp_price(state.mkt_price[SimState::mkt_idx(from_country, good_id)], good_id);
    let p_dst = clamp_price(state.mkt_price[SimState::mkt_idx(to_country, good_id)], good_id);

    let t_imp = effective_import_tariff(state, to_country, good_id);
    let t_exp = effective_export_tariff(state, from_country, good_id);
    let (eff_imp, eff_exp) = if in_cu || has_pact {
        (t_imp.min(0.0), t_exp.min(0.0))
    } else {
        (t_imp, t_exp)
    };
    let unit_tariff = p_dst * eff_imp + p_src * eff_exp;
    let margin = p_dst - p_src - transport_cost - unit_tariff;
    (margin, transport_cost, unit_tariff)
}

/// Resolves active trade routes in O(n_states + n_routes) with zero per-tick allocations.
pub fn tick_trade_week(state: &mut SimState) {
    for v in &mut state.state_trade_vol {
        *v *= 0.25;
    }

    let nc = state.n_countries;
    let ns = state.n_states;
    if nc == 0 {
        return;
    }
    for c in 0..nc {
        if c < state.country_fx_weekly_net.len() {
            state.country_fx_weekly_net[c] = 0.0;
        }
        if c < state.country_tariff_collected.len() {
            state.country_tariff_collected[c] = 0.0;
        }
    }
    if state.trade_routes.is_empty() {
        return;
    }

    TRADE_SCRATCH.with(|cell| {
        let mut sc = cell.borrow_mut();
        sc.prepare(nc);

        // Single-pass national commerce metrics (replaces per-route O(n_states) scans).
        for c in 0..nc {
            sc.convoy_cap[c] += state.country_tech_level[c] as f32 * 15.0;
        }
        for s in 0..ns {
            let owner = state.state_owner[s];
            if owner < 0 || owner as usize >= nc {
                continue;
            }
            let c = owner as usize;
            let port = state.bld_level[SimState::bld_idx(s, BLD_PORT_DOCK)].max(0.0);
            let trade_co = state.bld_level[SimState::bld_idx(s, BLD_TRADE_COMPANY)].max(0.0);
            let bank = state.bld_level[SimState::bld_idx(s, BLD_BANK_EXCHANGE)].max(0.0);
            let road = state.bld_level[SimState::bld_idx(s, BLD_ROAD_DEPOT)].max(0.0);
            let wh = state.bld_level[SimState::bld_idx(s, BLD_WAREHOUSE)].max(0.0);
            let is_fp = state.state_free_port[s] != 0 && state.state_coastal[s] != 0;

            sc.convoy_cap[c] += port * (if is_fp { 45.0 } else { 36.0 })
                + (if is_fp { 14.0 } else { 0.0 })
                + trade_co * 24.0
                + road * 6.0;
            sc.fric_mult[c] += bank * 1.2 + trade_co * 1.5 + if is_fp { 1.6 } else { 0.0 };
            sc.warehouse[c] += wh * 1.0 + trade_co * 0.6;
        }
        for c in 0..nc {
            let overseas_law = state.country_laws[c * LAW_CATEGORY_COUNT + 13].min(3) as usize;
            let overseas_convoy_mult = [1.0f32, 1.12, 1.22, 1.35][overseas_law];
            let admin_inst_mult = 1.0 + state.country_institutions[c][4] as f32 * 0.06;
            let mon_trade = if state.has_any_monument {
                state.country_monument_trade_pct[c]
            } else {
                0.0
            };
            sc.convoy_cap[c] =
                (sc.convoy_cap[c] * overseas_convoy_mult * admin_inst_mult * (1.0 + mon_trade))
                    .max(20.0);
            sc.fric_mult[c] = (1.0
                / (1.0 + 0.08 * sc.fric_mult[c] + 0.04 * overseas_law as f32 + 0.5 * mon_trade))
                .clamp(0.25, 1.0);
        }

        // Precompute war/embargo/trade-pact/CU lookup tables.
        for w in &state.wars {
            if !w.active {
                continue;
            }
            let a = w.attacker_id as usize;
            let b = w.defender_id as usize;
            if a < nc && b < nc {
                sc.blocked_pair[a * nc + b] = 1;
                sc.blocked_pair[b * nc + a] = 1;
            }
        }
        for ag in &state.agreements {
            if !ag.active {
                continue;
            }
            let a = ag.country_a as usize;
            let b = ag.country_b as usize;
            if a >= nc || b >= nc {
                continue;
            }
            match ag.kind {
                AgreementKind::Embargo => {
                    sc.blocked_pair[a * nc + b] = 1;
                    sc.blocked_pair[b * nc + a] = 1;
                }
                AgreementKind::CustomsUnion => {
                    sc.cu_pair[a * nc + b] = 1;
                    sc.cu_pair[b * nc + a] = 1;
                    sc.waived_pair[a * nc + b] = 1;
                    sc.waived_pair[b * nc + a] = 1;
                }
                AgreementKind::TradePact => {
                    sc.waived_pair[a * nc + b] = 1;
                    sc.waived_pair[b * nc + a] = 1;
                }
                _ => {}
            }
        }

        // Precompute active inbound imports for entrepôt re-export detection.
        for r in &state.trade_routes {
            if r.active && !r.embargoed && r.volume > 0.25 {
                let tc = r.to_country as usize;
                let g = r.good_id as usize;
                if tc < nc && g < GOOD_COUNT {
                    sc.has_inbound[tc * GOOD_COUNT + g] = 1;
                }
            }
        }

        let n_routes = state.trade_routes.len();
        for i in 0..n_routes {
            if !state.trade_routes[i].active {
                continue;
            }
            let fc = state.trade_routes[i].from_country as usize;
            let tc = state.trade_routes[i].to_country as usize;
            let g = state.trade_routes[i].good_id as usize;

            if fc >= nc || tc >= nc || g >= GOOD_COUNT || fc == tc {
                state.trade_routes[i].active = false;
                continue;
            }
            let gbit = 1u128 << g;
            if (state.country_good_mask[fc] & gbit) == 0 || (state.country_good_mask[tc] & gbit) == 0 {
                state.trade_routes[i].volume = 0.0;
                state.trade_routes[i].profit = 0.0;
                state.trade_routes[i].tariff_paid = 0.0;
                continue;
            }

            let pair_idx = fc * nc + tc;
            let embargoed = sc.blocked_pair[pair_idx] != 0;
            state.trade_routes[i].embargoed = embargoed;
            if embargoed {
                state.trade_routes[i].volume = 0.0;
                state.trade_routes[i].profit = 0.0;
                state.trade_routes[i].tariff_paid = 0.0;
                continue;
            }

            let avg_fric = 0.5 * (sc.fric_mult[fc] + sc.fric_mult[tc]);
            let pact_mult = if sc.cu_pair[pair_idx] != 0 {
                0.65
            } else if sc.waived_pair[pair_idx] != 0 {
                0.72
            } else {
                1.0
            };
            let raw_ship = logistics::country_pair_ship_cost(state, fc, tc)
                * GOODS[g].transport_weight
                * 0.45;
            let ship_cost = (raw_ship * avg_fric * pact_mult).max(0.05);

            let p_src = clamp_price(state.mkt_price[SimState::mkt_idx(fc, g)], g);
            let p_dst = clamp_price(state.mkt_price[SimState::mkt_idx(tc, g)], g);
            let t_imp = effective_import_tariff(state, tc, g);
            let t_exp = effective_export_tariff(state, fc, g);
            let (eff_imp, eff_exp) = if sc.waived_pair[pair_idx] != 0 {
                (t_imp.min(0.0), t_exp.min(0.0))
            } else {
                (t_imp, t_exp)
            };
            let unit_imp_duty = p_dst * eff_imp;
            let unit_exp_duty = p_src * eff_exp;
            let unit_tariff = unit_imp_duty + unit_exp_duty;
            let margin = p_dst - p_src - ship_cost - unit_tariff;

            let max_convoy = sc.convoy_cap[fc].min(sc.convoy_cap[tc]);
            let trade_law_from = state.country_laws[fc * LAW_CATEGORY_COUNT + 3];
            let trade_law_to = state.country_laws[tc * LAW_CATEGORY_COUNT + 3];
            let cmd_from = crate::catalog::is_command_economy(state.country_laws[fc * LAW_CATEGORY_COUNT + 2]);
            let cmd_to = crate::catalog::is_command_economy(state.country_laws[tc * LAW_CATEGORY_COUNT + 2]);
            // Closed Autarky (State-Directed + Isolationism) completely halts foreign trade!
            if (cmd_from && trade_law_from == 0) || (cmd_to && trade_law_to == 0) {
                state.trade_routes[i].volume = 0.0;
                state.trade_routes[i].profit = 0.0;
                state.trade_routes[i].tariff_paid = 0.0;
                continue;
            }
            let eff_tariff = eff_imp.max(eff_exp);
            let min_tariff = eff_imp.min(eff_exp);
            let policy_mult = if trade_law_from == 0 || trade_law_to == 0 {
                // Statutory Isolationism (e.g. Tokugawa Sakoku / Haijin): only trace licensed smuggling/treaty ports
                0.20
            } else if min_tariff < -0.01 {
                (1.45 + (-min_tariff) * 0.85).clamp(1.45, 1.72)
            } else if trade_law_to == 3 || trade_law_from == 3 || eff_tariff <= 0.05 {
                1.45
            } else {
                (1.15 - eff_tariff * 0.8).clamp(0.45, 1.15)
            };

            let is_reexport = (sc.has_inbound[fc * GOOD_COUNT + g] != 0
                || state.mkt_imported[SimState::mkt_idx(fc, g)] > 0.25)
                && (sc.warehouse[fc] >= 1.5 || sc.warehouse[tc] >= 1.5);
            let entrepot_mult = if is_reexport { 1.30 } else { 1.0 };

            let target_vol = if margin > 0.0 {
                let base = 4.0 + margin * 2.2;
                (base * policy_mult * entrepot_mult).clamp(1.0, max_convoy)
            } else {
                (state.trade_routes[i].volume * 0.72).max(MIN_ROUTE_VOLUME)
            };

            let old_vol = state.trade_routes[i].volume;
            let mut new_vol = (0.60 * old_vol + 0.40 * target_vol).clamp(0.0, max_convoy);
            // Command Economy FX Bridge: non-barter imports require Foreign Exchange reserve.
            let bilateral_barter = (cmd_from && cmd_to) || sc.waived_pair[pair_idx] != 0;
            if cmd_to && !bilateral_barter && new_vol > 0.0 {
                let fx_avail = state.country_fx_reserve.get(tc).copied().unwrap_or(0.0).max(0.0);
                let unit_fx_cost = (p_dst * FISCAL_SCALE * 0.50).max(0.01);
                let max_fx_vol = fx_avail / unit_fx_cost;
                if max_fx_vol < new_vol {
                    new_vol = max_fx_vol.max(0.0);
                }
            }
            let profit = new_vol * margin * if is_reexport { 1.25 } else { 1.0 };
            let imp_duty_paid = (new_vol * unit_imp_duty * FISCAL_SCALE).max(0.0);
            let exp_duty_paid = (new_vol * unit_exp_duty * FISCAL_SCALE).max(0.0);
            let tariff_paid = imp_duty_paid + exp_duty_paid;

            state.trade_routes[i].volume = new_vol;
            state.trade_routes[i].profit = if profit.is_finite() { profit } else { 0.0 };
            state.trade_routes[i].tariff_paid = if tariff_paid.is_finite() {
                tariff_paid
            } else {
                0.0
            };

            let fi = SimState::mkt_idx(fc, g);
            let ti = SimState::mkt_idx(tc, g);
            state.mkt_exported[fi] += new_vol;
            state.mkt_imported[ti] += new_vol;
            state.mkt_demand[fi] += new_vol;
            state.mkt_supply[ti] += new_vol;
            if new_vol > 0.25 {
                sc.has_inbound[tc * GOOD_COUNT + g] = 1;
            }

            if cmd_from {
                if !bilateral_barter {
                    let fx_gain = new_vol * p_src * FISCAL_SCALE * 0.50;
                    if fx_gain.is_finite() && fx_gain > 0.0 {
                        state.country_fx_reserve[fc] += fx_gain;
                        state.country_fx_weekly_net[fc] += fx_gain;
                    }
                }
            } else if exp_duty_paid.is_finite() && exp_duty_paid > 0.0 {
                state.country_treasury[fc] += exp_duty_paid;
                if fc < state.country_tariff_collected.len() {
                    state.country_tariff_collected[fc] += exp_duty_paid;
                }
            }
            if cmd_to {
                if !bilateral_barter {
                    let fx_cost = new_vol * p_dst * FISCAL_SCALE * 0.50;
                    if fx_cost.is_finite() && fx_cost > 0.0 {
                        state.country_fx_reserve[tc] = (state.country_fx_reserve[tc] - fx_cost).max(0.0);
                        state.country_fx_weekly_net[tc] -= fx_cost;
                    }
                }
            } else if imp_duty_paid.is_finite() && imp_duty_paid > 0.0 {
                state.country_treasury[tc] += imp_duty_paid;
                if tc < state.country_tariff_collected.len() {
                    state.country_tariff_collected[tc] += imp_duty_paid;
                }
            }

            let cap_f = state.country_capital_state[fc] as usize;
            let cap_t = state.country_capital_state[tc] as usize;
            if profit > 0.0 {
                let broker_cash = profit * 0.35 * FISCAL_SCALE;
                let broker_pop = profit * 0.35 * 0.025;
                if !cmd_from {
                    state.country_investment_pool[fc] += broker_cash * 0.55;
                }
                if !cmd_to {
                    state.country_investment_pool[tc] += broker_cash * 0.45;
                }
                if cap_f < ns {
                    state.pop_wealth[SimState::pop_idx(cap_f, 2)] += broker_pop * 0.15;
                    state.pop_wealth[SimState::pop_idx(cap_f, 8)] += broker_pop * 0.05;
                }
                if cap_t < ns {
                    state.pop_wealth[SimState::pop_idx(cap_t, 2)] += broker_pop * 0.10;
                }
            }
            if cap_f < ns {
                state.state_trade_vol[cap_f] += new_vol;
            }
            if cap_t < ns {
                state.state_trade_vol[cap_t] += new_vol;
            }
        }
    });
}

/// Rebuilds `state.export_arcs` with `[from_state, to_state, volume, good_id, profit, tariff_paid]`
/// sextuplets for rich trade-line rendering (direction, commodity, profit & tariff tooltips).
pub fn rebuild_trade_arcs(state: &mut SimState) {
    state.export_arcs.clear();
    let nc = state.n_countries;
    for r in &state.trade_routes {
        if !r.active || r.embargoed || r.volume <= 0.1 {
            continue;
        }
        if r.from_country as usize >= nc || r.to_country as usize >= nc {
            continue;
        }
        let s_from = state.country_capital_state[r.from_country as usize];
        let s_to = state.country_capital_state[r.to_country as usize];
        state.export_arcs.push(s_from as f32);
        state.export_arcs.push(s_to as f32);
        state.export_arcs.push(r.volume);
        state.export_arcs.push(r.good_id as f32);
        state.export_arcs.push(r.profit);
        state.export_arcs.push(r.tariff_paid);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::catalog::GOOD_CLOTHES;
    use crate::state::{Agreement, EdgeKind, GraphEdge};

    fn make_trade_state() -> SimState {
        let mut st = SimState::new(2, 2, 55);
        st.state_owner = vec![0, 1];
        st.country_capital_state = vec![0, 1];
        st.edges.push(GraphEdge {
            from: 0,
            to: 1,
            distance_km: 120.0,
            terrain_mult: 1.0,
            kind: EdgeKind::Sea,
        });
        st.rebuild_adjacency();
        logistics::recompute_logistics_if_dirty(&mut st);

        st.mkt_price[SimState::mkt_idx(0, GOOD_CLOTHES)] = 20.0;
        st.mkt_price[SimState::mkt_idx(1, GOOD_CLOTHES)] = 60.0;
        st.mkt_tariff[SimState::mkt_idx(0, GOOD_CLOTHES)] = 0.0;
        st.mkt_tariff[SimState::mkt_idx(1, GOOD_CLOTHES)] = 0.10;
        st
    }

    #[test]
    fn profitable_route_grows_and_embargo_halts() {
        let mut st = make_trade_state();
        let rid = open_trade_route(&mut st, 0, 1, GOOD_CLOTHES as u8, 5.0).unwrap();
        let t_before = st.country_treasury[1];
        tick_trade_week(&mut st);

        assert!(st.trade_routes[0].volume > 5.0);
        assert!(st.trade_routes[0].profit > 0.0);
        assert!(st.country_treasury[1] > t_before);

        rebuild_trade_arcs(&mut st);
        assert_eq!(st.export_arcs.len(), 6);

        st.agreements.push(Agreement {
            country_a: 0,
            country_b: 1,
            kind: AgreementKind::Embargo,
            active: true,
            started_week: 1,
        });
        tick_trade_week(&mut st);
        assert_eq!(st.trade_routes[0].volume, 0.0);
        assert!(st.trade_routes[0].embargoed);

        assert!(close_trade_route(&mut st, rid));
        assert!(!st.trade_routes[0].active);
    }

    #[test]
    fn customs_union_waives_tariff() {
        let mut st = make_trade_state();
        let (_, _, t_normal) = trade_route_margin(&st, 0, 1, GOOD_CLOTHES);
        assert!(t_normal > 0.0);

        st.agreements.push(Agreement {
            country_a: 0,
            country_b: 1,
            kind: AgreementKind::CustomsUnion,
            active: true,
            started_week: 0,
        });
        let (_, _, t_union) = trade_route_margin(&st, 0, 1, GOOD_CLOTHES);
        assert_eq!(t_union, 0.0);
    }

    #[test]
    fn export_duty_bounty_and_free_trade_cap() {
        let mut st = make_trade_state();
        set_good_export_tariff(&mut st, 0, GOOD_CLOTHES, 0.25);
        assert!((effective_export_tariff(&st, 0, GOOD_CLOTHES) - 0.25).abs() < 1e-5);
        // Free Trade (3) eliminates export duties & caps import duties at 5% revenue-only
        st.country_laws[0 * LAW_CATEGORY_COUNT + 3] = 3;
        assert_eq!(effective_export_tariff(&st, 0, GOOD_CLOTHES), 0.0);
        set_good_tariff(&mut st, 0, GOOD_CLOTHES, 0.50);
        assert!((effective_import_tariff(&st, 0, GOOD_CLOTHES) - 0.05).abs() < 1e-5);
        // Export bounty (-0.15) stays active & boosts margin
        set_good_export_tariff(&mut st, 0, GOOD_CLOTHES, -0.15);
        assert!((effective_export_tariff(&st, 0, GOOD_CLOTHES) - (-0.15)).abs() < 1e-5);
        // Verify real collected tariffs populate country_tariff_collected (no double-count)
        let rid = open_trade_route(&mut st, 0, 1, GOOD_CLOTHES as u8, 8.0).unwrap();
        assert!(rid > 0);
        let t1_before = st.country_treasury[1];
        tick_trade_week(&mut st);
        assert!(st.country_tariff_collected[1] > 0.0);
        assert!((st.country_treasury[1] - t1_before - st.country_tariff_collected[1]).abs() < 0.05);
    }
}
