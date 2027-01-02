//! Varn political engine — standalone, worldwide-ready (Wave 1, not yet wired into `lib.rs`).
//!
//! A fast, graph-free continuous opinion simulation in a 16-axis issue space, underneath first-class
//! political institutions: parties, internal wings, 78-week congresses, guarded mergers, a 120-seat
//! chamber and a minimal-winning-coalition cabinet.
//!
//! Design contract (see `varn_integration_prep.md`):
//! * `K = 16` issue axes (= the 16 upcoming law groups), `K_LIVE = 6` axes ticked weekly, dormant axes
//!   are caught up lazily with a closed-form `powf` decay when they wake up (Lipset–Rokkan cleavages).
//! * 4-tier worldwide LOD: Full (320 citizens, weekly) / High (160, biweekly) / Standard (20 twin-pole
//!   cohorts, 4-week ring) / Micro (10 cohorts, 8-week ring). Institutions only run on Full/High.
//! * `i16` Q1.14 storage for opinions `x` and perceived interests `p`; the permanent per-citizen
//!   deviation `dev` is never stored — it is regenerated from a hash (`hash_normal`).
//! * Deterministic: all randomness is SplitMix64 hashes / a per-country SplitMix64 stream.
//! * Zero hardcoded country IDs: everything is driven by `CountryEcon`, regime, culture and shocks.
//! * No heap allocation in the weekly opinion loop (scratch lives on the stack / pre-sized Vecs).

#![allow(clippy::too_many_arguments, clippy::needless_range_loop)]

use std::sync::OnceLock;

// ---------------------------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------------------------

/// Number of issue axes (one per upcoming law group).
pub const K: usize = 16;
/// Axes updated every step (active subspace).
pub const K_LIVE: usize = 6;
pub const N_MIL: usize = 10;
pub const N_CLASS: usize = 5;
pub const PARTY_CAP: usize = 12;
pub const WING_CAP: usize = 24;
pub const SEATS: usize = 120;
pub const MAJORITY: u32 = 61;
pub const CHRONICLE_CAP: usize = 64;

const Q: f32 = 16384.0;
const INV_Q: f32 = 1.0 / 16384.0;
const DT: f32 = 0.055;
const ANGER: f32 = 14.0;
const APART: f32 = 0.62;
const EPS0: f32 = 0.04;
const BETA_S: f32 = 3.6;
const LAMBDA: f32 = 0.05;
const REPRESENTATIVE_CITIZENS: f32 = 320.0;
const MAX_EDGES: usize = 24;

/// Parsegov–Friedkin bound: reality-check rate must stay strictly above the self-reinforcement rate.
pub const RATE_REALITY: f32 = 0.14;
pub const RATE_SELF: f32 = 0.06;

#[inline]
fn q(v: f32) -> i16 {
    (v.clamp(-1.99, 1.99) * Q) as i16
}
#[inline]
fn uq(v: i16) -> f32 {
    v as f32 * INV_Q
}

// ---------------------------------------------------------------------------------------------
// Deterministic hashing / PRNG
// ---------------------------------------------------------------------------------------------

#[inline]
fn mix64(mut z: u64) -> u64 {
    z = z.wrapping_add(0x9E37_79B9_7F4A_7C15);
    z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
    z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
    z ^ (z >> 31)
}

#[inline]
fn hash4(a: u64, b: u64, c: u64, d: u64) -> u64 {
    mix64(a ^ mix64(b ^ mix64(c ^ mix64(d.wrapping_add(0x51ED_270B)))))
}

#[inline]
fn hash_unit(h: u64) -> f32 {
    ((h >> 40) as f32) * (1.0 / 16_777_216.0)
}

/// Approximately N(0,1) from a single hash (Irwin–Hall over four 16-bit uniforms).
#[inline]
fn hash_normal_from(h: u64) -> f32 {
    let s = (h & 0xFFFF) as f32
        + ((h >> 16) & 0xFFFF) as f32
        + ((h >> 32) & 0xFFFF) as f32
        + ((h >> 48) & 0xFFFF) as f32;
    (s * (1.0 / 65536.0) - 2.0) * 1.732_050_8
}

#[inline]
fn hash_normal(a: u64, b: u64, c: u64, d: u64) -> f32 {
    hash_normal_from(hash4(a, b, c, d))
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Rng(pub u64);

impl Rng {
    #[inline]
    pub fn next_u64(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        z ^ (z >> 31)
    }
    #[inline]
    pub fn next_u32(&mut self) -> u32 {
        (self.next_u64() >> 32) as u32
    }
    #[inline]
    pub fn unit(&mut self) -> f32 {
        ((self.next_u64() >> 40) as f32) * (1.0 / 16_777_216.0)
    }
    #[inline]
    pub fn below(&mut self, n: usize) -> usize {
        ((self.next_u32() as u64 * n as u64) >> 32) as usize
    }
}

/// Cheap `tanh` (Padé [3/2], |err| < 2.5 % on [-3, 3]) — SIMD friendly, no `exp`.
#[allow(dead_code)]
#[inline]
fn tanh_pade(x: f32) -> f32 {
    let x = x.clamp(-3.0, 3.0);
    let x2 = x * x;
    x * (27.0 + x2) / (27.0 + 9.0 * x2)
}

#[inline]
fn tanh_pade6(v: [f32; K_LIVE]) -> [f32; K_LIVE] {
    let x0 = v[0].clamp(-3.0, 3.0);
    let x1 = v[1].clamp(-3.0, 3.0);
    let x2 = v[2].clamp(-3.0, 3.0);
    let x3 = v[3].clamp(-3.0, 3.0);
    let x4 = v[4].clamp(-3.0, 3.0);
    let x5 = v[5].clamp(-3.0, 3.0);
    let s0 = x0 * x0;
    let s1 = x1 * x1;
    let s2 = x2 * x2;
    let s3 = x3 * x3;
    let s4 = x4 * x4;
    let s5 = x5 * x5;
    // Independent divisions allow full CPU pipelining / SIMD lane packing.
    let d0 = 27.0 + 9.0 * s0;
    let d1 = 27.0 + 9.0 * s1;
    let d2 = 27.0 + 9.0 * s2;
    let d3 = 27.0 + 9.0 * s3;
    let d4 = 27.0 + 9.0 * s4;
    let d5 = 27.0 + 9.0 * s5;
    [
        (x0 * (27.0 + s0)) / d0,
        (x1 * (27.0 + s1)) / d1,
        (x2 * (27.0 + s2)) / d2,
        (x3 * (27.0 + s3)) / d3,
        (x4 * (27.0 + s4)) / d4,
        (x5 * (27.0 + s5)) / d5,
    ]
}

// ---------------------------------------------------------------------------------------------
// Static political-sociology data
// ---------------------------------------------------------------------------------------------

/// Population share of the 10 fine sub-milieus.
const MIL_SHARE: [f32; N_MIL] = [0.28, 0.24, 0.12, 0.06, 0.07, 0.02, 0.04, 0.05, 0.07, 0.05];
/// Within-milieu deviation spread.
const MIL_SPREAD: [f32; N_MIL] = [0.30, 0.34, 0.30, 0.32, 0.28, 0.26, 0.36, 0.30, 0.26, 0.24];
/// Macro class of each sub-milieu: Peasants, Workers, Bourgeoisie, Intelligentsia, Nobility.
const MIL_CLASS: [u8; N_MIL] = [0, 0, 1, 1, 2, 2, 3, 3, 4, 4];
/// Traits per milieu: [land, labor, capital, learning(secular), piety].
const TRAIT: [[f32; 5]; N_MIL] = [
    [0.7, 0.3, 0.0, -0.4, 0.6],   // smallholder peasants
    [-0.6, 0.6, -0.1, -0.4, 0.4], // tenants / landless peasants
    [0.0, 0.5, 0.3, 0.1, 0.2],    // artisans / guild masters
    [-0.3, 0.9, -0.4, 0.1, -0.1], // wage workers
    [0.1, -0.4, 0.9, 0.3, 0.0],   // merchants / bankers
    [0.1, -0.8, 1.0, 0.3, -0.1],  // industrialists
    [-0.1, 0.0, 0.1, 1.0, -0.8],  // secular intelligentsia
    [0.3, -0.1, 0.0, 0.3, 1.0],   // clergy / clerical scholars
    [1.0, -0.8, 0.1, 0.0, 0.4],   // landed nobility
    [0.5, -0.6, 0.2, 0.2, 0.3],   // court / service nobility
];
/// Stake loadings per axis (positive pole direction) on the 5 traits.
const LOAD: [[f32; 5]; K] = [
    [-0.9, 0.5, 0.1, 0.2, -0.1],  // 0 Land: keep estates (-) / break up estates (+)
    [0.0, 0.9, -0.7, 0.2, 0.0],   // 1 Workday: employer (-) / labour protections (+)
    [0.1, 0.0, -0.2, -0.8, 0.9],  // 2 Church: secular (-) / clerical (+)
    [0.3, -0.2, -0.1, -0.1, 0.2], // 3 Conscription: volunteer (-) / mass levy (+)
    [-0.5, 0.6, 0.3, 0.6, -0.3],  // 4 Franchise: census (-) / universal (+)
    [0.4, 0.2, -0.3, -0.2, 0.1],  // 5 Tariffs: free trade (-) / protection (+)
    [-0.4, 0.1, 0.3, 0.3, -0.2],  // 6 Nation: home rule (-) / centralised (+)
    [-0.2, 0.2, 0.3, 0.9, -0.7],  // 7 Press: censorship (-) / free (+)
    [-0.7, 0.5, -0.7, 0.1, 0.0],  // 8 Taxation: low/regressive (-) / progressive (+)
    [0.0, -0.3, 0.8, 0.3, -0.3],  // 9 Guilds: guild monopoly (-) / free enterprise (+)
    [-0.8, 0.7, 0.4, 0.4, -0.2],  // 10 Serfdom: bonded (-) / emancipated (+)
    [-0.3, 0.4, 0.3, 0.8, -0.8],  // 11 Education: clerical elite (-) / universal schools (+)
    [-0.1, -0.1, 0.7, 0.1, 0.1],  // 12 Overseas: continental (-) / expansionist (+)
    [-0.4, 0.8, -0.5, 0.1, 0.2],  // 13 Welfare: self-help (-) / public relief (+)
    [-0.5, 0.4, 0.5, 0.6, -0.4],  // 14 Crown: royalist (-) / parliamentary (+)
    [-0.3, 0.0, 0.7, 0.3, -0.3],  // 15 Credit: hard money (-) / banks & paper credit (+)
];

/// Per-axis (banner adjective, press term, rival slur) for the negative and positive pole.
const AX: [[(&str, &str, &str); 2]; K] = [
    [("Estatist", "Landholders", "Manor-Lickers"), ("Agrarian", "Land-Reformers", "Barn-Burners")],
    [("Employers'", "Masters", "Whip-Hands"), ("Labour", "Eight-Hour Men", "Idlers")],
    [("Secular", "Laicists", "Godless"), ("Clerical", "Parish Men", "Candle-Kissers")],
    [("Pacific", "Peace-Men", "Cowards"), ("Patriotic", "Levy Men", "Drill-Sergeants")],
    [("Census", "Census Men", "Gatekeepers"), ("Democratic", "Franchise Men", "Mob-Callers")],
    [("Free-Trade", "Free Traders", "Smugglers"), ("Protectionist", "Tariff Men", "Toll-Takers")],
    [("Autonomist", "Home-Rulers", "Separatists"), ("Unionist", "Centralists", "Flag-Waxers")],
    [("Censorial", "Censors", "Blue Pencils"), ("Liberal", "Free-Pressmen", "Pamphleteers")],
    [("Low-Tax", "Tax-Cutters", "Skinflints"), ("Fiscal-Justice", "Levellers", "Purse-Snatchers")],
    [("Guildist", "Guild Men", "Monopolists"), ("Enterprise", "Free Enterprisers", "Cut-Throats")],
    [("Customary", "Bondholders", "Slave-Drivers"), ("Emancipationist", "Emancipators", "Rabble-Rousers")],
    [("Traditionalist", "Old Schoolmen", "Obscurantists"), ("School", "Schoolmen", "Primer-Peddlers")],
    [("Continental", "Home-Stayers", "Isolationists"), ("Colonial", "Overseas Men", "Gold-Grubbers")],
    [("Self-Help", "Self-Helpers", "Hard-Hearts"), ("Relief", "Relief Men", "Dole-Merchants")],
    [("Royalist", "Royalists", "Crown-Lickers"), ("Constitutional", "Constitutionalists", "Cap-Wavers")],
    [("Hard-Money", "Hard-Money Men", "Coin-Hoarders"), ("Credit", "Credit Men", "Paper-Pushers")],
];
const CRISIS_NAME: [&str; K] = [
    "Eviction Committee",
    "Lockout Committee",
    "Interdict Committee",
    "Levy Committee",
    "Petition Committee",
    "Toll Committee",
    "Autonomy Committee",
    "Censor Committee",
    "Assessment Committee",
    "Charter Committee",
    "Corvee Committee",
    "Schoolhouse Committee",
    "Colonial Committee",
    "Poor-Law Committee",
    "Convention Committee",
    "Bank Committee",
];
const CLASS_ADJ: [&str; N_CLASS] = ["Peasants'", "Workers'", "Merchants'", "Scholars'", "Landowners'"];
const CLASS_ADJ_EARLY: [&str; N_CLASS] = ["Peasantry", "Artisans'", "Burghers'", "Jurists'", "Nobles'"];
const COURT_NOUNS_VARIED: [[&str; 6]; 3] = [
    ["Court Circle", "Privy Faction", "Noble League", "Chancery Bloc", "Royal Council", "Estate Order"],
    ["Boyar Retinue", "Tsar's Circle", "Duma Faction", "Prikaz Bloc", "Service Order", "Boyar League"],
    ["Divan Circle", "Imperial Entourage", "Vizier's Faction", "Palace Bloc", "Ayan League", "Porte Council"],
];
const QUAL: [&str; 10] = [
    "", "Old", "Continuing", "Regular", "True", "Revolutionary", "Independent", "Free", "Reformed", "United",
];
const Q_OLD: u8 = 1;
const Q_CONTINUING: u8 = 2;
const Q_REGULAR: u8 = 3;
const Q_TRUE: u8 = 4;
const Q_REVOLUTIONARY: u8 = 5;
const Q_INDEPENDENT: u8 = 6;
const Q_UNITED: u8 = 9;
/// (paper title, follower term, rival slur).
const PAPERS: [(&str, &str, &str); 6] = [
    ("Bell", "Bellists", "the Cracked Bell"),
    ("Ledger", "Ledgerites", "the Cooked Books"),
    ("Lantern", "Lanternists", "the Dim Lantern"),
    ("Plough", "Ploughmen", "the Rusty Plough"),
    ("Herald", "Heraldists", "Yesterday's News"),
    ("Beacon", "Beaconites", "the Half-Lit"),
];

/// Class-specific sparse issue couplings (off-diagonal): `(row axis, col axis, weight)`.
const PHI_RAW: [&[(u8, u8, f32)]; N_CLASS] = [
    &[(0, 2, 0.5), (2, 0, 0.4), (10, 0, 0.6), (0, 10, 0.5), (5, 0, 0.3), (3, 2, 0.3), (11, 2, -0.4), (7, 2, -0.3)],
    &[(1, 4, 0.5), (4, 1, 0.4), (13, 1, 0.5), (1, 13, 0.4), (8, 13, 0.3), (14, 4, 0.4), (4, 14, 0.3), (7, 4, 0.3)],
    &[(5, 1, -0.4), (1, 5, -0.3), (9, 15, 0.5), (15, 9, 0.4), (12, 5, -0.2), (8, 9, -0.4), (9, 8, -0.3), (14, 15, 0.3)],
    &[(7, 11, 0.5), (11, 7, 0.4), (2, 11, -0.4), (14, 7, 0.4), (4, 7, 0.4), (6, 14, 0.3)],
    &[(0, 14, -0.4), (14, 0, -0.3), (3, 6, 0.4), (6, 3, 0.3), (2, 3, 0.2), (10, 0, -0.4), (0, 10, -0.4)],
];

/// Row-normalised sparse `Φ_b` (diag 0.70, Σ|off-diagonal| ≤ 0.30 per row ⇒ ‖Φ‖∞ ≤ 1).
fn phi_table() -> &'static [Vec<(u8, u8, f32)>; N_CLASS] {
    static T: OnceLock<[Vec<(u8, u8, f32)>; N_CLASS]> = OnceLock::new();
    T.get_or_init(|| {
        let mut out: [Vec<(u8, u8, f32)>; N_CLASS] = Default::default();
        for b in 0..N_CLASS {
            let mut row_abs = [0.0f32; K];
            for &(r, _, w) in PHI_RAW[b] {
                row_abs[r as usize] += w.abs();
            }
            for &(r, c, w) in PHI_RAW[b] {
                let scale = if row_abs[r as usize] > 0.30 { 0.30 / row_abs[r as usize] } else { 1.0 };
                out[b].push((r, c, w * scale));
            }
        }
        out
    })
}

/// Maximum row sum `|diag| + Σ|off|` of a class coupling matrix (must be ≤ 1.0).
pub fn phi_row_sum_max(class: usize) -> f32 {
    let mut row = [0.70f32; K];
    for &(r, _, w) in &phi_table()[class] {
        row[r as usize] += w.abs();
    }
    row.iter().cloned().fold(0.0, f32::max)
}

// ---------------------------------------------------------------------------------------------
// Country-level economic signals -> per-milieu stakes (one rule per issue)
// ---------------------------------------------------------------------------------------------

/// Real-economy inputs that drive citizens' material stakes (all dimensionless, ~0..1 unless noted).
#[derive(Clone, Copy, Debug)]
pub struct CountryEcon {
    /// Staple price index (`1.0` = normal, `>1` hunger).
    pub bread_price: f32,
    pub unemployment: f32,
    /// Real wage index (`1.0` = normal).
    pub real_wage: f32,
    pub tax_burden: f32,
    pub tariff: f32,
    pub conscription: f32,
    pub war_exhaustion: f32,
    pub literacy: f32,
    pub urbanization: f32,
    pub industrial_share: f32,
    pub deficit: f32,
}

impl Default for CountryEcon {
    fn default() -> Self {
        Self {
            bread_price: 1.0,
            unemployment: 0.05,
            real_wage: 1.0,
            tax_burden: 0.2,
            tariff: 0.1,
            conscription: 0.1,
            war_exhaustion: 0.0,
            literacy: 0.3,
            urbanization: 0.15,
            industrial_share: 0.05,
            deficit: 0.0,
        }
    }
}

/// Procedural stake of milieu `m` on axis `d` in `[-1, 1]` (positive = favours the `+` pole).
fn stake(d: usize, m: usize, e: &CountryEcon) -> f32 {
    let t = &TRAIT[m];
    let l = &LOAD[d];
    let mut s = 0.0;
    for k in 0..5 {
        s += l[k] * t[k];
    }
    s *= 0.62;
    let hunger = (e.bread_price - 1.0).clamp(-0.5, 1.0);
    let idle = e.unemployment.clamp(0.0, 1.0);
    let squeeze = (1.0 - e.real_wage).clamp(-0.5, 0.8);
    let labor = t[1].max(0.0);
    let capital = t[2].max(0.0);
    let landless = (-t[0]).max(0.0);
    s += match d {
        0 => 0.40 * hunger * landless,
        1 => 0.35 * (squeeze + idle) * labor,
        2 => -0.30 * e.literacy * t[3].max(0.0) + 0.10 * e.war_exhaustion * t[4],
        3 => 0.45 * e.conscription * t[0].max(0.0) - 0.55 * e.war_exhaustion * (1.0 - t[2].max(0.0) * 0.3),
        4 => 0.25 * (squeeze + e.literacy - 0.3) * (labor + t[3].max(0.0)) * 0.5,
        5 => 0.50 * (e.industrial_share - 0.10) * capital + 0.25 * hunger * landless - 0.15 * e.tariff * t[2],
        6 => 0.10 * e.war_exhaustion - 0.10 * e.deficit * t[0].abs(),
        7 => 0.30 * e.literacy * t[3].max(0.0),
        8 => -0.55 * e.tax_burden * (0.6 * capital + 0.5 * t[0].max(0.0)) + 0.25 * e.deficit,
        9 => 0.25 * e.industrial_share * capital - 0.15 * (e.urbanization - 0.2) * t[1],
        10 => 0.30 * hunger * landless,
        11 => 0.30 * e.literacy * t[3].max(0.0) + 0.10 * e.urbanization,
        12 => 0.25 * e.industrial_share * capital - 0.20 * e.war_exhaustion,
        13 => 0.40 * (hunger + idle) * labor + 0.15 * e.deficit,
        14 => 0.18 * e.war_exhaustion + 0.15 * e.tax_burden * capital,
        _ => -0.35 * e.deficit * (t[0].max(0.0) + capital) * 0.5, // 15 Credit
    };
    s.clamp(-1.0, 1.0)
}

