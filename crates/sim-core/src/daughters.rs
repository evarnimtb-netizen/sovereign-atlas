//! Symmetric Daughter Countries & Colonial Charters subsystem.
//! Identical rules for EVERY polity on Earth (zero continent or country ID hardcoding).
//! Supports dynamic country creation up to `MAX_DYNAMIC_COUNTRIES = 512` (strictly inside `BitSet512`).

use std::collections::{HashSet, VecDeque};
use std::fmt::Write;

use crate::catalog::{
    good_mask_for_tech, GOODS, GOOD_COUNT, IG_COUNT, IG_DEFAULT_IDEOLOGY, LAW_CATEGORY_COUNT,
};
use crate::economy;
use crate::leaders;
use crate::logistics;
use crate::politics;
use crate::state::{
    Agreement, AgreementKind, AiMemory, BitSet512, EdgeKind, LawEnactment, Notification,
    PendingLawVote, SimState, ACTIVIST_COUNT, HISTORY_CAP, MAX_CABINET_ROLES, MAX_ENVOYS,
};
use crate::varn::{CulturePack, RegimeMode, Tier, VarnCountry};
use crate::warfare;

pub const MAX_DYNAMIC_COUNTRIES: usize = 512;

pub const TIER_CHARTER_COMPANY: u8 = 0;
pub const TIER_COLONY: u8 = 1;
pub const TIER_DOMINION: u8 = 2;
pub const TIER_PROTECTORATE: u8 = 3;
pub const TIER_RELEASE_INDEPENDENT: u8 = 4;

pub const ANNEX_MAX_LIBERTY: f32 = 30.0;
pub const ANNEX_MIN_AGE_WEEKS: u32 = 52;
pub const INDEPENDENCE_LIBERTY_THRESHOLD: f32 = 85.0;
pub const INDEPENDENCE_REQUIRED_WEEKS: u16 = 12;
pub const OVERSEAS_MIN_STATES: usize = 3;
pub const OVERSEAS_DISTANCE_KM: f32 = 2000.0;

#[derive(Clone, Debug)]
pub struct DaughterRecord {
    pub child_id: u16,
    pub parent_id: u16,
    pub tier: u8,
    pub liberty_desire: f32,
    pub high_liberty_weeks: u16,
    pub formed_week: u32,
    pub color_rgb: [u8; 3],
    pub name: String,
    pub active: bool,
}

#[derive(Clone, Debug)]
pub struct OverseasCluster {
    pub hub_state_id: u16,
    pub state_ids: Vec<u16>,
    pub disconnected_from_capital: bool,
    pub min_distance_km: f32,
    pub max_distance_km: f32,
    pub total_pop: f32,
    pub total_gdp: f32,
}

#[inline]
pub fn tier_tribute_rate(tier: u8) -> f32 {
    match tier {
        TIER_CHARTER_COMPANY => 0.30,
        TIER_COLONY => 0.20,
        TIER_DOMINION => 0.10,
        TIER_PROTECTORATE => 0.05,
        _ => 0.0,
    }
}

#[inline]
pub fn tier_base_liberty_drift(tier: u8) -> f32 {
    match tier {
        TIER_CHARTER_COMPANY => 0.25,
        TIER_COLONY => 0.18,
        TIER_DOMINION => 0.06,
        TIER_PROTECTORATE => 0.02,
        _ => 0.0,
    }
}

#[inline]
pub fn tier_name(tier: u8) -> &'static str {
    match tier {
        TIER_CHARTER_COMPANY => "Charter Company",
        TIER_COLONY => "Colony",
        TIER_DOMINION => "Dominion",
        TIER_PROTECTORATE => "Protectorate",
        TIER_RELEASE_INDEPENDENT => "Independent",
        _ => "Subject",
    }
}

#[inline]
pub fn tier_has_shared_market(tier: u8) -> bool {
    tier <= TIER_DOMINION
}

