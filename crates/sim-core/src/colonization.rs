//! Universal, unbiased, systemic Overseas Colonization & Charter Engine (1667–1936).
//!
//! Zero country-ID hardcoding, zero historical favoritism, zero national spirits.
//! Every nation — major or minor, coastal or landlocked — uses the exact same ruleset:
//! - Coastal realms launch charters from their own ports (`BLD_PORT_DOCK` + harbor quality).
//! - Landlocked realms are NOT locked out: they may hold commercial Survey & Trading Post
//!   charters immediately (and full tiers when sharing a Trade Pact, Customs Union, or
//!   Alliance with any coastal realm) via overland charter access.
//! - Real goods from each frontier enter `state.mkt_supply` every week inside
//!   `economy::tick_economy_week`, subject to access, indigenous resistance, war blockade,
//!   and administrative capacity.
//! - Mid/late-game synthetic chemical alternatives (Techs 6/7/8/9) naturally counterbalance
//!   overseas scarcity, creating a genuine strategic fork.

use crate::catalog::{
    BLD_PORT_DOCK, BLD_TRADE_COMPANY, GOOD_CANNABIS, GOOD_COCOA, GOOD_COFFEE,
    GOOD_COPPER, GOOD_COTTON, GOOD_COUNT, GOOD_DYES, GOOD_EXOTIC_WOOD, GOOD_FISH, GOOD_FURS,
    GOOD_IRON, GOOD_NAVAL_STORES, GOOD_OIL, GOOD_OPIUM, GOOD_RUBBER, GOOD_SILK, GOOD_SILVER,
    GOOD_SPICES, GOOD_SUGAR, GOOD_SUGARCANE, GOOD_TEA, GOOD_TOBACCO, GOOD_WHALE_OIL, GOOD_WINE,
    GOOD_WOOD, GOOD_WOOL,
};
use crate::state::{AgreementKind, Notification, SimState};
use crate::warfare;

pub const COLONIAL_FRONTIER_COUNT: usize = 10;

pub const COLONY_POLICY_EXTRACTION: u8 = 0;
pub const COLONY_POLICY_SETTLER: u8 = 1;
pub const COLONY_POLICY_PROTECTORATE: u8 = 2;
pub const COLONY_POLICY_ABANDON: u8 = 3;

/// Diplomatic Play goal kind for a colonial frontier dispute.
pub const PLAY_GOAL_COLONIAL_DISPUTE: u8 = 5;

/// Static catalog definition for an Overseas Charter Frontier.
#[derive(Clone, Copy, Debug)]
pub struct FrontierDef {
    pub id: u8,
    pub key: &'static str,
    pub name: &'static str,
    /// Four real resource goods exported from this frontier, with base yield per tier unit.
    pub goods: [(u8, f32); 4],
    /// Maximum aggregate tier-shares all nations combined may hold before saturation.
    pub capacity: f32,
    /// 0..1 tropical/boreal disease & climate friction (mitigated by Tech 7 Industrial Chemistry).
    pub climate_severity: f32,
    /// 0..1 baseline sailing distance friction (mitigated by Tech 15 Steam Navigation Docks).
    pub base_distance: f32,
    /// 0..1 baseline local resistance / governance difficulty.
    pub base_resistance: f32,
    /// Relative latitude/zone tag for UI badges (0=Americas, 1=Atlantic/Boreal, 2=Africa, 3=Asia, 4=Pacific).
    pub zone: u8,
}

