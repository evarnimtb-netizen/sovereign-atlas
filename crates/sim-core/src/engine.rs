//! Top-level simulation step orchestration, binary init, full save/load,
//! command dispatch (all 21 opcodes), richness breakdown, and map-mode metric export.

use crate::ai;
use crate::budget;
use crate::catalog::{
    default_extended_laws, good_mask_for_tech, BLD_ADMIN_CENTER, BLD_BANK_EXCHANGE, BLD_CANAL_LOCK,
    BLD_PORT_DOCK, BLD_RAIL_DEPOT, BLD_ROAD_DEPOT, BLD_TRADE_COMPANY, BLD_UNIVERSITY,
    BLD_URBAN_MARKET, BLD_WAREHOUSE, BUILDINGS, BUILDING_COUNT, GOODS, GOOD_COUNT, IG_COUNT,
    LEGACY_LAW_CATEGORY_COUNT, PROFESSIONS, PROFESSION_COUNT,
};
use crate::economy;
use crate::leaders;
use crate::logistics;
use crate::politics;
use crate::state::{
    Agreement, AgreementKind, AiLogEntry, BitSet512, ChronicleEntry, ConstructionItem, DiplomaticPlay,
    EdgeKind, GraphEdge, JournalEntry, LawEnactment, Leader, PendingEvent, SimState, Theater,
    TradeRoute, War, HISTORY_CAP, MAX_CABINET_ROLES,
};
use crate::trade;
use crate::warfare;

pub const INIT_MAGIC: [u8; 4] = *b"SINI";
pub const INIT_VERSION: u32 = 2;
pub const EXT_MAGIC: [u8; 4] = *b"EXT1";
pub const V5_TRAILER_MAGIC: [u8; 4] = *b"V5T1";
pub const V8_TRAILER_MAGIC: [u8; 4] = *b"V8T1";
pub const V9_TRAILER_MAGIC: [u8; 4] = *b"V9E1";
pub const V9P_TRAILER_MAGIC: [u8; 4] = *b"V9P1";
pub const V9M_TRAILER_MAGIC: [u8; 4] = *b"V9M1";
pub const V9C_TRAILER_MAGIC: [u8; 4] = *b"V9C1";
pub const V9A_TRAILER_MAGIC: [u8; 4] = *b"V9A1";
pub const V9D_TRAILER_MAGIC: [u8; 4] = *b"V9D1";
pub const V9W_TRAILER_MAGIC: [u8; 4] = *b"V9W1";
pub const V9S_TRAILER_MAGIC: [u8; 4] = *b"V9S1";
pub const V9V_TRAILER_MAGIC: [u8; 4] = *b"V9V1";
pub const V9V2_TRAILER_MAGIC: [u8; 4] = *b"V9V2";
pub const V9I_TRAILER_MAGIC: [u8; 4] = *b"V9I1";
pub const V9K_TRAILER_MAGIC: [u8; 4] = *b"V9K1";
pub const V9X_TRAILER_MAGIC: [u8; 4] = *b"V9X1";
pub const V9B_TRAILER_MAGIC: [u8; 4] = *b"V9B1";
pub const V9T_TRAILER_MAGIC: [u8; 4] = *b"V9T1";
pub const V9U_TRAILER_MAGIC: [u8; 4] = *b"V9U1";
pub const V9G_TRAILER_MAGIC: [u8; 4] = *b"V9G1";
pub const V9R_TRAILER_MAGIC: [u8; 4] = *b"V9R1";
pub const V9U2_TRAILER_MAGIC: [u8; 4] = *b"V9U2";
pub const V9D2_TRAILER_MAGIC: [u8; 4] = *b"V9D2";
pub const V9M2_TRAILER_MAGIC: [u8; 4] = *b"V9M2";
pub const V9L1_TRAILER_MAGIC: [u8; 4] = *b"V9L1";
pub const V9C2_TRAILER_MAGIC: [u8; 4] = *b"V9C2";

// Command opcodes strictly matching `src/types/commands.ts`
pub const OP_BUILD: i32 = 1;
pub const OP_DEMOLISH: i32 = 2;
pub const OP_SET_PM: i32 = 3;
pub const OP_SET_TAX_RATE: i32 = 4;
pub const OP_SET_TARIFF: i32 = 5;
pub const OP_ADD_TRADE_ROUTE: i32 = 6;
pub const OP_CANCEL_TRADE_ROUTE: i32 = 7;
pub const OP_START_LAW_ENACTMENT: i32 = 8;
pub const OP_CANCEL_LAW_ENACTMENT: i32 = 9;
pub const OP_SET_IG_GOV: i32 = 10;
pub const OP_APPOINT_LEADER: i32 = 11;
pub const OP_HIRE_POOL_LEADER: i32 = 12;
pub const OP_RESOLVE_EVENT: i32 = 13;
pub const OP_CREATE_AGREEMENT: i32 = 14;
pub const OP_BREAK_AGREEMENT: i32 = 15;
pub const OP_DECLARE_WAR: i32 = 16;
pub const OP_OFFER_PEACE: i32 = 17;
pub const OP_SET_THEATER_POSTURE: i32 = 18;
pub const OP_SET_SUBSIDY: i32 = 19;
pub const OP_SET_BUDGET_SLIDERS: i32 = 20;
pub const OP_SET_PLAYER_COUNTRY: i32 = 21;
pub const OP_BATCH_SET_BUILDING_PM: i32 = 22;
pub const OP_SELECT_TECH: i32 = 23;
pub const OP_DIPLOMATIC_ACTION: i32 = 24;
pub const OP_START_DIPLOMATIC_PLAY: i32 = 25;
pub const OP_BACK_DOWN_PLAY: i32 = 26;
pub const OP_SUPPORT_PLAY_SIDE: i32 = 27;
pub const OP_TRIGGER_JOURNAL_DECISION: i32 = 28;
pub const OP_NATIONALIZE_BUILDING: i32 = 29;
pub const OP_PRIVATIZE_BUILDING: i32 = 30;
pub const OP_FOREIGN_INVEST_BUILDING: i32 = 31;
pub const OP_SET_CONSUMPTION_TAX: i32 = 32;
pub const OP_SET_BULK_TARIFF: i32 = 33;
pub const OP_DECLARE_BANKRUPTCY: i32 = 34;
pub const OP_SET_MILITARY_FACTORS: i32 = 35;
pub const OP_SET_AI_AUTOMATION: i32 = 36;
pub const OP_SET_BUILDING_LOCK: i32 = 37;
pub const OP_SET_ROUTE_LOCK: i32 = 38;
pub const OP_FUND_RIVAL_WING: i32 = 39;
pub const OP_SPONSOR_PRESS_ON_ISSUE: i32 = 40;
pub const OP_CALL_EARLY_ASSEMBLY: i32 = 41;
pub const OP_ENFORCE_DISCIPLINE_PURGE: i32 = 42;
pub const OP_SET_ENVOY_TASK: i32 = 43;
pub const OP_SET_GOVERNMENT_COALITION: i32 = 44;
pub const OP_SET_IG_STANCE: i32 = 45;
pub const OP_SET_PARTY_STANCE: i32 = 46;
pub const OP_SET_ACTIVIST_STANCE: i32 = 47;
pub const OP_SET_STATE_DECREE: i32 = 48;
pub const OP_SET_FREE_PORT: i32 = 49;
pub const OP_SET_INSTITUTION_LEVEL: i32 = 50;
pub const OP_SET_THEATER_META: i32 = 51;
pub const OP_SET_MOBILIZATION: i32 = 52;
pub const OP_RESOLVE_LAW_VOTE: i32 = 53;
pub const OP_NEGOTIATE_LAW_IG: i32 = 54;
pub const OP_COLONY_FOUND: i32 = 55;
pub const OP_COLONY_POLICY: i32 = 56;
pub const OP_COLONY_INVEST: i32 = 57;
pub const OP_COLONY_DISPUTE: i32 = 58;
pub const OP_CONGRESS_INTERVENE: i32 = 59;
pub const OP_SET_EXPORT_TARIFF: i32 = 60;
pub const OP_SET_BULK_EXPORT_TARIFF: i32 = 61;
pub const OP_CANCEL_CONSTRUCTION: i32 = 62;
pub const OP_CREATE_DAUGHTER_COUNTRY: i32 = 63;
pub const OP_SET_DAUGHTER_TIER: i32 = 64;
pub const OP_ANNEX_DAUGHTER: i32 = 65;
pub const OP_GOV_ACTION: i32 = 66;
pub const OP_CAMP_FOUND: i32 = 67;
pub const OP_CAMP_MOVE: i32 = 68;
pub const OP_CAMP_UPGRADE: i32 = 69;
pub const OP_CAMP_ACTION: i32 = 70;
pub const OP_CAMP_SETTLE: i32 = 71;

#[inline]
fn read_u8(buf: &[u8], off: &mut usize) -> Result<u8, &'static str> {
    if *off + 1 > buf.len() {
        return Err("Unexpected EOF (u8)");
    }
    let v = buf[*off];
    *off += 1;
    Ok(v)
}

#[inline]
fn read_u16(buf: &[u8], off: &mut usize) -> Result<u16, &'static str> {
    if *off + 2 > buf.len() {
        return Err("Unexpected EOF (u16)");
    }
    let v = u16::from_le_bytes(buf[*off..*off + 2].try_into().unwrap());
    *off += 2;
    Ok(v)
}

#[inline]
fn read_i16(buf: &[u8], off: &mut usize) -> Result<i16, &'static str> {
    Ok(read_u16(buf, off)? as i16)
}

#[inline]
fn read_u32(buf: &[u8], off: &mut usize) -> Result<u32, &'static str> {
    if *off + 4 > buf.len() {
        return Err("Unexpected EOF (u32)");
    }
    let v = u32::from_le_bytes(buf[*off..*off + 4].try_into().unwrap());
    *off += 4;
    Ok(v)
}

#[inline]
fn read_i32(buf: &[u8], off: &mut usize) -> Result<i32, &'static str> {
    Ok(read_u32(buf, off)? as i32)
}

#[inline]
fn read_f32(buf: &[u8], off: &mut usize) -> Result<f32, &'static str> {
    if *off + 4 > buf.len() {
        return Err("Unexpected EOF (f32)");
    }
    let v = f32::from_le_bytes(buf[*off..*off + 4].try_into().unwrap());
    *off += 4;
    Ok(if v.is_finite() { v } else { 0.0 })
}

/// Initializes a full `SimState` from the compact `"SINI"` binary buffer (v1 or v2) encoded by `wasmBridge.ts`.
pub fn init_from_binary(bytes: &[u8]) -> Result<SimState, &'static str> {
    if bytes.len() < 32 || &bytes[0..4] != &INIT_MAGIC {
        return Err("Invalid init magic");
    }
    let mut off = 4usize;
    let ver = read_u32(bytes, &mut off)?;
    if ver != 1 && ver != INIT_VERSION {
        return Err("Unsupported init version");
    }
    let n_states = read_u32(bytes, &mut off)? as usize;
    let n_countries = read_u32(bytes, &mut off)? as usize;
    let n_edges = read_u32(bytes, &mut off)? as usize;
    let seed = read_u32(bytes, &mut off)? as u64;
    let player_country_id = read_u32(bytes, &mut off)? as u16;
    let n_leaders = read_u32(bytes, &mut off)? as usize;
    let start_year = if ver >= 2 {
        read_u32(bytes, &mut off)?.clamp(1500, 2100) as u16
    } else {
        1667
    };

    let mut st = SimState::new(n_states, n_countries, seed);
    st.start_year = start_year;
    st.player_country_id = player_country_id.min(n_countries.saturating_sub(1) as u16);

    // States section (48 bytes each)
    let mut init_pop = vec![100_000.0f32; n_states];
    let mut init_lit = vec![0.25f32; n_states];
    for s in 0..n_states {
        let owner = read_i32(bytes, &mut off)?;
        let terrain = read_u8(bytes, &mut off)?;
        let coastal = read_u8(bytes, &mut off)?;
        let river = read_u8(bytes, &mut off)?;
        let climate = read_u8(bytes, &mut off)?;
        let harbor = read_f32(bytes, &mut off)?;
        let area = read_f32(bytes, &mut off)?;
        for r in 0..6 {
            st.state_res_caps[s * 6 + r] = read_f32(bytes, &mut off)?.max(0.0);
        }
        let pop_t = read_f32(bytes, &mut off)?.max(10_000.0);
        let lit = read_f32(bytes, &mut off)?.clamp(0.05, 0.95);

        st.state_owner[s] = owner;
        st.state_initial_owner[s] = owner;
        st.state_terrain[s] = terrain;
        st.state_climate[s] = climate.min(4);
        st.state_coastal[s] = coastal;
        st.state_river[s] = river;
        st.state_harbor[s] = harbor.clamp(0.0, 1.0);
        st.state_area_km2[s] = area.max(500.0);
        st.state_pop_total[s] = pop_t;
        st.state_avg_lit[s] = lit;
        init_pop[s] = pop_t;
        init_lit[s] = lit;
    }

    // Edges section (16 bytes each)
    st.edges.reserve(n_edges);
    for _ in 0..n_edges {
        let from = read_u16(bytes, &mut off)?;
        let to = read_u16(bytes, &mut off)?;
        let kind_raw = read_u8(bytes, &mut off)?;
        off += 3; // pad
        let distance_km = read_f32(bytes, &mut off)?.max(1.0);
        let terrain_mult = read_f32(bytes, &mut off)?.max(0.2);
        let kind = match kind_raw {
            1 => EdgeKind::River,
            2 => EdgeKind::Sea,
            3 => EdgeKind::Strait,
            _ => EdgeKind::Land,
        };
        st.edges.push(GraphEdge {
            from,
            to,
            distance_km,
            terrain_mult,
            kind,
        });
    }
    st.rebuild_adjacency();

    // Countries section (36 bytes each; SINI v2 carries 7 legacy starting laws, 7..15 derived universally)
    for c in 0..n_countries {
        let cap_state = read_u16(bytes, &mut off)?;
        let tech = read_u8(bytes, &mut off)?;
        let mut legacy = [0u8; LEGACY_LAW_CATEGORY_COUNT];
        for cat in 0..LEGACY_LAW_CATEGORY_COUNT {
            let v = read_u8(bytes, &mut off)?;
            legacy[cat] = v;
            st.country_laws[SimState::law_idx(c, cat)] = v;
        }
        let ext = default_extended_laws(&legacy, tech.min(6));
        for i in 0..9 {
            st.country_laws[SimState::law_idx(c, LEGACY_LAW_CATEGORY_COUNT + i)] = ext[i];
        }
        let culture_code = read_u8(bytes, &mut off)?;
        let name_culture = read_u8(bytes, &mut off)? % (leaders::NAME_CULTURE_COUNT as u8);
        st.country_name_culture[c] = name_culture;
        st.varn.set_culture(c, crate::varn::CulturePack::from_code(culture_code));
        let init_regime = politics::regime_from_laws(legacy[0], legacy[1]);
        st.varn.set_regime(c, init_regime);
        let treasury = read_f32(bytes, &mut off)?;
        let tax_rate = read_f32(bytes, &mut off)?.clamp(0.05, 0.55);
        let tariff = read_f32(bytes, &mut off)?.clamp(0.0, 0.75);
        let base_lit = read_f32(bytes, &mut off)?.clamp(0.05, 0.95);
        let _pop_scale = read_f32(bytes, &mut off)?;
        let starting_tech_mask = if ver >= 2 {
            read_u32(bytes, &mut off)?
        } else {
            let _ = read_f32(bytes, &mut off)?;
            0u32
        };

        st.country_capital_state[c] = cap_state.min(n_states.saturating_sub(1) as u16);
        st.country_tech_level[c] = tech.min(6);
        st.country_good_mask[c] = good_mask_for_tech(st.country_tech_level[c]);
        st.country_tech_unlocked[c] = starting_tech_mask;
        st.country_treasury[c] = treasury;
        st.country_tax_rate[c] = tax_rate;
        st.country_tariff_level[c] = tariff;
        st.country_literacy[c] = base_lit;
        for g in 0..GOOD_COUNT {
            st.mkt_tariff[SimState::mkt_idx(c, g)] = tariff;
        }
    }

    // Buildings section
    let n_blds = read_u32(bytes, &mut off)? as usize;
    for _ in 0..n_blds {
        let sid = read_u16(bytes, &mut off)? as usize;
        let bid = read_u8(bytes, &mut off)? as usize;
        let pm = read_u8(bytes, &mut off)?.min(2);
        let level = read_f32(bytes, &mut off)?.max(0.0);
        if sid < n_states && bid < BUILDING_COUNT {
            let idx = SimState::bld_idx(sid, bid);
            st.bld_level[idx] = level;
            st.bld_pm[idx] = pm;
            st.bld_occupancy[idx] = 0.92;
        }
    }

    // Seed baseline agrarian extraction so every state starts economically alive.
    for s in 0..n_states {
        let g_idx = SimState::bld_idx(s, 0);
        if st.bld_level[g_idx] < 1.0 && st.state_res_caps[s * 6] >= 1.0 {
            st.bld_level[g_idx] = (st.state_res_caps[s * 6] * 0.4).clamp(1.0, 4.0);
        }
        let w_idx = SimState::bld_idx(s, 1);
        if st.bld_level[w_idx] < 1.0 && st.state_res_caps[s * 6 + 1] >= 2.0 {
            st.bld_level[w_idx] = (st.state_res_caps[s * 6 + 1] * 0.3).clamp(1.0, 3.0);
        }
    }

    // Seed 100% universal regional good endowments & Victoria 3 building ownership.
    economy::seed_regional_good_endowments(&mut st);
    economy::seed_initial_building_ownership(&mut st);

    // Seed fixed-slot n_states * 12 Pops proportional to local buildings + rural baseline.
    let base_shares: [f32; PROFESSION_COUNT] = [
        0.012, 0.008, 0.025, 0.018, 0.012, 0.020, 0.032, 0.065, 0.030, 0.018, 0.520, 0.240,
    ];
    for s in 0..n_states {
        let total = init_pop[s];
        let lit = init_lit[s];
        // Boost skilled shares slightly where banks/unis/ports/guilds exist.
        let commerce = st.bld_level[SimState::bld_idx(s, BLD_BANK_EXCHANGE)]
            + st.bld_level[SimState::bld_idx(s, BLD_TRADE_COMPANY)]
            + st.bld_level[SimState::bld_idx(s, BLD_PORT_DOCK)]
            + st.bld_level[SimState::bld_idx(s, BLD_URBAN_MARKET)];
        let civic = st.bld_level[SimState::bld_idx(s, BLD_UNIVERSITY)]
            + st.bld_level[SimState::bld_idx(s, BLD_ADMIN_CENTER)];
        let mut weights = base_shares;
        weights[1] += commerce * 0.0018;
        weights[2] += commerce * 0.0045;
        weights[8] += (commerce + civic) * 0.0040;
        weights[3] += civic * 0.0035;
        weights[4] += civic * 0.0040;
        let wsum: f32 = weights.iter().sum();

        for p in 0..PROFESSION_COUNT {
            let pidx = SimState::pop_idx(s, p);
            let pdef = &PROFESSIONS[p];
            let cnt = total * (weights[p] / wsum);
            st.pop_count[pidx] = cnt;
            st.pop_wage[pidx] = pdef.base_wage;
            st.pop_sol[pidx] = match pdef.stratum {
                2 => 18.0,
                1 => 11.5,
                _ => 7.2,
            } + (commerce * 0.16).min(3.5);
            st.pop_literacy[pidx] = (lit * 0.7 + pdef.literacy_drift * 0.45).clamp(0.05, 0.96);
            st.pop_unrest[pidx] = 0.06;
            st.pop_wealth[pidx] = (cnt * 0.001) * st.pop_sol[pidx] * (1.0 + pdef.stratum as f32 * 0.4);
        }
    }

    // Leaders section (16 bytes each)
    for _ in 0..n_leaders {
        let cid = read_u16(bytes, &mut off)?;
        let role = read_u8(bytes, &mut off)?;
        let ig_id = read_u8(bytes, &mut off)?;
        let ideology_id = read_u8(bytes, &mut off)?;
        let age = read_u8(bytes, &mut off)?;
        let admin = read_u8(bytes, &mut off)?.clamp(1, 10);
        let econ = read_u8(bytes, &mut off)?.clamp(1, 10);
        let diplo = read_u8(bytes, &mut off)?.clamp(1, 10);
        let military = read_u8(bytes, &mut off)?.clamp(1, 10);
        let _pad = read_u16(bytes, &mut off)?;
        let name_seed = read_u32(bytes, &mut off)?;

        if (cid as usize) < n_countries && (role as usize) < MAX_CABINET_ROLES {
            let lid = st.alloc_id();
            let clamped_ig = ig_id.min((IG_COUNT - 1) as u8);
            st.leaders.push(Leader {
                id: lid,
                name_seed,
                assigned_country: cid as i16,
                role,
                ig_id: clamped_ig,
                ideology_id: ideology_id.min(11),
                personal_ideology: leaders::roll_personal_ideology_for_ig(clamped_ig, name_seed),
                age,
                admin,
                econ,
                diplo,
                military,
                loyalty: 0.78,
                trait_flags: 0,
                alive: true,
            });
            st.country_cabinet[cid as usize][role as usize] = lid as i32;
        }
    }

    leaders::ensure_country_leadership(&mut st);
    leaders::seed_talent_pool(&mut st, 22);

    // Seed initial trade routes across polities so maritime hubs & city-states live from day 1.
    if n_countries >= 4 {
        let mut seeded_routes = 0usize;
        let max_routes = n_countries.min(128);
        for c in 0..n_countries {
            let next = (c + 1) % n_countries;
            let good_a = (c * 3) % 13;
            let rid = st.alloc_id();
            st.trade_routes.push(TradeRoute {
                id: rid,
                from_country: c as u16,
                to_country: next as u16,
                good_id: if good_a == 9 { 10 } else { good_a as u8 },
                volume: 6.0 + ((c % 4) as f32) * 2.5,
                profit: 0.0,
                tariff_paid: 0.0,
                active: true,
                embargoed: false,
            });
            seeded_routes += 1;
            if seeded_routes >= max_routes {
                break;
            }
        }
    }

    // Seed universal baseline bilateral relations & default automated envoys.
    warfare::init_baseline_relations(&mut st);
    for c in 0..n_countries {
        st.envoy_tasks[c] = [1, 6, 0, 0];
    }
    st.varn.hydrate_to_full(st.player_country_id as usize);
    logistics::invalidate_cache();
    economy::invalidate_scratch();
    politics::invalidate_scratch();
    warfare::invalidate_scratch();
    st.logistics_dirty = true;
    logistics::recompute_logistics_if_dirty(&mut st);
    let init_treasury = st.country_treasury.clone();
    economy::tick_economy_week(&mut st);
    trade::tick_trade_week(&mut st);
    // Compute initial country GDP & bureaucracy BEFORE budget warmup so Day-1 balance matches Week 1!
    economy::recompute_aggregates(&mut st);
    budget::tick_budget_week(&mut st);
    politics::tick_politics_week(&mut st);
    politics::tick_varn_week(&mut st);
    warfare::tick_warfare_week(&mut st);
    warfare::refresh_envoy_targets_no_tick(&mut st);
    // Re-evaluate steady-state weekly income/expense once bureaucracy & trade are live,
    // and seed GDP-proportional starting treasuries (~8 weeks of fiscal base: 1667 France ~£35k-55k, 1-state duchies ~£2k-5k).
    let _ = init_treasury;
    economy::recompute_aggregates(&mut st);
    budget::tick_budget_week(&mut st);
    for c in 0..n_countries {
        let gdp_fiscal = st.country_gdp[c].max(100.0) * economy::FISCAL_SCALE;
        st.country_treasury[c] = (gdp_fiscal * 1.4).clamp(2_000.0, 65_000.0);
        st.country_investment_pool[c] = (gdp_fiscal * 0.35).clamp(800.0, 18_000.0);
        st.country_debt[c] = 0.0;
        st.country_legitimacy[c] = politics::compute_legitimacy_breakdown(&st, c).0;
    }
    politics::tick_journal_month(&mut st);
    budget::record_history_snapshot(&mut st);
    trade::rebuild_trade_arcs(&mut st);
    st.export_version = st.export_version.wrapping_add(1);

    Ok(st)
}

