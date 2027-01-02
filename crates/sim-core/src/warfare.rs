//! Zero-micro Strategic Theater & Supply-Line warfare, bilateral relations (-100..+100),
//! diplomatic actions, and Victoria 3-style escalating Diplomatic Plays.
//! 100% universal, zero hardcoded country scripts.

use std::cell::RefCell;

use crate::catalog::{BLD_BARRACKS, BLD_PORT_DOCK, GOOD_ARMS, GOOD_GRAIN, GOOD_GUNPOWDER, GOOD_STEEL};
use crate::leaders::{cabinet_bonuses, compute_all_cabinet_bonuses};
use crate::state::{
    Agreement, AgreementKind, ChronicleEntry, DiplomaticPlay, EdgeKind, Notification, SimState,
    Theater, War, CHRONICLE_CAP, MAX_ENVOYS,
};

struct WarfareScratch {
    barracks: Vec<f32>,
    pop: Vec<f32>,
    officers: Vec<f32>,
    soldiers: Vec<f32>,
    at_war: Vec<u8>,
    cab_bonuses: Vec<[f32; 4]>,
    supply_cache: Vec<f32>,
    auto_peace: Vec<(u32, u16)>,
    // Zero-allocation scratch buffers for automated envoys (scales to 220+ countries)
    bit_stride: usize,
    ns: usize,
    envoy_tables_valid: bool,
    envoy_tables_week: u32,
    envoy_tables_edges: usize,
    envoy_tables_ag_len: usize,
    neighbor_bits: Vec<u64>,
    ally_bits: Vec<u64>,
    trade_bits: Vec<u64>,
    war_bits: Vec<u64>,
    gp_flags: Vec<u8>,
    state_counts: Vec<u16>,
    gp_scores: Vec<(f32, usize)>,
    envoy_retry_week: Vec<u32>,
}

impl WarfareScratch {
    const fn new() -> Self {
        Self {
            barracks: Vec::new(),
            pop: Vec::new(),
            officers: Vec::new(),
            soldiers: Vec::new(),
            at_war: Vec::new(),
            cab_bonuses: Vec::new(),
            supply_cache: Vec::new(),
            auto_peace: Vec::new(),
            bit_stride: 0,
            ns: 0,
            envoy_tables_valid: false,
            envoy_tables_week: u32::MAX,
            envoy_tables_edges: 0,
            envoy_tables_ag_len: 0,
            neighbor_bits: Vec::new(),
            ally_bits: Vec::new(),
            trade_bits: Vec::new(),
            war_bits: Vec::new(),
            gp_flags: Vec::new(),
            state_counts: Vec::new(),
            gp_scores: Vec::new(),
            envoy_retry_week: Vec::new(),
        }
    }

    fn prepare(&mut self, nc: usize) {
        if self.barracks.len() != nc {
            self.barracks.resize(nc, 0.0);
            self.pop.resize(nc, 0.0);
            self.officers.resize(nc, 0.0);
            self.soldiers.resize(nc, 0.0);
            self.at_war.resize(nc, 0);
            self.cab_bonuses.resize(nc, [1.0; 4]);
            self.supply_cache.resize(nc, 0.5);
            self.envoy_retry_week.clear();
            self.envoy_retry_week.resize(nc * MAX_ENVOYS, 0);
            self.envoy_tables_valid = false;
        }
        self.barracks.fill(0.0);
        self.pop.fill(0.0);
        self.officers.fill(0.0);
        self.soldiers.fill(0.0);
        self.at_war.fill(0);
        self.auto_peace.clear();
    }

    fn prepare_envoy_tables(&mut self, state: &SimState, force: bool) {
        let nc = state.n_countries;
        let ns = state.n_states;
        let stride = (nc + 63) / 64;
        let total_words = nc * stride;
        if self.bit_stride != stride || self.neighbor_bits.len() != total_words || self.ns != ns {
            self.bit_stride = stride;
            self.ns = ns;
            self.neighbor_bits.resize(total_words, 0);
            self.ally_bits.resize(total_words, 0);
            self.trade_bits.resize(total_words, 0);
            self.war_bits.resize(total_words, 0);
            self.envoy_tables_valid = false;
        }
        if self.gp_flags.len() != nc {
            self.gp_flags.resize(nc, 0);
            self.state_counts.resize(nc, 0);
            self.envoy_tables_valid = false;
        }
        self.war_bits.fill(0);
        for w in &state.wars {
            if !w.active {
                continue;
            }
            let a = w.attacker_id as usize;
            let b = w.defender_id as usize;
            if a < nc && b < nc && a != b {
                self.war_bits[a * stride + (b >> 6)] |= 1u64 << (b & 63);
                self.war_bits[b * stride + (a >> 6)] |= 1u64 << (a & 63);
            }
        }
        let need_rebuild = force
            || !self.envoy_tables_valid
            || self.envoy_tables_edges != state.edges.len()
            || self.envoy_tables_ag_len != state.agreements.len()
            || nc <= 40
            || state.total_weeks.wrapping_sub(self.envoy_tables_week) >= 4;
        if !need_rebuild {
            return;
        }
        self.envoy_tables_valid = true;
        self.envoy_tables_week = state.total_weeks;
        self.envoy_tables_edges = state.edges.len();
        self.envoy_tables_ag_len = state.agreements.len();

        self.neighbor_bits.fill(0);
        self.ally_bits.fill(0);
        self.trade_bits.fill(0);
        self.gp_flags.fill(0);
        self.state_counts.fill(0);
        self.gp_scores.clear();

        let ns = state.n_states;
        for s in 0..ns {
            let ow = state.state_owner[s];
            if ow >= 0 && (ow as usize) < nc {
                self.state_counts[ow as usize] = self.state_counts[ow as usize].saturating_add(1);
            }
        }

        // Country land/river/strait neighbor adjacency from graph edges
        for e in &state.edges {
            if e.kind == EdgeKind::Sea {
                continue;
            }
            let f = e.from as usize;
            let t = e.to as usize;
            if f < ns && t < ns {
                let oa = state.state_owner[f];
                let ob = state.state_owner[t];
                if oa >= 0 && ob >= 0 && oa != ob && (oa as usize) < nc && (ob as usize) < nc {
                    let a = oa as usize;
                    let b = ob as usize;
                    self.neighbor_bits[a * stride + (b >> 6)] |= 1u64 << (b & 63);
                    self.neighbor_bits[b * stride + (a >> 6)] |= 1u64 << (a & 63);
                }
            }
        }

        // Allies & trade pacts from active agreements
        for ag in &state.agreements {
            if !ag.active {
                continue;
            }
            let a = ag.country_a as usize;
            let b = ag.country_b as usize;
            if a >= nc || b >= nc || a == b {
                continue;
            }
            match ag.kind {
                AgreementKind::Alliance | AgreementKind::DefensivePact | AgreementKind::CustomsUnion => {
                    self.ally_bits[a * stride + (b >> 6)] |= 1u64 << (b & 63);
                    self.ally_bits[b * stride + (a >> 6)] |= 1u64 << (a & 63);
                    if ag.kind == AgreementKind::CustomsUnion {
                        self.trade_bits[a * stride + (b >> 6)] |= 1u64 << (b & 63);
                        self.trade_bits[b * stride + (a >> 6)] |= 1u64 << (a & 63);
                    }
                }
                AgreementKind::TradePact => {
                    self.trade_bits[a * stride + (b >> 6)] |= 1u64 << (b & 63);
                    self.trade_bits[b * stride + (a >> 6)] |= 1u64 << (a & 63);
                }
                AgreementKind::Embargo => {}
            }
        }

        // Active trade route partners
        for r in &state.trade_routes {
            if !r.active || r.embargoed {
                continue;
            }
            let a = r.from_country as usize;
            let b = r.to_country as usize;
            if a < nc && b < nc && a != b {
                self.trade_bits[a * stride + (b >> 6)] |= 1u64 << (b & 63);
                self.trade_bits[b * stride + (a >> 6)] |= 1u64 << (a & 63);
            }
        }

        // Top-6 Great Powers by composite prestige + GDP score
        for c in 0..nc {
            if self.state_counts[c] == 0 {
                continue;
            }
            let score = state.country_prestige[c] + state.country_gdp[c] * 0.004;
            self.gp_scores.push((score, c));
        }
        self.gp_scores
            .sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap_or(std::cmp::Ordering::Equal));
        let gp_n = self.gp_scores.len().min(6);
        for i in 0..gp_n {
            self.gp_flags[self.gp_scores[i].1] = 1;
        }
    }

    #[inline]
    fn has_bit(bits: &[u64], stride: usize, a: usize, b: usize) -> bool {
        (bits[a * stride + (b >> 6)] & (1u64 << (b & 63))) != 0
    }
}

thread_local! {
    static WARFARE_SCRATCH: RefCell<WarfareScratch> = const { RefCell::new(WarfareScratch::new()) };
}

pub fn invalidate_scratch() {
    WARFARE_SCRATCH.with(|cell| {
        let mut sc = cell.borrow_mut();
        sc.envoy_retry_week.fill(0);
        sc.envoy_tables_valid = false;
    });
}

// War Goal kinds
pub const GOAL_HUMILIATE: u8 = 0;
pub const GOAL_STATE_CESSION: u8 = 1;
pub const GOAL_REPARATIONS: u8 = 2;
pub const GOAL_OPEN_MARKET: u8 = 3;
pub const GOAL_CUSTOMS_UNION: u8 = 4;
pub const GOAL_COLONIAL_DISPUTE: u8 = 5;
pub const GOAL_INDEPENDENCE: u8 = 6;

// Multi-Province Peace Deal clause bitmask
pub const PEACE_TERM_REPARATIONS: u32 = 1 << 0;
pub const PEACE_TERM_OPEN_MARKET: u32 = 1 << 1;
pub const PEACE_TERM_CUSTOMS_UNION: u32 = 1 << 2;
pub const PEACE_TERM_HUMILIATE: u32 = 1 << 3;

pub const PEACE_COST_REPARATIONS: i32 = 22;
pub const PEACE_COST_OPEN_MARKET: i32 = 18;
pub const PEACE_COST_CUSTOMS_UNION: i32 = 26;
pub const PEACE_COST_HUMILIATE: i32 = 14;
pub const PEACE_ABSOLUTE_MAX_STATES: usize = 5;

#[inline]
pub fn peace_term_flag_for_goal(goal_kind: u8) -> u32 {
    match goal_kind {
        GOAL_REPARATIONS => PEACE_TERM_REPARATIONS,
        GOAL_OPEN_MARKET => PEACE_TERM_OPEN_MARKET,
        GOAL_CUSTOMS_UNION => PEACE_TERM_CUSTOMS_UNION,
        GOAL_HUMILIATE => PEACE_TERM_HUMILIATE,
        _ => 0,
    }
}

/// Computes the top-6 Great Power bitmask (up to 512 countries) by composite prestige + GDP score.
pub fn great_power_mask(state: &SimState) -> crate::state::BitSet512 {
    let nc = state.n_countries.min(512);
    let mut scores: Vec<(f32, usize)> = Vec::with_capacity(nc);
    for c in 0..nc {
        let sc = state.country_prestige.get(c).copied().unwrap_or(0.0)
            + state.country_gdp.get(c).copied().unwrap_or(0.0) * 0.004;
        scores.push((sc, c));
    }
    scores.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap_or(std::cmp::Ordering::Equal));
    let mut mask = crate::state::BitSet512::ZERO;
    for &(_, c) in scores.iter().take(6) {
        mask.set(c);
    }
    mask
}

/// Returns `(has_coast, port_score)` for naval blockade & amphibious calculations.
pub fn country_port_score(state: &SimState, country_id: usize) -> (bool, f32) {
    if country_id >= state.n_countries {
        return (false, 0.0);
    }
    let owner = country_id as i32;
    let mut has_coast = false;
    let mut score = 0.0f32;
    for s in 0..state.n_states {
        if state.state_owner[s] == owner && state.state_coastal[s] != 0 {
            has_coast = true;
            let ports = state.bld_level[SimState::bld_idx(s, BLD_PORT_DOCK)];
            score += 0.5 + ports * 0.75 + state.state_harbor[s].clamp(0.0, 1.0) * 0.35;
        }
    }
    (has_coast, score)
}

/// Computes whether a `blockader` with `posture` imposes a port-weighted naval blockade on `target`.
pub fn compute_blockade_strength(
    state: &SimState,
    blockader: usize,
    target: usize,
    posture: u8,
) -> (bool, f32) {
    if posture != POSTURE_RAID_BLOCKADE {
        return (false, 0.0);
    }
    let (atk_coast, atk_ports) = country_port_score(state, blockader);
    let (def_coast, def_ports) = country_port_score(state, target);
    if !atk_coast || !def_coast || atk_ports <= 0.1 {
        return (false, 0.0);
    }
    let ratio = (atk_ports / (def_ports + 1.5)).min(1.35);
    let strength = (0.25 + ratio * 0.56).clamp(0.20, 1.0);
    (true, strength)
}

/// Detects an amphibious landing when `focus_state` is coastal and `attacker_id` lacks a land/river edge to it.
pub fn theater_amphibious_mult(
    state: &SimState,
    focus_state: usize,
    attacker_id: u16,
) -> (bool, f32) {
    if focus_state >= state.n_states || state.state_coastal[focus_state] == 0 {
        return (false, 1.0);
    }
    let atk = attacker_id as i32;
    if state.state_owner[focus_state] == atk {
        return (false, 1.0);
    }
    let has_land_link = if state.adj_offset.len() > focus_state + 1 {
        let start = state.adj_offset[focus_state];
        let end = state.adj_offset[focus_state + 1];
        (start..end).any(|k| {
            let e = state.edges[state.adj_edge_idx[k]];
            let nb = state.adj_neighbors[k] as usize;
            (e.kind == EdgeKind::Land || e.kind == EdgeKind::River)
                && nb < state.n_states
                && state.state_owner[nb] == atk
        })
    } else {
        state.edges.iter().any(|e| {
            if e.kind != EdgeKind::Land && e.kind != EdgeKind::River {
                return false;
            }
            let f = e.from as usize;
            let t = e.to as usize;
            (t == focus_state && f < state.n_states && state.state_owner[f] == atk)
                || (f == focus_state && t < state.n_states && state.state_owner[t] == atk)
        })
    };
    if has_land_link {
        return (false, 1.0);
    }
    let (_, port_score) = country_port_score(state, attacker_id as usize);
    let tech = state
        .country_tech_level
        .get(attacker_id as usize)
        .copied()
        .unwrap_or(0) as f32;
    let mult = (0.76 + (port_score * 0.015).min(0.11) + tech * 0.015).clamp(0.76, 0.96);
    (true, mult)
}

/// Counts how many enemy states are currently occupied by `occupier`.
fn count_occupied_enemy_states(state: &SimState, occupier: u16, owner: u16) -> usize {
    let occ_i = occupier as i32;
    let own_i = owner as i32;
    let mut n = 0usize;
    let lim = state.state_occupied_by.len().min(state.n_states);
    for sid in 0..lim {
        if state.state_occupied_by[sid] == occ_i && state.state_owner[sid] == own_i {
            n += 1;
        }
    }
    n
}

/// Computes the dynamic War Score budget (`0..=100`) available to `from_country_id` in `war_id`.
pub fn peace_war_score_budget(state: &SimState, war_id: u32, from_country_id: u16) -> i32 {
    let Some(war) = state.wars.iter().find(|w| w.id == war_id && w.active) else {
        return 0;
    };
    if from_country_id != war.attacker_id && from_country_id != war.defender_id {
        return 0;
    }
    let is_attacker = from_country_id == war.attacker_id;
    let enemy_id = if is_attacker { war.defender_id } else { war.attacker_id };
    let progress = state
        .theaters
        .iter()
        .find(|t| t.war_id == war_id && t.active)
        .map(|t| t.front_progress)
        .unwrap_or(0.0);
    let my_prog = if is_attacker { progress } else { -progress };
    let enemy_ws = if is_attacker { war.war_support_b } else { war.war_support_a };
    let occ_by_me = count_occupied_enemy_states(state, from_country_id, enemy_id);
    let raw = my_prog.max(0.0) * 0.65 + (100.0 - enemy_ws).max(0.0) * 0.45 + occ_by_me as f32 * 8.0;
    raw.round().clamp(0.0, 100.0) as i32
}

