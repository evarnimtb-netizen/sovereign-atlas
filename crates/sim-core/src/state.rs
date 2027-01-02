//! Flat Struct-of-Arrays (SoA) simulation state and deterministic PRNG.
//! All memory is owned directly by Rust in linear WASM memory for zero-copy views.

use crate::catalog::{
    BUILDING_COUNT, GOOD_COUNT, GOODS, IG_COUNT, IG_DEFAULT_IDEOLOGY, LAW_CATEGORY_COUNT,
    PROFESSION_COUNT,
};

pub const SAVE_MAGIC: [u8; 4] = *b"SATL";
pub const SAVE_VERSION: u32 = 1;
pub const MAX_CABINET_ROLES: usize = 5; // 0=ruler, 1=chancellor, 2=treasurer, 3=marshal, 4=admiral
pub const MAX_ENVOYS: usize = 4; // 3 active by default, 4th unlocked for Great Powers / Diplomacy Era >= 2
pub const ACTIVIST_COUNT: usize = 6; // 6 dynamic organic Political Activist movements per country
pub const INSTITUTION_COUNT: usize = 5; // 0=Education, 1=Health, 2=Policing, 3=Social Welfare, 4=Colonial/Admin
pub const HISTORY_CAP: usize = 120;
pub const CHRONICLE_CAP: usize = 64;
pub const WORLD_NEWS_CAP: usize = 48;

pub const NEWS_WAR_DECLARED: u8 = 0;
pub const NEWS_PEACE_SIGNED: u8 = 1;
pub const NEWS_REALM_ANNEXED: u8 = 2;
pub const NEWS_DAUGHTER_FOUNDED: u8 = 3;
pub const NEWS_DAUGHTER_INDEPENDENT: u8 = 4;
pub const NEWS_REGIME_TRANSITION: u8 = 5;
pub const NEWS_CAMP_FOUNDED: u8 = 6;
pub const NEWS_CAMP_SETTLED: u8 = 7;
pub const NEWS_CAMP_EXILED: u8 = 8;
pub const NEWS_EXPEDITION_MILESTONE: u8 = 9;
pub const NEWS_COALITION_FORMED: u8 = 10;
pub const NEWS_GREAT_WONDER: u8 = 11;
pub const NEWS_TRADE_WAR: u8 = 12;
pub const NEWS_CRISIS_EVENT: u8 = 13;
pub const NEWS_FESTIVAL: u8 = 14;
pub const NEWS_PLAGUE: u8 = 15;

/// Compact per-country bespoke government mechanics state (persisted via `V9M2`, zero-alloc weekly tick).
#[derive(Clone, Copy, Debug)]
pub struct GovMechState {
    pub meter: f32,
    pub pressure: f32,
    pub active_decree: i8,
    pub decree_weeks_left: u16,
    pub cycle_weeks_left: u16,
    pub selected_slot: u8,
    pub transition_progress: f32,
    pub transition_target_gov: i8,
    pub crisis_active: bool,
    pub nickname_code: u8,
    pub favored_ig_mask: u8,
    pub action_cooldown: u8,
    pub last_note_code: u8,
}

impl Default for GovMechState {
    fn default() -> Self {
        Self {
            meter: 55.0,
            pressure: 18.0,
            active_decree: -1,
            decree_weeks_left: 0,
            cycle_weeks_left: 52,
            selected_slot: 0,
            transition_progress: 0.0,
            transition_target_gov: -1,
            crisis_active: false,
            nickname_code: 0,
            favored_ig_mask: 0,
            action_cooldown: 0,
            last_note_code: 0,
        }
    }
}

/// Active landless camp / horde / caravan / exiled court / mercenary / expedition polity (persisted via `V9L1`).
#[derive(Clone, Debug)]
pub struct CampState {
    pub country_id: u16,
    pub archetype: u8,
    pub host_state_id: u16,
    pub origin_country_id: i16,
    pub origin_state_id: i16,
    pub exiled_from_country_id: i16,
    pub modules: [u8; 6],
    pub provisions: f32,
    pub renown: f32,
    pub morale: f32,
    pub contract_employer: i16,
    pub contract_target_state: i16,
    pub contract_reward: f32,
    pub contract_weeks_left: u16,
    pub expedition_progress: f32,
    pub total_moves: u32,
    pub total_raids: u32,
    pub total_contracts_won: u32,
    pub color_rgb: [u8; 3],
    pub name: String,
}

/// Ring-buffered global chronicle / World News item (cap `WORLD_NEWS_CAP = 48`, persisted via `V9C2`).
#[derive(Clone, Debug)]
pub struct WorldNewsEntry {
    pub id: u32,
    pub week: u32,
    pub year: u16,
    pub kind: u8,
    pub country_a: i16,
    pub country_b: i16,
    pub state_id: i16,
    pub magnitude: f32,
    pub headline: String,
    pub subtext: String,
}

/// Fixed 512-bit country bitmask (zero heap allocation, supports up to 512 polities).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct BitSet512(pub [u64; 8]);

impl BitSet512 {
    pub const ZERO: Self = Self([0; 8]);

    #[inline]
    pub const fn from_u32(low: u32) -> Self {
        Self([low as u64, 0, 0, 0, 0, 0, 0, 0])
    }

    #[inline]
    pub const fn from_bitset256_words(low: [u64; 4]) -> Self {
        Self([low[0], low[1], low[2], low[3], 0, 0, 0, 0])
    }

    #[inline]
    pub const fn low_u32(self) -> u32 {
        self.0[0] as u32
    }

    #[inline]
    pub const fn is_empty(self) -> bool {
        (self.0[0]
            | self.0[1]
            | self.0[2]
            | self.0[3]
            | self.0[4]
            | self.0[5]
            | self.0[6]
            | self.0[7])
            == 0
    }

    #[inline]
    pub fn set(&mut self, bit: usize) {
        if bit < 512 {
            self.0[bit >> 6] |= 1u64 << (bit & 63);
        }
    }

    #[inline]
    pub fn clear(&mut self, bit: usize) {
        if bit < 512 {
            self.0[bit >> 6] &= !(1u64 << (bit & 63));
        }
    }

    #[inline]
    pub fn contains(self, bit: usize) -> bool {
        bit < 512 && (self.0[bit >> 6] & (1u64 << (bit & 63))) != 0
    }

    #[inline]
    pub fn count_ones(self) -> u32 {
        self.0[0].count_ones()
            + self.0[1].count_ones()
            + self.0[2].count_ones()
            + self.0[3].count_ones()
            + self.0[4].count_ones()
            + self.0[5].count_ones()
            + self.0[6].count_ones()
            + self.0[7].count_ones()
    }

    #[inline]
    pub fn write_ids_json(self, out: &mut String) {
        use std::fmt::Write;
        out.push('[');
        let mut first = true;
        for word in 0..8 {
            let mut w = self.0[word];
            while w != 0 {
                let tz = w.trailing_zeros() as usize;
                let id = (word << 6) + tz;
                if !first {
                    out.push(',');
                }
                first = false;
                let _ = write!(out, "{}", id);
                w &= w - 1;
            }
        }
        out.push(']');
    }
}

impl std::ops::BitOr for BitSet512 {
    type Output = Self;
    #[inline]
    fn bitor(self, rhs: Self) -> Self {
        Self([
            self.0[0] | rhs.0[0],
            self.0[1] | rhs.0[1],
            self.0[2] | rhs.0[2],
            self.0[3] | rhs.0[3],
            self.0[4] | rhs.0[4],
            self.0[5] | rhs.0[5],
            self.0[6] | rhs.0[6],
            self.0[7] | rhs.0[7],
        ])
    }
}

impl std::ops::BitOrAssign for BitSet512 {
    #[inline]
    fn bitor_assign(&mut self, rhs: Self) {
        for i in 0..8 {
            self.0[i] |= rhs.0[i];
        }
    }
}

impl std::ops::BitAnd for BitSet512 {
    type Output = Self;
    #[inline]
    fn bitand(self, rhs: Self) -> Self {
        Self([
            self.0[0] & rhs.0[0],
            self.0[1] & rhs.0[1],
            self.0[2] & rhs.0[2],
            self.0[3] & rhs.0[3],
            self.0[4] & rhs.0[4],
            self.0[5] & rhs.0[5],
            self.0[6] & rhs.0[6],
            self.0[7] & rhs.0[7],
        ])
    }
}

