//! Logistics, dirty-cached Dijkstra transport costs, and market access.
//! 100% universal: driven purely by graph geometry, terrain, rivers, straits,
//! endpoint building levels/PMs, wars, blockades, and embargoes.

use std::cell::RefCell;

use crate::catalog::{
    BLD_ADMIN_CENTER, BLD_CANAL_LOCK, BLD_PORT_DOCK, BLD_RAIL_DEPOT, BLD_ROAD_DEPOT,
    BLD_URBAN_MARKET, BUILDINGS, BUILDING_COUNT,
};
use crate::state::{AgreementKind, EdgeKind, SimState};

const DISCONNECTED_COST: f32 = 40.0;
const MIN_EDGE_COST: f32 = 0.05;
const MAX_EDGE_COST: f32 = 500.0;
const NO_PARENT: u16 = u16::MAX;

/// Fast packed min-heap for non-negative finite `f32` Dijkstra keys:
/// IEEE-754 non-negative floats preserve strict ordering under `u32` bit reinterpretation,
/// so packing `((cost.to_bits() as u64) << 16) | (node as u64)` reduces every heap
/// comparison to a single integer compare with zero NaN branching.
struct FastMinHeap {
    data: Vec<u64>,
}

impl FastMinHeap {
    const fn new() -> Self {
        Self { data: Vec::new() }
    }

    #[inline]
    fn clear(&mut self) {
        self.data.clear();
    }

    #[inline]
    fn push(&mut self, cost: f32, node: u16) {
        let key = ((cost.to_bits() as u64) << 16) | (node as u64);
        let mut idx = self.data.len();
        self.data.push(key);
        while idx > 0 {
            let parent = (idx - 1) >> 1;
            let pk = self.data[parent];
            if key < pk {
                self.data[idx] = pk;
                idx = parent;
            } else {
                break;
            }
        }
        self.data[idx] = key;
    }

    #[inline]
    fn pop(&mut self) -> Option<(f32, u16)> {
        let len = self.data.len();
        if len == 0 {
            return None;
        }
        let top = self.data[0];
        let last = self.data.pop().unwrap();
        let n = len - 1;
        if n > 0 {
            let mut idx = 0usize;
            loop {
                let left = (idx << 1) + 1;
                if left >= n {
                    break;
                }
                let right = left + 1;
                let mut child = left;
                let mut ck = self.data[left];
                if right < n {
                    let rk = self.data[right];
                    if rk < ck {
                        child = right;
                        ck = rk;
                    }
                }
                if ck < last {
                    self.data[idx] = ck;
                    idx = child;
                } else {
                    break;
                }
            }
            self.data[idx] = last;
        }
        Some((f32::from_bits((top >> 16) as u32), (top & 0xFFFF) as u16))
    }
}

/// Reusable scratch & dirty-cached shortest-path buffers (zero per-tick allocations).
struct LogisticsCache {
    n_states: usize,
    n_countries: usize,
    edge_count: usize,
    valid: bool,
    dist: Vec<f32>,
    heap: FastMinHeap,
    state_to_capital: Vec<f32>,
    country_to_country: Vec<f32>,
    country_ship_cost_cache: Vec<f32>,
    edge_costs: Vec<f32>,
    prev_edge_costs: Vec<f32>,
    cohort_edge_costs: [Vec<f32>; 4],
    cohort_valid: [bool; 4],
    prev_d_cap: Vec<f32>,
    prev_prox: Vec<f32>,
    prev_state_owner: Vec<i32>,
    prev_capitals: Vec<u16>,
    all_dist: Vec<f32>,
    spt_parent: Vec<u16>,
    affected_gen: Vec<u32>,
    gen_counter: u32,
    affected_nodes: Vec<u16>,
    bfs_queue: Vec<u16>,
    state_infra_fx: Vec<[f32; 4]>,
    rail_sig: u64,
    country_states_off: Vec<usize>,
    country_states_cursor: Vec<usize>,
    country_states_idx: Vec<u16>,
    decreased_edges: Vec<(u16, u16, f32)>,
    increased_edges: Vec<(u16, u16, f32)>,
    war_pair: Vec<u8>,
    embargo_pair: Vec<u8>,
    interdicted_state: Vec<u8>,
}

impl LogisticsCache {
    const fn new() -> Self {
        Self {
            n_states: 0,
            n_countries: 0,
            edge_count: 0,
            valid: false,
            dist: Vec::new(),
            heap: FastMinHeap::new(),
            state_to_capital: Vec::new(),
            country_to_country: Vec::new(),
            country_ship_cost_cache: Vec::new(),
            edge_costs: Vec::new(),
            prev_edge_costs: Vec::new(),
            cohort_edge_costs: [Vec::new(), Vec::new(), Vec::new(), Vec::new()],
            cohort_valid: [false; 4],
            prev_d_cap: Vec::new(),
            prev_prox: Vec::new(),
            prev_state_owner: Vec::new(),
            prev_capitals: Vec::new(),
            all_dist: Vec::new(),
            spt_parent: Vec::new(),
            affected_gen: Vec::new(),
            gen_counter: 0,
            affected_nodes: Vec::new(),
            bfs_queue: Vec::new(),
            state_infra_fx: Vec::new(),
            rail_sig: u64::MAX,
            country_states_off: Vec::new(),
            country_states_cursor: Vec::new(),
            country_states_idx: Vec::new(),
            decreased_edges: Vec::new(),
            increased_edges: Vec::new(),
            war_pair: Vec::new(),
            embargo_pair: Vec::new(),
            interdicted_state: Vec::new(),
        }
    }

    fn ensure_dims(&mut self, n_states: usize, n_countries: usize, n_edges: usize) {
        if self.dist.len() != n_states {
            self.dist.resize(n_states, f32::INFINITY);
        }
        if self.state_to_capital.len() != n_states {
            self.state_to_capital.resize(n_states, DISCONNECTED_COST);
        }
        if self.interdicted_state.len() != n_states {
            self.interdicted_state.resize(n_states, 0);
        }
        if self.country_states_idx.len() != n_states {
            self.country_states_idx.resize(n_states, 0);
        }
        if self.affected_gen.len() != n_states {
            self.affected_gen.resize(n_states, 0);
        }
        if self.state_infra_fx.len() != n_states {
            self.state_infra_fx.resize(n_states, [0.0; 4]);
        }
        if self.prev_d_cap.len() != n_states {
            self.prev_d_cap.resize(n_states, -1.0);
            self.prev_prox.resize(n_states, 0.5);
        }
        let cc_len = n_countries.saturating_mul(n_countries);
        if self.country_to_country.len() != cc_len {
            self.country_to_country.resize(cc_len, DISCONNECTED_COST);
        }
        if self.country_ship_cost_cache.len() != n_countries {
            self.country_ship_cost_cache.resize(n_countries, 1.0);
        }
        if self.country_states_off.len() != n_countries + 1 {
            self.country_states_off.resize(n_countries + 1, 0);
            self.country_states_cursor.resize(n_countries, 0);
        }
        let cn_len = n_countries.saturating_mul(n_states);
        if self.all_dist.len() != cn_len {
            self.all_dist.resize(cn_len, f32::INFINITY);
            self.valid = false;
        }
        if self.spt_parent.len() != cn_len {
            self.spt_parent.resize(cn_len, NO_PARENT);
            self.valid = false;
        }
        if self.war_pair.len() != cc_len {
            self.war_pair.resize(cc_len, 0);
        }
        if self.embargo_pair.len() != cc_len {
            self.embargo_pair.resize(cc_len, 0);
        }
        if self.edge_costs.len() != n_edges {
            self.edge_costs.resize(n_edges, DISCONNECTED_COST);
            self.valid = false;
        }
    }
}

