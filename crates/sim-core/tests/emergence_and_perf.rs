//! Integration tests verifying:
//! 1. Zero-hardcoding emergence (identical starts diverge purely via laws/infra/schools/taxes)
//! 2. 270-year full Europe benchmark (1667 -> 1936, 14,040 weekly ticks, stability + perf)
//! 3. Warfare logistics (contiguous theaters, supply starvation, peace execution)
//! 4. Determinism & save/load round-trip

use std::collections::HashMap;
use std::fs;
use std::time::Instant;

use sim_core::catalog::{
    BLD_ADMIN_CENTER, BLD_ARMS_FOUNDRY, BLD_BANK_EXCHANGE, BLD_BARRACKS, BLD_COAL_MINE,
    BLD_FIBER_ESTATE, BLD_GRAIN_FARM, BLD_IRON_MINE, BLD_PAPER_MILL, BLD_PORT_DOCK,
    BLD_PRESS_HOSPITAL, BLD_ROAD_DEPOT, BLD_STEEL_FOUNDRY, BLD_TEXTILE_MILL, BLD_TIMBER_CAMP,
    BLD_TOOL_WORKS, BLD_TRADE_COMPANY, BLD_UNIVERSITY, BLD_URBAN_MARKET, BLD_WAREHOUSE,
    GOODS, GOOD_ARMS, GOOD_COUNT, GOOD_GRAIN, PROFESSION_COUNT,
};
use sim_core::engine;
use sim_core::leaders;
use sim_core::state::{EdgeKind, GraphEdge, Leader, SimState, TradeRoute};
use sim_core::warfare;

// -----------------------------------------------------------------------------
// Minimal zero-dependency JSON parser for `public/maps/europe-graph.json`
// -----------------------------------------------------------------------------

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
        self.pos += 1; // '{'
        let mut map = HashMap::new();
        loop {
            if self.peek() == b'}' {
                self.pos += 1;
                break;
            }
            let key = self.parse_str();
            self.skip_ws();
            self.pos += 1; // ':'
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
        self.pos += 1; // '['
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
        self.pos += 1; // '"'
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
                    b'u' if self.pos + 4 <= self.bytes.len() => {
                        let hex = std::str::from_utf8(&self.bytes[self.pos..self.pos + 4]).unwrap_or("003f");
                        self.pos += 4;
                        if let Ok(code) = u32::from_str_radix(hex, 16) {
                            if let Some(ch) = char::from_u32(code) {
                                out.push(ch);
                            }
                        }
                    }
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
        let s = std::str::from_utf8(&self.bytes[start..self.pos]).unwrap_or("0");
        s.parse::<f64>().unwrap_or(0.0)
    }
}

// -----------------------------------------------------------------------------
// Shared test helpers
// -----------------------------------------------------------------------------

fn seed_default_pops(st: &mut SimState, state_id: usize, total: f32, lit: f32) {
    // Realistic 1667 European occupational mix across all 12 fixed slots.
    const SHARES: [f32; PROFESSION_COUNT] = [
        0.012, // 0 Aristocrats
        0.008, // 1 Capitalists
        0.025, // 2 Merchants
        0.015, // 3 Bureaucrats
        0.010, // 4 Academics & Engineers
        0.018, // 5 Clergy
        0.032, // 6 Officers & Soldiers
        0.090, // 7 Artisans
        0.030, // 8 Clerks
        0.040, // 9 Machinists
        0.470, // 10 Farmers & Peasants
        0.250, // 11 Laborers
    ];
    st.state_pop_total[state_id] = total;
    st.state_avg_lit[state_id] = lit;
    st.state_avg_sol[state_id] = 9.0;
    for p in 0..PROFESSION_COUNT {
        let idx = SimState::pop_idx(state_id, p);
        st.pop_count[idx] = total * SHARES[p];
        let drift = sim_core::catalog::PROFESSIONS[p].literacy_drift;
        st.pop_literacy[idx] = (lit * (0.6 + 0.8 * drift)).clamp(0.05, 0.95);
        st.pop_sol[idx] = 8.0 + sim_core::catalog::PROFESSIONS[p].stratum as f32 * 3.0;
        st.pop_wage[idx] = sim_core::catalog::PROFESSIONS[p].base_wage;
        st.pop_wealth[idx] = 10.0 + sim_core::catalog::PROFESSIONS[p].stratum as f32 * 18.0;
        st.pop_unrest[idx] = 0.06;
    }
}