/// Centralized growth of EVERY per-country SoA `Vec` in `SimState` (including 2D matrices `relations`
/// and `history_*`). Guarantees zero index mismatch after dynamically adding daughter countries.
pub fn grow_country_arrays(state: &mut SimState, new_n_countries: usize) {
    let old_nc = state.n_countries;
    if new_n_countries <= old_nc {
        return;
    }
    let add = new_n_countries - old_nc;

    // 1D monument aggregates
    state.country_monument_prestige_pct.resize(new_n_countries, 0.0);
    state.country_monument_research_pct.resize(new_n_countries, 0.0);
    state.country_monument_authority_pct.resize(new_n_countries, 0.0);
    state.country_monument_trade_pct.resize(new_n_countries, 0.0);
    state.country_monument_mil_quality_pct.resize(new_n_countries, 0.0);
    state.country_monument_defense_pct.resize(new_n_countries, 0.0);

    // 1D country scalars
    state.country_capital_state.resize(new_n_countries, 0);
    state.country_treasury.resize(new_n_countries, 0.0);
    state.country_debt.resize(new_n_countries, 0.0);
    state.country_credit_limit.resize(new_n_countries, 25_000.0);
    state.country_interest_rate.resize(new_n_countries, 0.05);
    state.country_income.resize(new_n_countries, 0.0);
    state.country_expense.resize(new_n_countries, 0.0);
    state.country_gdp.resize(new_n_countries, 0.0);
    state.country_pop.resize(new_n_countries, 0.0);
    state.country_sol.resize(new_n_countries, 8.0);
    state.country_literacy.resize(new_n_countries, 0.25);
    state.country_avg_access.resize(new_n_countries, 0.75);
    state.country_ship_cost.resize(new_n_countries, 1.0);
    state.country_legitimacy.resize(new_n_countries, 0.65);
    state.country_authority.resize(new_n_countries, 100.0);
    state.country_bureaucracy.resize(new_n_countries, 100.0);
    state.country_innovation.resize(new_n_countries, 1.0);
    state.country_tech_level.resize(new_n_countries, 0);
    state.country_tech_progress.resize(new_n_countries, 0.0);
    state.country_active_tech.resize(new_n_countries, -1);
    state.country_tech_unlocked.resize(new_n_countries, 0);
    state.country_tech_pts.resize(new_n_countries, 0.0);

    // 2D relations matrix: old_nc x old_nc -> new_nc x new_nc
    let mut new_rel = vec![0.0f32; new_n_countries * new_n_countries];
    for r in 0..old_nc {
        let src_start = r * old_nc;
        let dst_start = r * new_n_countries;
        if src_start + old_nc <= state.relations.len() {
            new_rel[dst_start..dst_start + old_nc]
                .copy_from_slice(&state.relations[src_start..src_start + old_nc]);
        }
    }
    state.relations = new_rel;

    state.rival_mask.resize(new_n_countries, BitSet512::ZERO);
    state.country_prestige.resize(new_n_countries, 10.0);
    state.country_inflation.resize(new_n_countries, 0.01);
    state.country_investment_pool.resize(new_n_countries, 500.0);
    state.country_construction_pts.resize(new_n_countries, 6.0);
    state.country_military_power.resize(new_n_countries, 10.0);
    state.country_tax_rate.resize(new_n_countries, 0.22);
    state.country_tariff_level.resize(new_n_countries, 0.14);
    state.country_admin_scale.resize(new_n_countries, 1.0);
    state.country_military_scale.resize(new_n_countries, 1.0);
    state.country_infra_scale.resize(new_n_countries, 1.0);
    state.country_good_mask.resize(new_n_countries, good_mask_for_tech(0));
    state.country_consumption_income.resize(new_n_countries, 0.0);
    state.country_bankrupt_week.resize(new_n_countries, 0);
    state.country_mil_manpower.resize(new_n_countries, 1.0);
    state.country_mobilized.resize(new_n_countries, 0);
    state.country_mob_progress.resize(new_n_countries, 0.0);
    state.country_mil_quality.resize(new_n_countries, 1.0);
    state.country_mil_supply.resize(new_n_countries, 1.0);
    state.country_auto_mask.resize(new_n_countries, 0);
    state.country_fx_reserve.resize(new_n_countries, 1_000.0);
    state.country_fx_weekly_net.resize(new_n_countries, 0.0);
    state.country_plan_mat_cov.resize(new_n_countries, 1.0);
    state.country_comeback_weeks.resize(new_n_countries, 0);
    state.ai_memory.resize(new_n_countries, AiMemory::default());

    state.country_laws.resize(new_n_countries * LAW_CATEGORY_COUNT, 0);
    state.country_institutions.resize(new_n_countries, [1, 1, 1, 0, 0]);
    state.country_name_culture.resize(new_n_countries, 0);
    state.country_enactments.resize(new_n_countries, LawEnactment::default());
    state.country_votes.resize(new_n_countries, PendingLawVote::default());
    state.law_change_cooldown.resize(new_n_countries * LAW_CATEGORY_COUNT, 0);
    state.country_cabinet.resize(new_n_countries, [-1; MAX_CABINET_ROLES]);
    state.envoy_tasks.resize(new_n_countries, [0u8; MAX_ENVOYS]);
    state.envoy_targets.resize(new_n_countries, [-1i16; MAX_ENVOYS]);
    state.envoy_monthly_delta.resize(new_n_countries, [0.0f32; MAX_ENVOYS]);

    // Interest groups
    let old_igs = old_nc * IG_COUNT;
    let new_igs = new_n_countries * IG_COUNT;
    state.ig_clout.resize(new_igs, 1.0 / IG_COUNT as f32);
    state.ig_approval.resize(new_igs, 0.1);
    state.ig_in_gov.resize(new_igs, 0);
    state.ig_marginalized.resize(new_igs, 0);
    state.ig_ideology.resize(new_igs, 0);
    state.ig_leader_id.resize(new_igs, -1);
    state.ig_stance.resize(new_igs, 0);
    for c in old_nc..new_n_countries {
        for ig in 0..IG_COUNT {
            let idx = c * IG_COUNT + ig;
            state.ig_ideology[idx] = IG_DEFAULT_IDEOLOGY[ig];
            state.ig_in_gov[idx] = if ig == 0 || ig == 7 { 1 } else { 0 };
            state.ig_clout[idx] = match ig {
                0 => 0.28,
                5 => 0.20,
                7 => 0.14,
                4 => 0.12,
                6 => 0.10,
                3 => 0.08,
                1 => 0.05,
                _ => 0.03,
            };
        }
    }
    let _ = old_igs;

    // Political activists
    let new_act = new_n_countries * ACTIVIST_COUNT;
    state.activist_stance.resize(new_act, 0);
    state.activist_support.resize(new_act, 0.14);
    state.activist_radicalism.resize(new_act, 0.08);
    let act_defaults = [0.22f32, 0.18, 0.16, 0.12, 0.20, 0.15];
    for c in old_nc..new_n_countries {
        for m in 0..ACTIVIST_COUNT {
            state.activist_support[c * ACTIVIST_COUNT + m] = act_defaults[m];
        }
    }

    // Varn political world
    let seed = state.varn.seed;
    while state.varn.countries.len() < new_n_countries {
        let id = state.varn.countries.len() as u32;
        state.varn.countries.push(VarnCountry::new(
            seed,
            id,
            Tier::Standard,
            RegimeMode::Constitutional,
            CulturePack::WesternCentral,
        ));
    }

    // Markets
    let new_mkt = new_n_countries * GOOD_COUNT;
    state.mkt_supply.resize(new_mkt, 0.0);
    state.mkt_demand.resize(new_mkt, 0.0);
    state.mkt_price.resize(new_mkt, 0.0);
    state.mkt_prev_price.resize(new_mkt, 0.0);
    state.mkt_stockpile.resize(new_mkt, 50.0);
    state.mkt_tariff.resize(new_mkt, 0.12);
    state.mkt_export_tariff.resize(new_mkt, 0.0);
    state.mkt_imported.resize(new_mkt, 0.0);
    state.mkt_exported.resize(new_mkt, 0.0);
    state.mkt_consumption_tax.resize(new_mkt, 0.0);
    for c in old_nc..new_n_countries {
        for g in 0..GOOD_COUNT {
            let idx = c * GOOD_COUNT + g;
            state.mkt_price[idx] = GOODS[g].base_price;
            state.mkt_prev_price[idx] = GOODS[g].base_price;
        }
    }
    state.country_tariff_collected.resize(new_n_countries, 0.0);

    // 2D History ring matrices: HISTORY_CAP * old_nc -> HISTORY_CAP * new_nc
    let remap_history = |old: &Vec<f32>| -> Vec<f32> {
        let mut next = vec![0.0f32; HISTORY_CAP * new_n_countries];
        for t in 0..HISTORY_CAP {
            let src = t * old_nc;
            let dst = t * new_n_countries;
            if src + old_nc <= old.len() {
                next[dst..dst + old_nc].copy_from_slice(&old[src..src + old_nc]);
            }
        }
        next
    };
    state.history_gdp = remap_history(&state.history_gdp);
    state.history_pop = remap_history(&state.history_pop);
    state.history_sol = remap_history(&state.history_sol);
    state.history_treasury = remap_history(&state.history_treasury);
    state.gov_mech.resize(new_n_countries, crate::state::GovMechState::default());

    let _ = add;
    state.n_countries = new_n_countries;
}

