//! Bespoke Government Mechanics, Regime Transitions & Dynamic Ruler Nicknames.
//! Supports 6 families symmetrically across all polities (zero hardcoded country IDs):
//! Monarchy, Republic, Noble Sejm, Steppe Khanate/Tribal, Ideological (Theocracy/Technocracy/Commune),
//! and Landless Camp. Zero mana — every action trades real treasury, legitimacy, unrest, IG approval,
//! literacy, research, or military manpower.

use std::fmt::Write;

use crate::catalog::{IG_COUNT, LAW_CATEGORY_COUNT};
use crate::politics;
use crate::state::{GovMechState, SimState, NEWS_CRISIS_EVENT, NEWS_REGIME_TRANSITION};

pub const FAM_MONARCHY: u8 = 0;
pub const FAM_REPUBLIC: u8 = 1;
pub const FAM_SEJM: u8 = 2;
pub const FAM_KHANATE: u8 = 3;
pub const FAM_IDEOLOGICAL: u8 = 4;
pub const FAM_LANDLESS: u8 = 5;

// Opcode 66 action codes matching `GovActionCode` in `src/types/worldLife.ts`
pub const ACT_GRANT_ESTATE_FAVOR: i32 = 0;
pub const ACT_ROYAL_PROGRESS: i32 = 1;
pub const ACT_DESIGNATE_HEIR: i32 = 2;
pub const ACT_CALL_CROWN_COUNCIL: i32 = 3;

pub const ACT_CALL_CIVIC_ELECTION: i32 = 10;
pub const ACT_PASS_SENATE_DECREE: i32 = 11;
pub const ACT_COMMISSION_PATRONAGE: i32 = 12;
pub const ACT_COUNCIL_AUDIT: i32 = 13;

pub const ACT_BRIBE_MAGNATE: i32 = 20;
pub const ACT_THREATEN_CONFEDERATION: i32 = 21;
pub const ACT_GRANT_STAROSTWO: i32 = 22;

pub const ACT_CALL_KURULTAI: i32 = 30;
pub const ACT_SHIFT_PASTURE_DECREE: i32 = 31;
pub const ACT_BLOOD_OATH_PACIFY: i32 = 32;

pub const ACT_CONVENE_SYNOD: i32 = 40;
pub const ACT_ACADEMY_DIRECTIVE: i32 = 41;
pub const ACT_WORKERS_CONGRESS: i32 = 42;

pub const ACT_PREPARE_COUP_OR_REFORM: i32 = 50;
pub const ACT_TRIGGER_TRANSITION_CRISIS: i32 = 51;
pub const ACT_SUPPRESS_FACTION: i32 = 52;

// Dynamic ruler/realm nickname codes (0 = none)
pub const NICK_NONE: u8 = 0;
pub const NICK_THE_LAWGIVER: u8 = 1;
pub const NICK_THE_REFORMER: u8 = 2;
pub const NICK_THE_STEPPE_WOLF: u8 = 3;
pub const NICK_THE_GREAT: u8 = 4;
pub const NICK_THE_MERCHANT_PRINCE: u8 = 5;
pub const NICK_THE_IRON_HAND: u8 = 6;
pub const NICK_THE_EXILE: u8 = 7;
pub const NICK_THE_PATHFINDER: u8 = 8;
pub const NICK_THE_PEACEMAKER: u8 = 9;
pub const NICK_THE_TYRANT: u8 = 10;
pub const NICK_THE_ENLIGHTENED: u8 = 11;
pub const NICK_THE_LIBERATOR: u8 = 12;
pub const NICK_THE_GOLDEN: u8 = 13;
pub const NICK_THE_UNIFIER: u8 = 14;
pub const NICK_THE_WARLORD: u8 = 15;

// Compact action note codes (zero heap alloc on state mutation)
const NOTE_NONE: u8 = 0;
const NOTE_ESTATE_FAVOR: u8 = 1;
const NOTE_ROYAL_PROGRESS: u8 = 2;
const NOTE_HEIR_NAMED: u8 = 3;
const NOTE_CROWN_COUNCIL: u8 = 4;
const NOTE_CIVIC_ELECTION: u8 = 5;
const NOTE_SENATE_DECREE: u8 = 6;
const NOTE_PATRONAGE: u8 = 7;
const NOTE_AUDIT: u8 = 8;
const NOTE_BRIBE_MAGNATE: u8 = 9;
const NOTE_CONFEDERATION: u8 = 10;
const NOTE_STAROSTWO: u8 = 11;
const NOTE_KURULTAI: u8 = 12;
const NOTE_PASTURE_DECREE: u8 = 13;
const NOTE_BLOOD_OATH: u8 = 14;
const NOTE_SYNOD: u8 = 15;
const NOTE_ACADEMY: u8 = 16;
const NOTE_CONGRESS: u8 = 17;
const NOTE_PREPARE_TRANSITION: u8 = 18;
const NOTE_CRISIS_TRIGGERED: u8 = 19;
const NOTE_SUPPRESSED: u8 = 20;
const NOTE_TRANSITION_DONE: u8 = 21;
const NOTE_INSUFFICIENT_FUNDS: u8 = 22;
const NOTE_ON_COOLDOWN: u8 = 23;

