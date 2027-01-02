//! Interest Groups, political clout, legitimacy, 3-stage Law Enactment,
//! interactive Dilemma Events, and Universal Systemic Journal Entries / Situations.
//! Zero per-tick heap allocations in weekly hot loops; fixed `n_states * 12` pops.

use std::cell::RefCell;

use crate::catalog::{
    aggregate_law_effects, esoteric_ig_law_stance, personal_ideology_law_stance, BLD_BANK_EXCHANGE,
    BLD_BARRACKS, BLD_COAL_MINE, BLD_GRAIN_FARM, BLD_PORT_DOCK, BLD_PRESS_HOSPITAL,
    BLD_RAIL_DEPOT, BLD_STEEL_FOUNDRY, BLD_TOOL_WORKS, BLD_UNIVERSITY, BLD_URBAN_MARKET,
    BUILDING_COUNT, GOODS, GOOD_GRAIN, IDEOLOGIES, IDEOLOGY_COUNT, IG_COUNT, LAW_CATEGORY_COUNT,
    LAW_OPTION_COUNTS, LAW_TO_VARN_AXIS, LawEffects, PERSONAL_IDEOLOGY_COUNT, PROFESSIONS,
    PROFESSION_COUNT,
};
use crate::economy::FISCAL_SCALE;
use crate::state::{
    JournalEntry, LawEnactment, PendingEvent, PendingLawVote, SimState, ACTIVIST_COUNT,
    INSTITUTION_COUNT,
};
use crate::varn::{CountryEcon, RegimeMode};
use crate::warfare::{modify_relation, push_chronicle, CHRON_JOURNAL_DONE, CHRON_LAW_ENACTED};

/// Universal definition of one of the 6 organic Political Activist movements.
#[derive(Clone, Copy, Debug)]
pub struct ActivistTemplate {
    pub id: u8,
    pub name: &'static str,
    pub personal_ideology_id: u8,
    pub target_law_category: u8,
    pub primary_law_option: u8,
    pub alt_law_option: u8,
    pub backing_ig_mask: u8,
}

pub const ACTIVIST_TEMPLATES: [ActivistTemplate; ACTIVIST_COUNT] = [
    ActivistTemplate {
        id: 0,
        name: "Constitutional Reform League",
        personal_ideology_id: 1, // Reformer
        target_law_category: 0,  // Governance
        primary_law_option: 2,   // Constitutional Monarchy
        alt_law_option: 4,       // Parliamentary Republic
        backing_ig_mask: (1 << 3) | (1 << 4), // Intelligentsia + Petite Bourgeoisie
    },
    ActivistTemplate {
        id: 1,
        name: "Free Trade Merchants' Union",
        personal_ideology_id: 4, // Market Liberal
        target_law_category: 3,  // Trade Policy
        primary_law_option: 3,   // Free Trade
        alt_law_option: 2,       // Mercantilism
        backing_ig_mask: (1 << 4) | (1 << 1), // Petite Bourgeoisie + Industrialists
    },
    ActivistTemplate {
        id: 2,
        name: "Peasant Land-Rights Movement",
        personal_ideology_id: 11, // Agrarian Populist
        target_law_category: 7,   // Land Reform
        primary_law_option: 3,    // Homesteading
        alt_law_option: 2,        // Commercialized Agriculture
        backing_ig_mask: 1 << 5,  // Rural Folk
    },
    ActivistTemplate {
        id: 3,
        name: "Workers' Suffrage Front",
        personal_ideology_id: 9, // Socialist
        target_law_category: 1,  // Voting / Distribution of Power
        primary_law_option: 4,   // Universal Suffrage
        alt_law_option: 3,       // Wealth Voting
        backing_ig_mask: (1 << 2) | (1 << 3), // Trade Unions + Intelligentsia
    },
    ActivistTemplate {
        id: 4,
        name: "Altar & Throne Society",
        personal_ideology_id: 6, // Traditionalist
        target_law_category: 8,  // Church & State
        primary_law_option: 0,   // State Religion
        alt_law_option: 1,       // Freedom of Conscience
        backing_ig_mask: (1 << 0) | (1 << 7), // Landowners + Devout
    },
    ActivistTemplate {
        id: 5,
        name: "Guild Protectionist Circle",
        personal_ideology_id: 5, // Protectionist
        target_law_category: 3,  // Trade Policy
        primary_law_option: 1,   // Protectionism
        alt_law_option: 2,       // Mercantilism
        backing_ig_mask: (1 << 1) | (1 << 6), // Industrialists + Armed Forces
    },
];

/// Returns an era-authentic display name for organic Political Activist movement `m`.
/// Before 1789 (Era < 2), anachronistic industrial/constitutional labels map to authentic Estates/Guild petitions.
#[inline]
pub fn activist_display_name(m: usize, year: u16, tech_era: u8) -> &'static str {
    let idx = m % ACTIVIST_COUNT;
    if year < 1789 && tech_era < 2 {
        match idx {
            0 => "Estates Charter Petition",
            3 => "Urban Artisan Charter League",
            _ => ACTIVIST_TEMPLATES[idx].name,
        }
    } else {
        ACTIVIST_TEMPLATES[idx].name
    }
}

/// Syncs `varn.countries[country_id].parties[].in_gov` with the active IG ruling coalition bitmask
/// so Varn cabinet indicators and the 8 Interest Groups NEVER contradict each other.
pub fn sync_varn_gov_from_igs(state: &mut SimState, country_id: usize) {
    if country_id >= state.n_countries {
        return;
    }
    let coalition_mask = current_coalition_mask(state, country_id);
    let voting_law = state.country_laws[SimState::law_idx(country_id, 1)];
    if allows_parties(voting_law) {
        let memberships = compute_party_ig_memberships(state, country_id);
        if let Some(vc) = state.varn.countries.get_mut(country_id) {
            let mut any_in = false;
            for &(pid, _, member_mask) in &memberships {
                if let Some(pa) = vc.parties.get_mut(pid) {
                    if pa.alive {
                        pa.in_gov = (member_mask & coalition_mask) != 0;
                        if pa.in_gov {
                            any_in = true;
                        }
                    }
                }
            }
            if !any_in {
                if let Some(pa) = vc.parties.iter_mut().find(|p| p.alive) {
                    pa.in_gov = true;
                }
            }
        }
    } else if let Some(vc) = state.varn.countries.get_mut(country_id) {
        // Under Autocracy / Sortition, align Varn court factions' `in_gov` with their dominant IG.
        for (pi, pa) in vc.parties.iter_mut().enumerate() {
            if !pa.alive {
                continue;
            }
            let (dom_ig, _) = infer_party_ig_and_pidg(&pa.prog, pi);
            pa.in_gov = (coalition_mask & (1u8 << dom_ig)) != 0;
        }
    }
}

/// Returns the active target law option for movement `m` in `country_id`
/// (steps up to `alt_law_option` if `primary_law_option` is already enacted).
#[inline]
pub fn activist_target_option(state: &SimState, country_id: usize, m: usize) -> u8 {
    let tpl = &ACTIVIST_TEMPLATES[m % ACTIVIST_COUNT];
    if country_id >= state.n_countries {
        return tpl.primary_law_option;
    }
    let cur = state.country_laws[SimState::law_idx(country_id, tpl.target_law_category as usize)];
    if cur == tpl.primary_law_option {
        tpl.alt_law_option
    } else {
        tpl.primary_law_option
    }
}

/// Stable per-country movement leader name seed & age (never flickers across weeks).
#[inline]
pub fn activist_leader_seed_age(state: &SimState, country_id: usize, m: usize) -> (u32, u8) {
    let cap = if country_id < state.country_capital_state.len() {
        state.country_capital_state[country_id] as u32
    } else {
        country_id as u32
    };
    let seed = ((country_id as u32 + 1).wrapping_mul(733)
        ^ cap.wrapping_mul(419)
        ^ ((m as u32 + 1).wrapping_mul(97)))
        ^ 0x5A3D;
    let age = 29 + ((seed % 26) as u8);
    (seed, age)
}

/// Preview weekly treasury cost of Bolstering (`+1`) or Suppressing (`-1`) one IG.
#[inline]
pub fn ig_stance_unit_cost(state: &SimState, country_id: usize, stance: i8) -> f32 {
    if country_id >= state.n_countries || stance == 0 {
        return 0.0;
    }
    let base = (state.country_gdp[country_id].max(200.0) * FISCAL_SCALE * 0.012).clamp(50.0, 840.0);
    if stance < 0 {
        base * 1.15
    } else {
        base
    }
}

/// Preview weekly treasury cost of Bolstering (`+1`) or Suppressing (`-1`) one Activist movement.
#[inline]
pub fn activist_stance_unit_cost(state: &SimState, country_id: usize, stance: i8) -> f32 {
    if country_id >= state.n_countries || stance == 0 {
        return 0.0;
    }
    let base = (state.country_gdp[country_id].max(200.0) * FISCAL_SCALE * 0.009).clamp(40.0, 640.0);
    if stance < 0 {
        base * 1.20
    } else {
        base
    }
}

/// Total weekly treasury patronage + policing expense for active IG & Activist stances.
pub fn political_stance_expense(state: &SimState, country_id: usize) -> f32 {
    if country_id >= state.n_countries {
        return 0.0;
    }
    let credit_lim = state.country_credit_limit[country_id];
    let headroom = state.country_treasury[country_id] + credit_lim - state.country_debt[country_id];
    if credit_lim > 0.0 && headroom <= 200.0 {
        return 0.0;
    }
    let mut total = 0.0f32;
    let ig_base = country_id * IG_COUNT;
    if ig_base + IG_COUNT <= state.ig_stance.len() {
        for ig in 0..IG_COUNT {
            let st = state.ig_stance[ig_base + ig];
            if st != 0 {
                total += ig_stance_unit_cost(state, country_id, st);
            }
        }
    }
    let act_base = country_id * ACTIVIST_COUNT;
    if act_base + ACTIVIST_COUNT <= state.activist_stance.len() {
        for m in 0..ACTIVIST_COUNT {
            let st = state.activist_stance[act_base + m];
            if st != 0 {
                total += activist_stance_unit_cost(state, country_id, st);
            }
        }
    }
    if !total.is_finite() || total <= 0.0 {
        0.0
    } else if credit_lim > 0.0 && headroom < total * 2.0 {
        total.min((headroom * 0.45).max(0.0))
    } else {
        total
    }
}

/// Maps a Varn party's strongest issue axis & sign to its dominant Interest Group (`0..7`)
/// and inferred Personal Ideology (`0..11`).
pub fn infer_party_ig_and_pidg(prog: &[f32; crate::varn::K], fallback_idx: usize) -> (usize, u8) {
    let mut best_ax = 0usize;
    let mut best_val = 0.0f32;
    for ax in 0..crate::varn::K {
        if prog[ax].abs() > best_val.abs() {
            best_val = prog[ax];
            best_ax = ax;
        }
    }
    let pos = best_val >= 0.0;
    match best_ax {
        0 | 10 => if pos { (5, 11) } else { (0, 6) },
        1 | 13 => if pos { (2, 9) } else { (1, 4) },  // 2 = Trade Unions (Socialist)
        2 => if pos { (7, 10) } else { (3, 0) },
        3 | 12 => if pos { (6, 7) } else { (3, 8) },
        4 | 7 => if pos { (3, 3) } else { (0, 2) },
        5 => if pos { (1, 5) } else { (4, 4) },       // 4 = Petite Bourgeoisie (Market Liberal)
        6 | 11 => if pos { (3, 0) } else { (7, 6) },
        8 | 9 | 15 => if pos { (4, 4) } else { (1, 5) }, // 4 = Petite Bourgeoisie (Merchants)
        14 => if pos { (0, 2) } else { (3, 1) },
        _ => (fallback_idx % IG_COUNT, (fallback_idx % PERSONAL_IDEOLOGY_COUNT) as u8),
    }
}

/// Returns `true` ONLY when the Voting/Selection law (`cat 1`) permits electoral political parties.
/// `false` for `0` (No Voting / Autocracy) and `5` (Venetian Sortition / Ballot by Lot);
/// `true` for `1` (Landed), `2` (Wealth), `3` (Universal Male), `4` (Universal), and `6` (Corporatist Guild Chambers).
#[inline]
pub fn allows_parties(voting_law: u8) -> bool {
    !matches!(voting_law, 0 | 5)
}

/// Computes deterministic non-overlapping `memberIgMask` (`u8`) for each active party of `country_id`.
/// Returns empty when `!allows_parties(voting_law)` (Autocracy or Venetian Sortition).
pub fn compute_party_ig_memberships(state: &SimState, country_id: usize) -> Vec<(usize, usize, u8)> {
    if country_id >= state.n_countries {
        return Vec::new();
    }
    let voting_law = state.country_laws[SimState::law_idx(country_id, 1)];
    if !allows_parties(voting_law) {
        return Vec::new();
    }
    // Affinity distance between canonical IGs (0=Landowners, 1=Industrialists, 2=Trade Unions,
    // 3=Intelligentsia, 4=Petite Bourgeoisie, 5=Rural Folk, 6=Armed Forces, 7=Traditionalists).
    const IG_AFFINITY: [[u8; IG_COUNT]; IG_COUNT] = [
        [0, 3, 7, 6, 4, 5, 2, 1], // 0 Landowners <-> Devout, Armed Forces
        [3, 0, 6, 4, 1, 5, 2, 4], // 1 Industrialists <-> Petite B., Armed Forces
        [7, 6, 0, 1, 5, 2, 6, 7], // 2 Trade Unions <-> Intelligentsia, Rural Folk
        [6, 4, 1, 0, 2, 3, 5, 7], // 3 Intelligentsia <-> Trade Unions, Petite B.
        [4, 1, 5, 2, 0, 4, 3, 5], // 4 Petite Bourgeoisie <-> Industrialists, Intelligentsia
        [5, 5, 2, 3, 4, 0, 4, 3], // 5 Rural Folk <-> Trade Unions, Devout
        [2, 2, 6, 5, 3, 4, 0, 2], // 6 Armed Forces <-> Landowners, Industrialists, Devout
        [1, 4, 7, 7, 5, 3, 2, 0], // 7 Traditionalists <-> Landowners, Armed Forces, Rural Folk
    ];

    let mut entries: Vec<(usize, usize, u8)> = Vec::new();
    if let Some(vc) = state.varn.countries.get(country_id) {
        for (pi, pa) in vc.parties.iter().enumerate() {
            if !pa.alive {
                continue;
            }
            let (dom_ig, _) = infer_party_ig_and_pidg(&pa.prog, pi);
            entries.push((pi, dom_ig, 0u8));
        }
    }
    if entries.is_empty() {
        let mut ig_order: [(usize, f32); IG_COUNT] = [(0, 0.0); IG_COUNT];
        for ig in 0..IG_COUNT {
            ig_order[ig] = (ig, state.ig_clout[SimState::ig_idx(country_id, ig)]);
        }
        ig_order.sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap_or(std::cmp::Ordering::Equal));
        for (pi, &(ig, _)) in ig_order.iter().take(3).enumerate() {
            entries.push((pi, ig, 0u8));
        }
    }
    if entries.is_empty() {
        return entries;
    }

    let mut assigned = 0u8;
    // Pass 1: give each party its own dominant IG if still unclaimed (or nearest unclaimed IG if contested)
    for slot in entries.iter_mut() {
        let dom = slot.1;
        if (assigned & (1u8 << dom)) == 0 {
            slot.2 |= 1u8 << dom;
            assigned |= 1u8 << dom;
        } else {
            // Find closest unclaimed IG so every active party gets at least one member IG when <= 8 parties
            let mut best_ig = None;
            let mut best_d = 255u8;
            for ig in 0..IG_COUNT {
                if (assigned & (1u8 << ig)) == 0 {
                    let d = IG_AFFINITY[dom][ig];
                    if d < best_d {
                        best_d = d;
                        best_ig = Some(ig);
                    }
                }
            }
            if let Some(ig) = best_ig {
                slot.1 = ig;
                slot.2 |= 1u8 << ig;
                assigned |= 1u8 << ig;
            }
        }
    }

    // Pass 2: assign every remaining IG (0..7) to the ideologically closest active party
    for ig in 0..IG_COUNT {
        if (assigned & (1u8 << ig)) != 0 {
            continue;
        }
        let mut best_idx = 0usize;
        let mut best_d = 255u8;
        for (idx, &(_, dom, _)) in entries.iter().enumerate() {
            let d = IG_AFFINITY[ig][dom];
            if d < best_d {
                best_d = d;
                best_idx = idx;
            }
        }
        entries[best_idx].2 |= 1u8 << ig;
        assigned |= 1u8 << ig;
    }

    entries
}

/// Sets Bolster (`+1`), Neutral (`0`), or Suppress (`-1`) on a single Interest Group.
pub fn set_ig_stance(state: &mut SimState, country_id: usize, ig_id: usize, stance: i8) -> bool {
    if country_id >= state.n_countries || ig_id >= IG_COUNT {
        return false;
    }
    let idx = SimState::ig_idx(country_id, ig_id);
    if idx >= state.ig_stance.len() {
        state.ig_stance.resize(state.n_countries * IG_COUNT, 0);
    }
    state.ig_stance[idx] = stance.clamp(-1, 1);
    true
}

/// Sets Bolster (`+1`), Neutral (`0`), or Suppress (`-1`) on all member IGs of `party_id`.
pub fn set_party_stance(state: &mut SimState, country_id: usize, party_id: usize, stance: i8) -> bool {
    if country_id >= state.n_countries {
        return false;
    }
    let memberships = compute_party_ig_memberships(state, country_id);
    let Some(&(_, _, mask)) = memberships.iter().find(|&&(pid, _, _)| pid == party_id) else {
        return false;
    };
    if mask == 0 {
        return false;
    }
    let clamped = stance.clamp(-1, 1);
    if state.ig_stance.len() < state.n_countries * IG_COUNT {
        state.ig_stance.resize(state.n_countries * IG_COUNT, 0);
    }
    for ig in 0..IG_COUNT {
        if (mask & (1u8 << ig)) != 0 {
            state.ig_stance[SimState::ig_idx(country_id, ig)] = clamped;
        }
    }
    true
}

/// Sets Bolster (`+1`), Neutral (`0`), or Suppress (`-1`) on a Political Activist movement (`0..5`).
pub fn set_activist_stance(
    state: &mut SimState,
    country_id: usize,
    movement_id: usize,
    stance: i8,
) -> bool {
    if country_id >= state.n_countries || movement_id >= ACTIVIST_COUNT {
        return false;
    }
    let idx = SimState::activist_idx(country_id, movement_id);
    if idx >= state.activist_stance.len() {
        state.activist_stance.resize(state.n_countries * ACTIVIST_COUNT, 0);
    }
    state.activist_stance[idx] = stance.clamp(-1, 1);
    true
}