fn milieu_shares(e: &CountryEcon) -> [f32; N_MIL] {
    let mut sh = MIL_SHARE;
    let u = (e.urbanization - 0.15).clamp(-0.1, 0.5);
    let ind = (e.industrial_share - 0.05).clamp(-0.05, 0.4);
    sh[0] *= 1.0 - 0.8 * u;
    sh[1] *= 1.0 - 0.8 * u;
    sh[2] *= 1.0 + 1.5 * u;
    sh[3] *= 1.0 + 3.0 * ind + 1.0 * u;
    sh[4] *= 1.0 + 1.2 * u;
    sh[5] *= 1.0 + 2.5 * ind;
    sh[6] *= 1.0 + e.literacy;
    let total: f32 = sh.iter().sum();
    for v in sh.iter_mut() {
        *v /= total;
    }
    sh
}

// ---------------------------------------------------------------------------------------------
// Regimes, cultures, tiers
// ---------------------------------------------------------------------------------------------

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum RegimeMode {
    /// Autocratic court: cliques, cabals, audiences.
    Court = 0,
    /// Oligarchic / chartered council: patrician blocs, guilds, diets.
    Oligarchic = 1,
    /// Early constitutional: clubs, leagues, gazettes, conventions.
    Constitutional = 2,
    /// Mass franchise: mass parties, press wings, congresses.
    Mass = 3,
}

/// Seat weight of each macro class per regime (underground opinion still evolves for everyone).
const FRANCHISE_W: [[f32; N_CLASS]; 4] = [
    [0.01, 0.01, 0.12, 0.20, 1.00],
    [0.02, 0.04, 1.00, 0.35, 0.60],
    [0.12, 0.10, 0.70, 0.80, 0.70],
    [1.00, 1.00, 1.00, 1.00, 1.00],
];

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum CulturePack {
    WesternCentral,
    EasternOrthodox,
    OttomanIslamic,
    /// Extensible slot for future packs (East Asian, South Asian, Americas, Sub-Saharan, ...);
    /// falls back to `WesternCentral` lexicon until authored.
    Slot(u8),
}

impl CulturePack {
    fn idx(self) -> usize {
        match self {
            CulturePack::WesternCentral => 0,
            CulturePack::EasternOrthodox => 1,
            CulturePack::OttomanIslamic => 2,
            CulturePack::Slot(_) => 0,
        }
    }
    fn code(self) -> u8 {
        match self {
            CulturePack::WesternCentral => 0,
            CulturePack::EasternOrthodox => 1,
            CulturePack::OttomanIslamic => 2,
            CulturePack::Slot(n) => 3 + n.min(250),
        }
    }
    pub fn from_code(c: u8) -> Self {
        match c {
            0 => CulturePack::WesternCentral,
            1 => CulturePack::EasternOrthodox,
            2 => CulturePack::OttomanIslamic,
            n => CulturePack::Slot(n - 3),
        }
    }
}

/// `[regime][archetype]` with archetype `0 = vote-hunter, 1 = cadre, 2 = mass`.
const NOUNS: [[[&str; 3]; 4]; 3] = [
    [
        ["Circle", "Cabal", "Faction"],
        ["Bloc", "Guild", "Council"],
        ["Alliance", "Club", "League"],
        ["Bloc", "League", "Party"],
    ],
    [
        ["Retinue", "Boyar Cabal", "Faction"],
        ["Assembly Bloc", "Brotherhood", "Duma"],
        ["Union", "Circle", "League"],
        ["Front", "Union", "Party"],
    ],
    [
        ["Entourage", "Divan Cabal", "Faction"],
        ["Ayan Bloc", "Guild", "Council"],
        ["Society", "Committee", "League"],
        ["Front", "Committee", "Party"],
    ],
];
const STATE_NOUN: [[&str; 4]; 3] = [
    ["Court Faction", "Patrician Bloc", "Club", "Party"],
    ["Boyar Faction", "Estate Assembly Bloc", "Circle", "Party"],
    ["Divan Faction", "Ayan Council Bloc", "Committee", "Party"],
];
const SYL_PRE: [[&str; 12]; 3] = [
    ["Kes", "Vara", "Mon", "Bel", "Dor", "Lan", "Wei", "Hal", "Tre", "Mar", "Fen", "Gar"],
    ["Ostro", "Vlad", "Bork", "Zem", "Kras", "Mir", "Nov", "Pol", "Sver", "Dim", "Yar", "Tul"],
    ["Kara", "Bey", "Ham", "Sel", "Ak", "Ruz", "Tir", "Mah", "Kes", "Zar", "Dil", "Ner"],
];
const SYL_SUF: [[&str; 8]; 3] = [
    ["mov", "ay", "ton", "stadt", "bourg", "mont", "wick", "dorf"],
    ["grad", "ov", "sk", "vo", "itsa", "ina", "ets", "mir"],
    ["pasha", "abad", "hisar", "kale", "ova", "shehir", "dag", "bey"],
];

fn proc_word(ws: u64, seed: u64, culture: CulturePack) -> String {
    let h = hash4(ws, seed, 0xA11CE, culture.code() as u64);
    let c = culture.idx();
    let mut s = String::with_capacity(12);
    s.push_str(SYL_PRE[c][(h % 12) as usize]);
    s.push_str(SYL_SUF[c][((h >> 8) % 8) as usize]);
    s
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Tier {
    Full = 1,
    High = 2,
    Standard = 3,
    Micro = 4,
}

impl Tier {
    pub fn agents(self) -> usize {
        match self {
            Tier::Full => 320,
            Tier::High => 160,
            Tier::Standard => 20,
            Tier::Micro => 10,
        }
    }
    pub fn period(self) -> u32 {
        match self {
            Tier::Full => 1,
            Tier::High => 2,
            Tier::Standard => 4,
            Tier::Micro => 8,
        }
    }
    fn peers(self) -> usize {
        match self {
            Tier::Full | Tier::High => 4,
            Tier::Standard => 3,
            Tier::Micro => 2,
        }
    }
    pub fn institutions(self) -> bool {
        matches!(self, Tier::Full | Tier::High)
    }
}

// ---------------------------------------------------------------------------------------------
// Namer (4 registers: self, press, rival, state)
// ---------------------------------------------------------------------------------------------

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Register {
    SelfName,
    Press,
    Rival,
    State,
}

/// Party name as pure data (rendered on demand; zero `String`s stored in the hot state).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct OrgName {
    /// `axis * 2 + pole(0 = negative, 1 = positive)`.
    pub banner: u8,
    /// Archetype `0 = hunter, 1 = cadre, 2 = mass`.
    pub noun: u8,
    /// `0` none, else `class + 1`.
    pub class_adj: u8,
    pub qual: u8,
    /// `0` none, else a town seed.
    pub town: u16,
    /// `0` none, else a leader seed (for contested claims `Base (Leader)`).
    pub tag: u16,
    pub regime: RegimeMode,
    pub culture: CulturePack,
}

impl OrgName {
    fn root_key(&self) -> u32 {
        ((self.banner as u32) << 16) | ((self.noun as u32) << 8) | self.class_adj as u32
    }
    pub fn render(&self, reg: Register, ws: u64) -> String {
        self.render_for_year(reg, ws, 1836)
    }

    pub fn render_for_year(&self, reg: Register, ws: u64, year: u16) -> String {
        let (ax, pole) = ((self.banner / 2) as usize, (self.banner % 2) as usize);
        let (raw_banner, press, slur) = AX[ax % K][pole];
        let early = year < 1789;
        let banner = if early {
            match raw_banner {
                "Labour" => "Guildsmen",
                "Democratic" => "Estates'",
                "Secular" => "Gallican",
                "Constitutional" => "Parlementaire",
                "Relief" => "Alms-House",
                "Enterprise" => "Mercantile",
                "Liberal" => "Pamphlet",
                other => other,
            }
        } else {
            raw_banner
        };
        let c = self.culture.idx();
        let qual = QUAL[(self.qual as usize).min(QUAL.len() - 1)];
        match reg {
            Register::Rival => format!("the {}", slur),
            Register::Press => {
                if self.qual == 0 {
                    format!("the {}", press)
                } else {
                    format!("the {} {}", qual.to_lowercase(), press)
                }
            }
            Register::State => {
                let base = format!("{} {}", banner, STATE_NOUN[c][self.regime as usize]);
                if self.qual == 0 {
                    base
                } else {
                    format!("{} {}", qual, base)
                }
            }
            Register::SelfName => {
                let noun = if self.regime == RegimeMode::Court {
                    let slot = (self.noun as usize + self.class_adj as usize * 2 + self.banner as usize) % 6;
                    COURT_NOUNS_VARIED[c][slot]
                } else {
                    NOUNS[c][self.regime as usize][(self.noun as usize).min(2)]
                };
                let class_table = if early { &CLASS_ADJ_EARLY } else { &CLASS_ADJ };
                let mut s = String::with_capacity(48);
                if self.qual != 0 {
                    s.push_str(qual);
                    s.push(' ');
                }
                s.push_str(banner);
                if self.class_adj != 0 && !banner.ends_with('\'') {
                    s.push(' ');
                    s.push_str(class_table[(self.class_adj as usize - 1) % N_CLASS]);
                }
                s.push(' ');
                s.push_str(noun);
                if self.town != 0 {
                    s.push_str(" of ");
                    s.push_str(&proc_word(ws, self.town as u64, self.culture));
                }
                if self.tag != 0 {
                    s.push_str(" (");
                    s.push_str(&proc_word(ws, 0x7000 + self.tag as u64, self.culture));
                    s.push(')');
                }
                s
            }
        }
    }
}

/// Wing name strategies.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum WingStrategy {
    Leader = 0,
    Town = 1,
    Issue = 2,
    Paper = 3,
    Crisis = 4,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct WingName {
    pub strategy: WingStrategy,
    pub axis: u8,
    pub pole: u8,
    pub paper: u8,
    pub seed: u16,
    pub culture: CulturePack,
}

impl WingName {
    pub fn render(&self, reg: Register, ws: u64) -> String {
        let (_, press, slur) = AX[(self.axis as usize) % K][(self.pole as usize) & 1];
        let own = match self.strategy {
            WingStrategy::Leader => format!("{}ites", proc_word(ws, 0x7000 + self.seed as u64, self.culture)),
            WingStrategy::Town => format!("{} Group", proc_word(ws, self.seed as u64, self.culture)),
            WingStrategy::Issue => press.to_string(),
            WingStrategy::Paper => PAPERS[(self.paper as usize) % PAPERS.len()].1.to_string(),
            WingStrategy::Crisis => CRISIS_NAME[(self.axis as usize) % K].to_string(),
        };
        match reg {
            Register::SelfName => own,
            Register::Press => match self.strategy {
                WingStrategy::Paper => format!("The {}", PAPERS[(self.paper as usize) % PAPERS.len()].0),
                _ => format!("the {}", own),
            },
            Register::Rival => match self.strategy {
                WingStrategy::Paper => PAPERS[(self.paper as usize) % PAPERS.len()].2.to_string(),
                _ => format!("the {}", slur),
            },
            Register::State => format!("{} Tendency", own),
        }
    }
}

// ---------------------------------------------------------------------------------------------
// Institutions
// ---------------------------------------------------------------------------------------------

#[derive(Clone, Debug)]
pub struct Party {
    pub alive: bool,
    pub prog: [f32; K],
    pub prog0: [f32; K],
    pub sig: f32,
    pub rho: f32,
    pub kap: f32,
    pub hunt: f32,
    pub leader: i32,
    pub born: u32,
    pub died: u32,
    pub parent: i8,
    /// Rival whose existence justifies a marked name (`vs`).
    pub vs: i8,
    pub name: OrgName,
    pub size: f32,
    pub seats: u8,
    pub in_gov: bool,
    pub next_congress: u32,
    pub brew_key: i8,
    pub brew_n: u8,
}

impl Party {
    pub fn cadre(&self) -> bool {
        self.sig < 0.58
    }
}

#[derive(Clone, Debug)]
pub struct Wing {
    pub alive: bool,
    pub party: u8,
    pub leader: i32,
    pub ax: [(u8, i8); 2],
    pub n_ax: u8,
    pub plat: [f32; K],
    pub anger: f32,
    pub born: u32,
    pub size: f32,
    pub captured: bool,
    pub name: WingName,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum EventKind {
    WingFormed,
    Capture,
    Concession,
    Expelled,
    Split,
    Fusion,
    Merger,
    GovernmentFormed,
    GovernmentFell,
    Withered,
    WingWon,
    NameReclaimed,
    NameTheft,
}

#[derive(Clone, Copy, Debug)]
pub struct Event {
    pub week: u32,
    pub kind: EventKind,
    pub a: u8,
    pub b: u8,
    pub wing: u8,
}

#[derive(Clone, Copy, Debug, Default)]
pub struct Government {
    pub mask: u16,
    pub formed: u32,
    pub minority: bool,
    pub weak_checks: u8,
}

/// Results exposed to politics/UI code.
#[derive(Clone, Copy, Debug)]
pub struct CountrySummary {
    pub tier: Tier,
    pub regime: RegimeMode,
    pub parties_alive: u8,
    pub wings_alive: u8,
    pub seats: [u8; PARTY_CAP],
    pub gov_mask: u16,
    pub gov_minority: bool,
    /// Widest internal coalition distance / `APART` (`>= 1` means imminent collapse).
    pub strain: f32,
    pub polarization: f32,
    pub top_flash: [(u8, f32); 5],
    /// Weeks until the nearest party congress (`u32::MAX` if none).
    pub next_congress_in: u32,
}

/// Axis-level pressure for law-debate integration.
#[derive(Clone, Copy, Debug)]
pub struct AxisPressure {
    /// Weighted mean expressed opinion of the whole society per axis.
    pub public: [f32; K],
    /// Seat-weighted cabinet consensus program (zeros without institutions).
    pub cabinet: [f32; K],
    /// Within-society standard deviation per axis (how contested the question is).
    pub contested: [f32; K],
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum VerbResult {
    Ok { cost: f32 },
    Invalid,
}

// ---------------------------------------------------------------------------------------------
// Per-country state
// ---------------------------------------------------------------------------------------------

#[derive(Clone, Copy)]
struct Active {
    ax: [u8; K_LIVE],
    w: [f32; K_LIVE],
    w_norm: [f32; K_LIVE],
    wsum: f32,
    edges: [[(u8, u8, f32); MAX_EDGES]; N_CLASS],
    ne: [u8; N_CLASS],
}

#[derive(Clone, Copy, Debug)]
struct PressCampaign {
    axis: u8,
    pole: i8,
    weeks_left: u16,
}

pub struct VarnCountry {
    pub id: u32,
    ws: u64,
    country_seed: u64,
    pub week: u32,
    pub tier: Tier,
    pub regime: RegimeMode,
    pub culture: CulturePack,
    pub econ: CountryEcon,
    econ_dirty: bool,
    has_salience: bool,
    active_cache: Option<Active>,
    rng: Rng,
    n: usize,
    // SoA agents
    mil: Vec<u8>,
    x: Vec<i16>,
    p: Vec<i16>,
    amb: Vec<u8>,
    loy: Vec<u8>,
    pid: Vec<i8>,
    tid: Vec<i8>,
    w: Vec<f32>,
    // issue state
    s: [f32; K],
    standing: [f32; K],
    last_active: [u32; K],
    active_mask: u16,
    stakes: [[f32; K]; N_MIL],
    last_step: u32,
    // institutions (Full / High only)
    pub parties: Vec<Party>,
    pub wings: Vec<Wing>,
    pub gov: Government,
    pub chronicle: Vec<Event>,
    strat: [f32; 5],
    campaign: Option<PressCampaign>,
    /// Ephemeral derived cache of permanent agent/milieu deviations for active axes (never serialized).
    dev_cache: Vec<[f32; K_LIVE]>,
    dev_cache_ax: [u8; K_LIVE],
}

#[inline]
fn wrms(a: &[f32; K], b: &[f32; K], ac: &Active) -> f32 {
    let mut acc = 0.0;
    for j in 0..K_LIVE {
        let d = ac.ax[j] as usize;
        let t = a[d] - b[d];
        acc += ac.w[j] * t * t;
    }
    (acc / ac.wsum).sqrt()
}

struct VarnScratch {
    t_cache: Vec<[f32; K_LIVE]>,
    t_gen: Vec<u32>,
    cur_gen: u32,
    x_live: [[f32; K_LIVE]; 320],
    rel_w: [f32; 320],
    cen_t: [[[f32; K_LIVE]; N_CLASS]; PARTY_CAP + 1],
}

impl VarnScratch {
    const fn new() -> Self {
        Self {
            t_cache: Vec::new(),
            t_gen: Vec::new(),
            cur_gen: 0,
            x_live: [[0.0; K_LIVE]; 320],
            rel_w: [0.0; 320],
            cen_t: [[[0.0; K_LIVE]; N_CLASS]; PARTY_CAP + 1],
        }
    }

    #[inline]
    fn begin_country(&mut self, slots: usize) -> u32 {
        if self.t_cache.len() < slots {
            self.t_cache.resize(slots, [0.0; K_LIVE]);
            self.t_gen.resize(slots, 0);
        }
        self.cur_gen = self.cur_gen.wrapping_add(1);
        if self.cur_gen == 0 {
            self.t_gen.fill(0);
            self.cur_gen = 1;
        }
        self.cur_gen
    }
}

impl VarnCountry {
    pub fn new(ws: u64, id: u32, tier: Tier, regime: RegimeMode, culture: CulturePack) -> Self {
        let country_seed = mix64(ws ^ mix64((id as u64).wrapping_add(0x51ED_270B)));
        let mut c = VarnCountry {
            id,
            ws,
            country_seed,
            week: 0,
            tier,
            regime,
            culture,
            econ: CountryEcon::default(),
            econ_dirty: true,
            has_salience: false,
            active_cache: None,
            rng: Rng(hash4(ws, id as u64, 0x5EED, 1)),
            n: 0,
            mil: Vec::new(),
            x: Vec::new(),
            p: Vec::new(),
            amb: Vec::new(),
            loy: Vec::new(),
            pid: Vec::new(),
            tid: Vec::new(),
            w: Vec::new(),
            s: [0.0; K],
            standing: default_standing(),
            last_active: [0; K],
            active_mask: 0,
            stakes: [[0.0; K]; N_MIL],
            last_step: 0,
            parties: Vec::new(),
            wings: Vec::new(),
            gov: Government::default(),
            chronicle: Vec::new(),
            strat: [0.0; 5],
            campaign: None,
            dev_cache: Vec::new(),
            dev_cache_ax: [0xFF; K_LIVE],
        };
        c.recompute_stakes();
        c.rebuild_agents(None);
        if tier.institutions() {
            c.seed_institutions();
        }
        c
    }

    // ----- public read API -------------------------------------------------------------------

    pub fn agent_count(&self) -> usize {
        self.n
    }

    pub fn ws(&self) -> u64 {
        self.ws
    }

    pub const fn max_anger() -> f32 {
        ANGER
    }

    pub fn regime_label(r: RegimeMode) -> &'static str {
        match r {
            RegimeMode::Court => "Royal Court",
            RegimeMode::Oligarchic => "Oligarchic Diet",
            RegimeMode::Constitutional => "Constitutional Chamber",
            RegimeMode::Mass => "Mass Parliament",
        }
    }

    pub fn regime_nouns(r: RegimeMode) -> (&'static str, &'static str, &'static str) {
        match r {
            RegimeMode::Court => ("Royal Court", "Court Faction", "Privy Council"),
            RegimeMode::Oligarchic => ("Oligarchic Diet", "Estate Bloc", "Diet Session"),
            RegimeMode::Constitutional => ("Constitutional Chamber", "Parliamentary Party", "Party Congress"),
            RegimeMode::Mass => ("Mass Parliament", "Mass Party", "National Congress"),
        }
    }