impl std::ops::BitAndAssign for BitSet512 {
    #[inline]
    fn bitand_assign(&mut self, rhs: Self) {
        for i in 0..8 {
            self.0[i] &= rhs.0[i];
        }
    }
}

impl std::ops::BitXor for BitSet512 {
    type Output = Self;
    #[inline]
    fn bitxor(self, rhs: Self) -> Self {
        Self([
            self.0[0] ^ rhs.0[0],
            self.0[1] ^ rhs.0[1],
            self.0[2] ^ rhs.0[2],
            self.0[3] ^ rhs.0[3],
            self.0[4] ^ rhs.0[4],
            self.0[5] ^ rhs.0[5],
            self.0[6] ^ rhs.0[6],
            self.0[7] ^ rhs.0[7],
        ])
    }
}

impl std::ops::BitXorAssign for BitSet512 {
    #[inline]
    fn bitxor_assign(&mut self, rhs: Self) {
        for i in 0..8 {
            self.0[i] ^= rhs.0[i];
        }
    }
}

impl std::ops::Not for BitSet512 {
    type Output = Self;
    #[inline]
    fn not(self) -> Self {
        Self([
            !self.0[0], !self.0[1], !self.0[2], !self.0[3],
            !self.0[4], !self.0[5], !self.0[6], !self.0[7],
        ])
    }
}

// ---- Deterministic PRNG ----

#[derive(Clone, Debug)]
pub struct Xoshiro128PlusPlus {
    s: [u32; 4],
}

impl Xoshiro128PlusPlus {
    pub fn from_seed(seed: u64) -> Self {
        let mut z = seed.wrapping_add(0x9e3779b97f4a7c15);
        let mut next64 = || {
            z = z.wrapping_add(0x9e3779b97f4a7c15);
            let mut r = z;
            r = (r ^ (r >> 30)).wrapping_mul(0xbf58476d1ce4e5b9);
            r = (r ^ (r >> 27)).wrapping_mul(0x94d049bb133111eb);
            r ^ (r >> 31)
        };
        let a = next64();
        let b = next64();
        let mut s = [a as u32, (a >> 32) as u32, b as u32, (b >> 32) as u32];
        if s == [0; 4] {
            s[0] = 1;
        }
        Self { s }
    }

    #[inline]
    pub const fn raw_state(&self) -> [u32; 4] {
        self.s
    }

    #[inline]
    pub fn from_raw_state(mut s: [u32; 4]) -> Self {
        if s == [0; 4] {
            s[0] = 1;
        }
        Self { s }
    }

    #[inline]
    pub fn next_u32(&mut self) -> u32 {
        let result = (self.s[0].wrapping_add(self.s[3]))
            .rotate_left(7)
            .wrapping_add(self.s[0]);
        let t = self.s[1] << 9;
        self.s[2] ^= self.s[0];
        self.s[3] ^= self.s[1];
        self.s[1] ^= self.s[2];
        self.s[0] ^= self.s[3];
        self.s[2] ^= t;
        self.s[3] = self.s[3].rotate_left(11);
        result
    }

    #[inline]
    pub fn next_f32(&mut self) -> f32 {
        (self.next_u32() >> 8) as f32 * (1.0 / 16777216.0)
    }

    #[inline]
    pub fn range_u32(&mut self, max_exclusive: u32) -> u32 {
        if max_exclusive == 0 {
            return 0;
        }
        self.next_u32() % max_exclusive
    }
}

// ---- Graph / Domain Records ----

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u8)]
pub enum EdgeKind {
    Land = 0,
    River = 1,
    Sea = 2,
    Strait = 3,
}

#[derive(Clone, Copy, Debug)]
pub struct GraphEdge {
    pub from: u16,
    pub to: u16,
    pub distance_km: f32,
    pub terrain_mult: f32,
    pub kind: EdgeKind,
}

#[derive(Clone, Copy, Debug)]
pub struct TradeRoute {
    pub id: u32,
    pub from_country: u16,
    pub to_country: u16,
    pub good_id: u8,
    pub volume: f32,
    pub profit: f32,
    pub tariff_paid: f32,
    pub active: bool,
    pub embargoed: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u8)]
pub enum AgreementKind {
    TradePact = 0,
    CustomsUnion = 1,
    Alliance = 2,
    Embargo = 3,
    DefensivePact = 4,
}

#[derive(Clone, Copy, Debug)]
pub struct Agreement {
    pub country_a: u16,
    pub country_b: u16,
    pub kind: AgreementKind,
    pub active: bool,
    pub started_week: u32,
}

#[derive(Clone, Debug)]
pub struct Leader {
    pub id: u32,
    pub name_seed: u32,
    pub assigned_country: i16, // -1 = universal talent pool
    pub role: u8,              // 0..4 cabinet, 5 ig_leader, 6 pool
    pub ig_id: u8,
    pub ideology_id: u8,
    /// Personal belief ID (`0..11`, e.g. 0=Technocrat, 1=Reformer, ..., 11=Agrarian Populist).
    pub personal_ideology: u8,
    pub age: u8,
    pub admin: u8,
    pub econ: u8,
    pub diplo: u8,
    pub military: u8,
    pub loyalty: f32,
    pub trait_flags: u32,
    pub alive: bool,
}

#[derive(Clone, Copy, Debug)]
pub struct LawEnactment {
    pub active: bool,
    pub category: u8,
    pub target_law: u8,
    pub progress: f32,
    pub chance: f32,
    pub stall_count: u8,
    /// Reading step (`0=First Reading`, `1=Second Reading`, `2=Third Reading / Final Assent`).
    pub reading: u8,
    /// Bitmask of IGs negotiated into supporting this bill (`1 << ig`).
    pub swayed_for_mask: u8,
    /// Bitmask of IGs pressured/rallied on this bill (`1 << ig`).
    pub pressured_mask: u8,
    /// Cumulative passage-odds bonus from player negotiation during this bill.
    pub ig_bonus: f32,
}

impl Default for LawEnactment {
    fn default() -> Self {
        Self {
            active: false,
            category: 0,
            target_law: 0,
            progress: 0.0,
            chance: 0.5,
            stall_count: 0,
            reading: 0,
            swayed_for_mask: 0,
            pressured_mask: 0,
            ig_bonus: 0.0,
        }
    }
}

/// Active Parliamentary Veto Vote (`kind = 1`) or Constitutional Referendum (`kind = 2`).
#[derive(Clone, Copy, Debug)]
pub struct PendingLawVote {
    pub active: bool,
    pub id: u32,
    pub kind: u8,
    pub country_id: u16,
    pub category: u8,
    pub prev_law: u8,
    pub target_law: u8,
    pub is_repeal: bool,
    pub for_clout: f32,
    pub against_clout: f32,
    pub abstain_clout: f32,
    pub public_support: f32,
    pub started_week: u32,
    pub due_week: u32,
    /// Per-IG vote stance: `+1 = FOR`, `0 = ABSTAIN`, `-1 = AGAINST`.
    pub ig_votes: [i8; IG_COUNT],
}

impl Default for PendingLawVote {
    fn default() -> Self {
        Self {
            active: false,
            id: 0,
            kind: 0,
            country_id: 0,
            category: 0,
            prev_law: 0,
            target_law: 0,
            is_repeal: false,
            for_clout: 0.0,
            against_clout: 0.0,
            abstain_clout: 0.0,
            public_support: 0.5,
            started_week: 0,
            due_week: 0,
            ig_votes: [0; IG_COUNT],
        }
    }
}

pub const MAX_PENDING_CHAINS: usize = 3;

/// Active brewing Stage II / Stage III multi-stage crisis chain slot.
#[derive(Clone, Copy, Debug, Default)]
pub struct PendingCrisisChain {
    /// Event kind (`120..=137` Stage II variants, `140..=145` Stage III climaxes), `0` = empty.
    pub kind: u8,
    /// Crisis family (`0`=Financial, `1`=Labor, `2`=Media, `3`=Showcase, `4`=Frontier, `5`=Relief).
    pub family: u8,
    /// `2` = Stage II variant, `3` = Stage III climax.
    pub stage: u8,
    /// Primary Interest Group (`0..8`).
    pub ig_id: u8,
    /// Reason code explaining why this specific variant branched (`0..=7`).
    pub reason: u8,
    /// Current tension level (`0..=100`); `>= 75` accelerates countdown and marks Critical.
    pub tension: u8,
    pub start_week: u32,
    pub due_week: u32,
}