/// Single transparent line item in `legitimacyBreakdown` (sums to live `country_legitimacy`).
#[derive(Clone, Copy, Debug)]
pub struct LegitimacyFactor {
    pub label: &'static str,
    pub delta: f32,
    pub hint: &'static str,
}

struct PoliticsScratch {
    nc: usize,
    // Varn econ refresh buffers
    cap_own: Vec<f32>,
    tot_lvl: Vec<f32>,
    worker_pop: Vec<f32>,
    peasant_pop: Vec<f32>,
    tot_pop: Vec<f32>,
    unemp_acc: Vec<f32>,
    dev_acc: Vec<f32>,
    st_cnt: Vec<f32>,
    at_war: Vec<u8>,
    // Weekly politics buffers
    law_fx: Vec<LawEffects>,
    prev_laws: Vec<[u8; LAW_CATEGORY_COUNT]>,
    laws_valid: Vec<u8>,
    ig_law_score: Vec<f32>,
    ig_law_score_key: Vec<(u8, i8)>,
    ig_weights: Vec<f32>,
    ig_unrest_acc: Vec<f32>,
    ig_weight_sum: Vec<f32>,
    angry_drag: Vec<f32>,
    ig_leader_pidg: Vec<i8>,
    st_unrest_const: Vec<f32>,
    st_lit_bonus: Vec<f32>,
    vote_w: Vec<[f32; 3]>,
    // Monthly journal buffers
    ports: Vec<f32>,
    banks: Vec<f32>,
    ind_blds: Vec<f32>,
    markets: Vec<f32>,
    farms: Vec<f32>,
    barracks: Vec<f32>,
    coastal_states: Vec<u16>,
    state_cnt: Vec<u16>,
    rail_states: Vec<u16>,
    trade_vol: Vec<f32>,
    ind_pop: Vec<f32>,
    gdp_scratch: Vec<f32>,
    journal_pos: Vec<i32>,
}

impl PoliticsScratch {
    const fn new() -> Self {
        Self {
            nc: 0,
            cap_own: Vec::new(),
            tot_lvl: Vec::new(),
            worker_pop: Vec::new(),
            peasant_pop: Vec::new(),
            tot_pop: Vec::new(),
            unemp_acc: Vec::new(),
            dev_acc: Vec::new(),
            st_cnt: Vec::new(),
            at_war: Vec::new(),
            law_fx: Vec::new(),
            prev_laws: Vec::new(),
            laws_valid: Vec::new(),
            ig_law_score: Vec::new(),
            ig_law_score_key: Vec::new(),
            ig_weights: Vec::new(),
            ig_unrest_acc: Vec::new(),
            ig_weight_sum: Vec::new(),
            angry_drag: Vec::new(),
            ig_leader_pidg: Vec::new(),
            st_unrest_const: Vec::new(),
            st_lit_bonus: Vec::new(),
            vote_w: Vec::new(),
            ports: Vec::new(),
            banks: Vec::new(),
            ind_blds: Vec::new(),
            markets: Vec::new(),
            farms: Vec::new(),
            barracks: Vec::new(),
            coastal_states: Vec::new(),
            state_cnt: Vec::new(),
            rail_states: Vec::new(),
            trade_vol: Vec::new(),
            ind_pop: Vec::new(),
            gdp_scratch: Vec::new(),
            journal_pos: Vec::new(),
        }
    }

    fn ensure_nc(&mut self, nc: usize) {
        if self.nc != nc {
            let zero_fx = aggregate_law_effects(&[0u8; LAW_CATEGORY_COUNT]);
            self.cap_own.resize(nc, 0.0);
            self.tot_lvl.resize(nc, 0.0);
            self.worker_pop.resize(nc, 0.0);
            self.peasant_pop.resize(nc, 0.0);
            self.tot_pop.resize(nc, 0.0);
            self.unemp_acc.resize(nc, 0.0);
            self.dev_acc.resize(nc, 0.0);
            self.st_cnt.resize(nc, 0.0);
            self.at_war.resize(nc, 0);
            self.law_fx.resize(nc, zero_fx);
            self.prev_laws.clear();
            self.prev_laws.resize(nc, [0u8; LAW_CATEGORY_COUNT]);
            self.laws_valid.clear();
            self.laws_valid.resize(nc, 0);
            self.ig_law_score.clear();
            self.ig_law_score.resize(nc * IG_COUNT, 0.0);
            self.ig_law_score_key.clear();
            self.ig_law_score_key.resize(nc * IG_COUNT, (255, -2));
            self.ig_weights.resize(nc * IG_COUNT, 0.0);
            self.ig_unrest_acc.resize(nc * IG_COUNT, 0.0);
            self.ig_weight_sum.resize(nc, 0.0);
            self.angry_drag.resize(nc, 0.0);
            self.ig_leader_pidg.resize(nc * IG_COUNT, -1);
            self.st_unrest_const.resize(nc, 0.0);
            self.st_lit_bonus.resize(nc, 0.0);
            self.vote_w.resize(nc, [1.0; 3]);
            self.ports.resize(nc, 0.0);
            self.banks.resize(nc, 0.0);
            self.ind_blds.resize(nc, 0.0);
            self.markets.resize(nc, 0.0);
            self.farms.resize(nc, 0.0);
            self.barracks.resize(nc, 0.0);
            self.coastal_states.resize(nc, 0);
            self.state_cnt.resize(nc, 0);
            self.rail_states.resize(nc, 0);
            self.trade_vol.resize(nc, 0.0);
            self.ind_pop.resize(nc, 0.0);
            self.gdp_scratch.resize(nc, 0.0);
            self.journal_pos.resize(nc * JOURNAL_TEMPLATE_COUNT, -1);
            self.nc = nc;
        }
    }
}

thread_local! {
    static POLITICS_SCRATCH: RefCell<PoliticsScratch> = const { RefCell::new(PoliticsScratch::new()) };
}

/// Invalidates cached per-country law/IG scores in thread-local politics scratch on save load.
pub fn invalidate_scratch() {
    POLITICS_SCRATCH.with(|cell| {
        let mut sc = cell.borrow_mut();
        sc.laws_valid.fill(0);
        sc.ig_law_score_key.fill((255, -2));
    });
}

// Event kinds (universal, zero country IDs)
pub const EVENT_LAW_DEBATE: u8 = 0;
pub const EVENT_TAX_REVOLT: u8 = 1;
pub const EVENT_MERCHANT_PETITION: u8 = 2;
pub const EVENT_LABOR_STRIKE: u8 = 3;
pub const EVENT_REFORM_WAVE: u8 = 4;

pub const JOURNAL_TEMPLATE_COUNT: usize = 11;

/// Returns universal `(title, description, decision_label)` for each systemic Journal template.
pub fn journal_template_meta(template_id: u8) -> (&'static str, &'static str, &'static str) {
    match template_id {
        0 => (
            "Maritime Entrepot Supremacy",
            "Expanding ports, merchant banks, and sea lanes position our realm as a continental clearinghouse.",
            "Charter Free Entrepot",
        ),
        1 => (
            "First Industrial Takeoff",
            "Coal shafts, tooling workshops, and steel foundries are reshaping domestic output.",
            "Sponsor Industrial Exhibition",
        ),
        2 => (
            "Railway Mania",
            "Iron rails linking our provinces promise to slash internal transport friction.",
            "Guarantee Trunk Line Bonds",
        ),
        3 => (
            "Sovereign Debt Panic",
            "Heavy sovereign borrowing and rising interest rates threaten fiscal solvency.",
            "Emergency Fiscal Charter",
        ),
        4 => (
            "Constitutional Awakening",
            "A literate urban public demands a written charter and broader representation.",
            "Draft Constitutional Charter",
        ),
        5 => (
            "Labor & Union Movement",
            "Growing factory and mine workforces are organizing for safer conditions and fair wages.",
            "Pass Factory Protections",
        ),
        6 => (
            "Grain Famine Relief",
            "Spiking staple grain prices strain households across the provinces.",
            "Open Emergency Granaries",
        ),
        7 => (
            "Great Power Ascendancy",
            "Rising GDP and prestige draw sovereign courts into our diplomatic orbit.",
            "Convene Continental Congress",
        ),
        8 => (
            "Silk & Caravan Exchange",
            "Urban markets and overland corridors bind our provinces into bustling regional trade.",
            "Charter Caravan Stations",
        ),
        9 => (
            "Agrarian & Granary Reform",
            "Vast rural heartlands demand coordinated irrigation, road access, and reserve granaries.",
            "Expand Provincial Granaries",
        ),
        _ => (
            "Frontier & Garrison Consolidation",
            "Maintaining disciplined border garrisons and clear provincial authority anchors realm security.",
            "Fortify Border Garrisons",
        ),
    }
}

/// Computes how strongly an ideology approves (-1..+1) of a given law choice.
#[inline]
fn ideology_law_stance(ideology_id: usize, category: usize, law_val: u8) -> f32 {
    if ideology_id >= IDEOLOGY_COUNT || category >= LAW_CATEGORY_COUNT {
        return 0.0;
    }
    let idg = &IDEOLOGIES[ideology_id];
    let pref = idg.preferred[category];
    let opp = idg.opposed[category];
    let lv = law_val as i8;
    if pref == lv {
        1.0
    } else if opp == lv {
        -1.0
    } else if pref >= 0 && (pref - lv).abs() == 1 {
        0.35
    } else if opp >= 0 && (opp - lv).abs() == 1 {
        -0.30
    } else {
        0.0
    }
}

/// Voting law multiplier for a profession's political clout weight.
#[inline]
fn voting_law_weight(voting_law: u8, stratum: u8) -> f32 {
    match voting_law {
        0 => match stratum { 2 => 3.0, 1 => 0.9, _ => 0.12 },  // Autocracy
        1 => match stratum { 2 => 2.5, 1 => 1.1, _ => 0.25 },  // Landed
        2 => match stratum { 2 => 2.0, 1 => 1.8, _ => 0.45 },  // Wealth suffrage
        3 => match stratum { 2 => 1.4, 1 => 1.4, _ => 1.00 },  // Universal male
        5 => match stratum { 2 => 2.4, 1 => 1.6, _ => 0.25 },  // Venetian Sortition (patrician/guild lottery)
        6 => match stratum { 2 => 1.5, 1 => 2.2, _ => 0.95 },  // Corporatist Guild Chambers (occupational syndicates)
        _ => match stratum { 2 => 1.15, 1 => 1.2, _ => 1.25 }, // Universal
    }
}

/// Resolves the live IG leader's `personal_ideology` (`0..11`) for `(country_id, ig)` in O(1)
/// via a verified index hint into `state.leaders` (100% exact, zero stale reads).
#[inline]
pub fn ig_leader_personal_ideology(state: &SimState, country_id: usize, ig: usize) -> Option<u8> {
    if country_id >= state.n_countries || ig >= IG_COUNT {
        return None;
    }
    let idx = SimState::ig_idx(country_id, ig);
    let lid = state.ig_leader_id[idx];
    if lid < 0 {
        return None;
    }
    let lid_u = lid as u32;
    thread_local! {
        static LEADER_HINT: RefCell<Vec<u32>> = const { RefCell::new(Vec::new()) };
    }
    LEADER_HINT.with(|cell| {
        let mut hints = cell.borrow_mut();
        if idx < hints.len() {
            let pos = hints[idx] as usize;
            if pos < state.leaders.len() {
                let l = &state.leaders[pos];
                if l.id == lid_u {
                    return if l.alive {
                        Some(l.personal_ideology.min((PERSONAL_IDEOLOGY_COUNT - 1) as u8))
                    } else {
                        None
                    };
                }
            }
        }
        let found = state.leaders.iter().position(|l| l.id == lid_u);
        if let Some(pos) = found {
            if hints.len() <= idx {
                hints.resize(idx + 1, u32::MAX);
            }
            hints[idx] = pos as u32;
            let l = &state.leaders[pos];
            if l.alive {
                Some(l.personal_ideology.min((PERSONAL_IDEOLOGY_COUNT - 1) as u8))
            } else {
                None
            }
        } else {
            None
        }
    })
}

/// Blends an IG's base ideology stance with its current leader's personal ideology (`0..11`).
/// When a leader holds a strong personal conviction (e.g. a Technocrat opposing Universal Suffrage),
/// their personal belief visibly swings the IG's stance!
#[inline]
pub fn effective_ig_law_stance(
    base_ideology_id: usize,
    leader_personal_ideology: Option<u8>,
    category: usize,
    law_val: u8,
) -> f32 {
    let base = ideology_law_stance(base_ideology_id, category, law_val);
    let Some(pidg) = leader_personal_ideology else {
        return base;
    };
    let p_stance = personal_ideology_law_stance(pidg as usize, category, law_val);
    if p_stance.abs() >= 0.75 {
        (base * 0.25 + p_stance * 0.75).clamp(-1.0, 1.0)
    } else if p_stance.abs() > 0.05 {
        (base * 0.55 + p_stance * 0.45).clamp(-1.0, 1.0)
    } else {
        base
    }
}

/// Canonical IG-aware law stance that also applies esoteric law stances (`gov 5..8`,
/// `vote 5..6`, `econ 5..7`, `tax 5..6`, `bur 4..5`, `land 4`, `bank 4..5`).
#[inline]
pub fn effective_ig_law_stance_for_ig(
    ig_id: usize,
    base_ideology_id: usize,
    leader_personal_ideology: Option<u8>,
    category: usize,
    law_val: u8,
) -> f32 {
    let base = esoteric_ig_law_stance(ig_id, category, law_val)
        .unwrap_or_else(|| ideology_law_stance(base_ideology_id, category, law_val));
    let Some(pidg) = leader_personal_ideology else {
        return base;
    };
    let p_stance = personal_ideology_law_stance(pidg as usize, category, law_val);
    if p_stance.abs() >= 0.75 {
        (base * 0.25 + p_stance * 0.75).clamp(-1.0, 1.0)
    } else if p_stance.abs() > 0.05 {
        (base * 0.55 + p_stance * 0.45).clamp(-1.0, 1.0)
    } else {
        base
    }
}

/// Updates an institution level (`0..=5`) and applies immediate IG protest shocks
/// when repealing/lowering cherished institutions (e.g. Petite Bourgeoisie defending State Guard / Policing).
pub fn set_institution_level(
    state: &mut SimState,
    country_id: usize,
    inst_id: usize,
    level: u8,
) -> bool {
    if country_id >= state.n_countries || inst_id >= INSTITUTION_COUNT {
        return false;
    }
    let clamped = level.min(5);
    let old_lvl = state.country_institutions[country_id][inst_id];
    if old_lvl == clamped {
        return false;
    }
    state.country_institutions[country_id][inst_id] = clamped;

    // Immediate repeal / downgrade reaction
    if clamped < old_lvl {
        let drop = (old_lvl - clamped) as f32;
        if inst_id == 2 && old_lvl >= 2 {
            // Repealing Law Enforcement / State Guard strongly angers Petite Bourgeoisie (ig=4)
            // and also displeases Armed Forces (ig=6) & Landowners (ig=0).
            let pb = SimState::ig_idx(country_id, 4);
            let af = SimState::ig_idx(country_id, 6);
            let lo = SimState::ig_idx(country_id, 0);
            state.ig_approval[pb] = (state.ig_approval[pb] - 0.14 * drop).max(-1.0);
            state.ig_approval[af] = (state.ig_approval[af] - 0.08 * drop).max(-1.0);
            state.ig_approval[lo] = (state.ig_approval[lo] - 0.06 * drop).max(-1.0);
            let nid = state.alloc_id();
            state.notifications.push(crate::state::Notification {
                id: nid,
                week: state.total_weeks,
                severity: 1,
                code: 164, // Petite Bourgeoisie protest code (160 + ig_id)
                country_id: country_id as i16,
                state_id: -1,
            });
        } else if inst_id == 3 && old_lvl >= 2 {
            // Cutting Social Welfare angers Trade Unions (ig=2)
            let tu = SimState::ig_idx(country_id, 2);
            state.ig_approval[tu] = (state.ig_approval[tu] - 0.14 * drop).max(-1.0);
        } else if inst_id == 0 && old_lvl >= 2 {
            // Cutting Education angers Intelligentsia (ig=3)
            let intel = SimState::ig_idx(country_id, 3);
            state.ig_approval[intel] = (state.ig_approval[intel] - 0.12 * drop).max(-1.0);
        }
    }
    true
}

/// Immediate IG approval hit, unrest ripple, and protest notification when a law changes
/// away from an Interest Group's cherished policy (repeal/reversal reaction).
pub fn apply_law_change_reaction(
    state: &mut SimState,
    country_id: usize,
    category: usize,
    old_law: u8,
    new_law: u8,
) {
    if country_id >= state.n_countries || category >= LAW_CATEGORY_COUNT || old_law == new_law {
        return;
    }
    let mut unrest_ripple = 0.0f32;
    let now = state.total_weeks;
    for ig in 0..IG_COUNT {
        let idx = SimState::ig_idx(country_id, ig);
        let idg = state.ig_ideology[idx] as usize;
        let pidg = ig_leader_personal_ideology(state, country_id, ig);
        let old_s = effective_ig_law_stance_for_ig(ig, idg, pidg, category, old_law);
        let new_s = effective_ig_law_stance_for_ig(ig, idg, pidg, category, new_law);
        let drop = old_s - new_s;
        if drop >= 0.30 {
            let shock = (drop * 0.22).clamp(0.10, 0.36);
            state.ig_approval[idx] = (state.ig_approval[idx] - shock).max(-1.0);
            if state.ig_clout[idx] >= 0.10 && drop >= 0.70 {
                unrest_ripple += (state.ig_clout[idx] * 0.14).min(0.04);
                let nid = state.alloc_id();
                state.notifications.push(crate::state::Notification {
                    id: nid,
                    week: now,
                    severity: 1,
                    code: 160 + ig as u16,
                    country_id: country_id as i16,
                    state_id: -1,
                });
            }
        } else if drop <= -0.35 {
            state.ig_approval[idx] = (state.ig_approval[idx] + (-drop * 0.16).min(0.24)).min(1.0);
        }
    }
    if unrest_ripple > 0.0 {
        for s in 0..state.n_states {
            if state.state_owner[s] == country_id as i32 {
                state.state_unrest[s] = (state.state_unrest[s] + unrest_ripple).min(0.96);
            }
        }
    }
}

