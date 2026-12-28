//! Logistics, dirty-cached Dijkstra transport costs, and market access.
//! 100% universal: driven purely by graph geometry, terrain, rivers, straits,
//! endpoint building levels/PMs, wars, blockades, and embargoes.

use std::cell::RefCell;
use std::cmp::Ordering;
use std::collections::BinaryHeap;

use crate::catalog::{
    BLD_ADMIN_CENTER, BLD_CANAL_LOCK, BLD_PORT_DOCK, BLD_RAIL_DEPOT, BLD_ROAD_DEPOT,
    BLD_URBAN_MARKET, BUILDINGS, BUILDING_COUNT,
};
use crate::state::{AgreementKind, EdgeKind, SimState};

const DISCONNECTED_COST: f32 = 40.0;
const MIN_EDGE_COST: f32 = 0.05;
const MAX_EDGE_COST: f32 = 500.0;

#[derive(Clone, Copy, PartialEq)]
struct HeapNode {
    cost: f32,
    node: u16,
}

impl Eq for HeapNode {}

impl Ord for HeapNode {
    fn cmp(&self, other: &Self) -> Ordering {
        // Min-heap by finite cost; reverse order.
        other
            .cost
            .partial_cmp(&self.cost)
            .unwrap_or(Ordering::Equal)
            .then_with(|| other.node.cmp(&self.node))
    }
}

impl PartialOrd for HeapNode {
    fn partial_cmp(&self, other: &Self) -> Option<Ordering> {
        Some(self.cmp(other))
    }
}

