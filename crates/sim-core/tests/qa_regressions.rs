//! Black-box QA regression & acceptance tests for Meridian 1667 (`SPEC.md` M4).

use std::collections::{BTreeSet, HashMap};
use std::fs;

use sim_core::catalog::{
    BASKET_COUNT, BASKET_MEMBERS, BLD_ADMIN_CENTER, BLD_ARMS_FOUNDRY, BLD_BANK_EXCHANGE,
    BLD_BARRACKS, BLD_COAL_MINE, BLD_FIBER_ESTATE, BLD_GRAIN_FARM, BLD_IRON_MINE, BLD_PAPER_MILL,
    BLD_PORT_DOCK, BLD_PRESS_HOSPITAL, BLD_ROAD_DEPOT, BLD_STEEL_FOUNDRY, BLD_TEXTILE_MILL,
    BLD_TIMBER_CAMP, BLD_TOOL_WORKS, BLD_TRADE_COMPANY, BLD_UNIVERSITY, BLD_URBAN_MARKET,
    BLD_WAREHOUSE, GOOD_COUNT, GOODS, GOOD_GRAIN, PROFESSION_COUNT, PROFESSIONS,
    good_mask_for_tech,
};
use sim_core::economy;
use sim_core::engine;
use sim_core::events;
use sim_core::leaders;
use sim_core::logistics;
use sim_core::politics;
use sim_core::state::{Agreement, AgreementKind, EdgeKind, GraphEdge, Leader, MAX_ENVOYS, SimState};
use sim_core::warfare;

#[derive(Debug, Clone)]
enum JVal {
    Null,
    Bool(bool),
    Num(f64),
    Str(String),
    Arr(Vec<JVal>),
    Obj(HashMap<String, JVal>),
}

impl JVal {
    fn get(&self, key: &str) -> Option<&JVal> {
        match self {
            JVal::Obj(m) => m.get(key),
            _ => None,
        }
    }
    fn as_f32(&self) -> f32 {
        match self {
            JVal::Num(n) => *n as f32,
            _ => 0.0,
        }
    }
    fn as_u64(&self) -> u64 {
        match self {
            JVal::Num(n) => *n as u64,
            _ => 0,
        }
    }
    fn as_bool(&self) -> bool {
        match self {
            JVal::Bool(b) => *b,
            _ => false,
        }
    }
    fn as_str(&self) -> Option<&str> {
        match self {
            JVal::Str(s) => Some(s.as_str()),
            _ => None,
        }
    }
    fn as_arr(&self) -> &[JVal] {
        match self {
            JVal::Arr(a) => a.as_slice(),
            _ => &[],
        }
    }
}

struct JsonParser<'a> {
    bytes: &'a [u8],
    pos: usize,
}

impl<'a> JsonParser<'a> {
    fn new(src: &'a str) -> Self {
        Self {
            bytes: src.as_bytes(),
            pos: 0,
        }
    }
    fn skip_ws(&mut self) {
        while self.pos < self.bytes.len() && self.bytes[self.pos].is_ascii_whitespace() {
            self.pos += 1;
        }
    }
    fn peek(&mut self) -> u8 {
        self.skip_ws();
        self.bytes.get(self.pos).copied().unwrap_or(0)
    }
    fn parse(&mut self) -> JVal {
        match self.peek() {
            b'{' => self.parse_obj(),
            b'[' => self.parse_arr(),
            b'"' => JVal::Str(self.parse_str()),
            b't' => {
                self.pos += 4;
                JVal::Bool(true)
            }
            b'f' => {
                self.pos += 5;
                JVal::Bool(false)
            }
            b'n' => {
                self.pos += 4;
                JVal::Null
            }
            _ => JVal::Num(self.parse_num()),
        }
    }
    fn parse_obj(&mut self) -> JVal {
        self.skip_ws();
        self.pos += 1;
        let mut map = HashMap::new();
        loop {
            if self.peek() == b'}' {
                self.pos += 1;
                break;
            }
            let key = self.parse_str();
            self.skip_ws();
            self.pos += 1;
            let val = self.parse();
            map.insert(key, val);
            if self.peek() == b',' {
                self.pos += 1;
            }
        }
        JVal::Obj(map)
    }
    fn parse_arr(&mut self) -> JVal {
        self.skip_ws();
        self.pos += 1;
        let mut arr = Vec::new();
        loop {
            if self.peek() == b']' {
                self.pos += 1;
                break;
            }
            arr.push(self.parse());
            if self.peek() == b',' {
                self.pos += 1;
            }
        }
        JVal::Arr(arr)
    }
    fn parse_str(&mut self) -> String {
        self.skip_ws();
        self.pos += 1;
        let mut out = String::new();
        while self.pos < self.bytes.len() {
            let b = self.bytes[self.pos];
            self.pos += 1;
            if b == b'"' {
                break;
            }
            if b == b'\\' && self.pos < self.bytes.len() {
                let esc = self.bytes[self.pos];
                self.pos += 1;
                match esc {
                    b'"' => out.push('"'),
                    b'\\' => out.push('\\'),
                    b'/' => out.push('/'),
                    b'n' => out.push('\n'),
                    b'r' => out.push('\r'),
                    b't' => out.push('\t'),
                    _ => out.push(esc as char),
                }
            } else {
                out.push(b as char);
            }
        }
        out
    }
    fn parse_num(&mut self) -> f64 {
        self.skip_ws();
        let start = self.pos;
        while self.pos < self.bytes.len() {
            let b = self.bytes[self.pos];
            if b.is_ascii_digit() || matches!(b, b'-' | b'+' | b'.' | b'e' | b'E') {
                self.pos += 1;
            } else {
                break;
            }
        }
        std::str::from_utf8(&self.bytes[start..self.pos])
            .unwrap_or("0")
            .parse::<f64>()
            .unwrap_or(0.0)
    }
}

fn seed_default_pops(st: &mut SimState, state_id: usize, total: f32, lit: f32) {
    const SHARES: [f32; PROFESSION_COUNT] = [
        0.012, 0.008, 0.025, 0.015, 0.010, 0.018, 0.032, 0.090, 0.030, 0.040, 0.470, 0.250,
    ];
    st.state_pop_total[state_id] = total;
    st.state_avg_lit[state_id] = lit;
    st.state_avg_sol[state_id] = 9.0;
    for p in 0..PROFESSION_COUNT {
        let idx = SimState::pop_idx(state_id, p);
        st.pop_count[idx] = total * SHARES[p];
        let drift = PROFESSIONS[p].literacy_drift;
        st.pop_literacy[idx] = (lit * (0.6 + 0.8 * drift)).clamp(0.05, 0.95);
        st.pop_sol[idx] = 8.0 + PROFESSIONS[p].stratum as f32 * 3.0;
        st.pop_wage[idx] = PROFESSIONS[p].base_wage;
        st.pop_wealth[idx] = 10.0 + PROFESSIONS[p].stratum as f32 * 18.0;
        st.pop_unrest[idx] = 0.06;
    }
}

