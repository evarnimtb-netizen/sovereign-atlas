//! Landless Camp Polities (Nomadic Hordes, Merchant Caravans, Exiled Courts,
//! Mercenary Free Companies, and Polar/Interior Explorer Expeditions).
//! Reuses `daughters::grow_country_arrays` so every spawned camp safely occupies a
//! full country slot inside `MAX_DYNAMIC_COUNTRIES = 512` with zero out-of-bounds panics.

use std::fmt::Write;

use crate::daughters::{grow_country_arrays, MAX_DYNAMIC_COUNTRIES};
use crate::economy;
use crate::gov_mech;
use crate::leaders;
use crate::logistics;
use crate::politics;
use crate::state::{
    CampState, SimState, NEWS_CAMP_EXILED, NEWS_CAMP_FOUNDED, NEWS_CAMP_SETTLED,
    NEWS_EXPEDITION_MILESTONE,
};
use crate::warfare;

pub const ARCH_NOMAD_HORDE: u8 = 0;
pub const ARCH_MERCHANT_CARAVAN: u8 = 1;
pub const ARCH_EXILED_COURT: u8 = 2;
pub const ARCH_MERCENARY_CO: u8 = 3;
pub const ARCH_EXPLORER_EXPEDITION: u8 = 4;

pub const MAX_CAMP_MODULE_LVL: u8 = 5;

// Opcode 70 action codes matching `CampActionCode` in `src/types/worldLife.ts`
pub const CAMP_ACT_ACCEPT_CONTRACT: i32 = 0;
pub const CAMP_ACT_CLAIM_OR_COMPLETE: i32 = 1;
pub const CAMP_ACT_TRADE_STOP: i32 = 2;
pub const CAMP_ACT_RAID_FRONTIER: i32 = 3;
pub const CAMP_ACT_EXPEDITION_SURVEY: i32 = 4;
pub const CAMP_ACT_CLAIM_THRONE_RESTORE: i32 = 5;
pub const CAMP_ACT_ABANDON_CONTRACT: i32 = 6;
pub const CAMP_ACT_FORAGE_PROVISIONS: i32 = 7;

#[inline]
pub fn is_camp_country(state: &SimState, country_id: usize) -> bool {
    state.camps.iter().any(|c| c.country_id as usize == country_id)
}

#[inline]
pub fn camp_index(state: &SimState, country_id: usize) -> Option<usize> {
    state.camps.iter().position(|c| c.country_id as usize == country_id)
}

fn archetype_color(archetype: u8, idx: usize) -> [u8; 3] {
    let shift = ((idx % 5) as i16 - 2) * 12;
    let clamp = |v: i16| v.clamp(24, 240) as u8;
    let base = match archetype {
        ARCH_NOMAD_HORDE => [194i16, 118, 52],
        ARCH_MERCHANT_CARAVAN => [212, 168, 56],
        ARCH_EXILED_COURT => [164, 72, 132],
        ARCH_MERCENARY_CO => [168, 62, 62],
        _ => [58, 152, 184],
    };
    [clamp(base[0] + shift), clamp(base[1] - shift / 2), clamp(base[2] + shift / 2)]
}

fn archetype_name(archetype: u8, cid: usize, exiled_from: i16) -> String {
    match archetype {
        ARCH_NOMAD_HORDE => format!("Free Horde #{}", cid + 1),
        ARCH_MERCHANT_CARAVAN => format!("Grand Caravan #{}", cid + 1),
        ARCH_EXILED_COURT => {
            if exiled_from >= 0 {
                format!("Exiled Court of #{}", exiled_from + 1)
            } else {
                format!("Exiled Court #{}", cid + 1)
            }
        }
        ARCH_MERCENARY_CO => format!("Free Company #{}", cid + 1),
        _ => format!("Expedition #{}", cid + 1),
    }
}