/// Debug/test assertion verifying EVERY per-country SoA Vec matches `state.n_countries`.
pub fn assert_country_array_lengths(state: &SimState) {
    let nc = state.n_countries;
    assert_eq!(state.country_monument_prestige_pct.len(), nc);
    assert_eq!(state.country_monument_research_pct.len(), nc);
    assert_eq!(state.country_monument_authority_pct.len(), nc);
    assert_eq!(state.country_monument_trade_pct.len(), nc);
    assert_eq!(state.country_monument_mil_quality_pct.len(), nc);
    assert_eq!(state.country_monument_defense_pct.len(), nc);
    assert_eq!(state.country_capital_state.len(), nc);
    assert_eq!(state.country_treasury.len(), nc);
    assert_eq!(state.country_debt.len(), nc);
    assert_eq!(state.country_credit_limit.len(), nc);
    assert_eq!(state.country_interest_rate.len(), nc);
    assert_eq!(state.country_income.len(), nc);
    assert_eq!(state.country_expense.len(), nc);
    assert_eq!(state.country_gdp.len(), nc);
    assert_eq!(state.country_pop.len(), nc);
    assert_eq!(state.country_sol.len(), nc);
    assert_eq!(state.country_literacy.len(), nc);
    assert_eq!(state.country_avg_access.len(), nc);
    assert_eq!(state.country_ship_cost.len(), nc);
    assert_eq!(state.country_legitimacy.len(), nc);
    assert_eq!(state.country_authority.len(), nc);
    assert_eq!(state.country_bureaucracy.len(), nc);
    assert_eq!(state.country_innovation.len(), nc);
    assert_eq!(state.country_tech_level.len(), nc);
    assert_eq!(state.country_tech_progress.len(), nc);
    assert_eq!(state.country_active_tech.len(), nc);
    assert_eq!(state.country_tech_unlocked.len(), nc);
    assert_eq!(state.country_tech_pts.len(), nc);
    assert_eq!(state.relations.len(), nc * nc);
    assert_eq!(state.rival_mask.len(), nc);
    assert_eq!(state.country_prestige.len(), nc);
    assert_eq!(state.country_inflation.len(), nc);
    assert_eq!(state.country_investment_pool.len(), nc);
    assert_eq!(state.country_construction_pts.len(), nc);
    assert_eq!(state.country_military_power.len(), nc);
    assert_eq!(state.country_tax_rate.len(), nc);
    assert_eq!(state.country_tariff_level.len(), nc);
    assert_eq!(state.country_admin_scale.len(), nc);
    assert_eq!(state.country_military_scale.len(), nc);
    assert_eq!(state.country_infra_scale.len(), nc);
    assert_eq!(state.country_good_mask.len(), nc);
    assert_eq!(state.country_consumption_income.len(), nc);
    assert_eq!(state.country_bankrupt_week.len(), nc);
    assert_eq!(state.country_mil_manpower.len(), nc);
    assert_eq!(state.country_mobilized.len(), nc);
    assert_eq!(state.country_mob_progress.len(), nc);
    assert_eq!(state.country_mil_quality.len(), nc);
    assert_eq!(state.country_mil_supply.len(), nc);
    assert_eq!(state.country_auto_mask.len(), nc);
    assert_eq!(state.country_fx_reserve.len(), nc);
    assert_eq!(state.country_fx_weekly_net.len(), nc);
    assert_eq!(state.country_plan_mat_cov.len(), nc);
    assert_eq!(state.country_comeback_weeks.len(), nc);
    assert_eq!(state.ai_memory.len(), nc);
    assert_eq!(state.country_laws.len(), nc * LAW_CATEGORY_COUNT);
    assert_eq!(state.country_institutions.len(), nc);
    assert_eq!(state.country_name_culture.len(), nc);
    assert_eq!(state.country_enactments.len(), nc);
    assert_eq!(state.country_votes.len(), nc);
    assert_eq!(state.law_change_cooldown.len(), nc * LAW_CATEGORY_COUNT);
    assert_eq!(state.country_cabinet.len(), nc);
    assert_eq!(state.envoy_tasks.len(), nc);
    assert_eq!(state.envoy_targets.len(), nc);
    assert_eq!(state.envoy_monthly_delta.len(), nc);
    assert_eq!(state.ig_clout.len(), nc * IG_COUNT);
    assert_eq!(state.ig_approval.len(), nc * IG_COUNT);
    assert_eq!(state.ig_in_gov.len(), nc * IG_COUNT);
    assert_eq!(state.ig_marginalized.len(), nc * IG_COUNT);
    assert_eq!(state.ig_ideology.len(), nc * IG_COUNT);
    assert_eq!(state.ig_leader_id.len(), nc * IG_COUNT);
    assert_eq!(state.ig_stance.len(), nc * IG_COUNT);
    assert_eq!(state.activist_stance.len(), nc * ACTIVIST_COUNT);
    assert_eq!(state.activist_support.len(), nc * ACTIVIST_COUNT);
    assert_eq!(state.activist_radicalism.len(), nc * ACTIVIST_COUNT);
    assert_eq!(state.varn.countries.len(), nc);
    assert_eq!(state.mkt_supply.len(), nc * GOOD_COUNT);
    assert_eq!(state.mkt_demand.len(), nc * GOOD_COUNT);
    assert_eq!(state.mkt_price.len(), nc * GOOD_COUNT);
    assert_eq!(state.mkt_prev_price.len(), nc * GOOD_COUNT);
    assert_eq!(state.mkt_stockpile.len(), nc * GOOD_COUNT);
    assert_eq!(state.mkt_tariff.len(), nc * GOOD_COUNT);
    assert_eq!(state.mkt_export_tariff.len(), nc * GOOD_COUNT);
    assert_eq!(state.mkt_imported.len(), nc * GOOD_COUNT);
    assert_eq!(state.mkt_exported.len(), nc * GOOD_COUNT);
    assert_eq!(state.mkt_consumption_tax.len(), nc * GOOD_COUNT);
    assert_eq!(state.country_tariff_collected.len(), nc);
    assert_eq!(state.history_gdp.len(), HISTORY_CAP * nc);
    assert_eq!(state.history_pop.len(), HISTORY_CAP * nc);
    assert_eq!(state.history_sol.len(), HISTORY_CAP * nc);
    assert_eq!(state.history_treasury.len(), HISTORY_CAP * nc);
    assert_eq!(state.gov_mech.len(), nc);
}

fn ensure_agreement(state: &mut SimState, a: u16, b: u16, kind: AgreementKind) {
    if !state.agreements.iter().any(|ag| {
        ag.active
            && ag.kind == kind
            && ((ag.country_a == a && ag.country_b == b)
                || (ag.country_a == b && ag.country_b == a))
    }) {
        state.agreements.push(Agreement {
            country_a: a,
            country_b: b,
            kind,
            active: true,
            started_week: state.total_weeks,
        });
    }
}

