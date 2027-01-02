//! Universal cabinet leaders, talent pool generation, aging, experience, and succession.
//! Zero country IDs, zero national spirits: pool quality emerges strictly from
//! Literacy, University levels, and Bureaucracy/Appointment Law.

use crate::catalog::{
    BLD_UNIVERSITY, IDEOLOGY_COUNT, IG_COUNT, IG_DEFAULT_IDEOLOGY, PERSONAL_IDEOLOGY_COUNT,
};
use crate::state::{Leader, SimState, MAX_CABINET_ROLES};

pub const ROLE_RULER: u8 = 0;
pub const ROLE_CHANCELLOR: u8 = 1;
pub const ROLE_TREASURER: u8 = 2;
pub const ROLE_MARSHAL: u8 = 3;
pub const ROLE_ADMIRAL: u8 = 4;
pub const ROLE_IG_LEADER: u8 = 5;
pub const ROLE_POOL: u8 = 6;

// Trait bitflags (universal, shared by all leaders).
pub const TRAIT_REFORMER: u32 = 1 << 0;
pub const TRAIT_MERCANTILE: u32 = 1 << 1;
pub const TRAIT_ORGANIZER: u32 = 1 << 2;
pub const TRAIT_STRATEGIST: u32 = 1 << 3;
pub const TRAIT_CAUTIOUS: u32 = 1 << 4;
pub const TRAIT_AMBITIOUS: u32 = 1 << 5;
pub const TRAIT_SCHOLAR: u32 = 1 << 6;
pub const TRAIT_LOGISTICIAN: u32 = 1 << 7;

pub const NAME_CULTURE_COUNT: usize = 18;

/// 18 regional cultural first-name pools:
/// 0=French, 1=Iberian, 2=British, 3=Italian, 4=Germanic, 5=Nordic, 6=Polish/Slavic, 7=Russian, 8=Ottoman/Balkan
/// 9=Persian, 10=Arab, 11=Indic, 12=Steppe/Central Asian, 13=Han, 14=Korean, 15=Japanese, 16=Mainland SE Asian, 17=Maritime Malay
const FIRST_NAMES_BY_CULTURE: [[&str; 16]; NAME_CULTURE_COUNT] = [
    // 0: French
    [
        "Louis", "Henri", "Jean", "Francois", "Charles", "Philippe", "Armand", "Nicolas",
        "Antoine", "Sebastien", "Gaston", "Claude", "Jacques", "Michel", "Marguerite", "Catherine",
    ],
    // 1: Iberian
    [
        "Felipe", "Carlos", "Fernando", "Alonso", "Diego", "Rodrigo", "Juan", "Pedro",
        "Gaspar", "Baltasar", "Manuel", "Sebastiao", "Afonso", "Francisco", "Isabel", "Leonor",
    ],
    // 2: British
    [
        "Edward", "William", "Thomas", "Henry", "George", "Richard", "Robert", "Arthur",
        "James", "John", "Francis", "Samuel", "Charles", "Oliver", "Eleanor", "Elizabeth",
    ],
    // 3: Italian
    [
        "Lorenzo", "Matteo", "Giovanni", "Filippo", "Marco", "Niccolo", "Carlo", "Francesco",
        "Pietro", "Alessandro", "Vittorio", "Cesare", "Antonio", "Giulio", "Beatrice", "Caterina",
    ],
    // 4: Germanic
    [
        "Friedrich", "Wilhelm", "Karl", "Johann", "Heinrich", "Leopold", "Otto", "Kaspar",
        "Maximilian", "Georg", "Lukas", "Albrecht", "Rudolf", "Ernst", "Maria", "Sophia",
    ],
    // 5: Nordic
    [
        "Gustav", "Karl", "Erik", "Axel", "Henrik", "Johan", "Christian", "Frederik",
        "Niels", "Olof", "Magnus", "Anders", "Peder", "Sven", "Christina", "Hedvig",
    ],
    // 6: Polish / Slavic
    [
        "Jan", "Stanislaw", "Kazimierz", "Zygmunt", "Wladyslaw", "Michal", "Tomasz", "Andrzej",
        "Jerzy", "Krzysztof", "Stefan", "Piotr", "Marek", "Jozef", "Jadwiga", "Barbara",
    ],
    // 7: Russian
    [
        "Aleksei", "Pyotr", "Ivan", "Nikolai", "Mikhail", "Dmitri", "Sergei", "Vasili",
        "Boris", "Fyodor", "Aleksandr", "Grigori", "Pavel", "Andrei", "Ekaterina", "Natalia",
    ],
    // 8: Ottoman / Balkan
    [
        "Mehmed", "Ahmed", "Mustafa", "Ibrahim", "Selim", "Suleyman", "Osman", "Murad",
        "Halil", "Hasan", "Yusuf", "Mahmud", "Sinan", "Kemal", "Mihail", "Radu",
    ],
    // 9: Persian
    [
        "Abbas", "Suleiman", "Tahmasp", "Ismail", "Rostam", "Darius", "Mirza", "Karim",
        "Nader", "Reza", "Hossein", "Jafar", "Sadeq", "Bahram", "Khosrow", "Farhad",
    ],
    // 10: Arab
    [
        "Sultan", "Saif", "Faisal", "Tariq", "Zayd", "Omar", "Khalid", "Nasir",
        "Salim", "Rashid", "Mansur", "Hassan", "Ali", "Hamad", "Ghalib", "Barakat",
    ],
    // 11: Indic
    [
        "Akbar", "Aurangzeb", "Shivaji", "Ranjit", "Raghunath", "Krishnaraja", "Pratap", "Jai",
        "Jaswant", "Madhav", "Baji", "Vikram", "Arjun", "Raja", "Harsha", "Devendra",
    ],
    // 12: Steppe / Central Asian
    [
        "Galdan", "Tsewang", "Tauke", "Batur", "Subhan", "Anusha", "Timur", "Altan",
        "Chakhundorj", "Umar", "Bogenbay", "Kenesary", "Tenzin", "Sonam", "Amursana", "Oraz",
    ],
    // 13: Han Chinese
    [
        "Kangxi", "Yongzheng", "Qianlong", "Zeng", "Li", "Zhang", "Wang", "Chen",
        "Lin", "Shen", "Shi", "Wu", "Shang", "Liu", "Mingzhu", "Oboi",
    ],
    // 14: Korean
    [
        "Yi", "Kim", "Park", "Song", "Heo", "Yun", "Choi", "Jeong",
        "Hyeon", "Suk", "Seon", "Gyeong", "Tae", "Dae", "Min", "Jae",
    ],
    // 15: Japanese
    [
        "Ietsuna", "Yoshimune", "Ienari", "Masayuki", "Tadakiyo", "Nobutsuna", "Mitsukuni", "Sadanobu",
        "Tadatomo", "Muneharu", "Haruhiko", "Katsuyori", "Hideaki", "Takahiro", "Naosuke", "Shingen",
    ],
    // 16: Mainland SE Asian
    [
        "Narai", "Phetracha", "Suriyenthrathibodi", "Taksin", "Bayinnaung", "Alaungpaya", "Anouvong", "Sourigna",
        "Minh", "Nguyen", "Trinh", "Le", "Phan", "Ang", "Chey", "Kawila",
    ],
    // 17: Maritime Malay
    [
        "Hasanuddin", "Ageng", "Iskandar", "Abdul", "Raja", "Sultan", "Bendahara", "Laksamana",
        "Tun", "Pengiran", "Mandar", "Nuku", "Pangeran", "Diponegoro", "Pakubuwono", "Patimura",
    ],
];