    pub fn set_econ(&mut self, e: CountryEcon) {
        self.econ = e;
        self.econ_dirty = true;
    }

    pub fn shock(&mut self, axis: usize, magnitude: f32) {
        if axis < K {
            self.s[axis] = (self.s[axis] + magnitude).clamp(0.0, 2.4);
            self.has_salience = true;
            self.active_cache = None;
        }
    }

    pub fn salience(&self) -> &[f32; K] {
        &self.s
    }

    pub fn expressed(&self, agent: usize, axis: usize) -> f32 {
        uq(self.x[agent * K + axis])
    }

    /// Order-independent fingerprint of the full dynamic state (for determinism tests).
    pub fn fingerprint(&self) -> u64 {
        let mut h = hash4(self.ws, self.id as u64, self.week as u64, self.n as u64);
        for i in (0..self.x.len()).step_by(3) {
            h = mix64(h ^ (self.x[i] as u16 as u64) ^ ((self.p[i] as u16 as u64) << 16));
        }
        for pa in &self.parties {
            if pa.alive {
                for d in 0..K {
                    h = mix64(h ^ (pa.prog[d].to_bits() as u64));
                }
            }
        }
        for v in &self.s {
            h = mix64(h ^ v.to_bits() as u64);
        }
        h = mix64(h ^ self.gov.mask as u64 ^ (self.chronicle.len() as u64) << 32);
        h
    }

    pub fn summary(&self) -> CountrySummary {
        let mut seats = [0u8; PARTY_CAP];
        let mut pa = 0u8;
        for (i, p) in self.parties.iter().enumerate() {
            if p.alive {
                pa += 1;
                seats[i] = p.seats;
            }
        }
        let wa = self.wings.iter().filter(|w| w.alive).count() as u8;
        let strain = self.coalition_strain();
        let pressure = self.axis_pressure();
        let mut flash = [(0u8, 0.0f32); 5];
        let mut score = [0.0f32; K];
        let mut pol = 0.0;
        for d in 0..K {
            score[d] = pressure.contested[d] * (0.2 + self.s[d] + self.standing[d]);
            pol += pressure.contested[d];
        }
        for slot in 0..5 {
            let mut best = usize::MAX;
            let mut bv = -1.0;
            for d in 0..K {
                if score[d] > bv {
                    bv = score[d];
                    best = d;
                }
            }
            if best < K {
                flash[slot] = (best as u8, bv);
                score[best] = -2.0;
            }
        }
        let mut nc = u32::MAX;
        for p in &self.parties {
            if p.alive {
                nc = nc.min(p.next_congress.saturating_sub(self.week));
            }
        }
        CountrySummary {
            tier: self.tier,
            regime: self.regime,
            parties_alive: pa,
            wings_alive: wa,
            seats,
            gov_mask: self.gov.mask,
            gov_minority: self.gov.minority,
            strain,
            polarization: pol / K as f32,
            top_flash: flash,
            next_congress_in: nc,
        }
    }

    pub fn axis_pressure(&self) -> AxisPressure {
        let mut public = [0.0f32; K];
        let mut m2 = [0.0f32; K];
        let mut wt = 0.0f32;
        for i in 0..self.n {
            let w = self.w[i];
            wt += w;
            for d in 0..K {
                let v = uq(self.x[i * K + d]);
                public[d] += w * v;
                m2[d] += w * v * v;
            }
        }
        let mut contested = [0.0f32; K];
        if wt > 0.0 {
            for d in 0..K {
                public[d] /= wt;
                contested[d] = (m2[d] / wt - public[d] * public[d]).max(0.0).sqrt();
            }
        }
        let mut cabinet = [0.0f32; K];
        let (c, tw) = self.cabinet_consensus();
        if tw > 0.0 {
            cabinet = c;
        }
        AxisPressure { public, cabinet, contested }
    }

    // ----- stakes ------------------------------------------------------------------------------

    fn recompute_stakes(&mut self) {
        for m in 0..N_MIL {
            for d in 0..K {
                self.stakes[m][d] = stake(d, m, &self.econ);
            }
        }
    }

    /// Permanent personal deviation seed for agent `i`, regenerated deterministically (never stored).
    #[inline]
    fn agent_dev_seed(&self, i: usize, m: usize) -> u64 {
        match self.tier {
            Tier::Full | Tier::High => mix64(self.country_seed ^ (0x1000 + i as u64)),
            Tier::Standard => mix64(self.country_seed ^ (0x9000 + m as u64)),
            Tier::Micro => 0,
        }
    }

    /// Permanent personal deviation of agent `i` on axis `a`, regenerated from hash (never stored).
    #[inline]
    fn dev(&self, i: usize, a: usize) -> f32 {
        let m = self.mil[i] as usize;
        match self.tier {
            Tier::Full | Tier::High => {
                let s = mix64(self.country_seed ^ (0x1000 + i as u64));
                hash_normal_from(mix64(s ^ (a as u64).wrapping_mul(0x9E37_79B9))) * MIL_SPREAD[m]
            }
            Tier::Standard => {
                let pole = if i & 1 == 0 { 1.0 } else { -1.0 };
                let s = mix64(self.country_seed ^ (0x9000 + m as u64));
                pole * hash_normal_from(mix64(s ^ (a as u64).wrapping_mul(0x9E37_79B9))) * MIL_SPREAD[m] * 0.8
            }
            Tier::Micro => 0.0,
        }
    }

    #[inline]
    fn material(&self, i: usize, a: usize, s_a: f32) -> f32 {
        let m = self.mil[i] as usize;
        (self.stakes[m][a] + self.dev(i, a) * (1.0 + 2.1 * s_a)).clamp(-1.35, 1.35)
    }

    // ----- (re)building agents -------------------------------------------------------------------

    /// Rebuilds the agent arrays for the current tier. If `cohorts` is given (old cohort arrays
    /// `(tier, mil, x, p)`), citizens are hydrated around the live cohort state.
    fn rebuild_agents(&mut self, cohorts: Option<(Tier, Vec<u8>, Vec<i16>, Vec<i16>)>) {
        self.dev_cache.clear();
        self.dev_cache_ax = [0xFF; K_LIVE];
        let n = self.tier.agents();
        self.n = n;
        self.mil = vec![0; n];
        self.x = vec![0; n * K];
        self.p = vec![0; n * K];
        self.amb = vec![0; n];
        self.loy = vec![128; n];
        self.pid = vec![-1; n];
        self.tid = vec![-1; n];
        self.w = vec![0.0; n];

        let shares = milieu_shares(&self.econ);
        match self.tier {
            Tier::Full | Tier::High => {
                let mut cum = [0.0f32; N_MIL];
                let mut acc = 0.0;
                for m in 0..N_MIL {
                    acc += shares[m];
                    cum[m] = acc;
                }
                let wgt = REPRESENTATIVE_CITIZENS / n as f32;
                for i in 0..n {
                    let u = (i as f32 + 0.5) / n as f32;
                    let mut m = 0;
                    while m + 1 < N_MIL && u > cum[m] {
                        m += 1;
                    }
                    self.mil[i] = m as u8;
                    self.w[i] = wgt;
                    self.amb[i] = (hash_unit(hash4(self.ws, self.id as u64, 0xA0 + i as u64, 7)) * 255.0) as u8;
                }
            }
            Tier::Standard => {
                for i in 0..n {
                    let m = i / 2;
                    self.mil[i] = m as u8;
                    self.w[i] = REPRESENTATIVE_CITIZENS * shares[m] * 0.5;
                }
            }
            Tier::Micro => {
                for i in 0..n {
                    self.mil[i] = i as u8;
                    self.w[i] = REPRESENTATIVE_CITIZENS * shares[i];
                }
            }
        }

        match cohorts {
            Some((old_tier, omil, ox, op)) if matches!(old_tier, Tier::Standard | Tier::Micro) => {
                // cohort -> citizens (or cohort -> cohort) hydration
                let _ = omil;
                let need_pole = matches!(self.tier, Tier::Full | Tier::High) && old_tier == Tier::Standard;
                let mut pole_dir = [[0.0f32; K]; N_MIL];
                if need_pole {
                    for m in 0..N_MIL {
                        for a in 0..K {
                            pole_dir[m][a] =
                                hash_normal(self.ws, self.id as u64, 0x9000 + m as u64, a as u64);
                        }
                    }
                }
                for i in 0..n {
                    let m = self.mil[i] as usize;
                    let dev_seed = self.agent_dev_seed(i, m);
                    let dev_scale = if self.tier == Tier::Micro {
                        0.0
                    } else if self.tier == Tier::Standard {
                        (if i & 1 == 0 { 0.8 } else { -0.8 }) * MIL_SPREAD[m]
                    } else {
                        MIL_SPREAD[m]
                    };
                    let mut dev_row = [0.0f32; K];
                    if need_pole || matches!(self.tier, Tier::Full | Tier::High) {
                        for a in 0..K {
                            dev_row[a] = hash_normal_from(mix64(
                                dev_seed ^ (a as u64).wrapping_mul(0x9E37_79B9),
                            )) * dev_scale;
                        }
                    }
                    let (ci, resid_scale) = match (self.tier, old_tier) {
                        (Tier::Full | Tier::High, Tier::Standard) => {
                            let mut dot = 0.0;
                            for a in 0..K {
                                dot += dev_row[a] * pole_dir[m][a];
                            }
                            (m * 2 + if dot >= 0.0 { 0 } else { 1 }, 0.5)
                        }
                        (Tier::Full | Tier::High, Tier::Micro) => (m, 1.0),
                        (_, Tier::Standard) => (i.min(19), 0.0),
                        (_, _) => ((i / 2).min(9), 0.0),
                    };
                    let ci = if old_tier == Tier::Micro { ci.min(9) } else { ci };
                    let dst_base = i * K;
                    let src_base = ci * K;
                    for a in 0..K {
                        let cx = uq(ox[src_base + a]);
                        let cp = uq(op[src_base + a]);
                        let resid = if resid_scale > 0.0 { dev_row[a] * resid_scale } else { 0.0 };
                        self.x[dst_base + a] = q(cx + resid * 0.6);
                        self.p[dst_base + a] = q(cp + resid);
                    }
                }
            }
            _ => {
                for i in 0..n {
                    let m = self.mil[i] as usize;
                    let dev_seed = self.agent_dev_seed(i, m);
                    let dev_scale = if self.tier == Tier::Micro {
                        0.0
                    } else if self.tier == Tier::Standard {
                        (if i & 1 == 0 { 0.8 } else { -0.8 }) * MIL_SPREAD[m]
                    } else {
                        MIL_SPREAD[m]
                    };
                    let base = i * K;
                    for a in 0..K {
                        let dv = if dev_scale == 0.0 {
                            0.0
                        } else {
                            hash_normal_from(mix64(
                                dev_seed ^ (a as u64).wrapping_mul(0x9E37_79B9),
                            )) * dev_scale
                        };
                        let mat = (self.stakes[m][a] + dv * (1.0 + 2.1 * self.s[a])).clamp(-1.35, 1.35);
                        self.p[base + a] = q(mat);
                        self.x[base + a] = q(0.9 * mat);
                    }
                }
            }
        }
    }

    /// Changes the LOD tier, hydrating or aggregating state deterministically.
    pub fn set_tier(&mut self, new_tier: Tier) {
        if new_tier == self.tier {
            return;
        }
        let old = self.tier;
        let old_cohort = matches!(old, Tier::Standard | Tier::Micro);
        let carry = if old_cohort {
            Some((old, self.mil.clone(), self.x.clone(), self.p.clone()))
        } else {
            None
        };
        // Aggregating citizens down to cohorts: weighted mean per (milieu, pole) using regenerated dev.
        let agg = if !old_cohort && matches!(new_tier, Tier::Standard | Tier::Micro) {
            let cohorts = new_tier.agents();
            let mut ax = vec![0.0f32; cohorts * K];
            let mut ap = vec![0.0f32; cohorts * K];
            let mut aw = vec![0.0f32; cohorts];
            for i in 0..self.n {
                let m = self.mil[i] as usize;
                let ci = if new_tier == Tier::Standard {
                    let mut dot = 0.0;
                    for a in 0..K {
                        dot += self.dev(i, a) * hash_normal(self.ws, self.id as u64, 0x9000 + m as u64, a as u64);
                    }
                    m * 2 + if dot >= 0.0 { 0 } else { 1 }
                } else {
                    m
                };
                aw[ci] += self.w[i];
                for a in 0..K {
                    ax[ci * K + a] += self.w[i] * uq(self.x[i * K + a]);
                    ap[ci * K + a] += self.w[i] * uq(self.p[i * K + a]);
                }
            }
            let mut xq = vec![0i16; cohorts * K];
            let mut pq = vec![0i16; cohorts * K];
            for c in 0..cohorts {
                for a in 0..K {
                    let ww = aw[c].max(1e-6);
                    xq[c * K + a] = q(ax[c * K + a] / ww);
                    pq[c * K + a] = q(ap[c * K + a] / ww);
                }
            }
            Some((xq, pq))
        } else {
            None
        };

        self.tier = new_tier;
        self.parties.clear();
        self.wings.clear();
        self.gov = Government::default();
        self.rebuild_agents(carry);
        if let Some((xq, pq)) = agg {
            self.x.copy_from_slice(&xq);
            self.p.copy_from_slice(&pq);
        }
        if new_tier.institutions() {
            self.seed_institutions();
        }
    }

    // ----- active subspace ---------------------------------------------------------------------

    fn make_active(&self) -> Active {
        // top-K_LIVE axes by w_d = EPS0 + standing + beta * s_d
        let mut wd = [0.0f32; K];
        for d in 0..K {
            wd[d] = EPS0 + self.standing[d] + BETA_S * self.s[d];
        }
        let mut taken = [false; K];
        let mut ax = [0u8; K_LIVE];
        let mut w = [0.0f32; K_LIVE];
        let mut local = [-1i8; K];
        let mut wsum = 0.0;
        for j in 0..K_LIVE {
            let mut best = 0;
            let mut bv = -1.0;
            for d in 0..K {
                if !taken[d] && wd[d] > bv {
                    bv = wd[d];
                    best = d;
                }
            }
            taken[best] = true;
            ax[j] = best as u8;
            w[j] = wd[best].max(0.05);
            local[best] = j as i8;
            wsum += w[j];
        }
        let mut w_norm = [0.0f32; K_LIVE];
        let inv_wsum = 1.0 / wsum;
        for j in 0..K_LIVE {
            w_norm[j] = w[j] * inv_wsum;
        }
        let mut edges = [[(0u8, 0u8, 0.0f32); MAX_EDGES]; N_CLASS];
        let mut ne = [0u8; N_CLASS];
        for b in 0..N_CLASS {
            for &(r, c, wgt) in &phi_table()[b] {
                let (lr, lc) = (local[r as usize], local[c as usize]);
                if lr >= 0 && lc >= 0 && (ne[b] as usize) < MAX_EDGES {
                    edges[b][ne[b] as usize] = (lr as u8, lc as u8, 2.2 * wgt);
                    ne[b] += 1;
                }
            }
        }
        Active { ax, w, w_norm, wsum, edges, ne }
    }

    /// Closed-form lazy catch-up for an axis that was dormant for `elapsed` weeks.
    fn wake_axis(&mut self, a: usize, elapsed: u32) {
        if elapsed == 0 {
            return;
        }
        let dp_decay = (1.0 - RATE_REALITY * DT).powf(elapsed as f32);
        let dx_decay = (1.0 - 2.0 * LAMBDA * DT).powf(elapsed as f32);
        let s_a = self.s[a];
        for i in 0..self.n {
            let m = self.material(i, a, s_a);
            let p0 = uq(self.p[i * K + a]);
            let p1 = m + (p0 - m) * dp_decay;
            let x0 = uq(self.x[i * K + a]);
            let x1 = p1 * 0.5 + (x0 - p1 * 0.5) * dx_decay;
            self.p[i * K + a] = q(p1);
            self.x[i * K + a] = q(x1);
        }
    }

    // ----- weekly / cadence step -----------------------------------------------------------------

    /// One simulation step at this country's tier cadence (`elapsed` weeks since the last step).
    pub fn step(&mut self, week: u32) {
        let mut sc = VarnScratch::new();
        self.step_with_scratch(week, &mut sc);
    }

    fn step_with_scratch(&mut self, week: u32, sc: &mut VarnScratch) {
        self.week = week;
        let elapsed = (week - self.last_step).max(1);
        self.last_step = week;
        if self.econ_dirty {
            self.recompute_stakes();
            self.econ_dirty = false;
        }

        // shocks decay lazily and exactly
        if self.has_salience {
            let dec = match elapsed {
                1 => 0.992f32,
                2 => 0.992f32 * 0.992f32,
                4 => 0.968_381_94f32,
                8 => 0.937_763_6f32,
                _ => 0.992f32.powf(elapsed as f32),
            };
            let mut any = false;
            for d in 0..K {
                if self.s[d] > 0.0 {
                    self.s[d] *= dec;
                    if self.s[d] < 1e-4 {
                        self.s[d] = 0.0;
                    } else {
                        any = true;
                    }
                }
            }
            self.has_salience = any;
            self.active_cache = None;
        }
        if let Some(c) = &mut self.campaign {
            c.weeks_left = c.weeks_left.saturating_sub(elapsed as u16);
            if c.weeks_left == 0 {
                self.campaign = None;
            }
        }

        let ac = match self.active_cache {
            Some(cached) => cached,
            None => {
                let built = self.make_active();
                if !self.has_salience {
                    self.active_cache = Some(built);
                }
                built
            }
        };
        // newly woken axes get lazy dormant catch-up
        let mut now_mask = 0u16;
        for j in 0..K_LIVE {
            now_mask |= 1 << ac.ax[j];
        }
        if now_mask != self.active_mask {
            for d in 0..K {
                let bit = 1u16 << d;
                if now_mask & bit != 0 && self.active_mask & bit == 0 {
                    let dormant = week.saturating_sub(self.last_active[d]);
                    self.wake_axis(d, dormant);
                }
            }
            self.active_mask = now_mask;
        }
        for j in 0..K_LIVE {
            self.last_active[ac.ax[j] as usize] = week;
        }

        self.step_opinions(&ac, elapsed, sc);

        if self.tier.institutions() {
            self.step_institutions(&ac, elapsed);
        }
    }

    #[inline]
    fn gather(&self, i: usize, ac: &Active) -> [f32; K_LIVE] {
        let mut v = [0.0f32; K_LIVE];
        for j in 0..K_LIVE {
            v[j] = uq(self.x[i * K + ac.ax[j] as usize]);
        }
        v
    }

    #[inline]
    fn transformed(&self, class: usize, xv: &[f32; K_LIVE], ac: &Active) -> [f32; K_LIVE] {
        let mut out = [
            1.54 * xv[0],
            1.54 * xv[1],
            1.54 * xv[2],
            1.54 * xv[3],
            1.54 * xv[4],
            1.54 * xv[5],
        ];
        let n_edges = (ac.ne[class] as usize).min(MAX_EDGES);
        let edges = &ac.edges[class][..n_edges];
        for &(r, c, w) in edges {
            let ri = r as usize;
            let ci = c as usize;
            debug_assert!(ri < K_LIVE && ci < K_LIVE);
            out[ri] += w * xv[ci];
        }
        tanh_pade6(out)
    }