/// Opcode `OP_CAMP_FOUND = 67`.
/// `mode == 0`: spawns a fresh dynamic country slot as a landless camp.
/// `mode == 1`: converts an existing country (`parent_or_country_id`) into an Exiled Court camp.
pub fn found_camp(
    state: &mut SimState,
    parent_or_country_id: usize,
    archetype: u8,
    host_state_id: usize,
    mode: i32,
) -> Option<u16> {
    if state.n_states == 0 {
        return None;
    }
    let arch = archetype.min(4);
    let host = host_state_id.min(state.n_states - 1);

    if mode == 1 {
        let cid = parent_or_country_id;
        if cid >= state.n_countries {
            return None;
        }
        return convert_country_to_exile(state, cid, host, cid as i16);
    }

    if state.n_countries >= MAX_DYNAMIC_COUNTRIES {
        return None;
    }
    let new_cid = state.n_countries;
    grow_country_arrays(state, new_cid + 1);
    gov_mech::ensure_gov_mech_len(state);

    let origin_c = if parent_or_country_id < new_cid {
        parent_or_country_id as i16
    } else {
        -1
    };

    state.country_capital_state[new_cid] = host as u16;
    state.country_treasury[new_cid] = 2_400.0;
    state.country_investment_pool[new_cid] = 200.0;
    state.country_prestige[new_cid] = 18.0;
    state.country_legitimacy[new_cid] = 0.72;
    state.country_military_power[new_cid] = match arch {
        ARCH_NOMAD_HORDE => 26.0,
        ARCH_MERCENARY_CO => 32.0,
        _ => 16.0,
    };

    let color = archetype_color(arch, state.camps.len());
    let name = archetype_name(arch, new_cid, if arch == ARCH_EXILED_COURT { origin_c } else { -1 });

    state.camps.push(CampState {
        country_id: new_cid as u16,
        archetype: arch,
        host_state_id: host as u16,
        origin_country_id: origin_c,
        origin_state_id: host as i16,
        exiled_from_country_id: if arch == ARCH_EXILED_COURT { origin_c } else { -1 },
        modules: [1, 1, 0, 0, if arch == ARCH_MERCHANT_CARAVAN { 1 } else { 0 }, if arch == ARCH_MERCENARY_CO || arch == ARCH_NOMAD_HORDE { 1 } else { 0 }],
        provisions: 82.0,
        renown: 20.0,
        morale: 80.0,
        contract_employer: -1,
        contract_target_state: -1,
        contract_reward: 0.0,
        contract_weeks_left: 0,
        expedition_progress: 0.0,
        total_moves: 0,
        total_raids: 0,
        total_contracts_won: 0,
        color_rgb: color,
        name: name.clone(),
    });

    gov_mech::refresh_country_nickname(state, new_cid);
    leaders::ensure_country_leadership(state);
    state.push_world_news(
        NEWS_CAMP_FOUNDED,
        new_cid as i16,
        origin_c,
        host as i16,
        1.0,
        format!("{} Sets Out", name),
        "A mobile landless camp raises its standard across the frontier.".to_string(),
    );
    state.export_version = state.export_version.wrapping_add(1);
    Some(new_cid as u16)
}

/// Converts an existing country (e.g. a player/realm that just lost its last state) into an Exiled Court camp
/// so the game continues seamlessly instead of a dead game over!
pub fn convert_country_to_exile(
    state: &mut SimState,
    country_id: usize,
    host_state_id: usize,
    exiled_from_country_id: i16,
) -> Option<u16> {
    if country_id >= state.n_countries || state.n_states == 0 {
        return None;
    }
    if let Some(idx) = camp_index(state, country_id) {
        state.camps[idx].archetype = ARCH_EXILED_COURT;
        state.camps[idx].host_state_id = host_state_id.min(state.n_states - 1) as u16;
        return Some(country_id as u16);
    }

    let host = host_state_id.min(state.n_states - 1);
    let color = archetype_color(ARCH_EXILED_COURT, state.camps.len());
    let name = archetype_name(ARCH_EXILED_COURT, country_id, exiled_from_country_id);

    state.country_capital_state[country_id] = host as u16;
    state.country_treasury[country_id] = state.country_treasury[country_id].max(1_500.0);
    state.country_legitimacy[country_id] = 0.58;
    state.country_military_power[country_id] = state.country_military_power[country_id].max(18.0);

    state.camps.push(CampState {
        country_id: country_id as u16,
        archetype: ARCH_EXILED_COURT,
        host_state_id: host as u16,
        origin_country_id: exiled_from_country_id,
        origin_state_id: host as i16,
        exiled_from_country_id,
        modules: [1, 1, 0, 1, 0, 1],
        provisions: 65.0,
        renown: 30.0,
        morale: 62.0,
        contract_employer: -1,
        contract_target_state: -1,
        contract_reward: 0.0,
        contract_weeks_left: 0,
        expedition_progress: 0.0,
        total_moves: 0,
        total_raids: 0,
        total_contracts_won: 0,
        color_rgb: color,
        name: name.clone(),
    });

    gov_mech::ensure_gov_mech_len(state);
    state.gov_mech[country_id].nickname_code = gov_mech::NICK_THE_EXILE;
    state.push_world_news(
        NEWS_CAMP_EXILED,
        country_id as i16,
        exiled_from_country_id,
        host as i16,
        1.0,
        format!("{} Enters Exile", name),
        "Having lost their last province, the court rides on as a wandering camp.".to_string(),
    );
    state.export_version = state.export_version.wrapping_add(1);
    Some(country_id as u16)
}