const LAST_NAMES_BY_CULTURE: [[&str; 16]; NAME_CULTURE_COUNT] = [
    // 0: French
    [
        "Colbert", "de Louvois", "de Vauban", "de Montmorency", "de Rohan", "de Turenne",
        "Moreau", "de Conde", "Delacroix", "Beauchamp", "Lavoisier", "de Saint-Simon",
        "de Villars", "de Choiseul", "Rousseau", "de Vergennes",
    ],
    // 1: Iberian
    [
        "de Guzman", "de Mendoza", "de Toledo", "de Velasco", "de Vargas", "de Braganca",
        "de Almeida", "Pombal", "Navarro", "de Castro", "de Sandoval", "de Alba",
        "de Cordoba", "de Silva", "de Aragon", "de Zuniga",
    ],
    // 2: British
    [
        "Churchill", "Walpole", "Cavendish", "Howard", "Cecil", "Russell",
        "Pitt", "Seymour", "Wentworth", "Stanhope", "Grey", "Montagu",
        "Hyde", "Spencer", "Pelham", "Talbot",
    ],
    // 3: Italian
    [
        "Contarini", "Visconti", "de' Medici", "Farnese", "Orsini", "Colonna",
        "Doria", "Morosini", "Dandolo", "Barberini", "d'Este", "Grimani",
        "Sforza", "Borromeo", "Spinola", "Bellini",
    ],
    // 4: Germanic
    [
        "von Habsburg", "von Wallenstein", "von Metternich", "von Kaunitz", "von Blucher", "von Scharnhorst",
        "von Hardenberg", "von Stein", "Richter", "Weber", "von Zinzendorf", "von Moltke",
        "von Liechtenstein", "von Dietrichstein", "von Bismarck", "von Schwerin",
    ],
    // 5: Nordic
    [
        "Oxenstierna", "Wrangel", "De la Gardie", "Baner", "Bernstorff", "Griffenfeld",
        "Lindholm", "Brahe", "Gyldenlove", "Horn", "Bonde", "Trolle",
        "Sture", "Rosenkrantz", "Juel", "Sparre",
    ],
    // 6: Polish / Slavic
    [
        "Sobieski", "Radziwill", "Czartoryski", "Potocki", "Zamoyski", "Sapieha",
        "Lubomirski", "Poniatowski", "Wisniowiecki", "Ossolinski", "Jablonowski", "Chodkiewicz",
        "Tarnowski", "Sanguszko", "Leszczynski", "Koniecpolski",
    ],
    // 7: Russian
    [
        "Romanov", "Dolgorukov", "Golitsyn", "Sheremetev", "Menshikov", "Orlov",
        "Shuvalov", "Vorontsov", "Potemkin", "Suvorov", "Rumyantsev", "Apraksin",
        "Stroganov", "Naryshkin", "Kurakin", "Bestuzhev",
    ],
    // 8: Ottoman / Balkan
    [
        "Koprulu", "Pasha", "Kara", "Candarli", "Sokollu", "Fazil",
        "Reis", "Bey", "Effendi", "Bayraktar", "Alemdar", "Brancoveanu",
        "Cantemir", "Mavrocordat", "Ghica", "Tepedelenli",
    ],
    // 9: Persian
    [
        "Khan", "Qajar", "Safavi", "Zand", "Afshar", "Shirazi",
        "Isfahani", "Tabrizi", "Mirza", "Bakhtiari", "Qizilbash", "Ardalan",
        "Heravi", "Kermani", "Hedayat", "Farahani",
    ],
    // 10: Arab
    [
        "al-Saud", "bin Sultan", "al-Qasimi", "al-Yarubi", "al-Hasani", "al-Mutawakkil",
        "al-Khalidi", "al-Basri", "al-Tamimi", "al-Makrami", "al-Adani", "al-Nuaimi",
        "al-Bahrani", "ibn Awn", "al-Sharif", "al-Hadi",
    ],
    // 11: Indic
    [
        "Bhonsle", "Singh", "Rathore", "Peshwa", "Pandit", "Nayak",
        "Wodeyar", "Varma", "Holkar", "Scindia", "Gaekwad", "Qutb",
        "Adil", "Nizam", "Nawab", "Seth",
    ],
    // 12: Steppe / Central Asian
    [
        "Khan", "Bahadur", "Bi", "Batyr", "Noyan", "Khoja",
        "Quli", "Beg", "Ataliq", "Mingbashi", "Serdar", "Gyatso",
        "Erdeni", "Dondub", "Rabtan", "Tore",
    ],
    // 13: Han Chinese
    [
        "Guofan", "Hongzhang", "Zexu", "Lang", "Sangui", "Kexi",
        "Jingzhong", "Yonghua", "Guoxuan", "Tingzhen", "Huacheng", "Ru",
        "Zhi", "Wen", "Biao", "Xuan",
    ],
    // 14: Korean
    [
        "Si-yeol", "Jeok", "Yuk", "Hyu", "Sun-sin", "Hwang",
        "Seong-ryong", "Yak-yong", "Gyu", "Jong", "Hyun", "Won",
        "Myeong", "Cheol", "Beom", "Seok",
    ],
    // 15: Japanese
    [
        "Tokugawa", "Matsudaira", "Sakai", "Hoshina", "Inaba", "Mizuno",
        "Ii", "Shimazu", "Mori", "Date", "Kuroda", "Maeda",
        "Takeda", "Oda", "Hosokawa", "Asano",
    ],
    // 16: Mainland SE Asian
    [
        "Chakri", "Bandula", "Borphukan", "Pan", "Lek", "Dala",
        "Thudhamma", "Vongsa", "Phuc", "Cong", "Duy", "Chettha",
        "Saopha", "Ratsavong", "Kyaw", "Maha",
    ],
    // 17: Maritime Malay
    [
        "Syah", "Tirtayasa", "Pattingalloang", "Palakka", "Lanang", "Jamil",
        "Antasari", "Saifuddin", "Mubin", "Polem", "Umar", "Mataram",
        "Gowa", "Banten", "Brunei", "Johor",
    ],
];