pub fn nickname_text(code: u8) -> &'static str {
    match code {
        NICK_THE_LAWGIVER => "the Lawgiver",
        NICK_THE_REFORMER => "the Reformer",
        NICK_THE_STEPPE_WOLF => "the Steppe Wolf",
        NICK_THE_GREAT => "the Great",
        NICK_THE_MERCHANT_PRINCE => "the Merchant Prince",
        NICK_THE_IRON_HAND => "the Iron Hand",
        NICK_THE_EXILE => "the Exile",
        NICK_THE_PATHFINDER => "the Pathfinder",
        NICK_THE_PEACEMAKER => "the Peacemaker",
        NICK_THE_TYRANT => "the Tyrant",
        NICK_THE_ENLIGHTENED => "the Enlightened",
        NICK_THE_LIBERATOR => "the Liberator",
        NICK_THE_GOLDEN => "the Golden",
        NICK_THE_UNIFIER => "the Unifier",
        NICK_THE_WARLORD => "the Warlord",
        _ => "",
    }
}

fn note_text(code: u8) -> &'static str {
    match code {
        NOTE_ESTATE_FAVOR => "Estate favor granted: IG approval up, treasury down.",
        NOTE_ROYAL_PROGRESS => "Royal progress completed: provincial unrest eased.",
        NOTE_HEIR_NAMED => "Heir designated: succession pressure stabilized.",
        NOTE_CROWN_COUNCIL => "Crown council convened: legitimacy reinforced.",
        NOTE_CIVIC_ELECTION => "Civic election held: mandate renewed.",
        NOTE_SENATE_DECREE => "Senate decree passed across the republic.",
        NOTE_PATRONAGE => "Civic patronage commissioned: prestige and loyalty up.",
        NOTE_AUDIT => "Council audit purged corrupt ledgers.",
        NOTE_BRIBE_MAGNATE => "Magnate swayed: veto deadlock eased.",
        NOTE_CONFEDERATION => "Confederation threatened: decisive bill pressure raised.",
        NOTE_STAROSTWO => "Starostwo estate granted to loyal magnate.",
        NOTE_KURULTAI => "Kurultai assembled: clan cohesion restored.",
        NOTE_PASTURE_DECREE => "Pasture decree shifted across the grazing grounds.",
        NOTE_BLOOD_OATH => "Blood oath sealed: faction pacified.",
        NOTE_SYNOD => "Holy synod convened: doctrine fervor lifted.",
        NOTE_ACADEMY => "Academy directive issued: research surge.",
        NOTE_CONGRESS => "Workers' congress concluded: solidarity renewed.",
        NOTE_PREPARE_TRANSITION => "Regime transition plot advancing inside the capital.",
        NOTE_CRISIS_TRIGGERED => "Transition crisis erupted — resolve unrest to lock the regime!",
        NOTE_SUPPRESSED => "Opposing faction suppressed by state force.",
        NOTE_TRANSITION_DONE => "Regime transition completed — new constitutional order!",
        NOTE_INSUFFICIENT_FUNDS => "Treasury too low for this state action.",
        NOTE_ON_COOLDOWN => "Government action is currently on cooldown.",
        _ => "",
    }
}

#[inline]
pub fn ensure_gov_mech_len(state: &mut SimState) {
    if state.gov_mech.len() < state.n_countries {
        state.gov_mech.resize(state.n_countries, GovMechState::default());
    }
}

/// Purely region-neutral government classification from `law[0]` (Governance), `law[8]` (Church & State),
/// pastoral/steppe geography, clergy clout, and landless camp membership.
pub fn classify_gov(state: &SimState, country_id: usize) -> (u8, &'static str, &'static str) {
    if crate::camps::is_camp_country(state, country_id) {
        return (FAM_LANDLESS, "landless", "camp");
    }
    if country_id >= state.n_countries {
        return (FAM_MONARCHY, "monarchy", "absolutist");
    }
    let gov = state.country_laws[SimState::law_idx(country_id, 0)];
    let church = if LAW_CATEGORY_COUNT > 8 {
        state.country_laws[SimState::law_idx(country_id, 8)]
    } else {
        1
    };
    let clergy_clout = state.ig_clout.get(SimState::ig_idx(country_id, 7)).copied().unwrap_or(0.0);

    // Explicitly encoded Governance laws take priority (zero hardcoded country IDs).
    match gov {
        5 => return (FAM_SEJM, "sejm", "noble_sejm"),
        7 => return (FAM_IDEOLOGICAL, "ideological", "technocracy"),
        8 => return (FAM_IDEOLOGICAL, "ideological", "commune"),
        6 => return (FAM_REPUBLIC, "republic", "serene_doge"),
        3 => return (FAM_REPUBLIC, "republic", "merchant_oligarchy"),
        4 => return (FAM_REPUBLIC, "republic", "parliamentary"),
        _ => {}
    }

    // Theocracy detection: State Religion + strong clergy clout (>= 0.24)
    if church == 0 && clergy_clout >= 0.24 {
        return (FAM_IDEOLOGICAL, "ideological", "theocracy");
    }

    // Region-neutral Khanate / Pastoral / Steppe polity detection across all continents:
    // majority steppe terrain OR arid/steppe pastoral low-tech polity (tech <= 1).
    let tech = state.country_tech_level.get(country_id).copied().unwrap_or(0);
    if tech <= 1 {
        let mut owned = 0u32;
        let mut steppe_or_arid = 0u32;
        let mut steppe_exact = 0u32;
        let ci = country_id as i32;
        for s in 0..state.n_states {
            if state.state_owner[s] == ci {
                owned += 1;
                if state.state_terrain[s] == 5 {
                    steppe_exact += 1;
                    steppe_or_arid += 1;
                } else if state.state_climate[s] == 1 && state.state_terrain[s] != 2 {
                    steppe_or_arid += 1;
                }
            }
        }
        if owned > 0 && (steppe_exact * 2 >= owned || (owned <= 6 && steppe_or_arid * 3 >= owned * 2 && state.country_literacy[country_id] < 0.22)) {
            return (FAM_KHANATE, "khanate", "khanate");
        }
    }

    match gov {
        0 => (FAM_MONARCHY, "monarchy", "absolutist"),
        1 => (FAM_MONARCHY, "monarchy", "estate_monarchy"),
        _ => (FAM_MONARCHY, "monarchy", "constitutional"),
    }
}

