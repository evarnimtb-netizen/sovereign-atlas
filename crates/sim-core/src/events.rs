//! Era-aware dynamic historical & political event catalog (`kind = 10..=117`, 108 templates, plus `150..=203` global living-world catalog, 54 templates = 162 × 3 choices = 486 variants).
//! Supports IG attraction / party popularity shifts, media leader hype, fiscal/trade trade-offs, repeat guards, and distinct banner metadata.

use crate::catalog::{
    BLD_BARRACKS, BLD_FURNITURE, BLD_GRAIN_FARM, BLD_PORT_DOCK, BLD_ROAD_DEPOT, BLD_TEXTILE_MILL,
    BLD_TOOL_WORKS, BLD_UNIVERSITY, BLD_URBAN_MARKET, IG_COUNT,
};
use crate::state::SimState;

pub const EVENT_CATALOG_FIRST_KIND: u8 = 10;
pub const EVENT_CATALOG_COUNT: usize = 108;
pub const EVENT_CHAIN_FIRST_KIND: u8 = 120;
pub const EVENT_CHAIN_COUNT: usize = 18;
pub const EVENT_CLIMAX_FIRST_KIND: u8 = 140;
pub const EVENT_CLIMAX_COUNT: usize = 6;
pub const EVENT_GLOBAL_FIRST_KIND: u8 = 150;
pub const EVENT_GLOBAL_COUNT: usize = 54;

/// Visual theme key forwarded to `EventModal.tsx` (maps to existing Canaletto oil-painting banners).
pub const THEME_COURT: &str = "court";
pub const THEME_MARITIME: &str = "maritime";
pub const THEME_GUILDHALL: &str = "guildhall";
pub const THEME_FOUNDRY: &str = "foundry";
pub const THEME_AGRARIAN: &str = "agrarian";
pub const THEME_MILITARY: &str = "military";
pub const THEME_OBSERVATORY: &str = "observatory";

#[derive(Clone, Copy, Debug)]
pub struct EventChoiceEffect {
    pub treasury: f32,
    pub investment_pool: f32,
    pub legitimacy: f32,
    pub authority: f32,
    pub prestige: f32,
    pub tech_progress: f32,
    pub inflation: f32,
    pub unrest_all: f32,
    pub literacy_all: f32,
    pub ig_approval: f32,
    /// Adds to the primary IG's attraction/clout (then smoothly renormalizes all 8 IGs to 1.0).
    pub ig_clout_delta: f32,
    /// Secondary opposing IG index offset: `(ig_id + opp_offset) % 8`.
    pub opp_offset: u8,
    pub opp_approval: f32,
    /// Media/press leader hype: boosts loyalty of a leader matching the event's IG.
    pub leader_loyalty: f32,
    /// If non-zero: +1 to 0=admin, 1=econ, 2=diplo, 3=military on that leader.
    pub leader_stat: u8,
}

impl EventChoiceEffect {
    pub const fn new() -> Self {
        Self {
            treasury: 0.0,
            investment_pool: 0.0,
            legitimacy: 0.0,
            authority: 0.0,
            prestige: 0.0,
            tech_progress: 0.0,
            inflation: 0.0,
            unrest_all: 0.0,
            literacy_all: 0.0,
            ig_approval: 0.0,
            ig_clout_delta: 0.0,
            opp_offset: 3,
            opp_approval: 0.0,
            leader_loyalty: 0.0,
            leader_stat: 0,
        }
    }
}

#[derive(Clone, Copy, Debug)]
pub struct EventChoiceDef {
    pub label: &'static str,
    pub hint: &'static str,
    pub quote: &'static str,
    pub effect: EventChoiceEffect,
}

#[derive(Clone, Copy, Debug)]
pub struct EventTemplate {
    pub kind: u8,
    pub min_year: u16,
    pub max_year: u16,
    /// Preferred IG (`0..8`), or `255` to pick dynamically from the country's active scene.
    pub preferred_ig: u8,
    /// `true` if event text highlights a live leader (media hype, patronage, scandal).
    pub highlights_leader: bool,
    pub theme: &'static str,
    pub kicker: &'static str,
    pub title: &'static str,
    pub prose: &'static str,
    pub choices: [EventChoiceDef; 3],
}

const fn eff(
    treasury: f32,
    investment_pool: f32,
    legitimacy: f32,
    authority: f32,
    prestige: f32,
    tech_progress: f32,
    inflation: f32,
    unrest_all: f32,
    literacy_all: f32,
    ig_approval: f32,
    ig_clout_delta: f32,
    opp_offset: u8,
    opp_approval: f32,
    leader_loyalty: f32,
    leader_stat: u8,
) -> EventChoiceEffect {
    EventChoiceEffect {
        treasury,
        investment_pool,
        legitimacy,
        authority,
        prestige,
        tech_progress,
        inflation,
        unrest_all,
        literacy_all,
        ig_approval,
        ig_clout_delta,
        opp_offset,
        opp_approval,
        leader_loyalty,
        leader_stat,
    }
}

const fn ch(label: &'static str, hint: &'static str, quote: &'static str, effect: EventChoiceEffect) -> EventChoiceDef {
    EventChoiceDef { label, hint, quote, effect }
}