/// Computes the 5-factor causal "Why Is This State Rich?" breakdown for `state_id`.
/// Zero magic modifiers—purely derived from physical trade, capital, skill, leadership, and fiscal state.
pub fn compute_state_richness(state: &SimState, state_id: usize) -> [(&'static str, f32, f32); 5] {
    if state_id >= state.n_states {
        return [
            ("Trade Position", 0.0, 0.2),
            ("Capital & Scale", 0.0, 0.2),
            ("Workforce Skill", 0.0, 0.2),
            ("Leadership", 0.0, 0.2),
            ("Fiscal Health", 0.0, 0.2),
        ];
    }
    let owner = state.state_owner[state_id];
    let c = if owner >= 0 && (owner as usize) < state.n_countries {
        owner as usize
    } else {
        0
    };

    let ports = state.bld_level[SimState::bld_idx(state_id, BLD_PORT_DOCK)];
    let warehouse = state.bld_level[SimState::bld_idx(state_id, BLD_WAREHOUSE)];
    let trade_co = state.bld_level[SimState::bld_idx(state_id, BLD_TRADE_COMPANY)];
    let canal = state.bld_level[SimState::bld_idx(state_id, BLD_CANAL_LOCK)];
    let rail = state.bld_level[SimState::bld_idx(state_id, BLD_RAIL_DEPOT)];
    let road = state.bld_level[SimState::bld_idx(state_id, BLD_ROAD_DEPOT)];
    let market = state.bld_level[SimState::bld_idx(state_id, BLD_URBAN_MARKET)];
    let bank = state.bld_level[SimState::bld_idx(state_id, BLD_BANK_EXCHANGE)];
    let uni = state.bld_level[SimState::bld_idx(state_id, BLD_UNIVERSITY)];

    let mut ind_levels = 0.0f32;
    for b in 0..15 {
        ind_levels += state.bld_level[SimState::bld_idx(state_id, b)];
    }

    let harbor = if state.state_coastal[state_id] != 0 { state.state_harbor[state_id] } else { 0.0 };
    let access = state.state_market_access[state_id].clamp(0.0, 1.0);
    let trade_pos = (harbor * 25.0 + ports * 7.5 + warehouse * 5.5 + trade_co * 6.5 + canal * 4.0 + access * 22.0 + state.state_trade_vol[state_id] * 0.2).clamp(1.0, 100.0);
    let capital_scale = (ind_levels * 3.8 + market * 7.0 + bank * 9.5 + rail * 6.0 + road * 3.5).clamp(1.0, 100.0);
    let workforce_skill = (state.state_avg_lit[state_id] * 72.0 + uni * 8.0 + (state.state_avg_sol[state_id] - 4.0).max(0.0) * 1.4).clamp(1.0, 100.0);

    let cab = leaders::cabinet_bonuses(state, c);
    let leadership = (((cab[0] + cab[1] + cab[2]) / 3.0 - 0.7) * 120.0).clamp(1.0, 100.0);

    let debt_ratio = if state.country_credit_limit[c] > 0.0 {
        (state.country_debt[c] / state.country_credit_limit[c]).clamp(0.0, 1.5)
    } else {
        0.0
    };
    let control = state.state_control[state_id].clamp(0.0, 1.0);
    let tax_eff = (1.0 - (state.country_tax_rate[c] - 0.20).max(0.0) * 1.4).clamp(0.2, 1.0);
    let fiscal = (control * 40.0 + (1.0 - debt_ratio.min(1.0)) * 32.0 + tax_eff * 28.0 - state.state_unrest[state_id] * 18.0).clamp(1.0, 100.0);

    let sum = (trade_pos + capital_scale + workforce_skill + leadership + fiscal).max(1.0);
    [
        ("Trade Position", trade_pos, trade_pos / sum),
        ("Capital & Scale", capital_scale, capital_scale / sum),
        ("Workforce Skill", workforce_skill, workforce_skill / sum),
        ("Leadership", leadership, leadership / sum),
        ("Fiscal Health", fiscal, fiscal / sum),
    ]
}

/// Dispatches a single command from the 16-byte binary command buffer.
pub fn apply_command(state: &mut SimState, opcode: i32, arg1: i32, arg2: i32, val: f32) {
    match opcode {
        OP_BUILD => {
            let sid = (arg1 & 0xFFFF) as usize;
            let bid = ((arg1 >> 16) & 0xFFFF) as usize;
            let cid = arg2 as usize;
            let levels = val.round().max(1.0) as u16;
            if sid >= state.n_states || bid >= BUILDING_COUNT || cid >= state.n_countries {
                return;
            }
            if state.state_owner[sid] != cid as i32 {
                return;
            }
            let def = &BUILDINGS[bid];
            if def.requires_coastal && state.state_coastal[sid] == 0 {
                return;
            }
            if def.requires_river && state.state_river[sid] == 0 {
                return;
            }
            if def.pms[0].tech_req > state.country_tech_level[cid] {
                return;
            }
            state.construction_queue.push(ConstructionItem {
                country_id: cid as u16,
                state_id: sid as u16,
                building_id: bid as u8,
                target_levels: levels,
                progress: 0.0,
                total_cost: def.construction_cost * levels as f32,
                from_private: false,
            });
        }
        OP_DEMOLISH => {
            let sid = (arg1 & 0xFFFF) as usize;
            let bid = ((arg1 >> 16) & 0xFFFF) as usize;
            let cid = arg2 as usize;
            let levels = val.round().max(1.0);
            if sid < state.n_states && bid < BUILDING_COUNT && cid < state.n_countries {
                if state.state_owner[sid] == cid as i32 {
                    let idx = SimState::bld_idx(sid, bid);
                    state.bld_level[idx] = (state.bld_level[idx] - levels).max(0.0);
                    if def_is_logistics(bid) {
                        state.logistics_dirty = true;
                    }
                }
            }
        }
        OP_SET_PM => {
            let sid = (arg1 & 0xFFFF) as usize;
            let bid = ((arg1 >> 16) & 0xFFFF) as usize;
            let cid = arg2 as usize;
            let pm = val.round().clamp(0.0, 2.0) as usize;
            if sid < state.n_states && bid < BUILDING_COUNT && cid < state.n_countries {
                if state.state_owner[sid] == cid as i32
                    && BUILDINGS[bid].pms[pm].tech_req <= state.country_tech_level[cid]
                {
                    state.bld_pm[SimState::bld_idx(sid, bid)] = pm as u8;
                    if def_is_logistics(bid) {
                        state.logistics_dirty = true;
                    }
                }
            }
        }
        OP_SET_TAX_RATE => {
            let cid = arg1 as usize;
            if cid < state.n_countries {
                state.country_tax_rate[cid] = val.clamp(0.05, 0.55);
                state.country_legitimacy[cid] = politics::compute_legitimacy_breakdown(state, cid).0;
            }
        }
        OP_SET_TARIFF => {
            let cid = arg1 as usize;
            let gid = arg2 as usize;
            if cid < state.n_countries && gid < GOOD_COUNT {
                state.mkt_tariff[SimState::mkt_idx(cid, gid)] =
                    val.clamp(trade::MIN_TARIFF_RATE, trade::MAX_TARIFF_RATE);
            }
        }
        OP_ADD_TRADE_ROUTE => {
            let from_c = arg1 as usize;
            let to_c = (arg2 & 0xFFFF) as usize;
            let gid = ((arg2 >> 16) & 0xFFFF) as usize;
            if from_c < state.n_countries
                && to_c < state.n_countries
                && from_c != to_c
                && gid < GOOD_COUNT
                && gid != 9
            {
                let rid = state.alloc_id();
                state.trade_routes.push(TradeRoute {
                    id: rid,
                    from_country: from_c as u16,
                    to_country: to_c as u16,
                    good_id: gid as u8,
                    volume: val.clamp(1.0, 120.0),
                    profit: 0.0,
                    tariff_paid: 0.0,
                    active: true,
                    embargoed: false,
                });
                trade::rebuild_trade_arcs(state);
            }
        }
        OP_CANCEL_TRADE_ROUTE => {
            let rid = arg1 as u32;
            for r in &mut state.trade_routes {
                if r.id == rid {
                    r.active = false;
                }
            }
            state.trade_routes.retain(|r| r.active);
            trade::rebuild_trade_arcs(state);
        }
        OP_START_LAW_ENACTMENT => {
            let cid = arg1 as usize;
            let cat = (arg2 & 0xFF) as u8;
            let target = ((arg2 >> 8) & 0xFF) as u8;
            politics::start_law_enactment(state, cid, cat, target);
        }
        OP_CANCEL_LAW_ENACTMENT => {
            let cid = arg1 as usize;
            politics::cancel_law_enactment(state, cid);
        }
        OP_SET_IG_GOV => {
            let cid = arg1 as usize;
            let ig = arg2 as usize;
            if cid < state.n_countries && ig < IG_COUNT {
                state.ig_in_gov[SimState::ig_idx(cid, ig)] = if val >= 0.5 { 1 } else { 0 };
                politics::sync_varn_gov_from_igs(state, cid);
                state.country_legitimacy[cid] = politics::compute_legitimacy_breakdown(state, cid).0;
            }
        }
        OP_APPOINT_LEADER => {
            let cid = (arg1 & 0xFFFF) as usize;
            let role = ((arg1 >> 16) & 0xFF) as u8;
            let lid = arg2 as u32;
            leaders::appoint_leader(state, cid, role, lid);
        }
        OP_HIRE_POOL_LEADER => {
            let cid = arg1 as usize;
            let lid = arg2 as u32;
            leaders::hire_pool_leader(state, cid, lid);
        }
        OP_RESOLVE_EVENT => {
            let cid = (arg1 & 0xFFFF) as usize;
            let choice = ((arg1 >> 16) & 0xFF) as u8;
            let eid = arg2 as u32;
            politics::resolve_event(state, cid, eid, choice);
        }
        OP_CREATE_AGREEMENT => {
            let ca = arg1 as u16;
            let cb = (arg2 & 0xFFFF) as u16;
            let kind_raw = ((arg2 >> 16) & 0xFF) as u8;
            if (ca as usize) < state.n_countries && (cb as usize) < state.n_countries && ca != cb {
                let kind = match kind_raw {
                    1 => AgreementKind::CustomsUnion,
                    2 => AgreementKind::Alliance,
                    3 => AgreementKind::Embargo,
                    4 => AgreementKind::DefensivePact,
                    _ => AgreementKind::TradePact,
                };
                if !state.agreements.iter().any(|a| {
                    a.active
                        && a.kind == kind
                        && ((a.country_a == ca && a.country_b == cb)
                            || (a.country_a == cb && a.country_b == ca))
                }) {
                    state.agreements.push(Agreement {
                        country_a: ca,
                        country_b: cb,
                        kind,
                        active: true,
                        started_week: state.total_weeks,
                    });
                    state.logistics_dirty = true;
                }
            }
        }
        OP_BREAK_AGREEMENT => {
            let ca = arg1 as u16;
            let cb = (arg2 & 0xFFFF) as u16;
            let kind_raw = ((arg2 >> 16) & 0xFF) as u8;
            let kind = match kind_raw {
                1 => AgreementKind::CustomsUnion,
                2 => AgreementKind::Alliance,
                3 => AgreementKind::Embargo,
                4 => AgreementKind::DefensivePact,
                _ => AgreementKind::TradePact,
            };
            for a in &mut state.agreements {
                if a.active
                    && a.kind == kind
                    && ((a.country_a == ca && a.country_b == cb)
                        || (a.country_a == cb && a.country_b == ca))
                {
                    a.active = false;
                }
            }
            state.agreements.retain(|a| a.active);
            state.logistics_dirty = true;
        }
        OP_DECLARE_WAR => {
            let att = (arg1 & 0xFFFF) as u16;
            let def = ((arg1 >> 16) & 0xFFFF) as u16;
            let goal_kind = (arg2 & 0xFF) as u8;
            let goal_state = ((arg2 >> 8) & 0xFFFF) as i16;
            warfare::declare_war(state, att, def, goal_kind, goal_state);
        }
        OP_OFFER_PEACE => {
            let wid = arg1 as u32;
            let from_c = arg2 as u16;
            warfare::offer_peace(state, wid, from_c, val >= 0.5);
        }
        OP_SET_THEATER_POSTURE => {
            let tid = arg1 as u32;
            let cid = arg2 as u16;
            let posture = val.round().clamp(0.0, 2.0) as u8;
            warfare::set_theater_posture(state, tid, cid, posture);
        }
        OP_SET_SUBSIDY => {
            let sid = (arg1 & 0xFFFF) as usize;
            let bid = ((arg1 >> 16) & 0xFFFF) as usize;
            let cid = arg2 as usize;
            if sid < state.n_states && bid < BUILDING_COUNT && cid < state.n_countries {
                if state.state_owner[sid] == cid as i32 {
                    state.bld_subsidy[SimState::bld_idx(sid, bid)] = if val >= 0.5 { 1 } else { 0 };
                }
            }
        }
        OP_SET_BUDGET_SLIDERS => {
            let cid = arg1 as usize;
            if cid < state.n_countries {
                let admin = (arg2 & 0x3FF) as f32 * 0.01;
                let mil = ((arg2 >> 10) & 0x3FF) as f32 * 0.01;
                let infra = ((arg2 >> 20) & 0x3FF) as f32 * 0.01;
                state.country_admin_scale[cid] = admin.clamp(0.25, 2.0);
                state.country_military_scale[cid] = mil.clamp(0.25, 2.0);
                state.country_infra_scale[cid] = infra.clamp(0.25, 2.0);
                state.logistics_dirty = true;
            }
        }
        OP_SET_PLAYER_COUNTRY => {
            let cid = arg1 as usize;
            if cid < state.n_countries {
                state.player_country_id = cid as u16;
                state.varn.hydrate_to_full(cid);
            }
        }
        OP_BATCH_SET_BUILDING_PM => {
            let cid = arg1 as usize;
            let bid = arg2 as usize;
            let pm = val.round().clamp(0.0, 2.0) as usize;
            if cid < state.n_countries
                && bid < BUILDING_COUNT
                && BUILDINGS[bid].pms[pm].tech_req <= state.country_tech_level[cid]
            {
                let mut changed = false;
                for s in 0..state.n_states {
                    if state.state_owner[s] == cid as i32 {
                        let idx = SimState::bld_idx(s, bid);
                        if state.bld_level[idx] > 0.0 && state.bld_pm[idx] != pm as u8 {
                            state.bld_pm[idx] = pm as u8;
                            changed = true;
                        }
                    }
                }
                if changed && def_is_logistics(bid) {
                    state.logistics_dirty = true;
                }
            }
        }
        OP_SELECT_TECH => {
            let cid = arg1 as usize;
            let tid = (arg2 & 0xFF) as u8;
            budget::select_tech(state, cid, tid);
        }
        OP_DIPLOMATIC_ACTION => {
            let actor = arg1 as u16;
            let target = (arg2 & 0xFFFF) as u16;
            let kind = ((arg2 >> 16) & 0xFF) as u8;
            warfare::apply_diplomatic_action(state, actor, target, kind);
        }
        OP_START_DIPLOMATIC_PLAY => {
            let init = (arg1 & 0xFFFF) as u16;
            let targ = ((arg1 >> 16) & 0xFFFF) as u16;
            let gk = (arg2 & 0xFF) as u8;
            let gs = ((arg2 >> 8) & 0xFFFF) as i16;
            warfare::start_diplomatic_play(state, init, targ, gk, gs);
        }
        OP_BACK_DOWN_PLAY => {
            let pid = arg1 as u32;
            let cid = arg2 as u16;
            warfare::back_down_play(state, pid, cid);
        }
        OP_SUPPORT_PLAY_SIDE => {
            let pid = arg1 as u32;
            let cid = arg2 as u16;
            let side = val.round().clamp(1.0, 2.0) as u8;
            warfare::support_play_side(state, pid, cid, side);
        }
        OP_TRIGGER_JOURNAL_DECISION => {
            let cid = arg1 as usize;
            let tid = (arg2 & 0xFF) as u8;
            let choice = ((arg2 >> 8) & 0xFF) as u8;
            politics::trigger_journal_decision(state, cid, tid, choice);
        }
        OP_NATIONALIZE_BUILDING => {
            let sid = (arg1 & 0xFFFF) as usize;
            let bid = ((arg1 >> 16) & 0xFFFF) as usize;
            let cid = arg2 as usize;
            if sid < state.n_states
                && bid < BUILDING_COUNT
                && cid < state.n_countries
                && state.state_owner[sid] == cid as i32
            {
                let bi = SimState::bld_idx(sid, bid);
                let lvl = state.bld_level[bi];
                let non_state = (1.0 - state.bld_own_state[bi]).clamp(0.0, 1.0);
                if lvl > 0.01 && non_state > 0.01 {
                    let comp_cost = BUILDINGS[bid].construction_cost
                        * economy::CASH_PER_CONST_PT
                        * lvl
                        * non_state
                        * 0.55;
                    let headroom = (state.country_treasury[cid]
                        + state.country_credit_limit[cid]
                        - state.country_debt[cid])
                        .max(0.0);
                    if headroom >= comp_cost {
                        state.country_treasury[cid] -= comp_cost;
                        if state.country_treasury[cid] < 0.0 {
                            state.country_debt[cid] += -state.country_treasury[cid];
                            state.country_treasury[cid] = 0.0;
                        }
                        let sh_foreign = state.bld_own_foreign[bi].clamp(0.0, 1.0);
                        let fc = state.bld_foreign_country[bi] as usize;
                        if sh_foreign > 0.01 && fc < state.n_countries && fc != cid {
                            state.country_treasury[fc] +=
                                comp_cost * (sh_foreign / non_state) * 0.80;
                            warfare::modify_relation(state, cid, fc, -8.0);
                        }
                        state.set_building_ownership(bi, [0.0, 0.0, 0.0, 1.0, 0.0], u16::MAX);
                    }
                }
            }
        }
        OP_PRIVATIZE_BUILDING => {
            let sid = (arg1 & 0xFFFF) as usize;
            let bid = ((arg1 >> 16) & 0xFFFF) as usize;
            let cid = arg2 as usize;
            if sid < state.n_states
                && bid < BUILDING_COUNT
                && cid < state.n_countries
                && state.state_owner[sid] == cid as i32
            {
                let bi = SimState::bld_idx(sid, bid);
                let lvl = state.bld_level[bi];
                let sh_state = state.bld_own_state[bi].clamp(0.0, 1.0);
                if lvl > 0.01 && sh_state > 0.01 {
                    let proceeds = BUILDINGS[bid].construction_cost
                        * economy::CASH_PER_CONST_PT
                        * lvl
                        * sh_state
                        * 0.45;
                    state.country_treasury[cid] += proceeds;
                    let (da, dm, dc) = match bid {
                        0 | 1 | 4 => (0.55f32, 0.25f32, 0.20f32),
                        16 | 19 | 20 | 21 | 22 => (0.0, 0.65, 0.35),
                        _ => (0.0, 0.25, 0.75),
                    };
                    state.bld_own_aristocracy[bi] += sh_state * da;
                    state.bld_own_merchants[bi] += sh_state * dm;
                    state.bld_own_capitalists[bi] += sh_state * dc;
                    state.bld_own_state[bi] = 0.0;
                    state.normalize_building_ownership(bi);
                }
            }
        }
        OP_FOREIGN_INVEST_BUILDING => {
            let sid = (arg1 & 0xFFFF) as usize;
            let bid = ((arg1 >> 16) & 0xFFFF) as usize;
            let cid = arg2 as usize;
            let add_levels = val.round().clamp(1.0, 3.0);
            if sid < state.n_states && bid < BUILDING_COUNT && cid < state.n_countries {
                let target_owner = state.state_owner[sid];
                if target_owner >= 0
                    && (target_owner as usize) < state.n_countries
                    && target_owner != cid as i32
                {
                    let tc = target_owner as usize;
                    let def = &BUILDINGS[bid];
                    let hostile = warfare::are_countries_at_war(state, cid as u16, tc as u16)
                        || trade::has_agreement(
                            state,
                            cid as u16,
                            tc as u16,
                            AgreementKind::Embargo,
                        );
                    let bi = SimState::bld_idx(sid, bid);
                    let old_lvl = state.bld_level[bi].max(0.0);
                    let cap_ok = if def.resource_cap_idx < 6 {
                        let cap = state.state_res_caps[sid * 6 + def.resource_cap_idx as usize];
                        old_lvl + add_levels <= cap + 0.01
                    } else {
                        true
                    };
                    let phys_ok = (!def.requires_coastal || state.state_coastal[sid] != 0)
                        && (!def.requires_river || state.state_river[sid] != 0)
                        && def.pms[0].tech_req <= state.country_tech_level[cid]
                        && cap_ok;

                    if !hostile && phys_ok {
                        let invest_cost = def.construction_cost
                            * economy::CASH_PER_CONST_PT
                            * add_levels
                            * 1.10;
                        let headroom = (state.country_treasury[cid]
                            + state.country_credit_limit[cid]
                            - state.country_debt[cid])
                            .max(0.0);
                        if headroom >= invest_cost {
                            state.country_treasury[cid] -= invest_cost;
                            if state.country_treasury[cid] < 0.0 {
                                state.country_debt[cid] += -state.country_treasury[cid];
                                state.country_treasury[cid] = 0.0;
                            }
                            state.blend_building_ownership(
                                bi,
                                old_lvl,
                                add_levels,
                                [0.0, 0.0, 0.0, 0.0, 1.0],
                                Some(cid as u16),
                            );
                            state.bld_level[bi] = old_lvl + add_levels;
                            state.bld_occupancy[bi] = state.bld_occupancy[bi].max(0.45);
                            warfare::modify_relation(state, cid, tc, 3.0);
                            if def_is_logistics(bid) {
                                state.logistics_dirty = true;
                            }
                        }
                    }
                }
            }
        }
        OP_SET_CONSUMPTION_TAX => {
            let cid = arg1 as usize;
            let gid = arg2 as usize;
            if cid < state.n_countries && gid < GOOD_COUNT {
                state.mkt_consumption_tax[SimState::mkt_idx(cid, gid)] = val.clamp(0.0, 0.40);
            }
        }
        OP_SET_BULK_TARIFF => {
            let cid = arg1 as usize;
            let cat = (arg2 & 0xFF) as u8;
            trade::set_bulk_tariff(
                state,
                cid,
                cat,
                val.clamp(trade::MIN_TARIFF_RATE, trade::MAX_TARIFF_RATE),
            );
        }
        OP_SET_EXPORT_TARIFF => {
            let cid = arg1 as usize;
            let gid = arg2 as usize;
            trade::set_good_export_tariff(
                state,
                cid,
                gid,
                val.clamp(trade::MIN_TARIFF_RATE, trade::MAX_TARIFF_RATE),
            );
        }
        OP_SET_BULK_EXPORT_TARIFF => {
            let cid = arg1 as usize;
            let cat = (arg2 & 0xFF) as u8;
            trade::set_bulk_export_tariff(
                state,
                cid,
                cat,
                val.clamp(trade::MIN_TARIFF_RATE, trade::MAX_TARIFF_RATE),
            );
        }
        OP_CANCEL_CONSTRUCTION => {
            let sid = (arg1 & 0xFFFF) as usize;
            let bid = ((arg1 >> 16) & 0xFFFF) as usize;
            let cid = arg2 as usize;
            if sid < state.n_states && bid < BUILDING_COUNT && cid < state.n_countries {
                let any_lane = val < -0.5;
                let want_private = val >= 0.5;
                if let Some(pos) = state.construction_queue.iter().rposition(|q| {
                    q.country_id as usize == cid
                        && q.state_id as usize == sid
                        && q.building_id as usize == bid
                        && (any_lane || q.from_private == want_private)
                }) {
                    state.construction_queue.remove(pos);
                }
            }
        }
        OP_DECLARE_BANKRUPTCY => {
            let cid = arg1 as usize;
            budget::declare_bankruptcy(state, cid);
        }
        OP_SET_MILITARY_FACTORS => {
            let cid = arg1 as usize;
            if cid < state.n_countries {
                let mp = (arg2 & 0x3FF) as f32 * 0.01;
                let qual = ((arg2 >> 10) & 0x3FF) as f32 * 0.01;
                let sup = ((arg2 >> 20) & 0x3FF) as f32 * 0.01;
                state.country_mil_manpower[cid] = mp.clamp(0.4, 2.0);
                state.country_mil_quality[cid] = qual.clamp(0.4, 2.0);
                state.country_mil_supply[cid] = sup.clamp(0.4, 2.0);
            }
        }
        OP_SET_AI_AUTOMATION => {
            let cid = arg1 as usize;
            if cid < state.n_countries {
                state.country_auto_mask[cid] = (arg2 as u32 & 0xFFFF) as u16;
            }
        }
        OP_SET_BUILDING_LOCK => {
            let sid = (arg1 & 0xFFFF) as usize;
            let bid = ((arg1 >> 16) & 0xFFFF) as usize;
            let cid = arg2 as usize;
            if sid < state.n_states
                && bid < BUILDING_COUNT
                && cid < state.n_countries
                && state.state_owner[sid] == cid as i32
            {
                state.bld_locked[SimState::bld_idx(sid, bid)] = if val >= 0.5 { 1 } else { 0 };
            }
        }
        OP_SET_ROUTE_LOCK => {
            let rid = arg1 as u32;
            let locked = val >= 0.5;
            if locked {
                if !state.locked_routes.contains(&rid) {
                    state.locked_routes.push(rid);
                }
            } else {
                state.locked_routes.retain(|&x| x != rid);
            }
        }
        OP_FUND_RIVAL_WING => {
            let cid = arg1 as usize;
            let wid = arg2 as usize;
            let amt = val.clamp(0.5, 10.0);
            if cid < state.n_countries {
                if let Some(vc) = state.varn.countries.get_mut(cid) {
                    if let crate::varn::VerbResult::Ok { cost } = vc.fund_rival_wing(wid, amt) {
                        state.country_treasury[cid] =
                            (state.country_treasury[cid] - cost * 20.0).max(0.0);
                    }
                }
            }
        }
        OP_SPONSOR_PRESS_ON_ISSUE => {
            let cid = arg1 as usize;
            let axis = arg2 as usize;
            let pole = if val >= 0.0 { 1i8 } else { -1i8 };
            if cid < state.n_countries {
                if let Some(vc) = state.varn.countries.get_mut(cid) {
                    if let crate::varn::VerbResult::Ok { cost } = vc.sponsor_press(axis, pole, 26) {
                        state.country_treasury[cid] =
                            (state.country_treasury[cid] - cost * 20.0).max(0.0);
                    }
                }
            }
        }
        OP_CALL_EARLY_ASSEMBLY => {
            let cid = arg1 as usize;
            let pid = arg2 as usize;
            if cid < state.n_countries {
                if let Some(vc) = state.varn.countries.get_mut(cid) {
                    if let crate::varn::VerbResult::Ok { cost } = vc.call_early_assembly(pid) {
                        // Zero-mana: realistic administrative treasury expense instead of authority mana.
                        let fee = (cost * 50.0).clamp(300.0, 2_800.0);
                        state.country_treasury[cid] = (state.country_treasury[cid] - fee).max(0.0);
                    }
                }
            }
        }
        OP_ENFORCE_DISCIPLINE_PURGE => {
            let cid = arg1 as usize;
            let target_id = arg2 as usize;
            if cid < state.n_countries {
                if let Some(vc) = state.varn.countries.get_mut(cid) {
                    let party_id = if target_id < vc.wings.len() && vc.wings[target_id].alive {
                        vc.wings[target_id].party as usize
                    } else {
                        target_id
                    };
                    if let crate::varn::VerbResult::Ok { cost } = vc.enforce_discipline(party_id) {
                        // Zero-mana: realistic organizational/treasury expense instead of authority mana.
                        let fee = (cost * 40.0).clamp(240.0, 2_200.0);
                        state.country_treasury[cid] = (state.country_treasury[cid] - fee).max(0.0);
                    }
                }
            }
        }
        OP_SET_ENVOY_TASK => {
            let cid = arg1 as usize;
            let slot = arg2 as usize;
            let mode = val.round().clamp(0.0, 6.0) as u8;
            warfare::set_envoy_task(state, cid, slot, mode);
        }
        OP_SET_GOVERNMENT_COALITION => {
            let cid = arg1 as usize;
            let mask = (arg2 & 0xFF) as u8;
            politics::set_government_coalition(state, cid, mask);
        }
        OP_SET_IG_STANCE => {
            let cid = arg1 as usize;
            let ig = arg2 as usize;
            let stance = val.round().clamp(-1.0, 1.0) as i8;
            politics::set_ig_stance(state, cid, ig, stance);
        }
        OP_SET_PARTY_STANCE => {
            let cid = arg1 as usize;
            let pid = arg2 as usize;
            let stance = val.round().clamp(-1.0, 1.0) as i8;
            politics::set_party_stance(state, cid, pid, stance);
        }
        OP_SET_ACTIVIST_STANCE => {
            let cid = arg1 as usize;
            let mid = arg2 as usize;
            let stance = val.round().clamp(-1.0, 1.0) as i8;
            politics::set_activist_stance(state, cid, mid, stance);
        }
        OP_SET_STATE_DECREE => {
            let sid = arg1 as usize;
            let cid = arg2 as usize;
            let decree = val.round().clamp(0.0, 5.0) as u8;
            if sid < state.n_states && cid < state.n_countries && state.state_owner[sid] == cid as i32 {
                state.state_decree[sid] = decree;
                state.logistics_dirty = true;
            }
        }
        OP_SET_FREE_PORT => {
            let sid = arg1 as usize;
            let cid = arg2 as usize;
            let enabled = if val >= 0.5 { 1u8 } else { 0u8 };
            if sid < state.n_states
                && cid < state.n_countries
                && state.state_owner[sid] == cid as i32
                && (enabled == 0 || state.state_coastal[sid] != 0)
            {
                state.state_free_port[sid] = enabled;
                state.logistics_dirty = true;
            }
        }
        OP_SET_INSTITUTION_LEVEL => {
            let cid = arg1 as usize;
            let inst_id = arg2 as usize;
            let level = val.round().clamp(0.0, 5.0) as u8;
            if politics::set_institution_level(state, cid, inst_id, level) {
                state.logistics_dirty = true;
            }
        }
        OP_RESOLVE_LAW_VOTE => {
            let cid = (arg1 & 0xFFFF) as usize;
            let choice = ((arg1 >> 16) & 0xFF) as u8;
            let vote_id = arg2 as u32;
            politics::resolve_law_vote(state, cid, vote_id, choice);
        }
        OP_NEGOTIATE_LAW_IG => {
            let cid = (arg1 & 0xFFFF) as usize;
            let ig_id = ((arg1 >> 16) & 0xFF) as usize;
            let action = ((arg1 >> 24) & 0xFF) as u8;
            politics::negotiate_law_ig(state, cid, ig_id, action);
        }
        OP_COLONY_FOUND => {
            let cid = (arg1 & 0xFFFF) as usize;
            let frontier_id = ((arg1 >> 16) & 0xFF) as u8;
            let policy = (arg2.clamp(0, 2)) as u8;
            crate::colonization::found_charter(state, cid, frontier_id, policy);
        }
        OP_COLONY_POLICY => {
            let cid = (arg1 & 0xFFFF) as usize;
            let policy = ((arg1 >> 16) & 0xFF) as u8;
            let colony_id = arg2 as u32;
            crate::colonization::set_charter_policy(state, cid, colony_id, policy);
        }
        OP_COLONY_INVEST => {
            let cid = (arg1 & 0xFFFF) as usize;
            let mode = ((arg1 >> 16) & 0xFF) as u8;
            let colony_id = arg2 as u32;
            crate::colonization::invest_charter(state, cid, colony_id, mode);
        }
        OP_COLONY_DISPUTE => {
            let cid = (arg1 & 0xFFFF) as usize;
            let target = ((arg1 >> 16) & 0xFFFF) as usize;
            let frontier_id = arg2 as u8;
            crate::colonization::dispute_frontier_rival(state, cid, target, frontier_id);
        }
        OP_CONGRESS_INTERVENE => {
            let cid = (arg1 & 0xFFFF) as u16;
            let action = ((arg1 >> 16) & 0xFF) as u8;
            let play_id = arg2 as u32;
            warfare::congress_intervene(state, play_id, cid, action);
        }
        OP_SET_THEATER_META => {
            let tid = arg1 as u32;
            let priority = (arg2.clamp(0, 2)) as u8;
            let general_idx = val.round().clamp(0.0, 4.0) as u8;
            warfare::set_theater_meta(state, tid, priority, general_idx);
        }
        OP_SET_MOBILIZATION => {
            let cid = if arg1 >= 0 && (arg1 as usize) < state.n_countries {
                arg1 as usize
            } else {
                state.player_country_id as usize
            };
            warfare::set_mobilization(state, cid, val >= 0.5);
        }
        OP_CREATE_DAUGHTER_COUNTRY => {
            let parent_id = (arg1 & 0xFFFF) as usize;
            let tier = ((arg1 >> 16) & 0xFF) as u8;
            let auto_cluster_flag = ((arg1 >> 24) & 0xFF) != 0;
            let state_ids: Vec<usize> = if auto_cluster_flag {
                let clusters = crate::daughters::detect_overseas_clusters(state, parent_id);
                let idx = if arg2 >= 0 { arg2 as usize } else { 0 };
                clusters
                    .get(idx)
                    .map(|cl| cl.state_ids.iter().map(|&s| s as usize).collect())
                    .unwrap_or_default()
            } else if !state.staged_daughter_states.is_empty() {
                let staged: Vec<usize> = state
                    .staged_daughter_states
                    .drain(..)
                    .map(|s| s as usize)
                    .collect();
                if arg2 >= 0 && !staged.contains(&(arg2 as usize)) {
                    let mut v = staged;
                    v.push(arg2 as usize);
                    v
                } else {
                    staged
                }
            } else if arg2 >= 0 {
                vec![arg2 as usize]
            } else {
                Vec::new()
            };
            let _ = crate::daughters::spawn_daughter_country(
                state,
                parent_id,
                &state_ids,
                tier,
                None,
            );
        }
        OP_SET_DAUGHTER_TIER => {
            let parent_id = (arg1 & 0xFFFF) as usize;
            let child_id = ((arg1 >> 16) & 0xFFFF) as usize;
            let tier = (val.round().clamp(0.0, 4.0) as u8).min(4);
            let _ = crate::daughters::set_daughter_tier(state, parent_id, child_id, tier);
        }
        OP_ANNEX_DAUGHTER => {
            let parent_id = (arg1 & 0xFFFF) as usize;
            let child_id = ((arg1 >> 16) & 0xFFFF) as usize;
            let _ = crate::daughters::annex_daughter(state, parent_id, child_id);
        }
        OP_GOV_ACTION => {
            let cid = (arg1 & 0xFFFF) as usize;
            let action_kind = (arg1 >> 16) & 0xFFFF;
            crate::gov_mech::apply_gov_action(state, cid, action_kind, arg2, val);
        }
        OP_CAMP_FOUND => {
            let parent_or_cid = (arg1 & 0xFFFF) as usize;
            let archetype = ((arg1 >> 16) & 0xFF) as u8;
            let host_state = arg2.max(0) as usize;
            let mode = val.round() as i32;
            let _ = crate::camps::found_camp(state, parent_or_cid, archetype, host_state, mode);
        }
        OP_CAMP_MOVE => {
            let cid = (arg1 & 0xFFFF) as usize;
            let target_state = ((arg1 >> 16) & 0xFFFF) as usize;
            let travel_mode = arg2;
            let _ = crate::camps::move_camp(state, cid, target_state, travel_mode);
        }
        OP_CAMP_UPGRADE => {
            let cid = (arg1 & 0xFFFF) as usize;
            let module_id = ((arg1 >> 16) & 0xFFFF) as usize;
            let _ = crate::camps::upgrade_camp_module(state, cid, module_id);
        }
        OP_CAMP_ACTION => {
            let cid = (arg1 & 0xFFFF) as usize;
            let action_code = (arg1 >> 16) & 0xFFFF;
            let _ = crate::camps::camp_action(state, cid, action_code, arg2, val);
        }
        OP_CAMP_SETTLE => {
            let cid = (arg1 & 0xFFFF) as usize;
            let target_state = ((arg1 >> 16) & 0xFFFF) as usize;
            let conquest = arg2 != 0;
            let _ = crate::camps::settle_camp(state, cid, target_state, conquest);
        }
        _ => {}
    }
    state.export_version = state.export_version.wrapping_add(1);
}

#[inline]
fn def_is_logistics(bid: usize) -> bool {
    bid == BLD_ROAD_DEPOT || bid == BLD_PORT_DOCK || bid == BLD_CANAL_LOCK || bid == BLD_RAIL_DEPOT
}

/// Advances the entire simulation by exactly one week.
/// Staggers AI into 4 weekly slices so zero monthly CPU spike ever occurs.
pub fn step_week(state: &mut SimState) {
    if state.has_any_monument {
        state.recompute_country_monuments();
    }
    logistics::recompute_logistics_if_dirty(state);
    economy::tick_economy_week(state);
    crate::colonization::tick_colonization_week(state);
    crate::daughters::tick_daughters_week(state);
    crate::gov_mech::tick_gov_mech_week(state);
    crate::camps::tick_camps_week(state);
    trade::tick_trade_week(state);
    economy::tick_construction_week(state);
    budget::tick_budget_week(state);
    politics::tick_politics_week(state);
    politics::tick_varn_week(state);
    warfare::tick_warfare_week(state);

    // Staggered AI: 4 slices on Europe (<=63c), 8 slices on Eurasia/World (>=64c) to halve weekly AI cost.
    let ai_slices = if state.n_countries >= 64 { 8 } else { 4 };
    ai::tick_ai_slice(state, (state.total_weeks % (ai_slices as u32)) as usize, ai_slices);

    state.total_weeks = state.total_weeks.wrapping_add(1);

    if state.total_weeks % 4 == 0 {
        economy::tick_pops_month(state);
        budget::tick_research_month(state);
        politics::tick_enactments_month(state);
        politics::tick_journal_month(state);
    }

    if state.total_weeks % 13 == 0 {
        budget::record_history_snapshot(state);
    }

    if state.total_weeks % 52 == 0 {
        leaders::tick_leaders_year(state);
        // Annual compaction prevents unbounded growth over 270-year runs.
        state.trade_routes.retain(|r| r.active);
        state.agreements.retain(|a| a.active);
        if state.wars.len() > 24 {
            state.wars.retain(|w| w.active);
            state.theaters.retain(|t| t.active);
        }
        if state.diplomatic_plays.len() > 24 {
            state.diplomatic_plays.retain(|p| p.active);
        }
    }

    economy::recompute_aggregates(state);
    trade::rebuild_trade_arcs(state);
    state.export_version = state.export_version.wrapping_add(1);
}

/// Fills `state.export_metric` for all 10 Paradox Map Modes (`0..=9`) using `state.player_country_id`:
/// 0=political, 1=terrain, 2=market, 3=control, 4=gdp, 5=sol, 6=ideology, 7=resources, 8=diplomatic, 9=warfare.
pub fn fill_map_mode_metric(state: &mut SimState, mode: i32) -> (f32, f32) {
    let focus = state.player_country_id as usize;
    fill_map_mode_metric_for(state, mode, focus)
}

/// Fills `state.export_metric` for the requested Paradox Map Mode (`0..=9`) relative to `focus_country`.
pub fn fill_map_mode_metric_for(state: &mut SimState, mode: i32, focus_country: usize) -> (f32, f32) {
    if state.export_metric.len() != state.n_states {
        state.export_metric.resize(state.n_states, 0.0);
    }
    let nc = state.n_countries;
    let fc = focus_country.min(nc.saturating_sub(1));
    let fc_u16 = fc as u16;
    let mut min_v = f32::INFINITY;
    let mut max_v = f32::NEG_INFINITY;

    for i in 0..state.n_states {
        let mut v = match mode {
            0 => state.state_owner[i] as f32,
            1 => state.state_terrain[i] as f32,
            2 => state.state_market_access[i],
            3 => state.state_control[i],
            4 => economy::state_gdp_per_capita(state, i),
            5 => state.state_avg_sol[i],
            6 => {
                // Dominant ideology of owning polity (highest-clout IG's ideology 0..11)
                let owner = state.state_owner[i];
                if owner >= 0 && (owner as usize) < nc {
                    let oc = owner as usize;
                    let mut best_idg = 0u8;
                    let mut best_c = -1.0f32;
                    for ig in 0..IG_COUNT {
                        let idx = SimState::ig_idx(oc, ig);
                        if state.ig_clout[idx] > best_c {
                            best_c = state.ig_clout[idx];
                            best_idg = state.ig_ideology[idx];
                        }
                    }
                    best_idg as f32
                } else {
                    0.0
                }
            }
            7 => {
                // Richest local resource index 0..5 (weighted so coal/iron/oil basins stand out)
                let weights = [0.85f32, 0.92, 1.28, 1.25, 1.05, 1.45];
                let mut best_r = 0usize;
                let mut best_w = -1.0f32;
                for r in 0..6 {
                    let w = state.state_res_caps[i * 6 + r] * weights[r];
                    if w > best_w {
                        best_w = w;
                        best_r = r;
                    }
                }
                best_r as f32
            }
            8 => {
                // Diplomatic stance relative to `focus_country`:
                // 1.0=self, 0.8=ally/CU/defensive, 0.6=trade pact/friendly, 0.4=neutral, 0.2=rival/embargo, 0.0=war/play
                let owner = state.state_owner[i];
                if owner < 0 || (owner as usize) >= nc {
                    0.4
                } else if owner as usize == fc {
                    1.0
                } else {
                    let oc = owner as usize;
                    let oc_u16 = oc as u16;
                    let hostile_play = state.diplomatic_plays.iter().any(|p| {
                        p.active
                            && ((p.initiator == fc_u16 && p.target == oc_u16)
                                || (p.initiator == oc_u16 && p.target == fc_u16))
                    });
                    if warfare::are_countries_at_war(state, fc_u16, oc_u16) || hostile_play {
                        0.0
                    } else if warfare::is_rival(state, fc, oc)
                        || trade::has_agreement(state, fc_u16, oc_u16, AgreementKind::Embargo)
                    {
                        0.2
                    } else if trade::has_agreement(state, fc_u16, oc_u16, AgreementKind::Alliance)
                        || trade::has_agreement(state, fc_u16, oc_u16, AgreementKind::CustomsUnion)
                        || trade::has_agreement(state, fc_u16, oc_u16, AgreementKind::DefensivePact)
                    {
                        0.8
                    } else if trade::has_agreement(state, fc_u16, oc_u16, AgreementKind::TradePact)
                        || warfare::get_relation(state, fc, oc) >= 25.0
                    {
                        0.6
                    } else {
                        0.4
                    }
                }
            }
            9 => {
                let mut wv = state.state_devastation[i];
                for th in &state.theaters {
                    if th.active && th.focus_state_id as usize == i {
                        wv = wv.max(0.85);
                    }
                }
                wv
            }
            _ => state.state_owner[i] as f32,
        };
        if !v.is_finite() {
            v = 0.0;
        }
        state.export_metric[i] = v;
        if v < min_v {
            min_v = v;
        }
        if v > max_v {
            max_v = v;
        }
    }
    if !min_v.is_finite() {
        min_v = 0.0;
    }
    if !max_v.is_finite() || (max_v - min_v).abs() < 1e-6 {
        max_v = min_v + 1.0;
    }
    (min_v, max_v)
}

/// Populates `state.export_lens` (`f32`) and `state.export_lens_elig` (`u8`) for Live Action Lenses:
/// `0=none`, `1=build` (`param_id = building_id`), `2=trade` (`param_id = good_id`),
/// `3=politics`, `4=diplomacy`, `5=warfare`. Returns `(min, max)`.
pub fn fill_lens(state: &mut SimState, lens_kind: u32, param_id: u32, country_id: u32) -> (f32, f32) {
    let ns = state.n_states;
    if state.export_lens.len() != ns {
        state.export_lens.resize(ns, 0.0);
    }
    if state.export_lens_elig.len() != ns {
        state.export_lens_elig.resize(ns, 0);
    }
    let cid = (country_id as usize).min(state.n_countries.saturating_sub(1));

    match lens_kind {
        0 => {
            state.export_lens.fill(0.0);
            state.export_lens_elig.fill(0);
            (0.0, 1.0)
        }
        1 => economy::fill_build_lens_roi(state, cid, (param_id as usize).min(BUILDING_COUNT - 1)),
        2 => {
            // Trade lens: coastal/river/port/trade-volume opportunity & partner price delta.
            let gid = (param_id as usize).min(GOOD_COUNT - 1);
            let my_p = state.mkt_price[SimState::mkt_idx(cid, gid)].max(1.0);
            let mut min_v = f32::INFINITY;
            let mut max_v = f32::NEG_INFINITY;
            for s in 0..ns {
                let owner = state.state_owner[s];
                let elig = if owner >= 0 && (owner as usize) < state.n_countries && (state.state_coastal[s] != 0 || state.state_river[s] != 0 || state.bld_level[SimState::bld_idx(s, BLD_URBAN_MARKET)] >= 1.0) { 1u8 } else { 0u8 };
                let score = if owner == cid as i32 {
                    (state.state_market_access[s] * 0.55
                        + state.state_harbor[s] * 0.25
                        + (state.state_trade_vol[s] / 80.0).min(0.20))
                    .clamp(0.05, 1.0)
                } else if owner >= 0 && (owner as usize) < state.n_countries {
                    let op = state.mkt_price[SimState::mkt_idx(owner as usize, gid)];
                    let spread = ((op - my_p).abs() / my_p).clamp(0.0, 0.8);
                    (0.20 + spread * 0.85 + state.state_harbor[s] * 0.15).clamp(0.05, 1.0)
                } else {
                    0.0
                };
                state.export_lens[s] = if score.is_finite() { score } else { 0.0 };
                state.export_lens_elig[s] = elig;
                if elig != 0 {
                    if score < min_v { min_v = score; }
                    if score > max_v { max_v = score; }
                }
            }
            if !min_v.is_finite() { min_v = 0.0; }
            if !max_v.is_finite() || (max_v - min_v).abs() < 1e-6 { max_v = min_v + 1.0; }
            (min_v, max_v)
        }
        3 => {
            // Politics lens: unrest & low-control pressure in owned states.
            let mut min_v = f32::INFINITY;
            let mut max_v = f32::NEG_INFINITY;
            for s in 0..ns {
                let owned = state.state_owner[s] == cid as i32;
                state.export_lens_elig[s] = if owned { 1 } else { 0 };
                let v = if owned {
                    (state.state_unrest[s] * 0.70 + (1.0 - state.state_control[s]) * 0.30).clamp(0.0, 1.0)
                } else {
                    0.0
                };
                state.export_lens[s] = if v.is_finite() { v } else { 0.0 };
                if owned {
                    if v < min_v { min_v = v; }
                    if v > max_v { max_v = v; }
                }
            }
            if !min_v.is_finite() { min_v = 0.0; }
            if !max_v.is_finite() || (max_v - min_v).abs() < 1e-6 { max_v = min_v + 1.0; }
            (min_v, max_v)
        }
        4 => {
            // Diplomacy lens: foreign neighbor/partner market attractiveness.
            let mut min_v = f32::INFINITY;
            let mut max_v = f32::NEG_INFINITY;
            for s in 0..ns {
                let owner = state.state_owner[s];
                let foreign = owner >= 0 && (owner as usize) < state.n_countries && owner != cid as i32;
                state.export_lens_elig[s] = if foreign { 1 } else { 0 };
                let v = if foreign {
                    let oc = owner as usize;
                    let gdp_norm = (state.country_gdp[oc] / 25_000.0).clamp(0.0, 0.7);
                    let open = if state.country_laws[SimState::law_idx(oc, 3)] >= 2 { 0.3 } else { 0.08 };
                    (gdp_norm + open).clamp(0.05, 1.0)
                } else {
                    0.0
                };
                state.export_lens[s] = v;
                if foreign {
                    if v < min_v { min_v = v; }
                    if v > max_v { max_v = v; }
                }
            }
            if !min_v.is_finite() { min_v = 0.0; }
            if !max_v.is_finite() || (max_v - min_v).abs() < 1e-6 { max_v = min_v + 1.0; }
            (min_v, max_v)
        }
        _ => {
            // Warfare lens: active theater focus states + hostile border states + devastation.
            let mut min_v = f32::INFINITY;
            let mut max_v = f32::NEG_INFINITY;
            for s in 0..ns {
                let owner = state.state_owner[s];
                let mut border_hostile = false;
                let mut active_focus = false;
                if owner != cid as i32 && owner >= 0 {
                    for th in &state.theaters {
                        if th.active && th.focus_state_id as usize == s {
                            active_focus = true;
                            break;
                        }
                    }
                    let start = state.adj_offset[s];
                    let end = state.adj_offset[s + 1];
                    for &nb in &state.adj_neighbors[start..end] {
                        if (nb as usize) < ns && state.state_owner[nb as usize] == cid as i32 {
                            border_hostile = true;
                            break;
                        }
                    }
                }
                let elig = if owner != cid as i32 && (active_focus || border_hostile) { 1u8 } else { 0u8 };
                let v = if active_focus {
                    1.0
                } else if border_hostile {
                    (0.55 + state.state_devastation[s] * 0.45).clamp(0.0, 1.0)
                } else {
                    (state.state_devastation[s] * 0.5).clamp(0.0, 0.5)
                };
                state.export_lens[s] = v;
                state.export_lens_elig[s] = elig;
                if elig != 0 {
                    if v < min_v { min_v = v; }
                    if v > max_v { max_v = v; }
                }
            }
            if !min_v.is_finite() { min_v = 0.0; }
            if !max_v.is_finite() || (max_v - min_v).abs() < 1e-6 { max_v = min_v + 1.0; }
            (min_v, max_v)
        }
    }
}

/// Serializes full simulation state (header-compatible prefix + `"EXT1"` dynamic extension).
pub fn save_full_bytes(state: &SimState) -> Vec<u8> {
    let mut out = state.save_header_bytes();
    out.extend_from_slice(&EXT_MAGIC);
    out.extend_from_slice(&state.next_id.to_le_bytes());

    // Buildings PM/subsidy/employment/profit/occupancy
    for &v in &state.bld_pm { out.push(v); }
    for &v in &state.bld_subsidy { out.push(v); }
    for &v in &state.bld_profit { out.extend_from_slice(&v.to_le_bytes()); }

    // Pops wage/sol/literacy/unrest/wealth
    for &v in &state.pop_wage { out.extend_from_slice(&v.to_le_bytes()); }
    for &v in &state.pop_sol { out.extend_from_slice(&v.to_le_bytes()); }
    for &v in &state.pop_literacy { out.extend_from_slice(&v.to_le_bytes()); }
    for &v in &state.pop_unrest { out.extend_from_slice(&v.to_le_bytes()); }
    for &v in &state.pop_wealth { out.extend_from_slice(&v.to_le_bytes()); }

    // Country sliders/tech/debt/investment/legitimacy
    for &v in &state.country_debt { out.extend_from_slice(&v.to_le_bytes()); }
    for &v in &state.country_tech_level { out.push(v); }
    for &v in &state.country_tech_progress { out.extend_from_slice(&v.to_le_bytes()); }
    for &v in &state.country_investment_pool { out.extend_from_slice(&v.to_le_bytes()); }
    for &v in &state.country_tax_rate { out.extend_from_slice(&v.to_le_bytes()); }
    for &v in &state.country_tariff_level { out.extend_from_slice(&v.to_le_bytes()); }
    for &v in &state.country_admin_scale { out.extend_from_slice(&v.to_le_bytes()); }
    for &v in &state.country_military_scale { out.extend_from_slice(&v.to_le_bytes()); }
    for &v in &state.country_infra_scale { out.extend_from_slice(&v.to_le_bytes()); }

    // Markets price/stockpile/tariff
    for &v in &state.mkt_price { out.extend_from_slice(&v.to_le_bytes()); }
    for &v in &state.mkt_stockpile { out.extend_from_slice(&v.to_le_bytes()); }
    for &v in &state.mkt_tariff { out.extend_from_slice(&v.to_le_bytes()); }

    // IGs in_gov/clout/approval
    for &v in &state.ig_in_gov { out.push(v); }
    for &v in &state.ig_clout { out.extend_from_slice(&v.to_le_bytes()); }
    for &v in &state.ig_approval { out.extend_from_slice(&v.to_le_bytes()); }

    // Enactments
    for en in &state.country_enactments {
        out.push(en.active as u8);
        out.push(en.category);
        out.push(en.target_law);
        out.push(en.stall_count);
        out.extend_from_slice(&en.progress.to_le_bytes());
        out.extend_from_slice(&en.chance.to_le_bytes());
    }

    // Dynamic Trade Routes
    out.extend_from_slice(&(state.trade_routes.len() as u32).to_le_bytes());
    for r in &state.trade_routes {
        out.extend_from_slice(&r.id.to_le_bytes());
        out.extend_from_slice(&r.from_country.to_le_bytes());
        out.extend_from_slice(&r.to_country.to_le_bytes());
        out.push(r.good_id);
        out.push(r.active as u8);
        out.extend_from_slice(&r.volume.to_le_bytes());
    }

    // Agreements
    out.extend_from_slice(&(state.agreements.len() as u32).to_le_bytes());
    for a in &state.agreements {
        out.extend_from_slice(&a.country_a.to_le_bytes());
        out.extend_from_slice(&a.country_b.to_le_bytes());
        out.push(a.kind as u8);
        out.push(a.active as u8);
        out.extend_from_slice(&a.started_week.to_le_bytes());
    }

    // Wars
    out.extend_from_slice(&(state.wars.len() as u32).to_le_bytes());
    for w in &state.wars {
        out.extend_from_slice(&w.id.to_le_bytes());
        out.extend_from_slice(&w.attacker_id.to_le_bytes());
        out.extend_from_slice(&w.defender_id.to_le_bytes());
        out.extend_from_slice(&w.war_support_a.to_le_bytes());
        out.extend_from_slice(&w.war_support_b.to_le_bytes());
        out.extend_from_slice(&w.start_year.to_le_bytes());
        out.push(w.goal_kind);
        out.push(w.active as u8);
        out.extend_from_slice(&w.goal_state_id.to_le_bytes());
    }

    // Theaters
    out.extend_from_slice(&(state.theaters.len() as u32).to_le_bytes());
    for t in &state.theaters {
        out.extend_from_slice(&t.id.to_le_bytes());
        out.extend_from_slice(&t.war_id.to_le_bytes());
        out.extend_from_slice(&t.attacker_id.to_le_bytes());
        out.extend_from_slice(&t.defender_id.to_le_bytes());
        out.extend_from_slice(&t.front_progress.to_le_bytes());
        out.extend_from_slice(&t.attacker_posture.to_le_bytes());
        out.extend_from_slice(&t.defender_posture.to_le_bytes());
        out.extend_from_slice(&t.focus_state_id.to_le_bytes());
        out.push(t.active as u8);
    }

    // Construction queue
    out.extend_from_slice(&(state.construction_queue.len() as u32).to_le_bytes());
    for q in &state.construction_queue {
        out.extend_from_slice(&q.country_id.to_le_bytes());
        out.extend_from_slice(&q.state_id.to_le_bytes());
        out.push(q.building_id);
        out.push(q.from_private as u8);
        out.extend_from_slice(&q.target_levels.to_le_bytes());
        out.extend_from_slice(&q.progress.to_le_bytes());
        out.extend_from_slice(&q.total_cost.to_le_bytes());
    }

    // Leaders + cabinet mapping
    out.extend_from_slice(&(state.leaders.len() as u32).to_le_bytes());
    for l in &state.leaders {
        out.extend_from_slice(&l.id.to_le_bytes());
        out.extend_from_slice(&l.name_seed.to_le_bytes());
        out.extend_from_slice(&l.assigned_country.to_le_bytes());
        out.push(l.role);
        out.push(l.ig_id);
        out.push(l.ideology_id);
        out.push(l.age);
        out.push(l.admin);
        out.push(l.econ);
        out.push(l.diplo);
        out.push(l.military);
        out.extend_from_slice(&l.loyalty.to_le_bytes());
        out.extend_from_slice(&l.trait_flags.to_le_bytes());
        out.push(l.alive as u8);
    }
    for cab in &state.country_cabinet {
        for &id in cab {
            out.extend_from_slice(&id.to_le_bytes());
        }
    }

    // Pending events
    out.extend_from_slice(&(state.pending_events.len() as u32).to_le_bytes());
    for e in &state.pending_events {
        out.extend_from_slice(&e.id.to_le_bytes());
        out.extend_from_slice(&e.country_id.to_le_bytes());
        out.push(e.kind);
        out.push(e.law_category);
        out.push(e.target_law);
        out.push(e.ig_id);
        out.extend_from_slice(&e.expires_week.to_le_bytes());
        out.push(e.resolved as u8);
    }

    // EU5 state control, proximity & cached logistics/market/occupancy fields (v3 trailer — backwards-compatible on load)
    for &v in &state.state_control { out.extend_from_slice(&v.to_le_bytes()); }
    for &v in &state.state_proximity { out.extend_from_slice(&v.to_le_bytes()); }
    for &v in &state.state_market_access { out.extend_from_slice(&v.to_le_bytes()); }
    for &v in &state.state_infra { out.extend_from_slice(&v.to_le_bytes()); }
    for &v in &state.state_infra_used { out.extend_from_slice(&v.to_le_bytes()); }
    for &v in &state.bld_occupancy { out.extend_from_slice(&v.to_le_bytes()); }
    for &v in &state.mkt_prev_price { out.extend_from_slice(&v.to_le_bytes()); }
    out.push(state.logistics_dirty as u8);

    // v5 sub-trailer ("V5T1"): bookmark year, 30-tech DAG, relations/rivals, plays, journal, chronicle, history
    out.extend_from_slice(&V5_TRAILER_MAGIC);
    out.extend_from_slice(&state.start_year.to_le_bytes());
    for &v in &state.country_active_tech { out.push(v as u8); }
    for &v in &state.country_tech_unlocked { out.extend_from_slice(&v.to_le_bytes()); }
    for &v in &state.country_tech_pts { out.extend_from_slice(&v.to_le_bytes()); }
    for &v in &state.relations { out.extend_from_slice(&v.to_le_bytes()); }
    for &v in &state.rival_mask { out.extend_from_slice(&v.low_u32().to_le_bytes()); }

    out.extend_from_slice(&(state.diplomatic_plays.len() as u32).to_le_bytes());
    for p in &state.diplomatic_plays {
        out.extend_from_slice(&p.id.to_le_bytes());
        out.extend_from_slice(&p.initiator.to_le_bytes());
        out.extend_from_slice(&p.target.to_le_bytes());
        out.push(p.goal_kind);
        out.push(p.stage);
        out.push(p.weeks_left);
        out.push(p.active as u8);
        out.extend_from_slice(&p.goal_state_id.to_le_bytes());
        out.extend_from_slice(&p.escalation.to_le_bytes());
        out.extend_from_slice(&p.backers_init.low_u32().to_le_bytes());
        out.extend_from_slice(&p.backers_targ.low_u32().to_le_bytes());
    }

    out.extend_from_slice(&(state.journal_entries.len() as u32).to_le_bytes());
    for j in &state.journal_entries {
        out.push(j.template_id);
        out.push(j.active as u8);
        out.push(j.completed as u8);
        out.extend_from_slice(&j.country_id.to_le_bytes());
        out.extend_from_slice(&j.progress.to_le_bytes());
        out.extend_from_slice(&j.triggered_week.to_le_bytes());
    }

    out.extend_from_slice(&(state.chronicle.len() as u32).to_le_bytes());
    for ch in &state.chronicle {
        out.extend_from_slice(&ch.week.to_le_bytes());
        out.push(ch.kind);
        out.extend_from_slice(&ch.country_a.to_le_bytes());
        out.extend_from_slice(&ch.country_b.to_le_bytes());
        out.extend_from_slice(&ch.value.to_le_bytes());
    }

    let hlen = state.history_len.min(HISTORY_CAP);
    out.extend_from_slice(&(hlen as u32).to_le_bytes());
    for t in 0..hlen {
        out.extend_from_slice(&state.history_year[t].to_le_bytes());
        let base = t * state.n_countries;
        for c in 0..state.n_countries {
            out.extend_from_slice(&state.history_gdp[base + c].to_le_bytes());
            out.extend_from_slice(&state.history_pop[base + c].to_le_bytes());
            out.extend_from_slice(&state.history_sol[base + c].to_le_bytes());
            out.extend_from_slice(&state.history_treasury[base + c].to_le_bytes());
        }
    }

    // v8 sub-trailer ("V8T1"): Victoria 3 per-building ownership shares & foreign investor country
    out.extend_from_slice(&V8_TRAILER_MAGIC);
    for &v in &state.bld_own_aristocracy { out.extend_from_slice(&v.to_le_bytes()); }
    for &v in &state.bld_own_merchants { out.extend_from_slice(&v.to_le_bytes()); }
    for &v in &state.bld_own_capitalists { out.extend_from_slice(&v.to_le_bytes()); }
    for &v in &state.bld_own_state { out.extend_from_slice(&v.to_le_bytes()); }
    for &v in &state.bld_own_foreign { out.extend_from_slice(&v.to_le_bytes()); }
    for &v in &state.bld_foreign_country { out.extend_from_slice(&v.to_le_bytes()); }

    // v9 sub-trailer ("V9E1"): 36-good endowments, consumption tax, bankruptcy, 3-factor military, modular AI
    out.extend_from_slice(&V9_TRAILER_MAGIC);
    for &v in &state.state_good_endow { out.extend_from_slice(&v.to_le_bytes()); }
    for &v in &state.bld_locked { out.push(v); }
    for &v in &state.country_good_mask { out.extend_from_slice(&(v as u64).to_le_bytes()); }
    for &v in &state.country_consumption_income { out.extend_from_slice(&v.to_le_bytes()); }
    for &v in &state.country_bankrupt_week { out.extend_from_slice(&v.to_le_bytes()); }
    for &v in &state.country_mil_manpower { out.extend_from_slice(&v.to_le_bytes()); }
    for &v in &state.country_mil_quality { out.extend_from_slice(&v.to_le_bytes()); }
    for &v in &state.country_mil_supply { out.extend_from_slice(&v.to_le_bytes()); }
    for &v in &state.country_auto_mask { out.extend_from_slice(&v.to_le_bytes()); }
    for &v in &state.mkt_consumption_tax { out.extend_from_slice(&v.to_le_bytes()); }
    out.extend_from_slice(&(state.locked_routes.len() as u32).to_le_bytes());
    for &rid in &state.locked_routes { out.extend_from_slice(&rid.to_le_bytes()); }
    out.extend_from_slice(&(state.ai_log.len() as u32).to_le_bytes());
    for entry in &state.ai_log {
        out.extend_from_slice(&entry.week.to_le_bytes());
        out.extend_from_slice(&entry.country_id.to_le_bytes());
        out.push(entry.domain);
        out.extend_from_slice(&entry.code.to_le_bytes());
        out.extend_from_slice(&entry.arg_a.to_le_bytes());
        out.extend_from_slice(&entry.arg_b.to_le_bytes());
    }

    // Optional v9 Wave 2 sub-trailer ("V9P1"): Varn political engine state (zero-save `dev`)
    out.extend_from_slice(&V9P_TRAILER_MAGIC);
    state.varn.write_save_bytes(&mut out);

    // Optional Historical Monuments sub-trailer ("V9M1"): only emitted when monuments are registered
    if state.has_any_monument {
        out.extend_from_slice(&V9M_TRAILER_MAGIC);
        let mut count = 0u32;
        for m in &state.state_monuments {
            if m.prestige_pct != 0.0
                || m.research_pct != 0.0
                || m.authority_pct != 0.0
                || m.trade_pct != 0.0
                || m.mil_quality_pct != 0.0
                || m.state_gdp_pct != 0.0
                || m.defense_pct != 0.0
                || m.literacy_gain != 0.0
            {
                count += 1;
            }
        }
        out.extend_from_slice(&count.to_le_bytes());
        for (s, m) in state.state_monuments.iter().enumerate() {
            if m.prestige_pct != 0.0
                || m.research_pct != 0.0
                || m.authority_pct != 0.0
                || m.trade_pct != 0.0
                || m.mil_quality_pct != 0.0
                || m.state_gdp_pct != 0.0
                || m.defense_pct != 0.0
                || m.literacy_gain != 0.0
            {
                out.extend_from_slice(&(s as u16).to_le_bytes());
                out.extend_from_slice(&m.prestige_pct.to_le_bytes());
                out.extend_from_slice(&m.research_pct.to_le_bytes());
                out.extend_from_slice(&m.authority_pct.to_le_bytes());
                out.extend_from_slice(&m.trade_pct.to_le_bytes());
                out.extend_from_slice(&m.mil_quality_pct.to_le_bytes());
                out.extend_from_slice(&m.state_gdp_pct.to_le_bytes());
                out.extend_from_slice(&m.defense_pct.to_le_bytes());
                out.extend_from_slice(&m.literacy_gain.to_le_bytes());
            }
        }
    }

    // Optional Core Systems sub-trailer ("V9C1"): Automated Envoys & Leader personal ideologies
    out.extend_from_slice(&V9C_TRAILER_MAGIC);
    for c in 0..state.n_countries {
        for slot in 0..crate::state::MAX_ENVOYS {
            out.push(state.envoy_tasks[c][slot]);
            out.extend_from_slice(&state.envoy_targets[c][slot].to_le_bytes());
            out.extend_from_slice(&state.envoy_monthly_delta[c][slot].to_le_bytes());
        }
    }
    out.extend_from_slice(&(state.leaders.len() as u32).to_le_bytes());
    for l in &state.leaders {
        out.push(l.personal_ideology);
    }

    // Optional Wave D sub-trailer ("V9A1"): IG stances & Political Activist movements
    out.extend_from_slice(&V9A_TRAILER_MAGIC);
    for &s in &state.ig_stance {
        out.push(s as u8);
    }
    for &s in &state.activist_stance {
        out.push(s as u8);
    }
    for &v in &state.activist_support {
        out.extend_from_slice(&v.to_le_bytes());
    }
    for &v in &state.activist_radicalism {
        out.extend_from_slice(&v.to_le_bytes());
    }

    // Optional Phase 2 sub-trailer ("V9D1"): State Decrees, Free Ports, 5 Institutions, Regional Culture Pools, Theater Meta
    out.extend_from_slice(&V9D_TRAILER_MAGIC);
    for &d in &state.state_decree {
        out.push(d);
    }
    for &fp in &state.state_free_port {
        out.push(fp);
    }
    for inst in &state.country_institutions {
        out.extend_from_slice(inst);
    }
    for &nc in &state.country_name_culture {
        out.push(nc);
    }
    out.extend_from_slice(&(state.theaters.len() as u32).to_le_bytes());
    for th in &state.theaters {
        out.push(th.priority);
        out.push(th.general_idx);
    }

    // Optional Warfare sub-trailer ("V9W1"): Mobilization & Border-First Occupation
    out.extend_from_slice(&V9W_TRAILER_MAGIC);
    for &m in &state.country_mobilized {
        out.push(m);
    }
    for &mp in &state.country_mob_progress {
        out.extend_from_slice(&mp.to_le_bytes());
    }
    for &occ in &state.state_occupied_by {
        out.extend_from_slice(&(occ as i16).to_le_bytes());
    }

    // Optional Crisis-Chain sub-trailer ("V9S1"): multi-slot Stage II / Stage III queue
    out.extend_from_slice(&V9S_TRAILER_MAGIC);
    out.push(state.pending_chains.len() as u8);
    for slot in &state.pending_chains {
        out.push(slot.kind);
        out.push(slot.family);
        out.push(slot.stage);
        out.push(slot.ig_id);
        out.push(slot.reason);
        out.push(slot.tension);
        out.extend_from_slice(&slot.start_week.to_le_bytes());
        out.extend_from_slice(&slot.due_week.to_le_bytes());
    }

    // Optional State-Will sub-trailer ("V9V2"): active veto votes / referendums + law cooldowns + enactment negotiation state
    out.extend_from_slice(&V9V2_TRAILER_MAGIC);
    out.extend_from_slice(&(state.n_countries as u16).to_le_bytes());
    for v in &state.country_votes {
        out.push(if v.active { 1 } else { 0 });
        out.extend_from_slice(&v.id.to_le_bytes());
        out.push(v.kind);
        out.extend_from_slice(&v.country_id.to_le_bytes());
        out.push(v.category);
        out.push(v.prev_law);
        out.push(v.target_law);
        out.push(if v.is_repeal { 1 } else { 0 });
        out.extend_from_slice(&v.for_clout.to_le_bytes());
        out.extend_from_slice(&v.against_clout.to_le_bytes());
        out.extend_from_slice(&v.abstain_clout.to_le_bytes());
        out.extend_from_slice(&v.public_support.to_le_bytes());
        out.extend_from_slice(&v.started_week.to_le_bytes());
        out.extend_from_slice(&v.due_week.to_le_bytes());
        for &iv in &v.ig_votes {
            out.push(iv as u8);
        }
    }
    out.extend_from_slice(&(state.law_change_cooldown.len() as u32).to_le_bytes());
    for &cd in &state.law_change_cooldown {
        out.extend_from_slice(&cd.to_le_bytes());
    }
    out.extend_from_slice(&(state.country_enactments.len() as u16).to_le_bytes());
    for en in &state.country_enactments {
        out.push(en.reading);
        out.push(en.swayed_for_mask);
        out.push(en.pressured_mask);
        out.extend_from_slice(&en.ig_bonus.to_le_bytes());
    }

    // Optional AI-Doctrine & Memory sub-trailer ("V9I1")
    out.extend_from_slice(&V9I_TRAILER_MAGIC);
    out.extend_from_slice(&(state.ai_memory.len() as u16).to_le_bytes());
    for m in &state.ai_memory {
        out.push(m.primary_archetype);
        out.push(m.secondary_archetype);
        out.push(m.strategic_goal);
        out.push(m.target_bottleneck_good);
        out.extend_from_slice(&m.doctrine_weights);
        out.extend_from_slice(&m.rival_focus.to_le_bytes());
        out.push(m.deficit_streak);
        out.push(m.war_prep_score);
        out.extend_from_slice(&m.last_review_week.to_le_bytes());
    }

    // Optional Colonization & Overseas Charter sub-trailer ("V9K1")
    out.extend_from_slice(&V9K_TRAILER_MAGIC);
    out.extend_from_slice(&(state.colonies.len() as u32).to_le_bytes());
    for col in &state.colonies {
        out.extend_from_slice(&col.id.to_le_bytes());
        out.extend_from_slice(&col.country_id.to_le_bytes());
        out.push(col.frontier_id);
        out.push(col.tier);
        out.push(col.policy);
        out.push(if col.active { 1 } else { 0 });
        out.extend_from_slice(&col.progress.to_le_bytes());
        out.extend_from_slice(&col.resistance.to_le_bytes());
        out.extend_from_slice(&col.autonomy.to_le_bytes());
        out.extend_from_slice(&col.invest_boost.to_le_bytes());
        out.extend_from_slice(&col.founded_week.to_le_bytes());
    }

    // Optional Command Economy FX Reserve & Allocation sub-trailer ("V9X1")
    out.extend_from_slice(&V9X_TRAILER_MAGIC);
    out.extend_from_slice(&(state.n_countries as u32).to_le_bytes());
    for c in 0..state.n_countries {
        out.extend_from_slice(&state.country_fx_reserve.get(c).copied().unwrap_or(0.0).to_le_bytes());
        out.extend_from_slice(&state.country_fx_weekly_net.get(c).copied().unwrap_or(0.0).to_le_bytes());
        out.extend_from_slice(&state.country_plan_mat_cov.get(c).copied().unwrap_or(1.0).to_le_bytes());
    }

    // Optional Comeback Momentum sub-trailer ("V9B1")
    out.extend_from_slice(&V9B_TRAILER_MAGIC);
    out.extend_from_slice(&(state.n_countries as u32).to_le_bytes());
    for c in 0..state.n_countries {
        out.extend_from_slice(&state.country_comeback_weeks.get(c).copied().unwrap_or(0).to_le_bytes());
    }

    // Optional Export Duties/Bounties & Extended u128 Good Mask sub-trailer ("V9T1")
    out.extend_from_slice(&V9T_TRAILER_MAGIC);
    out.extend_from_slice(&(GOOD_COUNT as u16).to_le_bytes());
    for c in 0..state.n_countries {
        let hi = (state.country_good_mask[c] >> 64) as u64;
        out.extend_from_slice(&hi.to_le_bytes());
    }
    for &v in &state.mkt_export_tariff {
        out.extend_from_slice(&v.to_le_bytes());
    }

    // Optional Uncapped BitSet256 sub-trailer ("V9U1"): low 256 bits kept for legacy readers
    out.extend_from_slice(&V9U_TRAILER_MAGIC);
    for c in 0..state.n_countries {
        for word in 0..4 {
            out.extend_from_slice(&state.rival_mask[c].0[word].to_le_bytes());
        }
    }
    out.extend_from_slice(&(state.diplomatic_plays.len() as u32).to_le_bytes());
    for p in &state.diplomatic_plays {
        for word in 0..4 {
            out.extend_from_slice(&p.backers_init.0[word].to_le_bytes());
        }
        for word in 0..4 {
            out.extend_from_slice(&p.backers_targ.0[word].to_le_bytes());
        }
    }

    // Optional Geography / Climate Zone sub-trailer ("V9G1")
    out.extend_from_slice(&V9G_TRAILER_MAGIC);
    out.extend_from_slice(&(state.n_states as u32).to_le_bytes());
    out.extend_from_slice(&state.state_climate);

    // Optional Runtime KPI & RNG Determinism sub-trailer ("V9R1")
    out.extend_from_slice(&V9R_TRAILER_MAGIC);
    for w in state.rng.raw_state() {
        out.extend_from_slice(&w.to_le_bytes());
    }
    out.extend_from_slice(&state.last_player_event_week.to_le_bytes());
    out.extend_from_slice(&state.recent_event_kinds);
    out.push(state.recent_event_cursor);
    out.extend_from_slice(&(state.n_states as u32).to_le_bytes());
    for s in 0..state.n_states {
        out.extend_from_slice(&state.state_gdp.get(s).copied().unwrap_or(1.0).to_le_bytes());
        out.extend_from_slice(&state.state_devastation.get(s).copied().unwrap_or(0.0).to_le_bytes());
        out.extend_from_slice(&state.state_trade_vol.get(s).copied().unwrap_or(0.0).to_le_bytes());
    }
    out.extend_from_slice(&(state.bld_employment.len() as u32).to_le_bytes());
    for &v in &state.bld_employment {
        out.extend_from_slice(&v.to_le_bytes());
    }
    out.extend_from_slice(&(state.n_countries as u32).to_le_bytes());
    for c in 0..state.n_countries {
        out.extend_from_slice(&state.country_gdp.get(c).copied().unwrap_or(0.0).to_le_bytes());
        out.extend_from_slice(&state.country_income.get(c).copied().unwrap_or(0.0).to_le_bytes());
        out.extend_from_slice(&state.country_expense.get(c).copied().unwrap_or(0.0).to_le_bytes());
        out.extend_from_slice(&state.country_legitimacy.get(c).copied().unwrap_or(0.65).to_le_bytes());
        out.extend_from_slice(&state.country_prestige.get(c).copied().unwrap_or(10.0).to_le_bytes());
        out.extend_from_slice(&state.country_innovation.get(c).copied().unwrap_or(1.0).to_le_bytes());
        out.extend_from_slice(&state.country_authority.get(c).copied().unwrap_or(100.0).to_le_bytes());
        out.extend_from_slice(&state.country_bureaucracy.get(c).copied().unwrap_or(0.0).to_le_bytes());
        out.extend_from_slice(&state.country_military_power.get(c).copied().unwrap_or(20.0).to_le_bytes());
        out.extend_from_slice(&state.country_credit_limit.get(c).copied().unwrap_or(100_000.0).to_le_bytes());
        out.extend_from_slice(&state.country_interest_rate.get(c).copied().unwrap_or(0.05).to_le_bytes());
        out.extend_from_slice(&state.country_tariff_collected.get(c).copied().unwrap_or(0.0).to_le_bytes());
        out.extend_from_slice(&state.country_inflation.get(c).copied().unwrap_or(0.01).to_le_bytes());
        out.extend_from_slice(&state.country_ship_cost.get(c).copied().unwrap_or(1.0).to_le_bytes());
        out.extend_from_slice(&state.country_construction_pts.get(c).copied().unwrap_or(10.0).to_le_bytes());
    }
    let ig_len = state.n_countries * IG_COUNT;
    out.extend_from_slice(&(ig_len as u32).to_le_bytes());
    for i in 0..ig_len {
        out.push(state.ig_marginalized.get(i).copied().unwrap_or(0));
        out.push(state.ig_ideology.get(i).copied().unwrap_or(0));
        out.extend_from_slice(&state.ig_leader_id.get(i).copied().unwrap_or(-1).to_le_bytes());
    }
    out.extend_from_slice(&(state.theaters.len() as u32).to_le_bytes());
    for th in &state.theaters {
        out.extend_from_slice(&th.attacker_supply.to_le_bytes());
        out.extend_from_slice(&th.defender_supply.to_le_bytes());
        out.extend_from_slice(&th.attacker_strength.to_le_bytes());
        out.extend_from_slice(&th.defender_strength.to_le_bytes());
        out.extend_from_slice(&th.casualties_a.to_le_bytes());
        out.extend_from_slice(&th.casualties_b.to_le_bytes());
    }

    // Optional Uncapped BitSet512 sub-trailer ("V9U2"): full 512-bit rival & diplomatic-play backer masks
    // Strictly appended after V9R1 so legacy readers stopping at V9U1/V9G1/V9R1 remain 100% compatible.
    out.extend_from_slice(&V9U2_TRAILER_MAGIC);
    out.extend_from_slice(&(state.n_countries as u32).to_le_bytes());
    for c in 0..state.n_countries {
        for word in 0..8 {
            out.extend_from_slice(&state.rival_mask[c].0[word].to_le_bytes());
        }
    }
    out.extend_from_slice(&(state.diplomatic_plays.len() as u32).to_le_bytes());
    for p in &state.diplomatic_plays {
        for word in 0..8 {
            out.extend_from_slice(&p.backers_init.0[word].to_le_bytes());
        }
        for word in 0..8 {
            out.extend_from_slice(&p.backers_targ.0[word].to_le_bytes());
        }
    }

    // Optional Dynamic Daughter Countries sub-trailer ("V9D2") strictly appended after V9U2.
    out.extend_from_slice(&V9D2_TRAILER_MAGIC);
    out.extend_from_slice(&(state.n_countries as u32).to_le_bytes());
    out.extend_from_slice(&(state.daughters.len() as u32).to_le_bytes());
    for d in &state.daughters {
        out.extend_from_slice(&d.child_id.to_le_bytes());
        out.extend_from_slice(&d.parent_id.to_le_bytes());
        out.push(d.tier);
        out.push(if d.active { 1 } else { 0 });
        out.extend_from_slice(&d.high_liberty_weeks.to_le_bytes());
        out.extend_from_slice(&d.liberty_desire.to_le_bytes());
        out.extend_from_slice(&d.formed_week.to_le_bytes());
        out.extend_from_slice(&d.color_rgb);
        let nb = d.name.as_bytes();
        let nlen = nb.len().min(64);
        out.push(nlen as u8);
        out.extend_from_slice(&nb[..nlen]);
    }

    // Optional Government Mechanics sub-trailer ("V9M2") strictly appended after V9D2.
    out.extend_from_slice(&V9M2_TRAILER_MAGIC);
    out.extend_from_slice(&(state.n_countries as u32).to_le_bytes());
    let default_gm = crate::state::GovMechState::default();
    for c in 0..state.n_countries {
        let gm = state.gov_mech.get(c).unwrap_or(&default_gm);
        out.extend_from_slice(&gm.meter.to_le_bytes());
        out.extend_from_slice(&gm.pressure.to_le_bytes());
        out.push(gm.active_decree as u8);
        out.push(gm.selected_slot);
        out.extend_from_slice(&gm.decree_weeks_left.to_le_bytes());
        out.extend_from_slice(&gm.cycle_weeks_left.to_le_bytes());
        out.extend_from_slice(&gm.transition_progress.to_le_bytes());
        out.push(gm.transition_target_gov as u8);
        out.push(if gm.crisis_active { 1 } else { 0 });
        out.push(gm.nickname_code);
        out.push(gm.favored_ig_mask);
        out.push(gm.action_cooldown);
        out.push(gm.last_note_code);
    }

    // Optional Landless Camps sub-trailer ("V9L1") strictly appended after V9M2.
    out.extend_from_slice(&V9L1_TRAILER_MAGIC);
    out.extend_from_slice(&(state.camps.len() as u32).to_le_bytes());
    for c in &state.camps {
        out.extend_from_slice(&c.country_id.to_le_bytes());
        out.push(c.archetype);
        out.push(0);
        out.extend_from_slice(&c.host_state_id.to_le_bytes());
        out.extend_from_slice(&c.origin_country_id.to_le_bytes());
        out.extend_from_slice(&c.origin_state_id.to_le_bytes());
        out.extend_from_slice(&c.exiled_from_country_id.to_le_bytes());
        out.extend_from_slice(&c.modules);
        out.extend_from_slice(&c.provisions.to_le_bytes());
        out.extend_from_slice(&c.renown.to_le_bytes());
        out.extend_from_slice(&c.morale.to_le_bytes());
        out.extend_from_slice(&c.contract_employer.to_le_bytes());
        out.extend_from_slice(&c.contract_target_state.to_le_bytes());
        out.extend_from_slice(&c.contract_reward.to_le_bytes());
        out.extend_from_slice(&c.contract_weeks_left.to_le_bytes());
        out.extend_from_slice(&c.expedition_progress.to_le_bytes());
        out.extend_from_slice(&c.total_moves.to_le_bytes());
        out.extend_from_slice(&c.total_raids.to_le_bytes());
        out.extend_from_slice(&c.total_contracts_won.to_le_bytes());
        out.extend_from_slice(&c.color_rgb);
        let nb = c.name.as_bytes();
        let nlen = nb.len().min(64);
        out.push(nlen as u8);
        out.extend_from_slice(&nb[..nlen]);
    }

    // Optional World News ring buffer sub-trailer ("V9C2") strictly appended after V9L1.
    out.extend_from_slice(&V9C2_TRAILER_MAGIC);
    out.extend_from_slice(&(state.world_news.len() as u32).to_le_bytes());
    for n in &state.world_news {
        out.extend_from_slice(&n.id.to_le_bytes());
        out.extend_from_slice(&n.week.to_le_bytes());
        out.extend_from_slice(&n.year.to_le_bytes());
        out.push(n.kind);
        out.push(0);
        out.extend_from_slice(&n.country_a.to_le_bytes());
        out.extend_from_slice(&n.country_b.to_le_bytes());
        out.extend_from_slice(&n.state_id.to_le_bytes());
        out.extend_from_slice(&n.magnitude.to_le_bytes());
        let hb = n.headline.as_bytes();
        let hlen = hb.len().min(128);
        out.push(hlen as u8);
        out.extend_from_slice(&hb[..hlen]);
        let sb = n.subtext.as_bytes();
        let slen = sb.len().min(200);
        out.push(slen as u8);
        out.extend_from_slice(&sb[..slen]);
    }

    out
}

/// Loads full simulation state (supports header-only saves, legacy 54-good saves, and `"EXT1"` full saves).
pub fn load_full_bytes(state: &mut SimState, bytes: &[u8]) -> Result<(), &'static str> {
    if load_full_bytes_with_goods(state, bytes, GOOD_COUNT).is_ok() {
        return Ok(());
    }
    load_full_bytes_with_goods(state, bytes, 54)
}

