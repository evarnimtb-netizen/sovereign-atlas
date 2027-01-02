/**
 * Typed catalog for Government Mechanics (`opcodes 66..=69`, trailer `V9M2`).
 * Strictly synchronized with `GovFamilyId`, `GovActionCode`, and `src/data/laws.ts` (Governance 0..=8).
 */

import { GovActionCode, type GovFamilyId } from '../types/worldLife.ts';

export interface GovFamilyMeta {
  id: GovFamilyId;
  label: string;
  tagline: string;
  meterLabel: string;
  pressureLabel: string;
  accentVar: string;
  icon: string;
}

export interface GovActionSubParam {
  param: number;
  label: string;
  summary: string;
  effectHint: string;
}

export interface GovActionMeta {
  code: GovActionCode;
  familyIds: readonly GovFamilyId[];
  label: string;
  summary: string;
  costHint: string;
  effectPills: readonly string[];
  /** Optional selectable decree / wing / target slot values. */
  subParams?: readonly GovActionSubParam[];
  /** When true, UI should pass the chosen IG index (0..7) as the action param. */
  targetsIg?: boolean;
  /** When true, UI should pass a Governance law index (0..8) as the action param. */
  targetsGovLaw?: boolean;
}

export interface RegimeTransitionTarget {
  index: number;
  key: string;
  name: string;
  familyId: GovFamilyId;
  summary: string;
  transitionMethod: string;
  minTechEra?: number;
}

export const GOV_FAMILY_META: Readonly<Record<GovFamilyId, GovFamilyMeta>> = {
  monarchy: {
    id: 'monarchy',
    label: 'Monarchy & Court',
    tagline: 'Hereditary prestige, estate bargains, and royal progresses across the shires.',
    meterLabel: 'Royal Favor',
    pressureLabel: 'Succession Risk',
    accentVar: 'var(--brass-text)',
    icon: 'crown',
  },
  republic: {
    id: 'republic',
    label: 'Republic & Senate',
    tagline: 'Civic mandates, rotating magistracies, patronage networks, and treasury audits.',
    meterLabel: 'Civic Mandate',
    pressureLabel: 'Corruption',
    accentVar: 'var(--indigo)',
    icon: 'columns',
  },
  sejm: {
    id: 'sejm',
    label: 'Noble Sejm & Diet',
    tagline: 'Factious magnates, gilded starostwos, and the razor edge of the Liberum Veto.',
    meterLabel: 'Sejm Sway',
    pressureLabel: 'Veto Deadlock',
    accentVar: 'var(--oxblood)',
    icon: 'gavel',
  },
  khanate: {
    id: 'khanate',
    label: 'Khanate & Kurultai',
    tagline: 'Saddle assemblies, seasonal pasture decrees, and blood-oath peace between clans.',
    meterLabel: 'Clan Cohesion',
    pressureLabel: 'Pasture Strain',
    accentVar: 'var(--laurel)',
    icon: 'horse',
  },
  ideological: {
    id: 'ideological',
    label: 'Synod, Academy & Commune',
    tagline: 'Doctrinal fervor, calculating directorates, and federated workers’ congresses.',
    meterLabel: 'Doctrine Fervor',
    pressureLabel: 'Radical Momentum',
    accentVar: 'var(--plum)',
    icon: 'compass',
  },
  landless: {
    id: 'landless',
    label: 'Landless Camp',
    tagline: 'Mobile pavilions, freelance contracts, frontier raids, and claims on lost thrones.',
    meterLabel: 'Camp Renown',
    pressureLabel: 'Supply Strain',
    accentVar: 'var(--parchment-bright)',
    icon: 'tent',
  },
};