pub fn meter_labels(family: u8) -> (&'static str, &'static str) {
    match family {
        FAM_MONARCHY => ("Royal Favor", "Succession Risk"),
        FAM_REPUBLIC => ("Civic Mandate", "Corruption"),
        FAM_SEJM => ("Sejm Sway", "Veto Deadlock"),
        FAM_KHANATE => ("Clan Cohesion", "Pasture Strain"),
        FAM_IDEOLOGICAL => ("Doctrine Fervor", "Radical Momentum"),
        _ => ("Camp Renown", "Supply Strain"),
    }
}

fn adjust_state_unrest(state: &mut SimState, country_id: usize, delta: f32) {
    let ci = country_id as i32;
    for s in 0..state.n_states {
        if state.state_owner[s] == ci {
            state.state_unrest[s] = (state.state_unrest[s] + delta).clamp(0.0, 1.0);
        }
    }
}

fn adjust_state_literacy(state: &mut SimState, country_id: usize, delta: f32) {
    let ci = country_id as i32;
    for s in 0..state.n_states {
        if state.state_owner[s] == ci {
            state.state_avg_lit[s] = (state.state_avg_lit[s] + delta).clamp(0.02, 0.99);
        }
    }
}

fn spend_treasury(state: &mut SimState, country_id: usize, cost: f32) -> bool {
    if state.country_treasury[country_id] < cost {
        return false;
    }
    state.country_treasury[country_id] -= cost;
    true
}

fn action_scale_cost(state: &SimState, country_id: usize, base: f32) -> f32 {
    let gdp = state.country_gdp.get(country_id).copied().unwrap_or(100.0).max(100.0);
    (base + gdp * 0.025).clamp(base, base * 4.0)
}

fn complete_regime_transition(state: &mut SimState, country_id: usize, target_gov: u8) {
    let tg = target_gov.min(8);
    let old_gov = state.country_laws[SimState::law_idx(country_id, 0)];
    state.country_laws[SimState::law_idx(country_id, 0)] = tg;
    let vote = state.country_laws[SimState::law_idx(country_id, 1)];
    state.varn.set_regime(country_id, politics::regime_from_laws(tg, vote));

    // Align legitimacy & IG approval shock
    {
        let gm = &mut state.gov_mech[country_id];
        gm.transition_progress = 0.0;
        gm.transition_target_gov = -1;
        gm.crisis_active = false;
        gm.pressure = (gm.pressure * 0.55).clamp(5.0, 100.0);
        gm.meter = 58.0;
        gm.active_decree = -1;
        gm.decree_weeks_left = 0;
        gm.favored_ig_mask = 0;
        gm.last_note_code = NOTE_TRANSITION_DONE;
        if tg == 8 || tg == 7 {
            gm.nickname_code = NICK_THE_REFORMER;
        } else if tg == 4 || tg == 2 {
            gm.nickname_code = NICK_THE_LIBERATOR;
        }
    }

    let (_, _, new_sub) = classify_gov(state, country_id);

    state.country_legitimacy[country_id] = (state.country_legitimacy[country_id] - 0.12).clamp(0.25, 1.0);
    adjust_state_unrest(state, country_id, 0.06);
    politics::invalidate_scratch();

    let cap = state.country_capital_state.get(country_id).copied().unwrap_or(0) as i16;
    state.push_world_news(
        NEWS_REGIME_TRANSITION,
        country_id as i16,
        -1,
        cap,
        1.0,
        format!("Regime Shift in Realm #{}", country_id + 1),
        format!("Governance changed from law {} to {} ({}).", old_gov, tg, new_sub),
    );
}