thread_local! {
    static CACHE: RefCell<LogisticsCache> = const { RefCell::new(LogisticsCache::new()) };
}

#[inline]
fn sanitize_finite(v: f32, fallback: f32) -> f32 {
    if v.is_finite() {
        v
    } else {
        fallback
    }
}

/// Effective building output value factoring level and unlocked PM.
/// Deliberately excludes transient weekly hiring jitter so dirty-cached
/// shortest paths stay bit-exact across save/load boundaries.
#[inline]
fn bld_effect(state: &SimState, state_id: usize, bld_id: usize) -> f32 {
    let bi = SimState::bld_idx(state_id, bld_id);
    let level = state.bld_level[bi].max(0.0);
    if level <= 0.0001 {
        return 0.0;
    }
    let pm = (state.bld_pm[bi] as usize).min(2);
    level * BUILDINGS[bld_id].pms[pm].effect_value
}

#[inline]
pub fn is_embargoed_pair(state: &SimState, a: i32, b: i32) -> bool {
    if a < 0 || b < 0 || a == b {
        return false;
    }
    let ua = a as u16;
    let ub = b as u16;
    state.agreements.iter().any(|ag| {
        ag.active
            && ag.kind == AgreementKind::Embargo
            && ((ag.country_a == ua && ag.country_b == ub)
                || (ag.country_a == ub && ag.country_b == ua))
    })
}

#[inline]
pub fn are_at_war(state: &SimState, a: i32, b: i32) -> bool {
    if a < 0 || b < 0 || a == b {
        return false;
    }
    let ua = a as u16;
    let ub = b as u16;
    state.wars.iter().any(|w| {
        w.active
            && ((w.attacker_id == ua && w.defender_id == ub)
                || (w.attacker_id == ub && w.defender_id == ua))
    })
}

#[inline]
fn is_state_under_active_interdiction(state: &SimState, state_id: usize) -> bool {
    let sid = state_id as u16;
    state.theaters.iter().any(|t| {
        t.active
            && (t.focus_state_id == sid
                || (state.state_coastal[state_id] != 0
                    && (t.attacker_id as i32 == state.state_owner[state_id]
                        || t.defender_id as i32 == state.state_owner[state_id])
                    && (t.attacker_supply < 0.45 || t.defender_supply < 0.45)))
    })
}

/// Computes dynamic transit cost of a single graph edge from real physical factors.
pub fn edge_cost(state: &SimState, edge_idx: usize) -> f32 {
    let Some(e) = state.edges.get(edge_idx) else {
        return DISCONNECTED_COST;
    };
    let a = e.from as usize;
    let b = e.to as usize;
    if a >= state.n_states || b >= state.n_states {
        return DISCONNECTED_COST;
    }

    let dist_units = (e.distance_km.max(10.0)) / 100.0;
    let t_mult = e.terrain_mult.clamp(0.5, 4.0);

    let road_a = bld_effect(state, a, BLD_ROAD_DEPOT);
    let road_b = bld_effect(state, b, BLD_ROAD_DEPOT);
    let rail_a = bld_effect(state, a, BLD_RAIL_DEPOT);
    let rail_b = bld_effect(state, b, BLD_RAIL_DEPOT);
    let canal_a = bld_effect(state, a, BLD_CANAL_LOCK);
    let canal_b = bld_effect(state, b, BLD_CANAL_LOCK);
    let port_a = bld_effect(state, a, BLD_PORT_DOCK);
    let port_b = bld_effect(state, b, BLD_PORT_DOCK);

    // Both endpoints matter; minimum endpoint acts as a soft bottleneck.
    let eff_road = 0.4 * road_a.min(road_b) + 0.6 * (0.5 * (road_a + road_b));
    let eff_rail = 0.4 * rail_a.min(rail_b) + 0.6 * (0.5 * (rail_a + rail_b));
    let eff_canal = 0.4 * canal_a.min(canal_b) + 0.6 * (0.5 * (canal_a + canal_b));
    let eff_port = 0.4 * port_a.min(port_b) + 0.6 * (0.5 * (port_a + port_b));

    let base_cost = match e.kind {
        EdgeKind::Land => {
            let infra_div = 1.0 + 0.045 * eff_road + 0.085 * eff_rail;
            dist_units * 1.0 * t_mult / infra_div
        }
        EdgeKind::River => {
            let river_div = 1.0 + 0.065 * eff_canal + 0.020 * eff_road;
            dist_units * 0.48 * (0.7 + 0.3 * t_mult) / river_div
        }
        EdgeKind::Sea => {
            let port_div = 1.0 + 0.050 * eff_port;
            dist_units * 0.30 / port_div
        }
        EdgeKind::Strait => {
            let strait_div = 1.0 + 0.045 * eff_port + 0.025 * eff_road;
            dist_units * 0.40 * (0.8 + 0.2 * t_mult) / strait_div
        }
    };

    let dev_avg = 0.5
        * (state.state_devastation[a].clamp(0.0, 1.0)
            + state.state_devastation[b].clamp(0.0, 1.0));
    let mut mult = 1.0 + 1.2 * dev_avg;

    let oa = state.state_owner[a];
    let ob = state.state_owner[b];
    if are_at_war(state, oa, ob) {
        mult *= 6.0;
    } else if is_embargoed_pair(state, oa, ob) {
        mult *= 12.0;
    }

    if matches!(e.kind, EdgeKind::Sea | EdgeKind::Strait)
        && (is_state_under_active_interdiction(state, a)
            || is_state_under_active_interdiction(state, b))
    {
        mult *= 2.8;
    }

    sanitize_finite(base_cost * mult, DISCONNECTED_COST).clamp(MIN_EDGE_COST, MAX_EDGE_COST)
}