/// Returns `(primary_trait_id, trait_name, trait_effect)` for a leader's `trait_flags` bitmask.
pub fn primary_trait_info(trait_flags: u32) -> (u8, &'static str, &'static str) {
    if (trait_flags & TRAIT_STRATEGIST) != 0 {
        (3, "Master Strategist", "+6% Army Quality")
    } else if (trait_flags & TRAIT_MERCANTILE) != 0 {
        (1, "Mercantile Genius", "+5% Trade & Revenue")
    } else if (trait_flags & TRAIT_ORGANIZER) != 0 {
        (2, "Skilled Organizer", "+4% Admin Efficiency")
    } else if (trait_flags & TRAIT_LOGISTICIAN) != 0 {
        (7, "Quartermaster", "+4% Army Supply")
    } else if (trait_flags & TRAIT_SCHOLAR) != 0 {
        (6, "Enlightened Scholar", "+3% Research & Admin")
    } else if (trait_flags & TRAIT_REFORMER) != 0 {
        (0, "Constitutionalist", "+3% Diplomacy & Reform")
    } else if (trait_flags & TRAIT_AMBITIOUS) != 0 {
        (5, "Ambitious", "+10% Faction Clout")
    } else if (trait_flags & TRAIT_CAUTIOUS) != 0 {
        (4, "Cautious", "-2% Risk, Steady Morale")
    } else {
        (0, "Pragmatist", "Balanced Leadership")
    }
}

/// Deterministic, IG-weighted personal ideology roll (`0..11`).
/// Ensures realistic variety (e.g., Intelligentsia rolls Technocrat / Reformer / Radical / Market Liberal).
#[inline]
pub fn roll_personal_ideology_for_ig(ig_id: u8, roll: u32) -> u8 {
    let pool: &[u8] = match ig_id {
        0 => &[2, 6, 6, 7],       // Landowners: Absolutist, Traditionalist, Jingoist
        1 => &[4, 5, 5, 0],       // Industrialists: Market Liberal, Protectionist, Technocrat
        2 => &[9, 3, 1, 11],      // Trade Unions / Labor: Socialist, Radical, Reformer, Agrarian Populist
        3 => &[0, 0, 1, 3, 4],    // Intelligentsia: Technocrat, Reformer, Radical, Market Liberal
        4 => &[4, 5, 1, 8],       // Merchants / Petite Bourgeoisie: Market Liberal, Protectionist, Reformer, Pacifist
        5 => &[11, 11, 6, 8],     // Rural Folk: Agrarian Populist, Traditionalist, Pacifist
        6 => &[7, 7, 2, 5],       // Armed Forces: Jingoist, Absolutist, Protectionist
        _ => &[10, 10, 6, 8],     // Devout / Clergy: Theocrat, Traditionalist, Pacifist
    };
    pool[(roll as usize) % pool.len()]
}