/// Dispatches opcode `OP_GOV_ACTION = 66`.
pub fn apply_gov_action(
    state: &mut SimState,
    country_id: usize,
    action_kind: i32,
    param_i32: i32,
    _param_f32: f32,
) -> bool {
    if country_id >= state.n_countries {
        return false;
    }
    ensure_gov_mech_len(state);

    let (family, _, _) = classify_gov(state, country_id);
    if state.gov_mech[country_id].action_cooldown > 0 && action_kind != ACT_TRIGGER_TRANSITION_CRISIS {
        state.gov_mech[country_id].last_note_code = NOTE_ON_COOLDOWN;
        return false;
    }

    let ok = match action_kind {
        // ---- Monarchy / Royal Court (0..=3) ----
        ACT_GRANT_ESTATE_FAVOR => {
            if family != FAM_MONARCHY { return false; }
            let ig = (param_i32.max(0) as usize) % IG_COUNT;
            let cost = action_scale_cost(state, country_id, 650.0);
            if !spend_treasury(state, country_id, cost) {
                state.gov_mech[country_id].last_note_code = NOTE_INSUFFICIENT_FUNDS;
                return false;
            }
            let idx = SimState::ig_idx(country_id, ig);
            state.ig_approval[idx] = (state.ig_approval[idx] + 0.16).clamp(-1.0, 1.0);
            state.country_legitimacy[country_id] = (state.country_legitimacy[country_id] + 0.04).clamp(0.0, 1.0);
            let gm = &mut state.gov_mech[country_id];
            gm.meter = (gm.meter + 12.0).clamp(0.0, 100.0);
            gm.pressure = (gm.pressure - 6.0).clamp(0.0, 100.0);
            gm.favored_ig_mask |= 1u8 << ig;
            gm.action_cooldown = 4;
            gm.last_note_code = NOTE_ESTATE_FAVOR;
            true
        }
        ACT_ROYAL_PROGRESS => {
            if family != FAM_MONARCHY { return false; }
            let cost = action_scale_cost(state, country_id, 800.0);
            if !spend_treasury(state, country_id, cost) {
                state.gov_mech[country_id].last_note_code = NOTE_INSUFFICIENT_FUNDS;
                return false;
            }
            adjust_state_unrest(state, country_id, -0.05);
            state.country_prestige[country_id] += 4.0;
            let gm = &mut state.gov_mech[country_id];
            gm.meter = (gm.meter + 10.0).clamp(0.0, 100.0);
            gm.pressure = (gm.pressure - 8.0).clamp(0.0, 100.0);
            gm.active_decree = 1;
            gm.decree_weeks_left = 12;
            gm.action_cooldown = 6;
            gm.last_note_code = NOTE_ROYAL_PROGRESS;
            true
        }
        ACT_DESIGNATE_HEIR => {
            if family != FAM_MONARCHY { return false; }
            let slot = (param_i32.clamp(0, 2)) as u8;
            let gm = &mut state.gov_mech[country_id];
            gm.selected_slot = slot;
            gm.pressure = (gm.pressure - 18.0).clamp(0.0, 100.0);
            gm.meter = (gm.meter + 6.0).clamp(0.0, 100.0);
            gm.action_cooldown = 8;
            gm.last_note_code = NOTE_HEIR_NAMED;
            // Slight disapproval from unfavored court wing
            let rival_ig = match slot { 0 => 1, 1 => 0, _ => 7 };
            let ridx = SimState::ig_idx(country_id, rival_ig);
            state.ig_approval[ridx] = (state.ig_approval[ridx] - 0.06).clamp(-1.0, 1.0);
            true
        }
        ACT_CALL_CROWN_COUNCIL => {
            if family != FAM_MONARCHY { return false; }
            let cost = action_scale_cost(state, country_id, 500.0);
            if !spend_treasury(state, country_id, cost) {
                state.gov_mech[country_id].last_note_code = NOTE_INSUFFICIENT_FUNDS;
                return false;
            }
            state.country_authority[country_id] += 18.0;
            state.country_legitimacy[country_id] = (state.country_legitimacy[country_id] + 0.07).clamp(0.0, 1.0);
            let gm = &mut state.gov_mech[country_id];
            gm.meter = (gm.meter + 14.0).clamp(0.0, 100.0);
            gm.cycle_weeks_left = 52;
            gm.action_cooldown = 8;
            gm.last_note_code = NOTE_CROWN_COUNCIL;
            true
        }

        // ---- Republic / Oligarchy / Doge (10..=13) ----
        ACT_CALL_CIVIC_ELECTION => {
            if family != FAM_REPUBLIC { return false; }
            let cost = action_scale_cost(state, country_id, 550.0);
            if !spend_treasury(state, country_id, cost) {
                state.gov_mech[country_id].last_note_code = NOTE_INSUFFICIENT_FUNDS;
                return false;
            }
            state.country_legitimacy[country_id] = (state.country_legitimacy[country_id] + 0.09).clamp(0.0, 1.0);
            adjust_state_unrest(state, country_id, -0.04);
            let gm = &mut state.gov_mech[country_id];
            gm.meter = (gm.meter + 16.0).clamp(0.0, 100.0);
            gm.pressure = (gm.pressure - 10.0).clamp(0.0, 100.0);
            gm.cycle_weeks_left = 104;
            gm.selected_slot = (param_i32.clamp(0, 3)) as u8;
            gm.action_cooldown = 8;
            gm.last_note_code = NOTE_CIVIC_ELECTION;
            true
        }
        ACT_PASS_SENATE_DECREE => {
            if family != FAM_REPUBLIC { return false; }
            let dec = param_i32.clamp(0, 3) as i8;
            if state.gov_mech[country_id].meter < 15.0 {
                return false;
            }
            match dec {
                0 => { state.country_investment_pool[country_id] += 900.0; }
                1 => { adjust_state_literacy(state, country_id, 0.01); }
                2 => { state.country_tech_pts[country_id] += 45.0; }
                _ => { state.country_mil_quality[country_id] = (state.country_mil_quality[country_id] + 0.04).clamp(0.4, 2.0); }
            }
            let gm = &mut state.gov_mech[country_id];
            gm.active_decree = dec;
            gm.decree_weeks_left = 20;
            gm.meter = (gm.meter - 10.0).clamp(0.0, 100.0);
            gm.pressure = (gm.pressure + 6.0).clamp(0.0, 100.0);
            gm.action_cooldown = 4;
            gm.last_note_code = NOTE_SENATE_DECREE;
            true
        }
        ACT_COMMISSION_PATRONAGE => {
            if family != FAM_REPUBLIC { return false; }
            let cost = action_scale_cost(state, country_id, 750.0);
            if !spend_treasury(state, country_id, cost) {
                state.gov_mech[country_id].last_note_code = NOTE_INSUFFICIENT_FUNDS;
                return false;
            }
            state.country_prestige[country_id] += 6.0;
            let idx = SimState::ig_idx(country_id, 3);
            state.ig_approval[idx] = (state.ig_approval[idx] + 0.12).clamp(-1.0, 1.0);
            let gm = &mut state.gov_mech[country_id];
            gm.meter = (gm.meter + 8.0).clamp(0.0, 100.0);
            gm.pressure = (gm.pressure + 4.0).clamp(0.0, 100.0);
            gm.action_cooldown = 6;
            gm.last_note_code = NOTE_PATRONAGE;
            true
        }
        ACT_COUNCIL_AUDIT => {
            if family != FAM_REPUBLIC { return false; }
            state.country_legitimacy[country_id] = (state.country_legitimacy[country_id] + 0.04).clamp(0.0, 1.0);
            state.country_treasury[country_id] += 350.0;
            let gm = &mut state.gov_mech[country_id];
            gm.pressure = (gm.pressure - 22.0).clamp(0.0, 100.0);
            gm.meter = (gm.meter - 4.0).clamp(0.0, 100.0);
            gm.action_cooldown = 6;
            gm.last_note_code = NOTE_AUDIT;
            true
        }

        // ---- Noble Sejm (20..=22) ----
        ACT_BRIBE_MAGNATE => {
            if family != FAM_SEJM { return false; }
            let ig = (param_i32.max(0) as usize) % IG_COUNT;
            let cost = action_scale_cost(state, country_id, 700.0);
            if !spend_treasury(state, country_id, cost) {
                state.gov_mech[country_id].last_note_code = NOTE_INSUFFICIENT_FUNDS;
                return false;
            }
            let idx = SimState::ig_idx(country_id, ig);
            state.ig_approval[idx] = (state.ig_approval[idx] + 0.18).clamp(-1.0, 1.0);
            let gm = &mut state.gov_mech[country_id];
            gm.meter = (gm.meter + 14.0).clamp(0.0, 100.0);
            gm.pressure = (gm.pressure - 14.0).clamp(0.0, 100.0);
            gm.favored_ig_mask |= 1u8 << ig;
            gm.action_cooldown = 3;
            gm.last_note_code = NOTE_BRIBE_MAGNATE;
            true
        }
        ACT_THREATEN_CONFEDERATION => {
            if family != FAM_SEJM { return false; }
            adjust_state_unrest(state, country_id, 0.04);
            state.country_legitimacy[country_id] = (state.country_legitimacy[country_id] - 0.05).clamp(0.0, 1.0);
            if state.country_enactments[country_id].active {
                state.country_enactments[country_id].progress =
                    (state.country_enactments[country_id].progress + 0.25).min(1.0);
            }
            let gm = &mut state.gov_mech[country_id];
            gm.pressure = (gm.pressure + 16.0).clamp(0.0, 100.0);
            gm.meter = (gm.meter + 10.0).clamp(0.0, 100.0);
            gm.action_cooldown = 6;
            gm.last_note_code = NOTE_CONFEDERATION;
            true
        }
        ACT_GRANT_STAROSTWO => {
            if family != FAM_SEJM { return false; }
            let idx = SimState::ig_idx(country_id, 0);
            state.ig_approval[idx] = (state.ig_approval[idx] + 0.15).clamp(-1.0, 1.0);
            state.country_tax_rate[country_id] = (state.country_tax_rate[country_id] - 0.01).clamp(0.05, 0.55);
            let gm = &mut state.gov_mech[country_id];
            gm.pressure = (gm.pressure - 18.0).clamp(0.0, 100.0);
            gm.meter = (gm.meter + 8.0).clamp(0.0, 100.0);
            gm.action_cooldown = 6;
            gm.last_note_code = NOTE_STAROSTWO;
            true
        }

        // ---- Steppe Khanate / Tribal (30..=32) ----
        ACT_CALL_KURULTAI => {
            if family != FAM_KHANATE { return false; }
            let cost = action_scale_cost(state, country_id, 450.0);
            if !spend_treasury(state, country_id, cost) {
                state.gov_mech[country_id].last_note_code = NOTE_INSUFFICIENT_FUNDS;
                return false;
            }
            state.country_mil_manpower[country_id] = (state.country_mil_manpower[country_id] + 0.06).clamp(0.4, 2.0);
            state.country_legitimacy[country_id] = (state.country_legitimacy[country_id] + 0.08).clamp(0.0, 1.0);
            let gm = &mut state.gov_mech[country_id];
            gm.meter = (gm.meter + 18.0).clamp(0.0, 100.0);
            gm.pressure = (gm.pressure - 10.0).clamp(0.0, 100.0);
            gm.cycle_weeks_left = 52;
            gm.action_cooldown = 6;
            gm.last_note_code = NOTE_KURULTAI;
            true
        }
        ACT_SHIFT_PASTURE_DECREE => {
            if family != FAM_KHANATE { return false; }
            let dec = param_i32.clamp(0, 3) as i8;
            match dec {
                0 => { adjust_state_unrest(state, country_id, -0.04); }
                1 => { state.country_mil_supply[country_id] = (state.country_mil_supply[country_id] + 0.06).clamp(0.4, 2.0); }
                2 => { state.country_treasury[country_id] += 400.0; }
                _ => { state.country_mil_quality[country_id] = (state.country_mil_quality[country_id] + 0.05).clamp(0.4, 2.0); }
            }
            let gm = &mut state.gov_mech[country_id];
            gm.active_decree = dec;
            gm.decree_weeks_left = 16;
            gm.pressure = (gm.pressure - 12.0).clamp(0.0, 100.0);
            gm.action_cooldown = 4;
            gm.last_note_code = NOTE_PASTURE_DECREE;
            true
        }
        ACT_BLOOD_OATH_PACIFY => {
            if family != FAM_KHANATE { return false; }
            let ig = (param_i32.max(0) as usize) % IG_COUNT;
            let idx = SimState::ig_idx(country_id, ig);
            state.ig_approval[idx] = (state.ig_approval[idx] + 0.14).clamp(-1.0, 1.0);
            adjust_state_unrest(state, country_id, -0.03);
            let gm = &mut state.gov_mech[country_id];
            gm.meter = (gm.meter + 10.0).clamp(0.0, 100.0);
            gm.pressure = (gm.pressure - 8.0).clamp(0.0, 100.0);
            gm.favored_ig_mask |= 1u8 << ig;
            gm.action_cooldown = 5;
            gm.last_note_code = NOTE_BLOOD_OATH;
            true
        }

        // ---- Theocracy / Technocracy / Commune (40..=42) ----
        ACT_CONVENE_SYNOD => {
            if family != FAM_IDEOLOGICAL { return false; }
            let dec = param_i32.clamp(0, 3) as i8;
            let cidx = SimState::ig_idx(country_id, 7);
            state.ig_approval[cidx] = (state.ig_approval[cidx] + 0.12).clamp(-1.0, 1.0);
            state.country_legitimacy[country_id] = (state.country_legitimacy[country_id] + 0.06).clamp(0.0, 1.0);
            let gm = &mut state.gov_mech[country_id];
            gm.active_decree = dec;
            gm.decree_weeks_left = 18;
            gm.meter = (gm.meter + 14.0).clamp(0.0, 100.0);
            gm.pressure = (gm.pressure - 8.0).clamp(0.0, 100.0);
            gm.cycle_weeks_left = 52;
            gm.action_cooldown = 6;
            gm.last_note_code = NOTE_SYNOD;
            true
        }
        ACT_ACADEMY_DIRECTIVE => {
            if family != FAM_IDEOLOGICAL { return false; }
            let dec = param_i32.clamp(0, 3) as i8;
            state.country_tech_pts[country_id] += 95.0;
            adjust_state_literacy(state, country_id, 0.012);
            let gm = &mut state.gov_mech[country_id];
            gm.active_decree = dec;
            gm.decree_weeks_left = 16;
            gm.meter = (gm.meter + 10.0).clamp(0.0, 100.0);
            gm.pressure = (gm.pressure + 5.0).clamp(0.0, 100.0);
            gm.action_cooldown = 5;
            gm.last_note_code = NOTE_ACADEMY;
            true
        }
        ACT_WORKERS_CONGRESS => {
            if family != FAM_IDEOLOGICAL { return false; }
            let dec = param_i32.clamp(0, 3) as i8;
            let tidx = SimState::ig_idx(country_id, 2);
            state.ig_approval[tidx] = (state.ig_approval[tidx] + 0.14).clamp(-1.0, 1.0);
            adjust_state_unrest(state, country_id, -0.05);
            let gm = &mut state.gov_mech[country_id];
            gm.active_decree = dec;
            gm.decree_weeks_left = 16;
            gm.meter = (gm.meter + 12.0).clamp(0.0, 100.0);
            gm.pressure = (gm.pressure - 10.0).clamp(0.0, 100.0);
            gm.cycle_weeks_left = 52;
            gm.action_cooldown = 5;
            gm.last_note_code = NOTE_CONGRESS;
            true
        }

        // ---- Regime Transition (50..=52) ----
        ACT_PREPARE_COUP_OR_REFORM => {
            let tg = param_i32.clamp(0, 8) as i8;
            adjust_state_unrest(state, country_id, 0.02);
            let gm = &mut state.gov_mech[country_id];
            gm.transition_target_gov = tg;
            gm.transition_progress = (gm.transition_progress + 28.0).clamp(0.0, 100.0);
            gm.pressure = (gm.pressure + 10.0).clamp(0.0, 100.0);
            gm.action_cooldown = 4;
            gm.last_note_code = NOTE_PREPARE_TRANSITION;
            if gm.transition_progress >= 100.0 {
                complete_regime_transition(state, country_id, tg as u8);
            }
            true
        }
        ACT_TRIGGER_TRANSITION_CRISIS => {
            let tg = param_i32.clamp(0, 8) as u8;
            if state.gov_mech[country_id].transition_progress < 25.0 {
                state.gov_mech[country_id].transition_target_gov = tg as i8;
                state.gov_mech[country_id].transition_progress = 60.0;
                state.gov_mech[country_id].crisis_active = true;
                state.gov_mech[country_id].last_note_code = NOTE_CRISIS_TRIGGERED;
                adjust_state_unrest(state, country_id, 0.07);
                let cap = state.country_capital_state.get(country_id).copied().unwrap_or(0) as i16;
                state.push_world_news(
                    NEWS_CRISIS_EVENT,
                    country_id as i16,
                    -1,
                    cap,
                    0.8,
                    format!("Constitutional Crisis in Realm #{}", country_id + 1),
                    format!("Rival factions mobilize over governance law {}.", tg),
                );
                true
            } else {
                complete_regime_transition(state, country_id, tg);
                true
            }
        }
        ACT_SUPPRESS_FACTION => {
            let cost = action_scale_cost(state, country_id, 350.0);
            let _ = spend_treasury(state, country_id, cost.min(state.country_treasury[country_id]));
            adjust_state_unrest(state, country_id, -0.04);
            state.country_legitimacy[country_id] = (state.country_legitimacy[country_id] - 0.03).clamp(0.0, 1.0);
            let gm = &mut state.gov_mech[country_id];
            gm.transition_progress = (gm.transition_progress - 26.0).clamp(0.0, 100.0);
            gm.pressure = (gm.pressure - 12.0).clamp(0.0, 100.0);
            if gm.transition_progress < 20.0 {
                gm.crisis_active = false;
                gm.transition_target_gov = -1;
            }
            gm.action_cooldown = 4;
            gm.last_note_code = NOTE_SUPPRESSED;
            true
        }
        _ => false,
    };

    if ok {
        refresh_country_nickname(state, country_id);
        state.export_version = state.export_version.wrapping_add(1);
    }
    ok
}

