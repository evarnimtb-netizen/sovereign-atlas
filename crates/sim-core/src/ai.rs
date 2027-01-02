//! Doctrine-driven, staggered, zero-allocation utility AI for both
//! foreign realms and the player's delegated AI Cabinet (`country_auto_mask`).
//!
//! Design invariants:
//! - ZERO country-ID branches, ZERO national spirits: every archetype and decision
//!   emerges purely from geography, endowments, tech, laws, economy, ideology, and threats.
//! - ZERO per-tick heap allocations in hot loops: reusable `thread_local! AI_SCRATCH`.
//! - Staggered slices + 3-tier LOD scaling (Great Powers/Player deep lookahead;
//!   Regional Powers balanced; Minors lightweight) so 220-country worlds stay sub-ms.

use std::cell::RefCell;

use crate::budget::{can_research_tech, gold_reserve_cap, select_tech};
use crate::catalog::{
    get_law_effects, good_unlocked, law_banking_credit_and_apr, law_building_output_mult,
    law_research_speed_mult, TechBranch, BLD_ADMIN_CENTER, BLD_ARMS_FOUNDRY, BLD_BANK_EXCHANGE,
    BLD_BARRACKS, BLD_CANAL_LOCK, BLD_COAL_MINE, BLD_FIBER_ESTATE, BLD_FURNITURE, BLD_GRAIN_FARM,
    BLD_IRON_MINE, BLD_OIL_WELL, BLD_PAPER_MILL, BLD_PORT_DOCK, BLD_POWER_PLANT,
    BLD_PRECISION_GUILD, BLD_PRESS_HOSPITAL, BLD_RAIL_DEPOT, BLD_ROAD_DEPOT, BLD_SAWMILL,
    BLD_STEEL_FOUNDRY, BLD_TEXTILE_MILL, BLD_TIMBER_CAMP, BLD_TOOL_WORKS, BLD_TRADE_COMPANY,
    BLD_UNIVERSITY, BLD_URBAN_MARKET, BLD_WAREHOUSE, BUILDINGS, BUILDING_COUNT, GOODS,
    GOOD_AIRCRAFT, GOOD_ALLOYS, GOOD_ALUMINUM, GOOD_ARMS, GOOD_AUTOMOBILES, GOOD_CHEMICALS,
    GOOD_CLOTHES, GOOD_COAL, GOOD_COFFEE, GOOD_COKE, GOOD_COPPER, GOOD_COUNT, GOOD_DYES,
    GOOD_ELECTRICITY, GOOD_ELECTRIC_PARTS, GOOD_ENGINES, GOOD_EXOTIC_WOOD,
    GOOD_FIBER, GOOD_FURNITURE, GOOD_FURS, GOOD_GLASS, GOOD_GRAIN, GOOD_GUNPOWDER, GOOD_IRON,
    GOOD_LUXURY, GOOD_MACHINED_PARTS, GOOD_OIL, GOOD_PAPER, GOOD_PIG_IRON, GOOD_PLASTICS, GOOD_PROPULSION,
    GOOD_RADIO, GOOD_REFINED_FUEL, GOOD_RUBBER, GOOD_RUBBER_GOODS, GOOD_SALT, GOOD_WHALE_OIL,
    GOOD_SILK, GOOD_SILVER, GOOD_SPICES, GOOD_STEEL, GOOD_STONE, GOOD_SUGAR, GOOD_TEA,
    GOOD_TELEPHONES, GOOD_TOBACCO, GOOD_TOOLS, GOOD_WINE, GOOD_WOOD, GOOD_WOOL, IDEOLOGIES,
    IDEOLOGY_COUNT, IG_COUNT, LAW_CATEGORY_COUNT, LAW_OPTION_COUNTS, PROFESSIONS, TECH_COUNT,
    TECH_TREE,
};
use crate::leaders::{appoint_leader, hire_pool_leader};
use crate::politics::{
    compute_law_vote_tally, enactment_odds, negotiate_law_ig, resolve_law_vote,
    set_institution_level, start_law_enactment,
};
use crate::state::{
    AgreementKind, AiMemory, ConstructionItem, SimState, AI_DOCTRINE_AXES, AUTO_GUARD_NO_DEBT,
    AUTO_GUARD_NO_WAR, INSTITUTION_COUNT, MAX_CABINET_ROLES, MAX_ENVOYS,
};
use crate::trade::{close_trade_route, open_trade_route, set_good_tariff};
use crate::warfare::{
    active_envoy_count, apply_diplomatic_action, are_countries_at_war, back_down_play,
    get_relation, is_rival, offer_peace, set_mobilization, set_theater_posture,
    start_diplomatic_play, support_play_side, GOAL_OPEN_MARKET, GOAL_STATE_CESSION,
};

// ---- Emergent Strategic Archetypes (0..8) ----

pub const AI_ARCH_MARITIME: u8 = 0;
pub const AI_ARCH_INDUSTRIAL: u8 = 1;
pub const AI_ARCH_AGRARIAN: u8 = 2;
pub const AI_ARCH_FINANCIAL: u8 = 3;
pub const AI_ARCH_MILITARIST: u8 = 4;
pub const AI_ARCH_REFORMIST: u8 = 5;
pub const AI_ARCH_COLONIAL: u8 = 6;
pub const AI_ARCH_CRISIS: u8 = 7;

pub fn archetype_name(arch: u8) -> &'static str {
    match arch {
        AI_ARCH_MARITIME => "Maritime Trader",
        AI_ARCH_INDUSTRIAL => "Industrial Power",
        AI_ARCH_AGRARIAN => "Agrarian Estate",
        AI_ARCH_FINANCIAL => "Financial Hub",
        AI_ARCH_MILITARIST => "Militarist Power",
        AI_ARCH_REFORMIST => "Reformist Modernizer",
        AI_ARCH_COLONIAL => "Colonial Charter",
        AI_ARCH_CRISIS => "Crisis Stabilizer",
        _ => "Balanced Realm",
    }
}

// ---- High-Level Strategic Goals (0..10) ----

pub const AI_GOAL_BALANCED: u8 = 0;
pub const AI_GOAL_FIX_BOTTLENECK: u8 = 1;
pub const AI_GOAL_STABILIZE_DEBT: u8 = 2;
pub const AI_GOAL_INDUSTRIALIZE: u8 = 3;
pub const AI_GOAL_EXPAND_TRADE: u8 = 4;
pub const AI_GOAL_MODERNIZE_STATE: u8 = 5;
pub const AI_GOAL_REARM_DETER: u8 = 6;
pub const AI_GOAL_WIN_WAR: u8 = 7;
pub const AI_GOAL_COLONIAL_RELIEF: u8 = 8;
pub const AI_GOAL_CALM_UNREST: u8 = 9;

pub fn goal_name(goal: u8) -> &'static str {
    match goal {
        AI_GOAL_BALANCED => "Balanced Development",
        AI_GOAL_FIX_BOTTLENECK => "Resolve Supply Bottleneck",
        AI_GOAL_STABILIZE_DEBT => "Stabilize Debt & Budget",
        AI_GOAL_INDUSTRIALIZE => "Industrial Chain Expansion",
        AI_GOAL_EXPAND_TRADE => "Expand Trade & Ports",
        AI_GOAL_MODERNIZE_STATE => "Modernize Laws & Institutions",
        AI_GOAL_REARM_DETER => "Rearm & Deter Rivals",
        AI_GOAL_WIN_WAR => "Win Active War",
        AI_GOAL_COLONIAL_RELIEF => "Colonial & Synthetic Supply",
        AI_GOAL_CALM_UNREST => "Restore Domestic Stability",
        _ => "Balanced Development",
    }
}

// ---- Structured AI Action Codes logged to `state.ai_log` ----

pub const AI_ACT_BUILD: u16 = 1; // arg_a = state_id, arg_b = bld_id
pub const AI_ACT_PM_UPGRADE: u16 = 2; // arg_a = state_id, arg_b = bld_id
pub const AI_ACT_TAX: u16 = 3; // arg_a = tax_pct, arg_b = 0(cut)/1(raise)
pub const AI_ACT_TRADE_OPEN: u16 = 4; // arg_a = partner_id, arg_b = good_id
pub const AI_ACT_LAW_START: u16 = 5; // arg_a = category, arg_b = target_law
pub const AI_ACT_PEACE: u16 = 6; // arg_a = war_id, arg_b = 0(white)/1(enforce)
pub const AI_ACT_PM_DOWNGRADE: u16 = 7; // arg_a = state_id, arg_b = bld_id (emergency input relief)
pub const AI_ACT_TRADE_CLOSE: u16 = 8; // arg_a = partner_id, arg_b = good_id
pub const AI_ACT_TARIFF: u16 = 9; // arg_a = good_id, arg_b = tariff_pct (signed)
pub const AI_ACT_INSTITUTION: u16 = 10; // arg_a = inst_id, arg_b = new_level
pub const AI_ACT_MOBILIZE: u16 = 11; // arg_a = 1(mob)/0(demob), arg_b = 0
pub const AI_ACT_POSTURE: u16 = 12; // arg_a = theater_id, arg_b = posture (0/1/2)
pub const AI_ACT_TECH: u16 = 13; // arg_a = tech_id, arg_b = 0
pub const AI_ACT_LAW_NEGOTIATE: u16 = 14; // arg_a = ig_id, arg_b = action (0/1/2)
pub const AI_ACT_LAW_VOTE: u16 = 15; // arg_a = vote_kind, arg_b = choice
pub const AI_ACT_DIPLO: u16 = 16; // arg_a = target_id, arg_b = action_kind
pub const AI_ACT_PLAY: u16 = 17; // arg_a = target_id, arg_b = goal_kind
pub const AI_ACT_LEADER: u16 = 18; // arg_a = role, arg_b = leader_id
pub const AI_ACT_COLONY: u16 = 19; // arg_a = frontier_id, arg_b = action (0=found, 1=invest, 2=pacify, 3=policy)

// Goods treated as colonial/overseas scarcity goods (relief via Trade Co / ports / Era 4-6 synthetics).
const COLONIAL_GOODS: [usize; 9] = [
    GOOD_SUGAR,
    GOOD_COFFEE,
    GOOD_TEA,
    GOOD_SPICES,
    GOOD_RUBBER,
    GOOD_EXOTIC_WOOD,
    GOOD_WHALE_OIL,
    GOOD_SILK,
    GOOD_DYES,
];

const LUXURY_TAX_GOODS: [usize; 11] = [
    GOOD_WINE,
    GOOD_TOBACCO,
    GOOD_COFFEE,
    GOOD_TEA,
    GOOD_SUGAR,
    GOOD_SPICES,
    GOOD_LUXURY,
    GOOD_SILK,
    GOOD_FURS,
    GOOD_SILVER,
    GOOD_AUTOMOBILES,
];

const CRITICAL_INPUT_GOODS: [usize; 12] = [
    GOOD_IRON,
    GOOD_COAL,
    GOOD_COKE,
    GOOD_STEEL,
    GOOD_TOOLS,
    GOOD_OIL,
    GOOD_RUBBER,
    GOOD_CHEMICALS,
    GOOD_ARMS,
    GOOD_GRAIN,
    GOOD_COPPER,
    GOOD_MACHINED_PARTS,
];