fn remove_agreement(state: &mut SimState, a: u16, b: u16, kind: AgreementKind) {
    for ag in &mut state.agreements {
        if ag.active
            && ag.kind == kind
            && ((ag.country_a == a && ag.country_b == b)
                || (ag.country_a == b && ag.country_b == a))
        {
            ag.active = false;
        }
    }
    state.agreements.retain(|ag| ag.active);
}

/// Deterministic derived color RGB for a daughter country (parent hue shifted by index & tier).
pub fn derive_daughter_rgb(parent_id: usize, daughter_idx: usize, tier: u8) -> [u8; 3] {
    // Deterministic hue angle from parent_id (zero hardcoded real country palettes)
    let mut h = ((parent_id as u32).wrapping_mul(2654435761) % 360) as f32;
    let shift = ((daughter_idx % 7) as f32 * 13.0) + (tier as f32 * 7.0);
    h = (h + shift) % 360.0;
    let s = (0.44 + (tier as f32) * 0.04).clamp(0.32, 0.65);
    let l = (0.50 + ((daughter_idx % 3) as f32 - 1.0) * 0.06).clamp(0.36, 0.68);
    hsl_to_rgb(h, s, l)
}

fn hsl_to_rgb(h: f32, s: f32, l: f32) -> [u8; 3] {
    let c = (1.0 - (2.0 * l - 1.0).abs()) * s;
    let hp = (h % 360.0) / 60.0;
    let x = c * (1.0 - ((hp % 2.0) - 1.0).abs());
    let (r1, g1, b1) = if hp < 1.0 {
        (c, x, 0.0)
    } else if hp < 2.0 {
        (x, c, 0.0)
    } else if hp < 3.0 {
        (0.0, c, x)
    } else if hp < 4.0 {
        (0.0, x, c)
    } else if hp < 5.0 {
        (x, 0.0, c)
    } else {
        (c, 0.0, x)
    };
    let m = l - c * 0.5;
    [
        ((r1 + m) * 255.0).round().clamp(0.0, 255.0) as u8,
        ((g1 + m) * 255.0).round().clamp(0.0, 255.0) as u8,
        ((b1 + m) * 255.0).round().clamp(0.0, 255.0) as u8,
    ]
}

fn auto_daughter_name(hub_state_id: usize, daughter_idx: usize, tier: u8) -> String {
    let ord = daughter_idx + 1;
    match tier {
        TIER_CHARTER_COMPANY => format!("Frontier {} Company", hub_state_id + 1),
        TIER_COLONY => format!("New Charter #{}", ord),
        TIER_DOMINION => format!("Province {} Dominion", hub_state_id + 1),
        TIER_PROTECTORATE => format!("Province {} Protectorate", hub_state_id + 1),
        _ => format!("Free Republic #{}", ord),
    }
}