/// Generates a deterministic regional cultural name from `name_seed` and `culture_id` (`0..8`).
pub fn leader_name_for_culture(seed: u32, culture_id: u8) -> String {
    let pool = (culture_id as usize) % NAME_CULTURE_COUNT;
    let firsts = &FIRST_NAMES_BY_CULTURE[pool];
    let lasts = &LAST_NAMES_BY_CULTURE[pool];
    let f = firsts[(seed as usize) % firsts.len()];
    let l = lasts[(((seed >> 8) ^ (seed >> 16)) as usize) % lasts.len()];
    format!("{} {}", f, l)
}

/// Generates a deterministic universal name from `name_seed` (for unattached talent-pool candidates).
pub fn leader_name_from_seed(seed: u32) -> String {
    let culture = ((seed >> 20) as u8) % (NAME_CULTURE_COUNT as u8);
    leader_name_for_culture(seed, culture)
}

/// Computes a country's universal talent quality modifier (1.0 .. ~4.5 extra stat points)
/// from Literacy, Universities, and Bureaucracy Appointment Law (category 5).
/// 0=Hereditary, 1=Venal Offices, 2=Elected Councils, 3=Meritocratic Civil Service.
pub fn country_talent_quality(state: &SimState, country_id: usize) -> f32 {
    if country_id >= state.n_countries {
        return 0.0;
    }
    let lit = state.country_literacy[country_id].clamp(0.0, 1.0);
    let mut uni_levels = 0.0f32;
    for s in 0..state.n_states {
        if state.state_owner[s] == country_id as i32 {
            uni_levels += state.bld_level[SimState::bld_idx(s, BLD_UNIVERSITY)];
        }
    }
    let appt_law = state.country_laws[SimState::law_idx(country_id, 5)];
    let appt_bonus = match appt_law {
        0 => -0.6, // Hereditary restricts meritocratic selection
        1 => -0.1, // Patronage favors court loyalty over talent
        2 => 0.7,  // Appointed clerks widen civic pool
        3 => 1.5,  // Meritocratic civil service maximizes talent
        4 => -0.4, // Venality of Offices sells posts for cash, hurting merit!
        _ => 1.6,  // Cameralist Collegiate Boards peak technical administration
    };
    let uni_bonus = (uni_levels * 0.28).min(2.2);
    lit * 2.4 + uni_bonus + appt_bonus
}

/// Spawns one candidate leader into the universal talent pool (`assigned_country = -1`).
pub fn spawn_pool_leader(state: &mut SimState, quality_bias: f32) -> u32 {
    let id = state.alloc_id();
    let name_seed = state.rng.next_u32() & 0x7FFF_FFFF;
    let ig_id = (state.rng.range_u32(IG_COUNT as u32)) as u8;
    let ideology_id = if state.rng.next_f32() < 0.65 {
        IG_DEFAULT_IDEOLOGY[ig_id as usize]
    } else {
        (state.rng.range_u32(IDEOLOGY_COUNT as u32)) as u8
    };
    let pidg_roll = state.rng.next_u32();
    let personal_ideology = roll_personal_ideology_for_ig(ig_id, pidg_roll);
    let age = 26 + (state.rng.range_u32(30)) as u8;
    let roll_stat = |rng: &mut crate::state::Xoshiro128PlusPlus, bias: f32| -> u8 {
        let base = 2.0 + rng.next_f32() * 4.5 + rng.next_f32() * 2.0 + bias;
        base.round().clamp(1.0, 10.0) as u8
    };
    let admin = roll_stat(&mut state.rng, quality_bias);
    let econ = roll_stat(&mut state.rng, quality_bias);
    let diplo = roll_stat(&mut state.rng, quality_bias);
    let military = roll_stat(&mut state.rng, quality_bias);
    let mut traits = 0u32;
    if state.rng.next_f32() < 0.35 {
        let bit = state.rng.range_u32(8);
        traits |= 1u32 << bit;
    }
    if state.rng.next_f32() < 0.18 {
        let bit = state.rng.range_u32(8);
        traits |= 1u32 << bit;
    }
    state.leaders.push(Leader {
        id,
        name_seed,
        assigned_country: -1,
        role: ROLE_POOL,
        ig_id,
        ideology_id,
        personal_ideology: personal_ideology.min((PERSONAL_IDEOLOGY_COUNT - 1) as u8),
        age,
        admin,
        econ,
        diplo,
        military,
        loyalty: 0.60 + state.rng.next_f32() * 0.30,
        trait_flags: traits,
        alive: true,
    });
    id
}