export const GOV_ACTIONS: readonly GovActionMeta[] = [
  // ---- Monarchy (0..=3) ----
  {
    code: GovActionCode.GrantEstateFavor,
    familyIds: ['monarchy'],
    label: 'Grant Estate Favor',
    summary: 'Bestow charters, toll exemptions, or court sinecures on a chosen faction.',
    costHint: '−Treasury · −Small Tax Reach',
    effectPills: ['+Royal Favor', '+IG Approval', '−Succession Risk'],
    targetsIg: true,
  },
  {
    code: GovActionCode.RoyalProgress,
    familyIds: ['monarchy'],
    label: 'Royal Progress',
    summary: 'Lead the glittering court train through regional capitals to awe townsfolk and peers.',
    costHint: '−Treasury · 12 wk cooldown',
    effectPills: ['+Royal Favor', '+Prestige', '−Unrest'],
  },
  {
    code: GovActionCode.DesignateHeir,
    familyIds: ['monarchy'],
    label: 'Designate Heir',
    summary: 'Name a favored successor backed by a specific estate to steady succession whispers.',
    costHint: '−Legitimacy (short term)',
    effectPills: ['−Succession Risk', '+Patron IG Loyalty', '+Mandate Clarity'],
    targetsIg: true,
  },
  {
    code: GovActionCode.CallCrownCouncil,
    familyIds: ['monarchy'],
    label: 'Call Crown Council',
    summary: 'Summon nobles, burghers, and commanders to resolve pressing fiscal and realm disputes.',
    costHint: '−Authority',
    effectPills: ['+Royal Favor', '+Authority Reset', '−Succession Risk'],
  },

  // ---- Republic & Doge (10..=13) ----
  {
    code: GovActionCode.CallCivicElection,
    familyIds: ['republic'],
    label: 'Call Civic Election',
    summary: 'Open the ballot halls early to refresh parliamentary coalitions and renew mandate.',
    costHint: '−Treasury · Resets Cycle',
    effectPills: ['+Civic Mandate', '+Legitimacy', '−Unrest'],
  },
  {
    code: GovActionCode.PassSenateDecree,
    familyIds: ['republic'],
    label: 'Pass Senate Decree',
    summary: 'Enact a time-limited civic ordinance focusing state energy for the coming season.',
    costHint: '−Authority',
    effectPills: ['Active Decree', '+Civic Mandate'],
    subParams: [
      {
        param: 0,
        label: 'Grain Dole',
        summary: 'Subsidize urban bakeries and calm market squares.',
        effectHint: '−Unrest · −Treasury',
      },
      {
        param: 1,
        label: 'Free Port Charter',
        summary: 'Streamline bonded quays and invite neutral merchant keels.',
        effectHint: '+Trade & Invest · +Merchants',
      },
      {
        param: 2,
        label: 'Civic Arsenals',
        summary: 'Fund municipal foundries, wall repairs, and militia drills.',
        effectHint: '+Military Power · +Officers',
      },
      {
        param: 3,
        label: 'Public Printing Act',
        summary: 'Back broadsheets, schoolbooks, and open academy debates.',
        effectHint: '+Research & Literacy · +Scholars',
      },
    ],
  },
  {
    code: GovActionCode.CommissionPatronage,
    familyIds: ['republic'],
    label: 'Commission Patronage',
    summary: 'Award public squares, galleries, or harbor murals through a favored faction.',
    costHint: '−Treasury · +Minor Corruption',
    effectPills: ['+Prestige', '+IG Approval', '+Civic Mandate'],
    targetsIg: true,
  },
  {
    code: GovActionCode.CouncilAudit,
    familyIds: ['republic'],
    label: 'Council Audit',
    summary: 'Unseal shipping manifests and magistracy ledgers to root out graft and kickbacks.',
    costHint: '−IG Approval (elites)',
    effectPills: ['−Corruption', '+Treasury Recovery', '+Legitimacy'],
  },

  // ---- Sejm & Liberum Veto (20..=22) ----
  {
    code: GovActionCode.BribeMagnate,
    familyIds: ['sejm'],
    label: 'Bribe Magnate',
    summary: 'Distribute silver and wine across a magnate house to silence threats of a veto walkout.',
    costHint: '−Treasury',
    effectPills: ['−Veto Deadlock', '+Sejm Sway', '+IG Approval'],
    targetsIg: true,
  },
  {
    code: GovActionCode.ThreatenConfederation,
    familyIds: ['sejm'],
    label: 'Threaten Confederation',
    summary: 'Form a sworn armed league inside the diet to break procedural paralysis by majority.',
    costHint: '−Legitimacy · +Unrest',
    effectPills: ['−−Veto Deadlock', '+Authority', '−Noble Approval'],
  },
  {
    code: GovActionCode.GrantStarostwo,
    familyIds: ['sejm'],
    label: 'Grant Starostwo',
    summary: 'Lease royal border districts to a loyal house in exchange for horses and votes.',
    costHint: '−Tax Reach (short term)',
    effectPills: ['+Sejm Sway', '+Noble Loyalty', '−Veto Deadlock'],
    targetsIg: true,
  },

  // ---- Khanate & Kurultai (30..=32) ----
  {
    code: GovActionCode.CallKurultai,
    familyIds: ['khanate'],
    label: 'Call Kurultai',
    summary: 'Gather riders and clan elders on the summer ridge to affirm leadership and raiding law.',
    costHint: '−Provisions / Treasury',
    effectPills: ['+Clan Cohesion', '+Prestige', '−Pasture Strain'],
  },
  {
    code: GovActionCode.ShiftPastureDecree,
    familyIds: ['khanate'],
    label: 'Shift Pasture Decree',
    summary: 'Reassign seasonal grazing corridors, watering wells, and herd tolls across the horde.',
    costHint: '−Authority',
    effectPills: ['Active Decree', '−Pasture Strain'],
    subParams: [
      {
        param: 0,
        label: 'Summer Highland Drive',
        summary: 'Push herds toward cooler ridges to fatten remounts and spare river valleys.',
        effectHint: '−Pasture Strain · +Cavalry Readiness',
      },
      {
        param: 1,
        label: 'Caravan Toll Compact',
        summary: 'Guarantee safe ford crossings in return for fixed silver levies.',
        effectHint: '+Treasury · +Merchant Approval',
      },
      {
        param: 2,
        label: 'Open Raid Season',
        summary: 'Unleash banner scouts along contested borders for plunder and glory.',
        effectHint: '+Prestige & Loot · +Tension',
      },
      {
        param: 3,
        label: 'Winter Shelter Reserve',
        summary: 'Stock fodder pits and windbreaks along sheltered steppe basins.',
        effectHint: '+Clan Cohesion · −Unrest',
      },
    ],
  },
  {
    code: GovActionCode.BloodOathPacify,
    familyIds: ['khanate'],
    label: 'Blood-Oath Pacify',
    summary: 'Mediate rival horse-lords with ceremonial gifts and a sworn truce between lineages.',
    costHint: '−Treasury',
    effectPills: ['+Clan Cohesion', '−Unrest', '+IG Approval'],
    targetsIg: true,
  },

  // ---- Ideological: Theocracy, Technocracy & Commune (40..=42) ----
  {
    code: GovActionCode.ConveneSynod,
    familyIds: ['ideological'],
    label: 'Convene Sacred Synod',
    summary: 'Assemble high prelates and jurists to proclaim doctrine, charity, or moral vigilance.',
    costHint: '−Authority',
    effectPills: ['+Doctrine Fervor', 'Active Decree'],
    subParams: [
      {
        param: 0,
        label: 'Charity & Hospices',
        summary: 'Open parish kitchens, infirmaries, and grain alms across every town.',
        effectHint: '−Unrest · +Legitimacy',
      },
      {
        param: 1,
        label: 'Canonical Schools',
        summary: 'Fund seminaries, copyists, and literate parish tutors.',
        effectHint: '+Literacy · +Clergy Approval',
      },
      {
        param: 2,
        label: 'Vigilance Crusade',
        summary: 'Tighten censorship and moral courts to restrain rival factions.',
        effectHint: '+Authority · −Unrest Drift',
      },
      {
        param: 3,
        label: 'Missionary Charter',
        summary: 'Send scholars and envoys abroad to lift diplomatic prestige.',
        effectHint: '+Prestige · +Diplomacy',
      },
    ],
  },
  {
    code: GovActionCode.AcademyDirective,
    familyIds: ['ideological'],
    label: 'Academy Directive',
    summary: 'Issue a rationalist planning directive from the central institute of engineers.',
    costHint: '−Treasury',
    effectPills: ['+Research Speed', '+Doctrine Fervor'],
    subParams: [
      {
        param: 0,
        label: 'Standardized Weights',
        summary: 'Unify gauges, ledgers, and blueprints across all workshops.',
        effectHint: '+Investment Pool · +Tax Reach',
      },
      {
        param: 1,
        label: 'Calculating Bureau',
        summary: 'Deploy census tables and statistical clerks to guide spending.',
        effectHint: '+Authority · −Inflation',
      },
      {
        param: 2,
        label: 'Laboratory Endowment',
        summary: 'Pour grants into chemistry, optics, turbines, and metallurgy.',
        effectHint: '++Research · +Scholars',
      },
      {
        param: 3,
        label: 'Technic Literacy Drive',
        summary: 'Open evening drawing and mechanics schools for workers.',
        effectHint: '+Literacy · +Mobility',
      },
    ],
  },
  {
    code: GovActionCode.WorkersCongress,
    familyIds: ['ideological'],
    label: 'Workers’ Congress',
    summary: 'Convene foundry, dock, and agrarian council delegates to vote collective priorities.',
    costHint: '−Investment Pool / Treasury',
    effectPills: ['+Doctrine Fervor', '+Union Approval'],
    subParams: [
      {
        param: 0,
        label: 'Quota Mobilization',
        summary: 'Rally shifts across ironworks and rail yards to clear output targets.',
        effectHint: '+Production · +Radical Momentum',
      },
      {
        param: 1,
        label: 'Cooperative Granaries',
        summary: 'Pool rural surpluses for guaranteed low-cost city rations.',
        effectHint: '−Unrest · −Inflation',
      },
      {
        param: 2,
        label: 'Polytechnic Workshops',
        summary: 'Pair master machinists with young apprentices on state benches.',
        effectHint: '+Research · +Literacy',
      },
      {
        param: 3,
        label: 'International Solidarity',
        summary: 'Publish cross-border charters promoting neutral labor accords.',
        effectHint: '+Prestige · +Workers Approval',
      },
    ],
  },

  // ---- Universal Regime Transition & Crisis Controls (50..=52) ----
  {
    code: GovActionCode.PrepareCoupOrReform,
    familyIds: ['monarchy', 'republic', 'sejm', 'khanate', 'ideological'],
    label: 'Prepare Coup or Reform',
    summary: 'Steer factions toward a chosen Governance law, building transition momentum week by week.',
    costHint: '−Legitimacy · +Pressure',
    effectPills: ['+Transition Progress', 'Sets Target Regime'],
    targetsGovLaw: true,
  },
  {
    code: GovActionCode.TriggerTransitionCrisis,
    familyIds: ['monarchy', 'republic', 'sejm', 'khanate', 'ideological'],
    label: 'Trigger Transition Crisis',
    summary: 'Force the issue immediately — calling a constitutional convention, palace coup, or revolution.',
    costHint: '−Legitimacy · ++Unrest',
    effectPills: ['Switches Regime', 'May Spark Crisis'],
    targetsGovLaw: true,
  },
  {
    code: GovActionCode.SuppressFaction,
    familyIds: ['monarchy', 'republic', 'sejm', 'khanate', 'ideological'],
    label: 'Suppress Faction',
    summary: 'Curb a defiant interest group with audits, censorship, and garrison pressure.',
    costHint: '−Authority · +Unrest',
    effectPills: ['−Target IG Clout', '−Transition Pressure', '+Order'],
    targetsIg: true,
  },
];

