//! Zero-dependency `extern "C"` shared-linear-memory WASM ABI.
//! Preserves all locked Phase 0 exports and provides fast zero-dep JSON view queries
//! for all v1–v5 Paradox systems (Tech Tree, Journal, Diplomacy, Goods Detail, Ledger, Lenses, Railways).

use std::alloc::{alloc, dealloc, Layout};
use std::fmt::Write;
use std::sync::Mutex;

use crate::catalog::{
    aggregate_law_effects, personal_ideology_law_chips, BUILDINGS, BUILDING_COUNT, GOODS,
    GOOD_COUNT, IG_COUNT, LAW_CATEGORY_COUNT, PERSONAL_IDEOLOGY_COUNT, PROFESSIONS,
    PROFESSION_COUNT, TECH_COUNT, TECH_TREE,
};
use crate::engine;
use crate::leaders;
use crate::politics;
use crate::state::{AgreementKind, SimState, ACTIVIST_COUNT, MAX_CABINET_ROLES, MAX_ENVOYS};
use crate::trade;
use crate::warfare;

static SIM: Mutex<Option<SimState>> = Mutex::new(None);
static LAST_SAVE: Mutex<Vec<u8>> = Mutex::new(Vec::new());
static LAST_JSON: Mutex<Vec<u8>> = Mutex::new(Vec::new());
static LAST_METRIC_MIN: Mutex<f32> = Mutex::new(0.0);
static LAST_METRIC_MAX: Mutex<f32> = Mutex::new(1.0);
static LAST_LENS_MIN: Mutex<f32> = Mutex::new(0.0);
static LAST_LENS_MAX: Mutex<f32> = Mutex::new(1.0);
static FOCUS_COUNTRY: Mutex<i32> = Mutex::new(-1);

#[inline]
fn f(v: f32) -> f32 {
    if v.is_finite() { v } else { 0.0 }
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

fn role_key(role: u8) -> &'static str {
    match role {
        0 => "ruler",
        1 => "chancellor",
        2 => "treasurer",
        3 => "marshal",
        4 => "admiral",
        5 => "ig_leader",
        _ => "pool",
    }
}

fn terrain_key(t: u8) -> &'static str {
    match t {
        1 => "hills",
        2 => "mountains",
        3 => "marsh",
        4 => "forest",
        5 => "steppe",
        _ => "plains",
    }
}

#[inline]
fn country_leader_name(s: &SimState, country_id: usize, seed: u32) -> String {
    let culture = s.country_name_culture.get(country_id).copied().unwrap_or(0);
    leaders::leader_name_for_culture(seed, culture)
}

fn good_title_case(key: &str) -> String {
    let mut out = String::with_capacity(key.len());
    let mut cap = true;
    for ch in key.chars() {
        if ch == '_' {
            out.push(' ');
            cap = true;
        } else if cap {
            for up in ch.to_uppercase() {
                out.push(up);
            }
            cap = false;
        } else {
            out.push(ch);
        }
    }
    out
}

fn write_leader_json(out: &mut String, s: &SimState, l: &crate::state::Leader, view_country: usize) {
    let name_cid = if l.assigned_country >= 0 && (l.assigned_country as usize) < s.n_countries {
        l.assigned_country as usize
    } else {
        view_country
    };
    let name = country_leader_name(s, name_cid, l.name_seed);
    let (trait_id, trait_name, trait_effect) = leaders::primary_trait_info(l.trait_flags);
    let _ = write!(out, "{{\"leaderId\":{},\"name\":", l.id);
    push_json_str(out, &name);
    let _ = write!(
        out,
        ",\"nameSeed\":{},\"role\":\"{}\",\"igId\":{},\"ideologyId\":{},\"personalIdeologyId\":{},\"age\":{},\"admin\":{},\"econ\":{},\"diplo\":{},\"military\":{},\"loyalty\":{:.3},\"traitFlags\":{},\"traitId\":{},\"traitName\":",
        l.name_seed,
        role_key(l.role),
        l.ig_id,
        l.ideology_id,
        l.personal_ideology,
        l.age,
        l.admin,
        l.econ,
        l.diplo,
        l.military,
        f(l.loyalty),
        l.trait_flags,
        trait_id
    );
    push_json_str(out, trait_name);
    out.push_str(",\"traitEffect\":");
    push_json_str(out, trait_effect);
    let _ = write!(out, ",\"assignedCountryId\":{}}}", l.assigned_country);
}

fn write_leader_belief_json(
    out: &mut String,
    leader_id: u32,
    name: &str,
    age: u8,
    trait_flags: u32,
    personal_ideology: u8,
) {
    let pidg = (personal_ideology as usize) % PERSONAL_IDEOLOGY_COUNT;
    let (trait_id, trait_name, trait_effect) = leaders::primary_trait_info(trait_flags);
    let (sup, opp) = personal_ideology_law_chips(pidg);
    let _ = write!(out, "{{\"leaderId\":{},\"name\":", leader_id);
    push_json_str(out, name);
    let _ = write!(out, ",\"age\":{},\"traitId\":{},\"traitName\":", age, trait_id);
    push_json_str(out, trait_name);
    out.push_str(",\"traitEffect\":");
    push_json_str(out, trait_effect);
    let _ = write!(out, ",\"personalIdeologyId\":{},\"supportsLaws\":[", pidg);
    for (i, chip) in sup.iter().enumerate() {
        if i > 0 { out.push(','); }
        push_json_str(out, chip);
    }
    out.push_str("],\"opposesLaws\":[");
    for (i, chip) in opp.iter().enumerate() {
        if i > 0 { out.push(','); }
        push_json_str(out, chip);
    }
    out.push_str("]}");
}

fn write_legitimacy_breakdown_json(out: &mut String, s: &SimState, c: usize) {
    let (_total, factors) = politics::compute_legitimacy_breakdown(s, c);
    out.push_str("\"legitimacyBreakdown\":[");
    for (i, fac) in factors.iter().enumerate() {
        if i > 0 { out.push(','); }
        out.push_str("{\"label\":");
        push_json_str(out, fac.label);
        let _ = write!(out, ",\"delta\":{:.4},\"hint\":", f(fac.delta));
        push_json_str(out, fac.hint);
        out.push('}');
    }
    out.push(']');
}

fn write_envoys_json(out: &mut String, s: &SimState, c: usize) {
    let unlocked_count = warfare::active_envoy_count(s, c);
    let _ = write!(out, "\"envoyCount\":{},\"envoys\":[", unlocked_count);
    for slot in 0..MAX_ENVOYS {
        if slot > 0 { out.push(','); }
        let unlocked = slot < unlocked_count;
        let task_mode = if c < s.envoy_tasks.len() { s.envoy_tasks[c][slot] } else { 0 };
        let target_id = if c < s.envoy_targets.len() && unlocked { s.envoy_targets[c][slot] } else { -1 };
        let monthly = if c < s.envoy_monthly_delta.len() && unlocked { f(s.envoy_monthly_delta[c][slot]) } else { 0.0 };
        let status = if !unlocked {
            "Locked (Great Power or Era 2)".to_string()
        } else if task_mode == 0 {
            "Idle (Manual)".to_string()
        } else if target_id < 0 {
            "Searching for target".to_string()
        } else if monthly < 0.0 {
            format!("Undermining rival ({:.1}/mo)", monthly)
        } else {
            format!("Improving relations (+{:.1}/mo)", monthly)
        };
        let _ = write!(
            out,
            "{{\"slot\":{},\"unlocked\":{},\"taskMode\":{},\"targetCountryId\":{},\"monthlyDelta\":{:.2},\"status\":",
            slot,
            if unlocked { "true" } else { "false" },
            task_mode,
            target_id,
            monthly
        );
        push_json_str(out, &status);
        out.push('}');
    }
    out.push(']');
}

fn write_construction_queue_json(out: &mut String, s: &SimState, c: usize) {
    let mut laws = [0u8; LAW_CATEGORY_COUNT];
    for cat in 0..LAW_CATEGORY_COUNT {
        laws[cat] = s.country_laws[SimState::law_idx(c, cat)];
    }
    let law_fx = aggregate_law_effects(&laws);
    let is_cmd_econ = crate::catalog::is_command_economy(s.country_laws[SimState::law_idx(c, 2)]);
    let pub_share = if is_cmd_econ {
        1.0
    } else {
        (0.35 + law_fx.state_construction_share).clamp(0.15, 0.90)
    };
    let total_pts = f(s.country_construction_pts[c]).max(0.0);
    let pub_pts = total_pts * pub_share;
    let priv_pts = total_pts * (1.0 - pub_share);

    let mut total = 0usize;
    let mut pub_len = 0usize;
    let mut priv_len = 0usize;
    for q in &s.construction_queue {
        if q.country_id as usize == c {
            total += 1;
            if q.from_private {
                priv_len += 1;
            } else {
                pub_len += 1;
            }
        }
    }
    let _ = write!(
        out,
        "\"constructionPubShare\":{:.4},\"constructionPubPts\":{:.2},\"constructionPrivPts\":{:.2},\"constructionGovLen\":{},\"constructionPrivLen\":{},\"constructionQueueLen\":{},\"constructionQueue\":[",
        pub_share, pub_pts, priv_pts, pub_len, priv_len, total
    );
    let mut written = 0usize;
    for q in &s.construction_queue {
        if q.country_id as usize != c {
            continue;
        }
        if written >= 24 {
            break;
        }
        if written > 0 {
            out.push(',');
        }
        written += 1;
        let cost = f(q.total_cost).max(1.0);
        let prog = f(q.progress).clamp(0.0, cost);
        let pct = (prog / cost).clamp(0.0, 1.0);
        let _ = write!(
            out,
            "{{\"stateId\":{},\"buildingId\":{},\"targetLevels\":{},\"progress\":{:.2},\"totalCost\":{:.2},\"progressPct\":{:.4},\"fromPrivate\":{}}}",
            q.state_id,
            q.building_id,
            q.target_levels,
            prog,
            cost,
            pct,
            if q.from_private { "true" } else { "false" }
        );
    }
    out.push(']');
}

fn write_event_json(out: &mut String, s: &SimState, e: &crate::state::PendingEvent) {
    if let Some(tpl) = crate::events::find_template(e.kind) {
        let _ = write!(
            out,
            "{{\"eventId\":{},\"countryId\":{},\"kind\":{},\"titleKey\":",
            e.id, e.country_id, e.kind
        );
        push_json_str(out, tpl.title);
        out.push_str(",\"kicker\":");
        push_json_str(out, tpl.kicker);
        out.push_str(",\"prose\":");
        push_json_str(out, tpl.prose);
        out.push_str(",\"theme\":");
        push_json_str(out, tpl.theme);
        out.push_str(",\"category\":");
        push_json_str(out, crate::events::category_for(tpl));
        let _ = write!(
            out,
            ",\"bannerVariant\":{},\"lawCategory\":{},\"targetLaw\":{},\"igId\":{},\"expiresWeek\":{},\"choices\":[",
            crate::events::banner_variant_for(tpl), e.law_category, e.target_law, e.ig_id, e.expires_week
        );
        let (year, _, _) = s.calendar_ymd();
        let ig_name = |id: usize| -> &'static str {
            if year < 1789 {
                match id % 8 {
                    0 => "Landed Nobility",
                    1 => "Mercantile Guilds",
                    2 => "Journeymen Guilds",
                    3 => "Scholars & Jurists",
                    4 => "Burghers & Artisans",
                    5 => "Peasantry",
                    6 => "Royal Officer Corps",
                    _ => "Clergy & Prelates",
                }
            } else {
                match id % 8 {
                    0 => "Landowners",
                    1 => "Industrialists",
                    2 => "Trade Unions",
                    3 => "Intelligentsia",
                    4 => "Petite Bourgeoisie",
                    5 => "Rural Folk",
                    6 => "Armed Forces",
                    _ => "Devout",
                }
            }
        };
        let p_ig = (e.ig_id as usize) % 8;
        let p_name = ig_name(p_ig);

        for (idx, c) in tpl.choices.iter().enumerate() {
            if idx > 0 {
                out.push(',');
            }
            let _ = write!(out, "{{\"choiceIndex\":{},\"label\":", idx);
            push_json_str(out, c.label);
            out.push_str(",\"effectHint\":");
            push_json_str(out, c.hint);
            out.push_str(",\"quote\":");
            push_json_str(out, c.quote);
            out.push_str(",\"effects\":[");
            let ef = c.effect;
            let o_name = ig_name((p_ig + ef.opp_offset as usize) % 8);
            let mut first = true;
            let mut push_ef = |lbl: String, tone: &str| {
                if !first {
                    out.push(',');
                }
                first = false;
                out.push_str("{\"label\":");
                push_json_str(out, &lbl);
                let _ = write!(out, ",\"tone\":\"{}\"}}", tone);
            };
            if ef.treasury.abs() > 0.5 {
                let v = ef.treasury.round() as i64;
                push_ef(
                    format!("Treasury {}£{}", if v >= 0 { "+" } else { "-" }, v.abs()),
                    if v >= 0 { "pos" } else { "warn" },
                );
            }
            if ef.investment_pool.abs() > 0.5 {
                let v = ef.investment_pool.round() as i64;
                push_ef(
                    format!("Investment Pool {}£{}", if v >= 0 { "+" } else { "-" }, v.abs()),
                    if v >= 0 { "pos" } else { "neg" },
                );
            }
            if ef.ig_clout_delta.abs() > 1e-4 {
                push_ef(
                    format!("{} Clout {:+.1}%", p_name, ef.ig_clout_delta * 100.0),
                    "warn",
                );
            }
            if ef.ig_approval.abs() > 1e-4 {
                let pts = (ef.ig_approval * 100.0).round() as i32;
                push_ef(
                    format!("{} Approval {:+}", p_name, pts),
                    if pts >= 0 { "pos" } else { "neg" },
                );
            }
            if (p_ig + ef.opp_offset as usize) % 8 != p_ig && ef.opp_approval.abs() > 1e-4 {
                let pts = (ef.opp_approval * 100.0).round() as i32;
                push_ef(
                    format!("{} Approval {:+}", o_name, pts),
                    if pts >= 0 { "pos" } else { "neg" },
                );
            }
            if ef.legitimacy.abs() > 1e-4 {
                let pts = (ef.legitimacy * 100.0).round() as i32;
                push_ef(
                    format!("Gov. Legitimacy {:+}%", pts),
                    if pts >= 0 { "pos" } else { "neg" },
                );
            }
            if ef.unrest_all.abs() > 1e-4 {
                let pts = (ef.unrest_all * 100.0).round() as i32;
                push_ef(
                    format!("Provincial Unrest {:+}%", pts),
                    if pts <= 0 { "pos" } else { "neg" },
                );
            }
            if ef.authority.abs() > 0.5 {
                let v = ef.authority.round() as i32;
                push_ef(
                    format!("Authority {:+}", v),
                    if v >= 0 { "pos" } else { "neg" },
                );
            }
            if ef.prestige.abs() > 0.5 {
                let v = ef.prestige.round() as i32;
                push_ef(
                    format!("Prestige {:+}", v),
                    if v >= 0 { "pos" } else { "neg" },
                );
            }
            if ef.tech_progress.abs() > 0.5 {
                let v = ef.tech_progress.round() as i32;
                push_ef(
                    format!("Innovation {:+}", v),
                    if v >= 0 { "pos" } else { "neg" },
                );
            }
            if ef.literacy_all.abs() > 1e-4 {
                push_ef(
                    format!("Literacy {:+.1}%", ef.literacy_all * 100.0),
                    if ef.literacy_all >= 0.0 { "pos" } else { "neg" },
                );
            }
            if ef.inflation.abs() > 1e-4 {
                push_ef(
                    format!("Inflation {:+.1}%", ef.inflation * 100.0),
                    if ef.inflation <= 0.0 { "pos" } else { "neg" },
                );
            }
            if ef.leader_loyalty.abs() > 1e-4 {
                let pts = (ef.leader_loyalty * 100.0).round() as i32;
                push_ef(
                    format!("Leader Loyalty {:+}%", pts),
                    if pts >= 0 { "pos" } else { "neg" },
                );
            }
            if ef.leader_stat > 0 {
                let stat = match ef.leader_stat {
                    1 => "Admin",
                    2 => "Economy",
                    3 => "Diplomacy",
                    _ => "Military",
                };
                push_ef(format!("Leader {} +1", stat), "pos");
            }
            out.push_str("]}");
        }
        out.push_str("]}");
        return;
    }

    let (year, _, _) = s.calendar_ymd();
    let c = (e.country_id as usize).min(s.n_countries.saturating_sub(1));
    let gov_law = if c < s.n_countries {
        s.country_laws[SimState::law_idx(c, 0)]
    } else {
        0
    };
    let voting_law = if c < s.n_countries {
        s.country_laws[SimState::law_idx(c, 1)]
    } else {
        0
    };
    let tech = s.country_tech_level.get(c).copied().unwrap_or(0);
    let allows_p = politics::allows_parties(voting_law);
    let early = year < 1789 && tech < 2;

    let (title, c0_l, c0_h, c1_l, c1_h) = match e.kind {
        0 => {
            let t = if !allows_p {
                if gov_law == 0 {
                    "Privy Council Dispute on Reform"
                } else {
                    "Estates Debate on Reform"
                }
            } else if early {
                "Estates Assembly Debate on Reform"
            } else {
                "Parliamentary Debate on Reform"
            };
            (
                t,
                "Force Through",
                "+30% progress, -18 IG approval",
                "Offer Compromise",
                "+15% progress, -£3,000 treasury, +14 approval",
            )
        }
        1 => (
            "Tax Protest in the Provinces",
            "Grant Relief",
            "-£4,400 treasury, -8% unrest",
            "Enforce Collection",
            "+5% unrest, -5 legitimacy",
        ),
        3 => {
            if early {
                (
                    "Artisan Guild Dispute",
                    "Mediate & Grant Stipends",
                    "-£4,400 treasury, -8% unrest",
                    "Enforce Guild Order",
                    "-20 IG approval, +5% unrest",
                )
            } else {
                (
                    "Industrial Labor Strike",
                    "Mediate & Pay Stipends",
                    "-£4,400 treasury, -8% unrest",
                    "Break the Picket",
                    "-20 IG approval, +5% unrest",
                )
            }
        }
        _ => (
            "Merchant Guild Petition",
            "Grant Charter Privileges",
            "+£3,600 investment pool, +15 approval",
            "Levy Extraordinary Fee",
            "+£3,200 treasury, -8 approval",
        ),
    };
    let _ = write!(
        out,
        "{{\"eventId\":{},\"countryId\":{},\"kind\":{},\"titleKey\":",
        e.id, e.country_id, e.kind
    );
    push_json_str(out, title);
    let _ = write!(
        out,
        ",\"lawCategory\":{},\"targetLaw\":{},\"igId\":{},\"expiresWeek\":{},\"choices\":[{{\"choiceIndex\":0,\"label\":",
        e.law_category, e.target_law, e.ig_id, e.expires_week
    );
    push_json_str(out, c0_l);
    out.push_str(",\"effectHint\":");
    push_json_str(out, c0_h);
    out.push_str("},{\"choiceIndex\":1,\"label\":");
    push_json_str(out, c1_l);
    out.push_str(",\"effectHint\":");
    push_json_str(out, c1_h);
    out.push_str("}]}");
}