/// Seeds initial talent pool leaders using universal stat distributions.
pub fn seed_talent_pool(state: &mut SimState, count: usize) {
    let avg_quality = if state.n_countries > 0 {
        let mut sum = 0.0f32;
        for c in 0..state.n_countries {
            sum += country_talent_quality(state, c);
        }
        sum / state.n_countries as f32
    } else {
        0.5
    };
    for i in 0..count {
        // Spread quality so players see both modest and exceptional candidates.
        let spread = ((i % 5) as f32 - 2.0) * 0.6;
        spawn_pool_leader(state, (avg_quality + spread).clamp(-1.0, 3.0));
    }
}

/// Ensures every country has at least one IG leader per IG slot and a filled cabinet if empty.
pub fn ensure_country_leadership(state: &mut SimState) {
    for c in 0..state.n_countries {
        let quality = country_talent_quality(state, c);
        for ig in 0..IG_COUNT {
            let idx = SimState::ig_idx(c, ig);
            let cur_id = state.ig_leader_id[idx];
            let valid = cur_id >= 0
                && state
                    .leaders
                    .iter()
                    .any(|l| l.id == cur_id as u32 && l.alive);
            if !valid {
                let lid = spawn_pool_leader(state, quality * 0.5);
                // Seed distinct, immediately recognizable personal beliefs on Turn 1 for major powers:
                // e.g. Technocrat leading Intelligentsia, Protectionist leading Industrialists!
                let chosen_pidg = if c % 3 == 0 && ig == 3 {
                    0 // Technocrat leading Intelligentsia (opposes democracy, backs schools/technocracy)
                } else if c % 3 == 0 && ig == 1 {
                    5 // Protectionist leading Industrialists
                } else if c % 3 == 1 && ig == 3 {
                    1 // Reformer leading Intelligentsia
                } else if c % 3 == 2 && ig == 3 {
                    3 // Radical leading Intelligentsia
                } else {
                    roll_personal_ideology_for_ig(ig as u8, (c as u32).wrapping_mul(31).wrapping_add(ig as u32 * 7))
                };
                if let Some(l) = state.leaders.iter_mut().find(|l| l.id == lid) {
                    l.assigned_country = c as i16;
                    l.role = ROLE_IG_LEADER;
                    l.ig_id = ig as u8;
                    l.ideology_id = state.ig_ideology[idx];
                    l.personal_ideology = chosen_pidg;
                }
                state.ig_leader_id[idx] = lid as i32;
            }
        }
        for role in 0..MAX_CABINET_ROLES {
            let cur_id = state.country_cabinet[c][role];
            let valid = cur_id >= 0
                && state
                    .leaders
                    .iter()
                    .any(|l| l.id == cur_id as u32 && l.alive && l.assigned_country == c as i16);
            if !valid {
                let lid = spawn_pool_leader(state, quality * 0.6);
                if let Some(l) = state.leaders.iter_mut().find(|l| l.id == lid) {
                    l.assigned_country = c as i16;
                    l.role = role as u8;
                }
                state.country_cabinet[c][role] = lid as i32;
            }
        }
    }
}

/// Hires a leader from the universal talent pool into a country's active roster.
/// Automatically assigns them to the weakest-fitting cabinet role (or keeps role=POOL/IG if full).
pub fn hire_pool_leader(state: &mut SimState, country_id: usize, leader_id: u32) -> bool {
    if country_id >= state.n_countries {
        return false;
    }
    let Some(pos) = state
        .leaders
        .iter()
        .position(|l| l.id == leader_id && l.alive && l.assigned_country == -1)
    else {
        return false;
    };

    // Hire fee scales modestly with candidate overall skill.
    let avg_stat = (state.leaders[pos].admin as f32
        + state.leaders[pos].econ as f32
        + state.leaders[pos].diplo as f32
        + state.leaders[pos].military as f32)
        * 0.25;
    let fee = 800.0 + avg_stat * 500.0;
    if state.country_treasury[country_id] < fee * 0.5 && state.country_debt[country_id] > state.country_credit_limit[country_id] {
        return false;
    }
    state.country_treasury[country_id] -= fee;

    // Pick best matching cabinet role among non-ruler slots (1..5), preferring empty slots.
    let l_admin = state.leaders[pos].admin;
    let l_econ = state.leaders[pos].econ;
    let l_diplo = state.leaders[pos].diplo;
    let l_mil = state.leaders[pos].military;

    let mut chosen_role = 1usize;
    let mut best_gain = i32::MIN;
    for r in 1..MAX_CABINET_ROLES {
        let cur_id = state.country_cabinet[country_id][r];
        if cur_id < 0 {
            chosen_role = r;
            break;
        }
        let cur_stat = state
            .leaders
            .iter()
            .find(|l| l.id == cur_id as u32 && l.alive)
            .map(|l| match r {
                1 => l.admin.max(l.diplo),
                2 => l.econ,
                3 => l.military,
                _ => l.military.max(l.diplo),
            })
            .unwrap_or(0) as i32;
        let new_stat = match r {
            1 => l_admin.max(l_diplo),
            2 => l_econ,
            3 => l_mil,
            _ => l_mil.max(l_diplo),
        } as i32;
        let gain = new_stat - cur_stat;
        if gain > best_gain {
            best_gain = gain;
            chosen_role = r;
        }
    }

    // Release previous incumbent back to talent pool.
    let prev_id = state.country_cabinet[country_id][chosen_role];
    if prev_id >= 0 {
        if let Some(prev) = state.leaders.iter_mut().find(|l| l.id == prev_id as u32) {
            prev.assigned_country = -1;
            prev.role = ROLE_POOL;
        }
    }

    state.leaders[pos].assigned_country = country_id as i16;
    state.leaders[pos].role = chosen_role as u8;
    state.leaders[pos].loyalty = (state.leaders[pos].loyalty + 0.1).min(1.0);
    state.country_cabinet[country_id][chosen_role] = leader_id as i32;
    true
}

