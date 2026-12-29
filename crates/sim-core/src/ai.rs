//! Staggered universal utility AI for non-player countries.
//! Zero country-ID branches, zero national spirits, zero monthly CPU spikes:
//! evaluates a deterministic slice of countries per weekly tick.

use std::cell::RefCell;

use crate::catalog::{
    BLD_BANK_EXCHANGE, BLD_COAL_MINE, BLD_GRAIN_FARM, BLD_IRON_MINE, BLD_PORT_DOCK, BLD_RAIL_DEPOT,
    BLD_ROAD_DEPOT, BLD_STEEL_FOUNDRY, BLD_TEXTILE_MILL, BLD_TOOL_WORKS, BLD_TRADE_COMPANY,
    BLD_UNIVERSITY, BUILDINGS, BUILDING_COUNT, GOOD_COAL, GOOD_COUNT, GOOD_GRAIN, GOOD_IRON,
    GOOD_STEEL, GOOD_TOOLS, IG_COUNT,
};
use crate::leaders::hire_pool_leader;
use crate::politics::start_law_enactment;
use crate::state::{
    AgreementKind, ConstructionItem, SimState, TradeRoute, AUTO_GUARD_NO_DEBT,
};
use crate::warfare::offer_peace;

struct AiScratch {
    counts: Vec<usize>,
    offsets: Vec<usize>,
    cursor: Vec<usize>,
    owned_states: Vec<u16>,
    const_count: Vec<u16>,
    route_count: Vec<u16>,
}

impl AiScratch {
    const fn new() -> Self {
        Self {
            counts: Vec::new(),
            offsets: Vec::new(),
            cursor: Vec::new(),
            owned_states: Vec::new(),
            const_count: Vec::new(),
            route_count: Vec::new(),
        }
    }

    fn build_index(&mut self, state: &SimState) {
        let nc = state.n_countries;
        let ns = state.n_states;
        if self.counts.len() != nc {
            self.counts.resize(nc, 0);
            self.offsets.resize(nc + 1, 0);
            self.cursor.resize(nc, 0);
            self.const_count.resize(nc, 0);
            self.route_count.resize(nc, 0);
        }
        self.counts.fill(0);
        self.const_count.fill(0);
        self.route_count.fill(0);

        let mut total_owned = 0usize;
        for s in 0..ns {
            let o = state.state_owner[s];
            if o >= 0 && (o as usize) < nc {
                self.counts[o as usize] += 1;
                total_owned += 1;
            }
        }
        let mut acc = 0usize;
        self.offsets[0] = 0;
        for c in 0..nc {
            self.cursor[c] = acc;
            acc += self.counts[c];
            self.offsets[c + 1] = acc;
        }
        if self.owned_states.len() < total_owned {
            self.owned_states.resize(total_owned, 0);
        }
        for s in 0..ns {
            let o = state.state_owner[s];
            if o >= 0 && (o as usize) < nc {
                let c = o as usize;
                let pos = self.cursor[c];
                self.owned_states[pos] = s as u16;
                self.cursor[c] = pos + 1;
            }
        }
        for q in &state.construction_queue {
            let c = q.country_id as usize;
            if c < nc {
                self.const_count[c] = self.const_count[c].saturating_add(1);
            }
        }
        for r in &state.trade_routes {
            if !r.active {
                continue;
            }
            let fc = r.from_country as usize;
            let tc = r.to_country as usize;
            if fc < nc {
                self.route_count[fc] = self.route_count[fc].saturating_add(1);
            }
            if tc < nc && tc != fc {
                self.route_count[tc] = self.route_count[tc].saturating_add(1);
            }
        }
    }
}

thread_local! {
    static AI_SCRATCH: RefCell<AiScratch> = const { RefCell::new(AiScratch::new()) };
}