/// Evaluates & assigns a dynamic ruler/realm nickname symmetrically from actual behavior & metrics.
pub fn refresh_country_nickname(state: &mut SimState, country_id: usize) -> u8 {
    if country_id >= state.n_countries {
        return NICK_NONE;
    }
    ensure_gov_mech_len(state);
    let (fam, _, _) = classify_gov(state, country_id);
    let at_war = state.wars.iter().any(|w| {
        w.active && (w.attacker_id as usize == country_id || w.defender_id as usize == country_id)
    });

    let code = if let Some(camp) = state.camps.iter().find(|c| c.country_id as usize == country_id) {
        if camp.archetype == 2 {
            NICK_THE_EXILE
        } else if camp.archetype == 4 {
            NICK_THE_PATHFINDER
        } else if camp.total_raids >= 3 {
            NICK_THE_STEPPE_WOLF
        } else if camp.archetype == 1 {
            NICK_THE_MERCHANT_PRINCE
        } else if camp.renown >= 65.0 {
            NICK_THE_WARLORD
        } else {
            NICK_NONE
        }
    } else if state.country_prestige[country_id] >= 90.0 && state.country_gdp[country_id] >= 2500.0 {
        NICK_THE_GREAT
    } else if state.gov_mech[country_id].transition_target_gov >= 0 && state.gov_mech[country_id].crisis_active {
        NICK_THE_IRON_HAND
    } else if state.country_literacy[country_id] >= 0.65 && state.country_tech_level[country_id] >= 3 {
        NICK_THE_ENLIGHTENED
    } else if fam == FAM_KHANATE && at_war {
        NICK_THE_STEPPE_WOLF
    } else if fam == FAM_REPUBLIC && state.country_gdp[country_id] >= 800.0 {
        NICK_THE_MERCHANT_PRINCE
    } else if state.country_legitimacy[country_id] >= 0.85 && !at_war {
        NICK_THE_LAWGIVER
    } else if state.country_legitimacy[country_id] < 0.35 {
        NICK_THE_TYRANT
    } else if state.country_tech_level[country_id] >= 2 && state.country_laws[SimState::law_idx(country_id, 0)] >= 7 {
        NICK_THE_REFORMER
    } else {
        state.gov_mech[country_id].nickname_code
    };

    state.gov_mech[country_id].nickname_code = code;
    code
}