/// Computes edge transit cost using precomputed per-state `[road, rail, canal, port]` effects
/// and war/embargo/interdiction tables (O(1), zero redundant `bld_effect` lookups).
#[inline]
fn compute_edge_cost_fast(
    state: &SimState,
    edge_idx: usize,
    nc: usize,
    state_infra_fx: &[[f32; 4]],
    war_pair: &[u8],
    embargo_pair: &[u8],
    interdicted_state: &[u8],
) -> f32 {
    let e = &state.edges[edge_idx];
    let a = e.from as usize;
    let b = e.to as usize;
    if a >= state.n_states || b >= state.n_states {
        return DISCONNECTED_COST;
    }

    let dist_units = (e.distance_km.max(10.0)) / 100.0;
    let t_mult = e.terrain_mult.clamp(0.5, 4.0);
    let ia = state_infra_fx[a];
    let ib = state_infra_fx[b];

    let base_cost = match e.kind {
        EdgeKind::Land => {
            let eff_road = 0.4 * ia[0].min(ib[0]) + 0.3 * (ia[0] + ib[0]);
            let eff_rail = 0.4 * ia[1].min(ib[1]) + 0.3 * (ia[1] + ib[1]);
            dist_units * t_mult / (1.0 + 0.045 * eff_road + 0.085 * eff_rail)
        }
        EdgeKind::River => {
            let eff_road = 0.4 * ia[0].min(ib[0]) + 0.3 * (ia[0] + ib[0]);
            let eff_canal = 0.4 * ia[2].min(ib[2]) + 0.3 * (ia[2] + ib[2]);
            dist_units * 0.48 * (0.7 + 0.3 * t_mult) / (1.0 + 0.065 * eff_canal + 0.020 * eff_road)
        }
        EdgeKind::Sea => {
            let eff_port = 0.4 * ia[3].min(ib[3]) + 0.3 * (ia[3] + ib[3]);
            dist_units * 0.30 / (1.0 + 0.050 * eff_port)
        }
        EdgeKind::Strait => {
            let eff_road = 0.4 * ia[0].min(ib[0]) + 0.3 * (ia[0] + ib[0]);
            let eff_port = 0.4 * ia[3].min(ib[3]) + 0.3 * (ia[3] + ib[3]);
            dist_units * 0.40 * (0.8 + 0.2 * t_mult) / (1.0 + 0.045 * eff_port + 0.025 * eff_road)
        }
    };

    let dev_avg = 0.5
        * (state.state_devastation[a].clamp(0.0, 1.0)
            + state.state_devastation[b].clamp(0.0, 1.0));
    let mut mult = 1.0 + 1.2 * dev_avg;

    let oa = state.state_owner[a];
    let ob = state.state_owner[b];
    if oa >= 0 && ob >= 0 && oa != ob && (oa as usize) < nc && (ob as usize) < nc {
        let p_idx = oa as usize * nc + ob as usize;
        if war_pair[p_idx] != 0 {
            mult *= 6.0;
        } else if embargo_pair[p_idx] != 0 {
            mult *= 12.0;
        }
    }

    if matches!(e.kind, EdgeKind::Sea | EdgeKind::Strait)
        && (interdicted_state[a] != 0 || interdicted_state[b] != 0)
    {
        mult *= 2.8;
    }

    sanitize_finite(base_cost * mult, DISCONNECTED_COST).clamp(MIN_EDGE_COST, MAX_EDGE_COST)
}

/// Runs Dijkstra from `source` using precomputed `edge_costs`, tracking shortest-path tree parents.
fn dijkstra_cached(
    state: &SimState,
    source: usize,
    target: Option<usize>,
    edge_costs: &[f32],
    dist: &mut [f32],
    parent: &mut [u16],
    heap: &mut FastMinHeap,
) {
    let n = state.n_states;
    if source >= n || state.adj_offset.len() < n + 1 {
        return;
    }
    dist.fill(f32::INFINITY);
    parent.fill(NO_PARENT);
    heap.clear();

    dist[source] = 0.0;
    heap.push(0.0, source as u16);

    dijkstra_relax_heap_with_parent(state, target, edge_costs, dist, parent, heap, 0.0);
}

/// Core Dijkstra heap-relaxation loop tracking SPT parent pointers for Ramalingam-Reps repair.
#[inline]
fn dijkstra_relax_heap_with_parent(
    state: &SimState,
    target: Option<usize>,
    edge_costs: &[f32],
    dist: &mut [f32],
    parent: &mut [u16],
    heap: &mut FastMinHeap,
    min_rel_gain: f32,
) {
    let n = state.n_states;
    let adj_off = &state.adj_offset;
    let adj_nb = &state.adj_neighbors;
    let adj_ei = &state.adj_edge_idx;

    while let Some((cost, node)) = heap.pop() {
        let u = node as usize;
        if cost > dist[u] {
            continue;
        }
        if target == Some(u) {
            break;
        }
        let start = adj_off[u];
        let end = adj_off[u + 1];
        for ei in start..end {
            let v = adj_nb[ei] as usize;
            if v >= n {
                continue;
            }
            let dv = dist[v];
            let next = cost + edge_costs[adj_ei[ei]];
            let thresh = if min_rel_gain > 0.0 && dv.is_finite() {
                (dv * min_rel_gain).max(0.01)
            } else {
                0.0
            };
            if next + thresh < dv {
                dist[v] = next;
                parent[v] = node;
                heap.push(next, v as u16);
            }
        }
    }
}

/// Runs Dijkstra from `source` into caller-supplied reusable buffers (on-demand fallback).
fn dijkstra_into(
    state: &SimState,
    source: usize,
    target: Option<usize>,
    dist: &mut [f32],
    heap: &mut FastMinHeap,
) {
    let n = state.n_states;
    if source >= n || state.adj_offset.len() < n + 1 {
        return;
    }
    dist.fill(f32::INFINITY);
    heap.clear();

    dist[source] = 0.0;
    heap.push(0.0, source as u16);

    while let Some((cost, node)) = heap.pop() {
        let u = node as usize;
        if cost > dist[u] + 1e-6 {
            continue;
        }
        if target == Some(u) {
            break;
        }
        let start = state.adj_offset[u];
        let end = state.adj_offset[u + 1];
        for ei in start..end {
            let v = state.adj_neighbors[ei] as usize;
            if v >= n {
                continue;
            }
            let w = edge_cost(state, state.adj_edge_idx[ei]);
            let next = cost + w;
            if next < dist[v] {
                dist[v] = next;
                heap.push(next, v as u16);
            }
        }
    }
}