/// Computes exact parliamentary IG vote tally, public referendum forecast, repeal flag,
/// and risk tier (`0=Smooth Passage`, `1=Contested Vote`, `2=Veto Risk`, `3=Referendum Risk`).
pub fn compute_law_vote_tally(
    state: &SimState,
    country_id: usize,
    category: usize,
    target_law: u8,
) -> (f32, f32, f32, f32, bool, [i8; IG_COUNT], u8) {
    let cur_law = state.country_laws[SimState::law_idx(country_id, category)];
    let voting_law = state.country_laws[SimState::law_idx(country_id, 1)];
    let gov_law = state.country_laws[SimState::law_idx(country_id, 0)];
    let mut for_clout = 0.0f32;
    let mut against_clout = 0.0f32;
    let mut abstain_clout = 0.0f32;
    let mut ig_votes = [0i8; IG_COUNT];
    let mut gov_veto_blocker = false;

    for ig in 0..IG_COUNT {
        let idx = SimState::ig_idx(country_id, ig);
        if state.ig_marginalized[idx] != 0 {
            continue;
        }
        let clout = state.ig_clout[idx].max(0.0);
        let in_gov = state.ig_in_gov[idx] != 0;
        let idg = state.ig_ideology[idx] as usize;
        let pidg = ig_leader_personal_ideology(state, country_id, ig);
        let delta = effective_ig_law_stance_for_ig(ig, idg, pidg, category, target_law)
            - effective_ig_law_stance_for_ig(ig, idg, pidg, category, cur_law);
        let weight = if in_gov { 1.35 } else { 0.85 };
        if delta > 0.14 {
            ig_votes[ig] = 1;
            for_clout += clout * weight;
        } else if delta < -0.14 {
            ig_votes[ig] = -1;
            against_clout += clout * weight;
            if in_gov && clout >= 0.14 && delta <= -0.75 {
                gov_veto_blocker = true;
            }
        } else {
            ig_votes[ig] = 0;
            abstain_clout += clout * weight;
        }
    }
    let total_w = (for_clout + against_clout + abstain_clout).max(0.001);
    let for_share = for_clout / total_w;
    let against_share = against_clout / total_w;

    // Public support forecast blends IG popular backing + Varn public axis lean + legitimacy.
    let mut public_lean = 0.0f32;
    if let Some(vc) = state.varn.countries.get(country_id) {
        if category < LAW_CATEGORY_COUNT {
            let axis = LAW_TO_VARN_AXIS[category];
            let max_opt = (LAW_OPTION_COUNTS[category].saturating_sub(1)).max(1) as f32;
            let cur_norm = (cur_law as f32 / max_opt) * 2.0 - 1.0;
            let tgt_norm = (target_law as f32 / max_opt) * 2.0 - 1.0;
            let dir = (tgt_norm - cur_norm).signum();
            if dir != 0.0 {
                public_lean = vc.axis_pressure().public[axis] * dir * 0.24;
            }
        }
    }
    let leg = state.country_legitimacy[country_id].clamp(0.0, 1.0);
    let raw_for_ratio = for_clout / (for_clout + against_clout).max(0.001);
    let public_support = (0.28 + raw_for_ratio * 0.42 + leg * 0.12 + public_lean).clamp(0.08, 0.94);

    // Repeal detection: stepping backward to a less modern index OR reversing a non-trivial law
    let is_repeal = (category != 2 && target_law < cur_law)
        || (category == 2 && (target_law == 0 || target_law == 7) && cur_law >= 1 && cur_law != 7);

    let is_constitutional = matches!(category, 0 | 1 | 8 | 10 | 11)
        || (category == 2 && target_law == 7);
    let liberum_veto = gov_law == 5 && against_share >= 0.18;

    let risk_tier = if is_constitutional && voting_law >= 2 && against_share >= 0.28 && (for_share - against_share).abs() < 0.24 {
        3 // Referendum Risk
    } else if against_share > for_share + 0.06 || gov_veto_blocker || liberum_veto {
        2 // Veto Risk
    } else if against_share >= 0.22 {
        1 // Contested Vote
    } else {
        0 // Smooth Passage
    };

    (for_clout, against_clout, abstain_clout, public_support, is_repeal, ig_votes, risk_tier)
}

#[derive(Clone, Copy, Debug)]
pub struct RecommendedGovernment {
    pub coalition_mask: u8,
    pub ig_count: u8,
    pub ig_ids: [u8; 4],
    pub legitimacy: f32,
    pub delta_legitimacy: f32,
    pub clout_pct: f32,
    pub clash_penalty: f32,
    pub summary: &'static str,
    pub is_current: bool,
}

/// Computes the exact, transparent 5-factor Government Legitimacy breakdown (`(total, [5 factors])`)
/// for an arbitrary ruling coalition bitmask `coalition_mask` (bit `ig` = IG `ig` in government).
pub fn compute_legitimacy_for_mask_with_pidg(
    state: &SimState,
    country_id: usize,
    coalition_mask: u8,
    ig_pidg: &[Option<u8>; IG_COUNT],
) -> (f32, [LegitimacyFactor; 5], f32) {
    if country_id >= state.n_countries {
        return (
            0.65,
            [
                LegitimacyFactor { label: "Base Mandate", delta: 0.35, hint: "Governance & constitutional mandate" },
                LegitimacyFactor { label: "Coalition Clout", delta: 0.30, hint: "Ruling faction backing" },
                LegitimacyFactor { label: "Coalition Approval", delta: 0.0, hint: "Neutral ruling groups" },
                LegitimacyFactor { label: "Ideology Clash", delta: 0.0, hint: "Coherent ruling coalition" },
                LegitimacyFactor { label: "Tax Burden", delta: 0.0, hint: "Fair taxation" },
            ],
            0.50,
        );
    }
    let law_off = country_id * LAW_CATEGORY_COUNT;
    let mut laws = [0u8; LAW_CATEGORY_COUNT];
    laws.copy_from_slice(&state.country_laws[law_off..law_off + LAW_CATEGORY_COUNT]);
    let eff = aggregate_law_effects(&laws);

    // 1. Base Mandate (+25..45%; +8% while Comeback Momentum is active after resolving a crisis)
    let comeback_active = state.country_comeback_weeks.get(country_id).copied().unwrap_or(0) > 0;
    let comeback_bonus = if comeback_active { 0.08 } else { 0.0 };
    let base_mandate = (0.31 + eff.legitimacy_bonus * 0.48).clamp(0.25, 0.45) + comeback_bonus;
    let base_hint = if comeback_active {
        "Includes +8% Comeback Momentum from overcoming a crisis"
    } else {
        match laws[0] {
            0 => "Monarchical authority & court mandate",
            1 => "Landed estate & aristocratic charter",
            2 => "Constitutional assembly mandate",
            3 => "Civic & mercantile council mandate",
            5 => "Noble Sejm & Liberum Veto charter",
            6 => "Serene Doge & Council of Ten stability",
            7 => "Technocratic Directorate scientific mandate",
            8 => "Syndicalist Council Commune mandate",
            _ => "Popular republican mandate",
        }
    };

    // Gather ruling IGs from bitmask (bitmask guarantees every IG appears at most once!)
    let ig_base = country_id * IG_COUNT;
    let mut gov_clout = 0.0f32;
    let mut gov_app_weighted = 0.0f32;
    let mut gov_igs: [(usize, Option<u8>); IG_COUNT] = [(0, None); IG_COUNT];
    let mut gov_cnt = 0usize;

    for ig in 0..IG_COUNT {
        if (coalition_mask & (1u8 << ig)) != 0 {
            let idx = ig_base + ig;
            let cl = state.ig_clout[idx].max(0.0);
            gov_clout += cl;
            gov_app_weighted += cl * state.ig_approval[idx];
            gov_igs[gov_cnt] = (state.ig_ideology[idx] as usize, ig_pidg[ig]);
            gov_cnt += 1;
        }
    }

    // 2. Ruling Coalition Clout (+0..48%)
    let clout_bonus = (gov_clout * 0.62).clamp(0.0, 0.48);
    let clout_hint = if gov_clout < 0.50 {
        "Add a high-clout Interest Group to government"
    } else if gov_clout < 0.72 {
        "Solid coalition backing (can add another group)"
    } else {
        "Broad ruling coalition backing"
    };

    // 3. Coalition Approval (-15..+15%)
    let avg_app = if gov_clout > 0.02 {
        (gov_app_weighted / gov_clout).clamp(-1.0, 1.0)
    } else {
        0.0
    };
    let approval_delta = (avg_app * 0.15).clamp(-0.15, 0.15);
    let app_hint = if approval_delta >= 0.02 {
        "Ruling groups support your policies"
    } else if approval_delta <= -0.02 {
        "Pass laws favored by ruling groups"
    } else {
        "Ruling groups are neutral"
    };

    // 4. Ideological Clash (-20..0% gentle cap — never locks legitimacy near 0!)
    let mut clash_acc = 0.0f32;
    let mut pairs = 0u32;
    if gov_cnt >= 2 {
        for a in 0..gov_cnt {
            for b in (a + 1)..gov_cnt {
                let mut diff = 0.0f32;
                for &cat in &[0usize, 1, 2, 3, 6, 8] {
                    let sa = effective_ig_law_stance(gov_igs[a].0, gov_igs[a].1, cat, laws[cat]);
                    let sb = effective_ig_law_stance(gov_igs[b].0, gov_igs[b].1, cat, laws[cat]);
                    if sa * sb < -0.15 {
                        diff += (sa - sb).abs() * 0.5;
                    }
                }
                clash_acc += (diff / 6.0).min(1.0);
                pairs += 1;
            }
        }
    }
    let avg_clash = if pairs > 0 { clash_acc / pairs as f32 } else { 0.0 };
    let size_drag = if gov_cnt > 3 { (gov_cnt - 3) as f32 * 0.025 } else { 0.0 };
    // Venetian Sortition (voting == 5) eliminates electoral party factionalism, halving clash drag!
    let sortition_mult = if laws[1] == 5 { 0.50 } else { 1.0 };
    let clash_penalty = -(((avg_clash * 0.16 + size_drag) * sortition_mult).clamp(0.0, 0.20));
    let clash_hint = if clash_penalty <= -0.05 {
        "Remove conflicting factions from government"
    } else {
        "Coherent ruling coalition"
    };

    // 5. Tax Burden (+0..+6% goodwill at low taxes < 22%, neutral 22-28%, -6..-18% at high taxes > 28%)
    let tax = state.country_tax_rate[country_id].clamp(0.0, 0.70);
    let tax_penalty = if tax > 0.28 {
        -((tax - 0.28) * 0.68).clamp(0.0, 0.18)
    } else if tax < 0.22 {
        ((0.22 - tax) * 0.45).clamp(0.0, 0.06)
    } else {
        0.0
    };
    let tax_hint = if tax_penalty <= -0.01 {
        "Lower tax rate in Economy to restore support"
    } else if tax_penalty >= 0.01 {
        "Low taxes boost public trust in government"
    } else {
        "Reasonable taxes (no penalty)"
    };

    let total = (base_mandate + clout_bonus + approval_delta + clash_penalty + tax_penalty)
        .clamp(0.12, 0.98);
    (
        total,
        [
            LegitimacyFactor { label: "Base Mandate", delta: base_mandate, hint: base_hint },
            LegitimacyFactor { label: "Coalition Clout", delta: clout_bonus, hint: clout_hint },
            LegitimacyFactor { label: "Coalition Approval", delta: approval_delta, hint: app_hint },
            LegitimacyFactor { label: "Ideology Clash", delta: clash_penalty, hint: clash_hint },
            LegitimacyFactor { label: "Tax Burden", delta: tax_penalty, hint: tax_hint },
        ],
        gov_clout.clamp(0.0, 1.0),
    )
}

/// Returns the current ruling coalition bitmask (bit `ig` = IG `ig` is in government).
#[inline]
pub fn current_coalition_mask(state: &SimState, country_id: usize) -> u8 {
    if country_id >= state.n_countries {
        return 0;
    }
    let ig_base = country_id * IG_COUNT;
    let mut mask = 0u8;
    for ig in 0..IG_COUNT {
        if state.ig_in_gov[ig_base + ig] != 0 {
            mask |= 1u8 << ig;
        }
    }
    mask
}

/// Fast zero-scan legitimacy calculation reusing precomputed `law_fx`, `laws`, and leader pidg array.
#[inline]
fn compute_legitimacy_total_fast(
    state: &SimState,
    country_id: usize,
    coalition_mask: u8,
    eff: &crate::catalog::LawEffects,
    laws: &[u8],
    ig_pidg_slice: &[i8],
) -> f32 {
    let base_mandate = (0.31 + eff.legitimacy_bonus * 0.48).clamp(0.25, 0.45);
    let ig_base = country_id * IG_COUNT;
    let mut gov_clout = 0.0f32;
    let mut gov_app_weighted = 0.0f32;
    let mut gov_igs: [(usize, Option<u8>); IG_COUNT] = [(0, None); IG_COUNT];
    let mut gov_cnt = 0usize;

    for ig in 0..IG_COUNT {
        if (coalition_mask & (1u8 << ig)) != 0 {
            let idx = ig_base + ig;
            let cl = state.ig_clout[idx].max(0.0);
            gov_clout += cl;
            gov_app_weighted += cl * state.ig_approval[idx];
            let p_raw = ig_pidg_slice[ig];
            let pidg = if p_raw >= 0 { Some(p_raw as u8) } else { None };
            gov_igs[gov_cnt] = (state.ig_ideology[idx] as usize, pidg);
            gov_cnt += 1;
        }
    }

    let clout_bonus = (gov_clout * 0.62).clamp(0.0, 0.48);
    let avg_app = if gov_clout > 0.02 {
        (gov_app_weighted / gov_clout).clamp(-1.0, 1.0)
    } else {
        0.0
    };
    let approval_delta = (avg_app * 0.15).clamp(-0.15, 0.15);

    let mut clash_acc = 0.0f32;
    let mut pairs = 0u32;
    if gov_cnt >= 2 {
        for a in 0..gov_cnt {
            for b in (a + 1)..gov_cnt {
                let mut diff = 0.0f32;
                for &cat in &[0usize, 1, 2, 3, 6, 8] {
                    let sa = effective_ig_law_stance(gov_igs[a].0, gov_igs[a].1, cat, laws[cat]);
                    let sb = effective_ig_law_stance(gov_igs[b].0, gov_igs[b].1, cat, laws[cat]);
                    if sa * sb < -0.15 {
                        diff += (sa - sb).abs() * 0.5;
                    }
                }
                clash_acc += (diff / 6.0).min(1.0);
                pairs += 1;
            }
        }
    }
    let avg_clash = if pairs > 0 { clash_acc / pairs as f32 } else { 0.0 };
    let size_drag = if gov_cnt > 3 { (gov_cnt - 3) as f32 * 0.025 } else { 0.0 };
    let sortition_mult = if laws[1] == 5 { 0.50 } else { 1.0 };
    let clash_penalty = -(((avg_clash * 0.16 + size_drag) * sortition_mult).clamp(0.0, 0.20));

    let tax = state.country_tax_rate[country_id].clamp(0.0, 0.70);
    let tax_penalty = if tax > 0.28 {
        -((tax - 0.28) * 0.68).clamp(0.0, 0.18)
    } else if tax < 0.22 {
        ((0.22 - tax) * 0.45).clamp(0.0, 0.06)
    } else {
        0.0
    };

    let comeback_bonus = if state.country_comeback_weeks.get(country_id).copied().unwrap_or(0) > 0 {
        0.08
    } else {
        0.0
    };
    (base_mandate + comeback_bonus + clout_bonus + approval_delta + clash_penalty + tax_penalty)
        .clamp(0.12, 0.98)
}

/// Computes the exact, transparent 5-factor Government Legitimacy breakdown (`(total, [5 factors])`).
/// Achievable 65–95% for a coherent coalition with reasonable taxes; never locks near 0%.
pub fn compute_legitimacy_breakdown(state: &SimState, country_id: usize) -> (f32, [LegitimacyFactor; 5]) {
    let mut ig_pidg = [None; IG_COUNT];
    if country_id < state.n_countries {
        for ig in 0..IG_COUNT {
            ig_pidg[ig] = ig_leader_personal_ideology(state, country_id, ig);
        }
    }
    let mask = current_coalition_mask(state, country_id);
    let (total, factors, _) = compute_legitimacy_for_mask_with_pidg(state, country_id, mask, &ig_pidg);
    (total, factors)
}

/// Atomically forms a new government coalition from an 8-bit IG bitmask (`1..=255`)
/// and immediately updates `country_legitimacy` to match `compute_legitimacy_breakdown`.
pub fn set_government_coalition(state: &mut SimState, country_id: usize, coalition_mask: u8) -> bool {
    if country_id >= state.n_countries || coalition_mask == 0 {
        return false;
    }
    let ig_base = country_id * IG_COUNT;
    for ig in 0..IG_COUNT {
        state.ig_in_gov[ig_base + ig] = if (coalition_mask & (1u8 << ig)) != 0 { 1 } else { 0 };
    }
    sync_varn_gov_from_igs(state, country_id);
    let (new_leg, _) = compute_legitimacy_breakdown(state, country_id);
    state.country_legitimacy[country_id] = new_leg;
    true
}

/// Enumerates all valid non-empty coalitions (`1..=4` non-marginalized IGs via bitmask, guaranteeing
/// zero duplicate IGs inside any option), scores every coalition with the EXACT live legitimacy formula,
/// and returns the top 3 strictly distinct `coalition_mask` choices sorted highest-legitimacy first.
pub fn recommend_governments(state: &SimState, country_id: usize) -> Vec<RecommendedGovernment> {
    if country_id >= state.n_countries {
        return Vec::new();
    }
    let ig_base = country_id * IG_COUNT;
    let mut ig_pidg = [None; IG_COUNT];
    let mut eligible_mask = 0u8;
    for ig in 0..IG_COUNT {
        ig_pidg[ig] = ig_leader_personal_ideology(state, country_id, ig);
        if state.ig_marginalized[ig_base + ig] == 0 {
            eligible_mask |= 1u8 << ig;
        }
    }
    // Fallback if almost all IGs are marginalized (e.g., tiny test fixture)
    if eligible_mask.count_ones() < 2 {
        eligible_mask = 0xFF;
    }

    let cur_mask = current_coalition_mask(state, country_id);
    let (cur_leg, _, _) = compute_legitimacy_for_mask_with_pidg(state, country_id, cur_mask, &ig_pidg);

    let mut scored: Vec<RecommendedGovernment> = Vec::with_capacity(162);
    for mask in 1u8..=255u8 {
        let bits = mask.count_ones();
        if bits == 0 || bits > 4 || (mask & !eligible_mask) != 0 {
            continue;
        }
        let (leg, factors, clout_pct) =
            compute_legitimacy_for_mask_with_pidg(state, country_id, mask, &ig_pidg);
        let clash = -factors[3].delta;
        let approval_d = factors[2].delta;
        let mut ig_ids = [0u8; 4];
        let mut n = 0usize;
        for ig in 0..IG_COUNT {
            if (mask & (1u8 << ig)) != 0 {
                ig_ids[n] = ig as u8;
                n += 1;
            }
        }
        let summary = if bits == 1 {
            "Focused single-faction cabinet (zero clash)"
        } else if clash <= 0.015 && clout_pct >= 0.65 {
            "Broad consensus coalition with minimal clash"
        } else if approval_d >= 0.03 {
            "Loyal coalition backing current laws"
        } else if clout_pct >= 0.72 {
            "High-clout majority ruling bloc"
        } else if clash <= 0.03 {
            "Coherent low-friction coalition"
        } else {
            "Pragmatic compromise coalition"
        };
        scored.push(RecommendedGovernment {
            coalition_mask: mask,
            ig_count: n as u8,
            ig_ids,
            legitimacy: leg,
            delta_legitimacy: leg - cur_leg,
            clout_pct,
            clash_penalty: clash,
            summary,
            is_current: mask == cur_mask,
        });
    }

    scored.sort_by(|a, b| {
        b.legitimacy
            .partial_cmp(&a.legitimacy)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then_with(|| a.clash_penalty.partial_cmp(&b.clash_penalty).unwrap_or(std::cmp::Ordering::Equal))
            .then_with(|| a.ig_count.cmp(&b.ig_count))
            .then_with(|| b.clout_pct.partial_cmp(&a.clout_pct).unwrap_or(std::cmp::Ordering::Equal))
            .then_with(|| a.coalition_mask.cmp(&b.coalition_mask))
    });

    let mut top: Vec<RecommendedGovernment> = Vec::with_capacity(3);
    if let Some(&best) = scored.first() {
        top.push(best);
    }

    // Pass 1: pick meaningfully distinct coalitions (Hamming distance >= 2) within 0.08 of #1
    if let Some(best_leg) = top.first().map(|r| r.legitimacy) {
        for cand in scored.iter().skip(1) {
            if top.len() >= 3 {
                break;
            }
            if best_leg - cand.legitimacy > 0.08 {
                break;
            }
            let distinct = top
                .iter()
                .all(|chosen| chosen.coalition_mask != cand.coalition_mask && (chosen.coalition_mask ^ cand.coalition_mask).count_ones() >= 2);
            if distinct {
                top.push(*cand);
            }
        }
    }

    // Pass 2: fill any remaining slots up to 3 with strictly distinct coalition masks
    for cand in scored.iter().skip(1) {
        if top.len() >= 3 {
            break;
        }
        if top.iter().all(|chosen| chosen.coalition_mask != cand.coalition_mask) {
            top.push(*cand);
        }
    }

    top
}