fn store_json(s: String) -> u32 {
    let bytes = s.into_bytes();
    let len = bytes.len() as u32;
    *LAST_JSON.lock().unwrap() = bytes;
    len
}

// ---- Locked Phase 0 Core Exports ----

#[no_mangle]
pub extern "C" fn sim_alloc(len: usize) -> *mut u8 {
    if len == 0 {
        return std::ptr::null_mut();
    }
    let layout = Layout::from_size_align(len, 8).expect("valid alloc layout");
    unsafe { alloc(layout) }
}

#[no_mangle]
pub extern "C" fn sim_free(ptr: *mut u8, len: usize) {
    if ptr.is_null() || len == 0 {
        return;
    }
    let layout = Layout::from_size_align(len, 8).expect("valid free layout");
    unsafe { dealloc(ptr, layout) }
}

#[no_mangle]
pub extern "C" fn sim_init(n_states: u32, n_countries: u32, seed: u32) -> i32 {
    let mut guard = SIM.lock().unwrap();
    *guard = Some(SimState::new(n_states as usize, n_countries as usize, seed as u64));
    1
}

#[no_mangle]
pub extern "C" fn sim_init_binary(ptr: *const u8, len: usize) -> i32 {
    if ptr.is_null() || len == 0 {
        return 0;
    }
    let slice = unsafe { std::slice::from_raw_parts(ptr, len) };
    match engine::init_from_binary(slice) {
        Ok(st) => {
            *SIM.lock().unwrap() = Some(st);
            *FOCUS_COUNTRY.lock().unwrap() = -1;
            1
        }
        Err(_) => 0,
    }
}

#[no_mangle]
pub extern "C" fn sim_step_week() -> u32 {
    let mut guard = SIM.lock().unwrap();
    if let Some(state) = guard.as_mut() {
        engine::step_week(state);
        state.total_weeks
    } else {
        0
    }
}

#[no_mangle]
pub extern "C" fn sim_apply_command(opcode: i32, arg1: i32, arg2: i32, val: f32) -> i32 {
    let mut guard = SIM.lock().unwrap();
    if let Some(state) = guard.as_mut() {
        engine::apply_command(state, opcode, arg1, arg2, val);
        1
    } else {
        0
    }
}

/// Assigns an automated task mode (`0..=6`) to envoy `slot` (`0..3`) of `country_id`.
#[no_mangle]
pub extern "C" fn sim_set_envoy_task(country_id: u32, slot: u32, task_mode: u32) -> i32 {
    let mut guard = SIM.lock().unwrap();
    if let Some(state) = guard.as_mut() {
        if warfare::set_envoy_task(state, country_id as usize, slot as usize, task_mode.min(6) as u8) {
            state.export_version = state.export_version.wrapping_add(1);
            1
        } else {
            0
        }
    } else {
        0
    }
}

/// Atomically forms a new government coalition from an 8-bit IG bitmask (`1..=255`)
/// and immediately updates `country_legitimacy`.
#[no_mangle]
pub extern "C" fn sim_set_government_coalition(country_id: u32, coalition_mask: u32) -> i32 {
    let mut guard = SIM.lock().unwrap();
    if let Some(state) = guard.as_mut() {
        if politics::set_government_coalition(state, country_id as usize, (coalition_mask & 0xFF) as u8) {
            state.export_version = state.export_version.wrapping_add(1);
            1
        } else {
            0
        }
    } else {
        0
    }
}

/// Sets Bolster (`+1`), Neutral (`0`), or Suppress (`-1`) on an Interest Group (`0..7`).
#[no_mangle]
pub extern "C" fn sim_set_ig_stance(country_id: u32, ig_id: u32, stance: i32) -> i32 {
    let mut guard = SIM.lock().unwrap();
    if let Some(state) = guard.as_mut() {
        if politics::set_ig_stance(state, country_id as usize, ig_id as usize, stance.clamp(-1, 1) as i8) {
            state.export_version = state.export_version.wrapping_add(1);
            1
        } else {
            0
        }
    } else {
        0
    }
}

/// Sets Bolster (`+1`), Neutral (`0`), or Suppress (`-1`) on all member IGs of a Party.
#[no_mangle]
pub extern "C" fn sim_set_party_stance(country_id: u32, party_id: u32, stance: i32) -> i32 {
    let mut guard = SIM.lock().unwrap();
    if let Some(state) = guard.as_mut() {
        if politics::set_party_stance(state, country_id as usize, party_id as usize, stance.clamp(-1, 1) as i8) {
            state.export_version = state.export_version.wrapping_add(1);
            1
        } else {
            0
        }
    } else {
        0
    }
}

/// Sets Bolster (`+1`), Neutral (`0`), or Suppress (`-1`) on a Political Activist movement (`0..5`).
#[no_mangle]
pub extern "C" fn sim_set_activist_stance(country_id: u32, movement_id: u32, stance: i32) -> i32 {
    let mut guard = SIM.lock().unwrap();
    if let Some(state) = guard.as_mut() {
        if politics::set_activist_stance(state, country_id as usize, movement_id as usize, stance.clamp(-1, 1) as i8) {
            state.export_version = state.export_version.wrapping_add(1);
            1
        } else {
            0
        }
    } else {
        0
    }
}

/// Sets active State Decree (`0..=5`) for an owned state.
#[no_mangle]
pub extern "C" fn sim_set_state_decree(state_id: u32, country_id: u32, decree_id: u32) -> i32 {
    let mut guard = SIM.lock().unwrap();
    if let Some(state) = guard.as_mut() {
        engine::apply_command(
            state,
            engine::OP_SET_STATE_DECREE,
            state_id as i32,
            country_id as i32,
            decree_id as f32,
        );
        1
    } else {
        0
    }
}

/// Toggles coastal Free Port status (`0` or `1`) on an owned coastal state.
#[no_mangle]
pub extern "C" fn sim_set_free_port(state_id: u32, country_id: u32, enabled: u32) -> i32 {
    let mut guard = SIM.lock().unwrap();
    if let Some(state) = guard.as_mut() {
        engine::apply_command(
            state,
            engine::OP_SET_FREE_PORT,
            state_id as i32,
            country_id as i32,
            if enabled != 0 { 1.0 } else { 0.0 },
        );
        1
    } else {
        0
    }
}

/// Sets a national Institution level (`inst_id: 0..=4`, `level: 0..=5`) for `country_id`.
#[no_mangle]
pub extern "C" fn sim_set_institution_level(country_id: u32, inst_id: u32, level: u32) -> i32 {
    let mut guard = SIM.lock().unwrap();
    if let Some(state) = guard.as_mut() {
        engine::apply_command(
            state,
            engine::OP_SET_INSTITUTION_LEVEL,
            country_id as i32,
            inst_id as i32,
            level as f32,
        );
        1
    } else {
        0
    }
}

/// Sets theater supply priority (`0=Normal, 1=High, 2=Economy`) and commander index (`0..=4`).
#[no_mangle]
pub extern "C" fn sim_set_theater_meta(theater_id: u32, priority: u32, general_idx: u32) -> i32 {
    let mut guard = SIM.lock().unwrap();
    if let Some(state) = guard.as_mut() {
        engine::apply_command(
            state,
            engine::OP_SET_THEATER_META,
            theater_id as i32,
            priority as i32,
            general_idx as f32,
        );
        1
    } else {
        0
    }
}

#[no_mangle]
pub extern "C" fn sim_offer_peace_deal(
    war_id: u32,
    from_country_id: u32,
    term_flags: u32,
    states_ptr: *const u16,
    states_len: u32,
) -> i32 {
    let mut ceded: [u16; warfare::PEACE_ABSOLUTE_MAX_STATES] = [0; warfare::PEACE_ABSOLUTE_MAX_STATES];
    let n = states_len as usize;
    if n > warfare::PEACE_ABSOLUTE_MAX_STATES {
        return 0;
    }
    if n > 0 {
        if states_ptr.is_null() {
            return 0;
        }
        let slice = unsafe { std::slice::from_raw_parts(states_ptr, n) };
        ceded[..n].copy_from_slice(slice);
    }
    let mut guard = SIM.lock().unwrap();
    let Some(state) = guard.as_mut() else {
        return 0;
    };
    if warfare::offer_peace_deal(state, war_id, from_country_id as u16, term_flags, &ceded[..n]) {
        state.export_version = state.export_version.wrapping_add(1);
        1
    } else {
        0
    }
}

/// Registers (additively) a Historical Monument's gameplay buffs on `state_id`.
/// Values are fractional modifiers (e.g. `0.12` = `+12%`).
#[no_mangle]
pub extern "C" fn sim_register_state_monument(
    state_id: u32,
    prestige_pct: f32,
    research_pct: f32,
    authority_pct: f32,
    trade_pct: f32,
    mil_quality_pct: f32,
    state_gdp_pct: f32,
    defense_pct: f32,
) -> i32 {
    let mut guard = SIM.lock().unwrap();
    if let Some(state) = guard.as_mut() {
        if state.register_state_monument(
            state_id as usize,
            prestige_pct,
            research_pct,
            authority_pct,
            trade_pct,
            mil_quality_pct,
            state_gdp_pct,
            defense_pct,
            0.0,
        ) {
            1
        } else {
            0
        }
    } else {
        0
    }
}

/// Extended monument registration including `literacy_gain` (additive per state).
#[no_mangle]
pub extern "C" fn sim_register_state_monument_ext(
    state_id: u32,
    prestige_pct: f32,
    research_pct: f32,
    authority_pct: f32,
    trade_pct: f32,
    mil_quality_pct: f32,
    state_gdp_pct: f32,
    defense_pct: f32,
    literacy_gain: f32,
) -> i32 {
    let mut guard = SIM.lock().unwrap();
    if let Some(state) = guard.as_mut() {
        if state.register_state_monument(
            state_id as usize,
            prestige_pct,
            research_pct,
            authority_pct,
            trade_pct,
            mil_quality_pct,
            state_gdp_pct,
            defense_pct,
            literacy_gain,
        ) {
            1
        } else {
            0
        }
    } else {
        0
    }
}

#[no_mangle]
pub extern "C" fn sim_total_weeks() -> u32 {
    let guard = SIM.lock().unwrap();
    guard.as_ref().map_or(0, |s| s.total_weeks)
}

#[no_mangle]
pub extern "C" fn sim_state_count() -> u32 {
    let guard = SIM.lock().unwrap();
    guard.as_ref().map_or(0, |s| s.n_states as u32)
}

#[no_mangle]
pub extern "C" fn sim_country_count() -> u32 {
    let guard = SIM.lock().unwrap();
    guard.as_ref().map_or(0, |s| s.n_countries as u32)
}

#[no_mangle]
pub extern "C" fn sim_export_version() -> u32 {
    let guard = SIM.lock().unwrap();
    guard.as_ref().map_or(0, |s| s.export_version)
}

#[no_mangle]
pub extern "C" fn sim_set_focus_country(country_id: i32) {
    *FOCUS_COUNTRY.lock().unwrap() = country_id;
}

#[no_mangle]
pub extern "C" fn sim_fill_map_mode(mode: i32) -> u32 {
    let mut guard = SIM.lock().unwrap();
    if let Some(state) = guard.as_mut() {
        let fc_raw = *FOCUS_COUNTRY.lock().unwrap();
        let focus = if fc_raw >= 0 && (fc_raw as usize) < state.n_countries {
            fc_raw as usize
        } else {
            state.player_country_id as usize
        };
        let (mn, mx) = engine::fill_map_mode_metric_for(state, mode, focus);
        *LAST_METRIC_MIN.lock().unwrap() = mn;
        *LAST_METRIC_MAX.lock().unwrap() = mx;
        state.export_metric.len() as u32
    } else {
        0
    }
}

#[no_mangle]
pub extern "C" fn sim_metric_min() -> f32 {
    *LAST_METRIC_MIN.lock().unwrap()
}

#[no_mangle]
pub extern "C" fn sim_metric_max() -> f32 {
    *LAST_METRIC_MAX.lock().unwrap()
}

#[no_mangle]
pub extern "C" fn sim_fill_lens(lens_kind: u32, param_id: u32, country_id: u32) -> i32 {
    let mut guard = SIM.lock().unwrap();
    if let Some(state) = guard.as_mut() {
        let (mn, mx) = engine::fill_lens(state, lens_kind, param_id, country_id);
        *LAST_LENS_MIN.lock().unwrap() = mn;
        *LAST_LENS_MAX.lock().unwrap() = mx;
        state.export_lens.len() as i32
    } else {
        0
    }
}

#[no_mangle]
pub extern "C" fn sim_lens_ptr() -> *const f32 {
    let guard = SIM.lock().unwrap();
    guard
        .as_ref()
        .map_or(std::ptr::null(), |s| s.export_lens.as_ptr())
}

#[no_mangle]
pub extern "C" fn sim_lens_elig_ptr() -> *const u8 {
    let guard = SIM.lock().unwrap();
    guard
        .as_ref()
        .map_or(std::ptr::null(), |s| s.export_lens_elig.as_ptr())
}

#[no_mangle]
pub extern "C" fn sim_lens_min() -> f32 {
    *LAST_LENS_MIN.lock().unwrap()
}

#[no_mangle]
pub extern "C" fn sim_lens_max() -> f32 {
    *LAST_LENS_MAX.lock().unwrap()
}

#[no_mangle]
pub extern "C" fn sim_owners_ptr() -> *const i32 {
    let guard = SIM.lock().unwrap();
    guard
        .as_ref()
        .map_or(std::ptr::null(), |s| s.state_owner.as_ptr())
}

#[no_mangle]
pub extern "C" fn sim_metric_ptr() -> *const f32 {
    let guard = SIM.lock().unwrap();
    guard
        .as_ref()
        .map_or(std::ptr::null(), |s| s.export_metric.as_ptr())
}

#[no_mangle]
pub extern "C" fn sim_arcs_ptr() -> *const f32 {
    let guard = SIM.lock().unwrap();
    guard
        .as_ref()
        .map_or(std::ptr::null(), |s| s.export_arcs.as_ptr())
}

#[no_mangle]
pub extern "C" fn sim_arcs_len() -> u32 {
    let guard = SIM.lock().unwrap();
    guard.as_ref().map_or(0, |s| s.export_arcs.len() as u32)
}

#[no_mangle]
pub extern "C" fn sim_rail_edges_ptr() -> *const f32 {
    let guard = SIM.lock().unwrap();
    guard
        .as_ref()
        .map_or(std::ptr::null(), |s| s.export_rail_edges.as_ptr())
}

#[no_mangle]
pub extern "C" fn sim_rail_edges_len() -> u32 {
    let guard = SIM.lock().unwrap();
    guard
        .as_ref()
        .map_or(0, |s| s.export_rail_edges.len() as u32)
}

#[no_mangle]
pub extern "C" fn sim_save() -> u32 {
    let guard = SIM.lock().unwrap();
    let Some(state) = guard.as_ref() else {
        return 0;
    };
    let bytes = engine::save_full_bytes(state);
    let len = bytes.len() as u32;
    *LAST_SAVE.lock().unwrap() = bytes;
    len
}

#[no_mangle]
pub extern "C" fn sim_last_save_ptr() -> *const u8 {
    let guard = LAST_SAVE.lock().unwrap();
    guard.as_ptr()
}

#[no_mangle]
pub extern "C" fn sim_load(ptr: *const u8, len: usize) -> i32 {
    if ptr.is_null() || len == 0 {
        return 0;
    }
    let slice = unsafe { std::slice::from_raw_parts(ptr, len) };
    let mut guard = SIM.lock().unwrap();
    if let Some(state) = guard.as_mut() {
        if engine::load_full_bytes(state, slice).is_ok() { 1 } else { 0 }
    } else {
        0
    }
}

#[no_mangle]
pub extern "C" fn sim_get_player_country_id() -> u32 {
    let guard = SIM.lock().unwrap();
    guard.as_ref().map_or(0, |s| s.player_country_id as u32)
}

#[no_mangle]
pub extern "C" fn sim_get_start_year() -> u32 {
    let guard = SIM.lock().unwrap();
    guard.as_ref().map_or(1667, |s| s.start_year as u32)
}

// ---- JSON Query Exports ----

#[no_mangle]
pub extern "C" fn sim_last_json_ptr() -> *const u8 {
    let guard = LAST_JSON.lock().unwrap();
    guard.as_ptr()
}