/// Opcode `OP_CAMP_MOVE = 68`.
/// `travel_mode`: `0=march`, `1=graze/trade`, `2=raid`.
pub fn move_camp(
    state: &mut SimState,
    country_id: usize,
    target_state_id: usize,
    travel_mode: i32,
) -> bool {
    if target_state_id >= state.n_states {
        return false;
    }
    let Some(idx) = camp_index(state, country_id) else {
        return false;
    };
    let camp = &mut state.camps[idx];
    let forage_lvl = camp.modules[1] as f32;
    let prov_cost = match travel_mode {
        2 => (12.0 - forage_lvl).max(5.0),
        1 => (4.0 - forage_lvl * 0.5).max(1.0),
        _ => (8.0 - forage_lvl * 0.8).max(3.0),
    };
    camp.host_state_id = target_state_id as u16;
    camp.provisions = (camp.provisions - prov_cost).clamp(0.0, 100.0);
    camp.total_moves = camp.total_moves.saturating_add(1);
    state.country_capital_state[country_id] = target_state_id as u16;

    if travel_mode == 1 {
        let trade_gain = 180.0 + camp.modules[4] as f32 * 90.0;
        state.country_treasury[country_id] += trade_gain;
        camp.provisions = (camp.provisions + 14.0).clamp(0.0, 100.0);
    } else if travel_mode == 2 {
        let loot = 380.0 + camp.modules[5] as f32 * 130.0;
        state.country_treasury[country_id] += loot;
        camp.renown = (camp.renown + 6.0).clamp(0.0, 100.0);
        camp.total_raids = camp.total_raids.saturating_add(1);
        state.state_devastation[target_state_id] =
            (state.state_devastation[target_state_id] + 0.06).min(1.0);
        let host_owner = state.state_owner[target_state_id];
        if host_owner >= 0 && (host_owner as usize) < state.n_countries && host_owner as usize != country_id {
            warfare::modify_relation(state, country_id, host_owner as usize, -12.0);
        }
    }

    state.export_version = state.export_version.wrapping_add(1);
    true
}

/// Opcode `OP_CAMP_UPGRADE = 69`.
/// Modules: `0=Command Pavilion, 1=Forage & Stables, 2=Mobile Forge, 3=Scribe Archive, 4=Merchant Bazaars, 5=War Banner`.
pub fn upgrade_camp_module(state: &mut SimState, country_id: usize, module_id: usize) -> bool {
    if module_id >= 6 {
        return false;
    }
    let Some(idx) = camp_index(state, country_id) else {
        return false;
    };
    let cur = state.camps[idx].modules[module_id];
    if cur >= MAX_CAMP_MODULE_LVL {
        return false;
    }
    let cost = 400.0 + (cur as f32) * 350.0;
    if state.country_treasury[country_id] < cost {
        return false;
    }
    state.country_treasury[country_id] -= cost;
    let camp = &mut state.camps[idx];
    camp.modules[module_id] = cur + 1;
    camp.renown = (camp.renown + 4.0).clamp(0.0, 100.0);
    camp.morale = (camp.morale + 5.0).clamp(0.0, 100.0);
    if module_id == 2 || module_id == 5 {
        state.country_military_power[country_id] += 4.5;
    } else if module_id == 3 {
        state.country_tech_pts[country_id] += 35.0;
    }
    state.export_version = state.export_version.wrapping_add(1);
    true
}