/// Queues a single construction item for `country_id` if affordable, unlocked, and not overloaded.
fn ai_queue_building(
    state: &mut SimState,
    c: usize,
    state_id: usize,
    bld_id: usize,
    no_debt_guard: bool,
    active_for_c: &mut u16,
) -> bool {
    if state_id >= state.n_states || bld_id >= BUILDING_COUNT {
        return false;
    }
    if *active_for_c >= 3 {
        return false;
    }
    if state.bld_locked[SimState::bld_idx(state_id, bld_id)] != 0 {
        return false;
    }
    let def = &BUILDINGS[bld_id];
    if def.requires_coastal && state.state_coastal[state_id] == 0 {
        return false;
    }
    if def.requires_river && state.state_river[state_id] == 0 {
        return false;
    }
    if def.pms[0].tech_req > state.country_tech_level[c] {
        return false;
    }
    // Respect resource caps for extraction buildings.
    if def.resource_cap_idx < 6 {
        let cap = state.state_res_caps[state_id * 6 + def.resource_cap_idx as usize];
        let cur = state.bld_level[SimState::bld_idx(state_id, bld_id)];
        if cur >= cap {
            return false;
        }
    }
    let cost = def.construction_cost;
    let cash_cost = cost * crate::economy::CASH_PER_CONST_PT;
    let use_private = state.country_investment_pool[c] >= cash_cost * 0.9;
    let min_treasury = if no_debt_guard { cash_cost * 2.5 } else { cash_cost * 1.6 };
    if !use_private && state.country_treasury[c] < min_treasury {
        return false;
    }
    state.construction_queue.push(ConstructionItem {
        country_id: c as u16,
        state_id: state_id as u16,
        building_id: bld_id as u8,
        target_levels: 1,
        progress: 0.0,
        total_cost: cost,
        from_private: use_private,
    });
    *active_for_c = active_for_c.saturating_add(1);
    if c as u16 == state.player_country_id {
        state.push_ai_log(c, 0, 1, state_id as i32, bld_id as i32);
    }
    true
}