/// Zero-alloc weekly tick for all countries' bespoke government meters, decrees, cycles, and transitions.
pub fn tick_gov_mech_week(state: &mut SimState) {
    ensure_gov_mech_len(state);
    let nc = state.n_countries;
    let update_nicks = (state.total_weeks % 26) == 0;

    for c in 0..nc {
        let gm = &mut state.gov_mech[c];
        if gm.action_cooldown > 0 {
            gm.action_cooldown -= 1;
        }
        if gm.decree_weeks_left > 0 {
            gm.decree_weeks_left -= 1;
            if gm.decree_weeks_left == 0 {
                gm.active_decree = -1;
            }
        }
        if gm.cycle_weeks_left > 0 {
            gm.cycle_weeks_left -= 1;
            if gm.cycle_weeks_left == 0 {
                gm.cycle_weeks_left = 52;
                gm.favored_ig_mask = 0;
                // Gentle cycle decay keeps mechanics alive without spam
                gm.meter = (gm.meter - 4.0).clamp(10.0, 100.0);
            }
        }
        // Legitimacy gently anchors primary meter; debt/deficit adds pressure
        let leg_pct = state.country_legitimacy[c].clamp(0.0, 1.0) * 100.0;
        gm.meter = (gm.meter + (leg_pct - gm.meter) * 0.015).clamp(0.0, 100.0);
        if state.country_income[c] + 0.01 < state.country_expense[c] {
            gm.pressure = (gm.pressure + 0.25).clamp(0.0, 100.0);
        } else {
            gm.pressure = (gm.pressure - 0.12).clamp(0.0, 100.0);
        }

        // Advance active transition crises organically
        if gm.crisis_active && gm.transition_target_gov >= 0 {
            gm.transition_progress = (gm.transition_progress + 2.5).clamp(0.0, 100.0);
            if gm.transition_progress >= 100.0 {
                let tg = gm.transition_target_gov as u8;
                complete_regime_transition(state, c, tg);
                continue;
            }
        }

        if update_nicks && ((c as u32 + state.total_weeks) % 26 == 0) {
            refresh_country_nickname(state, c);
        }
    }
    let _ = NOTE_NONE;
}