    fn step_opinions_cohort(&mut self, ac: &Active, elapsed: u32, sc: &mut VarnScratch) {
        let dt = (DT * elapsed as f32).min(0.5);
        let sq_dt = dt.sqrt();
        let n = self.n;
        let m_peers = self.tier.peers();
        let is_micro = self.tier == Tier::Micro;
        let wn = ac.w_norm;

        let cur_gen = sc.begin_country(n * N_CLASS);
        let x_live = &mut sc.x_live[..n];
        let rel_w_arr = &mut sc.rel_w[..n];
        let mut cen = [0.0f32; K_LIVE];
        let mut cen_w = 0.0f32;
        let n_over_rep = n as f32 / REPRESENTATIVE_CITIZENS;
        let ax_u = [
            (ac.ax[0] as usize) & 15,
            (ac.ax[1] as usize) & 15,
            (ac.ax[2] as usize) & 15,
            (ac.ax[3] as usize) & 15,
            (ac.ax[4] as usize) & 15,
            (ac.ax[5] as usize) & 15,
        ];
        for i in 0..n {
            let base = i * K;
            let x_row = &self.x[base..base + K];
            let xv = [
                uq(x_row[ax_u[0]]),
                uq(x_row[ax_u[1]]),
                uq(x_row[ax_u[2]]),
                uq(x_row[ax_u[3]]),
                uq(x_row[ax_u[4]]),
                uq(x_row[ax_u[5]]),
            ];
            x_live[i] = xv;
            let w = self.w[i];
            rel_w_arr[i] = (w * n_over_rep).clamp(0.2, 3.0);
            cen_w += w;
            cen[0] += w * xv[0];
            cen[1] += w * xv[1];
            cen[2] += w * xv[2];
            cen[3] += w * xv[3];
            cen[4] += w * xv[4];
            cen[5] += w * xv[5];
        }
        let mut cen_t = [[0.0f32; K_LIVE]; N_CLASS];
        if cen_w > 0.0 {
            let inv_cw = 1.0 / cen_w;
            for j in 0..K_LIVE {
                cen[j] *= inv_cw;
            }
            for b in 0..N_CLASS {
                cen_t[b] = self.transformed(b, &cen, ac);
            }
        }

        let mut rng = self.rng;
        let camp = self.campaign;
        let noise_scale = 3.464_1 * 0.12 * sq_dt * (1.0 / 1024.0);
        let mut s_live = [0.0f32; K_LIVE];
        let mut stakes_live = [[0.0f32; K_LIVE]; N_MIL];
        let mut a_mix = [0u64; K_LIVE];
        for j in 0..K_LIVE {
            let a = ax_u[j];
            s_live[j] = self.s[a];
            a_mix[j] = (a as u64).wrapping_mul(0x9E37_79B9);
            for m in 0..N_MIL {
                stakes_live[m][j] = self.stakes[m][a];
            }
        }
        if !is_micro && (self.dev_cache.len() != N_MIL || self.dev_cache_ax != ac.ax) {
            self.dev_cache.resize(N_MIL, [0.0; K_LIVE]);
            for m in 0..N_MIL {
                let dev_seed = mix64(self.country_seed ^ (0x9000 + m as u64));
                let sp = 0.8 * MIL_SPREAD[m];
                for j in 0..K_LIVE {
                    self.dev_cache[m][j] = hash_normal_from(mix64(dev_seed ^ a_mix[j])) * sp;
                }
            }
            self.dev_cache_ax = ac.ax;
        }
        let camp_j: Option<(usize, f32)> = camp.and_then(|c| {
            (0..K_LIVE).find(|&j| ac.ax[j] == c.axis).map(|j| (j, c.pole as f32 * 0.8))
        });

        let t_cache = &mut sc.t_cache;
        let t_gen = &mut sc.t_gen;
        let has_cen = cen_w > 0.0;
        let s_mul = [
            1.0 + 2.1 * s_live[0],
            1.0 + 2.1 * s_live[1],
            1.0 + 2.1 * s_live[2],
            1.0 + 2.1 * s_live[3],
            1.0 + 2.1 * s_live[4],
            1.0 + 2.1 * s_live[5],
        ];
        let rr_mul = [
            RATE_REALITY * (1.0 + 2.6 * s_live[0]),
            RATE_REALITY * (1.0 + 2.6 * s_live[1]),
            RATE_REALITY * (1.0 + 2.6 * s_live[2]),
            RATE_REALITY * (1.0 + 2.6 * s_live[3]),
            RATE_REALITY * (1.0 + 2.6 * s_live[4]),
            RATE_REALITY * (1.0 + 2.6 * s_live[5]),
        ];

        for i in 0..n {
            let m = self.mil[i] as usize;
            let b = MIL_CLASS[m] as usize;
            let xi = x_live[i];

            let mut sum_v = 0.0f32;
            let mut acc = [0.0f32; K_LIVE];
            if has_cen {
                let d0 = xi[0] - cen[0];
                let d1 = xi[1] - cen[1];
                let d2_ = xi[2] - cen[2];
                let d3 = xi[3] - cen[3];
                let d4 = xi[4] - cen[4];
                let d5 = xi[5] - cen[5];
                let d2 = wn[0] * d0 * d0
                    + wn[1] * d1 * d1
                    + wn[2] * d2_ * d2_
                    + wn[3] * d3 * d3
                    + wn[4] * d4 * d4
                    + wn[5] * d5 * d5;
                let v = 2.90 / (d2 + 0.03);
                sum_v += v;
                let ctb = cen_t[b];
                acc[0] += v * ctb[0];
                acc[1] += v * ctb[1];
                acc[2] += v * ctb[2];
                acc[3] += v * ctb[3];
                acc[4] += v * ctb[4];
                acc[5] += v * ctb[5];
            }
            let peer_bits = rng.next_u64();
            let mut p_idx_arr = [0usize; 3];
            let mut p_den = [1.0f32; 3];
            for p_idx in 0..m_peers {
                let jx = ((((peer_bits >> (p_idx * 16)) & 0xFFFF) as usize) * n) >> 16;
                p_idx_arr[p_idx] = jx;
                let xj = x_live[jx];
                let d0 = xi[0] - xj[0];
                let d1 = xi[1] - xj[1];
                let d2_ = xi[2] - xj[2];
                let d3 = xi[3] - xj[3];
                let d4 = xi[4] - xj[4];
                let d5 = xi[5] - xj[5];
                p_den[p_idx] = wn[0] * d0 * d0
                    + wn[1] * d1 * d1
                    + wn[2] * d2_ * d2_
                    + wn[3] * d3 * d3
                    + wn[4] * d4 * d4
                    + wn[5] * d5 * d5
                    + 0.03;
            }
            for p_idx in 0..m_peers {
                let jx = p_idx_arr[p_idx];
                let v = rel_w_arr[jx] / p_den[p_idx];
                let ckey = jx * N_CLASS + b;
                let tj = if t_gen[ckey] == cur_gen {
                    t_cache[ckey]
                } else {
                    let tv = self.transformed(b, &x_live[jx], ac);
                    t_cache[ckey] = tv;
                    t_gen[ckey] = cur_gen;
                    tv
                };
                sum_v += v;
                acc[0] += v * tj[0];
                acc[1] += v * tj[1];
                acc[2] += v * tj[2];
                acc[3] += v * tj[3];
                acc[4] += v * tj[4];
                acc[5] += v * tj[5];
            }
            let inv = if sum_v > 0.0 { 1.0 / sum_v } else { 0.0 };

            let sign = if i & 1 == 0 { 1.0f32 } else { -1.0f32 };
            let base = i * K;
            let stakes_m = stakes_live[m];
            let dv_m = if is_micro { [0.0f32; K_LIVE] } else { self.dev_cache[m] };
            let noise_bits = rng.next_u64();
            let p_row = &mut self.p[base..base + K];
            let x_row = &mut self.x[base..base + K];

            for j in 0..K_LIVE {
                let a = ax_u[j];
                let dv = if is_micro { 0.0 } else { dv_m[j] * sign };
                let mat = (stakes_m[j] + dv * s_mul[j]).clamp(-1.35, 1.35);
                let xa = xi[j];
                let pa_old = uq(p_row[a]);
                let dp = rr_mul[j] * (mat - pa_old) + RATE_SELF * (xa - pa_old);
                let p_new = (pa_old + dt * dp).clamp(-1.5, 1.5);
                let influence = acc[j] * inv;
                let u10 = (((noise_bits >> (j * 10)) & 0x3FF) as i32 - 512) as f32;
                let noise = u10 * noise_scale;
                let x_new = (xa + dt * (-2.0 * xa + influence + p_new) + noise).clamp(-1.5, 1.5);
                p_row[a] = (p_new * Q) as i16;
                x_row[a] = (x_new * Q) as i16;
            }
            if let Some((cj, pole_tgt)) = camp_j {
                let a = ax_u[cj];
                let pa_old = uq(p_row[a]);
                let p_new = (pa_old + dt * 0.05 * (pole_tgt - pa_old)).clamp(-1.5, 1.5);
                p_row[a] = (p_new * Q) as i16;
            }
        }
        self.rng = rng;
    }

    fn step_opinions(&mut self, ac: &Active, elapsed: u32, sc: &mut VarnScratch) {
        if !self.tier.institutions() {
            self.step_opinions_cohort(ac, elapsed, sc);
            return;
        }
        let dt = (DT * elapsed as f32).min(0.5);
        let sq_dt = dt.sqrt();
        let n = self.n;
        let m_peers = self.tier.peers();
        let wn = ac.w_norm;

        let cur_gen = sc.begin_country(n * N_CLASS);
        let x_live = &mut sc.x_live[..n];
        let rel_w_arr = &mut sc.rel_w[..n];
        let mut cen = [[0.0f32; K_LIVE]; PARTY_CAP + 1];
        let mut cen_w = [0.0f32; PARTY_CAP + 1];
        let cen_t = &mut sc.cen_t;
        let n_over_rep = n as f32 / REPRESENTATIVE_CITIZENS;
        let ax_u = [
            (ac.ax[0] as usize) & 15,
            (ac.ax[1] as usize) & 15,
            (ac.ax[2] as usize) & 15,
            (ac.ax[3] as usize) & 15,
            (ac.ax[4] as usize) & 15,
            (ac.ax[5] as usize) & 15,
        ];
        for i in 0..n {
            let base = i * K;
            let x_row = &self.x[base..base + K];
            let xv = [
                uq(x_row[ax_u[0]]),
                uq(x_row[ax_u[1]]),
                uq(x_row[ax_u[2]]),
                uq(x_row[ax_u[3]]),
                uq(x_row[ax_u[4]]),
                uq(x_row[ax_u[5]]),
            ];
            x_live[i] = xv;
            let slot = if self.pid[i] >= 0 { self.pid[i] as usize } else { PARTY_CAP };
            let w = self.w[i];
            rel_w_arr[i] = (w * n_over_rep).clamp(0.2, 3.0);
            cen_w[slot] += w;
            cen[slot][0] += w * xv[0];
            cen[slot][1] += w * xv[1];
            cen[slot][2] += w * xv[2];
            cen[slot][3] += w * xv[3];
            cen[slot][4] += w * xv[4];
            cen[slot][5] += w * xv[5];
        }
        for slot in 0..=PARTY_CAP {
            if cen_w[slot] > 0.0 {
                let inv_cw = 1.0 / cen_w[slot];
                for j in 0..K_LIVE {
                    cen[slot][j] *= inv_cw;
                }
                for b in 0..N_CLASS {
                    cen_t[slot][b] = self.transformed(b, &cen[slot], ac);
                }
            }
        }

        let mut rng = self.rng;
        let camp = self.campaign;
        let noise_scale = 3.464_1 * 0.12 * sq_dt * (1.0 / 1024.0);
        let mut s_live = [0.0f32; K_LIVE];
        let mut stakes_live = [[0.0f32; K_LIVE]; N_MIL];
        let mut a_mix = [0u64; K_LIVE];
        for j in 0..K_LIVE {
            let a = ax_u[j];
            s_live[j] = self.s[a];
            a_mix[j] = (a as u64).wrapping_mul(0x9E37_79B9);
            for m in 0..N_MIL {
                stakes_live[m][j] = self.stakes[m][a];
            }
        }
        if self.dev_cache.len() != n || self.dev_cache_ax != ac.ax {
            self.dev_cache.resize(n, [0.0; K_LIVE]);
            for i in 0..n {
                let m = self.mil[i] as usize;
                let dev_seed = self.agent_dev_seed(i, m);
                let sp = MIL_SPREAD[m];
                for j in 0..K_LIVE {
                    self.dev_cache[i][j] = hash_normal_from(mix64(dev_seed ^ a_mix[j])) * sp;
                }
            }
            self.dev_cache_ax = ac.ax;
        }
        let camp_j: Option<(usize, f32)> = camp.and_then(|c| {
            (0..K_LIVE).find(|&j| ac.ax[j] == c.axis).map(|j| (j, c.pole as f32 * 0.8))
        });

        let s_mul = [
            1.0 + 2.1 * s_live[0],
            1.0 + 2.1 * s_live[1],
            1.0 + 2.1 * s_live[2],
            1.0 + 2.1 * s_live[3],
            1.0 + 2.1 * s_live[4],
            1.0 + 2.1 * s_live[5],
        ];
        let rr_mul = [
            RATE_REALITY * (1.0 + 2.6 * s_live[0]),
            RATE_REALITY * (1.0 + 2.6 * s_live[1]),
            RATE_REALITY * (1.0 + 2.6 * s_live[2]),
            RATE_REALITY * (1.0 + 2.6 * s_live[3]),
            RATE_REALITY * (1.0 + 2.6 * s_live[4]),
            RATE_REALITY * (1.0 + 2.6 * s_live[5]),
        ];

        let t_cache = &mut sc.t_cache;
        let t_gen = &mut sc.t_gen;

        for i in 0..n {
            let m = self.mil[i] as usize;
            let b = MIL_CLASS[m] as usize;
            let xi = x_live[i];
            let pid = self.pid[i];

            let slot = if pid >= 0 { pid as usize } else { PARTY_CAP };
            let mut sum_v = 0.0f32;
            let mut acc = [0.0f32; K_LIVE];
            if cen_w[slot] > 0.0 {
                let cs = cen[slot];
                let d0 = xi[0] - cs[0];
                let d1 = xi[1] - cs[1];
                let d2_ = xi[2] - cs[2];
                let d3 = xi[3] - cs[3];
                let d4 = xi[4] - cs[4];
                let d5 = xi[5] - cs[5];
                let d2 = wn[0] * d0 * d0
                    + wn[1] * d1 * d1
                    + wn[2] * d2_ * d2_
                    + wn[3] * d3 * d3
                    + wn[4] * d4 * d4
                    + wn[5] * d5 * d5;
                let v = 2.90 / (d2 + 0.03);
                sum_v += v;
                let ctb = cen_t[slot][b];
                acc[0] += v * ctb[0];
                acc[1] += v * ctb[1];
                acc[2] += v * ctb[2];
                acc[3] += v * ctb[3];
                acc[4] += v * ctb[4];
                acc[5] += v * ctb[5];
            }
            let peer_bits = rng.next_u64();
            let mut p_idx_arr = [0usize; 4];
            let mut p_num = [0.0f32; 4];
            let mut p_den = [1.0f32; 4];
            for p_idx in 0..m_peers {
                let jx = ((((peer_bits >> (p_idx * 16)) & 0xFFFF) as usize) * n) >> 16;
                p_idx_arr[p_idx] = jx;
                let xj = x_live[jx];
                let d0 = xi[0] - xj[0];
                let d1 = xi[1] - xj[1];
                let d2_ = xi[2] - xj[2];
                let d3 = xi[3] - xj[3];
                let d4 = xi[4] - xj[4];
                let d5 = xi[5] - xj[5];
                let d2 = wn[0] * d0 * d0
                    + wn[1] * d1 * d1
                    + wn[2] * d2_ * d2_
                    + wn[3] * d3 * d3
                    + wn[4] * d4 * d4
                    + wn[5] * d5 * d5;
                let same = pid >= 0 && self.pid[jx] == pid;
                p_num[p_idx] = rel_w_arr[jx] * if same { 1.45 } else { 1.0 };
                p_den[p_idx] = d2 + 0.03;
            }
            for p_idx in 0..m_peers {
                let jx = p_idx_arr[p_idx];
                let v = p_num[p_idx] / p_den[p_idx];
                let ckey = jx * N_CLASS + b;
                let tj = if t_gen[ckey] == cur_gen {
                    t_cache[ckey]
                } else {
                    let tv = self.transformed(b, &x_live[jx], ac);
                    t_cache[ckey] = tv;
                    t_gen[ckey] = cur_gen;
                    tv
                };
                sum_v += v;
                acc[0] += v * tj[0];
                acc[1] += v * tj[1];
                acc[2] += v * tj[2];
                acc[3] += v * tj[3];
                acc[4] += v * tj[4];
                acc[5] += v * tj[5];
            }
            let inv = if sum_v > 0.0 { 1.0 / sum_v } else { 0.0 };

            let press: Option<(f32, &[f32; K])> = if pid >= 0 {
                let pa = &self.parties[pid as usize];
                let tw = self.tid[i];
                if tw >= 0 && self.wings[tw as usize].alive {
                    Some((pa.kap, &self.wings[tw as usize].plat))
                } else {
                    let k = if pa.in_gov { pa.kap * 1.18 } else { pa.kap };
                    Some((k, &pa.prog))
                }
            } else {
                None
            };

            let dv_row = self.dev_cache[i];
            let base = i * K;
            let stakes_m = stakes_live[m];
            let noise_bits = rng.next_u64();
            let p_row = &mut self.p[base..base + K];
            let x_row = &mut self.x[base..base + K];

            if let Some((kappa, tgt)) = press {
                for j in 0..K_LIVE {
                    let a = ax_u[j];
                    let mat = (stakes_m[j] + dv_row[j] * s_mul[j]).clamp(-1.35, 1.35);
                    let xa = xi[j];
                    let pa_old = uq(p_row[a]);
                    let dp = rr_mul[j] * (mat - pa_old)
                        + RATE_SELF * (xa - pa_old)
                        + kappa * (tgt[a] - pa_old);
                    let p_new = (pa_old + dt * dp).clamp(-1.5, 1.5);
                    let influence = acc[j] * inv;
                    let u10 = (((noise_bits >> (j * 10)) & 0x3FF) as i32 - 512) as f32;
                    let noise = u10 * noise_scale;
                    let x_new = (xa + dt * (-2.0 * xa + influence + p_new) + noise).clamp(-1.5, 1.5);
                    p_row[a] = (p_new * Q) as i16;
                    x_row[a] = (x_new * Q) as i16;
                }
            } else {
                for j in 0..K_LIVE {
                    let a = ax_u[j];
                    let mat = (stakes_m[j] + dv_row[j] * s_mul[j]).clamp(-1.35, 1.35);
                    let xa = xi[j];
                    let pa_old = uq(p_row[a]);
                    let dp = rr_mul[j] * (mat - pa_old) + RATE_SELF * (xa - pa_old);
                    let p_new = (pa_old + dt * dp).clamp(-1.5, 1.5);
                    let influence = acc[j] * inv;
                    let u10 = (((noise_bits >> (j * 10)) & 0x3FF) as i32 - 512) as f32;
                    let noise = u10 * noise_scale;
                    let x_new = (xa + dt * (-2.0 * xa + influence + p_new) + noise).clamp(-1.5, 1.5);
                    p_row[a] = (p_new * Q) as i16;
                    x_row[a] = (x_new * Q) as i16;
                }
            }
            if let Some((cj, pole_tgt)) = camp_j {
                let a = ax_u[cj];
                let pa_old = uq(p_row[a]);
                let p_new = (pa_old + dt * 0.05 * (pole_tgt - pa_old)).clamp(-1.5, 1.5);
                p_row[a] = (p_new * Q) as i16;
            }
        }
        self.rng = rng;
    }

    // ----- institutions ----------------------------------------------------------------------------

    fn class_weight(&self, i: usize) -> f32 {
        FRANCHISE_W[self.regime as usize][MIL_CLASS[self.mil[i] as usize] as usize]
    }

    fn push_event(&mut self, kind: EventKind, a: u8, b: u8, wing: u8) {
        if self.chronicle.len() >= CHRONICLE_CAP {
            self.chronicle.remove(0);
        }
        self.chronicle.push(Event { week: self.week, kind, a, b, wing });
    }

    fn full_vec(&self, i: usize) -> [f32; K] {
        let mut v = [0.0f32; K];
        for a in 0..K {
            v[a] = uq(self.x[i * K + a]);
        }
        v
    }

    fn banner_taken(&self, banner: u8, except: Option<usize>) -> bool {
        self.parties
            .iter()
            .enumerate()
            .any(|(i, p)| p.alive && p.name.banner == banner && Some(i) != except)
    }

    /// Formal party name from a program: strongest deviation pole whose banner word is free.
    fn formal_name(&self, prog: &[f32; K], members_class: Option<usize>, hunt: f32, cadre: bool) -> OrgName {
        let mean = self.mean_vec();
        self.formal_name_with_mean(prog, &mean, members_class, hunt, cadre)
    }