#[derive(Clone, Copy, Debug)]
pub struct PendingEvent {
    pub id: u32,
    pub country_id: u16,
    pub kind: u8,
    pub law_category: u8,
    pub target_law: u8,
    pub ig_id: u8,
    pub expires_week: u32,
    pub resolved: bool,
}

#[derive(Clone, Copy, Debug)]
pub struct War {
    pub id: u32,
    pub attacker_id: u16,
    pub defender_id: u16,
    pub war_support_a: f32,
    pub war_support_b: f32,
    pub start_year: u16,
    pub goal_kind: u8,
    pub goal_state_id: i16,
    pub active: bool,
}

pub const SKIRMISH_LOG_CAP: usize = 12;

#[derive(Clone, Copy, Debug, Default)]
pub struct SkirmishLogEntry {
    pub week: u32,
    pub war_id: u32,
    pub state_id: u16,
    pub attacker_id: u16,
    pub defender_id: u16,
    pub cas_a: u32,
    pub cas_b: u32,
    pub river_penalty_pct: u8,
    pub captured: bool,
    pub front_delta_x10: i16,
}

#[derive(Clone, Copy, Debug)]
pub struct Theater {
    pub id: u32,
    pub war_id: u32,
    pub attacker_id: u16,
    pub defender_id: u16,
    pub front_progress: f32, // -100 (defender pushes) .. +100 (attacker pushes)
    pub attacker_supply: f32,
    pub defender_supply: f32,
    pub attacker_strength: f32,
    pub defender_strength: f32,
    pub attacker_posture: u8, // 0=hold, 1=advance, 2=defend
    pub defender_posture: u8,
    pub casualties_a: f32,
    pub casualties_b: f32,
    pub focus_state_id: u16,
    /// Theater supply priority: 0=Normal, 1=High Supply (+15% supply, extra arms draw), 2=Economy (-15% supply, lower arms draw).
    pub priority: u8,
    /// Assigned general index (`0` = Marshal, `1..=4` = cabinet/commander slot).
    pub general_idx: u8,
    pub active: bool,
}

#[derive(Clone, Copy, Debug)]
pub struct ConstructionItem {
    pub country_id: u16,
    pub state_id: u16,
    pub building_id: u8,
    pub target_levels: u16,
    pub progress: f32,
    pub total_cost: f32,
    pub from_private: bool,
}

#[derive(Clone, Copy, Debug)]
pub struct Notification {
    pub id: u32,
    pub week: u32,
    pub severity: u8, // 0=info, 1=warn, 2=alert
    pub code: u16,
    pub country_id: i16,
    pub state_id: i16,
}

#[derive(Clone, Copy, Debug)]
pub struct DiplomaticPlay {
    pub id: u32,
    pub initiator: u16,
    pub target: u16,
    pub goal_kind: u8,
    pub goal_state_id: i16,
    pub stage: u8,
    pub weeks_left: u8,
    pub escalation: f32,
    pub backers_init: BitSet512,
    pub backers_targ: BitSet512,
    pub active: bool,
}

#[derive(Clone, Copy, Debug)]
pub struct JournalEntry {
    pub template_id: u8,
    pub country_id: u16,
    pub progress: f32,
    pub active: bool,
    pub completed: bool,
    pub triggered_week: u32,
}

#[derive(Clone, Copy, Debug)]
pub struct ChronicleEntry {
    pub week: u32,
    pub kind: u8,
    pub country_a: i16,
    pub country_b: i16,
    pub value: i32,
}

/// Recent action performed by the player-delegated AI ministers (ring buffer, shown in the Ledger).
#[derive(Clone, Copy, Debug)]
pub struct AiLogEntry {
    pub week: u32,
    pub country_id: u16,
    /// 0=Economy/Build, 1=Trade/Tariffs, 2=Taxes/Budget, 3=Military, 4=Diplomacy, 5=Research, 6=Politics/Laws
    pub domain: u8,
    /// Action code interpreted by the JS/ledger layer (see `ai.rs` `AI_ACT_*`).
    pub code: u16,
    pub arg_a: i32,
    pub arg_b: i32,
}

pub const AI_LOG_CAP: usize = 64;
/// Number of emergent strategic AI doctrine axes.
pub const AI_DOCTRINE_AXES: usize = 8;

/// Compact per-country strategic AI state (20 bytes, zero heap allocs, persisted via `V9I1`).
#[derive(Clone, Copy, Debug)]
pub struct AiMemory {
    /// Primary emergent strategic archetype (`0..8`, see `ai::AI_ARCH_*`).
    pub primary_archetype: u8,
    /// Secondary emergent strategic archetype (`0..8`).
    pub secondary_archetype: u8,
    /// High-level strategic focus (`0..10`, see `ai::AI_GOAL_*`).
    pub strategic_goal: u8,
    /// Most urgent bottleneck good ID (`0..53`), or `255` if balanced.
    pub target_bottleneck_good: u8,
    /// Quantized (0..255) 8-axis emergent doctrine weights.
    pub doctrine_weights: [u8; AI_DOCTRINE_AXES],
    /// Country ID this AI currently treats as its primary strategic rival (`-1` = none).
    pub rival_focus: i16,
    /// Consecutive AI reviews spent in weekly budget deficit.
    pub deficit_streak: u8,
    /// Quantized (0..255) military & fiscal readiness score for opportunistic plays.
    pub war_prep_score: u8,
    /// Last simulation week when full strategic doctrine review ran.
    pub last_review_week: u32,
}

impl Default for AiMemory {
    fn default() -> Self {
        Self {
            primary_archetype: 0,
            secondary_archetype: 1,
            strategic_goal: 0,
            target_bottleneck_good: 255,
            doctrine_weights: [32; AI_DOCTRINE_AXES],
            rival_focus: -1,
            deficit_streak: 0,
            war_prep_score: 0,
            last_review_week: 0,
        }
    }
}

/// `country_auto_mask` bit 8: never auto-borrow beyond the safe credit headroom.
pub const AUTO_GUARD_NO_DEBT: u16 = 1 << 8;
/// `country_auto_mask` bit 9: never auto-declare war.
pub const AUTO_GUARD_NO_WAR: u16 = 1 << 9;
pub const BANKRUPTCY_COOLDOWN_WEEKS: u32 = 520;

/// Per-state aggregated Historical Monument gameplay modifiers (additive if a state hosts 2+ landmarks).
/// Stored as decimal fractions (e.g. `0.12` = `+12%`). All fields default to `0.0`.
#[derive(Clone, Copy, Debug, Default)]
pub struct StateMonumentBuffs {
    pub prestige_pct: f32,
    pub research_pct: f32,
    pub authority_pct: f32,
    pub trade_pct: f32,
    pub mil_quality_pct: f32,
    pub state_gdp_pct: f32,
    pub defense_pct: f32,
    pub literacy_gain: f32,
}

// ---- Flat SoA SimState ----

pub struct SimState {
    pub n_states: usize,
    pub n_countries: usize,
    pub start_year: u16,
    pub total_weeks: u32,
    pub player_country_id: u16,
    pub rng: Xoshiro128PlusPlus,
    pub next_id: u32,