/// Dynamic conflict-scaled province cession cap (`1..=5`).
/// Returns `(max_states, cas_bonus, dur_bonus, scale_bonus)`.
pub fn peace_max_cession_states(
    state: &SimState,
    war_id: u32,
    from_country_id: u16,
) -> (usize, i32, i32, i32) {
    let Some(war) = state.wars.iter().find(|w| w.id == war_id && w.active) else {
        return (1, 0, 0, 0);
    };
    let enemy_id = if from_country_id == war.attacker_id {
        war.defender_id
    } else {
        war.attacker_id
    };
    let (total_cas, occ_by_me) = state
        .theaters
        .iter()
        .find(|t| t.war_id == war_id && t.active)
        .map(|t| (t.casualties_a + t.casualties_b, count_occupied_enemy_states(state, from_country_id, enemy_id)))
        .unwrap_or((0.0, 0));
    let cas_bonus = if total_cas >= 60_000.0 {
        2
    } else if total_cas >= 20_000.0 {
        1
    } else {
        0
    };
    let (cur_year, _, _) = state.calendar_ymd();
    let elapsed_years = cur_year.saturating_sub(war.start_year);
    let dur_bonus = if elapsed_years >= 1 { 1 } else { 0 };
    let gp = great_power_mask(state);
    let is_gp_war = gp.contains(war.attacker_id as usize) || gp.contains(war.defender_id as usize);
    let scale_bonus = if is_gp_war || occ_by_me >= 3 { 1 } else { 0 };
    let max_states = (1 + cas_bonus + dur_bonus + scale_bonus).clamp(1, PEACE_ABSOLUTE_MAX_STATES as i32) as usize;
    (max_states, cas_bonus, dur_bonus, scale_bonus)
}

/// Computes the War Score cost of annexing `state_id` (`18..=32` base, `-20%` discount if occupied).
pub fn peace_state_cession_cost(
    state: &SimState,
    state_id: usize,
    occupied_by_requester: bool,
) -> i32 {
    if state_id >= state.n_states {
        return 32;
    }
    let pop = state.state_pop_total[state_id].max(0.0);
    let gdp = state.state_gdp[state_id].max(0.0);
    let base = (18.0 + (pop / 400_000.0).min(10.0) + (gdp / 1200.0).min(4.0)).round() as i32;
    let clamped = base.clamp(18, 32);
    if occupied_by_requester {
        ((clamped as f32 * 0.80).round() as i32).max(12)
    } else {
        clamped
    }
}

/// Computes total War Score cost of a multi-province treaty packet `(cost, budget, max_states, states_valid)`.
pub fn peace_deal_cost(
    state: &SimState,
    war_id: u32,
    from_country_id: u16,
    term_flags: u32,
    ceded_states: &[u16],
) -> (i32, i32, usize, bool) {
    let Some(war) = state.wars.iter().find(|w| w.id == war_id && w.active) else {
        return (0, 0, 1, false);
    };
    if from_country_id != war.attacker_id && from_country_id != war.defender_id {
        return (0, 0, 1, false);
    }
    let enemy_id = if from_country_id == war.attacker_id {
        war.defender_id
    } else {
        war.attacker_id
    };
    let enemy_u = enemy_id as usize;
    let budget = peace_war_score_budget(state, war_id, from_country_id);
    let (max_states, _, _, _) = peace_max_cession_states(state, war_id, from_country_id);

    let mut cost = 0i32;
    if (term_flags & PEACE_TERM_REPARATIONS) != 0 {
        cost += PEACE_COST_REPARATIONS;
    }
    if (term_flags & PEACE_TERM_OPEN_MARKET) != 0 {
        cost += PEACE_COST_OPEN_MARKET;
    }
    if (term_flags & PEACE_TERM_CUSTOMS_UNION) != 0 {
        cost += PEACE_COST_CUSTOMS_UNION;
    }
    if (term_flags & PEACE_TERM_HUMILIATE) != 0 {
        cost += PEACE_COST_HUMILIATE;
    }

    let mut valid = ceded_states.len() <= max_states;
    let enemy_cap = state.country_capital_state.get(enemy_u).copied().unwrap_or(u16::MAX);
    let req_i = from_country_id as i32;
    let enemy_i = enemy_id as i32;
    let enemy_owned_count = state.state_owner.iter().filter(|&&o| o == enemy_i).count();
    for (idx, &sid_u16) in ceded_states.iter().enumerate() {
        let sid = sid_u16 as usize;
        // Forbid taking a multi-state realm's capital; allow annexing an enemy's final rump capital.
        let forbidden_cap = sid_u16 == enemy_cap && enemy_owned_count > 1;
        if sid >= state.n_states
            || forbidden_cap
            || state.state_owner[sid] != enemy_i
            || ceded_states[..idx].contains(&sid_u16)
        {
            valid = false;
            continue;
        }
        let occ = state.state_occupied_by.get(sid).copied().unwrap_or(-1) == req_i;
        cost += peace_state_cession_cost(state, sid, occ);
    }
    (cost, budget, max_states, valid)
}

fn execute_peace_clause(state: &mut SimState, win_id: u16, lose_id: u16, clause_flag: u32) {
    let win_u = win_id as usize;
    let lose_u = lose_id as usize;
    match clause_flag {
        PEACE_TERM_REPARATIONS => {
            let rep = (state.country_gdp[lose_u] * 5.0).clamp(3_000.0, 40_000.0);
            if crate::catalog::is_command_economy(state.country_laws[SimState::law_idx(lose_u, 2)]) {
                let paid = state.country_fx_reserve[lose_u].min(rep);
                state.country_fx_reserve[lose_u] = (state.country_fx_reserve[lose_u] - paid).max(0.0);
                state.country_treasury[win_u] += paid;
            } else {
                state.country_treasury[lose_u] -= rep;
                if state.country_treasury[lose_u] < 0.0 {
                    state.country_debt[lose_u] += -state.country_treasury[lose_u];
                    state.country_treasury[lose_u] = 0.0;
                }
                state.country_treasury[win_u] += rep;
            }
        }
        PEACE_TERM_OPEN_MARKET => {
            state.country_tariff_level[lose_u] = 0.0;
            state.country_laws[SimState::law_idx(lose_u, 3)] = 3; // Free Trade
        }
        PEACE_TERM_CUSTOMS_UNION => {
            if !state.agreements.iter().any(|a| {
                a.active
                    && a.kind == AgreementKind::CustomsUnion
                    && ((a.country_a == win_id && a.country_b == lose_id)
                        || (a.country_a == lose_id && a.country_b == win_id))
            }) {
                state.agreements.push(Agreement {
                    country_a: win_id,
                    country_b: lose_id,
                    kind: AgreementKind::CustomsUnion,
                    active: true,
                    started_week: state.total_weeks,
                });
            }
        }
        PEACE_TERM_HUMILIATE => {
            state.country_prestige[win_u] += 25.0;
            state.country_prestige[lose_u] = (state.country_prestige[lose_u] - 15.0).max(0.0);
        }
        _ => {}
    }
}

/// Executes a custom multi-province peace treaty within the dynamic conflict-scaled cap & War Score budget.
pub fn offer_peace_deal(
    state: &mut SimState,
    war_id: u32,
    from_country_id: u16,
    term_flags: u32,
    ceded_states: &[u16],
) -> bool {
    if term_flags == 0 && ceded_states.is_empty() {
        return offer_peace(state, war_id, from_country_id, true);
    }
    let Some(widx) = state.wars.iter().position(|w| w.id == war_id && w.active) else {
        return false;
    };
    let war = state.wars[widx];
    let is_attacker = from_country_id == war.attacker_id;
    let is_defender = from_country_id == war.defender_id;
    if !is_attacker && !is_defender {
        return false;
    }
    let (cost, budget, _max_states, valid) =
        peace_deal_cost(state, war_id, from_country_id, term_flags, ceded_states);
    if !valid {
        return false;
    }
    let enemy_ws = if is_attacker { war.war_support_b } else { war.war_support_a };
    let accepted = cost <= budget || (enemy_ws < 10.0 && cost <= budget + 15);
    if !accepted {
        return false;
    }

    let win_id = from_country_id;
    let lose_id = if is_attacker { war.defender_id } else { war.attacker_id };
    let mut last_ceded_sid: Option<usize> = None;
    for &sid_u16 in ceded_states {
        let sid = sid_u16 as usize;
        if sid < state.n_states && state.state_owner[sid] == lose_id as i32 {
            state.state_owner[sid] = win_id as i32;
            state.state_occupied_by[sid] = -1;
            state.state_control[sid] = 0.55;
            last_ceded_sid = Some(sid);
        }
    }
    if let Some(last_sid) = last_ceded_sid {
        let still_owns = state.state_owner.iter().any(|&o| o == lose_id as i32);
        if !still_owns {
            state.push_world_news(
                crate::state::NEWS_REALM_ANNEXED,
                win_id as i16,
                lose_id as i16,
                last_sid as i16,
                1.0,
                format!("Realm #{} Annexed", lose_id + 1),
                format!("Realm #{} absorbed the final province in peace negotiations.", win_id + 1),
            );
            crate::camps::convert_country_to_exile(state, lose_id as usize, last_sid, win_id as i16);
        }
    }
    for flag in [
        PEACE_TERM_REPARATIONS,
        PEACE_TERM_OPEN_MARKET,
        PEACE_TERM_CUSTOMS_UNION,
        PEACE_TERM_HUMILIATE,
    ] {
        if (term_flags & flag) != 0 {
            execute_peace_clause(state, win_id, lose_id, flag);
        }
    }
    state.country_prestige[win_id as usize] += 10.0 + (ceded_states.len() as f32) * 5.0;
    state.logistics_dirty = true;

    state.wars[widx].active = false;
    for th in &mut state.theaters {
        if th.war_id == war_id {
            th.active = false;
        }
    }
    let att_i = war.attacker_id as i32;
    let def_i = war.defender_id as i32;
    for sid in 0..state.state_occupied_by.len().min(state.n_states) {
        let occ = state.state_occupied_by[sid];
        if (occ == att_i && state.state_owner[sid] == def_i)
            || (occ == def_i && state.state_owner[sid] == att_i)
            || (occ == att_i && !is_country_at_war(state, war.attacker_id))
            || (occ == def_i && !is_country_at_war(state, war.defender_id))
        {
            state.state_occupied_by[sid] = -1;
        }
    }
    push_chronicle(
        state,
        CHRON_PEACE_SIGNED,
        war.attacker_id as i16,
        war.defender_id as i16,
        (ceded_states.len() as i32).max(1),
    );
    state.push_world_news(
        crate::state::NEWS_PEACE_SIGNED,
        win_id as i16,
        lose_id as i16,
        ceded_states.first().map(|&x| x as i16).unwrap_or(-1),
        (ceded_states.len() as f32).max(1.0),
        format!("Peace Treaty: #{} & #{}", war.attacker_id + 1, war.defender_id + 1),
        format!("Hostilities concluded ({} provinces ceded).", ceded_states.len()),
    );
    let nid = state.alloc_id();
    state.notifications.push(Notification {
        id: nid,
        week: state.total_weeks,
        severity: 1,
        code: 201,
        country_id: from_country_id as i16,
        state_id: ceded_states.first().map(|&x| x as i16).unwrap_or(-1),
    });
    true
}

/// Great-Power Crisis Congress intervention (`OP_CONGRESS_INTERVENE = 59`).
/// Actions: `0 = Mediate Truce`, `1 = Back Initiator`, `2 = Back Target`, `3 = Demand Concession (GP only)`.
pub fn congress_intervene(
    state: &mut SimState,
    play_id: u32,
    actor_country_id: u16,
    action: u8,
) -> bool {
    let actor = actor_country_id as usize;
    if actor >= state.n_countries || actor >= 512 || action > 3 {
        return false;
    }
    let gp_mask = great_power_mask(state);
    let is_gp = gp_mask.contains(actor);
    let Some(idx) = state
        .diplomatic_plays
        .iter()
        .position(|p| p.id == play_id && p.active)
    else {
        return false;
    };
    let init = state.diplomatic_plays[idx].initiator;
    let targ = state.diplomatic_plays[idx].target;
    if actor_country_id == init || actor_country_id == targ {
        return false;
    }
    match action {
        0 => {
            // Mediate Truce: cool escalation & extend congress clock
            let cost = 250.0f32;
            let drop = if state.country_treasury[actor] >= cost {
                state.country_treasury[actor] -= cost;
                18.0
            } else {
                12.0
            };
            let pl = &mut state.diplomatic_plays[idx];
            pl.escalation = (pl.escalation - drop).max(0.0);
            pl.weeks_left = pl.weeks_left.saturating_add(4).min(24);
            pl.stage = if pl.escalation < 35.0 { 0 } else if pl.escalation < 75.0 { 1 } else { 2 };
            modify_relation(state, actor, init as usize, 6.0);
            modify_relation(state, actor, targ as usize, 6.0);
            state.country_prestige[actor] += 4.0;
        }
        1 => {
            // Back Initiator
            let pl = &mut state.diplomatic_plays[idx];
            pl.backers_targ.clear(actor);
            pl.backers_init.set(actor);
            pl.escalation = (pl.escalation + 6.0).min(100.0);
            modify_relation(state, actor, init as usize, 10.0);
            modify_relation(state, actor, targ as usize, -12.0);
        }
        2 => {
            // Back Target
            let pl = &mut state.diplomatic_plays[idx];
            pl.backers_init.clear(actor);
            pl.backers_targ.set(actor);
            pl.escalation = (pl.escalation - 4.0).max(0.0);
            modify_relation(state, actor, targ as usize, 10.0);
            modify_relation(state, actor, init as usize, -12.0);
        }
        3 => {
            // Demand Concession (Great Power only)
            if !is_gp {
                return false;
            }
            let pl = &mut state.diplomatic_plays[idx];
            pl.escalation = (pl.escalation - 10.0).max(0.0);
            pl.weeks_left = pl.weeks_left.saturating_add(2).min(24);
            pl.stage = if pl.escalation < 35.0 { 0 } else if pl.escalation < 75.0 { 1 } else { 2 };
            let init_u = init as usize;
            state.country_prestige[init_u] = (state.country_prestige[init_u] - 8.0).max(0.0);
            modify_relation(state, actor, init_u, -6.0);
            state.country_prestige[actor] += 3.0;
        }
        _ => return false,
    }
    push_chronicle(
        state,
        CHRON_DIPLO_ACTION,
        actor_country_id as i16,
        init as i16,
        (20 + action) as i32,
    );
    true
}

// Theater postures
pub const POSTURE_HOLD: u8 = 0;
pub const POSTURE_ADVANCE: u8 = 1;
pub const POSTURE_RAID_BLOCKADE: u8 = 2;

// Chronicle event kinds (universal)
pub const CHRON_WAR_DECLARED: u8 = 0;
pub const CHRON_TECH_UNLOCKED: u8 = 1;
pub const CHRON_PEACE_SIGNED: u8 = 2;
pub const CHRON_PLAY_STARTED: u8 = 3;
pub const CHRON_PLAY_BACKDOWN: u8 = 4;
pub const CHRON_DIPLO_ACTION: u8 = 5;
pub const CHRON_JOURNAL_DONE: u8 = 6;
pub const CHRON_LAW_ENACTED: u8 = 7;
pub const CHRON_DAUGHTER_CREATED: u8 = 8;
pub const CHRON_DAUGHTER_RELEASED: u8 = 9;
pub const CHRON_DAUGHTER_ANNEXED: u8 = 10;