pub const FRONTIERS: [FrontierDef; COLONIAL_FRONTIER_COUNT] = [
    FrontierDef {
        id: 0,
        key: "caribbean_sugar_isles",
        name: "Caribbean & Sugar Isles",
        goods: [
            (GOOD_SUGARCANE as u8, 5.2),
            (GOOD_SUGAR as u8, 3.6),
            (GOOD_TOBACCO as u8, 3.4),
            (GOOD_COCOA as u8, 2.8),
        ],
        capacity: 14.0,
        climate_severity: 0.38,
        base_distance: 0.45,
        base_resistance: 0.34,
        zone: 0,
    },
    FrontierDef {
        id: 1,
        key: "north_atlantic_whaling",
        name: "North Atlantic Whaling Grounds",
        goods: [
            (GOOD_WHALE_OIL as u8, 4.8),
            (GOOD_FISH as u8, 6.0),
            (GOOD_NAVAL_STORES as u8, 3.0),
            (GOOD_FURS as u8, 2.2),
        ],
        capacity: 12.0,
        climate_severity: 0.32,
        base_distance: 0.28,
        base_resistance: 0.14,
        zone: 1,
    },
    FrontierDef {
        id: 2,
        key: "boreal_fur_basin",
        name: "Boreal & Hudson Fur Basin",
        goods: [
            (GOOD_FURS as u8, 4.6),
            (GOOD_WOOD as u8, 5.6),
            (GOOD_IRON as u8, 2.6),
            (GOOD_COPPER as u8, 2.0),
        ],
        capacity: 14.0,
        climate_severity: 0.48,
        base_distance: 0.46,
        base_resistance: 0.38,
        zone: 1,
    },
    FrontierDef {
        id: 3,
        key: "south_atlantic_amazonia",
        name: "South Atlantic & Amazonia",
        goods: [
            (GOOD_EXOTIC_WOOD as u8, 4.4),
            (GOOD_COFFEE as u8, 4.0),
            (GOOD_SUGAR as u8, 3.4),
            (GOOD_RUBBER as u8, 3.8),
        ],
        capacity: 16.0,
        climate_severity: 0.72,
        base_distance: 0.62,
        base_resistance: 0.54,
        zone: 0,
    },
    FrontierDef {
        id: 4,
        key: "west_african_coast",
        name: "West African Trade Coast",
        goods: [
            (GOOD_DYES as u8, 3.6),
            (GOOD_COCOA as u8, 3.2),
            (GOOD_COTTON as u8, 3.6),
            (GOOD_RUBBER as u8, 3.2),
        ],
        capacity: 16.0,
        climate_severity: 0.78,
        base_distance: 0.42,
        base_resistance: 0.62,
        zone: 2,
    },
    FrontierDef {
        id: 5,
        key: "southern_cape_indian_ocean",
        name: "Southern Cape & Indian Ocean",
        goods: [
            (GOOD_COFFEE as u8, 3.4),
            (GOOD_COPPER as u8, 3.2),
            (GOOD_WINE as u8, 3.0),
            (GOOD_SILVER as u8, 1.8),
        ],
        capacity: 14.0,
        climate_severity: 0.30,
        base_distance: 0.68,
        base_resistance: 0.50,
        zone: 2,
    },
    FrontierDef {
        id: 6,
        key: "east_indies_spices",
        name: "Outer Maluku & Spice Factory Concessions",
        goods: [
            (GOOD_SPICES as u8, 4.8),
            (GOOD_RUBBER as u8, 4.6),
            (GOOD_COFFEE as u8, 3.2),
            (GOOD_EXOTIC_WOOD as u8, 2.8),
        ],
        capacity: 16.0,
        climate_severity: 0.66,
        base_distance: 0.85,
        base_resistance: 0.64,
        zone: 3,
    },
    FrontierDef {
        id: 7,
        key: "east_asian_silk_tea",
        name: "Canton & Manila Treaty Port Factories",
        goods: [
            (GOOD_TEA as u8, 4.8),
            (GOOD_SILK as u8, 3.8),
            (GOOD_OPIUM as u8, 4.2),
            (GOOD_CANNABIS as u8, 2.6),
        ],
        capacity: 16.0,
        climate_severity: 0.40,
        base_distance: 0.88,
        base_resistance: 0.76,
        zone: 3,
    },
    FrontierDef {
        id: 8,
        key: "austral_pacific_islands",
        name: "Austral & Pacific Islands",
        goods: [
            (GOOD_WOOL as u8, 5.2),
            (GOOD_WHALE_OIL as u8, 3.4),
            (GOOD_COPPER as u8, 2.6),
            (GOOD_SUGAR as u8, 2.2),
        ],
        capacity: 12.0,
        climate_severity: 0.24,
        base_distance: 0.92,
        base_resistance: 0.30,
        zone: 4,
    },
    FrontierDef {
        id: 9,
        key: "andean_silver_cordillera",
        name: "Andean & Silver Cordillera",
        goods: [
            (GOOD_SILVER as u8, 3.8),
            (GOOD_COPPER as u8, 4.2),
            (GOOD_OIL as u8, 4.0),
            (GOOD_TOBACCO as u8, 2.4),
        ],
        capacity: 14.0,
        climate_severity: 0.46,
        base_distance: 0.72,
        base_resistance: 0.56,
        zone: 0,
    },
];

/// Persistent per-country charter stake in a frontier (persisted in optional `V9K1` save trailer).
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct ColonyCharter {
    pub id: u32,
    pub country_id: u16,
    pub frontier_id: u8,
    /// `0=Survey/Expedition`, `1=Trading Post`, `2=Chartered Colony`, `3=Crown Dominion`.
    pub tier: u8,
    /// `0=Extraction`, `1=Settler Growth`, `2=Native Protectorate`.
    pub policy: u8,
    /// `0.0..=100.0` advancement toward next tier.
    pub progress: f32,
    /// `0.0..=1.0` indigenous resistance / local unrest.
    pub resistance: f32,
    /// `0.0..=1.0` local autonomy / independence pressure.
    pub autonomy: f32,
    /// `0.0..=1.0` temporary funded expedition boost (decays weekly).
    pub invest_boost: f32,
    pub founded_week: u32,
    pub active: bool,
}

/// Upfront treasury cost to launch a new Survey stake (`tier 0`).
/// Sized so minors can genuinely afford a niche charter without making wide expansion free.
pub const BASE_FOUND_COST: f32 = 6_000.0;
pub const INVEST_EXPEDITION_COST: f32 = 4_000.0;
pub const INVEST_PACIFY_COST: f32 = 3_500.0;

#[inline]
pub fn tier_share(tier: u8) -> f32 {
    match tier {
        0 => 0.5,
        1 => 1.0,
        2 => 2.0,
        _ => 3.0,
    }
}

#[inline]
pub fn tier_output_mult(tier: u8) -> f32 {
    match tier {
        0 => 0.0,
        1 => 1.0,
        2 => 2.35,
        _ => 4.10,
    }
}

#[inline]
pub fn tier_base_upkeep(tier: u8) -> f32 {
    match tier {
        0 => 85.0,
        1 => 210.0,
        2 => 540.0,
        _ => 1_050.0,
    }
}

#[inline]
pub fn tier_name(tier: u8) -> &'static str {
    match tier {
        0 => "Survey Expedition",
        1 => "Trading Post",
        2 => "Chartered Colony",
        _ => "Crown Dominion",
    }
}

#[inline]
pub fn policy_name(policy: u8) -> &'static str {
    match policy {
        0 => "Extraction",
        1 => "Settler Growth",
        2 => "Protectorate",
        _ => "Abandoned",
    }
}

#[inline]
pub fn law_colonial_soft_cap(colonial_law: u8, inst_lvl: u8) -> usize {
    let base = match colonial_law {
        0 => 1, // Continental Focus: even isolation-leaning realms can fund 1 small private charter
        1 => 3, // Chartered Companies
        2 => 5, // Maritime Settlement
        _ => 8, // Imperial Expansion
    };
    base + (inst_lvl as usize).min(5)
}

#[inline]
pub fn law_colonial_growth_mult(colonial_law: u8) -> f32 {
    match colonial_law {
        0 => 0.58,
        1 => 1.00,
        2 => 1.28,
        _ => 1.46,
    }
}

#[inline]
pub fn law_colonial_upkeep_mult(colonial_law: u8) -> f32 {
    match colonial_law {
        0 => 0.68,
        1 => 0.86,
        2 => 1.04,
        _ => 1.24,
    }
}