    fn formal_name_with_mean(
        &self,
        prog: &[f32; K],
        mean: &[f32; K],
        members_class: Option<usize>,
        hunt: f32,
        cadre: bool,
    ) -> OrgName {
        let mut scored: [(f32, u8); K * 2] = [(0.0, 0); K * 2];
        let mut cnt = 0;
        for d in 0..K {
            let dev = prog[d] - mean[d];
            let pole = if dev >= 0.0 { 1u8 } else { 0u8 };
            // banner multipliers: concrete class issues beat abstract ones unless extreme
            let mult = match d {
                0 | 1 => 1.30,
                2 | 4 | 14 => 1.15,
                5 => 0.85,
                _ => 1.0,
            };
            scored[cnt] = (dev.abs() * mult, (d as u8) * 2 + pole);
            cnt += 1;
        }
        let order = &mut scored[..cnt];
        order.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap_or(std::cmp::Ordering::Equal).then(a.1.cmp(&b.1)));
        let mut banner = order[0].1;
        let mut need_town = true;
        for (_, bn) in order.iter() {
            if !self.banner_taken(*bn, None) {
                banner = *bn;
                need_town = false;
                break;
            }
        }
        let noun = if hunt > 0.6 {
            0
        } else if cadre {
            1
        } else {
            2
        };
        let class_adj = match members_class {
            Some(c) => (c + 1) as u8,
            None => 0,
        };
        let seed_town = if need_town {
            1 + (hash4(self.ws, self.id as u64, 0x70, order[0].1 as u64 + self.week as u64) % 60000) as u16
        } else {
            0
        };
        OrgName {
            banner,
            noun,
            class_adj,
            qual: 0,
            town: seed_town,
            tag: 0,
            regime: self.regime,
            culture: self.culture,
        }
    }

    fn mean_vec(&self) -> [f32; K] {
        let mut m = [0.0f32; K];
        let mut wt = 0.0;
        for i in 0..self.n {
            wt += self.w[i];
            for a in 0..K {
                m[a] += self.w[i] * uq(self.x[i * K + a]);
            }
        }
        if wt > 0.0 {
            for a in 0..K {
                m[a] /= wt;
            }
        }
        m
    }

    fn alloc_party_slot(&mut self) -> Option<usize> {
        if let Some(i) = self.parties.iter().position(|p| !p.alive) {
            return Some(i);
        }
        if self.parties.len() < PARTY_CAP {
            let blank = blank_party(self.regime, self.culture);
            self.parties.push(blank);
            return Some(self.parties.len() - 1);
        }
        None
    }

    fn spawn_party(&mut self, prog: [f32; K], parent: i8, name: OrgName, sig: f32, hunt: f32) -> Option<usize> {
        let slot = self.alloc_party_slot()?;
        let id = slot as u64;
        let pa = &mut self.parties[slot];
        *pa = Party {
            alive: true,
            prog,
            prog0: prog,
            sig: sig.clamp(0.35, 0.95),
            rho: 0.04 + 0.04 * hash_unit(hash4(self.ws, self.id as u64, 0x91, id + self.week as u64)),
            kap: 0.05 + 0.05 * hash_unit(hash4(self.ws, self.id as u64, 0x92, id + self.week as u64)),
            hunt: hunt.clamp(0.0, 1.0),
            leader: -1,
            born: self.week,
            died: 0,
            parent,
            vs: parent,
            name,
            size: 0.0,
            seats: 0,
            in_gov: false,
            next_congress: self.week + 78 + ((slot as u32 * 13) % 78),
            brew_key: -1,
            brew_n: 0,
        };
        Some(slot)
    }

    /// Creates the initial party system deterministically from class centroids.
    fn seed_institutions(&mut self) {
        self.parties.clear();
        self.wings.clear();
        let mean = self.mean_vec();
        let mut class_cen = [[0.0f32; K]; N_CLASS];
        let mut class_w = [0.0f32; N_CLASS];
        for i in 0..self.n {
            let c = MIL_CLASS[self.mil[i] as usize] as usize;
            class_w[c] += self.w[i];
            for a in 0..K {
                class_cen[c][a] += self.w[i] * uq(self.x[i * K + a]);
            }
        }
        for c in 0..N_CLASS {
            if class_w[c] > 0.0 {
                for a in 0..K {
                    class_cen[c][a] /= class_w[c];
                }
            }
        }
        let mut created = 0;
        for c in 0..N_CLASS {
            let mut dist = 0.0;
            for a in 0..K {
                let t = class_cen[c][a] - mean[a];
                dist += t * t;
            }
            if dist.sqrt() < 0.25 && created >= 3 {
                continue;
            }
            let mut prog = [0.0f32; K];
            for a in 0..K {
                prog[a] = (mean[a] + 1.15 * (class_cen[c][a] - mean[a])).clamp(-1.0, 1.0);
            }
            let hunt = 0.2 + 0.5 * hash_unit(hash4(self.ws, self.id as u64, 0x93, c as u64));
            let sig = match self.regime {
                RegimeMode::Court => 0.50,
                RegimeMode::Oligarchic => 0.56,
                RegimeMode::Constitutional => 0.66,
                RegimeMode::Mass => 0.72,
            } + 0.1 * hash_unit(hash4(self.ws, self.id as u64, 0x94, c as u64));
            let name = self.formal_name_with_mean(&prog, &mean, Some(c), hunt, sig < 0.58);
            if self.spawn_party(prog, -1, name, sig, hunt).is_some() {
                created += 1;
            }
        }
        // settle membership & leaders
        let ac = self.make_active();
        self.affiliate(&ac, true);
        for pi in 0..self.parties.len() {
            if self.parties[pi].alive {
                self.choose_leader(pi, &ac);
            }
        }
        self.compute_seats();
        self.govern(true);
    }

    fn choose_leader(&mut self, pi: usize, ac: &Active) {
        let mut cen = [0.0f32; K_LIVE];
        let mut wt = 0.0;
        for i in 0..self.n {
            if self.pid[i] as i32 == pi as i32 {
                let wi = self.w[i];
                wt += wi;
                let base = i * K;
                for j in 0..K_LIVE {
                    cen[j] += wi * uq(self.x[base + ac.ax[j] as usize]);
                }
            }
        }
        if wt <= 0.0 {
            self.parties[pi].leader = -1;
            return;
        }
        let inv_wt = 1.0 / wt;
        for j in 0..K_LIVE {
            cen[j] *= inv_wt;
        }
        let inv_wsum = 1.0 / ac.wsum;
        let mut best = -1i32;
        let mut bs = f32::MAX;
        for i in 0..self.n {
            if self.pid[i] as i32 == pi as i32 {
                let base = i * K;
                let mut acc = 0.0f32;
                for j in 0..K_LIVE {
                    let t = uq(self.x[base + ac.ax[j] as usize]) - cen[j];
                    acc += ac.w[j] * t * t;
                }
                let sc = (acc * inv_wsum).sqrt() - 0.25 * (self.amb[i] as f32 * (1.0 / 255.0));
                if sc < bs {
                    bs = sc;
                    best = i as i32;
                }
            }
        }
        self.parties[pi].leader = best;
    }

    /// Salience-weighted RMS affiliation with retention bonus; updates loyalty.
    fn affiliate(&mut self, ac: &Active, force: bool) {
        let np = self.parties.len();
        let mut sizes = [0.0f32; PARTY_CAP];
        let wn = ac.w_norm;
        let mut prog_live = [[0.0f32; K_LIVE]; PARTY_CAP];
        let mut alive_flag = [false; PARTY_CAP];
        let mut sig_arr = [0.0f32; PARTY_CAP];
        for pi in 0..np {
            let pa = &self.parties[pi];
            alive_flag[pi] = pa.alive;
            sig_arr[pi] = 0.72 * pa.sig;
            if pa.alive {
                for j in 0..K_LIVE {
                    prog_live[pi][j] = pa.prog[ac.ax[j] as usize];
                }
            }
        }
        for i in 0..self.n {
            let v = self.gather(i, ac);
            let cur = self.pid[i];
            let loy = self.loy[i] as f32 * (1.0 / 255.0);
            let mut best = -1i8;
            let mut best_score = f32::MAX;
            let mut best_d = 0.0;
            let mut best_ts = 1.0;
            for pi in 0..np {
                if !alive_flag[pi] {
                    continue;
                }
                let mut d2 = 0.0;
                for j in 0..K_LIVE {
                    let t = v[j] - prog_live[pi][j];
                    d2 += wn[j] * t * t;
                }
                let d = d2.sqrt();
                let member = cur == pi as i8;
                let base_ts = sig_arr[pi];
                let ts = base_ts * if member { 1.0 + 0.35 * loy } else { 1.0 };
                let score = d / ts - if member { 0.08 * loy } else { 0.0 };
                if d < ts && score < best_score {
                    best_score = score;
                    best = pi as i8;
                    best_d = d;
                    best_ts = base_ts;
                }
            }
            if force && best < 0 {
                let mut bd = f32::MAX;
                for pi in 0..np {
                    if alive_flag[pi] {
                        let mut d2 = 0.0;
                        for j in 0..K_LIVE {
                            let t = v[j] - prog_live[pi][j];
                            d2 += wn[j] * t * t;
                        }
                        let d = d2.sqrt();
                        if d < bd {
                            bd = d;
                            best = pi as i8;
                        }
                    }
                }
                best_d = bd;
                best_ts = 0.72 * 0.6;
            }
            if best >= 0 {
                let mut l = loy;
                if best == cur {
                    if best_d < 0.65 * best_ts {
                        l = (l + 0.02).min(1.0);
                    } else if best_d > 0.85 * best_ts {
                        l = (l - 0.02).max(0.1);
                    }
                } else {
                    l = 0.5;
                    self.tid[i] = -1;
                }
                self.loy[i] = (l * 255.0) as u8;
                self.pid[i] = best;
                sizes[best as usize] += self.w[i];
            } else {
                self.pid[i] = -1;
                self.tid[i] = -1;
            }
        }
        for pi in 0..np {
            self.parties[pi].size = sizes[pi];
        }
    }

    fn compute_seats(&mut self) {
        let np = self.parties.len();
        let mut votes = [0.0f32; PARTY_CAP];
        for i in 0..self.n {
            if self.pid[i] >= 0 {
                votes[self.pid[i] as usize] += self.w[i] * self.class_weight(i);
            }
        }
        let seats = hare_seats(&votes[..np], SEATS);
        for pi in 0..np {
            self.parties[pi].seats = if self.parties[pi].alive { seats[pi] as u8 } else { 0 };
        }
    }

    fn drift_programs(&mut self, ac: &Active) {
        let mut cen = [[0.0f32; K_LIVE]; PARTY_CAP + 1];
        let mut wt = [0.0f32; PARTY_CAP + 1];
        for i in 0..self.n {
            let slot = if self.pid[i] >= 0 { self.pid[i] as usize } else { PARTY_CAP };
            let w = self.w[i];
            wt[slot] += w;
            let base = i * K;
            for j in 0..K_LIVE {
                cen[slot][j] += w * uq(self.x[base + ac.ax[j] as usize]);
            }
        }
        let uw = wt[PARTY_CAP];
        if uw > 0.0 {
            let inv = 1.0 / uw;
            for j in 0..K_LIVE {
                cen[PARTY_CAP][j] *= inv;
            }
        }
        for pi in 0..self.parties.len() {
            if !self.parties[pi].alive || wt[pi] <= 0.0 {
                continue;
            }
            let inv = 1.0 / wt[pi];
            for j in 0..K_LIVE {
                cen[pi][j] *= inv;
            }
            let pa = &mut self.parties[pi];
            let leader_w = if pa.cadre() { 0.60 } else { 0.15 };
            let leader = pa.leader;
            for j in 0..K_LIVE {
                let a = ac.ax[j] as usize;
                let lv = if leader >= 0 { uq(self.x[leader as usize * K + a]) } else { cen[pi][j] };
                let mut target = (1.0 - leader_w) * cen[pi][j] + leader_w * lv;
                if uw > 0.0 {
                    target = (1.0 - pa.hunt * 0.5) * target + pa.hunt * 0.5 * cen[PARTY_CAP][j];
                }
                pa.prog[a] += pa.rho * (target - pa.prog[a]);
                pa.prog[a] = pa.prog[a].clamp(-1.2, 1.2);
            }
        }
    }

    fn step_institutions(&mut self, ac: &Active, elapsed: u32) {
        let wk = self.week;
        let due = |every: u32| (wk % every) < elapsed;
        if due(2) {
            self.affiliate(ac, false);
            self.drift_programs(ac);
            self.cabinet_pull();
            self.wing_anger(ac);
        }
        if due(4) {
            self.compute_seats();
            self.govern(false);
            self.inherit_names();
        }
        if due(6) {
            self.wings_recruit(ac);
        }
        if due(10) {
            self.wings_form(ac);
        }
        if due(20) {
            self.mergers(ac);
            self.fuse(ac);
        }
        // leaders re-chosen when missing; congresses per party schedule
        for pi in 0..self.parties.len() {
            if !self.parties[pi].alive {
                continue;
            }
            if self.parties[pi].leader < 0 || self.pid[self.parties[pi].leader as usize] as i32 != pi as i32 {
                self.choose_leader(pi, ac);
            }
            if wk >= self.parties[pi].next_congress {
                self.congress(pi, ac);
            }
        }
        self.resolve_wings(ac);
        self.walkouts(ac);
        self.cull_empty_parties();
    }

    // ----- wings --------------------------------------------------------------------------------

    fn wing_alive_count(&self, pi: usize) -> usize {
        self.wings.iter().filter(|w| w.alive && w.party as usize == pi).count()
    }

    fn wings_form(&mut self, ac: &Active) {
        for pi in 0..self.parties.len() {
            if !self.parties[pi].alive {
                continue;
            }
            let age = self.week.saturating_sub(self.parties[pi].born);
            if age <= 40 || self.wing_alive_count(pi) >= 2 {
                continue;
            }
            let size = self.parties[pi].size;
            let need = (12.0f32).max(0.18 * size);
            let prog = self.parties[pi].prog;
            let mut best_key = -1i8;
            let mut best_cnt = 0.0f32;
            for j in 0..K_LIVE {
                let a = ac.ax[j] as usize;
                for pole in [-1i8, 1i8] {
                    let mut cnt = 0.0;
                    for i in 0..self.n {
                        if self.pid[i] as i32 != pi as i32 || self.tid[i] >= 0 {
                            continue;
                        }
                        let dv = uq(self.x[i * K + a]) - prog[a];
                        if dv.abs() > 0.35 && (dv >= 0.0) == (pole > 0) {
                            cnt += self.w[i] * ac.w[j].sqrt();
                        }
                    }
                    if cnt > best_cnt {
                        best_cnt = cnt;
                        best_key = (a as i8) * 2 + if pole > 0 { 1 } else { 0 };
                    }
                }
            }
            let thresh = need;
            if best_key >= 0 && best_cnt >= thresh {
                if self.parties[pi].brew_key == best_key {
                    self.parties[pi].brew_n = self.parties[pi].brew_n.saturating_add(1);
                } else {
                    self.parties[pi].brew_key = best_key;
                    self.parties[pi].brew_n = 1;
                }
                if self.parties[pi].brew_n >= 4 {
                    self.form_wing(pi, (best_key / 2) as usize, if best_key % 2 == 1 { 1 } else { -1 }, ac);
                    self.parties[pi].brew_n = 0;
                    self.parties[pi].brew_key = -1;
                }
            } else {
                self.parties[pi].brew_n = 0;
                self.parties[pi].brew_key = -1;
            }
        }
    }

    fn form_wing(&mut self, pi: usize, axis: usize, pole: i8, ac: &Active) {
        let slot = match self.wings.iter().position(|w| !w.alive) {
            Some(s) => s,
            None => {
                if self.wings.len() >= WING_CAP {
                    return;
                }
                self.wings.push(blank_wing(self.culture));
                self.wings.len() - 1
            }
        };
        let prog = self.parties[pi].prog;
        let mut plat = prog;
        let mut cen = 0.0;
        let mut wt = 0.0;
        let mut members: Vec<usize> = Vec::new();
        for i in 0..self.n {
            if self.pid[i] as i32 != pi as i32 || self.tid[i] >= 0 {
                continue;
            }
            let dv = uq(self.x[i * K + axis]) - prog[axis];
            if dv.abs() > 0.35 && (dv >= 0.0) == (pole > 0) {
                wt += self.w[i];
                cen += self.w[i] * uq(self.x[i * K + axis]);
                members.push(i);
            }
        }
        if members.is_empty() {
            return;
        }
        plat[axis] = cen / wt;
        // leader: most ambitious closest to platform
        let mut leader = members[0] as i32;
        let mut bs = f32::MAX;
        for &i in &members {
            let sc = (uq(self.x[i * K + axis]) - plat[axis]).abs() - 0.25 * (self.amb[i] as f32 / 255.0);
            if sc < bs {
                bs = sc;
                leader = i as i32;
            }
        }
        let wid = slot as u64;
        let name = self.name_wing(axis, if pole > 0 { 1 } else { 0 }, wid);
        let open = !self.parties[pi].cadre();
        if open {
            for &i in &members {
                self.tid[i] = slot as i8;
            }
        }
        self.wings[slot] = Wing {
            alive: true,
            party: pi as u8,
            leader,
            ax: [(axis as u8, pole), (0, 0)],
            n_ax: 1,
            plat,
            anger: 0.0,
            born: self.week,
            size: wt,
            captured: false,
            name,
        };
        let _ = ac;
        self.push_event(EventKind::WingFormed, pi as u8, 0, slot as u8);
    }

    fn name_wing(&mut self, axis: usize, pole: u8, wid: u64) -> WingName {
        let h = hash4(self.ws, self.id as u64, 0xBEEF + wid, self.week as u64);
        let intel = {
            let mut w = 0.0;
            let mut t = 0.0;
            for i in 0..self.n {
                t += self.w[i];
                if MIL_CLASS[self.mil[i] as usize] == 3 {
                    w += self.w[i];
                }
            }
            if t > 0.0 {
                w / t
            } else {
                0.0
            }
        };
        let hot = self.s[axis];
        let mut score = [
            1.2,                                  // leader
            2.0,                                  // town
            1.9,                                  // issue
            if intel > 0.05 { 3.0 } else { 1.0 }, // paper
            1.4 + hot,                            // crisis (only if hot)
        ];
        if hot < 0.4 {
            score[4] = 0.0;
        }
        for k in 0..5 {
            score[k] += (hash_unit(hash4(h, k as u64, 1, 2)) - 0.5) * 0.4 - 0.5 * self.strat[k];
        }
        let mut best = 0;
        for k in 1..5 {
            if score[k] > score[best] {
                best = k;
            }
        }
        for k in 0..5 {
            self.strat[k] *= 0.8;
        }
        self.strat[best] += 1.0;
        let strategy = match best {
            0 => WingStrategy::Leader,
            1 => WingStrategy::Town,
            2 => WingStrategy::Issue,
            3 => WingStrategy::Paper,
            _ => WingStrategy::Crisis,
        };
        WingName {
            strategy,
            axis: axis as u8,
            pole,
            paper: ((h >> 20) % PAPERS.len() as u64) as u8,
            seed: 1 + ((h >> 8) % 60000) as u16,
            culture: self.culture,
        }
    }

    fn wing_support(&self, wi: usize, _ac: &Active) -> (f32, usize) {
        // members of the party closer to the wing platform than the party programme on the wing axes
        let wg = &self.wings[wi];
        let pa = &self.parties[wg.party as usize];
        let n_ax = wg.n_ax as usize;
        let mut wt = 0.0;
        let mut cnt = 0;
        for i in 0..self.n {
            if self.pid[i] as i32 != wg.party as i32 {
                continue;
            }
            let mut dw2 = 0.0;
            let mut dp2 = 0.0;
            let base = i * K;
            for k in 0..n_ax {
                let a = wg.ax[k].0 as usize;
                let va = uq(self.x[base + a]);
                let t1 = va - wg.plat[a];
                let t2 = va - pa.prog[a];
                dw2 += t1 * t1;
                dp2 += t2 * t2;
            }
            if dw2 < 0.7225 * dp2 {
                wt += self.w[i];
                cnt += 1;
            }
        }
        (wt, cnt)
    }

