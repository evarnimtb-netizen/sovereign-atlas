/**
 * Shared TypeScript contracts for Government Mechanics, Landless Camps,
 * and the Dynamic World Chronicle (opcodes 66..=71, trailers V9M2/V9L1/V9C2).
 */

export type GovFamilyId =
  | 'monarchy'
  | 'republic'
  | 'sejm'
  | 'khanate'
  | 'ideological' // Theocracy / Technocracy / Commune (subKind differentiates)
  | 'landless';

export type GovSubKind =
  | 'absolutist'
  | 'estate_monarchy'
  | 'constitutional'
  | 'merchant_oligarchy'
  | 'parliamentary'
  | 'serene_doge'
  | 'noble_sejm'
  | 'khanate'
  | 'theocracy'
  | 'technocracy'
  | 'commune'
  | 'camp';

export interface GovMechanicsView {
  countryId: number;
  familyId: GovFamilyId;
  subKind: GovSubKind;
  /** Primary bespoke meter (0..100): Royal Favor / Civic Mandate / Sejm Sway / Clan Cohesion / Doctrine Fervor / Camp Renown. */
  meterValue: number;
  meterLabel: string;
  /** Secondary meter (0..100): Succession Risk / Corruption / Veto Deadlock / Pasture Strain / Radical Momentum. */
  pressureValue: number;
  pressureLabel: string;
  /** Active decree/directive index (-1 if none). */
  activeDecree: number;
  /** Weeks remaining on active decree or cooldown. */
  decreeWeeksLeft: number;
  /** Weeks until next scheduled election/kurultai/synod/council. */
  cycleWeeksLeft: number;
  /** Chosen heir / patron wing / magnate ally index (0..7). */
  selectedSlot: number;
  /** Revolutionary / coup transition pressure (0..100). */
  transitionProgress: number;
  /** Target Governance law index (0..=8) for ongoing transition, or -1. */
  transitionTargetGov: number;
  /** True when a succession/veto/coup crisis is currently active. */
  crisisActive: boolean;
  /** Dynamic ruler/realm nickname code (0 = none). */
  nicknameCode: number;
  /** Human-readable active nickname, e.g. "the Reformer", "the Steppe Wolf". */
  nicknameText: string;
  /** Bitmask of IG indices currently bribed/favored in this government cycle. */
  favoredIgMask: number;
  /** Weekly action cooldown (weeks remaining). */
  actionCooldown: number;
  /** Optional headline note from the last government action. */
  lastNote: string;
}

export type CampArchetypeId = 0 | 1 | 2 | 3 | 4;
// 0 = Nomadic Horde / Mobile Band
// 1 = Merchant Caravan
// 2 = Exiled Court / Pretender
// 3 = Mercenary Free Company
// 4 = Explorer / Polar Expedition

export type CampModuleId = 0 | 1 | 2 | 3 | 4 | 5;
// 0 = Command Pavilion
// 1 = Forage & Stables
// 2 = Mobile Forge
// 3 = Scribe Archive
// 4 = Merchant Bazaars
// 5 = War Banner

export interface CampView {
  countryId: number;
  name: string;
  archetype: CampArchetypeId;
  hostStateId: number;
  /** World-space lng/lat resolved client-side from graph when needed. */
  originCountryId: number;
  originStateId: number;
  exiledFromCountryId: number;
  /** 6 module levels (0..=5). */
  modules: [number, number, number, number, number, number];
  /** 0..100 supply meter. */
  provisions: number;
  /** 0..100 renown / fame meter. */
  renown: number;
  /** 0..100 morale / cohesion meter. */
  morale: number;
  /** Active mercenary/explorer contract employer countryId, or -1. */
  contractEmployer: number;
  /** Target stateId (expedition/raid/siege) or countryId, or -1. */
  contractTargetState: number;
  /** Contract gold reward upon completion. */
  contractReward: number;
  /** Remaining contract weeks (0 if idle). */
  contractWeeksLeft: number;
  /** Expedition progress 0..100 (for polar/interior discoveries). */
  expeditionProgress: number;
  /** Total camp moves completed. */
  totalMoves: number;
  /** Total raids conducted. */
  totalRaids: number;
  /** Total contracts completed. */
  totalContractsWon: number;
  /** Camp RGB tint for 3D banner & UI badge. */
  colorHex: string;
}

export type WorldNewsKind =
  | 'war_declared'
  | 'peace_signed'
  | 'realm_annexed'
  | 'daughter_founded'
  | 'daughter_independent'
  | 'regime_transition'
  | 'camp_founded'
  | 'camp_settled'
  | 'camp_exiled'
  | 'expedition_milestone'
  | 'coalition_formed'
  | 'great_wonder'
  | 'trade_war'
  | 'crisis_event'
  | 'festival'
  | 'plague';

export interface WorldNewsItem {
  id: number;
  week: number;
  year: number;
  kind: WorldNewsKind;
  countryA: number;
  countryB: number;
  stateId: number;
  magnitude: number;
  headline: string;
  subtext: string;
}

/** Opcode 66 action codes shared identically between Rust & TypeScript. */
export const enum GovActionCode {
  GrantEstateFavor = 0,
  RoyalProgress = 1,
  DesignateHeir = 2,
  CallCrownCouncil = 3,
  CallCivicElection = 10,
  PassSenateDecree = 11,
  CommissionPatronage = 12,
  CouncilAudit = 13,
  BribeMagnate = 20,
  ThreatenConfederation = 21,
  GrantStarostwo = 22,
  CallKurultai = 30,
  ShiftPastureDecree = 31,
  BloodOathPacify = 32,
  ConveneSynod = 40,
  AcademyDirective = 41,
  WorkersCongress = 42,
  PrepareCoupOrReform = 50,
  TriggerTransitionCrisis = 51,
  SuppressFaction = 52,
}

/** Opcode 70 action codes shared identically between Rust & TypeScript. */
export const enum CampActionCode {
  AcceptContract = 0,
  ClaimOrComplete = 1,
  TradeStop = 2,
  RaidFrontier = 3,
  ExpeditionSurvey = 4,
  ClaimThroneRestore = 5,
  AbandonContract = 6,
  ForageProvisions = 7,
}