struct AiScratch {
    counts: Vec<usize>,
    offsets: Vec<usize>,
    cursor: Vec<usize>,
    owned_states: Vec<u16>,
    const_count: Vec<u16>,
    route_count: Vec<u16>,
    power_score: Vec<f32>,
    country_tier: Vec<u8>,
    at_war: Vec<u8>,
    mil_supply_est: Vec<f32>,
    trade_fric: Vec<f32>,
    law_tariff_base: Vec<f32>,
    law_extra_tariff: Vec<f32>,
    route_to_close: Vec<(u32, u16, u8)>,
    // Compact CSR adjacency for active bilateral agreements (avoids O(agreements) scans).
    ag_counts: Vec<usize>,
    ag_offsets: Vec<usize>,
    ag_cursor: Vec<usize>,
    ag_partners: Vec<u32>, // packed: (partner_id: u16) | ((kind: u8) << 16)
    border_counts: Vec<usize>,
    border_offsets: Vec<usize>,
    border_cursor: Vec<usize>,
    border_neighbors: Vec<u16>,
    top_partners: [u16; 12],
    top_partner_count: usize,
    // Per-country transient scratch (reused, zero allocs)
    price_ratio: [f32; GOOD_COUNT],
    deficit: [f32; GOOD_COUNT],
    chain_pressure: [f32; GOOD_COUNT],
    bld_in_queue: [u8; BUILDING_COUNT],
    state_in_queue: Vec<u16>,
    bld_totals: [f32; BUILDING_COUNT],
    res_cap_totals: [f32; 6],
    neighbor_tech_mask: u32,
    colonial_scarcity: f32,
    worst_good: u8,
    worst_ratio: f32,
    existing_routes_good: [u8; GOOD_COUNT],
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
            power_score: Vec::new(),
            country_tier: Vec::new(),
            at_war: Vec::new(),
            mil_supply_est: Vec::new(),
            trade_fric: Vec::new(),
            law_tariff_base: Vec::new(),
            law_extra_tariff: Vec::new(),
            route_to_close: Vec::new(),
            ag_counts: Vec::new(),
            ag_offsets: Vec::new(),
            ag_cursor: Vec::new(),
            ag_partners: Vec::new(),
            border_counts: Vec::new(),
            border_offsets: Vec::new(),
            border_cursor: Vec::new(),
            border_neighbors: Vec::new(),
            top_partners: [0; 12],
            top_partner_count: 0,
            price_ratio: [1.0; GOOD_COUNT],
            deficit: [0.0; GOOD_COUNT],
            chain_pressure: [0.0; GOOD_COUNT],
            bld_in_queue: [0; BUILDING_COUNT],
            state_in_queue: Vec::new(),
            bld_totals: [0.0; BUILDING_COUNT],
            res_cap_totals: [0.0; 6],
            neighbor_tech_mask: 0,
            colonial_scarcity: 0.0,
            worst_good: 255,
            worst_ratio: 1.0,
            existing_routes_good: [0; GOOD_COUNT],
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
            self.power_score.resize(nc, 0.0);
            self.country_tier.resize(nc, 2);
            self.at_war.resize(nc, 0);
            self.mil_supply_est.resize(nc, 0.8);
            self.trade_fric.resize(nc, 1.0);
            self.law_tariff_base.resize(nc, 0.0);
            self.law_extra_tariff.resize(nc, 0.0);
            self.route_to_close.resize(nc, (0, 0, 0));
            self.ag_counts.resize(nc, 0);
            self.ag_offsets.resize(nc + 1, 0);
            self.ag_cursor.resize(nc, 0);
            self.border_counts.resize(nc, 0);
            self.border_offsets.resize(nc + 1, 0);
            self.border_cursor.resize(nc, 0);
        }
        if self.state_in_queue.len() != ns {
            self.state_in_queue.resize(ns, 0);
        }
        self.counts.fill(0);
        self.const_count.fill(0);
        self.route_count.fill(0);
        self.border_counts.fill(0);
        self.at_war.fill(0);
        self.trade_fric.fill(1.0);
        self.route_to_close.fill((0, 0, 0));
        self.ag_counts.fill(0);

        // Build O(agreements) CSR for O(deg) bilateral pact/embargo/alliance lookups.
        let mut total_ag = 0usize;
        for ag in &state.agreements {
            if !ag.active {
                continue;
            }
            let a = ag.country_a as usize;
            let b = ag.country_b as usize;
            if a < nc && b < nc {
                self.ag_counts[a] += 1;
                self.ag_counts[b] += 1;
                total_ag += 2;
            }
        }
        let mut aacc = 0usize;
        self.ag_offsets[0] = 0;
        for c in 0..nc {
            self.ag_cursor[c] = aacc;
            aacc += self.ag_counts[c];
            self.ag_offsets[c + 1] = aacc;
        }
        if self.ag_partners.len() < total_ag {
            self.ag_partners.resize(total_ag, 0);
        }
        for ag in &state.agreements {
            if !ag.active {
                continue;
            }
            let a = ag.country_a as usize;
            let b = ag.country_b as usize;
            if a < nc && b < nc {
                let k = (ag.kind as u32) << 16;
                let pa = self.ag_cursor[a];
                self.ag_partners[pa] = (b as u32) | k;
                self.ag_cursor[a] = pa + 1;
                let pb = self.ag_cursor[b];
                self.ag_partners[pb] = (a as u32) | k;
                self.ag_cursor[b] = pb + 1;
            }
        }

        for w in &state.wars {
            if !w.active {
                continue;
            }
            let a = w.attacker_id as usize;
            let d = w.defender_id as usize;
            if a < nc {
                self.at_war[a] = 1;
            }
            if d < nc {
                self.at_war[d] = 1;
            }
        }

        // Precompute O(ns) national commerce friction & O(1) supply estimates.
        let mut total_owned = 0usize;
        for s in 0..ns {
            let o = state.state_owner[s];
            if o >= 0 && (o as usize) < nc {
                let c = o as usize;
                self.counts[c] += 1;
                total_owned += 1;
                let tco = state.bld_level[SimState::bld_idx(s, BLD_TRADE_COMPANY)].max(0.0);
                let bank = state.bld_level[SimState::bld_idx(s, BLD_BANK_EXCHANGE)].max(0.0);
                self.trade_fric[c] = (self.trade_fric[c] - tco * 0.03 - bank * 0.015).max(0.35);
            }
        }
        for c in 0..nc {
            let m_base = c * GOOD_COUNT;
            let arms_r = ((state.mkt_supply[m_base + GOOD_ARMS] + state.mkt_stockpile[m_base + GOOD_ARMS] * 0.15)
                / state.mkt_demand[m_base + GOOD_ARMS].max(1.0))
            .clamp(0.15, 1.2);
            let grain_r = ((state.mkt_supply[m_base + GOOD_GRAIN] + state.mkt_stockpile[m_base + GOOD_GRAIN] * 0.08)
                / state.mkt_demand[m_base + GOOD_GRAIN].max(1.0))
            .clamp(0.25, 1.1);
            let acc = state.country_avg_access[c].clamp(0.2, 1.0);
            let sup_scale = state.country_mil_supply[c].clamp(0.4, 2.0);
            self.mil_supply_est[c] = ((arms_r * 0.44 + grain_r * 0.28 + acc * 0.28) * (0.52 + 0.48 * sup_scale)).clamp(0.15, 1.35);

            let trade_law = state.country_laws[c * LAW_CATEGORY_COUNT + 3];
            let trade_rate = get_law_effects(3, trade_law).tariff_rate;
            let mut extra = 0.0f32;
            for cat in 0..LAW_CATEGORY_COUNT {
                if cat != 3 {
                    extra += get_law_effects(cat, state.country_laws[c * LAW_CATEGORY_COUNT + cat]).tariff_rate;
                }
            }
            self.law_extra_tariff[c] = extra.max(0.0);
            self.law_tariff_base[c] = (trade_rate + extra).max(0.0);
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

        // Build per-country border neighbor CSR (O(edges), deduplicated lazily at read time).
        let mut total_border = 0usize;
        for e in &state.edges {
            let f = e.from as usize;
            let t = e.to as usize;
            if f >= ns || t >= ns {
                continue;
            }
            let of = state.state_owner[f];
            let ot = state.state_owner[t];
            if of >= 0 && ot >= 0 && of != ot && (of as usize) < nc && (ot as usize) < nc {
                self.border_counts[of as usize] += 1;
                self.border_counts[ot as usize] += 1;
                total_border += 2;
            }
        }
        let mut bacc = 0usize;
        self.border_offsets[0] = 0;
        for c in 0..nc {
            self.border_cursor[c] = bacc;
            bacc += self.border_counts[c];
            self.border_offsets[c + 1] = bacc;
        }
        if self.border_neighbors.len() < total_border {
            self.border_neighbors.resize(total_border, 0);
        }
        for e in &state.edges {
            let f = e.from as usize;
            let t = e.to as usize;
            if f >= ns || t >= ns {
                continue;
            }
            let of = state.state_owner[f];
            let ot = state.state_owner[t];
            if of >= 0 && ot >= 0 && of != ot && (of as usize) < nc && (ot as usize) < nc {
                let cf = of as usize;
                let ct = ot as usize;
                let pf = self.border_cursor[cf];
                self.border_neighbors[pf] = ct as u16;
                self.border_cursor[cf] = pf + 1;
                let pt = self.border_cursor[ct];
                self.border_neighbors[pt] = cf as u16;
                self.border_cursor[ct] = pt + 1;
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
            if tc < nc && self.route_to_close[tc].0 == 0 {
                let losing = r.profit < -4.5 && r.volume > 0.2;
                if losing || r.embargoed {
                    self.route_to_close[tc] = (r.id, r.from_country, r.good_id);
                }
            }
        }

        // Compute universal LOD tiers (0 = Great Power / Player, 1 = Regional Power, 2 = Minor).
        let mut max_score = 1.0f32;
        for c in 0..nc {
            let score = state.country_gdp[c].max(0.0) * 0.45
                + state.country_prestige[c].max(0.0) * 28.0
                + state.country_military_power[c].max(0.0) * 18.0;
            self.power_score[c] = score;
            if score > max_score {
                max_score = score;
            }
        }
        self.top_partner_count = 0;
        let gp_thresh = max_score * 0.28;
        let reg_thresh = max_score * 0.08;
        for c in 0..nc {
            let is_player = c as u16 == state.player_country_id;
            let sc = self.power_score[c];
            self.country_tier[c] = if is_player || sc >= gp_thresh {
                0
            } else if sc >= reg_thresh {
                1
            } else {
                2
            };
            // Track top economies/traders as global trade partner candidates.
            if self.top_partner_count < self.top_partners.len() {
                self.top_partners[self.top_partner_count] = c as u16;
                self.top_partner_count += 1;
            } else {
                let mut worst_i = 0usize;
                let mut worst_s = self.power_score[self.top_partners[0] as usize];
                for k in 1..self.top_partners.len() {
                    let ks = self.power_score[self.top_partners[k] as usize];
                    if ks < worst_s {
                        worst_s = ks;
                        worst_i = k;
                    }
                }
                if sc > worst_s {
                    self.top_partners[worst_i] = c as u16;
                }
            }
        }
    }

    fn has_ag_fast(&self, a: usize, b: usize, kind: AgreementKind) -> bool {
        let target = (b as u32) | ((kind as u32) << 16);
        let s = self.ag_offsets[a];
        let e = self.ag_offsets[a + 1];
        self.ag_partners[s..e].contains(&target)
    }

    fn populate_country_context(&mut self, state: &SimState, c: usize, owned: &[u16]) {
        self.bld_totals.fill(0.0);
        self.res_cap_totals.fill(0.0);
        self.bld_in_queue.fill(0);
        self.existing_routes_good.fill(0);
        self.neighbor_tech_mask = 0;

        for &su in owned {
            let s = su as usize;
            self.state_in_queue[s] = 0;
            let b_base = s * BUILDING_COUNT;
            for b in 0..BUILDING_COUNT {
                self.bld_totals[b] += state.bld_level[b_base + b].max(0.0);
            }
            let r_base = s * 6;
            for r in 0..6 {
                self.res_cap_totals[r] += state.state_res_caps[r_base + r].max(0.0);
            }
        }
        for q in &state.construction_queue {
            if q.country_id as usize == c {
                let bid = (q.building_id as usize).min(BUILDING_COUNT - 1);
                self.bld_in_queue[bid] = self.bld_in_queue[bid].saturating_add(1);
                let sid = q.state_id as usize;
                if sid < self.state_in_queue.len() {
                    self.state_in_queue[sid] = self.state_in_queue[sid].saturating_add(1);
                }
            }
        }
        for r in &state.trade_routes {
            if r.active && r.to_country as usize == c && (r.good_id as usize) < GOOD_COUNT {
                self.existing_routes_good[r.good_id as usize] =
                    self.existing_routes_good[r.good_id as usize].saturating_add(1);
            }
        }

        // Neighbor tech mask for spread-aware research.
        let b_start = self.border_offsets[c];
        let b_end = self.border_offsets[c + 1];
        for &nb in &self.border_neighbors[b_start..b_end] {
            let nu = nb as usize;
            if nu < state.n_countries {
                self.neighbor_tech_mask |= state.country_tech_unlocked[nu];
            }
        }

        // Market & multi-tier chain pressure analysis across all 54 goods.
        let tech = state.country_tech_level[c];
        let m_base = c * GOOD_COUNT;
        let mut worst_g = 255u8;
        let mut worst_r = 1.0f32;
        for g in 0..GOOD_COUNT {
            if !good_unlocked(g, tech) {
                self.price_ratio[g] = 1.0;
                self.deficit[g] = 0.0;
                self.chain_pressure[g] = 0.0;
                continue;
            }
            let base = GOODS[g].base_price.max(1.0);
            let p = state.mkt_price[m_base + g].clamp(base * 0.25, base * 1.75);
            let ratio = p / base;
            let def = (state.mkt_demand[m_base + g] - state.mkt_supply[m_base + g]).max(0.0);
            self.price_ratio[g] = ratio;
            self.deficit[g] = def;
            self.chain_pressure[g] = (ratio - 1.0).max(0.0) * 1.25 + (def / 60.0).min(0.65);
            if g != GOOD_ELECTRICITY && ratio > worst_r {
                worst_r = ratio;
                worst_g = g as u8;
            }
        }
        self.worst_good = worst_g;
        self.worst_ratio = worst_r;

        // Propagate downstream shortage pressure UP the multi-tier production chains.
        // Tier 4/5 final goods -> Tier 3 assemblies -> Tier 2 refined -> Tier 1 raw.
        let add_up = |cp: &mut [f32; GOOD_COUNT], parent: usize, inputs: &[usize], w: f32| {
            let p = cp[parent];
            if p > 0.12 {
                let push = p * w;
                for &inp in inputs {
                    cp[inp] = (cp[inp] + push).min(2.2);
                }
            }
        };
        add_up(
            &mut self.chain_pressure,
            GOOD_AUTOMOBILES,
            &[GOOD_ENGINES, GOOD_RUBBER_GOODS, GOOD_STEEL, GOOD_MACHINED_PARTS, GOOD_GLASS, GOOD_REFINED_FUEL],
            0.42,
        );
        add_up(
            &mut self.chain_pressure,
            GOOD_AIRCRAFT,
            &[GOOD_PROPULSION, GOOD_ALUMINUM, GOOD_ALLOYS, GOOD_ELECTRIC_PARTS, GOOD_PLASTICS],
            0.42,
        );
        add_up(
            &mut self.chain_pressure,
            GOOD_RADIO,
            &[GOOD_ELECTRIC_PARTS, GOOD_ALUMINUM, GOOD_PLASTICS, GOOD_ELECTRICITY],
            0.38,
        );
        add_up(
            &mut self.chain_pressure,
            GOOD_TELEPHONES,
            &[GOOD_COPPER, GOOD_ELECTRIC_PARTS, GOOD_PLASTICS, GOOD_GLASS],
            0.35,
        );
        add_up(
            &mut self.chain_pressure,
            GOOD_ENGINES,
            &[GOOD_STEEL, GOOD_PIG_IRON, GOOD_MACHINED_PARTS, GOOD_TOOLS, GOOD_COAL],
            0.45,
        );
        add_up(
            &mut self.chain_pressure,
            GOOD_MACHINED_PARTS,
            &[GOOD_STEEL, GOOD_PIG_IRON, GOOD_TOOLS, GOOD_IRON, GOOD_COPPER],
            0.42,
        );
        add_up(
            &mut self.chain_pressure,
            GOOD_STEEL,
            &[GOOD_IRON, GOOD_COKE, GOOD_COAL, GOOD_STONE, GOOD_TOOLS],
            0.48,
        );
        add_up(
            &mut self.chain_pressure,
            GOOD_PIG_IRON,
            &[GOOD_IRON, GOOD_COKE, GOOD_COAL],
            0.45,
        );
        add_up(
            &mut self.chain_pressure,
            GOOD_COKE,
            &[GOOD_COAL],
            0.50,
        );
        add_up(
            &mut self.chain_pressure,
            GOOD_TOOLS,
            &[GOOD_IRON, GOOD_WOOD, GOOD_COPPER, GOOD_STEEL],
            0.45,
        );
        add_up(
            &mut self.chain_pressure,
            GOOD_ARMS,
            &[GOOD_IRON, GOOD_STEEL, GOOD_GUNPOWDER, GOOD_WOOD, GOOD_COPPER],
            0.42,
        );
        add_up(
            &mut self.chain_pressure,
            GOOD_GUNPOWDER,
            &[GOOD_SALT, GOOD_CHEMICALS, GOOD_COAL],
            0.35,
        );
        add_up(
            &mut self.chain_pressure,
            GOOD_CLOTHES,
            &[GOOD_FIBER, GOOD_WOOL, GOOD_DYES, GOOD_SILK],
            0.42,
        );
        add_up(
            &mut self.chain_pressure,
            GOOD_FURNITURE,
            &[GOOD_WOOD, GOOD_EXOTIC_WOOD, GOOD_GLASS],
            0.38,
        );
        add_up(
            &mut self.chain_pressure,
            GOOD_LUXURY,
            &[GOOD_SILVER, GOOD_SILK, GOOD_WHALE_OIL, GOOD_STEEL],
            0.36,
        );
        add_up(
            &mut self.chain_pressure,
            GOOD_RUBBER_GOODS,
            &[GOOD_RUBBER, GOOD_CHEMICALS, GOOD_OIL],
            0.44,
        );
        add_up(
            &mut self.chain_pressure,
            GOOD_REFINED_FUEL,
            &[GOOD_OIL, GOOD_CHEMICALS],
            0.44,
        );
        add_up(
            &mut self.chain_pressure,
            GOOD_ELECTRICITY,
            &[GOOD_COAL, GOOD_OIL, GOOD_COPPER, GOOD_MACHINED_PARTS],
            0.42,
        );
        add_up(
            &mut self.chain_pressure,
            GOOD_PAPER,
            &[GOOD_WOOD, GOOD_FIBER, GOOD_CHEMICALS],
            0.35,
        );

        // Colonial scarcity across 9 overseas goods (discounted if synthetic alternative tech already unlocked).
        let unlocked = state.country_tech_unlocked[c];
        let econ_law = state.country_laws[SimState::law_idx(c, 2)];
        let synth_active = econ_law != 7;
        let mut col_sum = 0.0f32;
        let mut col_cnt = 0.0f32;
        for &cg in &COLONIAL_GOODS {
            if !good_unlocked(cg, tech) {
                continue;
            }
            let synth_covered = synth_active
                && match cg {
                    GOOD_SUGAR => (unlocked & (1u32 << 6)) != 0,
                    GOOD_DYES | GOOD_COFFEE | GOOD_TEA => (unlocked & (1u32 << 7)) != 0,
                    GOOD_RUBBER | GOOD_SILK => (unlocked & (1u32 << 8)) != 0,
                    GOOD_EXOTIC_WOOD => (unlocked & (1u32 << 9)) != 0,
                    _ => false,
                };
            let w = if synth_covered { 0.25 } else { 1.0 };
            col_sum += (self.price_ratio[cg] - 1.05).max(0.0) * w;
            col_cnt += w;
        }
        self.colonial_scarcity = if col_cnt > 0.0 {
            (col_sum / col_cnt).clamp(0.0, 1.0)
        } else {
            0.0
        };
    }
}

thread_local! {
    static AI_SCRATCH: RefCell<AiScratch> = const { RefCell::new(AiScratch::new()) };
}

#[inline]
fn ensure_ai_memory(state: &mut SimState) {
    if state.ai_memory.len() != state.n_countries {
        state.ai_memory.resize(state.n_countries, AiMemory::default());
    }
}