fn push_json_str(out: &mut String, s: &str) {
    out.push('"');
    for ch in s.chars() {
        match ch {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c => out.push(c),
        }
    }
    out.push('"');
}

/// Serializes `GovMechanicsView` matching `src/types/worldLife.ts` verbatim.
pub fn write_gov_mechanics_json(state: &SimState, country_id: usize) -> String {
    let cid = country_id.min(state.n_countries.saturating_sub(1));
    let (fam, family_id, sub_kind) = classify_gov(state, cid);
    let (meter_label, pressure_label) = meter_labels(fam);
    let gm = state.gov_mech.get(cid).copied().unwrap_or_default();
    let nick_txt = nickname_text(gm.nickname_code);
    let note = note_text(gm.last_note_code);

    let mut out = String::with_capacity(512);
    let _ = write!(
        out,
        "{{\"countryId\":{},\"familyId\":\"{}\",\"subKind\":\"{}\",\"meterValue\":{:.1},\"meterLabel\":",
        cid, family_id, sub_kind, gm.meter
    );
    push_json_str(&mut out, meter_label);
    let _ = write!(out, ",\"pressureValue\":{:.1},\"pressureLabel\":", gm.pressure);
    push_json_str(&mut out, pressure_label);
    let _ = write!(
        out,
        ",\"activeDecree\":{},\"decreeWeeksLeft\":{},\"cycleWeeksLeft\":{},\"selectedSlot\":{},\"transitionProgress\":{:.1},\"transitionTargetGov\":{},\"crisisActive\":{},\"nicknameCode\":{},\"nicknameText\":",
        gm.active_decree,
        gm.decree_weeks_left,
        gm.cycle_weeks_left,
        gm.selected_slot,
        gm.transition_progress,
        gm.transition_target_gov,
        if gm.crisis_active { "true" } else { "false" },
        gm.nickname_code
    );
    push_json_str(&mut out, nick_txt);
    let _ = write!(
        out,
        ",\"favoredIgMask\":{},\"actionCooldown\":{},\"lastNote\":",
        gm.favored_ig_mask, gm.action_cooldown
    );
    push_json_str(&mut out, note);
    out.push('}');
    out
}