/** Dynamic ruler/realm nicknames (`nicknameCode = 0..=24`). */
export const DYNAMIC_NICKNAMES: Readonly<Record<number, string>> = {
  0: '',
  1: 'the Conqueror',
  2: 'the Lawgiver',
  3: 'the Banker',
  4: 'the Navigator',
  5: 'the Steppe Wolf',
  6: 'the Reformer',
  7: 'the Architect',
  8: 'the Iron Fist',
  9: 'the Patron',
  10: 'the Peacemaker',
  11: 'the Exile',
  12: 'the Polar Star',
  13: 'the Sea Lion',
  14: 'the Scholar',
  15: 'the Silver Tongue',
  16: 'the Builder',
  17: 'the Great Treasurer',
  18: 'the Stormrider',
  19: 'the Quiet Watch',
  20: 'the Liberator',
  21: 'the Unyielding',
  22: 'the Wayfarer',
  23: 'the Illuminator',
  24: 'the Old Fox',
};

export function getDynamicNickname(code: number): string {
  return DYNAMIC_NICKNAMES[code] ?? '';
}

/** Governance law targets (`0..=8`) synchronized with `src/data/laws.ts` (`LAW_GROUPS_16[0]`). */
export const REGIME_TRANSITION_TARGETS: readonly RegimeTransitionTarget[] = [
  {
    index: 0,
    key: 'absolutism',
    name: 'Absolutist Monarchy',
    familyId: 'monarchy',
    summary: 'Crown rules directly; high state control and tax reach, slower social mobility.',
    transitionMethod: 'Royal Consolidation / Palace Coup',
  },
  {
    index: 1,
    key: 'feudal_monarchy',
    name: 'Estate Monarchy',
    familyId: 'monarchy',
    summary: 'Nobles share power; steadies elites while softening central tax extraction.',
    transitionMethod: 'Noble Charter Restoration',
  },
  {
    index: 2,
    key: 'constitutional_monarchy',
    name: 'Constitutional Monarchy',
    familyId: 'monarchy',
    summary: 'Crown bound to an elected parliament; balanced legitimacy, tax, and literacy growth.',
    transitionMethod: 'Constitutional Convention',
  },
  {
    index: 3,
    key: 'merchant_oligarchy',
    name: 'Merchant Oligarchy',
    familyId: 'republic',
    summary: 'Patrician trading houses govern; surges private capital and maritime trade.',
    transitionMethod: 'Guildhall Syndicate Pact',
  },
  {
    index: 4,
    key: 'parliamentary_republic',
    name: 'Parliamentary Republic',
    familyId: 'republic',
    summary: 'Elected coalition cabinets; peak research pace and broad social mobility.',
    transitionMethod: 'Civic Revolution / Reform Act',
  },
  {
    index: 5,
    key: 'noble_sejm',
    name: 'Noble Sejm & Liberum Veto',
    familyId: 'sejm',
    summary: 'Noble diet with single-vote veto; empowers landowners and deepens estate autonomy.',
    transitionMethod: 'Magnate Confederation',
  },
  {
    index: 6,
    key: 'serene_doge',
    name: 'Serene Doge & Council of Ten',
    familyId: 'republic',
    summary: 'Secretive maritime oligarchy; high legitimacy, low unrest drift, rich commerce.',
    transitionMethod: 'Patrician Council Settlement',
  },
  {
    index: 7,
    key: 'technocratic_directorate',
    name: 'Technocratic Directorate',
    familyId: 'ideological',
    summary: 'Rule by academies and chief engineers; dramatic research and administrative reach.',
    transitionMethod: 'Academy Directorate Charter',
    minTechEra: 4,
  },
  {
    index: 8,
    key: 'syndicalist_commune',
    name: 'Syndicalist Council Commune',
    familyId: 'ideological',
    summary: 'Federated worker councils; Trade Unions steer industry and broad mobility.',
    transitionMethod: 'General Strike & Commune Congress',
    minTechEra: 4,
  },
];

export function getGovActionsForFamily(familyId: GovFamilyId): readonly GovActionMeta[] {
  return GOV_ACTIONS.filter((a) => a.familyIds.includes(familyId));
}