#[no_mangle]
pub extern "C" fn sim_get_snapshot_json(country_id: u32) -> u32 {
    let guard = SIM.lock().unwrap();
    let Some(s) = guard.as_ref() else {
        return 0;
    };
    let c = (country_id as usize).min(s.n_countries.saturating_sub(1));
    let (year, month, day) = s.calendar_ymd();
    let mut out = String::with_capacity(2560);

    let income = f(s.country_income[c]);
    let expense = f(s.country_expense[c]);
    let reserve_cap = f(crate::budget::gold_reserve_cap(s, c));
    let econ_law = s.country_laws[SimState::law_idx(c, 2)];
    let trade_law = s.country_laws[SimState::law_idx(c, 3)];
    let is_cmd_econ = crate::catalog::is_command_economy(econ_law);
    let is_autarky = is_cmd_econ && trade_law == 0;
    let fx_res = f(s.country_fx_reserve.get(c).copied().unwrap_or(0.0));
    let fx_net = f(s.country_fx_weekly_net.get(c).copied().unwrap_or(0.0));
    let plan_mat_cov = f(s.country_plan_mat_cov.get(c).copied().unwrap_or(1.0));
    let _ = write!(
        out,
        "{{\"clock\":{{\"totalWeeks\":{},\"year\":{},\"month\":{},\"day\":{},\"paused\":false,\"speed\":1}},\"playerCountryId\":{},\"country\":{{\"countryId\":{},\"treasury\":{:.2},\"goldReserveCap\":{:.2},\"isCommandEconomy\":{},\"isAutarky\":{},\"fxReserve\":{:.2},\"fxWeeklyNet\":{:.2},\"planMaterialCoverage\":{:.3},\"debt\":{:.2},\"creditLimit\":{:.2},\"interestRate\":{:.4},\"weeklyIncome\":{:.2},\"weeklyExpense\":{:.2},\"weeklyBalance\":{:.2},\"gdp\":{:.2},\"population\":{:.0},\"sol\":{:.2},\"literacy\":{:.4},\"avgMarketAccess\":{:.4},\"legitimacy\":{:.4},\"authority\":{:.1},\"bureaucracy\":{:.1},\"innovation\":{:.2},\"techLevel\":{},\"techProgress\":{:.2},\"prestige\":{:.1},\"inflation\":{:.4},\"investmentPool\":{:.2},\"constructionPoints\":{:.2},\"militaryPower\":{:.2},\"taxRate\":{:.3},\"tariffLevel\":{:.3},\"laws\":[",
        s.total_weeks, year, month, day, s.player_country_id, c,
        f(s.country_treasury[c]), reserve_cap,
        if is_cmd_econ { "true" } else { "false" },
        if is_autarky { "true" } else { "false" },
        fx_res, fx_net, plan_mat_cov,
        f(s.country_debt[c]), f(s.country_credit_limit[c]),
        f(s.country_interest_rate[c]), income, expense, income - expense,
        f(s.country_gdp[c]), f(s.country_pop[c]), f(s.country_sol[c]),
        f(s.country_literacy[c]), f(s.country_avg_access[c]),
        f(s.country_legitimacy[c]), f(s.country_authority[c]),
        f(s.country_bureaucracy[c]), f(s.country_innovation[c]),
        s.country_tech_level[c], f(s.country_tech_progress[c]),
        f(s.country_prestige[c]), f(s.country_inflation[c]),
        f(s.country_investment_pool[c]), f(s.country_construction_pts[c]),
        f(s.country_military_power[c]), f(s.country_tax_rate[c]),
        f(s.country_tariff_level[c]),
    );
    for cat in 0..LAW_CATEGORY_COUNT {
        if cat > 0 { out.push(','); }
        let _ = write!(out, "{}", s.country_laws[SimState::law_idx(c, cat)]);
    }
    out.push_str("],\"activeEnactment\":");
    let en = s.country_enactments[c];
    if en.active {
        let _ = write!(
            out,
            "{{\"category\":{},\"targetLaw\":{},\"progress\":{:.3},\"chance\":{:.3}}}",
            en.category, en.target_law, f(en.progress), f(en.chance)
        );
    } else {
        out.push_str("null");
    }
    let (base_tax, tax_waste_pct, admin_eff, eff_tax, tariff_inc, int_cost) =
        crate::budget::tax_breakdown(s, c);
    let (debt_gdp, base_rate, bank_red, min_red, turmoil_prem, eff_apr) =
        crate::budget::credit_breakdown(s, c);
    let _ = write!(
        out,
        ",\"taxBreakdown\":{{\"baseTax\":{:.2},\"taxWastePct\":{:.4},\"adminEfficiency\":{:.4},\"effectiveTax\":{:.2},\"tariffIncome\":{:.2},\"interestCost\":{:.2}}},\"creditBreakdown\":{{\"debtToGdp\":{:.4},\"baseRate\":{:.4},\"bankReduction\":{:.4},\"ministerReduction\":{:.4},\"turmoilPremium\":{:.4},\"effectiveApr\":{:.4}}},",
        f(base_tax), f(tax_waste_pct), f(admin_eff), f(eff_tax), f(tariff_inc), f(int_cost),
        f(debt_gdp), f(base_rate), f(bank_red), f(min_red), f(turmoil_prem), f(eff_apr)
    );
    write_legitimacy_breakdown_json(&mut out, s, c);
    out.push(',');
    write_envoys_json(&mut out, s, c);
    out.push(',');
    write_construction_queue_json(&mut out, s, c);
    out.push_str("},\"countriesCompact\":[");
    for ci in 0..s.n_countries {
        if ci > 0 { out.push(','); }
        let _ = write!(
            out,
            "{{\"countryId\":{},\"gdp\":{:.1},\"treasury\":{:.1},\"population\":{:.0},\"militaryPower\":{:.1},\"prestige\":{:.1}}}",
            ci, f(s.country_gdp[ci]), f(s.country_treasury[ci]),
            f(s.country_pop[ci]), f(s.country_military_power[ci]), f(s.country_prestige[ci])
        );
    }
    out.push_str("],\"notifications\":[");
    let start = s.notifications.len().saturating_sub(12);
    for (i, n) in s.notifications[start..].iter().enumerate() {
        if i > 0 { out.push(','); }
        let sev = match n.severity { 2 => "alert", 1 => "warn", _ => "info" };
        let _ = write!(
            out,
            "{{\"id\":{},\"week\":{},\"severity\":\"{}\",\"code\":{},\"countryId\":{},\"stateId\":{}}}",
            n.id, n.week, sev, n.code, n.country_id, n.state_id
        );
    }
    out.push_str("],\"occupiedStateIds\":[");
    let mut first_occ = true;
    for (sid, &occ) in s.state_occupied_by.iter().enumerate() {
        if occ >= 0 {
            if !first_occ { out.push(','); }
            first_occ = false;
            let _ = write!(out, "{}", sid);
        }
    }
    out.push_str("]}");
    store_json(out)
}

#[no_mangle]
pub extern "C" fn sim_get_country_profile_json(country_id: u32) -> u32 {
    let guard = SIM.lock().unwrap();
    let Some(s) = guard.as_ref() else {
        return 0;
    };
    let nc = s.n_countries;
    if nc == 0 {
        return 0;
    }
    let c = (country_id as usize).min(nc - 1);
    let cu = c as u16;
    let cid = c as i32;

    // Count owned states and compute canonical unified army size (identical to War Room).
    let mut state_count = 0u32;
    for sid in 0..s.n_states {
        if s.state_owner[sid] == cid {
            state_count += 1;
        }
    }
    let mil_power = f(s.country_military_power[c]);
    let (army_troops, regiments) = warfare::country_army_troops(s, c);

    // 1-indexed Great Power rank by composite prestige + GDP
    let my_score = f(s.country_prestige[c]) + f(s.country_gdp[c]) * 0.004;
    let mut rank = 1u32;
    for other in 0..nc {
        if other == c {
            continue;
        }
        let sc = f(s.country_prestige[other]) + f(s.country_gdp[other]) * 0.004;
        if sc > my_score || ((sc - my_score).abs() < 1e-4 && other < c) {
            rank += 1;
        }
    }

    let gdp = f(s.country_gdp[c]);
    let pop = f(s.country_pop[c]).max(1.0);
    let gdp_pc = (gdp / pop) * crate::economy::GDP_PER_CAP_ANNUAL_SCALE;

    // Resolve ruler from cabinet slot 0
    let ruler_lid = s.country_cabinet[c][0];
    let (ruler_name, ruler_seed, ruler_age, ruler_ideology) =
        if let Some(l) = s.leaders.iter().find(|x| x.id as i32 == ruler_lid && x.alive) {
            (
                country_leader_name(s, c, l.name_seed),
                l.name_seed,
                l.age,
                l.personal_ideology.min((PERSONAL_IDEOLOGY_COUNT - 1) as u8),
            )
        } else {
            let fseed = ((c as u32 + 1) * 521) ^ 0x2B91;
            (
                country_leader_name(s, c, fseed),
                fseed,
                46,
                leaders::roll_personal_ideology_for_ig(0, fseed),
            )
        };

    // Sort all 8 IGs by clout descending
    let mut ig_rows: [(usize, f32, bool, f32); IG_COUNT] = [(0, 0.0, false, 0.0); IG_COUNT];
    for ig in 0..IG_COUNT {
        let idx = SimState::ig_idx(c, ig);
        ig_rows[ig] = (
            ig,
            f(s.ig_clout[idx]),
            s.ig_in_gov[idx] != 0,
            f(s.ig_approval[idx]),
        );
    }
    ig_rows.sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap_or(std::cmp::Ordering::Equal));

    let opinion_of_player = if c == s.player_country_id as usize {
        100.0
    } else {
        f(warfare::get_relation(s, c, s.player_country_id as usize))
    };

    let reserve_cap = f(crate::budget::gold_reserve_cap(s, c));
    let mut out = String::with_capacity(2048);
    let _ = write!(
        out,
        "{{\"countryId\":{},\"treasury\":{:.2},\"goldReserveCap\":{:.2},\"debt\":{:.2},\"weeklyIncome\":{:.2},\"weeklyExpense\":{:.2},\"gdp\":{:.2},\"gdpPerCapita\":{:.3},\"population\":{:.0},\"avgSol\":{:.2},\"literacy\":{:.4},\"prestige\":{:.1},\"rank\":{},\"militaryPower\":{:.2},\"armyTroops\":{},\"regiments\":{},\"stateCount\":{},\"legitimacy\":{:.4},\"techLevel\":{},\"rulerName\":",
        c,
        f(s.country_treasury[c]),
        reserve_cap,
        f(s.country_debt[c]),
        f(s.country_income[c]),
        f(s.country_expense[c]),
        gdp,
        f(gdp_pc),
        f(s.country_pop[c]),
        f(s.country_sol[c]),
        f(s.country_literacy[c]),
        f(s.country_prestige[c]),
        rank,
        mil_power,
        army_troops,
        regiments,
        state_count,
        f(s.country_legitimacy[c]),
        s.country_tech_level[c],
    );
    push_json_str(&mut out, &ruler_name);
    let _ = write!(
        out,
        ",\"rulerNameSeed\":{},\"rulerAge\":{},\"rulerIdeologyId\":{},\"opinionOfPlayer\":{:.1},\"laws\":[",
        ruler_seed, ruler_age, ruler_ideology, opinion_of_player
    );
    for cat in 0..LAW_CATEGORY_COUNT {
        if cat > 0 { out.push(','); }
        let _ = write!(out, "{}", s.country_laws[SimState::law_idx(c, cat)]);
    }
    out.push_str("],\"igs\":[");
    for (i, &(ig, cl, in_gov, app)) in ig_rows.iter().enumerate() {
        if i > 0 { out.push(','); }
        let _ = write!(
            out,
            "{{\"igId\":{},\"clout\":{:.4},\"inGovernment\":{},\"approval\":{:.4}}}",
            ig,
            cl,
            if in_gov { "true" } else { "false" },
            app
        );
    }
    out.push_str("],\"allies\":[");
    let mut first_a = true;
    for other in 0..nc {
        if other == c { continue; }
        let ou = other as u16;
        if trade::has_agreement(s, cu, ou, AgreementKind::Alliance)
            || trade::has_agreement(s, cu, ou, AgreementKind::DefensivePact)
        {
            if !first_a { out.push(','); }
            first_a = false;
            let _ = write!(out, "{}", other);
        }
    }
    out.push_str("],\"rivals\":[");
    let mut first_r = true;
    for other in 0..nc {
        if other == c { continue; }
        if warfare::is_rival(s, c, other) {
            if !first_r { out.push(','); }
            first_r = false;
            let _ = write!(out, "{}", other);
        }
    }
    out.push_str("],\"atWarWith\":[");
    let mut first_w = true;
    for other in 0..nc {
        if other == c { continue; }
        if warfare::are_countries_at_war(s, cu, other as u16) {
            if !first_w { out.push(','); }
            first_w = false;
            let _ = write!(out, "{}", other);
        }
    }
    out.push_str("]}");
    store_json(out)
}

#[no_mangle]
pub extern "C" fn sim_get_state_inspector_json(state_id: u32) -> u32 {
    let guard = SIM.lock().unwrap();
    let Some(s) = guard.as_ref() else {
        return 0;
    };
    let sid = (state_id as usize).min(s.n_states.saturating_sub(1));
    let pop = f(s.state_pop_total[sid]).max(1.0);
    let gdp = f(s.state_gdp[sid]);
    let gdp_pc = crate::economy::state_gdp_per_capita(s, sid);
    let factors = engine::compute_state_richness(s, sid);
    let q_len = s.construction_queue.iter().filter(|q| q.state_id as usize == sid).count();

    let mut out = String::with_capacity(4096);
    let _ = write!(
        out,
        "{{\"stateId\":{},\"ownerId\":{},\"terrain\":\"{}\",\"coastal\":{},\"harborQuality\":{:.3},\"riverId\":{},\"population\":{:.0},\"gdp\":{:.2},\"gdpPerCapita\":{:.3},\"sol\":{:.2},\"literacy\":{:.4},\"marketAccess\":{:.4},\"infrastructure\":{:.2},\"infrastructureUsed\":{:.2},\"control\":{:.4},\"proximity\":{:.4},\"unrest\":{:.4},\"constructionQueueLen\":{},\"richness\":{{\"gdpPerCapita\":{:.3},\"factors\":[",
        sid,
        s.state_owner[sid],
        terrain_key(s.state_terrain[sid]),
        if s.state_coastal[sid] != 0 { "true" } else { "false" },
        f(s.state_harbor[sid]),
        if s.state_river[sid] != 0 { "true" } else { "false" },
        pop, gdp, gdp_pc,
        f(s.state_avg_sol[sid]), f(s.state_avg_lit[sid]),
        f(s.state_market_access[sid]), f(s.state_infra[sid]),
        f(s.state_infra_used[sid]), f(s.state_control[sid]),
        f(s.state_proximity[sid]),
        f(s.state_unrest[sid]), q_len, gdp_pc,
    );
    for (i, (label, val, share)) in factors.iter().enumerate() {
        if i > 0 { out.push(','); }
        out.push_str("{\"label\":");
        push_json_str(&mut out, label);
        let _ = write!(out, ",\"value\":{:.2},\"share\":{:.4}}}", f(*val), f(*share));
    }
    out.push_str("]},\"buildings\":[");
    for b in 0..BUILDING_COUNT {
        if b > 0 { out.push(','); }
        let idx = SimState::bld_idx(sid, b);
        let lvl = f(s.bld_level[idx]);
        let emp = if lvl > 0.0 { f(s.bld_occupancy[idx]).clamp(0.0, 1.0) } else { 0.0 };
        let own_a = f(s.bld_own_aristocracy[idx]);
        let own_m = f(s.bld_own_merchants[idx]);
        let own_c = f(s.bld_own_capitalists[idx]);
        let own_s = f(s.bld_own_state[idx]);
        let own_f = f(s.bld_own_foreign[idx]);
        let fc = s.bld_foreign_country[idx];
        let _ = write!(
            out,
            "{{\"buildingId\":{},\"level\":{:.2},\"activePm\":{},\"employmentRatio\":{:.3},\"profitWeekly\":{:.2},\"occupancy\":{:.3},\"locked\":{},\"ownership\":{{\"aristocracy\":{:.3},\"merchants\":{:.3},\"capitalists\":{:.3},\"state\":{:.3},\"foreign\":{:.3},\"foreignCountryId\":",
            b, lvl, s.bld_pm[idx], emp, f(s.bld_profit[idx]), emp,
            if s.bld_locked[idx] != 0 { "true" } else { "false" },
            own_a, own_m, own_c, own_s, own_f
        );
        if fc != u16::MAX && (fc as usize) < s.n_countries && own_f > 0.002 {
            let _ = write!(out, "{}}}}}", fc);
        } else {
            out.push_str("null}}");
        }
    }
    out.push_str("],\"pops\":[");
    for p in 0..PROFESSION_COUNT {
        if p > 0 { out.push(','); }
        let idx = SimState::pop_idx(sid, p);
        let _ = write!(
            out,
            "{{\"professionId\":{},\"population\":{:.0},\"wage\":{:.2},\"sol\":{:.2},\"literacy\":{:.4},\"unrest\":{:.4}}}",
            p, f(s.pop_count[idx]), f(s.pop_wage[idx]), f(s.pop_sol[idx]),
            f(s.pop_literacy[idx]), f(s.pop_unrest[idx])
        );
    }
    let (issue_code, sug_bld, mb_access, mb_infra, mb_qual) =
        crate::economy::state_market_bottleneck(s, sid);
    let issue_str = match issue_code {
        1 => "low_infrastructure",
        2 => "isolated_market",
        3 => "low_qualifications",
        4 => "input_shortage",
        5 => "war_devastation",
        _ => "balanced",
    };
    let _ = write!(
        out,
        "],\"marketBottleneck\":{{\"primaryIssue\":\"{}\",\"suggestedBuildingId\":{},\"marketAccess\":{:.4},\"infraBalance\":{:.2},\"qualRatio\":{:.4}}},\"decreeId\":{},\"freePort\":{},\"controlBreakdown\":[",
        issue_str,
        sug_bld,
        f(mb_access),
        f(mb_infra),
        f(mb_qual),
        s.state_decree[sid],
        if s.state_free_port[sid] != 0 { "true" } else { "false" }
    );
    let ctrl_rows = crate::logistics::state_control_breakdown(s, sid);
    for (ci, (label, delta)) in ctrl_rows.iter().enumerate() {
        if ci > 0 { out.push(','); }
        out.push_str("{\"label\":");
        push_json_str(&mut out, label);
        let _ = write!(out, ",\"delta\":{:.4}}}", f(*delta));
    }
    out.push_str("],\"unrestDrivers\":[");
    let owner_i32 = s.state_owner[sid];
    let owner_u = if owner_i32 >= 0 && (owner_i32 as usize) < s.n_countries {
        owner_i32 as usize
    } else {
        0
    };
    let mut u_rows: Vec<(&'static str, f32)> = Vec::new();
    let tax_pain = (s.country_tax_rate[owner_u] - 0.26).max(0.0) * 0.45;
    if tax_pain > 0.002 {
        u_rows.push(("Tax Burden", tax_pain));
    }
    let dev = f(s.state_devastation[sid]);
    if dev > 0.01 {
        u_rows.push(("War Devastation", dev * 0.45));
    }
    let avg_sol = f(s.state_avg_sol[sid]);
    if avg_sol < 8.0 {
        u_rows.push(("Low Standard of Living", (8.0 - avg_sol) * 0.03));
    } else {
        u_rows.push(("Living Standards", -((avg_sol - 8.0) * 0.015).min(0.12)));
    }
    if s.state_decree[sid] == 3 {
        u_rows.push(("Martial Law Decree", -0.12));
    } else if s.state_decree[sid] == 5 {
        u_rows.push(("Tax Relief Decree", -0.08));
    }
    let police_lvl = s.country_institutions[owner_u][2];
    if police_lvl > 0 {
        u_rows.push(("Policing Institution", -(police_lvl as f32) * 0.025));
    }
    for (ui, (label, delta)) in u_rows.iter().enumerate() {
        if ui > 0 { out.push(','); }
        out.push_str("{\"label\":");
        push_json_str(&mut out, label);
        let _ = write!(out, ",\"delta\":{:.4}}}", f(*delta));
    }
    out.push_str("],\"topExpensiveGoods\":[");
    let gmask = s.country_good_mask[owner_u];
    let mut prem_list: Vec<(usize, f32)> = Vec::with_capacity(GOOD_COUNT);
    for g in 0..GOOD_COUNT {
        if (gmask & (1u128 << g)) == 0 {
            continue;
        }
        let p = f(s.mkt_price[SimState::mkt_idx(owner_u, g)]);
        let bp = GOODS[g].base_price.max(0.1);
        let prem = ((p / bp) - 1.0) * 100.0;
        prem_list.push((g, prem));
    }
    prem_list.sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap_or(std::cmp::Ordering::Equal));
    for (gi, &(g, prem)) in prem_list.iter().take(3).enumerate() {
        if gi > 0 { out.push(','); }
        let gname = good_title_case(GOODS[g].key);
        let _ = write!(out, "{{\"goodId\":{},\"name\":", g);
        push_json_str(&mut out, &gname);
        let _ = write!(out, ",\"premiumPct\":{:.1}}}", f(prem));
    }
    out.push_str("]}");
    store_json(out)
}