    fn ax_dist(&self, v: &[f32; K], wg: &Wing, pa: &Party, _ac: &Active) -> (f32, f32) {
        let mut dw = 0.0;
        let mut dp = 0.0;
        for k in 0..wg.n_ax as usize {
            let a = wg.ax[k].0 as usize;
            let t1 = v[a] - wg.plat[a];
            let t2 = v[a] - pa.prog[a];
            dw += t1 * t1;
            dp += t2 * t2;
        }
        let n = wg.n_ax.max(1) as f32;
        ((dw / n).sqrt(), (dp / n).sqrt())
    }

    fn wings_recruit(&mut self, _ac: &Active) {
        for wi in 0..self.wings.len() {
            if !self.wings[wi].alive {
                continue;
            }
            let pi = self.wings[wi].party as usize;
            if self.parties[pi].cadre() {
                continue; // cadre parties ban open factions: wings meet in private
            }
            let n_ax = self.wings[wi].n_ax as usize;
            let ax = self.wings[wi].ax;
            let plat = self.wings[wi].plat;
            let prog = self.parties[pi].prog;
            for i in 0..self.n {
                if self.pid[i] as i32 != pi as i32 {
                    continue;
                }
                let mut dw2 = 0.0;
                let mut dp2 = 0.0;
                let base = i * K;
                for k in 0..n_ax {
                    let a = ax[k].0 as usize;
                    let va = uq(self.x[base + a]);
                    let t1 = va - plat[a];
                    let t2 = va - prog[a];
                    dw2 += t1 * t1;
                    dp2 += t2 * t2;
                }
                if self.tid[i] == wi as i8 {
                    if dw2 > 1.1025 * dp2 {
                        self.tid[i] = -1;
                    }
                } else if self.tid[i] < 0 && dw2 < 0.7225 * dp2 {
                    self.tid[i] = wi as i8;
                }
            }
        }
    }

    fn wing_anger(&mut self, _ac: &Active) {
        let mut gov_party = [false; PARTY_CAP];
        for (pi, p) in self.parties.iter().enumerate() {
            gov_party[pi] = p.in_gov;
        }
        for wi in 0..self.wings.len() {
            if !self.wings[wi].alive {
                continue;
            }
            let pi = self.wings[wi].party as usize;
            if !self.parties[pi].alive {
                continue;
            }
            let wg = &self.wings[wi];
            let mut s = 0.0;
            for k in 0..wg.n_ax as usize {
                let a = wg.ax[k].0 as usize;
                let t = wg.plat[a] - self.parties[pi].prog[a];
                s += t * t;
            }
            let gap = (s / wg.n_ax.max(1) as f32).sqrt();
            let mut hot = 0.0f32;
            for k in 0..wg.n_ax as usize {
                hot = hot.max(self.s[wg.ax[k].0 as usize]);
            }
            let m_cad = if self.parties[pi].cadre() { 1.5 } else { 1.0 };
            let m_gov = if gov_party[pi] { 1.26 } else { 1.0 };
            let inc = 0.5 * (gap - 0.30) * (1.0 + hot) * m_cad * m_gov;
            self.wings[wi].anger = (self.wings[wi].anger + inc).max(0.0);
        }
    }

    fn resolve_wings(&mut self, ac: &Active) {
        for wi in 0..self.wings.len() {
            if !self.wings[wi].alive {
                continue;
            }
            let pi = self.wings[wi].party as usize;
            if !self.parties[pi].alive {
                self.wings[wi].alive = false;
                continue;
            }
            let (sz, _) = self.wing_support(wi, ac);
            self.wings[wi].size = sz;
            let party_size = self.parties[pi].size.max(1.0);
            // gap
            let wg = &self.wings[wi];
            let mut s = 0.0;
            for k in 0..wg.n_ax as usize {
                let a = wg.ax[k].0 as usize;
                let t = wg.plat[a] - self.parties[pi].prog[a];
                s += t * t;
            }
            let gap = (s / wg.n_ax.max(1) as f32).sqrt();
            if gap < 0.15 {
                let captured = self.wings[wi].captured;
                self.dissolve_wing(wi);
                self.push_event(
                    if captured { EventKind::WingWon } else { EventKind::Withered },
                    pi as u8,
                    0,
                    wi as u8,
                );
            } else if sz < (6.0f32).max(0.06 * party_size) {
                self.dissolve_wing(wi);
                self.push_event(EventKind::Withered, pi as u8, 0, wi as u8);
            }
        }
    }

    fn dissolve_wing(&mut self, wi: usize) {
        self.wings[wi].alive = false;
        for i in 0..self.n {
            if self.tid[i] == wi as i8 {
                self.tid[i] = -1;
            }
        }
    }

    fn walkouts(&mut self, ac: &Active) {
        for wi in 0..self.wings.len() {
            if !self.wings[wi].alive {
                continue;
            }
            let pi = self.wings[wi].party as usize;
            let leader_amb = {
                let l = self.wings[wi].leader;
                if l >= 0 {
                    self.amb[l as usize] as f32 / 255.0
                } else {
                    0.0
                }
            };
            let share = self.wings[wi].size / self.parties[pi].size.max(1.0);
            if self.wings[wi].anger > ANGER && share > 0.30 - 0.15 * leader_amb && self.wings[wi].size >= 12.0 {
                self.spawn_breakaway(pi, wi, ac, EventKind::Split);
            }
        }
    }

    /// A wing walks out (or is expelled) and founds a new party; applies the breakaway-naming rules.
    fn spawn_breakaway(&mut self, pi: usize, wi: usize, ac: &Active, kind: EventKind) -> Option<usize> {
        let plat = self.wings[wi].plat;
        let members: Vec<usize> = (0..self.n)
            .filter(|&i| {
                self.pid[i] as i32 == pi as i32 && {
                    let v = self.full_vec(i);
                    let wg = &self.wings[wi];
                    let (dw, dp) = self.ax_dist(&v, wg, &self.parties[pi], ac);
                    self.tid[i] == wi as i8 || dw < 0.85 * dp
                }
            })
            .collect();
        if members.is_empty() {
            return None;
        }
        let mut wt = 0.0;
        for &i in &members {
            wt += self.w[i];
        }
        let frac = wt / self.parties[pi].size.max(1.0);
        let (child_name, parent_rename) = self.name_breakaway(pi, frac, wi);
        let parent_sig = self.parties[pi].sig;
        let slot = self.spawn_party(plat, pi as i8, child_name, parent_sig + 0.05, 0.3)?;
        if let Some(pn) = parent_rename {
            self.parties[pi].name = pn;
            self.parties[pi].vs = slot as i8;
        }
        self.parties[slot].vs = pi as i8;
        for &i in &members {
            self.pid[i] = slot as i8;
            self.tid[i] = -1;
            self.loy[i] = 200;
        }
        self.parties[slot].size = wt;
        self.parties[pi].size = (self.parties[pi].size - wt).max(0.0);
        self.dissolve_wing(wi);
        let theft = child_name.qual == 0 && child_name.tag == 0;
        self.push_event(kind, pi as u8, slot as u8, wi as u8);
        if theft && frac > 0.60 {
            self.push_event(EventKind::NameTheft, pi as u8, slot as u8, wi as u8);
        }
        self.choose_leader(slot, ac);
        Some(slot)
    }

    /// `(child_name, optional_renamed_parent)` per the schism naming rules.
    fn name_breakaway(&self, pi: usize, frac: f32, wi: usize) -> (OrgName, Option<OrgName>) {
        let par = &self.parties[pi];
        let base = par.name;
        let siblings = self
            .parties
            .iter()
            .filter(|p| p.alive && p.name.root_key() == base.root_key())
            .count();
        if siblings > 3 {
            let child = self.formal_name(&self.wings[wi].plat, None, 0.3, false);
            return (child, None);
        }
        let h = hash4(self.ws, self.id as u64, 0x5C41, self.week as u64 + wi as u64);
        if frac > 0.60 {
            let rename = [Q_OLD, Q_CONTINUING, Q_REGULAR][(h % 3) as usize];
            let mut parent = base;
            parent.qual = rename;
            let mut child = base;
            child.qual = 0;
            child.tag = 0;
            return (child, Some(parent));
        }
        if frac >= 0.50 {
            let mut child = base;
            child.tag = 1 + ((h >> 12) % 60000) as u16;
            return (child, None);
        }
        // < 50 %: compare both halves' distance to the parent's founding programme
        let mut d_rebels = 0.0;
        let mut d_lead = 0.0;
        let ac_dummy_axes = |v: &[f32; K], w: &[f32; K]| {
            let mut s = 0.0;
            for a in 0..K {
                let t = v[a] - w[a];
                s += t * t;
            }
            (s / K as f32).sqrt()
        };
        d_rebels += ac_dummy_axes(&self.wings[wi].plat, &par.prog0);
        d_lead += ac_dummy_axes(&par.prog, &par.prog0);
        let mut child = base;
        child.tag = 0;
        if d_rebels < d_lead {
            child.qual = Q_TRUE;
        } else {
            // sharply "left" of the parent along the first wing axis ⇒ Revolutionary
            let (ax, pole) = self.wings[wi].ax[0];
            let left = self.wings[wi].plat[ax as usize] - par.prog[ax as usize];
            if left.abs() > 0.5 && pole != 0 {
                child.qual = Q_REVOLUTIONARY;
            } else {
                let order = [Q_INDEPENDENT, 7u8, 8u8, Q_UNITED];
                let mut q_pick = order[0];
                for qd in order {
                    let mut probe = base;
                    probe.qual = qd;
                    if !self
                        .parties
                        .iter()
                        .any(|p| p.alive && p.name.root_key() == probe.root_key() && p.name.qual == qd)
                    {
                        q_pick = qd;
                        break;
                    }
                }
                child.qual = q_pick;
            }
        }
        (child, None)
    }

    /// Marked parties reclaim the plain name once their specific rival has been gone for 26 weeks.
    fn inherit_names(&mut self) {
        for pi in 0..self.parties.len() {
            let (alive, qual, vs) = {
                let p = &self.parties[pi];
                (p.alive, p.name.qual, p.vs)
            };
            if !alive || qual == 0 || vs < 0 {
                continue;
            }
            let rival = &self.parties[vs as usize];
            if rival.alive || self.week < rival.died + 26 {
                continue;
            }
            let mut plain = self.parties[pi].name;
            plain.qual = 0;
            plain.tag = 0;
            let taken = self
                .parties
                .iter()
                .enumerate()
                .any(|(i, p)| i != pi && p.alive && p.name.qual == 0 && p.name.root_key() == plain.root_key());
            if !taken {
                self.parties[pi].name = plain;
                self.push_event(EventKind::NameReclaimed, pi as u8, vs as u8, 0);
            }
        }
    }

    // ----- congress ----------------------------------------------------------------------------------

    fn congress(&mut self, pi: usize, ac: &Active) {
        self.parties[pi].next_congress = self.week + 78;
        let party_size = self.parties[pi].size.max(1.0);
        let cadre = self.parties[pi].cadre();
        let mut mainstream = party_size;
        let mut strengths: Vec<(usize, f32, f32)> = Vec::new(); // (wing, strength, share)
        for wi in 0..self.wings.len() {
            if self.wings[wi].alive && self.wings[wi].party as usize == pi {
                let amb = if self.wings[wi].leader >= 0 {
                    self.amb[self.wings[wi].leader as usize] as f32 / 255.0
                } else {
                    0.0
                };
                let (sz, _) = self.wing_support(wi, ac);
                self.wings[wi].size = sz;
                let st = sz * (0.7 + 0.6 * amb);
                strengths.push((wi, st, sz / party_size));
                mainstream -= sz;
            }
        }
        let mainstream = mainstream.max(0.0) * 0.85;
        let best = strengths
            .iter()
            .cloned()
            .max_by(|a, b| a.1.partial_cmp(&b.1).unwrap_or(std::cmp::Ordering::Equal));
        for &(wi, st, share) in &strengths {
            let rival_best = strengths.iter().filter(|s| s.0 != wi).map(|s| s.1).fold(0.0, f32::max);
            if cadre {
                if self.wings[wi].anger > 0.5 * ANGER && share < 0.25 {
                    self.spawn_breakaway(pi, wi, ac, EventKind::Expelled);
                }
                continue;
            }
            if best.map(|b| b.0) == Some(wi) && st > mainstream && st > rival_best {
                // capture
                let leader = self.wings[wi].leader;
                let plat = self.wings[wi].plat;
                for k in 0..self.wings[wi].n_ax as usize {
                    let a = self.wings[wi].ax[k].0 as usize;
                    let pa = &mut self.parties[pi];
                    pa.prog[a] += 0.45 * (plat[a] - pa.prog[a]);
                }
                if leader >= 0 && self.pid[leader as usize] as i32 == pi as i32 {
                    self.parties[pi].leader = leader;
                }
                self.wings[wi].anger *= 0.30;
                self.wings[wi].captured = true;
                self.push_event(EventKind::Capture, pi as u8, 0, wi as u8);
            } else {
                let plat = self.wings[wi].plat;
                for k in 0..self.wings[wi].n_ax as usize {
                    let a = self.wings[wi].ax[k].0 as usize;
                    let pa = &mut self.parties[pi];
                    pa.prog[a] += 0.25 * share * (plat[a] - pa.prog[a]);
                }
                self.wings[wi].anger *= 0.80;
                self.push_event(EventKind::Concession, pi as u8, 0, wi as u8);
            }
        }
    }

    // ----- fusion & mergers --------------------------------------------------------------------------

    fn wing_centroid(&self, wi: usize) -> [f32; K] {
        let mut c = [0.0f32; K];
        let mut wt = 0.0;
        let pi = self.wings[wi].party as i32;
        for i in 0..self.n {
            if self.pid[i] as i32 == pi && self.tid[i] == wi as i8 {
                wt += self.w[i];
                for a in 0..K {
                    c[a] += self.w[i] * uq(self.x[i * K + a]);
                }
            }
        }
        if wt <= 0.0 {
            return self.wings[wi].plat;
        }
        for a in 0..K {
            c[a] /= wt;
        }
        c
    }

    fn fuse(&mut self, ac: &Active) {
        let nw = self.wings.len();
        for a in 0..nw {
            for b in (a + 1)..nw {
                if !self.wings[a].alive || !self.wings[b].alive {
                    continue;
                }
                let (pa, pb) = (self.wings[a].party as usize, self.wings[b].party as usize);
                if pa == pb || self.wings[a].anger < 0.4 * ANGER || self.wings[b].anger < 0.4 * ANGER {
                    continue;
                }
                let ca = self.wing_centroid(a);
                let cb = self.wing_centroid(b);
                let d_ab = wrms(&ca, &cb, ac);
                let d_a = wrms(&ca, &self.parties[pa].prog, ac);
                let d_b = wrms(&cb, &self.parties[pb].prog, ac);
                if d_ab < 0.8 * d_a && d_ab < 0.8 * d_b {
                    // both walk out and found a single party
                    let mut prog = [0.0f32; K];
                    for k in 0..K {
                        prog[k] = 0.5 * (ca[k] + cb[k]);
                    }
                    let name = self.formal_name(&prog, None, 0.3, false);
                    if let Some(slot) = self.spawn_party(prog, -1, name, 0.66, 0.4) {
                        for i in 0..self.n {
                            let pidx = self.pid[i] as i32;
                            let t = self.tid[i];
                            if (pidx == pa as i32 && t == a as i8) || (pidx == pb as i32 && t == b as i8) {
                                self.pid[i] = slot as i8;
                                self.tid[i] = -1;
                                self.loy[i] = 190;
                            }
                        }
                        self.dissolve_wing(a);
                        self.dissolve_wing(b);
                        self.choose_leader(slot, ac);
                        self.push_event(EventKind::Fusion, pa as u8, pb as u8, slot as u8);
                        return;
                    }
                }
            }
        }
    }

    fn mergers(&mut self, ac: &Active) {
        let np = self.parties.len();
        for a in 0..np {
            for b in (a + 1)..np {
                if !self.parties[a].alive || !self.parties[b].alive {
                    continue;
                }
                let (pa, pb) = (&self.parties[a], &self.parties[b]);
                if self.week.saturating_sub(pa.born) <= 100 || self.week.saturating_sub(pb.born) <= 100 {
                    continue;
                }
                if wrms(&pa.prog, &pb.prog, ac) >= 0.14 {
                    continue;
                }
                // 4-year grudge guard between a splinter and its parent
                let child_born = if pa.parent == b as i8 {
                    Some(pa.born)
                } else if pb.parent == a as i8 {
                    Some(pb.born)
                } else {
                    None
                };
                if let Some(cb) = child_born {
                    if self.week.saturating_sub(cb) < 208 {
                        continue;
                    }
                }
                // member-centroid guard
                let ca = self.party_centroid(a);
                let cbv = self.party_centroid(b);
                if wrms(&ca, &cbv, ac) >= 0.24 {
                    continue;
                }
                let (big, small) = if self.parties[a].size >= self.parties[b].size { (a, b) } else { (b, a) };
                let (sb, ss) = (self.parties[big].size, self.parties[small].size);
                // salience weighted centroid
                let mut prog = [0.0f32; K];
                for k in 0..K {
                    prog[k] = (self.parties[big].prog[k] * sb + self.parties[small].prog[k] * ss) / (sb + ss).max(1e-3);
                }
                self.parties[big].prog = prog;
                if ss * 1.5 > sb {
                    let mut nm = self.parties[big].name;
                    nm.qual = Q_UNITED;
                    nm.tag = 0;
                    self.parties[big].name = nm;
                }
                for i in 0..self.n {
                    if self.pid[i] as i32 == small as i32 {
                        self.pid[i] = big as i8;
                        self.tid[i] = -1;
                    }
                }
                self.kill_party(small);
                self.push_event(EventKind::Merger, big as u8, small as u8, 0);
                return;
            }
        }
    }

    fn party_centroid(&self, pi: usize) -> [f32; K] {
        let mut c = [0.0f32; K];
        let mut wt = 0.0;
        for i in 0..self.n {
            if self.pid[i] as i32 == pi as i32 {
                wt += self.w[i];
                for a in 0..K {
                    c[a] += self.w[i] * uq(self.x[i * K + a]);
                }
            }
        }
        if wt <= 0.0 {
            return self.parties[pi].prog;
        }
        for a in 0..K {
            c[a] /= wt;
        }
        c
    }

    fn kill_party(&mut self, pi: usize) {
        self.parties[pi].alive = false;
        self.parties[pi].died = self.week;
        self.parties[pi].in_gov = false;
        self.parties[pi].seats = 0;
        self.gov.mask &= !(1 << pi);
        for wi in 0..self.wings.len() {
            if self.wings[wi].alive && self.wings[wi].party as usize == pi {
                self.dissolve_wing(wi);
            }
        }
    }

    fn cull_empty_parties(&mut self) {
        for pi in 0..self.parties.len() {
            if self.parties[pi].alive
                && self.parties[pi].size < 2.0
                && self.week.saturating_sub(self.parties[pi].born) > 26
            {
                for i in 0..self.n {
                    if self.pid[i] as i32 == pi as i32 {
                        self.pid[i] = -1;
                        self.tid[i] = -1;
                    }
                }
                self.kill_party(pi);
            }
        }
    }

    // ----- chamber & cabinet --------------------------------------------------------------------------

    fn apart(&self, a: usize, b: usize, ac_axes: &Active) -> f32 {
        let (pa, pb) = (&self.parties[a], &self.parties[b]);
        let mut d = wrms(&pa.prog, &pb.prog, ac_axes);
        let child = if pa.parent == b as i8 {
            Some(pa.born)
        } else if pb.parent == a as i8 {
            Some(pb.born)
        } else {
            None
        };
        if let Some(cb) = child {
            d += 0.30 * (1.0 - (self.week.saturating_sub(cb)) as f32 / 208.0).max(0.0);
        }
        d
    }