/// Runs utility-driven decisions for a country using pre-indexed `owned_states` (O(owned_states)).
fn step_ai_country_indexed(
    state: &mut SimState,
    c: usize,
    owned_states: &[u16],
    active_const: &mut u16,
    active_routes: u16,
) {
    if c >= state.n_countries || owned_states.is_empty() {
        return;
    }
    let is_player = c as u16 == state.player_country_id;
    let mask = if is_player {
        state.country_auto_mask[c]
    } else {
        0x007F
    };
    if (mask & 0x007F) == 0 {
        return;
    }
    let auto_econ = (mask & (1 << 0)) != 0;
    let auto_trade = (mask & (1 << 1)) != 0;
    let auto_budget = (mask & (1 << 2)) != 0;
    let auto_mil = (mask & (1 << 3)) != 0;
    let auto_politics = (mask & (1 << 6)) != 0;
    let no_debt = (mask & AUTO_GUARD_NO_DEBT) != 0;

    // 1. Fiscal health (domain 2 = Taxes/Budget).
    if auto_budget {
        let net = state.country_income[c] - state.country_expense[c];
        let debt_ratio = if state.country_credit_limit[c] > 0.0 {
            state.country_debt[c] / state.country_credit_limit[c]
        } else {
            0.0
        };
        let old_tax = state.country_tax_rate[c];
        if debt_ratio > 0.55 || (net < -800.0 && state.country_treasury[c] < 6_000.0) {
            state.country_tax_rate[c] = (state.country_tax_rate[c] + 0.02).min(0.42);
        } else if state.country_treasury[c] > 80_000.0
            && net > 1_600.0
            && state.country_tax_rate[c] > 0.16
        {
            state.country_tax_rate[c] = (state.country_tax_rate[c] - 0.01).max(0.14);
        }
        if is_player && (state.country_tax_rate[c] - old_tax).abs() > 0.001 {
            state.push_ai_log(
                c,
                2,
                3,
                (state.country_tax_rate[c] * 100.0).round() as i32,
                0,
            );
        }
    }

    // 2. Find capital & bottleneck state (lowest market access) among owned states.
    let cap_state = state.country_capital_state[c] as usize;
    let mut worst_access_state = cap_state;
    let mut worst_access = 1.1f32;
    let mut best_coastal_state: Option<usize> = None;
    let mut best_harbor = -1.0f32;
    let mut uni_total = 0.0f32;
    let state_count = owned_states.len();

    for &su in owned_states {
        let s = su as usize;
        let acc = state.state_market_access[s];
        if acc < worst_access {
            worst_access = acc;
            worst_access_state = s;
        }
        if state.state_coastal[s] != 0 && state.state_harbor[s] > best_harbor {
            best_harbor = state.state_harbor[s];
            best_coastal_state = Some(s);
        }
        uni_total += state.bld_level[SimState::bld_idx(s, BLD_UNIVERSITY)];
    }

    // 3. Construction & PM Upgrades (domain 0 = Economy/Build).
    let tech = state.country_tech_level[c];
    if auto_econ {
        let mut queued = false;
        if worst_access < 0.68 {
            if tech >= 2
                && state.state_infra_used[worst_access_state]
                    > state.state_infra[worst_access_state]
            {
                queued = ai_queue_building(
                    state,
                    c,
                    worst_access_state,
                    BLD_RAIL_DEPOT,
                    no_debt,
                    active_const,
                );
            }
            if !queued {
                queued = ai_queue_building(
                    state,
                    c,
                    worst_access_state,
                    BLD_ROAD_DEPOT,
                    no_debt,
                    active_const,
                );
            }
        }
        if !queued
            && state.country_literacy[c] < 0.35
            && uni_total < (state_count as f32 * 0.4).max(1.0)
        {
            queued = ai_queue_building(state, c, cap_state, BLD_UNIVERSITY, no_debt, active_const);
        }
        if !queued {
            let g_grain = state.mkt_price[SimState::mkt_idx(c, GOOD_GRAIN)] * (1.0 / 20.0);
            let g_coal = state.mkt_price[SimState::mkt_idx(c, GOOD_COAL)] * (1.0 / 30.0);
            let g_iron = state.mkt_price[SimState::mkt_idx(c, GOOD_IRON)] * (1.0 / 36.0);
            let g_tools = state.mkt_price[SimState::mkt_idx(c, GOOD_TOOLS)] * (1.0 / 48.0);
            let g_steel = state.mkt_price[SimState::mkt_idx(c, GOOD_STEEL)] * (1.0 / 56.0);

            if g_grain > 1.25 {
                queued = ai_queue_building(state, c, cap_state, BLD_GRAIN_FARM, no_debt, active_const);
            } else if g_tools > 1.22 {
                queued = ai_queue_building(state, c, cap_state, BLD_TOOL_WORKS, no_debt, active_const);
            } else if g_steel > 1.25 {
                queued = ai_queue_building(state, c, cap_state, BLD_STEEL_FOUNDRY, no_debt, active_const);
            } else if g_coal > 1.25 {
                for &su in owned_states {
                    let s = su as usize;
                    if state.state_res_caps[s * 6 + 2] >= 1.0
                        && ai_queue_building(state, c, s, BLD_COAL_MINE, no_debt, active_const)
                    {
                        queued = true;
                        break;
                    }
                }
            } else if g_iron > 1.25 {
                for &su in owned_states {
                    let s = su as usize;
                    if state.state_res_caps[s * 6 + 3] >= 1.0
                        && ai_queue_building(state, c, s, BLD_IRON_MINE, no_debt, active_const)
                    {
                        queued = true;
                        break;
                    }
                }
            }
        }
        if !queued {
            let roll = state.rng.range_u32(4);
            match roll {
                0 => {
                    if let Some(cs) = best_coastal_state {
                        queued = ai_queue_building(state, c, cs, BLD_PORT_DOCK, no_debt, active_const);
                    }
                }
                1 => {
                    queued = ai_queue_building(state, c, cap_state, BLD_BANK_EXCHANGE, no_debt, active_const);
                }
                2 => {
                    queued = ai_queue_building(state, c, cap_state, BLD_TRADE_COMPANY, no_debt, active_const);
                }
                _ => {
                    queued = ai_queue_building(state, c, cap_state, BLD_TEXTILE_MILL, no_debt, active_const);
                }
            }
        }
        let _ = queued;

        // 4. Upgrade PMs cleanly as tech era unlocks (respecting per-building locks).
        for &su in owned_states {
            let s = su as usize;
            let b_base = s * BUILDING_COUNT;
            for b in 0..BUILDING_COUNT {
                let bidx = b_base + b;
                if state.bld_level[bidx] <= 0.0 || state.bld_locked[bidx] != 0 {
                    continue;
                }
                let cur_pm = state.bld_pm[bidx] as usize;
                if cur_pm < 2 && BUILDINGS[b].pms[cur_pm + 1].tech_req <= tech {
                    state.bld_pm[bidx] = (cur_pm + 1) as u8;
                    if is_player {
                        state.push_ai_log(c, 0, 2, s as i32, b as i32);
                    }
                }
            }
        }
    }

    // 5. Open a profitable trade route (domain 1 = Trade/Tariffs; skips era-locked goods).
    if auto_trade {
        let trade_law = state.country_laws[SimState::law_idx(c, 3)];
        if trade_law != 0
            && active_routes < 4
            && state.n_countries > 1
            && state.rng.next_f32() < 0.25
        {
            let partner = state.rng.range_u32(state.n_countries as u32) as usize;
            if partner != c {
                let embargoed = state.agreements.iter().any(|a| {
                    a.active
                        && a.kind == AgreementKind::Embargo
                        && ((a.country_a == c as u16 && a.country_b == partner as u16)
                            || (a.country_b == c as u16 && a.country_a == partner as u16))
                });
                if !embargoed {
                    let gmask = state.country_good_mask[c] & state.country_good_mask[partner];
                    let mut best_g = None;
                    let mut best_spread = 0.22f32;
                    for g in 0..GOOD_COUNT {
                        if g == 9 || (gmask & (1u64 << g)) == 0 {
                            continue;
                        }
                        let pc = state.mkt_price[SimState::mkt_idx(c, g)];
                        let pp = state.mkt_price[SimState::mkt_idx(partner, g)];
                        let spread = (pc - pp) / pc.max(1.0);
                        if spread > best_spread {
                            best_spread = spread;
                            best_g = Some(g as u8);
                        }
                    }
                    if let Some(gid) = best_g {
                        let rid = state.alloc_id();
                        state.trade_routes.push(TradeRoute {
                            id: rid,
                            from_country: partner as u16,
                            to_country: c as u16,
                            good_id: gid,
                            volume: 8.0,
                            profit: 0.0,
                            tariff_paid: 0.0,
                            active: true,
                            embargoed: false,
                        });
                        if is_player {
                            state.push_ai_log(c, 1, 4, partner as i32, gid as i32);
                        }
                    }
                }
            }
        }
    }

    // 6. Reform laws & hire ministers (domain 6 = Politics/Laws).
    if auto_politics {
        if !state.country_enactments[c].active && state.rng.next_f32() < 0.12 {
            let mut top_ig = 0usize;
            let mut top_clout = 0.0f32;
            for ig in 0..IG_COUNT {
                let idx = SimState::ig_idx(c, ig);
                if state.ig_in_gov[idx] != 0 && state.ig_clout[idx] > top_clout {
                    top_clout = state.ig_clout[idx];
                    top_ig = ig;
                }
            }
            let idg = state.ig_ideology[SimState::ig_idx(c, top_ig)] as usize;
            if idg < crate::catalog::IDEOLOGY_COUNT {
                let cat = (state.rng.range_u32(7)) as usize;
                let pref = crate::catalog::IDEOLOGIES[idg].preferred[cat];
                if pref >= 0 && state.country_laws[SimState::law_idx(c, cat)] != pref as u8 {
                    if start_law_enactment(state, c, cat as u8, pref as u8) && is_player {
                        state.push_ai_log(c, 6, 5, cat as i32, pref as i32);
                    }
                }
            }
        }

        let appt_law = state.country_laws[SimState::law_idx(c, 5)];
        if appt_law >= 2
            && state.country_treasury[c] > 36_000.0
            && state.rng.next_f32() < 0.08
        {
            let best_pool = state
                .leaders
                .iter()
                .filter(|l| {
                    l.alive
                        && l.assigned_country == -1
                        && (l.admin >= 8 || l.econ >= 8 || l.military >= 8)
                })
                .map(|l| l.id)
                .next();
            if let Some(pid) = best_pool {
                hire_pool_leader(state, c, pid);
            }
        }
    }

    // 8. Rational peace when losing a war (domain 3 = Military).
    if auto_mil && !state.wars.is_empty() {
        let losing_war = state
            .wars
            .iter()
            .find(|w| {
                w.active
                    && ((w.attacker_id == c as u16 && w.war_support_a < 22.0)
                        || (w.defender_id == c as u16 && w.war_support_b < 22.0))
            })
            .map(|w| w.id);
        if let Some(wid) = losing_war {
            if offer_peace(state, wid, c as u16, true) && is_player {
                state.push_ai_log(c, 3, 6, wid as i32, 0);
            }
        }
    }
}