/// Appoints an existing leader (either in the same country or in the pool) to a cabinet role (0..5).
pub fn appoint_leader(state: &mut SimState, country_id: usize, role: u8, leader_id: u32) -> bool {
    let r = role as usize;
    if country_id >= state.n_countries || r >= MAX_CABINET_ROLES {
        return false;
    }
    let Some(pos) = state.leaders.iter().position(|l| {
        l.id == leader_id
            && l.alive
            && (l.assigned_country == country_id as i16 || l.assigned_country == -1)
    }) else {
        return false;
    };

    // If leader was in another cabinet role of the same country, clear that slot.
    let old_role = state.leaders[pos].role as usize;
    if state.leaders[pos].assigned_country == country_id as i16
        && old_role < MAX_CABINET_ROLES
        && state.country_cabinet[country_id][old_role] == leader_id as i32
    {
        state.country_cabinet[country_id][old_role] = -1;
    }

    // Release displaced occupant to pool.
    let prev_id = state.country_cabinet[country_id][r];
    if prev_id >= 0 && prev_id != leader_id as i32 {
        if let Some(prev) = state.leaders.iter_mut().find(|l| l.id == prev_id as u32) {
            if prev.role < 5 {
                prev.assigned_country = -1;
                prev.role = ROLE_POOL;
            }
        }
    }

    state.leaders[pos].assigned_country = country_id as i16;
    state.leaders[pos].role = role;
    state.country_cabinet[country_id][r] = leader_id as i32;
    true
}

/// Ages leaders yearly, grants experience in active service, handles deaths/retirements,
/// and replenishes the universal talent pool scaled by global literacy/universities.
pub fn tick_leaders_year(state: &mut SimState) {
    // Precompute country talent quality before mutating `state.leaders`.
    let mut qualities = vec![0.0f32; state.n_countries];
    for c in 0..state.n_countries {
        qualities[c] = country_talent_quality(state, c);
    }

    // Track cabinet roles that need replacement.
    let mut died_cabinet: Vec<(usize, usize)> = Vec::new();
    let mut died_ig: Vec<(usize, usize)> = Vec::new();

    for l in &mut state.leaders {
        if !l.alive {
            continue;
        }
        l.age = l.age.saturating_add(1);

        // Experience gain for active cabinet leaders (capped at 10).
        // Meritocratic, literate countries with universities cultivate sharper officials over time.
        if l.assigned_country >= 0 && l.role < 5 {
            let c = l.assigned_country as usize;
            let q = if c < qualities.len() { qualities[c] } else { 0.0 };
            let growth_prob = (0.06 + (q * 0.08).max(0.0)).clamp(0.03, 0.38);
            let roll = state.rng.next_f32();
            if roll < growth_prob {
                match l.role {
                    0 => l.admin = l.admin.saturating_add(1).min(10),
                    1 => l.diplo = l.diplo.saturating_add(1).min(10),
                    2 => l.econ = l.econ.saturating_add(1).min(10),
                    3 | 4 => l.military = l.military.saturating_add(1).min(10),
                    _ => {}
                }
            }
            if q > 1.8 && state.rng.next_f32() < 0.16 {
                // Cross-discipline mastery in high-human-capital states.
                let bonus_stat = state.rng.range_u32(4);
                match bonus_stat {
                    0 => l.admin = l.admin.saturating_add(1).min(10),
                    1 => l.econ = l.econ.saturating_add(1).min(10),
                    2 => l.diplo = l.diplo.saturating_add(1).min(10),
                    _ => l.military = l.military.saturating_add(1).min(10),
                }
            }
            l.loyalty = (l.loyalty + 0.01).min(1.0);
        }

        // Mortality probability ramps smoothly after age 55.
        let death_prob = if l.age < 50 {
            0.008
        } else if l.age < 65 {
            0.025 + (l.age - 50) as f32 * 0.003
        } else if l.age < 78 {
            0.08 + (l.age - 65) as f32 * 0.012
        } else {
            0.35
        };

        if state.rng.next_f32() < death_prob {
            l.alive = false;
            if l.assigned_country >= 0 {
                let c = l.assigned_country as usize;
                if c < state.n_countries {
                    if (l.role as usize) < MAX_CABINET_ROLES
                        && state.country_cabinet[c][l.role as usize] == l.id as i32
                    {
                        state.country_cabinet[c][l.role as usize] = -1;
                        died_cabinet.push((c, l.role as usize));
                    }
                    if l.role == ROLE_IG_LEADER
                        && (l.ig_id as usize) < IG_COUNT
                        && state.ig_leader_id[SimState::ig_idx(c, l.ig_id as usize)] == l.id as i32
                    {
                        state.ig_leader_id[SimState::ig_idx(c, l.ig_id as usize)] = -1;
                        died_ig.push((c, l.ig_id as usize));
                    }
                }
            }
        }
    }

    // Compact dead leaders only once per year (not in hot weekly loop).
    state.leaders.retain(|l| l.alive);

    // Replace deceased cabinet members from pool or freshly generated universal talent.
    for (c, role) in died_cabinet {
        let quality = country_talent_quality(state, c);
        let best_pool = state
            .leaders
            .iter()
            .filter(|l| l.alive && l.assigned_country == -1)
            .max_by_key(|l| match role {
                0 => l.admin + l.diplo,
                1 => l.diplo + l.admin,
                2 => l.econ * 2,
                _ => l.military * 2,
            })
            .map(|l| l.id);
        let chosen = if let Some(pid) = best_pool {
            if state.rng.next_f32() < 0.6 {
                pid
            } else {
                spawn_pool_leader(state, quality * 0.6)
            }
        } else {
            spawn_pool_leader(state, quality * 0.6)
        };
        if let Some(l) = state.leaders.iter_mut().find(|l| l.id == chosen) {
            l.assigned_country = c as i16;
            l.role = role as u8;
        }
        state.country_cabinet[c][role] = chosen as i32;
    }

    for (c, ig) in died_ig {
        let quality = country_talent_quality(state, c);
        let lid = spawn_pool_leader(state, quality * 0.5);
        let pidg_roll = state.rng.next_u32();
        let pidg = roll_personal_ideology_for_ig(ig as u8, pidg_roll);
        if let Some(l) = state.leaders.iter_mut().find(|l| l.id == lid) {
            l.assigned_country = c as i16;
            l.role = ROLE_IG_LEADER;
            l.ig_id = ig as u8;
            l.ideology_id = state.ig_ideology[SimState::ig_idx(c, ig)];
            l.personal_ideology = pidg;
        }
        state.ig_leader_id[SimState::ig_idx(c, ig)] = lid as i32;
    }

    // Keep universal talent pool topped up around 18..28 candidates.
    let pool_count = state
        .leaders
        .iter()
        .filter(|l| l.alive && l.assigned_country == -1)
        .count();
    let target_pool = 20usize.max(state.n_countries);
    if pool_count < target_pool {
        let to_spawn = (target_pool - pool_count).min(6);
        let avg_q = if state.n_countries > 0 {
            let mut sum = 0.0f32;
            for c in 0..state.n_countries {
                sum += country_talent_quality(state, c);
            }
            sum / state.n_countries as f32
        } else {
            0.5
        };
        for _ in 0..to_spawn {
            spawn_pool_leader(state, avg_q);
        }
    }
}