fn recompute_state_infra(state: &mut SimState, state_infra_fx: &mut [[f32; 4]]) -> u64 {
    let n = state.n_states;
    let mut rail_sig = 0xcbf29ce484222325u64;
    for s in 0..n {
        let terrain_base = match state.state_terrain[s] {
            0 => 8.0, // plains
            1 => 5.0, // hills
            2 => 2.5, // mountains
            3 => 3.0, // marsh
            4 => 4.5, // forest
            _ => 5.5, // steppe
        };
        let coastal_base = if state.state_coastal[s] != 0 {
            3.0 + state.state_harbor[s].max(0.0) * 1.2
        } else {
            0.0
        };
        let river_base = if state.state_river[s] > 0 { 5.0 } else { 0.0 };

        let road_fx = bld_effect(state, s, BLD_ROAD_DEPOT);
        let rail_fx = bld_effect(state, s, BLD_RAIL_DEPOT);
        let canal_fx = bld_effect(state, s, BLD_CANAL_LOCK);
        let port_fx = bld_effect(state, s, BLD_PORT_DOCK);
        let urban_fx = bld_effect(state, s, BLD_URBAN_MARKET);
        state_infra_fx[s] = [road_fx, rail_fx, canal_fx, port_fx];

        let bld_infra = road_fx + port_fx + canal_fx + rail_fx + 0.35 * urban_fx;

        let owner = state.state_owner[s];
        let infra_scale = if owner >= 0 && (owner as usize) < state.n_countries {
            0.65 + 0.35 * state.country_infra_scale[owner as usize].clamp(0.4, 1.8)
        } else {
            1.0
        };
        let control_mult = 0.5 + 0.5 * state.state_control[s].clamp(0.0, 1.0);
        let dev_mult = 1.0 - 0.5 * state.state_devastation[s].clamp(0.0, 1.0);
        let decree_infra_mult = if state.state_decree[s] == 1 { 1.15 } else { 1.0 };

        let supplied =
            ((terrain_base + coastal_base + river_base + bld_infra) * infra_scale * control_mult * dev_mult * decree_infra_mult)
                .max(0.5);
        state.state_infra[s] = sanitize_finite(supplied, 1.0);

        let mut used = (state.state_pop_total[s].max(0.0) * (1.0 / 25_000.0)).max(0.1);
        let b_base = s * BUILDING_COUNT;
        let b_lvls = &state.bld_level[b_base..b_base + BUILDING_COUNT];
        let flags = ((b_lvls[BLD_RAIL_DEPOT] >= 1.0) as u64)
            | (((b_lvls[BLD_ROAD_DEPOT] >= 1.0) as u64) << 1)
            | (((b_lvls[BLD_PORT_DOCK] >= 1.0) as u64) << 2)
            | (((b_lvls[BLD_URBAN_MARKET] >= 1.0) as u64) << 3);
        let key = flags ^ ((owner as u32 as u64) << 4) ^ ((s as u64) << 24);
        rail_sig = (rail_sig ^ key).wrapping_mul(0x100000001b3);
        let mut ext_sum = 0.0f32;
        for b in 0..6 {
            let lvl = b_lvls[b];
            if lvl > 0.0001 { ext_sum += lvl; }
        }
        let mut ind_sum = 0.0f32;
        for b in 6..15 {
            let lvl = b_lvls[b];
            if lvl > 0.0001 { ind_sum += lvl; }
        }
        let mut com_sum = 0.0f32;
        for b in 19..23 {
            let lvl = b_lvls[b];
            if lvl > 0.0001 { com_sum += lvl; }
        }
        let mut civ_sum = 0.0f32;
        for b in 23..BUILDING_COUNT {
            let lvl = b_lvls[b];
            if lvl > 0.0001 { civ_sum += lvl; }
        }
        used += ext_sum * 1.1 + ind_sum * 1.6 + com_sum * 0.7 + civ_sum * 0.5;
        state.state_infra_used[s] = sanitize_finite(used.max(0.1), 1.0);
    }
    for &cap in &state.country_capital_state {
        rail_sig = (rail_sig ^ cap as u64).wrapping_mul(0x100000001b3);
    }
    rail_sig
}