#[no_mangle]
pub extern "C" fn sim_get_market_json(country_id: u32) -> u32 {
    let guard = SIM.lock().unwrap();
    let Some(s) = guard.as_ref() else {
        return 0;
    };
    let c = (country_id as usize).min(s.n_countries.saturating_sub(1));
    let mut out = String::with_capacity(2048);
    let _ = write!(
        out,
        "{{\"countryId\":{},\"avgMarketAccess\":{:.4},\"avgShipCost\":{:.3},\"goods\":[",
        c, f(s.country_avg_access[c]), f(s.country_ship_cost[c])
    );
    let gmask = s.country_good_mask[c];
    for g in 0..GOOD_COUNT {
        if g > 0 { out.push(','); }
        let idx = SimState::mkt_idx(c, g);
        let sup = f(s.mkt_supply[idx]);
        let dem = f(s.mkt_demand[idx]);
        let active = (gmask & (1u128 << g)) != 0;
        let exp_t = if idx < s.mkt_export_tariff.len() { f(s.mkt_export_tariff[idx]) } else { 0.0 };
        let _ = write!(
            out,
            "{{\"goodId\":{},\"category\":{},\"basket\":{},\"active\":{},\"supply\":{:.2},\"demand\":{:.2},\"price\":{:.2},\"basePrice\":{:.2},\"balance\":{:.2},\"stockpile\":{:.2},\"tariff\":{:.3},\"exportTariff\":{:.3},\"consumptionTax\":{:.3},\"imported\":{:.2},\"exported\":{:.2}}}",
            g, GOODS[g].category, GOODS[g].basket, if active { "true" } else { "false" },
            sup, dem, f(s.mkt_price[idx]), GOODS[g].base_price,
            sup - dem, f(s.mkt_stockpile[idx]), f(s.mkt_tariff[idx]),
            exp_t, f(s.mkt_consumption_tax[idx]), f(s.mkt_imported[idx]), f(s.mkt_exported[idx])
        );
    }
    out.push_str("],\"routes\":[");
    let mut first = true;
    for r in &s.trade_routes {
        if !r.active { continue; }
        if !first { out.push(','); }
        first = false;
        let locked = s.locked_routes.contains(&r.id);
        let fc = r.from_country as usize;
        let tc = r.to_country as usize;
        let g = r.good_id as usize;
        let src_p = if fc < s.n_countries && g < GOOD_COUNT {
            f(s.mkt_price[SimState::mkt_idx(fc, g)])
        } else {
            0.0
        };
        let dst_p = if tc < s.n_countries && g < GOOD_COUNT {
            f(s.mkt_price[SimState::mkt_idx(tc, g)])
        } else {
            0.0
        };
        let (_, ship_c, unit_tar) = trade::trade_route_margin(s, fc, tc, g);
        let _ = write!(
            out,
            "{{\"routeId\":{},\"fromCountryId\":{},\"toCountryId\":{},\"goodId\":{},\"volume\":{:.2},\"profit\":{:.2},\"tariffPaid\":{:.2},\"srcPrice\":{:.2},\"dstPrice\":{:.2},\"shipCost\":{:.2},\"unitTariff\":{:.2},\"active\":true,\"embargoed\":{},\"locked\":{}}}",
            r.id, r.from_country, r.to_country, r.good_id,
            f(r.volume), f(r.profit), f(r.tariff_paid),
            src_p, dst_p, f(ship_c), f(unit_tar),
            if r.embargoed { "true" } else { "false" },
            if locked { "true" } else { "false" }
        );
    }
    out.push_str("]}");
    store_json(out)
}

#[no_mangle]
pub extern "C" fn sim_get_politics_json(country_id: u32) -> u32 {
    let guard = SIM.lock().unwrap();
    let Some(s) = guard.as_ref() else {
        return 0;
    };
    let c = (country_id as usize).min(s.n_countries.saturating_sub(1));
    let (year, _, _) = s.calendar_ymd();
    let voting_law = s.country_laws[SimState::law_idx(c, 1)];
    let allows_p = politics::allows_parties(voting_law);
    let mut out = String::with_capacity(4096);
    let _ = write!(
        out,
        "{{\"countryId\":{},\"legitimacy\":{:.4},\"allowsParties\":{},",
        c,
        f(s.country_legitimacy[c]),
        if allows_p { "true" } else { "false" }
    );
    write_legitimacy_breakdown_json(&mut out, s, c);
    out.push_str(",\"laws\":[");
    for cat in 0..LAW_CATEGORY_COUNT {
        if cat > 0 { out.push(','); }
        let _ = write!(out, "{}", s.country_laws[SimState::law_idx(c, cat)]);
    }
    let inst = s.country_institutions[c];
    let _ = write!(
        out,
        "],\"institutions\":[{},{},{},{},{}],\"enactmentBreakdown\":[",
        inst[0], inst[1], inst[2], inst[3], inst[4]
    );
    let cur_en = s.country_enactments[c];
    if cur_en.active {
        let ebd = politics::enactment_breakdown(s, c, cur_en.category as usize, cur_en.target_law);
        for (ei, (label, delta)) in ebd.iter().enumerate() {
            if ei > 0 { out.push(','); }
            out.push_str("{\"label\":");
            push_json_str(&mut out, label);
            let _ = write!(out, ",\"delta\":{:.4}}}", f(*delta));
        }
    }
    out.push_str("],\"igs\":[");
    for ig in 0..IG_COUNT {
        if ig > 0 { out.push(','); }
        let idx = SimState::ig_idx(c, ig);
        let lid = s.ig_leader_id[idx];
        let stance = if idx < s.ig_stance.len() { s.ig_stance[idx] } else { 0 };
        let stance_cost = politics::ig_stance_unit_cost(s, c, stance);
        let bolster_preview = politics::ig_stance_unit_cost(s, c, 1);
        let suppress_preview = politics::ig_stance_unit_cost(s, c, -1);
        let _ = write!(
            out,
            "{{\"igId\":{},\"clout\":{:.4},\"approval\":{:.4},\"inGovernment\":{},\"marginalized\":{},\"ideologyId\":{},\"leaderId\":{},\"stance\":{},\"weeklyStanceCost\":{:.2},\"bolsterCostPreview\":{:.2},\"suppressCostPreview\":{:.2},\"leader\":",
            ig,
            f(s.ig_clout[idx]),
            f(s.ig_approval[idx]),
            if s.ig_in_gov[idx] != 0 { "true" } else { "false" },
            if s.ig_marginalized[idx] != 0 { "true" } else { "false" },
            s.ig_ideology[idx],
            lid,
            stance,
            f(stance_cost),
            f(bolster_preview),
            f(suppress_preview)
        );
        if let Some(l) = s.leaders.iter().find(|x| x.id as i32 == lid && x.alive) {
            let name = country_leader_name(s, c, l.name_seed);
            write_leader_belief_json(&mut out, l.id, &name, l.age, l.trait_flags, l.personal_ideology);
        } else {
            let fallback_seed = ((c as u32 + 1) * 131 + (ig as u32 + 1) * 17) ^ 0x4A1D;
            let name = country_leader_name(s, c, fallback_seed);
            let pidg = leaders::roll_personal_ideology_for_ig(ig as u8, fallback_seed);
            write_leader_belief_json(&mut out, 0, &name, 42, 1u32 << (ig % 6), pidg);
        }
        out.push('}');
    }
    // Top 3 Recommended Government Coalitions (strictly distinct bitmasks, zero repeated IGs)
    let recs = politics::recommend_governments(s, c);
    out.push_str("],\"recommendedGovernments\":[");
    for (ri, r) in recs.iter().enumerate() {
        if ri > 0 { out.push(','); }
        let _ = write!(out, "{{\"coalitionMask\":{},\"igIds\":[", r.coalition_mask);
        for k in 0..(r.ig_count as usize) {
            if k > 0 { out.push(','); }
            let _ = write!(out, "{}", r.ig_ids[k]);
        }
        let _ = write!(
            out,
            "],\"legitimacy\":{:.4},\"deltaLegitimacy\":{:.4},\"cloutPct\":{:.4},\"clashPenalty\":{:.4},\"summary\":",
            f(r.legitimacy),
            f(r.delta_legitimacy),
            f(r.clout_pct),
            f(r.clash_penalty)
        );
        push_json_str(&mut out, r.summary);
        let _ = write!(out, ",\"isCurrent\":{}}}", if r.is_current { "true" } else { "false" });
    }
    // Active Parties with memberIgMask, Bolster/Suppress stance, & named Party Leaders
    let memberships = politics::compute_party_ig_memberships(s, c);
    let party_stance_info = |mask: u8| -> (i8, f32) {
        let mut total_cnt = 0u32;
        let mut pos_cnt = 0u32;
        let mut neg_cnt = 0u32;
        let mut cost = 0.0f32;
        for ig in 0..IG_COUNT {
            if (mask & (1u8 << ig)) != 0 {
                total_cnt += 1;
                let idx = SimState::ig_idx(c, ig);
                let st = if idx < s.ig_stance.len() { s.ig_stance[idx] } else { 0 };
                if st > 0 { pos_cnt += 1; } else if st < 0 { neg_cnt += 1; }
                cost += politics::ig_stance_unit_cost(s, c, st);
            }
        }
        let consensus = if total_cnt > 0 && pos_cnt > neg_cnt && pos_cnt * 2 >= total_cnt {
            1
        } else if total_cnt > 0 && neg_cnt > pos_cnt && neg_cnt * 2 >= total_cnt {
            -1
        } else {
            0
        };
        (consensus, cost)
    };
    out.push_str("],\"parties\":[");
    let mut p_count = 0usize;
    if allows_p {
        if let Some(vc) = s.varn.countries.get(c) {
            let ws = vc.ws();
            let total_size: f32 = vc.parties.iter().filter(|p| p.alive).map(|p| p.size).sum::<f32>().max(1.0);
            for (pi, pa) in vc.parties.iter().enumerate() {
                if !pa.alive {
                    continue;
                }
                if p_count > 0 { out.push(','); }
                let (_, dom_ig, member_mask) = memberships
                    .get(p_count)
                    .copied()
                    .unwrap_or_else(|| {
                        let (d, _) = politics::infer_party_ig_and_pidg(&pa.prog, pi);
                        (pi, d, 1u8 << d)
                    });
                let (_, inferred_pidg) = politics::infer_party_ig_and_pidg(&pa.prog, pi);
                let (p_stance, p_cost) = party_stance_info(member_mask);
                p_count += 1;
                let pname = pa.name.render_for_year(crate::varn::Register::SelfName, ws, year);
                let _ = write!(out, "{{\"partyId\":{},\"name\":", pi);
                push_json_str(&mut out, &pname);
                let _ = write!(
                    out,
                    ",\"seats\":{},\"inGov\":{},\"sizePct\":{:.1},\"dominantIgId\":{},\"memberIgMask\":{},\"stance\":{},\"weeklyStanceCost\":{:.2},\"leader\":",
                    pa.seats,
                    if pa.in_gov { "true" } else { "false" },
                    f((pa.size / total_size) * 100.0),
                    dom_ig,
                    member_mask,
                    p_stance,
                    f(p_cost)
                );
                let ig_lid = s.ig_leader_id[SimState::ig_idx(c, dom_ig)];
                if let Some(l) = s.leaders.iter().find(|x| x.id as i32 == ig_lid && x.alive) {
                    let lname = country_leader_name(s, c, l.name_seed);
                    write_leader_belief_json(&mut out, l.id, &lname, l.age, l.trait_flags, l.personal_ideology);
                } else {
                    let pseed = ((c as u32 + 1) * 977 + (pi as u32 + 1) * 53 + (pa.leader.unsigned_abs())) ^ 0x7C21;
                    let lname = country_leader_name(s, c, pseed);
                    write_leader_belief_json(&mut out, 10_000 + pi as u32, &lname, 38 + ((pseed % 24) as u8), 1u32 << (pi % 6), inferred_pidg);
                }
                out.push('}');
            }
        }
        if p_count == 0 {
            let bloc_names = [
                "Estate Aristocracy",
                "Industrial Syndicate",
                "Mercantile Guilds",
                "Civic Reformers",
                "Workers' Federation",
                "Agrarian League",
                "Officer Corps",
                "Clerical Assembly",
            ];
            for (pi, &(_, ig, member_mask)) in memberships.iter().enumerate() {
                if pi > 0 { out.push(','); }
                let idx = SimState::ig_idx(c, ig);
                let mut cl_sum = 0.0f32;
                let mut in_gov = false;
                for bit_ig in 0..IG_COUNT {
                    if (member_mask & (1u8 << bit_ig)) != 0 {
                        let bi = SimState::ig_idx(c, bit_ig);
                        cl_sum += s.ig_clout[bi];
                        if s.ig_in_gov[bi] != 0 { in_gov = true; }
                    }
                }
                let seats = (cl_sum * 120.0).round() as u32;
                let (p_stance, p_cost) = party_stance_info(member_mask);
                let _ = write!(out, "{{\"partyId\":{},\"name\":", pi);
                push_json_str(&mut out, bloc_names[ig % IG_COUNT]);
                let _ = write!(
                    out,
                    ",\"seats\":{},\"inGov\":{},\"sizePct\":{:.1},\"dominantIgId\":{},\"memberIgMask\":{},\"stance\":{},\"weeklyStanceCost\":{:.2},\"leader\":",
                    seats,
                    if in_gov { "true" } else { "false" },
                    f(cl_sum * 100.0),
                    ig,
                    member_mask,
                    p_stance,
                    f(p_cost)
                );
                let ig_lid = s.ig_leader_id[idx];
                if let Some(l) = s.leaders.iter().find(|x| x.id as i32 == ig_lid && x.alive) {
                    let lname = country_leader_name(s, c, l.name_seed);
                    write_leader_belief_json(&mut out, l.id, &lname, l.age, l.trait_flags, l.personal_ideology);
                } else {
                    let pseed = ((c as u32 + 1) * 613 + (ig as u32 + 1) * 29) ^ 0x3E15;
                    let lname = country_leader_name(s, c, pseed);
                    let pidg = leaders::roll_personal_ideology_for_ig(ig as u8, pseed);
                    write_leader_belief_json(&mut out, 0, &lname, 44, 1u32 << (ig % 6), pidg);
                }
                out.push('}');
            }
        }
    }
    // 6 organic Political Activist movements with Bolster/Suppress stances & costs
    out.push_str("],\"activists\":[");
    for m in 0..ACTIVIST_COUNT {
        if m > 0 { out.push(','); }
        let tpl = &politics::ACTIVIST_TEMPLATES[m];
        let aidx = SimState::activist_idx(c, m);
        let sup = if aidx < s.activist_support.len() { f(s.activist_support[aidx]) } else { 0.14 };
        let rad = if aidx < s.activist_radicalism.len() { f(s.activist_radicalism[aidx]) } else { 0.08 };
        let stance = if aidx < s.activist_stance.len() { s.activist_stance[aidx] } else { 0 };
        let wcost = politics::activist_stance_unit_cost(s, c, stance);
        let b_prev = politics::activist_stance_unit_cost(s, c, 1);
        let s_prev = politics::activist_stance_unit_cost(s, c, -1);
        let tgt_opt = politics::activist_target_option(s, c, m);
        let (lseed, lage) = politics::activist_leader_seed_age(s, c, m);
        let lname = country_leader_name(s, c, lseed);
        let disp_name = politics::activist_display_name(m, year, s.country_tech_level[c]);
        let _ = write!(out, "{{\"id\":{},\"name\":", tpl.id);
        push_json_str(&mut out, disp_name);
        out.push_str(",\"leaderName\":");
        push_json_str(&mut out, &lname);
        let _ = write!(
            out,
            ",\"leaderAge\":{},\"personalIdeologyId\":{},\"targetLawCategory\":{},\"targetLawOption\":{},\"support\":{:.4},\"radicalism\":{:.4},\"backingIgMask\":{},\"stance\":{},\"weeklyCost\":{:.2},\"bolsterCostPreview\":{:.2},\"suppressCostPreview\":{:.2}}}",
            lage,
            tpl.personal_ideology_id,
            tpl.target_law_category,
            tgt_opt,
            sup,
            rad,
            tpl.backing_ig_mask,
            stance,
            f(wcost),
            f(b_prev),
            f(s_prev)
        );
    }
    let total_stance_cost = politics::political_stance_expense(s, c);
    let _ = write!(
        out,
        "],\"earlyCouncilCost\":1250.0,\"sponsorPressCost\":780.0,\"enforceDisciplineCost\":1600.0,\"totalPoliticalStanceCost\":{:.2},\"activeEnactment\":",
        f(total_stance_cost)
    );
    let en = s.country_enactments[c];
    if en.active {
        let neg_cost = (s.country_gdp[c].max(1_000.0) * 1.4).clamp(2_000.0, 32_000.0);
        let _ = write!(
            out,
            "{{\"category\":{},\"targetLaw\":{},\"progress\":{:.3},\"chance\":{:.3},\"reading\":{},\"stallCount\":{},\"swayedForMask\":{},\"pressuredMask\":{},\"igBonus\":{:.3},\"negotiateCost\":{:.0}}}",
            en.category, en.target_law, f(en.progress), f(en.chance),
            en.reading, en.stall_count, en.swayed_for_mask, en.pressured_mask, f(en.ig_bonus), f(neg_cost)
        );
    } else {
        out.push_str("null");
    }
    out.push_str(",\"lawCooldowns\":[");
    for cat in 0..LAW_CATEGORY_COUNT {
        if cat > 0 { out.push(','); }
        let idx = SimState::law_idx(c, cat);
        let cd = if idx < s.law_change_cooldown.len() { s.law_change_cooldown[idx] } else { 0 };
        let _ = write!(out, "{}", cd);
    }
    out.push_str("],\"pendingVote\":");
    if c < s.country_votes.len() && s.country_votes[c].active {
        let v = s.country_votes[c];
        let neg_cost = (s.country_gdp[c].max(1_000.0) * 1.4).clamp(2_000.0, 32_000.0);
        let conc_cost = (s.country_gdp[c].max(1_000.0) * 2.5).clamp(4_000.0, 60_000.0);
        let _ = write!(
            out,
            "{{\"id\":{},\"kind\":{},\"category\":{},\"prevLaw\":{},\"targetLaw\":{},\"isRepeal\":{},\"forClout\":{:.4},\"againstClout\":{:.4},\"abstainClout\":{:.4},\"publicSupport\":{:.4},\"startedWeek\":{},\"dueWeek\":{},\"negotiateCost\":{:.0},\"compromiseCost\":{:.0},\"igVotes\":[{},{},{},{},{},{},{},{}]}}",
            v.id,
            v.kind,
            v.category,
            v.prev_law,
            v.target_law,
            if v.is_repeal { "true" } else { "false" },
            f(v.for_clout),
            f(v.against_clout),
            f(v.abstain_clout),
            f(v.public_support),
            v.started_week,
            v.due_week,
            f(neg_cost),
            f(conc_cost),
            v.ig_votes[0], v.ig_votes[1], v.ig_votes[2], v.ig_votes[3],
            v.ig_votes[4], v.ig_votes[5], v.ig_votes[6], v.ig_votes[7]
        );
    } else {
        out.push_str("null");
    }
    out.push_str(",\"pendingEvents\":[");
    let mut first = true;
    for ev in &s.pending_events {
        if ev.resolved || ev.country_id as usize != c { continue; }
        if !first { out.push(','); }
        first = false;
        write_event_json(&mut out, s, ev);
    }
    out.push_str("]}");
    store_json(out)
}