/// Computes summed cabinet multipliers `[admin, econ, diplo, military]` for a country.
/// Baseline is `1.0`; strong 9–10 ministers raise multipliers up to ~`1.35`, weak 1–2 drop to ~`0.82`.
pub fn cabinet_bonuses(state: &SimState, country_id: usize) -> [f32; 4] {
    if country_id >= state.n_countries {
        return [1.0, 1.0, 1.0, 1.0];
    }
    let cab = state.country_cabinet[country_id];
    let mut admin = 0.0f32;
    let mut econ = 0.0f32;
    let mut diplo = 0.0f32;
    let mut military = 0.0f32;
    let mut trait_admin = 0.0f32;
    let mut trait_econ = 0.0f32;
    let mut trait_diplo = 0.0f32;
    let mut trait_mil = 0.0f32;

    for (role, &lid) in cab.iter().enumerate() {
        if lid < 0 {
            continue;
        }
        if let Some(l) = state.leaders.iter().find(|x| x.id == lid as u32 && x.alive) {
            accumulate_leader_role(
                l,
                role,
                &mut admin,
                &mut econ,
                &mut diplo,
                &mut military,
                &mut trait_admin,
                &mut trait_econ,
                &mut trait_diplo,
                &mut trait_mil,
            );
        }
    }

    finalize_cabinet_mults(
        admin,
        econ,
        diplo,
        military,
        trait_admin,
        trait_econ,
        trait_diplo,
        trait_mil,
    )
}

#[inline]
#[allow(clippy::too_many_arguments)]
fn accumulate_leader_role(
    l: &Leader,
    role: usize,
    admin: &mut f32,
    econ: &mut f32,
    diplo: &mut f32,
    military: &mut f32,
    trait_admin: &mut f32,
    trait_econ: &mut f32,
    trait_diplo: &mut f32,
    trait_mil: &mut f32,
) {
    let w_admin = if role == 0 || role == 1 { 0.45 } else { 0.08 };
    let w_econ = if role == 2 { 0.65 } else if role == 0 { 0.25 } else { 0.05 };
    let w_diplo = if role == 1 { 0.55 } else if role == 0 { 0.25 } else { 0.05 };
    let w_mil = if role == 3 { 0.55 } else if role == 4 { 0.35 } else if role == 0 { 0.15 } else { 0.0 };
    *admin += l.admin as f32 * w_admin;
    *econ += l.econ as f32 * w_econ;
    *diplo += l.diplo as f32 * w_diplo;
    *military += l.military as f32 * w_mil;

    let tf = l.trait_flags;
    if tf != 0 {
        if (tf & TRAIT_ORGANIZER) != 0 { *trait_admin += 0.04; }
        if (tf & TRAIT_SCHOLAR) != 0 { *trait_admin += 0.03; }
        if (tf & TRAIT_MERCANTILE) != 0 { *trait_econ += 0.05; }
        if (tf & TRAIT_REFORMER) != 0 { *trait_diplo += 0.03; }
        if (tf & TRAIT_STRATEGIST) != 0 { *trait_mil += 0.06; }
        if (tf & TRAIT_LOGISTICIAN) != 0 { *trait_mil += 0.04; }
        if (tf & TRAIT_CAUTIOUS) != 0 { *trait_mil -= 0.02; }
    }
}