/// Computes a country's maritime / overland charter access summary.
/// Returns `(is_coastal, has_coastal_pact, port_levels, trade_co_levels, access_eff)`.
pub fn country_access_profile(state: &SimState, c: usize) -> (bool, bool, f32, f32, f32) {
    let nc = state.n_countries;
    if c >= nc {
        return (false, false, 0.0, 0.0, 0.0);
    }
    let mut is_coastal = false;
    let mut port_levels = 0.0f32;
    let mut trade_co_levels = 0.0f32;
    let mut best_harbor = 0.0f32;
    for s in 0..state.n_states {
        if state.state_owner[s] as usize != c {
            continue;
        }
        if state.state_coastal[s] != 0 {
            is_coastal = true;
            best_harbor = best_harbor.max(state.state_harbor[s]);
        }
        port_levels += state.bld_level[SimState::bld_idx(s, BLD_PORT_DOCK)].max(0.0);
        trade_co_levels += state.bld_level[SimState::bld_idx(s, BLD_TRADE_COMPANY)].max(0.0);
    }

    let mut has_coastal_pact = false;
    if !is_coastal {
        let cu = c as u16;
        for ag in &state.agreements {
            if !ag.active {
                continue;
            }
            if !matches!(
                ag.kind,
                AgreementKind::TradePact | AgreementKind::CustomsUnion | AgreementKind::Alliance
            ) {
                continue;
            }
            let partner = if ag.country_a == cu {
                ag.country_b as usize
            } else if ag.country_b == cu {
                ag.country_a as usize
            } else {
                continue;
            };
            if partner < nc {
                let p_coastal = (0..state.n_states)
                    .any(|s| state.state_owner[s] as usize == partner && state.state_coastal[s] != 0);
                if p_coastal {
                    has_coastal_pact = true;
                    break;
                }
            }
        }
    }

    let inst_col = state.country_institutions[c][4] as f32;
    let trade_law = state.country_laws[SimState::law_idx(c, 3)];
    let trade_mult = match trade_law {
        0 => 0.72, // Isolationism throttles overseas traffic heavily
        1 => 0.96, // Mercantilism
        2 => 1.06, // Protectionism
        _ => 1.16, // Free Trade
    };

    let base_access = if is_coastal {
        (0.76 + best_harbor * 0.14 + (port_levels * 0.035).min(0.24) + (trade_co_levels * 0.04).min(0.20))
            .clamp(0.65, 1.30)
    } else if has_coastal_pact {
        // Landlocked realm with coastal treaty partner pays modest transit fee
        (0.78 + (trade_co_levels * 0.035).min(0.16)).clamp(0.70, 1.02)
    } else {
        // Unallied landlocked realm can still hold minor chartered commercial stakes
        (0.58 + (trade_co_levels * 0.03).min(0.14)).clamp(0.52, 0.78)
    };

    let eff = (base_access * (1.0 + inst_col * 0.06) * trade_mult).clamp(0.35, 1.65);
    (is_coastal, has_coastal_pact, port_levels, trade_co_levels, eff)
}

/// Computes war convoy disruption penalty (`0.0..=0.55`) when fighting stronger naval/port rivals.
#[inline]
pub fn country_blockade_penalty(state: &SimState, c: usize) -> f32 {
    let cu = c as u16;
    let my_pow = state.country_military_power[c].max(1.0);
    let mut worst = 0.0f32;
    for w in &state.wars {
        if !w.active {
            continue;
        }
        let enemy = if w.attacker_id == cu {
            w.defender_id as usize
        } else if w.defender_id == cu {
            w.attacker_id as usize
        } else {
            continue;
        };
        if enemy < state.n_countries {
            let e_pow = state.country_military_power[enemy].max(1.0);
            let ratio = (e_pow / (my_pow + e_pow)).clamp(0.0, 1.0);
            let p = ((ratio - 0.25) * 0.85).clamp(0.0, 0.55);
            if p > worst {
                worst = p;
            }
        }
    }
    worst
}

/// Maximum frontier share used across all active charters.
pub fn frontier_used_share(state: &SimState, frontier_id: u8) -> f32 {
    let mut sum = 0.0f32;
    for col in &state.colonies {
        if col.active && col.frontier_id == frontier_id {
            sum += tier_share(col.tier);
        }
    }
    sum
}

/// Count of active charters owned by a country.
#[inline]
pub fn country_active_charter_count(state: &SimState, c: usize) -> usize {
    let cu = c as u16;
    state.colonies.iter().filter(|col| col.active && col.country_id == cu).count()
}

/// Total weekly colonial upkeep (`£/wk`) for country `c`, including soft overextension scaling.
pub fn country_weekly_upkeep(state: &SimState, c: usize) -> f32 {
    if c >= state.n_countries {
        return 0.0;
    }
    let cu = c as u16;
    let col_law = state.country_laws[SimState::law_idx(c, 13)];
    let inst_lvl = state.country_institutions[c][4];
    let soft_cap = law_colonial_soft_cap(col_law, inst_lvl);
    let law_mult = law_colonial_upkeep_mult(col_law);
    let tech_bits = state.country_tech_unlocked[c];
    let bureau_disc = if (tech_bits & (1u32 << 25)) != 0 {
        0.86
    } else if (tech_bits & (1u32 << 22)) != 0 {
        0.93
    } else {
        1.0
    };

    let mut count = 0usize;
    let mut raw = 0.0f32;
    for col in &state.colonies {
        if !col.active || col.country_id != cu {
            continue;
        }
        count += 1;
        let pol_mult = match col.policy {
            COLONY_POLICY_EXTRACTION => 0.92,
            COLONY_POLICY_SETTLER => 1.18,
            _ => 1.05,
        };
        let res_drag = 1.0 + col.resistance * 0.45;
        raw += tier_base_upkeep(col.tier) * pol_mult * res_drag;
    }
    if count == 0 {
        return 0.0;
    }
    let over = count.saturating_sub(soft_cap) as f32;
    let over_mult = 1.0 + over * 0.28;
    raw * law_mult * bureau_disc * over_mult
}

