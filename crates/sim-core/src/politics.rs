//! Interest Groups, political clout, legitimacy, 3-stage Law Enactment,
//! interactive Dilemma Events, and 8 Universal Systemic Journal Entries / Situations.
//! Zero per-tick heap allocations in weekly hot loops; fixed `n_states * 12` pops.

use crate::catalog::{
    aggregate_law_effects, BLD_BANK_EXCHANGE, BLD_COAL_MINE, BLD_PORT_DOCK, BLD_PRESS_HOSPITAL,
    BLD_RAIL_DEPOT, BLD_STEEL_FOUNDRY, BLD_TOOL_WORKS, BLD_UNIVERSITY, BUILDING_COUNT, GOODS,
    GOOD_GRAIN, IDEOLOGIES, IDEOLOGY_COUNT, IG_COUNT, LAW_CATEGORY_COUNT, LAW_OPTION_COUNTS,
    LAW_TO_VARN_AXIS, PROFESSIONS, PROFESSION_COUNT,
};
use crate::state::{JournalEntry, LawEnactment, PendingEvent, SimState};
use crate::varn::{CountryEcon, RegimeMode};
use crate::warfare::{modify_relation, push_chronicle, CHRON_JOURNAL_DONE, CHRON_LAW_ENACTED};

// Event kinds (universal, zero country IDs)
pub const EVENT_LAW_DEBATE: u8 = 0;
pub const EVENT_TAX_REVOLT: u8 = 1;
pub const EVENT_MERCHANT_PETITION: u8 = 2;
pub const EVENT_LABOR_STRIKE: u8 = 3;
pub const EVENT_REFORM_WAVE: u8 = 4;

pub const JOURNAL_TEMPLATE_COUNT: usize = 8;

/// Returns universal `(title, description, decision_label)` for each of the 8 systemic Journal templates.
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
        _ => (
            "Great Power Ascendancy",
            "Rising GDP and prestige draw European courts into our diplomatic orbit.",
            "Convene Continental Congress",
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
        0 => match stratum { 2 => 3.0, 1 => 0.9, _ => 0.12 }, // Autocracy
        1 => match stratum { 2 => 2.5, 1 => 1.1, _ => 0.25 }, // Landed
        2 => match stratum { 2 => 2.0, 1 => 1.8, _ => 0.45 }, // Wealth suffrage
        3 => match stratum { 2 => 1.4, 1 => 1.4, _ => 1.00 }, // Universal male
        _ => match stratum { 2 => 1.15, 1 => 1.2, _ => 1.25 }, // Universal
    }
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
        let delta = ideology_law_stance(idg, category, target_law)
            - ideology_law_stance(idg, category, cur_law);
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
    let raw = 0.30 + leg * 0.25 + support * 0.60 - oppose * 0.50 + varn_mod;
    (support, oppose, raw.clamp(0.06, 0.90))
}