#[no_mangle]
pub extern "C" fn sim_get_leaders_json(country_id: u32) -> u32 {
    let guard = SIM.lock().unwrap();
    let Some(s) = guard.as_ref() else {
        return 0;
    };
    let c = (country_id as usize).min(s.n_countries.saturating_sub(1));
    let mut out = String::with_capacity(2048);
    let _ = write!(out, "{{\"countryId\":{},\"cabinet\":[", c);
    let mut first = true;
    for role in 0..MAX_CABINET_ROLES {
        let lid = s.country_cabinet[c][role];
        if lid < 0 { continue; }
        if let Some(l) = s.leaders.iter().find(|x| x.id == lid as u32 && x.alive) {
            if !first { out.push(','); }
            first = false;
            write_leader_json(&mut out, s, l, c);
        }
    }
    out.push_str("],\"pool\":[");
    let mut pool_list: Vec<&crate::state::Leader> = s
        .leaders
        .iter()
        .filter(|x| x.alive && x.assigned_country == -1)
        .collect();
    let salt = (c as u32).wrapping_mul(0x9E37_79B9);
    pool_list.sort_by(|a, b| {
        let ka = (a.id ^ salt).wrapping_mul(0x45D9_F3B);
        let kb = (b.id ^ salt).wrapping_mul(0x45D9_F3B);
        ka.cmp(&kb).then_with(|| a.id.cmp(&b.id))
    });
    let mut first_p = true;
    for l in pool_list.into_iter().take(18) {
        if !first_p { out.push(','); }
        first_p = false;
        write_leader_json(&mut out, s, l, c);
    }
    out.push_str("]}");
    store_json(out)
}

#[no_mangle]
pub extern "C" fn sim_get_war_room_json() -> u32 {
    let guard = SIM.lock().unwrap();
    let Some(s) = guard.as_ref() else {
        return 0;
    };
    let pc = (s.player_country_id as usize).min(s.n_countries.saturating_sub(1));
    let (total_troops, total_regiments) = warfare::country_army_troops(s, pc);

    let mut out = String::with_capacity(3072);
    let _ = write!(
        out,
        "{{\"totalTroops\":{},\"totalRegiments\":{},\"activeWars\":[",
        total_troops, total_regiments
    );
    let mut first = true;
    for w in s.wars.iter().filter(|w| w.active) {
        if !first { out.push(','); }
        first = false;
        let from_c = if w.attacker_id == s.player_country_id || w.defender_id == s.player_country_id {
            s.player_country_id
        } else {
            w.attacker_id
        };
        let enemy_id = if from_c == w.attacker_id { w.defender_id } else { w.attacker_id };
        let budget = warfare::peace_war_score_budget(s, w.id, from_c);
        let (max_states, cas_b, dur_b, scale_b) = warfare::peace_max_cession_states(s, w.id, from_c);
        let goal_flag = warfare::peace_term_flag_for_goal(w.goal_kind);
        let enemy_cap = s.country_capital_state.get(enemy_id as usize).copied().unwrap_or(u16::MAX);
        let _ = write!(
            out,
            "{{\"warId\":{},\"attackerId\":{},\"defenderId\":{},\"warSupportA\":{:.1},\"warSupportB\":{:.1},\"startYear\":{},\"goalKind\":{},\"goalStateId\":{},\"warScoreBudget\":{},\"maxCessionStates\":{},\"casBonus\":{},\"durBonus\":{},\"scaleBonus\":{},\"primaryGoalFlag\":{},\"cessionCandidates\":[",
            w.id, w.attacker_id, w.defender_id, f(w.war_support_a), f(w.war_support_b),
            w.start_year, w.goal_kind, w.goal_state_id, budget, max_states, cas_b, dur_b, scale_b, goal_flag
        );
        let mut first_cc = true;
        let mut added_cc = 0usize;
        let enemy_i = enemy_id as i32;
        let req_i = from_c as i32;
        for sid in 0..s.n_states {
            if s.state_owner[sid] != enemy_i || sid as u16 == enemy_cap {
                continue;
            }
            let occ = s.state_occupied_by.get(sid).copied().unwrap_or(-1) == req_i;
            if !occ && added_cc >= 18 {
                continue;
            }
            if !first_cc { out.push(','); }
            first_cc = false;
            added_cc += 1;
            let cost = warfare::peace_state_cession_cost(s, sid, occ);
            let _ = write!(
                out,
                "{{\"stateId\":{},\"cost\":{},\"occupied\":{}}}",
                sid,
                cost,
                if occ { "true" } else { "false" }
            );
        }
        out.push_str("]}");
    }
    out.push_str("],\"theaters\":[");
    let mut first_t = true;
    let mut focus_theater: Option<&crate::state::Theater> = None;
    for t in s.theaters.iter().filter(|t| t.active) {
        if focus_theater.is_none()
            || t.attacker_id == s.player_country_id
            || t.defender_id == s.player_country_id
        {
            focus_theater = Some(t);
        }
        if !first_t { out.push(','); }
        first_t = false;
        let (atk_troops, _) = warfare::country_army_troops(s, t.attacker_id as usize);
        let (def_troops, _) = warfare::country_army_troops(s, t.defender_id as usize);
        let mut occ_a = 0u32;
        let mut occ_d = 0u32;
        for (sid, &occ) in s.state_occupied_by.iter().enumerate() {
            if sid < s.n_states {
                if occ == t.attacker_id as i32 && s.state_owner[sid] == t.defender_id as i32 {
                    occ_a += 1;
                } else if occ == t.defender_id as i32 && s.state_owner[sid] == t.attacker_id as i32 {
                    occ_d += 1;
                }
            }
        }
        let (atk_blk, atk_blk_str) =
            warfare::compute_blockade_strength(s, t.attacker_id as usize, t.defender_id as usize, t.attacker_posture);
        let (def_blk, def_blk_str) =
            warfare::compute_blockade_strength(s, t.defender_id as usize, t.attacker_id as usize, t.defender_posture);
        let (is_amph, amph_mult) =
            warfare::theater_amphibious_mult(s, t.focus_state_id as usize, t.attacker_id);
        let _ = write!(
            out,
            "{{\"theaterId\":{},\"warId\":{},\"attackerId\":{},\"defenderId\":{},\"frontProgress\":{:.2},\"attackerSupply\":{:.3},\"defenderSupply\":{:.3},\"attackerStrength\":{:.1},\"defenderStrength\":{:.1},\"attackerTroops\":{},\"defenderTroops\":{},\"attackerPosture\":{},\"defenderPosture\":{},\"occupiedByAttacker\":{},\"occupiedByDefender\":{},\"isBlockadingA\":{},\"isBlockadingB\":{},\"blockadeStrengthA\":{:.2},\"blockadeStrengthB\":{:.2},\"isAmphibious\":{},\"amphibiousMult\":{:.2},\"priority\":{},\"generalIdx\":{},\"casualtiesA\":{:.0},\"casualtiesB\":{:.0},\"focusStateId\":{},\"active\":true}}",
            t.id, t.war_id, t.attacker_id, t.defender_id, f(t.front_progress),
            f(t.attacker_supply), f(t.defender_supply), f(t.attacker_strength),
            f(t.defender_strength), atk_troops, def_troops, t.attacker_posture,
            t.defender_posture, occ_a, occ_d,
            if atk_blk { "true" } else { "false" },
            if def_blk { "true" } else { "false" },
            f(atk_blk_str), f(def_blk_str),
            if is_amph { "true" } else { "false" },
            f(amph_mult),
            t.priority, t.general_idx,
            f(t.casualties_a), f(t.casualties_b), t.focus_state_id
        );
    }
    out.push_str("],\"theaterMeta\":[");
    let mut first_tm = true;
    for t in s.theaters.iter().filter(|t| t.active) {
        if !first_tm { out.push(','); }
        first_tm = false;
        let _ = write!(
            out,
            "{{\"theaterId\":{},\"priority\":{},\"generalIdx\":{}}}",
            t.id, t.priority, t.general_idx
        );
    }
    out.push_str("],\"peaceBreakdown\":{");
    let mut first_pb = true;
    for w in s.wars.iter().filter(|w| w.active) {
        if !first_pb { out.push(','); }
        first_pb = false;
        let from_c = if w.attacker_id == s.player_country_id || w.defender_id == s.player_country_id {
            s.player_country_id
        } else {
            w.attacker_id
        };
        let (acc, will, reasons) = warfare::peace_acceptance_breakdown(s, w.id, from_c);
        let _ = write!(
            out,
            "\"{}\":{{\"acceptance\":{},\"willAccept\":{},\"reasons\":[",
            w.id,
            acc,
            if will { "true" } else { "false" }
        );
        for (ri, (label, delta)) in reasons.iter().enumerate() {
            if ri > 0 { out.push(','); }
            out.push_str("{\"label\":");
            push_json_str(&mut out, label);
            let _ = write!(out, ",\"delta\":{}}}", delta);
        }
        out.push_str("]}");
    }
    let (river_pen_pct, supply_ratio, drain_a, drain_b) = if let Some(ft) = focus_theater {
        let rm = warfare::river_crossing_attacker_mult(s, ft.focus_state_id as usize, ft.attacker_id);
        let pen = ((1.0 - rm) * 100.0).max(0.0);
        let sr = (ft.attacker_supply / ft.defender_supply.max(0.1)).clamp(0.1, 3.0);
        let da = 0.65
            + (if ft.front_progress < 0.0 { -ft.front_progress * 0.04 } else { 0.0 })
            + (if ft.attacker_supply < 0.5 { 1.2 } else { 0.0 });
        let db = 0.65
            + (if ft.front_progress > 0.0 { ft.front_progress * 0.04 } else { 0.0 })
            + (if ft.defender_supply < 0.5 { 1.2 } else { 0.0 });
        (pen, sr, da, db)
    } else {
        (0.0, 1.0, 0.65, 0.65)
    };
    let pc = s.player_country_id as usize;
    let mob_on = s.country_mobilized.get(pc).copied().unwrap_or(0) != 0;
    let mob_prog = s.country_mob_progress.get(pc).copied().unwrap_or(0.0);
    let _ = write!(
        out,
        "}},\"mobilized\":{},\"mobProgress\":{:.3},\"battleModifiers\":{{\"riverPenaltyPct\":{:.1},\"supplyRatio\":{:.3},\"weeklyDrainA\":{:.2},\"weeklyDrainB\":{:.2}}},\"skirmishLog\":[",
        if mob_on { "true" } else { "false" },
        f(mob_prog),
        f(river_pen_pct), f(supply_ratio), f(drain_a), f(drain_b)
    );
    for (i, sk) in s.skirmish_log.iter().rev().take(12).enumerate() {
        if i > 0 { out.push(','); }
        let yr = s.start_year + ((sk.week * 7) / 365) as u16;
        let _ = write!(
            out,
            "{{\"week\":{},\"year\":{},\"warId\":{},\"stateId\":{},\"attackerId\":{},\"defenderId\":{},\"casA\":{},\"casB\":{},\"riverPenaltyPct\":{},\"captured\":{},\"frontDelta\":{:.1}}}",
            sk.week,
            yr,
            sk.war_id,
            sk.state_id,
            sk.attacker_id,
            sk.defender_id,
            sk.cas_a,
            sk.cas_b,
            sk.river_penalty_pct,
            if sk.captured { "true" } else { "false" },
            f(sk.front_delta_x10 as f32 / 10.0)
        );
    }
    out.push_str("]}");
    store_json(out)
}

// ---- v5 Paradox Depth JSON Exports ----

#[no_mangle]
pub extern "C" fn sim_get_tech_tree_json(country_id: u32) -> u32 {
    let guard = SIM.lock().unwrap();
    let Some(s) = guard.as_ref() else {
        return 0;
    };
    let c = (country_id as usize).min(s.n_countries.saturating_sub(1));
    let mask = s.country_tech_unlocked[c];
    let active = s.country_active_tech[c];
    let pts = f(s.country_tech_pts[c]);
    let mut out = String::with_capacity(2560);
    let _ = write!(
        out,
        "{{\"countryId\":{},\"activeTechId\":{},\"techLevel\":{},\"innovationWeekly\":{:.2},\"currentPoints\":{:.2},\"unlockedMask\":{},\"nodes\":[",
        c,
        active,
        s.country_tech_level[c],
        f(s.country_innovation[c]),
        pts,
        mask
    );
    for t in 0..TECH_COUNT {
        if t > 0 { out.push(','); }
        let unlocked = (mask & (1u32 << t)) != 0;
        let is_active = active == t as i8;
        let available = !unlocked && crate::budget::can_research_tech(mask, t);
        let cost = TECH_TREE[t].cost;
        let prog = if unlocked {
            1.0
        } else if is_active {
            (pts / cost.max(1.0)).clamp(0.0, 1.0)
        } else {
            0.0
        };
        let _ = write!(
            out,
            "{{\"techId\":{},\"unlocked\":{},\"available\":{},\"active\":{},\"progress\":{:.4},\"cost\":{:.1}}}",
            t,
            if unlocked { "true" } else { "false" },
            if available { "true" } else { "false" },
            if is_active { "true" } else { "false" },
            f(prog),
            cost
        );
    }
    out.push_str("]}");
    store_json(out)
}