    // State-level arrays (len = n_states)
    pub state_owner: Vec<i32>,
    pub state_initial_owner: Vec<i32>,
    pub state_terrain: Vec<u8>, // 0=plains,1=hills,2=mountains,3=marsh,4=forest,5=steppe
    pub state_climate: Vec<u8>, // 0=temperate,1=arid/med,2=subtropical/monsoon,3=tropical/equatorial,4=boreal
    pub state_coastal: Vec<u8>,
    pub state_harbor: Vec<f32>,
    pub state_river: Vec<u8>, // 0=none, 1..=9 river id
    pub state_area_km2: Vec<f32>,
    /// Flat (n_states * 6): [grain, wood, coal, iron, fiber, oil] caps.
    pub state_res_caps: Vec<f32>,
    /// Flat (n_states * GOOD_COUNT): per-good regional deposit/specialization endowment (0..~1.5).
    pub state_good_endow: Vec<f32>,
    pub state_market_access: Vec<f32>,
    pub state_infra: Vec<f32>,
    pub state_infra_used: Vec<f32>,
    pub state_control: Vec<f32>,
    pub state_proximity: Vec<f32>,
    pub state_unrest: Vec<f32>,
    pub state_gdp: Vec<f32>,
    pub state_pop_total: Vec<f32>,
    pub state_avg_sol: Vec<f32>,
    pub state_avg_lit: Vec<f32>,
    pub state_trade_vol: Vec<f32>,
    pub state_devastation: Vec<f32>,
    /// Per-state active Decree (`0=None, 1=Road Maintenance, 2=Encourage Industry, 3=Martial Law, 4=Promote Literacy, 5=Tax Relief`).
    pub state_decree: Vec<u8>,
    pub state_occupied_by: Vec<i32>,
    /// Per-state Free Port designation (`1` = coastal Free Port waiving port friction & boosting access).
    pub state_free_port: Vec<u8>,
    /// Per-state Historical Monument buffs (zero-initialized; dynamically follows state owner).
    pub state_monuments: Vec<StateMonumentBuffs>,
    pub has_any_monument: bool,
    /// Pre-aggregated per-country Historical Monument modifiers (updated in O(ns) when `has_any_monument`).
    pub country_monument_prestige_pct: Vec<f32>,
    pub country_monument_research_pct: Vec<f32>,
    pub country_monument_authority_pct: Vec<f32>,
    pub country_monument_trade_pct: Vec<f32>,
    pub country_monument_mil_quality_pct: Vec<f32>,
    pub country_monument_defense_pct: Vec<f32>,

    // Fixed-slot Pops: len = n_states * PROFESSION_COUNT (12)
    pub pop_count: Vec<f32>,
    pub pop_wage: Vec<f32>,
    pub pop_sol: Vec<f32>,
    pub pop_literacy: Vec<f32>,
    pub pop_unrest: Vec<f32>,
    pub pop_wealth: Vec<f32>,

    // Fixed-slot Buildings: len = n_states * BUILDING_COUNT (27)
    pub bld_level: Vec<f32>,
    pub bld_pm: Vec<u8>,
    pub bld_employment: Vec<f32>,
    pub bld_profit: Vec<f32>,
    pub bld_subsidy: Vec<u8>,
    pub bld_occupancy: Vec<f32>,
    // Victoria 3 Building Ownership shares (normalized to sum to 1.0) & foreign owner ID
    pub bld_own_aristocracy: Vec<f32>,
    pub bld_own_merchants: Vec<f32>,
    pub bld_own_capitalists: Vec<f32>,
    pub bld_own_state: Vec<f32>,
    pub bld_own_foreign: Vec<f32>,
    /// `u16::MAX` when no foreign owner, else owning country ID `0..n_countries-1`.
    pub bld_foreign_country: Vec<u16>,
    /// Per-building AI lock flag (`1` = delegated AI ministers must not touch this slot).
    pub bld_locked: Vec<u8>,

    // Country-level arrays (len = n_countries)
    pub country_capital_state: Vec<u16>,
    pub country_treasury: Vec<f32>,
    pub country_debt: Vec<f32>,
    pub country_credit_limit: Vec<f32>,
    pub country_interest_rate: Vec<f32>,
    pub country_income: Vec<f32>,
    pub country_expense: Vec<f32>,
    pub country_gdp: Vec<f32>,
    pub country_pop: Vec<f32>,
    pub country_sol: Vec<f32>,
    pub country_literacy: Vec<f32>,
    pub country_avg_access: Vec<f32>,
    pub country_ship_cost: Vec<f32>,
    pub country_legitimacy: Vec<f32>,
    pub country_authority: Vec<f32>,
    pub country_bureaucracy: Vec<f32>,
    pub country_innovation: Vec<f32>,
    pub country_tech_level: Vec<u8>,
    pub country_tech_progress: Vec<f32>,
    pub country_active_tech: Vec<i8>,
    pub country_tech_unlocked: Vec<u32>,
    pub country_tech_pts: Vec<f32>,
    pub relations: Vec<f32>,
    pub rival_mask: Vec<BitSet512>,
    pub country_prestige: Vec<f32>,
    pub country_inflation: Vec<f32>,
    pub country_investment_pool: Vec<f32>,
    pub country_construction_pts: Vec<f32>,
    pub country_military_power: Vec<f32>,
    pub country_tax_rate: Vec<f32>,
    pub country_tariff_level: Vec<f32>,
    pub country_admin_scale: Vec<f32>,
    pub country_military_scale: Vec<f32>,
    pub country_infra_scale: Vec<f32>,
    /// Era-gated active good bitmask per country (`bit g` set when good `g` is unlocked).
    pub country_good_mask: Vec<u128>,
    /// Weekly consumption-tax revenue accumulated by the economy tick (treasury units).
    pub country_consumption_income: Vec<f32>,
    /// Week of the last declared bankruptcy (`u32::MAX` = never).
    pub country_bankrupt_week: Vec<u32>,
    /// 3-factor military split (scales 0.25..2.0): manpower size, troop quality, supply & logistics.
    pub country_mil_manpower: Vec<f32>,
    pub country_mobilized: Vec<u8>,
    pub country_mob_progress: Vec<f32>,
    pub country_mil_quality: Vec<f32>,
    pub country_mil_supply: Vec<f32>,
    /// Delegated-AI domain bits 0..6 + guardrail bits 8 (no auto debt) / 9 (no auto war).
    pub country_auto_mask: Vec<u16>,
    /// Trade route IDs locked against AI edits.
    pub locked_routes: Vec<u32>,
    pub ai_log: Vec<AiLogEntry>,
    /// Foreign Exchange (hard-currency clearing reserve) used by Command Economies for international trade (`V9X1`).
    pub country_fx_reserve: Vec<f32>,
    /// Weekly net FX trade clearing delta (`exports_fx - imports_fx`).
    pub country_fx_weekly_net: Vec<f32>,
    /// Physical construction material fulfillment ratio (`0.25..1.0`) for Command Economy direct builds.
    pub country_plan_mat_cov: Vec<f32>,
    /// Remaining weeks of Comeback Momentum after defusing a Stage II crisis or surviving a Stage III climax (`V9B1`).
    pub country_comeback_weeks: Vec<u16>,
    /// Per-country emergent strategic AI doctrine & compact memory (persisted via optional `V9I1` trailer).
    pub ai_memory: Vec<AiMemory>,
    /// Flat (n_countries * LAW_CATEGORY_COUNT)
    pub country_laws: Vec<u8>,
    /// Per-country 5 national institutions (`0..=5`): [Education, Health, Policing, Social Welfare, Colonial/Admin].
    pub country_institutions: Vec<[u8; INSTITUTION_COUNT]>,
    /// Regional cultural leader naming pool (`0=French, 1=Iberian, 2=British, 3=Italian, 4=Germanic, 5=Nordic, 6=Polish/Slavic, 7=Russian, 8=Ottoman/Balkan`).
    pub country_name_culture: Vec<u8>,
    pub country_enactments: Vec<LawEnactment>,
    /// Per-country active Parliamentary Veto Vote or Constitutional Referendum.
    pub country_votes: Vec<PendingLawVote>,
    /// Flat (n_countries * LAW_CATEGORY_COUNT) cooldown weeks before a law category can be altered again.
    pub law_change_cooldown: Vec<u16>,
    pub country_cabinet: Vec<[i32; MAX_CABINET_ROLES]>,

    // Automated Diplomacy Envoys (3 default, 4th unlocked for Great Powers / Era >= 2)
    /// Per-country envoy task mode (`0=Manual`, `1=Neighbors`, `2=Allies`, `3=GreatPowers`, `4=CalmOutraged`, `5=UndermineRivals`, `6=TradePartners`).
    pub envoy_tasks: Vec<[u8; MAX_ENVOYS]>,
    /// Current target country ID per envoy slot (`-1` = idle/no target).
    pub envoy_targets: Vec<[i16; MAX_ENVOYS]>,
    /// Live monthly relations delta per envoy slot (e.g. `+2.4` or `-2.2`).
    pub envoy_monthly_delta: Vec<[f32; MAX_ENVOYS]>,