/// Computes total weekly IG support/opposition/debate probability breakdown for enacting `target_law`.
pub fn enactment_odds(
    state: &SimState,
    country_id: usize,
    category: usize,
    target_law: u8,
) -> (f32, f32, f32) {
    let cur_law = state.country_laws[SimState::law_idx(country_id, category)];
    let mut support = 0.0f32;
    let mut oppose = 0.0f32;
    for ig in 0..IG_COUNT {
        let idx = SimState::ig_idx(country_id, ig);
        if state.ig_marginalized[idx] != 0 {
            continue;
        }
        let clout = state.ig_clout[idx];
        let in_gov = state.ig_in_gov[idx] != 0;
        let idg = state.ig_ideology[idx] as usize;
        let pidg = ig_leader_personal_ideology(state, country_id, ig);
        let delta = effective_ig_law_stance_for_ig(ig, idg, pidg, category, target_law)
            - effective_ig_law_stance_for_ig(ig, idg, pidg, category, cur_law);
        let weight = if in_gov { 1.35 } else { 0.85 };
        if delta > 0.15 {
            support += clout * weight * delta.min(1.5);
        } else if delta < -0.15 {
            oppose += clout * weight * (-delta).min(1.5);
        }
    }
    let leg = state.country_legitimacy[country_id].clamp(0.0, 1.0);
    // Blend live Varn cabinet & public lean on this law's mapped axis so Varn drives enactment odds.
    let mut varn_mod = 0.0f32;
    if let Some(vc) = state.varn.countries.get(country_id) {
        if category < LAW_CATEGORY_COUNT {
            let axis = LAW_TO_VARN_AXIS[category];
            let max_opt = (LAW_OPTION_COUNTS[category].saturating_sub(1)).max(1) as f32;
            let cur_norm = (cur_law as f32 / max_opt) * 2.0 - 1.0;
            let tgt_norm = (target_law as f32 / max_opt) * 2.0 - 1.0;
            let dir = (tgt_norm - cur_norm).signum();
            if dir != 0.0 {
                let press = vc.axis_pressure();
                let lean = press.cabinet[axis] * 0.65 + press.public[axis] * 0.35;
                varn_mod = (lean * dir * 0.18).clamp(-0.18, 0.22);
            }
        }
    }
    // Political Activist movements backing this exact law boost enactment chance (`+support * 0.25`, boosted when Bolstered).
    let mut activist_mod = 0.0f32;
    let act_base = country_id * ACTIVIST_COUNT;
    if act_base + ACTIVIST_COUNT <= state.activist_support.len() {
        for m in 0..ACTIVIST_COUNT {
            let tpl = &ACTIVIST_TEMPLATES[m];
            if tpl.target_law_category as usize == category
                && activist_target_option(state, country_id, m) == target_law
            {
                let sup = state.activist_support[act_base + m].clamp(0.0, 1.0);
                let st = state.activist_stance[act_base + m];
                let mult = if st > 0 {
                    0.35
                } else if st < 0 {
                    0.12
                } else {
                    0.25
                };
                activist_mod += sup * mult;
            }
        }
    }
    // Noble Sejm & Liberum Veto (cat 0 == 5) adds stiff legislative veto friction (-14%).
    let veto_pen = if state.country_laws[SimState::law_idx(country_id, 0)] == 5 {
        -0.14
    } else {
        0.0
    };
    let raw = 0.30 + leg * 0.25 + support * 0.60 - oppose * 0.50 + varn_mod + activist_mod + veto_pen;
    (support, oppose, raw.clamp(0.06, 0.92))
}

/// On-demand transparent causal breakdown of law enactment chance for `PoliticsView.enactmentBreakdown`.
pub fn enactment_breakdown(
    state: &SimState,
    country_id: usize,
    category: usize,
    target_law: u8,
) -> Vec<(&'static str, f32)> {
    if country_id >= state.n_countries || category >= LAW_CATEGORY_COUNT {
        return Vec::new();
    }
    let cur_law = state.country_laws[SimState::law_idx(country_id, category)];
    let mut support = 0.0f32;
    let mut oppose = 0.0f32;
    for ig in 0..IG_COUNT {
        let idx = SimState::ig_idx(country_id, ig);
        if state.ig_marginalized[idx] != 0 {
            continue;
        }
        let clout = state.ig_clout[idx];
        let in_gov = state.ig_in_gov[idx] != 0;
        let idg = state.ig_ideology[idx] as usize;
        let pidg = ig_leader_personal_ideology(state, country_id, ig);
        let delta = effective_ig_law_stance_for_ig(ig, idg, pidg, category, target_law)
            - effective_ig_law_stance_for_ig(ig, idg, pidg, category, cur_law);
        let weight = if in_gov { 1.35 } else { 0.85 };
        if delta > 0.15 {
            support += clout * weight * delta.min(1.5);
        } else if delta < -0.15 {
            oppose += clout * weight * (-delta).min(1.5);
        }
    }
    let leg = state.country_legitimacy[country_id].clamp(0.0, 1.0);
    let mut varn_mod = 0.0f32;
    if let Some(vc) = state.varn.countries.get(country_id) {
        let axis = LAW_TO_VARN_AXIS[category];
        let max_opt = (LAW_OPTION_COUNTS[category].saturating_sub(1)).max(1) as f32;
        let cur_norm = (cur_law as f32 / max_opt) * 2.0 - 1.0;
        let tgt_norm = (target_law as f32 / max_opt) * 2.0 - 1.0;
        let dir = (tgt_norm - cur_norm).signum();
        if dir != 0.0 {
            let press = vc.axis_pressure();
            let lean = press.cabinet[axis] * 0.65 + press.public[axis] * 0.35;
            varn_mod = (lean * dir * 0.18).clamp(-0.18, 0.22);
        }
    }
    let mut activist_mod = 0.0f32;
    let act_base = country_id * ACTIVIST_COUNT;
    if act_base + ACTIVIST_COUNT <= state.activist_support.len() {
        for m in 0..ACTIVIST_COUNT {
            let tpl = &ACTIVIST_TEMPLATES[m];
            if tpl.target_law_category as usize == category
                && activist_target_option(state, country_id, m) == target_law
            {
                let sup = state.activist_support[act_base + m].clamp(0.0, 1.0);
                let st = state.activist_stance[act_base + m];
                let mult = if st > 0 { 0.35 } else if st < 0 { 0.12 } else { 0.25 };
                activist_mod += sup * mult;
            }
        }
    }
    let mut rows = vec![
        ("Base Procedure", 0.30),
        ("Government Legitimacy", leg * 0.25),
    ];
    if support > 0.005 {
        rows.push(("Supporting Interest Groups", support * 0.60));
    }
    if oppose > 0.005 {
        rows.push(("Opposing Interest Groups", -(oppose * 0.50)));
    }
    if varn_mod.abs() > 0.005 {
        rows.push(("Court & Public Opinion", varn_mod));
    }
    if activist_mod > 0.005 {
        rows.push(("Activist Movements", activist_mod));
    }
    if state.country_laws[SimState::law_idx(country_id, 0)] == 5 {
        rows.push(("Liberum Veto Friction", -0.14));
    }
    rows
}

/// Derives universal `RegimeMode` from Governance (cat 0) & Voting (cat 1) laws.
#[inline]
pub fn regime_from_laws(gov: u8, voting: u8) -> RegimeMode {
    if gov == 8 || matches!(voting, 3 | 4) {
        RegimeMode::Mass
    } else if voting == 5 || matches!(gov, 5 | 6) {
        RegimeMode::Oligarchic
    } else if voting == 6 || gov == 7 || gov >= 2 || voting == 2 {
        RegimeMode::Constitutional
    } else if gov == 1 || voting == 1 {
        RegimeMode::Oligarchic
    } else {
        RegimeMode::Court
    }
}

/// Feeds live economic state (food CPI, wages, building ownership `bld_own_*`, taxes, tariffs,
/// war casualties/conscription, literacy) into `state.varn`, ticks `VarnWorld`, and maps
/// governing chamber legitimacy back into `country_legitimacy`.
/// Zero per-tick heap allocations; avoids expensive `summary()` / `axis_pressure()` calls.
pub fn tick_varn_week(state: &mut SimState) {
    let nc = state.n_countries;
    let ns = state.n_states;
    if nc == 0 || state.varn.countries.len() != nc {
        return;
    }

    // Aggregate per-country economic indicators in one fast zero-alloc pass every 4 weeks.
    let refresh_econ = state.total_weeks % 4 == 0;
    if refresh_econ {
        let grain_base = GOODS[GOOD_GRAIN].base_price.max(1.0);
        let inv_grain_base = 1.0 / grain_base;
        POLITICS_SCRATCH.with(|cell| {
            let mut sc = cell.borrow_mut();
            sc.ensure_nc(nc);
            sc.cap_own.fill(0.0);
            sc.tot_lvl.fill(0.0);
            sc.worker_pop.fill(0.0);
            sc.peasant_pop.fill(0.0);
            sc.tot_pop.fill(0.0);
            sc.unemp_acc.fill(0.0);
            sc.dev_acc.fill(0.0);
            sc.st_cnt.fill(0.0);
            sc.at_war.fill(0);

            for s in 0..ns {
                let owner = state.state_owner[s];
                if owner < 0 || (owner as usize) >= nc {
                    continue;
                }
                let c = owner as usize;
                sc.st_cnt[c] += 1.0;
                sc.dev_acc[c] += state.state_devastation[s];
                let sp = state.state_pop_total[s];
                sc.tot_pop[c] += sp;
                let p_base = s * PROFESSION_COUNT;
                sc.worker_pop[c] +=
                    state.pop_count[p_base + 7] + state.pop_count[p_base + 9] + state.pop_count[p_base + 11];
                sc.peasant_pop[c] += state.pop_count[p_base + 10];

                let mut occ_sum = 0.0f32;
                let mut lvl_sum = 0.0f32;
                let b_base = s * BUILDING_COUNT;
                for b in 0..BUILDING_COUNT {
                    let bi = b_base + b;
                    let lvl = state.bld_level[bi];
                    if lvl <= 0.01 {
                        continue;
                    }
                    lvl_sum += lvl;
                    occ_sum += lvl * state.bld_occupancy[bi];
                    sc.cap_own[c] += lvl * (state.bld_own_capitalists[bi] + state.bld_own_merchants[bi]);
                }
                sc.tot_lvl[c] += lvl_sum;
                if lvl_sum > 0.0 {
                    sc.unemp_acc[c] += (1.0 - (occ_sum / lvl_sum).clamp(0.0, 1.0)) * sp;
                }
            }

            for w in &state.wars {
                if w.active {
                    if (w.attacker_id as usize) < nc { sc.at_war[w.attacker_id as usize] = 1; }
                    if (w.defender_id as usize) < nc { sc.at_war[w.defender_id as usize] = 1; }
                }
            }

            for c in 0..nc {
                let gov_law = state.country_laws[SimState::law_idx(c, 0)];
                let vote_law = state.country_laws[SimState::law_idx(c, 1)];
                let regime = regime_from_laws(gov_law, vote_law);
                let grain_p = state.mkt_price[SimState::mkt_idx(c, GOOD_GRAIN)];
                let bread_price = (grain_p * inv_grain_base).clamp(0.4, 2.5);
                let tp = sc.tot_pop[c].max(1.0);
                let inv_tp = 1.0 / tp;
                let tl = sc.tot_lvl[c].max(1.0);
                let ind_share = ((sc.worker_pop[c] * inv_tp) * 0.6 + (sc.cap_own[c] / tl) * 0.4).clamp(0.05, 0.90);
                let unemp = (sc.unemp_acc[c] * inv_tp).clamp(0.0, 0.45);
                let tax_burden = (state.country_tax_rate[c] * 2.2).clamp(0.05, 1.0);
                let tariff_avg = (state.country_tariff_level[c] * 2.0).clamp(0.0, 1.0);
                let war_strain = (if sc.at_war[c] != 0 { 0.45 } else { 0.0 }
                    + (sc.dev_acc[c] / sc.st_cnt[c].max(1.0)) * 0.8
                    + (state.country_mil_manpower[c] - 1.0).max(0.0) * 0.35)
                    .clamp(0.0, 1.0);
                let lit = state.country_literacy[c].clamp(0.05, 0.99);
                let real_wage = (state.country_sol[c] * (1.0 / 9.0)).clamp(0.4, 2.2);
                let conscription = ((state.country_mil_manpower[c] - 0.5) * 0.5).clamp(0.0, 1.0);
                let urbanization = (1.0 - (sc.peasant_pop[c] * inv_tp)).clamp(0.05, 0.90);
                let deficit = ((state.country_expense[c] - state.country_income[c])
                    / state.country_income[c].max(10.0))
                .clamp(0.0, 1.0);

                let econ = CountryEcon {
                    bread_price,
                    unemployment: unemp,
                    real_wage,
                    tax_burden,
                    tariff: tariff_avg,
                    conscription,
                    war_exhaustion: war_strain,
                    literacy: lit,
                    urbanization,
                    industrial_share: ind_share,
                    deficit,
                };
                state.varn.set_regime(c, regime);
                state.varn.set_econ(c, econ);
                if bread_price > 1.45 {
                    state.varn.shock(c, 0, 0.25);
                    state.varn.shock(c, 13, 0.20);
                }
                if war_strain > 0.50 {
                    state.varn.shock(c, 3, 0.22);
                }
                if state.country_tax_rate[c] > 0.36 {
                    state.varn.shock(c, 8, 0.20);
                }
            }
        });
    }

    state.varn.tick_week();
}