/// Appends a chronicle item, preserving the ring cap `CHRONICLE_CAP` (64).
pub fn push_chronicle(
    state: &mut SimState,
    kind: u8,
    country_a: i16,
    country_b: i16,
    value: i32,
) {
    if state.chronicle.len() >= CHRONICLE_CAP {
        let drop = state.chronicle.len() + 1 - CHRONICLE_CAP;
        state.chronicle.drain(0..drop);
    }
    state.chronicle.push(ChronicleEntry {
        week: state.total_weeks,
        kind,
        country_a,
        country_b,
        value,
    });
}

#[inline]
pub fn rel_idx(nc: usize, a: usize, b: usize) -> usize {
    a * nc + b
}

#[inline]
pub fn get_relation(state: &SimState, a: usize, b: usize) -> f32 {
    let nc = state.n_countries;
    if a >= nc || b >= nc || state.relations.len() < nc * nc {
        return 0.0;
    }
    if a == b {
        return 100.0;
    }
    state.relations[rel_idx(nc, a, b)]
}

#[inline]
pub fn modify_relation(state: &mut SimState, a: usize, b: usize, delta: f32) {
    let nc = state.n_countries;
    if a >= nc || b >= nc || a == b {
        return;
    }
    if state.relations.len() < nc * nc {
        state.relations.resize(nc * nc, 0.0);
    }
    let cur = state.relations[rel_idx(nc, a, b)];
    let next = (cur + delta).clamp(-100.0, 100.0);
    state.relations[rel_idx(nc, a, b)] = next;
    state.relations[rel_idx(nc, b, a)] = next;
}

#[inline]
pub fn is_rival(state: &SimState, a: usize, b: usize) -> bool {
    if a >= state.n_countries || b >= state.n_countries || a >= 512 || b >= 512 {
        return false;
    }
    state.rival_mask[a].contains(b) || state.rival_mask[b].contains(a)
}

#[inline]
pub fn are_countries_at_war(state: &SimState, a: u16, b: u16) -> bool {
    state.wars.iter().any(|w| {
        w.active
            && ((w.attacker_id == a && w.defender_id == b)
                || (w.attacker_id == b && w.defender_id == a))
    })
}

/// Initializes symmetric universal baseline relations (`-15..+25`) from borders, trade, and laws.
pub fn init_baseline_relations(state: &mut SimState) {
    let nc = state.n_countries;
    if nc == 0 {
        return;
    }
    if state.relations.len() != nc * nc {
        state.relations.resize(nc * nc, 0.0);
    }
    state.relations.fill(0.0);
    for c in 0..nc {
        state.relations[rel_idx(nc, c, c)] = 100.0;
    }

    // Shared land borders create mild strategic friction.
    for e in &state.edges {
        let f = e.from as usize;
        let t = e.to as usize;
        if f < state.n_states && t < state.n_states {
            let oa = state.state_owner[f];
            let ob = state.state_owner[t];
            if oa >= 0 && ob >= 0 && oa != ob && (oa as usize) < nc && (ob as usize) < nc {
                let idx_ab = rel_idx(nc, oa as usize, ob as usize);
                if state.relations[idx_ab] == 0.0 {
                    state.relations[idx_ab] = -8.0;
                    state.relations[rel_idx(nc, ob as usize, oa as usize)] = -8.0;
                }
            }
        }
    }

    // Similar governance / trade laws warm relations slightly.
    for a in 0..nc {
        let gov_a = state.country_laws[SimState::law_idx(a, 0)];
        let trd_a = state.country_laws[SimState::law_idx(a, 3)];
        for b in (a + 1)..nc {
            let gov_b = state.country_laws[SimState::law_idx(b, 0)];
            let trd_b = state.country_laws[SimState::law_idx(b, 3)];
            let mut bonus = 0.0f32;
            if gov_a == gov_b {
                bonus += 6.0;
            }
            if trd_a >= 2 && trd_b >= 2 {
                bonus += 8.0;
            }
            if bonus != 0.0 {
                modify_relation(state, a, b, bonus);
            }
        }
    }

    // Active starting trade routes foster goodwill.
    for i in 0..state.trade_routes.len() {
        let r = state.trade_routes[i];
        if r.active {
            modify_relation(state, r.from_country as usize, r.to_country as usize, 12.0);
        }
    }
}

/// Applies a diplomatic action (`CommandOpcode::DiplomaticAction = 24`):
/// `0=improve (+15)`, `1=harm (-20)`, `2=rival`, `3=unrival`, `4=ally (>=25)`,
/// `5=defensive (>=10)`, `6=guarantee`.
pub fn apply_diplomatic_action(
    state: &mut SimState,
    actor: u16,
    target: u16,
    action_kind: u8,
) -> bool {
    let a = actor as usize;
    let b = target as usize;
    if a == b || a >= state.n_countries || b >= state.n_countries {
        return false;
    }

    match action_kind {
        0 => {
            // Improve relations
            modify_relation(state, a, b, 15.0);
        }
        1 => {
            // Harm relations
            modify_relation(state, a, b, -20.0);
        }
        2 => {
            // Declare rival
            state.rival_mask[a].set(b);
            modify_relation(state, a, b, -25.0);
            for ag in &mut state.agreements {
                if ag.active
                    && (ag.kind == AgreementKind::Alliance
                        || ag.kind == AgreementKind::DefensivePact)
                    && ((ag.country_a == actor && ag.country_b == target)
                        || (ag.country_a == target && ag.country_b == actor))
                {
                    ag.active = false;
                }
            }
            state.agreements.retain(|ag| ag.active);
        }
        3 => {
            // End rivalry
            state.rival_mask[a].clear(b);
            modify_relation(state, a, b, 10.0);
        }
        4 => {
            // Alliance (requires relations >= 25, not rivals, not at war)
            if get_relation(state, a, b) < 25.0
                || is_rival(state, a, b)
                || are_countries_at_war(state, actor, target)
            {
                return false;
            }
            if !state.agreements.iter().any(|ag| {
                ag.active
                    && ag.kind == AgreementKind::Alliance
                    && ((ag.country_a == actor && ag.country_b == target)
                        || (ag.country_a == target && ag.country_b == actor))
            }) {
                state.agreements.push(Agreement {
                    country_a: actor,
                    country_b: target,
                    kind: AgreementKind::Alliance,
                    active: true,
                    started_week: state.total_weeks,
                });
            }
            modify_relation(state, a, b, 10.0);
        }
        5 | 6 => {
            // Defensive Pact (>= 10) or Guarantee Independence
            if action_kind == 5
                && (get_relation(state, a, b) < 10.0
                    || is_rival(state, a, b)
                    || are_countries_at_war(state, actor, target))
            {
                return false;
            }
            if !state.agreements.iter().any(|ag| {
                ag.active
                    && ag.kind == AgreementKind::DefensivePact
                    && ((ag.country_a == actor && ag.country_b == target)
                        || (ag.country_a == target && ag.country_b == actor))
            }) {
                state.agreements.push(Agreement {
                    country_a: actor,
                    country_b: target,
                    kind: AgreementKind::DefensivePact,
                    active: true,
                    started_week: state.total_weeks,
                });
            }
            modify_relation(state, a, b, if action_kind == 6 { 12.0 } else { 8.0 });
        }
        _ => return false,
    }

    push_chronicle(
        state,
        CHRON_DIPLO_ACTION,
        actor as i16,
        target as i16,
        action_kind as i32,
    );
    true
}

/// Executes a primary war goal (used identically by enforced peace AND Diplomatic Play back-down).
pub fn execute_war_goal(
    state: &mut SimState,
    win_id: u16,
    lose_id: u16,
    goal_kind: u8,
    goal_state_id: i16,
    winner_is_initiator: bool,
) {
    let win_u = win_id as usize;
    let lose_u = lose_id as usize;
    if win_u >= state.n_countries || lose_u >= state.n_countries {
        return;
    }
    let effective_goal = if goal_kind == GOAL_STATE_CESSION
        || (goal_kind == 0 && goal_state_id >= 0)
    {
        GOAL_STATE_CESSION
    } else {
        goal_kind
    };
    match effective_goal {
        GOAL_STATE_CESSION => {
            if winner_is_initiator
                && goal_state_id >= 0
                && (goal_state_id as usize) < state.n_states
            {
                let sid = goal_state_id as usize;
                if state.state_owner[sid] == lose_id as i32
                    && state.country_capital_state[lose_u] != sid as u16
                {
                    state.state_owner[sid] = win_id as i32;
                    state.state_occupied_by[sid] = -1;
                    state.state_control[sid] = 0.55;
                }
            }
        }
        GOAL_REPARATIONS => {
            let rep = (state.country_gdp[lose_u] * 5.0).clamp(3_000.0, 40_000.0);
            if crate::catalog::is_command_economy(state.country_laws[SimState::law_idx(lose_u, 2)]) {
                let paid = state.country_fx_reserve[lose_u].min(rep);
                state.country_fx_reserve[lose_u] = (state.country_fx_reserve[lose_u] - paid).max(0.0);
                state.country_treasury[win_u] += paid;
            } else {
                state.country_treasury[lose_u] -= rep;
                if state.country_treasury[lose_u] < 0.0 {
                    state.country_debt[lose_u] += -state.country_treasury[lose_u];
                    state.country_treasury[lose_u] = 0.0;
                }
                state.country_treasury[win_u] += rep;
            }
        }
        GOAL_OPEN_MARKET => {
            state.country_tariff_level[lose_u] = 0.0;
            state.country_laws[SimState::law_idx(lose_u, 3)] = 3; // Free Trade
        }
        GOAL_CUSTOMS_UNION => {
            if !state.agreements.iter().any(|a| {
                a.active
                    && a.kind == AgreementKind::CustomsUnion
                    && ((a.country_a == win_id && a.country_b == lose_id)
                        || (a.country_a == lose_id && a.country_b == win_id))
            }) {
                state.agreements.push(Agreement {
                    country_a: win_id,
                    country_b: lose_id,
                    kind: AgreementKind::CustomsUnion,
                    active: true,
                    started_week: state.total_weeks,
                });
            }
        }
        GOAL_COLONIAL_DISPUTE => {
            // Decode frontier index stored as -((frontier_id) + 1)
            if goal_state_id < 0 {
                let fid = ((-goal_state_id) - 1) as u8;
                for col in &mut state.colonies {
                    if !col.active || col.frontier_id != fid {
                        continue;
                    }
                    if col.country_id == lose_id {
                        col.active = false;
                    } else if col.country_id == win_id {
                        col.autonomy = (col.autonomy - 0.15).max(0.0);
                        col.progress = (col.progress + 12.0).min(100.0);
                    }
                }
            }
            state.country_prestige[win_u] += 18.0;
            state.country_prestige[lose_u] = (state.country_prestige[lose_u] - 10.0).max(0.0);
        }
        _ => {
            state.country_prestige[win_u] += 25.0;
            state.country_prestige[lose_u] = (state.country_prestige[lose_u] - 15.0).max(0.0);
        }
    }
    state.country_prestige[win_u] += 15.0;
    state.logistics_dirty = true;
}

/// Launches a 3-stage Victoria 3-style escalating Diplomatic Play (`CommandOpcode = 25`).
pub fn start_diplomatic_play(
    state: &mut SimState,
    initiator: u16,
    target: u16,
    goal_kind: u8,
    goal_state_id: i16,
) -> Option<u32> {
    let a = initiator as usize;
    let b = target as usize;
    if a == b || a >= state.n_countries || b >= state.n_countries {
        return None;
    }
    if are_countries_at_war(state, initiator, target) {
        return None;
    }
    if state.diplomatic_plays.iter().any(|p| {
        p.active
            && ((p.initiator == initiator && p.target == target)
                || (p.initiator == target && p.target == initiator))
    }) {
        return None;
    }
    let pid = state.alloc_id();
    let mut mask_a = crate::state::BitSet512::ZERO;
    let mut mask_b = crate::state::BitSet512::ZERO;
    mask_a.set(a);
    mask_b.set(b);
    state.diplomatic_plays.push(DiplomaticPlay {
        id: pid,
        initiator,
        target,
        goal_kind,
        goal_state_id,
        stage: 0,
        weeks_left: 16,
        escalation: 0.0,
        backers_init: mask_a,
        backers_targ: mask_b,
        active: true,
    });
    modify_relation(state, a, b, -25.0);
    push_chronicle(
        state,
        CHRON_PLAY_STARTED,
        initiator as i16,
        target as i16,
        goal_kind as i32,
    );
    let nid = state.alloc_id();
    state.notifications.push(Notification {
        id: nid,
        week: state.total_weeks,
        severity: 2,
        code: 210, // Diplomatic Play launched
        country_id: initiator as i16,
        state_id: goal_state_id,
    });
    Some(pid)
}

/// Allows a nation to back a side (`1=initiator`, `2=target`) in an active Diplomatic Play.
pub fn support_play_side(state: &mut SimState, play_id: u32, country_id: u16, side: u8) -> bool {
    let c = country_id as usize;
    if c >= state.n_countries || c >= 512 || (side != 1 && side != 2) {
        return false;
    }
    let Some(play) = state
        .diplomatic_plays
        .iter_mut()
        .find(|p| p.id == play_id && p.active)
    else {
        return false;
    };
    if country_id == play.initiator || country_id == play.target {
        return false;
    }
    if side == 1 {
        play.backers_targ.clear(c);
        play.backers_init.set(c);
    } else {
        play.backers_init.clear(c);
        play.backers_targ.set(c);
    }
    true
}

/// Resolves a Diplomatic Play peacefully when either side backs down (`CommandOpcode = 26`).
pub fn back_down_play(state: &mut SimState, play_id: u32, country_id: u16) -> bool {
    let Some(idx) = state
        .diplomatic_plays
        .iter()
        .position(|p| p.id == play_id && p.active)
    else {
        return false;
    };
    let play = state.diplomatic_plays[idx];
    if country_id != play.target && country_id != play.initiator {
        return false;
    }
    state.diplomatic_plays[idx].active = false;

    if country_id == play.target {
        // Target yields peacefully: primary goal executes with zero war casualties.
        execute_war_goal(
            state,
            play.initiator,
            play.target,
            play.goal_kind,
            play.goal_state_id,
            true,
        );
    } else {
        // Initiator backs down: prestige penalty.
        let init_u = play.initiator as usize;
        let targ_u = play.target as usize;
        state.country_prestige[init_u] = (state.country_prestige[init_u] - 12.0).max(0.0);
        state.country_prestige[targ_u] += 12.0;
    }

    push_chronicle(
        state,
        CHRON_PLAY_BACKDOWN,
        country_id as i16,
        if country_id == play.target {
            play.initiator as i16
        } else {
            play.target as i16
        },
        play.goal_kind as i32,
    );
    let nid = state.alloc_id();
    state.notifications.push(Notification {
        id: nid,
        week: state.total_weeks,
        severity: 1,
        code: 211, // Backed down peacefully
        country_id: country_id as i16,
        state_id: play.goal_state_id,
    });
    true
}