/// Spawns a new dynamic Daughter Country out of `parent_id`'s owned non-capital `state_ids`.
pub fn spawn_daughter_country(
    state: &mut SimState,
    parent_id: usize,
    state_ids: &[usize],
    tier: u8,
    custom_name: Option<&str>,
) -> Result<u16, &'static str> {
    if state.n_countries >= MAX_DYNAMIC_COUNTRIES {
        return Err("Maximum dynamic country capacity (512) reached");
    }
    if parent_id >= state.n_countries {
        return Err("Invalid parent country");
    }
    if tier > TIER_PROTECTORATE {
        return Err("Invalid subject tier (must be 0..=3)");
    }
    if state_ids.is_empty() {
        return Err("Select at least one non-capital state");
    }

    let parent_cap = state.country_capital_state[parent_id] as usize;
    let mut owned_total = 0usize;
    for s in 0..state.n_states {
        if state.state_owner[s] == parent_id as i32 {
            owned_total += 1;
        }
    }

    let mut unique: Vec<usize> = Vec::with_capacity(state_ids.len());
    let mut seen = HashSet::with_capacity(state_ids.len());
    for &sid in state_ids {
        if sid >= state.n_states {
            return Err("State ID out of range");
        }
        if !seen.insert(sid) {
            continue;
        }
        if state.state_owner[sid] != parent_id as i32 {
            return Err("All chartered states must be owned by parent country");
        }
        if sid == parent_cap {
            return Err("Cannot charter the parent's capital state");
        }
        unique.push(sid);
    }

    if unique.is_empty() {
        return Err("No valid states selected");
    }
    if owned_total <= unique.len() {
        return Err("Parent must retain at least one state");
    }

    // Pick highest GDP (tie-break: pop) state as the daughter's capital.
    let mut hub_sid = unique[0];
    let mut best_score = -1.0f32;
    for &sid in &unique {
        let sc = state.state_gdp[sid].max(0.0) + state.state_pop_total[sid].max(0.0) * 0.001;
        if sc > best_score {
            best_score = sc;
            hub_sid = sid;
        }
    }

    let child_id = state.n_countries;
    let daughter_idx = state
        .daughters
        .iter()
        .filter(|d| d.parent_id as usize == parent_id)
        .count();

    grow_country_arrays(state, child_id + 1);

    // Copy baseline institutional, legal, tech, and market configuration from parent
    state.country_capital_state[child_id] = hub_sid as u16;
    state.country_tech_level[child_id] = state.country_tech_level[parent_id];
    state.country_tech_unlocked[child_id] = state.country_tech_unlocked[parent_id];
    state.country_good_mask[child_id] = state.country_good_mask[parent_id];
    state.country_tax_rate[child_id] = state.country_tax_rate[parent_id];
    state.country_tariff_level[child_id] = state.country_tariff_level[parent_id];
    state.country_admin_scale[child_id] = state.country_admin_scale[parent_id];
    state.country_military_scale[child_id] = 0.85;
    state.country_infra_scale[child_id] = state.country_infra_scale[parent_id];
    state.country_institutions[child_id] = state.country_institutions[parent_id];
    state.country_name_culture[child_id] = state.country_name_culture[parent_id];
    state.country_literacy[child_id] = state.country_literacy[parent_id];
    state.country_sol[child_id] = state.country_sol[parent_id];
    state.country_credit_limit[child_id] =
        (state.country_credit_limit[parent_id] * 0.15).max(15_000.0);

    for cat in 0..LAW_CATEGORY_COUNT {
        let l = state.country_laws[SimState::law_idx(parent_id, cat)];
        state.country_laws[SimState::law_idx(child_id, cat)] = l;
    }
    for g in 0..GOOD_COUNT {
        let p_idx = SimState::mkt_idx(parent_id, g);
        let c_idx = SimState::mkt_idx(child_id, g);
        state.mkt_price[c_idx] = state.mkt_price[p_idx];
        state.mkt_prev_price[c_idx] = state.mkt_prev_price[p_idx];
        state.mkt_tariff[c_idx] = state.mkt_tariff[p_idx];
        state.mkt_export_tariff[c_idx] = state.mkt_export_tariff[p_idx];
        state.mkt_consumption_tax[c_idx] = state.mkt_consumption_tax[p_idx];
    }

    // Inherit parent Varn culture & regime cleanly
    let parent_culture = state.varn.countries[parent_id].culture;
    let parent_regime = state.varn.countries[parent_id].regime;
    state.varn.set_culture(child_id, parent_culture);
    state.varn.set_regime(child_id, parent_regime);

    // Starting treasury split: 15% of parent per state share, capped at 25% of parent treasury
    let share_frac = (unique.len() as f32 / owned_total as f32).clamp(0.01, 0.90);
    let parent_cash = state.country_treasury[parent_id].max(0.0);
    let transfer = (parent_cash * 0.15 * (1.0 + share_frac * 3.0))
        .min(parent_cash * 0.25)
        .max(0.0);
    state.country_treasury[parent_id] -= transfer;
    state.country_treasury[child_id] = transfer.max(500.0);
    state.country_investment_pool[child_id] =
        (state.country_investment_pool[parent_id] * share_frac * 0.5).max(250.0);

    // Transfer state ownership & reset occupation
    for &sid in &unique {
        state.state_owner[sid] = child_id as i32;
        state.state_occupied_by[sid] = -1;
        state.state_control[sid] = 0.85;
    }

    // Diplomatic links & warm starting relation
    warfare::modify_relation(state, parent_id, child_id, 65.0);
    ensure_agreement(state, parent_id as u16, child_id as u16, AgreementKind::DefensivePact);
    if tier_has_shared_market(tier) {
        ensure_agreement(state, parent_id as u16, child_id as u16, AgreementKind::CustomsUnion);
    }

    // Ensure ruler & cabinet exist for the new polity
    leaders::ensure_country_leadership(state);

    // Build clean DaughterRecord
    let color_rgb = derive_daughter_rgb(parent_id, daughter_idx, tier);
    let cleaned_name = custom_name
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .map(|s| s.chars().take(48).collect::<String>())
        .unwrap_or_else(|| auto_daughter_name(hub_sid, daughter_idx, tier));

    let init_liberty = match tier {
        TIER_CHARTER_COMPANY => 18.0,
        TIER_COLONY => 14.0,
        TIER_DOMINION => 8.0,
        TIER_PROTECTORATE => 5.0,
        _ => 0.0,
    };

    state.daughters.push(DaughterRecord {
        child_id: child_id as u16,
        parent_id: parent_id as u16,
        tier,
        liberty_desire: init_liberty,
        high_liberty_weeks: 0,
        formed_week: state.total_weeks,
        color_rgb,
        name: cleaned_name,
        active: true,
    });

    // Record Chronicle & notification
    warfare::push_chronicle(
        state,
        warfare::CHRON_DAUGHTER_CREATED,
        parent_id as i16,
        child_id as i16,
        tier as i32,
    );
    let d_name = state.daughters.last().map(|d| d.name.clone()).unwrap_or_default();
    state.push_world_news(
        crate::state::NEWS_DAUGHTER_FOUNDED,
        parent_id as i16,
        child_id as i16,
        hub_sid as i16,
        1.0,
        format!("{} Chartered", d_name),
        format!("Realm #{} established a new {} polity.", parent_id + 1, tier_name(tier)),
    );
    let nid = state.alloc_id();
    state.notifications.push(Notification {
        id: nid,
        week: state.total_weeks,
        severity: 0,
        code: 240,
        country_id: child_id as i16,
        state_id: hub_sid as i16,
    });

    // Invalidate all scratch caches so next tick resizes cleanly
    logistics::invalidate_cache();
    economy::invalidate_scratch();
    politics::invalidate_scratch();
    warfare::invalidate_scratch();
    state.logistics_dirty = true;
    economy::recompute_aggregates(state);
    state.export_version = state.export_version.wrapping_add(1);

    Ok(child_id as u16)
}

/// Changes a daughter country's subject tier (`0..=3`), or releases it independent (`tier == 4`).
pub fn set_daughter_tier(
    state: &mut SimState,
    parent_id: usize,
    child_id: usize,
    tier: u8,
) -> Result<(), &'static str> {
    if tier > TIER_RELEASE_INDEPENDENT {
        return Err("Invalid tier");
    }
    let Some(idx) = state
        .daughters
        .iter()
        .position(|d| d.active && d.parent_id as usize == parent_id && d.child_id as usize == child_id)
    else {
        return Err("Active daughter relationship not found");
    };

    if tier == TIER_RELEASE_INDEPENDENT {
        state.daughters[idx].tier = TIER_RELEASE_INDEPENDENT;
        state.daughters[idx].active = false;
        state.daughters[idx].high_liberty_weeks = 0;
        remove_agreement(state, parent_id as u16, child_id as u16, AgreementKind::CustomsUnion);
        remove_agreement(state, parent_id as u16, child_id as u16, AgreementKind::DefensivePact);
        let cur_rel = warfare::get_relation(state, parent_id, child_id);
        let target_delta = (90.0 - cur_rel).clamp(0.0, 25.0);
        warfare::modify_relation(state, parent_id, child_id, target_delta);
        warfare::push_chronicle(
            state,
            warfare::CHRON_DAUGHTER_RELEASED,
            parent_id as i16,
            child_id as i16,
            0,
        );
        let d_name = state.daughters[idx].name.clone();
        state.push_world_news(
            crate::state::NEWS_DAUGHTER_INDEPENDENT,
            child_id as i16,
            parent_id as i16,
            state.country_capital_state.get(child_id).copied().unwrap_or(0) as i16,
            1.0,
            format!("{} Gains Independence", d_name),
            format!("Former subject of Realm #{} is now fully sovereign.", parent_id + 1),
        );
        state.logistics_dirty = true;
        state.export_version = state.export_version.wrapping_add(1);
        return Ok(());
    }

    let old_tier = state.daughters[idx].tier;
    state.daughters[idx].tier = tier;
    if tier > old_tier {
        state.daughters[idx].liberty_desire = (state.daughters[idx].liberty_desire - 10.0).max(0.0);
    } else if tier < old_tier {
        state.daughters[idx].liberty_desire = (state.daughters[idx].liberty_desire + 15.0).min(100.0);
    }

    ensure_agreement(state, parent_id as u16, child_id as u16, AgreementKind::DefensivePact);
    if tier_has_shared_market(tier) {
        ensure_agreement(state, parent_id as u16, child_id as u16, AgreementKind::CustomsUnion);
    } else {
        remove_agreement(state, parent_id as u16, child_id as u16, AgreementKind::CustomsUnion);
    }

    state.logistics_dirty = true;
    state.export_version = state.export_version.wrapping_add(1);
    Ok(())
}