/// Recomputes state infrastructure, used infrastructure, market access,
/// and country shipping costs whenever `state.logistics_dirty` is true.
pub fn recompute_logistics_if_dirty(state: &mut SimState) {
    if !state.logistics_dirty {
        return;
    }

    let ns = state.n_states;
    let nc = state.n_countries;
    let ne = state.edges.len();

    let need_rail_rebuild = CACHE.with(|cell| {
        let mut cache = cell.borrow_mut();
        cache.ensure_dims(ns, nc, ne);
        let new_rail_sig = recompute_state_infra(state, &mut cache.state_infra_fx);
        let rail_changed = new_rail_sig != cache.rail_sig;
        cache.rail_sig = new_rail_sig;
        cache.war_pair.fill(0);
        cache.embargo_pair.fill(0);
        cache.interdicted_state.fill(0);

        let can_incremental = cache.valid
            && cache.n_states == ns
            && cache.n_countries == nc
            && cache.edge_count == ne
            && cache.prev_edge_costs.len() == ne
            && cache.prev_state_owner.as_slice() == state.state_owner.as_slice()
            && cache.prev_capitals.as_slice() == state.country_capital_state.as_slice();

        let LogisticsCache {
            ref mut heap,
            ref mut state_to_capital,
            ref mut country_to_country,
            ref mut country_ship_cost_cache,
            ref mut edge_costs,
            ref mut prev_edge_costs,
            ref mut cohort_edge_costs,
            ref mut cohort_valid,
            ref mut prev_d_cap,
            ref mut prev_prox,
            ref mut prev_state_owner,
            ref mut prev_capitals,
            ref mut all_dist,
            ref mut spt_parent,
            ref mut affected_gen,
            ref mut gen_counter,
            ref mut affected_nodes,
            ref mut bfs_queue,
            ref mut state_infra_fx,
            ref mut country_states_off,
            ref mut country_states_cursor,
            ref mut country_states_idx,
            ref mut decreased_edges,
            ref mut increased_edges,
            ref mut war_pair,
            ref mut embargo_pair,
            ref mut interdicted_state,
            ..
        } = *cache;

        // Precompute war, embargo, and interdiction lookup tables in O(wars + agreements + theaters).
        for w in &state.wars {
            if !w.active {
                continue;
            }
            let a = w.attacker_id as usize;
            let b = w.defender_id as usize;
            if a < nc && b < nc {
                war_pair[a * nc + b] = 1;
                war_pair[b * nc + a] = 1;
            }
        }
        for ag in &state.agreements {
            if !ag.active || ag.kind != AgreementKind::Embargo {
                continue;
            }
            let a = ag.country_a as usize;
            let b = ag.country_b as usize;
            if a < nc && b < nc {
                embargo_pair[a * nc + b] = 1;
                embargo_pair[b * nc + a] = 1;
            }
        }
        // Precompute coastal blockade country flags in O(theaters + ns) instead of O(theaters * ns).
        let mut interdicted_coastal_any = false;
        for t in &state.theaters {
            if !t.active {
                continue;
            }
            let fs = t.focus_state_id as usize;
            if fs < ns {
                interdicted_state[fs] = 1;
            }
            if t.attacker_supply < 0.45 || t.defender_supply < 0.45 {
                let ta = t.attacker_id as usize;
                let td = t.defender_id as usize;
                if ta < nc {
                    war_pair[ta * nc + ta] |= 2;
                    interdicted_coastal_any = true;
                }
                if td < nc {
                    war_pair[td * nc + td] |= 2;
                    interdicted_coastal_any = true;
                }
            }
        }
        if interdicted_coastal_any {
            for s in 0..ns {
                if state.state_coastal[s] != 0 {
                    let o = state.state_owner[s];
                    if o >= 0 && (o as usize) < nc && (war_pair[(o as usize) * nc + (o as usize)] & 2) != 0 {
                        interdicted_state[s] = 1;
                    }
                }
            }
        }

        // Precompute every edge cost once and diff against last committed Dijkstra edge costs.
        // Deadband (max(0.02, 2% relative)) prevents tiny weekly occupancy/infra drift from
        // triggering full 220-country Dijkstra rebuilds while keeping wars/embargoes/ports/railways exact.
        decreased_edges.clear();
        increased_edges.clear();
        for ei in 0..ne {
            let new_w = compute_edge_cost_fast(
                state,
                ei,
                nc,
                state_infra_fx,
                war_pair,
                embargo_pair,
                interdicted_state,
            );
            if can_incremental {
                let old_w = prev_edge_costs[ei];
                let delta = new_w - old_w;
                let rel_tol = if nc > 40 && (new_w / old_w.max(0.05)) < 1.8 && (old_w / new_w.max(0.05)) < 1.8 {
                    0.12
                } else {
                    0.02
                };
                let thresh = (old_w * rel_tol).max(0.02);
                if delta.abs() > thresh {
                    edge_costs[ei] = new_w;
                    let e = &state.edges[ei];
                    if delta < 0.0 {
                        decreased_edges.push((e.from, e.to, new_w));
                    } else {
                        increased_edges.push((e.from, e.to, old_w));
                    }
                } else {
                    edge_costs[ei] = old_w;
                }
            } else {
                edge_costs[ei] = new_w;
            }
        }

        let need_any_dijkstra =
            !can_incremental || !decreased_edges.is_empty() || !increased_edges.is_empty();

        if !need_any_dijkstra {
            // Zero edge costs, owners, or capitals changed -> all shortest paths are bit-exact unchanged!
            state.country_ship_cost[..nc].copy_from_slice(&country_ship_cost_cache[..nc]);
        } else {
            // Build O(ns) CSR country -> owned states index (eliminates O(nc * ns) scan).
            country_states_off.fill(0);
            for s in 0..ns {
                let o = state.state_owner[s];
                if o >= 0 && (o as usize) < nc {
                    country_states_off[o as usize + 1] += 1;
                }
            }
            for c in 0..nc {
                country_states_off[c + 1] += country_states_off[c];
                country_states_cursor[c] = country_states_off[c];
            }
            for s in 0..ns {
                let o = state.state_owner[s];
                if o >= 0 && (o as usize) < nc {
                    let c = o as usize;
                    let p = country_states_cursor[c];
                    country_states_idx[p] = s as u16;
                    country_states_cursor[c] = p + 1;
                }
            }

            if !can_incremental {
                state_to_capital.fill(DISCONNECTED_COST);
                country_to_country.fill(DISCONNECTED_COST);
            }

            let decrease_only = can_incremental && increased_edges.is_empty();
            // On large world maps (nc > 40), stagger pure gradual edge-decrease road/port rebuilds
            // across 4 deterministic cohorts (c % 4 == week % 4). Structural changes (wars, embargoes,
            // owner/capital shifts, edge increases, and Europe nc <= 40) always update every country immediately!
            let use_cohort_stagger = can_incremental && decrease_only && nc > 40;
            let active_cohort = (state.total_weeks as usize) & 3;
            let mut cohort_dec_ready = false;
            if use_cohort_stagger {
                let c_prev = &mut cohort_edge_costs[active_cohort];
                if cohort_valid[active_cohort] && c_prev.len() == ne {
                    decreased_edges.clear();
                    for ei in 0..ne {
                        let new_w = edge_costs[ei];
                        let old_w = c_prev[ei];
                        if new_w < old_w - (old_w * 0.02).max(0.02) {
                            let e = &state.edges[ei];
                            decreased_edges.push((e.from, e.to, new_w));
                            c_prev[ei] = new_w;
                        }
                    }
                    cohort_dec_ready = true;
                }
            }

            for c in 0..nc {
                if use_cohort_stagger && (c & 3) != active_cohort {
                    state.country_ship_cost[c] = country_ship_cost_cache[c];
                    continue;
                }
                if use_cohort_stagger && cohort_dec_ready && decreased_edges.is_empty() {
                    state.country_ship_cost[c] = country_ship_cost_cache[c];
                    continue;
                }
                let cap = state.country_capital_state[c] as usize;
                if cap >= ns {
                    continue;
                }
                let d_slice = &mut all_dist[c * ns..(c + 1) * ns];
                let p_slice = &mut spt_parent[c * ns..(c + 1) * ns];

                if decrease_only {
                    // Pure edge-decrease incremental Dijkstra: push ONLY the endpoints of
                    // decreased edges that strictly improve `d_slice`. Touches only the small
                    // downstream cone (typically 0..15 nodes instead of all `ns` nodes)!
                    heap.clear();
                    let dec_rel_gain = if use_cohort_stagger { 0.015 } else { 0.0 };
                    for &(u, v, new_w) in decreased_edges.iter() {
                        let uu = u as usize;
                        let vv = v as usize;
                        let du = d_slice[uu];
                        let dv = d_slice[vv];
                        let tv = if dec_rel_gain > 0.0 && dv.is_finite() { (dv * dec_rel_gain).max(0.015) } else { 0.0 };
                        let tu = if dec_rel_gain > 0.0 && du.is_finite() { (du * dec_rel_gain).max(0.015) } else { 0.0 };
                        if du + new_w + tv < dv {
                            let nd = du + new_w;
                            d_slice[vv] = nd;
                            p_slice[vv] = u;
                            heap.push(nd, v);
                        } else if dv + new_w + tu < du {
                            let nd = dv + new_w;
                            d_slice[uu] = nd;
                            p_slice[uu] = v;
                            heap.push(nd, u);
                        }
                    }
                    if heap.data.is_empty() {
                        state.country_ship_cost[c] = country_ship_cost_cache[c];
                        continue;
                    }
                    dijkstra_relax_heap_with_parent(state, None, edge_costs, d_slice, p_slice, heap, dec_rel_gain);
                } else if can_incremental {
                    // Exact Ramalingam-Reps dynamic SPT repair:
                    // Check O(1) parent pointers for each increased edge; invalidate ONLY the
                    // strict downstream SPT subtrees instead of re-running full `ns` Dijkstra.
                    *gen_counter = gen_counter.wrapping_add(1);
                    if *gen_counter == 0 {
                        affected_gen.fill(0);
                        *gen_counter = 1;
                    }
                    let cur_gen = *gen_counter;
                    affected_nodes.clear();
                    bfs_queue.clear();

                    for &(u, v, _old_w) in increased_edges.iter() {
                        let uu = u as usize;
                        let vv = v as usize;
                        if p_slice[vv] == u && affected_gen[vv] != cur_gen {
                            affected_gen[vv] = cur_gen;
                            affected_nodes.push(v);
                            bfs_queue.push(v);
                        } else if p_slice[uu] == v && affected_gen[uu] != cur_gen {
                            affected_gen[uu] = cur_gen;
                            affected_nodes.push(u);
                            bfs_queue.push(u);
                        }
                    }

                    let mut fell_back_full = false;
                    let max_aff = if increased_edges.len() <= 24 {
                        (ns * 2 / 3).max(64)
                    } else {
                        (ns / 3).max(24)
                    };
                    if !bfs_queue.is_empty() {
                        let adj_off = &state.adj_offset;
                        let adj_nb = &state.adj_neighbors;
                        let mut q_head = 0usize;
                        while q_head < bfs_queue.len() {
                            let xu = bfs_queue[q_head];
                            q_head += 1;
                            let x = xu as usize;
                            let start = adj_off[x];
                            let end = adj_off[x + 1];
                            for ei in start..end {
                                let w = adj_nb[ei];
                                let wu = w as usize;
                                if wu < ns && p_slice[wu] == xu && affected_gen[wu] != cur_gen {
                                    affected_gen[wu] = cur_gen;
                                    affected_nodes.push(w);
                                    bfs_queue.push(w);
                                }
                            }
                            if affected_nodes.len() > max_aff {
                                fell_back_full = true;
                                break;
                            }
                        }
                    }

                    if fell_back_full {
                        dijkstra_cached(state, cap, None, edge_costs, d_slice, p_slice, heap);
                    } else {
                        heap.clear();
                        if !affected_nodes.is_empty() {
                            // Reset invalidated subtree distances & parents.
                            for &xu in affected_nodes.iter() {
                                let x = xu as usize;
                                d_slice[x] = f32::INFINITY;
                                p_slice[x] = NO_PARENT;
                            }
                            // Seed each invalidated vertex from its best non-affected neighbor.
                            let adj_off = &state.adj_offset;
                            let adj_nb = &state.adj_neighbors;
                            let adj_ei = &state.adj_edge_idx;
                            for &xu in affected_nodes.iter() {
                                let x = xu as usize;
                                let mut best_d = f32::INFINITY;
                                let mut best_p = NO_PARENT;
                                let start = adj_off[x];
                                let end = adj_off[x + 1];
                                for ei in start..end {
                                    let p = adj_nb[ei];
                                    let pu = p as usize;
                                    if pu < ns && affected_gen[pu] != cur_gen {
                                        let dp = d_slice[pu];
                                        if dp.is_finite() {
                                            let cand = dp + edge_costs[adj_ei[ei]];
                                            if cand < best_d {
                                                best_d = cand;
                                                best_p = p;
                                            }
                                        }
                                    }
                                }
                                if best_d.is_finite() {
                                    d_slice[x] = best_d;
                                    p_slice[x] = best_p;
                                    heap.push(best_d, xu);
                                }
                            }
                        }
                        // Also apply any decreased edges outside the affected subtree.
                        for &(u, v, new_w) in decreased_edges.iter() {
                            let uu = u as usize;
                            let vv = v as usize;
                            let du = d_slice[uu];
                            let dv = d_slice[vv];
                            if du + new_w < dv {
                                let nd = du + new_w;
                                d_slice[vv] = nd;
                                p_slice[vv] = u;
                                heap.push(nd, v);
                            } else if dv + new_w < du {
                                let nd = dv + new_w;
                                d_slice[uu] = nd;
                                p_slice[uu] = v;
                                heap.push(nd, u);
                            }
                        }
                        if heap.data.is_empty() && affected_nodes.is_empty() {
                            state.country_ship_cost[c] = country_ship_cost_cache[c];
                            continue;
                        }
                        if !heap.data.is_empty() {
                            dijkstra_relax_heap_with_parent(
                                state,
                                None,
                                edge_costs,
                                d_slice,
                                p_slice,
                                heap,
                                0.0,
                            );
                        }
                    }
                } else {
                    dijkstra_cached(state, cap, None, edge_costs, d_slice, p_slice, heap);
                }

                // Cache shipping costs from country c capital to all other capitals.
                let mut sum_ship = 0.0f32;
                let mut cnt_ship = 0u32;
                let row_off = c * nc;
                for other in 0..nc {
                    let idx = row_off + other;
                    if c == other {
                        country_to_country[idx] = 0.0;
                        continue;
                    }
                    let ocap = state.country_capital_state[other] as usize;
                    let d = if ocap < ns && d_slice[ocap].is_finite() {
                        d_slice[ocap].min(DISCONNECTED_COST)
                    } else {
                        DISCONNECTED_COST
                    };
                    country_to_country[idx] = d;
                    sum_ship += d;
                    cnt_ship += 1;
                }
                let ship_c = if cnt_ship > 0 {
                    (sum_ship / cnt_ship as f32).clamp(0.25, DISCONNECTED_COST)
                } else {
                    1.0
                };
                state.country_ship_cost[c] = ship_c;
                country_ship_cost_cache[c] = ship_c;

                // Record distance-to-capital ONLY for states owned by c via CSR index.
                let st_start = country_states_off[c];
                let st_end = country_states_off[c + 1];
                for &su in &country_states_idx[st_start..st_end] {
                    let s = su as usize;
                    let ds = d_slice[s];
                    state_to_capital[s] = if ds.is_finite() {
                        ds.min(DISCONNECTED_COST)
                    } else {
                        DISCONNECTED_COST
                    };
                }
            }

            if prev_edge_costs.len() != ne {
                prev_edge_costs.resize(ne, 0.0);
            }
            prev_edge_costs.copy_from_slice(edge_costs);
            if use_cohort_stagger {
                let c_prev = &mut cohort_edge_costs[active_cohort];
                if !cohort_dec_ready || c_prev.len() != ne {
                    c_prev.resize(ne, 0.0);
                    c_prev.copy_from_slice(edge_costs);
                }
                cohort_valid[active_cohort] = true;
            } else {
                for k in 0..4 {
                    let c_prev = &mut cohort_edge_costs[k];
                    if c_prev.len() != ne {
                        c_prev.resize(ne, 0.0);
                    }
                    c_prev.copy_from_slice(edge_costs);
                    cohort_valid[k] = true;
                }
            }
            if prev_state_owner.len() != ns {
                prev_state_owner.resize(ns, 0);
            }
            prev_state_owner.copy_from_slice(&state.state_owner[..ns]);
            if prev_capitals.len() != nc {
                prev_capitals.resize(nc, 0);
            }
            prev_capitals.copy_from_slice(&state.country_capital_state[..nc]);
        }

        // Compute per-state EU5 proximity, effective control, and market access.
        for s in 0..ns {
            let owner = state.state_owner[s];
            let is_cap = owner >= 0
                && (owner as usize) < nc
                && state.country_capital_state[owner as usize] as usize == s;
            let d_cap = if owner >= 0 && (owner as usize) < nc {
                if is_cap {
                    0.0
                } else {
                    state_to_capital[s]
                }
            } else {
                DISCONNECTED_COST * 0.5
            };

            let disconnected =
                d_cap >= DISCONNECTED_COST - 1e-3 && !state.adj_neighbors.is_empty();
            // d_cap is in 100km units; multiply by 100.0 for the 950 km EU5 proximity decay constant.
            let prox = if is_cap {
                1.0
            } else if disconnected {
                0.15
            } else if (d_cap - prev_d_cap[s]).abs() <= 1e-6 {
                prev_prox[s]
            } else {
                let pv = (-(d_cap * 100.0) / 950.0).exp().clamp(0.15, 1.0);
                prev_d_cap[s] = d_cap;
                prev_prox[s] = pv;
                pv
            };
            state.state_proximity[s] = sanitize_finite(prox, 0.5);

            let admin_local_bonus = (bld_effect(state, s, BLD_ADMIN_CENTER) * 0.008).min(0.25);
            let decree_ctrl_bonus = if state.state_decree[s] == 3 { 0.12 } else { 0.0 };
            let inst_ctrl_bonus = if owner >= 0 && (owner as usize) < nc {
                let inst = state.country_institutions[owner as usize];
                inst[2] as f32 * 0.02 + inst[4] as f32 * 0.015
            } else {
                0.0
            };
            let control = (0.35 + 0.65 * prox + admin_local_bonus + decree_ctrl_bonus + inst_ctrl_bonus)
                .clamp(0.20, 1.0);
            state.state_control[s] = sanitize_finite(control, 0.75);

            let infra_ratio = (state.state_infra[s] / state.state_infra_used[s].max(0.5)).min(1.0);
            let local_factor = 0.20 + 0.80 * infra_ratio;
            let dist_factor = if disconnected {
                0.18
            } else {
                1.0 / (1.0 + 0.045 * d_cap.max(0.0))
            };
            let control_factor = 0.45 + 0.55 * control;
            let dev_factor = 1.0 - 0.35 * state.state_devastation[s].clamp(0.0, 1.0);
            let road_decree_boost = if state.state_decree[s] == 1 { 0.15 } else { 0.0 };
            let free_port_boost = if state.state_free_port[s] != 0 && state.state_coastal[s] != 0 {
                0.10
            } else {
                0.0
            };

            let access = (local_factor * dist_factor * control_factor * dev_factor
                + road_decree_boost
                + free_port_boost)
                .clamp(0.05, 1.0);
            state.state_market_access[s] = sanitize_finite(access, 0.5);
        }

        cache.n_states = ns;
        cache.n_countries = nc;
        cache.edge_count = state.edges.len();
        cache.valid = true;
        rail_changed
    });

    if need_rail_rebuild {
        rebuild_rail_edges(state);
    }
    state.logistics_dirty = false;
}