    // Interest groups: flat (n_countries * IG_COUNT)
    pub ig_clout: Vec<f32>,
    pub ig_approval: Vec<f32>,
    pub ig_in_gov: Vec<u8>,
    pub ig_marginalized: Vec<u8>,
    pub ig_ideology: Vec<u8>,
    pub ig_leader_id: Vec<i32>,
    /// Player stance per IG (`-1` Suppress, `0` Neutral, `+1` Bolster), flat (n_countries * IG_COUNT).
    pub ig_stance: Vec<i8>,
    /// Political Activist movements per country, flat (n_countries * ACTIVIST_COUNT).
    pub activist_stance: Vec<i8>,
    pub activist_support: Vec<f32>,
    pub activist_radicalism: Vec<f32>,

    /// Worldwide 4-tier LOD Varn political opinion & institution engine.
    pub varn: crate::varn::VarnWorld,

    // Markets: flat (n_countries * GOOD_COUNT)
    pub mkt_supply: Vec<f32>,
    pub mkt_demand: Vec<f32>,
    pub mkt_price: Vec<f32>,
    pub mkt_prev_price: Vec<f32>,
    pub mkt_stockpile: Vec<f32>,
    pub mkt_tariff: Vec<f32>,
    /// Per-good export duty / bounty (`-0.30..0.0` = Export Bounty, `0.0..0.75` = Export Duty), flat (n_countries * GOOD_COUNT).
    pub mkt_export_tariff: Vec<f32>,
    pub mkt_imported: Vec<f32>,
    pub mkt_exported: Vec<f32>,
    /// Per-good ad-valorem consumption tax (0..0.40), flat (n_countries * GOOD_COUNT).
    pub mkt_consumption_tax: Vec<f32>,
    /// Actual weekly net customs duties collected from active trade routes (zero double-count).
    pub country_tariff_collected: Vec<f32>,

    // Dirty-cached logistics graph
    pub edges: Vec<GraphEdge>,
    pub adj_offset: Vec<usize>,
    pub adj_neighbors: Vec<u16>,
    pub adj_edge_idx: Vec<usize>,
    pub logistics_dirty: bool,

    // Dynamic records
    pub trade_routes: Vec<TradeRoute>,
    pub agreements: Vec<Agreement>,
    pub leaders: Vec<Leader>,
    pub pending_events: Vec<PendingEvent>,
    /// In-memory ring of last 8 catalog event kinds (never serialized; avoids repeats).
    pub recent_event_kinds: [u8; 8],
    pub recent_event_cursor: u8,
    /// Week when the last event fired for the player country (serialized in `V9R1` for deterministic pity cadence).
    pub last_player_event_week: u32,
    /// Multi-slot Stage II / Stage III crisis chain queue (persisted via optional `V9S1` trailer).
    pub pending_chains: [PendingCrisisChain; MAX_PENDING_CHAINS],
    pub wars: Vec<War>,
    pub theaters: Vec<Theater>,
    /// Ephemeral ring of recent theater skirmishes & province captures (never serialized).
    pub skirmish_log: Vec<SkirmishLogEntry>,
    pub construction_queue: Vec<ConstructionItem>,
    pub colonies: Vec<crate::colonization::ColonyCharter>,
    pub daughters: Vec<crate::daughters::DaughterRecord>,
    pub staged_daughter_states: Vec<u16>,
    pub notifications: Vec<Notification>,
    pub diplomatic_plays: Vec<DiplomaticPlay>,
    pub journal_entries: Vec<JournalEntry>,
    pub chronicle: Vec<ChronicleEntry>,
    /// Per-country bespoke government mechanics (`len == n_countries`, persisted via `V9M2`).
    pub gov_mech: Vec<GovMechState>,
    /// Active landless camp polities (persisted via `V9L1`).
    pub camps: Vec<CampState>,
    /// Global World News ring buffer (cap `WORLD_NEWS_CAP = 48`, persisted via `V9C2`).
    pub world_news: Vec<WorldNewsEntry>,

    // Yearly historical time-series (ring / capped at HISTORY_CAP = 120)
    pub history_len: usize,
    pub history_year: Vec<u16>,
    pub history_gdp: Vec<f32>,
    pub history_pop: Vec<f32>,
    pub history_sol: Vec<f32>,
    pub history_treasury: Vec<f32>,

    // Export scratch buffers for zero-copy JS map rendering
    pub export_metric: Vec<f32>,
    pub export_arcs: Vec<f32>,
    pub export_rail_edges: Vec<f32>,
    pub export_lens: Vec<f32>,
    pub export_lens_elig: Vec<u8>,
    pub export_version: u32,
}