pub const EVENT_TEMPLATES: [EventTemplate; EVENT_CATALOG_COUNT] = [
    // ======================= EARLY / BAROQUE ERA (1667–1789, kinds 10..=21) =======================
    EventTemplate {
        kind: 10, min_year: 1667, max_year: 1810, preferred_ig: 3, highlights_leader: false,
        theme: THEME_OBSERVATORY, kicker: "Coffeehouse Pamphlet War",
        title: "Broadsheets Stir the Coffeehouses",
        prose: "Printing-shop pamphlets circulating through the coffeehouses mock old sinecures and praise scholarly reform. The realm's intelligentsia draws curious younger clerks into its orbit.",
        choices: [
            ch("Protect the Printers", "+3% Scholars Clout, +14 Approval, +0.04 Lit, -10 Auth", "“Ink spills less blood than silence.”",
               eff(0.0, 0.0, 0.02, -10.0, 4.0, 12.0, 0.0, -0.01, 0.008, 0.14, 0.03, 4, -0.10, 0.0, 0)),
            ch("License & Tax the Presses", "+£2,200 Treasury, +8 Auth, -8 Scholars", "“A polite stamp fee cools wild slogans.”",
               eff(2200.0, 0.0, 0.0, 8.0, 0.0, 0.0, 0.0, 0.0, 0.0, -0.08, -0.01, 4, 0.06, 0.0, 0)),
            ch("Commission Royal Counter-Tracts", "-£1,800 Treasury, +4% Legitimacy, -2% Scholars Clout", "“Answer a witty sheet with a grander one.”",
               eff(-1800.0, 0.0, 0.04, 6.0, 3.0, 0.0, 0.0, -0.02, 0.0, -0.12, -0.02, 4, 0.10, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 11, min_year: 1667, max_year: 1830, preferred_ig: 6, highlights_leader: true,
        theme: THEME_MILITARY, kicker: "Broadsheet Celebrity",
        title: "Pamphlets Hype a Rising Commander",
        prose: "Balladeers and woodcut printers across the taverns sing the praises of a dashing officer, turning the army faction into the toast of the capital and swelling its political pull.",
        choices: [
            ch("Stage a Triumphal Parade", "-£2,400, +4% Officer Clout, +10 Prestige, Leader +1 Mil", "“Glory reflected upon the Crown shines twice as bright.”",
               eff(-2400.0, 0.0, 0.03, 0.0, 10.0, 0.0, 0.0, -0.02, 0.0, 0.18, 0.04, 3, -0.08, 0.14, 4)),
            ch("Keep the Officer in the Field", "+1% Officer Clout, +6 Auth, Leader +0.08 Loyalty", "“Laurels belong on campaign, not on gilded balconies.”",
               eff(0.0, 0.0, 0.0, 6.0, 3.0, 0.0, 0.0, 0.0, 0.0, 0.06, 0.01, 3, 0.0, 0.08, 0)),
            ch("Discourage the Cult of Personality", "-12 Officer Approval, -2% Officer Clout, +0.04 Legit.", "“The realm belongs to its institutions, not one sword.”",
               eff(0.0, 0.0, 0.04, 10.0, -2.0, 0.0, 0.0, 0.01, 0.0, -0.12, -0.02, 3, 0.08, -0.06, 0)),
        ],
    },
    EventTemplate {
        kind: 12, min_year: 1667, max_year: 1815, preferred_ig: 3, highlights_leader: false,
        theme: THEME_OBSERVATORY, kicker: "Royal Academy Dispute",
        title: "Salon Scandal at the Academy",
        prose: "A bold treatise presented before the Royal Academy questions ancient orthodoxy, splitting courtiers between patronizing inquiry and preserving traditional authority.",
        choices: [
            ch("Endow New Chairs of Inquiry", "-£2,600, +24 Innovation, +3% Scholars Clout", "“Measure the heavens rather than fear them.”",
               eff(-2600.0, 0.0, 0.0, 0.0, 6.0, 24.0, 0.0, 0.0, 0.012, 0.16, 0.03, 4, -0.10, 0.0, 0)),
            ch("Quietly shelve the Treatise", "+10 Clergy/Court Approval, +4 Auth, -10 Scholars", "“Peace in the cloisters outweighs a hasty thesis.”",
               eff(0.0, 0.0, 0.02, 4.0, -2.0, 0.0, 0.0, -0.01, 0.0, -0.10, -0.015, 4, 0.10, 0.0, 0)),
            ch("Host a Moderated Public Debate", "-£800, +10 Innovation, +5 Prestige", "“Let reason and tradition spar beneath royal tapestries.”",
               eff(-800.0, 0.0, 0.02, 0.0, 5.0, 10.0, 0.0, 0.0, 0.005, 0.06, 0.01, 4, 0.04, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 13, min_year: 1667, max_year: 1820, preferred_ig: 1, highlights_leader: false,
        theme: THEME_MARITIME, kicker: "Maritime Windfall",
        title: "Convoy Returns Laden with Bullion",
        prose: "Merchantmen have anchored safely beneath the harbor batteries carrying rich cargoes of silver, spices, and silk. Counting houses and royal treasurers both lay claim to the surplus.",
        choices: [
            ch("Reinvest in the Trading Companies", "+£6,200 Investment Pool, +3% Merchant Clout, +12 Appr.", "“Let silver breed new fleets across every ocean.”",
               eff(0.0, 6200.0, 0.0, 0.0, 4.0, 0.0, 0.004, 0.0, 0.0, 0.12, 0.03, 0, -0.04, 0.0, 0)),
            ch("Claim Royal Fifth for the Vault", "+£5,400 Treasury, -8 Merchant Approval, +0.005 Infl.", "“The navy guarded the convoy; the vault takes its share.”",
               eff(5400.0, 0.0, 0.0, 4.0, 0.0, 0.0, 0.005, 0.0, 0.0, -0.08, 0.0, 0, 0.06, 0.0, 0)),
            ch("Mint Stable Coin & Retire Debt", "+£3,600 Treasury, -0.008 Inflation, +5 Prestige", "“Sound coin steadies every market stall.”",
               eff(3600.0, 1400.0, 0.02, 0.0, 5.0, 0.0, -0.008, -0.01, 0.0, 0.06, 0.01, 0, 0.03, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 14, min_year: 1667, max_year: 1835, preferred_ig: 5, highlights_leader: false,
        theme: THEME_AGRARIAN, kicker: "Harvest Emergency",
        title: "Late Frost Strikes the Granaries",
        prose: "Unseasonable frost has blighted winter wheat across several provinces. Bakers warn of empty shelves by spring unless grain is released swiftly.",
        choices: [
            ch("Open Royal Granaries & Subsidize Bread", "-£3,800 Treasury, -7% Unrest, +18 Peasant Appr.", "“An empty belly forgets every royal oath.”",
               eff(-3800.0, 0.0, 0.03, 0.0, 0.0, 0.0, 0.0, -0.07, 0.0, 0.18, 0.02, 0, -0.06, 0.0, 0)),
            ch("Restrict Grain Exports", "-£1,400, -4% Unrest, -10 Merchant Appr.", "“Feed our shires first; foreign ports can wait.”",
               eff(-1400.0, -600.0, 0.01, 6.0, -2.0, 0.0, 0.0, -0.04, 0.0, 0.08, 0.01, 1, -0.10, 0.0, 0)),
            ch("Let Market Prices Clear the Harvest", "+£1,800 Inv. Pool, +6% Unrest, -16 Peasant Appr.", "“High prices draw ships from neighboring seas.”",
               eff(0.0, 1800.0, -0.03, 0.0, 0.0, 0.0, 0.008, 0.06, 0.0, -0.16, -0.01, 0, 0.08, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 15, min_year: 1667, max_year: 1810, preferred_ig: 3, highlights_leader: true,
        theme: THEME_COURT, kicker: "Court Patronage",
        title: "A Brilliant Jurist Gains the Court's Ear",
        prose: "Word spreads through every ministry of a sharp-tongued legal mind whose memos untangle stagnant charters. Old aristocrats resent the newcomer's sudden prestige.",
        choices: [
            ch("Promote to Chief Counselor", "+2% Scholars Clout, Leader +1 Admin, -10 Nobles", "“Merit writes cleaner statutes than pedigree.”",
               eff(-1000.0, 0.0, 0.02, 8.0, 3.0, 10.0, 0.0, -0.01, 0.004, 0.15, 0.025, 0, -0.10, 0.15, 1)),
            ch("Assign to Quiet Provincial Audit", "+£2,000 Treasury, +6 Auth", "“Put that razor quill to work on tax ledgers.”",
               eff(2000.0, 0.0, 0.0, 6.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.04, 0.0, 0, 0.04, 0.04, 0)),
            ch("Dismiss at Nobles' Request", "+12 Nobles Approval, -14 Scholars, -8 Innovation", "“Harmony among the peers keeps the realm steady.”",
               eff(0.0, 0.0, 0.02, -4.0, -2.0, 0.0, 0.0, 0.01, 0.0, -0.14, -0.02, 0, 0.12, -0.08, 0)),
        ],
    },
    EventTemplate {
        kind: 16, min_year: 1667, max_year: 1825, preferred_ig: 5, highlights_leader: false,
        theme: THEME_AGRARIAN, kicker: "Rural Remonstrance",
        title: "Villagers Petition Against Corvée Days",
        prose: "Headmen from dozens of parishes arrive at the provincial chancery asking to commute unpaid road-service labor into a modest money levy.",
        choices: [
            ch("Approve Cash Commutation", "-£2,200, +3% Peasant Clout, -5% Unrest, -8 Nobles", "“Free hands plow richer furrows.”",
               eff(-2200.0, 1200.0, 0.02, 0.0, 0.0, 0.0, 0.0, -0.05, 0.004, 0.18, 0.03, 0, -0.08, 0.0, 0)),
            ch("Trim Only Summer Harvest Service", "-£900, -2% Unrest, +8 Peasant Appr.", "“Leave the scythes in the rye during August.”",
               eff(-900.0, 0.0, 0.01, 0.0, 0.0, 0.0, 0.0, -0.02, 0.0, 0.08, 0.01, 0, -0.02, 0.0, 0)),
            ch("Reaffirm Customary Labor Dues", "+£1,600 Treasury, +4% Unrest, +10 Nobles", "“Ancient roads were paved by ancient obligations.”",
               eff(1600.0, 0.0, -0.02, 6.0, 0.0, 0.0, 0.0, 0.04, 0.0, -0.14, -0.01, 0, 0.10, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 17, min_year: 1667, max_year: 1840, preferred_ig: 4, highlights_leader: false,
        theme: THEME_GUILDHALL, kicker: "Skilled Migration",
        title: "Master Clockmakers Seek Asylum",
        prose: "Exiled precision-toolmakers and weavers petition for workshop charters inside your towns, promising fine brass instruments and export cloth if sheltered from local guild monopolies.",
        choices: [
            ch("Grant Royal Workshop Charters", "-£1,800, +22 Innovation, +£2,400 Inv. Pool, -10 Guilds", "“Talent is the rarest cargo on earth.”",
               eff(-1800.0, 2400.0, 0.0, 0.0, 6.0, 22.0, 0.0, 0.01, 0.008, 0.14, 0.02, 2, -0.10, 0.0, 0)),
            ch("Admit Through Existing Guilds", "+£1,400 Inv. Pool, +8 Innovation, +8 Guild Appr.", "“Blend new craft into trusted halls.”",
               eff(0.0, 1400.0, 0.01, 0.0, 2.0, 8.0, 0.0, -0.01, 0.003, 0.06, 0.01, 2, 0.08, 0.0, 0)),
            ch("Refuse Entry to Protect Locals", "+12 Guild Appr., -4 Prestige, -2% Burghers", "“Keep our town benches for our own sons.”",
               eff(0.0, 0.0, 0.01, 4.0, -4.0, 0.0, 0.0, -0.01, 0.0, -0.08, -0.015, 2, 0.12, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 18, min_year: 1667, max_year: 1830, preferred_ig: 0, highlights_leader: true,
        theme: THEME_COURT, kicker: "Fiscal Scandal",
        title: "Missing Ledgers of the Tax Farmers",
        prose: "Auditors discover inflated receipts and vanished salt dues inside the provincial tax-farming consortium. Well-connected noble patrons urge discretion.",
        choices: [
            ch("Prosecute & Seize Estates", "+£4,800 Treasury, +0.05 Legitimacy, -16 Nobles", "“No seal pardons a lightened purse.”",
               eff(4800.0, 0.0, 0.05, 8.0, 4.0, 0.0, -0.003, -0.03, 0.0, -0.16, -0.03, 3, 0.14, 0.06, 1)),
            ch("Collect Fines Quietly", "+£2,800 Treasury, +0.01 Legitimacy", "“Refill the vault without setting the salons ablaze.”",
               eff(2800.0, 0.0, 0.01, 2.0, 0.0, 0.0, 0.0, 0.0, 0.0, -0.04, 0.0, 3, 0.02, 0.0, 0)),
            ch("Quash the Inquiry", "-0.04 Legitimacy, +14 Nobles, +3% Unrest", "“Some stains vanish faster when kept shut.”",
               eff(-800.0, 1200.0, -0.04, -6.0, -4.0, 0.0, 0.002, 0.03, 0.0, 0.14, 0.02, 3, -0.12, -0.04, 0)),
        ],
    },
    EventTemplate {
        kind: 19, min_year: 1667, max_year: 1825, preferred_ig: 0, highlights_leader: false,
        theme: THEME_COURT, kicker: "Patronage of the Arts",
        title: "Grand Opera & Square Commission",
        prose: "Court architects unveil gilded drawings for a new marble plaza and opera house meant to dazzle foreign ambassadors and employ hundreds of stonecutters.",
        choices: [
            ch("Fund the Full Monument", "-£4,200 Treasury, +16 Prestige, +0.04 Legitimacy", "“Stone endures long after ministers are dust.”",
               eff(-4200.0, 1000.0, 0.04, 6.0, 16.0, 0.0, 0.0, -0.02, 0.004, 0.10, 0.02, 5, -0.06, 0.0, 0)),
            ch("Scale Down to a Guild Theatre", "-£1,600 Treasury, +7 Prestige, +8 Burghers", "“Civic elegance without straining the ledger.”",
               eff(-1600.0, 800.0, 0.02, 0.0, 7.0, 0.0, 0.0, -0.01, 0.002, 0.04, 0.01, 4, 0.08, 0.0, 0)),
            ch("Redirect Funds to Bridges", "+£2,200 Inv. Pool, +5 Innovation, -6 Nobles", "“A wagon crossing matters more than a velvet curtain.”",
               eff(-1200.0, 2200.0, 0.0, 0.0, -2.0, 5.0, 0.0, -0.01, 0.0, -0.06, -0.01, 1, 0.10, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 20, min_year: 1667, max_year: 1845, preferred_ig: 1, highlights_leader: false,
        theme: THEME_MARITIME, kicker: "Coastal Customs",
        title: "Smugglers' Cove on the Border",
        prose: "Fast luggers run untaxed brandy, tobacco, and lace into rocky coves every moonless night, backed by local innkeepers and quiet town syndicates.",
        choices: [
            ch("Deploy Revenue Cutters", "-£1,800, +£3,400 Recovered, +8 Auth, +2% Unrest", "“A sealed coast honors the honest merchant.”",
               eff(1600.0, 0.0, 0.02, 8.0, 2.0, 0.0, 0.0, 0.02, 0.0, -0.08, -0.01, 0, 0.06, 0.0, 0)),
            ch("Issue Bonded Free-Port Permits", "+£2,600 Inv. Pool, +3% Merchant Clout", "“Turn midnight smugglers into daytime taxpayers.”",
               eff(800.0, 2600.0, 0.0, -4.0, 2.0, 0.0, 0.0, -0.02, 0.0, 0.14, 0.03, 0, -0.06, 0.0, 0)),
            ch("Ignore the Small Boats", "+0.002 Infl., -2% Unrest, -4 Auth", "“Chasing shadows eats more silver than duties yield.”",
               eff(-600.0, 0.0, 0.0, -4.0, -2.0, 0.0, 0.002, -0.02, 0.0, 0.06, 0.01, 0, 0.0, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 21, min_year: 1667, max_year: 1820, preferred_ig: 7, highlights_leader: false,
        theme: THEME_COURT, kicker: "Censorship Crisis",
        title: "Clandestine Printing Press Seized",
        prose: "Bailiffs have locked a cellar press turning out irreverent satires about prelates and ministers. Both bishops and academy scholars demand an immediate verdict.",
        choices: [
            ch("Burn the Copies & Seal the Shop", "+14 Clergy Appr., +3% Clergy Clout, -16 Scholars", "“Guard the realm's peace from poisoned tongues.”",
               eff(0.0, 0.0, 0.01, 10.0, -3.0, -4.0, 0.0, 0.02, -0.004, 0.14, 0.03, 3, -0.16, 0.0, 0)),
            ch("Confiscate Gently & Fine the Owner", "+£1,400 Treasury, +4 Auth", "“A firm fine teaches restraint without martyrs.”",
               eff(1400.0, 0.0, 0.01, 4.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.02, 0.0, 3, -0.04, 0.0, 0)),
            ch("Release the Press Under Bond", "+14 Scholars, +3% Scholars Clout, +0.008 Lit.", "“Truth survives a sharper wit than any censor.”",
               eff(0.0, 0.0, 0.0, -8.0, 4.0, 12.0, 0.0, -0.01, 0.008, -0.14, -0.02, 3, 0.14, 0.0, 0)),
        ],
    },

    // ======================= MID / INDUSTRIAL & LIBERAL ERA (1789–1865, kinds 22..=33) =======================
    EventTemplate {
        kind: 22, min_year: 1785, max_year: 1936, preferred_ig: 3, highlights_leader: true,
        theme: THEME_OBSERVATORY, kicker: "Newspaper Sensation",
        title: "The Daily Press Hypes a Rising Reformer",
        prose: "Morning dailies plaster every café table with flattering portraits of an outspoken faction leader. Crowds pack lecture halls, measurably shifting party popularity.",
        choices: [
            ch("Invite the Leader to Consult", "+4% IG Clout, Leader +0.16 Loyalty, +1 Diplo", "“Bring loud talent inside the hall before it shakes the doors.”",
               eff(-800.0, 0.0, 0.03, -4.0, 4.0, 8.0, 0.0, -0.02, 0.004, 0.16, 0.04, 0, -0.08, 0.16, 3)),
            ch("Publish Neutral Official Replies", "+0.01 Legitimacy, +1.5% IG Clout", "“Let readers weigh the speeches beside plain ledgers.”",
               eff(0.0, 0.0, 0.01, 2.0, 1.0, 0.0, 0.0, 0.0, 0.0, 0.04, 0.015, 0, 0.0, 0.04, 0)),
            ch("Sponsor Rival Editorialists", "-£2,200, -2% IG Clout, +6 Auth, -12 Approval", "“Ink buys headlines faster than patience ever did.”",
               eff(-2200.0, 0.0, 0.01, 6.0, 0.0, 0.0, 0.0, 0.02, 0.0, -0.12, -0.02, 0, 0.10, -0.06, 0)),
        ],
    },
    EventTemplate {
        kind: 23, min_year: 1815, max_year: 1936, preferred_ig: 1, highlights_leader: false,
        theme: THEME_FOUNDRY, kicker: "Bourse Speculation",
        title: "Railway Bond Mania Sweeps the Exchange",
        prose: "Clerks, widows, and merchants queue outside brokerage doors buying shares in rail lines not yet surveyed. Optimism overflows — alongside whispers of fraud.",
        choices: [
            ch("Back the Speculative Float", "+£8,000 Inv. Pool, +0.012 Inflation, +3% Ind. Clout", "“Bold credit lays iron across continents.”",
               eff(0.0, 8000.0, 0.0, 0.0, 5.0, 10.0, 0.012, 0.01, 0.0, 0.16, 0.03, 5, -0.06, 0.0, 0)),
            ch("Mandate Audited Rail Prospectuses", "+£2,200 Inv. Pool, -0.005 Infl., +0.03 Legit.", "“Sound rails endure the winter downturn.”",
               eff(-800.0, 2200.0, 0.03, 4.0, 4.0, 6.0, -0.005, -0.01, 0.0, 0.04, 0.01, 5, 0.04, 0.0, 0)),
            ch("Reserve Trunk Lines for the State", "-£4,500 Treasury, +8 Auth, -12 Ind. Appr.", "“Steel arteries belong beneath public stewardship.”",
               eff(-4500.0, 3200.0, 0.02, 8.0, 4.0, 12.0, -0.002, -0.01, 0.0, -0.12, -0.02, 2, 0.10, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 24, min_year: 1810, max_year: 1936, preferred_ig: 1, highlights_leader: false,
        theme: THEME_MARITIME, kicker: "Steam Packet Charter",
        title: "Ocean Steamship Line Seeks Mail Subsidy",
        prose: "A syndicate of shipbuilders offers regular transatlantic iron-steam mail packets if the treasury guarantees an annual postal stipend.",
        choices: [
            ch("Guarantee the Royal Mail Contract", "-£3,600, +14 Prestige, +£3,000 Inv. Pool, +12 Innov.", "“Cut two weeks from every diplomatic dispatch.”",
               eff(-3600.0, 3000.0, 0.02, 4.0, 14.0, 12.0, 0.0, 0.0, 0.0, 0.12, 0.025, 0, -0.02, 0.0, 0)),
            ch("Open Contract to Foreign Bidders", "+£2,400 Inv. Pool, +6 Prestige, -10 Merchant Appr.", "“Cheaper freight lifts every exporter.”",
               eff(-800.0, 2400.0, 0.0, 0.0, 6.0, 4.0, 0.0, 0.0, 0.0, -0.10, -0.01, 3, 0.06, 0.0, 0)),
            ch("Decline — Keep Naval Sail Packets", "+£1,400 Treasury, -4 Prestige", "“Preserve treasury headroom for the battle fleet.”",
               eff(1400.0, 0.0, 0.0, 2.0, -4.0, 0.0, 0.0, 0.0, 0.0, -0.06, -0.01, 6, 0.06, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 25, min_year: 1820, max_year: 1936, preferred_ig: 1, highlights_leader: false,
        theme: THEME_FOUNDRY, kicker: "Industrial Showcase",
        title: "Great Exhibition of Craft & Steam",
        prose: "Foundrymen and architects propose erecting a sunlit glass hall filled with turbines, looms, porcelain, and scientific instruments to astonish foreign envoys.",
        choices: [
            ch("Spare No Expense", "-£4,800, +20 Prestige, +24 Innovation, +3% Ind. Clout", "“Let the world measure its century by our halls.”",
               eff(-4800.0, 2600.0, 0.04, 0.0, 20.0, 24.0, 0.0, -0.02, 0.008, 0.16, 0.03, 0, -0.04, 0.0, 0)),
            ch("Co-Fund with Private Guilds", "-£1,800, +£2,200 Inv. Pool, +11 Prestige, +12 Innov.", "“Shared risk builds sharper showcases.”",
               eff(-1800.0, 2200.0, 0.02, 0.0, 11.0, 12.0, 0.0, -0.01, 0.004, 0.08, 0.015, 0, 0.02, 0.0, 0)),
            ch("Defer Until Budgets Ease", "+£1,200 Treasury, -5 Prestige", "“Granite docks outlast carnival pavilions.”",
               eff(1200.0, 0.0, 0.0, 2.0, -5.0, 0.0, 0.0, 0.01, 0.0, -0.06, -0.01, 0, 0.04, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 26, min_year: 1800, max_year: 1920, preferred_ig: 2, highlights_leader: false,
        theme: THEME_GUILDHALL, kicker: "Public Health Emergency",
        title: "Fever Spreads Through the Tenements",
        prose: "Physicians warn that polluted alleys and crowded cellars are fueling an epidemic. Workers demand clean water mains and municipal clinics immediately.",
        choices: [
            ch("Build Sewers & Emergency Clinics", "-£4,400, -7% Unrest, +0.01 Lit., +18 Worker Appr.", "“Clean water pays dividends no banker counts.”",
               eff(-4400.0, 0.0, 0.04, 0.0, 4.0, 10.0, 0.0, -0.07, 0.01, 0.18, 0.025, 1, -0.06, 0.0, 0)),
            ch("Enforce Harbor & Street Quarantine", "-£1,400, -3% Unrest, +6 Auth, -10 Merchant", "“Shut the gates until the fever breaks.”",
               eff(-1400.0, -800.0, 0.01, 6.0, 0.0, 0.0, 0.0, -0.03, 0.0, 0.04, 0.0, 1, -0.10, 0.0, 0)),
            ch("Leave Relief to Private Charities", "+£1,000 Treasury, +6% Unrest, -16 Worker Appr.", "“Keep the treasury intact through the crisis.”",
               eff(1000.0, 0.0, -0.04, -2.0, -4.0, 0.0, 0.0, 0.06, 0.0, -0.16, -0.015, 7, 0.08, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 27, min_year: 1790, max_year: 1936, preferred_ig: 1, highlights_leader: true,
        theme: THEME_COURT, kicker: "Monetary Dispute",
        title: "Debate Over Sound Money vs. Cheap Credit",
        prose: "Manufacturers clamor for softer paper credit to expand workshops while central bankers warn that loosening the metallic peg will spark runaway inflation.",
        choices: [
            ch("Hold the Metallic Standard", "-0.012 Inflation, +6 Prestige, -10 Ind. Appr., Leader +1 Econ", "“Every promise on paper is worth the gold behind it.”",
               eff(1200.0, -1200.0, 0.02, 4.0, 6.0, 0.0, -0.012, 0.01, 0.0, -0.10, -0.015, 4, 0.12, 0.10, 2)),
            ch("Expand Discount Lending", "+£5,400 Inv. Pool, +0.011 Inflation, +3% Ind. Clout", "“Idle mills starve faster than cautious vaults.”",
               eff(0.0, 5400.0, 0.0, 0.0, 0.0, 6.0, 0.011, -0.02, 0.0, 0.16, 0.03, 0, -0.06, 0.06, 2)),
            ch("Issue Indexed Treasury Notes", "+£2,200, +£1,600 Inv. Pool, +0.002 Infl.", "“Steer calmly between tight coin and reckless paper.”",
               eff(2200.0, 1600.0, 0.01, 0.0, 2.0, 0.0, 0.002, 0.0, 0.0, 0.06, 0.01, 4, 0.04, 0.02, 0)),
        ],
    },
    EventTemplate {
        kind: 28, min_year: 1800, max_year: 1936, preferred_ig: 2, highlights_leader: true,
        theme: THEME_GUILDHALL, kicker: "Mass Demonstration",
        title: "Reform Rally Fills the Central Square",
        prose: "Tens of thousands of artisans and clerks march bearing banners for broader suffrage and shorter hours. Their chief speaker's name is on everyone's lips.",
        choices: [
            ch("Hear the Petition & Pledge Reform", "+4% Worker Clout, -7% Unrest, +0.04 Legit., Leader +0.12 Loy.", "“Listen while the banners ask politely.”",
               eff(-1200.0, 0.0, 0.04, -6.0, 3.0, 6.0, 0.0, -0.07, 0.004, 0.18, 0.04, 0, -0.14, 0.12, 3)),
            ch("Promise a Parliamentary Committee", "-£800, -2% Unrest, +2% Worker Clout", "“Buy time without yielding the chamber overnight.”",
               eff(-800.0, 0.0, 0.01, 0.0, 0.0, 0.0, 0.0, -0.02, 0.0, 0.06, 0.02, 0, -0.04, 0.04, 0)),
            ch("Disperse the Square by Dragoons", "+12 Auth, +6% Unrest, -20 Worker Appr., -0.05 Legit.", "“Order is not negotiated under raised banners.”",
               eff(0.0, 0.0, -0.05, 12.0, -4.0, 0.0, 0.0, 0.06, 0.0, -0.20, -0.025, 0, 0.14, -0.10, 0)),
        ],
    },
    EventTemplate {
        kind: 29, min_year: 1840, max_year: 1920, preferred_ig: 6, highlights_leader: false,
        theme: THEME_MILITARY, kicker: "Naval Modernization",
        title: "Armored Ironclad Trials Off the Coast",
        prose: "A new steam-driven armored hull shrugs off solid round shot during fleet gunnery trials. Admirals urge an urgent drydock refit before rival yards leap ahead.",
        choices: [
            ch("Authorize an Ironclad Squadron", "-£5,200, +16 Prestige, +20 Innovation, +3% Officer Clout", "“Oak walls met their twilight this morning.”",
               eff(-5200.0, 1200.0, 0.02, 4.0, 16.0, 20.0, 0.0, 0.0, 0.0, 0.18, 0.03, 5, -0.06, 0.0, 0)),
            ch("Build Two Experimental Prototypes", "-£2,200, +10 Innovation, +6 Prestige", "“Study the armor plates before mortgaging the docks.”",
               eff(-2200.0, 0.0, 0.01, 0.0, 6.0, 10.0, 0.0, 0.0, 0.0, 0.06, 0.01, 5, 0.0, 0.0, 0)),
            ch("Keep Existing Frigates", "+£1,500 Treasury, -8 Officer Appr., -4 Prestige", "“Our squadrons rule today; tomorrow can wait.”",
               eff(1500.0, 0.0, 0.0, 0.0, -4.0, 0.0, 0.0, 0.0, 0.0, -0.08, -0.015, 5, 0.06, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 30, min_year: 1790, max_year: 1936, preferred_ig: 1, highlights_leader: false,
        theme: THEME_MARITIME, kicker: "Trade Policy Clashes",
        title: "League of Free-Trade Pamphleteers",
        prose: "Port merchants and industrial exporters fund touring speakers calling for low duties and open grain imports, angering landed estate owners.",
        choices: [
            ch("Endorse Open Trade Rhetoric", "+3% Merchant Clout, +£2,400 Inv. Pool, -12 Nobles", "“Cheap bread and full ships enrich every table.”",
               eff(0.0, 2400.0, 0.01, 0.0, 4.0, 4.0, -0.004, -0.02, 0.0, 0.14, 0.03, 0, -0.12, 0.0, 0)),
            ch("Protect Domestic Estates", "+£2,200 Treasury, +14 Nobles, -12 Merchants", "“Never entrust the kingdom's bread to foreign keels.”",
               eff(2200.0, 0.0, 0.01, 4.0, 0.0, 0.0, 0.003, 0.02, 0.0, -0.12, -0.02, 0, 0.14, 0.0, 0)),
            ch("Negotiate Reciprocal Tariff Treaties", "+£1,400 Inv. Pool, +6 Prestige, +6 Both", "“Lower gates only where partners lower theirs.”",
               eff(400.0, 1400.0, 0.02, 0.0, 6.0, 0.0, 0.0, -0.01, 0.0, 0.06, 0.01, 0, 0.04, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 31, min_year: 1835, max_year: 1936, preferred_ig: 3, highlights_leader: false,
        theme: THEME_OBSERVATORY, kicker: "Communications Leap",
        title: "First Electric Telegraph Reaches the Frontier",
        prose: "Dispatches now travel from harbor forts to the capital in minutes instead of days. Newspapers and ministers fight over who controls the copper wires.",
        choices: [
            ch("Create a Public Telegraph Bureau", "-£3,200, +16 Auth, +18 Innovation, +0.006 Lit.", "“A state nerve system knit in copper.”",
               eff(-3200.0, 0.0, 0.02, 16.0, 8.0, 18.0, 0.0, -0.02, 0.006, 0.10, 0.02, 1, -0.06, 0.0, 0)),
            ch("Charter Private Telegraph Firms", "+£4,200 Inv. Pool, +10 Innovation, +2% Ind. Clout", "“Let commerce string wire to every factory town.”",
               eff(0.0, 4200.0, 0.01, 4.0, 6.0, 10.0, 0.0, 0.0, 0.003, 0.14, 0.02, 6, 0.0, 0.0, 0)),
            ch("Restrict Lines to Military Despatches", "-£1,400, +10 Officer Appr., +10 Auth", "“Speed belongs first to the border garrisons.”",
               eff(-1400.0, 0.0, 0.0, 10.0, 2.0, 6.0, 0.0, 0.0, 0.0, -0.06, -0.01, 6, 0.12, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 32, min_year: 1785, max_year: 1910, preferred_ig: 5, highlights_leader: false,
        theme: THEME_AGRARIAN, kicker: "Land Tenure Crisis",
        title: "Enclosure Fences Spark Rural Fires",
        prose: "Smallholders tear down stone walls erected across common grazing meadows, claiming ancestral rights against ambitious estate consolidators.",
        choices: [
            ch("Guarantee Common Pasture Rights", "-£1,600, +3% Peasant Clout, -6% Unrest, -14 Nobles", "“The village flock deserves its meadow.”",
               eff(-1600.0, -600.0, 0.02, 0.0, 0.0, 0.0, 0.0, -0.06, 0.0, 0.18, 0.03, 0, -0.14, 0.0, 0)),
            ch("Offer Paid Relocation & New Lots", "-£3,000, +£1,800 Inv. Pool, -3% Unrest", "“Modern farms without homeless parishes.”",
               eff(-3000.0, 1800.0, 0.02, 0.0, 2.0, 4.0, 0.0, -0.03, 0.003, 0.08, 0.01, 0, 0.04, 0.0, 0)),
            ch("Back the Estate Enclosures", "+£3,400 Inv. Pool, +5% Unrest, +12 Nobles", "“Consolidated fields yield richer grain harvests.”",
               eff(0.0, 3400.0, -0.02, 4.0, 0.0, 4.0, 0.0, 0.05, 0.0, -0.14, -0.02, 0, 0.12, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 33, min_year: 1795, max_year: 1936, preferred_ig: 3, highlights_leader: false,
        theme: THEME_OBSERVATORY, kicker: "Cultural Wave",
        title: "A Romantic Poet Captivates the Youth",
        prose: "University students recite defiant stanzas in every square, swelling literacy societies and breathing fresh idealism into reform factions.",
        choices: [
            ch("Honor the Poet at Court", "+12 Prestige, +0.012 Lit., +3% Scholars Clout", "“Great verse makes a realm impossible to forget.”",
               eff(-800.0, 0.0, 0.03, -4.0, 12.0, 8.0, 0.0, -0.02, 0.012, 0.16, 0.03, 7, -0.08, 0.0, 0)),
            ch("Quietly Ignore the Vogue", "+2 Auth, +0.004 Lit.", "“Verses fade when the autumn exams arrive.”",
               eff(0.0, 0.0, 0.0, 2.0, 0.0, 0.0, 0.0, 0.0, 0.004, 0.02, 0.0, 7, 0.04, 0.0, 0)),
            ch("Ban the Editions from Schools", "+8 Clergy/Crown Appr., +2% Unrest, -14 Scholars", "“Young minds need steady lessons, not fevered odes.”",
               eff(0.0, 0.0, -0.01, 8.0, -4.0, -4.0, 0.0, 0.02, -0.004, -0.14, -0.02, 7, 0.12, 0.0, 0)),
        ],
    },

    // ======================= LATE / MASS MEDIA, ELECTRIC & MODERN ERA (1865–1936, kinds 34..=45) =======================
    EventTemplate {
        kind: 34, min_year: 1865, max_year: 1936, preferred_ig: 2, highlights_leader: true,
        theme: THEME_GUILDHALL, kicker: "Mass-Media Phenomenon",
        title: "Press Empire Crowns a Populist Firebrand",
        prose: "Million-copy dailies splash dramatic front-page headlines praising a rising party leader, turning minor rally chatter into a nationwide political wave.",
        choices: [
            ch("Welcome Them into the Coalition Talk", "+4.5% Party/IG Clout, Leader +0.18 Loy., +1 Diplo, -4% Unrest", "“Ride the wave before it breaks over the cabinet.”",
               eff(-1200.0, 0.0, 0.04, -6.0, 4.0, 0.0, 0.0, -0.04, 0.0, 0.18, 0.045, 0, -0.10, 0.18, 3)),
            ch("Let the Newspapers Burn Out", "+0.01 Legitimacy, +1.5% IG Clout", "“Tomorrow's scandal always eats today's hero.”",
               eff(0.0, 0.0, 0.01, 2.0, 0.0, 0.0, 0.0, 0.01, 0.0, 0.04, 0.015, 0, 0.0, 0.04, 0)),
            ch("Buy Out the Controlling Syndicate", "-£4,600, -2% IG Clout, +8 Auth, -12 Approval", "“Whoever owns the inkwell edits the century.”",
               eff(-4600.0, 0.0, -0.02, 8.0, -2.0, 0.0, 0.0, 0.02, 0.0, -0.12, -0.02, 0, 0.10, -0.08, 0)),
        ],
    },
    EventTemplate {
        kind: 35, min_year: 1895, max_year: 1936, preferred_ig: 3, highlights_leader: true,
        theme: THEME_OBSERVATORY, kicker: "Broadcast Age",
        title: "First National Broadcast Grips the Nation",
        prose: "Families crowd around glowing receivers as a calm evening voice explains the state's agenda directly to living rooms across the realm.",
        choices: [
            ch("Air Regular Government Addresses", "+0.05 Legitimacy, +10 Auth, Leader +0.14 Loy.", "“Speak to every kitchen table in one breath.”",
               eff(-1600.0, 0.0, 0.05, 10.0, 6.0, 10.0, 0.0, -0.04, 0.005, 0.12, 0.02, 0, 0.0, 0.14, 1)),
            ch("Grant Equal Air-Time to All Parties", "+0.03 Legitimacy, +0.01 Lit., +3% Opp. Clout", "“Open airwaves sharpen every citizen's judgment.”",
               eff(-1200.0, 0.0, 0.03, -4.0, 8.0, 12.0, 0.0, -0.03, 0.01, 0.10, 0.03, 4, 0.08, 0.06, 0)),
            ch("Lease Airwaves to Private Networks", "+£3,800 Inv. Pool, +6 Innovation", "“Keep broadcasts lively, funded, and commercial.”",
               eff(800.0, 3800.0, 0.0, 0.0, 4.0, 6.0, 0.0, 0.0, 0.003, 0.08, 0.015, 1, 0.10, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 36, min_year: 1875, max_year: 1936, preferred_ig: 1, highlights_leader: false,
        theme: THEME_FOUNDRY, kicker: "Monopoly Crisis",
        title: "Crusade Against the Steel Cartels",
        prose: "Investigative reporters reveal secret price-fixing across coal, oil, and steel trusts, squeezing railways and consumers alike.",
        choices: [
            ch("Break Up the Trusts", "+£3,600 Fines, +0.05 Legitimacy, -18 Ind. Appr., -3% Unrest", "“No syndicate stands taller than the law.”",
               eff(3600.0, -1600.0, 0.05, 8.0, 6.0, 0.0, -0.006, -0.03, 0.0, -0.18, -0.03, 2, 0.16, 0.0, 0)),
            ch("Create a Price Commission", "+£1,400, +0.02 Legit., +4 Innovation", "“Steady the rail rates without breaking the mills.”",
               eff(1400.0, 0.0, 0.02, 4.0, 2.0, 4.0, -0.002, -0.01, 0.0, -0.04, 0.0, 2, 0.06, 0.0, 0)),
            ch("Defend Economies of Scale", "+£5,200 Inv. Pool, +3% Ind. Clout, +4% Unrest", "“Giants compete best against foreign empires.”",
               eff(0.0, 5200.0, -0.03, 0.0, 4.0, 8.0, 0.004, 0.04, 0.0, 0.16, 0.03, 2, -0.14, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 37, min_year: 1870, max_year: 1936, preferred_ig: 3, highlights_leader: false,
        theme: THEME_FOUNDRY, kicker: "World Exposition",
        title: "Electric Tower for the World's Fair",
        prose: "Engineers propose illuminating the entire capital skyline with floodlit steel towers and dynamos for the coming World Exposition.",
        choices: [
            ch("Build the Iconic Pavilion", "-£6,400, +28 Prestige, +26 Innovation, +0.04 Legit.", "“Light the sky so every rival sees the future.”",
               eff(-6400.0, 2800.0, 0.04, 0.0, 28.0, 26.0, 0.0, -0.03, 0.008, 0.14, 0.02, 1, 0.10, 0.0, 0)),
            ch("Modest Trade Pavilion", "-£2,400, +12 Prestige, +12 Innovation", "“Focus the spotlight on practical machines.”",
               eff(-2400.0, 1400.0, 0.02, 0.0, 12.0, 12.0, 0.0, -0.01, 0.004, 0.06, 0.01, 1, 0.04, 0.0, 0)),
            ch("Cancel to Fund Infrastructure", "+£1,600 Treasury, -8 Prestige", "“Concrete docks outshine festival lamps.”",
               eff(1600.0, 800.0, 0.0, 2.0, -8.0, 0.0, 0.0, 0.01, 0.0, -0.06, -0.01, 0, 0.04, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 38, min_year: 1870, max_year: 1936, preferred_ig: 2, highlights_leader: true,
        theme: THEME_GUILDHALL, kicker: "Transport Paralysis",
        title: "General Strike Halts the Rail Trunk Lines",
        prose: "Switchmen and stokers lock the depots across major junctions, halting coal, mail, and food trains until wage and safety demands are met.",
        choices: [
            ch("Meet Core Wage Demands", "-£4,800, -7% Unrest, +3.5% Worker Clout, -12 Ind.", "“Get the mail trains moving by dusk.”",
               eff(-4800.0, -1000.0, 0.03, -4.0, 0.0, 0.0, 0.003, -0.07, 0.0, 0.20, 0.035, 1, -0.12, 0.08, 0)),
            ch("Bind Both Sides to Arbitration", "-£1,800, -3% Unrest, +0.02 Legit.", "“Settle iron timetables around a green baize table.”",
               eff(-1800.0, 0.0, 0.02, 4.0, 2.0, 0.0, 0.0, -0.03, 0.0, 0.06, 0.01, 1, 0.02, 0.04, 0)),
            ch("Run Trains Under Military Guard", "+10 Auth, +6% Unrest, -20 Worker Appr., +10 Officer", "“Essential lines answer to the nation alone.”",
               eff(-1200.0, 0.0, -0.04, 10.0, -2.0, 0.0, 0.0, 0.06, 0.0, -0.20, -0.02, 6, 0.10, -0.06, 0)),
        ],
    },
    EventTemplate {
        kind: 39, min_year: 1890, max_year: 1936, preferred_ig: 3, highlights_leader: false,
        theme: THEME_OBSERVATORY, kicker: "Avant-Garde Manifesto",
        title: "Futurist & Constructivist Salon Uproar",
        prose: "Young painters and architects unveil bold geometric posters celebrating steel, speed, and abstraction — outraging traditionalists while electrifying urban youth.",
        choices: [
            ch("Commission Public Posters & Architecture", "-£2,200, +14 Prestige, +18 Innov., +3% Scholars Clout", "“Build the visual language of the coming century.”",
               eff(-2200.0, 1000.0, 0.02, 0.0, 14.0, 18.0, 0.0, -0.01, 0.014, 0.16, 0.03, 0, -0.10, 0.0, 0)),
            ch("Leave the Galleries Alone", "+6 Prestige, +0.006 Lit.", "“Great art never waits for a committee's stamp.”",
               eff(0.0, 0.0, 0.0, 0.0, 6.0, 6.0, 0.0, 0.0, 0.006, 0.06, 0.01, 0, 0.0, 0.0, 0)),
            ch("Condemn the Exhibition", "+12 Conservatives, -14 Scholars, -6 Prestige", "“Preserve classical proportions in the academies.”",
               eff(0.0, 0.0, 0.01, 6.0, -6.0, -6.0, 0.0, 0.01, -0.004, -0.14, -0.02, 0, 0.12, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 40, min_year: 1865, max_year: 1936, preferred_ig: 2, highlights_leader: false,
        theme: THEME_COURT, kicker: "Constitutional Movement",
        title: "Suffrage Parade Before the Chamber",
        prose: "Disciplined columns of citizens march in bright sashes calling for equal ballots and full representation. Foreign press cameras capture every banner.",
        choices: [
            ch("Champion Universal Representation", "+0.05 Legitimacy, +4% Reform Clout, -5% Unrest", "“A wider franchise anchors the republic in bedrock.”",
               eff(-1000.0, 0.0, 0.05, -4.0, 10.0, 6.0, 0.0, -0.05, 0.006, 0.20, 0.04, 0, -0.14, 0.0, 0)),
            ch("Expand Gradually by Tax Tier", "+0.02 Legitimacy, +2% Clout, -2% Unrest", "“Add rungs steadily so the ladder never shakes.”",
               eff(0.0, 0.0, 0.02, 2.0, 3.0, 0.0, 0.0, -0.02, 0.0, 0.08, 0.02, 0, -0.04, 0.0, 0)),
            ch("Hold the Present Franchise", "+10 Auth, +4% Unrest, -14 Approval", "“Tradition safeguards the chamber from passing storms.”",
               eff(0.0, 0.0, -0.03, 10.0, -6.0, 0.0, 0.0, 0.04, 0.0, -0.14, -0.02, 0, 0.12, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 41, min_year: 1873, max_year: 1936, preferred_ig: 1, highlights_leader: false,
        theme: THEME_FOUNDRY, kicker: "Financial Tremor",
        title: "Margin Panic Hits the Stock Exchange",
        prose: "Over-leveraged brokerages dump industrial shares at opening bell. Regional banks request emergency liquidity before queues form outside every branch.",
        choices: [
            ch("Inject Emergency Liquidity", "-£5,800 Treasury, +£5,000 Inv. Pool, -3% Unrest", "“Stop a bank run in the first afternoon.”",
               eff(-5800.0, 5000.0, 0.03, 0.0, 0.0, 0.0, 0.006, -0.03, 0.0, 0.12, 0.02, 2, 0.04, 0.0, 0)),
            ch("Tighten Margin & Audit Banks", "-£1,800, -0.008 Inflation, +0.02 Legit.", "“Flush out bad paper while guarding depositors.”",
               eff(-1800.0, -800.0, 0.02, 6.0, 4.0, 0.0, -0.008, 0.01, 0.0, -0.06, -0.01, 2, 0.08, 0.0, 0)),
            ch("Let Failing Firms Liquidate", "+£1,600, -0.010 Infl., +6% Unrest, -16 Ind.", "“Painful cleansing restores honest valuations.”",
               eff(1600.0, -3600.0, -0.04, 0.0, -4.0, 0.0, -0.010, 0.06, 0.0, -0.16, -0.025, 2, -0.10, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 42, min_year: 1865, max_year: 1936, preferred_ig: 1, highlights_leader: false,
        theme: THEME_FOUNDRY, kicker: "Resource Discovery",
        title: "Black Gold Gushes in the Outer Basin",
        prose: "Surveyors strike pressurized petroleum reserves along the rail frontier, drawing urgent bids from both domestic industrialists and foreign syndicates.",
        choices: [
            ch("Charter a National Fuel Consortium", "-£3,200, +£4,800 Inv. Pool, +14 Innovation, +8 Auth", "“Fuel reserves are sovereignty itself.”",
               eff(-3200.0, 4800.0, 0.03, 8.0, 8.0, 14.0, 0.0, -0.01, 0.0, 0.08, 0.015, 0, 0.04, 0.0, 0)),
            ch("Auction Leases to Highest Bidders", "+£6,800 Treasury, +£2,400 Inv. Pool, +3% Ind. Clout", "“Turn subsoil wealth directly into fleet and roads.”",
               eff(6800.0, 2400.0, 0.0, 0.0, 4.0, 6.0, 0.002, 0.01, 0.0, 0.16, 0.03, 2, -0.06, 0.0, 0)),
            ch("Reserve Fields for Naval Supply", "-£1,800, +14 Officer Appr., +8 Prestige", "“Keep our cruisers independent of foreign ports.”",
               eff(-1800.0, 1200.0, 0.01, 4.0, 8.0, 8.0, 0.0, 0.0, 0.0, -0.06, -0.01, 6, 0.14, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 43, min_year: 1865, max_year: 1936, preferred_ig: 3, highlights_leader: true,
        theme: THEME_COURT, kicker: "Investigative Expose",
        title: "Journalists Expose Ministry Bribery",
        prose: "Evening papers print photographic copies of secret kickbacks paid on military supply contracts, shaking cabinet credibility overnight.",
        choices: [
            ch("Purge the Implicated Ministers", "+0.06 Legit., -3% Unrest, Leader -0.08 Loy., +1 Admin", "“Clean steel beats gilded cover-ups.”",
               eff(1800.0, 0.0, 0.06, 6.0, 6.0, 0.0, 0.0, -0.03, 0.003, 0.10, 0.02, 1, -0.10, -0.08, 1)),
            ch("Open a Full Public Inquiry", "-£1,400, +0.03 Legit., +2% Scholars Clout", "“Let every witness speak under sworn record.”",
               eff(-1400.0, 0.0, 0.03, -2.0, 4.0, 4.0, 0.0, -0.01, 0.004, 0.12, 0.02, 1, -0.06, 0.02, 0)),
            ch("Suppress Further Printing", "-0.06 Legit., +10 Auth, +5% Unrest", "“Protect the ministry while tempers cool.”",
               eff(-1000.0, 0.0, -0.06, 10.0, -8.0, 0.0, 0.0, 0.05, 0.0, -0.14, -0.02, 1, 0.10, 0.06, 0)),
        ],
    },
    EventTemplate {
        kind: 44, min_year: 1900, max_year: 1936, preferred_ig: 1, highlights_leader: false,
        theme: THEME_FOUNDRY, kicker: "Assembly-Line Revolution",
        title: "Moving Assembly Lines Slash Auto Costs",
        prose: "New conveyor factories churn out affordable motorcars and trucks in hours instead of weeks, thrilling consumers while rattling traditional coachbuilders.",
        choices: [
            ch("Subsidize Highway & Plant Expansion", "-£3,200, +£6,400 Inv. Pool, +22 Innovation, +3% Ind.", "“Every paved mile multiplies the factory floor.”",
               eff(-3200.0, 6400.0, 0.02, 0.0, 12.0, 22.0, 0.0, -0.02, 0.0, 0.16, 0.03, 2, -0.04, 0.0, 0)),
            ch("Fund Worker Retraining Schools", "-£2,400, +0.01 Lit., +14 Worker Appr., +10 Innov.", "“Turn carriage joiners into precision machinists.”",
               eff(-2400.0, 1800.0, 0.03, 0.0, 6.0, 10.0, 0.0, -0.03, 0.01, 0.14, 0.02, 1, 0.04, 0.0, 0)),
            ch("Tax Luxury Motorcars", "+£4,200 Treasury, -10 Ind. Appr.", "“Let new boulevards pay for their own asphalt.”",
               eff(4200.0, -1000.0, 0.01, 4.0, 0.0, 0.0, -0.002, -0.01, 0.0, -0.10, -0.015, 2, 0.06, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 45, min_year: 1905, max_year: 1936, preferred_ig: 6, highlights_leader: true,
        theme: THEME_MILITARY, kicker: "Cinema Newsreel Wave",
        title: "Newsreels Glorify the Armed Forces",
        prose: "Packed cinemas cheer flickering footage of maneuvers, cruisers, and aviation stunts, lifting a prominent officer's popularity and drawing recruits to the barracks.",
        choices: [
            ch("Co-Produce Patriotic Reels", "-£1,800, +14 Prestige, +3.5% Officer Clout, Leader +1 Mil", "“Modern morale is projected at twenty-four frames.”",
               eff(-1800.0, 0.0, 0.03, 8.0, 14.0, 6.0, 0.0, -0.02, 0.0, 0.18, 0.035, 3, -0.10, 0.14, 4)),
            ch("Focus Films on Engineering & Relief", "-£1,200, +8 Prestige, +10 Innovation", "“Show bridges built and floods halted alongside parades.”",
               eff(-1200.0, 1000.0, 0.02, 0.0, 8.0, 10.0, 0.0, -0.02, 0.004, 0.06, 0.01, 3, 0.08, 0.04, 0)),
            ch("Allow Anti-War Cinema Clubs", "+0.008 Lit., +2.5% Scholars Clout, -10 Officer Appr.", "“Let the reels show the full ledger of war.”",
               eff(0.0, 0.0, 0.01, -6.0, 2.0, 6.0, 0.0, -0.01, 0.008, -0.10, -0.02, 3, 0.14, -0.04, 0)),
        ],
    },

    // ======================= EXTRA EARLY / BAROQUE & ENLIGHTENMENT (kinds 46..=67) =======================
    EventTemplate {
        kind: 46, min_year: 1667, max_year: 1795, preferred_ig: 1, highlights_leader: false,
        theme: THEME_MARITIME, kicker: "Privateer Charter",
        title: "Corsairs Petition for Letters of Marque",
        prose: "Bold captains along the Atlantic quays offer to harass hostile shipping for a share of captured prizes, warning that refusal sends their crews to rival crowns.",
        choices: [
            ch("Issue Letters of Marque", "+£3,400 Treasury, +6 Prestige, +2% Merchants, -6 Diplo/Nobles", "“Unpaid sails can guard wide seas.”",
               eff(3400.0, 1200.0, 0.0, -2.0, 6.0, 0.0, 0.0, 0.01, 0.0, 0.14, 0.02, 0, -0.06, 0.0, 0)),
            ch("Hire Captains into the Navy", "-£2,600, +10 Officer Appr., +8 Prestige", "“Better disciplined guns than reckless prizes.”",
               eff(-2600.0, 0.0, 0.02, 6.0, 8.0, 4.0, 0.0, -0.01, 0.0, -0.04, 0.0, 6, 0.10, 0.0, 0)),
            ch("Forbid Privateering", "+0.03 Legitimacy, -10 Merchant Appr.", "“Lawful commerce outlasts stolen hulls.”",
               eff(0.0, 0.0, 0.03, 4.0, 2.0, 0.0, 0.0, -0.01, 0.0, -0.10, -0.015, 3, 0.08, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 47, min_year: 1667, max_year: 1805, preferred_ig: 4, highlights_leader: false,
        theme: THEME_FOUNDRY, kicker: "Canal Engineering",
        title: "Lock Gates Proposed on the Main River",
        prose: "Surveyors bring parchment elevations for stone river locks connecting upland timber districts directly to export ports.",
        choices: [
            ch("Finance the Grand Canal", "-£4,600, +£4,800 Inv. Pool, +14 Innovation, +8 Prestige", "“Waterway barges move ten carts with one mule.”",
               eff(-4600.0, 4800.0, 0.02, 4.0, 8.0, 14.0, 0.0, -0.02, 0.0, 0.12, 0.02, 5, 0.06, 0.0, 0)),
            ch("Grant Toll-Bridge Syndicate", "+£3,400 Inv. Pool, +6 Innovation, -6 Peasant Appr.", "“Private spades cut deeper channels.”",
               eff(0.0, 3400.0, 0.0, 0.0, 4.0, 6.0, 0.0, 0.01, 0.0, 0.08, 0.015, 5, -0.06, 0.0, 0)),
            ch("Delay Until Harvest Returns", "+£1,000 Treasury, -4 Prestige", "“Hold the bullion until autumn ledgers close.”",
               eff(1000.0, 0.0, 0.0, 2.0, -4.0, 0.0, 0.0, 0.0, 0.0, -0.06, -0.01, 0, 0.04, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 48, min_year: 1667, max_year: 1795, preferred_ig: 6, highlights_leader: false,
        theme: THEME_MILITARY, kicker: "Fortress Geometry",
        title: "Engineer Proposes Star-Bastion Citadel",
        prose: "A master military architect displays angled glacis plans designed to deflect mortar barrages across the vulnerable frontier pass.",
        choices: [
            ch("Construct Full Star Citadel", "-£5,000, +14 Officer Appr., +10 Prestige, +10 Innovation", "“Low brick walls defeat tall vanity.”",
               eff(-5000.0, 0.0, 0.02, 8.0, 10.0, 10.0, 0.0, -0.01, 0.0, 0.14, 0.025, 3, -0.06, 0.0, 0)),
            ch("Reinforce Only Outer Gatehouses", "-£2,100, +6 Officer Appr., +4 Innovation", "“Sound ramparts without mortgaging the fleet.”",
               eff(-2100.0, 0.0, 0.01, 3.0, 4.0, 4.0, 0.0, 0.0, 0.0, 0.06, 0.01, 3, 0.0, 0.0, 0)),
            ch("Invest Instead in Field Artillery", "-£1,800, +£1,200 Inv. Pool, +6 Innovation", "“Mobile bronze outfights stationary stone.”",
               eff(-1800.0, 1200.0, 0.0, 0.0, 4.0, 6.0, 0.0, 0.0, 0.0, 0.02, 0.01, 1, 0.06, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 49, min_year: 1667, max_year: 1790, preferred_ig: 7, highlights_leader: false,
        theme: THEME_COURT, kicker: "Judicial Enlightenment",
        title: "Backlash Against Witchcraft Prosecutions",
        prose: "Town magistrates in the upland shires demand royal writs halting witch-hunting panic after rival families accuse one another during a harsh winter.",
        choices: [
            ch("Abolish Trials by Royal Edict", "+0.04 Legitimacy, +0.01 Lit., +14 Scholars, -12 Clergy", "“Superstition fills no barn and burns good hands.”",
               eff(0.0, 0.0, 0.04, 6.0, 6.0, 12.0, 0.0, -0.04, 0.01, -0.12, -0.02, 3, 0.14, 0.0, 0)),
            ch("Require High-Court Review", "+0.02 Legit., -2% Unrest, +4 Scholars", "“Strict evidence cools local vendettas.”",
               eff(-600.0, 0.0, 0.02, 4.0, 2.0, 4.0, 0.0, -0.02, 0.004, -0.02, 0.0, 3, 0.06, 0.0, 0)),
            ch("Defer to Parish Tribunals", "+10 Clergy Appr., +3% Unrest, -10 Scholars", "“Leave village discipline to local elders.”",
               eff(0.0, 0.0, -0.02, 2.0, -4.0, -4.0, 0.0, 0.03, -0.004, 0.10, 0.015, 3, -0.10, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 50, min_year: 1667, max_year: 1805, preferred_ig: 3, highlights_leader: false,
        theme: THEME_OBSERVATORY, kicker: "Scientific Transition",
        title: "Court Alchemists Turn to Experimental Chemistry",
        prose: "Glassblowers and apothecaries in the royal laboratory propose abandoning gold-transmutation quests in favor of reproducible metallurgy and acid assays.",
        choices: [
            ch("Fund the New Assay Laboratory", "-£2,400, +24 Innovation, +£1,600 Inv. Pool, +2% Scholars", "“Better cannon bronze than phantom gold.”",
               eff(-2400.0, 1600.0, 0.01, 0.0, 6.0, 24.0, 0.0, 0.0, 0.006, 0.14, 0.02, 7, -0.06, 0.0, 0)),
            ch("Support Metallurgy Only", "-£1,200, +12 Innovation, +6 Officer Appr.", "“Practical furnaces earn their charcoal.”",
               eff(-1200.0, 800.0, 0.0, 2.0, 3.0, 12.0, 0.0, 0.0, 0.002, 0.04, 0.01, 6, 0.06, 0.0, 0)),
            ch("Dismiss the Lab as Costly Curiosity", "+£1,400 Treasury, -8 Innovation", "“Keep bullion in the chest, not glass retorts.”",
               eff(1400.0, 0.0, 0.0, 0.0, -2.0, -8.0, 0.0, 0.0, 0.0, -0.08, -0.015, 0, 0.04, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 51, min_year: 1667, max_year: 1815, preferred_ig: 3, highlights_leader: false,
        theme: THEME_MARITIME, kicker: "Navigation Prize",
        title: "Longitude Clock Prize Announced",
        prose: "Mariners lose vessels each year to miscalculated longitude. Astronomers and brass clockmakers request a royal purse for a sea-going chronometer.",
        choices: [
            ch("Post the Grand Longitude Prize", "-£2,800, +20 Innovation, +14 Prestige, +10 Merchants", "“Every saved hull repays the medal tenfold.”",
               eff(-2800.0, 1400.0, 0.02, 0.0, 14.0, 20.0, 0.0, 0.0, 0.006, 0.14, 0.02, 1, 0.10, 0.0, 0)),
            ch("Share Costs with Guilds", "-£1,200, +10 Innovation, +6 Prestige", "“Merchants share the oceans; share the prize.”",
               eff(-1200.0, 800.0, 0.01, 0.0, 6.0, 10.0, 0.0, 0.0, 0.003, 0.06, 0.01, 1, 0.06, 0.0, 0)),
            ch("Buy Foreign Charts Instead", "-£900, +4 Innovation, -4 Prestige", "“Let rival academies pay for the failures.”",
               eff(-900.0, 0.0, 0.0, 0.0, -4.0, 4.0, 0.0, 0.0, 0.0, -0.06, -0.01, 1, 0.02, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 52, min_year: 1667, max_year: 1800, preferred_ig: 1, highlights_leader: false,
        theme: THEME_MARITIME, kicker: "Quarantine Lazaretto",
        title: "Plague Ship Anchors Outside the Harbor",
        prose: "Watchtowers fly the yellow pennant as a spice galley arrives with sick sailors aboard. Importers beg for rapid unloading while physicians insist on forty days at anchor.",
        choices: [
            ch("Enforce Strict 40-Day Quarantine", "-£1,600, -5% Unrest, +0.03 Legit., -10 Merchants", "“A delayed cargo beats a silent capital.”",
               eff(-1600.0, -800.0, 0.03, 8.0, 4.0, 0.0, 0.0, -0.05, 0.0, -0.10, -0.01, 5, 0.12, 0.0, 0)),
            ch("Inspect & Transfer Dry Goods", "-£800, +£1,400 Inv. Pool, +1% Unrest", "“Wash the timber, keep the spices moving.”",
               eff(-800.0, 1400.0, 0.0, 2.0, 0.0, 0.0, 0.0, 0.01, 0.0, 0.04, 0.01, 5, -0.02, 0.0, 0)),
            ch("Burn the Infected Hull & Compensate", "-£3,200, -6% Unrest, +8 Prestige", "“Decisive ash earns every port's trust.”",
               eff(-3200.0, 0.0, 0.04, 4.0, 8.0, 0.0, 0.0, -0.06, 0.0, 0.04, 0.0, 3, 0.08, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 53, min_year: 1667, max_year: 1800, preferred_ig: 0, highlights_leader: true,
        theme: THEME_COURT, kicker: "Diplomatic Indiscretion",
        title: "Ambassador's Coded Letters Leaked",
        prose: "A courier robbed at an inn loses diplomatic pouches praising foreign ministers while mocking domestic peers. Salons erupt in whispered duels.",
        choices: [
            ch("Recall & Reassign Quietly", "+0.03 Legit., +4 Prestige, Leader +0.08 Loy.", "“Silence mends treaties faster than apologies.”",
               eff(-800.0, 0.0, 0.03, 4.0, 4.0, 0.0, 0.0, -0.01, 0.0, -0.04, -0.01, 3, 0.06, 0.08, 3)),
            ch("Deny Authenticity Publicly", "+8 Auth, -4 Prestige, +8 Nobles", "“Any forge can copy wax and cipher.”",
               eff(0.0, 0.0, 0.0, 8.0, -4.0, 0.0, 0.0, 0.01, 0.0, 0.08, 0.015, 3, -0.06, 0.0, 0)),
            ch("Dismiss the Envoy & Reform Cipher Office", "-£1,800, +10 Innovation, +6 Prestige", "“Upgrade the seals before sending another pouch.”",
               eff(-1800.0, 0.0, 0.02, 4.0, 6.0, 10.0, 0.0, -0.01, 0.0, -0.08, -0.015, 3, 0.10, -0.04, 0)),
        ],
    },
    EventTemplate {
        kind: 54, min_year: 1667, max_year: 1815, preferred_ig: 6, highlights_leader: false,
        theme: THEME_MILITARY, kicker: "Impressment Riots",
        title: "Dockyard Brawl Against Press Gangs",
        prose: "Sailors and tavern keepers stone naval recruiting patrols attempting to drag merchant mariners aboard outbound warships.",
        choices: [
            ch("Switch to Paid Naval Bounties", "-£3,200, -5% Unrest, +12 Merchants, +6 Officer", "“Silver draws volunteers who do not desert.”",
               eff(-3200.0, 0.0, 0.03, 0.0, 4.0, 0.0, 0.0, -0.05, 0.0, 0.06, 0.01, 1, 0.12, 0.0, 0)),
            ch("Limit Pressing to Unlicensed Vagabonds", "+4 Auth, -2% Unrest, +4 Officer", "“Spare the merchant guilds' trained hands.”",
               eff(0.0, 0.0, 0.01, 4.0, 0.0, 0.0, 0.0, -0.02, 0.0, 0.04, 0.01, 1, 0.04, 0.0, 0)),
            ch("Back the Admirals' Warrants", "+10 Auth, +5% Unrest, +12 Officer, -12 Merchants", "“Fleets wait for no tavern debate.”",
               eff(0.0, 0.0, -0.03, 10.0, -2.0, 0.0, 0.0, 0.05, 0.0, 0.12, 0.02, 1, -0.12, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 55, min_year: 1667, max_year: 1815, preferred_ig: 5, highlights_leader: false,
        theme: THEME_AGRARIAN, kicker: "Agronomy Reform",
        title: "Clover & Turnip Crop-Rotation Debate",
        prose: "Gentleman farmers demonstrate four-field rotation that doubles winter fodder, yet traditional village councils fear losing fallow grazing rights.",
        choices: [
            ch("Fund Demonstration Estates", "-£2,200, +£3,400 Inv. Pool, +14 Innovation, +2% Peasant", "“Let abundant barns convince skeptics.”",
               eff(-2200.0, 3400.0, 0.02, 0.0, 4.0, 14.0, -0.002, -0.03, 0.004, 0.10, 0.02, 0, 0.06, 0.0, 0)),
            ch("Distribute Free Seed Manuals", "-£900, +0.008 Lit., +6 Innovation", "“Teach the parish clerk to sketch new furrows.”",
               eff(-900.0, 1000.0, 0.01, 0.0, 2.0, 6.0, 0.0, -0.01, 0.008, 0.06, 0.01, 0, 0.02, 0.0, 0)),
            ch("Leave Rotation to Village Custom", "+4 Peasant Appr., -4 Innovation", "“Never command a plow you have not pushed.”",
               eff(0.0, 0.0, 0.01, 0.0, -2.0, -4.0, 0.0, -0.01, 0.0, 0.04, 0.0, 0, -0.02, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 56, min_year: 1667, max_year: 1810, preferred_ig: 1, highlights_leader: false,
        theme: THEME_COURT, kicker: "Currency Crisis",
        title: "Clipped Coins Flood the Market Stalls",
        prose: "Bakers refuse worn silver pieces pared around the edges, stalling wages and sparking shouts at the moneychangers' benches.",
        choices: [
            ch("Launch Full Royal Recoinage", "-£3,600, -0.012 Inflation, +0.04 Legit., +10 Merchants", "“Milled rims end every thumb on the scale.”",
               eff(-3600.0, 1600.0, 0.04, 4.0, 8.0, 4.0, -0.012, -0.04, 0.0, 0.10, 0.02, 4, 0.08, 0.0, 0)),
            ch("Hang Clipping Rings Only", "+£1,400 Seized, +8 Auth, -0.004 Infl.", "“Make examples in the square and keep minting quiet.”",
               eff(1400.0, 0.0, 0.01, 8.0, 0.0, 0.0, -0.004, 0.01, 0.0, -0.02, 0.0, 4, 0.04, 0.0, 0)),
            ch("Accept Coins by Raw Weight", "+£800 Inv. Pool, +0.005 Infl., -6 Peasant", "“Scales tell truth faster than dies.”",
               eff(0.0, 800.0, -0.01, 0.0, -2.0, 0.0, 0.005, 0.02, 0.0, -0.06, -0.01, 5, -0.06, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 57, min_year: 1667, max_year: 1805, preferred_ig: 0, highlights_leader: true,
        theme: THEME_COURT, kicker: "Aristocratic Honor",
        title: "Illegal Dawn Duel Claims a Deputy",
        prose: "A young peer kills a treasury clerk in a misty park duel over a satirical pamphlet. Both noble houses and town burghers demand justice.",
        choices: [
            ch("Enforce the Anti-Dueling Ban", "+0.04 Legitimacy, +8 Auth, -14 Nobles, Leader +0.08 Loy.", "“Private swords cannot overrule public courts.”",
               eff(0.0, 0.0, 0.04, 8.0, 2.0, 0.0, 0.0, -0.02, 0.0, -0.14, -0.02, 4, 0.14, 0.08, 1)),
            ch("Exile the Peer Quietly", "+0.01 Legit., -4 Nobles", "“Cool two proud families across an ocean.”",
               eff(0.0, 0.0, 0.01, 2.0, 0.0, 0.0, 0.0, 0.0, 0.0, -0.04, 0.0, 4, 0.02, 0.0, 0)),
            ch("Grant a Pardon of Honor", "+14 Nobles, -0.04 Legit., +3% Unrest", "“Bloodline privilege softens the magistrate's pen.”",
               eff(0.0, 0.0, -0.04, -4.0, -4.0, 0.0, 0.0, 0.03, 0.0, 0.14, 0.025, 4, -0.12, -0.04, 0)),
        ],
    },
    EventTemplate {
        kind: 58, min_year: 1667, max_year: 1795, preferred_ig: 1, highlights_leader: false,
        theme: THEME_MARITIME, kicker: "Speculative Mania",
        title: "Tulip & Rare Spice Bulb Craze",
        prose: "Brokers in waterfront taverns mortgage houses to trade futures on exotic bulbs and nutmeg cargoes. Prices double every fortnight.",
        choices: [
            ch("Burst the Bubble with Margin Rules", "-0.008 Infl., +0.03 Legit., -10 Merchants", "“Prick a fever before the bank vaults catch it.”",
               eff(800.0, -1400.0, 0.03, 6.0, 2.0, 0.0, -0.008, 0.01, 0.0, -0.10, -0.015, 0, 0.08, 0.0, 0)),
            ch("Tax Speculative Contracts", "+£3,800 Treasury, +0.004 Infl.", "“Harvest silver from fools' contracts.”",
               eff(3800.0, 0.0, 0.0, 2.0, 0.0, 0.0, 0.004, 0.0, 0.0, -0.04, 0.0, 0, 0.02, 0.0, 0)),
            ch("Let the Craze Run Wild", "+£5,400 Inv. Pool, +0.014 Infl., +2% Unrest", "“Fortune smiles on the boldest exchange.”",
               eff(0.0, 5400.0, -0.02, 0.0, 0.0, 0.0, 0.014, 0.02, 0.0, 0.14, 0.025, 5, -0.06, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 59, min_year: 1667, max_year: 1810, preferred_ig: 4, highlights_leader: false,
        theme: THEME_GUILDHALL, kicker: "Apprentices' Charter",
        title: "Journeymen Demand Shorter Guild Terms",
        prose: "Young blacksmiths and cabinetmakers petition to shorten seven-year unpaid apprenticeships to four, threatening to depart for rival free cities.",
        choices: [
            ch("Shorten Terms to Four Years", "+£2,200 Inv. Pool, +8 Innovation, +14 Artisans, -10 Masters", "“More masters mean richer workshops.”",
               eff(0.0, 2200.0, 0.02, 0.0, 2.0, 8.0, 0.0, -0.03, 0.004, 0.14, 0.025, 0, -0.10, 0.0, 0)),
            ch("Set Optional Exam for Early Entry", "+6 Innovation, +0.004 Lit., +6 Artisans", "“Let skill, not years, unlock the bench.”",
               eff(-400.0, 800.0, 0.01, 0.0, 2.0, 6.0, 0.0, -0.01, 0.004, 0.06, 0.01, 0, 0.0, 0.0, 0)),
            ch("Protect Seven-Year Guild Custom", "+10 Nobles/Masters, -10 Artisans, -4 Innov.", "“Perfection takes seven winters at the anvil.”",
               eff(0.0, 0.0, 0.0, 4.0, -2.0, -4.0, 0.0, 0.02, 0.0, -0.10, -0.015, 0, 0.10, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 60, min_year: 1667, max_year: 1825, preferred_ig: 7, highlights_leader: false,
        theme: THEME_OBSERVATORY, kicker: "Parish Schooling",
        title: "Dispute Over Secular vs. Parish Schools",
        prose: "Municipal clerks want Latin-and-arithmetic day schools funded by town tolls; parish priests insist moral instruction belongs inside church halls.",
        choices: [
            ch("Build Secular Town Schools", "-£2,800, +0.016 Lit., +14 Innovation, -14 Clergy", "“Arithmetic builds fleets and honest ledgers.”",
               eff(-2800.0, 0.0, 0.02, 0.0, 4.0, 14.0, 0.0, -0.02, 0.016, -0.14, -0.025, 3, 0.16, 0.0, 0)),
            ch("Co-Manage Mixed Curricula", "-£1,600, +0.009 Lit., +6 Clergy, +6 Scholars", "“Share the blackboard and calm the square.”",
               eff(-1600.0, 0.0, 0.02, 0.0, 2.0, 6.0, 0.0, -0.02, 0.009, 0.06, 0.0, 3, 0.06, 0.0, 0)),
            ch("Subsidize Parish Halls Only", "-£1,200, +14 Clergy, +0.005 Lit., -10 Scholars", "“Steadfast faith anchors the provinces.”",
               eff(-1200.0, 0.0, 0.01, 4.0, 0.0, 0.0, 0.0, -0.01, 0.005, 0.14, 0.025, 3, -0.10, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 61, min_year: 1667, max_year: 1810, preferred_ig: 5, highlights_leader: false,
        theme: THEME_AGRARIAN, kicker: "Salt Monopoly",
        title: "Riots at the Provincial Salt Warehouse",
        prose: "Fishermen and herders break the doors of a royal salt depot, outraged by a steep preservation-salt surcharge ahead of winter curing.",
        choices: [
            ch("Halve Salt Duty Immediately", "-£2,800 Treasury, -6% Unrest, +16 Peasants", "“Nobody hoards salt except a panicked realm.”",
               eff(-2800.0, 0.0, 0.03, 0.0, 0.0, 0.0, -0.002, -0.06, 0.0, 0.16, 0.025, 0, -0.06, 0.0, 0)),
            ch("Exempt Fisheries Only", "-£1,200, -2% Unrest, +8 Merchants", "“Keep the salted cod barrels moving.”",
               eff(-1200.0, 800.0, 0.01, 2.0, 0.0, 0.0, 0.0, -0.02, 0.0, 0.04, 0.0, 1, 0.08, 0.0, 0)),
            ch("Garrison the Salt Depots", "+£2,200 Treasury, +6% Unrest, +8 Auth", "“Yield once to riots and every toll falls.”",
               eff(2200.0, 0.0, -0.03, 8.0, 0.0, 0.0, 0.0, 0.06, 0.0, -0.16, -0.02, 6, 0.08, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 62, min_year: 1667, max_year: 1820, preferred_ig: 3, highlights_leader: false,
        theme: THEME_OBSERVATORY, kicker: "Royal Atlas Project",
        title: "Surveyors Offer a Triangulated Realm Map",
        prose: "Geographers request iron chains and brass theodolites to triangulate every hill, border marker, and road crossing across the kingdom.",
        choices: [
            ch("Commission the National Survey", "-£3,200, +18 Innovation, +10 Auth, +8 Prestige", "“Know every acre you govern and tax.”",
               eff(-3200.0, 1200.0, 0.02, 10.0, 8.0, 18.0, 0.0, 0.0, 0.005, 0.12, 0.02, 0, -0.06, 0.0, 0)),
            ch("Map Frontier Passes First", "-£1,400, +8 Innovation, +8 Officer Appr.", "“Start with the valleys armies march through.”",
               eff(-1400.0, 0.0, 0.0, 4.0, 4.0, 8.0, 0.0, 0.0, 0.0, 0.02, 0.0, 6, 0.08, 0.0, 0)),
            ch("Keep Local Parish Sketches", "+£1,000 Treasury, -4 Nobles Anxiety", "“Rough boundaries keep old bargains sleeping.”",
               eff(1000.0, 0.0, 0.0, -2.0, -2.0, -2.0, 0.0, 0.0, 0.0, -0.06, -0.01, 0, 0.06, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 63, min_year: 1667, max_year: 1815, preferred_ig: 0, highlights_leader: false,
        theme: THEME_COURT, kicker: "Court Etiquette",
        title: "Ceremonial Precedence Spat Among Envoys",
        prose: "Two rival ambassadors nearly overturn carriage horses vying for first entry to the gala banquet. Foreign gazettes await your ruling.",
        choices: [
            ch("Decree Rotating Alphabetical Order", "+8 Prestige, +0.02 Legit., +4 Scholars", "“Graceful symmetry humbles every peacock.”",
               eff(0.0, 0.0, 0.02, 4.0, 8.0, 0.0, 0.0, 0.0, 0.0, 0.04, 0.0, 3, 0.06, 0.0, 0)),
            ch("Host a Lavish Reconciliation Feast", "-£2,200, +12 Prestige, +8 Nobles", "“Champagne washes away carriage scratches.”",
               eff(-2200.0, 0.0, 0.02, 0.0, 12.0, 0.0, 0.0, -0.01, 0.0, 0.08, 0.015, 0, 0.04, 0.0, 0)),
            ch("Ignore the Squabble", "-6 Prestige, +4 Auth", "“Real strength ignores velvet precedence.”",
               eff(0.0, 0.0, 0.0, 4.0, -6.0, 0.0, 0.0, 0.0, 0.0, -0.04, 0.0, 0, -0.02, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 64, min_year: 1667, max_year: 1815, preferred_ig: 1, highlights_leader: false,
        theme: THEME_MARITIME, kicker: "Marine Insurance",
        title: "Coffeehouse Underwriters Form Maritime Exchange",
        prose: "Shipowners pool risk at a bustling waterfront coffeehouse, proposing official recognition for standardized cargo-loss insurance policies.",
        choices: [
            ch("Charter the Maritime Exchange", "+£4,200 Inv. Pool, +8 Innovation, +2.5% Merchants", "“Insured hulls sail farther through winter gales.”",
               eff(-600.0, 4200.0, 0.01, 0.0, 6.0, 8.0, 0.0, 0.0, 0.0, 0.14, 0.025, 0, -0.02, 0.0, 0)),
            ch("Collect Stamp Tax on Policies", "+£2,600 Treasury, +£1,400 Inv. Pool", "“Every safe voyage stamps a coin for the vault.”",
               eff(2600.0, 1400.0, 0.0, 2.0, 2.0, 0.0, 0.0, 0.0, 0.0, 0.02, 0.0, 0, 0.02, 0.0, 0)),
            ch("Reject Speculative Wagers", "+6 Clergy Appr., -12 Merchants", "“Gambling on storms tempts fate itself.”",
               eff(0.0, -800.0, 0.0, 2.0, -2.0, 0.0, 0.0, 0.0, 0.0, -0.12, -0.02, 7, 0.08, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 65, min_year: 1667, max_year: 1815, preferred_ig: 4, highlights_leader: false,
        theme: THEME_GUILDHALL, kicker: "Fire Disaster",
        title: "Great Wharf Fire Consumes Warehouse Row",
        prose: "Flames sparked by tar barrels roar along three blocks of timber warehouses before bucket brigades contain the embers.",
        choices: [
            ch("Rebuild in Stone & Form Fire Watch", "-£4,200, +£2,400 Inv. Pool, +8 Innovation, -4% Unrest", "“Brick walls cheat the next windstorm.”",
               eff(-4200.0, 2400.0, 0.03, 4.0, 6.0, 8.0, 0.0, -0.04, 0.0, 0.12, 0.02, 0, 0.04, 0.0, 0)),
            ch("Offer Low-Interest Timber Loans", "-£1,800, +£1,600 Inv. Pool, -1% Unrest", "“Get crates back under roofs by spring.”",
               eff(-1800.0, 1600.0, 0.01, 0.0, 0.0, 0.0, 0.0, -0.01, 0.0, 0.04, 0.0, 1, 0.06, 0.0, 0)),
            ch("Leave Rebuilding to Owners", "+£800 Treasury, +4% Unrest, -12 Artisans", "“The realm cannot insure every candle in town.”",
               eff(800.0, -1600.0, -0.03, 0.0, -4.0, 0.0, 0.0, 0.04, 0.0, -0.12, -0.015, 1, -0.08, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 66, min_year: 1667, max_year: 1825, preferred_ig: 0, highlights_leader: true,
        theme: THEME_COURT, kicker: "Salons & Satire",
        title: "Playwright Lampoons the Prime Minister",
        prose: "A sold-out comedy features a thinly disguised minister tripping over tax scrolls. The audience roars while loyal aides press for a closure.",
        choices: [
            ch("Laugh Along & Attend Opening Night", "+8 Prestige, +0.03 Legit., Leader +0.10 Loy.", "“A statesman who laughs disarms every quill.”",
               eff(-400.0, 0.0, 0.03, -2.0, 8.0, 4.0, 0.0, -0.03, 0.004, 0.06, 0.01, 3, 0.12, 0.10, 3)),
            ch("Trim the Sharpest Act Quietly", "+2 Auth, -2 Prestige", "“Preserve the comedy, dull the knife.”",
               eff(0.0, 0.0, 0.0, 2.0, -2.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 3, -0.04, 0.0, 0)),
            ch("Shutter the Playhouse", "+8 Auth, +3% Unrest, -12 Scholars", "“Respect dies faster under applause than silence.”",
               eff(0.0, 0.0, -0.02, 8.0, -4.0, 0.0, 0.0, 0.03, 0.0, 0.08, 0.01, 3, -0.12, -0.04, 0)),
        ],
    },
    EventTemplate {
        kind: 67, min_year: 1667, max_year: 1820, preferred_ig: 5, highlights_leader: false,
        theme: THEME_AGRARIAN, kicker: "Forestry Law",
        title: "Timber Shortage Threatens Naval Yards",
        prose: "Shipwrights warn that centuries of firewood cutting have emptied royal oak groves needed for curved ship knees and masts.",
        choices: [
            ch("Plant Royal Oak Reserves", "-£2,400, +10 Innovation, +8 Officer Appr., -6 Peasant", "“Plant today for frigates launched in 1760.”",
               eff(-2400.0, 1200.0, 0.02, 4.0, 4.0, 10.0, 0.0, 0.01, 0.0, -0.06, -0.01, 6, 0.08, 0.0, 0)),
            ch("Import Baltic Pine & Oak", "-£1,800, +£1,600 Inv. Pool, +8 Merchants", "“Foreign forests spare our own hills.”",
               eff(-1800.0, 1600.0, 0.0, 0.0, 2.0, 0.0, 0.0, -0.01, 0.0, 0.04, 0.0, 1, 0.08, 0.0, 0)),
            ch("Restrict Village Firewood Gathering", "+£800, +5% Unrest, -14 Peasants", "“Hearthsmoke yields to warship ribs.”",
               eff(800.0, 0.0, -0.02, 6.0, 0.0, 0.0, 0.0, 0.05, 0.0, -0.14, -0.015, 6, 0.10, 0.0, 0)),
        ],
    },

    // ======================= EXTRA MID / STEAM, LIBERAL & NATIONAL ERA (kinds 68..=89) =======================
    EventTemplate {
        kind: 68, min_year: 1790, max_year: 1936, preferred_ig: 4, highlights_leader: false,
        theme: THEME_FOUNDRY, kicker: "Urban Illumination",
        title: "Gaslight Lamps Proposed for Grand Boulevards",
        prose: "Coal-gas engineers offer to replace dim oil lanterns with glowing iron streetlamps, promising safer nights and busy evening shops.",
        choices: [
            ch("Light the Entire Capital", "-£3,600, +12 Prestige, +12 Innovation, -3% Unrest", "“Nighttime shrinks beneath steady amber light.”",
               eff(-3600.0, 2000.0, 0.02, 4.0, 12.0, 12.0, 0.0, -0.03, 0.004, 0.12, 0.02, 0, 0.04, 0.0, 0)),
            ch("Charter a Private Gasworks", "+£3,400 Inv. Pool, +6 Innovation, +6 Merchants", "“Let shopkeepers pay for brighter fronts.”",
               eff(0.0, 3400.0, 0.01, 0.0, 5.0, 6.0, 0.0, -0.01, 0.0, 0.08, 0.015, 1, 0.08, 0.0, 0)),
            ch("Keep Oil Lanterns for Now", "+£1,000 Treasury, -4 Prestige", "“Tallow works well enough after curfew.”",
               eff(1000.0, 0.0, 0.0, 2.0, -4.0, 0.0, 0.0, 0.0, 0.0, -0.04, 0.0, 0, 0.02, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 69, min_year: 1800, max_year: 1885, preferred_ig: 2, highlights_leader: false,
        theme: THEME_GUILDHALL, kicker: "Machine Wreckers",
        title: "Displaced Weavers Smash Power Looms",
        prose: "Night raiders wielding sledgehammers shatter dozens of steam looms after mechanized mills halve piece-work wages across the valley.",
        choices: [
            ch("Fund Retraining & Severance", "-£3,800, -6% Unrest, +16 Workers, +6 Innovation", "“Soften the gear shift before anger snaps the axle.”",
               eff(-3800.0, 800.0, 0.03, 0.0, 2.0, 6.0, 0.0, -0.06, 0.006, 0.16, 0.025, 1, -0.04, 0.0, 0)),
            ch("Arrest Wreckers, Cap Hours", "-£1,000, -2% Unrest, +4 Auth, +4 Ind.", "“Protect iron frames and tired hands together.”",
               eff(-1000.0, 600.0, 0.01, 4.0, 0.0, 2.0, 0.0, -0.02, 0.0, 0.02, 0.0, 1, 0.04, 0.0, 0)),
            ch("Deploy Infantry to Guard Mills", "+10 Auth, +6% Unrest, +14 Ind., -18 Workers", "“Progress marches behind bayonets if it must.”",
               eff(-600.0, 2000.0, -0.04, 10.0, -2.0, 8.0, 0.0, 0.06, 0.0, -0.18, -0.02, 1, 0.14, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 70, min_year: 1825, max_year: 1936, preferred_ig: 3, highlights_leader: false,
        theme: THEME_OBSERVATORY, kicker: "Postal Revolution",
        title: "Adhesive Penny Post Stamps Proposed",
        prose: "Reformers propose replacing complex distance-based mail fees with one flat prepaid stamp affordable for every clerk, soldier, and farmer.",
        choices: [
            ch("Launch Flat Penny Post", "-£2,400, +0.014 Lit., +10 Innovation, +8 Prestige", "“Cheap letters knit scattered towns into one realm.”",
               eff(-2400.0, 1400.0, 0.03, 2.0, 8.0, 10.0, 0.0, -0.03, 0.014, 0.14, 0.025, 1, 0.06, 0.0, 0)),
            ch("Discount Official Business Mail", "-£1,000, +£1,600 Inv. Pool, +4 Innovation", "“Speed invoices before personal gossip.”",
               eff(-1000.0, 1600.0, 0.0, 2.0, 2.0, 4.0, 0.0, 0.0, 0.004, 0.06, 0.01, 1, 0.08, 0.0, 0)),
            ch("Keep Distance-Based Tolls", "+£1,800 Treasury, -4 Scholars", "“Post horses charge by the mile.”",
               eff(1800.0, 0.0, 0.0, 2.0, -2.0, 0.0, 0.0, 0.0, 0.0, -0.06, -0.01, 0, 0.04, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 71, min_year: 1815, max_year: 1895, preferred_ig: 1, highlights_leader: false,
        theme: THEME_MARITIME, kicker: "River Race",
        title: "Steamboat Companies Stage Dangerous Race",
        prose: "Rival paddle-wheel captains tie down safety valves to race along the main river while crowds bet fortunes on the docks.",
        choices: [
            ch("Enact Boiler Safety Inspections", "-£1,600, +0.02 Legit., +8 Innovation, -8 Merchants", "“Iron tubes fail quietly until they roar.”",
               eff(-1600.0, 0.0, 0.02, 6.0, 4.0, 8.0, 0.0, -0.02, 0.0, -0.08, -0.01, 2, 0.10, 0.0, 0)),
            ch("Regulate Speed Only Near Piers", "+£1,200 Inv. Pool, +4 Prestige", "“Let boilers compete where banks are wide.”",
               eff(0.0, 1200.0, 0.0, 0.0, 4.0, 2.0, 0.0, 0.0, 0.0, 0.06, 0.01, 2, 0.0, 0.0, 0)),
            ch("Celebrate the Winning Captain", "+£2,200 Inv. Pool, +10 Prestige, +2% Unrest", "“Speed thrills the century.”",
               eff(0.0, 2200.0, -0.01, 0.0, 10.0, 4.0, 0.0, 0.02, 0.0, 0.12, 0.02, 2, -0.08, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 72, min_year: 1825, max_year: 1936, preferred_ig: 2, highlights_leader: false,
        theme: THEME_FOUNDRY, kicker: "Railway Navvies",
        title: "Tunnel-Cutters Walk Out on the Rail Line",
        prose: "Thousands of pick-and-shovel workers stop digging a key mountain bore, citing unpaid scrip wages and frequent blasting collapses.",
        choices: [
            ch("Mandate Cash Pay & Timber Shoring", "-£3,200, -5% Unrest, +16 Workers, +4 Innov.", "“Safe tunnels open faster than grieving camps.”",
               eff(-3200.0, 1000.0, 0.02, 0.0, 2.0, 4.0, 0.0, -0.05, 0.0, 0.16, 0.025, 1, -0.06, 0.0, 0)),
            ch("Mediate Bonus Per Yard Bored", "-£1,400, -2% Unrest, +£1,400 Inv. Pool", "“Reward progress with honest coin.”",
               eff(-1400.0, 1400.0, 0.01, 2.0, 2.0, 2.0, 0.0, -0.02, 0.0, 0.06, 0.01, 1, 0.04, 0.0, 0)),
            ch("Back the Contractors' Lockout", "+£1,600 Inv. Pool, +6% Unrest, -18 Workers", "“Finish the line before winter snows.”",
               eff(0.0, 1600.0, -0.03, 6.0, -2.0, 0.0, 0.0, 0.06, 0.0, -0.18, -0.02, 1, 0.10, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 73, min_year: 1830, max_year: 1936, preferred_ig: 3, highlights_leader: true,
        theme: THEME_OBSERVATORY, kicker: "Penny Press Baron",
        title: "Tabloid Tycoon Endorses a Cabinet Rival",
        prose: "A sensational penny newspaper splashes woodcuts praising a charismatic opposition figure every morning, tilting urban poll swings noticeably.",
        choices: [
            ch("Debate the Rival Openly", "+0.03 Legit., +2% IG Clout, Leader +0.10 Loy., +1 Diplo", "“Meet headlines with calm facts.”",
               eff(0.0, 0.0, 0.03, -2.0, 4.0, 4.0, 0.0, -0.02, 0.004, 0.10, 0.02, 0, -0.04, 0.10, 3)),
            ch("Launch an Independent Civic Paper", "-£2,400, +0.008 Lit., -1.5% IG Clout", "“Answer loudness with clarity.”",
               eff(-2400.0, 0.0, 0.02, 2.0, 2.0, 4.0, 0.0, -0.01, 0.008, -0.06, -0.015, 0, 0.06, 0.02, 0)),
            ch("Levy Heavy Paper Stamp Taxes", "+£2,800 Treasury, +8 Auth, +3% Unrest", "“Taxes cool sensation faster than speeches.”",
               eff(2800.0, 0.0, -0.02, 8.0, -4.0, 0.0, 0.0, 0.03, -0.004, -0.12, -0.02, 0, 0.08, -0.04, 0)),
        ],
    },
    EventTemplate {
        kind: 74, min_year: 1815, max_year: 1936, preferred_ig: 3, highlights_leader: false,
        theme: THEME_COURT, kicker: "Opera House Riot",
        title: "Patriotic Anthem Sparks Theater Uproar",
        prose: "Students leap onto velvet benches waving forbidden tricolor scarves during a dramatic opera chorus, spilling shouting crowds into the boulevard.",
        choices: [
            ch("Allow Peaceful Singing", "+0.02 Legit., +6 Prestige, +2% Scholars Clout", "“Songs vanish when no officer chases them.”",
               eff(0.0, 0.0, 0.02, -4.0, 6.0, 0.0, 0.0, -0.01, 0.003, 0.12, 0.02, 0, -0.08, 0.0, 0)),
            ch("Close the Run Gently", "+4 Auth, -2% Unrest", "“End the engagement before the sequel opens.”",
               eff(-400.0, 0.0, 0.0, 4.0, -2.0, 0.0, 0.0, -0.02, 0.0, -0.04, 0.0, 0, 0.04, 0.0, 0)),
            ch("Arrest the Cast & Students", "+10 Auth, +5% Unrest, -14 Scholars", "“No aria outranks public order.”",
               eff(0.0, 0.0, -0.03, 10.0, -4.0, 0.0, 0.0, 0.05, 0.0, -0.14, -0.02, 0, 0.12, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 75, min_year: 1820, max_year: 1936, preferred_ig: 3, highlights_leader: false,
        theme: THEME_OBSERVATORY, kicker: "University Charter",
        title: "Professors Demand Academic Freedom",
        prose: "Chancellors seek independent senates free from ministerial censorship over history, physics, and economics lectures.",
        choices: [
            ch("Grant Full Autonomy", "-£1,800, +22 Innovation, +0.012 Lit., +3% Scholars", "“Free lecture halls invent tomorrow's tools.”",
               eff(-1800.0, 0.0, 0.02, -6.0, 8.0, 22.0, 0.0, -0.01, 0.012, 0.18, 0.03, 7, -0.10, 0.0, 0)),
            ch("Keep Budget Oversight Only", "-£800, +10 Innovation, +4 Prestige", "“Guard the purse while freeing the chalk.”",
               eff(-800.0, 0.0, 0.01, 0.0, 4.0, 10.0, 0.0, 0.0, 0.005, 0.08, 0.01, 7, 0.0, 0.0, 0)),
            ch("Retain Ministerial Veto", "+8 Auth, -12 Scholars, -6 Innovation", "“State funds earn state supervision.”",
               eff(0.0, 0.0, 0.0, 8.0, -4.0, -6.0, 0.0, 0.01, 0.0, -0.12, -0.02, 7, 0.10, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 76, min_year: 1815, max_year: 1936, preferred_ig: 1, highlights_leader: false,
        theme: THEME_MARITIME, kicker: "Free-Port Proposal",
        title: "Coastal City Petitions for Bonded Free-Port Status",
        prose: "Shipowners claim declaring one harbor duty-free for trans-shipments will steal lucrative warehousing trade from rival empires.",
        choices: [
            ch("Approve the Free-Port Charter", "+£4,800 Inv. Pool, +8 Prestige, +2.5% Merchants", "“Attract ten ships where customs stopped one.”",
               eff(-800.0, 4800.0, 0.01, -4.0, 8.0, 4.0, 0.0, -0.02, 0.0, 0.16, 0.025, 0, -0.06, 0.0, 0)),
            ch("Grant Five-Year Trial Zone", "+£2,200 Inv. Pool, +£1,200 Treasury", "“Test the ledger before yielding all piers.”",
               eff(1200.0, 2200.0, 0.01, 0.0, 4.0, 2.0, 0.0, 0.0, 0.0, 0.06, 0.01, 0, 0.02, 0.0, 0)),
            ch("Refuse to Preserve Customs", "+£2,400 Treasury, -10 Merchants", "“One gate closed protects every inland mill.”",
               eff(2400.0, 0.0, 0.0, 4.0, -2.0, 0.0, 0.0, 0.01, 0.0, -0.10, -0.015, 0, 0.08, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 77, min_year: 1815, max_year: 1936, preferred_ig: 1, highlights_leader: false,
        theme: THEME_COURT, kicker: "Central Bank Charter",
        title: "Bankers Seek Exclusive Note-Issuing Charter",
        prose: "Regional notes circulate at wildly varying discounts. Leading financiers propose one unified national reserve bank to stabilize commerce.",
        choices: [
            ch("Charter Public-Backed Reserve Bank", "-£2,400, -0.010 Infl., +£3,200 Inv. Pool, +0.03 Legit.", "“One steady note across every border.”",
               eff(-2400.0, 3200.0, 0.03, 6.0, 6.0, 6.0, -0.010, -0.02, 0.0, 0.12, 0.02, 4, 0.06, 0.0, 0)),
            ch("Charter Independent Private Board", "+£4,800 Inv. Pool, -0.005 Infl., +3% Ind.", "“Trust bankers with ledgers, not ministries.”",
               eff(0.0, 4800.0, 0.0, -2.0, 4.0, 4.0, -0.005, 0.0, 0.0, 0.16, 0.03, 2, -0.08, 0.0, 0)),
            ch("Keep Competitive Provincial Notes", "+£1,400 Treasury, +0.006 Infl., -8 Merchants", "“Local banks answer to local towns.”",
               eff(1400.0, 0.0, -0.01, 0.0, -4.0, 0.0, 0.006, 0.01, 0.0, -0.08, -0.015, 5, 0.06, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 78, min_year: 1835, max_year: 1936, preferred_ig: 5, highlights_leader: false,
        theme: THEME_AGRARIAN, kicker: "Agricultural Chemistry",
        title: "Guano & Mineral Fertilizer Imports Surge",
        prose: "Agronomists report dramatic wheat gains using imported mineral fertilizers, though critics warn of reliance on distant shipping lanes.",
        choices: [
            ch("Subsidize Cooperative Imports", "-£2,600, +£3,200 Inv. Pool, -3% Unrest, +10 Innov.", "“Fuller granaries quiet every radical.”",
               eff(-2600.0, 3200.0, 0.02, 0.0, 2.0, 10.0, -0.003, -0.03, 0.0, 0.12, 0.02, 1, 0.08, 0.0, 0)),
            ch("Fund Domestic Chemical Synthesis", "-£3,200, +20 Innovation, +4 Prestige", "“Make nitrates in our own valleys.”",
               eff(-3200.0, 1200.0, 0.01, 2.0, 4.0, 20.0, 0.0, -0.01, 0.004, 0.08, 0.015, 3, 0.08, 0.0, 0)),
            ch("Let Estates Buy Privately", "+£1,600 Inv. Pool, +2% Unrest", "“Big estates thrive; smallholders muddle on.”",
               eff(0.0, 1600.0, -0.01, 0.0, 0.0, 2.0, 0.0, 0.02, 0.0, -0.08, -0.01, 0, 0.10, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 79, min_year: 1845, max_year: 1936, preferred_ig: 1, highlights_leader: false,
        theme: THEME_MARITIME, kicker: "Undersea Cable",
        title: "Consortium Plans Undersea Telegraph Cable",
        prose: "Engineers test gutta-percha insulated copper wire capable of linking continents beneath the ocean floor in seconds.",
        choices: [
            ch("Guarantee Sovereign Cable Bond", "-£4,000, +£3,600 Inv. Pool, +20 Innovation, +14 Prestige", "“Speak across oceans before the tide turns.”",
               eff(-4000.0, 3600.0, 0.02, 6.0, 14.0, 20.0, 0.0, 0.0, 0.004, 0.12, 0.02, 3, 0.06, 0.0, 0)),
            ch("Purchase Minor Minority Share", "-£1,600, +10 Innovation, +6 Prestige", "“Keep a listening chair at the cable desk.”",
               eff(-1600.0, 1200.0, 0.01, 2.0, 6.0, 10.0, 0.0, 0.0, 0.0, 0.04, 0.01, 3, 0.02, 0.0, 0)),
            ch("Wait for Proven Second Cable", "+£1,200 Treasury, -6 Prestige", "“Let rivals fish broken wires off the seafloor.”",
               eff(1200.0, 0.0, 0.0, 0.0, -6.0, 0.0, 0.0, 0.0, 0.0, -0.04, 0.0, 1, -0.04, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 80, min_year: 1835, max_year: 1936, preferred_ig: 2, highlights_leader: true,
        theme: THEME_GUILDHALL, kicker: "Trade Union Law",
        title: "Machinists Petition to Legalize Unions",
        prose: "Skilled mechanics argue peaceful collective bargaining prevents wildcat strikes, while factory owners fear shrinking margins.",
        choices: [
            ch("Legalize Peaceful Unions", "+0.03 Legit., -6% Unrest, +4% Worker Clout, Leader +0.10 Loy.", "“Open tables settle disputes without bricks.”",
               eff(0.0, -600.0, 0.03, -4.0, 4.0, 0.0, 0.0, -0.06, 0.004, 0.20, 0.04, 1, -0.14, 0.10, 3)),
            ch("Permit Benefit Societies Only", "+0.01 Legit., -2% Unrest, +1.5% Workers", "“Sickness funds yes; picket lines no.”",
               eff(0.0, 0.0, 0.01, 2.0, 0.0, 0.0, 0.0, -0.02, 0.0, 0.06, 0.015, 1, -0.02, 0.0, 0)),
            ch("Keep Combination Bans Strict", "+10 Auth, +5% Unrest, +12 Ind., -18 Workers", "“Wages answer to markets, not lodges.”",
               eff(0.0, 1800.0, -0.03, 10.0, -4.0, 0.0, 0.0, 0.05, 0.0, -0.18, -0.025, 1, 0.12, -0.06, 0)),
        ],
    },
    EventTemplate {
        kind: 81, min_year: 1825, max_year: 1936, preferred_ig: 5, highlights_leader: false,
        theme: THEME_MARITIME, kicker: "Emigration Wave",
        title: "Steerage Tickets Draw Rural Youth Overseas",
        prose: "Agents advertise cheap prairie farms across the sea, draining skilled laborers and young conscripts from poorer provinces.",
        choices: [
            ch("Subsidize Domestic Homesteads", "-£3,600, +£1,800 Inv. Pool, -4% Unrest, +12 Peasants", "“Give sons soil here before they pack trunks.”",
               eff(-3600.0, 1800.0, 0.02, 0.0, 2.0, 4.0, 0.0, -0.04, 0.0, 0.12, 0.02, 0, -0.04, 0.0, 0)),
            ch("Charge Departure Taxes", "+£2,600 Treasury, +3% Unrest, -8 Peasants", "“If they sail west, leave coin behind.”",
               eff(2600.0, 0.0, -0.02, 6.0, -4.0, 0.0, 0.0, 0.03, 0.0, -0.08, -0.01, 1, 0.02, 0.0, 0)),
            ch("Encourage Remittances & Ties", "+£2,000 Inv. Pool, +4 Prestige", "“Diaspora gold flows back on every packet ship.”",
               eff(0.0, 2000.0, 0.01, -2.0, 4.0, 0.0, 0.0, -0.01, 0.003, 0.04, 0.01, 1, 0.04, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 82, min_year: 1820, max_year: 1936, preferred_ig: 6, highlights_leader: false,
        theme: THEME_MILITARY, kicker: "Conscription Lottery",
        title: "Outrage Over Paid Draft Substitutes",
        prose: "Wealthy families buy exemptions from the army lottery while poor clerks draw the long marches. Radical papers call the draft rigged.",
        choices: [
            ch("Abolish Paid Substitutes", "+0.04 Legit., -4% Unrest, +12 Officers, -10 Nobles", "“Equal duty binds rich and poor alike.”",
               eff(0.0, 0.0, 0.04, 6.0, 4.0, 0.0, 0.0, -0.04, 0.0, 0.12, 0.02, 0, -0.10, 0.0, 0)),
            ch("Raise Substitution Fee for Bonus Pay", "+£2,800 Treasury, +1% Unrest", "“Let gold exemptions double volunteer wages.”",
               eff(2800.0, 0.0, 0.0, 2.0, 0.0, 0.0, 0.0, 0.01, 0.0, -0.02, 0.0, 0, 0.04, 0.0, 0)),
            ch("Keep Traditional Exemptions", "+10 Nobles, +5% Unrest, -0.03 Legit.", "“Keep gentry sons managing estates.”",
               eff(0.0, 0.0, -0.03, 2.0, -4.0, 0.0, 0.0, 0.05, 0.0, -0.08, -0.015, 0, 0.10, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 83, min_year: 1830, max_year: 1936, preferred_ig: 3, highlights_leader: false,
        theme: THEME_AGRARIAN, kicker: "Civic Greens",
        title: "Proposal for a Great Public Park",
        prose: "City physicians urge setting aside sprawling meadows inside the dense factory belt so families can breathe clean air on Sundays.",
        choices: [
            ch("Build the Grand Botanical Park", "-£3,000, +10 Prestige, -5% Unrest, +0.006 Lit.", "“Lungs of green keep iron cities sane.”",
               eff(-3000.0, 600.0, 0.03, 0.0, 10.0, 6.0, 0.0, -0.05, 0.006, 0.10, 0.015, 1, -0.04, 0.0, 0)),
            ch("Reserve Small Neighborhood Squares", "-£1,200, -2% Unrest, +4 Prestige", "“Shade trees on every corner without halting lots.”",
               eff(-1200.0, 800.0, 0.01, 0.0, 4.0, 0.0, 0.0, -0.02, 0.0, 0.04, 0.01, 1, 0.02, 0.0, 0)),
            ch("Sell Lots for Tenements", "+£3,600 Inv. Pool, +4% Unrest, -8 Scholars", "“Taxable brickwork beats Sunday lawns.”",
               eff(0.0, 3600.0, -0.02, 0.0, -4.0, 0.0, 0.0, 0.04, 0.0, -0.08, -0.01, 1, 0.10, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 84, min_year: 1830, max_year: 1936, preferred_ig: 2, highlights_leader: false,
        theme: THEME_GUILDHALL, kicker: "Factory Inspection",
        title: "Inspectors Report Child Labor in Mills",
        prose: "A stark parliamentary blue-book documents ten-year-olds working twelve-hour shifts beside unguarded spinning shafts.",
        choices: [
            ch("Ban Under-14 Mill Shifts & Fund Schools", "-£2,800, +0.018 Lit., -6% Unrest, +18 Workers", "“Children belong over primers, not pulleys.”",
               eff(-2800.0, -800.0, 0.04, 2.0, 8.0, 10.0, 0.0, -0.06, 0.018, 0.18, 0.03, 1, -0.14, 0.0, 0)),
            ch("Limit Shifts to Six Hours", "-£800, +0.008 Lit., -2% Unrest", "“A cautious compromise through the chamber.”",
               eff(-800.0, 0.0, 0.02, 0.0, 2.0, 4.0, 0.0, -0.02, 0.008, 0.06, 0.01, 1, -0.04, 0.0, 0)),
            ch("Reject Interference in Contracts", "+£2,200 Inv. Pool, +5% Unrest, -16 Workers", "“Mill output sustains the realm.”",
               eff(0.0, 2200.0, -0.04, 0.0, -6.0, 0.0, 0.0, 0.05, -0.004, -0.16, -0.02, 1, 0.10, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 85, min_year: 1830, max_year: 1936, preferred_ig: 3, highlights_leader: false,
        theme: THEME_COURT, kicker: "Passport Reform",
        title: "Merchants Clash Over Internal Passports",
        prose: "Traders and students complain that internal checkpoint papers slow rail travel and invite petty bribes at every provincial line.",
        choices: [
            ch("Abolish Internal Passports", "+£2,400 Inv. Pool, +0.03 Legit., -3% Unrest, -6 Auth", "“Open roads multiply every fare.”",
               eff(0.0, 2400.0, 0.03, -6.0, 4.0, 4.0, 0.0, -0.03, 0.004, 0.12, 0.02, 6, -0.06, 0.0, 0)),
            ch("Streamline With Annual Cards", "+£1,000 Treasury, +2 Auth", "“One stamp instead of twelve.”",
               eff(1000.0, 600.0, 0.01, 2.0, 1.0, 0.0, 0.0, -0.01, 0.0, 0.04, 0.0, 6, 0.02, 0.0, 0)),
            ch("Tighten Checkpoint Registers", "+10 Auth, +3% Unrest, -10 Merchants", "“Know who sleeps in every inn.”",
               eff(0.0, -600.0, -0.02, 10.0, -4.0, 0.0, 0.0, 0.03, 0.0, -0.10, -0.015, 6, 0.08, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 86, min_year: 1830, max_year: 1936, preferred_ig: 6, highlights_leader: false,
        theme: THEME_MILITARY, kicker: "Military Medicine",
        title: "Field Hospital Nurses Request Official Corps",
        prose: "Wartime sanitation reformers urge establishing permanent trained nursing schools after shocking losses to camp fever outweighed battlefield wounds.",
        choices: [
            ch("Found Royal Nursing Corps", "-£2,800, +10 Innovation, +10 Prestige, +12 Officers", "“Clean bandages save regiments.”",
               eff(-2800.0, 0.0, 0.03, 2.0, 10.0, 10.0, 0.0, -0.03, 0.008, 0.12, 0.02, 7, 0.06, 0.0, 0)),
            ch("Support Voluntary Aid Societies", "-£1,000, +5 Prestige, +4 Innovation", "“Pair civic charity with army order.”",
               eff(-1000.0, 0.0, 0.01, 0.0, 5.0, 4.0, 0.0, -0.01, 0.004, 0.04, 0.01, 7, 0.04, 0.0, 0)),
            ch("Decline Extra Budget", "+£800 Treasury, -6 Officers, -4 Prestige", "“Keep medical costs tied to regimental funds.”",
               eff(800.0, 0.0, -0.01, 0.0, -4.0, 0.0, 0.0, 0.01, 0.0, -0.06, -0.01, 3, -0.04, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 87, min_year: 1820, max_year: 1936, preferred_ig: 0, highlights_leader: true,
        theme: THEME_COURT, kicker: "Royal Wedding Diplomacy",
        title: "Dynastic Match Divides the Cabinet",
        prose: "Foreign emissaries float a prestigious marriage alliance, thrilling court circles while skeptics worry it drags the realm into foreign quarrels.",
        choices: [
            ch("Celebrate the Match", "-£3,200, +16 Prestige, +0.03 Legit., Leader +0.10 Loy.", "“Golden rings outlive ink treaties.”",
               eff(-3200.0, 1000.0, 0.03, 4.0, 16.0, 0.0, 0.0, -0.02, 0.0, 0.12, 0.02, 3, -0.06, 0.10, 3)),
            ch("Keep Ties Commercial Instead", "+£2,400 Inv. Pool, +6 Prestige", "“Lower tariffs bind nations firmer than banquets.”",
               eff(0.0, 2400.0, 0.01, 0.0, 6.0, 0.0, 0.0, 0.0, 0.0, -0.02, 0.0, 1, 0.10, 0.0, 0)),
            ch("Politely Decline", "+4 Auth, -6 Prestige, +6 Scholars", "“Steer our own ship in calm water.”",
               eff(0.0, 0.0, 0.01, 4.0, -6.0, 0.0, 0.0, 0.0, 0.0, -0.08, -0.015, 3, 0.06, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 88, min_year: 1835, max_year: 1936, preferred_ig: 1, highlights_leader: false,
        theme: THEME_FOUNDRY, kicker: "Standard Time",
        title: "Railroads Clash Over Local Noon Timetables",
        prose: "Every city sets clocks by local sunlight, causing near-collisions on single-track trunk lines. Railway directors beg for one national standard time.",
        choices: [
            ch("Mandate National Meridian Time", "-£1,200, +16 Innovation, +£2,400 Inv. Pool, +8 Auth", "“Synchronize every whistle to one brass dial.”",
               eff(-1200.0, 2400.0, 0.02, 8.0, 6.0, 16.0, 0.0, -0.01, 0.004, 0.12, 0.02, 7, -0.06, 0.0, 0)),
            ch("Use Railway Time at Stations Only", "+£1,000 Inv. Pool, +6 Innovation", "“Keep parish bells unchanged.”",
               eff(0.0, 1000.0, 0.0, 0.0, 2.0, 6.0, 0.0, 0.0, 0.0, 0.04, 0.01, 7, 0.04, 0.0, 0)),
            ch("Preserve Local Sun Clocks", "+6 Clergy, -6 Ind., -4 Innovation", "“No train alters the sun above the steeple.”",
               eff(0.0, -600.0, 0.0, 0.0, -2.0, -4.0, 0.0, 0.0, 0.0, -0.06, -0.01, 7, 0.08, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 89, min_year: 1830, max_year: 1936, preferred_ig: 7, highlights_leader: false,
        theme: THEME_OBSERVATORY, kicker: "Geological Fossil Debate",
        title: "Railway Cut Unearths Ancient Giant Bones",
        prose: "Quarried shale reveals massive fossil skeletons stirring excitement at the museum alongside heated sermons over the age of the Earth.",
        choices: [
            ch("Display in a Public Museum Wing", "-£2,000, +14 Prestige, +16 Innovation, +0.008 Lit.", "“Read stone chapters left before any crown.”",
               eff(-2000.0, 0.0, 0.01, 0.0, 14.0, 16.0, 0.0, 0.0, 0.008, -0.08, -0.015, 3, 0.16, 0.0, 0)),
            ch("Archive Quietly for Scholars", "-£600, +8 Innovation", "“Catalog the fossils away from newspaper storms.”",
               eff(-600.0, 0.0, 0.0, 0.0, 2.0, 8.0, 0.0, 0.0, 0.002, 0.02, 0.0, 3, 0.06, 0.0, 0)),
            ch("Restrict Public Access", "+10 Clergy, -10 Scholars, -6 Prestige", "“Keep delicate disputes behind cloister gates.”",
               eff(0.0, 0.0, 0.0, 4.0, -6.0, -4.0, 0.0, 0.0, 0.0, 0.10, 0.015, 3, -0.10, 0.0, 0)),
        ],
    },

    // ======================= EXTRA LATE / STEEL, ELECTRIC, CINEMA & MODERN ERA (kinds 90..=109) =======================
    EventTemplate {
        kind: 90, min_year: 1880, max_year: 1936, preferred_ig: 1, highlights_leader: false,
        theme: THEME_FOUNDRY, kicker: "Hydroelectric Dam",
        title: "Engineers Propose Mountain Gorge Dam",
        prose: "Concrete turbines spanning a rushing gorge could electrify three entire industrial provinces without burning a single ton of coal.",
        choices: [
            ch("Build Public Hydro Powerhouse", "-£5,800, +£4,200 Inv. Pool, +24 Innovation, +10 Prestige", "“Turn falling snowmelt into humming steel.”",
               eff(-5800.0, 4200.0, 0.03, 6.0, 10.0, 24.0, -0.003, -0.02, 0.004, 0.10, 0.02, 2, 0.06, 0.0, 0)),
            ch("Concession to Electric Syndicate", "+£5,400 Inv. Pool, +14 Innovation, +2.5% Ind.", "“Private turbines spin faster.”",
               eff(-600.0, 5400.0, 0.0, 0.0, 6.0, 14.0, 0.0, 0.0, 0.0, 0.16, 0.025, 2, -0.04, 0.0, 0)),
            ch("Stick to Local Coal Boilers", "+£1,400 Treasury, -8 Innovation", "“Wait for higher power prices.”",
               eff(1400.0, 0.0, 0.0, 0.0, -4.0, -8.0, 0.0, 0.0, 0.0, -0.06, -0.01, 0, 0.02, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 91, min_year: 1895, max_year: 1936, preferred_ig: 4, highlights_leader: false,
        theme: THEME_COURT, kicker: "Cinema Boom",
        title: "Grand Picture Palaces Transform Nightlife",
        prose: "Ornate neon-lit cinemas draw crowds away from taverns and opera houses alike, sparking calls for both cultural funding and strict censors.",
        choices: [
            ch("Subsidize Domestic Film Studios", "-£2,600, +14 Prestige, +10 Innovation, +2% Scholars", "“Project our own stories around the globe.”",
               eff(-2600.0, 1800.0, 0.02, 0.0, 14.0, 10.0, 0.0, -0.03, 0.006, 0.10, 0.02, 3, 0.08, 0.0, 0)),
            ch("Collect Ticket Excise Duties", "+£3,400 Treasury, +4 Prestige", "“Silver tickets pay for cleaner streets.”",
               eff(3400.0, 600.0, 0.01, 0.0, 4.0, 0.0, 0.0, -0.01, 0.0, 0.04, 0.01, 7, -0.02, 0.0, 0)),
            ch("Create a Board of Film Censors", "+8 Auth, +10 Clergy, -10 Scholars", "“Trim wild scenes before they cross the border.”",
               eff(-400.0, 0.0, 0.01, 8.0, -4.0, 0.0, 0.0, 0.01, 0.0, -0.04, 0.0, 7, 0.12, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 92, min_year: 1903, max_year: 1936, preferred_ig: 6, highlights_leader: false,
        theme: THEME_MILITARY, kicker: "Aviation Race",
        title: "Trans-Strait Air Race Captivates the Public",
        prose: "Daring pilots fly fragile canvas biplanes over treacherous waters, inspiring crowds to donate for a permanent aviation wing.",
        choices: [
            ch("Found Air Corps & Airfields", "-£4,600, +24 Innovation, +16 Prestige, +3% Officers", "“The high frontier belongs to steel wings.”",
               eff(-4600.0, 2000.0, 0.02, 4.0, 16.0, 24.0, 0.0, -0.01, 0.004, 0.18, 0.03, 3, 0.04, 0.0, 0)),
            ch("Offer Civilian Air-Mail Prize", "-£2,200, +14 Innovation, +10 Prestige", "“Mail routes test engines safely.”",
               eff(-2200.0, 1600.0, 0.01, 0.0, 10.0, 14.0, 0.0, 0.0, 0.0, 0.08, 0.015, 1, 0.08, 0.0, 0)),
            ch("Dismiss Airplanes as Fads", "+£1,000 Treasury, -8 Prestige, -8 Innovation", "“Stick to rails and armored dreadnoughts.”",
               eff(1000.0, 0.0, 0.0, 2.0, -8.0, -8.0, 0.0, 0.0, 0.0, -0.08, -0.015, 3, -0.04, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 93, min_year: 1914, max_year: 1936, preferred_ig: 2, highlights_leader: true,
        theme: THEME_GUILDHALL, kicker: "Radio Demagogue",
        title: "Charismatic Broadcaster Sweeps Evening Airwaves",
        prose: "A fiery evening radio commentator draws millions of listeners with simple slogans blaming elites for grocery prices, boosting a faction's pull.",
        choices: [
            ch("Address Their Concerns on Air", "-£1,600, +0.03 Legit., -4% Unrest, Leader +0.10 Loy.", "“Answer slogans with honest plans.”",
               eff(-1600.0, 0.0, 0.03, 2.0, 2.0, 0.0, 0.0, -0.04, 0.0, 0.10, 0.02, 0, -0.04, 0.10, 3)),
            ch("Expand Balanced Civic Shows", "-£1,000, +0.010 Lit., +2% Clout", "“Let multiple voices steady the dial.”",
               eff(-1000.0, 0.0, 0.02, 0.0, 4.0, 4.0, 0.0, -0.02, 0.010, 0.06, 0.02, 3, 0.06, 0.0, 0)),
            ch("Revoke the Broadcast License", "+10 Auth, +5% Unrest, -16 Approval", "“Silence can look louder than speech.”",
               eff(0.0, 0.0, -0.03, 10.0, -4.0, 0.0, 0.0, 0.05, 0.0, -0.16, -0.025, 0, 0.08, -0.08, 0)),
        ],
    },
    EventTemplate {
        kind: 94, min_year: 1870, max_year: 1936, preferred_ig: 1, highlights_leader: false,
        theme: THEME_FOUNDRY, kicker: "Synthetic Chemistry",
        title: "Coal-Tar Dye Breakthrough Sparks Factory Boom",
        prose: "Chemists synthesize vivid indigo and crimson dyes from coal waste, turning dull gasworks byproducts into lucrative textile exports.",
        choices: [
            ch("Fund Chemical Research Institutes", "-£3,200, +26 Innovation, +£3,400 Inv. Pool, +8 Prestige", "“Black tar conceals brighter gold than mines.”",
               eff(-3200.0, 3400.0, 0.01, 0.0, 8.0, 26.0, 0.0, -0.01, 0.008, 0.14, 0.025, 3, 0.08, 0.0, 0)),
            ch("Grant Twenty-Year Patents", "+£4,200 Inv. Pool, +12 Innovation, +2% Ind.", "“Exclusive rewards fund bold labs.”",
               eff(0.0, 4200.0, 0.0, 2.0, 4.0, 12.0, 0.0, 0.0, 0.0, 0.16, 0.02, 2, -0.04, 0.0, 0)),
            ch("Tax Chemical Exports", "+£3,600 Treasury, -6 Innovation", "“Take a toll at every dye cask.”",
               eff(3600.0, 0.0, 0.0, 0.0, 0.0, -6.0, 0.0, 0.0, 0.0, -0.06, -0.01, 0, 0.04, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 95, min_year: 1885, max_year: 1936, preferred_ig: 4, highlights_leader: false,
        theme: THEME_FOUNDRY, kicker: "Underground Rail",
        title: "Capital Subway Plan Reaches Parliament",
        prose: "Gridlocked tram streets crawl at walking pace. Civil engineers propose electric underground tunnels beneath the avenues.",
        choices: [
            ch("Excavate the Grand Metro Network", "-£5,600, +16 Prestige, +18 Innovation, -4% Unrest", "“Move a million riders beneath the rain.”",
               eff(-5600.0, 3600.0, 0.04, 4.0, 16.0, 18.0, 0.0, -0.04, 0.004, 0.14, 0.02, 1, 0.06, 0.0, 0)),
            ch("Build One Pilot Trunk Line", "-£2,400, +8 Innovation, +6 Prestige", "“Test the clay strata before boring twenty miles.”",
               eff(-2400.0, 1400.0, 0.01, 0.0, 6.0, 8.0, 0.0, -0.01, 0.0, 0.06, 0.01, 1, 0.02, 0.0, 0)),
            ch("Widen Surface Tramways Instead", "-£1,000, +£1,600 Inv. Pool, -4 Prestige", "“Save tunneling costs for harbor docks.”",
               eff(-1000.0, 1600.0, 0.0, 0.0, -4.0, 2.0, 0.0, 0.01, 0.0, -0.04, 0.0, 0, 0.02, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 96, min_year: 1880, max_year: 1936, preferred_ig: 2, highlights_leader: false,
        theme: THEME_GUILDHALL, kicker: "Department Store Strike",
        title: "Retail Clerks Walk Out for Sunday Rest",
        prose: "Saleswomen and porters at flagship glass-roofed department stores rally for a six-day week and daylight lunch breaks.",
        choices: [
            ch("Enact Universal Day-of-Rest Law", "-£1,600, -5% Unrest, +16 Workers, +8 Clergy", "“Rested hands serve happier customers.”",
               eff(-1600.0, -600.0, 0.03, 0.0, 4.0, 0.0, 0.0, -0.05, 0.004, 0.16, 0.025, 7, 0.08, 0.0, 0)),
            ch("Mandate Staggered Shifts", "+£600 Inv. Pool, -2% Unrest", "“Keep doors open without draining clerks.”",
               eff(0.0, 600.0, 0.01, 0.0, 0.0, 0.0, 0.0, -0.02, 0.0, 0.06, 0.01, 1, 0.02, 0.0, 0)),
            ch("Let Owners Set Schedules", "+£2,000 Inv. Pool, +4% Unrest, -12 Workers", "“Trade peaks on Sunday promenades.”",
               eff(0.0, 2000.0, -0.02, 0.0, 0.0, 0.0, 0.0, 0.04, 0.0, -0.12, -0.015, 1, 0.10, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 97, min_year: 1890, max_year: 1936, preferred_ig: 3, highlights_leader: false,
        theme: THEME_OBSERVATORY, kicker: "International Prize",
        title: "Laureate Scientist Declines State Medal",
        prose: "A brilliant physicist nominated for an international prize publicly declines royal honors until research stipends stop falling behind armaments.",
        choices: [
            ch("Double University Grants", "-£3,200, +26 Innovation, +10 Prestige, +3% Scholars", "“Quiet labs win taller victories than banners.”",
               eff(-3200.0, 800.0, 0.02, 0.0, 10.0, 26.0, 0.0, -0.02, 0.012, 0.18, 0.03, 6, -0.08, 0.0, 0)),
            ch("Thank Them & Keep Current Budgets", "+2 Prestige, -4 Scholars", "“Respect independence without rewriting the budget.”",
               eff(0.0, 0.0, 0.0, 0.0, 2.0, 2.0, 0.0, 0.0, 0.0, -0.04, 0.0, 6, 0.02, 0.0, 0)),
            ch("Reprimand the Laureate", "+6 Auth, -14 Scholars, -8 Prestige", "“Honors belong to grateful subjects.”",
               eff(0.0, 0.0, -0.02, 6.0, -8.0, -4.0, 0.0, 0.02, 0.0, -0.14, -0.02, 6, 0.08, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 98, min_year: 1875, max_year: 1936, preferred_ig: 3, highlights_leader: false,
        theme: THEME_OBSERVATORY, kicker: "Women's Medical College",
        title: "Petition Opens Medical Degrees to Women",
        prose: "Hundreds of applicants and hospital directors urge Parliament to license female physicians amid severe shortages of rural doctors.",
        choices: [
            ch("Charter Equal Medical Degrees", "-£2,200, +0.016 Lit., +16 Innovation, +10 Prestige", "“Double the realm's healers overnight.”",
               eff(-2200.0, 0.0, 0.03, 0.0, 10.0, 16.0, 0.0, -0.03, 0.016, 0.16, 0.025, 7, -0.10, 0.0, 0)),
            ch("Open Separate Teaching Wing", "-£1,200, +0.008 Lit., +8 Innovation", "“Expand clinics while calming traditionalists.”",
               eff(-1200.0, 0.0, 0.01, 0.0, 4.0, 8.0, 0.0, -0.01, 0.008, 0.06, 0.01, 7, -0.02, 0.0, 0)),
            ch("Deny Admission", "+8 Clergy/Conserv., -14 Scholars, -6 Prestige", "“Preserve old guild walls around the wards.”",
               eff(0.0, 0.0, -0.02, 4.0, -6.0, -4.0, 0.0, 0.02, -0.004, -0.14, -0.02, 7, 0.10, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 99, min_year: 1890, max_year: 1936, preferred_ig: 6, highlights_leader: false,
        theme: THEME_MILITARY, kicker: "Dreadnought Race",
        title: "All-Big-Gun Battleship Obsoletes Fleet",
        prose: "Foreign yards launch a turbine-driven steel titan carrying ten heavy guns. Admirals demand emergency funding before our battle line falls behind.",
        choices: [
            ch("Lay Down Two Dreadnoughts", "-£6,800, +22 Prestige, +20 Innovation, +3.5% Officers", "“Steel rules the narrows now.”",
               eff(-6800.0, 1600.0, 0.02, 6.0, 22.0, 20.0, 0.0, 0.0, 0.0, 0.20, 0.035, 3, -0.08, 0.0, 0)),
            ch("Build One & Invest in Submarines", "-£3,600, +16 Innovation, +10 Prestige", "“Nimble hulls contest giants cheaply.”",
               eff(-3600.0, 1200.0, 0.01, 2.0, 10.0, 16.0, 0.0, 0.0, 0.0, 0.08, 0.015, 3, 0.04, 0.0, 0)),
            ch("Propose Naval Limitation Talks", "+0.03 Legit., +10 Scholars, -12 Officers", "“Save gold before oceans turn to scrap.”",
               eff(1200.0, 0.0, 0.03, -2.0, 4.0, 4.0, 0.0, -0.02, 0.004, -0.12, -0.02, 3, 0.12, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 100, min_year: 1880, max_year: 1936, preferred_ig: 2, highlights_leader: false,
        theme: THEME_COURT, kicker: "Old-Age Pensions",
        title: "Cabinet Debates State Old-Age Pensions",
        prose: "Welfare advocates propose modest weekly stipends for elderly workers, while fiscal hawks warn of ballooning long-term obligations.",
        choices: [
            ch("Enact Universal Pensions", "-£4,600, +0.05 Legit., -7% Unrest, +3.5% Workers", "“No citizen ends forty years of labor in rags.”",
               eff(-4600.0, -1000.0, 0.05, 0.0, 6.0, 0.0, 0.002, -0.07, 0.004, 0.20, 0.035, 1, -0.12, 0.0, 0)),
            ch("Means-Tested Stipends Only", "-£2,000, +0.02 Legit., -3% Unrest", "“Aid the neediest while steadying the ledger.”",
               eff(-2000.0, 0.0, 0.02, 2.0, 2.0, 0.0, 0.0, -0.03, 0.0, 0.08, 0.015, 1, -0.02, 0.0, 0)),
            ch("Encourage Private Savings Funds", "+£1,800 Inv. Pool, +4% Unrest, -14 Workers", "“Thrift beats dependency.”",
               eff(0.0, 1800.0, -0.03, 0.0, -2.0, 0.0, 0.0, 0.04, 0.0, -0.14, -0.02, 1, 0.10, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 101, min_year: 1890, max_year: 1936, preferred_ig: 3, highlights_leader: false,
        theme: THEME_MARITIME, kicker: "Polar Expedition",
        title: "Explorers Seek Backing for Polar Race",
        prose: "Famed navigators request a reinforced ice-ship to plant the national flag at the high latitudes before rival empires claim the glory.",
        choices: [
            ch("Fully Equip the Ice-Ship", "-£3,200, +20 Prestige, +12 Innovation", "“Heroic banners lift an entire generation.”",
               eff(-3200.0, 0.0, 0.02, 0.0, 20.0, 12.0, 0.0, -0.02, 0.004, 0.12, 0.02, 6, 0.06, 0.0, 0)),
            ch("Co-Sponsor With Newspapers", "-£1,200, +10 Prestige, +6 Innovation", "“Headlines buy coal and sled dogs.”",
               eff(-1200.0, 600.0, 0.01, 0.0, 10.0, 6.0, 0.0, -0.01, 0.002, 0.06, 0.01, 6, 0.02, 0.0, 0)),
            ch("Decline Risky Venture", "+£900 Treasury, -6 Prestige", "“Spend coal warming homes, not ice floes.”",
               eff(900.0, 0.0, 0.0, 0.0, -6.0, 0.0, 0.0, 0.0, 0.0, -0.04, 0.0, 0, 0.02, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 102, min_year: 1896, max_year: 1936, preferred_ig: 4, highlights_leader: false,
        theme: THEME_COURT, kicker: "International Games",
        title: "Bid to Host the Athletic Games",
        prose: "Sports clubs propose building a sunlit concrete stadium to welcome athletes and press correspondents from dozens of nations.",
        choices: [
            ch("Win the Bid & Build the Stadium", "-£4,400, +24 Prestige, -4% Unrest, +£2,000 Inv. Pool", "“Friendly laurels dazzle louder than parades.”",
               eff(-4400.0, 2000.0, 0.04, 0.0, 24.0, 6.0, 0.0, -0.04, 0.004, 0.14, 0.02, 0, 0.06, 0.0, 0)),
            ch("Send a Royal Team Only", "-£1,000, +8 Prestige", "“Compete boldly without raising marble tiers.”",
               eff(-1000.0, 0.0, 0.01, 0.0, 8.0, 0.0, 0.0, -0.01, 0.0, 0.04, 0.01, 0, 0.02, 0.0, 0)),
            ch("Pass on the Games", "+£1,000 Treasury, -6 Prestige", "“Steel mills matter more than footraces.”",
               eff(1000.0, 0.0, 0.0, 0.0, -6.0, 0.0, 0.0, 0.0, 0.0, -0.04, 0.0, 0, 0.0, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 103, min_year: 1900, max_year: 1936, preferred_ig: 1, highlights_leader: false,
        theme: THEME_MARITIME, kicker: "Wireless Safety",
        title: "Mandate Radio Sets on Passenger Liners",
        prose: "After a fogbound collision nearly claims hundreds of lives, lawmakers debate requiring 24-hour wireless operators on every ocean liner.",
        choices: [
            ch("Mandate 24-Hour Wireless", "-£1,800, +10 Innovation, +8 Prestige, +0.03 Legit.", "“Never let a liner vanish silent into mist.”",
               eff(-1800.0, 400.0, 0.03, 4.0, 8.0, 10.0, 0.0, -0.02, 0.0, -0.04, 0.0, 3, 0.10, 0.0, 0)),
            ch("Large Liners Only", "-£600, +4 Innovation, +4 Prestige", "“Protect flagship hulls first.”",
               eff(-600.0, 0.0, 0.01, 2.0, 4.0, 4.0, 0.0, 0.0, 0.0, 0.02, 0.0, 3, 0.04, 0.0, 0)),
            ch("Leave Equipment to Insurers", "+£1,400 Inv. Pool, -6 Prestige", "“Shipowners know their hulls best.”",
               eff(0.0, 1400.0, -0.02, 0.0, -6.0, 0.0, 0.0, 0.01, 0.0, 0.06, 0.01, 3, -0.06, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 104, min_year: 1905, max_year: 1936, preferred_ig: 1, highlights_leader: false,
        theme: THEME_FOUNDRY, kicker: "Highway Network",
        title: "Motorists Lobby for Paved Trunk Roads",
        prose: "Truckers and auto clubs demand graded asphalt highways bypassing cramped cobblestone villages to speed regional freight.",
        choices: [
            ch("Build National Concrete Highways", "-£4,800, +£4,600 Inv. Pool, +14 Innovation, +8 Prestige", "“Asphalt doubles every truck's reach.”",
               eff(-4800.0, 4600.0, 0.02, 4.0, 8.0, 14.0, 0.0, -0.02, 0.0, 0.14, 0.025, 5, -0.04, 0.0, 0)),
            ch("Pave Between Key Ports First", "-£2,200, +£2,400 Inv. Pool, +6 Innovation", "“Connect the docks before the hills.”",
               eff(-2200.0, 2400.0, 0.01, 0.0, 4.0, 6.0, 0.0, -0.01, 0.0, 0.06, 0.01, 5, 0.02, 0.0, 0)),
            ch("Favor Railways Over Motor Roads", "+£1,600 Treasury, -8 Ind. Appr.", "“Steel rails carry freight more cheaply.”",
               eff(1600.0, 0.0, 0.0, 2.0, -2.0, 0.0, 0.0, 0.0, 0.0, -0.08, -0.015, 2, 0.06, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 105, min_year: 1910, max_year: 1936, preferred_ig: 1, highlights_leader: false,
        theme: THEME_COURT, kicker: "Ticker-Tape Boom",
        title: "Retail Stock Buying Fever Sweeps Cities",
        prose: "Barbers and clerks trade shares on margin via telegraph tickers while cautious central bankers warn of an unsustainable bubble.",
        choices: [
            ch("Cap Broker Margin Loans", "-0.010 Infl., +0.03 Legit., -12 Ind.", "“Cool the casino before payday vanishes.”",
               eff(1000.0, -2000.0, 0.03, 6.0, 4.0, 0.0, -0.010, -0.01, 0.0, -0.12, -0.02, 2, 0.10, 0.0, 0)),
            ch("Enforce Disclosure Audits", "+£1,200 Inv. Pool, -0.004 Infl.", "“Honest balance sheets steady nerves.”",
               eff(0.0, 1200.0, 0.01, 4.0, 2.0, 2.0, -0.004, 0.0, 0.0, -0.02, 0.0, 2, 0.04, 0.0, 0)),
            ch("Celebrate Endless Prosperity", "+£6,000 Inv. Pool, +0.014 Infl., +3% Ind.", "“Ride the ticker wave skyward.”",
               eff(0.0, 6000.0, -0.02, 0.0, 4.0, 4.0, 0.014, 0.02, 0.0, 0.16, 0.03, 2, -0.08, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 106, min_year: 1885, max_year: 1936, preferred_ig: 3, highlights_leader: false,
        theme: THEME_OBSERVATORY, kicker: "Modernist Architecture",
        title: "Steel-and-Glass Tower Stirs Civic Split",
        prose: "Young architects propose a sleek geometric civic hall of concrete and glass; heritage groups insist on neo-classical columns.",
        choices: [
            ch("Commission the Modernist Hall", "-£3,200, +16 Prestige, +16 Innovation, +2.5% Scholars", "“Build for the century ahead, not behind.”",
               eff(-3200.0, 1200.0, 0.02, 0.0, 16.0, 16.0, 0.0, -0.01, 0.008, 0.14, 0.025, 0, -0.08, 0.0, 0)),
            ch("Blend Stone Base & Steel Crown", "-£2,000, +8 Prestige, +8 Innovation", "“Bridge yesterday's craft and tomorrow's span.”",
               eff(-2000.0, 800.0, 0.01, 0.0, 8.0, 8.0, 0.0, -0.01, 0.004, 0.06, 0.01, 0, 0.04, 0.0, 0)),
            ch("Build Classical Marble Columns", "-£2,800, +10 Nobles, +8 Prestige, -6 Innov.", "“Timeless symmetry never ages.”",
               eff(-2800.0, 0.0, 0.02, 2.0, 8.0, -6.0, 0.0, 0.0, 0.0, -0.08, -0.01, 0, 0.10, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 107, min_year: 1890, max_year: 1936, preferred_ig: 6, highlights_leader: true,
        theme: THEME_MILITARY, kicker: "Intelligence Scandal",
        title: "Spy Ring Uncovered in the Admiralty",
        prose: "Counter-intelligence intercepts blueprint photographs destined for a rival embassy, turning parliamentary question time into an uproar.",
        choices: [
            ch("Public Trial & Security Overhaul", "+0.04 Legit., +10 Auth, +8 Innovation, Leader +0.08 Loy.", "“Root out the leak beneath open lamps.”",
               eff(-1200.0, 0.0, 0.04, 10.0, 4.0, 8.0, 0.0, -0.02, 0.0, 0.10, 0.02, 3, -0.06, 0.08, 4)),
            ch("Feed False Plans Through the Ring", "+10 Prestige, +6 Officer Appr.", "“Turn treason into a quiet trap.”",
               eff(-600.0, 0.0, 0.01, 6.0, 10.0, 4.0, 0.0, 0.0, 0.0, 0.06, 0.01, 3, 0.0, 0.06, 0)),
            ch("Keep Arrests Secret", "+8 Auth, -0.03 Legit., +2% Unrest", "“Whispered scandals rot cabinets slowly.”",
               eff(0.0, 0.0, -0.03, 8.0, -6.0, 0.0, 0.0, 0.02, 0.0, -0.04, 0.0, 3, -0.08, -0.04, 0)),
        ],
    },
    EventTemplate {
        kind: 108, min_year: 1900, max_year: 1936, preferred_ig: 5, highlights_leader: false,
        theme: THEME_AGRARIAN, kicker: "Rural Electrification",
        title: "Farm Co-ops Demand Rural Power Lines",
        prose: "Dairy and grain cooperatives argue extending overhead copper wire from cities to villages will modernize milking sheds and mills.",
        choices: [
            ch("Fund National Rural Grid", "-£4,400, +£3,400 Inv. Pool, -5% Unrest, +14 Innovation", "“Warm lamps light the barn as well as the bourse.”",
               eff(-4400.0, 3400.0, 0.03, 0.0, 6.0, 14.0, 0.0, -0.05, 0.008, 0.16, 0.025, 1, 0.04, 0.0, 0)),
            ch("Low-Interest Co-op Loans", "-£1,800, +£2,200 Inv. Pool, -2% Unrest", "“Let parishes share poles and transformers.”",
               eff(-1800.0, 2200.0, 0.01, 0.0, 2.0, 6.0, 0.0, -0.02, 0.003, 0.06, 0.01, 1, 0.02, 0.0, 0)),
            ch("Prioritize Urban Factories", "+£2,200 Inv. Pool, +4% Unrest, -12 Peasants", "“Wire pays back quickest in steel districts.”",
               eff(0.0, 2200.0, -0.02, 0.0, 0.0, 4.0, 0.0, 0.04, 0.0, -0.12, -0.015, 1, 0.10, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 109, min_year: 1918, max_year: 1936, preferred_ig: 3, highlights_leader: true,
        theme: THEME_GUILDHALL, kicker: "Coalition Tabloid Storm",
        title: "Illustrated Weeklies Split the Coalition",
        prose: "Glossy photo-weeklies publish candid shots of a charismatic minister dining with tycoons while urging austerity, sending faction approval swinging wildly.",
        choices: [
            ch("Shuffle Cabinet & Restore Trust", "+0.05 Legit., -4% Unrest, Leader +0.10 Loy., +1 Admin", "“Fresh faces save shaky coalitions.”",
               eff(0.0, 0.0, 0.05, 2.0, 2.0, 0.0, 0.0, -0.04, 0.0, 0.08, 0.015, 1, -0.08, 0.10, 1)),
            ch("Publish Plain Budget Facts", "+0.02 Legit., +0.004 Lit.", "“Numbers outlast glossy captions.”",
               eff(0.0, 0.0, 0.02, 0.0, 2.0, 0.0, 0.0, -0.01, 0.004, 0.04, 0.01, 1, 0.02, 0.02, 0)),
            ch("Dismiss the Press Storm", "-0.04 Legit., +4% Unrest, +10 Ind.", "“Let editors print; the coalition holds the floor.”",
               eff(0.0, 1200.0, -0.04, 4.0, -4.0, 0.0, 0.0, 0.04, 0.0, -0.12, -0.02, 1, 0.10, -0.06, 0)),
        ],
    },
    // ======================= UNIVERSAL EURASIAN SYSTEMIC EVENTS (kinds 110..=117) =======================
    EventTemplate {
        kind: 110, min_year: 1667, max_year: 1875, preferred_ig: 1, highlights_leader: false,
        theme: THEME_GUILDHALL, kicker: "Caravan Trade",
        title: "Silk & Silver Caravan Syndicate",
        prose: "Long-distance caravan masters and overland factoring houses petition for imperial road passes and standardized silver weights to double seasonal goods volume across the interior.",
        choices: [
            ch("Charter the Caravan Syndicate", "-£2,400, +£4,200 Inv. Pool, +3% Merchant Clout, +6 Prestige", "“Guarded relay stations turn desert and steppe into steady revenue.”",
               eff(-2400.0, 4200.0, 0.02, 2.0, 6.0, 4.0, 0.0, -0.02, 0.0, 0.16, 0.03, 0, -0.06, 0.0, 0)),
            ch("Levy Transit Customs on Caravans", "+£3,400 Treasury, +4 Auth, -8 Merchant Appr.", "“Every camel string and wagon train owes a gate toll.”",
               eff(3400.0, 0.0, 0.0, 4.0, 0.0, 0.0, 0.0, 0.01, 0.0, -0.08, -0.01, 0, 0.06, 0.0, 0)),
            ch("Open Free Roadside Bazaars", "+£1,800 Inv. Pool, -3% Unrest, +10 Peasant Appr.", "“Let frontier towns trade freely without monopoly patents.”",
               eff(0.0, 1800.0, 0.02, -4.0, 2.0, 0.0, -0.003, -0.03, 0.0, 0.06, 0.01, 5, 0.10, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 111, min_year: 1667, max_year: 1915, preferred_ig: 1, highlights_leader: false,
        theme: THEME_MARITIME, kicker: "Harbor Charter",
        title: "Monsoon & Sea-Lane Harbor Charter",
        prose: "Port magistrates and shipmasters request dredging funds, signal beacons, and bonded quays ahead of the seasonal trading winds so foreign merchantmen anchor here rather than rival harbors.",
        choices: [
            ch("Dredge & Build Bonded Quays", "-£3,200, +£4,800 Inv. Pool, +10 Prestige, +2.5% Merchants", "“Deep berths and fair tariffs draw every sail on the coast.”",
               eff(-3200.0, 4800.0, 0.02, 2.0, 10.0, 6.0, 0.0, -0.02, 0.0, 0.16, 0.025, 0, -0.04, 0.0, 0)),
            ch("Auction Port Farming Concessions", "+£3,600 Treasury, +£1,200 Inv. Pool, -6 Merchants", "“Lease the customs house to the highest coastal syndicate.”",
               eff(3600.0, 1200.0, -0.01, 4.0, 0.0, 0.0, 0.002, 0.02, 0.0, -0.06, 0.0, 4, 0.06, 0.0, 0)),
            ch("Tighten Coastal Patrols Only", "-£1,200, +8 Auth, -4 Merchants", "“Secure the anchorage before expanding foreign quarters.”",
               eff(-1200.0, 0.0, 0.01, 8.0, 2.0, 0.0, 0.0, -0.01, 0.0, -0.04, -0.01, 6, 0.10, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 112, min_year: 1667, max_year: 1920, preferred_ig: 3, highlights_leader: true,
        theme: THEME_OBSERVATORY, kicker: "Civil Examinations",
        title: "Imperial & Civic Examination Reforms",
        prose: "Academy rectors and senior examiners clash over whether state appointments should remain rooted in classical essays or incorporate mathematics, surveying, and fiscal accounting.",
        choices: [
            ch("Modernize the Examination Syllabus", "-£2,200, +20 Innovation, +0.012 Lit., +3% Scholars, +1 Admin", "“A magistrate who can audit a canal serves twice as well.”",
               eff(-2200.0, 0.0, 0.03, 4.0, 6.0, 20.0, 0.0, -0.01, 0.012, 0.16, 0.03, 0, -0.10, 0.10, 1)),
            ch("Add Practical Electives Beside Classics", "-£1,100, +10 Innovation, +0.006 Lit., +0.02 Legit.", "“Honor ancestral learning while opening a door to calculation.”",
               eff(-1100.0, 0.0, 0.02, 2.0, 3.0, 10.0, 0.0, -0.01, 0.006, 0.08, 0.015, 0, 0.02, 0.04, 0)),
            ch("Uphold Classical Orthodoxy", "+8 Auth, +12 Traditionalists, -14 Scholars", "“Tested canon preserves harmony across every province.”",
               eff(0.0, 0.0, 0.01, 8.0, 0.0, -4.0, 0.0, 0.0, -0.002, -0.14, -0.02, 7, 0.12, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 113, min_year: 1667, max_year: 1936, preferred_ig: 5, highlights_leader: false,
        theme: THEME_AGRARIAN, kicker: "Granary Speculators",
        title: "Granary Speculators Corner Provincial Grain",
        prose: "Provincial factors have bought up autumn grain futures and locked river barges, driving flour prices sharply upward in market towns while rural storehouses stand full.",
        choices: [
            ch("Seize Hoards & Replenish Public Granaries", "-£1,800, -7% Unrest, -0.008 Infl., +16 Peasant Appr.", "“The harvest feeds the realm before it fattens speculators.”",
               eff(-1800.0, -600.0, 0.04, 6.0, 2.0, 0.0, -0.008, -0.07, 0.0, 0.16, 0.025, 1, -0.12, 0.0, 0)),
            ch("Buy Surplus at Fixed Ceiling Price", "-£3,200, -4% Unrest, +8 Peasant Appr.", "“Respect contracts while keeping bread affordable.”",
               eff(-3200.0, 800.0, 0.02, 0.0, 0.0, 0.0, -0.004, -0.04, 0.0, 0.08, 0.01, 1, 0.02, 0.0, 0)),
            ch("Protect Private Warehouse Contracts", "+£2,800 Inv. Pool, +6% Unrest, -16 Peasant Appr.", "“Secure property invites larger plantings next spring.”",
               eff(0.0, 2800.0, -0.03, 0.0, 0.0, 0.0, 0.006, 0.06, 0.0, -0.16, -0.015, 1, 0.12, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 114, min_year: 1667, max_year: 1936, preferred_ig: 6, highlights_leader: true,
        theme: THEME_MILITARY, kicker: "Frontier Garrison",
        title: "Frontier Garrison Demands Arrears & Powder",
        prose: "Commanders along the outer frontier report delayed stipends, damp powder magazines, and rising desertion unless the capital dispatches silver and fresh artillery stores.",
        choices: [
            ch("Dispatch Silver & Modernize Stores", "-£3,400, +16 Officer Appr., +3% Officers, Leader +1 Mil", "“Paid troops hold passes no treaty ever could.”",
               eff(-3400.0, 0.0, 0.02, 6.0, 6.0, 6.0, 0.0, -0.03, 0.0, 0.16, 0.03, 3, -0.04, 0.12, 4)),
            ch("Grant Local Land Plots to Garrisons", "-£1,200, +8 Officer Appr., -2% Unrest", "“Soldier-settlers guard the border and feed themselves.”",
               eff(-1200.0, 600.0, 0.01, 2.0, 2.0, 0.0, 0.0, -0.02, 0.0, 0.08, 0.015, 5, 0.04, 0.04, 0)),
            ch("Rotate Garrisons & Cut Allowances", "+£1,800 Treasury, +4% Unrest, -14 Officers", "“Trim frontier outlays while peace holds.”",
               eff(1800.0, 0.0, -0.02, 4.0, -4.0, 0.0, 0.0, 0.04, 0.0, -0.14, -0.02, 3, 0.06, -0.06, 0)),
        ],
    },
    EventTemplate {
        kind: 115, min_year: 1667, max_year: 1905, preferred_ig: 4, highlights_leader: false,
        theme: THEME_COURT, kicker: "Currency",
        title: "Coinage Debasement vs. Hard Bullion",
        prose: "Mint masters propose trimming silver fineness or issuing copper-backed notes to cover rising state expenses, while guild bankers warn clipped coin will shatter merchant trust.",
        choices: [
            ch("Recoin at Full Weight & Purity", "-£2,800, -0.014 Infl., +10 Prestige, +12 Burghers", "“Every realm accepts a coin whose ring never lies.”",
               eff(-2800.0, 1600.0, 0.03, 2.0, 10.0, 0.0, -0.014, -0.02, 0.0, 0.12, 0.02, 0, 0.04, 0.0, 0)),
            ch("Issue Convertible Paper Receipts", "+£2,200, +£2,400 Inv. Pool, +0.004 Infl., +6 Innov.", "“Paper clearing speeds distant settlements.”",
               eff(2200.0, 2400.0, 0.01, 0.0, 2.0, 6.0, 0.004, 0.0, 0.0, 0.06, 0.01, 1, 0.08, 0.0, 0)),
            ch("Mint Light Coin for Immediate Relief", "+£4,800 Treasury, +0.018 Infl., +5% Unrest, -14 Burghers", "“Fill the pay chests today and settle the ledger tomorrow.”",
               eff(4800.0, -1000.0, -0.03, 2.0, -6.0, 0.0, 0.018, 0.05, 0.0, -0.14, -0.02, 0, 0.04, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 116, min_year: 1667, max_year: 1895, preferred_ig: 4, highlights_leader: false,
        theme: THEME_GUILDHALL, kicker: "Artisan Guilds",
        title: "Artisan Guilds Protest New Manufactories",
        prose: "Weavers, metalworkers, and master craftsmen assemble outside the town hall protesting licensed manufactories that undercut traditional guild apprenticeships and price rolls.",
        choices: [
            ch("Mediate Mixed Guild-Manufactory Charters", "-£1,600, +£2,400 Inv. Pool, -3% Unrest, +8 Innovation", "“Bring master artisans into the new workshops as foremen.”",
               eff(-1600.0, 2400.0, 0.02, 0.0, 3.0, 8.0, 0.0, -0.03, 0.004, 0.10, 0.02, 1, 0.06, 0.0, 0)),
            ch("Back Mechanized Workshops Fully", "+£4,000 Inv. Pool, +12 Innovation, +4% Unrest, -14 Guilds", "“Output and cheap cloth outweigh old guild bylaws.”",
               eff(0.0, 4000.0, -0.01, 2.0, 4.0, 12.0, -0.004, 0.04, 0.0, -0.14, -0.02, 1, 0.14, 0.0, 0)),
            ch("Reaffirm Traditional Guild Monopolies", "+£1,000 Treasury, +14 Guilds, -2% Unrest, -8 Innov.", "“Quality craft keeps towns orderly and loyal.”",
               eff(1000.0, -800.0, 0.02, 4.0, 0.0, -8.0, 0.002, -0.02, 0.0, 0.14, 0.025, 1, -0.12, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 117, min_year: 1667, max_year: 1936, preferred_ig: 0, highlights_leader: true,
        theme: THEME_COURT, kicker: "Envoy Escapade",
        title: "Foreign Envoy Sparks Protocol Crisis",
        prose: "A senior foreign embassy delegation refuses court precedence rules during treaty talks, turning diplomatic etiquette into a public test of prestige and commercial goodwill.",
        choices: [
            ch("Host a Grand Conciliatory Banquet", "-£2,200, +10 Prestige, +0.03 Legit., Leader +1 Diplo", "“Generous hospitality disarms stiff pride without yielding ground.”",
               eff(-2200.0, 1400.0, 0.03, 0.0, 10.0, 0.0, 0.0, -0.02, 0.0, 0.10, 0.02, 6, 0.04, 0.10, 3)),
            ch("Insist Strictly on Sovereign Precedence", "+10 Auth, +8 Prestige, +10 Officers, -6 Merchants", "“Courtesy never bends sovereign rank.”",
               eff(0.0, -600.0, 0.02, 10.0, 8.0, 0.0, 0.0, 0.0, 0.0, 0.06, 0.015, 6, 0.10, 0.04, 0)),
            ch("Shift Talks to Quiet Merchant Envoys", "+£2,000 Inv. Pool, +8 Merchants, -4 Prestige", "“Let tariff ledgers settle what ribbons could not.”",
               eff(0.0, 2000.0, 0.0, -2.0, -4.0, 2.0, 0.0, -0.01, 0.0, -0.06, -0.01, 1, 0.12, 0.0, 0)),
        ],
    },
];

/// Returns a distinct display category label so repeated banners never look like the same event.
pub fn category_for(tpl: &EventTemplate) -> &'static str {
    let k = tpl.kicker;
    if k.contains("Media") || k.contains("Press") || k.contains("Broadcast") || k.contains("Tabloid") || k.contains("Newsreel") || k.contains("Pamphlet") || k.contains("Cinema") || k.contains("Radio") || k.contains("Expose") || k.contains("Sensation") {
        "Press & Media"
    } else if k.contains("Strike") || k.contains("Union") || k.contains("Labor") || k.contains("Navvies") || k.contains("Wreckers") || k.contains("Apprentices") || k.contains("Demonstration") || k.contains("Pensions") || k.contains("Guild") {
        "Labor & Society"
    } else if k.contains("Maritime") || k.contains("Steam") || k.contains("Port") || k.contains("Corsair") || k.contains("Privateer") || k.contains("Cable") || k.contains("Wireless") || k.contains("River") || k.contains("Navigation") || k.contains("Quarantine") || k.contains("Coastal") || k.contains("Marine") || k.contains("Polar") || k.contains("Emigration") || k.contains("Caravan") || k.contains("Harbor") {
        "Maritime & Trade"
    } else if k.contains("Bank") || k.contains("Bourse") || k.contains("Monetary") || k.contains("Currency") || k.contains("Specul") || k.contains("Monopoly") || k.contains("Financial") || k.contains("Ticker") || k.contains("Scandal") || k.contains("Fiscal") {
        "Finance & Scandal"
    } else if k.contains("Naval") || k.contains("Military") || k.contains("Fortress") || k.contains("Aviation") || k.contains("Dreadnought") || k.contains("Conscription") || k.contains("Impressment") || k.contains("Intelligence") || k.contains("Broadsheet Celebrity") || k.contains("Garrison") {
        "Military & Defense"
    } else if k.contains("Harvest") || k.contains("Agron") || k.contains("Land") || k.contains("Rural") || k.contains("Salt") || k.contains("Forest") || k.contains("Greens") || k.contains("Agricultural") || k.contains("Granary") {
        "Agrarian & Land"
    } else if k.contains("Canal") || k.contains("Highway") || k.contains("Underground") || k.contains("Hydro") || k.contains("Urban") || k.contains("Standard Time") || k.contains("Fire") || k.contains("Assembly") || k.contains("Resource") || k.contains("Industrial") || k.contains("Synthetic") || k.contains("World") {
        "Industry & Works"
    } else if k.contains("Science") || k.contains("Academy") || k.contains("Scientific") || k.contains("University") || k.contains("Medical") || k.contains("Geological") || k.contains("Atlas") || k.contains("International Prize") || k.contains("Postal") || k.contains("Communications") || k.contains("Schooling") || k.contains("Skilled") || k.contains("Examinations") {
        "Science & Press"
    } else if k.contains("Arts") || k.contains("Cultural") || k.contains("Avant-Garde") || k.contains("Opera") || k.contains("Salons") || k.contains("Modernist") || k.contains("Games") {
        "Culture & Arts"
    } else if k.contains("Constitutional") || k.contains("Passport") || k.contains("Censorship") || k.contains("Judicial") || k.contains("Reform") {
        "Law & Reform"
    } else if k.contains("Charter") || k.contains("Dominion") || k.contains("Autonomy") || k.contains("Federation") || k.contains("Assembly") || k.contains("Customs Union") {
        "Charter & Dominion"
    } else if k.contains("Polar") || k.contains("Auroral") || k.contains("Sledge") || k.contains("Ice") || k.contains("Drift Log") {
        "Expedition & Polar"
    } else if k.contains("Steppe") || k.contains("Grazing") || k.contains("Mercenary") || k.contains("Exiled") || k.contains("Mobile Forge") || k.contains("Bardic") || k.contains("Settlement") || k.contains("Nomadic") {
        "Nomads & Camps"
    } else if k.contains("Succession") || k.contains("Progress") || k.contains("Lion's Mouth") || k.contains("Liberum") || k.contains("Confederation") || k.contains("Kurultai") || k.contains("Synod") || k.contains("Calculating") || k.contains("Workers' Congress") || k.contains("Palace Coup") || k.contains("Patronage Audit") || k.contains("Grain Dole") {
        "Government & Regime"
    } else if k.contains("Diplomatic") || k.contains("Wedding") || k.contains("Etiquette") || k.contains("Trade Policy") || k.contains("Envoy") || k.contains("Treaty") || k.contains("Tariff") || k.contains("Festival") {
        "Diplomacy"
    } else {
        "Crown & Court"
    }
}

/// Returns a deterministic visual framing/tint variant (`0..=7`) spread across reused paintings.
pub fn banner_variant_for(tpl: &EventTemplate) -> u8 {
    // Prime multiplier avoids consecutive events in the same theme sharing a variant index.
    ((tpl.kind as u16 * 5 + tpl.min_year % 7) % 8) as u8
}

pub const CRISIS_CHAIN_TEMPLATES: [EventTemplate; EVENT_CHAIN_COUNT] = [
    EventTemplate {
        kind: 120, min_year: 1667, max_year: 1936, preferred_ig: 1, highlights_leader: false,
        theme: THEME_GUILDHALL, kicker: "Crisis Chain · Stage II · Financial Panic",
        title: "The Exchange Panic & Bailout",
        prose: "Earlier speculative fervor has finally cracked the bourse. Margin clerks ring emergency bells as depositors queue outside the clearinghouses demanding specie before sundown.",
        choices: [
            ch(
                "Backstop the Clearinghouses",
                "Prevent a bank run at heavy treasury cost",
                "Restore calm on the exchange floor using public bullion reserves.",
                eff(-24000.0, 6000.0, 0.04, 0.0, 8.0, 0.0, 0.015, -0.04, 0.0, 0.16, 0.020, 4, -0.06, 0.0, 0),
            ),
            ch(
                "Enact Strict Reserve Auditing",
                "Cleanse bad paper while shrinking quick credit",
                "Force every chartered house to publish true coin-to-note ratios.",
                eff(-4000.0, -3500.0, 0.07, 10.0, 12.0, 4.0, -0.025, -0.02, 0.005, -0.08, -0.010, 3, 0.14, 0.0, 0),
            ),
            ch(
                "Let Insolvent Houses Fail",
                "Spare the treasury, risk wider commercial unrest",
                "Refuse state bailouts and let market discipline clear the ledger.",
                eff(4000.0, -8000.0, -0.04, 0.0, -6.0, 0.0, -0.030, 0.07, 0.0, -0.18, -0.025, 2, 0.10, 0.0, 0),
            ),
        ],
    },
    EventTemplate {
        kind: 121, min_year: 1667, max_year: 1936, preferred_ig: 2, highlights_leader: false,
        theme: THEME_FOUNDRY, kicker: "Crisis Chain · Stage II · Labor Showdown",
        title: "The General Strike & Charter",
        prose: "What began as a local dispute has hardened into a coordinated walkout across workshops, docks, and rail yards. Delegates deliver a single ultimatum to the ministry steps.",
        choices: [
            ch(
                "Sign a Wage & Hours Charter",
                "End the strike peacefully and win workers' trust",
                "Guarantee safer shifts and arbitrated pay across major industries.",
                eff(-16000.0, -4000.0, 0.06, -5.0, 10.0, 0.0, 0.010, -0.09, 0.004, 0.22, 0.028, 1, -0.12, 0.0, 0),
            ),
            ch(
                "Appoint a Tripartite Tribunal",
                "Split the difference between owners and guilds",
                "Bring masters, stewards, and jurists into one binding court.",
                eff(-6000.0, 0.0, 0.04, 5.0, 6.0, 3.0, 0.0, -0.05, 0.0, 0.08, 0.010, 3, 0.12, 0.0, 0),
            ),
            ch(
                "Order Troops to Reopen Yards",
                "Restore output fast at severe unrest cost",
                "Break the picket lines by force and prosecute strike committees.",
                eff(3000.0, 5000.0, -0.07, 15.0, -8.0, 0.0, -0.005, 0.10, 0.0, -0.26, -0.020, 6, 0.14, 0.0, 0),
            ),
        ],
    },
    EventTemplate {
        kind: 122, min_year: 1667, max_year: 1936, preferred_ig: 6, highlights_leader: true,
        theme: THEME_COURT, kicker: "Crisis Chain · Stage II · Media Phenomenon",
        title: "The Cult of Personality",
        prose: "Pamphlets, portraits, and front-page dispatches have turned a rising figure into a household idol. Crowds chant their name outside the ministry, forcing the cabinet to choose a course.",
        choices: [
            ch(
                "Elevate Them to Chief Herald",
                "Harness their popularity for the regime",
                "Grant a formal post and ride the public wave to stronger legitimacy.",
                eff(-5000.0, 0.0, 0.08, 15.0, 18.0, 0.0, 0.0, -0.05, 0.0, 0.18, 0.032, 3, -0.08, 0.22, 3),
            ),
            ch(
                "Bind Them to Constitutional Rules",
                "Channel celebrity into disciplined service",
                "Require joint signatures and public committee oversight on every decree.",
                eff(-2000.0, 2000.0, 0.05, 0.0, 8.0, 5.0, 0.0, -0.02, 0.004, -0.04, 0.0, 3, 0.14, 0.06, 1),
            ),
            ch(
                "Quietly Curtail Press Portraits",
                "Cool the hype before a faction splits",
                "Restrict subsidized reprints and redirect official praise to institutions.",
                eff(2000.0, 0.0, -0.02, 10.0, -5.0, 0.0, 0.0, 0.04, 0.0, -0.16, -0.028, 7, 0.10, -0.18, 0),
            ),
        ],
    },
    EventTemplate {
        kind: 123, min_year: 1667, max_year: 1936, preferred_ig: 3, highlights_leader: false,
        theme: THEME_OBSERVATORY, kicker: "Crisis Chain · Stage II · World Showcase",
        title: "The International Exposition",
        prose: "Building on recent technical triumphs, envoys and engineers arrive from across the world to judge our realm's grand pavilion of craft, energy, and invention.",
        choices: [
            ch(
                "Build a Monumental Iron Pavilion",
                "Huge prestige and research surge for coin",
                "Sparing no expense, turn the capital into the world's living showcase.",
                eff(-20000.0, 12000.0, 0.06, 0.0, 32.0, 18.0, 0.005, -0.04, 0.008, 0.18, 0.022, 4, 0.10, 0.08, 2),
            ),
            ch(
                "Host Trade & Patent Conventions",
                "Moderate prestige paired with commercial investment",
                "Turn exhibition halls into contract rooms for foreign buyers.",
                eff(-7000.0, 15000.0, 0.03, 0.0, 18.0, 10.0, -0.005, -0.02, 0.004, 0.12, 0.015, 1, 0.16, 0.0, 0),
            ),
            ch(
                "Stage a Modest Technical Symposium",
                "Save funds while advancing domestic scholars",
                "Focus on peer-reviewed papers and practical workshop demonstrations.",
                eff(-2000.0, 3000.0, 0.02, 0.0, 6.0, 14.0, 0.0, 0.0, 0.006, 0.10, 0.012, 0, -0.02, 0.0, 0),
            ),
        ],
    },
    EventTemplate {
        kind: 124, min_year: 1667, max_year: 1936, preferred_ig: 6, highlights_leader: false,
        theme: THEME_MILITARY, kicker: "Crisis Chain · Stage II · Frontier Tension",
        title: "The Midnight Mobilization Scare",
        prose: "Dispatches about rival arsenals and leaked cipher books spark rumors of imminent war. Generals press for immediate readiness while merchants dread closed trade lanes.",
        choices: [
            ch(
                "Fund Emergency Readiness Drills",
                "Strengthen military prestige and officer loyalty",
                "Call up coastal batteries and show steel along every frontier.",
                eff(-18000.0, -2000.0, 0.03, 10.0, 22.0, 4.0, 0.008, 0.02, 0.0, 0.22, 0.026, 1, -0.10, 0.12, 4),
            ),
            ch(
                "Publish Diplomatic De-Escalation Notes",
                "Calm markets and win international respect",
                "Open frontier inspections and reassure shipping houses at dawn.",
                eff(-3000.0, 5000.0, 0.05, 0.0, 10.0, 0.0, -0.010, -0.05, 0.0, -0.12, -0.014, 1, 0.16, 0.0, 0),
            ),
            ch(
                "Quietly Stockpile Arms Reserves",
                "Balance deterrence with lower public panic",
                "Purchase powder and coal through discreet private brokers.",
                eff(-9000.0, 0.0, 0.01, 5.0, 8.0, 2.0, 0.004, -0.01, 0.0, 0.08, 0.008, 3, 0.02, 0.0, 0),
            ),
        ],
    },
    EventTemplate {
        kind: 125, min_year: 1667, max_year: 1936, preferred_ig: 5, highlights_leader: false,
        theme: THEME_AGRARIAN, kicker: "Crisis Chain · Stage II · Relief Charter",
        title: "Emergency Granary & Sanitary Act",
        prose: "Weeks of strain across markets and tenements have forced parliament to confront public health and food security. Civic doctors and village elders unite behind a permanent relief bill.",
        choices: [
            ch(
                "Build Municipal Granaries & Clinics",
                "Cut unrest sharply and raise national literacy/health",
                "Stock public reserves before the next lean season strikes.",
                eff(-18000.0, 2000.0, 0.07, 0.0, 14.0, 4.0, -0.012, -0.10, 0.010, 0.20, 0.020, 3, 0.12, 0.0, 0),
            ),
            ch(
                "Partner with Guild Charities",
                "Lower relief expense using local societies",
                "Grant tax credits to parish kitchens and merchant hospices.",
                eff(-6000.0, 0.0, 0.03, 0.0, 6.0, 0.0, -0.004, -0.05, 0.004, 0.10, 0.010, 7, 0.14, 0.0, 0),
            ),
            ch(
                "Enforce Price Caps by Decree",
                "Cheap bread today, strained private investment",
                "Fix maximum retail prices for grain and medicine across all towns.",
                eff(-2000.0, -7000.0, -0.02, 10.0, -4.0, 0.0, -0.020, -0.03, 0.0, 0.12, 0.014, 1, -0.16, 0.0, 0),
            ),
        ],
    },
    // ======================= STAGE II VARIANT B & C EXPANSION (kinds 126..=137) =======================
    // Family 0: Financial Panic — Variant B (Credit Squeeze) & Variant C (Speculators' Tribunal)
    EventTemplate {
        kind: 126, min_year: 1667, max_year: 1936, preferred_ig: 1, highlights_leader: true,
        theme: THEME_COURT, kicker: "Crisis Chain · Stage II · Credit Squeeze",
        title: "The Sovereign Bond Walkout",
        prose: "With public debt already heavy, domestic bondholders refuse to roll over short-dated treasury notes without steep interest premiums. The finance ministry faces an empty auction room.",
        choices: [
            ch(
                "Pledge Customs Duties as Collateral",
                "Calm bond buyers immediately at lower future revenue",
                "Guarantee bond coupons directly from port customs receipts.",
                eff(-14000.0, 3000.0, 0.04, -6.0, 8.0, 0.0, -0.018, -0.02, 0.0, 0.14, 0.018, 0, -0.06, 0.06, 2),
            ),
            ch(
                "Issue Patriotic Forced Loans",
                "Refill the vault while angering wealthy creditors",
                "Mandate bond subscriptions across chartered houses and peers.",
                eff(18000.0, -9000.0, -0.05, 14.0, -6.0, 0.0, 0.012, 0.05, 0.0, -0.20, -0.024, 2, 0.10, -0.06, 0),
            ),
            ch(
                "Suspend Sinking-Fund Payments",
                "Preserve cash flow, dent prestige and market trust",
                "Buy one fiscal year to stabilize domestic production first.",
                eff(8000.0, -4000.0, -0.03, 0.0, -12.0, 0.0, 0.018, 0.03, 0.0, -0.10, -0.012, 5, 0.06, 0.0, 0),
            ),
        ],
    },
    EventTemplate {
        kind: 127, min_year: 1667, max_year: 1936, preferred_ig: 3, highlights_leader: true,
        theme: THEME_GUILDHALL, kicker: "Crisis Chain · Stage II · Speculators' Tribunal",
        title: "The Clearinghouse Audit & Trials",
        prose: "Sworn auditors have unsealed double ledgers naming directors, brokers, and well-placed deputies behind last season's bubble. Crowds pack the gallery awaiting a precedent.",
        choices: [
            ch(
                "Open Public Trials & Claw Back Gains",
                "High legitimacy and treasury fines, anger finance elite",
                "Try every syndicate officer in open court and seize tainted profits.",
                eff(12000.0, -5000.0, 0.08, 8.0, 12.0, 0.0, -0.010, -0.05, 0.004, 0.16, 0.022, 1, -0.18, 0.10, 1),
            ),
            ch(
                "Create a Permanent Banking Board",
                "Steady credit rules and moderate reform trust",
                "Replace ad-hoc trials with statutory audits and reserve caps.",
                eff(-4500.0, 4000.0, 0.05, 6.0, 8.0, 8.0, -0.015, -0.02, 0.003, 0.10, 0.012, 1, 0.04, 0.08, 2),
            ),
            ch(
                "Settle Quietly Through Fines",
                "Quick cash settlement with lingering public suspicion",
                "Avoid collapsing major houses by accepting sealed restitutions.",
                eff(6500.0, 2500.0, -0.04, -4.0, -4.0, 0.0, 0.004, 0.04, 0.0, -0.12, -0.015, 1, 0.14, -0.04, 0),
            ),
        ],
    },
    // Family 1: Labor Showdown — Variant B (Barricades) & Variant C (Arbitration Congress)
    EventTemplate {
        kind: 128, min_year: 1667, max_year: 1936, preferred_ig: 2, highlights_leader: true,
        theme: THEME_MILITARY, kicker: "Crisis Chain · Stage II · Urban Showdown",
        title: "Barricades Across the Foundry Quarter",
        prose: "After the earlier crackdown, anger hardened overnight. Carts, timber beams, and cobblestones now block every bridge into the foundry wards as rumors fly of armed militia clashes.",
        choices: [
            ch(
                "Declare Emergency Curfew & Clear Bridges",
                "Restore control swiftly at severe unrest and legitimacy loss",
                "Send cavalry and infantry before dusk to reopen the ironworks.",
                eff(-4000.0, 2000.0, -0.09, 18.0, -10.0, 0.0, 0.0, 0.12, 0.0, -0.28, -0.028, 6, 0.18, 0.08, 4),
            ),
            ch(
                "Offer General Amnesty & Parley",
                "De-escalate bloodshed with costly concessions",
                "Pull troops back from the squares and meet elected ward stewards.",
                eff(-14000.0, -3000.0, 0.06, -8.0, 6.0, 0.0, 0.008, -0.10, 0.003, 0.22, 0.032, 6, -0.14, 0.12, 3),
            ),
            ch(
                "Isolate & Starve Out the Barricades",
                "Lower casualties but stall production and swell resentment",
                "Hold the outer cordons until supply exhaustion ends the standoff.",
                eff(-7000.0, -6000.0, -0.03, 8.0, -4.0, 0.0, 0.004, 0.04, 0.0, -0.14, -0.014, 1, 0.06, 0.0, 0),
            ),
        ],
    },
    EventTemplate {
        kind: 129, min_year: 1667, max_year: 1936, preferred_ig: 4, highlights_leader: false,
        theme: THEME_GUILDHALL, kicker: "Crisis Chain · Stage II · Civic Bargaining",
        title: "The Guild Arbitration Congress",
        prose: "Building on your conciliatory response, delegates from masters, stewards, and civic jurists assemble in the town hall to draft permanent wage scales and apprenticeship rules.",
        choices: [
            ch(
                "Ratify Binding Arbitration Councils",
                "Cut unrest sharply and stabilize long-term output",
                "Require joint hearings before any lockout or strike may proceed.",
                eff(-9000.0, 3500.0, 0.07, 4.0, 12.0, 6.0, -0.006, -0.08, 0.006, 0.18, 0.022, 1, 0.08, 0.06, 1),
            ),
            ch(
                "Back Master-Led Shop Rules",
                "Boost private capital while disappointing workers",
                "Preserve employer discretion over piece-rates and hiring rosters.",
                eff(1500.0, 7500.0, -0.02, 6.0, 2.0, 4.0, -0.004, 0.05, 0.0, -0.14, -0.018, 1, 0.18, 0.0, 0),
            ),
            ch(
                "Fund Technical Safety Inspectorates",
                "Balanced reform boosting literacy and innovation",
                "Appoint trained engineers to enforce boiler and ventilation standards.",
                eff(-6500.0, 1500.0, 0.04, 2.0, 8.0, 12.0, 0.0, -0.05, 0.008, 0.12, 0.014, 3, 0.12, 0.0, 0),
            ),
        ],
    },
    // Family 2: Media Phenomenon — Variant B (Libel War) & Variant C (Underground Press)
    EventTemplate {
        kind: 130, min_year: 1667, max_year: 1936, preferred_ig: 3, highlights_leader: true,
        theme: THEME_OBSERVATORY, kicker: "Crisis Chain · Stage II · Press War",
        title: "The Libel War & Rival Dailies",
        prose: "Competing publishers now wage open warfare with caricatures, leaked drafts, and paid rumors. Readers flock to whichever paper prints the sharpest attack on the cabinet.",
        choices: [
            ch(
                "Enforce a Right-of-Reply Statute",
                "Cool libel storms while preserving open circulation",
                "Require rival papers to print verified corrections on page one.",
                eff(-2500.0, 0.0, 0.05, 4.0, 8.0, 6.0, 0.0, -0.04, 0.006, 0.12, 0.014, 4, 0.06, 0.08, 3),
            ),
            ch(
                "Fund a Semi-Official Gazette",
                "Counter hostile ink with loyal headlines",
                "Subsidize respected editors to frame cabinet achievements favorably.",
                eff(-9500.0, 0.0, 0.03, 8.0, 4.0, 0.0, 0.0, 0.01, 0.0, -0.08, 0.024, 3, -0.10, 0.14, 1),
            ),
            ch(
                "Levy Heavy Libel Damages in Court",
                "Silence the boldest critics, invite backlash",
                "Use courts to bankrupt reckless pamphlets and frighten printers.",
                eff(4500.0, -1500.0, -0.04, 12.0, -8.0, -2.0, 0.0, 0.05, -0.002, -0.18, -0.026, 0, 0.12, -0.08, 0),
            ),
        ],
    },
    EventTemplate {
        kind: 131, min_year: 1667, max_year: 1936, preferred_ig: 3, highlights_leader: true,
        theme: THEME_COURT, kicker: "Crisis Chain · Stage II · Underground Press",
        title: "The Smuggled Pamphlet Network",
        prose: "Forbidden tracts printed across the border now circulate inside bread crates and coat linings. Every seizure only doubles demand and turns anonymous authors into folk heroes.",
        choices: [
            ch(
                "Relax Censorship & Co-Opt Editors",
                "Deflate radical mystique at cost of authority",
                "Bring banned writers into licensed salons under ordinary law.",
                eff(-1500.0, 0.0, 0.05, -10.0, 10.0, 10.0, 0.0, -0.06, 0.010, 0.20, 0.028, 7, -0.12, 0.10, 3),
            ),
            ch(
                "Tighten Border & Postal Inspections",
                "Curb smuggling slowly while raising policing costs",
                "Station clerks at every coach depot and river crossing.",
                eff(-8500.0, -2000.0, -0.02, 14.0, -4.0, -2.0, 0.0, 0.04, -0.002, -0.14, -0.020, 7, 0.12, 0.0, 0),
            ),
            ch(
                "Commission Patriotic Broadsheets",
                "Compete for readers without extra police sweeps",
                "Distribute free illustrated almanacs celebrating realm history.",
                eff(-5500.0, 0.0, 0.03, 4.0, 8.0, 2.0, 0.0, -0.02, 0.004, 0.04, 0.008, 0, 0.08, 0.06, 0),
            ),
        ],
    },
    // Family 3: World Showcase — Variant B (Patent War) & Variant C (Cost Overrun Audit)
    EventTemplate {
        kind: 132, min_year: 1667, max_year: 1936, preferred_ig: 1, highlights_leader: false,
        theme: THEME_FOUNDRY, kicker: "Crisis Chain · Stage II · Patent Dispute",
        title: "The Patent War & Leaked Drawings",
        prose: "Foreign delegates at our technical showcase stand accused of sketching proprietary valves and turbine blades. Domestic inventors demand swift legal protection before copies flood export markets.",
        choices: [
            ch(
                "Enact a Modern Patent & Prize Office",
                "Huge innovation surge and industrialist loyalty",
                "Grant ironclad domestic monopolies alongside public inventor stipends.",
                eff(-7000.0, 9000.0, 0.04, 4.0, 12.0, 26.0, 0.0, -0.01, 0.006, 0.18, 0.022, 3, 0.12, 0.0, 0),
            ),
            ch(
                "Open Drawings for Licensing Fees",
                "Convert rivalry into fast treasury and investment royalties",
                "Set standard royalty rates allowing rival workshops to build legally.",
                eff(9500.0, 6000.0, 0.02, 0.0, 8.0, 12.0, -0.004, -0.01, 0.004, 0.10, 0.012, 3, 0.06, 0.0, 0),
            ),
            ch(
                "Expel Accused Foreign Agents",
                "Win national pride at prestige and diplomatic friction",
                "Seal exhibition halls and tighten engineering clearance rules.",
                eff(-2000.0, -2000.0, 0.02, 10.0, -8.0, 4.0, 0.0, 0.01, 0.0, -0.06, -0.008, 6, 0.14, 0.0, 0),
            ),
        ],
    },
    EventTemplate {
        kind: 133, min_year: 1667, max_year: 1936, preferred_ig: 4, highlights_leader: false,
        theme: THEME_OBSERVATORY, kicker: "Crisis Chain · Stage II · Budget Reckoning",
        title: "The Pavilion Overrun Scandal",
        prose: "Architects return to parliament requesting emergency funds to finish the grand exhibition halls before opening day. Opposition deputies call the project a gilded white elephant.",
        choices: [
            ch(
                "Cover the Overrun & Finish in Splendor",
                "Steep treasury hit for massive prestige and tourism",
                "Complete every glass dome and fountain ahead of foreign guests.",
                eff(-18000.0, 8000.0, 0.02, 0.0, 30.0, 10.0, 0.008, -0.03, 0.004, 0.12, 0.015, 0, -0.08, 0.0, 0),
            ),
            ch(
                "Scale Back to Permanent Workshops",
                "Lower cost while keeping useful buildings after closing",
                "Cancel ornamental towers and finish solid halls for future schools.",
                eff(-5000.0, 5000.0, 0.04, 4.0, 10.0, 14.0, -0.004, -0.02, 0.006, 0.10, 0.012, 3, 0.10, 0.0, 0),
            ),
            ch(
                "Force Private Syndicates to Pay",
                "Spare the treasury, cool investor enthusiasm",
                "Charge sponsors and exhibitors the balance of construction bills.",
                eff(4000.0, -7000.0, 0.01, 6.0, -6.0, 0.0, -0.006, 0.02, 0.0, -0.14, -0.018, 1, -0.12, 0.0, 0),
            ),
        ],
    },
    // Family 4: Frontier Tension — Variant B (Procurement Scandal) & Variant C (Peace League)
    EventTemplate {
        kind: 134, min_year: 1667, max_year: 1936, preferred_ig: 6, highlights_leader: true,
        theme: THEME_MILITARY, kicker: "Crisis Chain · Stage II · Arsenal Scandal",
        title: "The Defective Powder & Contract Inquiry",
        prose: "Emergency frontier readiness drills uncovered damp powder kegs, brittle steel barrels, and inflated invoices from well-connected contractors. Officers are furious.",
        choices: [
            ch(
                "Court-Martial Contractors & Reform Yards",
                "Restore real readiness and legitimacy, upset industrialists",
                "Seize faulty stock and build audited state-run proof houses.",
                eff(5000.0, -4000.0, 0.07, 10.0, 12.0, 8.0, -0.004, -0.03, 0.0, 0.20, 0.022, 1, -0.16, 0.14, 4),
            ),
            ch(
                "Replace Stock Quietly with Fresh Bids",
                "Quickly fix supplies without sparking cabinet collapse",
                "Issue new competitive tenders while suppressing dramatic leaks.",
                eff(-11000.0, 2000.0, 0.01, 4.0, 4.0, 4.0, 0.002, 0.0, 0.0, 0.06, 0.008, 1, 0.04, 0.04, 0),
            ),
            ch(
                "Shield Ministry Allies from Inquiry",
                "Save short-term coalition peace, risk unrest and prestige",
                "Blame damp coastal weather and close the file quietly.",
                eff(-3000.0, 4000.0, -0.07, -4.0, -12.0, 0.0, 0.004, 0.06, 0.0, -0.22, -0.022, 1, 0.14, -0.12, 0),
            ),
        ],
    },
    EventTemplate {
        kind: 135, min_year: 1667, max_year: 1936, preferred_ig: 3, highlights_leader: false,
        theme: THEME_COURT, kicker: "Crisis Chain · Stage II · Peace Movement",
        title: "The Neutrality & Peace Congress",
        prose: "Merchants, clergy, and scholars unite in a massive call for permanent arbitration treaties and lower armaments spending, challenging the officer corps' expansion plans.",
        choices: [
            ch(
                "Sponsor the Arbitration Charter",
                "Strong prestige, lower unrest, boosted investment, upset officers",
                "Commit the realm to formal cooling-off mediators before war.",
                eff(-2500.0, 9000.0, 0.06, -4.0, 18.0, 6.0, -0.010, -0.07, 0.006, 0.18, 0.020, 6, -0.18, 0.0, 0),
            ),
            ch(
                "Cut Only Luxury Naval Estimates",
                "Modest savings while maintaining core defense",
                "Trim ceremonial squadrons and keep border forts fully manned.",
                eff(7500.0, 3500.0, 0.02, 0.0, 6.0, 0.0, -0.004, -0.02, 0.0, 0.04, 0.006, 6, -0.06, 0.0, 0),
            ),
            ch(
                "Reject Neutrality as Dangerous Weakness",
                "Rally officers and hardliners at higher treasury tension",
                "Double down on deterrence while warning citizens of rival schemes.",
                eff(-6000.0, -2000.0, -0.02, 10.0, 6.0, 4.0, 0.006, 0.05, 0.0, -0.14, -0.016, 6, 0.20, 0.0, 0),
            ),
        ],
    },
    // Family 5: Relief Charter — Variant B (Urban Bread Line) & Variant C (Harbor Quarantine)
    EventTemplate {
        kind: 136, min_year: 1667, max_year: 1936, preferred_ig: 5, highlights_leader: false,
        theme: THEME_AGRARIAN, kicker: "Crisis Chain · Stage II · Bread Shortage",
        title: "Queues at the Empty Bakeries",
        prose: "With grain prices stubbornly high and earlier warnings unheeded, dawn queues stretch down whole avenues. Local prefects warn that one broken shopfront could ignite a citywide riot.",
        choices: [
            ch(
                "Import Emergency Grain by State Ships",
                "Rapidly cool unrest and inflation at heavy fiscal cost",
                "Charter foreign hulls at premium rates to flood urban bakeries.",
                eff(-21000.0, 0.0, 0.06, 0.0, 6.0, 0.0, -0.024, -0.11, 0.0, 0.22, 0.024, 1, 0.04, 0.0, 0),
            ),
            ch(
                "Issue Ration Cards & Civic Soup Kitchens",
                "Contain panic steadily with lower cash outflow",
                "Ensure every household receives a fixed loaf until harvest.",
                eff(-8500.0, -2000.0, 0.03, 6.0, 2.0, 0.0, -0.010, -0.06, 0.002, 0.12, 0.014, 1, -0.06, 0.0, 0),
            ),
            ch(
                "Send Troops to Guard Private Warehouses",
                "Protect merchant stock while risking violent backlash",
                "Enforce property rights against crowds demanding seized grain.",
                eff(1500.0, 3500.0, -0.08, 14.0, -8.0, 0.0, 0.012, 0.11, 0.0, -0.24, -0.024, 1, 0.14, 0.0, 0),
            ),
        ],
    },
    EventTemplate {
        kind: 137, min_year: 1667, max_year: 1936, preferred_ig: 1, highlights_leader: false,
        theme: THEME_MARITIME, kicker: "Crisis Chain · Stage II · Quarantine Crisis",
        title: "Yellow Flags Over the Great Harbor",
        prose: "Fever cases aboard incoming merchantmen force magistrates to weigh a strict port quarantine. Physicians plead for containment while shipping houses watch idle cargoes rot.",
        choices: [
            ch(
                "Enforce Full 40-Day Port Quarantine",
                "Protect inland health and unrest at steep trade cost",
                "Anchor suspect hulls outside the mole and disinfect every manifest.",
                eff(-9500.0, -7500.0, 0.05, 8.0, 6.0, 4.0, 0.008, -0.07, 0.006, -0.14, -0.018, 3, 0.16, 0.0, 0),
            ),
            ch(
                "Build Floating Lazaretto Inspection Stations",
                "Balanced medical science and steady harbor flow",
                "Fund rapid physician boarding teams to clear healthy vessels fast.",
                eff(-13000.0, 1500.0, 0.06, 4.0, 12.0, 14.0, -0.002, -0.06, 0.008, 0.12, 0.016, 3, 0.18, 0.0, 0),
            ),
            ch(
                "Keep Quays Open to Protect Freight",
                "Preserve commerce now, risk sharp unrest and illness",
                "Refuse delays that drive merchants toward rival free ports.",
                eff(4000.0, 6500.0, -0.06, -4.0, -6.0, 0.0, 0.004, 0.09, -0.004, 0.16, 0.018, 5, -0.20, 0.0, 0),
            ),
        ],
    },
];

/// Stage III Climax / Resolution Events (`kind = 140..=145`) triggered if a Stage II crisis escalates.
pub const CRISIS_CLIMAX_TEMPLATES: [EventTemplate; EVENT_CLIMAX_COUNT] = [
    EventTemplate {
        kind: 140, min_year: 1667, max_year: 1936, preferred_ig: 1, highlights_leader: true,
        theme: THEME_COURT, kicker: "Crisis Chain · Stage III · Climax",
        title: "The Great Clearinghouse Charter",
        prose: "Months of financial turbulence culminate in one decisive parliamentary session. The charter signed tonight will define your realm's currency, banking trust, and credit standing for a generation.",
        choices: [
            ch(
                "Establish an Independent Central Bank",
                "Permanent stability, prestige, and lower inflation",
                "Insulate the currency from short-term politics and speculative waves.",
                eff(-12000.0, 10000.0, 0.09, 6.0, 22.0, 10.0, -0.032, -0.06, 0.006, 0.14, 0.020, 3, 0.12, 0.12, 2),
            ),
            ch(
                "Nationalize Key Clearinghouses",
                "Strong state control and funds, shake private capital",
                "Bring credit allocation directly under treasury oversight.",
                eff(14000.0, -10000.0, 0.02, 16.0, 4.0, 4.0, -0.014, -0.02, 0.0, -0.20, -0.026, 2, 0.16, 0.06, 1),
            ),
            ch(
                "Restore Free-Banking Laissez-Faire",
                "Big private capital rebound at recurring volatility risk",
                "Remove emergency limits and let private banks compete freely.",
                eff(2000.0, 16000.0, -0.02, -6.0, 6.0, 6.0, 0.016, 0.04, 0.0, 0.22, 0.026, 2, -0.14, 0.0, 0),
            ),
        ],
    },
    EventTemplate {
        kind: 141, min_year: 1667, max_year: 1936, preferred_ig: 2, highlights_leader: true,
        theme: THEME_GUILDHALL, kicker: "Crisis Chain · Stage III · Climax",
        title: "The National Labor Accord",
        prose: "After strikes, lockouts, and heated debates across every foundry town, leaders from both sides await one lasting settlement to close the labor crisis for good.",
        choices: [
            ch(
                "Sign the Grand Social Compact",
                "Slash unrest permanently and win strong legitimacy",
                "Pair legal wage boards with modern factory safety protections.",
                eff(-18000.0, 4000.0, 0.10, 0.0, 18.0, 8.0, -0.004, -0.14, 0.010, 0.24, 0.028, 1, 0.02, 0.14, 3),
            ),
            ch(
                "Enforce a Corporatist Guild Peace",
                "High authority and stable output under strict law",
                "Replace independent unions with mandatory state-chartered syndicates.",
                eff(-6000.0, 8000.0, 0.02, 18.0, 4.0, 4.0, -0.008, -0.06, 0.0, -0.10, -0.014, 6, 0.16, 0.06, 1),
            ),
            ch(
                "Proclaim Martial Labor Discipline",
                "Short-term profits at deep popular alienation",
                "Break remaining committees and prioritize industrial quotas.",
                eff(4000.0, 12000.0, -0.10, 22.0, -12.0, 0.0, -0.006, 0.12, 0.0, -0.30, -0.030, 1, 0.20, 0.0, 0),
            ),
        ],
    },
    EventTemplate {
        kind: 142, min_year: 1667, max_year: 1936, preferred_ig: 3, highlights_leader: true,
        theme: THEME_OBSERVATORY, kicker: "Crisis Chain · Stage III · Climax",
        title: "The Press & Republic Reckoning",
        prose: "What began as viral pamphlets and rival headlines now forces a permanent decision on how public opinion, press freedom, and charismatic leaders shape the state.",
        choices: [
            ch(
                "Guarantee Constitutional Press Freedom",
                "Boost literacy, prestige, and legitimacy sharply",
                "Shield independent reporting as a vital check on every ministry.",
                eff(-4000.0, 2000.0, 0.09, -8.0, 20.0, 16.0, 0.0, -0.09, 0.014, 0.22, 0.026, 7, -0.08, 0.12, 3),
            ),
            ch(
                "Create a Public Information Council",
                "Balance guidance and authority with moderate calm",
                "Keep licensed dailies open beneath an official press charter.",
                eff(-7000.0, 0.0, 0.04, 12.0, 6.0, 4.0, 0.0, -0.03, 0.004, 0.04, 0.006, 0, 0.08, 0.10, 1),
            ),
            ch(
                "Centralize All Papers Under the Crown",
                "Maximum authority and loyal leader hype at unrest cost",
                "Fold private sheets into one state publishing syndicate.",
                eff(-9000.0, -3000.0, -0.05, 22.0, -8.0, -6.0, 0.0, 0.07, -0.004, -0.22, -0.026, 6, 0.14, 0.20, 0),
            ),
        ],
    },
    EventTemplate {
        kind: 143, min_year: 1667, max_year: 1936, preferred_ig: 3, highlights_leader: false,
        theme: THEME_FOUNDRY, kicker: "Crisis Chain · Stage III · Climax",
        title: "Legacy of the Grand Exhibition",
        prose: "As foreign envoys prepare to depart, your cabinet decides what endures from the grand showcase: a permanent science institute, an export exchange, or a fiscal dividend.",
        choices: [
            ch(
                "Found a Royal Institute of Technology",
                "Huge lasting research surge and literacy gain",
                "Convert the main glass hall into laboratories and lecture theaters.",
                eff(-14000.0, 6000.0, 0.06, 0.0, 26.0, 32.0, 0.0, -0.05, 0.012, 0.20, 0.024, 1, 0.10, 0.0, 0),
            ),
            ch(
                "Turn Halls into a Permanent Trade Fair",
                "Massive investment capital and prestige dividend",
                "Host annual continental auctions for tools, cloth, and engines.",
                eff(-6000.0, 20000.0, 0.04, 0.0, 20.0, 12.0, -0.006, -0.03, 0.004, 0.18, 0.020, 4, 0.14, 0.0, 0),
            ),
            ch(
                "Auction Grounds to Repay Public Debt",
                "Strong cash return with modest lingering prestige",
                "Sell exhibition plots to developers and replenish the vault.",
                eff(18000.0, 4000.0, 0.02, 0.0, 6.0, 0.0, -0.012, 0.0, 0.0, -0.06, -0.008, 0, 0.06, 0.0, 0),
            ),
        ],
    },
    EventTemplate {
        kind: 144, min_year: 1667, max_year: 1936, preferred_ig: 6, highlights_leader: true,
        theme: THEME_MILITARY, kicker: "Crisis Chain · Stage III · Climax",
        title: "The Frontier Convention",
        prose: "After months of alerts, arsenal audits, and diplomatic friction, neighboring courts wait to see whether your realm seals a lasting defensive doctrine or signs a landmark frontier peace.",
        choices: [
            ch(
                "Ratify the General Staff Doctrine",
                "Strong military prestige and disciplined officer loyalty",
                "Modernize command, supply lines, and coastal fortifications.",
                eff(-16000.0, 2000.0, 0.05, 12.0, 24.0, 14.0, 0.004, -0.02, 0.0, 0.24, 0.024, 1, -0.04, 0.16, 4),
            ),
            ch(
                "Sign the Frontier Neutrality Treaty",
                "Cool unrest, boost trade confidence and global standing",
                "Demilitarize disputed crossings under mutual observer teams.",
                eff(-4000.0, 14000.0, 0.08, -2.0, 22.0, 6.0, -0.014, -0.08, 0.004, -0.08, -0.012, 1, 0.20, 0.08, 3),
            ),
            ch(
                "Hold Armed Parity Without Treaties",
                "Balanced sovereignty with modest cash savings",
                "Maintain flexible reserves while keeping foreign hands off borders.",
                eff(4000.0, 4000.0, 0.02, 6.0, 8.0, 4.0, -0.004, -0.02, 0.0, 0.08, 0.008, 3, 0.04, 0.04, 0),
            ),
        ],
    },
    EventTemplate {
        kind: 145, min_year: 1667, max_year: 1936, preferred_ig: 5, highlights_leader: false,
        theme: THEME_AGRARIAN, kicker: "Crisis Chain · Stage III · Climax",
        title: "The Permanent Public Health Act",
        prose: "The prolonged strain on food supply and urban clinics reaches its final reading. Passing a permanent charter promises safer cities and full granaries across future generations.",
        choices: [
            ch(
                "Enact Universal Sanitation & Granaries",
                "Major calm, literacy, legitimacy, and steady inflation",
                "Establish permanent municipal reserves and clean-water boards.",
                eff(-19000.0, 6000.0, 0.10, 2.0, 18.0, 10.0, -0.018, -0.14, 0.014, 0.22, 0.022, 3, 0.16, 0.0, 0),
            ),
            ch(
                "Charter Regional Insurance Guilds",
                "Lower state cost with strong local merchant buy-in",
                "Pool funds from parishes, masters, and port towns.",
                eff(-7000.0, 8000.0, 0.06, 2.0, 10.0, 4.0, -0.008, -0.07, 0.006, 0.14, 0.014, 7, 0.14, 0.0, 0),
            ),
            ch(
                "Keep Emergency Powers Temporary",
                "Save treasury now, risk future unrest flare-ups",
                "Sunset relief taxes once prices return to seasonal norms.",
                eff(6000.0, 4000.0, -0.04, 6.0, -4.0, 0.0, 0.006, 0.05, 0.0, -0.12, -0.014, 1, 0.10, 0.0, 0),
            ),
        ],
    },
];

/// Returns the crisis family (`0..=5`) for any Stage II (`120..=137`) or Stage III (`140..=145`) event.
pub fn crisis_family_for_kind(kind: u8) -> Option<u8> {
    match kind {
        120 | 126 | 127 | 140 => Some(0), // Financial
        121 | 128 | 129 | 141 => Some(1), // Labor
        122 | 130 | 131 | 142 => Some(2), // Media
        123 | 132 | 133 | 143 => Some(3), // Showcase
        124 | 134 | 135 | 144 => Some(4), // Frontier
        125 | 136 | 137 | 145 => Some(5), // Relief
        _ => None,
    }
}

pub fn crisis_family_name(family: u8) -> &'static str {
    match family {
        0 => "Financial Panic",
        1 => "Labor Showdown",
        2 => "Media Storm",
        3 => "World Showcase",
        4 => "Frontier Tension",
        _ => "Relief & Health",
    }
}

pub fn crisis_variant_label(kind: u8) -> &'static str {
    match kind {
        120 => "Liquidity Run",
        126 => "Credit Squeeze",
        127 => "Speculators' Tribunal",
        121 => "General Strike",
        128 => "Urban Barricades",
        129 => "Arbitration Congress",
        122 => "Cult of Personality",
        130 => "Press Libel War",
        131 => "Underground Press",
        123 => "Grand Exposition",
        132 => "Patent Dispute",
        133 => "Budget Reckoning",
        124 => "Mobilization Scare",
        134 => "Arsenal Scandal",
        135 => "Peace Congress",
        125 => "Granary & Health Bill",
        136 => "Bread Line Crisis",
        137 => "Harbor Quarantine",
        140..=145 => "Climax Resolution",
        _ => "Aftermath",
    }
}

pub fn crisis_reason_label(reason: u8) -> &'static str {
    match reason {
        0 => "Direct Escalation",
        1 => "High Unrest",
        2 => "Debt Strain",
        3 => "Conciliation Path",
        4 => "High Inflation",
        5 => "Active War",
        6 => "Press Crackdown",
        7 => "Reform Audit",
        _ => "Chain Aftermath",
    }
}

pub fn crisis_pressure_hint(family: u8) -> &'static str {
    match family {
        0 => "Debt > 45% of GDP or inflation > 4% raises tension",
        1 => "Average unrest > 12% or harsh tax raises tension",
        2 => "Low legitimacy (< 50%) or unrest > 12% raises tension",
        3 => "Debt > 40% of GDP or inflation > 3% raises tension",
        4 => "Active wars or unrest > 15% raise tension",
        _ => "High grain prices or unrest > 10% raise tension",
    }
}

fn avg_country_unrest(state: &SimState, country_id: usize) -> f32 {
    let mut sum = 0.0f32;
    let mut count = 0u32;
    for s in 0..state.n_states {
        if state.state_owner[s] == country_id as i32 {
            sum += state.state_unrest[s];
            count += 1;
        }
    }
    if count == 0 { 0.0 } else { sum / count as f32 }
}

/// Branching Stage II selector: picks one of 3 distinct Stage II variants per crisis family
/// based on the player's Stage I choice AND live realm conditions.
/// Returns `(stage2_kind, family, delay_weeks, reason_code)`.
pub fn select_stage2_variant(
    state: &SimState,
    country_id: usize,
    stage1_kind: u8,
    choice_index: u8,
) -> Option<(u8, u8, u32, u8)> {
    let debt_gdp = if country_id < state.n_countries {
        state.country_debt[country_id] / state.country_gdp[country_id].max(1.0)
    } else {
        0.0
    };
    let infl = if country_id < state.n_countries {
        state.country_inflation[country_id]
    } else {
        0.0
    };
    let leg = if country_id < state.n_countries {
        state.country_legitimacy[country_id]
    } else {
        0.65
    };
    let unrest = avg_country_unrest(state, country_id);
    let at_war = state.wars.iter().any(|w| {
        w.active && (w.attacker_id == country_id as u16 || w.defender_id == country_id as u16)
    });

    match stage1_kind {
        // Family 0: Financial Panic
        18 | 23 | 27 | 41 | 56 | 58 | 77 | 105 if choice_index != 2 => {
            if debt_gdp >= 0.40 || infl >= 0.04 {
                Some((126, 0, 14, if debt_gdp >= 0.40 { 2 } else { 4 }))
            } else if choice_index == 1 || stage1_kind == 18 || stage1_kind == 56 {
                Some((127, 0, 16, 7))
            } else {
                Some((120, 0, 16, 0))
            }
        }
        // Family 1: Labor Showdown
        38 | 59 | 69 | 72 | 80 | 84 | 96 if choice_index == 0 || choice_index == 2 => {
            if choice_index == 2 || unrest >= 0.16 {
                Some((128, 1, 13, 1))
            } else if choice_index == 0 && leg >= 0.50 {
                Some((129, 1, 15, 3))
            } else {
                Some((121, 1, 14, 0))
            }
        }
        // Family 2: Media Phenomenon
        10 | 11 | 22 | 33 | 34 | 35 | 45 | 73 | 93 | 109 if choice_index == 0 => {
            if leg < 0.52 || unrest >= 0.15 {
                Some((131, 2, 16, 6))
            } else if stage1_kind == 10 || stage1_kind == 73 || stage1_kind == 109 {
                Some((130, 2, 15, 0))
            } else {
                Some((122, 2, 18, 0))
            }
        }
        // Family 3: World Showcase
        12 | 25 | 31 | 37 | 44 | 51 | 79 | 90 | 92 | 94 | 95 | 104 | 106 | 108 if choice_index == 0 => {
            if debt_gdp >= 0.35 || state.country_treasury.get(country_id).copied().unwrap_or(0.0) < 0.0 {
                Some((133, 3, 17, 2))
            } else if stage1_kind == 31 || stage1_kind == 44 || stage1_kind == 79 || stage1_kind == 94 {
                Some((132, 3, 16, 7))
            } else {
                Some((123, 3, 20, 0))
            }
        }
        // Family 4: Frontier Tension
        29 | 46 | 48 | 53 | 82 | 99 | 107 if choice_index == 0 => {
            if at_war || unrest >= 0.18 {
                Some((134, 4, 13, if at_war { 5 } else { 1 }))
            } else if leg >= 0.62 && (stage1_kind == 53 || stage1_kind == 82) {
                Some((135, 4, 16, 3))
            } else {
                Some((124, 4, 14, 0))
            }
        }
        // Family 5: Relief & Health
        14 | 26 | 32 | 52 | 61 | 65 | 86 | 103 if choice_index == 0 || choice_index == 2 => {
            if choice_index == 2 && unrest >= 0.12 {
                Some((136, 5, 13, 1))
            } else if stage1_kind == 26 || stage1_kind == 52 || stage1_kind == 65 || stage1_kind == 103 {
                Some((137, 5, 15, 0))
            } else {
                Some((125, 5, 15, 3))
            }
        }
        _ => None,
    }
}

/// Optional Stage III Climax trigger when a Stage II choice leaves a crisis unresolved or escalated.
/// Returns `(stage3_kind, family, delay_weeks, reason_code)`.
pub fn select_stage3_climax(stage2_kind: u8, choice_index: u8) -> Option<(u8, u8, u32, u8)> {
    let family = crisis_family_for_kind(stage2_kind)?;
    if stage2_kind >= EVENT_CLIMAX_FIRST_KIND {
        return None;
    }
    // Choice 2 (hardline / unmitigated risk) or choice 0 on bold showcase/escalation triggers Stage III climax.
    let escalates = match family {
        0 => choice_index == 2 || (stage2_kind == 126 && choice_index == 1),
        1 => choice_index == 2 || (stage2_kind == 128 && choice_index == 0),
        2 => choice_index == 0 || choice_index == 2,
        3 => choice_index == 0,
        4 => choice_index == 0 || (stage2_kind == 134 && choice_index == 2),
        5 => choice_index == 2 || (stage2_kind == 136 && choice_index == 2),
        _ => false,
    };
    if !escalates {
        return None;
    }
    let reason = if choice_index == 2 { 0 } else { 1 };
    Some((EVENT_CLIMAX_FIRST_KIND + family, family, 18, reason))
}

/// Backwards-compatible wrapper returning the default `(chain_stage2_kind, delay_weeks)`.
pub fn chain_followup_for(kind: u8, choice_index: u8) -> Option<(u8, u32)> {
    match kind {
        18 | 23 | 27 | 41 | 56 | 58 | 77 | 105 if choice_index != 2 => Some((120, 16)),
        38 | 59 | 69 | 72 | 80 | 84 | 96 if choice_index == 0 || choice_index == 2 => Some((121, 14)),
        10 | 11 | 22 | 33 | 34 | 35 | 45 | 73 | 93 | 109 if choice_index == 0 => Some((122, 18)),
        12 | 25 | 31 | 37 | 44 | 51 | 79 | 90 | 92 | 94 | 95 | 104 | 106 | 108 if choice_index == 0 => Some((123, 20)),
        29 | 46 | 48 | 53 | 82 | 99 | 107 if choice_index == 0 => Some((124, 14)),
        14 | 26 | 32 | 52 | 61 | 65 | 86 | 103 if choice_index == 0 || choice_index == 2 => Some((125, 15)),
        _ => None,
    }
}

/// Global living-world, polar, nomadic, charter, and government-machine events (`kind = 150..=203`, 54 templates × 3 choices = 162 variants).
/// Kept in a dedicated contiguous band so all existing save kinds (`10..=117`, `120..=137`, `140..=145`) remain unchanged.
pub const GLOBAL_EVENT_TEMPLATES: [EventTemplate; EVENT_GLOBAL_COUNT] = [
    // ======================= DAUGHTER COUNTRIES & CHARTERS (kinds 150..=156) =======================
    EventTemplate {
        kind: 150, min_year: 1667, max_year: 1936, preferred_ig: 1, highlights_leader: false,
        theme: THEME_GUILDHALL, kicker: "Charter Renegotiation",
        title: "Dominion Factors Dispute Revenue Shares",
        prose: "Merchants representing a distant daughter realm arrive with double-checked shipping books, arguing that metropolitan dues drain the cash needed to widen frontier roads and docks. Their charter comes up for renewal before the next sailing season.",
        choices: [
            ch("Lower Tribute & Grant Trade Freedom", "+£3,600 Inv. Pool, +0.03 Legit., -5% Unrest, +10 Merchants", "“Rich partners buy twice as much as squeezed tenants.”",
               eff(-1800.0, 3600.0, 0.03, -4.0, 6.0, 2.0, 0.0, -0.05, 0.0, 0.10, 0.02, 0, -0.06, 0.0, 0)),
            ch("Hold the Existing Charter Terms", "+£2,800 Treasury, +6 Auth, +2% Unrest", "“A signed seal stands until its ink fades.”",
               eff(2800.0, 0.0, 0.0, 6.0, 0.0, 0.0, 0.0, 0.02, 0.0, -0.06, -0.01, 0, 0.06, 0.0, 0)),
            ch("Tighten Factor Audits & Collect Arrears", "+£5,200 Treasury, +10 Auth, +5% Unrest, -14 Merchants", "“Every bale crossing the quay pays the mother vault.”",
               eff(5200.0, -1400.0, -0.03, 10.0, -4.0, 0.0, 0.002, 0.05, 0.0, -0.14, -0.02, 0, 0.10, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 151, min_year: 1720, max_year: 1936, preferred_ig: 3, highlights_leader: true,
        theme: THEME_COURT, kicker: "Autonomy Petition",
        title: "Overseas Assembly Seeks Home-Rule Charter",
        prose: "Elected deputies from a thriving frontier dominion petition for the right to levy local taxes and appoint regional magistrates. Crowds across the dominion cheer their delegates as speakers of fair self-rule.",
        choices: [
            ch("Grant Responsible Home Rule", "+0.05 Legit., +12 Prestige, -6% Unrest, +1 Diplo", "“Trust distant councils before they become distant enemies.”",
               eff(-1200.0, 1800.0, 0.05, -8.0, 12.0, 4.0, 0.0, -0.06, 0.006, 0.16, 0.025, 6, -0.08, 0.10, 3)),
            ch("Share Seats on an Advisory Board", "+0.02 Legit., +4 Prestige, -2% Unrest", "“Give loud voices a desk inside the capital.”",
               eff(-400.0, 600.0, 0.02, 0.0, 4.0, 2.0, 0.0, -0.02, 0.002, 0.06, 0.01, 6, 0.02, 0.04, 0)),
            ch("Dissolve the Petitioning Session", "+12 Auth, +5% Unrest, -0.04 Legit., +10 Officers", "“The realm speaks through one indivisible crown.”",
               eff(0.0, 0.0, -0.04, 12.0, -6.0, 0.0, 0.0, 0.05, 0.0, -0.14, -0.02, 6, 0.10, -0.06, 0)),
        ],
    },
    EventTemplate {
        kind: 152, min_year: 1667, max_year: 1900, preferred_ig: 1, highlights_leader: false,
        theme: THEME_MARITIME, kicker: "Charter Shipping Boom",
        title: "Chartered Fleet Opens a New Spice & Timber Line",
        prose: "Fast merchant hulls returning from a sister colony report brisk profits in cedar masts, resin, indigo, and tea. Rival brokers clamor for a share of the newly charted anchorage.",
        choices: [
            ch("Open the Line to Free Merchants", "+£5,400 Inv. Pool, +8 Prestige, +3% Merchants", "“More keels mean richer customs across every dock.”",
               eff(800.0, 5400.0, 0.01, -2.0, 8.0, 4.0, -0.003, -0.02, 0.0, 0.14, 0.03, 0, -0.04, 0.0, 0)),
            ch("Expand the Monopoly Fleet", "+£3,800 Treasury, +£2,400 Inv. Pool, -8 Burghers", "“One disciplined company keeps pirates and price-wars at bay.”",
               eff(3800.0, 2400.0, 0.01, 4.0, 4.0, 0.0, 0.002, 0.01, 0.0, 0.04, 0.01, 4, -0.08, 0.0, 0)),
            ch("Stockpile Timber for the Battle Fleet", "-£1,800, +12 Officers, +10 Prestige, +6 Innov.", "“Sound masts outlast a single season of spice profit.”",
               eff(-1800.0, 1200.0, 0.02, 6.0, 10.0, 6.0, 0.0, 0.0, 0.0, -0.06, -0.01, 6, 0.12, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 153, min_year: 1680, max_year: 1936, preferred_ig: 4, highlights_leader: false,
        theme: THEME_COURT, kicker: "Local Assembly Demand",
        title: "Frontier Council Rejects Absentee Governors",
        prose: "Taxpayers along the border province refuse to seat a governor who has never walked their river crossings. Town elders demand a native-born deputy backed by local sureties.",
        choices: [
            ch("Appoint a Respected Local Deputy", "+0.04 Legit., -5% Unrest, +12 Burghers", "“Men who drink from the river keep its bridges standing.”",
               eff(-600.0, 1000.0, 0.04, -4.0, 4.0, 0.0, 0.0, -0.05, 0.004, 0.12, 0.02, 0, -0.08, 0.0, 0)),
            ch("Pair a Metropolitan Envoy with Local Elders", "+0.02 Legit., -2% Unrest, +4 Auth", "“Two seals check each other's haste.”",
               eff(-200.0, 400.0, 0.02, 4.0, 2.0, 0.0, 0.0, -0.02, 0.0, 0.04, 0.01, 0, 0.02, 0.0, 0)),
            ch("Enforce the Absentee Appointment", "+10 Auth, +4% Unrest, +10 Nobles", "“Central rank cannot bend to provincial pride.”",
               eff(1000.0, 0.0, -0.03, 10.0, -2.0, 0.0, 0.0, 0.04, 0.0, -0.10, -0.015, 0, 0.10, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 154, min_year: 1740, max_year: 1936, preferred_ig: 3, highlights_leader: true,
        theme: THEME_COURT, kicker: "Frontier Federation",
        title: "Sister Settlements Propose a Border Union",
        prose: "Three neighboring daughter territories propose merging their postal roads, militia drills, and customs gates into a single defensive federation. Diplomats debate whether unity strengthens the whole empire or creates an overly proud junior rival.",
        choices: [
            ch("Sponsor the Federal Charter", "-£2,400, +16 Prestige, +£3,600 Inv. Pool, +1 Diplo", "“A single arch bears far heavier winters than three lone stones.”",
               eff(-2400.0, 3600.0, 0.04, -4.0, 16.0, 8.0, 0.0, -0.04, 0.006, 0.14, 0.02, 6, 0.06, 0.10, 3)),
            ch("Link Trade & Roads Only", "+£2,200 Inv. Pool, +6 Prestige, +2 Auth", "“Share the freight wagons while keeping separate ledgers.”",
               eff(-600.0, 2200.0, 0.02, 2.0, 6.0, 4.0, -0.002, -0.01, 0.002, 0.06, 0.01, 6, 0.02, 0.04, 0)),
            ch("Keep Provinces Divided", "+12 Auth, +3% Unrest, -6 Prestige", "“Three modest charters are easier to audit than one league.”",
               eff(1400.0, -800.0, -0.02, 12.0, -6.0, 0.0, 0.0, 0.03, 0.0, -0.08, -0.015, 0, 0.08, -0.04, 0)),
        ],
    },
    EventTemplate {
        kind: 155, min_year: 1685, max_year: 1936, preferred_ig: 1, highlights_leader: false,
        theme: THEME_MARITIME, kicker: "Customs Union Friction",
        title: "Sister Ports Protest Metropolitan Tariffs",
        prose: "Harbor guilds across the daughter realm complain that high duties on foreign iron and cloth stall local workshops. Smugglers already undercut official warehouses along quiet bays.",
        choices: [
            ch("Create a Mutual Free-Trade Zone", "+£4,200 Inv. Pool, -0.006 Infl., -3% Unrest", "“Clear the toll gates and watch every port swell.”",
               eff(-1200.0, 4200.0, 0.02, -4.0, 6.0, 2.0, -0.006, -0.03, 0.0, 0.14, 0.025, 0, -0.06, 0.0, 0)),
            ch("Offer Narrow Industrial Rebates", "+£1,600 Treasury, +£1,600 Inv. Pool", "“Lower duties on tools and rails, keep them on luxuries.”",
               eff(1600.0, 1600.0, 0.01, 0.0, 2.0, 2.0, -0.002, -0.01, 0.0, 0.04, 0.01, 0, 0.02, 0.0, 0)),
            ch("Double Patrols Against Smuggling", "+£2,600 Treasury, +8 Auth, +4% Unrest", "“Respect for imperial duties starts at the customs buoy.”",
               eff(2600.0, -1000.0, -0.02, 8.0, -2.0, 0.0, 0.003, 0.04, 0.0, -0.10, -0.015, 6, 0.08, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 156, min_year: 1760, max_year: 1936, preferred_ig: 1, highlights_leader: false,
        theme: THEME_GUILDHALL, kicker: "Chartered Mint Dispute",
        title: "Dominion Bank Prints Local Clearing Notes",
        prose: "Short of silver coin during peak harvest payments, a dominion clearinghouse issues crisp paper notes redeemable at local docks. Treasurers fear inflation while farmers praise easy credit.",
        choices: [
            ch("Back the Notes Under Central Reserves", "-£1,800, +£3,400 Inv. Pool, +0.03 Legit., +4 Innov.", "“Unified paper knit by honest bullion steadies both shores.”",
               eff(-1800.0, 3400.0, 0.03, 4.0, 6.0, 4.0, -0.003, -0.02, 0.0, 0.12, 0.02, 4, 0.04, 0.0, 0)),
            ch("Allow Limited Local Circulation", "+£1,800 Inv. Pool, +0.004 Infl.", "“Keep the notes small and confined to harvest months.”",
               eff(400.0, 1800.0, 0.0, 0.0, 0.0, 2.0, 0.004, -0.01, 0.0, 0.04, 0.01, 4, 0.0, 0.0, 0)),
            ch("Forbid Private Notes & Ship Specie", "+£2,200, -0.008 Infl., -12 Merchants, +2% Unrest", "“Only the central mint stamps promise into legal coin.”",
               eff(2200.0, -1600.0, 0.01, 8.0, 2.0, 0.0, -0.008, 0.02, 0.0, -0.12, -0.015, 0, 0.08, 0.0, 0)),
        ],
    },

    // ======================= ANTARCTICA & POLAR EXPEDITIONS (kinds 157..=163) =======================
    EventTemplate {
        kind: 157, min_year: 1815, max_year: 1936, preferred_ig: 3, highlights_leader: false,
        theme: THEME_MARITIME, kicker: "Polar Ice-Sighting",
        title: "Whaling Barque Sights an Unknown Ice Shelf",
        prose: "Salt-crusted captains return from the far southern latitudes with sketches of towering sapphire cliffs and dark volcanic peaks behind the pack ice. Scientists and rival admiralties both race to verify the bearings.",
        choices: [
            ch("Equip a Royal Charting Barque", "-£3,400, +20 Prestige, +16 Innovation, +2% Scholars", "“Claim a place on the white frontier before rivals ink their lines.”",
               eff(-3400.0, 0.0, 0.02, 0.0, 20.0, 16.0, 0.0, -0.01, 0.006, 0.14, 0.02, 6, 0.06, 0.0, 0)),
            ch("Buy the Captains' Logbooks", "-£900, +8 Prestige, +8 Innovation", "“Quietly secure exact coordinates while fitting future ships.”",
               eff(-900.0, 0.0, 0.01, 0.0, 8.0, 8.0, 0.0, 0.0, 0.002, 0.06, 0.01, 6, 0.02, 0.0, 0)),
            ch("Leave the Southern Ice to Sealers", "+£1,400 Inv. Pool, -4 Prestige", "“Profit rides warmer currents than pack-ice glory.”",
               eff(0.0, 1400.0, 0.0, 0.0, -4.0, 0.0, 0.0, 0.0, 0.0, -0.04, 0.0, 1, 0.06, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 158, min_year: 1860, max_year: 1936, preferred_ig: 3, highlights_leader: true,
        theme: THEME_OBSERVATORY, kicker: "Auroral Observatory",
        title: "Winter Party Builds a Geomagnetic Station",
        prose: "Under green curtains of southern aurora, researchers erect a timber hut stuffed with barometers, compasses, and glass photographic plates. Their continuous winter logs promise breakthroughs in navigation and telegraphy.",
        choices: [
            ch("Fund Year-Round Polar Telegraphy", "-£3,600, +24 Innovation, +16 Prestige, +0.008 Lit.", "“Steady winter data guides every ship across the planet.”",
               eff(-3600.0, 800.0, 0.03, 0.0, 16.0, 24.0, 0.0, -0.01, 0.008, 0.16, 0.025, 1, 0.04, 0.10, 1)),
            ch("Supply Coal & Precision Chronometers", "-£1,600, +12 Innovation, +8 Prestige", "“Keep the lamps warm and the pendulums true.”",
               eff(-1600.0, 0.0, 0.01, 0.0, 8.0, 12.0, 0.0, 0.0, 0.004, 0.08, 0.01, 1, 0.02, 0.04, 0)),
            ch("Recall the Team Before Polar Night", "+£900 Treasury, -6 Prestige, -4 Innovation", "“Bring the men home before the pack seals the bay.”",
               eff(900.0, 0.0, 0.0, 2.0, -6.0, -4.0, 0.0, 0.0, 0.0, -0.06, -0.01, 0, 0.04, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 159, min_year: 1820, max_year: 1936, preferred_ig: 5, highlights_leader: false,
        theme: THEME_MARITIME, kicker: "Polar Provisioning",
        title: "Seal & Penguin Stores Carry the Overwinter Crew",
        prose: "Late pack-ice traps the supply tender sixty miles offshore, forcing the winter camp to balance canned beef rations against salted coastal game and blubber lamps.",
        choices: [
            ch("Send an Emergency Relief Cutter", "-£2,800, +12 Prestige, +0.03 Legit., +10 Scholars", "“No crew flies our flag abandoned on the floe.”",
               eff(-2800.0, 0.0, 0.03, 2.0, 12.0, 6.0, 0.0, -0.02, 0.002, 0.10, 0.015, 6, 0.08, 0.0, 0)),
            ch("Rely on Winter Game & Ration Discipline", "+4 Innovation, +4 Prestige, -4 Officer Appr.", "“Resourceful hands outlast the long dark.”",
               eff(0.0, 0.0, 0.01, 4.0, 4.0, 4.0, 0.0, 0.0, 0.0, 0.04, 0.01, 6, -0.04, 0.0, 0)),
            ch("Contract Private Whalers for Drop-Offs", "-£1,400, +£1,000 Inv. Pool, +6 Prestige", "“Veteran whalers know every open lead in the ice.”",
               eff(-1400.0, 1000.0, 0.01, 0.0, 6.0, 2.0, 0.0, 0.0, 0.0, 0.06, 0.01, 1, 0.06, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 160, min_year: 1840, max_year: 1936, preferred_ig: 6, highlights_leader: true,
        theme: THEME_MILITARY, kicker: "Sledge Rescue",
        title: "Frostbitten Survey Team Sends Flare Signals",
        prose: "A relay dog-team spots red signal flares drifting across a crevassed glacier field: three cartographers are marooned with broken runners and priceless altitude plates.",
        choices: [
            ch("Launch a Full Naval & Sledge Rescue", "-£2,600, +18 Prestige, +0.04 Legit., Leader +0.12 Loy.", "“Bring back both the explorers and every glass plate.”",
               eff(-2600.0, 0.0, 0.04, 2.0, 18.0, 10.0, 0.0, -0.03, 0.004, 0.14, 0.02, 3, 0.10, 0.12, 4)),
            ch("Dispatch Light Volunteer Skiers", "-£900, +10 Prestige, +6 Innovation", "“Speed and light sledges beat heavy iron hulls.”",
               eff(-900.0, 0.0, 0.02, 0.0, 10.0, 6.0, 0.0, -0.01, 0.002, 0.08, 0.01, 3, 0.04, 0.06, 0)),
            ch("Wait for the Summer Thaw Window", "+£600 Treasury, -8 Prestige, -0.02 Legit.", "“Don't trade ten good lives for three frozen charts.”",
               eff(600.0, 0.0, -0.02, 4.0, -8.0, -2.0, 0.0, 0.02, 0.0, -0.10, -0.01, 3, -0.06, -0.04, 0)),
        ],
    },
    EventTemplate {
        kind: 161, min_year: 1830, max_year: 1936, preferred_ig: 3, highlights_leader: false,
        theme: THEME_OBSERVATORY, kicker: "Polar Shelf Survey",
        title: "Cartographers Map the Southern Barrier",
        prose: "After months of sounding depths and measuring drift ice, hydrographers compile the first continuous atlas of an unclaimed polar coastline, opening debate on formal markers.",
        choices: [
            ch("Publish the Atlas Openly for All Sailors", "+18 Prestige, +20 Innovation, +0.010 Lit.", "“Shared charts save lives beneath every flag.”",
               eff(-1200.0, 0.0, 0.03, -2.0, 18.0, 20.0, 0.0, -0.02, 0.010, 0.16, 0.025, 6, -0.04, 0.0, 0)),
            ch("Stake Sovereign Survey Cairns", "+12 Prestige, +8 Auth, +12 Officers", "“Ink on a map means more with brass markers in rock.”",
               eff(-2000.0, 0.0, 0.02, 8.0, 12.0, 8.0, 0.0, 0.0, 0.003, -0.04, 0.0, 6, 0.12, 0.0, 0)),
            ch("Keep Soundings Classified for Whalers", "+£2,800 Inv. Pool, +6 Merchants, -6 Prestige", "“Guard profitable anchorages from rival harpoons.”",
               eff(400.0, 2800.0, 0.0, 4.0, -6.0, 2.0, 0.0, 0.0, 0.0, -0.06, -0.01, 1, 0.08, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 162, min_year: 1880, max_year: 1936, preferred_ig: 3, highlights_leader: true,
        theme: THEME_COURT, kicker: "Polar Treaty Debate",
        title: "Envoys Propose a Neutral Ice Continent",
        prose: "Several maritime capitals suggest setting aside the far southern continent exclusively for weather stations, wildlife protection, and peaceful science — forbidding guns and coaling forts.",
        choices: [
            ch("Champion the Scientific Peace Charter", "+0.05 Legit., +20 Prestige, +16 Innov., +1 Diplo", "“Leave at least one horizon free of cannon smoke.”",
               eff(-1000.0, 1200.0, 0.05, -2.0, 20.0, 16.0, 0.0, -0.03, 0.008, 0.16, 0.025, 6, -0.10, 0.10, 3)),
            ch("Back Neutrality With Commercial Fishing", "+£2,600 Inv. Pool, +8 Prestige, +8 Merchants", "“Keep the rifles out while letting honest trawlers work.”",
               eff(0.0, 2600.0, 0.02, 0.0, 8.0, 6.0, 0.0, -0.01, 0.002, 0.06, 0.01, 1, 0.08, 0.02, 0)),
            ch("Reject Limits on Sovereign Claims", "+10 Auth, +14 Officers, -8 Prestige", "“Empty ice today may hide iron and oil tomorrow.”",
               eff(0.0, 1400.0, -0.02, 10.0, -8.0, 0.0, 0.0, 0.02, 0.0, -0.10, -0.015, 6, 0.14, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 163, min_year: 1850, max_year: 1936, preferred_ig: 1, highlights_leader: false,
        theme: THEME_MARITIME, kicker: "Polar Drift Log",
        title: "Locked Ice-Ship Returns With Priceless Charts",
        prose: "Thought lost for two winters, a battered oak research vessel drifts free of the floes and sails calmly into harbor bearing wind-current bottles, fossil ferns, and pristine magnetic logs.",
        choices: [
            ch("Stage a Civic Welcome & Museum Wing", "-£2,400, +24 Prestige, +18 Innovation, +0.010 Lit.", "“Stories of grit inspire a generation of navigators.”",
               eff(-2400.0, 600.0, 0.04, 0.0, 24.0, 18.0, 0.0, -0.03, 0.010, 0.16, 0.025, 0, 0.06, 0.0, 0)),
            ch("Auction Fossil Specimens to Collectors", "+£3,800 Treasury, +6 Innovation, +4 Prestige", "“Fund the next voyage from the wonders of the last.”",
               eff(3800.0, 1200.0, 0.01, 0.0, 4.0, 6.0, 0.0, 0.0, 0.002, 0.06, 0.01, 1, 0.06, 0.0, 0)),
            ch("Commission Naval Refit Blueprints", "-£1,800, +16 Innovation, +10 Officers", "“Double-planked hulls built for ice survive storm and shell.”",
               eff(-1800.0, 800.0, 0.01, 4.0, 8.0, 16.0, 0.0, 0.0, 0.0, -0.02, 0.0, 6, 0.12, 0.0, 0)),
        ],
    },

    // ======================= NOMADIC MIGRATIONS & LANDLESS CAMPS (kinds 164..=171) =======================
    EventTemplate {
        kind: 164, min_year: 1667, max_year: 1910, preferred_ig: 5, highlights_leader: false,
        theme: THEME_AGRARIAN, kicker: "Steppe Horse Fair",
        title: "Ten Thousand Remounts Gather at the Ford",
        prose: "Herders from across the open grass drive glossy strings of swift horses to a seasonal river fair, drawing traders, cavalry buyers, and minstrels for two lively weeks of barter.",
        choices: [
            ch("Buy Prime Remounts for the Host", "-£2,200, +14 Officers, +10 Prestige, +2% Officers", "“Strong horses cross frontiers twice as fast as coin.”",
               eff(-2200.0, 0.0, 0.02, 4.0, 10.0, 2.0, 0.0, -0.02, 0.0, 0.06, 0.01, 6, 0.14, 0.0, 0)),
            ch("Protect Fair Scales & Levy Light Tolls", "+£3,200 Treasury, +£1,800 Inv. Pool, -3% Unrest", "“Fair scales bring twice the herds next spring.”",
               eff(3200.0, 1800.0, 0.02, 2.0, 4.0, 0.0, -0.002, -0.03, 0.0, 0.10, 0.02, 1, 0.08, 0.0, 0)),
            ch("Tax Foreign Buyers Heavily", "+£4,200 Treasury, +3% Unrest, -8 Merchants", "“Make outside princes pay dearly for steppe bloodlines.”",
               eff(4200.0, -600.0, -0.01, 6.0, -2.0, 0.0, 0.002, 0.03, 0.0, -0.08, -0.01, 1, -0.08, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 165, min_year: 1667, max_year: 1915, preferred_ig: 5, highlights_leader: false,
        theme: THEME_AGRARIAN, kicker: "Grazing Border Pact",
        title: "Seasonal Pastures Split Neighboring Clans",
        prose: "A dry spring forces mobile camps and settled villagers toward the same river reeds. Elders from both sides call for a clear boundary mark before herds trample sown wheat.",
        choices: [
            ch("Ratify Shared Rotating Grazing Rights", "-£800, -6% Unrest, +0.03 Legit., +14 Peasants", "“Grass grows back when neighbors agree on the moon.”",
               eff(-800.0, 1200.0, 0.03, -2.0, 4.0, 0.0, 0.0, -0.06, 0.0, 0.14, 0.02, 0, -0.04, 0.0, 0)),
            ch("Hire Mounted Boundary Wardens", "-£1,600, +8 Auth, -2% Unrest", "“A calm lance keeps flocks out of rye fields.”",
               eff(-1600.0, 0.0, 0.01, 8.0, 2.0, 0.0, 0.0, -0.02, 0.0, 0.04, 0.0, 6, 0.08, 0.0, 0)),
            ch("Back Permanent Enclosures & Fences", "+£2,200 Inv. Pool, +6% Unrest, +10 Nobles", "“Fixed fences anchor tax rolls better than drifting tents.”",
               eff(0.0, 2200.0, -0.02, 6.0, -2.0, 0.0, 0.0, 0.06, 0.0, -0.14, -0.02, 0, 0.10, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 166, min_year: 1667, max_year: 1900, preferred_ig: 6, highlights_leader: true,
        theme: THEME_MILITARY, kicker: "Mercenary Company",
        title: "Free-Banner Veterans Offer Their Pike & Horse",
        prose: "A weathered free company marches to the camp gates trailing patched silk banners and brass field-pieces. Their captain offers a loyal season's service for silver, rations, and salvage rights.",
        choices: [
            ch("Retain the Full Company on Payroll", "-£3,200, +16 Officer Appr., +10 Prestige, +1 Mil", "“Hardened steel on loan buys time to train our own.”",
               eff(-3200.0, 0.0, 0.01, 6.0, 10.0, 4.0, 0.0, -0.02, 0.0, 0.16, 0.025, 1, -0.04, 0.10, 4)),
            ch("Hire Scouts & Gunners Only", "-£1,400, +8 Officer Appr., +6 Innovation", "“Buy their craft without feeding every camp follower.”",
               eff(-1400.0, 0.0, 0.01, 2.0, 4.0, 6.0, 0.0, -0.01, 0.0, 0.08, 0.01, 1, 0.0, 0.04, 0)),
            ch("Refuse & Escort Them Across the Border", "+£800 Treasury, -2% Unrest, +8 Peasants", "“Hired swords grow bold when peace stretches thin.”",
               eff(800.0, 0.0, 0.02, 4.0, 0.0, 0.0, 0.0, -0.02, 0.0, -0.08, -0.015, 5, 0.08, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 167, min_year: 1667, max_year: 1936, preferred_ig: 0, highlights_leader: true,
        theme: THEME_COURT, kicker: "Exiled Pretender",
        title: "Dispossessed Heir Seeks Shelter in Your Camp",
        prose: "Wrapped in travel-stained wool and clutching a cracked signet ring, an exiled prince begs hospitality from your court or pavilion. Neighboring envoys watch closely to see whether you welcome a useful bargaining chip or avoid a diplomatic storm.",
        choices: [
            ch("Grant Honor & Back the Claim", "-£2,000, +16 Prestige, +0.03 Legit., +1 Diplo", "“A crowned debtor remembers the hearth that sheltered him.”",
               eff(-2000.0, 0.0, 0.03, 2.0, 16.0, 0.0, 0.0, 0.01, 0.0, 0.10, 0.02, 6, 0.06, 0.12, 3)),
            ch("Offer Quiet Asylum Under Guard", "+4 Prestige, +4 Auth", "“Keep a polite hostage far from frontier banners.”",
               eff(-400.0, 0.0, 0.01, 4.0, 4.0, 0.0, 0.0, 0.0, 0.0, 0.04, 0.0, 6, 0.02, 0.04, 0)),
            ch("Return the Heir for Trade Concessions", "+£3,600 Treasury, +£2,200 Inv. Pool, -10 Prestige", "“Silver in the vault beats broken crowns on a shelf.”",
               eff(3600.0, 2200.0, -0.03, 2.0, -10.0, 0.0, 0.0, 0.01, 0.0, -0.10, -0.015, 1, 0.12, -0.06, 0)),
        ],
    },
    EventTemplate {
        kind: 168, min_year: 1667, max_year: 1895, preferred_ig: 1, highlights_leader: false,
        theme: THEME_GUILDHALL, kicker: "Oasis Caravan Toll",
        title: "Desert Masters Set the Oasis Well Dues",
        prose: "Salt-train guides and camel drovers gather beside stone cisterns disputing rising water fees along the dry trail. One fair charter unlocks rich trade across two basins.",
        choices: [
            ch("Repair Cisterns & Fix Fair Tolls", "-£1,800, +£4,000 Inv. Pool, +12 Merchants, -3% Unrest", "“Clear water draws every loaded caravan onto our track.”",
               eff(-1800.0, 4000.0, 0.02, 0.0, 6.0, 2.0, -0.002, -0.03, 0.0, 0.12, 0.025, 0, -0.04, 0.0, 0)),
            ch("Farm Well Rights to Local Wardens", "+£3,200 Treasury, +6 Auth, -6 Merchants", "“Let tough guides collect silver and guard the palms.”",
               eff(3200.0, 0.0, 0.0, 6.0, 0.0, 0.0, 0.0, 0.01, 0.0, -0.06, -0.01, 0, 0.06, 0.0, 0)),
            ch("Declare Open Water for Pilgrim & Pack", "+0.03 Legit., -5% Unrest, +10 Peasants", "“Nobody hoards rain under a wide sky.”",
               eff(-600.0, 1200.0, 0.03, -4.0, 6.0, 0.0, 0.0, -0.05, 0.0, 0.06, 0.01, 5, 0.10, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 169, min_year: 1667, max_year: 1925, preferred_ig: 4, highlights_leader: false,
        theme: THEME_FOUNDRY, kicker: "Mobile Forge Innovation",
        title: "Traveling Smiths Cast Stronger Cart Axles",
        prose: "Tinkerers working from folding bellows and clay crucibles perfect a tough, springy iron wheel-rim that halves broken wagons on rutted mountain and steppe trails.",
        choices: [
            ch("Standardize the Design Across All Wagons", "-£1,600, +18 Innovation, +£2,800 Inv. Pool", "“Stronger axles carry twice the grain for half the sweat.”",
               eff(-1600.0, 2800.0, 0.01, 0.0, 6.0, 18.0, -0.002, -0.02, 0.004, 0.14, 0.02, 6, 0.06, 0.0, 0)),
            ch("Sell Forging Licences to Border Towns", "+£3,000 Treasury, +8 Innovation", "“Turn clever sparks into silver on the counter.”",
               eff(3000.0, 1000.0, 0.0, 0.0, 4.0, 8.0, 0.0, 0.0, 0.002, 0.06, 0.01, 1, 0.04, 0.0, 0)),
            ch("Reserve the Alloy for Gun Carriages", "-£1,200, +12 Innovation, +14 Officers", "“Rolling cannon climb hills where rivals bog down.”",
               eff(-1200.0, 0.0, 0.01, 4.0, 8.0, 12.0, 0.0, 0.0, 0.0, -0.02, 0.0, 6, 0.14, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 170, min_year: 1667, max_year: 1936, preferred_ig: 3, highlights_leader: false,
        theme: THEME_COURT, kicker: "Bardic Epic of the Camp",
        title: "Camp Singers Stitch a New Chronicle of Deeds",
        prose: "Round dusk fires, stringed lutes and rhythmic drums carry a sweeping new ballad recounting long marches, narrow escapes, and generous leaders. Outsiders repeat the verses in distant bazaars.",
        choices: [
            ch("Patronize the Bards & Copy the Chronicle", "-£1,000, +16 Prestige, +0.04 Legit., +0.008 Lit.", "“Songs travel faster and further than royal heralds.”",
               eff(-1000.0, 0.0, 0.04, 0.0, 16.0, 6.0, 0.0, -0.04, 0.008, 0.12, 0.02, 5, 0.08, 0.0, 0)),
            ch("Reward Practical Record-Keepers Too", "-£600, +8 Prestige, +8 Innovation, +0.006 Lit.", "“Pair vivid verse with honest dates and maps.”",
               eff(-600.0, 0.0, 0.02, 2.0, 8.0, 8.0, 0.0, -0.02, 0.006, 0.08, 0.015, 3, 0.06, 0.0, 0)),
            ch("Keep the Camp Fires Modest & Quiet", "+£400 Treasury, +4 Auth", "“Deeds require boots on gravel, not applause.”",
               eff(400.0, 0.0, 0.0, 4.0, -2.0, 0.0, 0.0, 0.0, 0.0, -0.04, 0.0, 0, 0.04, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 171, min_year: 1667, max_year: 1930, preferred_ig: 4, highlights_leader: false,
        theme: THEME_AGRARIAN, kicker: "Nomadic Settlement Offer",
        title: "Elders Debate Permanent Winter Walls",
        prose: "Families weary of sleet ask permission to build brick storehouses, bathhouses, and a winter school beside a sheltered spring. Traditional riders warn that stone walls soften sharp horsemanship.",
        choices: [
            ch("Build Brick Winter Quarters & School", "-£2,800, +£2,800 Inv. Pool, +0.010 Lit., -4% Unrest", "“A warm roof in January keeps the best riders alive.”",
               eff(-2800.0, 2800.0, 0.03, 2.0, 6.0, 10.0, 0.0, -0.04, 0.010, 0.14, 0.02, 6, -0.06, 0.0, 0)),
            ch("Permit Storehouses Without Taxes", "-£900, +£1,600 Inv. Pool, -2% Unrest", "“Anchor the grain bags while keeping saddles ready.”",
               eff(-900.0, 1600.0, 0.02, 0.0, 2.0, 4.0, 0.0, -0.02, 0.004, 0.06, 0.01, 6, 0.0, 0.0, 0)),
            ch("Keep the Band Entirely Mobile", "+10 Prestige, +10 Officers, +3% Unrest", "“No siege tower ever catches a camp on wheels.”",
               eff(0.0, -600.0, -0.01, 6.0, 10.0, 0.0, 0.0, 0.03, 0.0, -0.08, -0.015, 6, 0.12, 0.0, 0)),
        ],
    },

    // ======================= DISTINCT GOVERNMENT MACHINES (kinds 172..=183) =======================
    EventTemplate {
        kind: 172, min_year: 1667, max_year: 1936, preferred_ig: 0, highlights_leader: true,
        theme: THEME_COURT, kicker: "Succession Rumor",
        title: "Whispers of a Disputed Heir Stir the Court",
        prose: "Private letters carried between noble estates question which branch of the ruling house holds the strongest claim. Nervous bankers pause long loans until the throne clarifies the line.",
        choices: [
            ch("Proclaim the Heir Before All Estates", "+0.05 Legit., +8 Prestige, +10 Nobles, +0.10 Loy.", "“Clear oaths silence ten rooms full of whispers.”",
               eff(-1200.0, 1200.0, 0.05, 6.0, 8.0, 0.0, -0.002, -0.04, 0.0, 0.10, 0.02, 3, -0.04, 0.10, 1)),
            ch("Grant Rival Cousins Foreign Posts", "-£1,800, +6 Auth, -2% Unrest", "“Far embassies turn sharp rivals into polite correspondents.”",
               eff(-1800.0, 0.0, 0.02, 6.0, 4.0, 0.0, 0.0, -0.02, 0.0, 0.04, 0.0, 3, 0.04, 0.04, 0)),
            ch("Arrest Loose-Tongued Courtiers", "+12 Auth, +4% Unrest, -0.04 Legit., -10 Nobles", "“Silence rumors at the blade's edge.”",
               eff(0.0, 0.0, -0.04, 12.0, -6.0, 0.0, 0.0, 0.04, 0.0, -0.10, -0.02, 6, 0.08, -0.06, 0)),
        ],
    },
    EventTemplate {
        kind: 173, min_year: 1667, max_year: 1880, preferred_ig: 0, highlights_leader: false,
        theme: THEME_COURT, kicker: "Grand Progress",
        title: "Royal Caravan Feasts Through Three Provinces",
        prose: "Coaches, trumpeters, and tapestry wagons wind through provincial market towns, letting townsfolk cheer the sovereign in person while local mayors scramble to cover banquet bills.",
        choices: [
            ch("Pay the Full Progress From the Crown Vault", "-£3,600, +16 Prestige, -6% Unrest, +0.05 Legit.", "“A monarch who pays for dinner leaves loyal songs behind.”",
               eff(-3600.0, 800.0, 0.05, 4.0, 16.0, 0.0, 0.0, -0.06, 0.002, 0.12, 0.02, 5, 0.12, 0.0, 0)),
            ch("Share Expenses With Local Guilds", "-£1,200, +8 Prestige, -2% Unrest", "“Modest feasts honor towns without draining coffers.”",
               eff(-1200.0, 600.0, 0.02, 2.0, 8.0, 0.0, 0.0, -0.02, 0.0, 0.06, 0.01, 4, 0.04, 0.0, 0)),
            ch("Billet the Court on Wealthy Estates", "+£1,800 Treasury, -12 Nobles, +3% Unrest", "“Keep the vault closed and let proud peers play host.”",
               eff(1800.0, 0.0, -0.02, 4.0, 2.0, 0.0, 0.0, 0.03, 0.0, -0.12, -0.015, 5, -0.04, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 174, min_year: 1667, max_year: 1860, preferred_ig: 1, highlights_leader: true,
        theme: THEME_COURT, kicker: "Lion's Mouth Accusation",
        title: "Anonymous Scroll Names a Plotting Senator",
        prose: "A wax-sealed denunciation dropped into the council's marble Lion's Mouth accuses a respected magistrate of selling shipping ciphers to a rival harbor. Panic threatens the entire senate floor.",
        choices: [
            ch("Order a Discrete Audit of the Seals", "+0.04 Legit., +8 Auth, +6 Prestige, +0.08 Loy.", "“Weigh ink and coin carefully before swinging the gavel.”",
               eff(-800.0, 0.0, 0.04, 8.0, 6.0, 2.0, 0.0, -0.02, 0.0, 0.08, 0.01, 3, 0.06, 0.08, 1)),
            ch("Hold a Public Senate Tribunal", "+0.03 Legit., -2% Unrest, -8 Merchants", "“Open walls prove the republic hides no knives.”",
               eff(-400.0, -600.0, 0.03, 2.0, 4.0, 0.0, 0.0, -0.02, 0.002, -0.08, -0.01, 3, 0.10, 0.02, 0)),
            ch("Burn the Scroll & Shield the Patricians", "+12 Merchants, -0.04 Legit., +4% Unrest", "“Unsigned poison rots civic trust faster than treason.”",
               eff(0.0, 1400.0, -0.04, -4.0, -4.0, 0.0, 0.0, 0.04, 0.0, 0.12, 0.02, 3, -0.10, -0.06, 0)),
        ],
    },
    EventTemplate {
        kind: 175, min_year: 1667, max_year: 1936, preferred_ig: 2, highlights_leader: false,
        theme: THEME_AGRARIAN, kicker: "Senate Grain Dole",
        title: "Senate Debates Free Loaves for Harbor Wards",
        prose: "Dockworkers and porters petition the civic senate for subsidized rye loaves during slack winter shipping months, warning that empty tenements quickly spill into the plaza.",
        choices: [
            ch("Fund the Municipal Grain Dole", "-£3,200, -7% Unrest, +0.04 Legit., +16 Workers", "“Full ovens keep republic banners upright in January.”",
               eff(-3200.0, -400.0, 0.04, 0.0, 4.0, 0.0, -0.003, -0.07, 0.0, 0.16, 0.025, 1, -0.06, 0.0, 0)),
            ch("Trade Work Days for Discount Flour", "-£1,200, +£1,200 Inv. Pool, -3% Unrest", "“Repair the quays in winter and eat honest bread.”",
               eff(-1200.0, 1200.0, 0.02, 2.0, 2.0, 0.0, -0.001, -0.03, 0.0, 0.08, 0.01, 1, 0.04, 0.0, 0)),
            ch("Refuse Subsidies to Guard the Treasury", "+£1,400 Treasury, +6% Unrest, -14 Workers", "“Leave bread prices to honest bakers and competition.”",
               eff(1400.0, 1000.0, -0.03, 2.0, -4.0, 0.0, 0.004, 0.06, 0.0, -0.14, -0.02, 1, 0.08, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 176, min_year: 1667, max_year: 1890, preferred_ig: 0, highlights_leader: true,
        theme: THEME_COURT, kicker: "Liberum Veto Walkout",
        title: "One Noble Voice Freezes the Entire Diet",
        prose: "A single defiant envoy cries the veto and rides straight out the chamber gates, halting taxes, troop stipends, and road bills until his house's grievance is satisfied.",
        choices: [
            ch("Pay Out a Compromise Starostwo", "-£2,600, +0.02 Legit., +10 Nobles, -2% Unrest", "“Golden reins guide a proud horse back to the hall.”",
               eff(-2600.0, 0.0, 0.02, -4.0, 0.0, 0.0, 0.0, -0.02, 0.0, 0.10, 0.02, 3, -0.08, 0.04, 0)),
            ch("Rally Majority Backing to Bypass the Veto", "+10 Auth, +0.04 Legit., +6 Innov., -12 Nobles", "“No single voice may starve an entire commonwealth.”",
               eff(-800.0, 600.0, 0.04, 10.0, 6.0, 6.0, 0.0, 0.02, 0.004, -0.12, -0.02, 3, 0.12, 0.10, 1)),
            ch("Adjourn the Diet & Rule by Temporary Writs", "+£1,400 Treasury, +6 Auth, +4% Unrest", "“Keep the garrisons fed while tempers chill in the country.”",
               eff(1400.0, -400.0, -0.03, 6.0, -4.0, 0.0, 0.0, 0.04, 0.0, -0.08, -0.01, 4, 0.06, -0.04, 0)),
        ],
    },
    EventTemplate {
        kind: 177, min_year: 1667, max_year: 1890, preferred_ig: 6, highlights_leader: false,
        theme: THEME_MILITARY, kicker: "Magnate Confederation",
        title: "Armed Bannermen Convene Outside the Capital",
        prose: "Tents of wealthy magnates spread across the outer meadow as cavalry lances glint in the morning mist. They claim the ancient right of confederation to renegotiate army pay and tax ceilings.",
        choices: [
            ch("Negotiate Inside a Joint Commission", "-£1,800, -5% Unrest, +0.03 Legit., +8 Nobles", "“Ink is cheaper than cavalry charges over our own wheat.”",
               eff(-1800.0, 600.0, 0.03, -2.0, 4.0, 0.0, 0.0, -0.05, 0.0, 0.08, 0.015, 0, 0.08, 0.0, 0)),
            ch("Stand Firm Behind City Walls", "+12 Auth, +8 Prestige, +4% Unrest", "“The law does not bend beneath drawn sabers.”",
               eff(-1000.0, 0.0, 0.02, 12.0, 8.0, 0.0, 0.0, 0.04, 0.0, -0.08, -0.015, 0, -0.10, 0.0, 0)),
            ch("Grant Tax Exemptions to Break the League", "+£1,200 Inv. Pool, -4% Unrest, -8 Auth", "“Split a grand coalition by rewarding its quieter wings.”",
               eff(-2800.0, 1200.0, -0.01, -8.0, -4.0, 0.0, 0.0, -0.04, 0.0, 0.06, 0.01, 0, 0.12, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 178, min_year: 1667, max_year: 1885, preferred_ig: 6, highlights_leader: true,
        theme: THEME_MILITARY, kicker: "Kurultai Clan Duel",
        title: "Two Noyans Claim Precedence in the Saddle",
        prose: "At the seasonal assembly, two celebrated clan leaders challenge each other for command of the vanguard wing. Choosing poorly could split winter pastures and loyal horse banners.",
        choices: [
            ch("Award Command by Mounted Contest", "+10 Prestige, +12 Officers, +1 Mil, +0.08 Loy.", "“Let dust and horn decide who rides at the front.”",
               eff(-400.0, 0.0, 0.02, 4.0, 10.0, 0.0, 0.0, -0.02, 0.0, 0.12, 0.02, 5, 0.04, 0.08, 4)),
            ch("Divide Vanguard Into Twin Wings", "+0.03 Legit., -4% Unrest, -2 Auth", "“Two proud wings carry the center twice as far.”",
               eff(-800.0, 0.0, 0.03, -2.0, 4.0, 2.0, 0.0, -0.04, 0.0, 0.08, 0.01, 5, 0.08, 0.04, 0)),
            ch("Promote a Neutral Captain Over Both", "+10 Auth, +4% Unrest, -8 Officers", "“Rank flows from the center standard, not loud boasts.”",
               eff(0.0, 0.0, 0.01, 10.0, 2.0, 0.0, 0.0, 0.04, 0.0, -0.08, -0.015, 0, 0.06, -0.04, 0)),
        ],
    },
    EventTemplate {
        kind: 179, min_year: 1667, max_year: 1936, preferred_ig: 7, highlights_leader: false,
        theme: THEME_COURT, kicker: "Sacred Synod Debate",
        title: "Clerics Split Over Liturgical & Tax Reform",
        prose: "Scholars and parish elders debate whether endowed monastery lands should shoulder public schooling and clinics. Pamphlets circulate from cloister libraries to market tea stalls.",
        choices: [
            ch("Direct Endowments Into Public Schools", "-£1,400, +0.012 Lit., +14 Innovation, -12 Clergy", "“Faith shines clearest when every child can read.”",
               eff(-1400.0, 800.0, 0.02, 4.0, 6.0, 14.0, 0.0, -0.02, 0.012, -0.12, -0.02, 3, 0.14, 0.0, 0)),
            ch("Create Joint Civic-Parish Hospices", "-£1,800, -5% Unrest, +0.04 Legit., +8 Clergy", "“Marry ancient charity with modern medicine.”",
               eff(-1800.0, 0.0, 0.04, 0.0, 6.0, 6.0, 0.0, -0.05, 0.006, 0.08, 0.015, 3, 0.06, 0.0, 0)),
            ch("Exempt Cloisters & Uphold Old Rites", "+14 Clergy, +3% Clergy, +6 Auth, -10 Scholars", "“Guard the quiet pillars of the realm's conscience.”",
               eff(0.0, 0.0, 0.02, 6.0, 2.0, -4.0, 0.0, -0.01, -0.002, 0.14, 0.03, 3, -0.10, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 180, min_year: 1815, max_year: 1936, preferred_ig: 3, highlights_leader: true,
        theme: THEME_OBSERVATORY, kicker: "Calculating Engine",
        title: "Academy Unveils a Brass Census Machine",
        prose: "Engineers demonstrate clicking brass gears and punched-card racks capable of tallying grain taxes and mortality tables in hours instead of months. Traditional clerks eye the machine with alarm.",
        choices: [
            ch("Equip Every Ministry With Engines", "-£3,800, +24 Innovation, +14 Auth, +1 Admin", "“Numbers counted cleanly close every hole in the vault.”",
               eff(-3800.0, 2000.0, 0.03, 14.0, 12.0, 24.0, -0.004, -0.01, 0.008, 0.18, 0.03, 4, -0.06, 0.10, 1)),
            ch("Trial One Engine in the Census Bureau", "-£1,400, +12 Innovation, +6 Auth", "“Test the gears before retiring a thousand quills.”",
               eff(-1400.0, 600.0, 0.01, 6.0, 6.0, 12.0, -0.002, 0.0, 0.004, 0.08, 0.015, 4, 0.02, 0.04, 0)),
            ch("Keep Hand-Written Ledgers", "+£1,000 Treasury, +8 Clerks/Guilds, -6 Innovation", "“Trusted human eyes catch subtler tricks than brass.”",
               eff(1000.0, 0.0, 0.0, 2.0, -4.0, -6.0, 0.0, -0.01, 0.0, -0.08, -0.015, 4, 0.08, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 181, min_year: 1865, max_year: 1936, preferred_ig: 2, highlights_leader: false,
        theme: THEME_FOUNDRY, kicker: "Workers' Congress",
        title: "Foundry Delegates Hail Record Quota Week",
        prose: "Representatives from mines, yards, and textile halls unfurl red-and-brass banners announcing ahead-of-schedule output. Debates ignite over whether to reinvest the surplus in new machines or shorter shifts.",
        choices: [
            ch("Shorten Shifts & Raise Safety Funds", "-£2,600, -7% Unrest, +0.04 Legit., +18 Workers", "“Rested hands keep the furnace roaring longer.”",
               eff(-2600.0, 800.0, 0.04, -2.0, 6.0, 6.0, 0.0, -0.07, 0.006, 0.18, 0.03, 1, -0.08, 0.0, 0)),
            ch("Reinvest Surplus in Turbines & Tools", "+£4,800 Inv. Pool, +16 Innovation, +6 Prestige", "“Turn this month's sweat into next decade's ease.”",
               eff(0.0, 4800.0, 0.02, 4.0, 6.0, 16.0, -0.003, 0.01, 0.004, 0.06, 0.01, 1, 0.08, 0.0, 0)),
            ch("Award Hero Banners & Raise Quotas", "+£3,200 Treasury, +5% Unrest, +8 Auth", "“Ride peak enthusiasm while rival yards lag behind.”",
               eff(3200.0, 1800.0, -0.02, 8.0, 4.0, 4.0, 0.0, 0.05, 0.0, -0.10, -0.01, 1, 0.06, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 182, min_year: 1667, max_year: 1936, preferred_ig: 6, highlights_leader: true,
        theme: THEME_COURT, kicker: "Palace Coup Whisper",
        title: "Night Guards Exchange Sealed Envelopes",
        prose: "Loyal messengers intercept a midnight letter hinting that disgruntled officers plan to seize the telegraph office and palace courtyard before dawn. Acting rashly risks igniting a real mutiny.",
        choices: [
            ch("Rotate Guards Quietly & Pay Arrears", "-£2,400, +0.03 Legit., +8 Auth, +0.08 Loy.", "“Empty pay chests brew more coups than foreign spies.”",
               eff(-2400.0, 0.0, 0.03, 8.0, 2.0, 0.0, 0.0, -0.03, 0.0, 0.08, 0.01, 3, 0.02, 0.08, 0)),
            ch("Strike First & Arrest Plotters", "+14 Auth, +5% Unrest, -14 Officers, -0.02 Legit.", "“Never wait for sunrise to answer midnight treason.”",
               eff(0.0, 0.0, -0.02, 14.0, -4.0, 0.0, 0.0, 0.05, 0.0, -0.14, -0.02, 3, 0.08, -0.06, 0)),
            ch("Call Emergency Estate Mediators", "+0.05 Legit., -4 Auth, -4% Unrest", "“Open sunlight kills conspiracies faster than dungeons.”",
               eff(-600.0, 0.0, 0.05, -4.0, 4.0, 0.0, 0.0, -0.04, 0.002, 0.06, 0.01, 3, 0.10, 0.04, 1)),
        ],
    },
    EventTemplate {
        kind: 183, min_year: 1667, max_year: 1936, preferred_ig: 3, highlights_leader: false,
        theme: THEME_GUILDHALL, kicker: "Patronage Audit",
        title: "Civic Examiners Unseal Harbor Lease Rolls",
        prose: "Newly appointed auditors publish dry columns of figures showing dockside rents leased for a fraction of market value to well-connected cousins. Citizens demand immediate clarity.",
        choices: [
            ch("Re-Auction All Leases Openly", "+£4,600 Treasury, +0.05 Legit., -12 Elites", "“Sunlight doubles the value of every stone quay.”",
               eff(4600.0, 1400.0, 0.05, 6.0, 6.0, 0.0, -0.004, -0.03, 0.0, 0.12, 0.02, 0, -0.12, 0.0, 0)),
            ch("Phase In Fair Rents Over Three Years", "+£2,200 Treasury, +0.02 Legit.", "“Correct the books without overturning every wharf.”",
               eff(2200.0, 800.0, 0.02, 2.0, 2.0, 0.0, -0.002, -0.01, 0.0, 0.04, 0.01, 0, -0.02, 0.0, 0)),
            ch("Close the Audit Under State Seal", "-0.04 Legit., +10 Nobles/Merchants, +3% Unrest", "“Order among leading houses outweighs a few stale rents.”",
               eff(0.0, 1200.0, -0.04, -4.0, -4.0, 0.0, 0.002, 0.03, 0.0, -0.08, -0.015, 0, 0.10, 0.0, 0)),
        ],
    },

    // ======================= GLOBAL LIVING-WORLD FLAVOR (kinds 184..=203) =======================
    EventTemplate {
        kind: 184, min_year: 1667, max_year: 1936, preferred_ig: 5, highlights_leader: false,
        theme: THEME_AGRARIAN, kicker: "Monsoon Harvest",
        title: "Abundant Monsoon Fills the Delta Granaries",
        prose: "Timely rains soak paddies and floodplains across the southern valleys, leaving threshing floors piled high with grain. Prices soften overnight and river barges queue to carry surpluses abroad.",
        choices: [
            ch("Fill State Reserve Granaries First", "-£1,400, -6% Unrest, -0.008 Infl., +14 Peasants", "“Remember dry years while the river smiles.”",
               eff(-1400.0, 1400.0, 0.03, 2.0, 4.0, 0.0, -0.008, -0.06, 0.0, 0.14, 0.02, 1, 0.02, 0.0, 0)),
            ch("Export Surplus Through Open Ports", "+£4,200 Treasury, +£2,400 Inv. Pool, +8 Merchants", "“Turn green rain into silver ballast.”",
               eff(4200.0, 2400.0, 0.01, 0.0, 6.0, 0.0, -0.003, -0.02, 0.0, 0.06, 0.01, 1, 0.08, 0.0, 0)),
            ch("Celebrate With Rural Tax Relief", "+0.04 Legit., -8% Unrest, +18 Peasants", "“Share a fat season with the hands that sowed it.”",
               eff(-800.0, 1000.0, 0.04, -2.0, 4.0, 0.0, -0.005, -0.08, 0.002, 0.18, 0.025, 0, -0.04, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 185, min_year: 1667, max_year: 1885, preferred_ig: 1, highlights_leader: false,
        theme: THEME_GUILDHALL, kicker: "Trans-Saharan Gold",
        title: "Trans-Saharan Caravan Brings Salt & Gold Dust",
        prose: "Hundreds of laden camels file past the adobe gates carrying rock-salt slabs, fine leather, kola nuts, and leather pouches of gold dust. Moneychangers ring the courtyard with excited bids.",
        choices: [
            ch("Back the Caravan Houses With Credit", "+£5,200 Inv. Pool, +10 Prestige, +3% Merchants", "“Golden trails grow wider when trusted merchants lead.”",
               eff(-800.0, 5200.0, 0.02, 0.0, 10.0, 2.0, 0.002, -0.02, 0.0, 0.14, 0.03, 0, -0.04, 0.0, 0)),
            ch("Take Mint Dues & Build Stable Coin", "+£4,400 Treasury, -0.007 Infl., +6 Prestige", "“Honest weight stamps gold across ten kingdoms.”",
               eff(4400.0, 1000.0, 0.02, 4.0, 6.0, 0.0, -0.007, -0.01, 0.0, 0.04, 0.01, 0, 0.04, 0.0, 0)),
            ch("Endow Market Libraries & Scholars", "-£1,600, +16 Innovation, +0.012 Lit., +8 Scholars", "“Every great caravan carries ink beside its gold.”",
               eff(-1600.0, 1200.0, 0.03, 0.0, 8.0, 16.0, 0.0, -0.02, 0.012, 0.10, 0.02, 3, 0.12, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 186, min_year: 1667, max_year: 1910, preferred_ig: 1, highlights_leader: false,
        theme: THEME_MARITIME, kicker: "Swahili Dhow Monsoon",
        title: "Lateen Dhows Ride the Turning Ocean Wind",
        prose: "Tall triangular sails crowd the coral bay carrying ivory, cloves, porcelain, and cotton cloth on the predictable seasonal wind. Harbor pilots ask for beacons and fresh cisterns to win next year's fleet.",
        choices: [
            ch("Build Stone Beacons & Careening Quays", "-£2,600, +£4,600 Inv. Pool, +10 Prestige, +8 Innov.", "“Safe reefs earn loyalty across the entire ocean.”",
               eff(-2600.0, 4600.0, 0.02, 2.0, 10.0, 8.0, 0.0, -0.02, 0.002, 0.14, 0.025, 0, -0.04, 0.0, 0)),
            ch("Standardize Harbor Customs Tables", "+£3,400 Treasury, +4 Auth, +4 Prestige", "“Predictable dues outbid every chaotic rival port.”",
               eff(3400.0, 1200.0, 0.01, 4.0, 4.0, 0.0, -0.002, 0.0, 0.0, 0.06, 0.01, 0, 0.02, 0.0, 0)),
            ch("Favor Domestic Shipbuilders", "-£1,200, +£2,200 Inv. Pool, +6 Innov., -6 Merchants", "“Train local carpenters on every incoming hull.”",
               eff(-1200.0, 2200.0, 0.01, 2.0, 2.0, 6.0, 0.0, -0.01, 0.0, -0.06, -0.01, 4, 0.10, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 187, min_year: 1667, max_year: 1890, preferred_ig: 1, highlights_leader: false,
        theme: THEME_FOUNDRY, kicker: "Andean Silver Vein",
        title: "Highland Miners Open a Gleaming Silver Seam",
        prose: "Surveyors cutting a drainage adit high in the stone cordillera strike a rich silver vein. Mint masters cheer while mountain communities insist on safer timbering and fair mercury wages.",
        choices: [
            ch("Invest in Timbering & Safe Ventilation", "-£2,400, +£5,000 Treasury, -3% Unrest, +8 Innov.", "“Safe shafts keep paying long after rushed pits collapse.”",
               eff(2600.0, 1800.0, 0.03, 0.0, 8.0, 8.0, 0.003, -0.03, 0.002, 0.12, 0.02, 2, 0.10, 0.0, 0)),
            ch("Maximize Extraction for the Mint", "+£7,200 Treasury, +0.010 Infl., +5% Unrest", "“Coin the vein while foreign wars bid silver high.”",
               eff(7200.0, 1400.0, -0.02, 4.0, 4.0, 0.0, 0.010, 0.05, 0.0, -0.10, -0.015, 2, -0.12, 0.0, 0)),
            ch("Reserve Half for Infrastructure Bonds", "+£3,400 Treasury, +£3,400 Inv. Pool, -0.003 Infl.", "“Turn mountain ore into enduring roads and bridges.”",
               eff(3400.0, 3400.0, 0.02, 2.0, 6.0, 4.0, -0.003, -0.01, 0.0, 0.08, 0.015, 2, 0.04, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 188, min_year: 1667, max_year: 1925, preferred_ig: 5, highlights_leader: false,
        theme: THEME_AGRARIAN, kicker: "Cacao Revival",
        title: "Southern Estates Expand Fine Cacao Orchards",
        prose: "Demand for aromatic roasted cacao surges in teahouses and salons across three continents. Growers debate leasing shade-trees to smallholders or consolidating vast export plantations.",
        choices: [
            ch("Back Smallholder Shade-Tree Cooperatives", "-£1,200, +£2,800 Inv. Pool, -5% Unrest, +14 Peasants", "“Small groves survive blights and feed whole valleys.”",
               eff(-1200.0, 2800.0, 0.03, 0.0, 4.0, 4.0, 0.0, -0.05, 0.004, 0.14, 0.025, 0, -0.04, 0.0, 0)),
            ch("Expand Large Export Estates", "+£4,800 Inv. Pool, +3% Merchants, +4% Unrest", "“Volume ships straight from drying rack to harbor.”",
               eff(1000.0, 4800.0, -0.01, 2.0, 4.0, 2.0, 0.0, 0.04, 0.0, -0.08, -0.01, 1, 0.12, 0.0, 0)),
            ch("Tax Luxury Exports & Fund Roads", "+£3,400 Treasury, +4 Prestige, +2 Innov.", "“Let every sweet cup pave a mountain road.”",
               eff(3400.0, 800.0, 0.01, 4.0, 4.0, 2.0, -0.002, -0.01, 0.0, 0.02, 0.0, 1, -0.04, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 189, min_year: 1667, max_year: 1910, preferred_ig: 3, highlights_leader: true,
        theme: THEME_MARITIME, kicker: "Pacific Wayfinder Guild",
        title: "Star-Canoe Guild Charts an Atoll Chain",
        prose: "Master navigators who read ocean swell, cloud glow, and southern constellations return in double-hulled voyaging canoes with accurate bearings to fresh anchorages and fishing lagoons.",
        choices: [
            ch("Sponsor the Wayfinder Academy", "-£1,800, +16 Prestige, +18 Innovation, +0.008 Lit.", "“Centuries of ocean memory belong beside brass sextants.”",
               eff(-1800.0, 1000.0, 0.03, 0.0, 16.0, 18.0, 0.0, -0.02, 0.008, 0.14, 0.025, 1, 0.04, 0.08, 3)),
            ch("Charter Lagoon Fishing & Pearl Lines", "+£3,800 Inv. Pool, +8 Prestige, +8 Merchants", "“Gentle reefs repay patient harvests.”",
               eff(400.0, 3800.0, 0.01, 0.0, 8.0, 4.0, 0.0, -0.01, 0.0, 0.06, 0.01, 1, 0.10, 0.0, 0)),
            ch("Establish Outpost Supply Depots", "-£1,600, +10 Officers, +8 Prestige, +6 Auth", "“Fresh water islands anchor every fleet crossing.”",
               eff(-1600.0, 600.0, 0.01, 6.0, 8.0, 6.0, 0.0, 0.0, 0.0, -0.02, 0.0, 6, 0.12, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 190, min_year: 1667, max_year: 1895, preferred_ig: 3, highlights_leader: false,
        theme: THEME_OBSERVATORY, kicker: "Woodblock Print Boom",
        title: "Color-Print Houses Sweep Urban Teahouses",
        prose: "Master carvers unveil crisp polychrome prints of bridges, actors, travelers, and harbor sails cheap enough for clerks and shopkeepers to paste beside their doors. Satirical sheets quickly slip in among the landscapes.",
        choices: [
            ch("Champion the Print Guilds & Booksellers", "-£800, +14 Prestige, +0.014 Lit., +10 Innov.", "“Affordable beauty turns a city of workers into readers.”",
               eff(-800.0, 1600.0, 0.03, -4.0, 14.0, 10.0, 0.0, -0.03, 0.014, 0.14, 0.025, 0, -0.06, 0.0, 0)),
            ch("Stamp Official Maps & Almanacs", "+£1,800 Treasury, +6 Innov., +0.006 Lit.", "“Put good star charts and harvest calendars on every wall.”",
               eff(1800.0, 600.0, 0.02, 4.0, 4.0, 6.0, 0.0, -0.01, 0.006, 0.06, 0.01, 0, 0.02, 0.0, 0)),
            ch("Censor Political Caricatures", "+10 Auth, +2% Unrest, -12 Scholars", "“Keep humor gentle enough for court ears.”",
               eff(0.0, 0.0, 0.0, 10.0, -4.0, -2.0, 0.0, 0.02, -0.004, -0.12, -0.02, 0, 0.10, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 191, min_year: 1667, max_year: 1925, preferred_ig: 5, highlights_leader: false,
        theme: THEME_AGRARIAN, kicker: "Canal Dredging",
        title: "Grand Inland Canal Demands Silt Clearance",
        prose: "Spring floods have silted key lock basins along the realm's vital grain canal, stranding flat-bottomed barges carrying flour, timber, and porcelain toward the capital.",
        choices: [
            ch("Fund Full Masonry Locks & Dredging", "-£3,800, +£4,600 Inv. Pool, -4% Unrest, +12 Innov.", "“Clear channels move ten times the freight at a tenth of the feed.”",
               eff(-3800.0, 4600.0, 0.03, 2.0, 8.0, 12.0, -0.004, -0.04, 0.0, 0.14, 0.02, 1, 0.06, 0.0, 0)),
            ch("Mobilize Paid Seasonal Barge Crews", "-£1,800, +£1,800 Inv. Pool, -2% Unrest", "“Steady wages clear mud faster than sullen corvée.”",
               eff(-1800.0, 1800.0, 0.02, 0.0, 2.0, 4.0, -0.002, -0.02, 0.0, 0.08, 0.01, 1, 0.02, 0.0, 0)),
            ch("Delay Works & Use Overland Carts", "+£1,200 Treasury, +0.006 Infl., +4% Unrest", "“Save silver today and watch flour prices climb tomorrow.”",
               eff(1200.0, -1000.0, -0.02, 2.0, -4.0, 0.0, 0.006, 0.04, 0.0, -0.12, -0.015, 1, -0.08, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 192, min_year: 1667, max_year: 1850, preferred_ig: 3, highlights_leader: false,
        theme: THEME_OBSERVATORY, kicker: "Stone Observatory",
        title: "Giant Masonry Sextants Refine the Calendar",
        prose: "Astronomers unveil towering sandstone arcs and marble sundials that shave minutes off solstice drift and planetary tables, drawing admiring visitors from rival courts.",
        choices: [
            ch("Endow an International Star Almanac", "-£2,400, +20 Prestige, +24 Innovation, +0.012 Lit.", "“Measure the sky with precision and the earth answers back.”",
               eff(-2400.0, 600.0, 0.03, 0.0, 20.0, 24.0, 0.0, -0.02, 0.012, 0.16, 0.03, 7, -0.04, 0.0, 0)),
            ch("Publish Practical Harvest & Tide Tables", "-£1,000, +10 Innovation, +8 Prestige, +8 Peasants", "“Farmers and pilots prize clean dates over star poetry.”",
               eff(-1000.0, 800.0, 0.02, 0.0, 8.0, 10.0, 0.0, -0.02, 0.006, 0.08, 0.015, 5, 0.08, 0.0, 0)),
            ch("Keep the Old Court Calendar", "+£600 Treasury, +6 Clergy, -6 Innovation", "“Familiar feast days steady traditional parishes.”",
               eff(600.0, 0.0, 0.01, 4.0, -2.0, -6.0, 0.0, 0.0, 0.0, -0.08, -0.015, 7, 0.10, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 193, min_year: 1667, max_year: 1936, preferred_ig: 3, highlights_leader: false,
        theme: THEME_OBSERVATORY, kicker: "Great Comet Omen",
        title: "Twin-Tailed Comet Crosses the Midnight Sky",
        prose: "A brilliant comet blazes low across the constellations for weeks, packing rooftops with awe-struck citizens. Doomsayers preach turmoil while natural philosophers set up brass telescopes.",
        choices: [
            ch("Host Open Observatory Nights", "-£800, +12 Prestige, +16 Innovation, +0.010 Lit.", "“Replace trembling whispers with steady lenses.”",
               eff(-800.0, 0.0, 0.03, -2.0, 12.0, 16.0, 0.0, -0.04, 0.010, 0.14, 0.025, 7, -0.06, 0.0, 0)),
            ch("Sponsor Prayer & Relief Vigils", "-£1,200, -5% Unrest, +10 Clergy, +0.03 Legit.", "“Comfort worried streets with warm lamps and calm voices.”",
               eff(-1200.0, 0.0, 0.03, 2.0, 4.0, 0.0, 0.0, -0.05, 0.0, 0.04, 0.0, 7, 0.12, 0.0, 0)),
            ch("Turn the Omen Into Royal Pageantry", "+10 Auth, +8 Prestige, +2% Unrest", "“Claim the silver tail as a banner for our dynasty.”",
               eff(-600.0, 0.0, 0.01, 10.0, 8.0, 0.0, 0.0, 0.02, 0.0, -0.06, -0.01, 0, 0.08, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 194, min_year: 1700, max_year: 1936, preferred_ig: 3, highlights_leader: false,
        theme: THEME_MARITIME, kicker: "Pandemic Quarantine",
        title: "Coastal Powers Trade Pandemic Port Warnings",
        prose: "Fast packets carry grim warnings of a sweeping respiratory fever jumping from harbor to harbor. Doctors plead for a coordinated quarantine board before merchants lose whole shipping seasons.",
        choices: [
            ch("Join the International Quarantine Pact", "-£3,000, -7% Unrest, +14 Innovation, +10 Prestige", "“Shared flags catch fever before it climbs the docks.”",
               eff(-3000.0, -600.0, 0.05, 4.0, 10.0, 14.0, 0.0, -0.07, 0.008, 0.14, 0.02, 1, -0.06, 0.0, 0)),
            ch("Build Local Harbor Inspection Clinics", "-£1,800, -4% Unrest, +6 Innovation", "“Screen incoming hulls fast and keep trade moving.”",
               eff(-1800.0, 600.0, 0.02, 2.0, 4.0, 6.0, 0.0, -0.04, 0.004, 0.06, 0.01, 1, 0.02, 0.0, 0)),
            ch("Keep Borders Open to Protect Duties", "+£2,200 Treasury, +7% Unrest, -0.04 Legit.", "“Never lock the customs house on a rumor.”",
               eff(2200.0, 1800.0, -0.04, -2.0, -6.0, 0.0, 0.004, 0.07, 0.0, -0.10, -0.01, 1, 0.10, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 195, min_year: 1667, max_year: 1936, preferred_ig: 5, highlights_leader: false,
        theme: THEME_AGRARIAN, kicker: "World Harvest Festival",
        title: "Twin-Hemisphere Traders Celebrate a Bumper Year",
        prose: "From wheat plains to rice terraces, unusually gentle weather across both hemispheres fills warehouses simultaneously. Guilds invite foreign musicians and cooks for a grand harvest fair.",
        choices: [
            ch("Sponsor the Grand Lantern & Grain Fair", "-£1,800, +16 Prestige, -7% Unrest, +£2,400 Inv. Pool", "“A shared feast melts ten winters of suspicion.”",
               eff(-1800.0, 2400.0, 0.05, 0.0, 16.0, 4.0, -0.005, -0.07, 0.004, 0.14, 0.02, 1, 0.10, 0.0, 0)),
            ch("Buy Cheap Grain Into Emergency Vaults", "-£1,600, -0.010 Infl., -4% Unrest", "“Stock up when grain laughs in every market.”",
               eff(-1600.0, 1000.0, 0.03, 2.0, 4.0, 0.0, -0.010, -0.04, 0.0, 0.08, 0.01, 0, 0.02, 0.0, 0)),
            ch("Trim Spending & Let Prices Fall", "+£1,400 Treasury, -0.006 Infl., -2% Unrest", "“Cheap bread speaks louder than brass bands.”",
               eff(1400.0, 1200.0, 0.01, 0.0, 2.0, 0.0, -0.006, -0.02, 0.0, 0.04, 0.0, 1, 0.04, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 196, min_year: 1667, max_year: 1936, preferred_ig: 1, highlights_leader: true,
        theme: THEME_MARITIME, kicker: "Maritime Treaty Congress",
        title: "Envoys Rewrite Neutral Shipping Laws",
        prose: "Delegations gather in a neutral port to agree on free-ship rules, lighthouse fees, and salvage rights in wartime. Your negotiators hold the swing vote between strict blockades and open seas.",
        choices: [
            ch("Champion Open Neutral Seas", "+16 Prestige, +£3,400 Inv. Pool, +0.03 Legit., +1 Diplo", "“Safe lanes enrich peaceful ports every year of the century.”",
               eff(-800.0, 3400.0, 0.03, -2.0, 16.0, 4.0, -0.003, -0.02, 0.0, 0.14, 0.025, 6, -0.08, 0.10, 3)),
            ch("Reserve Belligerent Search Rights", "+8 Auth, +12 Officers, -6 Merchants", "“War fleets cannot cede the chokepoints.”",
               eff(0.0, -600.0, 0.01, 8.0, 4.0, 0.0, 0.0, 0.0, 0.0, -0.06, -0.01, 6, 0.12, 0.04, 0)),
            ch("Propose Neutral Lighthouse Tolls", "+£2,600 Treasury, +8 Prestige, +4 Innov.", "“Fund bright beacons on every rocky cape together.”",
               eff(2600.0, 1200.0, 0.02, 0.0, 8.0, 4.0, 0.0, -0.01, 0.0, 0.06, 0.01, 1, 0.06, 0.04, 0)),
        ],
    },
    EventTemplate {
        kind: 197, min_year: 1667, max_year: 1936, preferred_ig: 1, highlights_leader: false,
        theme: THEME_GUILDHALL, kicker: "Trade War Tariff Retaliation",
        title: "Rival Ports Double Duties on Export Cloth",
        prose: "Bales of woven wool and silk sit piled beneath rain-swept sheds after a neighboring power abruptly raises import duties. Loom owners demand immediate retaliation.",
        choices: [
            ch("Impose Mirror Tariffs on Rival Goods", "+£3,400 Treasury, +8 Auth, +4% Unrest, -8 Merchants", "“Answer a raised gate with an iron latch of our own.”",
               eff(3400.0, -1000.0, 0.01, 8.0, 4.0, 0.0, 0.006, 0.04, 0.0, -0.08, -0.01, 0, 0.08, 0.0, 0)),
            ch("Redirect Exports to Neutral Ports", "-£1,800, +£3,600 Inv. Pool, +6 Prestige", "“New buyers outlast old grudges.”",
               eff(-1800.0, 3600.0, 0.02, 0.0, 6.0, 4.0, -0.002, -0.02, 0.0, 0.12, 0.02, 4, 0.04, 0.0, 0)),
            ch("Open Emergency Tariff Talks", "-£600, +0.02 Legit., -0.004 Infl., -2% Unrest", "“Both looms and buyers bleed in a tariff duel.”",
               eff(-600.0, 1200.0, 0.02, -2.0, 4.0, 0.0, -0.004, -0.02, 0.0, 0.06, 0.01, 6, -0.04, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 198, min_year: 1700, max_year: 1936, preferred_ig: 1, highlights_leader: false,
        theme: THEME_FOUNDRY, kicker: "Banking Panic",
        title: "Rumors Topple a Regional Acceptance House",
        prose: "Overnight dispatches report a major trade bank suspending silver payouts on bills of exchange. Shopkeepers freeze credit across the district waiting for a firm signal from the treasury.",
        choices: [
            ch("Guarantee Honest Bills & Lend Calmly", "-£4,600, +£4,200 Inv. Pool, -4% Unrest, +0.03 Legit.", "“Steady nerves turn a storm into a passing squall.”",
               eff(-4600.0, 4200.0, 0.03, 4.0, 4.0, 0.0, 0.004, -0.04, 0.0, 0.12, 0.02, 2, 0.06, 0.0, 0)),
            ch("Open Receivership & Audit All Vaults", "-£1,200, -0.008 Infl., +0.02 Legit.", "“Separate crooked directors from sound workshops.”",
               eff(-1200.0, -600.0, 0.02, 6.0, 4.0, 0.0, -0.008, 0.01, 0.0, -0.04, 0.0, 2, 0.08, 0.0, 0)),
            ch("Refuse Intervention & Let Paper Clear", "+£1,200, -0.010 Infl., +6% Unrest, -14 Merchants", "“Let recklessness pay its own price.”",
               eff(1200.0, -2800.0, -0.03, 0.0, -4.0, 0.0, -0.010, 0.06, 0.0, -0.14, -0.02, 2, -0.08, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 199, min_year: 1850, max_year: 1936, preferred_ig: 1, highlights_leader: false,
        theme: THEME_FOUNDRY, kicker: "Transcontinental Spike",
        title: "Twin Rail Crews Meet on the High Divide",
        prose: "After years of trestles, rock cuts, and winter camps, two engineering crews hammer the ceremonial brass spike linking distant oceans by steel rail. Telegraph chimes carry the echo into every station.",
        choices: [
            ch("Host a Grand Line Jubilee & Freight Cut", "-£2,600, +24 Prestige, +£5,200 Inv. Pool, -4% Unrest", "“A continent shrunk to a timetable.”",
               eff(-2600.0, 5200.0, 0.04, 0.0, 24.0, 14.0, -0.004, -0.04, 0.006, 0.16, 0.025, 2, 0.10, 0.0, 0)),
            ch("Reserve Priority Slots for Troop Trains", "-£1,000, +12 Officers, +10 Prestige, +8 Auth", "“Fast steel holds frontiers twice as lightly manned.”",
               eff(-1000.0, 1800.0, 0.01, 8.0, 10.0, 8.0, 0.0, -0.01, 0.0, -0.02, 0.0, 6, 0.14, 0.0, 0)),
            ch("Fund Branch Lines Into Rural Valleys", "-£3,200, +£3,400 Inv. Pool, -6% Unrest, +14 Peasants", "“Main lines draw glory; spur lines carry the bread.”",
               eff(-3200.0, 3400.0, 0.03, 0.0, 8.0, 10.0, -0.002, -0.06, 0.004, 0.10, 0.015, 5, 0.14, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 200, min_year: 1858, max_year: 1936, preferred_ig: 3, highlights_leader: false,
        theme: THEME_OBSERVATORY, kicker: "Snapped Telegraph Cable",
        title: "Deep-Sea Storm Severs Oceanic Dispatches",
        prose: "Market tickers and embassy desks suddenly go quiet after gales snap the gutta-percha telegraph line along a rocky submarine ridge. Engineers prepare a grapple-ship to fish up the broken copper core.",
        choices: [
            ch("Deploy Dual Redundant Cable Ships", "-£3,400, +18 Innovation, +10 Prestige, +£2,400 Inv. Pool", "“Two lines beneath the waves keep commerce speaking.”",
               eff(-3400.0, 2400.0, 0.02, 4.0, 10.0, 18.0, -0.002, -0.02, 0.004, 0.14, 0.02, 1, 0.08, 0.0, 0)),
            ch("Repair the Existing Core With Divers", "-£1,400, +8 Innovation, +4 Prestige", "“Patch carefully and hold the budget line.”",
               eff(-1400.0, 800.0, 0.01, 2.0, 4.0, 8.0, 0.0, 0.0, 0.0, 0.06, 0.01, 1, 0.02, 0.0, 0)),
            ch("Shift Urgent Traffic to Wireless Stations", "-£2,800, +22 Innovation, +12 Prestige", "“Cut the copper leash and trust the open sky.”",
               eff(-2800.0, 1400.0, 0.02, 2.0, 12.0, 22.0, 0.0, -0.01, 0.006, 0.16, 0.025, 6, 0.06, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 201, min_year: 1780, max_year: 1905, preferred_ig: 1, highlights_leader: false,
        theme: THEME_MARITIME, kicker: "Monsoon Tea Fleet",
        title: "Clipper Captains Race the Autumn Winds",
        prose: "Crowds line the harbor breakwaters wagering on slender tea clippers racing from southern ports before the autumn fogs close in. The winning cargo fetches dizzying prices on opening auction.",
        choices: [
            ch("Offer a Silver Cup for the Fastest Keel", "-£1,200, +14 Prestige, +£3,400 Inv. Pool, +8 Innov.", "“Friendly speed breeds smarter hulls and bolder pilots.”",
               eff(-1200.0, 3400.0, 0.02, 0.0, 14.0, 8.0, 0.0, -0.02, 0.002, 0.14, 0.025, 0, 0.02, 0.0, 0)),
            ch("Auction First-Day Tea Duties", "+£3,600 Treasury, +4 Prestige", "“Cheer loudly — and tax the winning chest.”",
               eff(3600.0, 800.0, 0.01, 2.0, 4.0, 0.0, 0.0, 0.0, 0.0, 0.04, 0.01, 1, -0.04, 0.0, 0)),
            ch("Mandate Safer Reef Routes Over Speed", "-£600, +0.02 Legit., +6 Scholars, -6 Merchants", "“Dry crates beat heroic wrecks on the shoals.”",
               eff(-600.0, -400.0, 0.02, 4.0, 0.0, 4.0, 0.0, -0.01, 0.002, -0.06, -0.01, 3, 0.08, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 202, min_year: 1667, max_year: 1936, preferred_ig: 5, highlights_leader: false,
        theme: THEME_AGRARIAN, kicker: "Highland Terraces",
        title: "Irrigated Stone Terraces Double Mountain Yields",
        prose: "Stone-masons and village elders stitch narrow stone channels along steep hillsides, turning dry slopes into shimmering green tiers of grain, tea, and tubers.",
        choices: [
            ch("Fund Masonry Channels Across All Ridges", "-£2,800, +£3,200 Inv. Pool, -5% Unrest, +10 Innov.", "“Carved water turns stone cliffs into granaries.”",
               eff(-2800.0, 3200.0, 0.03, 0.0, 6.0, 10.0, -0.004, -0.05, 0.004, 0.14, 0.025, 0, 0.02, 0.0, 0)),
            ch("Offer Seed & Tool Grants to Villages", "-£1,200, +£1,600 Inv. Pool, -3% Unrest", "“Trust highland hands who know every spring.”",
               eff(-1200.0, 1600.0, 0.02, 0.0, 2.0, 4.0, -0.002, -0.03, 0.002, 0.08, 0.01, 0, 0.02, 0.0, 0)),
            ch("Keep Highland Budgets Lean", "+£1,000 Treasury, +2% Unrest", "“Focus capital on lowland rail plains first.”",
               eff(1000.0, 0.0, -0.01, 0.0, -2.0, 0.0, 0.0, 0.02, 0.0, -0.06, -0.01, 5, -0.06, 0.0, 0)),
        ],
    },
    EventTemplate {
        kind: 203, min_year: 1750, max_year: 1936, preferred_ig: 3, highlights_leader: true,
        theme: THEME_OBSERVATORY, kicker: "World Cartographic Atlas",
        title: "Geographers Unite Sea & Interior Surveys",
        prose: "Surveyors from every continent exchange coastal soundings, mountain altitudes, and river sketches to print a unified folio atlas at a single honest scale. The crown can fund the grand copperplate press or hoard its finest frontier sheets.",
        choices: [
            ch("Publish the Unified World Folio", "-£2,600, +22 Prestige, +20 Innovation, +0.014 Lit.", "“A realm that maps the whole earth reads its own future.”",
               eff(-2600.0, 1400.0, 0.04, 0.0, 22.0, 20.0, 0.0, -0.02, 0.014, 0.16, 0.03, 1, 0.06, 0.08, 1)),
            ch("Sell Commercial Harbor Folio Editions", "+£3,200 Treasury, +10 Prestige, +8 Innov.", "“Every captain buys clean charts before clearing the buoy.”",
               eff(3200.0, 1400.0, 0.01, 2.0, 10.0, 8.0, 0.0, 0.0, 0.006, 0.08, 0.015, 1, 0.08, 0.04, 0)),
            ch("Seal Strategic Frontier Plates", "+10 Auth, +8 Officers, -4 Prestige", "“Publish the harbors; keep the mountain passes close.”",
               eff(0.0, 0.0, 0.0, 10.0, -4.0, 4.0, 0.0, 0.0, 0.0, -0.04, 0.0, 6, 0.12, 0.0, 0)),
        ],
    },
];

pub fn find_template(kind: u8) -> Option<&'static EventTemplate> {
    if kind >= EVENT_GLOBAL_FIRST_KIND {
        let gidx = (kind - EVENT_GLOBAL_FIRST_KIND) as usize;
        return GLOBAL_EVENT_TEMPLATES.get(gidx);
    }
    if kind >= EVENT_CLIMAX_FIRST_KIND {
        let idx = (kind - EVENT_CLIMAX_FIRST_KIND) as usize;
        return CRISIS_CLIMAX_TEMPLATES.get(idx);
    }
    if kind >= EVENT_CHAIN_FIRST_KIND {
        let cidx = (kind - EVENT_CHAIN_FIRST_KIND) as usize;
        return CRISIS_CHAIN_TEMPLATES.get(cidx);
    }
    if kind < EVENT_CATALOG_FIRST_KIND {
        return None;
    }
    let idx = (kind - EVENT_CATALOG_FIRST_KIND) as usize;
    EVENT_TEMPLATES.get(idx)
}

#[derive(Clone, Copy, Default)]
struct CountryEventAttrs {
    has_coastal_or_port: bool,
    has_inland_or_caravan: bool,
    has_academy_or_lit: bool,
    has_agrarian_heartland: bool,
    has_frontier_garrison: bool,
    has_coinage: bool,
    has_guilds: bool,
    has_diplomacy: bool,
}

fn country_event_attrs(state: &SimState, c: usize) -> CountryEventAttrs {
    let mut attrs = CountryEventAttrs::default();
    if c >= state.n_countries {
        return attrs;
    }
    let cid = c as i32;
    let cu = c as u16;
    let mut farm_lvl = 0.0f32;
    for s in 0..state.n_states {
        if state.state_owner[s] != cid {
            continue;
        }
        if state.state_coastal[s] != 0 || state.bld_level[SimState::bld_idx(s, BLD_PORT_DOCK)] >= 1.0 {
            attrs.has_coastal_or_port = true;
        }
        if state.state_coastal[s] == 0
            || state.bld_level[SimState::bld_idx(s, BLD_URBAN_MARKET)] >= 1.0
            || state.bld_level[SimState::bld_idx(s, BLD_ROAD_DEPOT)] >= 1.0
        {
            attrs.has_inland_or_caravan = true;
        }
        if state.bld_level[SimState::bld_idx(s, BLD_UNIVERSITY)] >= 1.0 {
            attrs.has_academy_or_lit = true;
        }
        farm_lvl += state.bld_level[SimState::bld_idx(s, BLD_GRAIN_FARM)];
        if state.bld_level[SimState::bld_idx(s, BLD_BARRACKS)] >= 1.0 {
            attrs.has_frontier_garrison = true;
        }
        if state.bld_level[SimState::bld_idx(s, BLD_TEXTILE_MILL)] >= 0.5
            || state.bld_level[SimState::bld_idx(s, BLD_FURNITURE)] >= 0.5
            || state.bld_level[SimState::bld_idx(s, BLD_TOOL_WORKS)] >= 0.5
            || state.bld_level[SimState::bld_idx(s, BLD_URBAN_MARKET)] >= 1.0
        {
            attrs.has_guilds = true;
        }
    }
    if state.trade_routes.iter().any(|r| r.active && (r.from_country == cu || r.to_country == cu)) {
        attrs.has_inland_or_caravan = true;
    }
    if state.country_literacy[c] >= 0.20 || state.country_tech_level[c] >= 1 {
        attrs.has_academy_or_lit = true;
    }
    if farm_lvl >= 1.5 || state.country_pop[c] >= 150_000.0 {
        attrs.has_agrarian_heartland = true;
    }
    if state.country_military_power[c] >= 15.0
        || state.wars.iter().any(|w| w.active && (w.attacker_id == cu || w.defender_id == cu))
    {
        attrs.has_frontier_garrison = true;
    }
    if state.country_gdp[c] >= 200.0 || state.country_debt[c] > 0.0 || state.country_inflation[c] >= 0.005 {
        attrs.has_coinage = true;
    }
    if state.agreements.iter().any(|a| a.active && (a.country_a == cu || a.country_b == cu))
        || state.n_countries >= 3
    {
        attrs.has_diplomacy = true;
    }
    attrs
}

#[inline]
fn attr_gate(tpl_kind: u8, attrs: &CountryEventAttrs) -> bool {
    match tpl_kind {
        110 => attrs.has_inland_or_caravan,
        111 => attrs.has_coastal_or_port,
        112 => attrs.has_academy_or_lit,
        113 => attrs.has_agrarian_heartland,
        114 => attrs.has_frontier_garrison,
        115 => attrs.has_coinage,
        116 => attrs.has_guilds,
        117 => attrs.has_diplomacy,
        _ => true,
    }
}

/// Picks an era-appropriate event `kind` across both the classic catalog (`10..=117`)
/// and the global living-world catalog (`150..=203`) while avoiding the last 8 fired events.
pub fn pick_era_event(state: &mut SimState, year: u16) -> &'static EventTemplate {
    const TOTAL: usize = EVENT_CATALOG_COUNT + EVENT_GLOBAL_COUNT;
    let attrs = country_event_attrs(state, state.player_country_id as usize);
    let mut eligible: [usize; TOTAL] = [0; TOTAL];
    let mut count = 0usize;
    for (i, tpl) in EVENT_TEMPLATES.iter().chain(GLOBAL_EVENT_TEMPLATES.iter()).enumerate() {
        if year >= tpl.min_year && year <= tpl.max_year && attr_gate(tpl.kind, &attrs) {
            let recently_seen = state.recent_event_kinds.iter().any(|&k| k == tpl.kind);
            if !recently_seen {
                eligible[count] = i;
                count += 1;
            }
        }
    }
    // Fallback if every era-eligible event was somehow in the recent ring.
    if count == 0 {
        for (i, tpl) in EVENT_TEMPLATES.iter().chain(GLOBAL_EVENT_TEMPLATES.iter()).enumerate() {
            if year >= tpl.min_year && year <= tpl.max_year && attr_gate(tpl.kind, &attrs) {
                eligible[count] = i;
                count += 1;
            }
        }
    }
    if count == 0 {
        return &EVENT_TEMPLATES[0];
    }
    let pick = state.rng.range_u32(count as u32) as usize;
    let flat_idx = eligible[pick];
    let tpl = if flat_idx < EVENT_CATALOG_COUNT {
        &EVENT_TEMPLATES[flat_idx]
    } else {
        &GLOBAL_EVENT_TEMPLATES[flat_idx - EVENT_CATALOG_COUNT]
    };
    let cur = (state.recent_event_cursor as usize) % state.recent_event_kinds.len();
    state.recent_event_kinds[cur] = tpl.kind;
    state.recent_event_cursor = ((cur + 1) % state.recent_event_kinds.len()) as u8;
    tpl
}

/// Applies real mechanical effects for a catalog event choice (`kind >= 10`).
pub fn apply_catalog_event_choice(
    state: &mut SimState,
    country_id: usize,
    tpl: &EventTemplate,
    ig_id: u8,
    choice_index: u8,
) {
    let ci = (choice_index as usize).min(tpl.choices.len() - 1);
    let e = tpl.choices[ci].effect;

    state.country_treasury[country_id] += e.treasury;
    state.country_investment_pool[country_id] =
        (state.country_investment_pool[country_id] + e.investment_pool).max(0.0);
    state.country_legitimacy[country_id] =
        (state.country_legitimacy[country_id] + e.legitimacy).clamp(0.05, 1.0);
    state.country_authority[country_id] =
        (state.country_authority[country_id] + e.authority).clamp(0.0, 2000.0);
    state.country_prestige[country_id] =
        (state.country_prestige[country_id] + e.prestige).max(0.0);
    state.country_tech_progress[country_id] =
        (state.country_tech_progress[country_id] + e.tech_progress).max(0.0);
    state.country_inflation[country_id] =
        (state.country_inflation[country_id] + e.inflation).clamp(-0.15, 0.85);

    if e.unrest_all.abs() > 1e-4 || e.literacy_all.abs() > 1e-4 {
        for s in 0..state.n_states {
            if state.state_owner[s] == country_id as i32 {
                if e.unrest_all.abs() > 1e-4 {
                    state.state_unrest[s] = (state.state_unrest[s] + e.unrest_all).clamp(0.005, 0.96);
                }
                if e.literacy_all.abs() > 1e-4 {
                    state.state_avg_lit[s] =
                        (state.state_avg_lit[s] + e.literacy_all).clamp(0.02, 0.99);
                }
            }
        }
    }

    let primary_ig = (ig_id as usize).min(IG_COUNT - 1);
    let opp_ig = (primary_ig + e.opp_offset as usize) % IG_COUNT;
    let p_idx = SimState::ig_idx(country_id, primary_ig);
    let o_idx = SimState::ig_idx(country_id, opp_ig);
    state.ig_approval[p_idx] = (state.ig_approval[p_idx] + e.ig_approval).clamp(-1.0, 1.0);
    if opp_ig != primary_ig && e.opp_approval.abs() > 1e-4 {
        state.ig_approval[o_idx] = (state.ig_approval[o_idx] + e.opp_approval).clamp(-1.0, 1.0);
    }

    // Real IG attraction / party popularity shift with clean renormalization!
    if e.ig_clout_delta.abs() > 1e-4 {
        let base = country_id * IG_COUNT;
        state.ig_clout[base + primary_ig] =
            (state.ig_clout[base + primary_ig] + e.ig_clout_delta).clamp(0.02, 0.65);
        let mut sum = 0.0f32;
        for g in 0..IG_COUNT {
            sum += state.ig_clout[base + g].max(0.01);
        }
        if sum > 1e-4 {
            let inv = 1.0 / sum;
            for g in 0..IG_COUNT {
                state.ig_clout[base + g] = (state.ig_clout[base + g].max(0.01)) * inv;
            }
        }
    }

    // Real media leader hype: boosts loyalty & optional stat on a live leader of this country & IG.
    if e.leader_loyalty.abs() > 1e-4 || e.leader_stat > 0 {
        let cid_i16 = country_id as i16;
        let target_idx = state
            .leaders
            .iter()
            .position(|l| l.alive && l.assigned_country == cid_i16 && l.ig_id == primary_ig as u8)
            .or_else(|| state.leaders.iter().position(|l| l.alive && l.assigned_country == cid_i16));
        if let Some(li) = target_idx {
            let ldr = &mut state.leaders[li];
            ldr.loyalty = (ldr.loyalty + e.leader_loyalty).clamp(0.05, 1.0);
            match e.leader_stat {
                1 => ldr.admin = ldr.admin.saturating_add(1).min(10),
                2 => ldr.econ = ldr.econ.saturating_add(1).min(10),
                3 => ldr.diplo = ldr.diplo.saturating_add(1).min(10),
                4 => ldr.military = ldr.military.saturating_add(1).min(10),
                _ => {}
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::state::Leader;

    #[test]
    fn event_catalog_has_108_era_gated_templates_and_normalizes_clout() {
        assert_eq!(EVENT_TEMPLATES.len(), 108);
        // Verify contiguous kinds 10..=117, valid year ranges, and non-empty copy across all 108 templates.
        for (idx, tpl) in EVENT_TEMPLATES.iter().enumerate() {
            assert_eq!(tpl.kind, EVENT_CATALOG_FIRST_KIND + idx as u8);
            assert!(tpl.min_year <= tpl.max_year, "bad years on kind {}", tpl.kind);
            assert!(!tpl.title.is_empty() && !tpl.prose.is_empty() && !tpl.kicker.is_empty());
            assert!(!category_for(tpl).is_empty());
            assert!(banner_variant_for(tpl) < 8);
            for c in &tpl.choices {
                assert!(!c.label.is_empty() && !c.hint.is_empty());
            }
        }

        let mut st = SimState::new(4, 2, 77);
        for s in 0..4 {
            st.state_owner[s] = (s / 2) as i32;
        }
        st.leaders.push(Leader {
            id: 99, name_seed: 1234, assigned_country: 0, role: 0, ig_id: 6,
            ideology_id: 0, personal_ideology: 0, age: 34, admin: 5, econ: 4,
            diplo: 5, military: 6, loyalty: 0.50, trait_flags: 0, alive: true,
        });

        let early = pick_era_event(&mut st, 1680);
        assert!(early.min_year <= 1680 && early.max_year >= 1680);
        let early2 = pick_era_event(&mut st, 1680);
        assert_ne!(early.kind, early2.kind, "recent ring must prevent back-to-back repeat");
        let late = pick_era_event(&mut st, 1920);
        assert!(late.min_year <= 1920 && late.max_year >= 1920);

        // Apply every choice of every template and assert finite state & normalized clout.
        for tpl in &EVENT_TEMPLATES {
            for ci in 0..3u8 {
                let mut tmp = SimState::new(2, 1, 13);
                tmp.state_owner[0] = 0;
                tmp.state_owner[1] = 0;
                apply_catalog_event_choice(&mut tmp, 0, tpl, tpl.preferred_ig.min(7), ci);
                assert!(tmp.country_treasury[0].is_finite());
                assert!(tmp.country_legitimacy[0].is_finite());
                let sum: f32 = (0..IG_COUNT).map(|g| tmp.ig_clout[g]).sum();
                assert!((sum - 1.0).abs() < 1e-4, "clout unnormalized on kind {}: {}", tpl.kind, sum);
            }
        }

        // Apply leader-hype event #11 choice 0 ("Stage a Triumphal Parade")
        let tpl = find_template(11).unwrap();
        let clout_before = st.ig_clout[6];
        apply_catalog_event_choice(&mut st, 0, tpl, 6, 0);
        assert!(st.ig_clout[6] > clout_before, "IG clout must rise after leader hype parade");
        let sum: f32 = (0..IG_COUNT).map(|g| st.ig_clout[g]).sum();
        assert!((sum - 1.0).abs() < 1e-4, "IG clout must stay normalized: {}", sum);
        assert!(st.leaders[0].loyalty > 0.50);
        assert_eq!(st.leaders[0].military, 7);
    }

    #[test]
    fn crisis_chain_templates_schedule_and_resolve_cleanly() {
        assert_eq!(CRISIS_CHAIN_TEMPLATES.len(), 18);
        assert_eq!(CRISIS_CLIMAX_TEMPLATES.len(), 6);
        for (i, tpl) in CRISIS_CHAIN_TEMPLATES.iter().enumerate() {
            let expected_kind = EVENT_CHAIN_FIRST_KIND + i as u8;
            assert_eq!(tpl.kind, expected_kind);
            assert!(find_template(expected_kind).is_some());
            assert!(crisis_family_for_kind(expected_kind).is_some());
            assert!(!category_for(tpl).is_empty());
            let mut tmp = SimState::new(2, 1, 91 + i as u64);
            tmp.state_owner[0] = 0;
            tmp.state_owner[1] = 0;
            for ci in 0..3u8 {
                apply_catalog_event_choice(&mut tmp, 0, tpl, tpl.preferred_ig.min(7), ci);
                assert!(tmp.country_treasury[0].is_finite());
                let sum: f32 = (0..IG_COUNT).map(|g| tmp.ig_clout[g]).sum();
                assert!((sum - 1.0).abs() < 1e-4);
            }
        }
        for (i, tpl) in CRISIS_CLIMAX_TEMPLATES.iter().enumerate() {
            let expected_kind = EVENT_CLIMAX_FIRST_KIND + i as u8;
            assert_eq!(tpl.kind, expected_kind);
            assert!(find_template(expected_kind).is_some());
            assert_eq!(crisis_family_for_kind(expected_kind), Some(i as u8));
            let mut tmp = SimState::new(2, 1, 151 + i as u64);
            tmp.state_owner[0] = 0;
            tmp.state_owner[1] = 0;
            for ci in 0..3u8 {
                apply_catalog_event_choice(&mut tmp, 0, tpl, tpl.preferred_ig.min(7), ci);
                assert!(tmp.country_treasury[0].is_finite());
                let sum: f32 = (0..IG_COUNT).map(|g| tmp.ig_clout[g]).sum();
                assert!((sum - 1.0).abs() < 1e-4);
            }
        }
        assert_eq!(chain_followup_for(23, 0), Some((120, 16)));
        assert_eq!(chain_followup_for(38, 0), Some((121, 14)));
        assert_eq!(chain_followup_for(34, 0), Some((122, 18)));
        assert_eq!(chain_followup_for(37, 0), Some((123, 20)));
        assert_eq!(chain_followup_for(99, 0), Some((124, 14)));
        assert_eq!(chain_followup_for(61, 0), Some((125, 15)));

        // Verify live-state branching picks distinct Stage II variants
        let mut st = SimState::new(2, 1, 333);
        st.state_owner = vec![0, 0];
        st.country_gdp[0] = 1000.0;
        st.country_debt[0] = 600.0;
        assert_eq!(select_stage2_variant(&st, 0, 23, 0).map(|t| t.0), Some(126)); // Credit Squeeze
        st.country_debt[0] = 0.0;
        assert_eq!(select_stage2_variant(&st, 0, 23, 1).map(|t| t.0), Some(127)); // Speculators' Tribunal
        assert_eq!(select_stage2_variant(&st, 0, 23, 0).map(|t| t.0), Some(120)); // Liquidity Run
        assert_eq!(select_stage2_variant(&st, 0, 38, 2).map(|t| t.0), Some(128)); // Urban Barricades
        st.country_legitimacy[0] = 0.72;
        assert_eq!(select_stage2_variant(&st, 0, 38, 0).map(|t| t.0), Some(129)); // Arbitration Congress
        assert_eq!(select_stage3_climax(128, 0).map(|t| t.0), Some(141)); // Labor Accord Climax
        assert_eq!(select_stage3_climax(129, 0), None); // Conciliatory resolves without Stage III
    }

    #[test]
    fn global_event_catalog_has_54_templates_and_all_apply_cleanly() {
        assert_eq!(GLOBAL_EVENT_TEMPLATES.len(), EVENT_GLOBAL_COUNT);
        assert_eq!(EVENT_GLOBAL_COUNT, 54);
        for (idx, tpl) in GLOBAL_EVENT_TEMPLATES.iter().enumerate() {
            let expected_kind = EVENT_GLOBAL_FIRST_KIND + idx as u8;
            assert_eq!(tpl.kind, expected_kind);
            assert!(find_template(expected_kind).is_some(), "missing find_template({})", expected_kind);
            assert!(tpl.min_year <= tpl.max_year, "bad years on kind {}", tpl.kind);
            assert!(!tpl.title.is_empty() && !tpl.prose.is_empty() && !tpl.kicker.is_empty());
            assert!(!category_for(tpl).is_empty());
            assert!(banner_variant_for(tpl) < 8);
            assert_eq!(crisis_family_for_kind(expected_kind), None);
            for ci in 0..3u8 {
                let c = &tpl.choices[ci as usize];
                assert!(!c.label.is_empty() && !c.hint.is_empty() && !c.quote.is_empty());
                let mut tmp = SimState::new(2, 1, 200 + idx as u64);
                tmp.state_owner[0] = 0;
                tmp.state_owner[1] = 0;
                apply_catalog_event_choice(&mut tmp, 0, tpl, tpl.preferred_ig.min(7), ci);
                assert!(tmp.country_treasury[0].is_finite());
                assert!(tmp.country_legitimacy[0].is_finite());
                let sum: f32 = (0..IG_COUNT).map(|g| tmp.ig_clout[g]).sum();
                assert!((sum - 1.0).abs() < 1e-4, "clout unnormalized on kind {}: {}", tpl.kind, sum);
            }
        }
        assert!(find_template(204).is_none());
    }
}
