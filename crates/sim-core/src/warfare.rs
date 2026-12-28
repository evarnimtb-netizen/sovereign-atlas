//! Zero-micro Strategic Theater & Supply-Line warfare, bilateral relations (-100..+100),
//! diplomatic actions, and Victoria 3-style escalating Diplomatic Plays.
//! 100% universal, zero hardcoded country scripts.

use crate::catalog::{BLD_BARRACKS, GOOD_ARMS, GOOD_GRAIN, GOOD_GUNPOWDER, GOOD_STEEL};
use crate::leaders::cabinet_bonuses;
use crate::state::{
    Agreement, AgreementKind, ChronicleEntry, DiplomaticPlay, EdgeKind, Notification, SimState,
    Theater, War, CHRONICLE_CAP,
};

// War Goal kinds
pub const GOAL_HUMILIATE: u8 = 0;
pub const GOAL_STATE_CESSION: u8 = 1;
pub const GOAL_REPARATIONS: u8 = 2;
pub const GOAL_OPEN_MARKET: u8 = 3;
pub const GOAL_CUSTOMS_UNION: u8 = 4;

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
    if a >= state.n_countries || b >= state.n_countries || b >= 32 || a >= 32 {
        return false;
    }
    (state.rival_mask[a] & (1u32 << b)) != 0 || (state.rival_mask[b] & (1u32 << a)) != 0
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
            if b < 32 {
                state.rival_mask[a] |= 1u32 << b;
            }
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
            if b < 32 {
                state.rival_mask[a] &= !(1u32 << b);
            }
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
                    state.state_control[sid] = 0.55;
                }
            }
        }
        GOAL_REPARATIONS => {
            let rep = (state.country_gdp[lose_u] * 0.25).clamp(150.0, 2000.0);
            state.country_treasury[lose_u] -= rep;
            state.country_treasury[win_u] += rep;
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
    let mask_a = if a < 32 { 1u32 << a } else { 0 };
    let mask_b = if b < 32 { 1u32 << b } else { 0 };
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
    if c >= state.n_countries || c >= 32 || (side != 1 && side != 2) {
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
    let bit = 1u32 << c;
    if side == 1 {
        play.backers_targ &= !bit;
        play.backers_init |= bit;
    } else {
        play.backers_init &= !bit;
        play.backers_targ |= bit;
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
    let nc = state.n_countries.min(32);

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
                let bit = 1u32 << c;
                if (b_init & bit) != 0 || (b_targ & bit) != 0 {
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
                    b_targ |= bit;
                } else if allied_i || (rel_i > 50.0 && rel_i > rel_t + 30.0) || is_rival(state, c, targ as usize) {
                    b_init |= bit;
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
            officers += state.pop_count[SimState::pop_idx(s, 4)];
            soldiers += state.pop_count[SimState::pop_idx(s, 10)];
        }
    }
    let mp_scale = state.country_mil_manpower[country_id].clamp(0.4, 2.0);
    let qual_scale = state.country_mil_quality[country_id].clamp(0.4, 2.0);
    let sup_scale = state.country_mil_supply[country_id].clamp(0.4, 2.0);
    let mil_scale = state.country_military_scale[country_id].clamp(0.3, 1.8);

    // 1. Manpower Size: barracks + recruitable population + mobilization scale
    let pop_term = (pop / 450_000.0).sqrt().clamp(0.5, 14.0);
    let manpower_size = ((10.0 + barracks * 8.0 + pop_term * 5.0) * mp_scale).max(4.0);

    // 2. Troop Quality: tech era + literacy + officer/soldier ratio + marshal skill + soldier/officer pay (decoupled from supply!)
    let tech_q = 1.0 + state.country_tech_level[country_id] as f32 * 0.22;
    let lit = state.country_literacy[country_id].clamp(0.05, 1.0);
    let officer_ratio = (officers / (soldiers + 100.0)).clamp(0.02, 0.25);
    let cab = cabinet_bonuses(state, country_id);
    let mil_skill = cab[3].clamp(0.6, 1.6);
    let pay_mult = (0.55 + 0.45 * qual_scale) * (0.78 + 0.22 * mil_scale.clamp(0.5, 1.5));
    let troop_quality = (tech_q * (0.72 + 0.38 * lit + officer_ratio * 0.9) * mil_skill * pay_mult)
        .clamp(0.35, 3.8);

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

    if let Some(win_id) = winner {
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
    push_chronicle(
        state,
        CHRON_PEACE_SIGNED,
        war.attacker_id as i16,
        war.defender_id as i16,
        if white_peace { 0 } else { 1 },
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

/// Advances all active Diplomatic Plays, wars, and strategic theaters.
pub fn tick_warfare_week(state: &mut SimState) {
    tick_diplomatic_plays_week(state);

    for c in 0..state.n_countries {
        state.country_military_power[c] = compute_military_power(state, c);
    }

    let mut auto_peace: Vec<(u32, u16)> = Vec::new();
    let t_len = state.theaters.len();

    for i in 0..t_len {
        if !state.theaters[i].active {
            continue;
        }
        let a = state.theaters[i].attacker_id as usize;
        let d = state.theaters[i].defender_id as usize;
        if a >= state.n_countries || d >= state.n_countries {
            continue;
        }

        let mut sup_a = supply_health(state, a).clamp(0.10, 1.15);
        let mut sup_d = supply_health(state, d).clamp(0.10, 1.15);

        if state.theaters[i].attacker_posture == POSTURE_RAID_BLOCKADE {
            sup_d *= 0.80;
        }
        if state.theaters[i].defender_posture == POSTURE_RAID_BLOCKADE {
            sup_a *= 0.80;
        }

        let posture_mult_a = match state.theaters[i].attacker_posture {
            POSTURE_ADVANCE => 1.15,
            POSTURE_RAID_BLOCKADE => 0.90,
            _ => 1.0,
        };
        let posture_mult_d = match state.theaters[i].defender_posture {
            POSTURE_ADVANCE => 1.12,
            POSTURE_RAID_BLOCKADE => 0.90,
            _ => 1.05,
        };

        let focus = state.theaters[i].focus_state_id as usize;
        let river_mult = if state.theaters[i].attacker_posture == POSTURE_ADVANCE
            && focus < state.n_states
        {
            river_crossing_attacker_mult(state, focus, state.theaters[i].attacker_id)
        } else {
            1.0
        };

        let str_a = state.country_military_power[a] * sup_a * posture_mult_a * river_mult;
        let str_d = state.country_military_power[d] * sup_d * posture_mult_d;

        state.mkt_stockpile[SimState::mkt_idx(a, GOOD_ARMS)] =
            (state.mkt_stockpile[SimState::mkt_idx(a, GOOD_ARMS)] - 1.5).max(0.0);
        state.mkt_stockpile[SimState::mkt_idx(d, GOOD_ARMS)] =
            (state.mkt_stockpile[SimState::mkt_idx(d, GOOD_ARMS)] - 1.5).max(0.0);

        let ratio = (str_a - str_d) / (str_a + str_d).max(1.0);
        let swing = ratio * 6.5;

        let th = &mut state.theaters[i];
        th.attacker_supply = sup_a.clamp(0.0, 1.0);
        th.defender_supply = sup_d.clamp(0.0, 1.0);
        th.attacker_strength = str_a;
        th.defender_strength = str_d;
        th.front_progress = (th.front_progress + swing).clamp(-100.0, 100.0);

        let cas_a = (str_d * 18.0 / sup_a.max(0.3)).clamp(20.0, 3500.0);
        let cas_b = (str_a * 18.0 / sup_d.max(0.3)).clamp(20.0, 3500.0);
        th.casualties_a += cas_a;
        th.casualties_b += cas_b;

        let focus = th.focus_state_id as usize;
        if focus < state.n_states {
            state.state_devastation[focus] = (state.state_devastation[focus] + 0.02).min(1.0);
        }

        let wid = th.war_id;
        let prog = th.front_progress;
        if let Some(w) = state.wars.iter_mut().find(|w| w.id == wid && w.active) {
            let drain_a = 0.65
                + (if prog < 0.0 { -prog * 0.04 } else { 0.0 })
                + (if sup_a < 0.5 { 1.2 } else { 0.0 });
            let drain_b = 0.65
                + (if prog > 0.0 { prog * 0.04 } else { 0.0 })
                + (if sup_d < 0.5 { 1.2 } else { 0.0 });
            w.war_support_a = (w.war_support_a - drain_a).clamp(0.0, 100.0);
            w.war_support_b = (w.war_support_b - drain_b).clamp(0.0, 100.0);
            if w.war_support_a <= 0.0 {
                auto_peace.push((wid, w.defender_id));
            } else if w.war_support_b <= 0.0 {
                auto_peace.push((wid, w.attacker_id));
            }
        }
    }

    for (wid, winner_id) in auto_peace {
        offer_peace(state, wid, winner_id, false);
    }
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
}