impl SimState {
    pub fn new(n_states: usize, n_countries: usize, seed: u64) -> Self {
        let pops_len = n_states * PROFESSION_COUNT;
        let blds_len = n_states * BUILDING_COUNT;
        let igs_len = n_countries * IG_COUNT;
        let mkt_len = n_countries * GOOD_COUNT;

        let mut mkt_price = vec![0.0; mkt_len];
        let mut mkt_prev_price = vec![0.0; mkt_len];
        for c in 0..n_countries {
            for g in 0..GOOD_COUNT {
                let idx = c * GOOD_COUNT + g;
                mkt_price[idx] = GOODS[g].base_price;
                mkt_prev_price[idx] = GOODS[g].base_price;
            }
        }

        let mut ig_ideology = vec![0u8; igs_len];
        let mut ig_in_gov = vec![0u8; igs_len];
        let mut ig_clout = vec![1.0 / IG_COUNT as f32; igs_len];
        for c in 0..n_countries {
            for ig in 0..IG_COUNT {
                let idx = c * IG_COUNT + ig;
                ig_ideology[idx] = IG_DEFAULT_IDEOLOGY[ig];
                ig_in_gov[idx] = if ig == 0 || ig == 7 { 1 } else { 0 };
                ig_clout[idx] = match ig {
                    0 => 0.28,
                    5 => 0.20,
                    7 => 0.14,
                    4 => 0.12,
                    6 => 0.10,
                    3 => 0.08,
                    1 => 0.05,
                    _ => 0.03,
                };
            }
        }

        Self {
            n_states,
            n_countries,
            start_year: 1667,
            total_weeks: 0,
            player_country_id: 0,
            rng: Xoshiro128PlusPlus::from_seed(seed),
            next_id: 1,

            state_owner: vec![0; n_states],
            state_initial_owner: vec![0; n_states],
            state_terrain: vec![0; n_states],
            state_climate: vec![0; n_states],
            state_coastal: vec![0; n_states],
            state_harbor: vec![0.0; n_states],
            state_river: vec![0; n_states],
            state_area_km2: vec![10_000.0; n_states],
            state_res_caps: vec![5.0; n_states * 6],
            state_good_endow: vec![0.0; n_states * GOOD_COUNT],
            state_market_access: vec![0.75; n_states],
            state_infra: vec![10.0; n_states],
            state_infra_used: vec![5.0; n_states],
            state_control: vec![0.85; n_states],
            state_proximity: vec![0.85; n_states],
            state_unrest: vec![0.08; n_states],
            state_gdp: vec![100.0; n_states],
            state_pop_total: vec![100_000.0; n_states],
            state_avg_sol: vec![8.0; n_states],
            state_avg_lit: vec![0.25; n_states],
            state_trade_vol: vec![0.0; n_states],
            state_devastation: vec![0.0; n_states],
            state_decree: vec![0; n_states],
            state_occupied_by: vec![-1; n_states],
            state_free_port: vec![0; n_states],
            state_monuments: vec![StateMonumentBuffs::default(); n_states],
            has_any_monument: false,
            country_monument_prestige_pct: vec![0.0; n_countries],
            country_monument_research_pct: vec![0.0; n_countries],
            country_monument_authority_pct: vec![0.0; n_countries],
            country_monument_trade_pct: vec![0.0; n_countries],
            country_monument_mil_quality_pct: vec![0.0; n_countries],
            country_monument_defense_pct: vec![0.0; n_countries],

            pop_count: vec![0.0; pops_len],
            pop_wage: vec![1.0; pops_len],
            pop_sol: vec![8.0; pops_len],
            pop_literacy: vec![0.25; pops_len],
            pop_unrest: vec![0.08; pops_len],
            pop_wealth: vec![10.0; pops_len],

            bld_level: vec![0.0; blds_len],
            bld_pm: vec![0; blds_len],
            bld_employment: vec![0.0; blds_len],
            bld_profit: vec![0.0; blds_len],
            bld_subsidy: vec![0; blds_len],
            bld_occupancy: vec![1.0; blds_len],
            bld_own_aristocracy: vec![0.0; blds_len],
            bld_own_merchants: vec![0.0; blds_len],
            bld_own_capitalists: vec![0.0; blds_len],
            bld_own_state: vec![1.0; blds_len],
            bld_own_foreign: vec![0.0; blds_len],
            bld_foreign_country: vec![u16::MAX; blds_len],
            bld_locked: vec![0; blds_len],

            country_capital_state: vec![0; n_countries],
            country_treasury: vec![30_000.0; n_countries],
            country_debt: vec![0.0; n_countries],
            country_credit_limit: vec![100_000.0; n_countries],
            country_interest_rate: vec![0.05; n_countries],
            country_income: vec![0.0; n_countries],
            country_expense: vec![0.0; n_countries],
            country_gdp: vec![0.0; n_countries],
            country_pop: vec![0.0; n_countries],
            country_sol: vec![8.0; n_countries],
            country_literacy: vec![0.25; n_countries],
            country_avg_access: vec![0.75; n_countries],
            country_ship_cost: vec![1.0; n_countries],
            country_legitimacy: vec![0.65; n_countries],
            country_authority: vec![100.0; n_countries],
            country_bureaucracy: vec![100.0; n_countries],
            country_innovation: vec![1.0; n_countries],
            country_tech_level: vec![0; n_countries],
            country_tech_progress: vec![0.0; n_countries],
            country_active_tech: vec![-1; n_countries],
            country_tech_unlocked: vec![0; n_countries],
            country_tech_pts: vec![0.0; n_countries],
            relations: vec![0.0; n_countries * n_countries],
            rival_mask: vec![BitSet512::ZERO; n_countries],
            country_prestige: vec![10.0; n_countries],
            country_inflation: vec![0.01; n_countries],
            country_investment_pool: vec![4_000.0; n_countries],
            country_construction_pts: vec![10.0; n_countries],
            country_military_power: vec![20.0; n_countries],
            country_tax_rate: vec![0.22; n_countries],
            country_tariff_level: vec![0.14; n_countries],
            country_admin_scale: vec![1.0; n_countries],
            country_military_scale: vec![1.0; n_countries],
            country_infra_scale: vec![1.0; n_countries],
            country_good_mask: vec![crate::catalog::good_mask_for_tech(0); n_countries],
            country_consumption_income: vec![0.0; n_countries],
            country_bankrupt_week: vec![0; n_countries],
            country_mil_manpower: vec![1.0; n_countries],
            country_mobilized: vec![0; n_countries],
            country_mob_progress: vec![0.0; n_countries],
            country_mil_quality: vec![1.0; n_countries],
            country_mil_supply: vec![1.0; n_countries],
            country_auto_mask: vec![0; n_countries],
            locked_routes: Vec::new(),
            ai_log: Vec::with_capacity(AI_LOG_CAP),
            country_fx_reserve: vec![4_000.0; n_countries],
            country_fx_weekly_net: vec![0.0; n_countries],
            country_plan_mat_cov: vec![1.0; n_countries],
            country_comeback_weeks: vec![0; n_countries],
            ai_memory: vec![AiMemory::default(); n_countries],
            country_laws: vec![0; n_countries * LAW_CATEGORY_COUNT],
            country_institutions: vec![[1, 1, 1, 0, 0]; n_countries],
            country_name_culture: vec![0; n_countries],
            country_enactments: vec![LawEnactment::default(); n_countries],
            country_votes: vec![PendingLawVote::default(); n_countries],
            law_change_cooldown: vec![0; n_countries * LAW_CATEGORY_COUNT],
            country_cabinet: vec![[-1; MAX_CABINET_ROLES]; n_countries],
            envoy_tasks: vec![[0u8; MAX_ENVOYS]; n_countries],
            envoy_targets: vec![[-1i16; MAX_ENVOYS]; n_countries],
            envoy_monthly_delta: vec![[0.0f32; MAX_ENVOYS]; n_countries],

            ig_clout,
            ig_approval: vec![0.1; igs_len],
            ig_in_gov,
            ig_marginalized: vec![0; igs_len],
            ig_ideology,
            ig_leader_id: vec![-1; igs_len],
            ig_stance: vec![0; igs_len],
            activist_stance: vec![0; n_countries * ACTIVIST_COUNT],
            activist_support: {
                let mut v = vec![0.14; n_countries * ACTIVIST_COUNT];
                let defaults = [0.22f32, 0.18, 0.16, 0.12, 0.20, 0.15];
                for c in 0..n_countries {
                    for m in 0..ACTIVIST_COUNT {
                        v[c * ACTIVIST_COUNT + m] = defaults[m];
                    }
                }
                v
            },
            activist_radicalism: vec![0.08; n_countries * ACTIVIST_COUNT],

            varn: {
                let mut tiers = vec![crate::varn::Tier::Standard; n_countries];
                if n_countries > 0 {
                    tiers[0] = crate::varn::Tier::Full;
                }
                for ci in 1..n_countries.min(7) {
                    tiers[ci] = crate::varn::Tier::High;
                }
                crate::varn::VarnWorld::new(seed, n_countries, &tiers)
            },

            mkt_supply: vec![0.0; mkt_len],
            mkt_demand: vec![0.0; mkt_len],
            mkt_price,
            mkt_prev_price,
            mkt_stockpile: vec![50.0; mkt_len],
            mkt_tariff: vec![0.12; mkt_len],
            mkt_export_tariff: vec![0.0; mkt_len],
            mkt_imported: vec![0.0; mkt_len],
            mkt_exported: vec![0.0; mkt_len],
            mkt_consumption_tax: vec![0.0; mkt_len],
            country_tariff_collected: vec![0.0; n_countries],

            edges: Vec::new(),
            adj_offset: vec![0; n_states + 1],
            adj_neighbors: Vec::new(),
            adj_edge_idx: Vec::new(),
            logistics_dirty: true,

            trade_routes: Vec::new(),
            agreements: Vec::new(),
            leaders: Vec::new(),
            pending_events: Vec::new(),
            recent_event_kinds: [0; 8],
            recent_event_cursor: 0,
            last_player_event_week: 0,
            pending_chains: [PendingCrisisChain::default(); MAX_PENDING_CHAINS],
            wars: Vec::new(),
            theaters: Vec::new(),
            skirmish_log: Vec::with_capacity(SKIRMISH_LOG_CAP),
            construction_queue: Vec::new(),
            colonies: Vec::new(),
            daughters: Vec::new(),
            staged_daughter_states: Vec::new(),
            notifications: Vec::new(),
            diplomatic_plays: Vec::new(),
            journal_entries: Vec::new(),
            chronicle: Vec::with_capacity(CHRONICLE_CAP),
            gov_mech: vec![GovMechState::default(); n_countries],
            camps: Vec::new(),
            world_news: Vec::with_capacity(WORLD_NEWS_CAP),

            history_len: 0,
            history_year: vec![0; HISTORY_CAP],
            history_gdp: vec![0.0; HISTORY_CAP * n_countries],
            history_pop: vec![0.0; HISTORY_CAP * n_countries],
            history_sol: vec![0.0; HISTORY_CAP * n_countries],
            history_treasury: vec![0.0; HISTORY_CAP * n_countries],

            export_metric: vec![0.0; n_states],
            export_arcs: Vec::new(),
            export_rail_edges: Vec::new(),
            export_lens: vec![0.0; n_states],
            export_lens_elig: vec![1; n_states],
            export_version: 1,
        }
    }

    #[inline]
    pub fn pop_idx(state_id: usize, prof_id: usize) -> usize {
        state_id * PROFESSION_COUNT + prof_id
    }

    #[inline]
    pub fn bld_idx(state_id: usize, bld_id: usize) -> usize {
        state_id * BUILDING_COUNT + bld_id
    }