/// Annexes a loyal daughter country back into its parent (requires `liberty_desire < 30` and `age >= 52w`).
pub fn annex_daughter(
    state: &mut SimState,
    parent_id: usize,
    child_id: usize,
) -> Result<(), &'static str> {
    let Some(idx) = state
        .daughters
        .iter()
        .position(|d| d.active && d.parent_id as usize == parent_id && d.child_id as usize == child_id)
    else {
        return Err("Active daughter relationship not found");
    };

    let age = state.total_weeks.saturating_sub(state.daughters[idx].formed_week);
    if age < ANNEX_MIN_AGE_WEEKS {
        return Err("Must remain a subject for at least 52 weeks before annexation");
    }
    if state.daughters[idx].liberty_desire >= ANNEX_MAX_LIBERTY {
        return Err("Liberty desire must be below 30 to annex");
    }
    if warfare::are_countries_at_war(state, parent_id as u16, child_id as u16) {
        return Err("Cannot annex while at war");
    }

    // Transfer all states owned by child back to parent
    for s in 0..state.n_states {
        if state.state_owner[s] == child_id as i32 {
            state.state_owner[s] = parent_id as i32;
            state.state_occupied_by[s] = -1;
            state.state_control[s] = 0.72;
        }
    }

    // Merge treasury & debt
    if child_id < state.n_countries && parent_id < state.n_countries {
        let child_cash = state.country_treasury[child_id].max(0.0);
        state.country_treasury[parent_id] += child_cash;
        state.country_treasury[child_id] = 0.0;
        state.country_debt[parent_id] += state.country_debt[child_id];
        state.country_debt[child_id] = 0.0;
    }

    // End subject links & agreements involving child
    for ag in &mut state.agreements {
        if ag.country_a as usize == child_id || ag.country_b as usize == child_id {
            ag.active = false;
        }
    }
    state.agreements.retain(|ag| ag.active);

    state.daughters[idx].active = false;
    state.daughters[idx].tier = TIER_RELEASE_INDEPENDENT;

    warfare::push_chronicle(
        state,
        warfare::CHRON_DAUGHTER_ANNEXED,
        parent_id as i16,
        child_id as i16,
        0,
    );

    logistics::invalidate_cache();
    economy::invalidate_scratch();
    politics::invalidate_scratch();
    warfare::invalidate_scratch();
    state.logistics_dirty = true;
    economy::recompute_aggregates(state);
    state.export_version = state.export_version.wrapping_add(1);
    Ok(())
}

/// Called from `warfare::offer_peace` when an Independence War ends.
/// Child victory OR white peace frees the daughter cleanly!
pub fn on_independence_peace(
    state: &mut SimState,
    attacker_id: u16,
    defender_id: u16,
    winner_id: Option<u16>,
    white_peace: bool,
) {
    let freed = white_peace || winner_id == Some(attacker_id);
    if !freed {
        // Parent defeated the rebellion: lower liberty desire for a cooling period
        if let Some(d) = state
            .daughters
            .iter_mut()
            .find(|d| d.active && d.child_id == attacker_id && d.parent_id == defender_id)
        {
            d.liberty_desire = (d.liberty_desire - 35.0).max(15.0);
            d.high_liberty_weeks = 0;
        }
        return;
    }
    let _ = set_daughter_tier(
        state,
        defender_id as usize,
        attacker_id as usize,
        TIER_RELEASE_INDEPENDENT,
    );
}

/// Computes shortest graph distance (km) from `start_state` across ALL edges (or land-only).
fn bfs_distances_from(state: &SimState, start_state: usize, land_only: bool, owner_filter: Option<i32>) -> Vec<f32> {
    let ns = state.n_states;
    let mut dist = vec![f32::INFINITY; ns];
    if start_state >= ns {
        return dist;
    }
    dist[start_state] = 0.0;
    let mut queue = VecDeque::new();
    queue.push_back(start_state);

    // Simple bounded Dijkstra-like relaxation via VecDeque (graph is small: <= 2000 states)
    while let Some(u) = queue.pop_front() {
        let du = dist[u];
        let start = state.adj_offset[u];
        let end = state.adj_offset[u + 1];
        for k in start..end {
            let v = state.adj_neighbors[k] as usize;
            if v >= ns {
                continue;
            }
            if let Some(owner) = owner_filter {
                if state.state_owner[v] != owner {
                    continue;
                }
            }
            let e = state.edges[state.adj_edge_idx[k]];
            if land_only && matches!(e.kind, EdgeKind::Sea | EdgeKind::Strait) {
                continue;
            }
            let nd = du + e.distance_km.max(1.0);
            if nd < dist[v] {
                dist[v] = nd;
                queue.push_back(v);
            }
        }
    }
    dist
}

/// Symmetric overseas-cluster detection (zero continent or country ID hardcoding!).
/// Returns clusters of `>= 3` owned non-capital states disconnected by land from capital
/// OR at graph distance `>= 2,000 km` from capital.
pub fn detect_overseas_clusters(state: &SimState, country_id: usize) -> Vec<OverseasCluster> {
    if country_id >= state.n_countries || state.n_states == 0 {
        return Vec::new();
    }
    let cap = state.country_capital_state[country_id] as usize;
    let owner_i = country_id as i32;

    let land_reach = bfs_distances_from(state, cap, true, Some(owner_i));
    let any_dist = bfs_distances_from(state, cap, false, None);

    let mut qualifying = Vec::new();
    for s in 0..state.n_states {
        if s == cap || state.state_owner[s] != owner_i {
            continue;
        }
        let disconnected = !land_reach[s].is_finite();
        let d_km = if any_dist[s].is_finite() { any_dist[s] } else { 9_999.0 };
        if disconnected || d_km >= OVERSEAS_DISTANCE_KM {
            qualifying.push(s);
        }
    }

    if qualifying.len() < OVERSEAS_MIN_STATES {
        return Vec::new();
    }

    let qual_set: HashSet<usize> = qualifying.iter().copied().collect();
    let mut visited: HashSet<usize> = HashSet::new();
    let mut clusters: Vec<OverseasCluster> = Vec::new();

    for &seed in &qualifying {
        if !visited.insert(seed) {
            continue;
        }
        let mut comp = vec![seed];
        let mut q = VecDeque::new();
        q.push_back(seed);
        while let Some(u) = q.pop_front() {
            let start = state.adj_offset[u];
            let end = state.adj_offset[u + 1];
            for k in start..end {
                let v = state.adj_neighbors[k] as usize;
                if qual_set.contains(&v) && visited.insert(v) {
                    comp.push(v);
                    q.push_back(v);
                }
            }
        }
        if comp.len() >= OVERSEAS_MIN_STATES {
            clusters.push(build_cluster_meta(state, comp, &land_reach, &any_dist));
        }
    }

    // If scattered island enclaves weren't mutually adjacent, still surface a single combined overseas suggestion
    if clusters.is_empty() && qualifying.len() >= OVERSEAS_MIN_STATES {
        clusters.push(build_cluster_meta(state, qualifying, &land_reach, &any_dist));
    }

    clusters
}