/// Computes effective delivery multiplier for one charter (0..~2.5).
pub fn charter_delivery_eff(
    state: &SimState,
    col: &ColonyCharter,
    access_eff: f32,
    blockade: f32,
) -> f32 {
    if !col.active || col.tier == 0 {
        return 0.0;
    }
    let f = &FRONTIERS[col.frontier_id as usize];
    let tech_bits = state.country_tech_unlocked[col.country_id as usize];
    let dist_drag = if (tech_bits & (1u32 << 15)) != 0 {
        f.base_distance * 0.65
    } else {
        f.base_distance
    };
    let pol_mult = match col.policy {
        COLONY_POLICY_EXTRACTION => 1.35,
        COLONY_POLICY_SETTLER => 1.00,
        _ => 0.80,
    };
    let res_mult = (1.0 - col.resistance * 0.45).clamp(0.28, 1.0);
    let dist_mult = (1.0 - dist_drag * 0.25).clamp(0.68, 1.0);
    let aut_mult = (1.0 - col.autonomy * 0.22).clamp(0.70, 1.0);
    tier_output_mult(col.tier) * pol_mult * access_eff * (1.0 - blockade) * res_mult * dist_mult * aut_mult
}

/// Computes the founding cost for a country starting a Survey in `frontier_id`.
/// Includes a mild overextension surcharge if already past the law/institution soft cap.
pub fn founding_cost(state: &SimState, c: usize, frontier_id: u8) -> f32 {
    let f = &FRONTIERS[(frontier_id as usize).min(COLONIAL_FRONTIER_COUNT - 1)];
    let col_law = state.country_laws[SimState::law_idx(c, 13)];
    let inst_lvl = state.country_institutions[c][4];
    let soft_cap = law_colonial_soft_cap(col_law, inst_lvl);
    let count = country_active_charter_count(state, c);
    let over = count.saturating_sub(soft_cap) as f32;
    let dist_factor = 0.85 + f.base_distance * 0.45;
    (BASE_FOUND_COST * dist_factor * (1.0 + over * 0.45)).round()
}

/// Evaluates whether country `c` can found a new Survey stake in `frontier_id`.
/// Identical rules for every country (majors & minors alike).
pub fn can_found_charter(state: &SimState, c: usize, frontier_id: u8) -> Result<f32, &'static str> {
    if c >= state.n_countries {
        return Err("Invalid country");
    }
    if (frontier_id as usize) >= COLONIAL_FRONTIER_COUNT {
        return Err("Invalid frontier");
    }
    let cu = c as u16;
    if state.colonies.iter().any(|col| col.active && col.country_id == cu && col.frontier_id == frontier_id) {
        return Err("Charter already established");
    }
    let col_law = state.country_laws[SimState::law_idx(c, 13)];
    let inst_lvl = state.country_institutions[c][4];
    let hard_cap = law_colonial_soft_cap(col_law, inst_lvl) + 2;
    if country_active_charter_count(state, c) >= hard_cap {
        return Err("Overseas charter limit reached — raise Overseas Policy or Colonial Admin");
    }
    let f = &FRONTIERS[frontier_id as usize];
    let used = frontier_used_share(state, frontier_id);
    if used + tier_share(0) > f.capacity + 0.01 {
        return Err("Frontier fully claimed — dispute a rival charter to expand");
    }
    let cost = founding_cost(state, c, frontier_id);
    if state.country_treasury[c] < cost {
        return Err("Insufficient treasury funds");
    }
    Ok(cost)
}

/// Launches a new Survey charter (`OP_COLONY_FOUND = 55`).
pub fn found_charter(state: &mut SimState, c: usize, frontier_id: u8, policy: u8) -> Option<u32> {
    let cost = can_found_charter(state, c, frontier_id).ok()?;
    let pol = policy.min(COLONY_POLICY_PROTECTORATE);
    let f = &FRONTIERS[frontier_id as usize];
    state.country_treasury[c] -= cost;
    let id = state.alloc_id();
    let initial_res = (f.base_resistance * 0.45).clamp(0.05, 0.55);
    state.colonies.push(ColonyCharter {
        id,
        country_id: c as u16,
        frontier_id,
        tier: 0,
        policy: pol,
        progress: 12.0,
        resistance: initial_res,
        autonomy: 0.04,
        invest_boost: 0.25,
        founded_week: state.total_weeks,
        active: true,
    });
    state.country_prestige[c] += 2.0;
    state.export_version = state.export_version.wrapping_add(1);
    Some(id)
}

/// Changes governance policy on an owned charter, or abandons it (`policy == 3`) (`OP_COLONY_POLICY = 56`).
pub fn set_charter_policy(state: &mut SimState, c: usize, colony_id: u32, policy: u8) -> bool {
    let cu = c as u16;
    let Some(idx) = state.colonies.iter().position(|col| col.active && col.id == colony_id && col.country_id == cu) else {
        return false;
    };
    if policy == COLONY_POLICY_ABANDON {
        // Recover a modest salvage rebate from liquidated ships/warehouses
        let rebate = tier_base_upkeep(state.colonies[idx].tier) * 4.0;
        state.country_treasury[c] += rebate;
        state.colonies[idx].active = false;
        state.export_version = state.export_version.wrapping_add(1);
        return true;
    }
    if policy <= COLONY_POLICY_PROTECTORATE {
        state.colonies[idx].policy = policy;
        state.export_version = state.export_version.wrapping_add(1);
        return true;
    }
    false
}