/// Reusable scratch & dirty-cached shortest-path buffers (zero per-tick allocations).
struct LogisticsCache {
    n_states: usize,
    n_countries: usize,
    edge_count: usize,
    valid: bool,
    dist: Vec<f32>,
    heap: BinaryHeap<HeapNode>,
    state_to_capital: Vec<f32>,
    country_to_country: Vec<f32>,
    edge_costs: Vec<f32>,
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
            heap: BinaryHeap::new(),
            state_to_capital: Vec::new(),
            country_to_country: Vec::new(),
            edge_costs: Vec::new(),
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
        let cc_len = n_countries.saturating_mul(n_countries);
        if self.country_to_country.len() != cc_len {
            self.country_to_country.resize(cc_len, DISCONNECTED_COST);
        }
        if self.war_pair.len() != cc_len {
            self.war_pair.resize(cc_len, 0);
        }
        if self.embargo_pair.len() != cc_len {
            self.embargo_pair.resize(cc_len, 0);
        }
        if self.edge_costs.len() != n_edges {
            self.edge_costs.resize(n_edges, DISCONNECTED_COST);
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

/// Computes edge transit cost using precomputed war/embargo/interdiction tables (O(1)).
fn compute_edge_cost_fast(
    state: &SimState,
    edge_idx: usize,
    nc: usize,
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

    let road_a = bld_effect(state, a, BLD_ROAD_DEPOT);
    let road_b = bld_effect(state, b, BLD_ROAD_DEPOT);
    let rail_a = bld_effect(state, a, BLD_RAIL_DEPOT);
    let rail_b = bld_effect(state, b, BLD_RAIL_DEPOT);
    let canal_a = bld_effect(state, a, BLD_CANAL_LOCK);
    let canal_b = bld_effect(state, b, BLD_CANAL_LOCK);
    let port_a = bld_effect(state, a, BLD_PORT_DOCK);
    let port_b = bld_effect(state, b, BLD_PORT_DOCK);

    let eff_road = 0.4 * road_a.min(road_b) + 0.6 * (0.5 * (road_a + road_b));
    let eff_rail = 0.4 * rail_a.min(rail_b) + 0.6 * (0.5 * (rail_a + rail_b));
    let eff_canal = 0.4 * canal_a.min(canal_b) + 0.6 * (0.5 * (canal_a + canal_b));
    let eff_port = 0.4 * port_a.min(port_b) + 0.6 * (0.5 * (port_a + port_b));

    let base_cost = match e.kind {
        EdgeKind::Land => dist_units * t_mult / (1.0 + 0.045 * eff_road + 0.085 * eff_rail),
        EdgeKind::River => {
            dist_units * 0.48 * (0.7 + 0.3 * t_mult) / (1.0 + 0.065 * eff_canal + 0.020 * eff_road)
        }
        EdgeKind::Sea => dist_units * 0.30 / (1.0 + 0.050 * eff_port),
        EdgeKind::Strait => {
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

/// Runs Dijkstra from `source` using precomputed `edge_costs` (zero per-edge scans).
fn dijkstra_cached(
    state: &SimState,
    source: usize,
    target: Option<usize>,
    edge_costs: &[f32],
    dist: &mut [f32],
    heap: &mut BinaryHeap<HeapNode>,
) {
    let n = state.n_states;
    if source >= n || state.adj_offset.len() < n + 1 {
        return;
    }
    dist.fill(f32::INFINITY);
    heap.clear();

    dist[source] = 0.0;
    heap.push(HeapNode {
        cost: 0.0,
        node: source as u16,
    });

    while let Some(HeapNode { cost, node }) = heap.pop() {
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
            let w = edge_costs[state.adj_edge_idx[ei]];
            let next = cost + w;
            if next < dist[v] {
                dist[v] = next;
                heap.push(HeapNode {
                    cost: next,
                    node: v as u16,
                });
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
    heap: &mut BinaryHeap<HeapNode>,
) {
    let n = state.n_states;
    if source >= n || state.adj_offset.len() < n + 1 {
        return;
    }
    dist.fill(f32::INFINITY);
    heap.clear();

    dist[source] = 0.0;
    heap.push(HeapNode {
        cost: 0.0,
        node: source as u16,
    });

    while let Some(HeapNode { cost, node }) = heap.pop() {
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
                heap.push(HeapNode {
                    cost: next,
                    node: v as u16,
                });
            }
        }
    }
}

fn recompute_state_infra(state: &mut SimState) {
    let n = state.n_states;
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

        let bld_infra = bld_effect(state, s, BLD_ROAD_DEPOT)
            + bld_effect(state, s, BLD_PORT_DOCK)
            + bld_effect(state, s, BLD_CANAL_LOCK)
            + bld_effect(state, s, BLD_RAIL_DEPOT)
            + 0.35 * bld_effect(state, s, BLD_URBAN_MARKET);

        let owner = state.state_owner[s];
        let infra_scale = if owner >= 0 && (owner as usize) < state.n_countries {
            0.65 + 0.35 * state.country_infra_scale[owner as usize].clamp(0.4, 1.8)
        } else {
            1.0
        };
        let control_mult = 0.5 + 0.5 * state.state_control[s].clamp(0.0, 1.0);
        let dev_mult = 1.0 - 0.5 * state.state_devastation[s].clamp(0.0, 1.0);

        let supplied =
            ((terrain_base + coastal_base + river_base + bld_infra) * infra_scale * control_mult * dev_mult)
                .max(0.5);
        state.state_infra[s] = sanitize_finite(supplied, 1.0);

        let mut used = (state.state_pop_total[s].max(0.0) / 25_000.0).max(0.1);
        for b in 0..BUILDING_COUNT {
            let lvl = state.bld_level[SimState::bld_idx(s, b)].max(0.0);
            if lvl <= 0.0001 {
                continue;
            }
            let weight = match b {
                0..=5 => 1.1,   // extraction
                6..=14 => 1.6,  // industry
                15..=18 => 0.0, // logistics provides infra
                19..=22 => 0.7, // commerce
                _ => 0.5,       // civic
            };
            used += lvl * weight;
        }
        state.state_infra_used[s] = sanitize_finite(used.max(0.1), 1.0);
    }
}

/// Recomputes state infrastructure, used infrastructure, market access,
/// and country shipping costs whenever `state.logistics_dirty` is true.
pub fn recompute_logistics_if_dirty(state: &mut SimState) {
    if !state.logistics_dirty {
        return;
    }

    recompute_state_infra(state);

    let ns = state.n_states;
    let nc = state.n_countries;
    let ne = state.edges.len();

    CACHE.with(|cell| {
        let mut cache = cell.borrow_mut();
        cache.ensure_dims(ns, nc, ne);
        cache.state_to_capital.fill(DISCONNECTED_COST);
        cache.country_to_country.fill(DISCONNECTED_COST);
        cache.war_pair.fill(0);
        cache.embargo_pair.fill(0);
        cache.interdicted_state.fill(0);

        let LogisticsCache {
            ref mut dist,
            ref mut heap,
            ref mut state_to_capital,
            ref mut country_to_country,
            ref mut edge_costs,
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
        for t in &state.theaters {
            if !t.active {
                continue;
            }
            let fs = t.focus_state_id as usize;
            if fs < ns {
                interdicted_state[fs] = 1;
            }
            if t.attacker_supply < 0.45 || t.defender_supply < 0.45 {
                let ta = t.attacker_id as i32;
                let td = t.defender_id as i32;
                for s in 0..ns {
                    if state.state_coastal[s] != 0
                        && (state.state_owner[s] == ta || state.state_owner[s] == td)
                    {
                        interdicted_state[s] = 1;
                    }
                }
            }
        }

        // Precompute every edge cost exactly ONCE before running per-capital Dijkstras.
        for ei in 0..ne {
            edge_costs[ei] =
                compute_edge_cost_fast(state, ei, nc, war_pair, embargo_pair, interdicted_state);
        }

        for c in 0..nc {
            let cap = state.country_capital_state[c] as usize;
            if cap >= ns {
                continue;
            }
            dijkstra_cached(state, cap, None, edge_costs, dist, heap);

            // Cache shipping costs from country c capital to all other capitals.
            let mut sum_ship = 0.0f32;
            let mut cnt_ship = 0u32;
            for other in 0..nc {
                let idx = c * nc + other;
                if c == other {
                    country_to_country[idx] = 0.0;
                    continue;
                }
                let ocap = state.country_capital_state[other] as usize;
                let d = if ocap < ns && dist[ocap].is_finite() {
                    dist[ocap].min(DISCONNECTED_COST)
                } else {
                    DISCONNECTED_COST
                };
                country_to_country[idx] = d;
                sum_ship += d;
                cnt_ship += 1;
            }
            state.country_ship_cost[c] = if cnt_ship > 0 {
                (sum_ship / cnt_ship as f32).clamp(0.25, DISCONNECTED_COST)
            } else {
                1.0
            };

            // Record distance-to-capital for every state owned by c.
            for s in 0..ns {
                if state.state_owner[s] == c as i32 {
                    state_to_capital[s] = if dist[s].is_finite() {
                        dist[s].min(DISCONNECTED_COST)
                    } else {
                        DISCONNECTED_COST
                    };
                }
            }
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
            } else {
                (-(d_cap * 100.0) / 950.0).exp().clamp(0.15, 1.0)
            };
            state.state_proximity[s] = sanitize_finite(prox, 0.5);

            let admin_local_bonus = (bld_effect(state, s, BLD_ADMIN_CENTER) * 0.008).min(0.25);
            let control = (0.35 + 0.65 * prox + admin_local_bonus).clamp(0.20, 1.0);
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

            let access = (local_factor * dist_factor * control_factor * dev_factor).clamp(0.05, 1.0);
            state.state_market_access[s] = sanitize_finite(access, 0.5);
        }

        cache.n_states = ns;
        cache.n_countries = nc;
        cache.edge_count = state.edges.len();
        cache.valid = true;
    });

    rebuild_rail_edges(state);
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

/// Marks the logistics graph dirty so the next tick recomputes shortest paths.
#[inline]
pub fn mark_dirty(state: &mut SimState) {
    state.logistics_dirty = true;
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
}