/// Opcode `OP_CAMP_ACTION = 70`.
pub fn camp_action(
    state: &mut SimState,
    country_id: usize,
    action_code: i32,
    target_id: i32,
    _extra: f32,
) -> bool {
    let Some(idx) = camp_index(state, country_id) else {
        return false;
    };
    let ok = match action_code {
        CAMP_ACT_ACCEPT_CONTRACT => {
            let employer = if target_id >= 0 && (target_id as usize) < state.n_countries {
                target_id as i16
            } else {
                let host = state.camps[idx].host_state_id as usize;
                let ow = state.state_owner.get(host).copied().unwrap_or(0);
                if ow >= 0 && ow as usize != country_id { ow as i16 } else { 0 }
            };
            let reward = 900.0 + state.camps[idx].modules[0] as f32 * 250.0 + state.camps[idx].renown * 8.0;
            let camp = &mut state.camps[idx];
            camp.contract_employer = employer;
            camp.contract_target_state = camp.host_state_id as i16;
            camp.contract_reward = reward;
            camp.contract_weeks_left = 12;
            true
        }
        CAMP_ACT_CLAIM_OR_COMPLETE => {
            let reward = state.camps[idx].contract_reward;
            if state.camps[idx].contract_employer < 0 || reward <= 0.0 {
                return false;
            }
            let emp = state.camps[idx].contract_employer as usize;
            state.country_treasury[country_id] += reward;
            if emp < state.n_countries {
                state.country_treasury[emp] = (state.country_treasury[emp] - reward * 0.4).max(0.0);
                warfare::modify_relation(state, country_id, emp, 10.0);
            }
            let camp = &mut state.camps[idx];
            camp.contract_employer = -1;
            camp.contract_target_state = -1;
            camp.contract_reward = 0.0;
            camp.contract_weeks_left = 0;
            camp.renown = (camp.renown + 10.0).clamp(0.0, 100.0);
            camp.morale = (camp.morale + 8.0).clamp(0.0, 100.0);
            camp.total_contracts_won = camp.total_contracts_won.saturating_add(1);
            true
        }
        CAMP_ACT_TRADE_STOP => {
            let bazaars = state.camps[idx].modules[4] as f32;
            let profit = 320.0 + bazaars * 140.0;
            state.country_treasury[country_id] += profit;
            state.camps[idx].provisions = (state.camps[idx].provisions + 18.0).clamp(0.0, 100.0);
            state.camps[idx].morale = (state.camps[idx].morale + 4.0).clamp(0.0, 100.0);
            true
        }
        CAMP_ACT_RAID_FRONTIER => {
            let sid = if target_id >= 0 && (target_id as usize) < state.n_states {
                target_id as usize
            } else {
                state.camps[idx].host_state_id as usize
            };
            let loot = 520.0 + state.camps[idx].modules[5] as f32 * 160.0;
            state.country_treasury[country_id] += loot;
            state.state_devastation[sid] = (state.state_devastation[sid] + 0.08).min(1.0);
            let owner = state.state_owner[sid];
            if owner >= 0 && (owner as usize) < state.n_countries && owner as usize != country_id {
                warfare::modify_relation(state, country_id, owner as usize, -15.0);
            }
            let camp = &mut state.camps[idx];
            camp.provisions = (camp.provisions + 10.0).clamp(0.0, 100.0);
            camp.renown = (camp.renown + 8.0).clamp(0.0, 100.0);
            camp.total_raids = camp.total_raids.saturating_add(1);
            true
        }
        CAMP_ACT_EXPEDITION_SURVEY => {
            let archive = state.camps[idx].modules[3] as f32;
            let prev = state.camps[idx].expedition_progress;
            let next = (prev + 22.0 + archive * 5.0).clamp(0.0, 100.0);
            state.camps[idx].expedition_progress = next;
            state.camps[idx].renown = (state.camps[idx].renown + 6.0).clamp(0.0, 100.0);
            state.country_tech_pts[country_id] += 40.0 + archive * 10.0;
            if (prev < 50.0 && next >= 50.0) || (prev < 100.0 && next >= 100.0) {
                let host = state.camps[idx].host_state_id as i16;
                let cname = state.camps[idx].name.clone();
                state.push_world_news(
                    NEWS_EXPEDITION_MILESTONE,
                    country_id as i16,
                    -1,
                    host,
                    next / 100.0,
                    format!("{} Expedition Milestone ({:.0}%)", cname, next),
                    "Cartographers charted new interior routes and returned scientific logs.".to_string(),
                );
            }
            true
        }
        CAMP_ACT_CLAIM_THRONE_RESTORE => {
            if state.camps[idx].archetype != ARCH_EXILED_COURT {
                return false;
            }
            let orig_s = state.camps[idx].origin_state_id;
            let host = state.camps[idx].host_state_id as usize;
            let target = if orig_s >= 0 && (orig_s as usize) < state.n_states {
                orig_s as usize
            } else {
                host
            };
            return settle_camp(state, country_id, target, true);
        }
        CAMP_ACT_ABANDON_CONTRACT => {
            let camp = &mut state.camps[idx];
            if camp.contract_employer < 0 {
                return false;
            }
            camp.contract_employer = -1;
            camp.contract_target_state = -1;
            camp.contract_reward = 0.0;
            camp.contract_weeks_left = 0;
            camp.renown = (camp.renown - 5.0).clamp(0.0, 100.0);
            true
        }
        CAMP_ACT_FORAGE_PROVISIONS => {
            let forage = state.camps[idx].modules[1] as f32;
            let camp = &mut state.camps[idx];
            camp.provisions = (camp.provisions + 28.0 + forage * 4.0).clamp(0.0, 100.0);
            camp.morale = (camp.morale + 3.0).clamp(0.0, 100.0);
            true
        }
        _ => false,
    };
    if ok {
        gov_mech::refresh_country_nickname(state, country_id);
        state.export_version = state.export_version.wrapping_add(1);
    }
    ok
}