/// Funds an expedition boost (`mode=0`) or pacification/garrison mission (`mode=1`) (`OP_COLONY_INVEST = 57`).
pub fn invest_charter(state: &mut SimState, c: usize, colony_id: u32, mode: u8) -> bool {
    if c >= state.n_countries {
        return false;
    }
    let cu = c as u16;
    let cost = if mode == 0 {
        INVEST_EXPEDITION_COST
    } else {
        INVEST_PACIFY_COST
    };
    if state.country_treasury[c] < cost {
        return false;
    }
    let Some(idx) = state.colonies.iter().position(|col| col.active && col.id == colony_id && col.country_id == cu) else {
        return false;
    };
    state.country_treasury[c] -= cost;
    if mode == 0 {
        let col = &mut state.colonies[idx];
        col.invest_boost = (col.invest_boost + 0.45).min(1.0);
        if col.tier < 3 {
            col.progress = (col.progress + 14.0).min(100.0);
        }
    } else {
        let col = &mut state.colonies[idx];
        col.resistance = (col.resistance - 0.24).max(0.0);
        col.autonomy = (col.autonomy - 0.12).max(0.0);
    }
    state.export_version = state.export_version.wrapping_add(1);
    true
}

/// Challenges a rival nation sharing the same frontier (`OP_COLONY_DISPUTE = 58`).
/// Launches a real Diplomatic Play (reusing `warfare::start_diplomatic_play`) and drops relations.
pub fn dispute_frontier_rival(state: &mut SimState, c: usize, target: usize, frontier_id: u8) -> Option<u32> {
    if c == target || c >= state.n_countries || target >= state.n_countries {
        return None;
    }
    if (frontier_id as usize) >= COLONIAL_FRONTIER_COUNT {
        return None;
    }
    let cu = c as u16;
    let tu = target as u16;
    let has_c = state.colonies.iter().any(|col| col.active && col.country_id == cu && col.frontier_id == frontier_id);
    let has_t = state.colonies.iter().any(|col| col.active && col.country_id == tu && col.frontier_id == frontier_id);
    if !has_c || !has_t {
        return None;
    }
    // Negative goal_state_id encodes frontier index unambiguously inside DiplomaticPlay.
    let encoded_goal = -((frontier_id as i16) + 1);
    let pid = warfare::start_diplomatic_play(state, cu, tu, PLAY_GOAL_COLONIAL_DISPUTE, encoded_goal)?;
    state.country_prestige[c] += 1.5;
    Some(pid)
}

/// Injects live physical colonial goods directly into each owning country's `mkt_supply`.
/// Called inside `economy::tick_economy_week` right before union folding & market clearing.
/// Zero heap allocations; O(wars + colonies).
pub fn inject_colonial_supply(state: &mut SimState) {
    if state.colonies.is_empty() {
        return;
    }
    let nc = state.n_countries;
    let mut blockade_cache = [0.0f32; 256];
    let has_wars = !state.wars.is_empty();
    if has_wars {
        for w in &state.wars {
            if !w.active {
                continue;
            }
            let a = w.attacker_id as usize;
            let b = w.defender_id as usize;
            if a >= nc || b >= nc {
                continue;
            }
            let pa = state.country_military_power[a].max(1.0);
            let pb = state.country_military_power[b].max(1.0);
            if a < 256 {
                let p = ((pb / (pa + pb) - 0.25) * 0.85).clamp(0.0, 0.55);
                if p > blockade_cache[a] { blockade_cache[a] = p; }
            }
            if b < 256 {
                let p = ((pa / (pa + pb) - 0.25) * 0.85).clamp(0.0, 0.55);
                if p > blockade_cache[b] { blockade_cache[b] = p; }
            }
        }
    }
    for i in 0..state.colonies.len() {
        let col = state.colonies[i];
        if !col.active || col.tier == 0 {
            continue;
        }
        let c = col.country_id as usize;
        if c >= nc {
            continue;
        }
        let inst_col = state.country_institutions[c][4] as f32;
        let trade_law = state.country_laws[SimState::law_idx(c, 3)];
        let trade_mult = match trade_law {
            0 => 0.72,
            1 => 0.96,
            2 => 1.06,
            _ => 1.16,
        };
        let avg_acc = state.country_avg_access[c].clamp(0.45, 1.0);
        let blockade = if !has_wars {
            0.0
        } else if c < 256 {
            blockade_cache[c]
        } else {
            country_blockade_penalty(state, c)
        };
        let access_eff = (0.68 + avg_acc * 0.36) * (1.0 + inst_col * 0.06) * trade_mult;
        let eff = charter_delivery_eff(state, &col, access_eff, blockade);
        if eff <= 0.001 {
            continue;
        }
        let f = &FRONTIERS[col.frontier_id as usize];
        let c_off = c * GOOD_COUNT;
        let gmask = state.country_good_mask[c];
        for &(g_id, base_yield) in &f.goods {
            let g = g_id as usize;
            if g < 128 && (gmask & (1u128 << g)) == 0 {
                continue;
            }
            state.mkt_supply[c_off + g] += base_yield * eff;
        }
    }
}