    /// Registers (additively) a Historical Monument's gameplay buffs on `state_id` and refreshes
    /// per-country aggregates. Values are fractional percentages (e.g. `0.12` = `+12%`).
    #[allow(clippy::too_many_arguments)]
    pub fn register_state_monument(
        &mut self,
        state_id: usize,
        prestige_pct: f32,
        research_pct: f32,
        authority_pct: f32,
        trade_pct: f32,
        mil_quality_pct: f32,
        state_gdp_pct: f32,
        defense_pct: f32,
        literacy_gain: f32,
    ) -> bool {
        if state_id >= self.n_states {
            return false;
        }
        let clean = |v: f32, hi: f32| if v.is_finite() { v.clamp(0.0, hi) } else { 0.0 };
        let m = &mut self.state_monuments[state_id];
        m.prestige_pct = (m.prestige_pct + clean(prestige_pct, 1.0)).clamp(0.0, 1.5);
        m.research_pct = (m.research_pct + clean(research_pct, 1.0)).clamp(0.0, 1.5);
        m.authority_pct = (m.authority_pct + clean(authority_pct, 1.0)).clamp(0.0, 1.5);
        m.trade_pct = (m.trade_pct + clean(trade_pct, 1.0)).clamp(0.0, 1.5);
        m.mil_quality_pct = (m.mil_quality_pct + clean(mil_quality_pct, 1.0)).clamp(0.0, 1.0);
        m.state_gdp_pct = (m.state_gdp_pct + clean(state_gdp_pct, 1.0)).clamp(0.0, 1.0);
        m.defense_pct = (m.defense_pct + clean(defense_pct, 1.0)).clamp(0.0, 1.0);
        m.literacy_gain = (m.literacy_gain + clean(literacy_gain, 0.25)).clamp(0.0, 0.30);
        self.has_any_monument = true;
        self.recompute_country_monuments();
        true
    }

    /// Recomputes per-country monument totals from current `state_owner` in a single O(n_states) pass.
    /// Automatically transfers monument buffs to the new owner immediately after conquest.
    pub fn recompute_country_monuments(&mut self) {
        let nc = self.n_countries;
        if nc == 0 {
            return;
        }
        self.country_monument_prestige_pct.fill(0.0);
        self.country_monument_research_pct.fill(0.0);
        self.country_monument_authority_pct.fill(0.0);
        self.country_monument_trade_pct.fill(0.0);
        self.country_monument_mil_quality_pct.fill(0.0);
        self.country_monument_defense_pct.fill(0.0);
        if !self.has_any_monument {
            return;
        }
        for s in 0..self.n_states {
            let m = self.state_monuments[s];
            if m.prestige_pct == 0.0
                && m.research_pct == 0.0
                && m.authority_pct == 0.0
                && m.trade_pct == 0.0
                && m.mil_quality_pct == 0.0
                && m.defense_pct == 0.0
            {
                continue;
            }
            let owner = self.state_owner[s];
            if owner >= 0 && (owner as usize) < nc {
                let c = owner as usize;
                self.country_monument_prestige_pct[c] += m.prestige_pct;
                self.country_monument_research_pct[c] += m.research_pct;
                self.country_monument_authority_pct[c] += m.authority_pct;
                self.country_monument_trade_pct[c] += m.trade_pct;
                self.country_monument_mil_quality_pct[c] += m.mil_quality_pct;
                self.country_monument_defense_pct[c] += m.defense_pct;
            }
        }
        // Soft-cap national stacked monument totals so huge empires stay balanced.
        for c in 0..nc {
            self.country_monument_prestige_pct[c] = self.country_monument_prestige_pct[c].min(1.50);
            self.country_monument_research_pct[c] = self.country_monument_research_pct[c].min(1.00);
            self.country_monument_authority_pct[c] = self.country_monument_authority_pct[c].min(1.00);
            self.country_monument_trade_pct[c] = self.country_monument_trade_pct[c].min(1.00);
            self.country_monument_mil_quality_pct[c] = self.country_monument_mil_quality_pct[c].min(0.60);
            self.country_monument_defense_pct[c] = self.country_monument_defense_pct[c].min(0.60);
        }
    }

    /// Clamps and normalizes the 5 ownership shares at building slot `bi` so they sum to `1.0`.
    #[inline]
    pub fn normalize_building_ownership(&mut self, bi: usize) {
        let mut a = self.bld_own_aristocracy[bi].clamp(0.0, 1.0);
        let mut m = self.bld_own_merchants[bi].clamp(0.0, 1.0);
        let mut k = self.bld_own_capitalists[bi].clamp(0.0, 1.0);
        let mut s = self.bld_own_state[bi].clamp(0.0, 1.0);
        let mut f = self.bld_own_foreign[bi].clamp(0.0, 1.0);
        if self.bld_foreign_country[bi] == u16::MAX || f < 0.002 {
            f = 0.0;
            self.bld_foreign_country[bi] = u16::MAX;
        }
        let sum = a + m + k + s + f;
        if sum > 1e-5 && sum.is_finite() {
            let inv = 1.0 / sum;
            a *= inv;
            m *= inv;
            k *= inv;
            s *= inv;
            f *= inv;
        } else {
            a = 0.0;
            m = 0.0;
            k = 0.0;
            s = 1.0;
            f = 0.0;
            self.bld_foreign_country[bi] = u16::MAX;
        }
        self.bld_own_aristocracy[bi] = a;
        self.bld_own_merchants[bi] = m;
        self.bld_own_capitalists[bi] = k;
        self.bld_own_state[bi] = s;
        self.bld_own_foreign[bi] = f;
    }

    /// Sets building slot `bi` ownership shares `[arist, merch, cap, state, foreign]` and normalizes.
    #[inline]
    pub fn set_building_ownership(&mut self, bi: usize, shares: [f32; 5], foreign_country: u16) {
        self.bld_own_aristocracy[bi] = shares[0];
        self.bld_own_merchants[bi] = shares[1];
        self.bld_own_capitalists[bi] = shares[2];
        self.bld_own_state[bi] = shares[3];
        self.bld_own_foreign[bi] = shares[4];
        self.bld_foreign_country[bi] = if shares[4] > 0.002 {
            foreign_country
        } else {
            u16::MAX
        };
        self.normalize_building_ownership(bi);
    }

    /// Proportionally blends newly constructed `added_lvl` with ownership `add_shares` into slot `bi`.
    #[inline]
    pub fn blend_building_ownership(
        &mut self,
        bi: usize,
        old_lvl: f32,
        added_lvl: f32,
        add_shares: [f32; 5],
        foreign_country: Option<u16>,
    ) {
        let old_w = old_lvl.max(0.0);
        let add_w = added_lvl.max(0.0);
        let total = old_w + add_w;
        if total <= 1e-5 {
            return;
        }
        if old_w <= 1e-4 {
            self.set_building_ownership(bi, add_shares, foreign_country.unwrap_or(u16::MAX));
            return;
        }
        let inv = 1.0 / total;
        self.bld_own_aristocracy[bi] =
            (self.bld_own_aristocracy[bi] * old_w + add_shares[0] * add_w) * inv;
        self.bld_own_merchants[bi] =
            (self.bld_own_merchants[bi] * old_w + add_shares[1] * add_w) * inv;
        self.bld_own_capitalists[bi] =
            (self.bld_own_capitalists[bi] * old_w + add_shares[2] * add_w) * inv;
        self.bld_own_state[bi] = (self.bld_own_state[bi] * old_w + add_shares[3] * add_w) * inv;
        self.bld_own_foreign[bi] =
            (self.bld_own_foreign[bi] * old_w + add_shares[4] * add_w) * inv;
        if let Some(fc) = foreign_country {
            if add_shares[4] > 0.002 {
                self.bld_foreign_country[bi] = fc;
            }
        }
        self.normalize_building_ownership(bi);
    }

    #[inline]
    pub fn mkt_idx(country_id: usize, good_id: usize) -> usize {
        country_id * GOOD_COUNT + good_id
    }

    #[inline]
    pub fn ig_idx(country_id: usize, ig_id: usize) -> usize {
        country_id * IG_COUNT + ig_id
    }

    #[inline]
    pub fn activist_idx(country_id: usize, movement_id: usize) -> usize {
        country_id * ACTIVIST_COUNT + movement_id
    }

    #[inline]
    pub fn law_idx(country_id: usize, category: usize) -> usize {
        country_id * LAW_CATEGORY_COUNT + category
    }