/// Rebuilds `state.export_rail_edges` with `[from_state, to_state]` pairs for visible railways.
/// Zero allocations after initial capacity warmup.
pub fn rebuild_rail_edges(state: &mut SimState) {
    state.export_rail_edges.clear();
    let ns = state.n_states;
    let nc = state.n_countries;
    if ns == 0 {
        return;
    }

    for e in &state.edges {
        if !matches!(e.kind, EdgeKind::Land | EdgeKind::River) {
            continue;
        }
        let a = e.from as usize;
        let b = e.to as usize;
        if a >= ns || b >= ns {
            continue;
        }
        let ra = state.bld_level[SimState::bld_idx(a, BLD_RAIL_DEPOT)] >= 1.0;
        let rb = state.bld_level[SimState::bld_idx(b, BLD_RAIL_DEPOT)] >= 1.0;
        if !ra && !rb {
            continue;
        }
        let show = if ra && rb {
            true
        } else {
            let oa = state.state_owner[a];
            let ob = state.state_owner[b];
            if oa >= 0 && oa == ob && (oa as usize) < nc {
                let other = if ra { b } else { a };
                let is_cap = state.country_capital_state[oa as usize] as usize == other;
                let has_hub = state.bld_level[SimState::bld_idx(other, BLD_ROAD_DEPOT)] >= 1.0
                    || state.bld_level[SimState::bld_idx(other, BLD_PORT_DOCK)] >= 1.0
                    || state.bld_level[SimState::bld_idx(other, BLD_URBAN_MARKET)] >= 1.0;
                is_cap || has_hub
            } else {
                false
            }
        };
        if show {
            state.export_rail_edges.push(e.from as f32);
            state.export_rail_edges.push(e.to as f32);
        }
    }
}