/// Weekly colonization advancement: grows progress, promotes tiers, adjusts resistance/autonomy,
/// charges upkeep to `country_expense`/`country_treasury`, and awards Dominion prestige.
/// Zero heap allocations.
pub fn tick_colonization_week(state: &mut SimState) {
    if state.colonies.is_empty() {
        return;
    }
    let nc = state.n_countries;
    let mut frontier_used = [0.0f32; COLONIAL_FRONTIER_COUNT];
    let mut frontier_owners = [0u8; COLONIAL_FRONTIER_COUNT];
    for col in &state.colonies {
        if col.active && (col.frontier_id as usize) < COLONIAL_FRONTIER_COUNT {
            let fi = col.frontier_id as usize;
            frontier_used[fi] += tier_share(col.tier);
            frontier_owners[fi] = frontier_owners[fi].saturating_add(1);
        }
    }

    // Accumulate weekly raw upkeep & charter count directly in a single O(colonies) pass.
    let mut raw_upk = [0.0f32; 256];
    let mut col_cnt = [0u8; 256];
    let mut overflow_owners = false;
    for i in 0..state.colonies.len() {
        let col_copy = state.colonies[i];
        if !col_copy.active {
            continue;
        }
        let c = col_copy.country_id as usize;
        if c >= nc {
            state.colonies[i].active = false;
            continue;
        }
        if c < 256 {
            let pol_mult = match col_copy.policy {
                COLONY_POLICY_EXTRACTION => 0.92,
                COLONY_POLICY_SETTLER => 1.18,
                _ => 1.05,
            };
            let res_drag = 1.0 + col_copy.resistance * 0.45;
            raw_upk[c] += tier_base_upkeep(col_copy.tier) * pol_mult * res_drag;
            col_cnt[c] = col_cnt[c].saturating_add(1);
        } else {
            overflow_owners = true;
        }
        let fi = col_copy.frontier_id as usize;
        if fi >= COLONIAL_FRONTIER_COUNT {
            state.colonies[i].active = false;
            continue;
        }
        let f = &FRONTIERS[fi];
        let col_law = state.country_laws[SimState::law_idx(c, 13)];
        let inst_lvl = state.country_institutions[c][4];
        let tech_bits = state.country_tech_unlocked[c];
        let has_chem = (tech_bits & (1u32 << 7)) != 0; // Quinine / sanitation & synthetic chemistry
        let has_steam = (tech_bits & (1u32 << 15)) != 0;
        let has_telegraph = (tech_bits & (1u32 << 17)) != 0;
        let has_welfare = (tech_bits & (1u32 << 29)) != 0;

        let climate_drag = if has_chem {
            f.climate_severity * 0.45
        } else {
            f.climate_severity
        };
        let dist_drag = if has_steam {
            f.base_distance * 0.65
        } else {
            f.base_distance
        };

        // Compute access bonus from country's port/infrastructure baseline
        let avg_acc = state.country_avg_access[c].clamp(0.45, 1.0);
        let growth_law = law_colonial_growth_mult(col_law);
        let inst_mult = 1.0 + inst_lvl as f32 * 0.12;
        let tel_mult = if has_telegraph { 1.20 } else { 1.0 };
        let pol_growth = match col_copy.policy {
            COLONY_POLICY_EXTRACTION => 0.85,
            COLONY_POLICY_SETTLER => 1.42,
            _ => 0.96,
        };
        // Landlocked realms grow slightly slower than coastal port networks
        let has_coast = state.country_ship_cost[c] <= 1.15;
        let coast_mult = if has_coast { 1.0 } else { 0.82 };

        let col = &mut state.colonies[i];
        col.invest_boost = (col.invest_boost - 0.008).max(0.0);

        // Resistance & Autonomy dynamics
        let pol_res_drift = match col.policy {
            COLONY_POLICY_EXTRACTION => 0.0038 + f.base_resistance * 0.0032,
            COLONY_POLICY_SETTLER => 0.0014 + f.base_resistance * 0.0012,
            _ => -0.0042 - if has_welfare { 0.0020 } else { 0.0 },
        };
        let law_res_drift = if col_law == 3 { 0.0014 } else { 0.0 };
        let inst_res_calm = -(inst_lvl as f32) * 0.0016;
        let crowding = (frontier_used[fi] / f.capacity.max(1.0)).clamp(0.0, 1.2);
        let rival_friction = if frontier_owners[fi] >= 2 && crowding > 0.70 {
            0.0012
        } else {
            0.0
        };
        col.resistance = (col.resistance + pol_res_drift + law_res_drift + inst_res_calm + rival_friction)
            .clamp(0.02, 1.0);

        if col.tier >= 1 {
            let aut_drift = match col.policy {
                COLONY_POLICY_EXTRACTION => 0.0018,
                COLONY_POLICY_SETTLER => if col_law == 2 { 0.0005 } else { 0.0012 },
                _ => 0.0008,
            } * col.tier as f32
                * if (tech_bits & (1u32 << 25)) != 0 { 0.78 } else { 1.0 };
            let aut_calm = -(inst_lvl as f32) * 0.0007;
            col.autonomy = (col.autonomy + aut_drift + aut_calm).clamp(0.0, 1.0);
        }

        // Progress toward next tier (0 -> 1 -> 2 -> 3)
        let mut upgraded_tier: Option<u8> = None;
        let mut unrest_alert = false;
        let mut dominion_drip = false;
        if col.tier < 3 {
            let base_rate = match col.tier {
                0 => 1.05, // ~1.5-2.5 yrs to establish Trading Post
                1 => 0.42, // ~4-5 yrs to grow into Chartered Colony
                _ => 0.24, // ~7-8 yrs to become Crown Dominion
            };
            let friction = (1.0 - climate_drag * 0.42 - dist_drag * 0.20 - col.resistance * 0.35)
                .clamp(0.22, 1.0);
            let boost = 1.0 + col.invest_boost * 1.45;
            let delta = base_rate * growth_law * inst_mult * tel_mult * pol_growth * coast_mult
                * (0.72 + avg_acc * 0.35) * friction * boost;
            col.progress = (col.progress + delta).min(100.0);

            if col.progress >= 100.0 {
                let extra_needed = tier_share(col.tier + 1) - tier_share(col.tier);
                if frontier_used[fi] + extra_needed <= f.capacity + 0.05 {
                    col.tier += 1;
                    col.progress = 0.0;
                    frontier_used[fi] += extra_needed;
                    upgraded_tier = Some(col.tier);
                } else {
                    // Capped by frontier capacity until a rival backs down or abandons.
                    col.progress = 99.5;
                }
            }
        }

        // Uprising / high resistance alert (throttled annually by week check)
        if col.resistance >= 0.86 && state.total_weeks % 52 == (c as u32 % 52) {
            col.progress = (col.progress - 12.0).max(0.0);
            unrest_alert = true;
        }

        // Subtle ongoing Dominion prestige drip
        if col.tier == 3 && state.total_weeks % 13 == 0 {
            dominion_drip = true;
        }

        if let Some(new_tier) = upgraded_tier {
            state.country_prestige[c] += match new_tier {
                1 => 4.0,
                2 => 9.0,
                _ => 18.0,
            };
            let nid = state.alloc_id();
            state.notifications.push(Notification {
                id: nid,
                week: state.total_weeks,
                severity: 0,
                code: 261, // Charter upgraded
                country_id: c as i16,
                state_id: -(fi as i16 + 1),
            });
        }
        if unrest_alert {
            let nid = state.alloc_id();
            state.notifications.push(Notification {
                id: nid,
                week: state.total_weeks,
                severity: 2,
                code: 260, // Colonial resistance unrest
                country_id: c as i16,
                state_id: -(fi as i16 + 1),
            });
        }
        if dominion_drip {
            state.country_prestige[c] += 0.35;
        }
    }

    // Apply weekly upkeep per country owning at least 1 charter in O(owners) with zero inner scan.
    let lim = nc.min(256);
    for c in 0..lim {
        let cnt = col_cnt[c] as usize;
        if cnt == 0 {
            continue;
        }
        let col_law = state.country_laws[SimState::law_idx(c, 13)];
        let inst_lvl = state.country_institutions[c][4];
        let soft_cap = law_colonial_soft_cap(col_law, inst_lvl);
        let law_mult = law_colonial_upkeep_mult(col_law);
        let tech_bits = state.country_tech_unlocked[c];
        let bureau_disc = if (tech_bits & (1u32 << 25)) != 0 {
            0.86
        } else if (tech_bits & (1u32 << 22)) != 0 {
            0.93
        } else {
            1.0
        };
        let over = cnt.saturating_sub(soft_cap) as f32;
        let upk = raw_upk[c] * law_mult * bureau_disc * (1.0 + over * 0.28);
        if upk > 0.0 {
            state.country_expense[c] += upk;
            state.country_treasury[c] -= upk;
        }
    }
    if overflow_owners {
        for c in 256..nc {
            let upk = country_weekly_upkeep(state, c);
            if upk > 0.0 {
                state.country_expense[c] += upk;
                state.country_treasury[c] -= upk;
            }
        }
    }

    // Annual compaction of abandoned records.
    if state.total_weeks % 52 == 0 && state.colonies.len() > 24 {
        state.colonies.retain(|col| col.active);
    }
}