fn load_europe_sim_state(seed: u64) -> SimState {
    let path = concat!(env!("CARGO_MANIFEST_DIR"), "/../../public/maps/europe-graph.json");
    let raw = fs::read_to_string(path).expect("read public/maps/europe-graph.json");
    let root = JsonParser::new(&raw).parse();
    let states_json = root.get("states").expect("states").as_arr();
    let edges_json = root.get("edges").expect("edges").as_arr();

    let mut country_key_to_id: HashMap<String, u16> = HashMap::new();
    let mut country_order: Vec<String> = Vec::new();
    for s in states_json {
        let key = s
            .get("initialCountryId")
            .and_then(|v| v.as_str())
            .unwrap_or("unknown")
            .to_string();
        if !country_key_to_id.contains_key(&key) {
            let id = country_order.len() as u16;
            country_key_to_id.insert(key.clone(), id);
            country_order.push(key);
        }
    }

    let n_states = states_json.len();
    let n_countries = country_order.len();
    let mut st = SimState::new(n_states, n_countries, seed);
    let mut cap_assigned = vec![false; n_countries];

    for s in states_json {
        let id = s.get("id").unwrap().as_u64() as usize;
        let owner_key = s
            .get("initialCountryId")
            .and_then(|v| v.as_str())
            .unwrap_or("unknown");
        let owner = *country_key_to_id.get(owner_key).unwrap();
        st.state_owner[id] = owner as i32;
        st.state_initial_owner[id] = owner as i32;
        if !cap_assigned[owner as usize] {
            st.country_capital_state[owner as usize] = id as u16;
            cap_assigned[owner as usize] = true;
        }
        st.state_terrain[id] = match s.get("terrain").and_then(|v| v.as_str()).unwrap_or("plains") {
            "hills" => 1,
            "mountains" => 2,
            "marsh" => 3,
            "forest" => 4,
            "steppe" => 5,
            _ => 0,
        };
        st.state_coastal[id] = if s.get("coastal").map(|v| v.as_bool()).unwrap_or(false) {
            1
        } else {
            0
        };
        st.state_harbor[id] = s.get("harborQuality").map(|v| v.as_f32()).unwrap_or(0.0);
        st.state_river[id] = if s.get("riverId").and_then(|v| v.as_str()).is_some() {
            1
        } else {
            0
        };
        st.state_area_km2[id] = s.get("areaKm2").map(|v| v.as_f32()).unwrap_or(20_000.0);

        if let Some(res) = s.get("resources") {
            st.state_res_caps[id * 6] = res.get("grainCap").map(|v| v.as_f32()).unwrap_or(5.0);
            st.state_res_caps[id * 6 + 1] = res.get("woodCap").map(|v| v.as_f32()).unwrap_or(4.0);
            st.state_res_caps[id * 6 + 2] = res.get("coalCap").map(|v| v.as_f32()).unwrap_or(1.0);
            st.state_res_caps[id * 6 + 3] = res.get("ironCap").map(|v| v.as_f32()).unwrap_or(1.0);
            st.state_res_caps[id * 6 + 4] = res.get("fiberCap").map(|v| v.as_f32()).unwrap_or(4.0);
            st.state_res_caps[id * 6 + 5] = res.get("oilCap").map(|v| v.as_f32()).unwrap_or(0.0);
        }

        let is_cap = st.country_capital_state[owner as usize] as usize == id;
        let is_city_state = s.get("isCityState").map(|v| v.as_bool()).unwrap_or(false);
        let base_pop = if is_cap || is_city_state { 320_000.0 } else { 180_000.0 };
        let base_lit = if is_cap || is_city_state { 0.42 } else { 0.24 };
        seed_default_pops(&mut st, id, base_pop, base_lit);

        st.bld_level[SimState::bld_idx(id, BLD_GRAIN_FARM)] =
            (st.state_res_caps[id * 6] * 0.4).clamp(1.0, 4.0);
        st.bld_level[SimState::bld_idx(id, BLD_TIMBER_CAMP)] =
            (st.state_res_caps[id * 6 + 1] * 0.3).clamp(1.0, 3.0);
        st.bld_level[SimState::bld_idx(id, BLD_FIBER_ESTATE)] =
            (st.state_res_caps[id * 6 + 4] * 0.25).clamp(0.0, 2.0);
        if st.state_res_caps[id * 6 + 2] >= 3.0 {
            st.bld_level[SimState::bld_idx(id, BLD_COAL_MINE)] = 1.0;
        }
        if st.state_res_caps[id * 6 + 3] >= 3.0 {
            st.bld_level[SimState::bld_idx(id, BLD_IRON_MINE)] = 1.0;
        }
        if st.state_coastal[id] == 1 && st.state_harbor[id] >= 0.72 {
            st.bld_level[SimState::bld_idx(id, BLD_PORT_DOCK)] = 1.0;
        }
        if is_cap {
            st.bld_level[SimState::bld_idx(id, BLD_ROAD_DEPOT)] = 2.0;
            st.bld_level[SimState::bld_idx(id, BLD_URBAN_MARKET)] = 2.0;
            st.bld_level[SimState::bld_idx(id, BLD_WAREHOUSE)] = 1.0;
            st.bld_level[SimState::bld_idx(id, BLD_BANK_EXCHANGE)] = 1.0;
            st.bld_level[SimState::bld_idx(id, BLD_TRADE_COMPANY)] = 1.0;
            st.bld_level[SimState::bld_idx(id, BLD_ADMIN_CENTER)] = 2.0;
            st.bld_level[SimState::bld_idx(id, BLD_UNIVERSITY)] = 1.0;
            st.bld_level[SimState::bld_idx(id, BLD_PRESS_HOSPITAL)] = 1.0;
            st.bld_level[SimState::bld_idx(id, BLD_BARRACKS)] = 2.0;
            st.bld_level[SimState::bld_idx(id, BLD_TEXTILE_MILL)] = 1.0;
            st.bld_level[SimState::bld_idx(id, BLD_TOOL_WORKS)] = 1.0;
            st.bld_level[SimState::bld_idx(id, BLD_PAPER_MILL)] = 1.0;
            st.bld_level[SimState::bld_idx(id, BLD_STEEL_FOUNDRY)] = 1.0;
            st.bld_level[SimState::bld_idx(id, BLD_ARMS_FOUNDRY)] = 1.0;
        }
    }

    for e in edges_json {
        let from = e.get("from").unwrap().as_u64() as u16;
        let to = e.get("to").unwrap().as_u64() as u16;
        let distance_km = e.get("distanceKm").map(|v| v.as_f32()).unwrap_or(180.0);
        let terrain_mult = e.get("terrainMultiplier").map(|v| v.as_f32()).unwrap_or(1.0);
        let kind = match e.get("kind").and_then(|v| v.as_str()).unwrap_or("land") {
            "river" => EdgeKind::River,
            "sea" => EdgeKind::Sea,
            "strait" => EdgeKind::Strait,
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

    for c in 0..n_countries {
        st.country_treasury[c] = 2800.0;
        st.country_tax_rate[c] = 0.22;
        st.country_tariff_level[c] = 0.14;
        for role in 0..5u8 {
            let lid = st.alloc_id();
            st.leaders.push(Leader {
                id: lid,
                name_seed: lid * 31 + c as u32,
                assigned_country: c as i16,
                role,
                ig_id: role % 8,
                ideology_id: (role + c as u8) % 12,
                personal_ideology: (role + c as u8) % 12,
                age: 35 + (role * 4),
                admin: 5 + ((c as u8 + role) % 3),
                econ: 5 + ((c as u8 + role + 1) % 3),
                diplo: 5 + ((c as u8 + role + 2) % 3),
                military: 5 + ((c as u8) % 3),
                loyalty: 0.78,
                trait_flags: 0,
                alive: true,
            });
            st.country_cabinet[c][role as usize] = lid as i32;
        }
    }
    leaders::seed_talent_pool(&mut st, 24);
    economy::seed_initial_building_ownership(&mut st);
    st.logistics_dirty = true;
    logistics::recompute_logistics_if_dirty(&mut st);
    st
}

// -----------------------------------------------------------------------------
// 1. Save/Load V9R1 KPI Restoration & Bit-Exact Determinism
// -----------------------------------------------------------------------------

#[test]
fn save_load_v9r1_restores_all_kpis_without_stale_leakage_and_stays_bit_exact() {
    let mut run_a = load_europe_sim_state(1667);
    run_a.player_country_id = 3;
    let mut run_b = load_europe_sim_state(1667);
    run_b.player_country_id = 3;

    for _ in 0..24 {
        engine::step_week(&mut run_a);
        engine::step_week(&mut run_b);
    }

    let saved = engine::save_full_bytes(&run_a);

    // Advance run_b into the future AND overwrite all KPI arrays to simulate live SIM in-place load
    for _ in 0..24 {
        engine::step_week(&mut run_b);
    }
    run_b.player_country_id = 4;
    run_b.start_year = 1836;
    run_b.state_gdp.fill(-99999.0);
    run_b.country_gdp.fill(-99999.0);
    run_b.country_income.fill(-99999.0);
    run_b.country_expense.fill(-99999.0);
    run_b.country_legitimacy.fill(0.01);
    run_b.country_prestige.fill(99999.0);
    run_b.country_innovation.fill(99999.0);
    run_b.country_authority.fill(99999.0);
    run_b.country_bureaucracy.fill(-99999.0);
    run_b.country_military_power.fill(99999.0);
    run_b.country_credit_limit.fill(99999.0);
    run_b.country_interest_rate.fill(0.99);
    run_b.country_tariff_collected.fill(99999.0);
    run_b.country_inflation.fill(0.88);

    engine::load_full_bytes(&mut run_b, &saved).expect("load_full_bytes with V9R1");

    assert_eq!(run_b.total_weeks, run_a.total_weeks);
    assert_eq!(run_b.player_country_id, run_a.player_country_id);
    assert_eq!(run_b.start_year, run_a.start_year);
    assert_eq!(run_b.state_gdp, run_a.state_gdp);
    assert_eq!(run_b.country_gdp, run_a.country_gdp);
    assert_eq!(run_b.country_income, run_a.country_income);
    assert_eq!(run_b.country_expense, run_a.country_expense);
    assert_eq!(run_b.country_legitimacy, run_a.country_legitimacy);
    assert_eq!(run_b.country_prestige, run_a.country_prestige);
    assert_eq!(run_b.country_innovation, run_a.country_innovation);
    assert_eq!(run_b.country_authority, run_a.country_authority);
    assert_eq!(run_b.country_bureaucracy, run_a.country_bureaucracy);
    assert_eq!(run_b.country_military_power, run_a.country_military_power);
    assert_eq!(run_b.country_credit_limit, run_a.country_credit_limit);
    assert_eq!(run_b.country_interest_rate, run_a.country_interest_rate);
    assert_eq!(run_b.country_tariff_collected, run_a.country_tariff_collected);
    assert_eq!(run_b.country_inflation, run_a.country_inflation);

    // Step 32 more weeks and verify uninterrupted vs reloaded bit-exact determinism
    for _ in 0..32 {
        engine::step_week(&mut run_a);
        engine::step_week(&mut run_b);
    }

    assert_eq!(run_b.total_weeks, run_a.total_weeks);
    assert_eq!(run_b.state_gdp, run_a.state_gdp);
    assert_eq!(run_b.country_gdp, run_a.country_gdp);
    assert_eq!(run_b.country_treasury, run_a.country_treasury);
    assert_eq!(run_b.country_income, run_a.country_income);
    assert_eq!(run_b.country_expense, run_a.country_expense);
    assert_eq!(run_b.country_legitimacy, run_a.country_legitimacy);
    assert_eq!(run_b.mkt_price, run_a.mkt_price);
    assert_eq!(run_b.pending_events.len(), run_a.pending_events.len());
    assert_eq!(run_b.chronicle.len(), run_a.chronicle.len());

    // Backwards-compatible legacy save test: strip optional V9R1 sub-trailer if present
    // and verify load_full_bytes cleanly recomputes KPIs rather than keeping stale SIM values.
    if let Some(v9r_pos) = saved.windows(4).rposition(|w| w == b"V9R1") {
        let legacy_bytes = &saved[..v9r_pos];
        let mut legacy_dst = load_europe_sim_state(1667);
        legacy_dst.state_gdp.fill(-99999.0);
        legacy_dst.country_gdp.fill(-99999.0);
        legacy_dst.country_income.fill(-99999.0);
        legacy_dst.country_expense.fill(-99999.0);
        legacy_dst.country_legitimacy.fill(0.01);
        legacy_dst.country_credit_limit.fill(-99999.0);
        legacy_dst.country_interest_rate.fill(0.99);

        engine::load_full_bytes(&mut legacy_dst, legacy_bytes)
            .expect("legacy save without V9R1 must remain 100% loadable");
        assert!(legacy_dst.state_gdp.iter().all(|&v| v > 0.0 && v.is_finite()));
        assert!(legacy_dst.country_gdp.iter().all(|&v| v > 0.0 && v.is_finite()));
        assert!(legacy_dst.country_income.iter().all(|&v| v >= 0.0 && v.is_finite()));
        assert!(legacy_dst.country_expense.iter().all(|&v| v >= 0.0 && v.is_finite()));
        assert!(legacy_dst.country_credit_limit.iter().all(|&v| v > 0.0 && v.is_finite()));
        assert!(legacy_dst.country_interest_rate.iter().all(|&v| v > 0.0 && v < 0.90));
    }
}

// -----------------------------------------------------------------------------
// 2. Logistics prev_state_owner Invalidation on 93-Country Map (nc > 40)
// -----------------------------------------------------------------------------

#[test]
fn logistics_prev_state_owner_invalidation_updates_all_cohorts_on_93_country_map() {
    let nc = 93usize;
    let ns = 190usize;
    let mut st = SimState::new(ns, nc, 9301);

    for c in 0..nc {
        st.country_capital_state[c] = (c * 2) as u16;
        st.state_owner[c * 2] = c as i32;
        st.state_owner[c * 2 + 1] = c as i32;
        st.state_initial_owner[c * 2] = c as i32;
        st.state_initial_owner[c * 2 + 1] = c as i32;
    }
    for s in (nc * 2)..ns {
        st.state_owner[s] = 0;
        st.state_initial_owner[s] = 0;
    }
    for s in 0..(ns - 1) {
        st.edges.push(GraphEdge {
            from: s as u16,
            to: (s + 1) as u16,
            distance_km: 120.0,
            terrain_mult: 1.0,
            kind: EdgeKind::Land,
        });
    }
    st.rebuild_adjacency();

    // Prime LogisticsCache across 2 ticks so `can_incremental` and `use_cohort_stagger` (nc > 40) are active
    st.logistics_dirty = true;
    logistics::recompute_logistics_if_dirty(&mut st);
    st.total_weeks += 1;
    st.logistics_dirty = true;
    logistics::recompute_logistics_if_dirty(&mut st);

    let initial_cost_s1 = logistics::state_to_capital_cost(&st, 1);
    let initial_prox_s1 = st.state_proximity[1];
    let initial_acc_s1 = st.state_market_access[1];
    assert!(initial_cost_s1 < 3.0, "expected adjacent state cost < 3, got {initial_cost_s1}");
    assert!(initial_prox_s1 > 0.70, "expected high proximity near capital, got {initial_prox_s1}");

    // Transfer state 1 directly to distant owners across ALL 4 cohorts (89, 90, 91, 92)
    for &new_owner in &[89i32, 90i32, 91i32, 92i32] {
        // Restore to country 0 first, recompute, then transfer to distant new_owner
        st.state_owner[1] = 0;
        st.total_weeks += 1;
        st.logistics_dirty = true;
        logistics::recompute_logistics_if_dirty(&mut st);
        assert!(logistics::state_to_capital_cost(&st, 1) < 3.0);

        st.state_owner[1] = new_owner;
        st.total_weeks += 1;
        st.logistics_dirty = true;
        logistics::recompute_logistics_if_dirty(&mut st);

        let new_cost = logistics::state_to_capital_cost(&st, 1);
        let new_prox = st.state_proximity[1];
        let new_acc = st.state_market_access[1];
        assert!(
            new_cost > 20.0,
            "cohort owner {new_owner} stale state_to_capital_cost={new_cost} (expected > 20)"
        );
        assert!(
            new_prox < 0.35 && new_prox < initial_prox_s1,
            "cohort owner {new_owner} stale state_proximity={new_prox} (was {initial_prox_s1})"
        );
        assert!(
            new_acc < initial_acc_s1,
            "cohort owner {new_owner} stale state_market_access={new_acc} (was {initial_acc_s1})"
        );
    }

    // Peace treaty transfer test: country 88 conquers state 3 from country 1
    let cost_s3_before = logistics::state_to_capital_cost(&st, 3);
    assert!(cost_s3_before < 3.0);
    let war_id = warfare::declare_war(&mut st, 88, 1, 0, 3).expect("declare_war");
    if let Some(t) = st.theaters.iter_mut().find(|t| t.war_id == war_id) {
        t.front_progress = 85.0;
    }
    assert!(warfare::offer_peace(&mut st, war_id, 88, false));
    assert_eq!(st.state_owner[3], 88);
    logistics::recompute_logistics_if_dirty(&mut st);

    let cost_s3_after = logistics::state_to_capital_cost(&st, 3);
    assert!(
        cost_s3_after > 20.0,
        "peace treaty transfer left stale state_to_capital_cost={cost_s3_after}"
    );
    assert!(st.state_proximity[3] < 0.35);
    assert!(st.state_market_access[3] < 0.70);
}

// -----------------------------------------------------------------------------
// 3. CPI_GOODS Completeness Across All 42 Basket Members
// -----------------------------------------------------------------------------

#[test]
fn cpi_goods_covers_all_42_basket_members() {
    let mut unique_basket_goods = BTreeSet::new();
    for bk in 0..BASKET_COUNT {
        for bm in BASKET_MEMBERS[bk] {
            unique_basket_goods.insert(bm.good_id as usize);
        }
    }
    assert_eq!(
        unique_basket_goods.len(),
        42,
        "BASKET_MEMBERS should contain exactly 42 unique goods"
    );

    let make_cpi_probe = || {
        let mut st = SimState::new(1, 1, 55);
        st.state_owner[0] = 0;
        st.country_capital_state[0] = 0;
        st.country_tech_level[0] = 6;
        st.country_good_mask[0] = good_mask_for_tech(6);
        st.state_market_access[0] = 1.0;
        seed_default_pops(&mut st, 0, 250_000.0, 0.50);
        for g in 0..GOOD_COUNT {
            st.mkt_price[g] = GOODS[g].base_price;
            st.mkt_prev_price[g] = GOODS[g].base_price;
        }
        st
    };

    for &g in &unique_basket_goods {
        if !GOODS[g].storable {
            // Non-storable basket good (electricity=9): verify consumption tax increases CPI & lowers SoL
            let mut st_base = make_cpi_probe();
            let mut st_tax = make_cpi_probe();
            st_tax.mkt_consumption_tax[g] = 0.35;
            economy::tick_economy_week(&mut st_base);
            economy::recompute_aggregates(&mut st_base);
            economy::tick_economy_week(&mut st_tax);
            economy::recompute_aggregates(&mut st_tax);
            assert!(
                st_tax.state_avg_sol[0] < st_base.state_avg_sol[0],
                "non-storable basket good {} ({}) tax did not affect CPI/SoL",
                g,
                GOODS[g].key
            );
            continue;
        }

        let mut st_low = make_cpi_probe();
        let mut st_high = make_cpi_probe();
        st_low.mkt_stockpile[g] = 0.0;
        st_high.mkt_stockpile[g] = 5_000.0;

        economy::tick_economy_week(&mut st_low);
        economy::recompute_aggregates(&mut st_low);
        economy::tick_economy_week(&mut st_high);
        economy::recompute_aggregates(&mut st_high);

        assert!(
            st_high.mkt_price[g] < st_low.mkt_price[g],
            "expected stockpile release to lower price of good {} ({})",
            g,
            GOODS[g].key
        );
        assert!(
            st_high.state_avg_sol[0] > st_low.state_avg_sol[0] + 1e-6,
            "basket good {} ({}) missing from CPI_GOODS: high_sol={} vs low_sol={}",
            g,
            GOODS[g].key,
            st_high.state_avg_sol[0],
            st_low.state_avg_sol[0]
        );
    }
}

// -----------------------------------------------------------------------------
// 4. Universal Events 110..=117, Decoupled Cadence & Week-0 Asian Situations
// -----------------------------------------------------------------------------

#[test]
fn universal_events_110_117_exist_without_europe_copy_and_fire_during_enactment() {
    assert!(
        events::EVENT_CATALOG_COUNT >= 108,
        "expected >= 108 catalog events (10..=117), got {}",
        events::EVENT_CATALOG_COUNT
    );

    // Check all catalog events 10..=117 (especially 8 new universal Eurasian events 110..=117)
    for kind in events::EVENT_CATALOG_FIRST_KIND..=(events::EVENT_CATALOG_FIRST_KIND + 107) {
        let tpl = events::find_template(kind)
            .unwrap_or_else(|| panic!("missing event template kind={kind}"));
        assert!(!tpl.title.is_empty(), "empty title kind={kind}");
        assert!(!tpl.prose.is_empty(), "empty prose kind={kind}");
        assert!(!tpl.kicker.is_empty(), "empty kicker kind={kind}");
        assert_eq!(tpl.choices.len(), 3, "expected 3 choices kind={kind}");

        for text in [tpl.title, tpl.prose, tpl.kicker] {
            assert!(
                !text.to_ascii_lowercase().contains("europe"),
                "Eurocentric leakage in event kind={kind}: {text}"
            );
        }
        for c in &tpl.choices {
            assert!(!c.label.is_empty() && !c.hint.is_empty());
            assert!(
                !c.label.to_ascii_lowercase().contains("europe")
                    && !c.hint.to_ascii_lowercase().contains("europe"),
                "Eurocentric leakage in event choice kind={kind}: {} / {}",
                c.label,
                c.hint
            );
        }
    }

    // Decoupled cadence: catalog events must fire reliably during active law enactment & stay bit-exact deterministic
    let mut run_a = load_europe_sim_state(4040);
    let mut run_b = load_europe_sim_state(4040);
    for st in [&mut run_a, &mut run_b] {
        st.player_country_id = 0;
        st.country_enactments[0].active = true;
        st.country_enactments[0].category = 2;
        st.country_enactments[0].target_law = 1;
        st.country_enactments[0].chance = 0.01;
    }

    let mut fired_a = Vec::new();
    let mut fired_b = Vec::new();
    for month in 0..18 {
        run_a.total_weeks = month * 4;
        run_b.total_weeks = month * 4;
        run_a.country_enactments[0].active = true;
        run_b.country_enactments[0].active = true;
        politics::tick_enactments_month(&mut run_a);
        politics::tick_enactments_month(&mut run_b);

        let kinds_a: Vec<u8> = run_a.pending_events.iter().map(|e| e.kind).collect();
        let kinds_b: Vec<u8> = run_b.pending_events.iter().map(|e| e.kind).collect();
        assert_eq!(kinds_a, kinds_b, "non-deterministic event fire at month {month}");

        for ev in run_a.pending_events.clone() {
            if ev.kind >= events::EVENT_CATALOG_FIRST_KIND {
                fired_a.push(ev.kind);
            }
            politics::resolve_event(&mut run_a, 0, ev.id, 1);
        }
        for ev in run_b.pending_events.clone() {
            if ev.kind >= events::EVENT_CATALOG_FIRST_KIND {
                fired_b.push(ev.kind);
            }
            politics::resolve_event(&mut run_b, 0, ev.id, 1);
        }
    }
    assert_eq!(fired_a, fired_b);
    assert!(
        !fired_a.is_empty(),
        "expected decoupled catalog events to fire within 18 months despite active law enactment"
    );
}

#[test]
fn week0_asian_polity_archetypes_receive_systemic_journal_situations() {
    let mut st = SimState::new(6, 3, 1667);
    // Country 0: Maritime Asian entrepot (e.g. Canton/Edo/Malacca profile)
    st.state_owner[0] = 0;
    st.state_owner[1] = 0;
    st.state_coastal[0] = 1;
    st.bld_level[SimState::bld_idx(0, BLD_PORT_DOCK)] = 3.0;
    st.bld_level[SimState::bld_idx(0, BLD_BANK_EXCHANGE)] = 2.0;
    st.state_trade_vol[0] = 24.0;
    st.country_gdp[0] = 2_400.0;
    st.country_prestige[0] = 35.0;

    // Country 1: Continental empire with large economy & prestige
    st.state_owner[2] = 1;
    st.state_owner[3] = 1;
    st.country_gdp[1] = 6_000.0;
    st.country_prestige[1] = 55.0;

    // Country 2: Agrarian heartland experiencing staple grain price spike
    st.state_owner[4] = 2;
    st.state_owner[5] = 2;
    st.mkt_price[SimState::mkt_idx(2, GOOD_GRAIN)] = GOODS[GOOD_GRAIN].base_price * 1.50;

    politics::tick_journal_month(&mut st);

    let c0_entries: Vec<_> = st.journal_entries.iter().filter(|j| j.country_id == 0 && j.active).collect();
    let c1_entries: Vec<_> = st.journal_entries.iter().filter(|j| j.country_id == 1 && j.active).collect();
    let c2_entries: Vec<_> = st.journal_entries.iter().filter(|j| j.country_id == 2 && j.active).collect();

    assert!(
        !c0_entries.is_empty(),
        "Week-0 maritime Asian polity received zero Journal situations"
    );
    assert!(
        !c1_entries.is_empty(),
        "Week-0 continental Asian empire received zero Journal situations"
    );
    assert!(
        !c2_entries.is_empty(),
        "Week-0 grain-strained Asian polity received zero Journal situations"
    );
}

// -----------------------------------------------------------------------------
// 5. Envoy Scratch Reset on Save/Load & Slot 3 Retry Determinism (93 Countries)
// -----------------------------------------------------------------------------

#[test]
fn warfare_tick_envoys_week_save_load_determinism_and_slot3_retry_on_93_countries() {
    let make_world = || {
        let nc = 93usize;
        let ns = 93usize;
        let mut st = SimState::new(ns, nc, 4242);
        for c in 0..nc {
            st.state_owner[c] = c as i32;
            st.state_initial_owner[c] = c as i32;
            st.country_capital_state[c] = c as u16;
        }
        st.player_country_id = 0;
        // Country 5 unlocks 4th envoy slot (Era >= 2); only slot 3 has an active Allies task (mode=2)
        // with no alliances yet, forcing tg[3] == -1 when tick_envoys_week runs.
        let c = 5usize;
        st.country_tech_level[c] = 2;
        st.envoy_tasks[c] = [0, 0, 0, 2];
        st.envoy_targets[c] = [-1; MAX_ENVOYS];
        st.envoy_monthly_delta[c] = [0.0; MAX_ENVOYS];
        st
    };

    let mut run_a = make_world();
    let saved_wk0 = engine::save_full_bytes(&run_a);

    // Pollute thread-local WARFARE_SCRATCH.envoy_retry_week via run_b before reloading week-0 save:
    // at wk=0 ((5+0)&7 != 0, retry_due=true), tg[3]==-1 sets envoy_retry_week[5*4+3] = 16.
    let mut run_b = make_world();
    for wk in 0..3u32 {
        run_b.total_weeks = wk;
        warfare::tick_envoys_week(&mut run_b);
    }
    assert_eq!(run_b.envoy_targets[5][3], -1);

    // Reload week-0 snapshot into run_b (must clear/invalidate stale WARFARE_SCRATCH.envoy_retry_week)
    // and load the identical snapshot into a clean run_a.
    engine::load_full_bytes(&mut run_a, &saved_wk0).expect("load_full_bytes run_a");
    engine::load_full_bytes(&mut run_b, &saved_wk0).expect("load_full_bytes run_b");

    // Step wk=1 ((5+1)&7 == 6 != 0) with a new Alliance for country 5:
    // ONLY slot 3's retry_due can pick up country 6 at wk=1, and run_b must match run_a bit-for-bit!
    for wk in 1..=10u32 {
        run_a.total_weeks = wk;
        run_b.total_weeks = wk;
        if wk == 1 {
            for st in [&mut run_a, &mut run_b] {
                st.agreements.push(Agreement {
                    country_a: 5,
                    country_b: 6,
                    kind: AgreementKind::Alliance,
                    active: true,
                    started_week: wk,
                });
            }
        }
        warfare::tick_envoys_week(&mut run_a);
        warfare::tick_envoys_week(&mut run_b);
        if wk == 1 {
            assert_eq!(
                run_a.envoy_targets[5][3], 6,
                "slot 3 retry_due must reassign unassigned envoy at week 1"
            );
            assert_eq!(
                run_b.envoy_targets[5][3], 6,
                "reloaded run_b must not retain stale envoy_retry_week=16 from before load_full_bytes"
            );
        }
        assert_eq!(run_b.envoy_targets, run_a.envoy_targets, "mismatch at week {wk}");
        assert_eq!(run_b.envoy_monthly_delta, run_a.envoy_monthly_delta, "delta mismatch at week {wk}");
        assert_eq!(run_b.relations, run_a.relations, "relations mismatch at week {wk}");
    }
}

#[test]
fn bitset512_400_country_v9u2_roundtrip_and_legacy_v9u1_compat() {
    use std::time::Instant;

    let ns = 1200usize;
    let nc = 400usize;
    let make_world = |seed: u64| {
        let mut st = SimState::new(ns, nc, seed);
        for s in 0..ns {
            let owner = s % nc;
            st.state_owner[s] = owner as i32;
            st.state_initial_owner[s] = owner as i32;
            st.state_coastal[s] = if s % 4 == 0 { 1 } else { 0 };
            st.bld_level[SimState::bld_idx(s, BLD_GRAIN_FARM)] = 2.0;
            st.bld_level[SimState::bld_idx(s, BLD_TIMBER_CAMP)] = 1.0;
            if s < nc {
                st.country_capital_state[s] = s as u16;
                st.bld_level[SimState::bld_idx(s, BLD_URBAN_MARKET)] = 1.0;
                st.bld_level[SimState::bld_idx(s, BLD_ADMIN_CENTER)] = 1.0;
            }
            if s + 1 < ns {
                st.edges.push(GraphEdge {
                    from: s as u16,
                    to: (s + 1) as u16,
                    distance_km: 120.0,
                    terrain_mult: 1.0,
                    kind: EdgeKind::Land,
                });
            }
        }
        st.logistics_dirty = true;
        st.player_country_id = 0;
        st
    };

    let mut st = make_world(1667);
    // Rival bit strictly above 256 (country 389) + a low bit (country 17)
    st.rival_mask[17].set(389);
    st.rival_mask[389].set(17);
    assert!(warfare::is_rival(&st, 17, 389));
    assert!(warfare::is_rival(&st, 389, 17));

    // Diplomatic play with backer strictly above 256 (country 399) and initiator backer (country 300)
    let pid = warfare::start_diplomatic_play(&mut st, 10, 20, 0, 20).expect("play started");
    assert!(warfare::support_play_side(&mut st, pid, 399, 2));
    assert!(warfare::support_play_side(&mut st, pid, 300, 1));
    assert!(st.diplomatic_plays[0].backers_targ.contains(399));
    assert!(st.diplomatic_plays[0].backers_init.contains(300));

    // Ensure a high-ID country (> 256) shows up in great_power_mask
    st.country_prestige[395] = 9999.0;
    let gp = warfare::great_power_mask(&st);
    assert!(gp.contains(395), "great_power_mask must include country IDs >= 256");

    let mut json_ids = String::new();
    gp.write_ids_json(&mut json_ids);
    assert!(json_ids.contains("395"), "write_ids_json must emit high country IDs: {json_ids}");

    // Tick 10 weeks and measure throughput
    let t0 = Instant::now();
    for _ in 0..10 {
        engine::step_week(&mut st);
    }
    let ms_per_wk = t0.elapsed().as_secs_f64() * 1000.0 / 10.0;
    eprintln!("BITSET512_BENCH: 400 countries, 1200 states -> {ms_per_wk:.3} ms/wk");

    // Re-assert high bits survive stepping (if play stayed active, verify exact mask)
    assert!(st.rival_mask[17].contains(389));
    assert!(st.rival_mask[389].contains(17));

    let saved = engine::save_full_bytes(&st);
    assert!(
        saved.windows(4).rposition(|w| w == b"V9U2").is_some(),
        "save_full_bytes must emit V9U2 trailer"
    );
    let v9r_pos = saved.windows(4).rposition(|w| w == b"V9R1").expect("V9R1 present");
    let v9u2_pos = saved.windows(4).rposition(|w| w == b"V9U2").expect("V9U2 present");
    assert!(v9u2_pos > v9r_pos, "V9U2 must appear strictly after V9R1");

    let mut loaded = make_world(999);
    engine::load_full_bytes(&mut loaded, &saved).expect("load V9U2 save");

    assert_eq!(loaded.rival_mask, st.rival_mask, "rival_mask must be bit-identical after V9U2 load");
    assert_eq!(loaded.state_owner, st.state_owner, "state_owner must be bit-identical after V9U2 load");
    assert_eq!(loaded.diplomatic_plays.len(), st.diplomatic_plays.len());
    for (a, b) in loaded.diplomatic_plays.iter().zip(st.diplomatic_plays.iter()) {
        assert_eq!(a.backers_init, b.backers_init, "backers_init must be bit-identical after V9U2 load");
        assert_eq!(a.backers_targ, b.backers_targ, "backers_targ must be bit-identical after V9U2 load");
    }
    assert!(loaded.rival_mask[17].contains(389));
    assert!(loaded.diplomatic_plays[0].backers_targ.contains(399));
    assert!(loaded.diplomatic_plays[0].backers_init.contains(300));

    // Legacy V9U1-only compatibility: strip V9U2 trailer and verify clean zero-extended load.
    let legacy_bytes = &saved[..v9u2_pos];
    let mut legacy = make_world(777);
    legacy.rival_mask[17].set(389); // must be overwritten cleanly with zero-extended V9U1
    engine::load_full_bytes(&mut legacy, legacy_bytes).expect("legacy V9U1-only save must load cleanly");
    assert_eq!(legacy.state_owner, st.state_owner);
    assert!(
        !legacy.rival_mask[17].contains(389),
        "V9U1-only load must zero-extend upper 256 bits cleanly without stale leakage"
    );
    // Low 256-bit bits must match exactly
    for c in 0..nc {
        assert_eq!(&legacy.rival_mask[c].0[0..4], &st.rival_mask[c].0[0..4]);
        assert_eq!(&legacy.rival_mask[c].0[4..8], &[0u64; 4]);
    }
}

#[test]
fn daughter_country_symmetric_spawn_tribute_liberty_war_save_and_annex() {
    use sim_core::daughters;

    // 398 countries (matching World 1667 scale) so daughter spawns at index 398 (> 256!).
    let nc = 398usize;
    let ns = nc * 5; // 5 states per country: 1 capital + 4 peripheral/overseas states
    let make_world = |seed: u64| {
        let mut st = SimState::new(ns, nc, seed);
        for c in 0..nc {
            let base = c * 5;
            st.country_capital_state[c] = base as u16;
            st.country_treasury[c] = 20_000.0;
            for k in 0..5 {
                let s = base + k;
                st.state_owner[s] = c as i32;
                st.state_initial_owner[s] = c as i32;
                st.state_pop_total[s] = 150_000.0;
                st.state_gdp[s] = 500.0;
                st.bld_level[SimState::bld_idx(s, BLD_GRAIN_FARM)] = 2.0;
                st.bld_level[SimState::bld_idx(s, BLD_TIMBER_CAMP)] = 1.0;
                st.bld_level[SimState::bld_idx(s, BLD_ROAD_DEPOT)] = 1.0;
                for p in 0..PROFESSION_COUNT {
                    st.pop_count[SimState::pop_idx(s, p)] = 12_500.0;
                }
            }
            // Connect capital to state 1 by land; states 2,3,4 form a disconnected overseas cluster (3 states!)
            st.edges.push(GraphEdge {
                from: base as u16,
                to: (base + 1) as u16,
                distance_km: 120.0,
                terrain_mult: 1.0,
                kind: EdgeKind::Land,
            });
            st.edges.push(GraphEdge {
                from: base as u16,
                to: (base + 2) as u16,
                distance_km: 2400.0,
                terrain_mult: 1.0,
                kind: EdgeKind::Sea,
            });
            st.edges.push(GraphEdge {
                from: (base + 2) as u16,
                to: (base + 3) as u16,
                distance_km: 180.0,
                terrain_mult: 1.0,
                kind: EdgeKind::Land,
            });
            st.edges.push(GraphEdge {
                from: (base + 3) as u16,
                to: (base + 4) as u16,
                distance_km: 190.0,
                terrain_mult: 1.0,
                kind: EdgeKind::Land,
            });
        }
        st.rebuild_adjacency();
        economy::recompute_aggregates(&mut st);
        st
    };

    let mut st = make_world(1667);
    let parent_id = 300usize; // High-ID non-European polity!
    let p_base = parent_id * 5;

    // 1. Symmetric overseas cluster detection finds the 3-state overseas cluster cleanly
    let clusters = daughters::detect_overseas_clusters(&st, parent_id);
    assert_eq!(clusters.len(), 1, "Expected 1 overseas cluster of 3 states");
    assert_eq!(clusters[0].state_ids.len(), 3);
    assert!(clusters[0].disconnected_from_capital);

    // 2. Reject invalid attempts (capital state, wrong owner, last state)
    assert!(daughters::spawn_daughter_country(&mut st, parent_id, &[p_base], 1, None).is_err());
    assert!(daughters::spawn_daughter_country(&mut st, parent_id, &[0], 1, None).is_err());
    assert!(daughters::spawn_daughter_country(&mut st, parent_id, &[p_base + 1, p_base + 2, p_base + 3, p_base + 4], 1, None).is_ok() == true); // parent still retains capital!

    // Fresh world for clean lifecycle test
    let mut st = make_world(1667);
    let c_states = vec![p_base + 2, p_base + 3, p_base + 4];
    let child_id = daughters::spawn_daughter_country(
        &mut st,
        parent_id,
        &c_states,
        daughters::TIER_CHARTER_COMPANY,
        Some("Pacific Trade Company"),
    )
    .expect("spawn daughter");
    assert_eq!(child_id, 398);
    assert_eq!(st.n_countries, 399);
    daughters::assert_country_array_lengths(&st);

    // Verify ownership & diplomacy links
    for &s in &c_states {
        assert_eq!(st.state_owner[s], child_id as i32);
    }
    assert_eq!(st.state_owner[p_base], parent_id as i32);
    assert_eq!(st.daughters.len(), 1);
    assert_eq!(st.daughters[0].name, "Pacific Trade Company");
    assert!(st.agreements.iter().any(|a| {
        a.active && a.kind == AgreementKind::CustomsUnion
            && a.country_a == parent_id as u16 && a.country_b == child_id
    }));

    // 3. Weekly tick transfers tribute from child -> parent & raises liberty desire
    let p_treas_before = st.country_treasury[parent_id];
    let c_treas_before = st.country_treasury[child_id as usize];
    let lib_before = st.daughters[0].liberty_desire;
    st.country_income[child_id as usize] = 1_000.0;
    daughters::tick_daughters_week(&mut st);
    assert!(
        st.country_treasury[parent_id] > p_treas_before + 200.0,
        "Parent should receive 30% tribute from Charter Company"
    );
    assert!(
        st.country_treasury[child_id as usize] < c_treas_before - 200.0,
        "Child should pay 30% tribute to Parent"
    );
    assert!(
        st.daughters[0].liberty_desire > lib_before,
        "Charter Company liberty desire should drift upward"
    );

    // 4. Save/Load roundtrip with V9D2 growing a fresh 398-country state -> 399!
    let saved = engine::save_full_bytes(&st);
    let v9u2_pos = saved.windows(4).rposition(|w| w == b"V9U2").expect("V9U2 present");
    let v9d2_pos = saved.windows(4).rposition(|w| w == b"V9D2").expect("V9D2 present");
    assert!(v9d2_pos > v9u2_pos, "V9D2 must appear strictly after V9U2");

    let mut loaded = make_world(999);
    assert_eq!(loaded.n_countries, 398);
    engine::load_full_bytes(&mut loaded, &saved).expect("load V9D2 into 398-country state");
    assert_eq!(loaded.n_countries, 399);
    daughters::assert_country_array_lengths(&loaded);
    assert_eq!(loaded.daughters.len(), 1);
    assert_eq!(loaded.daughters[0].child_id, child_id);
    assert_eq!(loaded.daughters[0].parent_id, parent_id as u16);
    assert_eq!(loaded.daughters[0].name, "Pacific Trade Company");
    assert_eq!(loaded.state_owner[p_base + 2], child_id as i32);

    // 5. Tier change: Charter Company (0) -> Dominion (2) lowers liberty desire
    let lib_pre_tier = loaded.daughters[0].liberty_desire;
    daughters::set_daughter_tier(&mut loaded, parent_id, child_id as usize, daughters::TIER_DOMINION)
        .expect("change tier to Dominion");
    assert_eq!(loaded.daughters[0].tier, daughters::TIER_DOMINION);
    assert!(loaded.daughters[0].liberty_desire <= lib_pre_tier);

    // 6. JSON view contains child, factors, and no NaN
    let json = daughters::write_daughters_json(&loaded, parent_id);
    assert!(json.contains("Pacific Trade Company"));
    assert!(json.contains("\"tierName\":\"Dominion\""));
    assert!(!json.contains("NaN"));

    // 7. Annex blocked before 52w or when liberty >= 30, succeeds once eligible!
    assert!(daughters::annex_daughter(&mut loaded, parent_id, child_id as usize).is_err());
    loaded.total_weeks = loaded.daughters[0].formed_week + 60;
    loaded.daughters[0].liberty_desire = 45.0;
    assert!(daughters::annex_daughter(&mut loaded, parent_id, child_id as usize).is_err());
    loaded.daughters[0].liberty_desire = 20.0;
    daughters::annex_daughter(&mut loaded, parent_id, child_id as usize).expect("annex eligible daughter");
    assert!(!loaded.daughters[0].active);
    for &s in &c_states {
        assert_eq!(loaded.state_owner[s], parent_id as i32);
    }

    // 8. Sustained high liberty triggers Independence War; white peace frees daughter cleanly!
    let mut war_st = make_world(42);
    let cid2 = daughters::spawn_daughter_country(
        &mut war_st,
        parent_id,
        &c_states,
        daughters::TIER_COLONY,
        Some("Rebel Charter"),
    )
    .expect("spawn rebel");
    war_st.daughters[0].liberty_desire = 95.0;
    war_st.daughters[0].high_liberty_weeks = 11;
    daughters::tick_daughters_week(&mut war_st);
    assert!(warfare::are_countries_at_war(&war_st, cid2, parent_id as u16));
    let wid = war_st.wars.iter().find(|w| w.active && w.goal_kind == warfare::GOAL_INDEPENDENCE).expect("indep war").id;
    assert!(warfare::offer_peace(&mut war_st, wid, cid2, true));
    assert!(!war_st.daughters[0].active, "White peace must release daughter cleanly");
    assert_eq!(war_st.daughters[0].tier, daughters::TIER_RELEASE_INDEPENDENT);
    assert_eq!(war_st.state_owner[p_base + 2], cid2 as i32, "Released daughter keeps its states");

    // 9. Backwards compatibility: pre-V9D2 save loads cleanly with empty daughters
    let pre_d2 = &saved[..v9d2_pos];
    let mut legacy = make_world(123);
    engine::load_full_bytes(&mut legacy, pre_d2).expect("pre-V9D2 load");
    assert!(legacy.daughters.is_empty());
}