fn chronicle_summary(ch: &crate::state::ChronicleEntry) -> String {
    match ch.kind {
        0 => format!("War erupted (goal #{})", ch.value),
        1 => {
            let tid = (ch.value as usize).min(TECH_COUNT - 1);
            format!("Researched {}", TECH_TREE[tid].key.replace('_', " "))
        }
        2 => {
            if ch.value == 0 {
                "Signed White Peace".to_string()
            } else {
                "Enforced Peace Treaty".to_string()
            }
        }
        3 => format!("Launched Diplomatic Play (goal #{})", ch.value),
        4 => "Backed down peacefully in Diplomatic Play".to_string(),
        5 => match ch.value {
            0 => "Improved diplomatic relations".to_string(),
            1 => "Worsened diplomatic relations".to_string(),
            2 => "Declared strategic rivalry".to_string(),
            3 => "Ended strategic rivalry".to_string(),
            4 => "Forged formal Alliance".to_string(),
            5 => "Signed Defensive Pact".to_string(),
            _ => "Guaranteed Independence".to_string(),
        },
        6 => {
            let (title, _, _) = politics::journal_template_meta(ch.value as u8);
            format!("Completed: {}", title)
        }
        7 => format!("Enacted reform in law category #{}", ch.value),
        _ => "Historic development recorded".to_string(),
    }
}

#[no_mangle]
pub extern "C" fn sim_get_journal_json(country_id: u32) -> u32 {
    let guard = SIM.lock().unwrap();
    let Some(s) = guard.as_ref() else {
        return 0;
    };
    let c = (country_id as usize).min(s.n_countries.saturating_sub(1));
    let mut out = String::with_capacity(2560);
    let comeback_weeks = s.country_comeback_weeks.get(c).copied().unwrap_or(0);
    let _ = write!(out, "{{\"countryId\":{},\"comebackWeeks\":{},\"entries\":[", c, comeback_weeks);
    let mut first = true;
    for j in s.journal_entries.iter().filter(|j| j.country_id as usize == c) {
        if !first { out.push(','); }
        first = false;
        let (title, desc, dec) = politics::journal_template_meta(j.template_id);
        let _ = write!(out, "{{\"templateId\":{},\"title\":", j.template_id);
        push_json_str(&mut out, title);
        out.push_str(",\"description\":");
        push_json_str(&mut out, desc);
        let _ = write!(
            out,
            ",\"progress\":{:.1},\"active\":{},\"completed\":{},\"triggeredWeek\":{},\"decisionLabel\":",
            f(j.progress),
            if j.active { "true" } else { "false" },
            if j.completed { "true" } else { "false" },
            j.triggered_week
        );
        push_json_str(&mut out, dec);
        out.push('}');
    }
    out.push_str("],\"brewingCrises\":[");
    if c == s.player_country_id as usize {
        let mut first_bc = true;
        for slot in &s.pending_chains {
            if slot.kind == 0 {
                continue;
            }
            let Some(tpl) = crate::events::find_template(slot.kind) else {
                continue;
            };
            if !first_bc { out.push(','); }
            first_bc = false;
            let span = slot.due_week.saturating_sub(slot.start_week).max(1) as f32;
            let elapsed = s.total_weeks.saturating_sub(slot.start_week) as f32;
            let prog = (elapsed / span * 100.0).clamp(0.0, 100.0);
            let weeks_left = slot.due_week.saturating_sub(s.total_weeks);
            let _ = write!(
                out,
                "{{\"kind\":{},\"family\":{},\"familyName\":",
                slot.kind, slot.family
            );
            push_json_str(&mut out, crate::events::crisis_family_name(slot.family));
            let _ = write!(out, ",\"stage\":{},\"title\":", slot.stage);
            push_json_str(&mut out, tpl.title);
            out.push_str(",\"variantLabel\":");
            push_json_str(&mut out, crate::events::crisis_variant_label(slot.kind));
            out.push_str(",\"reasonLabel\":");
            push_json_str(&mut out, crate::events::crisis_reason_label(slot.reason));
            out.push_str(",\"pressureHint\":");
            push_json_str(&mut out, crate::events::crisis_pressure_hint(slot.family));
            let _ = write!(
                out,
                ",\"igId\":{},\"tension\":{},\"startWeek\":{},\"dueWeek\":{},\"weeksLeft\":{},\"progress\":{:.1}}}",
                slot.ig_id,
                slot.tension,
                slot.start_week,
                slot.due_week,
                weeks_left,
                f(prog)
            );
        }
    }
    out.push_str("],\"chronicle\":[");
    for (i, ch) in s.chronicle.iter().rev().take(32).enumerate() {
        if i > 0 { out.push(','); }
        let yr = s.start_year + ((ch.week * 7) / 365) as u16;
        let summary = chronicle_summary(ch);
        let _ = write!(
            out,
            "{{\"week\":{},\"year\":{},\"kind\":{},\"countryA\":{},\"countryB\":{},\"value\":{},\"summary\":",
            ch.week, yr, ch.kind, ch.country_a, ch.country_b, ch.value
        );
        push_json_str(&mut out, &summary);
        out.push('}');
    }
    out.push_str("]}");
    store_json(out)
}

#[no_mangle]
pub extern "C" fn sim_get_diplomacy_json(country_id: u32, target_country_id: i32) -> u32 {
    let guard = SIM.lock().unwrap();
    let Some(s) = guard.as_ref() else {
        return 0;
    };
    let nc = s.n_countries;
    let c = (country_id as usize).min(nc.saturating_sub(1));
    let cu = c as u16;
    let targ = if target_country_id >= 0 && (target_country_id as usize) < nc {
        target_country_id
    } else if c == 0 && nc > 1 {
        1
    } else {
        0
    };

    let mut out = String::with_capacity(4096);
    let _ = write!(
        out,
        "{{\"actorCountryId\":{},\"targetCountryId\":{},\"relations\":[",
        c, targ
    );
    for other in 0..nc {
        if other > 0 { out.push(','); }
        let ou = other as u16;
        let rel = warfare::get_relation(s, c, other);
        let rival = warfare::is_rival(s, c, other);
        let allied = trade::has_agreement(s, cu, ou, AgreementKind::Alliance);
        let def = trade::has_agreement(s, cu, ou, AgreementKind::DefensivePact);
        let tp = trade::has_agreement(s, cu, ou, AgreementKind::TradePact);
        let cu_ag = trade::has_agreement(s, cu, ou, AgreementKind::CustomsUnion);
        let emb = trade::has_agreement(s, cu, ou, AgreementKind::Embargo);
        let war = warfare::are_countries_at_war(s, cu, ou);
        let _ = write!(
            out,
            "{{\"countryId\":{},\"relation\":{:.1},\"rival\":{},\"allied\":{},\"defensivePact\":{},\"tradePact\":{},\"customsUnion\":{},\"embargoed\":{},\"atWar\":{}}}",
            other,
            f(rel),
            if rival { "true" } else { "false" },
            if allied { "true" } else { "false" },
            if def { "true" } else { "false" },
            if tp { "true" } else { "false" },
            if cu_ag { "true" } else { "false" },
            if emb { "true" } else { "false" },
            if war { "true" } else { "false" }
        );
    }
    let gp_mask = warfare::great_power_mask(s);
    let _ = write!(out, "],\"greatPowerMask\":{},\"greatPowerIds\":", gp_mask.low_u32());
    gp_mask.write_ids_json(&mut out);
    out.push_str(",\"plays\":[");
    let mut first = true;
    for p in s.diplomatic_plays.iter().filter(|p| p.active) {
        if !first { out.push(','); }
        first = false;
        let _ = write!(
            out,
            "{{\"id\":{},\"initiator\":{},\"target\":{},\"goalKind\":{},\"goalStateId\":{},\"stage\":{},\"weeksLeft\":{},\"escalation\":{:.1},\"backersInitMask\":{},\"backersTargMask\":{},\"backersInitIds\":",
            p.id, p.initiator, p.target, p.goal_kind, p.goal_state_id, p.stage, p.weeks_left,
            f(p.escalation), p.backers_init.low_u32(), p.backers_targ.low_u32()
        );
        p.backers_init.write_ids_json(&mut out);
        out.push_str(",\"backersTargIds\":");
        p.backers_targ.write_ids_json(&mut out);
        let _ = write!(
            out,
            ",\"backersInitCount\":{},\"backersTargCount\":{},\"congressOpen\":{},\"active\":true}}",
            p.backers_init.count_ones(), p.backers_targ.count_ones(),
            if p.stage >= 1 { "true" } else { "false" }
        );
    }
    out.push_str("],\"actionThresholds\":{");
    for other in 0..nc {
        if other > 0 { out.push(','); }
        let rel = warfare::get_relation(s, c, other);
        let _ = write!(
            out,
            "\"{}\":{{\"allianceMinRel\":25,\"pactMinRel\":10,\"currentRel\":{:.1}}}",
            other,
            f(rel)
        );
    }
    out.push_str("},");
    write_envoys_json(&mut out, s, c);
    out.push('}');
    store_json(out)
}

#[no_mangle]
pub extern "C" fn sim_get_good_detail_json(country_id: u32, good_id: u32) -> u32 {
    let guard = SIM.lock().unwrap();
    let Some(s) = guard.as_ref() else {
        return 0;
    };
    let c = (country_id as usize).min(s.n_countries.saturating_sub(1));
    let g = (good_id as usize).min(GOOD_COUNT - 1);
    let (price, base_price, total_buy, total_sell, _imp, _exp, _avg_local, top_prod, top_cons) =
        crate::economy::collect_good_detail(s, c, g);
    let midx = SimState::mkt_idx(c, g);
    let stockpile = f(s.mkt_stockpile[midx]);
    let tariff = f(s.mkt_tariff[midx]);
    let prev_p = f(s.mkt_prev_price[midx]);

    let mut out = String::with_capacity(2048);
    let _ = write!(
        out,
        "{{\"goodId\":{},\"countryId\":{},\"price\":{:.2},\"basePrice\":{:.2},\"supply\":{:.2},\"demand\":{:.2},\"stockpile\":{:.2},\"tariff\":{:.3},\"priceHistory\":[{:.2},{:.2}],\"topProducers\":[",
        g, c, f(price), f(base_price), f(total_sell), f(total_buy), stockpile, tariff, prev_p, f(price)
    );
    for (i, row) in top_prod.iter().enumerate() {
        if i > 0 { out.push(','); }
        let _ = write!(
            out,
            "{{\"stateId\":{},\"output\":{:.2}}}",
            row.state_id, f(row.amount)
        );
    }
    out.push_str("],\"topConsumers\":[");
    for (i, row) in top_cons.iter().enumerate() {
        if i > 0 { out.push(','); }
        let _ = write!(
            out,
            "{{\"stateId\":{},\"input\":{:.2}}}",
            row.state_id, f(row.amount)
        );
    }
    out.push_str("],\"activeRoutes\":[");
    let mut first = true;
    for r in s.trade_routes.iter().filter(|r| {
        r.active
            && r.good_id as usize == g
            && (r.from_country as usize == c || r.to_country as usize == c)
    }) {
        if !first { out.push(','); }
        first = false;
        let _ = write!(
            out,
            "{{\"routeId\":{},\"fromCountryId\":{},\"toCountryId\":{},\"goodId\":{},\"volume\":{:.2},\"profit\":{:.2},\"tariffPaid\":{:.2},\"active\":true,\"embargoed\":{}}}",
            r.id, r.from_country, r.to_country, r.good_id,
            f(r.volume), f(r.profit), f(r.tariff_paid),
            if r.embargoed { "true" } else { "false" }
        );
    }
    out.push_str("]}");
    store_json(out)
}

#[no_mangle]
pub extern "C" fn sim_get_ledger_json(country_id: u32) -> u32 {
    let guard = SIM.lock().unwrap();
    let Some(s) = guard.as_ref() else {
        return 0;
    };
    let nc = s.n_countries;
    let c = (country_id as usize).min(nc.saturating_sub(1));
    let (year, _, _) = s.calendar_ymd();

    let mut state_counts = vec![0u16; nc];
    for &ow in &s.state_owner {
        if ow >= 0 && (ow as usize) < nc {
            state_counts[ow as usize] = state_counts[ow as usize].saturating_add(1);
        }
    }

    let mut out = String::with_capacity(4096);
    let _ = write!(out, "{{\"year\":{},\"countries\":[", year);
    for ci in 0..nc {
        if ci > 0 { out.push(','); }
        let pop = f(s.country_pop[ci]).max(1.0);
        let gdp = f(s.country_gdp[ci]);
        let gdp_pc = (gdp / pop) * crate::economy::GDP_PER_CAP_ANNUAL_SCALE;
        let _ = write!(
            out,
            "{{\"countryId\":{},\"gdp\":{:.1},\"gdpPerCapita\":{:.3},\"population\":{:.0},\"sol\":{:.2},\"literacy\":{:.4},\"treasury\":{:.1},\"debt\":{:.1},\"militaryPower\":{:.1},\"prestige\":{:.1},\"techLevel\":{},\"stateCount\":{}}}",
            ci,
            gdp,
            f(gdp_pc),
            f(s.country_pop[ci]),
            f(s.country_sol[ci]),
            f(s.country_literacy[ci]),
            f(s.country_treasury[ci]),
            f(s.country_debt[ci]),
            f(s.country_military_power[ci]),
            f(s.country_prestige[ci]),
            s.country_tech_level[ci],
            state_counts[ci]
        );
    }
    out.push_str("],\"playerHistory\":[");
    let hlen = s.history_len.min(s.history_year.len());
    for t in 0..hlen {
        if t > 0 { out.push(','); }
        let idx = t * nc + c;
        let _ = write!(
            out,
            "{{\"year\":{},\"gdp\":{:.1},\"population\":{:.0},\"sol\":{:.2},\"treasury\":{:.1}}}",
            s.history_year[t],
            f(s.history_gdp[idx]),
            f(s.history_pop[idx]),
            f(s.history_sol[idx]),
            f(s.history_treasury[idx])
        );
    }
    out.push_str("]}");
    store_json(out)
}

// ---- v9 Fiscal, Automation & 3-Factor Military JSON Exports ----

#[no_mangle]
pub extern "C" fn sim_get_fiscal_json(country_id: u32) -> u32 {
    let guard = SIM.lock().unwrap();
    let Some(s) = guard.as_ref() else {
        return 0;
    };
    let c = (country_id as usize).min(s.n_countries.saturating_sub(1));
    let fd = crate::budget::fiscal_detail(s, c);
    let inc = f(s.country_income[c]);
    let exp = f(s.country_expense[c]);
    let mut out = String::with_capacity(2048);
    let _ = write!(
        out,
        "{{\"countryId\":{},\"weeklyIncome\":{:.2},\"weeklyExpense\":{:.2},\"weeklyBalance\":{:.2},\"taxIncome\":{:.2},\"consumptionIncome\":{:.2},\"tariffIncome\":{:.2},\"adminExpense\":{:.2},\"militaryExpense\":{:.2},\"instExpense\":{:.2},\"welfareExpense\":{:.2},\"interestExpense\":{:.2},\"taxWastePct\":{:.4},\"taxEfficiency\":{:.4},\"adminWageScale\":{:.3},\"milWageScale\":{:.3},\"debt\":{:.2},\"creditLimit\":{:.2},\"interestRate\":{:.4},\"bankruptcyCooldown\":{},\"canDeclareBankruptcy\":{},\"consumptionTaxes\":[",
        c, inc, exp, inc - exp,
        f(fd.tax_income), f(fd.consumption_income), f(fd.tariff_income),
        f(fd.admin_expense), f(fd.military_expense), f(fd.inst_expense),
        f(fd.welfare_expense), f(fd.interest_expense),
        f(fd.tax_waste), f(fd.tax_efficiency),
        f(fd.admin_wage_scale), f(fd.mil_wage_scale),
        f(s.country_debt[c]), f(s.country_credit_limit[c]), f(s.country_interest_rate[c]),
        fd.bankruptcy_cooldown,
        if fd.can_declare_bankruptcy { "true" } else { "false" }
    );
    for g in 0..GOOD_COUNT {
        if g > 0 { out.push(','); }
        let _ = write!(out, "{:.3}", f(s.mkt_consumption_tax[SimState::mkt_idx(c, g)]));
    }
    out.push_str("]}");
    store_json(out)
}