/// On-demand transparent causal breakdown of state administrative control for the State Inspector.
pub fn state_control_breakdown(state: &SimState, state_id: usize) -> Vec<(&'static str, f32)> {
    if state_id >= state.n_states {
        return Vec::new();
    }
    let prox = state.state_proximity[state_id].clamp(0.0, 1.0);
    let admin_local = (bld_effect(state, state_id, BLD_ADMIN_CENTER) * 0.008).min(0.25);
    let mut rows = vec![
        ("Base Governance", 0.35),
        ("Capital Proximity", 0.65 * prox),
    ];
    if admin_local > 0.001 {
        rows.push(("Local Administration", admin_local));
    }
    if state.state_decree[state_id] == 3 {
        rows.push(("Martial Law Decree", 0.12));
    }
    let owner = state.state_owner[state_id];
    if owner >= 0 && (owner as usize) < state.n_countries {
        let inst = state.country_institutions[owner as usize];
        if inst[2] > 0 {
            rows.push(("Policing Institution", inst[2] as f32 * 0.02));
        }
        if inst[4] > 0 {
            rows.push(("Provincial Administration", inst[4] as f32 * 0.015));
        }
    }
    rows
}

/// Marks the logistics graph dirty so the next tick recomputes shortest paths.
#[inline]
pub fn mark_dirty(state: &mut SimState) {
    state.logistics_dirty = true;
}

/// Invalidates the thread-local shortest-path cache (called on `init_from_binary` and
/// `load_full_bytes` so independent worlds/saves never reuse stale incremental distances).
pub fn invalidate_cache() {
    CACHE.with(|cell| {
        let mut c = cell.borrow_mut();
        c.valid = false;
        c.rail_sig = u64::MAX;
        c.cohort_valid = [false; 4];
        c.prev_d_cap.fill(-1.0);
    });
}