/// Returns the best frontier ID for an AI nation to consider based on current market prices
/// and remaining slots — 100% unbiased (same logic for majors & minors!).
pub fn pick_ai_best_frontier(state: &SimState, c: usize, colonial_scarcity: f32) -> Option<(u8, u8)> {
    let col_law = state.country_laws[SimState::law_idx(c, 13)];
    let inst_lvl = state.country_institutions[c][4];
    let soft_cap = law_colonial_soft_cap(col_law, inst_lvl);
    let owned = country_active_charter_count(state, c);
    // AI stays within soft cap so minors don't bankrupt themselves with overextension.
    if owned >= soft_cap {
        return None;
    }
    let upk_now = country_weekly_upkeep(state, c);
    let inc = state.country_income[c].max(100.0);
    if upk_now > inc * 0.14 {
        return None;
    }
    let cu = c as u16;
    let mut used_arr = [0.0f32; COLONIAL_FRONTIER_COUNT];
    let mut owned_mask = 0u16;
    for col in &state.colonies {
        if !col.active || (col.frontier_id as usize) >= COLONIAL_FRONTIER_COUNT {
            continue;
        }
        let fi = col.frontier_id as usize;
        used_arr[fi] += tier_share(col.tier);
        if col.country_id == cu {
            owned_mask |= 1u16 << fi;
        }
    }
    let c_off = c * GOOD_COUNT;
    let gmask = state.country_good_mask[c];
    let mut best_score = 0.0f32;
    let mut best_f = None;
    let mut best_pol = COLONY_POLICY_SETTLER;
    for f in &FRONTIERS {
        let fi = f.id as usize;
        if (owned_mask & (1u16 << fi)) != 0 {
            continue;
        }
        if used_arr[fi] + tier_share(0) > f.capacity {
            continue;
        }
        let cost = founding_cost(state, c, f.id);
        if state.country_treasury[c] < cost * 2.2 {
            continue;
        }
        let mut val = 0.0f32;
        for &(g_id, y) in &f.goods {
            let g = g_id as usize;
            if g < 128 && (gmask & (1u128 << g)) == 0 {
                continue;
            }
            let ratio = (state.mkt_price[c_off + g] / crate::catalog::GOODS[g].base_price.max(1.0)).clamp(0.4, 2.0);
            val += y * ratio;
        }
        let has_chem = (state.country_tech_unlocked[c] & (1u32 << 7)) != 0;
        let clim_pen = if has_chem { f.climate_severity * 0.3 } else { f.climate_severity * 0.6 };
        let dist_pen = f.base_distance * 0.3;
        let scarcity_boost = 1.0 + colonial_scarcity * 0.85;
        let score = val * scarcity_boost * (1.0 - clim_pen * 0.35 - dist_pen * 0.25) / cost.max(1000.0);
        if score > best_score {
            best_score = score;
            best_f = Some(f.id);
            best_pol = if f.base_resistance >= 0.58 {
                COLONY_POLICY_PROTECTORATE
            } else if colonial_scarcity >= 0.35 {
                COLONY_POLICY_EXTRACTION
            } else {
                COLONY_POLICY_SETTLER
            };
        }
    }
    best_f.map(|fid| (fid, best_pol))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::engine::{load_full_bytes, save_full_bytes};

    #[test]
    fn equal_rules_let_minor_and_landlocked_charter_without_beating_major() {
        let mut st = SimState::new(6, 3, 1667);
        // Country 0: major coastal realm (3 states, ports, Colonial law 2, inst 3)
        for s in 0..3 {
            st.state_owner[s] = 0;
            st.state_coastal[s] = 1;
            st.state_harbor[s] = 0.8;
            st.bld_level[SimState::bld_idx(s, BLD_PORT_DOCK)] = 3.0;
        }
        st.country_laws[SimState::law_idx(0, 13)] = 2;
        st.country_institutions[0][4] = 3;
        st.country_treasury[0] = 80_000.0;

        // Country 1: minor coastal realm (1 state, Colonial law 1)
        st.state_owner[3] = 1;
        st.state_coastal[3] = 1;
        st.state_harbor[3] = 0.5;
        st.bld_level[SimState::bld_idx(3, BLD_PORT_DOCK)] = 1.0;
        st.country_laws[SimState::law_idx(1, 13)] = 1;
        st.country_institutions[1][4] = 0;
        st.country_treasury[1] = 20_000.0;

        // Country 2: landlocked minor (1 state, Continental Focus law 0)
        st.state_owner[4] = 2;
        st.state_coastal[4] = 0;
        st.country_laws[SimState::law_idx(2, 13)] = 0;
        st.country_institutions[2][4] = 0;
        st.country_treasury[2] = 20_000.0;

        // ALL three can launch a Survey under identical rules (exact same founding cost!)
        let c0 = found_charter(&mut st, 0, 0, COLONY_POLICY_SETTLER).expect("major found");
        let c1 = found_charter(&mut st, 1, 0, COLONY_POLICY_SETTLER).expect("minor coastal found");
        let c2 = found_charter(&mut st, 2, 0, COLONY_POLICY_PROTECTORATE).expect("landlocked minor found");
        assert!(c0 != c1 && c1 != c2);

        // Major scales faster via real capability (ports, admin, law)
        let (_, _, _, _, eff0) = country_access_profile(&st, 0);
        let (_, _, _, _, eff1) = country_access_profile(&st, 1);
        let (_, _, _, _, eff2) = country_access_profile(&st, 2);
        assert!(eff0 > eff1 && eff1 > eff2, "expected eff0 ({eff0}) > eff1 ({eff1}) > eff2 ({eff2})");

        // Verify V9K1 save/load round-trip preserves colonies cleanly
        let saved = save_full_bytes(&st);
        let mut loaded = SimState::new(6, 3, 1);
        load_full_bytes(&mut loaded, &saved).expect("load V9K1");
        assert_eq!(loaded.colonies.len(), 3);
        assert_eq!(loaded.colonies[1].country_id, 1);
        assert_eq!(loaded.colonies[2].policy, COLONY_POLICY_PROTECTORATE);
    }

    #[test]
    fn charter_upgrades_injects_real_colonial_goods_and_disputes_launch_play() {
        let mut st = SimState::new(4, 2, 42);
        st.state_owner[0] = 0;
        st.state_owner[1] = 1;
        st.state_coastal[0] = 1;
        st.state_coastal[1] = 1;
        st.country_good_mask[0] = u128::MAX;
        st.country_good_mask[1] = u128::MAX;
        st.country_laws[SimState::law_idx(0, 13)] = 2;
        st.country_laws[SimState::law_idx(1, 13)] = 2;
        st.country_treasury[0] = 50_000.0;
        st.country_treasury[1] = 50_000.0;

        let id0 = found_charter(&mut st, 0, 0, COLONY_POLICY_EXTRACTION).expect("c0 charter");
        let _id1 = found_charter(&mut st, 1, 0, COLONY_POLICY_SETTLER).expect("c1 charter");
        assert!(invest_charter(&mut st, 0, id0, 0));

        // Run weekly ticks until c0 upgrades to Tier 1 Trading Post
        for _ in 0..80 {
            tick_colonization_week(&mut st);
            if st.colonies[0].tier >= 1 {
                break;
            }
        }
        assert!(st.colonies[0].tier >= 1, "expected charter to promote to Trading Post");

        // Physical Sugarcane, Sugar & Cocoa supply enters owner's market immediately!
        let before_cane = st.mkt_supply[GOOD_SUGARCANE];
        let before_sugar = st.mkt_supply[GOOD_SUGAR];
        let before_cocoa = st.mkt_supply[GOOD_COCOA];
        inject_colonial_supply(&mut st);
        assert!(st.mkt_supply[GOOD_SUGARCANE] > before_cane, "Sugarcane must flow from Caribbean charter");
        assert!(st.mkt_supply[GOOD_SUGAR] > before_sugar, "Sugar must flow from Caribbean charter");
        assert!(st.mkt_supply[GOOD_COCOA] > before_cocoa, "Cocoa must flow from Caribbean charter");

        // Rival dispute launches a real Diplomatic Play with encoded frontier ID
        let pid = dispute_frontier_rival(&mut st, 0, 1, 0).expect("launch colonial dispute");
        let play = st.diplomatic_plays.iter().find(|p| p.id == pid).expect("play exists");
        assert_eq!(play.goal_kind, PLAY_GOAL_COLONIAL_DISPUTE);
        assert_eq!(play.goal_state_id, -1);
    }

    #[test]
    fn climate_tech_reduces_friction_and_overextension_scales_upkeep() {
        let mut st = SimState::new(2, 1, 7);
        st.state_owner[0] = 0;
        st.state_coastal[0] = 1;
        st.country_laws[SimState::law_idx(0, 13)] = 0; // soft cap = 1
        st.country_institutions[0][4] = 0;
        st.country_treasury[0] = 100_000.0;

        let _ = found_charter(&mut st, 0, 3, COLONY_POLICY_SETTLER).expect("first");
        let upk1 = country_weekly_upkeep(&st, 0);
        let _ = found_charter(&mut st, 0, 4, COLONY_POLICY_SETTLER).expect("second (over soft cap)");
        let upk2 = country_weekly_upkeep(&st, 0);
        assert!(upk2 > upk1 * 2.2, "expected overextension upkeep multiplier: upk1={upk1}, upk2={upk2}");

        // Unlock Industrial Chemistry (Tech 7) — cuts climate severity friction & boosts growth
        st.colonies[0].progress = 0.0;
        let saved = save_full_bytes(&st);
        let mut st_chem = SimState::new(2, 1, 7);
        load_full_bytes(&mut st_chem, &saved).expect("load st_chem");
        st_chem.country_tech_unlocked[0] |= 1u32 << 7;
        tick_colonization_week(&mut st);
        tick_colonization_week(&mut st_chem);
        assert!(st_chem.colonies[0].progress > st.colonies[0].progress, "Tech 7 should speed tropical charter growth");
    }
}