/// Recomputes IG clout, approval, marginalization, and government legitimacy from pops & laws.
/// Single O(n_states + n_countries) pass with zero per-tick heap allocations.
pub fn tick_politics_week(state: &mut SimState) {
    let n_c = state.n_countries;
    let n_s = state.n_states;
    if n_c == 0 {
        return;
    }

    POLITICS_SCRATCH.with(|cell| {
        let mut sc = cell.borrow_mut();
        sc.ensure_nc(n_c);
        sc.ig_weights.fill(0.0);
        sc.ig_unrest_acc.fill(0.0);
        sc.ig_weight_sum.fill(0.0);
        sc.angry_drag.fill(0.0);
        sc.ig_leader_pidg.fill(-1);

        // Single O(leaders) pass to cache every IG leader's personal ideology (`0..11`).
        for l in &state.leaders {
            if !l.alive || l.assigned_country < 0 {
                continue;
            }
            let c = l.assigned_country as usize;
            let ig = l.ig_id as usize;
            if c < n_c && ig < IG_COUNT && state.ig_leader_id[c * IG_COUNT + ig] == l.id as i32 {
                sc.ig_leader_pidg[c * IG_COUNT + ig] =
                    l.personal_ideology.min((PERSONAL_IDEOLOGY_COUNT - 1) as u8) as i8;
            }
        }

        // Precompute per-country law effects, voting weights, and drift constants ONCE (invalidated when laws change).
        for c in 0..n_c {
            let off = c * LAW_CATEGORY_COUNT;
            let mut laws = [0u8; LAW_CATEGORY_COUNT];
            laws.copy_from_slice(&state.country_laws[off..off + LAW_CATEGORY_COUNT]);
            let eff = if sc.laws_valid[c] != 0 && sc.prev_laws[c] == laws {
                sc.law_fx[c]
            } else {
                let fx = aggregate_law_effects(&laws);
                sc.law_fx[c] = fx;
                sc.prev_laws[c] = laws;
                sc.laws_valid[c] = 1;
                let ig_base = c * IG_COUNT;
                for ig in 0..IG_COUNT {
                    sc.ig_law_score_key[ig_base + ig] = (255, -2);
                }
                fx
            };
            let voting_law = laws[1];
            sc.vote_w[c] = [
                voting_law_weight(voting_law, 0),
                voting_law_weight(voting_law, 1),
                voting_law_weight(voting_law, 2),
            ];
            let tax_pain = (state.country_tax_rate[c] - 0.26).max(0.0) * 0.45;
            let gov_law = laws[0];
            let tax_law = laws[4];
            let land_law = laws[7];
            let bank_law = laws[15];
            let edu_law = laws[12] as f32;
            let inst = state.country_institutions[c];
            let inst_police_unrest = -(inst[2] as f32) * 0.012;
            let esoteric_unrest = (if gov_law == 6 { -0.018 } else { 0.0 })
                + (if tax_law == 5 { 0.015 } else { 0.0 })
                + (if land_law == 4 { -0.016 } else { 0.0 })
                + (if bank_law == 5 { 0.012 } else { 0.0 });
            sc.st_unrest_const[c] = tax_pain - eff.welfare_cost * 0.15 + esoteric_unrest + inst_police_unrest;
            sc.st_lit_bonus[c] = eff.literacy_mod * 0.9 + edu_law * 0.035 + inst[0] as f32 * 0.03;
        }

        // Single O(n_states) pass: update pop unrest/literacy AND accumulate IG weights/unrest.
        for s in 0..n_s {
            let owner = state.state_owner[s];
            if owner < 0 || (owner as usize) >= n_c {
                continue;
            }
            let c = owner as usize;
            let vw = sc.vote_w[c];
            let b_base = s * BUILDING_COUNT;
            let uni_lvl = state.bld_level[b_base + BLD_UNIVERSITY];
            let press_lvl = state.bld_level[b_base + BLD_PRESS_HOSPITAL];
            let dev = state.state_devastation[s];
            let decree = state.state_decree[s];
            let decree_unrest_delta = match decree {
                3 => -0.025,
                5 => -0.015,
                _ => 0.0,
            };
            let base_drift_const = sc.st_unrest_const[c] + dev * 0.04 + decree_unrest_delta;
            let decree_lit_bonus = if decree == 4 { 0.10 } else { 0.0 };
            let lit_rate = if decree == 4 { 0.0024 } else { 0.002 };
            let lit_bld_bonus = (uni_lvl * 0.04 + press_lvl * 0.03).min(0.28)
                + sc.st_lit_bonus[c]
                + decree_lit_bonus;

            let mut st_unrest_num = 0.0f32;
            let mut st_pop_sum = 0.0f32;
            let p_base = s * PROFESSION_COUNT;
            let ig_base = c * IG_COUNT;
            let mut c_wsum = sc.ig_weight_sum[c];

            for p in 0..PROFESSION_COUNT {
                let pidx = p_base + p;
                let cnt = state.pop_count[pidx];
                if cnt <= 0.0 {
                    continue;
                }
                let pdef = &PROFESSIONS[p];
                let cur_sol = state.pop_sol[pidx];
                let sol_pain = if cur_sol < 6.0 { (6.0 - cur_sol) * 0.035 } else { -0.004 };
                let drift = (base_drift_const + sol_pain) * 0.15;
                let u = (state.pop_unrest[pidx] + drift).clamp(0.01, 0.98);
                let lit_target = (pdef.literacy_drift * 0.65 + lit_bld_bonus).clamp(0.05, 0.99);
                state.pop_literacy[pidx] += (lit_target - state.pop_literacy[pidx]) * lit_rate;
                state.pop_unrest[pidx] = u;

                st_unrest_num += u * cnt;
                st_pop_sum += cnt;

                let pw = state.pop_wealth[pidx].max(cnt * 0.002) * vw[pdef.stratum as usize];
                let pri = ig_base + pdef.primary_ig as usize;
                let sec = ig_base + pdef.secondary_ig as usize;
                let sec_w = pw * pdef.secondary_share;
                let pri_w = pw - sec_w;
                sc.ig_weights[pri] += pri_w;
                sc.ig_unrest_acc[pri] += pri_w * u;
                sc.ig_weights[sec] += sec_w;
                sc.ig_unrest_acc[sec] += sec_w * u;
                c_wsum += pw;
            }
            sc.ig_weight_sum[c] = c_wsum;
            if st_pop_sum > 0.0 {
                state.state_unrest[s] = (st_unrest_num / st_pop_sum).clamp(0.01, 0.98);
            }
            state.state_devastation[s] = (dev - 0.002).max(0.0);
        }

        let mut any_angry = false;
        for c in 0..n_c {
            let ig_base = c * IG_COUNT;
            let credit_lim = state.country_credit_limit[c];
            let can_fund_stance = credit_lim <= 0.0
                || (state.country_treasury[c] + credit_lim - state.country_debt[c]) > 200.0;

            // Apply IG Bolster (+22%) / Suppress (-24%) & law clout multipliers before normalizing.
            let gov_law_c = state.country_laws[SimState::law_idx(c, 0)];
            let econ_law_c = state.country_laws[SimState::law_idx(c, 2)];
            let tax_law_c = state.country_laws[SimState::law_idx(c, 4)];
            let bur_law_c = state.country_laws[SimState::law_idx(c, 5)];
            let land_law_c = state.country_laws[SimState::law_idx(c, 7)];
            let church_law_c = state.country_laws[SimState::law_idx(c, 8)];
            let edu_law_c = state.country_laws[SimState::law_idx(c, 12)];
            let police_lvl_c = state.country_institutions[c][2];
            let mut adj_w = [0.0f32; IG_COUNT];
            let mut adj_sum = 0.0f32;
            for ig in 0..IG_COUNT {
                let idx = ig_base + ig;
                let stance = if can_fund_stance && idx < state.ig_stance.len() {
                    state.ig_stance[idx]
                } else {
                    0
                };
                let mut mult = if stance > 0 {
                    1.22
                } else if stance < 0 {
                    0.76
                } else {
                    1.0
                };
                if gov_law_c == 5 && ig == 0 {
                    mult *= 1.55; // Noble Sejm empowers Landowners
                } else if gov_law_c == 7 && ig == 3 {
                    mult *= 1.40; // Technocratic Directorate empowers Intelligentsia
                } else if gov_law_c == 8 && ig == 2 {
                    mult *= 1.50; // Syndicalist Council Commune empowers Trade Unions (FIXED: ig 2!)
                }
                if econ_law_c == 7 {
                    // Agrarian Ban on Industry crushes industrialists & unions, empowers estates/clergy
                    if ig == 1 {
                        mult *= 0.42;
                    } else if ig == 2 {
                        mult *= 0.55;
                    } else if ig == 0 {
                        mult *= 1.40;
                    } else if ig == 7 {
                        mult *= 1.30;
                    }
                }
                if tax_law_c == 5 && (ig == 1 || ig == 4) {
                    mult *= 1.25; // Tax Farming enriches Industrialists & Petite Bourgeoisie (FIXED: ig 4!)
                }
                if land_law_c == 0 && ig == 0 {
                    mult *= 1.22; // Hereditary Estates empower Landowners
                } else if land_law_c == 3 {
                    if ig == 0 {
                        mult *= 0.78;
                    } else if ig == 5 {
                        mult *= 1.18; // Homesteading empowers Rural Folk
                    }
                }
                if church_law_c == 0 && ig == 7 {
                    mult *= 1.25; // State Religion empowers Traditionalists/Clergy
                } else if church_law_c == 3 && ig == 7 {
                    mult *= 0.72; // Total Separation trims Clergy clout
                }
                if edu_law_c == 1 && ig == 7 {
                    mult *= 1.10; // Parish Schools modest Clergy clout
                } else if edu_law_c == 3 && ig == 3 {
                    mult *= 1.15; // Public Universal Schools empower Intelligentsia
                }
                let w = sc.ig_weights[idx] * mult;
                adj_w[ig] = w;
                adj_sum += w;
            }
            let inv_wsum = if adj_sum > 0.0 { 1.0 / adj_sum } else { 0.0 };
            let eff = sc.law_fx[c];
            let law_off = c * LAW_CATEGORY_COUNT;
            let laws_slice = &state.country_laws[law_off..law_off + LAW_CATEGORY_COUNT];

            let mut gov_clout = 0.0f32;
            let mut gov_approval_sum = 0.0f32;
            let mut angry_powerful = 0.0f32;
            let mut suppress_unrest_drag = 0.0f32;

            for ig in 0..IG_COUNT {
                let idx = ig_base + ig;
                let w_ig = sc.ig_weights[idx];
                let stance = if can_fund_stance && idx < state.ig_stance.len() {
                    state.ig_stance[idx]
                } else {
                    0
                };
                let clout = if adj_sum > 0.0 {
                    (adj_w[ig] * inv_wsum).clamp(0.01, 0.72)
                } else {
                    1.0 / IG_COUNT as f32
                };
                let new_clout = state.ig_clout[idx] * 0.85 + clout * 0.15;
                state.ig_clout[idx] = new_clout;
                state.ig_marginalized[idx] = if new_clout < 0.05 { 1 } else { 0 };

                let idg_u8 = state.ig_ideology[idx];
                let pidg_raw = sc.ig_leader_pidg[idx];
                let key = (idg_u8, pidg_raw);
                let law_score = if sc.ig_law_score_key[idx] == key {
                    sc.ig_law_score[idx]
                } else {
                    let idg = idg_u8 as usize;
                    let pidg = if pidg_raw >= 0 { Some(pidg_raw as u8) } else { None };
                    let mut ls = 0.0f32;
                    for cat in 0..LAW_CATEGORY_COUNT {
                        ls += effective_ig_law_stance_for_ig(ig, idg, pidg, cat, laws_slice[cat]);
                    }
                    sc.ig_law_score[idx] = ls;
                    sc.ig_law_score_key[idx] = key;
                    ls
                };
                let avg_u = if w_ig > 0.0 {
                    sc.ig_unrest_acc[idx] / w_ig
                } else {
                    0.1
                };
                let in_gov = state.ig_in_gov[idx] != 0;
                let gov_bonus = if in_gov { 0.24 } else { -0.04 };
                let stance_app = if stance > 0 {
                    0.15
                } else if stance < 0 {
                    -0.25
                } else {
                    0.0
                };
                let base_law_app = (law_score * 0.11).clamp(-0.72, 0.72);
                // Institution #2 (Law Enforcement / State Guard) IG approval coherence:
                // Petite Bourgeoisie favors active State Guard / Policing (tiers 2-3), opposes abolishing it.
                // Intelligentsia & Trade Unions strongly oppose Secret Police / Totalitarian Surveillance (4-5).
                let inst_app = match ig {
                    4 => match police_lvl_c { 0 => -0.14, 1 => 0.0, 2 => 0.10, 3 => 0.16, 4 => 0.06, _ => -0.06 },
                    0 | 6 => match police_lvl_c { 0 => -0.08, 3..=5 => 0.10, _ => 0.0 },
                    2 | 3 => match police_lvl_c { 4 => -0.22, 5 => -0.35, 2 => 0.05, _ => 0.0 },
                    _ => 0.0,
                };
                let esoteric_app = if ig == 0 {
                    (if gov_law_c == 5 { 0.18 } else { 0.0 })
                        + (if bur_law_c == 4 { 0.18 } else { 0.0 })
                        + (if tax_law_c == 6 { -0.35 } else { 0.0 })
                } else {
                    0.0
                };
                let target_approval =
                    (base_law_app + gov_bonus + stance_app + inst_app + esoteric_app - (avg_u - 0.15) * 0.85)
                        .clamp(-1.0, 1.0);
                let new_app = state.ig_approval[idx] + (target_approval - state.ig_approval[idx]) * 0.14;
                state.ig_approval[idx] = new_app;

                if stance < 0 {
                    suppress_unrest_drag += new_clout * 0.008;
                }

                if in_gov {
                    gov_clout += new_clout;
                    gov_approval_sum += new_clout * new_app;
                } else if new_clout >= 0.12 && new_app < -0.45 {
                    angry_powerful += new_clout;
                }
            }

            // Update 6 organic Political Activist movements (zero-allocation)
            let act_base = c * ACTIVIST_COUNT;
            if act_base + ACTIVIST_COUNT <= state.activist_support.len() {
                let lit = state.country_literacy[c].clamp(0.05, 0.98);
                let tax_strain = (state.country_tax_rate[c] - 0.25).max(0.0);
                for m in 0..ACTIVIST_COUNT {
                    let aidx = act_base + m;
                    let tpl = &ACTIVIST_TEMPLATES[m];
                    let target_opt = activist_target_option(state, c, m);
                    let cur_opt = laws_slice[tpl.target_law_category as usize];
                    let unmet = if cur_opt != target_opt { 1.0f32 } else { 0.20f32 };

                    let mut backing_clout = 0.0f32;
                    for ig in 0..IG_COUNT {
                        if (tpl.backing_ig_mask & (1u8 << ig)) != 0 {
                            backing_clout += state.ig_clout[ig_base + ig];
                        }
                    }
                    let lit_factor = match m {
                        0 | 3 => lit * 0.26,
                        1 => lit * 0.16,
                        4 => (1.0 - lit) * 0.14,
                        _ => 0.08,
                    };
                    let stance = if can_fund_stance { state.activist_stance[aidx] } else { 0 };
                    let stance_sup = if stance > 0 {
                        0.20
                    } else if stance < 0 {
                        -0.22
                    } else {
                        0.0
                    };
                    let target_sup = (0.06 + backing_clout * 0.52 * unmet + lit_factor + stance_sup)
                        .clamp(0.03, 0.88);
                    let rate = if stance != 0 { 0.14 } else { 0.08 };
                    let next_sup = state.activist_support[aidx]
                        + (target_sup - state.activist_support[aidx]) * rate;
                    state.activist_support[aidx] = next_sup.clamp(0.02, 0.90);

                    let stance_rad = if stance < 0 {
                        0.18 * (0.35 + next_sup)
                    } else if stance > 0 {
                        -0.08
                    } else {
                        0.0
                    };
                    // Press & Speech law (cat 10): State Censorship pushes movements underground (+rad); Free Speech provides peaceful civic outlet (-rad).
                    let press_law = laws_slice[10].min(3) as usize;
                    let press_rad = [0.04f32, 0.01, -0.02, -0.05][press_law];
                    let police_rad = -(state.country_institutions[c][2] as f32) * 0.015;
                    let target_rad = (0.04 + unmet * 0.08 + tax_strain * 0.45 + stance_rad + press_rad + police_rad)
                        .clamp(0.02, 0.92);
                    let next_rad = state.activist_radicalism[aidx]
                        + (target_rad - state.activist_radicalism[aidx]) * 0.12;
                    state.activist_radicalism[aidx] = next_rad.clamp(0.02, 0.95);
                    if stance < 0 && next_sup > 0.15 {
                        suppress_unrest_drag += next_sup * 0.004;
                    }
                }
            }

            if gov_clout < 0.05 {
                let mut best_ig = 0usize;
                let mut best_c = -1.0f32;
                for ig in 0..IG_COUNT {
                    let cl = state.ig_clout[ig_base + ig];
                    if cl > best_c {
                        best_c = cl;
                        best_ig = ig;
                    }
                }
                state.ig_in_gov[ig_base + best_ig] = 1;
                let _ = gov_approval_sum;
            }

            // Use the single transparent legitimacy breakdown formula (responsive 55/45 smoothing).
            let target_leg = compute_legitimacy_total_fast(
                state,
                c,
                current_coalition_mask(state, c),
                &eff,
                laws_slice,
                &sc.ig_leader_pidg[ig_base..ig_base + IG_COUNT],
            );
            state.country_legitimacy[c] =
                (state.country_legitimacy[c] * 0.55 + target_leg * 0.45).clamp(0.12, 0.98);
            let base_auth = (100.0 + eff.authority_mod * 2.0).clamp(20.0, 260.0);
            let mon_auth = if state.has_any_monument {
                1.0 + state.country_monument_authority_pct[c]
            } else {
                1.0
            };
            state.country_authority[c] = (base_auth * mon_auth).clamp(20.0, 420.0);

            let total_drag = if angry_powerful > 0.22 {
                (angry_powerful - 0.22) * 0.015 + suppress_unrest_drag
            } else {
                suppress_unrest_drag
            };
            if total_drag > 1e-4 {
                sc.angry_drag[c] = total_drag;
                any_angry = true;
            }
        }

        if any_angry {
            for s in 0..n_s {
                let owner = state.state_owner[s];
                if owner >= 0 && (owner as usize) < n_c {
                    let drag = sc.angry_drag[owner as usize];
                    if drag > 0.0 {
                        state.state_control[s] = (state.state_control[s] - drag).max(0.30);
                    }
                }
            }
        }
    });
}