#[inline]
fn get_laws_arr(state: &SimState, c: usize) -> [u8; LAW_CATEGORY_COUNT] {
    let base = c * LAW_CATEGORY_COUNT;
    let mut arr = [0u8; LAW_CATEGORY_COUNT];
    arr.copy_from_slice(&state.country_laws[base..base + LAW_CATEGORY_COUNT]);
    arr
}

#[inline]
fn doctrine_w(mem: &AiMemory, axis: usize) -> f32 {
    mem.doctrine_weights[axis] as f32 * (1.0 / 255.0)
}

/// Computes the 8-axis emergent strategic doctrine and goal for country `c`
/// purely from real geography, resources, economy, ideology, laws, and crisis metrics.
fn update_country_doctrine(
    state: &mut SimState,
    sc: &AiScratch,
    c: usize,
    owned: &[u16],
) -> AiMemory {
    let n_st = owned.len().max(1) as f32;
    let mut coastal_cnt = 0.0f32;
    let mut harbor_sum = 0.0f32;
    let mut unrest_sum = 0.0f32;
    let mut access_sum = 0.0f32;
    for &su in owned {
        let s = su as usize;
        if state.state_coastal[s] != 0 {
            coastal_cnt += 1.0;
            harbor_sum += state.state_harbor[s].clamp(0.0, 1.5);
        }
        unrest_sum += state.state_unrest[s].clamp(0.0, 1.0);
        access_sum += state.state_market_access[s].clamp(0.0, 1.0);
    }
    let coastal_ratio = coastal_cnt / n_st;
    let avg_harbor = if coastal_cnt > 0.0 { harbor_sum / coastal_cnt } else { 0.0 };
    let avg_unrest = unrest_sum / n_st;
    let avg_access = access_sum / n_st;

    let tech = state.country_tech_level[c] as f32;
    let lit = state.country_literacy[c].clamp(0.0, 1.0);
    let pop = state.country_pop[c].max(10_000.0);
    let gdp = state.country_gdp[c].max(1.0);
    let gdp_pc = gdp / (pop * 0.001); // £ per 1k pops
    let credit = state.country_credit_limit[c].max(1.0);
    let debt_ratio = (state.country_debt[c] / credit).clamp(0.0, 1.5);
    let net = state.country_income[c] - state.country_expense[c];
    let at_war = sc.at_war[c] != 0;

    let laws = get_laws_arr(state, c);
    let ig_base = c * IG_COUNT;
    let clout_land = state.ig_clout[ig_base + 0];
    let clout_ind = state.ig_clout[ig_base + 1];
    let clout_tu = state.ig_clout[ig_base + 2];
    let clout_int = state.ig_clout[ig_base + 3];
    let clout_pb = state.ig_clout[ig_base + 4];
    let clout_af = state.ig_clout[ig_base + 6];
    let clout_ch = state.ig_clout[ig_base + 7];

    // Resource endowments
    let ind_res = (sc.res_cap_totals[2] + sc.res_cap_totals[3] + sc.res_cap_totals[5]) / n_st;
    let agr_res = (sc.res_cap_totals[0] + sc.res_cap_totals[4]) / n_st;
    let heavy_blds = sc.bld_totals[BLD_STEEL_FOUNDRY]
        + sc.bld_totals[BLD_TOOL_WORKS]
        + sc.bld_totals[BLD_POWER_PLANT]
        + sc.bld_totals[BLD_ARMS_FOUNDRY];
    let port_trade = sc.bld_totals[BLD_PORT_DOCK] + sc.bld_totals[BLD_TRADE_COMPANY];

    let rival_cnt = state.rival_mask[c].count_ones() as f32;

    let mut raw = [0.0f32; AI_DOCTRINE_AXES];
    // 0 Maritime Trader
    raw[AI_ARCH_MARITIME as usize] = (coastal_ratio * 0.65
        + avg_harbor * 0.25
        + (port_trade / n_st).min(0.45) * 0.45
        + if laws[3] == 3 { 0.20 } else if laws[3] == 1 { 0.10 } else { 0.0 }
        + if laws[3] == 0 { -0.35 } else { 0.0 })
    .clamp(0.05, 1.0);

    // 1 Industrial Power
    raw[AI_ARCH_INDUSTRIAL as usize] = ((ind_res / 10.0).min(0.50)
        + (heavy_blds / n_st).min(0.45) * 0.55
        + (tech / 6.0) * 0.35
        + clout_ind * 0.55
        + if laws[2] == 7 { -0.45 } else if laws[2] == 3 || laws[2] == 2 { 0.16 } else { 0.0 })
    .clamp(0.05, 1.0);

    // 2 Agrarian Estate
    raw[AI_ARCH_AGRARIAN as usize] = ((agr_res / 14.0).min(0.42)
        + clout_land * 0.85
        + clout_ch * 0.20
        + if laws[2] == 0 || laws[2] == 1 { 0.22 } else if laws[2] == 7 { 0.45 } else { 0.0 }
        + if laws[11] == 0 { 0.14 } else { 0.0 }
        - (tech / 8.0) * 0.25)
        .clamp(0.05, 1.0);

    // 3 Financial Hub
    raw[AI_ARCH_FINANCIAL as usize] = ((gdp_pc / 2.2).min(0.38)
        + (sc.bld_totals[BLD_BANK_EXCHANGE] / n_st).min(0.40) * 0.65
        + lit * 0.28
        + (clout_pb + clout_ind * 0.5) * 0.45
        + if laws[15] == 2 || laws[15] == 3 { 0.18 } else { 0.0 }
        + if debt_ratio < 0.20 && net > 0.0 { 0.12 } else { 0.0 })
    .clamp(0.05, 1.0);

    // 4 Militarist Expansionist
    let mil_density = (state.country_military_power[c] / (gdp.sqrt() * 2.2).max(1.0)).clamp(0.0, 1.0);
    raw[AI_ARCH_MILITARIST as usize] = (clout_af * 0.85
        + mil_density * 0.35
        + (rival_cnt * 0.12).min(0.28)
        + if laws[9] >= 2 { 0.16 } else { 0.0 }
        + if at_war { 0.35 } else { 0.0 })
    .clamp(0.05, 1.0);

    // 5 Reformist Modernizer
    let law_backward = ((laws[0] == 0) as i32 + (laws[1] == 0) as i32 + (laws[11] == 0) as i32 + (laws[12] == 0) as i32) as f32 / 4.0;
    raw[AI_ARCH_REFORMIST as usize] = ((clout_int + clout_tu) * 0.85
        + lit * 0.38
        + law_backward * 0.22
        + if laws[10] >= 2 { 0.14 } else { 0.0 }
        + (avg_unrest * 0.30).min(0.22))
    .clamp(0.05, 1.0);

    // 6 Colonial Charter
    raw[AI_ARCH_COLONIAL as usize] = (coastal_ratio * 0.38
        + (sc.bld_totals[BLD_TRADE_COMPANY] / n_st).min(0.35) * 0.55
        + sc.colonial_scarcity * 0.65
        + if laws[13] >= 1 { 0.18 } else { 0.0 }
        + if laws[3] == 0 { -0.35 } else { 0.0 })
    .clamp(0.05, 1.0);

    // 7 Crisis Stabilizer (dynamic emergency override!)
    let prev = state.ai_memory[c];
    let mut streak = prev.deficit_streak;
    if net < -50.0 {
        streak = streak.saturating_add(1);
    } else if net > 50.0 {
        streak = streak.saturating_sub(2);
    }
    raw[AI_ARCH_CRISIS as usize] = (debt_ratio * 0.78
        + (streak as f32 * 0.10).min(0.40)
        + (avg_unrest - 0.18).max(0.0) * 1.45
        + if at_war && debt_ratio > 0.45 { 0.28 } else { 0.0 }
        + if state.country_treasury[c] < 2_500.0 && net < 0.0 { 0.35 } else { 0.0 })
    .clamp(0.0, 1.0);

    // Smooth exponential blend so nations evolve coherently over decades.
    let initialized = prev.last_review_week > 0;
    let alpha = if initialized { 0.28 } else { 1.0 };
    let mut weights = [0u8; AI_DOCTRINE_AXES];
    for i in 0..AI_DOCTRINE_AXES {
        let old = prev.doctrine_weights[i] as f32 / 255.0;
        let blended = (old * (1.0 - alpha) + raw[i] * alpha).clamp(0.0, 1.0);
        weights[i] = (blended * 255.0).round() as u8;
    }

    // Primary & secondary archetypes
    let mut best = 0usize;
    let mut second = 1usize;
    let mut bv = 0u8;
    let mut sv = 0u8;
    for i in 0..AI_DOCTRINE_AXES {
        // Crisis only takes primary slot when actually acute.
        let v = if i == AI_ARCH_CRISIS as usize && weights[i] < 130 {
            0
        } else {
            weights[i]
        };
        if v > bv {
            second = best;
            sv = bv;
            best = i;
            bv = v;
        } else if v > sv {
            second = i;
            sv = v;
        }
    }

    // Rival focus: strongest hostile bordering country (or existing rival).
    let mut rival_focus: i16 = -1;
    let mut best_threat = 0.0f32;
    let b_start = sc.border_offsets[c];
    let b_end = sc.border_offsets[c + 1];
    for &nb in &sc.border_neighbors[b_start..b_end] {
        let nu = nb as usize;
        if nu >= state.n_countries || nu == c {
            continue;
        }
        let rel = get_relation(state, c, nu);
        let hostile = if is_rival(state, c, nu) {
            1.6
        } else if rel < -15.0 {
            1.2
        } else if rel < 5.0 {
            0.7
        } else {
            0.2
        };
        let threat = state.country_military_power[nu] * hostile;
        if threat > best_threat {
            best_threat = threat;
            rival_focus = nu as i16;
        }
    }

    // War preparedness score (0..255)
    let supply_ok = sc.mil_supply_est[c];
    let prep = ((1.0 - debt_ratio.min(1.0)) * 0.35
        + supply_ok.min(1.1) * 0.35
        + (1.0 - avg_unrest) * 0.15
        + if state.country_treasury[c] > 18_000.0 { 0.15 } else { 0.0 })
    .clamp(0.0, 1.0);

    // Clear high-level Strategic Goal
    let goal = if at_war {
        AI_GOAL_WIN_WAR
    } else if debt_ratio > 0.60 || streak >= 4 || (state.country_treasury[c] < 1_500.0 && net < 0.0) {
        AI_GOAL_STABILIZE_DEBT
    } else if avg_unrest > 0.34 {
        AI_GOAL_CALM_UNREST
    } else if sc.worst_ratio > 1.38 || avg_access < 0.60 {
        AI_GOAL_FIX_BOTTLENECK
    } else if sc.colonial_scarcity > 0.32 && laws[3] != 0 {
        AI_GOAL_COLONIAL_RELIEF
    } else if best == AI_ARCH_INDUSTRIAL as usize {
        AI_GOAL_INDUSTRIALIZE
    } else if best == AI_ARCH_MARITIME as usize || best == AI_ARCH_COLONIAL as usize {
        AI_GOAL_EXPAND_TRADE
    } else if best == AI_ARCH_MILITARIST as usize {
        AI_GOAL_REARM_DETER
    } else if best == AI_ARCH_REFORMIST as usize {
        AI_GOAL_MODERNIZE_STATE
    } else {
        AI_GOAL_BALANCED
    };

    let mem = AiMemory {
        primary_archetype: best as u8,
        secondary_archetype: second as u8,
        strategic_goal: goal,
        target_bottleneck_good: sc.worst_good,
        doctrine_weights: weights,
        rival_focus,
        deficit_streak: streak,
        war_prep_score: (prep * 255.0).round() as u8,
        last_review_week: state.total_weeks.max(1),
    };
    state.ai_memory[c] = mem;
    mem
}

/// Estimates live weekly profit of building `bld_id` at production method `pm_idx` for country `c`.
#[inline]
fn estimate_pm_profit(
    sc: &AiScratch,
    laws: &[u8; LAW_CATEGORY_COUNT],
    bld_id: usize,
    pm_idx: usize,
    access: f32,
) -> (f32, f32) {
    let def = &BUILDINGS[bld_id];
    let pm = &def.pms[pm_idx];
    let law_mult = law_building_output_mult(laws, bld_id);
    let mut rev = 0.0f32;
    let mut out_urgency = 0.0f32;
    for out in pm.outputs {
        let g = out.good_id as usize;
        let base = GOODS[g].base_price;
        let ratio = sc.price_ratio[g];
        rev += out.amount * law_mult * base * ratio;
        out_urgency += sc.chain_pressure[g];
    }
    let mut cost = def.base_upkeep;
    for inp in pm.inputs {
        let g = inp.good_id as usize;
        let base = GOODS[g].base_price;
        cost += inp.amount * base * sc.price_ratio[g];
    }
    for wf in pm.workforce {
        cost += wf.workers * (PROFESSIONS[wf.profession_id as usize].base_wage / 10.0);
    }
    let profit = (rev - cost) * (0.65 + 0.35 * access);
    (profit, out_urgency)
}

/// Checks if any input of `pm_idx` is catastrophically scarce (blocks reckless PM upgrades).
#[inline]
fn pm_has_starved_input(state: &SimState, sc: &AiScratch, c: usize, bld_id: usize, pm_idx: usize, thresh: f32) -> bool {
    let m_base = c * GOOD_COUNT;
    let tech = state.country_tech_level[c];
    for inp in BUILDINGS[bld_id].pms[pm_idx].inputs {
        let g = inp.good_id as usize;
        if g == GOOD_ELECTRICITY && sc.bld_totals[BLD_POWER_PLANT] < 0.5 {
            return true;
        }
        if !good_unlocked(g, tech) {
            return true;
        }
        if sc.price_ratio[g] >= thresh
            && state.mkt_supply[m_base + g] < state.mkt_demand[m_base + g] * 0.40
        {
            return true;
        }
    }
    false
}