/// Derives universal `RegimeMode` from Governance (cat 0) & Voting (cat 1) laws.
#[inline]
pub fn regime_from_laws(gov: u8, voting: u8) -> RegimeMode {
    if voting >= 3 {
        RegimeMode::Mass
    } else if gov >= 2 || voting == 2 {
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
pub fn tick_varn_week(state: &mut SimState) {
    let nc = state.n_countries;
    let ns = state.n_states;
    if nc == 0 || state.varn.countries.len() != nc {
        return;
    }

    // Aggregate per-country economic indicators in one fast pass (only updated every 4 weeks or for player/High).
    let refresh_econ = state.total_weeks % 4 == 0;
    if refresh_econ {
        let grain_base = GOODS[GOOD_GRAIN].base_price.max(1.0);
        let mut cap_own = vec![0.0f32; nc];
        let mut arist_own = vec![0.0f32; nc];
        let mut tot_lvl = vec![0.0f32; nc];
        let mut worker_pop = vec![0.0f32; nc];
        let mut peasant_pop = vec![0.0f32; nc];
        let mut tot_pop = vec![0.0f32; nc];
        let mut unemp_acc = vec![0.0f32; nc];
        let mut dev_acc = vec![0.0f32; nc];
        let mut st_cnt = vec![0.0f32; nc];

        for s in 0..ns {
            let owner = state.state_owner[s];
            if owner < 0 || (owner as usize) >= nc {
                continue;
            }
            let c = owner as usize;
            st_cnt[c] += 1.0;
            dev_acc[c] += state.state_devastation[s];
            let sp = state.state_pop_total[s];
            tot_pop[c] += sp;
            worker_pop[c] += state.pop_count[SimState::pop_idx(s, 7)]
                + state.pop_count[SimState::pop_idx(s, 9)]
                + state.pop_count[SimState::pop_idx(s, 11)];
            peasant_pop[c] += state.pop_count[SimState::pop_idx(s, 10)];

            let mut occ_sum = 0.0f32;
            let mut lvl_sum = 0.0f32;
            for b in 0..BUILDING_COUNT {
                let bi = SimState::bld_idx(s, b);
                let lvl = state.bld_level[bi];
                if lvl <= 0.01 {
                    continue;
                }
                lvl_sum += lvl;
                occ_sum += lvl * state.bld_occupancy[bi];
                cap_own[c] += lvl * (state.bld_own_capitalists[bi] + state.bld_own_merchants[bi]);
                arist_own[c] += lvl * state.bld_own_aristocracy[bi];
            }
            tot_lvl[c] += lvl_sum;
            if lvl_sum > 0.0 {
                unemp_acc[c] += (1.0 - (occ_sum / lvl_sum).clamp(0.0, 1.0)) * sp;
            }
        }

        let mut at_war = vec![false; nc];
        for w in &state.wars {
            if w.active {
                if (w.attacker_id as usize) < nc { at_war[w.attacker_id as usize] = true; }
                if (w.defender_id as usize) < nc { at_war[w.defender_id as usize] = true; }
            }
        }

        for c in 0..nc {
            let gov_law = state.country_laws[SimState::law_idx(c, 0)];
            let vote_law = state.country_laws[SimState::law_idx(c, 1)];
            let regime = regime_from_laws(gov_law, vote_law);
            let grain_p = state.mkt_price[SimState::mkt_idx(c, GOOD_GRAIN)];
            let bread_price = (grain_p / grain_base).clamp(0.4, 2.5);
            let tp = tot_pop[c].max(1.0);
            let tl = tot_lvl[c].max(1.0);
            let ind_share = ((worker_pop[c] / tp) * 0.6 + (cap_own[c] / tl) * 0.4).clamp(0.05, 0.90);
            let unemp = (unemp_acc[c] / tp).clamp(0.0, 0.45);
            let tax_burden = (state.country_tax_rate[c] * 2.2).clamp(0.05, 1.0);
            let tariff_avg = (state.country_tariff_level[c] * 2.0).clamp(0.0, 1.0);
            let war_strain = (if at_war[c] { 0.45 } else { 0.0 }
                + (dev_acc[c] / st_cnt[c].max(1.0)) * 0.8
                + (state.country_mil_manpower[c] - 1.0).max(0.0) * 0.35)
                .clamp(0.0, 1.0);
            let lit = state.country_literacy[c].clamp(0.05, 0.99);
            let real_wage = (state.country_sol[c] / 9.0).clamp(0.4, 2.2);
            let conscription = ((state.country_mil_manpower[c] - 0.5) * 0.5).clamp(0.0, 1.0);
            let urbanization = (1.0 - (peasant_pop[c] / tp)).clamp(0.05, 0.90);
            let deficit = ((state.country_expense[c] - state.country_income[c])
                / state.country_income[c].max(10.0))
            .clamp(0.0, 1.0);
            let _ = arist_own[c];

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
            // Trigger salience shocks on acute economic pain (famine / war / debt panic)
            if bread_price > 1.45 {
                state.varn.shock(c, 0, 0.25); // Land & grain crisis
                state.varn.shock(c, 13, 0.20); // Public relief
            }
            if war_strain > 0.50 {
                state.varn.shock(c, 3, 0.22); // Conscription
            }
            if state.country_tax_rate[c] > 0.36 {
                state.varn.shock(c, 8, 0.20); // Taxation
            }
        }
    }

    state.varn.tick_week();

    // Map Varn chamber legitimacy back into `country_legitimacy` for Full/High realms.
    for c in 0..nc {
        let vc = &state.varn.countries[c];
        if vc.tier.institutions() {
            let sum = vc.summary();
            let gov_seats: u32 = vc
                .parties
                .iter()
                .filter(|p| p.alive && p.in_gov)
                .map(|p| p.seats as u32)
                .sum();
            let seat_share = (gov_seats as f32 / crate::varn::SEATS as f32).clamp(0.0, 1.0);
            let varn_leg = (0.35 + seat_share * 0.60 - sum.strain * 0.22
                - if sum.gov_minority { 0.12 } else { 0.0 })
                .clamp(0.10, 0.98);
            state.country_legitimacy[c] =
                (state.country_legitimacy[c] * 0.88 + varn_leg * 0.12).clamp(0.05, 0.99);
        }
    }
}

/// Recomputes IG clout, approval, marginalization, and government legitimacy from pops & laws.
/// Zero heap allocations per call.
pub fn tick_politics_week(state: &mut SimState) {
    let n_c = state.n_countries;
    let n_s = state.n_states;
    if n_c == 0 {
        return;
    }

    for s in 0..n_s {
        let owner = state.state_owner[s];
        if owner < 0 || (owner as usize) >= n_c {
            continue;
        }
        let c = owner as usize;
        let mut laws = [0u8; LAW_CATEGORY_COUNT];
        for cat in 0..LAW_CATEGORY_COUNT {
            laws[cat] = state.country_laws[SimState::law_idx(c, cat)];
        }
        let eff = aggregate_law_effects(&laws);
        let tax_rate = state.country_tax_rate[c];
        let uni_lvl = state.bld_level[SimState::bld_idx(s, BLD_UNIVERSITY)];
        let press_lvl = state.bld_level[SimState::bld_idx(s, BLD_PRESS_HOSPITAL)];
        let dev = state.state_devastation[s];

        let mut st_unrest_num = 0.0f32;
        let mut st_pop_sum = 0.0f32;

        for p in 0..PROFESSION_COUNT {
            let pidx = SimState::pop_idx(s, p);
            let cnt = state.pop_count[pidx];
            if cnt <= 0.0 {
                continue;
            }
            let pdef = &PROFESSIONS[p];
            let cur_sol = state.pop_sol[pidx];

            let tax_pain = (tax_rate - 0.26).max(0.0) * 0.45;
            let sol_pain = if cur_sol < 6.0 { (6.0 - cur_sol) * 0.035 } else { -0.004 };
            let drift = (tax_pain + sol_pain + dev * 0.04 - eff.welfare_cost * 0.15) * 0.15;
            let mut u = state.pop_unrest[pidx] + drift;
            let lit_target = (pdef.literacy_drift * 0.65
                + eff.literacy_mod * 0.9
                + (uni_lvl * 0.04 + press_lvl * 0.03).min(0.28))
            .clamp(0.05, 0.99);
            state.pop_literacy[pidx] += (lit_target - state.pop_literacy[pidx]) * 0.002;
            u = u.clamp(0.01, 0.98);
            state.pop_unrest[pidx] = u;

            st_unrest_num += u * cnt;
            st_pop_sum += cnt;
        }
        if st_pop_sum > 0.0 {
            state.state_unrest[s] = (st_unrest_num / st_pop_sum).clamp(0.01, 0.98);
        }
        state.state_devastation[s] = (state.state_devastation[s] - 0.002).max(0.0);
    }

    for c in 0..n_c {
        let mut weights = [0.0f32; IG_COUNT];
        let mut unrest_acc = [0.0f32; IG_COUNT];
        let mut weight_sum = 0.0f32;

        let voting_law = state.country_laws[SimState::law_idx(c, 1)];
        let mut laws = [0u8; LAW_CATEGORY_COUNT];
        for cat in 0..LAW_CATEGORY_COUNT {
            laws[cat] = state.country_laws[SimState::law_idx(c, cat)];
        }
        let eff = aggregate_law_effects(&laws);

        for s in 0..n_s {
            if state.state_owner[s] != c as i32 {
                continue;
            }
            for p in 0..PROFESSION_COUNT {
                let pidx = SimState::pop_idx(s, p);
                let cnt = state.pop_count[pidx];
                if cnt <= 0.0 {
                    continue;
                }
                let pdef = &PROFESSIONS[p];
                let pw = state.pop_wealth[pidx].max(cnt * 0.002)
                    * voting_law_weight(voting_law, pdef.stratum);
                let u = state.pop_unrest[pidx];
                let pri = pdef.primary_ig as usize;
                let sec = pdef.secondary_ig as usize;
                let sec_w = pw * pdef.secondary_share;
                let pri_w = pw - sec_w;
                weights[pri] += pri_w;
                unrest_acc[pri] += pri_w * u;
                weights[sec] += sec_w;
                unrest_acc[sec] += sec_w * u;
                weight_sum += pw;
            }
        }

        let mut gov_clout = 0.0f32;
        let mut gov_approval_sum = 0.0f32;
        let mut angry_powerful = 0.0f32;

        for ig in 0..IG_COUNT {
            let idx = SimState::ig_idx(c, ig);
            let clout = if weight_sum > 0.0 {
                (weights[ig] / weight_sum).clamp(0.01, 0.70)
            } else {
                1.0 / IG_COUNT as f32
            };
            state.ig_clout[idx] = state.ig_clout[idx] * 0.85 + clout * 0.15;
            state.ig_marginalized[idx] = if state.ig_clout[idx] < 0.05 { 1 } else { 0 };

            let idg = state.ig_ideology[idx] as usize;
            let mut law_score = 0.0f32;
            for cat in 0..LAW_CATEGORY_COUNT {
                law_score += ideology_law_stance(idg, cat, laws[cat]);
            }
            let avg_u = if weights[ig] > 0.0 {
                unrest_acc[ig] / weights[ig]
            } else {
                0.1
            };
            let gov_bonus = if state.ig_in_gov[idx] != 0 { 0.22 } else { -0.05 };
            let target_approval =
                (law_score * 0.14 + gov_bonus - (avg_u - 0.15) * 0.9).clamp(-1.0, 1.0);
            state.ig_approval[idx] += (target_approval - state.ig_approval[idx]) * 0.12;

            if state.ig_in_gov[idx] != 0 {
                gov_clout += state.ig_clout[idx];
                gov_approval_sum += state.ig_clout[idx] * state.ig_approval[idx];
            } else if state.ig_clout[idx] >= 0.12 && state.ig_approval[idx] < -0.45 {
                angry_powerful += state.ig_clout[idx];
            }
        }

        if gov_clout < 0.05 {
            let mut best_ig = 0usize;
            let mut best_c = -1.0f32;
            for ig in 0..IG_COUNT {
                let cl = state.ig_clout[SimState::ig_idx(c, ig)];
                if cl > best_c {
                    best_c = cl;
                    best_ig = ig;
                }
            }
            state.ig_in_gov[SimState::ig_idx(c, best_ig)] = 1;
            gov_clout = best_c.max(0.1);
        }

        let leg = (0.28 + gov_clout * 0.58 + eff.legitimacy_bonus * 0.75 + gov_approval_sum * 0.25)
            .clamp(0.05, 0.99);
        state.country_legitimacy[c] = state.country_legitimacy[c] * 0.8 + leg * 0.2;
        state.country_authority[c] = (100.0 + eff.authority_mod * 2.0).clamp(20.0, 260.0);

        if angry_powerful > 0.22 {
            let drag = (angry_powerful - 0.22) * 0.015;
            for s in 0..n_s {
                if state.state_owner[s] == c as i32 {
                    state.state_control[s] = (state.state_control[s] - drag).max(0.30);
                }
            }
        }
    }
}

/// Evaluates all 8 universal systemic Journal Entries / Situations monthly.
/// Zero hardcoded country tags — driven strictly by physical state conditions.
pub fn tick_journal_month(state: &mut SimState) {
    let nc = state.n_countries;
    let ns = state.n_states;
    if nc == 0 {
        return;
    }

    // Single O(ns) pass to aggregate physical counters per country (supports 250+ nations cleanly).
    let mut ports = vec![0.0f32; nc];
    let mut banks = vec![0.0f32; nc];
    let mut ind_blds = vec![0.0f32; nc];
    let mut rail_states = vec![0u16; nc];
    let mut trade_vol = vec![0.0f32; nc];
    let mut ind_pop = vec![0.0f32; nc];
    let mut tot_pop = vec![0.0f32; nc];

    for s in 0..ns {
        let owner = state.state_owner[s];
        if owner < 0 || (owner as usize) >= nc {
            continue;
        }
        let c = owner as usize;
        ports[c] += state.bld_level[SimState::bld_idx(s, BLD_PORT_DOCK)];
        banks[c] += state.bld_level[SimState::bld_idx(s, BLD_BANK_EXCHANGE)];
        ind_blds[c] += state.bld_level[SimState::bld_idx(s, BLD_COAL_MINE)]
            + state.bld_level[SimState::bld_idx(s, BLD_STEEL_FOUNDRY)]
            + state.bld_level[SimState::bld_idx(s, BLD_TOOL_WORKS)];
        if state.bld_level[SimState::bld_idx(s, BLD_RAIL_DEPOT)] >= 1.0 {
            rail_states[c] = rail_states[c].saturating_add(1);
        }
        trade_vol[c] += state.state_trade_vol[s];
        ind_pop[c] += state.pop_count[SimState::pop_idx(s, 9)]
            + state.pop_count[SimState::pop_idx(s, 11)];
        tot_pop[c] += state.state_pop_total[s];
    }

    // Compute top-5 GDP threshold for Great Power Ascendancy (template 7).
    let mut top5_thresh = 0.0f32;
    if nc >= 5 {
        let mut gdps: Vec<f32> = state.country_gdp[..nc].to_vec();
        gdps.sort_by(|a, b| b.partial_cmp(a).unwrap_or(std::cmp::Ordering::Equal));
        top5_thresh = gdps[4];
    }

    let now = state.total_weeks;
    let grain_base = GOODS[GOOD_GRAIN].base_price;

    for c in 0..nc {
        let cu = c as u16;
        let debt_gdp = state.country_debt[c] / state.country_gdp[c].max(1.0);
        let gov_law = state.country_laws[SimState::law_idx(c, 0)];
        let lab_law = state.country_laws[SimState::law_idx(c, 6)];
        let grain_p = state.mkt_price[SimState::mkt_idx(c, GOOD_GRAIN)];
        let ind_share = ind_pop[c] / tot_pop[c].max(1.0);

        let triggers: [(bool, f32); JOURNAL_TEMPLATE_COUNT] = [
            // 0: Maritime Entrepot Supremacy
            (
                ports[c] >= 2.0 && (trade_vol[c] >= 18.0 || banks[c] >= 2.0),
                4.5 + (trade_vol[c] * 0.08).min(8.0),
            ),
            // 1: First Industrial Takeoff
            (
                ind_blds[c] >= 3.0 || state.country_tech_level[c] >= 1,
                4.0 + (ind_blds[c] * 0.7).min(9.0),
            ),
            // 2: Railway Mania
            (
                rail_states[c] >= 1,
                6.0 + (rail_states[c] as f32 * 2.5).min(12.0),
            ),
            // 3: Sovereign Debt Panic
            (
                debt_gdp > 0.65 && state.country_interest_rate[c] > 0.08,
                if debt_gdp < 0.45 { 14.0 } else { 3.0 },
            ),
            // 4: Constitutional Awakening
            (
                state.country_literacy[c] > 0.45 && (gov_law == 0 || gov_law == 1 || gov_law == 3),
                5.0 + state.country_literacy[c] * 6.0,
            ),
            // 5: Labor & Union Movement (industrial era only: tech >= 2)
            (
                state.country_tech_level[c] >= 2 && ind_share > 0.18 && lab_law <= 1,
                4.5 + ind_share * 12.0,
            ),
            // 6: Grain Famine Relief
            (
                grain_p > grain_base * 1.35,
                if grain_p <= grain_base * 1.15 { 20.0 } else { 4.0 },
            ),
            // 7: Great Power Ascendancy
            (
                state.country_gdp[c] >= top5_thresh && state.country_prestige[c] >= 25.0,
                5.0 + (state.country_prestige[c] * 0.05).min(7.0),
            ),
        ];

        for tid in 0..JOURNAL_TEMPLATE_COUNT {
            let (triggered, delta) = triggers[tid];
            if let Some(pos) = state
                .journal_entries
                .iter()
                .position(|j| j.country_id == cu && j.template_id == tid as u8)
            {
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
                state.journal_entries.push(JournalEntry {
                    template_id: tid as u8,
                    country_id: cu,
                    progress: delta.min(18.0),
                    active: true,
                    completed: false,
                    triggered_week: now,
                });
            }
        }
    }
}

fn apply_journal_completion_reward(state: &mut SimState, c: usize, template_id: u8) {
    match template_id {
        0 => {
            state.country_investment_pool[c] += 350.0;
            state.country_prestige[c] += 15.0;
        }
        1 => {
            state.country_investment_pool[c] += 300.0;
            state.country_tech_pts[c] += 120.0;
            state.country_prestige[c] += 15.0;
        }
        2 => {
            state.country_investment_pool[c] += 250.0;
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
        _ => {
            state.country_prestige[c] += 25.0;
            for other in 0..state.n_countries {
                if other != c {
                    modify_relation(state, c, other, 4.0);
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
            state.country_treasury[country_id] -= 150.0;
            state.country_investment_pool[country_id] += 220.0;
            state.journal_entries[pos].progress =
                (state.journal_entries[pos].progress + 35.0).min(100.0);
        }
        1 => {
            state.country_treasury[country_id] -= 160.0;
            state.country_tech_pts[country_id] += 90.0;
            state.journal_entries[pos].progress =
                (state.journal_entries[pos].progress + 35.0).min(100.0);
        }
        2 => {
            state.country_treasury[country_id] -= 180.0;
            state.country_investment_pool[country_id] += 260.0;
            state.journal_entries[pos].progress =
                (state.journal_entries[pos].progress + 40.0).min(100.0);
        }
        3 => {
            if choice_idx == 0 {
                // Austerity
                state.country_treasury[country_id] += 250.0;
                state.country_legitimacy[country_id] =
                    (state.country_legitimacy[country_id] - 0.08).max(0.05);
            } else if choice_idx == 1 {
                // Central Bank Charter
                state.country_treasury[country_id] -= 120.0;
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
                state.country_authority[country_id] += 25.0;
            }
            state.journal_entries[pos].progress =
                (state.journal_entries[pos].progress + 35.0).min(100.0);
        }
        5 => {
            if choice_idx == 0 {
                start_law_enactment(state, country_id, 6, 3);
            } else {
                state.country_authority[country_id] += 20.0;
            }
            state.journal_entries[pos].progress =
                (state.journal_entries[pos].progress + 35.0).min(100.0);
        }
        6 => {
            if choice_idx == 0 {
                state.country_treasury[country_id] -= 200.0;
                state.mkt_stockpile[SimState::mkt_idx(country_id, GOOD_GRAIN)] += 45.0;
            } else {
                state.country_investment_pool[country_id] += 120.0;
            }
            state.journal_entries[pos].progress =
                (state.journal_entries[pos].progress + 45.0).min(100.0);
        }
        _ => {
            state.country_treasury[country_id] -= 140.0;
            state.country_prestige[country_id] += 15.0;
            state.journal_entries[pos].progress =
                (state.journal_entries[pos].progress + 40.0).min(100.0);
        }
    }

    if state.journal_entries[pos].progress >= 100.0 {
        state.journal_entries[pos].completed = true;
        state.journal_entries[pos].active = false;
        apply_journal_completion_reward(state, country_id, template_id);
    }
    true
}

/// Advances active 3-stage law enactments and spawns emergent dilemma events.
pub fn tick_enactments_month(state: &mut SimState) {
    let now = state.total_weeks;
    for ev in &mut state.pending_events {
        if !ev.resolved && now >= ev.expires_week {
            ev.resolved = true;
        }
    }
    state.pending_events.retain(|ev| !ev.resolved);

    for c in 0..state.n_countries {
        let mut en = state.country_enactments[c];
        if !en.active {
            if (c as u16) == state.player_country_id
                && !state.pending_events.iter().any(|e| e.country_id == c as u16)
                && state.rng.next_f32() < 0.045
            {
                let mut worst_ig = 0usize;
                let mut worst_app = 1.0f32;
                for ig in 0..IG_COUNT {
                    let app = state.ig_approval[SimState::ig_idx(c, ig)];
                    if app < worst_app {
                        worst_app = app;
                        worst_ig = ig;
                    }
                }
                let kind = if worst_app < -0.35 {
                    if worst_ig == 2 { EVENT_LABOR_STRIKE } else { EVENT_TAX_REVOLT }
                } else {
                    EVENT_MERCHANT_PETITION
                };
                let eid = state.alloc_id();
                state.pending_events.push(PendingEvent {
                    id: eid,
                    country_id: c as u16,
                    kind,
                    law_category: (state.rng.range_u32(LAW_CATEGORY_COUNT as u32)) as u8,
                    target_law: 2,
                    ig_id: worst_ig as u8,
                    expires_week: now + 24,
                    resolved: false,
                });
            }
            continue;
        }

        let cat = (en.category as usize).min(LAW_CATEGORY_COUNT - 1);
        let (_, oppose, chance) = enactment_odds(state, c, cat, en.target_law);
        en.chance = chance;

        let roll = state.rng.next_f32();
        if roll < chance * 0.65 {
            en.progress += 0.34;
        } else if roll < chance + 0.15 {
            en.progress += 0.12;
            if (c as u16) == state.player_country_id
                && !state.pending_events.iter().any(|e| e.country_id == c as u16)
                && state.rng.next_f32() < 0.35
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
            }
        } else if oppose > 0.18 || roll > 0.85 {
            en.stall_count = en.stall_count.saturating_add(1);
            en.progress = (en.progress - 0.08).max(0.0);
        }

        if en.progress >= 1.0 {
            state.country_laws[SimState::law_idx(c, cat)] = en.target_law;
            en = LawEnactment::default();
            state.logistics_dirty = true;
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

/// Attempts to start a new law enactment for `country_id`.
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
    if state.country_laws[SimState::law_idx(country_id, cat)] == target_law {
        return false;
    }
    let (_, _, chance) = enactment_odds(state, country_id, cat, target_law);
    state.country_enactments[country_id] = LawEnactment {
        active: true,
        category,
        target_law,
        progress: 0.0,
        chance,
        stall_count: 0,
    };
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
                state.country_treasury[country_id] -= 150.0;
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
                state.country_treasury[country_id] -= 220.0;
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
                state.country_investment_pool[country_id] += 180.0;
                state.ig_approval[ig_idx] = (state.ig_approval[ig_idx] + 0.15).min(1.0);
            } else {
                state.country_treasury[country_id] += 160.0;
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
        assert!(start_law_enactment(&mut st, 0, 2, 2));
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
}