#[inline]
#[allow(clippy::too_many_arguments)]
fn finalize_cabinet_mults(
    admin: f32,
    econ: f32,
    diplo: f32,
    military: f32,
    trait_admin: f32,
    trait_econ: f32,
    trait_diplo: f32,
    trait_mil: f32,
) -> [f32; 4] {
    let to_mult = |raw: f32, bonus: f32| -> f32 {
        (0.80 + (raw * 0.1) * 0.48 + bonus).clamp(0.75, 1.45)
    };
    [
        to_mult(admin, trait_admin),
        to_mult(econ, trait_econ),
        to_mult(diplo, trait_diplo),
        to_mult(military, trait_mil),
    ]
}

/// Computes `[admin, econ, diplo, military]` cabinet multipliers for ALL countries in a single
/// `O(leaders.len() + n_countries)` pass with zero per-tick allocations.
/// Falls back to exact lookup only if a cabinet slot points to a leader with mismatched metadata,
/// preserving 100% bit-exact equivalence with `cabinet_bonuses(state, c)`.
pub fn compute_all_cabinet_bonuses(state: &SimState, out: &mut Vec<[f32; 4]>) {
    use std::cell::RefCell;

    struct CabScratch {
        raw: Vec<[f32; 8]>,
        matched: Vec<u8>,
    }
    thread_local! {
        static CAB_SCRATCH: RefCell<CabScratch> = const {
            RefCell::new(CabScratch { raw: Vec::new(), matched: Vec::new() })
        };
    }

    let nc = state.n_countries;
    if out.len() != nc {
        out.resize(nc, [1.0; 4]);
    }
    if nc == 0 {
        return;
    }

    CAB_SCRATCH.with(|cell| {
        let mut sc = cell.borrow_mut();
        if sc.raw.len() != nc {
            sc.raw.resize(nc, [0.0; 8]);
            sc.matched.resize(nc, 0);
        }
        sc.raw.fill([0.0; 8]);
        sc.matched.fill(0);

        for l in &state.leaders {
            if !l.alive || l.assigned_country < 0 {
                continue;
            }
            let c = l.assigned_country as usize;
            let role = l.role as usize;
            if c < nc && role < MAX_CABINET_ROLES && state.country_cabinet[c][role] == l.id as i32 {
                let bit = 1u8 << role;
                if (sc.matched[c] & bit) == 0 {
                    sc.matched[c] |= bit;
                    let r = &mut sc.raw[c];
                    let (a, e, d, m, ta, te, td, tm) =
                        (r[0], r[1], r[2], r[3], r[4], r[5], r[6], r[7]);
                    let (mut a, mut e, mut d, mut m) = (a, e, d, m);
                    let (mut ta, mut te, mut td, mut tm) = (ta, te, td, tm);
                    accumulate_leader_role(
                        l, role, &mut a, &mut e, &mut d, &mut m, &mut ta, &mut te, &mut td, &mut tm,
                    );
                    *r = [a, e, d, m, ta, te, td, tm];
                }
            }
        }

        for c in 0..nc {
            let cab = state.country_cabinet[c];
            let matched = sc.matched[c];
            let mut needs_fallback = false;
            for (role, &lid) in cab.iter().enumerate() {
                if lid >= 0 && (matched & (1u8 << role)) == 0 {
                    needs_fallback = true;
                    break;
                }
            }
            if needs_fallback {
                out[c] = cabinet_bonuses(state, c);
            } else {
                let r = sc.raw[c];
                out[c] = finalize_cabinet_mults(r[0], r[1], r[2], r[3], r[4], r[5], r[6], r[7]);
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn talent_pool_scales_with_literacy_and_appointment_law() {
        let mut st = SimState::new(4, 2, 123);
        st.state_owner[0] = 0;
        st.state_owner[1] = 0;
        st.state_owner[2] = 1;
        st.state_owner[3] = 1;
        st.country_literacy[0] = 0.65;
        st.country_laws[SimState::law_idx(0, 5)] = 3; // Meritocratic
        st.bld_level[SimState::bld_idx(0, BLD_UNIVERSITY)] = 3.0;

        st.country_literacy[1] = 0.12;
        st.country_laws[SimState::law_idx(1, 5)] = 0; // Hereditary

        let q0 = country_talent_quality(&st, 0);
        let q1 = country_talent_quality(&st, 1);
        assert!(q0 > q1 + 2.0, "expected meritocratic literate country {} > {}", q0, q1);
    }

    #[test]
    fn seed_hire_and_bonuses_work() {
        let mut st = SimState::new(2, 1, 77);
        seed_talent_pool(&mut st, 8);
        assert_eq!(st.leaders.len(), 8);
        ensure_country_leadership(&mut st);
        let b = cabinet_bonuses(&st, 0);
        for v in b {
            assert!(v.is_finite() && v >= 0.75 && v <= 1.45);
        }
        let pool_id = st.leaders.iter().find(|l| l.assigned_country == -1).unwrap().id;
        assert!(hire_pool_leader(&mut st, 0, pool_id));
        assert!(st.country_cabinet[0].contains(&(pool_id as i32)));
    }
}