    pub fn alloc_id(&mut self) -> u32 {
        let id = self.next_id;
        self.next_id = self.next_id.wrapping_add(1);
        id
    }

    /// Appends a delegated-AI action to the ring-buffered `ai_log` (oldest dropped past `AI_LOG_CAP`).
    pub fn push_ai_log(&mut self, country_id: usize, domain: u8, code: u16, arg_a: i32, arg_b: i32) {
        if self.ai_log.len() >= AI_LOG_CAP {
            self.ai_log.remove(0);
        }
        self.ai_log.push(AiLogEntry {
            week: self.total_weeks,
            country_id: country_id as u16,
            domain,
            code,
            arg_a,
            arg_b,
        });
    }

    /// Appends a World News headline to the bounded ring buffer (`WORLD_NEWS_CAP = 48`).
    #[allow(clippy::too_many_arguments)]
    pub fn push_world_news(
        &mut self,
        kind: u8,
        country_a: i16,
        country_b: i16,
        state_id: i16,
        magnitude: f32,
        headline: String,
        subtext: String,
    ) {
        let id = self.alloc_id();
        let (year, _, _) = self.calendar_ymd();
        if self.world_news.len() >= WORLD_NEWS_CAP {
            self.world_news.remove(0);
        }
        self.world_news.push(WorldNewsEntry {
            id,
            week: self.total_weeks,
            year,
            kind: kind.min(15),
            country_a,
            country_b,
            state_id,
            magnitude: if magnitude.is_finite() { magnitude } else { 0.0 },
            headline,
            subtext,
        });
    }

    pub fn rebuild_adjacency(&mut self) {
        let mut counts = vec![0usize; self.n_states];
        for e in &self.edges {
            let a = e.from as usize;
            let b = e.to as usize;
            if a < self.n_states && b < self.n_states {
                counts[a] += 1;
                counts[b] += 1;
            }
        }
        self.adj_offset.clear();
        self.adj_offset.reserve(self.n_states + 1);
        let mut acc = 0usize;
        self.adj_offset.push(0);
        for c in &counts {
            acc += *c;
            self.adj_offset.push(acc);
        }
        self.adj_neighbors = vec![0u16; acc];
        self.adj_edge_idx = vec![0usize; acc];
        let mut cursor = self.adj_offset[..self.n_states].to_vec();
        for (ei, e) in self.edges.iter().enumerate() {
            let a = e.from as usize;
            let b = e.to as usize;
            if a < self.n_states && b < self.n_states {
                let pa = cursor[a];
                self.adj_neighbors[pa] = e.to;
                self.adj_edge_idx[pa] = ei;
                cursor[a] += 1;

                let pb = cursor[b];
                self.adj_neighbors[pb] = e.from;
                self.adj_edge_idx[pb] = ei;
                cursor[b] += 1;
            }
        }
        self.logistics_dirty = true;
    }

    pub fn calendar_ymd(&self) -> (u16, u8, u8) {
        let total_days = self.total_weeks * 7;
        let year = self.start_year + (total_days / 365) as u16;
        let doy = total_days % 365;
        let month_days: [u32; 12] = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
        let mut rem = doy;
        let mut month = 1u8;
        for md in month_days {
            if rem < md {
                return (year, month, (rem + 1) as u8);
            }
            rem -= md;
            month += 1;
        }
        (year, 12, 31)
    }

    /// Minimal deterministic binary snapshot header + core SoA arrays.
    /// Full dynamic records can be extended cleanly by `engine.rs`.
    pub fn save_header_bytes(&self) -> Vec<u8> {
        let mut out = Vec::with_capacity(64 + self.n_states * 16 + self.n_countries * 16);
        out.extend_from_slice(&SAVE_MAGIC);
        out.extend_from_slice(&SAVE_VERSION.to_le_bytes());
        out.extend_from_slice(&(self.n_states as u32).to_le_bytes());
        out.extend_from_slice(&(self.n_countries as u32).to_le_bytes());
        out.extend_from_slice(&self.total_weeks.to_le_bytes());
        out.extend_from_slice(&(self.player_country_id as u32).to_le_bytes());
        for &v in &self.state_owner {
            out.extend_from_slice(&v.to_le_bytes());
        }
        for &v in &self.country_treasury {
            out.extend_from_slice(&v.to_le_bytes());
        }
        for &v in &self.bld_level {
            out.extend_from_slice(&v.to_le_bytes());
        }
        for &v in &self.pop_count {
            out.extend_from_slice(&v.to_le_bytes());
        }
        for &v in &self.country_laws {
            out.push(v);
        }
        out
    }

    pub fn load_header_bytes(&mut self, bytes: &[u8]) -> Result<(), &'static str> {
        if bytes.len() < 24 || &bytes[0..4] != &SAVE_MAGIC {
            return Err("Invalid save magic");
        }
        let ver = u32::from_le_bytes(bytes[4..8].try_into().unwrap());
        if ver != SAVE_VERSION {
            return Err("Unsupported save version");
        }
        let ns = u32::from_le_bytes(bytes[8..12].try_into().unwrap()) as usize;
        let nc = u32::from_le_bytes(bytes[12..16].try_into().unwrap()) as usize;
        if ns != self.n_states || nc != self.n_countries {
            return Err("State/country count mismatch");
        }
        self.total_weeks = u32::from_le_bytes(bytes[16..20].try_into().unwrap());
        self.player_country_id = u32::from_le_bytes(bytes[20..24].try_into().unwrap()) as u16;
        let mut off = 24usize;
        let read_i32 = |buf: &[u8], o: &mut usize| -> Result<i32, &'static str> {
            if *o + 4 > buf.len() {
                return Err("Truncated save");
            }
            let v = i32::from_le_bytes(buf[*o..*o + 4].try_into().unwrap());
            *o += 4;
            Ok(v)
        };
        let read_f32 = |buf: &[u8], o: &mut usize| -> Result<f32, &'static str> {
            if *o + 4 > buf.len() {
                return Err("Truncated save");
            }
            let v = f32::from_le_bytes(buf[*o..*o + 4].try_into().unwrap());
            *o += 4;
            Ok(v)
        };
        for slot in &mut self.state_owner {
            *slot = read_i32(bytes, &mut off)?;
        }
        for slot in &mut self.country_treasury {
            *slot = read_f32(bytes, &mut off)?;
        }
        for slot in &mut self.bld_level {
            *slot = read_f32(bytes, &mut off)?;
        }
        for slot in &mut self.pop_count {
            *slot = read_f32(bytes, &mut off)?;
        }
        let laws_len = self.country_laws.len();
        if off + laws_len > bytes.len() {
            return Err("Truncated laws");
        }
        self.country_laws.copy_from_slice(&bytes[off..off + laws_len]);
        self.logistics_dirty = true;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn soa_layout_and_save_roundtrip() {
        let mut st = SimState::new(12, 4, 42);
        assert_eq!(st.pop_count.len(), 12 * PROFESSION_COUNT);
        assert_eq!(st.bld_level.len(), 12 * BUILDING_COUNT);
        assert_eq!(st.mkt_price.len(), 4 * GOOD_COUNT);
        assert_eq!(st.ig_clout.len(), 4 * IG_COUNT);
        st.total_weeks = 52;
        st.state_owner[3] = 2;
        st.country_treasury[1] = 4321.5;
        st.bld_level[SimState::bld_idx(0, 16)] = 4.0;
        let bytes = st.save_header_bytes();

        let mut loaded = SimState::new(12, 4, 99);
        loaded.load_header_bytes(&bytes).expect("roundtrip load");
        assert_eq!(loaded.total_weeks, 52);
        assert_eq!(loaded.state_owner[3], 2);
        assert_eq!(loaded.country_treasury[1], 4321.5);
        assert_eq!(loaded.bld_level[SimState::bld_idx(0, 16)], 4.0);
        assert_eq!(loaded.state_control.len(), 12);
        assert_eq!(loaded.state_proximity.len(), 12);
    }

    #[test]
    fn rng_is_deterministic() {
        let mut a = Xoshiro128PlusPlus::from_seed(1667);
        let mut b = Xoshiro128PlusPlus::from_seed(1667);
        for _ in 0..16 {
            assert_eq!(a.next_u32(), b.next_u32());
        }
    }
}