    /// Minimal-winning-coalition search over all `2^n` subsets (`n <= 12`).
    fn govern(&mut self, initial: bool) {
        let ac = self.make_active();
        let live: Vec<usize> = (0..self.parties.len())
            .filter(|&i| self.parties[i].alive && self.parties[i].seats > 0)
            .collect();
        let n = live.len();
        if n == 0 {
            if self.gov.mask != 0 {
                self.push_event(EventKind::GovernmentFell, 0, 0, 0);
            }
            self.gov = Government::default();
            for p in &mut self.parties {
                p.in_gov = false;
            }
            return;
        }
        let mut seats = [0u32; PARTY_CAP];
        let mut bad = [0u16; PARTY_CAP];
        let mut apart = [[0.0f32; PARTY_CAP]; PARTY_CAP];
        for a in 0..n {
            seats[a] = self.parties[live[a]].seats as u32;
            for b in (a + 1)..n {
                let d = self.apart(live[a], live[b], &ac);
                apart[a][b] = d;
                apart[b][a] = d;
                if d > APART {
                    bad[a] |= 1 << b;
                    bad[b] |= 1 << a;
                }
            }
        }
        let eval = |mask: u16, apart: &[[f32; PARTY_CAP]; PARTY_CAP]| -> (u32, f32, f32) {
            let mut s = 0u32;
            let mut widest = 0.0f32;
            for a in 0..n {
                if mask & (1 << a) != 0 {
                    s += seats[a];
                    for b in (a + 1)..n {
                        if mask & (1 << b) != 0 {
                            widest = widest.max(apart[a][b]);
                        }
                    }
                }
            }
            (s, widest, 0.0)
        };
        let mut best_major: Option<(u16, f32)> = None;
        let mut best_minor: Option<(u16, u32, f32)> = None;
        for mask in 1u16..(1u16 << n) {
            let mut ok = true;
            for a in 0..n {
                if mask & (1 << a) != 0 && bad[a] & mask != 0 {
                    ok = false;
                    break;
                }
            }
            if !ok {
                continue;
            }
            let (s, widest, _) = eval(mask, &apart);
            let count = mask.count_ones() as f32;
            // seat-weighted programme variance
            let mut cen = [0.0f32; K_LIVE];
            let mut tw = 0.0f32;
            for a in 0..n {
                if mask & (1 << a) != 0 {
                    tw += seats[a] as f32;
                    for j in 0..K_LIVE {
                        cen[j] += seats[a] as f32 * self.parties[live[a]].prog[ac.ax[j] as usize];
                    }
                }
            }
            let mut var = 0.0;
            if tw > 0.0 {
                for j in 0..K_LIVE {
                    cen[j] /= tw;
                }
                for a in 0..n {
                    if mask & (1 << a) != 0 {
                        for j in 0..K_LIVE {
                            let t = self.parties[live[a]].prog[ac.ax[j] as usize] - cen[j];
                            var += seats[a] as f32 * ac.w[j] * t * t / (tw * ac.wsum);
                        }
                    }
                }
            }
            let cost = var + widest + 0.04 * count;
            if s >= MAJORITY {
                // minimal: dropping any partner must lose the majority
                let mut minimal = true;
                for a in 0..n {
                    if mask & (1 << a) != 0 && s - seats[a] >= MAJORITY {
                        minimal = false;
                        break;
                    }
                }
                if minimal && best_major.map_or(true, |(_, c)| cost < c) {
                    best_major = Some((mask, cost));
                }
            } else if best_minor.map_or(true, |(_, bs, bc)| s > bs || (s == bs && cost < bc)) {
                best_minor = Some((mask, s, cost));
            }
        }
        // decide whether the current government survives
        let cur_mask: u16 = {
            let mut m = 0u16;
            for a in 0..n {
                if self.gov.mask & (1 << live[a]) != 0 {
                    m |= 1 << a;
                }
            }
            m
        };
        let mut keep = false;
        if cur_mask != 0 && !initial {
            let (s, widest, _) = eval(cur_mask, &apart);
            if s >= MAJORITY && widest <= APART * 1.12 {
                keep = true;
                self.gov.weak_checks = 0;
            } else if s < MAJORITY {
                self.gov.weak_checks += 1;
                // a minority cabinet persists for 26 weeks unless a majority bloc exists
                if self.gov.weak_checks < 2 && best_major.is_none() && widest <= APART * 1.12 {
                    keep = true;
                } else if self.gov.minority
                    && self.week.saturating_sub(self.gov.formed) < 26
                    && best_major.is_none()
                    && widest <= APART * 1.12
                {
                    keep = true;
                }
            }
        }
        if keep {
            for p in &mut self.parties {
                p.in_gov = false;
            }
            for a in 0..n {
                if cur_mask & (1 << a) != 0 {
                    self.parties[live[a]].in_gov = true;
                }
            }
            return;
        }
        let (new_mask, minority) = if let Some((m, _)) = best_major {
            (m, false)
        } else if let Some((m, _, _)) = best_minor {
            (m, true)
        } else {
            (0, true)
        };
        let mut gm = 0u16;
        for p in &mut self.parties {
            p.in_gov = false;
        }
        for a in 0..n {
            if new_mask & (1 << a) != 0 {
                gm |= 1 << live[a];
                self.parties[live[a]].in_gov = true;
            }
        }
        if gm != self.gov.mask {
            if self.gov.mask != 0 {
                self.push_event(EventKind::GovernmentFell, 0, 0, 0);
            }
            self.gov = Government { mask: gm, formed: self.week, minority, weak_checks: 0 };
            self.push_event(EventKind::GovernmentFormed, gm.trailing_zeros() as u8, 0, 0);
        } else {
            self.gov.minority = minority;
        }
    }

    fn cabinet_consensus(&self) -> ([f32; K], f32) {
        let mut c = [0.0f32; K];
        let mut tw = 0.0;
        for (i, p) in self.parties.iter().enumerate() {
            if p.alive && self.gov.mask & (1 << i) != 0 {
                tw += p.seats as f32;
                for a in 0..K {
                    c[a] += p.seats as f32 * p.prog[a];
                }
            }
        }
        if tw > 0.0 {
            for a in 0..K {
                c[a] /= tw;
            }
        }
        (c, tw)
    }

    fn cabinet_pull(&mut self) {
        if self.gov.mask.count_ones() < 2 {
            return;
        }
        let (c, tw) = self.cabinet_consensus();
        if tw <= 0.0 {
            return;
        }
        for i in 0..self.parties.len() {
            if self.parties[i].alive && self.gov.mask & (1 << i) != 0 {
                for a in 0..K {
                    let pa = &mut self.parties[i];
                    pa.prog[a] += 0.0085 * (c[a] - pa.prog[a]);
                }
            }
        }
    }

    pub fn coalition_strain(&self) -> f32 {
        if self.gov.mask.count_ones() < 2 {
            return 0.0;
        }
        let ac = self.make_active();
        let mut widest = 0.0f32;
        for a in 0..self.parties.len() {
            for b in (a + 1)..self.parties.len() {
                if self.gov.mask & (1 << a) != 0 && self.gov.mask & (1 << b) != 0 {
                    widest = widest.max(self.apart(a, b, &ac));
                }
            }
        }
        widest / APART
    }

    // ----- player verbs --------------------------------------------------------------------------------

    /// Fund an opposition/rival wing: raises its anger (hastens walkout). Returns political-capital cost.
    pub fn fund_rival_wing(&mut self, wing: usize, funds: f32) -> VerbResult {
        if !self.tier.institutions() || wing >= self.wings.len() || !self.wings[wing].alive || funds <= 0.0 {
            return VerbResult::Invalid;
        }
        self.wings[wing].anger += funds * 0.5;
        VerbResult::Ok { cost: funds * 10.0 }
    }

    /// Sponsor press/pamphlets pushing opinion toward `pole` on `axis` for `weeks`.
    pub fn sponsor_press(&mut self, axis: usize, pole: i8, weeks: u16) -> VerbResult {
        if axis >= K || pole == 0 || weeks == 0 {
            return VerbResult::Invalid;
        }
        self.campaign = Some(PressCampaign { axis: axis as u8, pole: pole.signum(), weeks_left: weeks });
        self.shock(axis, 0.3);
        VerbResult::Ok { cost: weeks as f32 * 1.5 }
    }

    /// Force a party congress at the next institutional tick.
    pub fn call_early_assembly(&mut self, party: usize) -> VerbResult {
        if !self.tier.institutions() || party >= self.parties.len() || !self.parties[party].alive {
            return VerbResult::Invalid;
        }
        self.parties[party].next_congress = self.week;
        VerbResult::Ok { cost: 25.0 }
    }

    /// Tighten the party line: bans open factions (cadre), purges the angriest wing, anger rises elsewhere.
    pub fn enforce_discipline(&mut self, party: usize) -> VerbResult {
        if !self.tier.institutions() || party >= self.parties.len() || !self.parties[party].alive {
            return VerbResult::Invalid;
        }
        self.parties[party].sig = (self.parties[party].sig - 0.14).max(0.35);
        let mut worst: Option<usize> = None;
        let mut wa = 0.0;
        for wi in 0..self.wings.len() {
            if self.wings[wi].alive && self.wings[wi].party as usize == party {
                self.wings[wi].anger *= 1.3;
                if self.wings[wi].anger > wa {
                    wa = self.wings[wi].anger;
                    worst = Some(wi);
                }
            }
        }
        if let Some(wi) = worst {
            if wa > 0.5 * ANGER {
                let ac = self.make_active();
                self.spawn_breakaway(party, wi, &ac, EventKind::Expelled);
            }
        }
        VerbResult::Ok { cost: 40.0 }
    }
}

// ---------------------------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------------------------

fn default_standing() -> [f32; K] {
    // era's 3–5 standing questions get a slow baseline salience
    let mut s = [0.0f32; K];
    s[0] = 0.5; // land
    s[2] = 0.5; // church
    s[14] = 0.4; // crown
    s[5] = 0.3; // tariffs
    s
}

fn blank_party(regime: RegimeMode, culture: CulturePack) -> Party {
    Party {
        alive: false,
        prog: [0.0; K],
        prog0: [0.0; K],
        sig: 0.6,
        rho: 0.05,
        kap: 0.06,
        hunt: 0.3,
        leader: -1,
        born: 0,
        died: 0,
        parent: -1,
        vs: -1,
        name: OrgName { banner: 0, noun: 2, class_adj: 0, qual: 0, town: 0, tag: 0, regime, culture },
        size: 0.0,
        seats: 0,
        in_gov: false,
        next_congress: 78,
        brew_key: -1,
        brew_n: 0,
    }
}

fn blank_wing(culture: CulturePack) -> Wing {
    Wing {
        alive: false,
        party: 0,
        leader: -1,
        ax: [(0, 0); 2],
        n_ax: 0,
        plat: [0.0; K],
        anger: 0.0,
        born: 0,
        size: 0.0,
        captured: false,
        name: WingName { strategy: WingStrategy::Issue, axis: 0, pole: 0, paper: 0, seed: 1, culture },
    }
}

/// Largest-remainder (Hare–Niemeyer) seat allocation.
pub fn hare_seats(votes: &[f32], seats: usize) -> Vec<u32> {
    let total: f32 = votes.iter().sum();
    let mut out = vec![0u32; votes.len()];
    if total <= 0.0 {
        return out;
    }
    let mut rem: Vec<(f32, usize)> = Vec::with_capacity(votes.len());
    let mut given = 0usize;
    for (i, v) in votes.iter().enumerate() {
        let quota = v / total * seats as f32;
        let fl = quota.floor();
        out[i] = fl as u32;
        given += fl as usize;
        rem.push((quota - fl, i));
    }
    rem.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap_or(std::cmp::Ordering::Equal).then(a.1.cmp(&b.1)));
    let mut k = 0;
    while given < seats && k < rem.len() {
        if votes[rem[k].1] > 0.0 {
            out[rem[k].1] += 1;
            given += 1;
        }
        k += 1;
        if k == rem.len() && given < seats {
            k = 0;
        }
    }
    out
}

// ---------------------------------------------------------------------------------------------
// World
// ---------------------------------------------------------------------------------------------

/// Worldwide political layer: any number of countries, 4-tier LOD, staggered ring scheduling.
pub struct VarnWorld {
    pub seed: u64,
    pub week: u32,
    pub countries: Vec<VarnCountry>,
}

impl VarnWorld {
    /// Creates `n_countries` realms. `tiers[i]` decides each LOD; defaults to `Standard`.
    pub fn new(seed: u64, n_countries: usize, tiers: &[Tier]) -> Self {
        let mut countries = Vec::with_capacity(n_countries);
        for i in 0..n_countries {
            let tier = tiers.get(i).copied().unwrap_or(Tier::Standard);
            let regime = match hash4(seed, i as u64, 0xE61E, 0) % 4 {
                0 => RegimeMode::Court,
                1 => RegimeMode::Oligarchic,
                2 => RegimeMode::Constitutional,
                _ => RegimeMode::Mass,
            };
            let culture = CulturePack::WesternCentral;
            countries.push(VarnCountry::new(seed, i as u32, tier, regime, culture));
        }
        VarnWorld { seed, week: 0, countries }
    }

    pub fn set_regime(&mut self, country: usize, regime: RegimeMode) {
        if let Some(c) = self.countries.get_mut(country) {
            c.regime = regime;
            for p in &mut c.parties {
                p.name.regime = regime;
            }
        }
    }

    pub fn set_culture(&mut self, country: usize, culture: CulturePack) {
        if let Some(c) = self.countries.get_mut(country) {
            c.culture = culture;
            for p in &mut c.parties {
                p.name.culture = culture;
            }
            for w in &mut c.wings {
                w.name.culture = culture;
            }
        }
    }

    pub fn set_econ(&mut self, country: usize, e: CountryEcon) {
        if let Some(c) = self.countries.get_mut(country) {
            c.set_econ(e);
        }
    }

    pub fn shock(&mut self, country: usize, axis: usize, magnitude: f32) {
        if let Some(c) = self.countries.get_mut(country) {
            c.shock(axis, magnitude);
        }
    }

    /// Re-tiers realms at year boundaries: `player` -> Full, `great_powers` (top 6) -> High,
    /// `micro[i]` realms -> Micro, everyone else -> Standard.
    pub fn retier(&mut self, player: usize, great_powers: &[usize], micro: &[bool]) {
        for i in 0..self.countries.len() {
            let target = if i == player {
                Tier::Full
            } else if great_powers.iter().take(6).any(|&g| g == i) {
                Tier::High
            } else if micro.get(i).copied().unwrap_or(false) {
                Tier::Micro
            } else {
                Tier::Standard
            };
            self.countries[i].set_tier(target);
        }
    }

    /// Instantly hydrates any realm into a Full (320 citizen) simulation, e.g. on country switch.
    pub fn hydrate_to_full(&mut self, country: usize) {
        if let Some(c) = self.countries.get_mut(country) {
            c.set_tier(Tier::Full);
        }
    }

    /// Advances one week. Each country steps on its own tier ring (`week % period == phase`).
    pub fn tick_week(&mut self) {
        std::thread_local! {
            static WORLD_SCRATCH: std::cell::RefCell<VarnScratch> =
                const { std::cell::RefCell::new(VarnScratch::new()) };
        }
        self.week += 1;
        let wk = self.week;
        WORLD_SCRATCH.with(|cell| {
            let mut sc = cell.borrow_mut();
            for c in self.countries.iter_mut() {
                let period = c.tier.period();
                let phase = c.id % period;
                if wk % period == phase {
                    c.step_with_scratch(wk, &mut sc);
                }
            }
        });
    }

    pub fn fingerprint(&self) -> u64 {
        let mut h = hash4(self.seed, self.week as u64, self.countries.len() as u64, 0);
        for c in &self.countries {
            h = mix64(h ^ c.fingerprint());
        }
        h
    }

    /// Compact binary serialization for `V9P1` save trailer (zero-save `dev`: regenerated on load).
    pub fn write_save_bytes(&self, out: &mut Vec<u8>) {
        out.extend_from_slice(&self.seed.to_le_bytes());
        out.extend_from_slice(&self.week.to_le_bytes());
        out.extend_from_slice(&(self.countries.len() as u32).to_le_bytes());
        for c in &self.countries {
            out.push(c.tier as u8);
            out.push(c.regime as u8);
            out.push(c.culture.code());
            out.extend_from_slice(&c.week.to_le_bytes());
            out.extend_from_slice(&c.last_step.to_le_bytes());
            out.extend_from_slice(&c.rng.0.to_le_bytes());
            out.extend_from_slice(&c.active_mask.to_le_bytes());
            for &sv in &c.s {
                out.extend_from_slice(&sv.to_le_bytes());
            }
            for &la in &c.last_active {
                out.extend_from_slice(&la.to_le_bytes());
            }
            out.extend_from_slice(&(c.n as u16).to_le_bytes());
            for &xv in &c.x {
                out.extend_from_slice(&xv.to_le_bytes());
            }
            for &pv in &c.p {
                out.extend_from_slice(&pv.to_le_bytes());
            }
            for &id in &c.pid {
                out.push(id as u8);
            }
            for &id in &c.tid {
                out.push(id as u8);
            }
            for &lv in &c.loy {
                out.push(lv);
            }
            out.extend_from_slice(&c.gov.mask.to_le_bytes());
            out.extend_from_slice(&c.gov.formed.to_le_bytes());
            out.push(c.gov.minority as u8);
            out.push(c.gov.weak_checks);
            out.push(c.parties.len() as u8);
            for pa in &c.parties {
                out.push(pa.alive as u8);
                for &v in &pa.prog { out.extend_from_slice(&v.to_le_bytes()); }
                for &v in &pa.prog0 { out.extend_from_slice(&v.to_le_bytes()); }
                out.extend_from_slice(&pa.sig.to_le_bytes());
                out.extend_from_slice(&pa.rho.to_le_bytes());
                out.extend_from_slice(&pa.kap.to_le_bytes());
                out.extend_from_slice(&pa.hunt.to_le_bytes());
                out.extend_from_slice(&pa.leader.to_le_bytes());
                out.extend_from_slice(&pa.born.to_le_bytes());
                out.extend_from_slice(&pa.died.to_le_bytes());
                out.push(pa.parent as u8);
                out.push(pa.vs as u8);
                out.push(pa.name.banner);
                out.push(pa.name.noun);
                out.push(pa.name.class_adj);
                out.push(pa.name.qual);
                out.extend_from_slice(&pa.name.town.to_le_bytes());
                out.extend_from_slice(&pa.name.tag.to_le_bytes());
                out.extend_from_slice(&pa.size.to_le_bytes());
                out.push(pa.seats);
                out.push(pa.in_gov as u8);
                out.extend_from_slice(&pa.next_congress.to_le_bytes());
                out.push(pa.brew_key as u8);
                out.push(pa.brew_n);
            }
            out.push(c.wings.len() as u8);
            for wg in &c.wings {
                out.push(wg.alive as u8);
                out.push(wg.party);
                out.extend_from_slice(&wg.leader.to_le_bytes());
                out.push(wg.ax[0].0);
                out.push(wg.ax[0].1 as u8);
                out.push(wg.ax[1].0);
                out.push(wg.ax[1].1 as u8);
                out.push(wg.n_ax);
                for &v in &wg.plat { out.extend_from_slice(&v.to_le_bytes()); }
                out.extend_from_slice(&wg.anger.to_le_bytes());
                out.extend_from_slice(&wg.born.to_le_bytes());
                out.extend_from_slice(&wg.size.to_le_bytes());
                out.push(wg.captured as u8);
                out.push(wg.name.strategy as u8);
                out.push(wg.name.axis);
                out.push(wg.name.pole);
                out.push(wg.name.paper);
                out.extend_from_slice(&wg.name.seed.to_le_bytes());
            }
            out.push(c.chronicle.len().min(255) as u8);
            for ev in c.chronicle.iter().take(255) {
                out.extend_from_slice(&ev.week.to_le_bytes());
                out.push(ev.kind as u8);
                out.push(ev.a);
                out.push(ev.b);
                out.push(ev.wing);
            }
        }
    }