fn load_full_bytes_with_goods(state: &mut SimState, bytes: &[u8], saved_gc: usize) -> Result<(), &'static str> {
    if bytes.len() >= 16 && &bytes[0..4] == &crate::state::SAVE_MAGIC {
        let saved_nc = u32::from_le_bytes(bytes[12..16].try_into().unwrap()) as usize;
        if saved_nc > state.n_countries && saved_nc <= crate::daughters::MAX_DYNAMIC_COUNTRIES {
            crate::daughters::grow_country_arrays(state, saved_nc);
        }
    }
    state.load_header_bytes(bytes)?;
    // Always invalidate thread-local caches on load (including legacy pre-EXT1 header-only saves)
    // so incremental caches never reuse another session's distances, laws, IG state, or envoy retries.
    logistics::invalidate_cache();
    economy::invalidate_scratch();
    politics::invalidate_scratch();
    warfare::invalidate_scratch();
    let header_len = 24
        + state.n_states * 4
        + state.n_countries * 4
        + state.bld_level.len() * 4
        + state.pop_count.len() * 4
        + state.country_laws.len();
    if bytes.len() < header_len + 8 || &bytes[header_len..header_len + 4] != &EXT_MAGIC {
        state.logistics_dirty = true;
        state.last_player_event_week = 0;
        state.recent_event_kinds = [0; 8];
        state.recent_event_cursor = 0;
        economy::recompute_state_gdp_readonly(state);
        economy::recompute_aggregates(state);
        budget::recompute_fiscal_aggregates_readonly(state);
        for c in 0..state.n_countries {
            state.country_legitimacy[c] = politics::compute_legitimacy_breakdown(state, c).0;
        }
        return Ok(());
    }
    let mut off = header_len + 4;
    state.next_id = read_u32(bytes, &mut off)?;

    for s in &mut state.bld_pm { *s = read_u8(bytes, &mut off)?; }
    for s in &mut state.bld_subsidy { *s = read_u8(bytes, &mut off)?; }
    for s in &mut state.bld_profit { *s = read_f32(bytes, &mut off)?; }

    for s in &mut state.pop_wage { *s = read_f32(bytes, &mut off)?; }
    for s in &mut state.pop_sol { *s = read_f32(bytes, &mut off)?; }
    for s in &mut state.pop_literacy { *s = read_f32(bytes, &mut off)?; }
    for s in &mut state.pop_unrest { *s = read_f32(bytes, &mut off)?; }
    for s in &mut state.pop_wealth { *s = read_f32(bytes, &mut off)?; }

    for s in &mut state.country_debt { *s = read_f32(bytes, &mut off)?; }
    for s in &mut state.country_tech_level { *s = read_u8(bytes, &mut off)?; }
    for s in &mut state.country_tech_progress { *s = read_f32(bytes, &mut off)?; }
    for s in &mut state.country_investment_pool { *s = read_f32(bytes, &mut off)?; }
    for s in &mut state.country_tax_rate { *s = read_f32(bytes, &mut off)?; }
    for s in &mut state.country_tariff_level { *s = read_f32(bytes, &mut off)?; }
    for s in &mut state.country_admin_scale { *s = read_f32(bytes, &mut off)?; }
    for s in &mut state.country_military_scale { *s = read_f32(bytes, &mut off)?; }
    for s in &mut state.country_infra_scale { *s = read_f32(bytes, &mut off)?; }

    for c in 0..state.n_countries {
        let base = c * GOOD_COUNT;
        for g in 0..saved_gc {
            let v = read_f32(bytes, &mut off)?;
            if g < GOOD_COUNT { state.mkt_price[base + g] = v; }
        }
        for g in saved_gc..GOOD_COUNT {
            state.mkt_price[base + g] = GOODS[g].base_price;
        }
    }
    for c in 0..state.n_countries {
        let base = c * GOOD_COUNT;
        for g in 0..saved_gc {
            let v = read_f32(bytes, &mut off)?;
            if g < GOOD_COUNT { state.mkt_stockpile[base + g] = v; }
        }
        for g in saved_gc..GOOD_COUNT {
            state.mkt_stockpile[base + g] = 50.0;
        }
    }
    for c in 0..state.n_countries {
        let base = c * GOOD_COUNT;
        for g in 0..saved_gc {
            let v = read_f32(bytes, &mut off)?;
            if g < GOOD_COUNT { state.mkt_tariff[base + g] = v; }
        }
        for g in saved_gc..GOOD_COUNT {
            state.mkt_tariff[base + g] = 0.0;
        }
    }

    for s in &mut state.ig_in_gov { *s = read_u8(bytes, &mut off)?; }
    for s in &mut state.ig_clout { *s = read_f32(bytes, &mut off)?; }
    for s in &mut state.ig_approval { *s = read_f32(bytes, &mut off)?; }

    for en in &mut state.country_enactments {
        let active = read_u8(bytes, &mut off)? != 0;
        let category = read_u8(bytes, &mut off)?;
        let target_law = read_u8(bytes, &mut off)?;
        let stall_count = read_u8(bytes, &mut off)?;
        let progress = read_f32(bytes, &mut off)?;
        let chance = read_f32(bytes, &mut off)?;
        *en = LawEnactment { active, category, target_law, progress, chance, stall_count, reading: 0, swayed_for_mask: 0, pressured_mask: 0, ig_bonus: 0.0 };
    }

    let n_routes = read_u32(bytes, &mut off)? as usize;
    state.trade_routes.clear();
    for _ in 0..n_routes {
        let id = read_u32(bytes, &mut off)?;
        let from_country = read_u16(bytes, &mut off)?;
        let to_country = read_u16(bytes, &mut off)?;
        let good_id = read_u8(bytes, &mut off)?;
        let active = read_u8(bytes, &mut off)? != 0;
        let volume = read_f32(bytes, &mut off)?;
        state.trade_routes.push(TradeRoute {
            id, from_country, to_country, good_id, volume, profit: 0.0, tariff_paid: 0.0, active, embargoed: false,
        });
    }

    let n_ag = read_u32(bytes, &mut off)? as usize;
    state.agreements.clear();
    for _ in 0..n_ag {
        let country_a = read_u16(bytes, &mut off)?;
        let country_b = read_u16(bytes, &mut off)?;
        let k = read_u8(bytes, &mut off)?;
        let active = read_u8(bytes, &mut off)? != 0;
        let started_week = read_u32(bytes, &mut off)?;
        let kind = match k {
            1 => AgreementKind::CustomsUnion,
            2 => AgreementKind::Alliance,
            3 => AgreementKind::Embargo,
            4 => AgreementKind::DefensivePact,
            _ => AgreementKind::TradePact,
        };
        state.agreements.push(Agreement { country_a, country_b, kind, active, started_week });
    }

    let n_wars = read_u32(bytes, &mut off)? as usize;
    state.wars.clear();
    for _ in 0..n_wars {
        let id = read_u32(bytes, &mut off)?;
        let attacker_id = read_u16(bytes, &mut off)?;
        let defender_id = read_u16(bytes, &mut off)?;
        let war_support_a = read_f32(bytes, &mut off)?;
        let war_support_b = read_f32(bytes, &mut off)?;
        let start_year = read_u16(bytes, &mut off)?;
        let goal_kind = read_u8(bytes, &mut off)?;
        let active = read_u8(bytes, &mut off)? != 0;
        let goal_state_id = read_i16(bytes, &mut off)?;
        state.wars.push(War {
            id, attacker_id, defender_id, war_support_a, war_support_b, start_year, goal_kind, goal_state_id, active,
        });
    }

    let n_th = read_u32(bytes, &mut off)? as usize;
    state.theaters.clear();
    for _ in 0..n_th {
        let id = read_u32(bytes, &mut off)?;
        let war_id = read_u32(bytes, &mut off)?;
        let attacker_id = read_u16(bytes, &mut off)?;
        let defender_id = read_u16(bytes, &mut off)?;
        let front_progress = read_f32(bytes, &mut off)?;
        let attacker_posture = read_u8(bytes, &mut off)?;
        let defender_posture = read_u8(bytes, &mut off)?;
        let focus_state_id = read_u16(bytes, &mut off)?;
        let active = read_u8(bytes, &mut off)? != 0;
        state.theaters.push(Theater {
            id, war_id, attacker_id, defender_id, front_progress,
            attacker_supply: 0.7, defender_supply: 0.7,
            attacker_strength: 10.0, defender_strength: 10.0,
            attacker_posture, defender_posture,
            casualties_a: 0.0, casualties_b: 0.0,
            focus_state_id,
            priority: 0,
            general_idx: 0,
            active,
        });
    }

    let n_q = read_u32(bytes, &mut off)? as usize;
    state.construction_queue.clear();
    for _ in 0..n_q {
        let country_id = read_u16(bytes, &mut off)?;
        let state_id = read_u16(bytes, &mut off)?;
        let building_id = read_u8(bytes, &mut off)?;
        let from_private = read_u8(bytes, &mut off)? != 0;
        let target_levels = read_u16(bytes, &mut off)?;
        let progress = read_f32(bytes, &mut off)?;
        let total_cost = read_f32(bytes, &mut off)?;
        state.construction_queue.push(ConstructionItem {
            country_id, state_id, building_id, target_levels, progress, total_cost, from_private,
        });
    }

    let n_l = read_u32(bytes, &mut off)? as usize;
    state.leaders.clear();
    for _ in 0..n_l {
        let id = read_u32(bytes, &mut off)?;
        let name_seed = read_u32(bytes, &mut off)?;
        let assigned_country = read_i16(bytes, &mut off)?;
        let role = read_u8(bytes, &mut off)?;
        let ig_id = read_u8(bytes, &mut off)?;
        let ideology_id = read_u8(bytes, &mut off)?;
        let age = read_u8(bytes, &mut off)?;
        let admin = read_u8(bytes, &mut off)?;
        let econ = read_u8(bytes, &mut off)?;
        let diplo = read_u8(bytes, &mut off)?;
        let military = read_u8(bytes, &mut off)?;
        let loyalty = read_f32(bytes, &mut off)?;
        let trait_flags = read_u32(bytes, &mut off)?;
        let alive = read_u8(bytes, &mut off)? != 0;
        state.leaders.push(Leader {
            id, name_seed, assigned_country, role, ig_id, ideology_id,
            personal_ideology: leaders::roll_personal_ideology_for_ig(ig_id, name_seed),
            age,
            admin, econ, diplo, military, loyalty, trait_flags, alive,
        });
    }
    for cab in &mut state.country_cabinet {
        for slot in cab.iter_mut() {
            *slot = read_i32(bytes, &mut off)?;
        }
    }

    let n_ev = read_u32(bytes, &mut off)? as usize;
    state.pending_events.clear();
    for _ in 0..n_ev {
        let id = read_u32(bytes, &mut off)?;
        let country_id = read_u16(bytes, &mut off)?;
        let kind = read_u8(bytes, &mut off)?;
        let law_category = read_u8(bytes, &mut off)?;
        let target_law = read_u8(bytes, &mut off)?;
        let ig_id = read_u8(bytes, &mut off)?;
        let expires_week = read_u32(bytes, &mut off)?;
        let resolved = read_u8(bytes, &mut off)? != 0;
        state.pending_events.push(PendingEvent {
            id, country_id, kind, law_category, target_law, ig_id, expires_week, resolved,
        });
    }

    // Optional v3 trailer: state_control, state_proximity, & cached logistics/market/occupancy state
    let full_trailer_bytes =
        state.n_states * 20 + state.bld_occupancy.len() * 4 + state.mkt_prev_price.len() * 4 + 1;
    let has_full_trailer = off + full_trailer_bytes <= bytes.len();
    if has_full_trailer {
        for s in &mut state.state_control { *s = read_f32(bytes, &mut off)?.clamp(0.0, 1.0); }
        for s in &mut state.state_proximity { *s = read_f32(bytes, &mut off)?.clamp(0.0, 1.0); }
        for s in &mut state.state_market_access { *s = read_f32(bytes, &mut off)?.clamp(0.0, 1.0); }
        for s in &mut state.state_infra { *s = read_f32(bytes, &mut off)?; }
        for s in &mut state.state_infra_used { *s = read_f32(bytes, &mut off)?; }
        for s in &mut state.bld_occupancy { *s = read_f32(bytes, &mut off)?; }
        for s in &mut state.mkt_prev_price { *s = read_f32(bytes, &mut off)?; }
        state.logistics_dirty = read_u8(bytes, &mut off)? != 0;
    } else if off + state.n_states * 8 <= bytes.len() {
        for s in &mut state.state_control { *s = read_f32(bytes, &mut off)?.clamp(0.0, 1.0); }
        for s in &mut state.state_proximity { *s = read_f32(bytes, &mut off)?.clamp(0.0, 1.0); }
        state.logistics_dirty = true;
    } else {
        state.logistics_dirty = true;
    }

    // Only recompute logistics eagerly for legacy saves lacking the full v3 trailer; full saves
    // preserve exact `state_control` & pending `logistics_dirty` until the next `step_week`.
    if !has_full_trailer && state.logistics_dirty {
        logistics::recompute_logistics_if_dirty(state);
    }

    // Optional v5 sub-trailer ("V5T1")
    if off + 4 <= bytes.len() && &bytes[off..off + 4] == &V5_TRAILER_MAGIC {
        off += 4;
        state.start_year = read_u16(bytes, &mut off)?;
        for s in &mut state.country_active_tech { *s = read_u8(bytes, &mut off)? as i8; }
        for s in &mut state.country_tech_unlocked { *s = read_u32(bytes, &mut off)?; }
        for s in &mut state.country_tech_pts { *s = read_f32(bytes, &mut off)?; }
        for s in &mut state.relations { *s = read_f32(bytes, &mut off)?; }
        for s in &mut state.rival_mask { *s = BitSet512::from_u32(read_u32(bytes, &mut off)?); }

        let n_plays = read_u32(bytes, &mut off)? as usize;
        state.diplomatic_plays.clear();
        for _ in 0..n_plays {
            let id = read_u32(bytes, &mut off)?;
            let initiator = read_u16(bytes, &mut off)?;
            let target = read_u16(bytes, &mut off)?;
            let goal_kind = read_u8(bytes, &mut off)?;
            let stage = read_u8(bytes, &mut off)?;
            let weeks_left = read_u8(bytes, &mut off)?;
            let active = read_u8(bytes, &mut off)? != 0;
            let goal_state_id = read_i16(bytes, &mut off)?;
            let escalation = read_f32(bytes, &mut off)?;
            let backers_init = BitSet512::from_u32(read_u32(bytes, &mut off)?);
            let backers_targ = BitSet512::from_u32(read_u32(bytes, &mut off)?);
            state.diplomatic_plays.push(DiplomaticPlay {
                id, initiator, target, goal_kind, goal_state_id, stage, weeks_left,
                escalation, backers_init, backers_targ, active,
            });
        }

        let n_j = read_u32(bytes, &mut off)? as usize;
        state.journal_entries.clear();
        for _ in 0..n_j {
            let template_id = read_u8(bytes, &mut off)?;
            let active = read_u8(bytes, &mut off)? != 0;
            let completed = read_u8(bytes, &mut off)? != 0;
            let country_id = read_u16(bytes, &mut off)?;
            let progress = read_f32(bytes, &mut off)?;
            let triggered_week = read_u32(bytes, &mut off)?;
            state.journal_entries.push(JournalEntry {
                template_id, country_id, progress, active, completed, triggered_week,
            });
        }

        let n_ch = read_u32(bytes, &mut off)? as usize;
        state.chronicle.clear();
        for _ in 0..n_ch {
            let week = read_u32(bytes, &mut off)?;
            let kind = read_u8(bytes, &mut off)?;
            let country_a = read_i16(bytes, &mut off)?;
            let country_b = read_i16(bytes, &mut off)?;
            let value = read_i32(bytes, &mut off)?;
            state.chronicle.push(ChronicleEntry { week, kind, country_a, country_b, value });
        }

        let hlen = (read_u32(bytes, &mut off)? as usize).min(HISTORY_CAP);
        state.history_len = hlen;
        for t in 0..hlen {
            state.history_year[t] = read_u16(bytes, &mut off)?;
            let base = t * state.n_countries;
            for c in 0..state.n_countries {
                state.history_gdp[base + c] = read_f32(bytes, &mut off)?;
                state.history_pop[base + c] = read_f32(bytes, &mut off)?;
                state.history_sol[base + c] = read_f32(bytes, &mut off)?;
                state.history_treasury[base + c] = read_f32(bytes, &mut off)?;
            }
        }
    }

    // Optional v8 sub-trailer ("V8T1"): Victoria 3 building ownership shares & foreign investor ID
    if off + 4 <= bytes.len() && &bytes[off..off + 4] == &V8_TRAILER_MAGIC {
        off += 4;
        for s in &mut state.bld_own_aristocracy { *s = read_f32(bytes, &mut off)?; }
        for s in &mut state.bld_own_merchants { *s = read_f32(bytes, &mut off)?; }
        for s in &mut state.bld_own_capitalists { *s = read_f32(bytes, &mut off)?; }
        for s in &mut state.bld_own_state { *s = read_f32(bytes, &mut off)?; }
        for s in &mut state.bld_own_foreign { *s = read_f32(bytes, &mut off)?; }
        for s in &mut state.bld_foreign_country { *s = read_u16(bytes, &mut off)?; }
        for bi in 0..state.bld_level.len() {
            let a = state.bld_own_aristocracy[bi];
            let m = state.bld_own_merchants[bi];
            let k = state.bld_own_capitalists[bi];
            let s = state.bld_own_state[bi];
            let f = state.bld_own_foreign[bi];
            let sum = a + m + k + s + f;
            let valid = a.is_finite() && m.is_finite() && k.is_finite() && s.is_finite() && f.is_finite()
                && a >= 0.0 && m >= 0.0 && k >= 0.0 && s >= 0.0 && f >= 0.0
                && (sum - 1.0).abs() <= 1e-3
                && (state.bld_foreign_country[bi] != u16::MAX || f == 0.0)
                && (f == 0.0 || f >= 0.002);
            if !valid {
                state.normalize_building_ownership(bi);
            }
        }
    } else {
        economy::seed_initial_building_ownership(state);
    }

    // Optional v9 sub-trailer ("V9E1")
    if off + 4 <= bytes.len() && &bytes[off..off + 4] == &V9_TRAILER_MAGIC {
        off += 4;
        for s in 0..state.n_states {
            let base = s * GOOD_COUNT;
            for g in 0..saved_gc {
                let v = read_f32(bytes, &mut off)?;
                if g < GOOD_COUNT { state.state_good_endow[base + g] = v; }
            }
        }
        for s in &mut state.bld_locked { *s = read_u8(bytes, &mut off)?; }
        for s in &mut state.country_good_mask {
            let lo = read_u32(bytes, &mut off)? as u128;
            let hi = read_u32(bytes, &mut off)? as u128;
            *s = lo | (hi << 32);
        }
        for s in &mut state.country_consumption_income { *s = read_f32(bytes, &mut off)?; }
        for s in &mut state.country_bankrupt_week { *s = read_u32(bytes, &mut off)?; }
        for s in &mut state.country_mil_manpower { *s = read_f32(bytes, &mut off)?.clamp(0.4, 2.0); }
        for s in &mut state.country_mil_quality { *s = read_f32(bytes, &mut off)?.clamp(0.4, 2.0); }
        for s in &mut state.country_mil_supply { *s = read_f32(bytes, &mut off)?.clamp(0.4, 2.0); }
        for s in &mut state.country_auto_mask { *s = read_u16(bytes, &mut off)?; }
        for c in 0..state.n_countries {
            let base = c * GOOD_COUNT;
            for g in 0..saved_gc {
                let v = read_f32(bytes, &mut off)?.clamp(0.0, 0.40);
                if g < GOOD_COUNT { state.mkt_consumption_tax[base + g] = v; }
            }
            for g in saved_gc..GOOD_COUNT {
                state.mkt_consumption_tax[base + g] = 0.0;
            }
        }
        let n_lr = read_u32(bytes, &mut off)? as usize;
        state.locked_routes.clear();
        for _ in 0..n_lr {
            state.locked_routes.push(read_u32(bytes, &mut off)?);
        }
        let n_log = read_u32(bytes, &mut off)? as usize;
        state.ai_log.clear();
        for _ in 0..n_log {
            let week = read_u32(bytes, &mut off)?;
            let country_id = read_u16(bytes, &mut off)?;
            let domain = read_u8(bytes, &mut off)?;
            let code = read_u16(bytes, &mut off)?;
            let arg_a = read_i32(bytes, &mut off)?;
            let arg_b = read_i32(bytes, &mut off)?;
            state.ai_log.push(AiLogEntry {
                week,
                country_id,
                domain,
                code,
                arg_a,
                arg_b,
            });
        }
    } else {
        economy::seed_regional_good_endowments(state);
        for c in 0..state.n_countries {
            state.country_good_mask[c] = good_mask_for_tech(state.country_tech_level[c]);
        }
    }

    // Optional v9 Wave 2 sub-trailer ("V9P1"): Varn political engine state
    if off + 4 <= bytes.len() && &bytes[off..off + 4] == &V9P_TRAILER_MAGIC {
        off += 4;
        state.varn.read_save_bytes(bytes, &mut off)?;
    }

    // Optional Historical Monuments sub-trailer ("V9M1")
    for m in &mut state.state_monuments {
        *m = crate::state::StateMonumentBuffs::default();
    }
    state.has_any_monument = false;
    if off + 4 <= bytes.len() && &bytes[off..off + 4] == &V9M_TRAILER_MAGIC {
        off += 4;
        let count = read_u32(bytes, &mut off)? as usize;
        for _ in 0..count {
            let sid = read_u16(bytes, &mut off)? as usize;
            let prestige_pct = read_f32(bytes, &mut off)?;
            let research_pct = read_f32(bytes, &mut off)?;
            let authority_pct = read_f32(bytes, &mut off)?;
            let trade_pct = read_f32(bytes, &mut off)?;
            let mil_quality_pct = read_f32(bytes, &mut off)?;
            let state_gdp_pct = read_f32(bytes, &mut off)?;
            let defense_pct = read_f32(bytes, &mut off)?;
            let literacy_gain = read_f32(bytes, &mut off)?;
            state.register_state_monument(
                sid,
                prestige_pct,
                research_pct,
                authority_pct,
                trade_pct,
                mil_quality_pct,
                state_gdp_pct,
                defense_pct,
                literacy_gain,
            );
        }
    }
    state.recompute_country_monuments();

    // Optional Core Systems sub-trailer ("V9C1"): Automated Envoys & Leader personal ideologies
    if off + 4 <= bytes.len() && &bytes[off..off + 4] == &V9C_TRAILER_MAGIC {
        off += 4;
        if state.envoy_tasks.len() != state.n_countries {
            state.envoy_tasks.resize(state.n_countries, [0; crate::state::MAX_ENVOYS]);
            state.envoy_targets.resize(state.n_countries, [-1; crate::state::MAX_ENVOYS]);
            state.envoy_monthly_delta.resize(state.n_countries, [0.0; crate::state::MAX_ENVOYS]);
        }
        for c in 0..state.n_countries {
            for slot in 0..crate::state::MAX_ENVOYS {
                state.envoy_tasks[c][slot] = read_u8(bytes, &mut off)?.min(6);
                state.envoy_targets[c][slot] = read_i16(bytes, &mut off)?;
                state.envoy_monthly_delta[c][slot] = read_f32(bytes, &mut off)?;
            }
        }
        let n_pidg = read_u32(bytes, &mut off)? as usize;
        for i in 0..n_pidg {
            let pidg = read_u8(bytes, &mut off)? % crate::catalog::PERSONAL_IDEOLOGY_COUNT as u8;
            if i < state.leaders.len() {
                state.leaders[i].personal_ideology = pidg;
            }
        }
    }

    // Optional Wave D sub-trailer ("V9A1"): IG stances & Political Activist movements
    if off + 4 <= bytes.len() && &bytes[off..off + 4] == &V9A_TRAILER_MAGIC {
        off += 4;
        let ig_len = state.n_countries * IG_COUNT;
        if state.ig_stance.len() != ig_len {
            state.ig_stance.resize(ig_len, 0);
        }
        for s in &mut state.ig_stance {
            *s = (read_u8(bytes, &mut off)? as i8).clamp(-1, 1);
        }
        let act_len = state.n_countries * crate::state::ACTIVIST_COUNT;
        if state.activist_stance.len() != act_len {
            state.activist_stance.resize(act_len, 0);
            state.activist_support.resize(act_len, 0.14);
            state.activist_radicalism.resize(act_len, 0.08);
        }
        for s in &mut state.activist_stance {
            *s = (read_u8(bytes, &mut off)? as i8).clamp(-1, 1);
        }
        for v in &mut state.activist_support {
            *v = read_f32(bytes, &mut off)?.clamp(0.0, 1.0);
        }
        for v in &mut state.activist_radicalism {
            *v = read_f32(bytes, &mut off)?.clamp(0.0, 1.0);
        }
    }

    // Optional Phase 2 sub-trailer ("V9D1"): State Decrees, Free Ports, Institutions, Regional Cultures, Theater Meta
    if off + 4 <= bytes.len() && &bytes[off..off + 4] == &V9D_TRAILER_MAGIC {
        off += 4;
        if state.state_decree.len() != state.n_states {
            state.state_decree.resize(state.n_states, 0);
        }
        for d in &mut state.state_decree {
            *d = read_u8(bytes, &mut off)?.min(5);
        }
        if state.state_free_port.len() != state.n_states {
            state.state_free_port.resize(state.n_states, 0);
        }
        for fp in &mut state.state_free_port {
            *fp = read_u8(bytes, &mut off)?.min(1);
        }
        if state.country_institutions.len() != state.n_countries {
            state.country_institutions.resize(state.n_countries, [1, 1, 1, 0, 0]);
        }
        for inst in &mut state.country_institutions {
            for slot in inst.iter_mut() {
                *slot = read_u8(bytes, &mut off)?.min(5);
            }
        }
        if state.country_name_culture.len() != state.n_countries {
            state.country_name_culture.resize(state.n_countries, 0);
        }
        for nc in &mut state.country_name_culture {
            *nc = read_u8(bytes, &mut off)? % (leaders::NAME_CULTURE_COUNT as u8);
        }
        let n_tm = read_u32(bytes, &mut off)? as usize;
        for i in 0..n_tm {
            let pr = read_u8(bytes, &mut off)?.min(2);
            let gi = read_u8(bytes, &mut off)?.min(4);
            if i < state.theaters.len() {
                state.theaters[i].priority = pr;
                state.theaters[i].general_idx = gi;
            }
        }
    }

    // Optional Warfare sub-trailer ("V9W1"): Mobilization & Border-First Occupation
    if off + 4 <= bytes.len() && &bytes[off..off + 4] == &V9W_TRAILER_MAGIC {
        off += 4;
        if state.country_mobilized.len() != state.n_countries {
            state.country_mobilized.resize(state.n_countries, 0);
        }
        for m in &mut state.country_mobilized {
            *m = read_u8(bytes, &mut off)?.min(1);
        }
        if state.country_mob_progress.len() != state.n_countries {
            state.country_mob_progress.resize(state.n_countries, 0.0);
        }
        for mp in &mut state.country_mob_progress {
            *mp = read_f32(bytes, &mut off)?.clamp(0.0, 1.0);
        }
        if state.state_occupied_by.len() != state.n_states {
            state.state_occupied_by.resize(state.n_states, -1);
        }
        for occ in &mut state.state_occupied_by {
            *occ = read_i16(bytes, &mut off)? as i32;
        }
    }

    // Optional Crisis-Chain sub-trailer ("V9S1"): multi-slot Stage II / Stage III queue
    if off + 5 <= bytes.len() && &bytes[off..off + 4] == &V9S_TRAILER_MAGIC {
        off += 4;
        let count = read_u8(bytes, &mut off)? as usize;
        for i in 0..count {
            let kind = read_u8(bytes, &mut off)?;
            let family = read_u8(bytes, &mut off)?;
            let stage = read_u8(bytes, &mut off)?;
            let ig_id = read_u8(bytes, &mut off)?;
            let reason = read_u8(bytes, &mut off)?;
            let tension = read_u8(bytes, &mut off)?;
            let start_week = read_u32(bytes, &mut off)?;
            let due_week = read_u32(bytes, &mut off)?;
            if i < state.pending_chains.len() {
                state.pending_chains[i] = crate::state::PendingCrisisChain {
                    kind,
                    family,
                    stage,
                    ig_id,
                    reason,
                    tension,
                    start_week,
                    due_week,
                };
            }
        }
    }

    // Optional State-Will sub-trailer ("V9V1" or "V9V2"): active veto votes / referendums + law cooldowns + negotiation state
    if off + 6 <= bytes.len()
        && (&bytes[off..off + 4] == &V9V_TRAILER_MAGIC || &bytes[off..off + 4] == &V9V2_TRAILER_MAGIC)
    {
        let is_v2 = &bytes[off..off + 4] == &V9V2_TRAILER_MAGIC;
        off += 4;
        let vc = read_u16(bytes, &mut off)? as usize;
        if state.country_votes.len() != state.n_countries {
            state.country_votes.resize(state.n_countries, crate::state::PendingLawVote::default());
        }
        for i in 0..vc {
            let active = read_u8(bytes, &mut off)? != 0;
            let id = read_u32(bytes, &mut off)?;
            let kind = read_u8(bytes, &mut off)?;
            let country_id = read_u16(bytes, &mut off)?;
            let category = read_u8(bytes, &mut off)?;
            let prev_law = read_u8(bytes, &mut off)?;
            let target_law = read_u8(bytes, &mut off)?;
            let is_repeal = read_u8(bytes, &mut off)? != 0;
            let for_clout = read_f32(bytes, &mut off)?;
            let against_clout = read_f32(bytes, &mut off)?;
            let abstain_clout = read_f32(bytes, &mut off)?;
            let public_support = read_f32(bytes, &mut off)?;
            let started_week = read_u32(bytes, &mut off)?;
            let due_week = read_u32(bytes, &mut off)?;
            let mut ig_votes = [0i8; IG_COUNT];
            for iv in &mut ig_votes {
                *iv = read_u8(bytes, &mut off)? as i8;
            }
            if i < state.country_votes.len() {
                state.country_votes[i] = crate::state::PendingLawVote {
                    active,
                    id,
                    kind,
                    country_id,
                    category,
                    prev_law,
                    target_law,
                    is_repeal,
                    for_clout,
                    against_clout,
                    abstain_clout,
                    public_support,
                    started_week,
                    due_week,
                    ig_votes,
                };
            }
        }
        let cd_len = read_u32(bytes, &mut off)? as usize;
        let expected_cd = state.n_countries * crate::catalog::LAW_CATEGORY_COUNT;
        if state.law_change_cooldown.len() != expected_cd {
            state.law_change_cooldown.resize(expected_cd, 0);
        }
        for i in 0..cd_len {
            let cd = read_u16(bytes, &mut off)?;
            if i < state.law_change_cooldown.len() {
                state.law_change_cooldown[i] = cd;
            }
        }
        if is_v2 && off + 2 <= bytes.len() {
            let ec = read_u16(bytes, &mut off)? as usize;
            for i in 0..ec {
                let reading = read_u8(bytes, &mut off)?;
                let swayed_for_mask = read_u8(bytes, &mut off)?;
                let pressured_mask = read_u8(bytes, &mut off)?;
                let ig_bonus = read_f32(bytes, &mut off)?;
                if i < state.country_enactments.len() {
                    state.country_enactments[i].reading = reading;
                    state.country_enactments[i].swayed_for_mask = swayed_for_mask;
                    state.country_enactments[i].pressured_mask = pressured_mask;
                    state.country_enactments[i].ig_bonus = ig_bonus;
                }
            }
        }
    }

    // Optional AI-Doctrine & Memory sub-trailer ("V9I1")
    if off + 6 <= bytes.len() && &bytes[off..off + 4] == &V9I_TRAILER_MAGIC {
        off += 4;
        let mc = read_u16(bytes, &mut off)? as usize;
        if state.ai_memory.len() != state.n_countries {
            state.ai_memory.resize(state.n_countries, crate::state::AiMemory::default());
        }
        for i in 0..mc {
            let primary_archetype = read_u8(bytes, &mut off)?;
            let secondary_archetype = read_u8(bytes, &mut off)?;
            let strategic_goal = read_u8(bytes, &mut off)?;
            let target_bottleneck_good = read_u8(bytes, &mut off)?;
            let mut doctrine_weights = [0u8; crate::state::AI_DOCTRINE_AXES];
            for w in &mut doctrine_weights {
                *w = read_u8(bytes, &mut off)?;
            }
            let rival_focus = read_u16(bytes, &mut off)? as i16;
            let deficit_streak = read_u8(bytes, &mut off)?;
            let war_prep_score = read_u8(bytes, &mut off)?;
            let last_review_week = read_u32(bytes, &mut off)?;
            if i < state.ai_memory.len() {
                state.ai_memory[i] = crate::state::AiMemory {
                    primary_archetype,
                    secondary_archetype,
                    strategic_goal,
                    target_bottleneck_good,
                    doctrine_weights,
                    rival_focus,
                    deficit_streak,
                    war_prep_score,
                    last_review_week,
                };
            }
        }
    }

    // Optional Colonization & Overseas Charter sub-trailer ("V9K1")
    if off + 8 <= bytes.len() && &bytes[off..off + 4] == &V9K_TRAILER_MAGIC {
        off += 4;
        let cnt = read_u32(bytes, &mut off)? as usize;
        state.colonies.clear();
        state.colonies.reserve(cnt.min(1024));
        for _ in 0..cnt {
            let id = read_u32(bytes, &mut off)?;
            let country_id = read_u16(bytes, &mut off)?;
            let frontier_id = read_u8(bytes, &mut off)?;
            let tier = read_u8(bytes, &mut off)?;
            let policy = read_u8(bytes, &mut off)?;
            let active = read_u8(bytes, &mut off)? != 0;
            let progress = read_f32(bytes, &mut off)?;
            let resistance = read_f32(bytes, &mut off)?;
            let autonomy = read_f32(bytes, &mut off)?;
            let invest_boost = read_f32(bytes, &mut off)?;
            let founded_week = read_u32(bytes, &mut off)?;
            state.colonies.push(crate::colonization::ColonyCharter {
                id,
                country_id,
                frontier_id,
                tier,
                policy,
                progress,
                resistance,
                autonomy,
                invest_boost,
                founded_week,
                active,
            });
        }
    }

    // Optional Command Economy FX Reserve & Allocation sub-trailer ("V9X1")
    if off + 8 <= bytes.len() && &bytes[off..off + 4] == &V9X_TRAILER_MAGIC {
        off += 4;
        let cnt = read_u32(bytes, &mut off)? as usize;
        if state.country_fx_reserve.len() != state.n_countries {
            state.country_fx_reserve.resize(state.n_countries, 4_000.0);
        }
        if state.country_fx_weekly_net.len() != state.n_countries {
            state.country_fx_weekly_net.resize(state.n_countries, 0.0);
        }
        if state.country_plan_mat_cov.len() != state.n_countries {
            state.country_plan_mat_cov.resize(state.n_countries, 1.0);
        }
        for c in 0..cnt {
            let fx = read_f32(bytes, &mut off)?;
            let fx_net = read_f32(bytes, &mut off)?;
            let mat = read_f32(bytes, &mut off)?;
            if c < state.n_countries {
                state.country_fx_reserve[c] = if fx.is_finite() { fx.max(0.0) } else { 0.0 };
                state.country_fx_weekly_net[c] = if fx_net.is_finite() { fx_net } else { 0.0 };
                state.country_plan_mat_cov[c] = if mat.is_finite() { mat.clamp(0.25, 1.0) } else { 1.0 };
            }
        }
    }

    // Optional Comeback Momentum sub-trailer ("V9B1")
    if off + 8 <= bytes.len() && &bytes[off..off + 4] == &V9B_TRAILER_MAGIC {
        off += 4;
        let cnt = read_u32(bytes, &mut off)? as usize;
        if state.country_comeback_weeks.len() != state.n_countries {
            state.country_comeback_weeks.resize(state.n_countries, 0);
        }
        for c in 0..cnt {
            let wks = read_u16(bytes, &mut off)?;
            if c < state.n_countries {
                state.country_comeback_weeks[c] = wks;
            }
        }
    }

    // Optional Export Duties/Bounties & Extended u128 Good Mask sub-trailer ("V9T1")
    if off + 6 <= bytes.len() && &bytes[off..off + 4] == &V9T_TRAILER_MAGIC {
        off += 4;
        let gc = read_u16(bytes, &mut off)? as usize;
        for c in 0..state.n_countries {
            let lo_hi = read_u32(bytes, &mut off)? as u128;
            let hi_hi = read_u32(bytes, &mut off)? as u128;
            state.country_good_mask[c] = (state.country_good_mask[c] & 0xFFFF_FFFF_FFFF_FFFFu128) | (lo_hi << 64) | (hi_hi << 96);
        }
        if state.mkt_export_tariff.len() != state.n_countries * GOOD_COUNT {
            state.mkt_export_tariff.resize(state.n_countries * GOOD_COUNT, 0.0);
        }
        for c in 0..state.n_countries {
            let base = c * GOOD_COUNT;
            for g in 0..gc {
                let v = read_f32(bytes, &mut off)?;
                if g < GOOD_COUNT {
                    state.mkt_export_tariff[base + g] = v.clamp(trade::MIN_TARIFF_RATE, trade::MAX_TARIFF_RATE);
                }
            }
        }
    } else {
        // Legacy 54-good save: refresh endowments & good masks for newly added goods (54..GOOD_COUNT).
        if saved_gc < GOOD_COUNT {
            economy::seed_regional_good_endowments(state);
        }
        for c in 0..state.n_countries {
            state.country_good_mask[c] = good_mask_for_tech(state.country_tech_level[c]);
        }
        state.mkt_export_tariff.fill(0.0);
    }

    // Optional Uncapped BitSet256 sub-trailer ("V9U1"): zero-extend into BitSet512
    if off + 4 <= bytes.len() && &bytes[off..off + 4] == &V9U_TRAILER_MAGIC {
        off += 4;
        for c in 0..state.n_countries {
            let mut words = [0u64; 4];
            for w in 0..4 {
                let lo = read_u32(bytes, &mut off)? as u64;
                let hi = read_u32(bytes, &mut off)? as u64;
                words[w] = lo | (hi << 32);
            }
            state.rival_mask[c] = BitSet512::from_bitset256_words(words);
        }
        let n_plays = read_u32(bytes, &mut off)? as usize;
        for i in 0..n_plays {
            let mut wi = [0u64; 4];
            let mut wt = [0u64; 4];
            for w in 0..4 {
                let lo = read_u32(bytes, &mut off)? as u64;
                let hi = read_u32(bytes, &mut off)? as u64;
                wi[w] = lo | (hi << 32);
            }
            for w in 0..4 {
                let lo = read_u32(bytes, &mut off)? as u64;
                let hi = read_u32(bytes, &mut off)? as u64;
                wt[w] = lo | (hi << 32);
            }
            if i < state.diplomatic_plays.len() {
                state.diplomatic_plays[i].backers_init = BitSet512::from_bitset256_words(wi);
                state.diplomatic_plays[i].backers_targ = BitSet512::from_bitset256_words(wt);
            }
        }
    }

    // Optional Geography / Climate Zone sub-trailer ("V9G1")
    if off + 8 <= bytes.len() && &bytes[off..off + 4] == &V9G_TRAILER_MAGIC {
        off += 4;
        let ns_saved = read_u32(bytes, &mut off)? as usize;
        for s in 0..ns_saved {
            let cz = read_u8(bytes, &mut off)?.min(4);
            if s < state.state_climate.len() {
                state.state_climate[s] = cz;
            }
        }
    }

    // Optional Runtime KPI & RNG Determinism sub-trailer ("V9R1")
    if off + 24 <= bytes.len() && &bytes[off..off + 4] == &V9R_TRAILER_MAGIC {
        off += 4;
        let rng_words = [
            read_u32(bytes, &mut off)?,
            read_u32(bytes, &mut off)?,
            read_u32(bytes, &mut off)?,
            read_u32(bytes, &mut off)?,
        ];
        state.rng = crate::state::Xoshiro128PlusPlus::from_raw_state(rng_words);
        state.last_player_event_week = read_u32(bytes, &mut off)?;
        for slot in &mut state.recent_event_kinds {
            *slot = read_u8(bytes, &mut off)?;
        }
        state.recent_event_cursor = read_u8(bytes, &mut off)?;
        let ns_r = read_u32(bytes, &mut off)? as usize;
        for s in 0..ns_r {
            let sgdp = read_f32(bytes, &mut off)?;
            let sdev = read_f32(bytes, &mut off)?;
            let stvol = read_f32(bytes, &mut off)?;
            if s < state.n_states {
                state.state_gdp[s] = sgdp;
                state.state_devastation[s] = sdev;
                state.state_trade_vol[s] = stvol;
            }
        }
        let n_be = read_u32(bytes, &mut off)? as usize;
        for i in 0..n_be {
            let emp = read_f32(bytes, &mut off)?;
            if i < state.bld_employment.len() {
                state.bld_employment[i] = emp;
            }
        }
        let nc_r = read_u32(bytes, &mut off)? as usize;
        for c in 0..nc_r {
            let gdp = read_f32(bytes, &mut off)?;
            let inc = read_f32(bytes, &mut off)?;
            let exp = read_f32(bytes, &mut off)?;
            let leg = read_f32(bytes, &mut off)?;
            let pres = read_f32(bytes, &mut off)?;
            let innov = read_f32(bytes, &mut off)?;
            let auth = read_f32(bytes, &mut off)?;
            let bur = read_f32(bytes, &mut off)?;
            let mil = read_f32(bytes, &mut off)?;
            let clim = read_f32(bytes, &mut off)?;
            let irate = read_f32(bytes, &mut off)?;
            let tariff = read_f32(bytes, &mut off)?;
            let infl = read_f32(bytes, &mut off)?;
            let ship = read_f32(bytes, &mut off)?;
            let cpts = read_f32(bytes, &mut off)?;
            if c < state.n_countries {
                state.country_gdp[c] = gdp;
                state.country_income[c] = inc;
                state.country_expense[c] = exp;
                state.country_legitimacy[c] = leg;
                state.country_prestige[c] = pres;
                state.country_innovation[c] = innov;
                state.country_authority[c] = auth;
                state.country_bureaucracy[c] = bur;
                state.country_military_power[c] = mil;
                state.country_credit_limit[c] = clim;
                state.country_interest_rate[c] = irate;
                state.country_tariff_collected[c] = tariff;
                state.country_inflation[c] = infl;
                state.country_ship_cost[c] = ship;
                state.country_construction_pts[c] = cpts;
            }
        }
        let n_ig = read_u32(bytes, &mut off)? as usize;
        for i in 0..n_ig {
            let marg = read_u8(bytes, &mut off)?;
            let idg = read_u8(bytes, &mut off)?;
            let lid = read_i32(bytes, &mut off)?;
            if i < state.ig_marginalized.len() {
                state.ig_marginalized[i] = marg;
                state.ig_ideology[i] = idg;
                state.ig_leader_id[i] = lid;
            }
        }
        let n_th = read_u32(bytes, &mut off)? as usize;
        for i in 0..n_th {
            let asup = read_f32(bytes, &mut off)?;
            let dsup = read_f32(bytes, &mut off)?;
            let astr = read_f32(bytes, &mut off)?;
            let dstr = read_f32(bytes, &mut off)?;
            let casa = read_f32(bytes, &mut off)?;
            let casb = read_f32(bytes, &mut off)?;
            if i < state.theaters.len() {
                state.theaters[i].attacker_supply = asup;
                state.theaters[i].defender_supply = dsup;
                state.theaters[i].attacker_strength = astr;
                state.theaters[i].defender_strength = dstr;
                state.theaters[i].casualties_a = casa;
                state.theaters[i].casualties_b = casb;
            }
        }
    } else {
        // Legacy save fallback (`EXT1..V9G1` without `V9R1`): recompute read-only KPIs so
        // pre-load SIM state never leaks into post-load snapshots.
        state.last_player_event_week = 0;
        state.recent_event_kinds = [0; 8];
        state.recent_event_cursor = 0;
        economy::recompute_state_gdp_readonly(state);
        economy::recompute_aggregates(state);
        budget::recompute_fiscal_aggregates_readonly(state);
        for c in 0..state.n_countries {
            state.country_legitimacy[c] = politics::compute_legitimacy_breakdown(state, c).0;
        }
    }

    // Optional Uncapped BitSet512 sub-trailer ("V9U2"): full 512-bit rival & diplomatic-play backer masks
    if off + 8 <= bytes.len() && &bytes[off..off + 4] == &V9U2_TRAILER_MAGIC {
        off += 4;
        let nc_saved = read_u32(bytes, &mut off)? as usize;
        if nc_saved != state.n_countries {
            return Err("V9U2 country count mismatch");
        }
        let need_rivals = nc_saved
            .checked_mul(64)
            .and_then(|n| n.checked_add(4))
            .ok_or("V9U2 rival mask size overflow")?;
        if off.checked_add(need_rivals).map_or(true, |end| end > bytes.len()) {
            return Err("Truncated V9U2 rival masks");
        }
        for c in 0..nc_saved {
            let mut words = [0u64; 8];
            for w in 0..8 {
                let lo = read_u32(bytes, &mut off)? as u64;
                let hi = read_u32(bytes, &mut off)? as u64;
                words[w] = lo | (hi << 32);
            }
            state.rival_mask[c] = BitSet512(words);
        }
        let n_plays = read_u32(bytes, &mut off)? as usize;
        if n_plays != state.diplomatic_plays.len() {
            return Err("V9U2 diplomatic play count mismatch");
        }
        let need_plays = n_plays
            .checked_mul(128)
            .ok_or("V9U2 play mask size overflow")?;
        if off.checked_add(need_plays).map_or(true, |end| end > bytes.len()) {
            return Err("Truncated V9U2 play masks");
        }
        for i in 0..n_plays {
            let mut wi = [0u64; 8];
            let mut wt = [0u64; 8];
            for w in 0..8 {
                let lo = read_u32(bytes, &mut off)? as u64;
                let hi = read_u32(bytes, &mut off)? as u64;
                wi[w] = lo | (hi << 32);
            }
            for w in 0..8 {
                let lo = read_u32(bytes, &mut off)? as u64;
                let hi = read_u32(bytes, &mut off)? as u64;
                wt[w] = lo | (hi << 32);
            }
            state.diplomatic_plays[i].backers_init = BitSet512(wi);
            state.diplomatic_plays[i].backers_targ = BitSet512(wt);
        }
    }

    // Optional Dynamic Daughter Countries sub-trailer ("V9D2")
    state.daughters.clear();
    if off + 12 <= bytes.len() && &bytes[off..off + 4] == &V9D2_TRAILER_MAGIC {
        off += 4;
        let nc_saved = read_u32(bytes, &mut off)? as usize;
        if nc_saved != state.n_countries {
            return Err("V9D2 country count mismatch");
        }
        let d_count = read_u32(bytes, &mut off)? as usize;
        state.daughters.reserve(d_count.min(512));
        for _ in 0..d_count {
            let child_id = read_u16(bytes, &mut off)?;
            let parent_id = read_u16(bytes, &mut off)?;
            let tier = read_u8(bytes, &mut off)?;
            let active = read_u8(bytes, &mut off)? != 0;
            let high_liberty_weeks = read_u16(bytes, &mut off)?;
            let liberty_desire = read_f32(bytes, &mut off)?.clamp(0.0, 100.0);
            let formed_week = read_u32(bytes, &mut off)?;
            let r = read_u8(bytes, &mut off)?;
            let g = read_u8(bytes, &mut off)?;
            let b = read_u8(bytes, &mut off)?;
            let nlen = read_u8(bytes, &mut off)? as usize;
            if off + nlen > bytes.len() {
                return Err("Truncated V9D2 daughter name");
            }
            let name = String::from_utf8_lossy(&bytes[off..off + nlen]).into_owned();
            off += nlen;
            state.daughters.push(crate::daughters::DaughterRecord {
                child_id,
                parent_id,
                tier,
                liberty_desire,
                high_liberty_weeks,
                formed_week,
                color_rgb: [r, g, b],
                name,
                active,
            });
        }
    }

    // Optional Government Mechanics sub-trailer ("V9M2")
    state.gov_mech.clear();
    state.gov_mech.resize(state.n_countries, crate::state::GovMechState::default());
    if off + 8 <= bytes.len() && &bytes[off..off + 4] == &V9M2_TRAILER_MAGIC {
        off += 4;
        let nc_saved = read_u32(bytes, &mut off)? as usize;
        if nc_saved != state.n_countries {
            return Err("V9M2 country count mismatch");
        }
        for c in 0..nc_saved {
            let meter = read_f32(bytes, &mut off)?.clamp(0.0, 100.0);
            let pressure = read_f32(bytes, &mut off)?.clamp(0.0, 100.0);
            let active_decree = read_u8(bytes, &mut off)? as i8;
            let selected_slot = read_u8(bytes, &mut off)?;
            let decree_weeks_left = read_u16(bytes, &mut off)?;
            let cycle_weeks_left = read_u16(bytes, &mut off)?;
            let transition_progress = read_f32(bytes, &mut off)?.clamp(0.0, 100.0);
            let transition_target_gov = read_u8(bytes, &mut off)? as i8;
            let crisis_active = read_u8(bytes, &mut off)? != 0;
            let nickname_code = read_u8(bytes, &mut off)?;
            let favored_ig_mask = read_u8(bytes, &mut off)?;
            let action_cooldown = read_u8(bytes, &mut off)?;
            let last_note_code = read_u8(bytes, &mut off)?;
            state.gov_mech[c] = crate::state::GovMechState {
                meter,
                pressure,
                active_decree,
                decree_weeks_left,
                cycle_weeks_left,
                selected_slot,
                transition_progress,
                transition_target_gov,
                crisis_active,
                nickname_code,
                favored_ig_mask,
                action_cooldown,
                last_note_code,
            };
        }
    }

    // Optional Landless Camps sub-trailer ("V9L1")
    state.camps.clear();
    if off + 8 <= bytes.len() && &bytes[off..off + 4] == &V9L1_TRAILER_MAGIC {
        off += 4;
        let c_count = read_u32(bytes, &mut off)? as usize;
        state.camps.reserve(c_count.min(256));
        for _ in 0..c_count {
            let country_id = read_u16(bytes, &mut off)?;
            let archetype = read_u8(bytes, &mut off)?;
            let _pad = read_u8(bytes, &mut off)?;
            let host_state_id = read_u16(bytes, &mut off)?;
            let origin_country_id = read_i16(bytes, &mut off)?;
            let origin_state_id = read_i16(bytes, &mut off)?;
            let exiled_from_country_id = read_i16(bytes, &mut off)?;
            let mut modules = [0u8; 6];
            for m in &mut modules {
                *m = read_u8(bytes, &mut off)?;
            }
            let provisions = read_f32(bytes, &mut off)?.clamp(0.0, 100.0);
            let renown = read_f32(bytes, &mut off)?.clamp(0.0, 100.0);
            let morale = read_f32(bytes, &mut off)?.clamp(0.0, 100.0);
            let contract_employer = read_i16(bytes, &mut off)?;
            let contract_target_state = read_i16(bytes, &mut off)?;
            let contract_reward = read_f32(bytes, &mut off)?.max(0.0);
            let contract_weeks_left = read_u16(bytes, &mut off)?;
            let expedition_progress = read_f32(bytes, &mut off)?.clamp(0.0, 100.0);
            let total_moves = read_u32(bytes, &mut off)?;
            let total_raids = read_u32(bytes, &mut off)?;
            let total_contracts_won = read_u32(bytes, &mut off)?;
            let r = read_u8(bytes, &mut off)?;
            let g = read_u8(bytes, &mut off)?;
            let b = read_u8(bytes, &mut off)?;
            let nlen = read_u8(bytes, &mut off)? as usize;
            if off + nlen > bytes.len() {
                return Err("Truncated V9L1 camp name");
            }
            let name = String::from_utf8_lossy(&bytes[off..off + nlen]).into_owned();
            off += nlen;
            state.camps.push(crate::state::CampState {
                country_id,
                archetype,
                host_state_id,
                origin_country_id,
                origin_state_id,
                exiled_from_country_id,
                modules,
                provisions,
                renown,
                morale,
                contract_employer,
                contract_target_state,
                contract_reward,
                contract_weeks_left,
                expedition_progress,
                total_moves,
                total_raids,
                total_contracts_won,
                color_rgb: [r, g, b],
                name,
            });
        }
    }

    // Optional World News ring buffer sub-trailer ("V9C2")
    state.world_news.clear();
    if off + 8 <= bytes.len() && &bytes[off..off + 4] == &V9C2_TRAILER_MAGIC {
        off += 4;
        let n_count = read_u32(bytes, &mut off)? as usize;
        state.world_news.reserve(n_count.min(crate::state::WORLD_NEWS_CAP));
        for _ in 0..n_count {
            let id = read_u32(bytes, &mut off)?;
            let week = read_u32(bytes, &mut off)?;
            let year = read_u16(bytes, &mut off)?;
            let kind = read_u8(bytes, &mut off)?;
            let _pad = read_u8(bytes, &mut off)?;
            let country_a = read_i16(bytes, &mut off)?;
            let country_b = read_i16(bytes, &mut off)?;
            let state_id = read_i16(bytes, &mut off)?;
            let magnitude = read_f32(bytes, &mut off)?;
            let hlen = read_u8(bytes, &mut off)? as usize;
            if off + hlen > bytes.len() {
                return Err("Truncated V9C2 headline");
            }
            let headline = String::from_utf8_lossy(&bytes[off..off + hlen]).into_owned();
            off += hlen;
            let slen = read_u8(bytes, &mut off)? as usize;
            if off + slen > bytes.len() {
                return Err("Truncated V9C2 subtext");
            }
            let subtext = String::from_utf8_lossy(&bytes[off..off + slen]).into_owned();
            off += slen;
            state.world_news.push(crate::state::WorldNewsEntry {
                id,
                week,
                year,
                kind,
                country_a,
                country_b,
                state_id,
                magnitude,
                headline,
                subtext,
            });
        }
    }

    logistics::rebuild_rail_edges(state);
    economy::recompute_aggregates(state);
    trade::rebuild_trade_arcs(state);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn full_save_and_load_roundtrip() {
        let mut st = SimState::new(6, 2, 1667);
        for s in 0..6 {
            st.state_owner[s] = (s / 3) as i32;
        }
        apply_command(&mut st, OP_SET_TAX_RATE, 0, 0, 0.31);
        apply_command(&mut st, OP_ADD_TRADE_ROUTE, 0, 1 | (0 << 16), 14.0);
        apply_command(&mut st, OP_START_LAW_ENACTMENT, 0, 2 | (2 << 8), 0.0);
        if st.country_votes[0].active {
            let vid = st.country_votes[0].id;
            apply_command(&mut st, OP_RESOLVE_LAW_VOTE, 0 | (1 << 16), vid as i32, 0.0);
        }
        st.pending_chains[0] = crate::state::PendingCrisisChain {
            kind: 126, family: 0, stage: 2, ig_id: 1, reason: 2, tension: 64,
            start_week: 4, due_week: 18,
        };
        let bytes = save_full_bytes(&st);

        let mut loaded = SimState::new(6, 2, 1);
        load_full_bytes(&mut loaded, &bytes).expect("full load");
        assert!((loaded.country_tax_rate[0] - 0.31).abs() < 1e-4);
        assert_eq!(loaded.trade_routes.len(), 1);
        assert_eq!(loaded.trade_routes[0].volume, 14.0);
        assert!(loaded.country_enactments[0].active);
        assert_eq!(loaded.pending_chains[0].kind, 126);
        assert_eq!(loaded.pending_chains[0].tension, 64);
        assert_eq!(loaded.pending_chains[0].due_week, 18);

        // Verify V9I1 AI doctrine memory round-trips cleanly
        st.ai_memory[0].primary_archetype = crate::ai::AI_ARCH_INDUSTRIAL;
        st.ai_memory[0].strategic_goal = crate::ai::AI_GOAL_INDUSTRIALIZE;
        st.ai_memory[0].target_bottleneck_good = 7;
        st.ai_memory[0].rival_focus = 1;
        st.ai_memory[0].deficit_streak = 3;
        let bytes2 = save_full_bytes(&st);
        let mut loaded2 = SimState::new(6, 2, 1);
        load_full_bytes(&mut loaded2, &bytes2).expect("load V9I1");
        assert_eq!(loaded2.ai_memory[0].primary_archetype, crate::ai::AI_ARCH_INDUSTRIAL);
        assert_eq!(loaded2.ai_memory[0].strategic_goal, crate::ai::AI_GOAL_INDUSTRIALIZE);
        assert_eq!(loaded2.ai_memory[0].target_bottleneck_good, 7);
        assert_eq!(loaded2.ai_memory[0].rival_focus, 1);
        assert_eq!(loaded2.ai_memory[0].deficit_streak, 3);
    }

    #[test]
    fn building_ownership_and_foreign_investment_test() {
        let mut st = SimState::new(4, 2, 1836);
        st.state_owner = vec![0, 0, 1, 1];
        st.country_capital_state = vec![0, 2];
        st.country_treasury = vec![80_000.0, 80_000.0];
        st.country_laws[SimState::law_idx(0, 2)] = 0; // Traditionalism
        st.country_laws[SimState::law_idx(1, 2)] = 2; // Interventionism

        for s in 0..4 {
            st.pop_count[SimState::pop_idx(s, 0)] = 2_000.0;
            st.pop_count[SimState::pop_idx(s, 1)] = 1_500.0;
            st.pop_count[SimState::pop_idx(s, 2)] = 2_500.0;
            st.pop_count[SimState::pop_idx(s, 7)] = 10_000.0;
            st.pop_count[SimState::pop_idx(s, 10)] = 60_000.0;
            st.pop_count[SimState::pop_idx(s, 11)] = 30_000.0;
            st.state_res_caps[s * 6] = 6.0;
            st.bld_level[SimState::bld_idx(s, 0)] = 2.0; // Grain Farm
            st.bld_level[SimState::bld_idx(s, BLD_BANK_EXCHANGE)] = 2.0; // Bank
            st.bld_level[SimState::bld_idx(s, BLD_ADMIN_CENTER)] = 1.0; // Admin
        }
        economy::seed_initial_building_ownership(&mut st);
        economy::recompute_aggregates(&mut st);

        // 1. Verify universal sector seeding (zero country IDs)
        let farm_bi = SimState::bld_idx(0, 0);
        let bank_bi = SimState::bld_idx(0, BLD_BANK_EXCHANGE);
        let admin_bi = SimState::bld_idx(0, BLD_ADMIN_CENTER);
        assert!(st.bld_own_aristocracy[farm_bi] > 0.70, "Traditionalism farm should be aristocratic");
        assert!(st.bld_own_merchants[bank_bi] > 0.50, "Bank should start merchant-owned");
        assert!((st.bld_own_state[admin_bi] - 1.0).abs() < 1e-4, "Admin should be 100% state-owned");

        // 2. Nationalize Bank in state 0 -> 100% state-owned & deducts compensation
        let treas_before_nat = st.country_treasury[0];
        apply_command(&mut st, OP_NATIONALIZE_BUILDING, 0 | ((BLD_BANK_EXCHANGE as i32) << 16), 0, 0.0);
        assert!((st.bld_own_state[bank_bi] - 1.0).abs() < 1e-4);
        assert!(st.country_treasury[0] < treas_before_nat);

        // 3. Privatize Bank in state 0 -> 0% state-owned, merchant/capitalist owned & treasury windfall
        let treas_before_priv = st.country_treasury[0];
        apply_command(&mut st, OP_PRIVATIZE_BUILDING, 0 | ((BLD_BANK_EXCHANGE as i32) << 16), 0, 0.0);
        assert!(st.bld_own_state[bank_bi] < 1e-4);
        assert!(st.bld_own_merchants[bank_bi] + st.bld_own_capitalists[bank_bi] > 0.99);
        assert!(st.country_treasury[0] > treas_before_priv);

        // 4. Country 0 Foreign-Invests +1 Grain Farm level in Country 1's state 2
        let target_bi = SimState::bld_idx(2, 0);
        let lvl_before = st.bld_level[target_bi];
        let treas_investor_before = st.country_treasury[0];
        apply_command(&mut st, OP_FOREIGN_INVEST_BUILDING, 2 | (0 << 16), 0, 1.0);
        assert!((st.bld_level[target_bi] - (lvl_before + 1.0)).abs() < 1e-4);
        assert_eq!(st.bld_foreign_country[target_bi], 0);
        assert!((st.bld_own_foreign[target_bi] - (1.0 / 3.0)).abs() < 0.02);
        assert!(st.country_treasury[0] < treas_investor_before);

        // 5. Real cross-border dividend repatriation: run a week with only target_bi active
        for s in 0..4 {
            for b in 0..BUILDING_COUNT {
                let bi = SimState::bld_idx(s, b);
                if bi != target_bi {
                    st.bld_level[bi] = 0.0;
                }
            }
        }
        st.bld_occupancy[target_bi] = 1.0;
        let inv_treas_pre = st.country_treasury[0];
        let inv_pool_pre = st.country_investment_pool[0];
        economy::tick_economy_week(&mut st);
        assert!(st.bld_profit[target_bi] > 0.0, "Grain Farm should generate positive weekly profit");
        assert!(
            st.country_treasury[0] > inv_treas_pre && st.country_investment_pool[0] > inv_pool_pre,
            "Foreign investor must receive cross-border dividends into treasury & investment pool"
        );

        // 6. Save/Load roundtrip preserves exact ownership & foreign_country
        let bytes = save_full_bytes(&st);
        let mut loaded = SimState::new(4, 2, 1);
        load_full_bytes(&mut loaded, &bytes).expect("v8 save/load roundtrip");
        assert_eq!(loaded.bld_foreign_country[target_bi], 0);
        assert!((loaded.bld_own_foreign[target_bi] - st.bld_own_foreign[target_bi]).abs() < 1e-5);
        assert!((loaded.bld_own_merchants[bank_bi] - st.bld_own_merchants[bank_bi]).abs() < 1e-5);
    }

    #[test]
    fn richness_breakdown_sums_to_one() {
        let mut st = SimState::new(2, 1, 7);
        st.bld_level[SimState::bld_idx(0, BLD_PORT_DOCK)] = 4.0;
        st.bld_level[SimState::bld_idx(0, BLD_BANK_EXCHANGE)] = 3.0;
        st.state_coastal[0] = 1;
        st.state_harbor[0] = 0.9;
        let factors = compute_state_richness(&st, 0);
        let share_sum: f32 = factors.iter().map(|f| f.2).sum();
        assert!((share_sum - 1.0).abs() < 1e-3, "share sum {}", share_sum);
    }

    #[test]
    fn monument_buffs_scale_outputs_and_follow_conquest() {
        let mut st_base = build_synthetic_world(8, 2, 1667);
        let mut st_mon = build_synthetic_world(8, 2, 1667);

        // Register a rich monument on state 0 (owned by country 0)
        assert!(st_mon.register_state_monument(0, 0.25, 0.30, 0.20, 0.25, 0.20, 0.20, 0.25, 0.05));
        for _ in 0..8 {
            step_week(&mut st_base);
            step_week(&mut st_mon);
        }
        assert!(st_mon.state_gdp[0] > st_base.state_gdp[0] * 1.10, "state GDP buff");
        assert!(st_mon.country_innovation[0] > st_base.country_innovation[0] * 1.20, "research buff");
        assert!(st_mon.country_prestige[0] > st_base.country_prestige[0], "prestige buff");
        assert!(st_mon.country_authority[0] > st_base.country_authority[0] * 1.15, "authority buff");
        assert!(st_mon.country_military_power[0] > st_base.country_military_power[0] * 1.15, "mil quality buff");

        // Save/Load preserves monument buffs cleanly
        let saved = save_full_bytes(&st_mon);
        let mut loaded = build_synthetic_world(8, 2, 1);
        load_full_bytes(&mut loaded, &saved).expect("monument save/load");
        assert!(loaded.has_any_monument);
        assert!((loaded.state_monuments[0].state_gdp_pct - 0.20).abs() < 1e-5);
        assert!((loaded.state_monuments[0].literacy_gain - 0.05).abs() < 1e-5);

        // Conquest of state 0 by country 1 dynamically transfers monument buffs on next week!
        loaded.state_owner[0] = 1;
        step_week(&mut loaded);
        assert_eq!(loaded.country_monument_research_pct[0], 0.0);
        assert!((loaded.country_monument_research_pct[1] - 0.30).abs() < 1e-5);
    }

    #[test]
    fn legitimacy_climbs_above_70_with_clout_and_low_taxes() {
        let mut st = build_synthetic_world(8, 2, 1836);
        for _ in 0..4 {
            step_week(&mut st);
        }
        // Start with high taxes and tiny coalition -> low legitimacy
        apply_command(&mut st, OP_SET_TAX_RATE, 0, 0, 0.50);
        for ig in 0..IG_COUNT {
            apply_command(&mut st, OP_SET_IG_GOV, 0, ig as i32, if ig == 0 { 1.0 } else { 0.0 });
        }
        let (low_leg, low_bd) = politics::compute_legitimacy_breakdown(&st, 0);
        assert!(low_leg < 0.70, "expected strained high-tax single-IG gov < 70%, got {low_leg}");
        assert_eq!(low_bd.len(), 5);

        // Seat top clout IGs and lower taxes -> legitimacy climbs >= 70%
        let mut ig_order: Vec<(usize, f32)> = (0..IG_COUNT)
            .map(|ig| (ig, st.ig_clout[SimState::ig_idx(0, ig)]))
            .collect();
        ig_order.sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap_or(std::cmp::Ordering::Equal));
        for (rank, &(ig, _)) in ig_order.iter().enumerate() {
            apply_command(&mut st, OP_SET_IG_GOV, 0, ig as i32, if rank < 3 { 1.0 } else { 0.0 });
        }
        apply_command(&mut st, OP_SET_TAX_RATE, 0, 0, 0.16);
        let (high_leg, high_bd) = politics::compute_legitimacy_breakdown(&st, 0);
        assert!(
            high_leg >= 0.70,
            "expected coherent coalition + low tax legitimacy >= 70%, got {:.1}% (factors: {:?})",
            high_leg * 100.0,
            high_bd.iter().map(|f| (f.label, f.delta)).collect::<Vec<_>>()
        );
        assert!(high_leg > low_leg + 0.12);
        // Verify weekly tick preserves high legitimacy (no downward Varn override!)
        for _ in 0..8 {
            step_week(&mut st);
        }
        assert!(
            st.country_legitimacy[0] >= 0.68,
            "legitimacy stayed healthy after 8 weeks: {:.3}",
            st.country_legitimacy[0]
        );
    }

    #[test]
    fn technocrat_leader_flips_intelligentsia_against_democracy() {
        let mut st = build_synthetic_world(8, 2, 1836);
        // Ensure Intelligentsia (ig 3) leader has Reformer vs Technocrat personal ideology
        let ig3_idx = SimState::ig_idx(0, 3);
        let lid = st.ig_leader_id[ig3_idx] as u32;
        assert!(lid > 0, "Intelligentsia must have a live leader");

        // Under Reformer (1), Intelligentsia strongly supports Universal Suffrage (cat 1, law 4)
        let base_idg = st.ig_ideology[ig3_idx] as usize;
        if let Some(l) = st.leaders.iter_mut().find(|l| l.id == lid) {
            l.personal_ideology = 1; // Reformer
        }
        let pidg_ref = politics::ig_leader_personal_ideology(&st, 0, 3);
        let stance_reformer = politics::effective_ig_law_stance(base_idg, pidg_ref, 1, 4);
        assert!(
            stance_reformer > 0.4,
            "Reformer Intelligentsia should back Universal Suffrage, got {stance_reformer}"
        );

        // Under Technocrat (0), Intelligentsia flips AGAINST Universal Suffrage (cat 1, law 4)
        // and Wealth Voting (cat 1, law 3), while strongly backing Public Schools (cat 12, law 3)!
        if let Some(l) = st.leaders.iter_mut().find(|l| l.id == lid) {
            l.personal_ideology = 0; // Technocrat
        }
        let pidg_tech = politics::ig_leader_personal_ideology(&st, 0, 3);
        let stance_tech_uni = politics::effective_ig_law_stance(base_idg, pidg_tech, 1, 4);
        let stance_tech_wealth = politics::effective_ig_law_stance(base_idg, pidg_tech, 1, 3);
        let stance_tech_schools = politics::effective_ig_law_stance(base_idg, pidg_tech, 12, 3);
        assert!(
            stance_tech_uni < 0.0,
            "Technocrat must flip Intelligentsia AGAINST Universal Suffrage, got {stance_tech_uni}"
        );
        assert!(
            stance_tech_wealth < 0.0,
            "Technocrat must flip Intelligentsia AGAINST Wealth Voting, got {stance_tech_wealth}"
        );
        assert!(
            stance_tech_schools > 0.6,
            "Technocrat Intelligentsia should strongly support Public Schools, got {stance_tech_schools}"
        );
    }

    #[test]
    fn recommended_governments_distinct_unique_and_apply_exact_legitimacy() {
        let mut st = build_synthetic_world(8, 2, 1836);
        for _ in 0..4 {
            step_week(&mut st);
        }
        let recs = politics::recommend_governments(&st, 0);
        assert!(
            !recs.is_empty() && recs.len() <= 3,
            "expected 1..=3 recommendations, got {}",
            recs.len()
        );
        // Zero duplicate coalition masks across options & zero duplicate IGs inside any option
        for i in 0..recs.len() {
            let r = &recs[i];
            let n = r.ig_count as usize;
            assert!(n >= 1 && n <= 4);
            let mut seen_ig = 0u8;
            for k in 0..n {
                let bit = 1u8 << r.ig_ids[k];
                assert_eq!(seen_ig & bit, 0, "duplicate IG {} in recommendation {}", r.ig_ids[k], i);
                seen_ig |= bit;
            }
            assert_eq!(seen_ig, r.coalition_mask);
            for j in (i + 1)..recs.len() {
                assert_ne!(
                    recs[i].coalition_mask, recs[j].coalition_mask,
                    "duplicate coalitionMask between option {i} and {j}"
                );
            }
        }
        // Applying option #1 via atomic command immediately matches predicted legitimacy!
        let best = recs[0];
        apply_command(&mut st, OP_SET_GOVERNMENT_COALITION, 0, best.coalition_mask as i32, 0.0);
        assert!(
            (st.country_legitimacy[0] - best.legitimacy).abs() < 1e-4,
            "expected live legitimacy {:.4} == predicted {:.4}",
            st.country_legitimacy[0],
            best.legitimacy
        );
        assert_eq!(politics::current_coalition_mask(&st, 0), best.coalition_mask);
    }

    #[test]
    fn automated_envoys_dispatch_shift_relations_and_roundtrip_save() {
        let mut st = build_synthetic_world(12, 4, 1667);
        for _ in 0..2 {
            step_week(&mut st);
        }
        // Isolate player envoy mechanics by pausing foreign AI counter-envoys for this unit test.
        for ci in 1..4 {
            st.envoy_tasks[ci] = [0; 4];
            st.envoy_targets[ci] = [-1; 4];
        }
        // Assign Slot 0 = Improve with Neighbors (1), Slot 1 = Undermine Rivals (5)
        apply_command(&mut st, OP_SET_ENVOY_TASK, 0, 0, 1.0);
        apply_command(&mut st, OP_SET_ENVOY_TASK, 0, 1, 5.0);
        let t0 = st.envoy_targets[0][0];
        let t1 = st.envoy_targets[0][1];
        assert!(t0 >= 0 && t0 < 4, "Envoy 0 should pick a neighbor target, got {t0}");
        assert!(t1 >= 0 && t1 < 4 && t1 != t0, "Envoy 1 should pick a distinct target, got {t1}");
        assert!(st.envoy_monthly_delta[0][0] >= 1.5);
        assert!(st.envoy_monthly_delta[0][1] <= -1.5);

        let rel0_before = warfare::get_relation(&st, 0, t0 as usize);
        let rel1_before = warfare::get_relation(&st, 0, t1 as usize);

        for _ in 0..26 {
            warfare::tick_envoys_week(&mut st);
        }

        let rel0_after = warfare::get_relation(&st, 0, t0 as usize);
        let rel1_after = warfare::get_relation(&st, 0, t1 as usize);
        assert!(
            rel0_after > rel0_before + 6.0,
            "Envoy 0 should raise relations over 26w: {rel0_before} -> {rel0_after}"
        );
        assert!(
            rel1_after < rel1_before - 6.0,
            "Envoy 1 should lower relations over 26w: {rel1_before} -> {rel1_after}"
        );

        // Save/Load preserves envoys AND leader personal_ideology bit-exact
        st.leaders[0].personal_ideology = 9; // Socialist
        let saved = save_full_bytes(&st);
        let mut loaded = build_synthetic_world(12, 4, 999);
        load_full_bytes(&mut loaded, &saved).expect("V9C1 save/load roundtrip");
        assert_eq!(loaded.envoy_tasks[0], st.envoy_tasks[0]);
        assert_eq!(loaded.envoy_targets[0], st.envoy_targets[0]);
        assert!((loaded.envoy_monthly_delta[0][0] - st.envoy_monthly_delta[0][0]).abs() < 1e-5);
        assert_eq!(loaded.leaders[0].personal_ideology, 9);
    }

    #[test]
    fn western_culture_pack_never_produces_ottoman_or_boyar_party_names() {
        let mut st = build_synthetic_world(6, 3, 1667);
        st.varn.set_culture(0, crate::varn::CulturePack::WesternCentral);
        st.varn.set_regime(0, crate::varn::RegimeMode::Court);
        st.varn.hydrate_to_full(0);
        st.varn.set_culture(1, crate::varn::CulturePack::EasternOrthodox);
        st.varn.set_regime(1, crate::varn::RegimeMode::Court);
        st.varn.hydrate_to_full(1);
        st.varn.set_culture(2, crate::varn::CulturePack::OttomanIslamic);
        st.varn.set_regime(2, crate::varn::RegimeMode::Court);
        st.varn.hydrate_to_full(2);

        let vc0 = &st.varn.countries[0];
        assert!(vc0.parties.iter().any(|p| p.alive));
        for p in vc0.parties.iter().filter(|p| p.alive) {
            let n = p.name.render(crate::varn::Register::SelfName, vc0.ws());
            assert!(
                !n.contains("Divan") && !n.contains("Ayan") && !n.contains("Boyar") && !n.contains("Duma"),
                "WesternCentral country produced anachronistic party name: {n}"
            );
        }
    }

    #[test]
    fn good_subsidies_boost_supply_lower_friction_cost_treasury_and_roundtrip() {
        let mut st_base = build_synthetic_world(8, 2, 1667);
        let mut st_sub = build_synthetic_world(8, 2, 1667);

        // Warm both identically for 2 weeks so baseline prices/treasury/credit are live
        for _ in 0..2 {
            step_week(&mut st_base);
            step_week(&mut st_sub);
        }

        // Apply individual -25% subsidy on Grain (good 0) for country 0 in st_sub
        apply_command(&mut st_sub, OP_SET_TARIFF, 0, 0, -0.25);
        assert!((st_sub.mkt_tariff[SimState::mkt_idx(0, 0)] - (-0.25)).abs() < 1e-5);

        // Trade route margin improves (negative unit_tariff lowers border friction)
        let (margin_base, _, ut_base) = trade::trade_route_margin(&st_base, 1, 0, 0);
        let (margin_sub, _, ut_sub) = trade::trade_route_margin(&st_sub, 1, 0, 0);
        assert!(
            ut_sub < ut_base && margin_sub > margin_base,
            "Subsidy must lower unit_tariff ({ut_base} -> {ut_sub}) and raise margin ({margin_base} -> {margin_sub})"
        );

        // Run 4 weeks and verify: (a) higher domestic Grain supply / lower price, (b) real weekly subsidy cost
        for _ in 0..4 {
            step_week(&mut st_base);
            step_week(&mut st_sub);
        }
        let g0 = SimState::mkt_idx(0, 0);
        assert!(
            st_sub.mkt_supply[g0] > st_base.mkt_supply[g0],
            "Subsidized Grain supply should exceed baseline: {} vs {}",
            st_sub.mkt_supply[g0],
            st_base.mkt_supply[g0]
        );
        assert!(
            st_sub.mkt_price[g0] <= st_base.mkt_price[g0],
            "Subsidized Grain price should not exceed baseline: {} vs {}",
            st_sub.mkt_price[g0],
            st_base.mkt_price[g0]
        );
        let sub_cost = budget::good_subsidy_expense(&st_sub, 0);
        assert!(sub_cost > 0.05, "Expected real weekly subsidy expense > 0.05, got {sub_cost}");
        assert!(
            st_sub.country_expense[0] > st_base.country_expense[0],
            "Subsidy must raise country weekly expense: {} vs {}",
            st_sub.country_expense[0],
            st_base.country_expense[0]
        );

        // Bulk subsidy on Staples category (cat 0) sets all category-0 goods to -0.25
        apply_command(&mut st_sub, OP_SET_BULK_TARIFF, 0, 0, -0.25);
        for g in 0..GOOD_COUNT {
            if GOODS[g].category == 0 {
                assert!((st_sub.mkt_tariff[SimState::mkt_idx(0, g)] - (-0.25)).abs() < 1e-5);
            }
        }

        // Save/Load preserves negative subsidy rates bit-exact
        let saved = save_full_bytes(&st_sub);
        let mut loaded = build_synthetic_world(8, 2, 1);
        load_full_bytes(&mut loaded, &saved).expect("good subsidy save/load");
        assert!((loaded.mkt_tariff[SimState::mkt_idx(0, 0)] - (-0.25)).abs() < 1e-6);
    }

    #[test]
    fn bolster_suppress_ig_party_and_activists_with_save_roundtrip() {
        let mut st_base = build_synthetic_world(8, 2, 1667);
        let mut st_act = build_synthetic_world(8, 2, 1667);
        st_base.varn.hydrate_to_full(0);
        st_act.varn.hydrate_to_full(0);

        for _ in 0..2 {
            step_week(&mut st_base);
            step_week(&mut st_act);
        }

        // 1. Bolster IG 3 (Intelligentsia) and Suppress IG 0 (Landowners)
        apply_command(&mut st_act, OP_SET_IG_STANCE, 0, 3, 1.0);
        apply_command(&mut st_act, OP_SET_IG_STANCE, 0, 0, -1.0);
        // 2. Bolster Activist 0 (Constitutional Reform League) & Suppress Activist 4 (Altar & Throne)
        apply_command(&mut st_act, OP_SET_ACTIVIST_STANCE, 0, 0, 1.0);
        apply_command(&mut st_act, OP_SET_ACTIVIST_STANCE, 0, 4, -1.0);

        for _ in 0..10 {
            step_week(&mut st_base);
            step_week(&mut st_act);
        }

        assert!(
            st_act.ig_clout[SimState::ig_idx(0, 3)] > st_base.ig_clout[SimState::ig_idx(0, 3)],
            "Bolstering IG 3 should raise clout: {} vs {}",
            st_act.ig_clout[SimState::ig_idx(0, 3)],
            st_base.ig_clout[SimState::ig_idx(0, 3)]
        );
        assert!(
            st_act.ig_approval[SimState::ig_idx(0, 3)] > st_base.ig_approval[SimState::ig_idx(0, 3)],
            "Bolstering IG 3 should raise approval"
        );
        assert!(
            st_act.ig_clout[SimState::ig_idx(0, 0)] < st_base.ig_clout[SimState::ig_idx(0, 0)],
            "Suppressing IG 0 should lower clout"
        );
        assert!(
            st_act.ig_approval[SimState::ig_idx(0, 0)] < st_base.ig_approval[SimState::ig_idx(0, 0)],
            "Suppressing IG 0 should lower approval"
        );
        assert!(
            st_act.activist_support[SimState::activist_idx(0, 0)]
                > st_base.activist_support[SimState::activist_idx(0, 0)],
            "Bolstering Activist 0 should grow support"
        );
        assert!(
            st_act.activist_support[SimState::activist_idx(0, 4)]
                < st_base.activist_support[SimState::activist_idx(0, 4)],
            "Suppressing Activist 4 should drain support"
        );
        assert!(
            st_act.activist_radicalism[SimState::activist_idx(0, 4)]
                > st_base.activist_radicalism[SimState::activist_idx(0, 4)],
            "Suppressing Activist 4 should raise radicalism tension"
        );
        assert!(
            politics::political_stance_expense(&st_act, 0) > 5.0
                && st_act.country_expense[0] > st_base.country_expense[0],
            "Active Bolster/Suppress stances must incur real weekly treasury cost"
        );

        // 3. Enactment odds boost for movement 0's demanded law
        let tgt0 = politics::activist_target_option(&st_act, 0, 0);
        let (_, _, odds_act) = politics::enactment_odds(&st_act, 0, 0, tgt0);
        let (_, _, odds_base) = politics::enactment_odds(&st_base, 0, 0, tgt0);
        assert!(
            odds_act > odds_base,
            "Bolstered movement should improve enactment odds for its target law: {odds_act} vs {odds_base}"
        );

        // 4. Party-level Bolster/Suppress updates all member IGs cleanly & partitions all 8 IGs
        //    (requires an electoral voting law such as Landed Franchise = 1!)
        st_act.country_laws[SimState::law_idx(0, 1)] = 1;
        let memberships = politics::compute_party_ig_memberships(&st_act, 0);
        assert!(!memberships.is_empty());
        let mut union_mask = 0u8;
        for &(_, _, mask) in &memberships {
            assert_eq!(union_mask & mask, 0, "IG assigned to multiple parties");
            union_mask |= mask;
        }
        assert_eq!(union_mask, 0xFF, "All 8 IGs must map cleanly into active parties");
        let (first_pid, _, first_mask) = memberships[0];
        apply_command(&mut st_act, OP_SET_PARTY_STANCE, 0, first_pid as i32, -1.0);
        for ig in 0..IG_COUNT {
            if (first_mask & (1u8 << ig)) != 0 {
                assert_eq!(st_act.ig_stance[SimState::ig_idx(0, ig)], -1);
            }
        }

        // 5. V9A1 Save/Load round-trip preserves IG & Activist stances, support, radicalism bit-exact
        let saved = save_full_bytes(&st_act);
        let mut loaded = build_synthetic_world(8, 2, 1);
        load_full_bytes(&mut loaded, &saved).expect("V9A1 save/load");
        assert_eq!(loaded.ig_stance, st_act.ig_stance);
        assert_eq!(loaded.activist_stance, st_act.activist_stance);
        assert!((loaded.activist_support[0] - st_act.activist_support[0]).abs() < 1e-6);
        assert!((loaded.activist_radicalism[4] - st_act.activist_radicalism[4]).abs() < 1e-6);
    }

    #[test]
    fn electoral_party_gating_and_esoteric_laws_mechanics() {
        // 1. Electoral Party Gating: false for 0 (No Voting) and 5 (Venetian Sortition), true for 1,2,3,4,6
        assert!(!politics::allows_parties(0));
        assert!(politics::allows_parties(1));
        assert!(politics::allows_parties(2));
        assert!(politics::allows_parties(3));
        assert!(politics::allows_parties(4));
        assert!(!politics::allows_parties(5));
        assert!(politics::allows_parties(6));

        let mut st = build_synthetic_world(8, 2, 1667);
        st.varn.hydrate_to_full(0);

        // Under No Voting (0) & Venetian Sortition (5), party memberships are empty
        st.country_laws[SimState::law_idx(0, 1)] = 0;
        assert!(politics::compute_party_ig_memberships(&st, 0).is_empty());
        st.country_laws[SimState::law_idx(0, 1)] = 5;
        assert!(politics::compute_party_ig_memberships(&st, 0).is_empty());
        // Under Landed (1) & Corporatist Guild Chambers (6), parties unlock cleanly
        st.country_laws[SimState::law_idx(0, 1)] = 1;
        assert!(!politics::compute_party_ig_memberships(&st, 0).is_empty());
        st.country_laws[SimState::law_idx(0, 1)] = 6;
        assert!(!politics::compute_party_ig_memberships(&st, 0).is_empty());

        // 2. Esoteric Law Mechanics:
        //    - Technocratic Directorate (cat 0 = 7) boosts innovation vs Absolutism (0)
        //    - Noble Sejm & Liberum Veto (cat 0 = 5) lowers enactment odds & empowers Landowners
        //    - Land-Backed Assignats (cat 15 = 5) expands credit limit vs Hard Money (0)
        //    - Public Giro Bank (cat 15 = 4) lowers interest APR vs Hard Money (0)
        let mut st_tech = build_synthetic_world(8, 2, 1667);
        let mut st_base = build_synthetic_world(8, 2, 1667);
        st_tech.country_laws[SimState::law_idx(0, 0)] = 7; // Technocratic Directorate
        st_tech.country_laws[SimState::law_idx(0, 15)] = 5; // Land-Backed Assignats
        st_base.country_laws[SimState::law_idx(0, 0)] = 0; // Absolutist Monarchy
        st_base.country_laws[SimState::law_idx(0, 15)] = 0; // Bullion Hard Money
        for _ in 0..4 {
            step_week(&mut st_tech);
            step_week(&mut st_base);
        }
        assert!(
            st_tech.country_innovation[0] > st_base.country_innovation[0] * 1.15,
            "Technocratic Directorate must boost innovation: {} vs {}",
            st_tech.country_innovation[0],
            st_base.country_innovation[0]
        );
        assert!(
            st_tech.country_credit_limit[0] > st_base.country_credit_limit[0] * 1.25,
            "Land-Backed Assignats must expand credit limit: {} vs {}",
            st_tech.country_credit_limit[0],
            st_base.country_credit_limit[0]
        );

        let mut st_giro = build_synthetic_world(8, 2, 1667);
        st_giro.country_laws[SimState::law_idx(0, 15)] = 4; // Public Giro Bank
        for _ in 0..4 {
            step_week(&mut st_giro);
        }
        assert!(
            st_giro.country_interest_rate[0] < st_base.country_interest_rate[0],
            "Public Giro Bank must reduce interest APR: {} vs {}",
            st_giro.country_interest_rate[0],
            st_base.country_interest_rate[0]
        );

        let (_, _, odds_normal) = politics::enactment_odds(&st_base, 0, 3, 2);
        st_base.country_laws[SimState::law_idx(0, 0)] = 5; // Noble Sejm & Liberum Veto
        let (_, _, odds_sejm) = politics::enactment_odds(&st_base, 0, 3, 2);
        assert!(
            odds_sejm < odds_normal - 0.08,
            "Noble Sejm Liberum Veto must add legislative friction: {odds_sejm} vs {odds_normal}"
        );
    }

    fn build_synthetic_world(n_states: usize, n_countries: usize, seed: u64) -> SimState {
        let mut st = SimState::new(n_states, n_countries, seed);
        for s in 0..n_states {
            let owner = s % n_countries;
            st.state_owner[s] = owner as i32;
            st.state_initial_owner[s] = owner as i32;
            st.state_terrain[s] = (s % 6) as u8;
            st.state_coastal[s] = if s % 3 == 0 { 1 } else { 0 };
            st.state_harbor[s] = if s % 3 == 0 { 0.7 } else { 0.0 };
            st.state_river[s] = if s % 4 == 0 { 1 } else { 0 };
            st.state_res_caps[s * 6] = 6.0;
            st.state_res_caps[s * 6 + 1] = 5.0;
            st.state_res_caps[s * 6 + 2] = 3.0;
            st.state_res_caps[s * 6 + 3] = 3.0;
            st.state_res_caps[s * 6 + 4] = 4.0;
            st.state_res_caps[s * 6 + 5] = 1.0;
            st.bld_level[SimState::bld_idx(s, 0)] = 2.5;
            st.bld_level[SimState::bld_idx(s, 1)] = 2.0;
            st.bld_level[SimState::bld_idx(s, 4)] = 1.5;
            st.bld_level[SimState::bld_idx(s, 6)] = 1.0;
            st.bld_level[SimState::bld_idx(s, 7)] = 1.0;
            st.bld_level[SimState::bld_idx(s, BLD_ROAD_DEPOT)] = 1.0;
            if s < n_countries {
                st.country_capital_state[s] = s as u16;
                st.bld_level[SimState::bld_idx(s, BLD_URBAN_MARKET)] = 2.0;
                st.bld_level[SimState::bld_idx(s, BLD_ADMIN_CENTER)] = 2.0;
                st.bld_level[SimState::bld_idx(s, BLD_UNIVERSITY)] = 1.0;
                st.bld_level[SimState::bld_idx(s, BLD_BANK_EXCHANGE)] = 1.0;
                st.bld_level[SimState::bld_idx(s, BLD_TRADE_COMPANY)] = 1.0;
                if st.state_coastal[s] != 0 {
                    st.bld_level[SimState::bld_idx(s, BLD_PORT_DOCK)] = 2.0;
                }
            }
            for p in 0..PROFESSION_COUNT {
                let pi = SimState::pop_idx(s, p);
                st.pop_count[pi] = 200_000.0 / PROFESSION_COUNT as f32;
                st.pop_wage[pi] = PROFESSIONS[p].base_wage;
                st.pop_sol[pi] = 9.0;
                st.pop_literacy[pi] = 0.30;
                st.pop_unrest[pi] = 0.06;
                st.pop_wealth[pi] = 20.0;
            }
        }
        // Ring + chord graph (~2.3 edges per state like Europe)
        for s in 0..n_states {
            let n1 = (s + 1) % n_states;
            st.edges.push(GraphEdge {
                from: s as u16,
                to: n1 as u16,
                distance_km: 150.0,
                terrain_mult: 1.0,
                kind: EdgeKind::Land,
            });
            let n2 = (s + 7) % n_states;
            st.edges.push(GraphEdge {
                from: s as u16,
                to: n2 as u16,
                distance_km: 220.0,
                terrain_mult: 1.1,
                kind: if s % 3 == 0 { EdgeKind::Sea } else { EdgeKind::River },
            });
        }
        st.rebuild_adjacency();
        economy::seed_regional_good_endowments(&mut st);
        economy::seed_initial_building_ownership(&mut st);
        leaders::ensure_country_leadership(&mut st);
        leaders::seed_talent_pool(&mut st, 22);
        for c in 0..n_countries.min(40) {
            let rid = st.alloc_id();
            st.trade_routes.push(TradeRoute {
                id: rid,
                from_country: c as u16,
                to_country: ((c + 1) % n_countries) as u16,
                good_id: (c % 12) as u8,
                volume: 8.0,
                profit: 0.0,
                tariff_paid: 0.0,
                active: true,
                embargoed: false,
            });
        }
        warfare::init_baseline_relations(&mut st);
        st.logistics_dirty = true;
        st
    }

    #[test]
    #[ignore] // Heavy subsystem profiler: run via `cargo test --release --lib perf_profile_subsystems_europe_and_world -- --ignored --nocapture`
    fn perf_profile_subsystems_europe_and_world() {
        use std::time::Instant;
        fn profile_world(label: &str, mut st: SimState, weeks: usize) {
            let mut t_log = 0u128;
            let mut t_econ = 0u128;
            let mut t_trade = 0u128;
            let mut t_const = 0u128;
            let mut t_bud = 0u128;
            let mut t_pol = 0u128;
            let mut t_varn = 0u128;
            let mut t_war = 0u128;
            let mut t_ai = 0u128;
            let mut t_month = 0u128;
            let mut t_year = 0u128;
            let mut t_agg = 0u128;

            // Warmup 4 weeks
            for _ in 0..4 {
                step_week(&mut st);
            }
            let total_t0 = Instant::now();
            for _ in 0..weeks {
                let t0 = Instant::now();
                logistics::recompute_logistics_if_dirty(&mut st);
                t_log += t0.elapsed().as_nanos();

                let t0 = Instant::now();
                economy::tick_economy_week(&mut st);
                t_econ += t0.elapsed().as_nanos();

                let t0 = Instant::now();
                trade::tick_trade_week(&mut st);
                t_trade += t0.elapsed().as_nanos();

                let t0 = Instant::now();
                economy::tick_construction_week(&mut st);
                t_const += t0.elapsed().as_nanos();

                let t0 = Instant::now();
                budget::tick_budget_week(&mut st);
                t_bud += t0.elapsed().as_nanos();

                let t0 = Instant::now();
                politics::tick_politics_week(&mut st);
                t_pol += t0.elapsed().as_nanos();

                let t0 = Instant::now();
                politics::tick_varn_week(&mut st);
                t_varn += t0.elapsed().as_nanos();

                let t0 = Instant::now();
                warfare::tick_warfare_week(&mut st);
                t_war += t0.elapsed().as_nanos();

                let t0 = Instant::now();
                let sl = (st.total_weeks % 4) as usize;
                ai::tick_ai_slice(&mut st, sl, 4);
                t_ai += t0.elapsed().as_nanos();

                st.total_weeks = st.total_weeks.wrapping_add(1);

                let t0 = Instant::now();
                if st.total_weeks % 4 == 0 {
                    economy::tick_pops_month(&mut st);
                    budget::tick_research_month(&mut st);
                    politics::tick_enactments_month(&mut st);
                    politics::tick_journal_month(&mut st);
                }
                t_month += t0.elapsed().as_nanos();

                let t0 = Instant::now();
                if st.total_weeks % 13 == 0 {
                    budget::record_history_snapshot(&mut st);
                }
                if st.total_weeks % 52 == 0 {
                    leaders::tick_leaders_year(&mut st);
                    st.trade_routes.retain(|r| r.active);
                    st.agreements.retain(|a| a.active);
                }
                t_year += t0.elapsed().as_nanos();

                let t0 = Instant::now();
                economy::recompute_aggregates(&mut st);
                trade::rebuild_trade_arcs(&mut st);
                t_agg += t0.elapsed().as_nanos();
            }
            let tot_ms = total_t0.elapsed().as_secs_f64() * 1000.0;
            let w = weeks as f64;
            let us = |ns: u128| (ns as f64 / 1000.0) / w;
            println!(
                "[{label} ({weeks}w, {}s, {}c)] total={:.4} ms/wk | log={:.1}us econ={:.1}us trade={:.1}us const={:.1}us bud={:.1}us pol={:.1}us varn={:.1}us war={:.1}us ai={:.1}us month={:.1}us year={:.1}us agg={:.1}us",
                st.n_states, st.n_countries,
                tot_ms / w,
                us(t_log), us(t_econ), us(t_trade), us(t_const), us(t_bud),
                us(t_pol), us(t_varn), us(t_war), us(t_ai), us(t_month), us(t_year), us(t_agg)
            );
        }

        let eur = build_synthetic_world(291, 28, 1667);
        profile_world("Europe-scale", eur, 520);

        let eurasia = build_synthetic_world(571, 93, 1667);
        profile_world("Eurasia-93c", eurasia, 260);

        let world = build_synthetic_world(1540, 220, 1667);
        profile_world("World-220c", world, 104);
    }

    #[test]
    fn phase2_opcodes_wired_laws_cultures_and_v9d1_roundtrip() {
        let mut st = SimState::new(6, 2, 1667);
        st.state_owner = vec![0, 0, 0, 1, 1, 1];
        st.country_capital_state = vec![0, 3];
        st.state_coastal = vec![1, 0, 1, 1, 0, 0];
        st.state_harbor = vec![0.8, 0.0, 0.7, 0.6, 0.0, 0.0];
        for s in 0..6 {
            st.state_pop_total[s] = 180_000.0;
            st.bld_level[SimState::bld_idx(s, 0)] = 2.0;
            st.bld_level[SimState::bld_idx(s, crate::catalog::BLD_BARRACKS)] = 2.0;
            st.bld_occupancy[SimState::bld_idx(s, crate::catalog::BLD_BARRACKS)] = 1.0;
            st.pop_count[SimState::pop_idx(s, 6)] = 4_000.0;
            st.pop_count[SimState::pop_idx(s, 10)] = 90_000.0;
        }
        st.edges.push(GraphEdge { from: 0, to: 1, distance_km: 120.0, terrain_mult: 1.0, kind: EdgeKind::Land });
        st.edges.push(GraphEdge { from: 1, to: 2, distance_km: 120.0, terrain_mult: 1.0, kind: EdgeKind::Land });
        st.edges.push(GraphEdge { from: 2, to: 3, distance_km: 120.0, terrain_mult: 1.0, kind: EdgeKind::Land });
        st.edges.push(GraphEdge { from: 3, to: 4, distance_km: 120.0, terrain_mult: 1.0, kind: EdgeKind::Land });
        st.edges.push(GraphEdge { from: 4, to: 5, distance_km: 120.0, terrain_mult: 1.0, kind: EdgeKind::Land });
        st.rebuild_adjacency();
        st.country_name_culture = vec![0, 7]; // French vs Russian
        leaders::ensure_country_leadership(&mut st);

        // 1. State Decree + Free Port real effects
        logistics::invalidate_cache();
        logistics::recompute_logistics_if_dirty(&mut st);
        let base_access_2 = st.state_market_access[2];
        let base_ctrl_1 = st.state_control[1];
        let base_inst_exp = budget::fiscal_detail(&st, 0).inst_expense;

        apply_command(&mut st, OP_SET_STATE_DECREE, 2, 0, 1.0); // Road Maintenance (+access, £10/wk)
        apply_command(&mut st, OP_SET_STATE_DECREE, 1, 0, 3.0); // Martial Law (+control, £12/wk)
        apply_command(&mut st, OP_SET_FREE_PORT, 2, 0, 1.0);    // Coastal Free Port allowed
        apply_command(&mut st, OP_SET_FREE_PORT, 1, 0, 1.0);    // Inland Free Port rejected
        assert_eq!(st.state_free_port[2], 1);
        assert_eq!(st.state_free_port[1], 0);
        logistics::recompute_logistics_if_dirty(&mut st);
        assert!(st.state_market_access[2] > base_access_2, "Road decree + Free Port must raise market access");
        assert!(st.state_control[1] > base_ctrl_1, "Martial Law must raise control");
        let after_decree_exp = budget::fiscal_detail(&st, 0).inst_expense;
        assert!(after_decree_exp >= base_inst_exp + 439.9, "Active decrees must charge real weekly upkeep");

        // 2. Institution levels alter real weekly upkeep & control
        apply_command(&mut st, OP_SET_INSTITUTION_LEVEL, 0, 0, 4.0); // Education 4
        apply_command(&mut st, OP_SET_INSTITUTION_LEVEL, 0, 2, 4.0); // Policing 4
        assert_eq!(st.country_institutions[0][0], 4);
        assert_eq!(st.country_institutions[0][2], 4);
        assert!(budget::fiscal_detail(&st, 0).inst_expense > after_decree_exp);

        // 3. 5 newly wired laws (9=Army, 10=Press, 12=Education, 13=Overseas, 14=Public Relief)
        let (mp0, q0, _) = warfare::military_factors(&st, 0);
        let mil_exp0 = budget::fiscal_detail(&st, 0).military_expense;
        st.country_laws[SimState::law_idx(0, 9)] = 1; // Professional Army
        let (_mp1, q1, _) = warfare::military_factors(&st, 0);
        let mil_exp1 = budget::fiscal_detail(&st, 0).military_expense;
        assert!(q1 > q0 * 1.25 && mil_exp1 > mil_exp0 * 1.3, "Professional Army must raise quality & upkeep");
        st.country_laws[SimState::law_idx(0, 9)] = 3; // Mass Conscription
        let (mp3, _, _) = warfare::military_factors(&st, 0);
        assert!(mp3 > mp0 * 1.35, "Mass Conscription must raise manpower");

        let inst_before_laws = budget::fiscal_detail(&st, 0).inst_expense;
        st.country_laws[SimState::law_idx(0, 12)] = 3; // Education
        st.country_laws[SimState::law_idx(0, 14)] = 3; // Public Relief
        assert!(budget::fiscal_detail(&st, 0).inst_expense > inst_before_laws, "laws[12] & laws[14] must drive institution upkeep");

        // 4. Unified army troops + Theater Meta
        let (troops, regs) = warfare::country_army_troops(&st, 0);
        assert!(troops >= 500 && regs >= 1);
        warfare::declare_war(&mut st, 0, 1, 0, -1).expect("war");
        let tid = st.theaters[0].id;
        apply_command(&mut st, OP_SET_THEATER_META, tid as i32, 1, 2.0);
        assert_eq!(st.theaters[0].priority, 1);
        assert_eq!(st.theaters[0].general_idx, 2);

        // 5. Regional cultural leader name pools & Varn Court noun diversity
        let fr_name = leaders::leader_name_for_culture(0x1234, 0);
        let ru_name = leaders::leader_name_for_culture(0x1234, 7);
        assert_ne!(fr_name, ru_name, "French and Russian pools must produce distinct names");
        let mut court_names = std::collections::HashSet::new();
        for cls in 1u8..=5u8 {
            let org = crate::varn::OrgName {
                banner: cls * 2,
                noun: 1,
                class_adj: cls,
                qual: 0,
                town: 0,
                tag: 0,
                regime: crate::varn::RegimeMode::Court,
                culture: crate::varn::CulturePack::WesternCentral,
            };
            let rendered = org.render_for_year(crate::varn::Register::SelfName, 42, 1667);
            assert!(!rendered.contains("Cabal"), "Court naming must not spam Cabal: {rendered}");
            court_names.insert(rendered);
        }
        assert_eq!(court_names.len(), 5);

        // 6. V9D1 Save/Load bit-exact roundtrip
        let bytes = save_full_bytes(&st);
        let mut loaded = SimState::new(6, 2, 999);
        load_full_bytes(&mut loaded, &bytes).expect("load V9D1");
        assert_eq!(loaded.state_decree[2], 1);
        assert_eq!(loaded.state_decree[1], 3);
        assert_eq!(loaded.state_free_port[2], 1);
        assert_eq!(loaded.country_institutions[0][0], 4);
        assert_eq!(loaded.country_institutions[0][2], 4);
        assert_eq!(loaded.country_name_culture, vec![0, 7]);
        assert_eq!(loaded.theaters[0].priority, 1);
        assert_eq!(loaded.theaters[0].general_idx, 2);
    }

    #[test]
    fn test_cancel_construction_opcode() {
        let mut st = SimState::new(4, 2, 123);
        st.state_owner[0] = 0;
        let arg1 = 0i32 | (0i32 << 16);
        apply_command(&mut st, OP_BUILD, arg1, 0, 1.0);
        apply_command(&mut st, OP_BUILD, arg1, 0, 1.0);
        st.construction_queue.push(ConstructionItem {
            country_id: 0,
            state_id: 0,
            building_id: 0,
            target_levels: 1,
            progress: 10.0,
            total_cost: 100.0,
            from_private: true,
        });
        assert_eq!(st.construction_queue.len(), 3);
        // Cancel private lane item only
        apply_command(&mut st, OP_CANCEL_CONSTRUCTION, arg1, 0, 1.0);
        assert_eq!(st.construction_queue.len(), 2);
        assert!(st.construction_queue.iter().all(|q| !q.from_private));
        // Cancel one state item via any-lane (-1.0)
        apply_command(&mut st, OP_CANCEL_CONSTRUCTION, arg1, 0, -1.0);
        assert_eq!(st.construction_queue.len(), 1);
        // Cancel remaining state item explicitly
        apply_command(&mut st, OP_CANCEL_CONSTRUCTION, arg1, 0, 0.0);
        assert!(st.construction_queue.is_empty());
    }

    #[test]
    fn v9r1_future_advance_reload_roundtrip_bit_exact() {
        let mut run_a = build_synthetic_world(24, 6, 1667);
        let mut run_b = build_synthetic_world(24, 6, 1667);
        for _ in 0..24 {
            step_week(&mut run_a);
            step_week(&mut run_b);
        }
        let saved = save_full_bytes(&run_a);
        for _ in 0..24 {
            step_week(&mut run_b);
        }
        load_full_bytes(&mut run_b, &saved).expect("load V9R1");
        assert_eq!(run_b.state_gdp, run_a.state_gdp);
        assert_eq!(run_b.country_gdp, run_a.country_gdp);
        assert_eq!(run_b.country_legitimacy, run_a.country_legitimacy);
        assert_eq!(run_b.rng.raw_state(), run_a.rng.raw_state());
        let resaved = save_full_bytes(&run_b);
        assert_eq!(saved.len(), resaved.len(), "saved len != resaved len");
        for w in 0..32 {
            step_week(&mut run_a);
            step_week(&mut run_b);
            assert_eq!(run_b.country_treasury, run_a.country_treasury, "treasury mismatch at +{}w", w + 1);
            assert_eq!(run_b.state_gdp, run_a.state_gdp, "state_gdp mismatch at +{}w", w + 1);
        }
    }
}