/// Evaluates all universal systemic Journal Entries / Situations monthly.
/// Zero hardcoded country tags, zero per-tick allocations, O(1) journal lookup.
pub fn tick_journal_month(state: &mut SimState) {
    let nc = state.n_countries;
    let ns = state.n_states;
    if nc == 0 {
        return;
    }

    POLITICS_SCRATCH.with(|cell| {
        let mut sc = cell.borrow_mut();
        sc.ensure_nc(nc);
        sc.ports.fill(0.0);
        sc.banks.fill(0.0);
        sc.ind_blds.fill(0.0);
        sc.markets.fill(0.0);
        sc.farms.fill(0.0);
        sc.barracks.fill(0.0);
        sc.coastal_states.fill(0);
        sc.state_cnt.fill(0);
        sc.rail_states.fill(0);
        sc.trade_vol.fill(0.0);
        sc.ind_pop.fill(0.0);
        sc.tot_pop.fill(0.0);
        sc.journal_pos.fill(-1);

        for (idx, j) in state.journal_entries.iter().enumerate() {
            let c = j.country_id as usize;
            let tid = j.template_id as usize;
            if c < nc && tid < JOURNAL_TEMPLATE_COUNT {
                let slot = c * JOURNAL_TEMPLATE_COUNT + tid;
                if sc.journal_pos[slot] < 0 {
                    sc.journal_pos[slot] = idx as i32;
                }
            }
        }

        for s in 0..ns {
            let owner = state.state_owner[s];
            if owner < 0 || (owner as usize) >= nc {
                continue;
            }
            let c = owner as usize;
            sc.state_cnt[c] = sc.state_cnt[c].saturating_add(1);
            if state.state_coastal[s] != 0 {
                sc.coastal_states[c] = sc.coastal_states[c].saturating_add(1);
            }
            sc.ports[c] += state.bld_level[SimState::bld_idx(s, BLD_PORT_DOCK)];
            sc.banks[c] += state.bld_level[SimState::bld_idx(s, BLD_BANK_EXCHANGE)];
            sc.markets[c] += state.bld_level[SimState::bld_idx(s, BLD_URBAN_MARKET)];
            sc.farms[c] += state.bld_level[SimState::bld_idx(s, BLD_GRAIN_FARM)];
            sc.barracks[c] += state.bld_level[SimState::bld_idx(s, BLD_BARRACKS)];
            sc.ind_blds[c] += state.bld_level[SimState::bld_idx(s, BLD_COAL_MINE)]
                + state.bld_level[SimState::bld_idx(s, BLD_STEEL_FOUNDRY)]
                + state.bld_level[SimState::bld_idx(s, BLD_TOOL_WORKS)];
            if state.bld_level[SimState::bld_idx(s, BLD_RAIL_DEPOT)] >= 1.0 {
                sc.rail_states[c] = sc.rail_states[c].saturating_add(1);
            }
            sc.trade_vol[c] += state.state_trade_vol[s];
            sc.ind_pop[c] += state.pop_count[SimState::pop_idx(s, 9)]
                + state.pop_count[SimState::pop_idx(s, 11)];
            sc.tot_pop[c] += state.state_pop_total[s];
        }

        let mut top_thresh = 0.0f32;
        if nc >= 5 {
            let top_k = (nc / 8).clamp(4, 12).min(nc) - 1;
            sc.gdp_scratch[..nc].copy_from_slice(&state.country_gdp[..nc]);
            let (_, nth, _) = sc.gdp_scratch[..nc].select_nth_unstable_by(top_k, |a, b| {
                b.partial_cmp(a).unwrap_or(std::cmp::Ordering::Equal)
            });
            top_thresh = *nth;
        }

        let now = state.total_weeks;
        let grain_base = GOODS[GOOD_GRAIN].base_price;

        for c in 0..nc {
            let cu = c as u16;
            let debt_gdp = state.country_debt[c] / state.country_gdp[c].max(1.0);
            let gov_law = state.country_laws[SimState::law_idx(c, 0)];
            let lab_law = state.country_laws[SimState::law_idx(c, 6)];
            let grain_p = state.mkt_price[SimState::mkt_idx(c, GOOD_GRAIN)];
            let ind_share = sc.ind_pop[c] / sc.tot_pop[c].max(1.0);

            let triggers: [(bool, f32); JOURNAL_TEMPLATE_COUNT] = [
                (
                    sc.ports[c] >= 2.0 && (sc.trade_vol[c] >= 10.0 || sc.banks[c] >= 1.0 || sc.coastal_states[c] >= 2),
                    4.5 + (sc.trade_vol[c] * 0.08).min(8.0),
                ),
                (
                    sc.ind_blds[c] >= 3.0 || state.country_tech_level[c] >= 1,
                    4.0 + (sc.ind_blds[c] * 0.7).min(9.0),
                ),
                (
                    sc.rail_states[c] >= 1,
                    6.0 + (sc.rail_states[c] as f32 * 2.5).min(12.0),
                ),
                (
                    debt_gdp > 0.65 && state.country_interest_rate[c] > 0.08,
                    if debt_gdp < 0.45 { 14.0 } else { 3.0 },
                ),
                (
                    state.country_literacy[c] > 0.45 && (gov_law == 0 || gov_law == 1 || gov_law == 3),
                    5.0 + state.country_literacy[c] * 6.0,
                ),
                (
                    state.country_tech_level[c] >= 2 && ind_share > 0.18 && lab_law <= 1,
                    4.5 + ind_share * 12.0,
                ),
                (
                    grain_p > grain_base * 1.35,
                    if grain_p <= grain_base * 1.15 { 20.0 } else { 4.0 },
                ),
                (
                    state.country_gdp[c] >= top_thresh
                        && (state.country_prestige[c] >= 18.0 || (now == 0 && state.country_prestige[c] >= 10.0)),
                    5.0 + (state.country_prestige[c] * 0.05).min(7.0),
                ),
                (
                    sc.markets[c] >= 2.0 || (sc.trade_vol[c] >= 6.0 && sc.state_cnt[c] >= 2),
                    4.0 + (sc.markets[c] * 0.9 + sc.trade_vol[c] * 0.06).min(7.0),
                ),
                (
                    sc.farms[c] >= 4.0 || sc.tot_pop[c] >= 1_500_000.0,
                    4.0 + (sc.farms[c] * 0.35).min(6.0),
                ),
                (
                    sc.barracks[c] >= 2.0 || sc.state_cnt[c] >= 4 || state.country_military_power[c] >= 35.0,
                    4.0 + (sc.barracks[c] * 0.6).min(6.0),
                ),
            ];

            let j_base = c * JOURNAL_TEMPLATE_COUNT;
            for tid in 0..JOURNAL_TEMPLATE_COUNT {
                let (triggered, delta) = triggers[tid];
                let pos_i = sc.journal_pos[j_base + tid];
                if pos_i >= 0 {
                    let pos = pos_i as usize;
                    if state.journal_entries[pos].completed {
                        continue;
                    }
                    if state.journal_entries[pos].active {
                        let next_p = (state.journal_entries[pos].progress + delta).clamp(0.0, 100.0);
                        state.journal_entries[pos].progress = next_p;
                        if next_p >= 100.0 {
                            state.journal_entries[pos].completed = true;
                            state.journal_entries[pos].active = false;
                            apply_journal_completion_reward(state, c, tid as u8);
                        }
                    }
                } else if triggered {
                    let new_pos = state.journal_entries.len();
                    state.journal_entries.push(JournalEntry {
                        template_id: tid as u8,
                        country_id: cu,
                        progress: delta.min(18.0),
                        active: true,
                        completed: false,
                        triggered_week: now,
                    });
                    sc.journal_pos[j_base + tid] = new_pos as i32;
                }
            }
        }
    });
}

fn apply_journal_completion_reward(state: &mut SimState, c: usize, template_id: u8) {
    match template_id {
        0 => {
            state.country_investment_pool[c] += 7_000.0;
            state.country_prestige[c] += 15.0;
        }
        1 => {
            state.country_investment_pool[c] += 6_000.0;
            state.country_tech_pts[c] += 120.0;
            state.country_prestige[c] += 15.0;
        }
        2 => {
            state.country_investment_pool[c] += 5_000.0;
            state.country_prestige[c] += 12.0;
            state.logistics_dirty = true;
        }
        3 => {
            state.country_debt[c] *= 0.88;
            state.country_prestige[c] += 8.0;
        }
        4 => {
            state.country_legitimacy[c] = (state.country_legitimacy[c] + 0.12).min(0.99);
            state.country_prestige[c] += 10.0;
        }
        5 => {
            for s in 0..state.n_states {
                if state.state_owner[s] == c as i32 {
                    state.state_unrest[s] = (state.state_unrest[s] - 0.08).max(0.01);
                }
            }
        }
        6 => {
            state.mkt_stockpile[SimState::mkt_idx(c, GOOD_GRAIN)] += 35.0;
        }
        7 => {
            state.country_prestige[c] += 25.0;
            for other in 0..state.n_countries {
                if other != c {
                    modify_relation(state, c, other, 4.0);
                }
            }
        }
        8 => {
            state.country_investment_pool[c] += 4_500.0;
            state.country_prestige[c] += 10.0;
        }
        9 => {
            state.country_investment_pool[c] += 3_500.0;
            state.country_prestige[c] += 8.0;
            for s in 0..state.n_states {
                if state.state_owner[s] == c as i32 {
                    state.state_unrest[s] = (state.state_unrest[s] - 0.04).max(0.01);
                }
            }
        }
        _ => {
            state.country_prestige[c] += 10.0;
            for s in 0..state.n_states {
                if state.state_owner[s] == c as i32 {
                    state.state_control[s] = (state.state_control[s] + 0.04).min(1.0);
                }
            }
        }
    }
    push_chronicle(state, CHRON_JOURNAL_DONE, c as i16, -1, template_id as i32);
}

/// Executes a player/AI decision on an active Journal Entry (`CommandOpcode = 28`).
pub fn trigger_journal_decision(
    state: &mut SimState,
    country_id: usize,
    template_id: u8,
    choice_idx: u8,
) -> bool {
    if country_id >= state.n_countries || (template_id as usize) >= JOURNAL_TEMPLATE_COUNT {
        return false;
    }
    let Some(pos) = state.journal_entries.iter().position(|j| {
        j.country_id == country_id as u16 && j.template_id == template_id && j.active && !j.completed
    }) else {
        return false;
    };

    match template_id {
        0 => {
            state.country_treasury[country_id] -= 3_000.0;
            state.country_investment_pool[country_id] += 4_400.0;
            state.journal_entries[pos].progress =
                (state.journal_entries[pos].progress + 35.0).min(100.0);
        }
        1 => {
            state.country_treasury[country_id] -= 3_200.0;
            state.country_tech_pts[country_id] += 90.0;
            state.journal_entries[pos].progress =
                (state.journal_entries[pos].progress + 35.0).min(100.0);
        }
        2 => {
            state.country_treasury[country_id] -= 3_600.0;
            state.country_investment_pool[country_id] += 5_200.0;
            state.journal_entries[pos].progress =
                (state.journal_entries[pos].progress + 40.0).min(100.0);
        }
        3 => {
            if choice_idx == 0 {
                // Austerity
                state.country_treasury[country_id] += 5_000.0;
                state.country_legitimacy[country_id] =
                    (state.country_legitimacy[country_id] - 0.08).max(0.05);
            } else if choice_idx == 1 {
                // Central Bank Charter
                state.country_treasury[country_id] -= 2_400.0;
                state.country_debt[country_id] *= 0.85;
            } else {
                // Debt Restructuring
                state.country_debt[country_id] *= 0.65;
                state.country_prestige[country_id] =
                    (state.country_prestige[country_id] - 15.0).max(0.0);
            }
            state.journal_entries[pos].progress =
                (state.journal_entries[pos].progress + 45.0).min(100.0);
        }
        4 => {
            if choice_idx == 0 {
                start_law_enactment(state, country_id, 0, 2);
            } else {
                state.country_legitimacy[country_id] =
                    (state.country_legitimacy[country_id] + 0.06).clamp(0.12, 0.98);
            }
            state.journal_entries[pos].progress =
                (state.journal_entries[pos].progress + 35.0).min(100.0);
        }
        5 => {
            if choice_idx == 0 {
                start_law_enactment(state, country_id, 6, 3);
            } else {
                state.country_legitimacy[country_id] =
                    (state.country_legitimacy[country_id] + 0.04).clamp(0.12, 0.98);
            }
            state.journal_entries[pos].progress =
                (state.journal_entries[pos].progress + 35.0).min(100.0);
        }
        6 => {
            if choice_idx == 0 {
                state.country_treasury[country_id] -= 4_000.0;
                state.mkt_stockpile[SimState::mkt_idx(country_id, GOOD_GRAIN)] += 45.0;
            } else {
                state.country_investment_pool[country_id] += 2_400.0;
            }
            state.journal_entries[pos].progress =
                (state.journal_entries[pos].progress + 45.0).min(100.0);
        }
        7 => {
            state.country_treasury[country_id] -= 2_800.0;
            state.country_prestige[country_id] += 15.0;
            state.journal_entries[pos].progress =
                (state.journal_entries[pos].progress + 40.0).min(100.0);
        }
        8 => {
            state.country_treasury[country_id] -= 2_200.0;
            state.country_investment_pool[country_id] += 3_400.0;
            state.journal_entries[pos].progress =
                (state.journal_entries[pos].progress + 35.0).min(100.0);
        }
        9 => {
            state.country_treasury[country_id] -= 2_400.0;
            state.mkt_stockpile[SimState::mkt_idx(country_id, GOOD_GRAIN)] += 25.0;
            for s in 0..state.n_states {
                if state.state_owner[s] == country_id as i32 {
                    state.state_unrest[s] = (state.state_unrest[s] - 0.03).max(0.01);
                }
            }
            state.journal_entries[pos].progress =
                (state.journal_entries[pos].progress + 35.0).min(100.0);
        }
        _ => {
            state.country_treasury[country_id] -= 2_200.0;
            state.country_prestige[country_id] += 8.0;
            for s in 0..state.n_states {
                if state.state_owner[s] == country_id as i32 {
                    state.state_control[s] = (state.state_control[s] + 0.04).min(1.0);
                }
            }
            state.journal_entries[pos].progress =
                (state.journal_entries[pos].progress + 35.0).min(100.0);
        }
    }

    if state.journal_entries[pos].progress >= 100.0 {
        state.journal_entries[pos].completed = true;
        state.journal_entries[pos].active = false;
        apply_journal_completion_reward(state, country_id, template_id);
    }
    true
}

/// Helper to enqueue a Stage II variant or Stage III climax into the player's fixed 3-slot queue.
/// Avoids duplicating an already-brewing crisis family (upgrades tension if already present).
pub fn enqueue_crisis_chain(
    state: &mut SimState,
    kind: u8,
    family: u8,
    stage: u8,
    ig_id: u8,
    delay_wks: u32,
    reason: u8,
) -> bool {
    let now = state.total_weeks;
    let init_tension: u8 = if stage >= 3 { 62 } else if reason == 1 || reason == 2 || reason == 5 { 54 } else { 38 };
    // Avoid duplicate family: if already brewing in lower stage, promote or heat tension.
    for slot in &mut state.pending_chains {
        if slot.kind != 0 && slot.family == family {
            if stage > slot.stage {
                slot.kind = kind;
                slot.stage = stage;
                slot.reason = reason;
                slot.tension = slot.tension.saturating_add(16).min(100);
                slot.start_week = now;
                slot.due_week = now.saturating_add(delay_wks);
                return true;
            }
            slot.tension = slot.tension.saturating_add(12).min(100);
            return false;
        }
    }
    if let Some(empty) = state.pending_chains.iter_mut().find(|s| s.kind == 0) {
        *empty = crate::state::PendingCrisisChain {
            kind,
            family,
            stage,
            ig_id: ig_id.min((IG_COUNT - 1) as u8),
            reason,
            tension: init_tension,
            start_week: now,
            due_week: now.saturating_add(delay_wks),
        };
        return true;
    }
    false
}

/// Updates tension on brewing crisis chains each month from real realm conditions.
fn tick_crisis_chain_tension(state: &mut SimState, player_c: usize) {
    if player_c >= state.n_countries {
        return;
    }
    let debt_gdp = state.country_debt[player_c] / state.country_gdp[player_c].max(1.0);
    let infl = state.country_inflation[player_c];
    let leg = state.country_legitimacy[player_c];
    let grain_p = state.mkt_price[SimState::mkt_idx(player_c, GOOD_GRAIN)];
    let grain_base = GOODS[GOOD_GRAIN].base_price;
    let at_war = state.wars.iter().any(|w| {
        w.active && (w.attacker_id == player_c as u16 || w.defender_id == player_c as u16)
    });
    let mut unrest_sum = 0.0f32;
    let mut unrest_cnt = 0u32;
    for s in 0..state.n_states {
        if state.state_owner[s] == player_c as i32 {
            unrest_sum += state.state_unrest[s];
            unrest_cnt += 1;
        }
    }
    let avg_unrest = if unrest_cnt == 0 { 0.0 } else { unrest_sum / unrest_cnt as f32 };
    let tax_strain = state.country_tax_rate[player_c] > 0.34;

    for slot in &mut state.pending_chains {
        if slot.kind == 0 {
            continue;
        }
        let delta: i16 = match slot.family {
            0 => if debt_gdp >= 0.45 || infl >= 0.04 { 7 } else if debt_gdp < 0.25 && infl < 0.02 { -5 } else { 1 },
            1 => if avg_unrest >= 0.12 || tax_strain { 8 } else if avg_unrest < 0.06 { -5 } else { 1 },
            2 => if leg < 0.50 || avg_unrest >= 0.12 { 7 } else if leg > 0.68 { -5 } else { 1 },
            3 => if debt_gdp >= 0.40 || infl >= 0.03 { 6 } else if debt_gdp < 0.22 { -4 } else { 0 },
            4 => if at_war || avg_unrest >= 0.15 { 8 } else { -4 },
            _ => if grain_p > grain_base * 1.25 || avg_unrest >= 0.10 { 8 } else if grain_p <= grain_base * 1.05 && avg_unrest < 0.06 { -5 } else { 1 },
        };
        let next_t = (slot.tension as i16 + delta).clamp(8, 100) as u8;
        slot.tension = next_t;
        // Critical tension accelerates the crisis countdown by 1 extra week per month!
        if next_t >= 75 && slot.due_week > state.total_weeks + 1 {
            slot.due_week -= 1;
        }
    }
}

/// Advances active 3-stage law enactments and spawns emergent dilemma events.
pub fn tick_enactments_month(state: &mut SimState) {
    let now = state.total_weeks;
    for cd in &mut state.law_change_cooldown {
        *cd = cd.saturating_sub(4);
    }
    for cw in &mut state.country_comeback_weeks {
        *cw = cw.saturating_sub(4);
    }
    // Auto-resolve any expired referendums/vetoes cleanly
    for c in 0..state.n_countries {
        if c < state.country_votes.len() {
            let v = state.country_votes[c];
            if v.active && now >= v.due_week {
                resolve_law_vote(state, c, v.id, 0);
            }
        }
    }
    for ev in &mut state.pending_events {
        if !ev.resolved && now >= ev.expires_week {
            ev.resolved = true;
        }
    }
    state.pending_events.retain(|ev| !ev.resolved);

    let player_c = state.player_country_id as usize;
    tick_crisis_chain_tension(state, player_c);

    // Fire due Stage II / III crisis chains for the player even while a law enactment is active,
    // whenever no event is already awaiting a response.
    if player_c < state.n_countries
        && !state.pending_events.iter().any(|e| e.country_id == player_c as u16)
    {
        if let Some(ci) = state
            .pending_chains
            .iter()
            .enumerate()
            .filter(|(_, s)| s.kind >= crate::events::EVENT_CHAIN_FIRST_KIND && now >= s.due_week)
            .max_by_key(|(_, s)| (s.stage, s.tension))
            .map(|(i, _)| i)
        {
            let slot = state.pending_chains[ci];
            state.pending_chains[ci] = crate::state::PendingCrisisChain::default();
            let eid = state.alloc_id();
            state.pending_events.push(PendingEvent {
                id: eid,
                country_id: player_c as u16,
                kind: slot.kind,
                law_category: slot.family,
                target_law: slot.stage,
                ig_id: slot.ig_id.min((IG_COUNT - 1) as u8),
                expires_week: now + 28,
                resolved: false,
            });
            state.last_player_event_week = now;
        }
    }

    for c in 0..state.n_countries {
        // Decouple random catalog events from `!en.active` so players enacting a law still
        // receive lively era & systemic dilemmas (with serialized quiet-streak pity boost).
        if (c as u16) == state.player_country_id
            && !state.pending_events.iter().any(|e| e.country_id == c as u16)
        {
            let quiet_months = now.saturating_sub(state.last_player_event_week) / 4;
            let event_chance = if quiet_months >= 4 {
                (0.18 + ((quiet_months - 3) as f32) * 0.20).min(0.98)
            } else {
                0.18
            };
            if state.rng.next_f32() < event_chance {
                let (year, _, _) = state.calendar_ymd();
                let mut worst_ig = 0usize;
                let mut worst_app = 1.0f32;
                for ig in 0..IG_COUNT {
                    let app = state.ig_approval[SimState::ig_idx(c, ig)];
                    if app < worst_app {
                        worst_app = app;
                        worst_ig = ig;
                    }
                }
                let use_catalog = state.rng.next_f32() < 0.82;
                let (kind, ig_pick) = if use_catalog {
                    let tpl = crate::events::pick_era_event(state, year);
                    let ig = if tpl.preferred_ig < IG_COUNT as u8 {
                        tpl.preferred_ig
                    } else {
                        state.rng.range_u32(IG_COUNT as u32) as u8
                    };
                    (tpl.kind, ig)
                } else if worst_app < -0.35 {
                    let k = if worst_ig == 2 { EVENT_LABOR_STRIKE } else { EVENT_TAX_REVOLT };
                    (k, worst_ig as u8)
                } else {
                    (EVENT_MERCHANT_PETITION, worst_ig as u8)
                };
                let eid = state.alloc_id();
                state.pending_events.push(PendingEvent {
                    id: eid,
                    country_id: c as u16,
                    kind,
                    law_category: (state.rng.range_u32(LAW_CATEGORY_COUNT as u32)) as u8,
                    target_law: 2,
                    ig_id: ig_pick,
                    expires_week: now + 24,
                    resolved: false,
                });
                state.last_player_event_week = now;
            }
        }

        let mut en = state.country_enactments[c];
        if !en.active {
            continue;
        }

        let cat = (en.category as usize).min(LAW_CATEGORY_COUNT - 1);
        let (_, _, base_chance) = enactment_odds(state, c, cat, en.target_law);
        let chance = (base_chance + en.ig_bonus).clamp(0.10, 0.94);
        en.chance = chance;

        let roll = state.rng.next_f32();
        if roll < chance * 0.58 {
            // Reading Passed! Advance cleanly to next Reading test (0->1->2->Enacted)
            en.progress += 0.34;
        } else if roll < chance + 0.14 {
            // Partial Progress / Amendment
            en.progress += 0.12;
            if (c as u16) == state.player_country_id
                && !state.pending_events.iter().any(|e| e.country_id == c as u16)
                && state.rng.next_f32() < 0.32
            {
                let ig = (state.rng.range_u32(IG_COUNT as u32)) as u8;
                let eid = state.alloc_id();
                state.pending_events.push(PendingEvent {
                    id: eid,
                    country_id: c as u16,
                    kind: EVENT_LAW_DEBATE,
                    law_category: en.category,
                    target_law: en.target_law,
                    ig_id: ig,
                    expires_week: now + 20,
                    resolved: false,
                });
                state.last_player_event_week = now;
            }
        } else if roll > 0.86 {
            // Setback / Committee Stall
            en.stall_count = en.stall_count.saturating_add(1);
            en.progress = (en.progress - 0.06).max(0.0);
        }
        en.reading = if en.progress >= 0.67 {
            2
        } else if en.progress >= 0.34 {
            1
        } else {
            0
        };

        if en.progress >= 1.0 {
            let old_law = state.country_laws[SimState::law_idx(c, cat)];
            state.country_laws[SimState::law_idx(c, cat)] = en.target_law;
            apply_law_change_reaction(state, c, cat, old_law, en.target_law);
            let cd_idx = SimState::law_idx(c, cat);
            if cd_idx < state.law_change_cooldown.len() {
                state.law_change_cooldown[cd_idx] = 16;
            }
            en = LawEnactment::default();
            if matches!(cat, 0 | 3 | 5 | 7 | 9) {
                state.logistics_dirty = true;
            }
            push_chronicle(state, CHRON_LAW_ENACTED, c as i16, -1, cat as i32);
            let nid = state.alloc_id();
            state.notifications.push(crate::state::Notification {
                id: nid,
                week: now,
                severity: 0,
                code: 100 + cat as u16,
                country_id: c as i16,
                state_id: -1,
            });
        } else if en.stall_count >= 5 {
            en = LawEnactment::default();
            let nid = state.alloc_id();
            state.notifications.push(crate::state::Notification {
                id: nid,
                week: now,
                severity: 1,
                code: 120 + cat as u16,
                country_id: c as i16,
                state_id: -1,
            });
        }
        state.country_enactments[c] = en;
    }

    if state.notifications.len() > 40 {
        let drop = state.notifications.len() - 40;
        state.notifications.drain(0..drop);
    }
}