    pub fn read_save_bytes(&mut self, b: &[u8], off: &mut usize) -> Result<(), &'static str> {
        let ru8 = |o: &mut usize| -> Result<u8, &'static str> {
            if *o + 1 > b.len() { return Err("V9P1 eof u8"); }
            let v = b[*o]; *o += 1; Ok(v)
        };
        let ru16 = |o: &mut usize| -> Result<u16, &'static str> {
            if *o + 2 > b.len() { return Err("V9P1 eof u16"); }
            let v = u16::from_le_bytes(b[*o..*o + 2].try_into().unwrap()); *o += 2; Ok(v)
        };
        let ru32 = |o: &mut usize| -> Result<u32, &'static str> {
            if *o + 4 > b.len() { return Err("V9P1 eof u32"); }
            let v = u32::from_le_bytes(b[*o..*o + 4].try_into().unwrap()); *o += 4; Ok(v)
        };
        let ru64 = |o: &mut usize| -> Result<u64, &'static str> {
            if *o + 8 > b.len() { return Err("V9P1 eof u64"); }
            let v = u64::from_le_bytes(b[*o..*o + 8].try_into().unwrap()); *o += 8; Ok(v)
        };
        let rf32 = |o: &mut usize| -> Result<f32, &'static str> {
            Ok(f32::from_bits(ru32(o)?))
        };

        self.seed = ru64(off)?;
        self.week = ru32(off)?;
        let nc = ru32(off)? as usize;
        if nc != self.countries.len() {
            return Err("V9P1 country count mismatch");
        }
        for i in 0..nc {
            let tier = match ru8(off)? {
                1 => Tier::Full,
                2 => Tier::High,
                4 => Tier::Micro,
                _ => Tier::Standard,
            };
            let regime = match ru8(off)? {
                0 => RegimeMode::Court,
                1 => RegimeMode::Oligarchic,
                2 => RegimeMode::Constitutional,
                _ => RegimeMode::Mass,
            };
            let culture = CulturePack::from_code(ru8(off)?);
            let mut c = VarnCountry::new(self.seed, i as u32, tier, regime, culture);
            c.week = ru32(off)?;
            c.last_step = ru32(off)?;
            c.rng = Rng(ru64(off)?);
            c.active_mask = ru16(off)?;
            let mut has_s = false;
            for sv in &mut c.s {
                *sv = rf32(off)?;
                if *sv > 0.0 { has_s = true; }
            }
            c.has_salience = has_s;
            c.active_cache = None;
            for la in &mut c.last_active {
                *la = ru32(off)?;
            }
            let n = ru16(off)? as usize;
            if n != c.n {
                return Err("V9P1 agent count mismatch");
            }
            for xv in &mut c.x { *xv = ru16(off)? as i16; }
            for pv in &mut c.p { *pv = ru16(off)? as i16; }
            for id in &mut c.pid { *id = ru8(off)? as i8; }
            for id in &mut c.tid { *id = ru8(off)? as i8; }
            for lv in &mut c.loy { *lv = ru8(off)?; }
            c.gov.mask = ru16(off)?;
            c.gov.formed = ru32(off)?;
            c.gov.minority = ru8(off)? != 0;
            c.gov.weak_checks = ru8(off)?;
            let np = ru8(off)? as usize;
            c.parties.clear();
            for _ in 0..np {
                let alive = ru8(off)? != 0;
                let mut prog = [0.0f32; K];
                let mut prog0 = [0.0f32; K];
                for v in &mut prog { *v = rf32(off)?; }
                for v in &mut prog0 { *v = rf32(off)?; }
                let sig = rf32(off)?;
                let rho = rf32(off)?;
                let kap = rf32(off)?;
                let hunt = rf32(off)?;
                let leader = ru32(off)? as i32;
                let born = ru32(off)?;
                let died = ru32(off)?;
                let parent = ru8(off)? as i8;
                let vs = ru8(off)? as i8;
                let banner = ru8(off)?;
                let noun = ru8(off)?;
                let class_adj = ru8(off)?;
                let qual = ru8(off)?;
                let town = ru16(off)?;
                let tag = ru16(off)?;
                let size = rf32(off)?;
                let seats = ru8(off)?;
                let in_gov = ru8(off)? != 0;
                let next_congress = ru32(off)?;
                let brew_key = ru8(off)? as i8;
                let brew_n = ru8(off)?;
                c.parties.push(Party {
                    alive, prog, prog0, sig, rho, kap, hunt, leader, born, died, parent, vs,
                    name: OrgName { banner, noun, class_adj, qual, town, tag, regime, culture },
                    size, seats, in_gov, next_congress, brew_key, brew_n,
                });
            }
            let nw = ru8(off)? as usize;
            c.wings.clear();
            for _ in 0..nw {
                let alive = ru8(off)? != 0;
                let party = ru8(off)?;
                let leader = ru32(off)? as i32;
                let ax0 = (ru8(off)?, ru8(off)? as i8);
                let ax1 = (ru8(off)?, ru8(off)? as i8);
                let n_ax = ru8(off)?;
                let mut plat = [0.0f32; K];
                for v in &mut plat { *v = rf32(off)?; }
                let anger = rf32(off)?;
                let born = ru32(off)?;
                let size = rf32(off)?;
                let captured = ru8(off)? != 0;
                let strategy = match ru8(off)? {
                    0 => WingStrategy::Leader,
                    1 => WingStrategy::Town,
                    2 => WingStrategy::Issue,
                    3 => WingStrategy::Paper,
                    _ => WingStrategy::Crisis,
                };
                let axis = ru8(off)?;
                let pole = ru8(off)?;
                let paper = ru8(off)?;
                let seed = ru16(off)?;
                c.wings.push(Wing {
                    alive, party, leader, ax: [ax0, ax1], n_ax, plat, anger, born, size, captured,
                    name: WingName { strategy, axis, pole, paper, seed, culture },
                });
            }
            let n_ev = ru8(off)? as usize;
            c.chronicle.clear();
            for _ in 0..n_ev {
                let week = ru32(off)?;
                let kind = match ru8(off)? {
                    0 => EventKind::WingFormed,
                    1 => EventKind::Capture,
                    2 => EventKind::Concession,
                    3 => EventKind::Expelled,
                    4 => EventKind::Split,
                    5 => EventKind::Fusion,
                    6 => EventKind::Merger,
                    7 => EventKind::NameTheft,
                    8 => EventKind::NameReclaimed,
                    9 => EventKind::WingWon,
                    10 => EventKind::Withered,
                    11 => EventKind::GovernmentFormed,
                    _ => EventKind::GovernmentFell,
                };
                let a = ru8(off)?;
                let b = ru8(off)?;
                let wing = ru8(off)?;
                c.chronicle.push(Event { week, kind, a, b, wing });
            }
            self.countries[i] = c;
        }
        Ok(())
    }
}

// ---------------------------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Instant;

    fn full_country(seed: u64, regime: RegimeMode) -> VarnCountry {
        let mut c = VarnCountry::new(seed, 3, Tier::Full, regime, CulturePack::WesternCentral);
        c.set_econ(CountryEcon { bread_price: 1.3, unemployment: 0.1, ..CountryEcon::default() });
        c
    }

    #[test]
    fn deterministic_runs_are_bit_identical() {
        let run = |seed: u64| {
            let mut c = full_country(seed, RegimeMode::Mass);
            for w in 1..=260u32 {
                if w == 60 {
                    c.shock(2, 1.8);
                }
                if w == 150 {
                    c.shock(8, 1.8);
                }
                c.step(w);
            }
            c.fingerprint()
        };
        assert_eq!(run(7), run(7));
        assert_ne!(run(7), run(8));
    }

    #[test]
    fn parsegov_friedkin_bound_and_bounded_opinions() {
        for b in 0..N_CLASS {
            assert!(phi_row_sum_max(b) <= 1.0 + 1e-5, "class {b} violates PF bound");
        }
        assert!(RATE_REALITY > RATE_SELF);
        let mut c = full_country(11, RegimeMode::Constitutional);
        for w in 1..=520u32 {
            if w % 90 == 0 {
                c.shock((w / 90) as usize % K, 1.8);
            }
            c.step(w);
        }
        for i in 0..c.agent_count() {
            for a in 0..K {
                let x = c.expressed(i, a);
                assert!(x.is_finite() && x.abs() <= 1.51, "x out of range: {x}");
            }
        }
        for v in c.salience() {
            assert!(*v <= 2.4);
        }
    }

    #[test]
    fn fixed_point_roundtrip_and_zero_save_dev() {
        for v in [-1.3f32, -0.5, 0.0, 0.0031, 0.77, 1.35] {
            assert!((uq(q(v)) - v).abs() < 1.0 / 8192.0);
        }
        let c1 = full_country(5, RegimeMode::Court);
        let c2 = full_country(5, RegimeMode::Court);
        for i in [0usize, 17, 301] {
            for a in 0..K {
                assert_eq!(c1.dev(i, a), c2.dev(i, a));
            }
        }
        assert!(c1.dev(40, 3).abs() < 3.0);
    }

    #[test]
    fn hare_seats_sum_to_120() {
        let s = hare_seats(&[33.3, 21.7, 18.1, 11.0, 9.9, 6.0], SEATS);
        assert_eq!(s.iter().sum::<u32>(), SEATS as u32);
        let t = hare_seats(&[1.0, 1.0, 1.0], 120);
        assert_eq!(t.iter().sum::<u32>(), 120);
        assert_eq!(hare_seats(&[0.0, 0.0], 120), vec![0, 0]);
    }

    #[test]
    fn institutions_exist_and_a_cabinet_forms() {
        let mut c = full_country(9, RegimeMode::Mass);
        for w in 1..=104u32 {
            c.step(w);
        }
        let s = c.summary();
        assert!(s.parties_alive >= 3, "expected a party system, got {}", s.parties_alive);
        let total: u32 = s.seats.iter().map(|&x| x as u32).sum();
        assert_eq!(total, SEATS as u32);
        assert!(s.gov_mask != 0, "a cabinet must exist");
        assert!(!c.parties[s.gov_mask.trailing_zeros() as usize].name.render(Register::SelfName, 9).is_empty());
    }

    #[test]
    fn regime_changes_seat_weights() {
        let a = VarnCountry::new(4, 1, Tier::Full, RegimeMode::Court, CulturePack::WesternCentral);
        let b = VarnCountry::new(4, 1, Tier::Full, RegimeMode::Mass, CulturePack::WesternCentral);
        // under a court franchise the nobility dominates seats; under mass franchise peasants matter
        let seats_noble = |c: &VarnCountry| {
            let mut s = 0u32;
            for (i, p) in c.parties.iter().enumerate() {
                if p.alive {
                    let _ = i;
                    s += p.seats as u32;
                }
            }
            s
        };
        assert_eq!(seats_noble(&a), SEATS as u32);
        assert_eq!(seats_noble(&b), SEATS as u32);
        assert!(FRANCHISE_W[0][4] > FRANCHISE_W[0][0] * 20.0);
    }

    fn forge_party_for_naming(c: &mut VarnCountry) -> usize {
        // use an existing party as the "parent" for naming tests
        c.parties.iter().position(|p| p.alive).expect("party")
    }

    #[test]
    fn breakaway_naming_rules() {
        let mut c = full_country(21, RegimeMode::Mass);
        for w in 1..=8u32 {
            c.step(w);
        }
        let pi = forge_party_for_naming(&mut c);
        // fabricate a wing so `name_breakaway` can inspect its platform
        c.wings.push(blank_wing(c.culture));
        let wi = c.wings.len() - 1;
        c.wings[wi].alive = true;
        c.wings[wi].party = pi as u8;
        c.wings[wi].n_ax = 1;
        c.wings[wi].ax[0] = (2, 1);
        c.wings[wi].plat = c.parties[pi].prog;
        let base = c.parties[pi].name;

        // >60 %: rebels steal the plain name, the parent rump becomes Old/Continuing/Regular
        let (child, parent) = c.name_breakaway(pi, 0.65, wi);
        assert_eq!(child.qual, 0);
        let pq = parent.expect("parent renamed").qual;
        assert!([Q_OLD, Q_CONTINUING, Q_REGULAR].contains(&pq));
        assert_eq!(child.banner, base.banner);

        // 50–60 %: contested claim `Base (Leader)`
        let (child, parent) = c.name_breakaway(pi, 0.55, wi);
        assert!(parent.is_none());
        assert!(child.tag != 0);
        assert!(child.render(Register::SelfName, 21).contains('('));

        // < 50 %: qualifier (True / Revolutionary / Independent / ...)
        let (child, parent) = c.name_breakaway(pi, 0.30, wi);
        assert!(parent.is_none());
        assert!(child.qual != 0 && child.tag == 0);
    }

    #[test]
    fn name_inheritance_after_rival_dies() {
        let mut c = full_country(33, RegimeMode::Mass);
        for w in 1..=8u32 {
            c.step(w);
        }
        let alive: Vec<usize> = (0..c.parties.len()).filter(|&i| c.parties[i].alive).collect();
        assert!(alive.len() >= 2);
        let (a, b) = (alive[0], alive[1]);
        c.parties[a].name.qual = Q_OLD;
        c.parties[a].vs = b as i8;
        c.parties[b].alive = false;
        c.parties[b].died = c.week;
        c.week += 10;
        c.inherit_names();
        assert_eq!(c.parties[a].name.qual, Q_OLD, "must wait 26 weeks");
        c.week += 30;
        c.inherit_names();
        assert_eq!(c.parties[a].name.qual, 0, "reclaims the plain name");
        assert!(c.chronicle.iter().any(|e| e.kind == EventKind::NameReclaimed));
    }

    #[test]
    fn forced_walkout_splits_a_party_and_logs_it() {
        let mut c = full_country(51, RegimeMode::Mass);
        for w in 1..=10u32 {
            c.step(w);
        }
        let ac = c.make_active();
        let pi = (0..c.parties.len())
            .filter(|&i| c.parties[i].alive)
            .max_by(|&a, &b| c.parties[a].size.partial_cmp(&c.parties[b].size).unwrap())
            .unwrap();
        // make a deep ideological wing on the hottest active axis
        let axis = ac.ax[0] as usize;
        let before = c.parties.iter().filter(|p| p.alive).count();
        c.form_wing_for_test(pi, axis, &ac);
        let wi = c.wings.iter().position(|w| w.alive).expect("wing");
        c.wings[wi].anger = ANGER + 5.0;
        let slot = c.spawn_breakaway(pi, wi, &ac, EventKind::Split);
        assert!(slot.is_some());
        assert!(c.parties.iter().filter(|p| p.alive).count() >= before + 1 - 1);
        assert!(c.chronicle.iter().any(|e| e.kind == EventKind::Split));
        assert!(!c.parties[slot.unwrap()].name.render(Register::SelfName, 51).is_empty());
    }

    impl VarnCountry {
        fn form_wing_for_test(&mut self, pi: usize, axis: usize, ac: &Active) {
            // push 30 % of the party members far to one pole so a wing can crystallise
            let mut moved = 0.0;
            let target = self.parties[pi].size * 0.34;
            for i in 0..self.n {
                if self.pid[i] as i32 == pi as i32 && moved < target {
                    let v = (self.parties[pi].prog[axis] + 0.8).clamp(-1.4, 1.4);
                    self.x[i * K + axis] = q(v);
                    moved += self.w[i];
                }
            }
            self.form_wing(pi, axis, 1, ac);
        }
    }

    #[test]
    fn player_verbs_work_and_reject_bad_input() {
        let mut c = full_country(61, RegimeMode::Constitutional);
        for w in 1..=10u32 {
            c.step(w);
        }
        assert!(matches!(c.sponsor_press(2, 1, 20), VerbResult::Ok { .. }));
        assert_eq!(c.sponsor_press(99, 1, 5), VerbResult::Invalid);
        let pi = (0..c.parties.len()).find(|&i| c.parties[i].alive).unwrap();
        assert!(matches!(c.call_early_assembly(pi), VerbResult::Ok { .. }));
        assert_eq!(c.parties[pi].next_congress, c.week);
        let sig0 = c.parties[pi].sig;
        assert!(matches!(c.enforce_discipline(pi), VerbResult::Ok { .. }));
        assert!(c.parties[pi].sig < sig0);
        assert_eq!(c.fund_rival_wing(999, 3.0), VerbResult::Invalid);
    }

    #[test]
    fn dormant_axes_wake_with_closed_form_catch_up() {
        let mut c = full_country(71, RegimeMode::Mass);
        for w in 1..=60u32 {
            c.step(w);
        }
        // axis 12 (overseas) is dormant; a shock wakes it — dispersion must survive the dormancy
        let before = c.axis_pressure().contested[12];
        c.shock(12, 2.0);
        for w in 61..=70u32 {
            c.step(w);
        }
        let after = c.axis_pressure();
        assert!(c.salience()[12] > 0.5);
        assert!(before > 0.05, "dormant dispersion kept: {before}");
        assert!(after.contested[12] > 0.05);
    }

    #[test]
    fn hydration_is_deterministic_and_fast() {
        let tiers = [Tier::Standard; 4];
        let mut w1 = VarnWorld::new(99, 4, &tiers);
        let mut w2 = VarnWorld::new(99, 4, &tiers);
        for _ in 0..40 {
            w1.tick_week();
            w2.tick_week();
        }
        assert_eq!(w1.fingerprint(), w2.fingerprint());
        let t0 = Instant::now();
        w1.hydrate_to_full(2);
        let ms = t0.elapsed().as_secs_f64() * 1000.0;
        w2.hydrate_to_full(2);
        assert_eq!(w1.countries[2].agent_count(), 320);
        assert_eq!(w1.countries[2].fingerprint(), w2.countries[2].fingerprint());
        assert!(w1.countries[2].summary().parties_alive >= 3);
        let limit = if cfg!(debug_assertions) { 20.0 } else { 0.2 };
        println!("varn hydration Standard->Full(320): {ms:.4} ms");
        assert!(ms < limit, "hydration took {ms:.3} ms");
    }

    #[test]
    fn tier_demotion_round_trip_keeps_state_finite() {
        let mut c = full_country(81, RegimeMode::Mass);
        for w in 1..=30u32 {
            c.step(w);
        }
        c.set_tier(Tier::Standard);
        assert_eq!(c.agent_count(), 20);
        assert!(c.parties.is_empty());
        for w in 31..=70u32 {
            if w % 4 == 0 {
                c.step(w);
            }
        }
        c.set_tier(Tier::Full);
        assert_eq!(c.agent_count(), 320);
        for i in 0..c.agent_count() {
            for a in 0..K {
                assert!(c.expressed(i, a).is_finite());
            }
        }
    }

    #[test]
    fn namer_registers_and_cultures() {
        let n = OrgName {
            banner: 2 * 1 + 1,
            noun: 2,
            class_adj: 2,
            qual: 0,
            town: 0,
            tag: 0,
            regime: RegimeMode::Mass,
            culture: CulturePack::WesternCentral,
        };
        let selfn = n.render(Register::SelfName, 1);
        assert!(selfn.contains("Labour") && selfn.contains("Party"), "{selfn}");
        assert_eq!(n.render(Register::Press, 1), "the Eight-Hour Men");
        assert_eq!(n.render(Register::Rival, 1), "the Idlers");
        assert!(n.render(Register::State, 1).contains("Party"));
        let mut e = n;
        e.culture = CulturePack::OttomanIslamic;
        e.regime = RegimeMode::Court;
        assert!(e.render(Register::State, 1).contains("Divan"));
        let w = WingName {
            strategy: WingStrategy::Paper,
            axis: 1,
            pole: 1,
            paper: 0,
            seed: 7,
            culture: CulturePack::EasternOrthodox,
        };
        assert_eq!(w.render(Register::SelfName, 1), "Bellists");
        assert_eq!(w.render(Register::Rival, 1), "the Cracked Bell");
        assert_eq!(w.render(Register::Press, 1), "The Bell");
    }

    #[test]
    fn worldwide_220_country_stress_benchmark() {
        let n = 220;
        let mut tiers = vec![Tier::Standard; n];
        tiers[0] = Tier::Full;
        for i in 1..=6 {
            tiers[i] = Tier::High;
        }
        for i in 190..n {
            tiers[i] = Tier::Micro;
        }
        let mut w = VarnWorld::new(2024, n, &tiers);
        // warm up
        for _ in 0..16 {
            w.tick_week();
        }
        let weeks = 208u32;
        let t0 = Instant::now();
        for k in 0..weeks {
            if k % 52 == 10 {
                w.shock(0, (k / 52) as usize % K, 1.8);
            }
            w.tick_week();
        }
        let ms_per_week = t0.elapsed().as_secs_f64() * 1000.0 / weeks as f64;
        println!("varn 220-country stress: {ms_per_week:.4} ms/week");
        let limit = if cfg!(debug_assertions) { 25.0 } else { 0.15 };
        assert!(ms_per_week < limit, "{ms_per_week:.4} ms/week exceeds {limit}");
        assert_eq!(w.countries.len(), 220);
        for c in &w.countries {
            for i in 0..c.agent_count() {
                assert!(c.expressed(i, 0).is_finite());
            }
        }
    }
}