/// Returns cached shortest-path shipping cost between two countries' capitals.
pub fn country_pair_ship_cost(state: &SimState, from_country: usize, to_country: usize) -> f32 {
    if from_country == to_country {
        return 0.0;
    }
    if from_country >= state.n_countries || to_country >= state.n_countries {
        return DISCONNECTED_COST;
    }
    let cached = CACHE.with(|cell| {
        let cache = cell.borrow();
        if cache.valid
            && !state.logistics_dirty
            && cache.n_states == state.n_states
            && cache.n_countries == state.n_countries
            && cache.edge_count == state.edges.len()
        {
            Some(cache.country_to_country[from_country * state.n_countries + to_country])
        } else {
            None
        }
    });
    if let Some(cost) = cached {
        return cost;
    }
    let a = state.country_capital_state[from_country] as usize;
    let b = state.country_capital_state[to_country] as usize;
    transport_cost(state, a, b)
}

/// Returns cached transport cost from a state to its owner's capital.
pub fn state_to_capital_cost(state: &SimState, state_id: usize) -> f32 {
    if state_id >= state.n_states {
        return DISCONNECTED_COST;
    }
    let owner = state.state_owner[state_id];
    if owner < 0 || owner as usize >= state.n_countries {
        return DISCONNECTED_COST;
    }
    let cap = state.country_capital_state[owner as usize] as usize;
    if cap == state_id {
        return 0.0;
    }
    let cached = CACHE.with(|cell| {
        let cache = cell.borrow();
        if cache.valid
            && !state.logistics_dirty
            && cache.n_states == state.n_states
            && cache.n_countries == state.n_countries
            && cache.edge_count == state.edges.len()
        {
            Some(cache.state_to_capital[state_id])
        } else {
            None
        }
    });
    cached.unwrap_or_else(|| transport_cost(state, state_id, cap))
}

/// Returns shortest transport cost between two states under current ownership/infra.
pub fn transport_cost(state: &SimState, from_state: usize, to_state: usize) -> f32 {
    if from_state == to_state {
        return 0.0;
    }
    if from_state >= state.n_states || to_state >= state.n_states {
        return DISCONNECTED_COST;
    }
    CACHE.with(|cell| {
        let mut cache = cell.borrow_mut();
        if cache.dist.len() != state.n_states {
            cache.dist.resize(state.n_states, f32::INFINITY);
        }
        let LogisticsCache {
            ref mut dist,
            ref mut heap,
            ..
        } = *cache;
        dijkstra_into(state, from_state, Some(to_state), dist, heap);
        if dist[to_state].is_finite() {
            dist[to_state].clamp(MIN_EDGE_COST, DISCONNECTED_COST)
        } else {
            DISCONNECTED_COST
        }
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::state::{Agreement, GraphEdge};

    fn make_chain_state() -> SimState {
        let mut st = SimState::new(3, 2, 7);
        st.state_owner = vec![0, 0, 1];
        st.country_capital_state = vec![0, 2];
        st.state_terrain = vec![0, 2, 0]; // plains, mountains, plains
        st.edges.push(GraphEdge {
            from: 0,
            to: 1,
            distance_km: 150.0,
            terrain_mult: 1.5,
            kind: EdgeKind::Land,
        });
        st.edges.push(GraphEdge {
            from: 1,
            to: 2,
            distance_km: 150.0,
            terrain_mult: 1.2,
            kind: EdgeKind::River,
        });
        st.rebuild_adjacency();
        st
    }

    #[test]
    fn dijkstra_clears_dirty_and_scales_with_infra() {
        let mut st = make_chain_state();
        assert!(st.logistics_dirty);
        recompute_logistics_if_dirty(&mut st);
        assert!(!st.logistics_dirty);

        let base_cost = transport_cost(&st, 0, 2);
        let base_access = st.state_market_access[1];
        assert!(base_cost > 0.0 && base_cost.is_finite());
        assert!(base_access >= 0.05 && base_access <= 1.0);

        // Build roads and rail in states 0 and 1, canal in 1 and 2.
        st.bld_level[SimState::bld_idx(0, BLD_ROAD_DEPOT)] = 3.0;
        st.bld_level[SimState::bld_idx(1, BLD_RAIL_DEPOT)] = 2.0;
        st.bld_level[SimState::bld_idx(1, BLD_CANAL_LOCK)] = 2.0;
        st.bld_level[SimState::bld_idx(2, BLD_CANAL_LOCK)] = 2.0;
        mark_dirty(&mut st);
        recompute_logistics_if_dirty(&mut st);

        let improved_cost = transport_cost(&st, 0, 2);
        assert!(
            improved_cost < base_cost,
            "Expected improved_cost ({improved_cost}) < base_cost ({base_cost})"
        );
        assert!(
            st.state_market_access[1] >= base_access,
            "Expected improved access"
        );
        assert!(country_pair_ship_cost(&st, 0, 1) <= improved_cost + 1e-4);
        assert!(
            !st.export_rail_edges.is_empty(),
            "Expected visible rail edge when rail depot connects to same-owner road hub"
        );
    }

    #[test]
    fn embargo_spikes_edge_cost() {
        let mut st = make_chain_state();
        recompute_logistics_if_dirty(&mut st);
        let c_open = transport_cost(&st, 0, 2);

        st.agreements.push(Agreement {
            country_a: 0,
            country_b: 1,
            kind: AgreementKind::Embargo,
            active: true,
            started_week: 0,
        });
        mark_dirty(&mut st);
        recompute_logistics_if_dirty(&mut st);
        let c_embargo = transport_cost(&st, 0, 2);
        assert!(c_embargo > c_open * 3.0);
    }

    #[test]
    fn railway_complements_roads_without_replacing_them() {
        let mut st = make_chain_state();
        st.bld_level[SimState::bld_idx(0, BLD_ROAD_DEPOT)] = 2.0;
        st.bld_level[SimState::bld_idx(1, BLD_ROAD_DEPOT)] = 2.0;
        mark_dirty(&mut st);
        recompute_logistics_if_dirty(&mut st);

        let road_only_infra = st.state_infra[0];
        let road_only_cost = transport_cost(&st, 0, 1);

        // Adding a railway depot on top of roads must strictly add capacity and lower cost
        // while keeping the road depot level completely intact.
        st.bld_level[SimState::bld_idx(0, BLD_RAIL_DEPOT)] = 1.0;
        st.bld_level[SimState::bld_idx(1, BLD_RAIL_DEPOT)] = 1.0;
        mark_dirty(&mut st);
        recompute_logistics_if_dirty(&mut st);

        assert_eq!(st.bld_level[SimState::bld_idx(0, BLD_ROAD_DEPOT)], 2.0);
        assert_eq!(st.bld_level[SimState::bld_idx(1, BLD_ROAD_DEPOT)], 2.0);
        assert!(st.state_infra[0] > road_only_infra);
        assert!(transport_cost(&st, 0, 1) < road_only_cost);
    }
}