/// Attempts to start a new law enactment (or repeal) for `country_id`.
/// For the player, strongly opposed laws trigger an interactive Parliamentary Veto Vote
/// (`kind = 1`) or Constitutional Referendum (`kind = 2`) instead of silently failing.
pub fn start_law_enactment(
    state: &mut SimState,
    country_id: usize,
    category: u8,
    target_law: u8,
) -> bool {
    let cat = category as usize;
    if country_id >= state.n_countries || cat >= LAW_CATEGORY_COUNT {
        return false;
    }
    if (target_law as usize) >= LAW_OPTION_COUNTS[cat] {
        return false;
    }
    // Era-lock check: prevent enacting anachronistic late-era laws before reaching required tech era.
    let req_era = crate::catalog::law_required_tech_era(cat, target_law);
    if req_era > 0 && state.country_tech_level[country_id] < req_era {
        return false;
    }
    let cur_law = state.country_laws[SimState::law_idx(country_id, cat)];
    if cur_law == target_law {
        return false;
    }
    let cd_idx = SimState::law_idx(country_id, cat);
    if cd_idx < state.law_change_cooldown.len() && state.law_change_cooldown[cd_idx] > 0 {
        return false;
    }
    if country_id < state.country_votes.len() && state.country_votes[country_id].active {
        return false;
    }

    let (for_clout, against_clout, abstain_clout, public_support, is_repeal, ig_votes, risk_tier) =
        compute_law_vote_tally(state, country_id, cat, target_law);

    if country_id == state.player_country_id as usize && risk_tier >= 2 {
        let vid = state.alloc_id();
        let now = state.total_weeks;
        let kind = if risk_tier == 3 { 2 } else { 1 };
        if state.country_votes.len() < state.n_countries {
            state.country_votes.resize(state.n_countries, PendingLawVote::default());
        }
        state.country_votes[country_id] = PendingLawVote {
            active: true,
            id: vid,
            kind,
            country_id: country_id as u16,
            category,
            prev_law: cur_law,
            target_law,
            is_repeal,
            for_clout,
            against_clout,
            abstain_clout,
            public_support,
            started_week: now,
            due_week: now + 16,
            ig_votes,
        };
        return true;
    }
    // AI realms respect veto risk unless legitimacy is very high
    if country_id != state.player_country_id as usize && risk_tier >= 2 && state.country_legitimacy[country_id] < 0.72 {
        return false;
    }

    let (_, _, chance) = enactment_odds(state, country_id, cat, target_law);
    state.country_enactments[country_id] = LawEnactment {
        active: true,
        category,
        target_law,
        progress: 0.0,
        chance: chance.clamp(0.10, 0.94),
        stall_count: 0,
        reading: 0,
        swayed_for_mask: 0,
        pressured_mask: 0,
        ig_bonus: 0.0,
    };
    true
}

/// Recomputes `for_clout`, `against_clout`, and `abstain_clout` on an active `PendingLawVote`
/// from its live `ig_votes` array after the player negotiates with any Interest Group.
fn recompute_pending_vote_totals(state: &mut SimState, country_id: usize) {
    if country_id >= state.country_votes.len() || !state.country_votes[country_id].active {
        return;
    }
    let mut for_w = 0.0f32;
    let mut against_w = 0.0f32;
    let mut abstain_w = 0.0f32;
    let v = &mut state.country_votes[country_id];
    for ig in 0..IG_COUNT {
        let idx = SimState::ig_idx(country_id, ig);
        if state.ig_marginalized[idx] != 0 {
            continue;
        }
        let w = state.ig_clout[idx].max(0.0) * if state.ig_in_gov[idx] != 0 { 1.35 } else { 0.85 };
        if v.ig_votes[ig] > 0 {
            for_w += w;
        } else if v.ig_votes[ig] < 0 {
            against_w += w;
        } else {
            abstain_w += w;
        }
    }
    v.for_clout = for_w;
    v.against_clout = against_w;
    v.abstain_clout = abstain_w;
}

/// Lets the player actively negotiate with **any** Interest Group (opposing, neutral, or supporting)
/// during either an active 3-Reading law debate OR a Parliamentary Veto / Constitutional Referendum.
/// - `action = 0`: **Grant Subsidy / Concede** (costs `£` scaled to GDP, sways stance + approval)
/// - `action = 1`: **Political Patronage / Promise** (`-4%` Legitimacy, no cash, sways stance + approval)
/// - `action = 2`: **Rally Base / Public Pressure** (mild unrest / pressure, big progress or public swing)
pub fn negotiate_law_ig(
    state: &mut SimState,
    country_id: usize,
    ig_id: usize,
    action: u8,
) -> bool {
    if country_id >= state.n_countries || ig_id >= IG_COUNT {
        return false;
    }
    let gdp = state.country_gdp[country_id].max(1_000.0);
    let sub_cost = (gdp * 1.4).clamp(2_000.0, 32_000.0);
    let ig_idx = SimState::ig_idx(country_id, ig_id);
    let bit = 1u8 << ig_id;

    // 1) Active Parliamentary Veto Vote or Constitutional Referendum
    if country_id < state.country_votes.len() && state.country_votes[country_id].active {
        let cur_vote = state.country_votes[country_id].ig_votes[ig_id];
        match action {
            0 => {
                // Subsidy / Concession: spend treasury to move AGAINST->ABSTAIN->FOR, or boost public if already FOR
                if state.country_treasury[country_id] < sub_cost * 0.5 {
                    return false;
                }
                state.country_treasury[country_id] -= sub_cost;
                state.ig_approval[ig_idx] = (state.ig_approval[ig_idx] + 0.10).min(1.0);
                if cur_vote < 1 {
                    state.country_votes[country_id].ig_votes[ig_id] = cur_vote + 1;
                    state.country_votes[country_id].public_support =
                        (state.country_votes[country_id].public_support + 0.05).min(0.95);
                } else {
                    state.country_votes[country_id].public_support =
                        (state.country_votes[country_id].public_support + 0.08).min(0.95);
                }
            }
            1 => {
                // Political Patronage / Promise: trade -4% legitimacy to shift vote
                state.country_legitimacy[country_id] =
                    (state.country_legitimacy[country_id] - 0.04).max(0.05);
                state.ig_approval[ig_idx] = (state.ig_approval[ig_idx] + 0.07).min(1.0);
                if cur_vote < 1 {
                    state.country_votes[country_id].ig_votes[ig_id] = cur_vote + 1;
                    state.country_votes[country_id].public_support =
                        (state.country_votes[country_id].public_support + 0.04).min(0.95);
                } else {
                    state.country_votes[country_id].public_support =
                        (state.country_votes[country_id].public_support + 0.06).min(0.95);
                }
            }
            _ => {
                // Rally Base / Pressure: mobilize voters or intimidate moderate opponents
                for s in 0..state.n_states {
                    if state.state_owner[s] == country_id as i32 {
                        state.state_unrest[s] = (state.state_unrest[s] + 0.015).min(0.96);
                    }
                }
                if cur_vote < 0 {
                    state.ig_approval[ig_idx] = (state.ig_approval[ig_idx] - 0.06).max(-1.0);
                    if state.ig_clout[ig_idx] < 0.25 {
                        state.country_votes[country_id].ig_votes[ig_id] = 0;
                    }
                    state.country_votes[country_id].public_support =
                        (state.country_votes[country_id].public_support + 0.05).min(0.95);
                } else {
                    state.country_votes[country_id].public_support =
                        (state.country_votes[country_id].public_support + 0.09).min(0.95);
                }
            }
        }
        recompute_pending_vote_totals(state, country_id);
        return true;
    }

    // 2) Active 3-Reading Law Enactment Debate
    if !state.country_enactments[country_id].active {
        return false;
    }
    let mut en = state.country_enactments[country_id];
    match action {
        0 => {
            if (en.swayed_for_mask & bit) != 0 || state.country_treasury[country_id] < sub_cost * 0.5 {
                return false;
            }
            state.country_treasury[country_id] -= sub_cost;
            en.swayed_for_mask |= bit;
            en.ig_bonus = (en.ig_bonus + 0.12).min(0.45);
            en.progress = (en.progress + 0.10).min(0.98);
            state.ig_approval[ig_idx] = (state.ig_approval[ig_idx] + 0.10).min(1.0);
        }
        1 => {
            if (en.swayed_for_mask & bit) != 0 {
                return false;
            }
            state.country_legitimacy[country_id] =
                (state.country_legitimacy[country_id] - 0.04).max(0.05);
            en.swayed_for_mask |= bit;
            en.ig_bonus = (en.ig_bonus + 0.09).min(0.45);
            en.progress = (en.progress + 0.08).min(0.98);
            state.ig_approval[ig_idx] = (state.ig_approval[ig_idx] + 0.08).min(1.0);
        }
        _ => {
            if (en.pressured_mask & bit) != 0 {
                return false;
            }
            for s in 0..state.n_states {
                if state.state_owner[s] == country_id as i32 {
                    state.state_unrest[s] = (state.state_unrest[s] + 0.015).min(0.96);
                }
            }
            en.pressured_mask |= bit;
            en.ig_bonus = (en.ig_bonus + 0.11).min(0.45);
            en.progress = (en.progress + 0.14).min(0.98);
            state.ig_approval[ig_idx] = (state.ig_approval[ig_idx] - 0.05).max(-1.0);
        }
    }
    en.reading = if en.progress >= 0.67 {
        2
    } else if en.progress >= 0.34 {
        1
    } else {
        0
    };
    let (_, _, base_chance) = enactment_odds(state, country_id, en.category as usize, en.target_law);
    en.chance = (base_chance + en.ig_bonus).clamp(0.10, 0.94);
    state.country_enactments[country_id] = en;
    true
}

/// Resolves an active Parliamentary Veto Vote (`kind = 1`) or Constitutional Referendum (`kind = 2`).
/// - Veto Vote choices: `0=Accept Veto`, `1=Concede & Push Through`, `2=Call Referendum`, `3=Override by Decree`.
/// - Referendum choices: `0=Honor Ballot`, `1=Fund Public Campaign & Ballot`, `2=Override Referendum`.
pub fn resolve_law_vote(
    state: &mut SimState,
    country_id: usize,
    vote_id: u32,
    choice: u8,
) -> bool {
    if country_id >= state.n_countries || country_id >= state.country_votes.len() {
        return false;
    }
    let v = state.country_votes[country_id];
    if !v.active || v.id != vote_id {
        return false;
    }
    let cat = (v.category as usize).min(LAW_CATEGORY_COUNT - 1);
    let cd_idx = SimState::law_idx(country_id, cat);
    let gdp = state.country_gdp[country_id].max(1_000.0);

    if v.kind == 1 {
        // Parliamentary Veto Vote
        match choice {
            0 => {
                // Accept veto: drop bill, calm opponents, modest legitimacy & cooldown
                if cd_idx < state.law_change_cooldown.len() {
                    state.law_change_cooldown[cd_idx] = 24;
                }
                state.country_legitimacy[country_id] =
                    (state.country_legitimacy[country_id] + 0.04).min(1.0);
                for ig in 0..IG_COUNT {
                    if v.ig_votes[ig] < 0 {
                        let i = SimState::ig_idx(country_id, ig);
                        state.ig_approval[i] = (state.ig_approval[i] + 0.08).min(1.0);
                    }
                }
                state.country_votes[country_id] = PendingLawVote::default();
            }
            1 => {
                // Concede & Compromise: spend treasury, mild legitimacy cost, advance bill at +45% progress
                let cost = (gdp * 2.5).clamp(4_000.0, 60_000.0);
                state.country_treasury[country_id] -= cost;
                state.country_legitimacy[country_id] =
                    (state.country_legitimacy[country_id] - 0.06).max(0.05);
                let (_, _, base_chance) = enactment_odds(state, country_id, cat, v.target_law);
                state.country_enactments[country_id] = LawEnactment {
                    active: true,
                    category: v.category,
                    target_law: v.target_law,
                    progress: 0.45,
                    chance: (base_chance + 0.15).clamp(0.18, 0.94),
                    stall_count: 0,
                    reading: 1,
                    swayed_for_mask: 0,
                    pressured_mask: 0,
                    ig_bonus: 0.15,
                };
                state.country_votes[country_id] = PendingLawVote::default();
            }
            2 => {
                // Escalate to Popular Referendum
                let voting_law = state.country_laws[SimState::law_idx(country_id, 1)];
                if voting_law == 0 {
                    return false;
                }
                state.country_votes[country_id].kind = 2;
                state.country_votes[country_id].due_week = state.total_weeks + 12;
                return true;
            }
            _ => {
                // Override Veto by Decree: enact immediately at severe legitimacy, IG approval & unrest cost
                state.country_laws[SimState::law_idx(country_id, cat)] = v.target_law;
                apply_law_change_reaction(state, country_id, cat, v.prev_law, v.target_law);
                state.country_legitimacy[country_id] =
                    (state.country_legitimacy[country_id] - 0.18).max(0.05);
                for ig in 0..IG_COUNT {
                    if v.ig_votes[ig] < 0 {
                        let i = SimState::ig_idx(country_id, ig);
                        state.ig_approval[i] = (state.ig_approval[i] - 0.28).max(-1.0);
                    }
                }
                for s in 0..state.n_states {
                    if state.state_owner[s] == country_id as i32 {
                        state.state_unrest[s] = (state.state_unrest[s] + 0.09).min(0.98);
                    }
                }
                if cd_idx < state.law_change_cooldown.len() {
                    state.law_change_cooldown[cd_idx] = 28;
                }
                state.country_votes[country_id] = PendingLawVote::default();
                state.logistics_dirty = true;
                push_chronicle(state, CHRON_LAW_ENACTED, country_id as i16, -1, cat as i32);
            }
        }
    } else {
        // Constitutional Referendum (kind == 2)
        match choice {
            0 | 1 => {
                let mut support = v.public_support;
                if choice == 1 {
                    let cost = (gdp * 3.0).clamp(5_000.0, 80_000.0);
                    state.country_treasury[country_id] -= cost;
                    support = (support + 0.14).min(0.95);
                }
                if support >= 0.50 {
                    state.country_laws[SimState::law_idx(country_id, cat)] = v.target_law;
                    apply_law_change_reaction(state, country_id, cat, v.prev_law, v.target_law);
                    state.country_legitimacy[country_id] =
                        (state.country_legitimacy[country_id] + 0.08).min(1.0);
                    state.logistics_dirty = true;
                    push_chronicle(state, CHRON_LAW_ENACTED, country_id as i16, -1, cat as i32);
                } else {
                    state.country_legitimacy[country_id] =
                        (state.country_legitimacy[country_id] + 0.04).min(1.0);
                    if cd_idx < state.law_change_cooldown.len() {
                        state.law_change_cooldown[cd_idx] = 32;
                    }
                }
                state.country_votes[country_id] = PendingLawVote::default();
            }
            _ => {
                // Override Referendum: defy the voters!
                state.country_laws[SimState::law_idx(country_id, cat)] = v.target_law;
                apply_law_change_reaction(state, country_id, cat, v.prev_law, v.target_law);
                state.country_legitimacy[country_id] =
                    (state.country_legitimacy[country_id] - 0.26).max(0.05);
                for ig in 0..IG_COUNT {
                    if v.ig_votes[ig] < 0 {
                        let i = SimState::ig_idx(country_id, ig);
                        state.ig_approval[i] = (state.ig_approval[i] - 0.30).max(-1.0);
                    }
                }
                for s in 0..state.n_states {
                    if state.state_owner[s] == country_id as i32 {
                        state.state_unrest[s] = (state.state_unrest[s] + 0.15).min(0.98);
                    }
                }
                if cd_idx < state.law_change_cooldown.len() {
                    state.law_change_cooldown[cd_idx] = 36;
                }
                state.country_votes[country_id] = PendingLawVote::default();
                state.logistics_dirty = true;
                push_chronicle(state, CHRON_LAW_ENACTED, country_id as i16, -1, cat as i32);
            }
        }
    }
    true
}

