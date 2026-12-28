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
    Agreement, AgreementKind, AiLogEntry, ChronicleEntry, ConstructionItem, DiplomaticPlay,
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
        let _pad = read_u8(bytes, &mut off)?;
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
        off += 2; // pad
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
            st.leaders.push(Leader {
                id: lid,
                name_seed,
                assigned_country: cid as i16,
                role,
                ig_id: ig_id.min((IG_COUNT - 1) as u8),
                ideology_id: ideology_id.min(11),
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
        let max_routes = n_countries.min(28);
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

    // Seed universal baseline bilateral relations & warm start all derived caches.
    warfare::init_baseline_relations(&mut st);
    st.varn.hydrate_to_full(st.player_country_id as usize);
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
    // Re-evaluate steady-state weekly income/expense once bureaucracy & trade are live, preserving exact Day-1 treasury.
    economy::recompute_aggregates(&mut st);
    budget::tick_budget_week(&mut st);
    for c in 0..n_countries {
        st.country_treasury[c] = init_treasury[c];
        st.country_debt[c] = 0.0;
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
            }
        }
        OP_SET_TARIFF => {
            let cid = arg1 as usize;
            let gid = arg2 as usize;
            if cid < state.n_countries && gid < GOOD_COUNT {
                state.mkt_tariff[SimState::mkt_idx(cid, gid)] = val.clamp(0.0, 0.75);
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
                    let comp_cost = BUILDINGS[bid].construction_cost * lvl * non_state * 0.55;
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
                    let proceeds = BUILDINGS[bid].construction_cost * lvl * sh_state * 0.45;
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
                        let invest_cost = def.construction_cost * add_levels * 1.10;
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
            trade::set_bulk_tariff(state, cid, cat, val.clamp(0.0, 0.75));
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
                        state.country_treasury[cid] = (state.country_treasury[cid] - cost).max(0.0);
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
                        state.country_treasury[cid] = (state.country_treasury[cid] - cost).max(0.0);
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
                        state.country_authority[cid] = (state.country_authority[cid] - cost * 0.4).max(10.0);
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
                        state.country_authority[cid] = (state.country_authority[cid] - cost * 0.35).max(10.0);
                    }
                }
            }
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
    logistics::recompute_logistics_if_dirty(state);
    economy::tick_economy_week(state);
    trade::tick_trade_week(state);
    economy::tick_construction_week(state);
    budget::tick_budget_week(state);
    politics::tick_politics_week(state);
    politics::tick_varn_week(state);
    warfare::tick_warfare_week(state);

    // Staggered AI: processes ~1/4 of nations per week instead of all on month end.
    ai::tick_ai_slice(state, (state.total_weeks % 4) as usize, 4);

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

    // Clamp all prices strictly inside [0.25 * base, 1.75 * base] & finite as safety invariant.
    for c in 0..state.n_countries {
        for g in 0..GOOD_COUNT {
            let idx = SimState::mkt_idx(c, g);
            let base = GOODS[g].base_price;
            let p = state.mkt_price[idx];
            state.mkt_price[idx] = if p.is_finite() {
                p.clamp(base * 0.25, base * 1.75)
            } else {
                base
            };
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
    for &v in &state.rival_mask { out.extend_from_slice(&v.to_le_bytes()); }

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
        out.extend_from_slice(&p.backers_init.to_le_bytes());
        out.extend_from_slice(&p.backers_targ.to_le_bytes());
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
    for &v in &state.country_good_mask { out.extend_from_slice(&v.to_le_bytes()); }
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

    out
}

/// Loads full simulation state (supports header-only saves and `"EXT1"` full saves).
pub fn load_full_bytes(state: &mut SimState, bytes: &[u8]) -> Result<(), &'static str> {
    state.load_header_bytes(bytes)?;
    let header_len = 24
        + state.n_states * 4
        + state.n_countries * 4
        + state.bld_level.len() * 4
        + state.pop_count.len() * 4
        + state.country_laws.len();
    if bytes.len() < header_len + 8 || &bytes[header_len..header_len + 4] != &EXT_MAGIC {
        state.logistics_dirty = true;
        economy::recompute_aggregates(state);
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

    for s in &mut state.mkt_price { *s = read_f32(bytes, &mut off)?; }
    for s in &mut state.mkt_stockpile { *s = read_f32(bytes, &mut off)?; }
    for s in &mut state.mkt_tariff { *s = read_f32(bytes, &mut off)?; }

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
        *en = LawEnactment { active, category, target_law, progress, chance, stall_count };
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
            focus_state_id, active,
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
            id, name_seed, assigned_country, role, ig_id, ideology_id, age,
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
    if off + full_trailer_bytes <= bytes.len() {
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

    if state.logistics_dirty {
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
        for s in &mut state.rival_mask { *s = read_u32(bytes, &mut off)?; }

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
            let backers_init = read_u32(bytes, &mut off)?;
            let backers_targ = read_u32(bytes, &mut off)?;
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
            state.normalize_building_ownership(bi);
        }
    } else {
        economy::seed_initial_building_ownership(state);
    }

    // Optional v9 sub-trailer ("V9E1")
    if off + 4 <= bytes.len() && &bytes[off..off + 4] == &V9_TRAILER_MAGIC {
        off += 4;
        for s in &mut state.state_good_endow { *s = read_f32(bytes, &mut off)?; }
        for s in &mut state.bld_locked { *s = read_u8(bytes, &mut off)?; }
        for s in &mut state.country_good_mask {
            let lo = read_u32(bytes, &mut off)? as u64;
            let hi = read_u32(bytes, &mut off)? as u64;
            *s = lo | (hi << 32);
        }
        for s in &mut state.country_consumption_income { *s = read_f32(bytes, &mut off)?; }
        for s in &mut state.country_bankrupt_week { *s = read_u32(bytes, &mut off)?; }
        for s in &mut state.country_mil_manpower { *s = read_f32(bytes, &mut off)?.clamp(0.4, 2.0); }
        for s in &mut state.country_mil_quality { *s = read_f32(bytes, &mut off)?.clamp(0.4, 2.0); }
        for s in &mut state.country_mil_supply { *s = read_f32(bytes, &mut off)?.clamp(0.4, 2.0); }
        for s in &mut state.country_auto_mask { *s = read_u16(bytes, &mut off)?; }
        for s in &mut state.mkt_consumption_tax { *s = read_f32(bytes, &mut off)?.clamp(0.0, 0.40); }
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
        let bytes = save_full_bytes(&st);

        let mut loaded = SimState::new(6, 2, 1);
        load_full_bytes(&mut loaded, &bytes).expect("full load");
        assert!((loaded.country_tax_rate[0] - 0.31).abs() < 1e-4);
        assert_eq!(loaded.trade_routes.len(), 1);
        assert_eq!(loaded.trade_routes[0].volume, 14.0);
        assert!(loaded.country_enactments[0].active);
    }

    #[test]
    fn building_ownership_and_foreign_investment_test() {
        let mut st = SimState::new(4, 2, 1836);
        st.state_owner = vec![0, 0, 1, 1];
        st.country_capital_state = vec![0, 2];
        st.country_treasury = vec![4000.0, 4000.0];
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
}