/// Queues a construction item if affordable and strictly respecting locks & `no_debt_guard`.
fn ai_queue_building(
    state: &mut SimState,
    c: usize,
    state_id: usize,
    bld_id: usize,
    no_debt_guard: bool,
    max_queue: u16,
    active_for_c: &mut u16,
) -> bool {
    if state_id >= state.n_states || bld_id >= BUILDING_COUNT || *active_for_c >= max_queue {
        return false;
    }
    let bidx = SimState::bld_idx(state_id, bld_id);
    if state.bld_locked[bidx] != 0 {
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
    if def.resource_cap_idx < 6 {
        let cap = state.state_res_caps[state_id * 6 + def.resource_cap_idx as usize];
        let cur = state.bld_level[bidx];
        if cur + 0.05 >= cap {
            return false;
        }
    }
    let cost = def.construction_cost;
    let is_cmd = crate::catalog::is_command_economy(state.country_laws[SimState::law_idx(c, 2)]);
    let cash_cost = cost * crate::economy::CASH_PER_CONST_PT;
    let use_private = !is_cmd && state.country_investment_pool[c] >= cash_cost * 0.92;
    let min_treasury = if no_debt_guard {
        cash_cost * 2.8 + 2_000.0
    } else {
        cash_cost * 1.45
    };
    if !is_cmd && !use_private && state.country_treasury[c] < min_treasury {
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
        state.push_ai_log(c, 0, AI_ACT_BUILD, state_id as i32, bld_id as i32);
    }
    true
}

/// Domain 0: Multi-tier bottleneck ROI construction solver + profit-checked PM management.
fn run_economy_domain(
    state: &mut SimState,
    sc: &mut AiScratch,
    c: usize,
    owned: &[u16],
    mem: &AiMemory,
    tier: u8,
    no_debt: bool,
    active_const: &mut u16,
) {
    let is_player = c as u16 == state.player_country_id;
    let tech = state.country_tech_level[c];
    let laws = get_laws_arr(state, c);
    let res_cap_e = gold_reserve_cap(state, c).max(10_000.0);
    let flush_cash = state.country_treasury[c] > res_cap_e * 0.50;
    let base_max_q = ((state.country_construction_pts[c] / 12.0).ceil() as u16)
        .clamp(1, if tier == 0 { 8 } else if tier == 1 { 5 } else { 2 });
    let max_queue = if flush_cash { base_max_q + 2 } else { base_max_q };

    let w_mar = doctrine_w(mem, AI_ARCH_MARITIME as usize);
    let w_ind = doctrine_w(mem, AI_ARCH_INDUSTRIAL as usize);
    let w_agr = doctrine_w(mem, AI_ARCH_AGRARIAN as usize);
    let w_fin = doctrine_w(mem, AI_ARCH_FINANCIAL as usize);
    let w_mil = doctrine_w(mem, AI_ARCH_MILITARIST as usize);
    let w_ref = doctrine_w(mem, AI_ARCH_REFORMIST as usize);
    let w_col = doctrine_w(mem, AI_ARCH_COLONIAL as usize);
    let w_cri = doctrine_w(mem, AI_ARCH_CRISIS as usize);

    let at_war = sc.at_war[c] != 0;
    let bur_deficit = (-state.country_bureaucracy[c]).max(0.0);
    let avg_lit = state.country_literacy[c].clamp(0.02, 1.0);
    let n_states_f = owned.len().max(1) as f32;

    // 1. Smart construction scoring across candidate (state, building) pairs.
    if *active_const < max_queue {
        // Limit inner scan states for very large empires & minors to stay ultra-fast.
        let step = if tier == 2 && owned.len() > 4 {
            owned.len() / 4
        } else if tier == 1 && owned.len() > 12 {
            owned.len() / 12
        } else if owned.len() > 24 {
            owned.len() / 24
        } else {
            1
        };

        let is_cmd = crate::catalog::is_command_economy(laws[2]);
        let inv_pool = state.country_investment_pool[c];
        let treas = state.country_treasury[c];
        let mut afford_mask = 0u32;
        let mut law_mult_arr = [1.0f32; BUILDING_COUNT];
        let mut pm0_base = [(0.0f32, 0.0f32); 15];
        for b in 0..BUILDING_COUNT {
            let def = &BUILDINGS[b];
            if def.pms[0].tech_req > tech {
                continue;
            }
            let cash_cost = def.construction_cost * crate::economy::CASH_PER_CONST_PT;
            let use_priv = !is_cmd && inv_pool >= cash_cost * 0.92;
            let min_cash = if no_debt { cash_cost * 2.8 + 2_000.0 } else { cash_cost * 1.45 };
            if !is_cmd && !use_priv && treas < min_cash {
                continue;
            }
            let lm = law_building_output_mult(&laws, b);
            law_mult_arr[b] = lm;
            if b < 15 && lm < 0.40 && b != BLD_GRAIN_FARM && b != BLD_FIBER_ESTATE {
                continue;
            }
            afford_mask |= 1u32 << b;
            if b < 15 {
                pm0_base[b] = estimate_pm_profit(sc, &laws, b, 0, 1.0);
            }
        }
        let mut best_score = 0.12f32;
        let mut best_state = 0usize;
        let mut best_bld = BUILDING_COUNT;

        let mut idx_s = (state.total_weeks as usize + c) % step.max(1);
        while idx_s < owned.len() && afford_mask != 0 {
            let s = owned[idx_s] as usize;
            idx_s += step.max(1);

            let access = state.state_market_access[s].clamp(0.10, 1.0);
            let access_mult = 0.65 + 0.35 * access;
            let infra = state.state_infra[s].max(1.0);
            let used = state.state_infra_used[s].max(0.1);
            let infra_pressure = (used / infra).clamp(0.0, 2.5);
            let lit = state.state_avg_lit[s].clamp(0.02, 1.0);
            let unrest = state.state_unrest[s].clamp(0.0, 1.0);
            let dev = state.state_devastation[s].clamp(0.0, 1.0);
            let coastal = state.state_coastal[s] != 0;
            let river = state.state_river[s] != 0;
            let pop_k = (state.state_pop_total[s] / 100_000.0).clamp(0.3, 8.0);
            let s_queue_pen = 1.0 / (1.0 + sc.state_in_queue[s] as f32 * 0.45);
            let b_base = s * BUILDING_COUNT;

            let mut bm = afford_mask;
            while bm != 0 {
                let b = bm.trailing_zeros() as usize;
                bm &= bm - 1;
                let bidx = b_base + b;
                if state.bld_locked[bidx] != 0 {
                    continue;
                }
                let def = &BUILDINGS[b];
                if def.requires_coastal && !coastal {
                    continue;
                }
                if def.requires_river && !river {
                    continue;
                }
                let cur_lvl = state.bld_level[bidx];
                if def.resource_cap_idx < 6 {
                    let cap = state.state_res_caps[s * 6 + def.resource_cap_idx as usize];
                    if cur_lvl + 0.05 >= cap {
                        continue;
                    }
                }

                let mut score = if b <= 14 {
                    // Extraction & Manufacturing: precomputed country-level marginal ROI * access!
                    let (profit_base, out_urg) = pm0_base[b];
                    let profit = profit_base * access_mult;
                    let base_roi = (profit / def.construction_cost.max(80.0)).max(-0.08);
                    let mut val = (base_roi * 3.8 + out_urg * 0.95) * (0.55 + 0.45 * access) * (0.85 + 0.15 * pop_k.min(2.5));

                    // Archetype specialization tilts (emergence of distinct national economies!)
                    match b {
                        BLD_GRAIN_FARM | BLD_FIBER_ESTATE => {
                            val *= 0.85 + w_agr * 0.72 + if sc.price_ratio[GOOD_GRAIN] > 1.25 { 0.55 } else { 0.0 };
                        }
                        BLD_TIMBER_CAMP | BLD_SAWMILL => {
                            val *= 0.85 + w_agr * 0.25 + w_ind * 0.22;
                        }
                        BLD_COAL_MINE | BLD_IRON_MINE | BLD_OIL_WELL => {
                            val *= 0.88 + w_ind * 0.75 + if b == BLD_OIL_WELL && tech >= 4 { 0.40 } else { 0.0 };
                        }
                        BLD_STEEL_FOUNDRY | BLD_TOOL_WORKS => {
                            val *= 0.85 + w_ind * 0.82 + if tech >= 2 { 0.28 } else { 0.0 };
                        }
                        BLD_POWER_PLANT => {
                            let elec_need = if sc.bld_totals[BLD_POWER_PLANT] < n_states_f * 0.22 { 0.95 } else { 0.35 };
                            val = val.max(0.25) * (0.85 + w_ind * 0.65 + elec_need);
                        }
                        BLD_ARMS_FOUNDRY => {
                            val *= 0.72 + w_mil * 0.78 + if at_war { 0.90 } else { 0.0 } + if tech >= 5 { 0.25 } else { 0.0 };
                        }
                        BLD_TEXTILE_MILL | BLD_FURNITURE | BLD_PAPER_MILL | BLD_PRECISION_GUILD => {
                            val *= 0.85 + w_ind * 0.38 + w_fin * 0.28;
                        }
                        _ => {}
                    }
                    // Crisis stabilizer prioritizes immediate cash-flow positive & food security
                    if w_cri > 0.55 && b != BLD_GRAIN_FARM && profit < 0.0 {
                        val *= 0.35;
                    }
                    val
                } else if b <= 18 {
                    // Logistics: exact infra/access bottleneck solver
                    let need = (infra_pressure - 0.72).max(0.0) * 1.45 + (0.76 - access).max(0.0) * 2.6;
                    match b {
                        BLD_ROAD_DEPOT => {
                            if tech >= 3 && cur_lvl >= 1.0 { need * 0.42 } else { need * 0.92 + 0.08 }
                        }
                        BLD_PORT_DOCK => {
                            let h = state.state_harbor[s].max(0.2);
                            (need * 0.65 + h * (0.35 + w_mar * 0.85 + w_col * 0.65)) / (1.0 + cur_lvl * 0.32)
                        }
                        BLD_CANAL_LOCK => {
                            (need * 0.78 + 0.22 + w_ind * 0.28) / (1.0 + cur_lvl * 0.45)
                        }
                        BLD_RAIL_DEPOT => {
                            (need * 1.25 + 0.42 + w_ind * 0.68 + if infra_pressure > 0.95 { 0.85 } else { 0.0 })
                                / (1.0 + cur_lvl * 0.35)
                        }
                        _ => 0.0,
                    }
                } else if b <= 22 {
                    // Commerce: Banks, Trade Companies (colonial relief!), Markets & Warehouses
                    match b {
                        BLD_URBAN_MARKET => (0.24 + pop_k * 0.14 + w_fin * 0.25) / (1.0 + cur_lvl * 0.42),
                        BLD_WAREHOUSE => (0.14 + (sc.worst_ratio - 1.22).max(0.0) * 1.15) / (1.0 + cur_lvl * 0.50),
                        BLD_BANK_EXCHANGE => {
                            let debt_need = (state.country_debt[c] / state.country_credit_limit[c].max(1.0)).min(1.0);
                            (0.22 + w_fin * 0.88 + w_mar * 0.28 + debt_need * 0.45 + lit * 0.22)
                                / (1.0 + cur_lvl * 0.38)
                        }
                        BLD_TRADE_COMPANY => {
                            let col_need = sc.colonial_scarcity * 1.65;
                            let coast_b = if coastal { 0.28 } else { 0.0 };
                            (0.20 + col_need + coast_b + w_col * 0.95 + w_mar * 0.75)
                                / (1.0 + cur_lvl * 0.35)
                        }
                        _ => 0.0,
                    }
                } else {
                    // Civic: Admin, University, Barracks, Press & Hospital
                    match b {
                        BLD_ADMIN_CENTER => {
                            let b_need = if bur_deficit > 1.0 { 0.95 + (bur_deficit / 60.0).min(1.0) } else { 0.10 };
                            (b_need + pop_k * 0.08) / (1.0 + cur_lvl * 0.45)
                        }
                        BLD_UNIVERSITY => {
                            let lit_gap = (0.72 - avg_lit).max(0.0);
                            let cap_b = if s == state.country_capital_state[c] as usize { 0.36 } else { 0.0 };
                            let underbuilt = if sc.bld_totals[BLD_UNIVERSITY] < n_states_f * 0.55 { 0.65 } else { 0.16 };
                            let flush_b = if flush_cash { 0.45 } else { 0.0 };
                            (underbuilt + lit_gap * 0.90 + cap_b + flush_b + w_ref * 0.55 + w_ind * 0.38)
                                / (1.0 + cur_lvl * 0.40)
                        }
                        BLD_BARRACKS => {
                            let threat = if at_war { 1.15 } else { w_mil * 0.62 };
                            let def_b = if mem.rival_focus >= 0 { 0.24 } else { 0.0 };
                            let flush_b = if flush_cash { 0.28 } else { 0.0 };
                            (0.10 + threat + def_b + flush_b) / (1.0 + cur_lvl * 0.40)
                        }
                        BLD_PRESS_HOSPITAL => {
                            let health_need = (unrest * 1.65) + dev * 1.1 + (0.45 - lit).max(0.0) * 0.45;
                            let flush_b = if flush_cash { 0.30 } else { 0.0 };
                            (0.12 + health_need + flush_b + w_ref * 0.32) / (1.0 + cur_lvl * 0.42)
                        }
                        _ => 0.0,
                    }
                };

                // Queue diversity & anti-clustering penalties
                let q_pen = 1.0 / (1.0 + sc.bld_in_queue[b] as f32 * 0.65);
                score *= q_pen * s_queue_pen;

                if score > best_score {
                    best_score = score;
                    best_state = s;
                    best_bld = b;
                }
            }
        }

        if best_bld < BUILDING_COUNT {
            if ai_queue_building(state, c, best_state, best_bld, no_debt, max_queue, active_const) {
                sc.bld_in_queue[best_bld] = sc.bld_in_queue[best_bld].saturating_add(1);
                if best_state < sc.state_in_queue.len() {
                    sc.state_in_queue[best_state] = sc.state_in_queue[best_state].saturating_add(1);
                }
            }
        }
    }

    // 2. Profit-checked PM upgrades (quarterly staggered review — 4x faster, still ultra-responsive).
    let do_pm_review = is_player || state.total_weeks % 16 < 4;
    if do_pm_review && tech > 0 {
        for &su in owned {
            let s = su as usize;
            let access = state.state_market_access[s].clamp(0.15, 1.0);
            let b_base = s * BUILDING_COUNT;
            for b in 0..BUILDING_COUNT {
                let bidx = b_base + b;
                if state.bld_level[bidx] <= 0.0 || state.bld_locked[bidx] != 0 {
                    continue;
                }
                let cur_pm = state.bld_pm[bidx] as usize;
                if cur_pm < 2 && BUILDINGS[b].pms[cur_pm + 1].tech_req <= tech {
                    let next_pm = cur_pm + 1;
                    let can_up = if b <= 14 {
                        if pm_has_starved_input(state, sc, c, b, next_pm, 1.62) {
                            false
                        } else {
                            let (p_cur, _) = estimate_pm_profit(sc, &laws, b, cur_pm, access);
                            let (p_nxt, _) = estimate_pm_profit(sc, &laws, b, next_pm, access);
                            p_nxt >= p_cur * 0.96 - 1.5
                        }
                    } else {
                        !pm_has_starved_input(state, sc, c, b, next_pm, 1.68)
                    };
                    if can_up {
                        state.bld_pm[bidx] = next_pm as u8;
                        if is_player {
                            state.push_ai_log(c, 0, AI_ACT_PM_UPGRADE, s as i32, b as i32);
                        }
                    }
                } else if cur_pm > 0 && b <= 14 && state.bld_profit[bidx] < -28.0 {
                    if pm_has_starved_input(state, sc, c, b, cur_pm, 1.58) {
                        state.bld_pm[bidx] = (cur_pm - 1) as u8;
                        if is_player {
                            state.push_ai_log(c, 0, AI_ACT_PM_DOWNGRADE, s as i32, b as i32);
                        }
                    }
                }
            }
        }
    }
}

/// Domain 1: Multi-partner profitable trade route discovery, pruning dead routes, and dynamic tariffs.
fn run_trade_domain(
    state: &mut SimState,
    sc: &AiScratch,
    c: usize,
    mem: &AiMemory,
    tier: u8,
    no_debt: bool,
    active_routes: u16,
) {
    let is_player = c as u16 == state.player_country_id;
    let laws = get_laws_arr(state, c);
    let trade_law = laws[3];
    let w_mar = doctrine_w(mem, AI_ARCH_MARITIME as usize);
    let w_col = doctrine_w(mem, AI_ARCH_COLONIAL as usize);
    let w_agr = doctrine_w(mem, AI_ARCH_AGRARIAN as usize);
    let w_cri = doctrine_w(mem, AI_ARCH_CRISIS as usize);

    // 1. Prune persistently unprofitable or embargoed routes owned by this country (respecting locks).
    let (cand_rid, cand_partner, cand_gid) = sc.route_to_close[c];
    if cand_rid != 0 && !state.locked_routes.contains(&cand_rid) {
        if close_trade_route(state, cand_rid) && is_player {
            state.push_ai_log(c, 1, AI_ACT_TRADE_CLOSE, cand_partner as i32, cand_gid as i32);
        }
    }

    // 2. Open high-margin bottleneck/colonial route (disabled under Isolationism).
    let max_routes: u16 = match (tier, w_mar > 0.55 || w_col > 0.55) {
        (0, true) => 12,
        (0, false) => 8,
        (1, true) => 8,
        (1, false) => 6,
        (_, true) => 5,
        (_, false) => 4,
    };
    let scan_this_tick = is_player
        || tier == 0
        || (tier == 1 && (state.total_weeks / 4 + c as u32) % 2 == 0)
        || (tier == 2 && (state.total_weeks / 4 + c as u32) % 4 == 0);
    // Command Economy FX safeguard: if FX is very low, prioritize exporting surpluses instead of new cash imports.
    let is_cmd_trade = crate::catalog::is_command_economy(laws[2]);
    let fx_low = is_cmd_trade && state.country_fx_reserve.get(c).copied().unwrap_or(0.0) < 1_000.0;
    if scan_this_tick && trade_law != 0 && !fx_low && active_routes < max_routes && state.n_countries > 1 {
        let tech = state.country_tech_level[c];
        let mut best_score = 4.2f32;
        let mut best_partner = 0usize;
        let mut best_good = 0usize;
        let mut found = false;

        // Candidate partners: top global hubs + bordering neighbors + 1 rotating explorer.
        let mut cands = [0u16; 20];
        let mut n_cands = 0usize;
        let push_cand = |arr: &mut [u16; 20], len: &mut usize, pid: u16, self_c: usize| {
            if pid as usize == self_c || *len >= arr.len() {
                return;
            }
            for k in 0..*len {
                if arr[k] == pid {
                    return;
                }
            }
            arr[*len] = pid;
            *len += 1;
        };

        for k in 0..sc.top_partner_count {
            push_cand(&mut cands, &mut n_cands, sc.top_partners[k], c);
        }
        let bs = sc.border_offsets[c];
        let be = sc.border_offsets[c + 1];
        for &nb in &sc.border_neighbors[bs..be] {
            push_cand(&mut cands, &mut n_cands, nb, c);
            if n_cands >= 18 {
                break;
            }
        }
        let explorer = state.rng.range_u32(state.n_countries as u32) as u16;
        push_cand(&mut cands, &mut n_cands, explorer, c);

        let partner_limit = if tier == 2 { n_cands.min(6) } else { n_cands };
        for pi in 0..partner_limit {
            let p = cands[pi] as usize;
            if p >= state.n_countries {
                continue;
            }
            if (sc.at_war[c] != 0 && sc.at_war[p] != 0 && are_countries_at_war(state, c as u16, p as u16))
                || sc.has_ag_fast(c, p, AgreementKind::Embargo)
            {
                continue;
            }
            let gmask = state.country_good_mask[c] & state.country_good_mask[p];
            // Hoist bilateral pact & shipping friction check OUTSIDE the 54-good loop (54x faster!).
            let in_cu = sc.has_ag_fast(p, c, AgreementKind::CustomsUnion);
            let has_pact = !in_cu && sc.has_ag_fast(p, c, AgreementKind::TradePact);
            let pact_mult = if in_cu { 0.65 } else if has_pact { 0.72 } else { 1.0 };
            let avg_fric = 0.5 * (sc.trade_fric[p] + sc.trade_fric[c]);
            let base_ship = 0.5 * (state.country_ship_cost[p] + state.country_ship_cost[c]).max(0.4) * 0.45 * avg_fric * pact_mult;
            let t_imp_base = if in_cu || has_pact { 0.0 } else { state.country_tariff_level[c].max(0.0) * 0.5 + sc.law_tariff_base[c] * 0.5 };
            let t_exp_base = if in_cu || has_pact { 0.0 } else { state.country_tariff_level[p].max(0.0) * 0.5 + sc.law_tariff_base[p] * 0.5 };
            let m_c = c * GOOD_COUNT;
            let m_p = p * GOOD_COUNT;
            for g in 0..GOOD_COUNT {
                if g == GOOD_ELECTRICITY || (gmask & (1u128 << g)) == 0 || !good_unlocked(g, tech) {
                    continue;
                }
                if sc.existing_routes_good[g] >= 2 {
                    continue;
                }
                let p_dst = state.mkt_price[m_c + g];
                let p_src = state.mkt_price[m_p + g];
                if p_dst <= p_src * 1.08 {
                    continue;
                }
                let transport_cost = (base_ship * GOODS[g].transport_weight).max(0.05);
                let g_imp = state.mkt_tariff[m_c + g];
                let g_exp = state.mkt_tariff[m_p + g];
                let eff_rate = if in_cu || has_pact {
                    0.65 * g_imp.min(0.0) + 0.35 * g_exp.min(0.0)
                } else {
                    0.65 * (g_imp.max(0.0) * 0.5 + t_imp_base).min(0.6)
                        + 0.35 * (g_exp.max(0.0) * 0.5 + t_exp_base).min(0.6)
                };
                let margin = p_dst - p_src - transport_cost - p_dst * eff_rate;
                if margin <= 1.2 {
                    continue;
                }
                let is_col = COLONIAL_GOODS.contains(&g);
                let col_mult = if is_col { 1.32 + w_col * 0.55 } else { 1.0 };
                let urgency = 1.0 + sc.chain_pressure[g] * 1.15;
                let dup_pen = if sc.existing_routes_good[g] > 0 { 0.55 } else { 1.0 };
                let score = margin * urgency * col_mult * dup_pen * (0.85 + w_mar * 0.38);
                if score > best_score {
                    best_score = score;
                    best_partner = p;
                    best_good = g;
                    found = true;
                }
            }
        }

        if found {
            // Avoid exact duplicate (partner, good) pair.
            let dup = state.trade_routes.iter().any(|r| {
                r.active
                    && r.from_country == best_partner as u16
                    && r.to_country == c as u16
                    && r.good_id == best_good as u8
            });
            if !dup {
                let vol = if tier == 0 { 12.0 } else { 8.0 };
                if open_trade_route(state, best_partner as u16, c as u16, best_good as u8, vol)
                    .is_some()
                    && is_player
                {
                    state.push_ai_log(c, 1, AI_ACT_TRADE_OPEN, best_partner as i32, best_good as i32);
                }
            }
        }
    }

    // 3. Dynamic per-good tariffs & targeted input subsidies.
    let solvent = state.country_treasury[c] > 10_000.0 && !no_debt && w_cri < 0.55;
    let prot_bias = if trade_law == 1 {
        0.08
    } else if trade_law == 3 {
        -0.06
    } else {
        0.0
    } + w_agr * 0.05
        + if w_cri > 0.55 { 0.08 } else { 0.0 };

    let mut changed_tariff: Option<(usize, f32)> = None;
    for &g in &CRITICAL_INPUT_GOODS {
        let idx = SimState::mkt_idx(c, g);
        let cur = state.mkt_tariff[idx];
        let target = if sc.price_ratio[g] > 1.38 && solvent {
            -0.10
        } else if sc.price_ratio[g] > 1.22 {
            0.0
        } else {
            (0.08 + prot_bias).clamp(0.0, 0.30)
        };
        if (cur - target).abs() >= 0.06 {
            set_good_tariff(state, c, g, target);
            changed_tariff = Some((g, target));
        }
    }
    if w_cri > 0.45 || trade_law == 1 {
        for &g in &LUXURY_TAX_GOODS {
            let idx = SimState::mkt_idx(c, g);
            let target = (0.18 + prot_bias).clamp(0.06, 0.42);
            if (state.mkt_tariff[idx] - target).abs() >= 0.08 {
                set_good_tariff(state, c, g, target);
            }
        }
    }
    if is_player {
        if let Some((g, t)) = changed_tariff {
            state.push_ai_log(c, 1, AI_ACT_TARIFF, g as i32, (t * 100.0).round() as i32);
        }
    }
}

/// Domain 2: Hysteresis fiscal PID, consumption taxes, spending scales & coherent institutions.
fn run_budget_domain(
    state: &mut SimState,
    c: usize,
    owned: &[u16],
    mem: &AiMemory,
    no_debt: bool,
) {
    let is_player = c as u16 == state.player_country_id;
    let net = state.country_income[c] - state.country_expense[c];
    let credit = state.country_credit_limit[c].max(1.0);
    let debt_ratio = (state.country_debt[c] / credit).clamp(0.0, 1.5);
    let res_cap = gold_reserve_cap(state, c).max(10_000.0);
    let treas = state.country_treasury[c];
    let avg_unrest = if owned.is_empty() {
        0.0
    } else {
        owned.iter().map(|&s| state.state_unrest[s as usize]).sum::<f32>() / owned.len() as f32
    };

    // 0. Sovereign bankruptcy relief: AI declares bankruptcy before debt can spiral out of control.
    if !no_debt && state.country_debt[c] >= credit * 1.15 {
        let last_bw = state.country_bankrupt_week[c];
        let cd_done = last_bw == 0
            || state.total_weeks.saturating_sub(last_bw) >= crate::state::BANKRUPTCY_COOLDOWN_WEEKS;
        if cd_done && crate::budget::declare_bankruptcy(state, c) {
            if is_player {
                state.push_ai_log(c, 2, AI_ACT_TAX, 0, 2);
            }
            return;
        }
    }

    // 1. Tax rate with hysteresis & unrest safety cap.
    let old_tax = state.country_tax_rate[c];
    let tax_ceil = if avg_unrest > 0.35 { 0.34 } else { 0.44 };
    let acute_crunch = debt_ratio > 0.62
        || mem.deficit_streak >= 3
        || (net < -400.0 && treas < if no_debt { 10_000.0 } else { 4_500.0 });
    let healthy_surplus = treas > res_cap * 0.42 && net > 200.0 && debt_ratio < 0.14;

    if acute_crunch && old_tax < tax_ceil {
        state.country_tax_rate[c] = (old_tax + 0.02).min(tax_ceil);
    } else if healthy_surplus && old_tax > 0.15 {
        state.country_tax_rate[c] = (old_tax - 0.015).max(0.14);
    }
    if is_player && (state.country_tax_rate[c] - old_tax).abs() > 0.005 {
        let dir = if state.country_tax_rate[c] > old_tax { 1 } else { 0 };
        state.push_ai_log(
            c,
            2,
            AI_ACT_TAX,
            (state.country_tax_rate[c] * 100.0).round() as i32,
            dir,
        );
    }

    // 2. Luxury consumption taxes during fiscal crunch; eased during surpluses.
    let ctax_target = if acute_crunch {
        0.18
    } else if debt_ratio > 0.35 {
        0.10
    } else if healthy_surplus {
        0.02
    } else {
        0.06
    };
    for &g in &LUXURY_TAX_GOODS {
        let idx = SimState::mkt_idx(c, g);
        if (state.mkt_consumption_tax[idx] - ctax_target).abs() >= 0.05 {
            state.mkt_consumption_tax[idx] = ctax_target;
        }
    }

    // 3. Spending scales (Admin & Infra) respond smoothly to solvency & bureaucracy.
    if acute_crunch && no_debt {
        state.country_admin_scale[c] = (state.country_admin_scale[c] - 0.08).max(0.70);
        state.country_infra_scale[c] = (state.country_infra_scale[c] - 0.08).max(0.70);
    } else if healthy_surplus {
        state.country_admin_scale[c] = (state.country_admin_scale[c] + 0.05).min(1.15);
        state.country_infra_scale[c] = (state.country_infra_scale[c] + 0.05).min(1.15);
    } else if state.country_bureaucracy[c] < -5.0 && treas > 8_000.0 {
        state.country_admin_scale[c] = (state.country_admin_scale[c] + 0.05).min(1.12);
    }

    // 4. Coherent Institution scaling (all 5 institutions; avoids blind State Guard cuts & Secret Police R&D drag!).
    let gdp_pc = state.country_gdp[c] / (state.country_pop[c].max(10_000.0) * 0.001);
    let can_afford_up = (net > 200.0 || treas > res_cap * 0.50)
        && debt_ratio < 0.32
        && state.country_bureaucracy[c] > 4.0
        && treas > 10_000.0;
    let w_ref = doctrine_w(mem, AI_ARCH_REFORMIST as usize);
    let w_ind = doctrine_w(mem, AI_ARCH_INDUSTRIAL as usize);
    let w_mil = doctrine_w(mem, AI_ARCH_MILITARIST as usize);
    let w_col = doctrine_w(mem, AI_ARCH_COLONIAL as usize);
    let pb_clout = state.ig_clout[SimState::ig_idx(c, 4)];
    let auth_law = state.country_laws[SimState::law_idx(c, 0)];

    let mut targets = [0u8; INSTITUTION_COUNT];
    targets[0] = ((gdp_pc / 0.55) + w_ref * 1.4 + w_ind * 1.0).clamp(1.0, 5.0) as u8; // Education
    targets[1] = ((gdp_pc / 0.65) + w_ref * 1.0).clamp(1.0, 5.0) as u8; // Health
    // Policing: keep >=2 if Petite Bourgeoisie strong, avoid Secret Police (4/5) unless autocrat + high unrest
    let pol_cap: u8 = if (auth_law == 0 || auth_law == 8) && avg_unrest > 0.34 { 4 } else { 3 };
    let pol_floor: u8 = if pb_clout >= 0.14 { 2 } else { 1 };
    targets[2] = (((avg_unrest * 6.0) + w_mil * 1.5).clamp(pol_floor as f32, pol_cap as f32)) as u8;
    targets[3] = ((gdp_pc / 0.90) + w_ref * 1.2 + if avg_unrest > 0.25 { 1.0 } else { 0.0 }).clamp(0.0, 5.0) as u8; // Welfare
    targets[4] = ((w_col * 3.0) + (gdp_pc / 1.1)).clamp(0.0, 4.0) as u8; // Colonial/Admin

    let cur_inst = state.country_institutions[c];
    for i in 0..INSTITUTION_COUNT {
        if can_afford_up && cur_inst[i] < targets[i] {
            if set_institution_level(state, c, i, cur_inst[i] + 1) {
                if is_player {
                    state.push_ai_log(c, 2, AI_ACT_INSTITUTION, i as i32, (cur_inst[i] + 1) as i32);
                }
                break; // One institution step per review for fiscal stability
            }
        } else if acute_crunch && mem.deficit_streak >= 5 && cur_inst[i] > 1 {
            // Respect Petite Bourgeoisie defending State Guard / Policing unless truly desperate
            if i == 2 && cur_inst[i] == 2 && pb_clout >= 0.15 && debt_ratio < 0.85 {
                continue;
            }
            if set_institution_level(state, c, i, cur_inst[i] - 1) {
                if is_player {
                    state.push_ai_log(c, 2, AI_ACT_INSTITUTION, i as i32, (cur_inst[i] - 1) as i32);
                }
                break;
            }
        }
    }
}

/// Domain 3: Dynamic military factors, mobilization, live theater postures, and rational peace.
fn run_military_domain(state: &mut SimState, sc: &AiScratch, c: usize, mem: &AiMemory) {
    let is_player = c as u16 == state.player_country_id;
    let at_war = sc.at_war[c] != 0;
    let w_mil = doctrine_w(mem, AI_ARCH_MILITARIST as usize);
    let w_fin = doctrine_w(mem, AI_ARCH_FINANCIAL as usize);
    let w_cri = doctrine_w(mem, AI_ARCH_CRISIS as usize);

    // 1. Dynamic 3-factor military sizing (manpower / quality / supply).
    let (t_mp, t_qual, t_sup) = if at_war {
        (1.30, 1.25, 1.35)
    } else if w_cri > 0.60 {
        (0.72, 0.82, 0.82)
    } else if w_mil > 0.55 {
        (1.15, 1.22, 1.12)
    } else if w_fin > 0.55 {
        (0.85, 1.15, 1.10)
    } else {
        (0.95, 1.00, 1.00)
    };
    state.country_mil_manpower[c] += (t_mp - state.country_mil_manpower[c]) * 0.25;
    state.country_mil_quality[c] += (t_qual - state.country_mil_quality[c]) * 0.25;
    state.country_mil_supply[c] += (t_sup - state.country_mil_supply[c]) * 0.25;

    // 2. Smart mobilization / demobilization.
    let is_mob = state.country_mobilized[c] != 0;
    if at_war {
        let my_p = state.country_military_power[c].max(1.0);
        let mut max_enemy = 0.0f32;
        for w in &state.wars {
            if !w.active {
                continue;
            }
            if w.attacker_id == c as u16 {
                max_enemy = max_enemy.max(state.country_military_power[w.defender_id as usize]);
            } else if w.defender_id == c as u16 {
                max_enemy = max_enemy.max(state.country_military_power[w.attacker_id as usize]);
            }
        }
        if !is_mob && max_enemy >= my_p * 0.55 {
            if set_mobilization(state, c, true) && is_player {
                state.push_ai_log(c, 3, AI_ACT_MOBILIZE, 1, 0);
            }
        }
    } else if is_mob {
        if set_mobilization(state, c, false) && is_player {
            state.push_ai_log(c, 3, AI_ACT_MOBILIZE, 0, 0);
        }
    }

    // 3. Dynamic theater posture (`0=Hold, 1=Advance, 2=Raid & Blockade`).
    if at_war {
        let my_sup = sc.mil_supply_est[c];
        let my_eff = state.country_military_power[c] * my_sup;
        let w_mar = doctrine_w(mem, AI_ARCH_MARITIME as usize);
        let mut change: Option<(u32, u8)> = None;
        for th in &state.theaters {
            if !th.active {
                continue;
            }
            let (is_atk, enemy, cur_posture) = if th.attacker_id == c as u16 {
                (true, th.defender_id as usize, th.attacker_posture)
            } else if th.defender_id == c as u16 {
                (false, th.attacker_id as usize, th.defender_posture)
            } else {
                continue;
            };
            let _ = is_atk;
            let en_sup = sc.mil_supply_est[enemy];
            let en_eff = (state.country_military_power[enemy] * en_sup).max(1.0);
            let ratio = my_eff / en_eff;
            let want = if my_sup < 0.52 || ratio < 0.85 {
                0 // Hold & rebuild supply
            } else if ratio >= 1.18 && my_sup >= 0.70 {
                1 // Advance decisively
            } else if w_mar > 0.36 {
                2 // Maritime Raid & Blockade
            } else {
                0
            };
            if want != cur_posture {
                change = Some((th.id, want));
                break;
            }
        }
        if let Some((tid, posture)) = change {
            if set_theater_posture(state, tid, c as u16, posture) && is_player {
                state.push_ai_log(c, 3, AI_ACT_POSTURE, tid as i32, posture as i32);
            }
        }

        // 4. Smart peace negotiation (enforce victory or cut losses before collapse).
        let mut peace_act: Option<(u32, bool)> = None;
        for w in &state.wars {
            if !w.active {
                continue;
            }
            let (my_ws, en_ws, is_atk) = if w.attacker_id == c as u16 {
                (w.war_support_a, w.war_support_b, true)
            } else if w.defender_id == c as u16 {
                (w.war_support_b, w.war_support_a, false)
            } else {
                continue;
            };
            let _ = is_atk;
            if en_ws < 18.0 && my_ws > 25.0 {
                peace_act = Some((w.id, false)); // Enforce war goal!
                break;
            } else if my_ws < 24.0 || (w_cri > 0.82 && my_ws < 48.0) {
                peace_act = Some((w.id, true)); // Rational white peace
                break;
            }
        }
        if let Some((wid, white)) = peace_act {
            if offer_peace(state, wid, c as u16, white) && is_player {
                state.push_ai_log(c, 3, AI_ACT_PEACE, wid as i32, if white { 0 } else { 1 });
            }
        }
    }
}

/// Domain 4: Envoy orchestration, alliances, rivalries, diplomatic play responses, and opportunistic plays.
fn run_diplomacy_domain(
    state: &mut SimState,
    sc: &AiScratch,
    c: usize,
    mem: &AiMemory,
    tier: u8,
    no_war: bool,
) {
    let is_player = c as u16 == state.player_country_id;
    let w_mar = doctrine_w(mem, AI_ARCH_MARITIME as usize);
    let w_mil = doctrine_w(mem, AI_ARCH_MILITARIST as usize);
    let w_fin = doctrine_w(mem, AI_ARCH_FINANCIAL as usize);
    let w_col = doctrine_w(mem, AI_ARCH_COLONIAL as usize);
    let w_cri = doctrine_w(mem, AI_ARCH_CRISIS as usize);

    // 1. Orchestrate automated envoy slots cleanly by doctrine (preserve geopolitical rivalry instead of universal +75).
    let n_envoys = active_envoy_count(state, c);
    if n_envoys > 0 && c < state.envoy_tasks.len() {
        let has_rival = mem.rival_focus >= 0;
        let want: [u8; MAX_ENVOYS] = if w_mil > 0.48 || (tier <= 1 && has_rival) {
            [5, 1, 2, 3] // UndermineRivals, Neighbors, Allies, GreatPowers
        } else if w_mar > 0.52 || w_col > 0.52 || w_fin > 0.52 {
            [6, 5, 3, 4] // TradePartners, UndermineRivals, GreatPowers, CalmOutraged
        } else if w_cri > 0.55 {
            [4, 2, 1, 6] // CalmOutraged, Allies, Neighbors, TradePartners
        } else {
            [1, 6, 3, 2] // Neighbors, TradePartners, GreatPowers, Allies
        };
        for slot in 0..n_envoys {
            if state.envoy_tasks[c][slot] == 0
                || (state.total_weeks % 52 < 4 && state.envoy_tasks[c][slot] != want[slot])
            {
                // Write directly so weekly `tick_envoys_week` refreshes all targets in ONE batched O(ns) pass.
                state.envoy_tasks[c][slot] = want[slot];
            }
        }
    }

    // 2. React to active Diplomatic Plays (back down if hopelessly outgunned; GPs balance power!).
    let mut play_back_down: Option<u32> = None;
    let mut play_support: Option<(u32, u8)> = None;
    let my_pow = state.country_military_power[c].max(1.0);
    for p in &state.diplomatic_plays {
        if !p.active {
            continue;
        }
        if p.target == c as u16 && p.stage >= 1 {
            let init_pow = state.country_military_power[p.initiator as usize].max(1.0);
            if my_pow < init_pow * 0.55 && w_cri > 0.35 {
                play_back_down = Some(p.id);
                break;
            }
        } else if tier == 0 && c < 512 && p.initiator != c as u16 && p.target != c as u16 {
            if !p.backers_init.contains(c) && !p.backers_targ.contains(c) {
                if is_rival(state, c, p.initiator as usize)
                    && get_relation(state, c, p.target as usize) > -10.0
                {
                    play_support = Some((p.id, 2)); // Balance against rival!
                    break;
                }
            }
        }
    }
    if let Some(pid) = play_back_down {
        if back_down_play(state, pid, c as u16) && is_player {
            state.push_ai_log(c, 4, AI_ACT_DIPLO, pid as i32, 99);
        }
    } else if let Some((pid, side)) = play_support {
        support_play_side(state, pid, c as u16, side);
    }

    // 3. Alliances / Defensive Pacts & Rivalries (low frequency to stay crisp and avoid churn).
    if tier <= 1 && state.rng.next_f32() < 0.22 {
        let mut act: Option<(usize, u8)> = None;
        let rival = mem.rival_focus;
        if rival >= 0 && (rival as usize) < state.n_countries {
            let rv = rival as usize;
            let rv_pow = state.country_military_power[rv];
            // Declare rival if comparable & competitive; end rival if overwhelmingly weak.
            if !is_rival(state, c, rv)
                && rv_pow >= my_pow * 0.50
                && rv_pow <= my_pow * 1.90
                && get_relation(state, c, rv) <= 32.0
                && state.rival_mask[c].count_ones() < 2
            {
                act = Some((rv, 2));
            } else if is_rival(state, c, rv) && my_pow < rv_pow * 0.42 && w_cri > 0.45 {
                act = Some((rv, 3));
            } else if !sc.has_ag_fast(c, rv, AgreementKind::Alliance)
                && !sc.has_ag_fast(c, rv, AgreementKind::DefensivePact)
                && get_relation(state, c, rv) > 25.0
                && state.rng.next_f32() < 0.04
            {
                // Natural border friction prevents permanent Eurasia-wide diplomatic freeze.
                act = Some((rv, 1));
            }
        }
        // Seek Defensive Pact or Alliance with a strong friendly neighbor/hub (high threshold so Europe stays dynamic).
        if act.is_none() {
            let max_allies = if tier == 0 { 2 } else { 1 };
            let as_ = sc.ag_offsets[c];
            let ae_ = sc.ag_offsets[c + 1];
            let mut cur_allies = 0usize;
            for &entry in &sc.ag_partners[as_..ae_] {
                let k = (entry >> 16) as u8;
                if k == AgreementKind::Alliance as u8 || k == AgreementKind::DefensivePact as u8 {
                    cur_allies += 1;
                }
            }
            if cur_allies < max_allies {
                for k in 0..sc.top_partner_count {
                    let p = sc.top_partners[k] as usize;
                    if p == c || is_rival(state, c, p) || are_countries_at_war(state, c as u16, p as u16) {
                        continue;
                    }
                    let rel = get_relation(state, c, p);
                    if rel >= 45.0 && !sc.has_ag_fast(c, p, AgreementKind::Alliance) {
                        act = Some((p, 4));
                        break;
                    } else if rel >= 32.0
                        && !sc.has_ag_fast(c, p, AgreementKind::DefensivePact)
                        && w_cri < 0.70
                    {
                        act = Some((p, 5));
                        break;
                    }
                }
            }
        }
        if let Some((target, kind)) = act {
            if apply_diplomatic_action(state, c as u16, target as u16, kind) && is_player {
                state.push_ai_log(c, 4, AI_ACT_DIPLO, target as i32, kind as i32);
            }
        }
    }

    // 4. Opportunistic Diplomatic Play (NEVER suicidal, respects `AUTO_GUARD_NO_WAR`!).
    let active_wars_total = sc.at_war.iter().filter(|&&v| v != 0).count() / 2;
    let max_active_wars = (state.n_countries / 22).clamp(3, 5);
    let play_chance = if tier == 0 { 0.018 } else { 0.008 };
    let req_prep = if tier == 0 || w_mil > 0.45 { 125 } else { 140 };
    if !no_war
        && tier <= 1
        && active_wars_total < max_active_wars
        && sc.at_war[c] == 0
        && mem.war_prep_score >= req_prep
        && (w_mil > 0.32
            || mem.primary_archetype == AI_ARCH_MILITARIST
            || (tier == 0 && (w_col > 0.38 || mem.rival_focus >= 0))
            || (mem.primary_archetype == AI_ARCH_INDUSTRIAL && state.country_tech_level[c] >= 3))
        && state.diplomatic_plays.iter().filter(|p| p.active && p.initiator == c as u16).count() == 0
        && state.rng.next_f32() < play_chance
    {
        let bs = sc.border_offsets[c];
        let be = sc.border_offsets[c + 1];
        if bs < be {
        for &nb in &sc.border_neighbors[bs..be] {
            let nu = nb as usize;
            if nu >= state.n_countries || nu == c {
                continue;
            }
            if sc.has_ag_fast(c, nu, AgreementKind::Alliance)
                || sc.has_ag_fast(c, nu, AgreementKind::DefensivePact)
            {
                continue;
            }
            let rel_cap = if is_rival(state, c, nu) { 26.0 } else { 14.0 };
            if get_relation(state, c, nu) > rel_cap {
                continue;
            }
            let en_pow = state.country_military_power[nu].max(1.0);
            let req_ratio = if is_rival(state, c, nu) { 1.15 } else { 1.32 };
            if my_pow >= en_pow * req_ratio {
                let goal = if mem.primary_archetype == AI_ARCH_MARITIME {
                    GOAL_OPEN_MARKET
                } else {
                    GOAL_STATE_CESSION
                };
                // Pick a non-capital border state belonging to `nu` if goal is state cession.
                let mut goal_state = -1i16;
                if goal == GOAL_STATE_CESSION {
                    for s in 0..state.n_states {
                        if state.state_owner[s] == nu as i32 && state.country_capital_state[nu] != s as u16 {
                            goal_state = s as i16;
                            break;
                        }
                    }
                }
                if start_diplomatic_play(state, c as u16, nu as u16, goal, goal_state).is_some()
                    && is_player
                {
                    state.push_ai_log(c, 4, AI_ACT_PLAY, nu as i32, goal as i32);
                }
                break;
            }
        }
        }
    }

    // 5. Rival coalition response when a threatening neighbor grows dominant + occasional trade war.
    if tier <= 1 && (state.total_weeks.wrapping_add(c as u32 * 7)) % 52 == 0 {
        let bs = sc.border_offsets[c];
        let be = sc.border_offsets[c + 1];
        if bs < be {
            let mut threat: Option<usize> = None;
            for &nb in &sc.border_neighbors[bs..be] {
                let nu = nb as usize;
                if nu < state.n_countries
                    && nu != c
                    && state.country_military_power[nu] > my_pow * 1.65
                    && get_relation(state, c, nu) < 0.0
                {
                    threat = Some(nu);
                    break;
                }
            }
            if let Some(th_id) = threat {
                // Seek a defensive pact with another non-rival neighbor against the threat
                for &nb2 in &sc.border_neighbors[bs..be] {
                    let ally = nb2 as usize;
                    if ally != c
                        && ally != th_id
                        && ally < state.n_countries
                        && !is_rival(state, c, ally)
                        && !sc.has_ag_fast(c, ally, AgreementKind::DefensivePact)
                        && get_relation(state, c, ally) > 5.0
                    {
                        if apply_diplomatic_action(state, c as u16, ally as u16, 5) {
                            state.push_world_news(
                                crate::state::NEWS_COALITION_FORMED,
                                c as i16,
                                ally as i16,
                                -1,
                                0.9,
                                format!("Defensive Coalition: #{} & #{}", c + 1, ally + 1),
                                format!("Aligned to deter the rising power of Realm #{}.", th_id + 1),
                            );
                        }
                        break;
                    }
                }
                if state.rng.next_f32() < 0.15 {
                    state.push_world_news(
                        crate::state::NEWS_TRADE_WAR,
                        c as i16,
                        th_id as i16,
                        -1,
                        0.6,
                        format!("Trade Friction: #{} vs #{}", c + 1, th_id + 1),
                        "Competing tariffs and merchant restrictions tighten border trade.".to_string(),
                    );
                }
            }
        }
    }
}

/// Public bottleneck-aware & doctrine-aligned technology picker for both AI realms and `budget.rs`.
pub fn pick_smart_tech(state: &SimState, c: usize) -> i8 {
    if c >= state.n_countries {
        return -1;
    }
    let unlocked = state.country_tech_unlocked[c];
    let mem = if c < state.ai_memory.len() {
        state.ai_memory[c]
    } else {
        AiMemory::default()
    };
    let w_ind = doctrine_w(&mem, AI_ARCH_INDUSTRIAL as usize);
    let w_mar = doctrine_w(&mem, AI_ARCH_MARITIME as usize);
    let w_fin = doctrine_w(&mem, AI_ARCH_FINANCIAL as usize);
    let w_ref = doctrine_w(&mem, AI_ARCH_REFORMIST as usize);
    let w_col = doctrine_w(&mem, AI_ARCH_COLONIAL as usize);

    let m_base = c * GOOD_COUNT;
    let sugar_p = state.mkt_price[m_base + GOOD_SUGAR] / GOODS[GOOD_SUGAR].base_price;
    let dye_p = state.mkt_price[m_base + GOOD_DYES] / GOODS[GOOD_DYES].base_price;
    let coffee_p = state.mkt_price[m_base + GOOD_COFFEE] / GOODS[GOOD_COFFEE].base_price;
    let tea_p = state.mkt_price[m_base + GOOD_TEA] / GOODS[GOOD_TEA].base_price;
    let rubber_p = state.mkt_price[m_base + GOOD_RUBBER] / GOODS[GOOD_RUBBER].base_price;
    let silk_p = state.mkt_price[m_base + GOOD_SILK] / GOODS[GOOD_SILK].base_price;
    let exwood_p = state.mkt_price[m_base + GOOD_EXOTIC_WOOD] / GOODS[GOOD_EXOTIC_WOOD].base_price;

    let access = state.country_avg_access[c].clamp(0.1, 1.0);
    let lit = state.country_literacy[c].clamp(0.02, 1.0);
    let bur_low = state.country_bureaucracy[c] < 0.0;

    let mut best_id: i8 = -1;
    let mut best_score = f32::NEG_INFINITY;
    for tid in 0..TECH_COUNT {
        if !can_research_tech(unlocked, tid) {
            continue;
        }
        let node = &TECH_TREE[tid];
        let branch_bonus = match node.branch {
            TechBranch::Production => 0.8 + w_ind * 1.45,
            TechBranch::Logistics => 0.8 + (w_mar + w_fin) * 0.82,
            TechBranch::Statecraft => 0.75 + w_ref * 1.40,
        };
        let mut need_bonus = 0.0f32;
        match tid {
            // Industrial & synthetic chemical colonial alternatives
            6 => {
                if sugar_p > 1.25 {
                    need_bonus += 1.45 + w_col * 0.5;
                }
                need_bonus += w_ind * 0.65;
            }
            7 => {
                if dye_p > 1.22 || coffee_p > 1.22 || tea_p > 1.22 {
                    need_bonus += 1.85 + w_col * 0.65;
                }
            }
            8 => {
                if rubber_p > 1.22 || silk_p > 1.22 {
                    need_bonus += 1.90 + w_col * 0.65;
                }
                need_bonus += w_ind * 0.75;
            }
            9 => {
                if exwood_p > 1.22 {
                    need_bonus += 1.65;
                }
            }
            // Logistics & rail bottlenecks
            11 | 12 | 16 | 19 => {
                if access < 0.68 {
                    need_bonus += 1.35;
                }
                if tid == 16 {
                    need_bonus += w_ind * 0.70 + 0.45;
                }
            }
            // Bureaucracy, tax waste & literacy
            20 | 22 | 25 => {
                if bur_low {
                    need_bonus += 1.25;
                }
            }
            21 | 23 | 27 => {
                if lit < 0.42 {
                    need_bonus += 1.15;
                }
            }
            _ => {}
        }
        // Gentle efficiency bias toward reachable costs (prevents stalling without ignoring high-value synthetic breakthroughs).
        let cost_factor = 1000.0 / (node.cost.sqrt() * 26.0 + 450.0);
        let score = (branch_bonus + need_bonus) * cost_factor;
        if score > best_score {
            best_score = score;
            best_id = tid as i8;
        }
    }
    best_id
}

/// Domain 5: Ensures the nation researches the highest-value bottleneck technology.
fn run_research_domain(state: &mut SimState, c: usize) {
    let is_player = c as u16 == state.player_country_id;
    let active = state.country_active_tech[c];
    if active >= 0 && can_research_tech(state.country_tech_unlocked[c], active as usize) {
        return;
    }
    let pick = pick_smart_tech(state, c);
    if pick >= 0 && select_tech(state, c, pick as u8) && is_player {
        state.push_ai_log(c, 5, AI_ACT_TECH, pick as i32, 0);
    }
}

/// Computes concrete real-economy systemic value of setting `cat` to `opt` for country `c`.
fn law_systemic_value(
    state: &SimState,
    c: usize,
    mem: &AiMemory,
    laws: &[u8; LAW_CATEGORY_COUNT],
    cat: usize,
    opt: u8,
) -> f32 {
    let mut trial = *laws;
    trial[cat] = opt;
    let cur_fx = get_law_effects(cat, laws[cat]);
    let nxt_fx = get_law_effects(cat, opt);

    let d_tax = (nxt_fx.tax_efficiency - cur_fx.tax_efficiency) * 4.5;
    let d_inv = (nxt_fx.investment_pool_rate - cur_fx.investment_pool_rate) * 6.0;
    let d_lit = (nxt_fx.literacy_mod - cur_fx.literacy_mod) * 8.0;
    let d_mob = (nxt_fx.mobility_mod - cur_fx.mobility_mod) * 2.0;

    // Output delta across industry & extraction (heavily penalizes Agrarian Ban on Industry!)
    let cur_ind = law_building_output_mult(laws, BLD_STEEL_FOUNDRY);
    let nxt_ind = law_building_output_mult(&trial, BLD_STEEL_FOUNDRY);
    let d_ind = (nxt_ind - cur_ind) * (1.8 + doctrine_w(mem, AI_ARCH_INDUSTRIAL as usize) * 1.4);

    // Research speed delta
    let pol = state.country_institutions[c][2];
    let d_res = (law_research_speed_mult(&trial, pol) - law_research_speed_mult(laws, pol)) * 2.4;

    // Banking credit & APR delta
    let d_bank = if cat == 15 {
        let (c0, a0) = law_banking_credit_and_apr(laws[15]);
        let (c1, a1) = law_banking_credit_and_apr(opt);
        (c1 - c0) * 1.2 + (a0 - a1) * 20.0
    } else {
        0.0
    };

    let mut score = d_tax + d_inv + d_lit + d_mob + d_ind + d_res + d_bank;
    // Strong explicit guard against self-sabotaging Agrarian Ban on Industry unless intensely agrarian
    if cat == 2 && opt == 7 && doctrine_w(mem, AI_ARCH_AGRARIAN as usize) < 0.78 {
        score -= 3.5;
    }
    // Trade doctrine alignment
    if cat == 3 && opt == 3 {
        score += doctrine_w(mem, AI_ARCH_MARITIME as usize) * 0.9;
    }
    score
}

/// Domain 6: Smart 16-category law enactment, active 3-reading IG negotiation, veto resolution,
/// and role-matched leader hiring & cabinet appointments.
fn run_politics_domain(state: &mut SimState, c: usize, mem: &AiMemory, tier: u8, no_debt: bool) {
    let is_player = c as u16 == state.player_country_id;
    let laws = get_laws_arr(state, c);

    // 1. Handle active Parliamentary Veto Vote or Constitutional Referendum (for delegated player).
    if c < state.country_votes.len() && state.country_votes[c].active {
        let v = state.country_votes[c];
        let gdp = state.country_gdp[c].max(1_000.0);
        let sub_cost = (gdp * 1.4).clamp(2_000.0, 32_000.0);
        let comp_cost = (gdp * 2.5).clamp(4_000.0, 60_000.0);

        // First try to negotiate with the biggest opposing IG if affordable!
        let mut neg_ig: Option<usize> = None;
        let mut top_opp_clout = 0.0f32;
        for ig in 0..IG_COUNT {
            if v.ig_votes[ig] < 0 {
                let cl = state.ig_clout[SimState::ig_idx(c, ig)];
                if cl > top_opp_clout {
                    top_opp_clout = cl;
                    neg_ig = Some(ig);
                }
            }
        }
        if let Some(ig) = neg_ig {
            let action = if !no_debt && state.country_treasury[c] > sub_cost * 3.0 {
                0 // Subsidy
            } else if state.country_legitimacy[c] > 0.62 {
                1 // Patronage
            } else {
                255
            };
            if action <= 1 && negotiate_law_ig(state, c, ig, action) && is_player {
                state.push_ai_log(c, 6, AI_ACT_LAW_NEGOTIATE, ig as i32, action as i32);
                return;
            }
        }

        // Otherwise resolve vote rationally (never reckless decree override!).
        let val = law_systemic_value(state, c, mem, &laws, v.category as usize, v.target_law);
        let choice = if v.kind == 1 {
            if val > 0.45 && !no_debt && state.country_treasury[c] > comp_cost * 1.8 {
                1 // Compromise & advance to Reading 2
            } else if v.public_support >= 0.56 && laws[1] != 0 {
                2 // Escalate to Referendum
            } else {
                0 // Accept Veto calmly
            }
        } else {
            0 // Honor ballot
        };
        if resolve_law_vote(state, c, v.id, choice) && is_player {
            state.push_ai_log(c, 6, AI_ACT_LAW_VOTE, v.kind as i32, choice as i32);
        }
        return;
    }

    // 2. Actively negotiate during stalled 3-reading law enactments!
    if state.country_enactments[c].active {
        let en = state.country_enactments[c];
        if en.chance < 0.66 && state.total_weeks % 8 < 4 {
            let gdp = state.country_gdp[c].max(1_000.0);
            let sub_cost = (gdp * 1.4).clamp(2_000.0, 32_000.0);
            let mut best_ig: Option<usize> = None;
            let mut best_clout = 0.0f32;
            for ig in 0..IG_COUNT {
                let bit = 1u8 << ig;
                if (en.swayed_for_mask & bit) != 0 {
                    continue;
                }
                let cl = state.ig_clout[SimState::ig_idx(c, ig)];
                if cl > best_clout {
                    best_clout = cl;
                    best_ig = Some(ig);
                }
            }
            if let Some(ig) = best_ig {
                let action = if state.country_legitimacy[c] > 0.64 {
                    1 // Free Patronage
                } else if !no_debt && state.country_treasury[c] > sub_cost * 3.2 {
                    0 // Subsidy
                } else {
                    255
                };
                if action <= 1 && negotiate_law_ig(state, c, ig, action) && is_player {
                    state.push_ai_log(c, 6, AI_ACT_LAW_NEGOTIATE, ig as i32, action as i32);
                }
            }
        }
    } else if state.rng.next_f32() < if is_player { 0.22 } else if tier == 0 { 0.14 } else if tier == 1 { 0.08 } else { 0.03 } {
        // 3. Pre-rank top 3 law reforms across ALL 16 categories using fast heuristic FIRST,
        //    then run exact `enactment_odds` & `compute_law_vote_tally` only on those top 3 (30x faster!).
        let mut top: [(f32, usize, u8); 3] = [(-1e9, 0, 0); 3];
        let ig_base = c * IG_COUNT;
        for cat in 0..LAW_CATEGORY_COUNT {
            let cd_idx = SimState::law_idx(c, cat);
            if cd_idx < state.law_change_cooldown.len() && state.law_change_cooldown[cd_idx] > 0 {
                continue;
            }
            let cur = laws[cat];
            let opt_cnt = LAW_OPTION_COUNTS[cat];
            for opt in 0..opt_cnt {
                let ou = opt as u8;
                if ou == cur {
                    continue;
                }
                let mut gov_pref = 0.0f32;
                for ig in 0..IG_COUNT {
                    if state.ig_in_gov[ig_base + ig] == 0 {
                        continue;
                    }
                    let idg = state.ig_ideology[ig_base + ig] as usize;
                    if idg < IDEOLOGY_COUNT && IDEOLOGIES[idg].preferred[cat] == opt as i8 {
                        gov_pref += state.ig_clout[ig_base + ig];
                    }
                }
                let sys_val = law_systemic_value(state, c, mem, &laws, cat, ou);
                if sys_val < -0.25 && gov_pref < 0.25 {
                    continue;
                }
                let pre = sys_val * 0.85 + gov_pref * 1.95;
                if pre > top[2].0 {
                    top[2] = (pre, cat, ou);
                    if top[2].0 > top[1].0 {
                        top.swap(1, 2);
                        if top[1].0 > top[0].0 {
                            top.swap(0, 1);
                        }
                    }
                }
            }
        }
        let mut best_score = 0.35f32;
        let mut best_cat = 0usize;
        let mut best_opt = 0u8;
        let mut found = false;
        for &(pre, cat, ou) in &top {
            if pre <= 0.10 {
                continue;
            }
            let (_, _, chance) = enactment_odds(state, c, cat, ou);
            let (_, _, _, _, _, _, risk_tier) = compute_law_vote_tally(state, c, cat, ou);
            if !is_player && risk_tier >= 2 && state.country_legitimacy[c] < 0.72 {
                continue;
            }
            let risk_pen = if risk_tier >= 2 { 0.35 } else { 1.0 };
            let score = pre * (0.45 + chance * 0.85) * risk_pen;
            if score > best_score {
                best_score = score;
                best_cat = cat;
                best_opt = ou;
                found = true;
            }
        }
        if found && start_law_enactment(state, c, best_cat as u8, best_opt) && is_player {
            state.push_ai_log(c, 6, AI_ACT_LAW_START, best_cat as i32, best_opt as i32);
        }
    }

    // 4. Smart role-matched leader hiring & cabinet optimization (checked annually or if slot empty).
    let appt_law = laws[5];
    let has_empty_slot = state.country_cabinet[c][1..MAX_CABINET_ROLES].iter().any(|&id| id < 0);
    if appt_law >= 2
        && state.country_treasury[c] > 28_000.0
        && (has_empty_slot || state.total_weeks % 52 < 4)
        && state.rng.next_f32() < 0.12
    {
        let mut best_pid: Option<u32> = None;
        let mut best_gain = 1u8;
        let mut best_role: u8 = 0;

        for role in 0..MAX_CABINET_ROLES {
            if role == 0 {
                continue; // Don't fire the ruler
            }
            let cur_id = state.country_cabinet[c][role];
            let cur_stat = if cur_id >= 0 {
                state
                    .leaders
                    .iter()
                    .find(|l| l.id == cur_id as u32)
                    .map(|l| match role {
                        1 => l.admin,
                        2 => l.econ,
                        3 => l.military,
                        _ => l.diplo,
                    })
                    .unwrap_or(0)
            } else {
                0
            };
            for l in &state.leaders {
                if !l.alive || l.assigned_country != -1 {
                    continue;
                }
                let st = match role {
                    1 => l.admin,
                    2 => l.econ,
                    3 => l.military,
                    _ => l.diplo,
                };
                if st >= cur_stat + 2 && st - cur_stat > best_gain {
                    best_gain = st - cur_stat;
                    best_pid = Some(l.id);
                    best_role = role as u8;
                }
            }
        }
        if let Some(pid) = best_pid {
            if hire_pool_leader(state, c, pid) {
                appoint_leader(state, c, best_role, pid);
                if is_player {
                    state.push_ai_log(c, 6, AI_ACT_LEADER, best_role as i32, pid as i32);
                }
            }
        }
    }
}

fn run_colonial_domain(
    state: &mut SimState,
    sc: &AiScratch,
    c: usize,
    mem: &AiMemory,
    no_debt: bool,
) {
    // Evaluate colonial charters quarterly (lightweight, zero country-ID bias).
    if (state.total_weeks.wrapping_add(c as u32 * 5)) % 13 != 0 {
        return;
    }
    let is_player = c as u16 == state.player_country_id;
    if no_debt && state.country_debt[c] > state.country_credit_limit[c] * 0.25 {
        return;
    }
    let cu = c as u16;
    // 1. Maintain existing charters: pacify high resistance, shift policy, or boost promising stakes.
    for i in 0..state.colonies.len() {
        let col = state.colonies[i];
        if !col.active || col.country_id != cu {
            continue;
        }
        if col.resistance >= 0.68 {
            if col.policy != crate::colonization::COLONY_POLICY_PROTECTORATE {
                if crate::colonization::set_charter_policy(
                    state,
                    c,
                    col.id,
                    crate::colonization::COLONY_POLICY_PROTECTORATE,
                ) && is_player
                {
                    state.push_ai_log(c, 1, AI_ACT_COLONY, col.frontier_id as i32, 3);
                }
            } else if state.country_treasury[c] >= crate::colonization::INVEST_PACIFY_COST * 2.5
                && crate::colonization::invest_charter(state, c, col.id, 1)
                && is_player
            {
                state.push_ai_log(c, 1, AI_ACT_COLONY, col.frontier_id as i32, 2);
            }
            return;
        }
        if col.tier < 3
            && col.invest_boost < 0.2
            && state.country_treasury[c] >= crate::colonization::INVEST_EXPEDITION_COST * 4.5
            && (mem.primary_archetype == AI_ARCH_COLONIAL || mem.primary_archetype == AI_ARCH_MARITIME || sc.colonial_scarcity > 0.30)
            && crate::colonization::invest_charter(state, c, col.id, 0)
        {
            if is_player {
                state.push_ai_log(c, 1, AI_ACT_COLONY, col.frontier_id as i32, 1);
            }
            return;
        }
    }
    // 2. Consider founding a new niche charter if healthy treasury & within soft cap.
    let col_interest = mem.primary_archetype == AI_ARCH_COLONIAL
        || mem.primary_archetype == AI_ARCH_MARITIME
        || sc.colonial_scarcity > 0.25
        || state.country_laws[SimState::law_idx(c, 13)] >= 1;
    if !col_interest {
        return;
    }
    // Require healthy income headroom so minors only invest when truly affordable.
    if state.country_income[c] < state.country_expense[c] * 0.96 && state.country_treasury[c] < 30_000.0 {
        return;
    }
    if let Some((fid, pol)) = crate::colonization::pick_ai_best_frontier(state, c, sc.colonial_scarcity) {
        if crate::colonization::found_charter(state, c, fid, pol).is_some() && is_player {
            state.push_ai_log(c, 1, AI_ACT_COLONY, fid as i32, 0);
        }
    }
}

/// Runs all enabled delegated/AI domains for a single country using pre-indexed scratch data.
fn step_ai_country_indexed(
    state: &mut SimState,
    sc: &mut AiScratch,
    c: usize,
    owned: &[u16],
    active_const: &mut u16,
    active_routes: u16,
) {
    if c >= state.n_countries || owned.is_empty() {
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
    let auto_diplo = (mask & (1 << 4)) != 0;
    let auto_research = (mask & (1 << 5)) != 0;
    let auto_politics = (mask & (1 << 6)) != 0;
    let no_debt = (mask & AUTO_GUARD_NO_DEBT) != 0;
    let no_war = (mask & AUTO_GUARD_NO_WAR) != 0;

    sc.populate_country_context(state, c, owned);
    let mem = update_country_doctrine(state, sc, c, owned);
    let tier = sc.country_tier[c];

    if auto_budget {
        run_budget_domain(state, c, owned, &mem, no_debt);
    }
    if auto_econ {
        run_economy_domain(state, sc, c, owned, &mem, tier, no_debt, active_const);
    }
    if auto_trade {
        run_trade_domain(state, sc, c, &mem, tier, no_debt, active_routes);
        run_colonial_domain(state, sc, c, &mem, no_debt);
    }
    if auto_research {
        run_research_domain(state, c);
    }
    if auto_politics {
        run_politics_domain(state, c, &mem, tier, no_debt);
    }
    if auto_diplo {
        run_diplomacy_domain(state, sc, c, &mem, tier, no_war);
    }
    if auto_mil {
        run_military_domain(state, sc, c, &mem);
    }
}

/// Staggered AI step: processes only countries with `c % total_slices == slice_idx`.
/// Single O(ns + edges) CSR build, zero per-tick heap allocations.
pub fn tick_ai_slice(state: &mut SimState, slice_idx: usize, total_slices: usize) {
    let slices = total_slices.max(1);
    let nc = state.n_countries;
    if nc == 0 {
        return;
    }
    ensure_ai_memory(state);
    AI_SCRATCH.with(|cell| {
        let mut sc = cell.borrow_mut();
        sc.build_index(state);

        let mut c = slice_idx % slices;
        while c < nc {
            let start = sc.offsets[c];
            let end = sc.offsets[c + 1];
            // Micro-perf: skip empty/landless countries without populating scratch context.
            if start < end {
                let mut active_const = sc.const_count[c];
                let active_routes = sc.route_count[c];
                // Copy slice range indices via split borrow avoidance (small stack swap impossible for variable size,
                // so pass sc pointer-free by taking owned slice out temporarily into a reusable local Vec).
                let owned_tmp = std::mem::take(&mut sc.owned_states);
                step_ai_country_indexed(
                    state,
                    &mut sc,
                    c,
                    &owned_tmp[start..end],
                    &mut active_const,
                    active_routes,
                );
                sc.owned_states = owned_tmp;
                sc.const_count[c] = active_const;
                if (state.total_weeks.wrapping_add(c as u32)) % 26 == 0 {
                    crate::gov_mech::refresh_country_nickname(state, c);
                }
            }
            c += slices;
        }
    });
    if slice_idx == 0 && !state.camps.is_empty() {
        tick_camp_ai(state);
    }
}

/// Autonomous behavior for non-player landless camps (move, forage, trade, raid, settle).
fn tick_camp_ai(state: &mut SimState) {
    let player_id = state.player_country_id;
    let camp_ids: Vec<(u16, u8, u16, f32, f32, i16)> = state
        .camps
        .iter()
        .filter(|c| c.country_id != player_id)
        .map(|c| (c.country_id, c.archetype, c.host_state_id, c.provisions, c.renown, c.contract_employer))
        .collect();
    if camp_ids.is_empty() || state.n_states == 0 {
        return;
    }
    for (cid_u16, arch, host, prov, renown, employer) in camp_ids {
        let cid = cid_u16 as usize;
        if prov < 35.0 {
            crate::camps::camp_action(state, cid, crate::camps::CAMP_ACT_FORAGE_PROVISIONS, -1, 0.0);
            continue;
        }
        // Settle automatically on an unclaimed frontier state once renown is strong
        if renown >= 70.0 {
            if let Some(unclaimed) = state.state_owner.iter().position(|&o| o < 0) {
                crate::camps::settle_camp(state, cid, unclaimed, false);
                continue;
            }
        }
        let roll = state.rng.next_f32();
        if roll < 0.25 && state.n_states > 1 {
            let next_s = (host as usize + 1 + (state.rng.next_u32() as usize % 3)) % state.n_states;
            let mode = match arch {
                crate::camps::ARCH_MERCHANT_CARAVAN => 1,
                crate::camps::ARCH_NOMAD_HORDE if roll < 0.10 => 2,
                _ => 0,
            };
            crate::camps::move_camp(state, cid, next_s, mode);
        } else if arch == crate::camps::ARCH_EXPLORER_EXPEDITION {
            crate::camps::camp_action(state, cid, crate::camps::CAMP_ACT_EXPEDITION_SURVEY, -1, 0.0);
        } else if arch == crate::camps::ARCH_MERCHANT_CARAVAN {
            crate::camps::camp_action(state, cid, crate::camps::CAMP_ACT_TRADE_STOP, -1, 0.0);
        } else if arch == crate::camps::ARCH_MERCENARY_CO && employer < 0 {
            crate::camps::camp_action(state, cid, crate::camps::CAMP_ACT_ACCEPT_CONTRACT, -1, 0.0);
        } else if arch == crate::camps::ARCH_NOMAD_HORDE && roll < 0.55 {
            crate::camps::camp_action(state, cid, crate::camps::CAMP_ACT_RAID_FRONTIER, host as i32, 0.0);
        }
    }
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
        // Player country never auto-queued by AI when manual.
        assert!(!st.construction_queue.iter().any(|q| q.country_id == 0));
        // Every AI country now holds a populated emergent doctrine.
        for c in 1..5 {
            assert!(st.ai_memory[c].last_review_week > 0);
        }
    }

    #[test]
    fn ai_archetypes_diverge_maritime_vs_industrial_vs_agrarian() {
        let mut st = SimState::new(9, 3, 42);
        st.player_country_id = 99; // all 3 controlled by AI
        for c in 0..3 {
            for k in 0..3 {
                let s = c * 3 + k;
                st.state_owner[s] = c as i32;
                st.state_res_caps[s * 6..s * 6 + 6].fill(1.0);
            }
            st.country_capital_state[c] = (c * 3) as u16;
            st.country_treasury[c] = 80_000.0;
        }
        // Country 0: Maritime coastal trading hub
        for k in 0..3 {
            let s = k;
            st.state_coastal[s] = 1;
            st.state_harbor[s] = 1.3;
            st.bld_level[SimState::bld_idx(s, BLD_PORT_DOCK)] = 2.0;
            st.bld_level[SimState::bld_idx(s, BLD_TRADE_COMPANY)] = 2.0;
        }
        st.country_laws[SimState::law_idx(0, 3)] = 3; // Free Trade
        // Country 1: Landlocked industrial powerhouse
        for k in 0..3 {
            let s = 3 + k;
            st.state_coastal[s] = 0;
            st.state_res_caps[s * 6 + 2] = 16.0; // coal
            st.state_res_caps[s * 6 + 3] = 16.0; // iron
            st.state_res_caps[s * 6 + 5] = 8.0; // oil
            st.bld_level[SimState::bld_idx(s, BLD_STEEL_FOUNDRY)] = 2.0;
            st.bld_level[SimState::bld_idx(s, BLD_TOOL_WORKS)] = 2.0;
        }
        st.country_tech_level[1] = 4;
        st.ig_clout[SimState::ig_idx(1, 1)] = 0.42; // Industrialists
        st.country_laws[SimState::law_idx(1, 2)] = 3; // Laissez-Faire
        // Country 2: Landlocked agrarian estate
        for k in 0..3 {
            let s = 6 + k;
            st.state_coastal[s] = 0;
            st.state_res_caps[s * 6 + 0] = 20.0; // grain
            st.state_res_caps[s * 6 + 4] = 14.0; // fiber
        }
        st.ig_clout[SimState::ig_idx(2, 0)] = 0.55; // Landowners
        st.country_laws[SimState::law_idx(2, 2)] = 0; // Traditionalism
        st.country_laws[SimState::law_idx(2, 11)] = 0; // Serfdom

        tick_ai_month(&mut st);

        assert!(
            st.ai_memory[0].primary_archetype == AI_ARCH_MARITIME
                || st.ai_memory[0].primary_archetype == AI_ARCH_COLONIAL,
            "expected maritime/colonial, got {}",
            archetype_name(st.ai_memory[0].primary_archetype)
        );
        assert_eq!(
            st.ai_memory[1].primary_archetype, AI_ARCH_INDUSTRIAL,
            "expected industrial, got {}",
            archetype_name(st.ai_memory[1].primary_archetype)
        );
        assert_eq!(
            st.ai_memory[2].primary_archetype, AI_ARCH_AGRARIAN,
            "expected agrarian, got {}",
            archetype_name(st.ai_memory[2].primary_archetype)
        );
        // Also verify research priorities diverge naturally!
        let t_mar = pick_smart_tech(&st, 0);
        let t_ind = pick_smart_tech(&st, 1);
        assert_ne!(t_mar, t_ind, "expected maritime and industrial nations to pick different techs");
    }

    #[test]
    fn ai_bottleneck_solver_and_pm_starvation_guard() {
        let mut st = SimState::new(3, 2, 123);
        st.player_country_id = 0;
        st.country_auto_mask[0] = 0x0001; // Economy only
        for s in 0..3 {
            st.state_owner[s] = 0;
            st.state_res_caps[s * 6 + 2] = 12.0; // coal cap
            st.state_res_caps[s * 6 + 3] = 12.0; // iron cap
        }
        st.country_capital_state[0] = 0;
        st.country_tech_level[0] = 4;
        st.country_treasury[0] = 90_000.0;
        st.country_investment_pool[0] = 0.0;
        // Extreme coal + steel shortage; starve electricity so PM2 Power-hungry upgrades are blocked!
        st.mkt_price[SimState::mkt_idx(0, GOOD_COAL)] = GOODS[GOOD_COAL].base_price * 1.70;
        st.mkt_demand[SimState::mkt_idx(0, GOOD_COAL)] = 100.0;
        st.mkt_supply[SimState::mkt_idx(0, GOOD_COAL)] = 10.0;
        st.mkt_price[SimState::mkt_idx(0, GOOD_STEEL)] = GOODS[GOOD_STEEL].base_price * 1.65;
        st.mkt_demand[SimState::mkt_idx(0, GOOD_STEEL)] = 80.0;
        st.mkt_supply[SimState::mkt_idx(0, GOOD_STEEL)] = 8.0;
        // Existing steel foundry at PM1 — PM2 requires Electricity (no power plants built!).
        let sf = SimState::bld_idx(0, BLD_STEEL_FOUNDRY);
        st.bld_level[sf] = 1.0;
        st.bld_pm[sf] = 1;

        tick_ai_month(&mut st);

        assert!(
            st.construction_queue.iter().any(|q| q.country_id == 0
                && (q.building_id as usize == BLD_COAL_MINE
                    || q.building_id as usize == BLD_STEEL_FOUNDRY
                    || q.building_id as usize == BLD_POWER_PLANT)),
            "expected AI to prioritize bottleneck coal/steel/power, queued: {:?}",
            st.construction_queue
        );
        // PM2 upgrade on Steel Foundry MUST be blocked while no Power Plant exists!
        assert_eq!(st.bld_pm[sf], 1, "AI recklessly upgraded Steel Foundry to PM2 without electricity");
    }

    #[test]
    fn ai_research_prioritizes_synthetic_alternatives_for_colonial_scarcity() {
        let mut st = SimState::new(2, 1, 77);
        st.player_country_id = 0;
        st.state_owner[0] = 0;
        st.state_owner[1] = 0;
        // Unlock prerequisites for Industrial Chemistry (tech 7 requires 4 & 5)
        st.country_tech_unlocked[0] = (1 << 0) | (1 << 1) | (1 << 2) | (1 << 3) | (1 << 4) | (1 << 5);
        st.country_tech_level[0] = 4;
        // Severe scarcity of colonial dyes, coffee, tea
        st.mkt_price[SimState::mkt_idx(0, GOOD_DYES)] = GOODS[GOOD_DYES].base_price * 1.72;
        st.mkt_price[SimState::mkt_idx(0, GOOD_COFFEE)] = GOODS[GOOD_COFFEE].base_price * 1.72;
        st.mkt_price[SimState::mkt_idx(0, GOOD_TEA)] = GOODS[GOOD_TEA].base_price * 1.70;

        let pick = pick_smart_tech(&st, 0);
        assert_eq!(pick, 7, "expected AI to pick Tech 7 (Industrial Chemistry) for colonial substitutes, got {pick}");
    }

    #[test]
    fn ai_respects_guardrails_and_negotiates_law_veto() {
        let mut st = SimState::new(4, 2, 55);
        st.player_country_id = 0;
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
        st.country_military_power[0] = 500.0;
        st.country_military_power[1] = 20.0;
        st.country_treasury[0] = 80_000.0;
        st.country_debt[0] = 0.0;
        st.country_credit_limit[0] = 200_000.0;
        // Delegate ALL domains + BOTH safety guardrails
        st.country_auto_mask[0] = 0x007F | AUTO_GUARD_NO_DEBT | AUTO_GUARD_NO_WAR;

        // Inject an active Parliamentary Veto Vote with Landowners opposing
        let mut ig_votes = [1i8; IG_COUNT];
        ig_votes[0] = -1;
        st.country_votes[0] = crate::state::PendingLawVote {
            active: true,
            id: 42,
            kind: 1,
            country_id: 0,
            category: 2,
            prev_law: 0,
            target_law: 3,
            is_repeal: false,
            for_clout: 0.4,
            against_clout: 0.6,
            abstain_clout: 0.0,
            public_support: 0.42,
            started_week: 0,
            due_week: 16,
            ig_votes,
        };
        st.ig_clout[SimState::ig_idx(0, 0)] = 0.40;
        st.country_legitimacy[0] = 0.80;

        for _ in 0..8 {
            tick_ai_month(&mut st);
        }
        // Guardrail 1: NEVER auto-declared war / diplomatic play
        assert!(
            !st.diplomatic_plays.iter().any(|p| p.initiator == 0),
            "AI violated AUTO_GUARD_NO_WAR!"
        );
        // Negotiated with opposing Landowners (vote shifted from -1 to >= 0)
        assert!(
            st.country_votes[0].ig_votes[0] >= 0 || !st.country_votes[0].active,
            "expected AI to negotiate with opposing Landowners or resolve veto cleanly"
        );
        // Logged structured actions for the player!
        assert!(
            st.ai_log.iter().any(|e| e.country_id == 0 && (e.code == AI_ACT_LAW_NEGOTIATE || e.code == AI_ACT_LAW_VOTE)),
            "expected AI law negotiation/vote log entry"
        );
    }
}