/// Opcode `OP_CAMP_SETTLE = 71`.
/// Settles a landless camp permanently into a landed state (claiming unclaimed frontier or conquering `target_state_id`).
pub fn settle_camp(
    state: &mut SimState,
    country_id: usize,
    target_state_id: usize,
    conquest: bool,
) -> bool {
    if country_id >= state.n_countries || target_state_id >= state.n_states {
        return false;
    }
    let Some(idx) = camp_index(state, country_id) else {
        return false;
    };
    let prev_owner = state.state_owner[target_state_id];
    let is_unclaimed = prev_owner < 0;
    if !is_unclaimed && !conquest && prev_owner as usize != country_id {
        return false;
    }
    let camp = state.camps.remove(idx);

    state.state_owner[target_state_id] = country_id as i32;
    state.state_occupied_by[target_state_id] = -1;
    state.state_control[target_state_id] = if is_unclaimed { 0.72 } else { 0.58 };
    state.country_capital_state[country_id] = target_state_id as u16;
    state.country_prestige[country_id] += 15.0 + camp.renown * 0.25;
    state.country_treasury[country_id] += 400.0;

    if !is_unclaimed && prev_owner >= 0 && prev_owner as usize != country_id {
        let po = prev_owner as usize;
        warfare::modify_relation(state, country_id, po, -35.0);
        // Check if previous owner just lost its last state -> exile survival!
        let still_owns = state.state_owner.iter().any(|&o| o == prev_owner);
        if !still_owns {
            convert_country_to_exile(state, po, target_state_id, country_id as i16);
        }
    }

    gov_mech::refresh_country_nickname(state, country_id);
    logistics::invalidate_cache();
    economy::invalidate_scratch();
    politics::invalidate_scratch();
    warfare::invalidate_scratch();
    state.logistics_dirty = true;
    economy::recompute_aggregates(state);

    state.push_world_news(
        NEWS_CAMP_SETTLED,
        country_id as i16,
        if prev_owner >= 0 { prev_owner as i16 } else { -1 },
        target_state_id as i16,
        1.0,
        format!("{} Settles Permanently", camp.name),
        if is_unclaimed {
            "A new landed realm takes root on the unclaimed frontier.".to_string()
        } else {
            "Camp warriors seize the province and proclaim a settled state.".to_string()
        },
    );
    state.export_version = state.export_version.wrapping_add(1);
    true
}