#[no_mangle]
pub extern "C" fn sim_get_automation_json(country_id: u32) -> u32 {
    let guard = SIM.lock().unwrap();
    let Some(s) = guard.as_ref() else {
        return 0;
    };
    let c = (country_id as usize).min(s.n_countries.saturating_sub(1));
    let mask = s.country_auto_mask[c];
    let mut locked_blds = 0u32;
    let cid = c as i32;
    for st in 0..s.n_states {
        if s.state_owner[st] != cid { continue; }
        for b in 0..BUILDING_COUNT {
            if s.bld_locked[SimState::bld_idx(st, b)] != 0 {
                locked_blds += 1;
            }
        }
    }
    let mut out = String::with_capacity(1536);
    let _ = write!(
        out,
        "{{\"countryId\":{},\"mask\":{},\"domains\":{{\"economy\":{},\"trade\":{},\"budget\":{},\"military\":{},\"diplomacy\":{},\"research\":{},\"politics\":{}}},\"guardrails\":{{\"noAutoDebt\":{},\"noAutoWar\":{}}},\"lockedBuildingCount\":{},\"lockedRouteIds\":[",
        c, mask,
        if (mask & (1 << 0)) != 0 { "true" } else { "false" },
        if (mask & (1 << 1)) != 0 { "true" } else { "false" },
        if (mask & (1 << 2)) != 0 { "true" } else { "false" },
        if (mask & (1 << 3)) != 0 { "true" } else { "false" },
        if (mask & (1 << 4)) != 0 { "true" } else { "false" },
        if (mask & (1 << 5)) != 0 { "true" } else { "false" },
        if (mask & (1 << 6)) != 0 { "true" } else { "false" },
        if (mask & crate::state::AUTO_GUARD_NO_DEBT) != 0 { "true" } else { "false" },
        if (mask & crate::state::AUTO_GUARD_NO_WAR) != 0 { "true" } else { "false" },
        locked_blds
    );
    for (i, &rid) in s.locked_routes.iter().enumerate() {
        if i > 0 { out.push(','); }
        let _ = write!(out, "{}", rid);
    }
    let mem = if c < s.ai_memory.len() {
        s.ai_memory[c]
    } else {
        crate::state::AiMemory::default()
    };
    let _ = write!(
        out,
        "],\"doctrine\":{{\"primaryArchetype\":{},\"primaryName\":\"{}\",\"secondaryArchetype\":{},\"secondaryName\":\"{}\",\"strategicGoal\":{},\"goalName\":\"{}\",\"bottleneckGood\":{},\"rivalFocus\":{},\"deficitStreak\":{},\"warPrepScore\":{},\"weights\":[{},{},{},{},{},{},{},{}]}},\"recentLog\":[",
        mem.primary_archetype,
        crate::ai::archetype_name(mem.primary_archetype),
        mem.secondary_archetype,
        crate::ai::archetype_name(mem.secondary_archetype),
        mem.strategic_goal,
        crate::ai::goal_name(mem.strategic_goal),
        mem.target_bottleneck_good,
        mem.rival_focus,
        mem.deficit_streak,
        mem.war_prep_score,
        ((mem.doctrine_weights[0] as f32 / 255.0) * 100.0).round() as u8,
        ((mem.doctrine_weights[1] as f32 / 255.0) * 100.0).round() as u8,
        ((mem.doctrine_weights[2] as f32 / 255.0) * 100.0).round() as u8,
        ((mem.doctrine_weights[3] as f32 / 255.0) * 100.0).round() as u8,
        ((mem.doctrine_weights[4] as f32 / 255.0) * 100.0).round() as u8,
        ((mem.doctrine_weights[5] as f32 / 255.0) * 100.0).round() as u8,
        ((mem.doctrine_weights[6] as f32 / 255.0) * 100.0).round() as u8,
        ((mem.doctrine_weights[7] as f32 / 255.0) * 100.0).round() as u8,
    );
    let mut first = true;
    for entry in s.ai_log.iter().rev().filter(|e| e.country_id as usize == c).take(24) {
        if !first { out.push(','); }
        first = false;
        let _ = write!(
            out,
            "{{\"week\":{},\"domain\":{},\"code\":{},\"argA\":{},\"argB\":{}}}",
            entry.week, entry.domain, entry.code, entry.arg_a, entry.arg_b
        );
    }
    out.push_str("]}");
    store_json(out)
}

#[no_mangle]
pub extern "C" fn sim_get_colonization_json(country_id: u32) -> u32 {
    let guard = SIM.lock().unwrap();
    let Some(s) = guard.as_ref() else {
        return 0;
    };
    let c = (country_id as usize).min(s.n_countries.saturating_sub(1));
    let (is_coastal, has_coastal_pact, port_levels, trade_co_levels, access_eff) =
        crate::colonization::country_access_profile(s, c);
    let blockade = crate::colonization::country_blockade_penalty(s, c);
    let col_law = s.country_laws[SimState::law_idx(c, 13)];
    let inst_lvl = s.country_institutions[c][4];
    let soft_cap = crate::colonization::law_colonial_soft_cap(col_law, inst_lvl);
    let hard_cap = soft_cap + 2;
    let active_count = crate::colonization::country_active_charter_count(s, c);
    let upkeep = crate::colonization::country_weekly_upkeep(s, c);
    let tech_bits = s.country_tech_unlocked[c];
    let has_chem = (tech_bits & (1u32 << 7)) != 0;
    let has_steam = (tech_bits & (1u32 << 15)) != 0;
    let has_telegraph = (tech_bits & (1u32 << 17)) != 0;
    let has_bureau = (tech_bits & (1u32 << 25)) != 0 || (tech_bits & (1u32 << 22)) != 0;

    let mut out = String::with_capacity(4096);
    let _ = write!(
        out,
        "{{\"countryId\":{},\"isCoastal\":{},\"hasCoastalPact\":{},\"portLevels\":{:.1},\"tradeCoLevels\":{:.1},\"accessEff\":{:.3},\"blockadePenalty\":{:.3},\"colonialLaw\":{},\"instLevel\":{},\"softCap\":{},\"hardCap\":{},\"activeCount\":{},\"weeklyUpkeep\":{:.1},\"treasury\":{:.1},\"techFlags\":{{\"chem\":{},\"steam\":{},\"telegraph\":{},\"bureau\":{}}},\"frontiers\":[",
        c,
        if is_coastal { "true" } else { "false" },
        if has_coastal_pact { "true" } else { "false" },
        f(port_levels),
        f(trade_co_levels),
        f(access_eff),
        f(blockade),
        col_law,
        inst_lvl,
        soft_cap,
        hard_cap,
        active_count,
        f(upkeep),
        f(s.country_treasury[c]),
        if has_chem { "true" } else { "false" },
        if has_steam { "true" } else { "false" },
        if has_telegraph { "true" } else { "false" },
        if has_bureau { "true" } else { "false" },
    );

    for (fi, def) in crate::colonization::FRONTIERS.iter().enumerate() {
        if fi > 0 { out.push(','); }
        let used = crate::colonization::frontier_used_share(s, def.id);
        let found_cost = crate::colonization::founding_cost(s, c, def.id);
        let can_res = crate::colonization::can_found_charter(s, c, def.id);
        let (can_found, block_reason) = match can_res {
            Ok(_) => (true, ""),
            Err(r) => (false, r),
        };
        let eff_climate = if has_chem { def.climate_severity * 0.45 } else { def.climate_severity };
        let eff_dist = if has_steam { def.base_distance * 0.65 } else { def.base_distance };
        let tension = ((used / def.capacity.max(1.0)) * 100.0).clamp(0.0, 100.0);

        let _ = write!(
            out,
            "{{\"id\":{},\"key\":\"{}\",\"name\":\"{}\",\"zone\":{},\"capacity\":{:.1},\"usedShare\":{:.1},\"tensionPct\":{:.0},\"climateSeverity\":{:.2},\"baseDistance\":{:.2},\"baseResistance\":{:.2},\"foundCost\":{:.0},\"canFound\":{},\"blockReason\":\"{}\",\"goods\":[",
            def.id,
            def.key,
            def.name,
            def.zone,
            f(def.capacity),
            f(used),
            f(tension),
            f(eff_climate),
            f(eff_dist),
            f(def.base_resistance),
            f(found_cost),
            if can_found { "true" } else { "false" },
            block_reason,
        );
        for (gi, &(gid, byield)) in def.goods.iter().enumerate() {
            if gi > 0 { out.push(','); }
            let g = gid as usize;
            let cur_p = s.mkt_price[c * GOOD_COUNT + g];
            let base_p = crate::catalog::GOODS[g].base_price.max(1.0);
            let ratio = cur_p / base_p;
            let _ = write!(
                out,
                "{{\"goodId\":{},\"baseYield\":{:.1},\"priceRatio\":{:.2}}}",
                gid, f(byield), f(ratio)
            );
        }
        out.push_str("],\"stakes\":[");
        let mut first_st = true;
        for col in s.colonies.iter().filter(|col| col.active && col.frontier_id == def.id) {
            if !first_st { out.push(','); }
            first_st = false;
            let oc = col.country_id as usize;
            let (oc_acc_b, oc_acc_p, _, _, oc_eff) =
                crate::colonization::country_access_profile(s, oc);
            let oc_blk = if s.wars.is_empty() {
                0.0
            } else {
                crate::colonization::country_blockade_penalty(s, oc)
            };
            let _ = oc_acc_b;
            let _ = oc_acc_p;
            let deliv = crate::colonization::charter_delivery_eff(s, col, oc_eff, oc_blk);
            let is_mine = oc == c;
            let _ = write!(
                out,
                "{{\"id\":{},\"countryId\":{},\"isMine\":{},\"tier\":{},\"tierName\":\"{}\",\"share\":{:.1},\"policy\":{},\"policyName\":\"{}\",\"progress\":{:.1},\"resistance\":{:.2},\"autonomy\":{:.2},\"investBoost\":{:.2},\"deliveryEff\":{:.2},\"foundedWeek\":{}}}",
                col.id,
                col.country_id,
                if is_mine { "true" } else { "false" },
                col.tier,
                crate::colonization::tier_name(col.tier),
                f(crate::colonization::tier_share(col.tier)),
                col.policy,
                crate::colonization::policy_name(col.policy),
                f(col.progress),
                f(col.resistance),
                f(col.autonomy),
                f(col.invest_boost),
                f(deliv),
                col.founded_week,
            );
        }
        out.push_str("]}");
    }
    out.push_str("]}");
    store_json(out)
}

#[no_mangle]
pub extern "C" fn sim_get_military_json(country_id: u32) -> u32 {
    let guard = SIM.lock().unwrap();
    let Some(s) = guard.as_ref() else {
        return 0;
    };
    let c = (country_id as usize).min(s.n_countries.saturating_sub(1));
    let (mp, qual, sup) = warfare::military_factors(s, c);
    let fd = crate::budget::fiscal_detail(s, c);
    let mut out = String::with_capacity(512);
    let _ = write!(
        out,
        "{{\"countryId\":{},\"compositePower\":{:.2},\"manpowerSize\":{:.2},\"troopQuality\":{:.3},\"supplyLogistics\":{:.3},\"manpowerScale\":{:.3},\"qualityScale\":{:.3},\"supplyScale\":{:.3},\"militaryWageScale\":{:.3},\"weeklyMilitaryExpense\":{:.2}}}",
        c,
        f(mp * qual),
        f(mp),
        f(qual),
        f(sup),
        f(s.country_mil_manpower[c]),
        f(s.country_mil_quality[c]),
        f(s.country_mil_supply[c]),
        f(s.country_military_scale[c]),
        f(fd.military_expense)
    );
    store_json(out)
}

// ---- v9 Wave 2: Varn Political Engine JSON Export ----

fn varn_axis_label(axis: usize) -> &'static str {
    match axis {
        0 => "Land & Estates",
        1 => "Labor & Workday",
        2 => "Church & State",
        3 => "Army & Conscription",
        4 => "Voting & Franchise",
        5 => "Tariffs & Trade",
        6 => "Bureaucracy & Rule",
        7 => "Press & Speech",
        8 => "Taxation Burden",
        9 => "Guilds & Industry",
        10 => "Serfdom & Freedom",
        11 => "Education & Schools",
        12 => "Overseas Policy",
        13 => "Public Relief",
        14 => "Crown & Charter",
        _ => "Banking & Credit",
    }
}

fn varn_flashpoint_cause(s: &SimState, c: usize, axis: usize) -> String {
    let grain_ratio = s.mkt_price[SimState::mkt_idx(c, 0)] / GOODS[0].base_price.max(1.0);
    let tax_pct = (s.country_tax_rate[c] * 100.0).round() as i32;
    let tariff_pct = (s.country_tariff_level[c] * 100.0).round() as i32;
    let lit_pct = (s.country_literacy[c] * 100.0).round() as i32;
    let sol = f(s.country_sol[c]);
    match axis {
        0 => format!("Staple grain at {:.0}% of base -> rural land & rent pressure", grain_ratio * 100.0),
        1 => format!("Avg SoL {:.1} with urban workshops -> workday & wage demands", sol),
        2 => format!("Literacy at {}% -> secular vs clerical authority friction", lit_pct),
        3 => format!("Military manpower {:.0}% -> garrison & levy strain", s.country_mil_manpower[c] * 100.0),
        4 => format!("Literacy {}% & urban wealth -> suffrage expansion push", lit_pct),
        5 => format!("Average tariffs at {}% -> merchant vs producer clash", tariff_pct),
        6 => format!("Tax waste & provincial control -> civil service reform debate", ),
        7 => format!("Literate urban public ({}%) -> press & pamphlet agitation", lit_pct),
        8 => format!("Direct tax rate at {}% -> household fiscal pushback", tax_pct),
        9 => format!("Capital investment vs guild privileges -> enterprise debate"),
        10 => format!("Rural labor mobility & grain {:.0}% -> emancipation pressure", grain_ratio * 100.0),
        11 => format!("Literacy at {}% -> demand for wider schooling", lit_pct),
        12 => format!("Port trade & maritime reach -> overseas charter debate"),
        13 => format!("Avg SoL {:.1} -> calls for municipal health & relief", sol),
        14 => format!("Legitimacy {:.0}% -> crown vs charter power struggle", s.country_legitimacy[c] * 100.0),
        _ => format!("Sovereign credit & debt {:.0} -> banking & credit reform", f(s.country_debt[c])),
    }
}

#[no_mangle]
pub extern "C" fn sim_get_varn_json(country_id: u32) -> u32 {
    let guard = SIM.lock().unwrap();
    let Some(s) = guard.as_ref() else {
        return 0;
    };
    let c = (country_id as usize).min(s.n_countries.saturating_sub(1));
    let Some(vc) = s.varn.countries.get(c) else {
        return 0;
    };
    let (year, _, _) = s.calendar_ymd();
    let voting_law = s.country_laws[SimState::law_idx(c, 1)];
    let allows_p = politics::allows_parties(voting_law);
    let sum = vc.summary();
    let press = vc.axis_pressure();
    let ws = vc.ws();
    let tier_str = match vc.tier {
        crate::varn::Tier::Full => "full",
        crate::varn::Tier::High => "high",
        crate::varn::Tier::Standard => "standard",
        crate::varn::Tier::Micro => "micro",
    };
    let regime_str = match vc.regime {
        crate::varn::RegimeMode::Court => "court",
        crate::varn::RegimeMode::Oligarchic => "oligarchic",
        crate::varn::RegimeMode::Constitutional => "constitutional",
        crate::varn::RegimeMode::Mass => "mass",
    };
    let regime_label = crate::varn::VarnCountry::regime_label(vc.regime);
    let court_label = match vc.regime {
        crate::varn::RegimeMode::Court => "Royal Court & Privy Council",
        crate::varn::RegimeMode::Oligarchic => "Patrician Council & Estates",
        crate::varn::RegimeMode::Constitutional => "Constitutional Chamber",
        crate::varn::RegimeMode::Mass => "National Assembly",
    };
    let (noun_ch, noun_bl, noun_as) = crate::varn::VarnCountry::regime_nouns(vc.regime);
    let gov_seats: u32 = if !allows_p {
        let mut ig_gov_clout = 0.0f32;
        for ig in 0..IG_COUNT {
            let idx = SimState::ig_idx(c, ig);
            if s.ig_in_gov[idx] != 0 {
                ig_gov_clout += s.ig_clout[idx].max(0.0);
            }
        }
        (ig_gov_clout.clamp(0.0, 1.0) * crate::varn::SEATS as f32).round() as u32
    } else {
        vc.parties
            .iter()
            .filter(|p| p.alive && p.in_gov)
            .map(|p| p.seats as u32)
            .sum()
    };
    let total_size: f32 = vc.parties.iter().filter(|p| p.alive).map(|p| p.size).sum::<f32>().max(1.0);

    let mut out = String::with_capacity(4096);
    let _ = write!(
        out,
        "{{\"countryId\":{},\"tier\":\"{}\",\"regimeMode\":\"{}\",\"allowsParties\":{},\"courtLabel\":",
        c,
        tier_str,
        regime_str,
        if allows_p { "true" } else { "false" }
    );
    push_json_str(&mut out, court_label);
    out.push_str(",\"regimeLabel\":");
    push_json_str(&mut out, regime_label);
    out.push_str(",\"regimeNouns\":{\"chamber\":");
    push_json_str(&mut out, noun_ch);
    out.push_str(",\"bloc\":");
    push_json_str(&mut out, noun_bl);
    out.push_str(",\"assembly\":");
    push_json_str(&mut out, noun_as);
    let _ = write!(
        out,
        "}},\"totalSeats\":{},\"govSeats\":{},\"govMinority\":{},\"coalitionStrain\":{:.3},\"polarization\":{:.3},\"nextCongressWeeks\":{},\"parties\":[",
        crate::varn::SEATS,
        gov_seats,
        if !allows_p {
            if gov_seats * 2 < crate::varn::SEATS as u32 { "true" } else { "false" }
        } else if sum.gov_minority {
            "true"
        } else {
            "false"
        },
        f(sum.strain).clamp(0.0, 2.0),
        f(sum.polarization).clamp(0.0, 1.0),
        if sum.next_congress_in == u32::MAX { 78 } else { sum.next_congress_in }
    );
    let mut first = true;
    for (pi, pa) in vc.parties.iter().enumerate() {
        if !pa.alive {
            continue;
        }
        if !first { out.push(','); }
        first = false;
        let self_n = pa.name.render_for_year(crate::varn::Register::SelfName, ws, year);
        let press_n = pa.name.render_for_year(crate::varn::Register::Press, ws, year);
        let slur_n = pa.name.render_for_year(crate::varn::Register::Rival, ws, year);
        let state_n = pa.name.render_for_year(crate::varn::Register::State, ws, year);
        let _ = write!(out, "{{\"id\":{},\"name\":", pi);
        push_json_str(&mut out, &self_n);
        out.push_str(",\"pressName\":");
        push_json_str(&mut out, &press_n);
        out.push_str(",\"slur\":");
        push_json_str(&mut out, &slur_n);
        out.push_str(",\"stateName\":");
        push_json_str(&mut out, &state_n);
        let _ = write!(
            out,
            ",\"seats\":{},\"inGov\":{},\"sizePct\":{:.1},\"nextCongressWeeks\":{}}}",
            pa.seats,
            if pa.in_gov { "true" } else { "false" },
            f((pa.size / total_size) * 100.0),
            pa.next_congress.saturating_sub(vc.week)
        );
    }
    out.push_str("],\"activeWings\":[");
    let mut wfirst = true;
    for (wi, wg) in vc.wings.iter().enumerate() {
        if !wg.alive {
            continue;
        }
        if !wfirst { out.push(','); }
        wfirst = false;
        let p_id = wg.party as usize;
        let p_size = vc.parties.get(p_id).map(|p| p.size).unwrap_or(1.0).max(1.0);
        let p_cong = vc.parties.get(p_id).map(|p| p.next_congress.saturating_sub(vc.week)).unwrap_or(78);
        let ax = wg.ax[0].0 as usize;
        let law_cat = crate::catalog::VARN_AXIS_TO_LAW[ax % crate::varn::K];
        let wn = wg.name.render(crate::varn::Register::SelfName, ws);
        let slur = wg.name.render(crate::varn::Register::Rival, ws);
        let pn = wg.name.render(crate::varn::Register::Press, ws);
        let _ = write!(out, "{{\"id\":{},\"name\":", wi);
        push_json_str(&mut out, &wn);
        out.push_str(",\"slur\":");
        push_json_str(&mut out, &slur);
        out.push_str(",\"pressName\":");
        push_json_str(&mut out, &pn);
        let _ = write!(
            out,
            ",\"parentPartyId\":{},\"axis\":{},\"lawCategory\":{},\"anger\":{:.2},\"maxAnger\":{:.1},\"delegatesPct\":{:.1},\"congressWeeksLeft\":{}}}",
            p_id,
            ax,
            law_cat,
            f(wg.anger),
            crate::varn::VarnCountry::max_anger(),
            f((wg.size / p_size) * 100.0).clamp(0.0, 100.0),
            p_cong
        );
    }
    out.push_str("],\"topFlashpoints\":[");
    for (fi, &(ax_u8, score)) in sum.top_flash.iter().enumerate() {
        if fi > 0 { out.push(','); }
        let ax = (ax_u8 as usize) % crate::varn::K;
        let law_cat = crate::catalog::VARN_AXIS_TO_LAW[ax];
        let cause = varn_flashpoint_cause(s, c, ax);
        let _ = write!(
            out,
            "{{\"axis\":{},\"lawCategory\":{},\"label\":",
            ax, law_cat
        );
        push_json_str(&mut out, varn_axis_label(ax));
        let _ = write!(
            out,
            ",\"intensity\":{:.3},\"publicLean\":{:.3},\"cabinetLean\":{:.3},\"causeText\":",
            f(score),
            f(press.public[ax]),
            f(press.cabinet[ax])
        );
        push_json_str(&mut out, &cause);
        out.push('}');
    }
    out.push_str("]}");
    store_json(out)
}