fn build_cluster_meta(
    state: &SimState,
    mut comp: Vec<usize>,
    land_reach: &[f32],
    any_dist: &[f32],
) -> OverseasCluster {
    comp.sort_unstable();
    let mut hub = comp[0];
    let mut best_sc = -1.0f32;
    let mut disconnected = false;
    let mut min_d = f32::INFINITY;
    let mut max_d = 0.0f32;
    let mut total_pop = 0.0f32;
    let mut total_gdp = 0.0f32;
    for &s in &comp {
        if !land_reach[s].is_finite() {
            disconnected = true;
        }
        let d = if any_dist[s].is_finite() { any_dist[s] } else { 3_500.0 };
        if d < min_d { min_d = d; }
        if d > max_d { max_d = d; }
        total_pop += state.state_pop_total[s].max(0.0);
        total_gdp += state.state_gdp[s].max(0.0);
        let sc = state.state_gdp[s].max(0.0) + state.state_pop_total[s].max(0.0) * 0.001;
        if sc > best_sc {
            best_sc = sc;
            hub = s;
        }
    }
    OverseasCluster {
        hub_state_id: hub as u16,
        state_ids: comp.into_iter().map(|s| s as u16).collect(),
        disconnected_from_capital: disconnected,
        min_distance_km: if min_d.is_finite() { min_d } else { 3_500.0 },
        max_distance_km: max_d,
        total_pop,
        total_gdp,
    }
}

/// Computes transparent weekly liberty drift factors for UI tooltip & tick logic.
pub struct LibertyBreakdown {
    pub base_tier: f32,
    pub gdp_ratio_drift: f32,
    pub distance_drift: f32,
    pub unrest_drift: f32,
    pub parent_war_drift: f32,
    pub relation_drift: f32,
    pub total_drift: f32,
    pub weekly_tribute: f32,
    pub is_distant: bool,
}

pub fn compute_liberty_breakdown(state: &SimState, rec: &DaughterRecord) -> LibertyBreakdown {
    let p = rec.parent_id as usize;
    let c = rec.child_id as usize;
    if p >= state.n_countries || c >= state.n_countries {
        return LibertyBreakdown {
            base_tier: 0.0,
            gdp_ratio_drift: 0.0,
            distance_drift: 0.0,
            unrest_drift: 0.0,
            parent_war_drift: 0.0,
            relation_drift: 0.0,
            total_drift: 0.0,
            weekly_tribute: 0.0,
            is_distant: false,
        };
    }

    let rate = tier_tribute_rate(rec.tier);
    let child_inc = if state.country_income[c] > 0.01 {
        state.country_income[c]
    } else {
        state.country_gdp[c].max(0.0) * 0.0025
    };
    let weekly_tribute = (child_inc * rate).max(0.0);

    let base_tier = tier_base_liberty_drift(rec.tier);
    let gdp_ratio = state.country_gdp[c].max(0.0) / state.country_gdp[p].max(1.0);
    let gdp_ratio_drift = if gdp_ratio > 0.25 {
        ((gdp_ratio - 0.25) * 0.25).min(0.45)
    } else if gdp_ratio < 0.10 {
        -0.06
    } else {
        0.0
    };

    let p_cap = state.country_capital_state[p] as usize;
    let c_cap = state.country_capital_state[c] as usize;
    let any_dist = bfs_distances_from(state, p_cap, false, None);
    let is_distant = c_cap >= any_dist.len() || !any_dist[c_cap].is_finite() || any_dist[c_cap] >= OVERSEAS_DISTANCE_KM;
    let distance_drift = if is_distant { 0.08 } else { 0.0 };

    let mut unrest_sum = 0.0f32;
    let mut state_cnt = 0usize;
    for s in 0..state.n_states {
        if state.state_owner[s] == c as i32 {
            unrest_sum += state.state_unrest[s].clamp(0.0, 1.0);
            state_cnt += 1;
        }
    }
    let avg_unrest = if state_cnt > 0 { unrest_sum / state_cnt as f32 } else { 0.0 };
    let unrest_drift = avg_unrest * 0.30;

    let parent_at_war = state.wars.iter().any(|w| {
        w.active
            && (w.attacker_id == rec.parent_id || w.defender_id == rec.parent_id)
            && !(w.attacker_id == rec.child_id || w.defender_id == rec.child_id)
    });
    let parent_war_drift = if parent_at_war { 0.10 } else { 0.0 };

    let rel = warfare::get_relation(state, p, c);
    let relation_drift = if rel > 40.0 {
        -0.06
    } else if rel < -10.0 {
        0.08
    } else {
        0.0
    };

    let total_drift = base_tier + gdp_ratio_drift + distance_drift + unrest_drift + parent_war_drift + relation_drift;
    LibertyBreakdown {
        base_tier,
        gdp_ratio_drift,
        distance_drift,
        unrest_drift,
        parent_war_drift,
        relation_drift,
        total_drift,
        weekly_tribute,
        is_distant,
    }
}