/// Zero-alloc weekly tick for active landless camps. Early-returns immediately when `state.camps` is empty.
pub fn tick_camps_week(state: &mut SimState) {
    if state.camps.is_empty() {
        return;
    }
    let len = state.camps.len();
    for i in 0..len {
        let cid = state.camps[i].country_id as usize;
        if cid >= state.n_countries {
            continue;
        }
        let forage = state.camps[i].modules[1] as f32;
        let burn = (1.2 - forage * 0.16).max(0.2);
        let camp = &mut state.camps[i];
        camp.provisions = (camp.provisions - burn).clamp(0.0, 100.0);
        if camp.provisions < 15.0 {
            camp.morale = (camp.morale - 1.5).clamp(5.0, 100.0);
        } else if camp.provisions > 60.0 {
            camp.morale = (camp.morale + 0.4).clamp(5.0, 100.0);
        }
        if camp.contract_weeks_left > 0 {
            camp.contract_weeks_left -= 1;
            if camp.contract_weeks_left == 0 && camp.contract_employer >= 0 {
                // Auto-complete paid contract cleanly
                let reward = camp.contract_reward;
                state.country_treasury[cid] += reward;
                camp.contract_employer = -1;
                camp.contract_target_state = -1;
                camp.contract_reward = 0.0;
                camp.renown = (camp.renown + 8.0).clamp(0.0, 100.0);
                camp.total_contracts_won = camp.total_contracts_won.saturating_add(1);
            }
        }
    }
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

/// Serializes `CampView[]` matching `src/types/worldLife.ts` verbatim.
pub fn write_camps_json(state: &SimState) -> String {
    let mut out = String::with_capacity(64 + state.camps.len() * 256);
    out.push('[');
    for (i, c) in state.camps.iter().enumerate() {
        if i > 0 {
            out.push(',');
        }
        let _ = write!(out, "{{\"countryId\":{},\"name\":", c.country_id);
        push_json_str(&mut out, &c.name);
        let _ = write!(
            out,
            ",\"archetype\":{},\"hostStateId\":{},\"originCountryId\":{},\"originStateId\":{},\"exiledFromCountryId\":{},\"modules\":[{},{},{},{},{},{}],\"provisions\":{:.1},\"renown\":{:.1},\"morale\":{:.1},\"contractEmployer\":{},\"contractTargetState\":{},\"contractReward\":{:.1},\"contractWeeksLeft\":{},\"expeditionProgress\":{:.1},\"totalMoves\":{},\"totalRaids\":{},\"totalContractsWon\":{},\"colorHex\":\"#{:02x}{:02x}{:02x}\"}}",
            c.archetype,
            c.host_state_id,
            c.origin_country_id,
            c.origin_state_id,
            c.exiled_from_country_id,
            c.modules[0], c.modules[1], c.modules[2], c.modules[3], c.modules[4], c.modules[5],
            c.provisions,
            c.renown,
            c.morale,
            c.contract_employer,
            c.contract_target_state,
            c.contract_reward,
            c.contract_weeks_left,
            c.expedition_progress,
            c.total_moves,
            c.total_raids,
            c.total_contracts_won,
            c.color_rgb[0], c.color_rgb[1], c.color_rgb[2]
        );
    }
    out.push(']');
    out
}

/// Serializes `WorldNewsItem[]` filtered by `week >= since_week` matching `src/types/worldLife.ts` verbatim.
pub fn write_world_news_json(state: &SimState, since_week: i32) -> String {
    let mut out = String::with_capacity(64 + state.world_news.len() * 200);
    out.push('[');
    let mut first = true;
    for n in &state.world_news {
        if since_week >= 0 && (n.week as i32) < since_week {
            continue;
        }
        if !first {
            out.push(',');
        }
        first = false;
        let kind_str = match n.kind {
            0 => "war_declared",
            1 => "peace_signed",
            2 => "realm_annexed",
            3 => "daughter_founded",
            4 => "daughter_independent",
            5 => "regime_transition",
            6 => "camp_founded",
            7 => "camp_settled",
            8 => "camp_exiled",
            9 => "expedition_milestone",
            10 => "coalition_formed",
            11 => "great_wonder",
            12 => "trade_war",
            13 => "crisis_event",
            14 => "festival",
            _ => "plague",
        };
        let _ = write!(
            out,
            "{{\"id\":{},\"week\":{},\"year\":{},\"kind\":\"{}\",\"countryA\":{},\"countryB\":{},\"stateId\":{},\"magnitude\":{:.2},\"headline\":",
            n.id, n.week, n.year, kind_str, n.country_a, n.country_b, n.state_id, n.magnitude
        );
        push_json_str(&mut out, &n.headline);
        out.push_str(",\"subtext\":");
        push_json_str(&mut out, &n.subtext);
        out.push('}');
    }
    out.push(']');
    out
}

/// Renames an active landless camp (sanitized, trimmed, capped to 64 UTF-8 chars).
pub fn set_camp_name(state: &mut SimState, country_id: usize, raw_name: &str) -> bool {
    let Some(idx) = camp_index(state, country_id) else {
        return false;
    };
    let clean: String = raw_name
        .chars()
        .filter(|c| !c.is_control())
        .collect::<String>()
        .trim()
        .chars()
        .take(64)
        .collect();
    if clean.is_empty() {
        return false;
    }
    state.camps[idx].name = clean;
    true
}