/// Weekly tick for all active Diplomatic Plays: escalates stage 0 -> 1 -> 2 -> War.
pub fn tick_diplomatic_plays_week(state: &mut SimState) {
    let mut to_escalate: Vec<(usize, u16, u16, u8, i16)> = Vec::new();
    let nc = state.n_countries.min(512);

    for i in 0..state.diplomatic_plays.len() {
        if !state.diplomatic_plays[i].active {
            continue;
        }
        let init = state.diplomatic_plays[i].initiator;
        let targ = state.diplomatic_plays[i].target;

        // Advance escalation & countdown.
        let next_esc = (state.diplomatic_plays[i].escalation + 6.25).min(100.0);
        state.diplomatic_plays[i].escalation = next_esc;
        if state.diplomatic_plays[i].weeks_left > 0 {
            state.diplomatic_plays[i].weeks_left -= 1;
        }
        let new_stage = if next_esc < 35.0 {
            0
        } else if next_esc < 75.0 {
            1
        } else {
            2
        };
        let prev_stage = state.diplomatic_plays[i].stage;
        state.diplomatic_plays[i].stage = new_stage;

        // On entering stage 1 (Escalation), allies & rivals pick sides automatically.
        if prev_stage == 0 && new_stage == 1 {
            let mut b_init = state.diplomatic_plays[i].backers_init;
            let mut b_targ = state.diplomatic_plays[i].backers_targ;
            for c in 0..nc {
                let cu = c as u16;
                if cu == init || cu == targ || cu == state.player_country_id {
                    continue;
                }
                if b_init.contains(c) || b_targ.contains(c) {
                    continue;
                }
                let rel_i = get_relation(state, c, init as usize);
                let rel_t = get_relation(state, c, targ as usize);
                let allied_t = state.agreements.iter().any(|ag| {
                    ag.active
                        && (ag.kind == AgreementKind::Alliance
                            || ag.kind == AgreementKind::DefensivePact)
                        && ((ag.country_a == cu && ag.country_b == targ)
                            || (ag.country_a == targ && ag.country_b == cu))
                });
                let allied_i = state.agreements.iter().any(|ag| {
                    ag.active
                        && ag.kind == AgreementKind::Alliance
                        && ((ag.country_a == cu && ag.country_b == init)
                            || (ag.country_a == init && ag.country_b == cu))
                });
                if allied_t || (rel_t > 45.0 && rel_t > rel_i + 25.0) || is_rival(state, c, init as usize) {
                    b_targ.set(c);
                } else if allied_i || (rel_i > 50.0 && rel_i > rel_t + 30.0) || is_rival(state, c, targ as usize) {
                    b_init.set(c);
                }
            }
            state.diplomatic_plays[i].backers_init = b_init;
            state.diplomatic_plays[i].backers_targ = b_targ;
        }

        if state.diplomatic_plays[i].weeks_left == 0 {
            to_escalate.push((
                i,
                init,
                targ,
                state.diplomatic_plays[i].goal_kind,
                state.diplomatic_plays[i].goal_state_id,
            ));
        }
    }

    for (idx, init, targ, gk, gs) in to_escalate {
        state.diplomatic_plays[idx].active = false;
        declare_war(state, init, targ, gk, gs);
    }
}

/// Army & Conscription Law (`laws[9]`) combat modifiers: `(manpower_mult, quality_mult)`.
#[inline]
pub fn army_law_modifiers(army_law: u8) -> (f32, f32) {
    match army_law {
        0 => (0.90, 0.85), // Noble Levies
        1 => (0.95, 1.18), // Professional Army
        2 => (1.12, 0.92), // National Militia
        _ => (1.35, 0.95), // Mass Conscription
    }
}

/// Canonical unified standing army size `(total_troops, total_regiments)` for `country_id`.
/// Used identically by Country Profile, War Room, and Theater readouts so numbers NEVER contradict.
pub fn country_army_troops(state: &SimState, country_id: usize) -> (u32, u32) {
    if country_id >= state.n_countries {
        return (500, 1);
    }
    let cid = country_id as i32;
    let mut barracks_troops = 0.0f32;
    let mut soldier_pops = 0.0f32;
    for sid in 0..state.n_states {
        if state.state_owner[sid] != cid {
            continue;
        }
        let bi = SimState::bld_idx(sid, BLD_BARRACKS);
        let lvl = state.bld_level[bi].max(0.0);
        if lvl > 0.01 {
            let occ = state.bld_occupancy[bi].clamp(0.25, 1.0);
            barracks_troops += lvl * occ * 1000.0;
        }
        soldier_pops += state.pop_count[SimState::pop_idx(sid, 6)].max(0.0);
    }
    let mp_scale = state.country_mil_manpower[country_id].clamp(0.4, 2.0);
    let (army_mp_mult, _) = army_law_modifiers(state.country_laws[SimState::law_idx(country_id, 9)]);
    let mob_mult = 1.0 + 0.65 * state.country_mob_progress.get(country_id).copied().unwrap_or(0.0).clamp(0.0, 1.0);
    let mil_power = if state.country_military_power[country_id].is_finite() {
        state.country_military_power[country_id].max(0.0)
    } else {
        0.0
    };
    let raw_troops = (barracks_troops + soldier_pops * 0.35) * mp_scale * army_mp_mult * mob_mult;
    let floor_troops = mil_power * 220.0;
    let army_troops = raw_troops.max(floor_troops).max(500.0).round() as u32;
    let regiments = ((army_troops + 999) / 1000).max(1);
    (army_troops, regiments)
}

/// Returns true if `country_id` is currently engaged in any active war.
#[inline]
pub fn is_country_at_war(state: &SimState, country_id: u16) -> bool {
    state
        .wars
        .iter()
        .any(|w| w.active && (w.attacker_id == country_id || w.defender_id == country_id))
}

/// Toggles active army mobilization (`true` = call up reserves up to 1.65× strength over 6 weeks).
pub fn set_mobilization(state: &mut SimState, country_id: usize, mobilized: bool) -> bool {
    if country_id >= state.n_countries {
        return false;
    }
    if state.country_mobilized.len() != state.n_countries {
        state.country_mobilized.resize(state.n_countries, 0);
    }
    state.country_mobilized[country_id] = if mobilized { 1 } else { 0 };
    true
}

/// Picks the next unoccupied enemy border state adjacent to `winner_id`'s own territory or already-occupied states
/// (progressive frontline capture instead of teleporting straight to the capital!).
fn next_occupiable_enemy_state(
    state: &SimState,
    winner_id: u16,
    loser_id: u16,
    goal_state_id: i16,
) -> Option<usize> {
    let w = winner_id as i32;
    let l = loser_id as i32;
    let ns = state.n_states;
    if state.state_occupied_by.len() < ns {
        return None;
    }
    let controlled_by_winner = |sid: usize| -> bool {
        sid < ns && (state.state_owner[sid] == w || state.state_occupied_by[sid] == w)
    };
    // Priority 1: enemy border state adjacent to winner's territory or occupied bridgehead
    let mut best_goal_adj: Option<usize> = None;
    let mut best_border: Option<usize> = None;
    for e in &state.edges {
        let f = e.from as usize;
        let t = e.to as usize;
        if f >= ns || t >= ns {
            continue;
        }
        let cand = if controlled_by_winner(f) && state.state_owner[t] == l && state.state_occupied_by[t] < 0 {
            Some(t)
        } else if controlled_by_winner(t) && state.state_owner[f] == l && state.state_occupied_by[f] < 0 {
            Some(f)
        } else {
            None
        };
        if let Some(cs) = cand {
            if cs as i16 == goal_state_id {
                best_goal_adj = Some(cs);
                break;
            }
            if best_border.is_none() {
                best_border = Some(cs);
            }
        }
    }
    if best_goal_adj.is_some() {
        return best_goal_adj;
    }
    if best_border.is_some() {
        return best_border;
    }
    // Priority 2 (overseas / non-contiguous): coastal enemy state or war-goal state before capital
    if goal_state_id >= 0 {
        let gs = goal_state_id as usize;
        if gs < ns && state.state_owner[gs] == l && state.state_occupied_by[gs] < 0 {
            return Some(gs);
        }
    }
    for sid in 0..ns {
        if state.state_owner[sid] == l && state.state_occupied_by[sid] < 0 && state.state_coastal[sid] != 0 {
            return Some(sid);
        }
    }
    for sid in 0..ns {
        if state.state_owner[sid] == l && state.state_occupied_by[sid] < 0 {
            return Some(sid);
        }
    }
    None
}

/// Computes commander skill multiplier (`0.88..=1.18`) for theater `general_idx` (`0` = Marshal, `1..=4` = cabinet slots).
fn theater_general_mult(state: &SimState, country_id: usize, general_idx: u8) -> f32 {
    if country_id >= state.n_countries {
        return 1.0;
    }
    let role = match general_idx % 5 {
        0 => 3, // Marshal
        1 => 0, // Ruler
        2 => 4, // Admiral
        3 => 1, // Chancellor
        _ => 2, // Treasurer
    };
    let lid = state.country_cabinet[country_id][role];
    if lid >= 0 {
        if let Some(l) = state.leaders.iter().find(|x| x.id == lid as u32 && x.alive) {
            return (0.88 + (l.military as f32) * 0.03).clamp(0.88, 1.18);
        }
    }
    1.0
}

/// Sets theater supply priority (`0=Normal, 1=High Supply, 2=Economy`) and commander index (`0..=4`).
pub fn set_theater_meta(
    state: &mut SimState,
    theater_id: u32,
    priority: u8,
    general_idx: u8,
) -> bool {
    if let Some(th) = state.theaters.iter_mut().find(|t| t.id == theater_id && t.active) {
        th.priority = priority.min(2);
        th.general_idx = general_idx.min(4);
        return true;
    }
    false
}