fn load_europe_sim_state_with_keys(seed: u64) -> (SimState, HashMap<String, u16>) {
    let path = concat!(env!("CARGO_MANIFEST_DIR"), "/../../public/maps/europe-graph.json");
    let raw = fs::read_to_string(path).expect("read public/maps/europe-graph.json");
    let root = JsonParser::new(&raw).parse();
    let states_json = root.get("states").expect("states array").as_arr();
    let edges_json = root.get("edges").expect("edges array").as_arr();

    let mut country_key_to_id: HashMap<String, u16> = HashMap::new();
    let mut country_order: Vec<String> = Vec::new();
    for s in states_json {
        let key = s.get("initialCountryId").and_then(|v| v.as_str()).unwrap_or("unknown").to_string();
        if !country_key_to_id.contains_key(&key) {
            let id = country_order.len() as u16;
            country_key_to_id.insert(key.clone(), id);
            country_order.push(key);
        }
    }

    let n_states = states_json.len();
    let n_countries = country_order.len();
    let mut st = SimState::new(n_states, n_countries, seed);

    let mut country_capital_assigned = vec![false; n_countries];
    for s in states_json {
        let id = s.get("id").unwrap().as_u64() as usize;
        let owner_key = s.get("initialCountryId").and_then(|v| v.as_str()).unwrap_or("unknown");
        let owner = *country_key_to_id.get(owner_key).unwrap();
        st.state_owner[id] = owner as i32;
        st.state_initial_owner[id] = owner as i32;
        if !country_capital_assigned[owner as usize] {
            st.country_capital_state[owner as usize] = id as u16;
            country_capital_assigned[owner as usize] = true;
        }
        st.state_terrain[id] = match s.get("terrain").and_then(|v| v.as_str()).unwrap_or("plains") {
            "hills" => 1,
            "mountains" => 2,
            "marsh" => 3,
            "forest" => 4,
            "steppe" => 5,
            _ => 0,
        };
        st.state_coastal[id] = if s.get("coastal").map(|v| v.as_bool()).unwrap_or(false) { 1 } else { 0 };
        st.state_harbor[id] = s.get("harborQuality").map(|v| v.as_f32()).unwrap_or(0.0);
        st.state_river[id] = if s.get("riverId").and_then(|v| v.as_str()).is_some() { 1 } else { 0 };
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

        // Universal starter endowments based strictly on local geography/resources.
        st.bld_level[SimState::bld_idx(id, BLD_GRAIN_FARM)] = (st.state_res_caps[id * 6] * 0.4).clamp(1.0, 4.0);
        st.bld_level[SimState::bld_idx(id, BLD_TIMBER_CAMP)] = (st.state_res_caps[id * 6 + 1] * 0.3).clamp(1.0, 3.0);
        st.bld_level[SimState::bld_idx(id, BLD_FIBER_ESTATE)] = (st.state_res_caps[id * 6 + 4] * 0.25).clamp(0.0, 2.0);
        if st.state_res_caps[id * 6 + 2] >= 3.0 {
            st.bld_level[SimState::bld_idx(id, BLD_COAL_MINE)] = 1.0;
        }
        if st.state_res_caps[id * 6 + 3] >= 3.0 {
            st.bld_level[SimState::bld_idx(id, BLD_IRON_MINE)] = 1.0;
        }
        if is_city_state {
            st.bld_level[SimState::bld_idx(id, BLD_URBAN_MARKET)] = 2.0;
            st.bld_level[SimState::bld_idx(id, BLD_WAREHOUSE)] = 2.0;
            st.bld_level[SimState::bld_idx(id, BLD_BANK_EXCHANGE)] = 2.0;
            st.bld_level[SimState::bld_idx(id, BLD_TRADE_COMPANY)] = 2.0;
            st.bld_level[SimState::bld_idx(id, BLD_ROAD_DEPOT)] = 2.0;
            if st.state_coastal[id] == 1 {
                st.bld_level[SimState::bld_idx(id, BLD_PORT_DOCK)] = 3.0;
            }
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

    // Seed initial countries with balanced universal laws, treasuries, and leaders.
    for c in 0..n_countries {
        st.country_treasury[c] = 2800.0;
        st.country_tax_rate[c] = 0.22;
        st.country_tariff_level[c] = 0.14;
        st.country_laws[SimState::law_idx(c, 0)] = 2;
        st.country_laws[SimState::law_idx(c, 1)] = 1;
        st.country_laws[SimState::law_idx(c, 2)] = 1;
        st.country_laws[SimState::law_idx(c, 3)] = 1;
        st.country_laws[SimState::law_idx(c, 4)] = 2;
        st.country_laws[SimState::law_idx(c, 5)] = 1;
        st.country_laws[SimState::law_idx(c, 6)] = 1;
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
    sim_core::economy::seed_initial_building_ownership(&mut st);

    // Seed a modest set of initial cross-border trade routes between neighbors.
    for c in 0..n_countries {
        let partner = (c + 1) % n_countries;
        let good = (c % 6) as u8;
        let rid = st.alloc_id();
        st.trade_routes.push(TradeRoute {
            id: rid,
            from_country: c as u16,
            to_country: partner as u16,
            good_id: good,
            volume: 6.0,
            profit: 0.0,
            tariff_paid: 0.0,
            active: true,
            embargoed: false,
        });
    }

    (st, country_key_to_id)
}

fn load_europe_sim_state(seed: u64) -> SimState {
    load_europe_sim_state_with_keys(seed).0
}

fn avg_cabinet_skill(st: &SimState, country_id: usize) -> f32 {
    let mut sum = 0.0f32;
    let mut cnt = 0.0f32;
    for &lid in &st.country_cabinet[country_id] {
        if lid < 0 {
            continue;
        }
        if let Some(l) = st.leaders.iter().find(|x| x.id == lid as u32 && x.alive) {
            sum += (l.admin as f32 + l.econ as f32 + l.diplo as f32 + l.military as f32) * 0.25;
            cnt += 1.0;
        }
    }
    if cnt > 0.0 { sum / cnt } else { 0.0 }
}

fn country_trade_volume(st: &SimState, country_id: usize) -> f32 {
    let mut vol = 0.0f32;
    for g in 0..GOOD_COUNT {
        let idx = SimState::mkt_idx(country_id, g);
        vol += st.mkt_imported[idx] + st.mkt_exported[idx];
    }
    if vol == 0.0 {
        for r in &st.trade_routes {
            if r.active && !r.embargoed && (r.from_country as usize == country_id || r.to_country as usize == country_id) {
                vol += r.volume;
            }
        }
    }
    vol
}

fn assert_state_finite_and_bounded(st: &SimState, context: &str) {
    for c in 0..st.n_countries {
        assert!(st.country_gdp[c].is_finite(), "{context}: country {c} GDP not finite: {}", st.country_gdp[c]);
        assert!(st.country_treasury[c].is_finite(), "{context}: country {c} treasury not finite: {}", st.country_treasury[c]);
        assert!(st.country_pop[c].is_finite() && st.country_pop[c] > 0.0, "{context}: country {c} pop invalid: {}", st.country_pop[c]);
        assert!(st.country_sol[c].is_finite(), "{context}: country {c} SoL not finite: {}", st.country_sol[c]);
        assert!(st.country_literacy[c].is_finite(), "{context}: country {c} lit not finite: {}", st.country_literacy[c]);
        for g in 0..GOOD_COUNT {
            let p = st.mkt_price[SimState::mkt_idx(c, g)];
            let base = GOODS[g].base_price;
            let lo = 0.25 * base - 1e-3;
            let hi = 1.75 * base + 1e-3;
            assert!(
                p.is_finite() && p >= lo && p <= hi,
                "{context}: country {c} good {g} ({}) price {p} out of [{lo}, {hi}]",
                GOODS[g].key
            );
        }
    }
    for s in 0..st.n_states {
        assert!(st.state_gdp[s].is_finite(), "{context}: state {s} GDP not finite");
        assert!(st.state_pop_total[s].is_finite() && st.state_pop_total[s] >= 0.0, "{context}: state {s} pop invalid");
        assert!(st.state_avg_sol[s].is_finite(), "{context}: state {s} SoL not finite");
        assert!(st.state_avg_lit[s].is_finite(), "{context}: state {s} lit not finite");
        assert!(st.state_market_access[s].is_finite(), "{context}: state {s} market_access not finite");
    }
    for &cnt in &st.pop_count {
        assert!(cnt.is_finite() && cnt >= 0.0, "{context}: pop_count invalid: {cnt}");
    }
}

// -----------------------------------------------------------------------------
// 1. Zero-Hardcoding Emergence Test
// -----------------------------------------------------------------------------

#[test]
fn zero_hardcoding_emergence_test() {
    // 6 states: Country 0 (A: states 0,1), Country 1 (B: states 2,3), Country 2 (Neutral Partner: states 4,5)
    let mut st = SimState::new(6, 3, 166701);

    for c in 0..3 {
        st.country_capital_state[c] = (c * 2) as u16;
        st.country_treasury[c] = 4000.0;
        for s_off in 0..2 {
            let sid = c * 2 + s_off;
            st.state_owner[sid] = c as i32;
            st.state_initial_owner[sid] = c as i32;
            st.state_terrain[sid] = 0;
            st.state_coastal[sid] = if s_off == 0 { 1 } else { 0 };
            st.state_harbor[sid] = if s_off == 0 { 0.90 } else { 0.0 };
            st.state_river[sid] = 1;
            st.state_area_km2[sid] = 18_000.0;
            st.state_res_caps[sid * 6] = 8.0;
            st.state_res_caps[sid * 6 + 1] = 6.0;
            st.state_res_caps[sid * 6 + 2] = 4.0;
            st.state_res_caps[sid * 6 + 3] = 4.0;
            st.state_res_caps[sid * 6 + 4] = 6.0;
            st.state_res_caps[sid * 6 + 5] = 0.0;
            seed_default_pops(&mut st, sid, 250_000.0, 0.30);

            // Identical baseline physical capital
            st.bld_level[SimState::bld_idx(sid, BLD_GRAIN_FARM)] = 3.0;
            st.bld_level[SimState::bld_idx(sid, BLD_TIMBER_CAMP)] = 2.0;
            st.bld_level[SimState::bld_idx(sid, BLD_FIBER_ESTATE)] = 2.0;
            st.bld_level[SimState::bld_idx(sid, BLD_TEXTILE_MILL)] = 2.0;
            st.bld_level[SimState::bld_idx(sid, BLD_TOOL_WORKS)] = 1.0;
            st.bld_level[SimState::bld_idx(sid, BLD_URBAN_MARKET)] = 1.0;
            st.bld_level[SimState::bld_idx(sid, BLD_ADMIN_CENTER)] = 1.0;
        }
    }

    // Identical geographic topology: each country connects its 2 states and reaches Neutral Partner C (state 4) via sea & land.
    st.edges = vec![
        GraphEdge { from: 0, to: 1, distance_km: 120.0, terrain_mult: 0.85, kind: EdgeKind::River },
        GraphEdge { from: 2, to: 3, distance_km: 120.0, terrain_mult: 0.85, kind: EdgeKind::River },
        GraphEdge { from: 4, to: 5, distance_km: 120.0, terrain_mult: 0.85, kind: EdgeKind::River },
        GraphEdge { from: 0, to: 4, distance_km: 260.0, terrain_mult: 0.58, kind: EdgeKind::Sea },
        GraphEdge { from: 2, to: 4, distance_km: 260.0, terrain_mult: 0.58, kind: EdgeKind::Sea },
        GraphEdge { from: 1, to: 5, distance_km: 260.0, terrain_mult: 1.00, kind: EdgeKind::Land },
        GraphEdge { from: 3, to: 5, distance_km: 260.0, terrain_mult: 1.00, kind: EdgeKind::Land },
    ];
    st.rebuild_adjacency();

    // Neutral partner C supplies cheap grain & wood and buys textiles
    st.bld_level[SimState::bld_idx(4, BLD_PORT_DOCK)] = 3.0;
    st.bld_level[SimState::bld_idx(4, BLD_GRAIN_FARM)] = 6.0;
    st.bld_level[SimState::bld_idx(4, BLD_TIMBER_CAMP)] = 5.0;
    st.bld_level[SimState::bld_idx(4, BLD_COAL_MINE)] = 4.0;
    st.bld_level[SimState::bld_idx(4, BLD_IRON_MINE)] = 4.0;
    st.bld_level[SimState::bld_idx(5, BLD_TRADE_COMPANY)] = 2.0;
    st.country_tariff_level[2] = 0.05;

    // Country A (0): Reformist investor — Ports, Roads, Schools/Universities, Meritocracy, balanced taxes
    st.bld_level[SimState::bld_idx(0, BLD_PORT_DOCK)] = 4.0;
    st.bld_level[SimState::bld_idx(0, BLD_ROAD_DEPOT)] = 4.0;
    st.bld_level[SimState::bld_idx(1, BLD_ROAD_DEPOT)] = 3.0;
    st.bld_level[SimState::bld_idx(0, BLD_UNIVERSITY)] = 3.0;
    st.bld_level[SimState::bld_idx(1, BLD_UNIVERSITY)] = 2.0;
    st.bld_level[SimState::bld_idx(0, BLD_PRESS_HOSPITAL)] = 3.0;
    st.bld_level[SimState::bld_idx(0, BLD_TRADE_COMPANY)] = 3.0;
    st.bld_level[SimState::bld_idx(0, BLD_BANK_EXCHANGE)] = 2.0;
    st.bld_level[SimState::bld_idx(0, BLD_ADMIN_CENTER)] = 3.0;
    st.country_laws[SimState::law_idx(0, 0)] = 3; // Parliamentary/Merchant Republic
    st.country_laws[SimState::law_idx(0, 2)] = 3; // Laissez-Faire / open capital
    st.country_laws[SimState::law_idx(0, 3)] = 3; // Free Trade
    st.country_laws[SimState::law_idx(0, 5)] = 3; // Meritocratic Appointed Bureaucracy
    st.country_laws[SimState::law_idx(0, 6)] = 2; // Basic Labor protections
    st.country_tax_rate[0] = 0.18;
    st.country_tariff_level[0] = 0.06;

    // Country B (1): Hereditary extractive stagnator — high taxes, high tariffs, no ports/roads/schools
    st.country_laws[SimState::law_idx(1, 0)] = 0; // Absolutism
    st.country_laws[SimState::law_idx(1, 2)] = 0; // Traditionalism
    st.country_laws[SimState::law_idx(1, 3)] = 0; // Isolationism/Mercantilism
    st.country_laws[SimState::law_idx(1, 5)] = 0; // Hereditary Bureaucracy
    st.country_laws[SimState::law_idx(1, 6)] = 0; // Serfdom/Unregulated
    st.country_tax_rate[1] = 0.44;
    st.country_tariff_level[1] = 0.42;

    // Symmetric starting cabinet leaders (both start with identical mediocre 5/5/5/5 leaders)
    for c in 0..3 {
        for role in 0..5u8 {
            let lid = st.alloc_id();
            st.leaders.push(Leader {
                id: lid,
                name_seed: lid,
                assigned_country: c as i16,
                role,
                ig_id: role % 8,
                ideology_id: role % 12,
                personal_ideology: role % 12,
                age: 50,
                admin: 5,
                econ: 5,
                diplo: 5,
                military: 5,
                loyalty: 0.75,
                trait_flags: 0,
                alive: true,
            });
            st.country_cabinet[c][role as usize] = lid as i32;
        }
    }
    // Meritocracy enables A to organically grow/attract higher-skill leaders over yearly turnover.
    leaders::seed_talent_pool(&mut st, 20);

    // Symmetric trade routes with Neutral Partner C
    for &c in &[0u16, 1u16] {
        for &(good, export) in &[(10u8, true), (0u8, false), (2u8, false), (3u8, false)] {
            let rid = st.alloc_id();
            st.trade_routes.push(TradeRoute {
                id: rid,
                from_country: if export { c } else { 2 },
                to_country: if export { 2 } else { c },
                good_id: good,
                volume: 10.0,
                profit: 0.0,
                tariff_paid: 0.0,
                active: true,
                embargoed: false,
            });
        }
    }

    // Run 150 weekly ticks (~3 years)
    for _ in 0..150 {
        engine::step_week(&mut st);
    }

    assert_state_finite_and_bounded(&st, "emergence");

    let gdp_a = st.country_gdp[0];
    let gdp_b = st.country_gdp[1];
    let trade_a = country_trade_volume(&st, 0);
    let trade_b = country_trade_volume(&st, 1);
    let skill_a = avg_cabinet_skill(&st, 0);
    let skill_b = avg_cabinet_skill(&st, 1);
    let lit_a = st.country_literacy[0];
    let lit_b = st.country_literacy[1];
    let sol_a = st.country_sol[0];
    let sol_b = st.country_sol[1];

    println!(
        "[emergence 150w] A vs B | GDP: {gdp_a:.1} vs {gdp_b:.1} | Trade: {trade_a:.1} vs {trade_b:.1} | LeaderSkill: {skill_a:.2} vs {skill_b:.2} | Lit: {lit_a:.4} vs {lit_b:.4} | SoL: {sol_a:.2} vs {sol_b:.2}"
    );

    assert!(gdp_a > gdp_b, "Country A GDP ({gdp_a}) should exceed Country B GDP ({gdp_b})");
    assert!(trade_a > trade_b, "Country A trade ({trade_a}) should exceed Country B trade ({trade_b})");
    assert!(skill_a > skill_b, "Country A avg leader skill ({skill_a}) should exceed Country B ({skill_b})");
    assert!(lit_a > lit_b, "Country A literacy ({lit_a}) should exceed Country B ({lit_b})");
    assert!(sol_a > sol_b, "Country A SoL ({sol_a}) should exceed Country B ({sol_b})");
}

// -----------------------------------------------------------------------------
// 2. 270-Year Europe Speed & Stability Benchmark (1667 -> 1936, 14,040 weeks)
// -----------------------------------------------------------------------------

#[test]
fn europe_270_year_benchmark_1667_to_1936() {
    let mut st = load_europe_sim_state(1667);
    assert!(st.n_states >= 260 && st.n_states <= 360, "expected v3 260..=360 European states, got {}", st.n_states);
    assert!(st.n_countries >= 27, "expected v3 28 European polities, got {}", st.n_countries);
    assert!(st.edges.len() >= 600, "expected connected v3 Europe graph, got {} edges", st.edges.len());

    let total_weeks = 14_040usize; // 270 years * 52 weeks
    let sample_window = 104usize; // 2 years

    let start_all = Instant::now();
    let mut early_elapsed_ns = 0u128;
    let mut late_elapsed_ns = 0u128;

    for w in 0..total_weeks {
        let t0 = if w < sample_window || w >= total_weeks - sample_window {
            Some(Instant::now())
        } else {
            None
        };

        engine::step_week(&mut st);

        if let Some(t) = t0 {
            let dt = t.elapsed().as_nanos();
            if w < sample_window {
                early_elapsed_ns += dt;
            } else {
                late_elapsed_ns += dt;
            }
        }

        if w % 520 == 519 {
            assert_state_finite_and_bounded(&st, &format!("week {}", w + 1));
        }
    }

    let total_ms = start_all.elapsed().as_secs_f64() * 1000.0;
    let overall_ms = total_ms / total_weeks as f64;
    let early_ms = (early_elapsed_ns as f64 / 1_000_000.0) / sample_window as f64;
    let late_ms = (late_elapsed_ns as f64 / 1_000_000.0) / sample_window as f64;
    let ratio = if early_ms > 1e-6 { late_ms / early_ms } else { 1.0 };

    assert_state_finite_and_bounded(&st, "final 1936");

    let total_pop: f32 = st.country_pop.iter().sum();
    let total_gdp: f32 = st.country_gdp.iter().sum();
    let max_tech_1936 = st.country_tech_level.iter().copied().max().unwrap_or(0);
    assert!(total_pop > 1_000_000.0, "total European population collapsed: {total_pop}");
    assert!(total_gdp > 100.0, "total European GDP collapsed: {total_gdp}");
    assert!(max_tech_1936 >= 5, "expected leading 1936 nation to reach Era 5-6, got Era {max_tech_1936}");

    println!(
        "[benchmark 1667->1936 ({}w, {} states, {} countries, {} edges)] total={total_ms:.1} ms | overall={overall_ms:.4} ms/wk | 1667-1668={early_ms:.4} ms/wk | 1934-1935={late_ms:.4} ms/wk | ratio={ratio:.2}x | total_pop={total_pop:.0} | total_gdp={total_gdp:.1} | max_tech={max_tech_1936}",
        total_weeks,
        st.n_states,
        st.n_countries,
        st.edges.len(),
    );

    assert!(overall_ms < 1.0, "overall mean tick {overall_ms:.4} ms/wk exceeded 1.0 ms/wk budget");
    assert!(
        late_ms <= early_ms * 1.3 + 0.02,
        "late-game tick ({late_ms:.4} ms/wk) exceeded 1.3x early-game tick ({early_ms:.4} ms/wk), ratio={ratio:.2}x"
    );
}

// -----------------------------------------------------------------------------
// 3. Warfare Logistics Test (Theaters, Supply Starvation, Peace Resolution)
// -----------------------------------------------------------------------------

#[test]
fn warfare_logistics_supply_and_peace_test() {
    fn build_war_fixture(supplied: bool) -> SimState {
        // 6 states: Country 0 (states 0,1,2) vs Country 1 (states 3,4,5)
        // Contiguous 2-state border: (1 <-> 3) and (2 <-> 4)
        let mut st = SimState::new(6, 2, 777);
        for c in 0..2 {
            st.country_capital_state[c] = if c == 0 { 0 } else { 5 };
            st.country_treasury[c] = if supplied { 5000.0 } else { -1000.0 };
            for s_off in 0..3 {
                let sid = c * 3 + s_off;
                st.state_owner[sid] = c as i32;
                st.state_initial_owner[sid] = c as i32;
                st.state_terrain[sid] = 0;
                st.state_coastal[sid] = 0;
                st.state_harbor[sid] = 0.0;
                st.state_river[sid] = 0;
                seed_default_pops(&mut st, sid, 220_000.0, 0.30);
                st.bld_level[SimState::bld_idx(sid, BLD_GRAIN_FARM)] = if supplied || c == 1 { 4.0 } else { 0.0 };
                st.bld_level[SimState::bld_idx(sid, BLD_IRON_MINE)] = if supplied || c == 1 { 3.0 } else { 0.0 };
                st.bld_level[SimState::bld_idx(sid, BLD_TIMBER_CAMP)] = if supplied || c == 1 { 3.0 } else { 0.0 };
                st.bld_level[SimState::bld_idx(sid, BLD_BARRACKS)] = 3.0;
                st.bld_level[SimState::bld_idx(sid, BLD_ARMS_FOUNDRY)] = if supplied || c == 1 { 3.0 } else { 0.0 };
                st.bld_level[SimState::bld_idx(sid, BLD_ROAD_DEPOT)] = if supplied || c == 1 { 4.0 } else { 0.0 };
                st.state_market_access[sid] = if supplied || c == 1 { 0.95 } else { 0.12 };
            }
        }
        // Starve Country 0's arms & grain stockpiles when !supplied
        if !supplied {
            st.mkt_stockpile[SimState::mkt_idx(0, GOOD_ARMS)] = 0.0;
            st.mkt_stockpile[SimState::mkt_idx(0, GOOD_GRAIN)] = 0.0;
            st.country_military_scale[0] = 0.1;
        } else {
            st.mkt_stockpile[SimState::mkt_idx(0, GOOD_ARMS)] = 500.0;
            st.mkt_stockpile[SimState::mkt_idx(0, GOOD_GRAIN)] = 500.0;
            st.country_military_scale[0] = 1.5;
        }
        st.mkt_stockpile[SimState::mkt_idx(1, GOOD_ARMS)] = 300.0;
        st.mkt_stockpile[SimState::mkt_idx(1, GOOD_GRAIN)] = 300.0;

        st.edges = vec![
            GraphEdge { from: 0, to: 1, distance_km: 100.0, terrain_mult: 1.0, kind: EdgeKind::Land },
            GraphEdge { from: 0, to: 2, distance_km: 100.0, terrain_mult: 1.0, kind: EdgeKind::Land },
            GraphEdge { from: 1, to: 2, distance_km: 90.0, terrain_mult: 1.0, kind: EdgeKind::Land },
            GraphEdge { from: 3, to: 4, distance_km: 90.0, terrain_mult: 1.0, kind: EdgeKind::Land },
            GraphEdge { from: 3, to: 5, distance_km: 100.0, terrain_mult: 1.0, kind: EdgeKind::Land },
            GraphEdge { from: 4, to: 5, distance_km: 100.0, terrain_mult: 1.0, kind: EdgeKind::Land },
            // Contiguous shared border
            GraphEdge { from: 1, to: 3, distance_km: 80.0, terrain_mult: 1.0, kind: EdgeKind::Land },
            GraphEdge { from: 2, to: 4, distance_km: 80.0, terrain_mult: 1.0, kind: EdgeKind::Land },
        ];
        st.rebuild_adjacency();

        for c in 0..2 {
            let lid = st.alloc_id();
            st.leaders.push(Leader {
                id: lid,
                name_seed: lid,
                assigned_country: c as i16,
                role: 3, // marshal
                ig_id: 6,
                ideology_id: 7,
                personal_ideology: 7,
                age: 40,
                admin: 6,
                econ: 5,
                diplo: 5,
                military: 7,
                loyalty: 0.9,
                trait_flags: 0,
                alive: true,
            });
            st.country_cabinet[c][3] = lid as i32;
        }
        st
    }

    let mut st_supplied = build_war_fixture(true);
    let mut st_starved = build_war_fixture(false);

    let war_s = warfare::declare_war(&mut st_supplied, 0, 1, 0, 3).expect("declare war supplied");
    let war_x = warfare::declare_war(&mut st_starved, 0, 1, 0, 3).expect("declare war starved");

    // Clean non-splintered theater formation for contiguous border
    let active_theaters_s = st_supplied.theaters.iter().filter(|t| t.active).count();
    assert!(
        active_theaters_s >= 1 && active_theaters_s <= 2,
        "expected clean non-splintered theater(s), got {active_theaters_s}"
    );

    // Advance 16 weeks of war
    for _ in 0..16 {
        engine::step_week(&mut st_supplied);
        engine::step_week(&mut st_starved);
    }

    let th_s = st_supplied.theaters.iter().find(|t| t.war_id == war_s).expect("supplied theater");
    let th_x = st_starved.theaters.iter().find(|t| t.war_id == war_x).expect("starved theater");

    println!(
        "[warfare 16w] supplied(sup={:.2}, str={:.2}, front={:.2}) vs starved(sup={:.2}, str={:.2}, front={:.2})",
        th_s.attacker_supply, th_s.attacker_strength, th_s.front_progress,
        th_x.attacker_supply, th_x.attacker_strength, th_x.front_progress,
    );

    assert!(
        th_s.attacker_supply > th_x.attacker_supply || th_s.attacker_strength > th_x.attacker_strength,
        "supply starvation should reduce combat effectiveness"
    );

    // Test enforced peace goal transfer (state cession of state 3 to attacker 0)
    if let Some(w) = st_supplied.wars.iter_mut().find(|w| w.id == war_s) {
        w.war_support_b = 0.0;
        w.war_support_a = 1.0;
    }
    if let Some(t) = st_supplied.theaters.iter_mut().find(|t| t.war_id == war_s) {
        t.front_progress = 85.0;
    }
    let peace_ok = warfare::offer_peace(&mut st_supplied, war_s, 0, false);
    assert!(peace_ok, "enforced peace should succeed");
    assert!(
        !st_supplied.wars.iter().find(|w| w.id == war_s).unwrap().active,
        "war should be inactive after peace"
    );
    assert_eq!(
        st_supplied.state_owner[3], 0,
        "enforced state cession goal should transfer state 3 to attacker 0"
    );
}

// -----------------------------------------------------------------------------
// 4. Determinism & Save/Load Round-Trip Test
// -----------------------------------------------------------------------------

#[test]
fn determinism_and_save_load_roundtrip() {
    let mut run_a = load_europe_sim_state(2026);
    let mut run_b = load_europe_sim_state(2026);

    for _ in 0..30 {
        engine::step_week(&mut run_a);
        engine::step_week(&mut run_b);
    }

    // Two identical seeds must match bit-for-bit
    assert_eq!(run_a.total_weeks, run_b.total_weeks);
    assert_eq!(run_a.country_gdp, run_b.country_gdp);
    assert_eq!(run_a.country_treasury, run_b.country_treasury);
    assert_eq!(run_a.mkt_price, run_b.mkt_price);
    assert_eq!(run_a.state_avg_sol, run_b.state_avg_sol);
    assert_eq!(run_a.state_avg_lit, run_b.state_avg_lit);
    assert_eq!(run_a.state_owner, run_b.state_owner);

    // Full WASM save/load snapshot at week 30, corrupt arrays on run_b, reload, and verify bit-exact match over next 50 weeks
    let saved = engine::save_full_bytes(&run_a);
    run_b.state_owner[0] = 7;
    run_b.country_treasury[0] = -99999.0;
    run_b.bld_level[0] = 99.0;
    run_b.pop_count[0] = 1.0;
    run_b.country_laws[0] = 4;
    run_b.state_control[0] = 0.01;
    run_b.state_proximity[0] = 0.01;
    run_b.total_weeks = 0;

    engine::load_full_bytes(&mut run_b, &saved).expect("load_full_bytes");
    assert_eq!(run_b.total_weeks, 30);
    assert_eq!(run_b.state_owner, run_a.state_owner);
    assert_eq!(run_b.country_treasury, run_a.country_treasury);
    assert_eq!(run_b.bld_level, run_a.bld_level);
    assert_eq!(run_b.pop_count, run_a.pop_count);
    assert_eq!(run_b.country_laws, run_a.country_laws);
    assert_eq!(run_b.state_control, run_a.state_control);
    assert_eq!(run_b.state_proximity, run_a.state_proximity);

    for _ in 0..50 {
        engine::step_week(&mut run_a);
        engine::step_week(&mut run_b);
    }

    assert_eq!(run_a.total_weeks, 80);
    assert_eq!(run_a.total_weeks, run_b.total_weeks);
    assert_eq!(run_a.country_gdp, run_b.country_gdp);
    assert_eq!(run_a.country_treasury, run_b.country_treasury);
    assert_eq!(run_a.mkt_price, run_b.mkt_price);
    assert_eq!(run_a.state_pop_total, run_b.state_pop_total);
    assert_eq!(run_a.state_avg_sol, run_b.state_avg_sol);
    assert_eq!(run_a.state_avg_lit, run_b.state_avg_lit);
    assert_eq!(run_a.state_owner, run_b.state_owner);
    assert_eq!(run_a.country_tech_unlocked, run_b.country_tech_unlocked);
    assert_eq!(run_a.country_active_tech, run_b.country_active_tech);
    assert_eq!(run_a.country_tech_pts, run_b.country_tech_pts);
    assert_eq!(run_a.relations, run_b.relations);
    assert_eq!(run_a.rival_mask, run_b.rival_mask);
    assert_eq!(run_a.history_len, run_b.history_len);
    assert_eq!(run_a.journal_entries.len(), run_b.journal_entries.len());
    assert_eq!(run_a.chronicle.len(), run_b.chronicle.len());
}

// -----------------------------------------------------------------------------
// 5. City-State Organic Viability Test (100w, zero country modifiers)
// -----------------------------------------------------------------------------

#[test]
fn city_state_organic_viability_test() {
    let (mut st, keys) = load_europe_sim_state_with_keys(1667);

    // Ensure every maritime/commercial polity in the test trades universally with neighbors
    for &c_key in &["venice", "genoa", "ragusa", "lucca", "geneva", "hamburg"] {
        let cid = *keys.get(c_key).unwrap_or_else(|| panic!("missing polity {c_key}"));
        let partner = (cid + 5) % (st.n_countries as u16);
        let partner2 = (cid + 9) % (st.n_countries as u16);
        for &(from, to, good) in &[(partner, cid, GOOD_GRAIN as u8), (cid, partner2, 10u8), (cid, partner, 12u8)] {
            let rid = st.alloc_id();
            st.trade_routes.push(TradeRoute {
                id: rid,
                from_country: from,
                to_country: to,
                good_id: good,
                volume: 8.0,
                profit: 0.0,
                tariff_paid: 0.0,
                active: true,
                embargoed: false,
            });
        }
        // Mercantile/open-port universal law posture
        st.country_laws[SimState::law_idx(cid as usize, 3)] = 3; // Free Trade
        st.country_tariff_level[cid as usize] = 0.06;
    }

    for _ in 0..100 {
        engine::step_week(&mut st);
    }

    assert_state_finite_and_bounded(&st, "city-state viability 100w");

    for &c_key in &["venice", "genoa", "ragusa", "lucca", "geneva", "hamburg"] {
        let cid = *keys.get(c_key).unwrap() as usize;
        let cap_state = st.country_capital_state[cid] as usize;
        let gdp_cap = sim_core::economy::state_gdp_per_capita(&st, cap_state);
        let trade_vol = country_trade_volume(&st, cid);
        let sol = st.country_sol[cid];
        let gdp = st.country_gdp[cid];
        println!(
            "[city-state 100w] {c_key}: gdp={gdp:.1} | gdp/cap={gdp_cap:.2} | trade={trade_vol:.1} | sol={sol:.2}"
        );
        assert!(gdp > 0.0 && gdp.is_finite(), "{c_key} GDP collapsed: {gdp}");
        assert!(gdp_cap > 0.1 && gdp_cap.is_finite(), "{c_key} GDP/cap collapsed: {gdp_cap}");
        assert!(trade_vol > 0.0 && trade_vol.is_finite(), "{c_key} trade volume collapsed: {trade_vol}");
        assert!(sol > 1.0 && sol.is_finite(), "{c_key} SoL collapsed: {sol}");
    }
}

// -----------------------------------------------------------------------------
// 6. Tech Pacing & Era-Gated Goods Test (1667 -> 1668)
// -----------------------------------------------------------------------------

// -----------------------------------------------------------------------------
// 6. 3-Branch Tech Tree, Neighbor Spread, Pacing & Era-Gated Goods Test
// -----------------------------------------------------------------------------

#[test]
fn tech_tree_3_branch_and_pacing_test() {
    // Part A: DAG prerequisite enforcement + select_tech across all 3 branches
    let mut dag = SimState::new(3, 3, 555);
    for c in 0..3 {
        dag.country_capital_state[c] = c as u16;
        dag.state_owner[c] = c as i32;
        dag.state_initial_owner[c] = c as i32;
        seed_default_pops(&mut dag, c, 240_000.0, 0.45);
        dag.bld_level[SimState::bld_idx(c, BLD_UNIVERSITY)] = 2.0;
        dag.bld_level[SimState::bld_idx(c, BLD_GRAIN_FARM)] = 3.0;
        dag.bld_level[SimState::bld_idx(c, BLD_PAPER_MILL)] = 2.0;
    }
    // Country 0 borders & trades with Country 1; Country 2 is isolated
    dag.edges = vec![
        GraphEdge { from: 0, to: 1, distance_km: 100.0, terrain_mult: 1.0, kind: EdgeKind::Land },
    ];
    dag.rebuild_adjacency();
    let rid = dag.alloc_id();
    dag.trade_routes.push(TradeRoute {
        id: rid,
        from_country: 0,
        to_country: 1,
        good_id: GOOD_GRAIN as u8,
        volume: 8.0,
        profit: 0.0,
        tariff_paid: 0.0,
        active: true,
        embargoed: false,
    });

    assert!(sim_core::budget::can_research_tech(0, 0));
    assert!(sim_core::budget::can_research_tech(0, 10));
    assert!(sim_core::budget::can_research_tech(0, 20));
    assert!(!sim_core::budget::can_research_tech(0, 1), "tech 1 requires tech 0");
    assert!(!sim_core::budget::select_tech(&mut dag, 0, 1), "must reject locked prereq");
    assert!(sim_core::budget::select_tech(&mut dag, 0, 0), "root tech 0 must be selectable");
    assert_eq!(dag.country_active_tech[0], 0);
    assert!(sim_core::budget::select_tech(&mut dag, 2, 0), "root tech 0 selectable for country 2");

    // Neighbor tech spread: Country 1 already has tech 0 unlocked -> Country 0 researches faster than isolated Country 2
    dag.country_tech_unlocked[1] |= 1u32 << 0;
    assert!(sim_core::budget::can_research_tech(dag.country_tech_unlocked[1], 1));
    assert!(sim_core::budget::select_tech(&mut dag, 1, 1), "prereq satisfied -> tech 1 selectable");

    for _ in 0..12 {
        engine::step_week(&mut dag);
    }
    let pts_neighbor = dag.country_tech_pts[0];
    let pts_isolated = dag.country_tech_pts[2];
    println!("[tech-spread 12w] with_neighbor={pts_neighbor:.2} vs isolated={pts_isolated:.2}");
    assert!(
        pts_neighbor > pts_isolated,
        "neighbor tech spread should boost research speed ({pts_neighbor:.2} vs {pts_isolated:.2})"
    );

    // Part B: 1667 -> 1668 full Europe pacing & era-gated Oil/Electricity
    let mut st = load_europe_sim_state(1667);
    for _ in 0..52 {
        engine::step_week(&mut st);
    }

    let max_tech = st.country_tech_level.iter().copied().max().unwrap_or(0);
    let oil_base = GOODS[5].base_price;
    let elec_base = GOODS[9].base_price;
    let mut max_oil_ratio = 0.0f32;
    let mut max_elec_ratio = 0.0f32;

    for c in 0..st.n_countries {
        let tl = st.country_tech_level[c];
        let oil_p = st.mkt_price[SimState::mkt_idx(c, 5)];
        let elec_p = st.mkt_price[SimState::mkt_idx(c, 9)];
        let oil_r = oil_p / oil_base;
        let elec_r = elec_p / elec_base;
        if tl < 4 {
            assert!(
                (oil_r - 1.0).abs() <= 0.10,
                "country {c} (Era {tl}) has premature Oil price ratio {oil_r:.3}"
            );
        }
        if tl < 5 {
            assert!(
                (elec_r - 1.0).abs() <= 0.10,
                "country {c} (Era {tl}) has premature Electricity price ratio {elec_r:.3}"
            );
        }
        max_oil_ratio = max_oil_ratio.max(oil_r);
        max_elec_ratio = max_elec_ratio.max(elec_r);
    }

    println!(
        "[tech-pacing 52w] max_tech={max_tech} | max_oil_ratio={max_oil_ratio:.3}x | max_elec_ratio={max_elec_ratio:.3}x"
    );
    assert_eq!(max_tech, 0, "expected Era 0 maintained through 1668, got Era {max_tech}");
}

// -----------------------------------------------------------------------------
// 7. Diplomatic Play Escalation, Peaceful Back-Down & War Escalation Test
// -----------------------------------------------------------------------------

#[test]
fn diplomatic_play_escalation_and_backdown_test() {
    fn build_play_fixture() -> SimState {
        let mut st = SimState::new(4, 2, 1836);
        for c in 0..2 {
            // Country 0 capital = rear state 0; Country 1 capital = rear state 3 (border states 1 & 2 are contestable).
            st.country_capital_state[c] = if c == 0 { 0 } else { 3 };
            st.country_treasury[c] = 4000.0;
            for off in 0..2 {
                let s = c * 2 + off;
                st.state_owner[s] = c as i32;
                st.state_initial_owner[s] = c as i32;
                seed_default_pops(&mut st, s, 220_000.0, 0.35);
                st.bld_level[SimState::bld_idx(s, BLD_GRAIN_FARM)] = 3.0;
                st.bld_level[SimState::bld_idx(s, BLD_BARRACKS)] = 2.0;
                st.bld_level[SimState::bld_idx(s, BLD_ARMS_FOUNDRY)] = 2.0;
                st.bld_level[SimState::bld_idx(s, BLD_ROAD_DEPOT)] = 2.0;
            }
        }
        st.edges = vec![
            GraphEdge { from: 0, to: 1, distance_km: 90.0, terrain_mult: 1.0, kind: EdgeKind::Land },
            GraphEdge { from: 1, to: 2, distance_km: 90.0, terrain_mult: 1.0, kind: EdgeKind::Land },
            GraphEdge { from: 2, to: 3, distance_km: 90.0, terrain_mult: 1.0, kind: EdgeKind::Land },
        ];
        st.rebuild_adjacency();
        warfare::init_baseline_relations(&mut st);
        st
    }

    // Scenario A: Target backs down -> peaceful state cession without war
    let mut st_back = build_play_fixture();
    let pid_a = warfare::start_diplomatic_play(&mut st_back, 0, 1, 0, 2)
        .expect("start diplomatic play A");
    for _ in 0..6 {
        engine::step_week(&mut st_back);
    }
    let play_mid = st_back.diplomatic_plays.iter().find(|p| p.id == pid_a).unwrap();
    assert!(play_mid.active && play_mid.escalation > 0.0, "play should escalate over weeks");
    assert!(!warfare::are_countries_at_war(&st_back, 0, 1), "no war before countdown ends");

    let backed = warfare::back_down_play(&mut st_back, pid_a, 1);
    assert!(backed, "target back-down must succeed");
    assert!(!warfare::are_countries_at_war(&st_back, 0, 1), "back-down must avoid war");
    assert_eq!(st_back.state_owner[2], 0, "back-down must peacefully cede target state 2 to initiator 0");

    // Scenario B: Full countdown without back-down -> active Theater War
    let mut st_war = build_play_fixture();
    let pid_b = warfare::start_diplomatic_play(&mut st_war, 0, 1, 0, 2)
        .expect("start diplomatic play B");
    for _ in 0..18 {
        engine::step_week(&mut st_war);
    }
    let play_end = st_war.diplomatic_plays.iter().find(|p| p.id == pid_b).unwrap();
    assert!(!play_end.active, "play should close upon escalation into war");
    assert!(warfare::are_countries_at_war(&st_war, 0, 1), "full countdown must trigger war");
    assert!(st_war.theaters.iter().any(|t| t.active), "escalated war must spawn active theater");
    println!("[diplomatic-play] backdown_ceded_owner={} | escalated_wars={} | active_theaters={}",
        st_back.state_owner[2],
        st_war.wars.iter().filter(|w| w.active).count(),
        st_war.theaters.iter().filter(|t| t.active).count(),
    );
}

// -----------------------------------------------------------------------------
// 8. Universal Systemic Journal Entries & Chronicle Test
// -----------------------------------------------------------------------------

#[test]
fn universal_journal_situations_test() {
    let mut st = load_europe_sim_state(1667);

    // Push country 0 into high debt/GDP & high coastal port trade so universal situations fire cleanly
    st.country_debt[0] = 20_000.0;
    st.country_interest_rate[0] = 0.12;
    let cap0 = st.country_capital_state[0] as usize;
    st.state_coastal[cap0] = 1;
    st.bld_level[SimState::bld_idx(cap0, BLD_PORT_DOCK)] = 5.0;
    st.bld_level[SimState::bld_idx(cap0, BLD_TRADE_COMPANY)] = 4.0;
    st.country_laws[SimState::law_idx(0, 0)] = 0; // Autocracy
    st.country_literacy[0] = 0.55;

    for _ in 0..24 {
        engine::step_week(&mut st);
    }

    let active_or_done = st.journal_entries.iter().filter(|j| j.active || j.completed).count();
    let chronicle_len = st.chronicle.len();
    println!("[journal 24w] entries={active_or_done} | chronicle={chronicle_len}");
    assert!(active_or_done > 0, "universal state conditions should activate at least one Journal Entry");
    assert!(chronicle_len > 0, "realm chronicle should record emergent milestones");
}

// -----------------------------------------------------------------------------
// 7. EU5 Proximity -> Control Test
// -----------------------------------------------------------------------------

#[test]
fn eu5_proximity_and_control_test() {
    let mut st = SimState::new(4, 1, 1667);
    st.country_capital_state[0] = 0;
    for s in 0..4 {
        st.state_owner[s] = 0;
        st.state_initial_owner[s] = 0;
        st.state_terrain[s] = 1; // hills
        st.state_coastal[s] = 0;
        st.state_river[s] = 0;
        seed_default_pops(&mut st, s, 200_000.0, 0.30);
    }
    st.edges = vec![
        GraphEdge { from: 0, to: 1, distance_km: 260.0, terrain_mult: 1.3, kind: EdgeKind::Land },
        GraphEdge { from: 1, to: 2, distance_km: 260.0, terrain_mult: 1.3, kind: EdgeKind::Land },
        GraphEdge { from: 2, to: 3, distance_km: 260.0, terrain_mult: 1.3, kind: EdgeKind::Land },
    ];
    st.rebuild_adjacency();
    sim_core::logistics::recompute_logistics_if_dirty(&mut st);

    let prox_cap = st.state_proximity[0];
    let prox_far_before = st.state_proximity[3];
    let ctrl_cap = st.state_control[0];
    let ctrl_far_before = st.state_control[3];
    assert!(
        prox_cap > prox_far_before,
        "capital proximity ({prox_cap:.3}) should exceed distant proximity ({prox_far_before:.3})"
    );
    assert!(
        ctrl_cap > ctrl_far_before,
        "capital control ({ctrl_cap:.3}) should exceed distant control ({ctrl_far_before:.3})"
    );

    // Upgrade Roads & Admin along the corridor
    for s in 0..4 {
        st.bld_level[SimState::bld_idx(s, BLD_ROAD_DEPOT)] = 4.0;
    }
    st.bld_level[SimState::bld_idx(3, BLD_ADMIN_CENTER)] = 3.0;
    sim_core::logistics::mark_dirty(&mut st);
    sim_core::logistics::recompute_logistics_if_dirty(&mut st);

    let prox_far_after = st.state_proximity[3];
    let ctrl_far_after = st.state_control[3];
    println!(
        "[eu5 proximity->control] cap=({prox_cap:.3},{ctrl_cap:.3}) | far_before=({prox_far_before:.3},{ctrl_far_before:.3}) | far_after=({prox_far_after:.3},{ctrl_far_after:.3})"
    );
    assert!(
        prox_far_after > prox_far_before,
        "road upgrades should raise distant proximity ({prox_far_before:.3} -> {prox_far_after:.3})"
    );
    assert!(
        ctrl_far_after > ctrl_far_before,
        "road+admin upgrades should raise distant control ({ctrl_far_before:.3} -> {ctrl_far_after:.3})"
    );
}

// -----------------------------------------------------------------------------
// 10. v9.0 36-Good Economy Health, Zero-Floor-Price & 1667 Anti-Anachronism Test
// -----------------------------------------------------------------------------

#[test]
fn v9_36_goods_no_dead_floor_and_1667_anti_anachronism_test() {
    let mut st = load_europe_sim_state(1667);
    sim_core::economy::seed_regional_good_endowments(&mut st);

    for _ in 0..52 {
        engine::step_week(&mut st);
    }

    // 1. No era-0 unlocked good should sit dead at floor price (0.25 * base) across Europe
    let mut avg_ratios = [0.0f32; GOOD_COUNT];
    let mut floor_dead: Vec<usize> = Vec::new();
    for g in 0..GOOD_COUNT {
        if !sim_core::catalog::good_unlocked(g, 0) {
            // Era-locked goods (Oil, Electricity, Coffee, Tea, Rubber, Engines) must remain dormant at base price in 1667
            for c in 0..st.n_countries {
                if st.country_tech_level[c] < GOODS[g].unlock_tech {
                    let mi = SimState::mkt_idx(c, g);
                    assert!(
                        (st.mkt_price[mi] - GOODS[g].base_price).abs() < 1e-2,
                        "Era-locked good {} ({}) should stay at base price in 1667 for country {}, got {}",
                        g, GOODS[g].key, c, st.mkt_price[mi]
                    );
                }
            }
            continue;
        }
        let mut sum_ratio = 0.0f32;
        for c in 0..st.n_countries {
            let p = st.mkt_price[SimState::mkt_idx(c, g)];
            assert!(p.is_finite(), "good {g} price must be finite");
            sum_ratio += p / GOODS[g].base_price;
        }
        let avg_r = sum_ratio / st.n_countries as f32;
        avg_ratios[g] = avg_r;
        if avg_r <= 0.26 {
            floor_dead.push(g);
        }
    }
    println!(
        "[v9 36-goods 52w] unlocked floor_dead={:?} | grain={:.2}x fish={:.2}x wine={:.2}x wool={:.2}x silver={:.2}x gunpowder={:.2}x",
        floor_dead,
        avg_ratios[0],
        avg_ratios[14],
        avg_ratios[18],
        avg_ratios[23],
        avg_ratios[32],
        avg_ratios[34],
    );
    assert!(
        floor_dead.is_empty(),
        "No era-unlocked good may sit dead at floor price (0.25x) after 52w: {:?}",
        floor_dead
    );

    // 2. Labor & Union Movement (journal template 5) must NOT trigger in 1667 (tech < 2)
    let union_in_1667 = st
        .journal_entries
        .iter()
        .any(|j| j.template_id == 5 && j.active && st.country_tech_level[j.country_id as usize] < 2);
    assert!(
        !union_in_1667,
        "Labor & Union Movement must not trigger before tech era 2"
    );

    // 3. Major powers (e.g. country 0) should be fiscally viable (income positive & within reach of expenses)
    let inc0 = st.country_income[0];
    let exp0 = st.country_expense[0];
    println!(
        "[v9 fiscal 52w] country0 inc={:.1} exp={:.1} bal={:.1} debt={:.1}",
        inc0, exp0, inc0 - exp0, st.country_debt[0]
    );
    assert!(inc0 > 0.0 && exp0 > 0.0);
    assert!(
        inc0 >= exp0 * 0.65,
        "Day-1/Year-1 major power should be fiscally viable (inc={inc0:.1} vs exp={exp0:.1})"
    );
}

// -----------------------------------------------------------------------------
// 11. v9.0 Fiscal/Trade/3-Factor Military/Modular AI & V9E1 Save Round-Trip Test
// -----------------------------------------------------------------------------

#[test]
fn v9_fiscal_military_automation_and_v9e1_save_test() {
    let mut st = load_europe_sim_state(1836);
    sim_core::economy::seed_regional_good_endowments(&mut st);
    st.player_country_id = 0;

    // 1. Consumption tax on Grain & Wine generates real consumption income
    engine::apply_command(&mut st, engine::OP_SET_CONSUMPTION_TAX, 0, 0, 0.20);
    engine::apply_command(&mut st, engine::OP_SET_CONSUMPTION_TAX, 0, 18, 0.25);
    engine::step_week(&mut st);
    assert!(
        st.country_consumption_income[0] > 0.0,
        "consumption tax should generate positive revenue, got {}",
        st.country_consumption_income[0]
    );

    // 2. Bulk category tariff sets all goods in category 3 (ColonialLuxury)
    engine::apply_command(&mut st, engine::OP_SET_BULK_TARIFF, 0, 3, 0.35);
    for g in 0..GOOD_COUNT {
        if GOODS[g].category == 3 {
            assert!(
                (st.mkt_tariff[SimState::mkt_idx(0, g)] - 0.35).abs() < 1e-4,
                "category 3 good {g} should have tariff 0.35"
            );
        }
    }

    // 3. 3-Factor Military scaling
    let (mp0, q0, s0) = warfare::military_factors(&st, 0);
    let packed = (180 & 0x3FF) | ((160 & 0x3FF) << 10) | ((150 & 0x3FF) << 20);
    engine::apply_command(&mut st, engine::OP_SET_MILITARY_FACTORS, 0, packed, 0.0);
    let (mp1, q1, s1) = warfare::military_factors(&st, 0);
    assert!(mp1 > mp0 * 1.4, "manpower factor should scale ({mp0:.2} -> {mp1:.2})");
    assert!(q1 > q0 * 1.15, "quality factor should scale ({q0:.2} -> {q1:.2})");
    assert!(s1 > s0 * 1.10, "supply factor should scale ({s0:.2} -> {s1:.2})");

    // 4. Bankruptcy clears debt, enforces cooldown, drops prestige
    st.country_debt[0] = 2500.0;
    let prest_before = st.country_prestige[0];
    engine::apply_command(&mut st, engine::OP_DECLARE_BANKRUPTCY, 0, 0, 0.0);
    assert_eq!(st.country_debt[0], 0.0, "bankruptcy should clear debt");
    assert!(st.country_bankrupt_week[0] > 0);
    assert!(st.country_prestige[0] < prest_before);

    // 5. Modular AI Delegation + building lock + ai_log
    let cap_s = st.country_capital_state[0] as usize;
    st.country_treasury[0] = 9000.0;
    engine::apply_command(
        &mut st,
        engine::OP_SET_BUILDING_LOCK,
        (cap_s as i32) | ((BLD_TEXTILE_MILL as i32) << 16),
        0,
        1.0,
    );
    assert_eq!(st.bld_locked[SimState::bld_idx(cap_s, BLD_TEXTILE_MILL)], 1);
    // Enable Economy + Budget delegation with noAutoDebt guardrail
    let auto_mask = (1 << 0) | (1 << 2) | (1 << 8);
    engine::apply_command(&mut st, engine::OP_SET_AI_AUTOMATION, 0, auto_mask, 0.0);
    for _ in 0..8 {
        engine::step_week(&mut st);
    }
    assert!(
        !st.ai_log.is_empty(),
        "delegated player AI should record actions into ai_log"
    );

    // 6. V9E1 save/load round-trip preserves all new v9 fields
    let saved = engine::save_full_bytes(&st);
    let mut loaded = load_europe_sim_state(999);
    engine::load_full_bytes(&mut loaded, &saved).expect("v9e1 load");
    assert_eq!(loaded.country_auto_mask[0], auto_mask as u16);
    assert!((loaded.country_mil_manpower[0] - 1.8).abs() < 1e-3);
    assert!(
        (loaded.mkt_consumption_tax[SimState::mkt_idx(0, 18)]
            - st.mkt_consumption_tax[SimState::mkt_idx(0, 18)])
            .abs()
            < 1e-4
    );
    assert_eq!(loaded.ai_memory[0].primary_archetype, st.ai_memory[0].primary_archetype);
    assert_eq!(loaded.ai_memory[0].last_review_week, st.ai_memory[0].last_review_week);
    assert_eq!(loaded.bld_locked[SimState::bld_idx(cap_s, BLD_TEXTILE_MILL)], 1);
    assert_eq!(loaded.ai_log.len(), st.ai_log.len());
}