/// Cancels any active law enactment for `country_id`.
pub fn cancel_law_enactment(state: &mut SimState, country_id: usize) -> bool {
    if country_id >= state.n_countries {
        return false;
    }
    if state.country_enactments[country_id].active {
        state.country_enactments[country_id] = LawEnactment::default();
        true
    } else {
        false
    }
}

/// Resolves a pending dilemma event choice.
pub fn resolve_event(
    state: &mut SimState,
    country_id: usize,
    event_id: u32,
    choice_index: u8,
) -> bool {
    if country_id >= state.n_countries {
        return false;
    }
    let Some(pos) = state
        .pending_events
        .iter()
        .position(|e| e.id == event_id && e.country_id == country_id as u16 && !e.resolved)
    else {
        return false;
    };
    let ev = state.pending_events[pos];
    state.pending_events[pos].resolved = true;

    let ig_idx = SimState::ig_idx(country_id, (ev.ig_id as usize).min(IG_COUNT - 1));
    if let Some(tpl) = crate::events::find_template(ev.kind) {
        crate::events::apply_catalog_event_choice(state, country_id, tpl, ev.ig_id, choice_index);
        if ev.kind < crate::events::EVENT_CHAIN_FIRST_KIND {
            if let Some((next_kind, family, delay_wks, reason)) =
                crate::events::select_stage2_variant(state, country_id, ev.kind, choice_index)
            {
                enqueue_crisis_chain(state, next_kind, family, 2, ev.ig_id, delay_wks, reason);
            }
        } else if ev.kind < crate::events::EVENT_CLIMAX_FIRST_KIND {
            if let Some((climax_kind, family, delay_wks, reason)) =
                crate::events::select_stage3_climax(ev.kind, choice_index)
            {
                enqueue_crisis_chain(state, climax_kind, family, 3, ev.ig_id, delay_wks, reason);
            } else {
                // Stage II crisis defused without escalating to Stage III -> grant Comeback Momentum (~6 mo).
                if country_id < state.country_comeback_weeks.len() {
                    state.country_comeback_weeks[country_id] =
                        state.country_comeback_weeks[country_id].max(26);
                }
                state.country_legitimacy[country_id] =
                    (state.country_legitimacy[country_id] + 0.05).clamp(0.12, 0.98);
            }
        } else if ev.kind < crate::events::EVENT_GLOBAL_FIRST_KIND {
            // Stage III climax weathered -> grant major Comeback Momentum (~9 mo).
            if country_id < state.country_comeback_weeks.len() {
                state.country_comeback_weeks[country_id] =
                    state.country_comeback_weeks[country_id].max(40);
            }
            state.country_legitimacy[country_id] =
                (state.country_legitimacy[country_id] + 0.07).clamp(0.12, 0.98);
        }
        state.pending_events.retain(|e| !e.resolved);
        return true;
    }
    match ev.kind {
        EVENT_LAW_DEBATE => {
            if choice_index == 0 {
                if state.country_enactments[country_id].active {
                    state.country_enactments[country_id].progress =
                        (state.country_enactments[country_id].progress + 0.30).min(1.0);
                    state.country_enactments[country_id].chance =
                        (state.country_enactments[country_id].chance + 0.12).min(0.95);
                }
                state.ig_approval[ig_idx] = (state.ig_approval[ig_idx] - 0.18).max(-1.0);
            } else if choice_index == 1 {
                state.country_treasury[country_id] -= 3_000.0;
                if state.country_enactments[country_id].active {
                    state.country_enactments[country_id].progress =
                        (state.country_enactments[country_id].progress + 0.15).min(1.0);
                }
                state.ig_approval[ig_idx] = (state.ig_approval[ig_idx] + 0.14).min(1.0);
            } else {
                state.ig_approval[ig_idx] = (state.ig_approval[ig_idx] + 0.25).min(1.0);
                if state.country_enactments[country_id].active {
                    state.country_enactments[country_id].progress =
                        (state.country_enactments[country_id].progress - 0.12).max(0.0);
                }
            }
        }
        EVENT_TAX_REVOLT | EVENT_LABOR_STRIKE => {
            if choice_index == 0 {
                state.country_treasury[country_id] -= 4_400.0;
                state.ig_approval[ig_idx] = (state.ig_approval[ig_idx] + 0.24).min(1.0);
                for s in 0..state.n_states {
                    if state.state_owner[s] == country_id as i32 {
                        state.state_unrest[s] = (state.state_unrest[s] - 0.08).max(0.01);
                    }
                }
            } else {
                state.ig_approval[ig_idx] = (state.ig_approval[ig_idx] - 0.20).max(-1.0);
                state.country_legitimacy[country_id] =
                    (state.country_legitimacy[country_id] - 0.05).max(0.05);
                for s in 0..state.n_states {
                    if state.state_owner[s] == country_id as i32 {
                        state.state_unrest[s] = (state.state_unrest[s] + 0.05).min(0.95);
                    }
                }
            }
        }
        _ => {
            if choice_index == 0 {
                state.country_investment_pool[country_id] += 3_600.0;
                state.ig_approval[ig_idx] = (state.ig_approval[ig_idx] + 0.15).min(1.0);
            } else {
                state.country_treasury[country_id] += 3_200.0;
                state.ig_approval[ig_idx] = (state.ig_approval[ig_idx] - 0.08).max(-1.0);
            }
        }
    }
    state.pending_events.retain(|e| !e.resolved);
    true
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn politics_updates_clout_and_law_enactment() {
        let mut st = SimState::new(4, 2, 42);
        for s in 0..4 {
            let c = s / 2;
            st.state_owner[s] = c as i32;
            for p in 0..PROFESSION_COUNT {
                let idx = SimState::pop_idx(s, p);
                st.pop_count[idx] = if p == 10 { 50_000.0 } else { 3_000.0 };
                st.pop_wage[idx] = PROFESSIONS[p].base_wage;
            }
        }
        tick_politics_week(&mut st);
        let sum_clout: f32 = (0..IG_COUNT).map(|ig| st.ig_clout[SimState::ig_idx(0, ig)]).sum();
        assert!(sum_clout > 0.8 && sum_clout < 1.2, "clout sum {}", sum_clout);
        // Jumping straight from Traditionalism (0) to Interventionism (2) triggers a Veto Vote
        assert!(start_law_enactment(&mut st, 0, 2, 2));
        if st.country_votes[0].active {
            let vid = st.country_votes[0].id;
            assert!(resolve_law_vote(&mut st, 0, vid, 1)); // Compromise advances the bill
        }
        assert!(st.country_enactments[0].active);
        assert!(cancel_law_enactment(&mut st, 0));
        assert!(!st.country_enactments[0].active);
    }

    #[test]
    fn journal_entries_trigger_organically_from_state() {
        let mut st = SimState::new(2, 1, 7);
        st.state_owner = vec![0, 0];
        st.bld_level[SimState::bld_idx(0, BLD_PORT_DOCK)] = 3.0;
        st.bld_level[SimState::bld_idx(0, BLD_BANK_EXCHANGE)] = 2.0;
        st.state_trade_vol[0] = 30.0;
        tick_journal_month(&mut st);
        assert!(st.journal_entries.iter().any(|j| j.template_id == 0 && j.active));
        assert!(trigger_journal_decision(&mut st, 0, 0, 0));
    }

    #[test]
    fn multi_stage_crisis_queue_branches_and_escalates() {
        let mut st = SimState::new(2, 1, 77);
        st.state_owner = vec![0, 0];
        st.player_country_id = 0;
        st.country_gdp[0] = 1000.0;
        st.country_debt[0] = 600.0;
        // Stage I financial event (23) -> Credit Squeeze variant (126) due to debt strain
        let e1 = st.alloc_id();
        st.pending_events.push(PendingEvent {
            id: e1, country_id: 0, kind: 23, law_category: 0, target_law: 0, ig_id: 1,
            expires_week: 20, resolved: false,
        });
        assert!(resolve_event(&mut st, 0, e1, 0));
        assert_eq!(st.pending_chains[0].kind, 126);
        assert_eq!(st.pending_chains[0].stage, 2);
        // Also queue a Labor crisis simultaneously (proves multi-slot works!)
        assert!(enqueue_crisis_chain(&mut st, 128, 1, 2, 2, 12, 1));
        assert_eq!(st.pending_chains[1].kind, 128);
        // Verify a due crisis chain still fires even when a law enactment is active!
        st.country_enactments[0].active = true;
        st.country_enactments[0].category = 0;
        st.country_enactments[0].target_law = 1;
        // Advance clock to fire Stage II event 128 (higher tension / earlier due)
        st.total_weeks = 16;
        tick_enactments_month(&mut st);
        assert_eq!(st.pending_events.len(), 1);
        let stage2_ev = st.pending_events[0];
        assert!(stage2_ev.kind == 126 || stage2_ev.kind == 128);
        // Escalating choice on 128 (choice 0) or 126 (choice 2) schedules Stage III climax
        let choice = if stage2_ev.kind == 128 { 0 } else { 2 };
        let expected_climax = if stage2_ev.kind == 128 { 141 } else { 140 };
        assert!(resolve_event(&mut st, 0, stage2_ev.id, choice));
        assert!(st.pending_chains.iter().any(|s| s.kind == expected_climax && s.stage == 3));
    }

    #[test]
    fn economic_asymmetry_and_banking_laws_matter() {
        let mut ban_laws = [0u8; LAW_CATEGORY_COUNT];
        ban_laws[2] = 7; // Agrarian Ban on Industry
        ban_laws[11] = 0; // Bonded Serfdom
        ban_laws[8] = 0; // State Religion

        let mut trad_laws = [0u8; LAW_CATEGORY_COUNT];
        trad_laws[2] = 0; // Traditionalism & Guilds
        trad_laws[11] = 0;

        let mut ind_laws = [0u8; LAW_CATEGORY_COUNT];
        ind_laws[2] = 3; // Laissez-Faire
        ind_laws[11] = 3; // Full Civil Equality
        ind_laws[8] = 3; // Total Separation

        let ban_out = crate::catalog::law_building_output_mult(&ban_laws, BLD_STEEL_FOUNDRY);
        let trad_out = crate::catalog::law_building_output_mult(&trad_laws, BLD_STEEL_FOUNDRY);
        let ind_out = crate::catalog::law_building_output_mult(&ind_laws, BLD_STEEL_FOUNDRY);
        assert!(ban_out < 0.25, "industry ban should crater steel output, got {}", ban_out);
        assert!(trad_out < 0.65 && trad_out > ban_out, "trad {}, ban {}", trad_out, ban_out);
        assert!(ind_out > 1.15, "industrial steel mult {}", ind_out);

        let r_ban = crate::catalog::law_research_speed_mult(&ban_laws, 5);
        let r_ind = crate::catalog::law_research_speed_mult(&ind_laws, 1);
        assert!(r_ind > r_ban * 2.5, "research ind {} vs ban {}", r_ind, r_ban);

        let (c0, apr0) = crate::catalog::law_banking_credit_and_apr(0);
        let (c3, apr3) = crate::catalog::law_banking_credit_and_apr(3);
        assert!(c3 > c0 * 1.8 && apr3 < apr0, "central reserve must outperform hard money");
    }

    #[test]
    fn state_guard_repeal_protest_and_syndicalist_ig_fix() {
        let mut st = SimState::new(4, 1, 1667);
        st.state_owner = vec![0, 0, 0, 0];
        st.country_institutions[0][2] = 3; // State Guard / Gendarmerie active
        let pb_before = st.ig_approval[SimState::ig_idx(0, 4)];
        assert!(set_institution_level(&mut st, 0, 2, 0));
        let pb_after = st.ig_approval[SimState::ig_idx(0, 4)];
        assert!(pb_after < pb_before - 0.30, "Petite Bourgeoisie must protest State Guard repeal");
        assert!(st.notifications.iter().any(|n| n.code == 164));

        // Verify Syndicalist Commune (gov=8) empowers Trade Unions (ig=2), NOT Petite Bourgeoisie (ig=4)
        st.country_laws[SimState::law_idx(0, 0)] = 8;
        for s in 0..4 {
            for p in 0..PROFESSION_COUNT {
                st.pop_count[SimState::pop_idx(s, p)] = 5_000.0;
                st.pop_wealth[SimState::pop_idx(s, p)] = 5_000.0;
            }
        }
        let tu_before = st.ig_clout[SimState::ig_idx(0, 2)];
        let pb_c_before = st.ig_clout[SimState::ig_idx(0, 4)];
        tick_politics_week(&mut st);
        assert!(st.ig_clout[SimState::ig_idx(0, 2)] > tu_before || st.ig_clout[SimState::ig_idx(0, 2)] > st.ig_clout[SimState::ig_idx(0, 4)],
            "Syndicalist Commune must favor Trade Unions over Petite Bourgeoisie (was {}, pb {})",
            st.ig_clout[SimState::ig_idx(0, 2)], pb_c_before);
    }

    #[test]
    fn veto_vote_referendum_and_v9v1_save_roundtrip() {
        let mut st = SimState::new(4, 1, 99);
        st.state_owner = vec![0, 0, 0, 0];
        st.player_country_id = 0;
        // Make Landowners & Traditionalists dominant in government supporting Traditionalism (0)
        st.country_laws[SimState::law_idx(0, 2)] = 0;
        st.country_laws[SimState::law_idx(0, 1)] = 2; // Wealth suffrage allows referendum escalation
        for ig in 0..IG_COUNT {
            let i = SimState::ig_idx(0, ig);
            st.ig_marginalized[i] = 0;
            st.ig_in_gov[i] = if ig == 0 || ig == 7 { 1 } else { 0 };
            st.ig_clout[i] = if ig == 0 { 0.42 } else if ig == 7 { 0.30 } else { 0.045 };
        }
        // Try to enact Laissez-Faire (3) — Landowners & Traditionalists oppose!
        assert!(start_law_enactment(&mut st, 0, 2, 3));
        assert!(st.country_votes[0].active, "opposed law must trigger a veto vote");
        let vid = st.country_votes[0].id;

        // Verify V9V1 binary save/load preserves the active vote & cooldowns!
        st.law_change_cooldown[SimState::law_idx(0, 5)] = 20;
        let bytes = crate::engine::save_full_bytes(&st);
        let mut loaded = SimState::new(4, 1, 1);
        crate::engine::load_full_bytes(&mut loaded, &bytes).expect("load_full_bytes failed");
        assert!(loaded.country_votes[0].active && loaded.country_votes[0].id == vid);
        assert_eq!(loaded.law_change_cooldown[SimState::law_idx(0, 5)], 20);

        // Negotiate with opposing Landowners (ig=0) during veto -> vote flips from AGAINST (-1) to ABSTAIN (0)!
        st.country_treasury[0] = 50_000.0;
        let opp_before = st.country_votes[0].against_clout;
        assert_eq!(st.country_votes[0].ig_votes[0], -1);
        assert!(negotiate_law_ig(&mut st, 0, 0, 0)); // Subsidy
        assert_eq!(st.country_votes[0].ig_votes[0], 0);
        assert!(st.country_votes[0].against_clout < opp_before);

        // Escalate veto -> referendum -> override by decree
        assert!(resolve_law_vote(&mut st, 0, vid, 2));
        assert_eq!(st.country_votes[0].kind, 2);
        let leg_before = st.country_legitimacy[0];
        assert!(resolve_law_vote(&mut st, 0, vid, 2)); // Override referendum
        assert!(!st.country_votes[0].active);
        assert_eq!(st.country_laws[SimState::law_idx(0, 2)], 3);
        assert!(st.country_legitimacy[0] < leg_before - 0.15);
    }

    #[test]
    fn negotiate_during_three_reading_debate_raises_odds_and_roundtrips_v9v2() {
        let mut st = SimState::new(4, 1, 123);
        st.state_owner = vec![0, 0, 0, 0];
        st.player_country_id = 0;
        st.country_treasury[0] = 50_000.0;
        st.country_enactments[0] = LawEnactment {
            active: true, category: 12, target_law: 2, progress: 0.10, chance: 0.35,
            stall_count: 0, reading: 0, swayed_for_mask: 0, pressured_mask: 0, ig_bonus: 0.0,
        };
        assert!(negotiate_law_ig(&mut st, 0, 3, 0)); // Subsidy to Intelligentsia
        assert!(negotiate_law_ig(&mut st, 0, 4, 2)); // Rally Petite Bourgeoisie
        assert!(st.country_enactments[0].ig_bonus > 0.20);
        assert!(st.country_enactments[0].progress >= 0.34 && st.country_enactments[0].reading == 1);
        let bytes = crate::engine::save_full_bytes(&st);
        let mut loaded = SimState::new(4, 1, 1);
        crate::engine::load_full_bytes(&mut loaded, &bytes).expect("v9v2 load");
        assert_eq!(loaded.country_enactments[0].reading, 1);
        assert_eq!(loaded.country_enactments[0].swayed_for_mask, 1 << 3);
        assert_eq!(loaded.country_enactments[0].pressured_mask, 1 << 4);
    }

    #[test]
    fn comeback_momentum_grants_decays_boosts_and_roundtrips_v9b1() {
        let mut st = SimState::new(2, 1, 77);
        st.state_owner = vec![0, 0];
        st.country_capital_state = vec![0];
        st.player_country_id = 0;

        let (_base_leg, base_factors) = compute_legitimacy_breakdown(&st, 0);
        // 1. Defuse Stage II conciliatory variant (129, choice 0 -> no Stage III climax)
        let eid1 = st.alloc_id();
        st.pending_events.push(PendingEvent {
            id: eid1,
            country_id: 0,
            kind: 129,
            law_category: 1,
            target_law: 2,
            ig_id: 2,
            expires_week: 40,
            resolved: false,
        });
        assert!(resolve_event(&mut st, 0, eid1, 0));
        assert_eq!(st.country_comeback_weeks[0], 26);

        let (_boosted_leg, factors) = compute_legitimacy_breakdown(&st, 0);
        assert!((factors[0].delta - (base_factors[0].delta + 0.08)).abs() < 1e-4);
        assert!(factors[0].hint.contains("Comeback Momentum"));

        // 2. Round-trip V9B1 trailer
        let bytes = crate::engine::save_full_bytes(&st);
        let mut loaded = SimState::new(2, 1, 1);
        crate::engine::load_full_bytes(&mut loaded, &bytes).expect("v9b1 load");
        assert_eq!(loaded.country_comeback_weeks[0], 26);

        // 3. Monthly decay ticks down by 4 weeks
        tick_enactments_month(&mut st);
        assert_eq!(st.country_comeback_weeks[0], 22);

        // 4. Surviving a Stage III climax (140) grants 40 weeks
        let eid2 = st.alloc_id();
        st.pending_events.push(PendingEvent {
            id: eid2,
            country_id: 0,
            kind: 140,
            law_category: 0,
            target_law: 3,
            ig_id: 1,
            expires_week: 60,
            resolved: false,
        });
        assert!(resolve_event(&mut st, 0, eid2, 0));
        assert_eq!(st.country_comeback_weeks[0], 40);
    }
}