/// Staggered AI step: processes only countries with `c % total_slices == slice_idx`.
/// Uses a single O(ns) CSR index so total cost is O(ns + nc) instead of O(nc * ns).
pub fn tick_ai_slice(state: &mut SimState, slice_idx: usize, total_slices: usize) {
    let slices = total_slices.max(1);
    let nc = state.n_countries;
    if nc == 0 {
        return;
    }
    AI_SCRATCH.with(|cell| {
        let mut sc = cell.borrow_mut();
        sc.build_index(state);
        let AiScratch {
            ref offsets,
            ref owned_states,
            ref mut const_count,
            ref route_count,
            ..
        } = *sc;

        let mut c = slice_idx % slices;
        while c < nc {
            let start = offsets[c];
            let end = offsets[c + 1];
            step_ai_country_indexed(
                state,
                c,
                &owned_states[start..end],
                &mut const_count[c],
                route_count[c],
            );
            c += slices;
        }
    });
}

/// Executes periodic utility-driven decisions for all non-player countries.
pub fn tick_ai_month(state: &mut SimState) {
    tick_ai_slice(state, 0, 1);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ai_slice_is_staggered_and_safe() {
        let mut st = SimState::new(6, 5, 99);
        st.player_country_id = 0;
        for c in 0..5 {
            st.state_owner[c] = c as i32;
            st.country_capital_state[c] = c as u16;
            st.country_treasury[c] = 2500.0;
        }
        st.state_owner[5] = 4;
        for s in 0..4 {
            tick_ai_slice(&mut st, s, 4);
        }
        // Player country never auto-queued by AI.
        assert!(!st.construction_queue.iter().any(|q| q.country_id == 0));
    }
}