/// Weekly tick for all active daughter countries. Zero-cost early return when `state.daughters` is empty.
pub fn tick_daughters_week(state: &mut SimState) {
    if state.daughters.is_empty() {
        return;
    }

    let len = state.daughters.len();
    let mut wars_to_declare: Vec<(u16, u16)> = Vec::new();

    for i in 0..len {
        if !state.daughters[i].active {
            continue;
        }
        let rec = state.daughters[i].clone();
        let p = rec.parent_id as usize;
        let c = rec.child_id as usize;
        if p >= state.n_countries || c >= state.n_countries {
            state.daughters[i].active = false;
            continue;
        }

        // Check if child still owns at least one state
        let has_state = state.state_owner.iter().any(|&o| o == c as i32);
        if !has_state {
            state.daughters[i].active = false;
            continue;
        }

        let bd = compute_liberty_breakdown(state, &rec);

        // Tribute transfer (skip while fighting an independence war against parent)
        let at_indep_war = warfare::are_countries_at_war(state, rec.child_id, rec.parent_id);
        if !at_indep_war && bd.weekly_tribute > 0.0 {
            let paid = bd.weekly_tribute.min(state.country_treasury[c].max(0.0));
            state.country_treasury[c] -= paid;
            state.country_treasury[p] += paid;
        }

        // Update liberty desire
        let d = &mut state.daughters[i];
        d.liberty_desire = (d.liberty_desire + bd.total_drift).clamp(0.0, 100.0);

        if d.liberty_desire >= INDEPENDENCE_LIBERTY_THRESHOLD && !at_indep_war {
            d.high_liberty_weeks = d.high_liberty_weeks.saturating_add(1);
            if d.high_liberty_weeks >= INDEPENDENCE_REQUIRED_WEEKS {
                d.high_liberty_weeks = 0;
                wars_to_declare.push((rec.child_id, rec.parent_id));
            }
        } else if !at_indep_war {
            d.high_liberty_weeks = d.high_liberty_weeks.saturating_sub(1);
        }
    }

    for (child_id, parent_id) in wars_to_declare {
        warfare::declare_war(state, child_id, parent_id, warfare::GOAL_INDEPENDENCE, -1);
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

pub fn write_daughters_json(state: &SimState, country_id: usize) -> String {
    let mut out = String::with_capacity(2048);
    let cid = country_id.min(state.n_countries.saturating_sub(1));

    let _ = write!(
        out,
        "{{\"countryId\":{},\"nCountries\":{},\"maxCountries\":{},\"daughters\":[",
        cid, state.n_countries, MAX_DYNAMIC_COUNTRIES
    );

    let mut first = true;
    for rec in &state.daughters {
        if !rec.active || rec.parent_id as usize != cid {
            continue;
        }
        if !first {
            out.push(',');
        }
        first = false;
        write_daughter_item_json(&mut out, state, rec);
    }
    out.push_str("],\"asSubject\":");

    if let Some(sub) = state
        .daughters
        .iter()
        .find(|d| d.active && d.child_id as usize == cid)
    {
        write_daughter_item_json(&mut out, state, sub);
    } else {
        out.push_str("null");
    }

    out.push_str(",\"allDynamic\":[");
    let mut first_all = true;
    for rec in &state.daughters {
        if !first_all {
            out.push(',');
        }
        first_all = false;
        let _ = write!(
            out,
            "{{\"childId\":{},\"parentId\":{},\"tier\":{},\"active\":{},\"colorRgb\":[{},{},{}],\"name\":",
            rec.child_id,
            rec.parent_id,
            rec.tier,
            if rec.active { "true" } else { "false" },
            rec.color_rgb[0],
            rec.color_rgb[1],
            rec.color_rgb[2]
        );
        push_json_str(&mut out, &rec.name);
        out.push('}');
    }
    out.push_str("],\"suggestions\":[");

    let clusters = detect_overseas_clusters(state, cid);
    for (i, cl) in clusters.iter().enumerate() {
        if i > 0 {
            out.push(',');
        }
        let _ = write!(
            out,
            "{{\"hubStateId\":{},\"disconnected\":{},\"minDistanceKm\":{:.0},\"maxDistanceKm\":{:.0},\"totalPop\":{:.0},\"totalGdp\":{:.1},\"stateIds\":[",
            cl.hub_state_id,
            if cl.disconnected_from_capital { "true" } else { "false" },
            cl.min_distance_km,
            cl.max_distance_km,
            cl.total_pop,
            cl.total_gdp
        );
        for (j, &sid) in cl.state_ids.iter().enumerate() {
            if j > 0 {
                out.push(',');
            }
            let _ = write!(out, "{}", sid);
        }
        out.push_str("]}");
    }
    out.push_str("]}");
    out
}

fn write_daughter_item_json(out: &mut String, state: &SimState, rec: &DaughterRecord) {
    let c = rec.child_id as usize;
    let bd = compute_liberty_breakdown(state, rec);
    let age_weeks = state.total_weeks.saturating_sub(rec.formed_week);
    let at_war = warfare::are_countries_at_war(state, rec.child_id, rec.parent_id);
    let can_annex = age_weeks >= ANNEX_MIN_AGE_WEEKS && rec.liberty_desire < ANNEX_MAX_LIBERTY && !at_war;
    let annex_block = if at_war {
        "At war"
    } else if age_weeks < ANNEX_MIN_AGE_WEEKS {
        "Needs 52w as subject"
    } else if rec.liberty_desire >= ANNEX_MAX_LIBERTY {
        "Liberty desire must be < 30"
    } else {
        ""
    };
    let mut sids = Vec::new();
    for s in 0..state.n_states {
        if state.state_owner[s] == c as i32 {
            sids.push(s);
        }
    }
    let _ = write!(
        out,
        "{{\"childId\":{},\"parentId\":{},\"tier\":{},\"tierName\":",
        rec.child_id, rec.parent_id, rec.tier
    );
    push_json_str(out, tier_name(rec.tier));
    let _ = write!(
        out,
        ",\"tributeRate\":{:.2},\"weeklyTribute\":{:.2},\"libertyDesire\":{:.1},\"highLibertyWeeks\":{},\"formedWeek\":{},\"ageWeeks\":{},\"canAnnex\":{},\"annexBlockReason\":",
        tier_tribute_rate(rec.tier),
        bd.weekly_tribute,
        rec.liberty_desire,
        rec.high_liberty_weeks,
        rec.formed_week,
        age_weeks,
        if can_annex { "true" } else { "false" }
    );
    push_json_str(out, annex_block);
    let _ = write!(
        out,
        ",\"colorRgb\":[{},{},{}],\"name\":",
        rec.color_rgb[0], rec.color_rgb[1], rec.color_rgb[2]
    );
    push_json_str(out, &rec.name);
    let _ = write!(
        out,
        ",\"gdp\":{:.1},\"pop\":{:.0},\"treasury\":{:.1},\"atIndependenceWar\":{},\"libertyFactors\":{{\"baseTier\":{:.3},\"gdpRatio\":{:.3},\"distance\":{:.3},\"unrest\":{:.3},\"parentWar\":{:.3},\"relations\":{:.3},\"total\":{:.3},\"isDistant\":{}}},\"stateIds\":[",
        state.country_gdp.get(c).copied().unwrap_or(0.0),
        state.country_pop.get(c).copied().unwrap_or(0.0),
        state.country_treasury.get(c).copied().unwrap_or(0.0),
        if at_war { "true" } else { "false" },
        bd.base_tier,
        bd.gdp_ratio_drift,
        bd.distance_drift,
        bd.unrest_drift,
        bd.parent_war_drift,
        bd.relation_drift,
        bd.total_drift,
        if bd.is_distant { "true" } else { "false" }
    );
    for (j, sid) in sids.iter().enumerate() {
        if j > 0 {
            out.push(',');
        }
        let _ = write!(out, "{}", sid);
    }
    let _ = write!(out, "],\"stateCount\":{}}}", sids.len());
}