#[no_mangle]
pub extern "C" fn sim_get_build_lens_details_json(country_id: u32, building_id: u32) -> u32 {
    let guard = SIM.lock().unwrap();
    let Some(s) = guard.as_ref() else {
        return 0;
    };
    let c = (country_id as usize).min(s.n_countries.saturating_sub(1));
    let bid = (building_id as usize).min(BUILDING_COUNT - 1);
    let def = &BUILDINGS[bid];
    let tech = s.country_tech_level[c];
    let pm = &def.pms[0];
    let cost_pts = def.construction_cost.max(1.0);

    let mut out = String::with_capacity(4096);
    let _ = write!(
        out,
        "{{\"countryId\":{},\"buildingId\":{},\"constructionCost\":{:.1},\"rows\":[",
        c, bid, cost_pts
    );

    let mut first = true;
    for sid in 0..s.n_states {
        if s.state_owner[sid] != c as i32 {
            continue;
        }
        let bi = SimState::bld_idx(sid, bid);
        let cur_lvl = f(s.bld_level[bi]).max(0.0);
        let mut cap = -1.0f32;
        let mut capped = false;
        if def.resource_cap_idx < 6 {
            cap = f(s.state_res_caps[sid * 6 + def.resource_cap_idx as usize]).max(0.0);
            if cur_lvl + 0.01 >= cap {
                capped = true;
            }
        }
        let missing_coast = def.requires_coastal && s.state_coastal[sid] == 0;
        let missing_river = def.requires_river && s.state_river[sid] == 0;
        let locked_tech = pm.tech_req > tech;
        let eligible = !capped && !missing_coast && !missing_river && !locked_tech;

        let mut queued_levels = 0u32;
        for q in &s.construction_queue {
            if q.country_id as usize == c && q.state_id as usize == sid && q.building_id as usize == bid {
                queued_levels += q.target_levels as u32;
            }
        }

        let access = f(s.state_market_access[sid]).clamp(0.05, 1.0);
        let infra = f(s.state_infra[sid]).max(0.5);
        let infra_used = f(s.state_infra_used[sid]).max(0.0);
        let infra_bal = infra - infra_used;

        let mut est_profit = 0.0f32;
        let roi_score: f32;
        if bid < 15 {
            let mut rev = 0.0f32;
            let mut scarcity_boost = 1.0f32;
            for out_g in pm.outputs {
                let g = out_g.good_id as usize;
                let base = GOODS[g].base_price.max(0.1);
                let p = f(s.mkt_price[SimState::mkt_idx(c, g)]).clamp(base * 0.25, base * 3.0);
                rev += out_g.amount * p;
                scarcity_boost = scarcity_boost.max(p / base);
            }
            let mut cost = def.base_upkeep;
            for inp_g in pm.inputs {
                let g = inp_g.good_id as usize;
                let base = GOODS[g].base_price.max(0.1);
                let p = f(s.mkt_price[SimState::mkt_idx(c, g)]).clamp(base * 0.25, base * 3.0);
                cost += inp_g.amount * p;
            }
            for wf in pm.workforce {
                cost += wf.workers * (PROFESSIONS[wf.profession_id as usize].base_wage / 10.0);
            }
            est_profit = (rev - cost) * (0.65 + 0.35 * access);
            roi_score = (est_profit / cost_pts) * scarcity_boost;
        } else {
            let lit = f(s.state_avg_lit[sid]).clamp(0.02, 1.0);
            let unrest = f(s.state_unrest[sid]).clamp(0.0, 1.0);
            let infra_pressure = (infra_used.max(0.1) / infra).clamp(0.1, 3.0);
            roi_score = if bid <= 18 {
                let hb = if bid == 16 { f(s.state_harbor[sid]).max(0.2) * 1.6 } else { 0.0 };
                let rb = if bid == 17 { 0.8 } else { 0.0 };
                infra_pressure * 1.2 + (1.0 - access) * 2.0 + hb + rb
            } else if bid <= 22 {
                let tb = (f(s.state_trade_vol[sid]) / 40.0).min(2.0);
                let pb = f(s.bld_level[SimState::bld_idx(sid, 16)]) * 0.25;
                0.4 + tb + pb + access * 0.8 + lit * 0.7
            } else if bid == 23 {
                let b_def = (-f(s.country_bureaucracy[c])).max(0.0) / 25.0;
                0.5 + b_def + f(s.state_pop_total[sid]) / 250_000.0
            } else if bid == 26 {
                0.4 + unrest * 1.8 + (1.0 - lit) * 0.5
            } else {
                0.4 + (1.0 - lit) * 0.8 + f(s.state_pop_total[sid]) / 280_000.0
            };
        }

        let p_base = sid * PROFESSION_COUNT;
        let peasants = f(s.pop_count[p_base + 10]).max(0.0);
        let mut total_emp = 0.0f32;
        for b_idx in 0..BUILDING_COUNT {
            total_emp += f(s.bld_employment[SimState::bld_idx(sid, b_idx)]).max(0.0);
        }
        let total_pop = f(s.state_pop_total[sid]).max(0.0);
        let unemployed = (total_pop - total_emp - peasants).max(0.0);

        if !first {
            out.push(',');
        }
        first = false;
        let reason = if locked_tech {
            "tech"
        } else if missing_coast {
            "coast"
        } else if missing_river {
            "river"
        } else if capped {
            "cap"
        } else {
            ""
        };
        let _ = write!(
            out,
            "{{\"stateId\":{},\"eligible\":{},\"reason\":\"{}\",\"curLevel\":{:.2},\"cap\":{:.2},\"queuedLevels\":{},\"estProfit\":{:.2},\"roiScore\":{:.3},\"peasants\":{:.0},\"unemployed\":{:.0},\"marketAccess\":{:.3},\"infraBalance\":{:.2}}}",
            sid,
            if eligible { "true" } else { "false" },
            reason,
            cur_lvl,
            cap,
            queued_levels,
            f(est_profit),
            f(roi_score),
            peasants,
            unemployed,
            access,
            infra_bal
        );
    }

    out.push_str("]}");
    store_json(out)
}

#[no_mangle]
pub extern "C" fn sim_get_trade_lens_details_json(country_id: u32, good_filter: i32) -> u32 {
    let guard = SIM.lock().unwrap();
    let Some(s) = guard.as_ref() else {
        return 0;
    };
    let c = (country_id as usize).min(s.n_countries.saturating_sub(1));
    let gmask = s.country_good_mask[c];

    struct Opp {
        is_import: bool,
        partner: usize,
        good_id: usize,
        src_price: f32,
        dst_price: f32,
        ship_cost: f32,
        unit_tariff: f32,
        unit_margin: f32,
        est_volume: f32,
        est_profit: f32,
        active_route_id: i32,
    }

    let mut opps: Vec<Opp> = Vec::with_capacity(64);
    let g_start = if good_filter >= 0 && (good_filter as usize) < GOOD_COUNT {
        good_filter as usize
    } else {
        0
    };
    let g_end = if good_filter >= 0 && (good_filter as usize) < GOOD_COUNT {
        g_start + 1
    } else {
        GOOD_COUNT
    };

    for g in g_start..g_end {
        if (gmask & (1u128 << g)) == 0 {
            continue;
        }
        let my_p = f(s.mkt_price[SimState::mkt_idx(c, g)]).max(0.1);
        for other in 0..s.n_countries {
            if other == c {
                continue;
            }
            if (s.country_good_mask[other] & (1u128 << g)) == 0 {
                continue;
            }
            if trade::has_agreement(s, c as u16, other as u16, AgreementKind::Embargo) {
                continue;
            }
            let other_p = f(s.mkt_price[SimState::mkt_idx(other, g)]).max(0.1);

            let (imp_m, imp_ship, imp_tar) = trade::trade_route_margin(s, other, c, g);
            if imp_m > 0.15 {
                let other_sup = f(s.mkt_supply[SimState::mkt_idx(other, g)]).max(0.0);
                let my_dem = f(s.mkt_demand[SimState::mkt_idx(c, g)]).max(0.0);
                let est_vol = (other_sup * 0.22).min(my_dem * 0.35 + 4.0).clamp(1.0, 28.0);
                let existing = s
                    .trade_routes
                    .iter()
                    .find(|r| {
                        r.active
                            && r.from_country as usize == other
                            && r.to_country as usize == c
                            && r.good_id as usize == g
                    })
                    .map(|r| r.id as i32)
                    .unwrap_or(-1);
                opps.push(Opp {
                    is_import: true,
                    partner: other,
                    good_id: g,
                    src_price: other_p,
                    dst_price: my_p,
                    ship_cost: f(imp_ship),
                    unit_tariff: f(imp_tar),
                    unit_margin: f(imp_m),
                    est_volume: f(est_vol),
                    est_profit: f(imp_m * est_vol),
                    active_route_id: existing,
                });
            }

            let (exp_m, exp_ship, exp_tar) = trade::trade_route_margin(s, c, other, g);
            if exp_m > 0.15 {
                let my_sup = f(s.mkt_supply[SimState::mkt_idx(c, g)]).max(0.0);
                let other_dem = f(s.mkt_demand[SimState::mkt_idx(other, g)]).max(0.0);
                let est_vol = (my_sup * 0.22).min(other_dem * 0.35 + 4.0).clamp(1.0, 28.0);
                let existing = s
                    .trade_routes
                    .iter()
                    .find(|r| {
                        r.active
                            && r.from_country as usize == c
                            && r.to_country as usize == other
                            && r.good_id as usize == g
                    })
                    .map(|r| r.id as i32)
                    .unwrap_or(-1);
                opps.push(Opp {
                    is_import: false,
                    partner: other,
                    good_id: g,
                    src_price: my_p,
                    dst_price: other_p,
                    ship_cost: f(exp_ship),
                    unit_tariff: f(exp_tar),
                    unit_margin: f(exp_m),
                    est_volume: f(est_vol),
                    est_profit: f(exp_m * est_vol),
                    active_route_id: existing,
                });
            }
        }
    }

    opps.sort_by(|a, b| {
        b.est_profit
            .partial_cmp(&a.est_profit)
            .unwrap_or(std::cmp::Ordering::Equal)
    });
    if opps.len() > 60 {
        opps.truncate(60);
    }

    let mut out = String::with_capacity(4096);
    let _ = write!(out, "{{\"countryId\":{},\"opportunities\":[", c);
    for (i, o) in opps.iter().enumerate() {
        if i > 0 {
            out.push(',');
        }
        let (fc, tc) = if o.is_import {
            (o.partner, c)
        } else {
            (c, o.partner)
        };
        let _ = write!(
            out,
            "{{\"direction\":\"{}\",\"fromCountryId\":{},\"toCountryId\":{},\"partnerId\":{},\"goodId\":{},\"srcPrice\":{:.2},\"dstPrice\":{:.2},\"shipCost\":{:.2},\"unitTariff\":{:.2},\"unitMargin\":{:.2},\"estVolume\":{:.1},\"estProfit\":{:.1},\"activeRouteId\":{}}}",
            if o.is_import { "import" } else { "export" },
            fc,
            tc,
            o.partner,
            o.good_id,
            o.src_price,
            o.dst_price,
            o.ship_cost,
            o.unit_tariff,
            o.unit_margin,
            o.est_volume,
            o.est_profit,
            o.active_route_id
        );
    }
    out.push_str("]}");
    store_json(out)
}


#[no_mangle]
pub extern "C" fn sim_get_daughters_json(country_id: u32) -> i32 {
    let guard = SIM.lock().unwrap();
    let Some(s) = guard.as_ref() else {
        return 0;
    };
    let json = crate::daughters::write_daughters_json(s, country_id as usize);
    store_json(json) as i32
}

#[no_mangle]
pub extern "C" fn sim_spawn_daughter_country(
    parent_id: u32,
    tier: u32,
    states_ptr: u32,
    states_len: u32,
    name_ptr: u32,
    name_len: u32,
) -> i32 {
    let mut guard = SIM.lock().unwrap();
    let Some(s) = guard.as_mut() else {
        return -1;
    };
    if states_ptr == 0 || states_len == 0 || states_len > 256 {
        return -1;
    }
    let state_ids: Vec<usize> = unsafe {
        let bytes = std::slice::from_raw_parts(states_ptr as *const u8, (states_len as usize) * 2);
        bytes
            .chunks_exact(2)
            .map(|c| u16::from_le_bytes([c[0], c[1]]) as usize)
            .collect()
    };
    let custom_name = if name_ptr != 0 && name_len > 0 && name_len <= 128 {
        unsafe {
            let bytes = std::slice::from_raw_parts(name_ptr as *const u8, name_len as usize);
            std::str::from_utf8(bytes).ok()
        }
    } else {
        None
    };
    match crate::daughters::spawn_daughter_country(
        s,
        parent_id as usize,
        &state_ids,
        tier as u8,
        custom_name,
    ) {
        Ok(child_id) => child_id as i32,
        Err(_) => -1,
    }
}

#[no_mangle]
pub extern "C" fn sim_get_gov_mechanics_json(country_id: u32) -> i32 {
    let guard = SIM.lock().unwrap();
    let Some(s) = guard.as_ref() else {
        return 0;
    };
    let json = crate::gov_mech::write_gov_mechanics_json(s, country_id as usize);
    store_json(json) as i32
}

#[no_mangle]
pub extern "C" fn sim_get_camps_json() -> i32 {
    let guard = SIM.lock().unwrap();
    let Some(s) = guard.as_ref() else {
        return 0;
    };
    let json = crate::camps::write_camps_json(s);
    store_json(json) as i32
}

#[no_mangle]
pub extern "C" fn sim_get_world_news_json(since_week: i32) -> i32 {
    let guard = SIM.lock().unwrap();
    let Some(s) = guard.as_ref() else {
        return 0;
    };
    let json = crate::camps::write_world_news_json(s, since_week);
    store_json(json) as i32
}

#[no_mangle]
pub extern "C" fn sim_get_country_nickname(country_id: u32) -> u8 {
    let guard = SIM.lock().unwrap();
    let Some(s) = guard.as_ref() else {
        return 0;
    };
    let cid = country_id as usize;
    s.gov_mech.get(cid).map(|g| g.nickname_code).unwrap_or(0)
}

#[no_mangle]
pub extern "C" fn sim_set_camp_name(country_id: u32, name_ptr: u32, name_len: u32) -> i32 {
    let mut guard = SIM.lock().unwrap();
    let Some(s) = guard.as_mut() else {
        return 0;
    };
    if name_ptr == 0 || name_len == 0 || name_len > 128 {
        return 0;
    }
    let name = unsafe {
        let bytes = std::slice::from_raw_parts(name_ptr as *const u8, name_len as usize);
        match std::str::from_utf8(bytes) {
            Ok(v) => v,
            Err(_) => return 0,
        }
    };
    if crate::camps::set_camp_name(s, country_id as usize, name) { 1 } else { 0 }
}