/// On-demand transparent peace acceptance breakdown for `WarRoomView.peaceBreakdown`.
/// Returns `(acceptance_score, will_accept, reasons)`.
pub fn peace_acceptance_breakdown(
    state: &SimState,
    war_id: u32,
    from_country_id: u16,
) -> (i32, bool, Vec<(&'static str, i32)>) {
    let Some(war) = state.wars.iter().find(|w| w.id == war_id && w.active) else {
        return (-100, false, Vec::new());
    };
    let is_attacker = from_country_id == war.attacker_id;
    let progress = state
        .theaters
        .iter()
        .find(|t| t.war_id == war_id && t.active)
        .map(|t| t.front_progress)
        .unwrap_or(0.0);
    let my_prog = if is_attacker { progress } else { -progress };
    let enemy_ws = if is_attacker { war.war_support_b } else { war.war_support_a };
    let my_ws = if is_attacker { war.war_support_a } else { war.war_support_b };

    let base_reluctance = -35i32;
    let front_score = (my_prog * 1.15).round() as i32;
    let enemy_exh = ((100.0 - enemy_ws) * 0.65).round() as i32;
    let own_exh = -(((100.0 - my_ws) * 0.25).round() as i32);
    let total = base_reluctance + front_score + enemy_exh + own_exh;
    let will_accept = total >= 0 || my_prog > 30.0 || enemy_ws < 25.0;
    let reasons = vec![
        ("Base Reluctance", base_reluctance),
        ("Frontline Progress", front_score),
        ("Enemy War Exhaustion", enemy_exh),
        ("Own War Exhaustion", own_exh),
    ];
    (total, will_accept, reasons)
}

/// 3-Factor Military decomposition: `(manpower_size, troop_quality, supply_logistics)`.
/// 100% universal: allows large peasant-horde armies with low quality, or small elite
/// well-supplied armies, without any hardcoded national spirits.
pub fn military_factors(state: &SimState, country_id: usize) -> (f32, f32, f32) {
    if country_id >= state.n_countries {
        return (0.0, 0.5, 0.2);
    }
    let mut barracks = 0.0f32;
    let mut pop = 0.0f32;
    let mut officers = 0.0f32;
    let mut soldiers = 0.0f32;
    for s in 0..state.n_states {
        if state.state_owner[s] == country_id as i32 {
            barracks += state.bld_level[SimState::bld_idx(s, BLD_BARRACKS)];
            pop += state.state_pop_total[s];
            officers += state.pop_count[SimState::pop_idx(s, 0)].max(0.0) * 0.15
                + state.pop_count[SimState::pop_idx(s, 4)].max(0.0) * 0.10;
            soldiers += state.pop_count[SimState::pop_idx(s, 6)].max(0.0);
        }
    }
    let mp_scale = state.country_mil_manpower[country_id].clamp(0.4, 2.0);
    let qual_scale = state.country_mil_quality[country_id].clamp(0.4, 2.0);
    let sup_scale = state.country_mil_supply[country_id].clamp(0.4, 2.0);
    let mil_scale = state.country_military_scale[country_id].clamp(0.3, 1.8);
    let (army_mp_mult, army_qual_mult) =
        army_law_modifiers(state.country_laws[SimState::law_idx(country_id, 9)]);

    // 1. Manpower Size: barracks + recruitable population + mobilization scale + Army Law
    let pop_term = (pop / 450_000.0).sqrt().clamp(0.5, 14.0);
    let manpower_size = ((10.0 + barracks * 8.0 + pop_term * 5.0) * mp_scale * army_mp_mult).max(4.0);

    // 2. Troop Quality: tech era + literacy + officer/soldier ratio + marshal skill + soldier/officer pay + Army Law
    let tech_q = 1.0 + state.country_tech_level[country_id] as f32 * 0.22;
    let lit = state.country_literacy[country_id].clamp(0.05, 1.0);
    let officer_ratio = (officers / (soldiers + 100.0)).clamp(0.02, 0.25);
    let cab = cabinet_bonuses(state, country_id);
    let mil_skill = cab[3].clamp(0.6, 1.6);
    let pay_mult = (0.55 + 0.45 * qual_scale) * (0.78 + 0.22 * mil_scale.clamp(0.5, 1.5));
    let mon_q = if state.has_any_monument {
        1.0 + state.country_monument_mil_quality_pct[country_id]
    } else {
        1.0
    };
    let troop_quality = (tech_q
        * (0.72 + 0.38 * lit + officer_ratio * 0.9)
        * mil_skill
        * pay_mult
        * army_qual_mult
        * mon_q)
        .clamp(0.35, 4.5);

    // 3. Supply & Logistics: strictly decoupled from soldier pay — depends ONLY on Arms/Grain/Gunpowder/Steel market
    //    production, national market access, and dedicated logistics allocation (`sup_scale`).
    let arms_s = state.mkt_supply[SimState::mkt_idx(country_id, GOOD_ARMS)];
    let arms_d = state.mkt_demand[SimState::mkt_idx(country_id, GOOD_ARMS)].max(1.0);
    let arms_stock = state.mkt_stockpile[SimState::mkt_idx(country_id, GOOD_ARMS)];
    let arms_ratio = ((arms_s + arms_stock * 0.15) / arms_d).clamp(0.15, 1.2);

    let grain_s = state.mkt_supply[SimState::mkt_idx(country_id, GOOD_GRAIN)];
    let grain_d = state.mkt_demand[SimState::mkt_idx(country_id, GOOD_GRAIN)].max(1.0);
    let grain_stock = state.mkt_stockpile[SimState::mkt_idx(country_id, GOOD_GRAIN)];
    let grain_ratio = ((grain_s + grain_stock * 0.08) / grain_d).clamp(0.25, 1.1);

    let gp_s = state.mkt_supply[SimState::mkt_idx(country_id, GOOD_GUNPOWDER)];
    let steel_s = state.mkt_supply[SimState::mkt_idx(country_id, GOOD_STEEL)];
    let steel_stock = state.mkt_stockpile[SimState::mkt_idx(country_id, GOOD_STEEL)];
    let ordnance_bonus = if steel_s + steel_stock + gp_s > 15.0 { 1.06 } else { 0.92 };

    let access = state.country_avg_access[country_id].clamp(0.2, 1.0);
    let supply_logistics = ((arms_ratio * 0.44 + grain_ratio * 0.28 + access * 0.28)
        * ordnance_bonus
        * (0.52 + 0.48 * sup_scale))
        .clamp(0.15, 1.35);

    (manpower_size, troop_quality, supply_logistics)
}

/// Computes a country's real supply factor (0.15 .. 1.35) via the 3-Factor Military model.
fn supply_health(state: &SimState, country_id: usize) -> f32 {
    military_factors(state, country_id).2
}

/// Computes composite national military projection from Manpower Size × Troop Quality.
pub fn compute_military_power(state: &SimState, country_id: usize) -> f32 {
    let (manpower, quality, _) = military_factors(state, country_id);
    (manpower * quality).max(5.0)
}

/// Finds a focal border state between attacker and defender (or defender's capital if overseas).
fn find_theater_focus_state(state: &SimState, attacker_id: u16, defender_id: u16) -> u16 {
    let a = attacker_id as i32;
    let d = defender_id as i32;
    for e in &state.edges {
        let f = e.from as usize;
        let t = e.to as usize;
        if f < state.n_states && t < state.n_states {
            if state.state_owner[f] == a && state.state_owner[t] == d {
                return e.to;
            }
            if state.state_owner[t] == a && state.state_owner[f] == d {
                return e.from;
            }
        }
    }
    state.country_capital_state[defender_id as usize]
}

/// Declares a war and spawns a single consolidated Strategic Theater along the frontier.
pub fn declare_war(
    state: &mut SimState,
    attacker_id: u16,
    defender_id: u16,
    goal_kind: u8,
    goal_state_id: i16,
) -> Option<u32> {
    let a = attacker_id as usize;
    let d = defender_id as usize;
    if attacker_id == defender_id || a >= state.n_countries || d >= state.n_countries {
        return None;
    }
    if are_countries_at_war(state, attacker_id, defender_id) {
        return None;
    }

    let (year, _, _) = state.calendar_ymd();
    let war_id = state.alloc_id();
    let theater_id = state.alloc_id();
    let focus_state = if goal_state_id >= 0
        && (goal_state_id as usize) < state.n_states
        && state.state_owner[goal_state_id as usize] == d as i32
    {
        goal_state_id as u16
    } else {
        find_theater_focus_state(state, attacker_id, defender_id)
    };

    state.wars.push(War {
        id: war_id,
        attacker_id,
        defender_id,
        war_support_a: 100.0,
        war_support_b: 100.0,
        start_year: year,
        goal_kind,
        goal_state_id,
        active: true,
    });

    let sup_a = supply_health(state, a).clamp(0.15, 1.0);
    let sup_d = supply_health(state, d).clamp(0.15, 1.0);
    let str_a = compute_military_power(state, a) * sup_a;
    let str_d = compute_military_power(state, d) * sup_d;

    state.theaters.push(Theater {
        id: theater_id,
        war_id,
        attacker_id,
        defender_id,
        front_progress: 0.0,
        attacker_supply: sup_a,
        defender_supply: sup_d,
        attacker_strength: str_a,
        defender_strength: str_d,
        attacker_posture: POSTURE_ADVANCE,
        defender_posture: POSTURE_HOLD,
        casualties_a: 0.0,
        casualties_b: 0.0,
        focus_state_id: focus_state,
        priority: 0,
        general_idx: 0,
        active: true,
    });

    modify_relation(state, a, d, -50.0);

    // Break active customs union / trade / alliance pacts between combatants.
    for ag in &mut state.agreements {
        if ag.active
            && ((ag.country_a == attacker_id && ag.country_b == defender_id)
                || (ag.country_a == defender_id && ag.country_b == attacker_id))
        {
            ag.active = false;
        }
    }
    state.logistics_dirty = true;

    push_chronicle(
        state,
        CHRON_WAR_DECLARED,
        attacker_id as i16,
        defender_id as i16,
        goal_kind as i32,
    );
    state.push_world_news(
        crate::state::NEWS_WAR_DECLARED,
        attacker_id as i16,
        defender_id as i16,
        focus_state as i16,
        1.0,
        format!("War Declared: #{} vs #{}", attacker_id + 1, defender_id + 1),
        "Armies mobilize along the disputed frontier.".to_string(),
    );
    let nid = state.alloc_id();
    state.notifications.push(Notification {
        id: nid,
        week: state.total_weeks,
        severity: 2,
        code: 200, // War declared
        country_id: attacker_id as i16,
        state_id: focus_state as i16,
    });
    Some(war_id)
}

/// Sets a side's posture in an active theater (`0=Hold`, `1=Advance`, `2=Raid & Blockade`).
pub fn set_theater_posture(
    state: &mut SimState,
    theater_id: u32,
    country_id: u16,
    posture: u8,
) -> bool {
    let p = posture.min(2);
    if let Some(th) = state.theaters.iter_mut().find(|t| t.id == theater_id && t.active) {
        if th.attacker_id == country_id {
            th.attacker_posture = p;
            return true;
        } else if th.defender_id == country_id {
            th.defender_posture = p;
            return true;
        }
    }
    false
}

/// Resolves a peace offer (white peace or enforcing the war goal).
pub fn offer_peace(
    state: &mut SimState,
    war_id: u32,
    from_country_id: u16,
    white_peace: bool,
) -> bool {
    let Some(widx) = state.wars.iter().position(|w| w.id == war_id && w.active) else {
        return false;
    };
    let war = state.wars[widx];
    let is_attacker = from_country_id == war.attacker_id;
    let is_defender = from_country_id == war.defender_id;
    if !is_attacker && !is_defender {
        return false;
    }

    let progress = state
        .theaters
        .iter()
        .find(|t| t.war_id == war_id && t.active)
        .map(|t| t.front_progress)
        .unwrap_or(0.0);

    let winner = if white_peace {
        None
    } else if is_attacker && (progress > 30.0 || war.war_support_b < 25.0) {
        Some(war.attacker_id)
    } else if is_defender && (progress < -30.0 || war.war_support_a < 25.0) {
        Some(war.defender_id)
    } else if !white_peace && is_attacker && war.war_support_a < 15.0 {
        Some(war.defender_id)
    } else if !white_peace && is_defender && war.war_support_b < 15.0 {
        Some(war.attacker_id)
    } else {
        return false;
    };

    if war.goal_kind == GOAL_INDEPENDENCE {
        crate::daughters::on_independence_peace(
            state,
            war.attacker_id,
            war.defender_id,
            winner,
            white_peace,
        );
    } else if let Some(win_id) = winner {
        let lose_id = if win_id == war.attacker_id {
            war.defender_id
        } else {
            war.attacker_id
        };
        execute_war_goal(
            state,
            win_id,
            lose_id,
            war.goal_kind,
            war.goal_state_id,
            win_id == war.attacker_id,
        );
    }

    state.wars[widx].active = false;
    for th in &mut state.theaters {
        if th.war_id == war_id {
            th.active = false;
        }
    }
    // Clear temporary war occupation stripes for states held between these two belligerents
    let att_i = war.attacker_id as i32;
    let def_i = war.defender_id as i32;
    for sid in 0..state.state_occupied_by.len().min(state.n_states) {
        let occ = state.state_occupied_by[sid];
        if (occ == att_i && state.state_owner[sid] == def_i)
            || (occ == def_i && state.state_owner[sid] == att_i)
            || occ == att_i && !is_country_at_war(state, war.attacker_id)
            || occ == def_i && !is_country_at_war(state, war.defender_id)
        {
            state.state_occupied_by[sid] = -1;
        }
    }
    push_chronicle(
        state,
        CHRON_PEACE_SIGNED,
        war.attacker_id as i16,
        war.defender_id as i16,
        if white_peace { 0 } else { 1 },
    );
    state.push_world_news(
        crate::state::NEWS_PEACE_SIGNED,
        war.attacker_id as i16,
        war.defender_id as i16,
        -1,
        if white_peace { 0.5 } else { 1.0 },
        format!("Peace Signed: #{} & #{}", war.attacker_id + 1, war.defender_id + 1),
        if white_peace {
            "Both sides settled on a white peace.".to_string()
        } else {
            "War goals enforced across the realm.".to_string()
        },
    );
    let nid = state.alloc_id();
    state.notifications.push(Notification {
        id: nid,
        week: state.total_weeks,
        severity: 1,
        code: 201, // Peace signed
        country_id: from_country_id as i16,
        state_id: -1,
    });
    true
}

/// Universal tiered hydrological crossing multiplier for an advancing attacker:
/// - Major navigable rivers (`1=Rhine, 2=Danube, 3=Po, 4=Rhone, 7=Elbe, 8=Vistula, 9=Volga`): `0.72` (-28%)
/// - Regional rivers (`5=Seine, 6=Thames`, or crossing an `EdgeKind::River` border edge): `0.88` (-12%)
/// - Minor streams / brooks (non-major crossing across plains, hills, marsh, or forest): `0.98` (-2%)
/// - Arid mountain / steppe without a river crossing: `1.0`
pub fn river_crossing_attacker_mult(
    state: &SimState,
    focus_state: usize,
    attacker_id: u16,
) -> f32 {
    if focus_state >= state.n_states {
        return 1.0;
    }
    match state.state_river[focus_state] {
        1 | 2 | 3 | 4 | 7 | 8 | 9 => return 0.72,
        5 | 6 => return 0.88,
        _ => {}
    }
    let atk = attacker_id as i32;
    let crosses_river_edge = if state.adj_offset.len() > focus_state + 1 {
        let start = state.adj_offset[focus_state];
        let end = state.adj_offset[focus_state + 1];
        (start..end).any(|k| {
            let e = state.edges[state.adj_edge_idx[k]];
            let nb = state.adj_neighbors[k] as usize;
            e.kind == EdgeKind::River && nb < state.n_states && state.state_owner[nb] == atk
        })
    } else {
        state.edges.iter().any(|e| {
            if e.kind != EdgeKind::River {
                return false;
            }
            let f = e.from as usize;
            let t = e.to as usize;
            (t == focus_state && f < state.n_states && state.state_owner[f] == atk)
                || (f == focus_state && t < state.n_states && state.state_owner[t] == atk)
        })
    };
    if crosses_river_edge {
        return 0.88;
    }
    match state.state_terrain[focus_state] {
        0 | 1 | 3 | 4 => 0.98,
        _ => 1.0,
    }
}

/// Computes supply & logistics factor for `country_id` directly in O(1) without scanning states.
#[inline]
fn supply_health_fast(state: &SimState, country_id: usize) -> f32 {
    let sup_scale = state.country_mil_supply[country_id].clamp(0.4, 2.0);
    let arms_i = SimState::mkt_idx(country_id, GOOD_ARMS);
    let arms_s = state.mkt_supply[arms_i];
    let arms_d = state.mkt_demand[arms_i].max(1.0);
    let arms_stock = state.mkt_stockpile[arms_i];
    let arms_ratio = ((arms_s + arms_stock * 0.15) / arms_d).clamp(0.15, 1.2);

    let grain_i = SimState::mkt_idx(country_id, GOOD_GRAIN);
    let grain_s = state.mkt_supply[grain_i];
    let grain_d = state.mkt_demand[grain_i].max(1.0);
    let grain_stock = state.mkt_stockpile[grain_i];
    let grain_ratio = ((grain_s + grain_stock * 0.08) / grain_d).clamp(0.25, 1.1);

    let gp_s = state.mkt_supply[SimState::mkt_idx(country_id, GOOD_GUNPOWDER)];
    let steel_i = SimState::mkt_idx(country_id, GOOD_STEEL);
    let steel_s = state.mkt_supply[steel_i];
    let steel_stock = state.mkt_stockpile[steel_i];
    let ordnance_bonus = if steel_s + steel_stock + gp_s > 15.0 { 1.06 } else { 0.92 };

    let access = state.country_avg_access[country_id].clamp(0.2, 1.0);
    ((arms_ratio * 0.44 + grain_ratio * 0.28 + access * 0.28)
        * ordnance_bonus
        * (0.52 + 0.48 * sup_scale))
        .clamp(0.15, 1.35)
}

/// Advances all active Diplomatic Plays, wars, and strategic theaters in O(n_states + n_countries + leaders).
pub fn tick_warfare_week(state: &mut SimState) {
    if !state.diplomatic_plays.is_empty() {
        tick_diplomatic_plays_week(state);
    }

    let nc = state.n_countries;
    let ns = state.n_states;
    if nc == 0 {
        return;
    }

    WARFARE_SCRATCH.with(|cell| {
        let mut sc = cell.borrow_mut();
        sc.prepare(nc);

        // Single O(ns) pass for barracks, pop, officers, soldiers (replaces O(nc * ns)).
        for s in 0..ns {
            let owner = state.state_owner[s];
            if owner < 0 || owner as usize >= nc {
                continue;
            }
            let c = owner as usize;
            sc.barracks[c] += state.bld_level[SimState::bld_idx(s, BLD_BARRACKS)];
            sc.pop[c] += state.state_pop_total[s];
            sc.officers[c] += state.pop_count[SimState::pop_idx(s, 0)].max(0.0) * 0.15
                + state.pop_count[SimState::pop_idx(s, 4)].max(0.0) * 0.10;
            sc.soldiers[c] += state.pop_count[SimState::pop_idx(s, 6)].max(0.0);
        }

        // Single O(leaders) pass for cabinet multipliers (replaces O(nc * 5 * leaders)).
        compute_all_cabinet_bonuses(state, &mut sc.cab_bonuses);

        // Ensure mobilization & occupation vectors are properly sized
        if state.country_mobilized.len() != nc {
            state.country_mobilized.resize(nc, 0);
        }
        if state.country_mob_progress.len() != nc {
            state.country_mob_progress.resize(nc, 0.0);
        }
        if state.state_occupied_by.len() != ns {
            state.state_occupied_by.resize(ns, -1);
        }

        for w in &state.wars {
            if !w.active {
                continue;
            }
            let a = w.attacker_id as usize;
            let d = w.defender_id as usize;
            if a < nc {
                sc.at_war[a] = 1;
            }
            if d < nc {
                sc.at_war[d] = 1;
            }
        }

        for c in 0..nc {
            let at_war = sc.at_war[c] != 0;
            if c != state.player_country_id as usize {
                // AI automatically mobilizes reserves during war and demobilizes in peacetime
                state.country_mobilized[c] = if at_war { 1 } else { 0 };
            } else if !at_war && state.country_mobilized[c] == 0 {
                state.country_mob_progress[c] = (state.country_mob_progress[c] - 0.25).max(0.0);
            }
            if state.country_mobilized[c] != 0 {
                state.country_mob_progress[c] = (state.country_mob_progress[c] + 1.0 / 6.0).min(1.0);
            } else {
                state.country_mob_progress[c] = (state.country_mob_progress[c] - 0.25).max(0.0);
            }
            let mob_mult = 1.0 + 0.65 * state.country_mob_progress[c];

            let mp_scale = state.country_mil_manpower[c].clamp(0.4, 2.0);
            let qual_scale = state.country_mil_quality[c].clamp(0.4, 2.0);
            let mil_scale = state.country_military_scale[c].clamp(0.3, 1.8);
            let (army_mp_mult, army_qual_mult) =
                army_law_modifiers(state.country_laws[SimState::law_idx(c, 9)]);

            let pop_term = (sc.pop[c] / 450_000.0).sqrt().clamp(0.5, 14.0);
            let manpower_size =
                ((10.0 + sc.barracks[c] * 8.0 + pop_term * 5.0) * mp_scale * army_mp_mult * mob_mult).max(4.0);

            let tech_q = 1.0 + state.country_tech_level[c] as f32 * 0.22;
            let lit = state.country_literacy[c].clamp(0.05, 1.0);
            let officer_ratio = (sc.officers[c] / (sc.soldiers[c] + 100.0)).clamp(0.02, 0.25);
            let mil_skill = sc.cab_bonuses[c][3].clamp(0.6, 1.6);
            let pay_mult = (0.55 + 0.45 * qual_scale) * (0.78 + 0.22 * mil_scale.clamp(0.5, 1.5));
            let mon_q = if state.has_any_monument {
                1.0 + state.country_monument_mil_quality_pct[c]
            } else {
                1.0
            };
            let troop_quality = (tech_q
                * (0.72 + 0.38 * lit + officer_ratio * 0.9)
                * mil_skill
                * pay_mult
                * army_qual_mult
                * mon_q)
                .clamp(0.35, 4.5);

            state.country_military_power[c] = (manpower_size * troop_quality).max(5.0);
        }

        let t_len = state.theaters.len();
        for i in 0..t_len {
            if !state.theaters[i].active {
                continue;
            }
            let a = state.theaters[i].attacker_id as usize;
            let d = state.theaters[i].defender_id as usize;
            if a >= nc || d >= nc {
                continue;
            }

            let prio = state.theaters[i].priority;
            let gen_idx = state.theaters[i].general_idx;
            let (prio_sup_mult, prio_arms_draw) = match prio {
                1 => (1.15f32, 2.3f32), // High Supply
                2 => (0.85f32, 0.9f32), // Economy
                _ => (1.00f32, 1.5f32), // Normal
            };

            let mut sup_a = supply_health_fast(state, a).clamp(0.10, 1.15);
            let mut sup_d = supply_health_fast(state, d).clamp(0.10, 1.15);
            let player_u = state.player_country_id as usize;
            let (arms_draw_a, arms_draw_d, gen_mult_a, gen_mult_d) = if a == player_u {
                sup_a = (sup_a * prio_sup_mult).clamp(0.10, 1.25);
                (prio_arms_draw, 1.5f32, theater_general_mult(state, a, gen_idx), 1.0f32)
            } else if d == player_u {
                sup_d = (sup_d * prio_sup_mult).clamp(0.10, 1.25);
                (1.5f32, prio_arms_draw, 1.0f32, theater_general_mult(state, d, gen_idx))
            } else {
                sup_a = (sup_a * prio_sup_mult).clamp(0.10, 1.25);
                (prio_arms_draw, 1.5f32, theater_general_mult(state, a, gen_idx), 1.0f32)
            };

            let (atk_blk, atk_blk_str) =
                compute_blockade_strength(state, a, d, state.theaters[i].attacker_posture);
            let (def_blk, def_blk_str) =
                compute_blockade_strength(state, d, a, state.theaters[i].defender_posture);
            if state.theaters[i].attacker_posture == POSTURE_RAID_BLOCKADE {
                sup_d *= if atk_blk {
                    (0.76 - atk_blk_str * 0.16).max(0.50)
                } else {
                    0.76
                };
            }
            if state.theaters[i].defender_posture == POSTURE_RAID_BLOCKADE {
                sup_a *= if def_blk {
                    (0.76 - def_blk_str * 0.16).max(0.50)
                } else {
                    0.76
                };
            }
            if atk_blk {
                let squeeze = (state.country_gdp[d] * 0.008 * atk_blk_str).clamp(0.0, 1200.0);
                state.country_treasury[d] -= squeeze;
            }
            if def_blk {
                let squeeze = (state.country_gdp[a] * 0.008 * def_blk_str).clamp(0.0, 1200.0);
                state.country_treasury[a] -= squeeze;
            }

            let (posture_mult_a, cas_mult_a, swing_mult_a) = match state.theaters[i].attacker_posture {
                POSTURE_ADVANCE => (1.22f32, 1.28f32, 1.35f32),
                POSTURE_RAID_BLOCKADE => (0.88f32, 0.78f32, 0.75f32),
                _ => (0.94f32, 0.68f32, 0.65f32), // Entrench & Hold
            };
            let (posture_mult_d, cas_mult_d, swing_mult_d) = match state.theaters[i].defender_posture {
                POSTURE_ADVANCE => (1.18f32, 1.26f32, 1.30f32),
                POSTURE_RAID_BLOCKADE => (0.88f32, 0.78f32, 0.75f32),
                _ => (1.24f32, 0.68f32, 0.65f32), // Entrench & Hold (+24% defense, -32% casualties!)
            };

            let focus = state.theaters[i].focus_state_id as usize;
            let river_mult = if state.theaters[i].attacker_posture == POSTURE_ADVANCE && focus < ns {
                river_crossing_attacker_mult(state, focus, state.theaters[i].attacker_id)
            } else {
                1.0
            };
            let (_, amph_mult) = if state.theaters[i].attacker_posture == POSTURE_ADVANCE && focus < ns {
                theater_amphibious_mult(state, focus, state.theaters[i].attacker_id)
            } else {
                (false, 1.0)
            };

            let def_mon_mult = if state.has_any_monument {
                let local_def = if focus < ns { state.state_monuments[focus].defense_pct } else { 0.0 };
                1.0 + local_def + 0.35 * state.country_monument_defense_pct[d]
            } else {
                1.0
            };
            let str_a = state.country_military_power[a]
                * sup_a
                * posture_mult_a
                * river_mult
                * amph_mult
                * gen_mult_a;
            let str_d = state.country_military_power[d] * sup_d * posture_mult_d * def_mon_mult * gen_mult_d;

            state.mkt_stockpile[SimState::mkt_idx(a, GOOD_ARMS)] =
                (state.mkt_stockpile[SimState::mkt_idx(a, GOOD_ARMS)] - arms_draw_a * cas_mult_a).max(0.0);
            state.mkt_stockpile[SimState::mkt_idx(d, GOOD_ARMS)] =
                (state.mkt_stockpile[SimState::mkt_idx(d, GOOD_ARMS)] - arms_draw_d * cas_mult_d).max(0.0);

            let ratio = (str_a - str_d) / (str_a + str_d).max(1.0);
            let swing_mult = if ratio >= 0.0 { swing_mult_a } else { swing_mult_d };
            let swing = ratio * 6.5 * swing_mult;

            let th = &mut state.theaters[i];
            th.attacker_supply = sup_a.clamp(0.0, 1.0);
            th.defender_supply = sup_d.clamp(0.0, 1.0);
            th.attacker_strength = str_a;
            th.defender_strength = str_d;
            th.front_progress = (th.front_progress + swing).clamp(-100.0, 100.0);

            let cas_a = (str_d * 18.0 * cas_mult_a / sup_a.max(0.3)).clamp(20.0, 3500.0);
            let cas_b = (str_a * 18.0 * cas_mult_d / sup_d.max(0.3)).clamp(20.0, 3500.0);
            th.casualties_a += cas_a;
            th.casualties_b += cas_b;

            let wid = th.war_id;
            let prog = th.front_progress;
            let att_u = th.attacker_id;
            let def_u = th.defender_id;
            let atk_raid = th.attacker_posture == POSTURE_RAID_BLOCKADE;
            let def_raid = th.defender_posture == POSTURE_RAID_BLOCKADE;

            let focus_u = th.focus_state_id as usize;
            if focus_u < ns {
                let extra_dev = if atk_raid || def_raid { 0.03 } else { 0.0 };
                state.state_devastation[focus_u] = (state.state_devastation[focus_u] + 0.02 + extra_dev).min(1.0);
            }

            // Progressive border-first occupation: capture 1 enemy frontier state per +20 front progress tier!
            let goal_st = state
                .wars
                .iter()
                .find(|w| w.id == wid && w.active)
                .map(|w| w.goal_state_id)
                .unwrap_or(-1);
            let mut occ_by_a = 0usize;
            let mut occ_by_d = 0usize;
            for sid in 0..ns {
                if state.state_occupied_by[sid] == att_u as i32 && state.state_owner[sid] == def_u as i32 {
                    occ_by_a += 1;
                } else if state.state_occupied_by[sid] == def_u as i32 && state.state_owner[sid] == att_u as i32 {
                    occ_by_d += 1;
                }
            }
            let target_occ_a = if prog >= 18.0 { ((prog / 18.0).floor() as usize).min(6) } else { 0 };
            let target_occ_d = if prog <= -18.0 { (((-prog) / 18.0).floor() as usize).min(6) } else { 0 };
            let mut captured_this_week = false;
            if occ_by_a < target_occ_a {
                if let Some(cap_sid) = next_occupiable_enemy_state(state, att_u, def_u, goal_st) {
                    state.state_occupied_by[cap_sid] = att_u as i32;
                    occ_by_a += 1;
                    captured_this_week = true;
                    // Advance contested focus state along the frontline
                    if let Some(next_front) = next_occupiable_enemy_state(state, att_u, def_u, goal_st) {
                        state.theaters[i].focus_state_id = next_front as u16;
                    }
                }
            } else if occ_by_d < target_occ_d {
                if let Some(cap_sid) = next_occupiable_enemy_state(state, def_u, att_u, -1) {
                    state.state_occupied_by[cap_sid] = def_u as i32;
                    occ_by_d += 1;
                    captured_this_week = true;
                    if let Some(next_front) = next_occupiable_enemy_state(state, def_u, att_u, -1) {
                        state.theaters[i].focus_state_id = next_front as u16;
                    }
                }
            }

            if captured_this_week || a == player_u || d == player_u || state.skirmish_log.len() < 4 {
                if state.skirmish_log.len() >= crate::state::SKIRMISH_LOG_CAP {
                    state.skirmish_log.remove(0);
                }
                let river_pen_pct = ((1.0 - river_mult).max(0.0) * 100.0).round() as u8;
                state.skirmish_log.push(crate::state::SkirmishLogEntry {
                    week: state.total_weeks,
                    war_id: wid,
                    state_id: focus_u as u16,
                    attacker_id: att_u,
                    defender_id: def_u,
                    cas_a: cas_a.round().max(0.0) as u32,
                    cas_b: cas_b.round().max(0.0) as u32,
                    river_penalty_pct: river_pen_pct,
                    captured: captured_this_week,
                    front_delta_x10: (swing * 10.0).round().clamp(-1000.0, 1000.0) as i16,
                });
            }

            if let Some(w) = state.wars.iter_mut().find(|w| w.id == wid && w.active) {
                let drain_a = 0.65
                    + (if prog < 0.0 { -prog * 0.04 } else { 0.0 })
                    + (if sup_a < 0.5 { 1.2 } else { 0.0 })
                    + (occ_by_d as f32) * 0.45
                    + (if def_blk { 0.25 + 0.30 * def_blk_str } else { 0.0 });
                let drain_b = 0.65
                    + (if prog > 0.0 { prog * 0.04 } else { 0.0 })
                    + (if sup_d < 0.5 { 1.2 } else { 0.0 })
                    + (occ_by_a as f32) * 0.45
                    + (if atk_blk { 0.25 + 0.30 * atk_blk_str } else { 0.0 });
                w.war_support_a = (w.war_support_a - drain_a).clamp(0.0, 100.0);
                w.war_support_b = (w.war_support_b - drain_b).clamp(0.0, 100.0);
                if w.war_support_a <= 0.0 {
                    sc.auto_peace.push((wid, w.defender_id));
                } else if w.war_support_b <= 0.0 {
                    sc.auto_peace.push((wid, w.attacker_id));
                }
            }
        }

        for idx in 0..sc.auto_peace.len() {
            let (wid, winner_id) = sc.auto_peace[idx];
            offer_peace(state, wid, winner_id, false);
        }
    });

    // Fuse `tick_envoys_week` inside the same scratch borrow so `compute_all_cabinet_bonuses`
    // only scans `state.leaders` ONCE per week instead of twice!
    let do_envoys = nc >= 2
        && state.envoy_tasks.len() == nc
        && state.envoy_tasks.iter().any(|t| (t[0] | t[1] | t[2] | t[3]) != 0);
    if do_envoys {
        WARFARE_SCRATCH.with(|cell| {
            let mut sc = cell.borrow_mut();
            sc.prepare_envoy_tables(state, false);
            let player_c = state.player_country_id as usize;
            let wk_u32 = state.total_weeks;
            let wk = wk_u32 as usize;
            for c in 0..nc {
                let t = state.envoy_tasks[c];
                if (t[0] | t[1] | t[2] | t[3]) == 0 {
                    continue;
                }
                let tg = state.envoy_targets[c];
                let rbase = c * MAX_ENVOYS;
                let retry_due = (t[0] != 0 && tg[0] < 0 && wk_u32 >= sc.envoy_retry_week[rbase])
                    || (t[1] != 0 && tg[1] < 0 && wk_u32 >= sc.envoy_retry_week[rbase + 1])
                    || (t[2] != 0 && tg[2] < 0 && wk_u32 >= sc.envoy_retry_week[rbase + 2])
                    || (t[3] != 0 && tg[3] < 0 && wk_u32 >= sc.envoy_retry_week[rbase + 3]);
                let needs_pick = c == player_c || nc <= 40 || ((c + wk) & 7) == 0 || retry_due;
                if needs_pick {
                    assign_country_envoys(state, &sc, c, true);
                    let tg_after = state.envoy_targets[c];
                    for s in 0..MAX_ENVOYS {
                        if t[s] != 0 && tg_after[s] < 0 {
                            sc.envoy_retry_week[rbase + s] = wk_u32.wrapping_add(16);
                        }
                    }
                } else {
                    let unlocked = active_envoy_count(state, c);
                    let diplo_bonus = sc.cab_bonuses[c][2];
                    for slot in 0..unlocked {
                        let mode = t[slot];
                        let target = tg[slot];
                        if mode == 0 || mode > 6 || target < 0 || (target as usize) >= nc {
                            continue;
                        }
                        let tt = target as usize;
                        let monthly = envoy_monthly_rate(diplo_bonus, mode);
                        state.envoy_monthly_delta[c][slot] = monthly;
                        let weekly = monthly * 0.25;
                        let cur_rel = get_relation(state, c, tt);
                        let next_rel = if monthly >= 0.0 {
                            (cur_rel + weekly).min(75.0)
                        } else {
                            (cur_rel + weekly).max(-75.0)
                        };
                        if (next_rel - cur_rel).abs() > 1e-5 {
                            modify_relation(state, c, tt, next_rel - cur_rel);
                        }
                    }
                }
            }
        });
    }
}

// =============================================================================
// Automated Diplomacy: 3+ Envoys per Country (Zero Mana, Auto-Targeting & Rotation)
// Task Modes (0..=6):
//   0 = Manual (Idle)
//   1 = Improve with Neighbors
//   2 = Improve with Allies & Subjects
//   3 = Improve with Great Powers
//   4 = Calm Outraged / Threatened Realms
//   5 = Undermine Rivals
//   6 = Promote Trade Partners
// =============================================================================

/// Number of unlocked envoy slots for `country_id` (3 default; 4th unlocked for Great Powers or Era >= 2).
#[inline]
pub fn active_envoy_count(state: &SimState, country_id: usize) -> usize {
    if country_id >= state.n_countries {
        return 3;
    }
    if state.country_tech_level[country_id] >= 2 || state.country_prestige[country_id] >= 55.0 {
        return MAX_ENVOYS;
    }
    // Check if country is in top-5 composite prestige/GDP
    let my_score = state.country_prestige[country_id] + state.country_gdp[country_id] * 0.004;
    let mut higher = 0usize;
    for other in 0..state.n_countries {
        if other == country_id {
            continue;
        }
        let sc = state.country_prestige[other] + state.country_gdp[other] * 0.004;
        if sc > my_score {
            higher += 1;
            if higher >= 5 {
                return 3;
            }
        }
    }
    MAX_ENVOYS
}

#[inline]
fn envoy_monthly_rate(diplo_bonus: f32, task_mode: u8) -> f32 {
    let skill_adj = ((diplo_bonus - 0.75) * 1.45).clamp(0.0, 1.35);
    if task_mode == 5 {
        -(1.55 + skill_adj * 0.70).clamp(1.5, 2.5)
    } else {
        (1.65 + skill_adj).clamp(1.5, 3.0)
    }
}

fn envoy_target_valid(
    state: &SimState,
    sc: &WarfareScratch,
    c: usize,
    other: usize,
    task_mode: u8,
) -> bool {
    let nc = state.n_countries;
    if other >= nc || other == c || sc.state_counts[other] == 0 {
        return false;
    }
    if WarfareScratch::has_bit(&sc.war_bits, sc.bit_stride, c, other) {
        return false;
    }
    let rel = get_relation(state, c, other);
    if task_mode == 5 {
        if rel <= -75.0 {
            return false;
        }
        if WarfareScratch::has_bit(&sc.ally_bits, sc.bit_stride, c, other) {
            return false;
        }
        true
    } else {
        if rel >= 75.0 {
            return false;
        }
        match task_mode {
            1 => WarfareScratch::has_bit(&sc.neighbor_bits, sc.bit_stride, c, other),
            2 => {
                WarfareScratch::has_bit(&sc.ally_bits, sc.bit_stride, c, other)
                    || WarfareScratch::has_bit(&sc.trade_bits, sc.bit_stride, c, other)
                    || rel >= 15.0
            }
            3 => sc.gp_flags[other] != 0,
            4 => rel < 30.0,
            6 => {
                WarfareScratch::has_bit(&sc.trade_bits, sc.bit_stride, c, other)
                    || (!is_rival(state, c, other) && state.country_gdp[other] > 10.0)
            }
            _ => false,
        }
    }
}

fn pick_best_envoy_target(
    state: &SimState,
    sc: &WarfareScratch,
    c: usize,
    task_mode: u8,
    used: &[i16; MAX_ENVOYS],
) -> i16 {
    let nc = state.n_countries;
    let mut best_id: i16 = -1;
    let mut best_score = f32::NEG_INFINITY;

    // Fast path for mode 3 (Great Powers): only scan top-6 GP list!
    if task_mode == 3 {
        let gp_n = sc.gp_scores.len().min(6);
        for i in 0..gp_n {
            let other = sc.gp_scores[i].1;
            if other == c || sc.state_counts[other] == 0 {
                continue;
            }
            let oid = other as i16;
            if used[0] == oid || used[1] == oid || used[2] == oid || used[3] == oid {
                continue;
            }
            if WarfareScratch::has_bit(&sc.war_bits, sc.bit_stride, c, other) {
                continue;
            }
            let rel = get_relation(state, c, other);
            if rel >= 75.0 {
                continue;
            }
            let gdp_w = (state.country_gdp[other] * 0.0005).clamp(0.0, 25.0);
            let score = (75.0 - rel) + state.country_prestige[other] * 0.35 + gdp_w;
            if score > best_score {
                best_score = score;
                best_id = oid;
            }
        }
        return best_id;
    }

    // Fast path for mode 1 (Neighbors): scan ONLY set bits of `neighbor_bits` row!
    if task_mode == 1 {
        let stride = sc.bit_stride;
        let row = &sc.neighbor_bits[c * stride..(c + 1) * stride];
        for (wi, &word0) in row.iter().enumerate() {
            let mut word = word0;
            while word != 0 {
                let b = word.trailing_zeros() as usize;
                word &= word - 1;
                let other = wi * 64 + b;
                if other >= nc || other == c || sc.state_counts[other] == 0 {
                    continue;
                }
                let oid = other as i16;
                if used[0] == oid || used[1] == oid || used[2] == oid || used[3] == oid {
                    continue;
                }
                if WarfareScratch::has_bit(&sc.war_bits, stride, c, other) {
                    continue;
                }
                let rel = get_relation(state, c, other);
                if rel >= 75.0 {
                    continue;
                }
                let gdp_w = (state.country_gdp[other] * 0.0005).clamp(0.0, 25.0);
                let rival = is_rival(state, c, other);
                let score = (75.0 - rel) + gdp_w + if rival { -15.0 } else { 10.0 };
                if score > best_score {
                    best_score = score;
                    best_id = oid;
                }
            }
        }
        if best_id >= 0 {
            return best_id;
        }
    }

    // Fast path for mode 2 (Allies & Trade) and mode 6 (Trade Partners): scan set bits first!
    if task_mode == 2 || task_mode == 6 {
        let stride = sc.bit_stride;
        let ally_row = &sc.ally_bits[c * stride..(c + 1) * stride];
        let trade_row = &sc.trade_bits[c * stride..(c + 1) * stride];
        for wi in 0..stride {
            let mut word = trade_row[wi] | if task_mode == 2 { ally_row[wi] } else { 0 };
            while word != 0 {
                let b = word.trailing_zeros() as usize;
                word &= word - 1;
                let other = wi * 64 + b;
                if other >= nc || other == c || sc.state_counts[other] == 0 {
                    continue;
                }
                let oid = other as i16;
                if used[0] == oid || used[1] == oid || used[2] == oid || used[3] == oid {
                    continue;
                }
                if WarfareScratch::has_bit(&sc.war_bits, stride, c, other) || is_rival(state, c, other) {
                    continue;
                }
                let rel = get_relation(state, c, other);
                if rel >= 75.0 {
                    continue;
                }
                let is_ally = WarfareScratch::has_bit(&sc.ally_bits, stride, c, other);
                let is_trade = WarfareScratch::has_bit(&sc.trade_bits, stride, c, other);
                let gdp_w = (state.country_gdp[other] * 0.0005).clamp(0.0, 25.0);
                let score = if task_mode == 2 {
                    if is_ally { 140.0 + (75.0 - rel) } else { 60.0 + (75.0 - rel) }
                } else {
                    (if is_trade { 130.0 } else { 30.0 }) + (75.0 - rel) * 0.6 + gdp_w * 2.0
                };
                if score > best_score {
                    best_score = score;
                    best_id = oid;
                }
            }
        }
        if best_id >= 0 {
            return best_id;
        }
    }

    // Fast path for mode 5 (Undermine Rivals): scan rivals + land neighbors first!
    if task_mode == 5 {
        let stride = sc.bit_stride;
        let nb_row = &sc.neighbor_bits[c * stride..(c + 1) * stride];
        let mut rival_found = false;
        if c < state.rival_mask.len() {
            let rm = state.rival_mask[c];
            for other in 0..nc.min(512) {
                if other == c || !rm.contains(other) || sc.state_counts[other] == 0 {
                    continue;
                }
                let oid = other as i16;
                if used[0] == oid || used[1] == oid || used[2] == oid || used[3] == oid {
                    continue;
                }
                if WarfareScratch::has_bit(&sc.war_bits, stride, c, other)
                    || WarfareScratch::has_bit(&sc.ally_bits, stride, c, other)
                {
                    continue;
                }
                let rel = get_relation(state, c, other);
                if rel <= -75.0 {
                    continue;
                }
                let gdp_w = (state.country_gdp[other] * 0.0005).clamp(0.0, 25.0);
                let score = 160.0 + (rel + 75.0) * 0.35 + gdp_w;
                if score > best_score {
                    best_score = score;
                    best_id = oid;
                    rival_found = true;
                }
            }
        }
        if rival_found {
            return best_id;
        }
        for (wi, &word0) in nb_row.iter().enumerate() {
            let mut word = word0;
            while word != 0 {
                let b = word.trailing_zeros() as usize;
                word &= word - 1;
                let other = wi * 64 + b;
                if other >= nc || other == c || sc.state_counts[other] == 0 {
                    continue;
                }
                let oid = other as i16;
                if used[0] == oid || used[1] == oid || used[2] == oid || used[3] == oid {
                    continue;
                }
                if WarfareScratch::has_bit(&sc.war_bits, stride, c, other)
                    || WarfareScratch::has_bit(&sc.ally_bits, stride, c, other)
                {
                    continue;
                }
                let rel = get_relation(state, c, other);
                if rel <= -75.0 {
                    continue;
                }
                let gdp_w = (state.country_gdp[other] * 0.0005).clamp(0.0, 25.0);
                let base = if rel < 15.0 { 70.0 } else { 10.0 };
                let score = base + (rel + 75.0) * 0.35 + gdp_w;
                if score > best_score {
                    best_score = score;
                    best_id = oid;
                }
            }
        }
        if best_id >= 0 {
            return best_id;
        }
    }

    for other in 0..nc {
        if other == c || sc.state_counts[other] == 0 {
            continue;
        }
        let oid = other as i16;
        if used[0] == oid || used[1] == oid || used[2] == oid || used[3] == oid {
            continue;
        }
        if are_countries_at_war(state, c as u16, other as u16) {
            continue;
        }
        let rel = get_relation(state, c, other);
        let is_nb = WarfareScratch::has_bit(&sc.neighbor_bits, sc.bit_stride, c, other);
        let is_ally = WarfareScratch::has_bit(&sc.ally_bits, sc.bit_stride, c, other);
        let is_trade = WarfareScratch::has_bit(&sc.trade_bits, sc.bit_stride, c, other);
        let is_gp = sc.gp_flags[other] != 0;
        let rival = is_rival(state, c, other);
        let gdp_w = (state.country_gdp[other] * 0.0005).clamp(0.0, 25.0);

        let score = match task_mode {
            1 => {
                if !is_nb || rel >= 75.0 {
                    continue;
                }
                (75.0 - rel) + gdp_w + if rival { -15.0 } else { 10.0 }
            }
            2 => {
                if rel >= 75.0 || rival {
                    continue;
                }
                if is_ally {
                    140.0 + (75.0 - rel)
                } else if is_trade || rel >= 15.0 {
                    60.0 + (75.0 - rel)
                } else {
                    continue;
                }
            }
            3 => {
                if !is_gp || rel >= 75.0 {
                    continue;
                }
                (75.0 - rel) + state.country_prestige[other] * 0.35 + gdp_w
            }
            4 => {
                if rel >= 50.0 {
                    continue;
                }
                let urgency = if rel < 0.0 { 120.0 - rel * 2.0 } else { 60.0 - rel };
                urgency + if is_nb { 35.0 } else { 0.0 } + if is_gp { 20.0 } else { 0.0 }
            }
            5 => {
                if rel <= -75.0 || is_ally {
                    continue;
                }
                let base = if rival {
                    160.0
                } else if is_nb && rel < 15.0 {
                    70.0
                } else if rel < 0.0 {
                    40.0
                } else {
                    10.0
                };
                base + (rel + 75.0) * 0.35 + gdp_w
            }
            6 => {
                if rel >= 75.0 || rival {
                    continue;
                }
                let base = if is_trade { 130.0 } else { 30.0 };
                base + (75.0 - rel) * 0.6 + gdp_w * 2.0
            }
            _ => continue,
        };

        if score > best_score {
            best_score = score;
            best_id = oid;
        }
    }

    // Gentle fallback for mode 1 (island nation with 0 land borders): pick closest friendly/neutral trade partner
    if best_id < 0 && task_mode == 1 {
        for other in 0..nc {
            if other == c || sc.state_counts[other] == 0 {
                continue;
            }
            let oid = other as i16;
            if used[0] == oid || used[1] == oid || used[2] == oid || used[3] == oid {
                continue;
            }
            if WarfareScratch::has_bit(&sc.war_bits, sc.bit_stride, c, other) {
                continue;
            }
            let rel = get_relation(state, c, other);
            if rel >= 75.0 {
                continue;
            }
            let score = (75.0 - rel) + (state.country_gdp[other] * 0.0005).clamp(0.0, 20.0);
            if score > best_score {
                best_score = score;
                best_id = oid;
            }
        }
    }

    best_id
}

fn assign_country_envoys(state: &mut SimState, sc: &WarfareScratch, c: usize, apply_tick: bool) {
    let unlocked = active_envoy_count(state, c);
    let diplo_bonus = sc.cab_bonuses[c][2];
    let mut used = [-1i16; MAX_ENVOYS];

    // Reserve sticky valid targets first so sibling slots don't steal them
    for slot in 0..unlocked {
        let mode = state.envoy_tasks[c][slot];
        if mode == 0 || mode > 6 {
            state.envoy_targets[c][slot] = -1;
            state.envoy_monthly_delta[c][slot] = 0.0;
            continue;
        }
        let cur = state.envoy_targets[c][slot];
        if cur >= 0
            && envoy_target_valid(state, sc, c, cur as usize, mode)
            && used[0] != cur
            && used[1] != cur
            && used[2] != cur
            && used[3] != cur
        {
            used[slot] = cur;
        } else {
            state.envoy_targets[c][slot] = -1;
        }
    }

    // Clear locked slots beyond unlocked count
    for slot in unlocked..MAX_ENVOYS {
        state.envoy_targets[c][slot] = -1;
        state.envoy_monthly_delta[c][slot] = 0.0;
    }

    // Fill unassigned active slots and optionally apply weekly relation shift
    for slot in 0..unlocked {
        let mode = state.envoy_tasks[c][slot];
        if mode == 0 || mode > 6 {
            continue;
        }
        let mut target = state.envoy_targets[c][slot];
        if target < 0 {
            target = pick_best_envoy_target(state, sc, c, mode, &used);
            state.envoy_targets[c][slot] = target;
            used[slot] = target;
        }
        if target >= 0 && (target as usize) < state.n_countries {
            let monthly = envoy_monthly_rate(diplo_bonus, mode);
            state.envoy_monthly_delta[c][slot] = monthly;
            if apply_tick {
                let t = target as usize;
                let weekly = monthly * 0.25;
                let cur_rel = get_relation(state, c, t);
                let next_rel = if monthly >= 0.0 {
                    (cur_rel + weekly).min(75.0)
                } else {
                    (cur_rel + weekly).max(-75.0)
                };
                if (next_rel - cur_rel).abs() > 1e-5 {
                    modify_relation(state, c, t, next_rel - cur_rel);
                }
            }
        } else {
            state.envoy_monthly_delta[c][slot] = 0.0;
        }
    }
}

/// Assigns an envoy's automated task mode (`0..=6`) and immediately picks its target for instant UI feedback.
pub fn set_envoy_task(state: &mut SimState, country_id: usize, slot: usize, task_mode: u8) -> bool {
    if country_id >= state.n_countries || slot >= MAX_ENVOYS || task_mode > 6 {
        return false;
    }
    if slot >= active_envoy_count(state, country_id) {
        return false;
    }
    if state.envoy_tasks.len() != state.n_countries {
        state.envoy_tasks.resize(state.n_countries, [0; MAX_ENVOYS]);
        state.envoy_targets.resize(state.n_countries, [-1; MAX_ENVOYS]);
        state.envoy_monthly_delta.resize(state.n_countries, [0.0; MAX_ENVOYS]);
    }
    state.envoy_tasks[country_id][slot] = task_mode;
    state.envoy_targets[country_id][slot] = -1;
    state.envoy_monthly_delta[country_id][slot] = 0.0;

    if task_mode > 0 {
        WARFARE_SCRATCH.with(|cell| {
            let mut sc = cell.borrow_mut();
            sc.prepare(state.n_countries);
            compute_all_cabinet_bonuses(state, &mut sc.cab_bonuses);
            sc.prepare_envoy_tables(state, true);
            assign_country_envoys(state, &sc, country_id, false);
        });
    }
    true
}

/// Refreshes all active envoy target assignments without advancing relations (used at campaign init).
pub fn refresh_envoy_targets_no_tick(state: &mut SimState) {
    let nc = state.n_countries;
    if nc < 2 || state.envoy_tasks.len() != nc {
        return;
    }
    WARFARE_SCRATCH.with(|cell| {
        let mut sc = cell.borrow_mut();
        sc.prepare(nc);
        compute_all_cabinet_bonuses(state, &mut sc.cab_bonuses);
        sc.prepare_envoy_tables(state, true);
        for c in 0..nc {
            let t = state.envoy_tasks[c];
            if (t[0] | t[1] | t[2] | t[3]) != 0 {
                assign_country_envoys(state, &sc, c, false);
            }
        }
    });
}

/// Weekly automated diplomacy tick: dispatches envoys, shifts relations smoothly, and auto-rotates at ±75.
pub fn tick_envoys_week(state: &mut SimState) {
    let nc = state.n_countries;
    if nc < 2 || state.envoy_tasks.len() != nc {
        return;
    }
    let any_active = state
        .envoy_tasks
        .iter()
        .any(|t| (t[0] | t[1] | t[2] | t[3]) != 0);
    if !any_active {
        return;
    }

    WARFARE_SCRATCH.with(|cell| {
        let mut sc = cell.borrow_mut();
        sc.prepare(nc);
        compute_all_cabinet_bonuses(state, &mut sc.cab_bonuses);
        sc.prepare_envoy_tables(state, true);
        let player_c = state.player_country_id as usize;
        let wk_u32 = state.total_weeks;
        let wk = wk_u32 as usize;
        for c in 0..nc {
            let t = state.envoy_tasks[c];
            if (t[0] | t[1] | t[2] | t[3]) == 0 {
                continue;
            }
            let tg = state.envoy_targets[c];
            let rbase = c * MAX_ENVOYS;
            let retry_due = (t[0] != 0 && tg[0] < 0 && wk_u32 >= sc.envoy_retry_week[rbase])
                || (t[1] != 0 && tg[1] < 0 && wk_u32 >= sc.envoy_retry_week[rbase + 1])
                || (t[2] != 0 && tg[2] < 0 && wk_u32 >= sc.envoy_retry_week[rbase + 2])
                || (t[3] != 0 && tg[3] < 0 && wk_u32 >= sc.envoy_retry_week[rbase + 3]);
            let needs_pick = c == player_c
                || nc <= 40
                || ((c + wk) & 7) == 0
                || retry_due;
            if needs_pick {
                assign_country_envoys(state, &sc, c, true);
                let tg_after = state.envoy_targets[c];
                for s in 0..MAX_ENVOYS {
                    if t[s] != 0 && tg_after[s] < 0 {
                        sc.envoy_retry_week[rbase + s] = wk_u32.wrapping_add(16);
                    }
                }
            } else {
                let unlocked = active_envoy_count(state, c);
                let diplo_bonus = sc.cab_bonuses[c][2];
                for slot in 0..unlocked {
                    let mode = t[slot];
                    let target = tg[slot];
                    if mode == 0 || mode > 6 || target < 0 || (target as usize) >= nc {
                        continue;
                    }
                    let tt = target as usize;
                    let monthly = envoy_monthly_rate(diplo_bonus, mode);
                    state.envoy_monthly_delta[c][slot] = monthly;
                    let weekly = monthly * 0.25;
                    let cur_rel = get_relation(state, c, tt);
                    let next_rel = if monthly >= 0.0 {
                        (cur_rel + weekly).min(75.0)
                    } else {
                        (cur_rel + weekly).max(-75.0)
                    };
                    if (next_rel - cur_rel).abs() > 1e-5 {
                        modify_relation(state, c, tt, next_rel - cur_rel);
                    }
                }
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn supply_collapse_weakens_theater_strength() {
        let mut st = SimState::new(4, 2, 11);
        st.state_owner[0] = 0;
        st.state_owner[1] = 0;
        st.state_owner[2] = 1;
        st.state_owner[3] = 1;
        st.country_capital_state[0] = 0;
        st.country_capital_state[1] = 2;
        st.edges.push(crate::state::GraphEdge {
            from: 1,
            to: 2,
            distance_km: 120.0,
            terrain_mult: 1.0,
            kind: crate::state::EdgeKind::Land,
        });
        st.rebuild_adjacency();

        st.mkt_supply[SimState::mkt_idx(0, GOOD_ARMS)] = 40.0;
        st.mkt_demand[SimState::mkt_idx(0, GOOD_ARMS)] = 20.0;
        st.mkt_stockpile[SimState::mkt_idx(0, GOOD_ARMS)] = 100.0;
        st.mkt_supply[SimState::mkt_idx(1, GOOD_ARMS)] = 0.0;
        st.mkt_demand[SimState::mkt_idx(1, GOOD_ARMS)] = 30.0;
        st.mkt_stockpile[SimState::mkt_idx(1, GOOD_ARMS)] = 0.0;

        let wid = declare_war(&mut st, 0, 1, GOAL_REPARATIONS, -1).expect("war created");
        for _ in 0..8 {
            tick_warfare_week(&mut st);
        }
        let th = st.theaters.iter().find(|t| t.war_id == wid).unwrap();
        assert!(th.attacker_supply > th.defender_supply);
        assert!(
            th.front_progress > 0.0,
            "expected well-supplied side to push, got {}",
            th.front_progress
        );
    }

    #[test]
    fn diplomatic_play_backdown_and_war_escalation() {
        let mut st = SimState::new(4, 3, 77);
        st.state_owner = vec![0, 0, 1, 2];
        st.country_capital_state = vec![0, 2, 3];
        st.country_gdp = vec![1000.0, 1000.0, 1000.0];

        // Play 1: target backs down -> Open Market executed without war
        let pid = start_diplomatic_play(&mut st, 0, 1, GOAL_OPEN_MARKET, -1).unwrap();
        assert!(support_play_side(&mut st, pid, 2, 1));
        assert!(back_down_play(&mut st, pid, 1));
        assert_eq!(st.country_laws[SimState::law_idx(1, 3)], 3);
        assert!(st.wars.is_empty());

        // Play 2: full countdown without back-down -> escalates to war
        let pid2 = start_diplomatic_play(&mut st, 0, 2, GOAL_REPARATIONS, -1).unwrap();
        for _ in 0..16 {
            tick_diplomatic_plays_week(&mut st);
        }
        assert!(!st.diplomatic_plays.iter().find(|p| p.id == pid2).unwrap().active);
        assert!(are_countries_at_war(&st, 0, 2));
    }

    #[test]
    fn tiered_river_crossing_combat_debuff_test() {
        let make_scenario = |river_id: u8, edge_kind: EdgeKind| -> (SimState, u32) {
            let mut st = SimState::new(2, 2, 42);
            st.state_owner = vec![0, 1];
            st.country_capital_state = vec![0, 1];
            st.state_terrain = vec![0, 0]; // plains
            st.state_river = vec![0, river_id];
            st.edges.push(crate::state::GraphEdge {
                from: 0,
                to: 1,
                distance_km: 80.0,
                terrain_mult: 1.0,
                kind: edge_kind,
            });
            st.rebuild_adjacency();
            for c in 0..2 {
                st.mkt_supply[SimState::mkt_idx(c, GOOD_ARMS)] = 40.0;
                st.mkt_demand[SimState::mkt_idx(c, GOOD_ARMS)] = 20.0;
                st.mkt_stockpile[SimState::mkt_idx(c, GOOD_ARMS)] = 100.0;
                st.mkt_supply[SimState::mkt_idx(c, GOOD_GRAIN)] = 40.0;
                st.mkt_demand[SimState::mkt_idx(c, GOOD_GRAIN)] = 20.0;
            }
            let wid = declare_war(&mut st, 0, 1, GOAL_REPARATIONS, -1).unwrap();
            (st, wid)
        };

        // 1. Direct multiplier tier checks
        let (mut st_major, wid_major) = make_scenario(1, EdgeKind::River); // Rhine (major)
        let (mut st_regional, wid_regional) = make_scenario(5, EdgeKind::Land); // Seine (regional)
        let (st_edge_river, _) = make_scenario(0, EdgeKind::River); // River border edge (regional)
        let (mut st_stream, wid_stream) = make_scenario(0, EdgeKind::Land); // Minor stream

        assert!((river_crossing_attacker_mult(&st_major, 1, 0) - 0.72).abs() < 1e-6);
        assert!((river_crossing_attacker_mult(&st_regional, 1, 0) - 0.88).abs() < 1e-6);
        assert!((river_crossing_attacker_mult(&st_edge_river, 1, 0) - 0.88).abs() < 1e-6);
        assert!((river_crossing_attacker_mult(&st_stream, 1, 0) - 0.98).abs() < 1e-6);

        // 2. Live theater combat strength check under POSTURE_ADVANCE
        tick_warfare_week(&mut st_major);
        tick_warfare_week(&mut st_regional);
        tick_warfare_week(&mut st_stream);

        let str_major = st_major.theaters.iter().find(|t| t.war_id == wid_major).unwrap().attacker_strength;
        let str_regional = st_regional.theaters.iter().find(|t| t.war_id == wid_regional).unwrap().attacker_strength;
        let str_stream = st_stream.theaters.iter().find(|t| t.war_id == wid_stream).unwrap().attacker_strength;

        assert!(str_major < str_regional && str_regional < str_stream);
        assert!(((str_major / str_stream) - (0.72 / 0.98)).abs() < 1e-4);
        assert!(((str_regional / str_stream) - (0.88 / 0.98)).abs() < 1e-4);
    }

    #[test]
    fn officer_ratio_uses_aristocrats_academics_and_soldiers_not_farmers() {
        let mut st_a = SimState::new(1, 1, 7);
        let mut st_b = SimState::new(1, 1, 7);
        for st in [&mut st_a, &mut st_b] {
            st.state_owner = vec![0];
            st.country_capital_state = vec![0];
            st.state_pop_total = vec![100_000.0];
            st.pop_count[SimState::pop_idx(0, 0)] = 2_000.0; // Aristocrats
            st.pop_count[SimState::pop_idx(0, 4)] = 1_000.0; // Academics & Engineers
            st.pop_count[SimState::pop_idx(0, 6)] = 4_000.0; // Officers & Soldiers
            st.pop_count[SimState::pop_idx(0, 10)] = 10_000.0; // Farmers & Peasants
        }
        // Adding massive peasant count must NOT change troop quality (officer_ratio ignores prof 10).
        st_b.pop_count[SimState::pop_idx(0, 10)] = 90_000.0;
        let (_, q_a, _) = military_factors(&st_a, 0);
        let (_, q_b, _) = military_factors(&st_b, 0);
        assert!((q_a - q_b).abs() < 1e-6, "Farmers must not dilute officer_ratio ({q_a} vs {q_b})");

        // Adding aristocrats must raise officer_ratio and troop quality cleanly.
        st_a.pop_count[SimState::pop_idx(0, 0)] = 5_000.0;
        let (_, q_c, _) = military_factors(&st_a, 0);
        assert!(q_c > q_a, "More officer-corps aristocrats must boost troop quality ({q_c} vs {q_a})");

        // Bulk tick_warfare_week path must match single-country military_factors power.
        tick_warfare_week(&mut st_a);
        let (mp_a, q_a2, _) = military_factors(&st_a, 0);
        assert!((st_a.country_military_power[0] - (mp_a * q_a2).max(5.0)).abs() < 1e-3);
    }

    #[test]
    fn multi_province_peace_deal_respects_dynamic_cap_budget_and_capitals() {
        let mut st = SimState::new(6, 2, 11);
        st.state_owner = vec![0, 1, 1, 1, 1, 1];
        st.country_capital_state = vec![0, 1];
        st.state_pop_total = vec![100_000.0; 6];
        st.state_gdp = vec![500.0; 6];
        st.country_prestige = vec![100.0, 20.0];
        st.country_gdp = vec![1000.0, 500.0];
        let wid = declare_war(&mut st, 0, 1, GOAL_STATE_CESSION, 2).expect("war created");

        // Fresh small war: budget is 0, dynamic cap is 2 (base 1 + GP scale 1).
        let (max_early, _, _, gp_b) = peace_max_cession_states(&st, wid, 0);
        assert_eq!(gp_b, 1);
        assert_eq!(max_early, 2);
        assert!(!offer_peace_deal(&mut st, wid, 0, PEACE_TERM_REPARATIONS, &[2]));

        // Simulate heavy, protracted war with occupied states.
        st.total_weeks = 60;
        st.state_occupied_by[2] = 0;
        st.state_occupied_by[3] = 0;
        st.state_occupied_by[4] = 0;
        {
            let th = st.theaters.iter_mut().find(|t| t.war_id == wid).unwrap();
            th.front_progress = 72.0;
            th.casualties_a = 35_000.0;
            th.casualties_b = 35_000.0;
        }
        {
            let w = st.wars.iter_mut().find(|w| w.id == wid).unwrap();
            w.war_support_b = 18.0;
        }
        let (max_late, cas_b, dur_b, _) = peace_max_cession_states(&st, wid, 0);
        assert_eq!(cas_b, 2);
        assert_eq!(dur_b, 1);
        assert_eq!(max_late, PEACE_ABSOLUTE_MAX_STATES);

        // Enemy capital (state 1) must always be rejected.
        assert!(!offer_peace_deal(&mut st, wid, 0, 0, &[1]));

        // Occupied discount (-20%): 20 * 0.8 = 16 each; 3 states + Humiliate (14) = 62 <= budget (100).
        let (cost, budget, _, valid) = peace_deal_cost(&st, wid, 0, PEACE_TERM_HUMILIATE, &[2, 3, 4]);
        assert!(valid && cost <= budget, "cost={cost} budget={budget}");
        let prev_prestige = st.country_prestige[0];
        assert!(offer_peace_deal(&mut st, wid, 0, PEACE_TERM_HUMILIATE, &[2, 3, 4]));
        assert_eq!(st.state_owner[2], 0);
        assert_eq!(st.state_owner[3], 0);
        assert_eq!(st.state_owner[4], 0);
        assert_eq!(st.state_owner[1], 1); // capital intact
        assert!(st.country_prestige[0] > prev_prestige);
        assert!(!st.wars.iter().any(|w| w.id == wid && w.active));
    }

    #[test]
    fn naval_blockade_and_amphibious_landing_modifiers() {
        let mut st = SimState::new(3, 2, 13);
        st.state_owner = vec![0, 1, 1];
        st.state_coastal = vec![1, 1, 0];
        st.state_harbor = vec![0.8, 0.5, 0.0];
        st.bld_level[SimState::bld_idx(0, BLD_PORT_DOCK)] = 4.0;
        st.bld_level[SimState::bld_idx(1, BLD_PORT_DOCK)] = 1.0;
        st.country_capital_state = vec![0, 1];
        st.edges.push(crate::state::GraphEdge {
            from: 0,
            to: 1,
            distance_km: 120.0,
            terrain_mult: 1.0,
            kind: EdgeKind::Sea,
        });
        st.rebuild_adjacency();

        let (blk_on, blk_str) = compute_blockade_strength(&st, 0, 1, POSTURE_RAID_BLOCKADE);
        assert!(blk_on && blk_str > 0.5, "Expected active blockade, got ({blk_on}, {blk_str})");
        let (blk_off, _) = compute_blockade_strength(&st, 0, 1, POSTURE_HOLD);
        assert!(!blk_off);

        let (is_amph, amph_mult) = theater_amphibious_mult(&st, 1, 0);
        assert!(is_amph && amph_mult >= 0.76 && amph_mult <= 0.96, "Expected amphibious mult, got {amph_mult}");
        let (inland_amph, inland_mult) = theater_amphibious_mult(&st, 2, 0);
        assert!(!inland_amph && (inland_mult - 1.0).abs() < 1e-6);
    }

    #[test]
    fn crisis_congress_intervention_and_gp_gate() {
        let mut st = SimState::new(4, 8, 17);
        st.country_prestige = vec![100.0, 90.0, 80.0, 70.0, 60.0, 50.0, 5.0, 2.0];
        st.country_gdp = vec![500.0; 8];
        st.country_treasury = vec![1000.0; 8];
        let pid = start_diplomatic_play(&mut st, 0, 1, GOAL_HUMILIATE, -1).expect("play created");

        // Escalate into congress stage
        st.diplomatic_plays[0].escalation = 50.0;
        st.diplomatic_plays[0].stage = 1;
        st.diplomatic_plays[0].weeks_left = 10;

        // Non-GP (country 7) cannot Demand Concession (action 3), but CAN Mediate (action 0).
        assert!(!congress_intervene(&mut st, pid, 7, 3));
        assert!(congress_intervene(&mut st, pid, 7, 0));
        assert!(st.diplomatic_plays[0].escalation < 50.0);
        assert_eq!(st.diplomatic_plays[0].weeks_left, 14);

        // GP (country 2) CAN Demand Concession and back sides.
        let prev_init_p = st.country_prestige[0];
        assert!(congress_intervene(&mut st, pid, 2, 3));
        assert!(st.country_prestige[0] < prev_init_p);
        assert!(congress_intervene(&mut st, pid, 3, 2));
        assert!(st.diplomatic_plays[0].backers_targ.contains(3));
    }
}
