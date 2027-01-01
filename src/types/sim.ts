export type SimSpeed = 0 | 1 | 2 | 3 | 5;

export type BookmarkId = '1667' | '1836';

export type ParadoxMapMode =
  | 'political'
  | 'terrain'
  | 'market'
  | 'control'
  | 'gdp'
  | 'sol'
  | 'ideology'
  | 'resources'
  | 'diplomatic'
  | 'warfare';

export const PARADOX_MAP_MODES: readonly ParadoxMapMode[] = [
  'political',
  'terrain',
  'market',
  'control',
  'gdp',
  'sol',
  'ideology',
  'resources',
  'diplomatic',
  'warfare',
] as const;

export type MapMode =
  | 'political'
  | 'market_access'
  | 'wealth'
  | 'trade_volume'
  | 'literacy'
  | 'unrest'
  | 'control'
  | 'terrain'
  | 'war';

export type LensKind =
  | 'none'
  | 'build'
  | 'trade'
  | 'politics'
  | 'diplomacy'
  | 'warfare';

export interface TaxBreakdown {
  baseTax: number;
  taxWastePct: number;
  adminEfficiency: number;
  effectiveTax: number;
  tariffIncome: number;
  interestCost: number;
}

export interface CreditBreakdown {
  debtToGdp: number;
  baseRate: number;
  bankReduction: number;
  ministerReduction: number;
  turmoilPremium: number;
  effectiveApr: number;
}

export interface LegitimacyFactor {
  label: string;
  delta: number;
  hint: string;
}

export interface LeaderBeliefInfo {
  leaderId: number;
  name: string;
  age: number;
  traitId: number;
  traitName: string;
  traitEffect: string;
  personalIdeologyId: number;
  supportsLaws: string[];
  opposesLaws: string[];
}

export type PoliticalStance = -1 | 0 | 1;

export interface PartyPoliticsView {
  partyId: number;
  name: string;
  seats: number;
  inGov: boolean;
  sizePct: number;
  dominantIgId: number;
  memberIgMask?: number;
  stance?: PoliticalStance;
  weeklyStanceCost?: number;
  leader: LeaderBeliefInfo;
}

export interface ActivistMovementView {
  id: number;
  name: string;
  leaderName: string;
  leaderAge: number;
  personalIdeologyId: number;
  targetLawCategory: number;
  targetLawOption: number;
  support: number;
  radicalism: number;
  backingIgMask: number;
  stance: PoliticalStance;
  weeklyCost: number;
  bolsterCostPreview?: number;
  suppressCostPreview?: number;
}

export interface RecommendedGovernmentView {
  coalitionMask: number;
  igIds: number[];
  legitimacy: number;
  deltaLegitimacy: number;
  cloutPct: number;
  clashPenalty: number;
  summary: string;
  isCurrent: boolean;
}

export interface EnvoySlotView {
  slot: number;
  unlocked: boolean;
  taskMode: number;
  targetCountryId: number;
  targetName?: string | null;
  monthlyDelta: number;
  status: string;
}

export interface ConstructionQueueItemView {
  stateId: number;
  stateName?: string;
  buildingId: number;
  targetLevels: number;
  progress: number;
  totalCost: number;
  progressPct: number;
  fromPrivate: boolean;
}

export interface MarketBottleneck {
  primaryIssue: string;
  suggestedBuildingId: number;
  marketAccess: number;
  infraBalance: number;
  qualRatio: number;
}

export interface RichnessFactor {
  label: string;
  value: number;
  share: number;
}

export interface StateRichnessBreakdown {
  gdpPerCapita: number;
  factors: RichnessFactor[];
}

export interface BuildingOwnership {
  aristocracy: number;
  merchants: number;
  capitalists: number;
  state: number;
  foreign: number;
  foreignCountryId: number | null;
}

export interface StateBuildingSlot {
  buildingId: number;
  level: number;
  activePm: 0 | 1 | 2;
  employmentRatio: number;
  profitWeekly: number;
  occupancy: number;
  ownership?: BuildingOwnership;
}

export type BuildingSnapshot = StateBuildingSlot;

export interface StatePopSummary {
  professionId: number;
  population: number;
  wage: number;
  sol: number;
  literacy: number;
  unrest: number;
}

export interface StateInspectorData {
  stateId: number;
  name: string;
  ownerId: number;
  ownerKey: string;
  ownerName: string;
  terrain: string;
  coastal: boolean;
  harborQuality: number;
  riverId: string | null;
  population: number;
  gdp: number;
  gdpPerCapita: number;
  sol: number;
  literacy: number;
  marketAccess: number;
  infrastructure: number;
  infrastructureUsed: number;
  control: number;
  proximity?: number;
  unrest: number;
  richness: StateRichnessBreakdown;
  buildings: StateBuildingSlot[];
  pops: StatePopSummary[];
  constructionQueueLen: number;
  marketBottleneck?: MarketBottleneck;
  decreeId?: number;
  freePort?: boolean;
  controlBreakdown?: Array<{ label: string; delta: number }>;
  unrestDrivers?: Array<{ label: string; delta: number }>;
  topExpensiveGoods?: Array<{ goodId: number; name: string; premiumPct: number }>;
}

export interface CountrySnapshot {
  countryId: number;
  key: string;
  name: string;
  color: string;
  treasury: number;
  goldReserveCap?: number;
  isCommandEconomy?: boolean;
  isAutarky?: boolean;
  fxReserve?: number;
  fxWeeklyNet?: number;
  planMaterialCoverage?: number;
  debt: number;
  creditLimit: number;
  interestRate: number;
  weeklyIncome: number;
  weeklyExpense: number;
  weeklyBalance: number;
  gdp: number;
  population: number;
  sol: number;
  literacy: number;
  avgMarketAccess: number;
  legitimacy: number;
  authority: number;
  bureaucracy: number;
  innovation: number;
  techLevel: number;
  techProgress: number;
  prestige: number;
  inflation: number;
  investmentPool: number;
  constructionPoints: number;
  constructionPubShare?: number;
  constructionPubPts?: number;
  constructionPrivPts?: number;
  constructionGovLen?: number;
  constructionPrivLen?: number;
  militaryPower: number;
  laws: number[];
  activeEnactment: {
    category: number;
    targetLaw: number;
    progress: number;
    chance: number;
    reading?: number;
    stallCount?: number;
    swayedForMask?: number;
    pressuredMask?: number;
    igBonus?: number;
    negotiateCost?: number;
  } | null;
  taxRate: number;
  tariffLevel: number;
  taxBreakdown?: TaxBreakdown;
  creditBreakdown?: CreditBreakdown;
  legitimacyBreakdown?: LegitimacyFactor[];
  envoyCount?: number;
  envoys?: EnvoySlotView[];
  constructionQueueLen?: number;
  constructionQueue?: ConstructionQueueItemView[];
}

export interface MarketGoodRow {
  goodId: number;
  supply: number;
  demand: number;
  price: number;
  basePrice: number;
  balance: number;
  stockpile: number;
  tariff: number;
  exportTariff?: number;
  imported: number;
  exported: number;
}

export interface TradeRouteView {
  routeId: number;
  fromCountryId: number;
  toCountryId: number;
  goodId: number;
  volume: number;
  profit: number;
  tariffPaid: number;
  active: boolean;
  embargoed: boolean;
  srcPrice?: number;
  dstPrice?: number;
  shipCost?: number;
  unitTariff?: number;
}

export interface MarketView {
  countryId: number;
  avgMarketAccess: number;
  avgShipCost: number;
  goods: MarketGoodRow[];
  routes: TradeRouteView[];
}

export interface IgView {
  igId: number;
  clout: number;
  approval: number;
  inGovernment: boolean;
  marginalized: boolean;
  ideologyId: number;
  leaderId: number;
  stance?: PoliticalStance;
  weeklyStanceCost?: number;
  bolsterCostPreview?: number;
  suppressCostPreview?: number;
  leader?: LeaderBeliefInfo;
}

export interface LeaderView {
  leaderId: number;
  name: string;
  role: 'ruler' | 'chancellor' | 'treasurer' | 'marshal' | 'admiral' | 'ig_leader' | 'pool';
  igId: number;
  ideologyId: number;
  personalIdeologyId?: number;
  age: number;
  admin: number;
  econ: number;
  diplo: number;
  military: number;
  loyalty: number;
  traitFlags: number;
  traitId?: number;
  traitName?: string;
  traitEffect?: string;
  assignedCountryId: number;
}

export interface PendingLawVoteView {
  id: number;
  /** `1` = Parliamentary Veto Vote, `2` = Constitutional Referendum. */
  kind: 1 | 2;
  category: number;
  prevLaw: number;
  targetLaw: number;
  isRepeal: boolean;
  forClout: number;
  againstClout: number;
  abstainClout: number;
  publicSupport: number;
  startedWeek: number;
  dueWeek: number;
  negotiateCost?: number;
  compromiseCost?: number;
  /** Per-IG vote stance (`0..7`): `+1=FOR`, `0=ABSTAIN`, `-1=AGAINST`. */
  igVotes: number[];
}

export interface PoliticsView {
  countryId: number;
  legitimacy: number;
  allowsParties?: boolean;
  legitimacyBreakdown?: LegitimacyFactor[];
  laws: number[];
  lawCooldowns?: number[];
  institutions?: number[];
  enactmentBreakdown?: Array<{ label: string; delta: number }>;
  igs: IgView[];
  recommendedGovernments?: RecommendedGovernmentView[];
  parties?: PartyPoliticsView[];
  activists?: ActivistMovementView[];
  earlyCouncilCost?: number;
  sponsorPressCost?: number;
  enforceDisciplineCost?: number;
  totalPoliticalStanceCost?: number;
  activeEnactment: {
    category: number;
    targetLaw: number;
    progress: number;
    chance: number;
    reading?: number;
    stallCount?: number;
    swayedForMask?: number;
    pressuredMask?: number;
    igBonus?: number;
    negotiateCost?: number;
  } | null;
  pendingVote?: PendingLawVoteView | null;
  pendingEvents: EventData[];
}

export interface TheaterView {
  theaterId: number;
  warId: number;
  attackerId: number;
  defenderId: number;
  frontProgress: number;
  attackerSupply: number;
  defenderSupply: number;
  attackerStrength: number;
  defenderStrength: number;
  attackerTroops?: number;
  defenderTroops?: number;
  attackerPosture?: number;
  defenderPosture?: number;
  occupiedByAttacker?: number;
  occupiedByDefender?: number;
  isBlockadingA?: boolean;
  isBlockadingB?: boolean;
  blockadeStrengthA?: number;
  blockadeStrengthB?: number;
  isAmphibious?: boolean;
  amphibiousMult?: number;
  priority?: number;
  generalIdx?: number;
  casualtiesA: number;
  casualtiesB: number;
  focusStateId: number;
  active: boolean;
}

export interface SkirmishLogEntry {
  week: number;
  year: number;
  warId: number;
  stateId: number;
  attackerId: number;
  defenderId: number;
  casA: number;
  casB: number;
  riverPenaltyPct: number;
  captured: boolean;
  frontDelta: number;
}

export interface CessionCandidate {
  stateId: number;
  cost: number;
  occupied: boolean;
}

export interface WarRoomView {
  activeWars: Array<{
    warId: number;
    attackerId: number;
    defenderId: number;
    warSupportA: number;
    warSupportB: number;
    startYear: number;
    goalKind: number;
    goalStateId: number;
    warScoreBudget?: number;
    maxCessionStates?: number;
    casBonus?: number;
    durBonus?: number;
    scaleBonus?: number;
    primaryGoalFlag?: number;
    cessionCandidates?: CessionCandidate[];
  }>;
  theaters: TheaterView[];
  totalTroops?: number;
  totalRegiments?: number;
  mobilized?: boolean;
  mobProgress?: number;
  peaceBreakdown?: Record<
    number,
    { acceptance: number; willAccept: boolean; reasons: Array<{ label: string; delta: number }> }
  >;
  theaterMeta?: Array<{ theaterId: number; priority: number; generalIdx: number }>;
  battleModifiers?: {
    riverPenaltyPct: number;
    supplyRatio: number;
    weeklyDrainA: number;
    weeklyDrainB: number;
  };
  skirmishLog?: SkirmishLogEntry[];
}

export interface EventChoice {
  choiceIndex: number;
  label: string;
  effectHint: string;
  quote?: string;
  effects?: Array<{ label: string; tone: 'pos' | 'neg' | 'warn' }>;
}

export interface EventData {
  eventId: number;
  countryId: number;
  kind: number;
  titleKey: string;
  kicker?: string;
  prose?: string;
  theme?: string;
  category?: string;
  bannerVariant?: number;
  lawCategory: number;
  targetLaw: number;
  igId: number;
  choices: EventChoice[];
  expiresWeek: number;
}

export interface SimClock {
  totalWeeks: number;
  year: number;
  month: number;
  day: number;
  paused: boolean;
  speed: SimSpeed;
}

export interface UiSnapshot {
  clock: SimClock;
  playerCountryId: number;
  country: CountrySnapshot;
  countriesCompact: Array<{
    countryId: number;
    gdp: number;
    treasury: number;
    population: number;
    militaryPower: number;
    prestige: number;
  }>;
  notifications: Array<{
    id: number;
    week: number;
    severity: 'info' | 'warn' | 'alert';
    code: number;
    countryId: number;
    stateId: number;
  }>;
  occupiedStateIds?: number[];
}

// ---- v5 Paradox Depth DTOs ----

export interface TechNodeStatus {
  techId: number;
  unlocked: boolean;
  available: boolean;
  active: boolean;
  progress: number;
  cost: number;
}

export interface TechTreeView {
  countryId: number;
  activeTechId: number;
  techLevel: number;
  innovationWeekly: number;
  currentPoints: number;
  unlockedMask: number;
  nodes: TechNodeStatus[];
}

export interface JournalEntryView {
  templateId: number;
  title: string;
  description: string;
  progress: number;
  active: boolean;
  completed: boolean;
  triggeredWeek: number;
  decisionLabel?: string;
}

export interface ChronicleItem {
  week: number;
  year: number;
  kind: number;
  countryA: number;
  countryB: number;
  value: number;
  summary: string;
}

export interface BrewingCrisisView {
  kind: number;
  family: number;
  familyName: string;
  stage: number;
  title: string;
  variantLabel: string;
  reasonLabel: string;
  pressureHint: string;
  igId: number;
  tension: number;
  startWeek: number;
  dueWeek: number;
  weeksLeft: number;
  progress: number;
}

export interface JournalView {
  countryId: number;
  comebackWeeks?: number;
  entries: JournalEntryView[];
  brewingCrises?: BrewingCrisisView[];
  chronicle: ChronicleItem[];
}

export interface CountryRelationRow {
  countryId: number;
  relation: number;
  rival: boolean;
  allied: boolean;
  defensivePact: boolean;
  tradePact: boolean;
  customsUnion: boolean;
  embargoed: boolean;
  atWar: boolean;
}

export interface DiplomaticPlayView {
  id: number;
  initiator: number;
  target: number;
  goalKind: number;
  goalStateId: number;
  stage: number;
  weeksLeft: number;
  escalation: number;
  backersInitMask: number;
  backersTargMask: number;
  backersInitIds?: number[];
  backersTargIds?: number[];
  backersInitCount?: number;
  backersTargCount?: number;
  congressOpen?: boolean;
  active: boolean;
}

export interface DiplomacyView {
  actorCountryId: number;
  targetCountryId: number;
  relations: CountryRelationRow[];
  greatPowerMask?: number;
  greatPowerIds?: number[];
  plays: DiplomaticPlayView[];
  envoyCount?: number;
  envoys?: EnvoySlotView[];
  actionThresholds?: Record<number, { allianceMinRel: number; pactMinRel: number; currentRel: number }>;
}

export interface GoodDetailView {
  goodId: number;
  countryId: number;
  price: number;
  basePrice: number;
  supply: number;
  demand: number;
  stockpile: number;
  tariff: number;
  priceHistory: number[];
  topProducers: Array<{ stateId: number; output: number }>;
  topConsumers: Array<{ stateId: number; input: number }>;
  activeRoutes: TradeRouteView[];
}

export interface HistorySeriesPoint {
  year: number;
  gdp: number;
  population: number;
  sol: number;
  treasury: number;
}

export interface LedgerCountryRow {
  countryId: number;
  gdp: number;
  gdpPerCapita: number;
  population: number;
  sol: number;
  literacy: number;
  treasury: number;
  goldReserveCap?: number;
  isCommandEconomy?: boolean;
  isAutarky?: boolean;
  fxReserve?: number;
  fxWeeklyNet?: number;
  planMaterialCoverage?: number;
  debt: number;
  militaryPower: number;
  prestige: number;
  techLevel: number;
  stateCount: number;
}

export interface CountryProfileIgRow {
  igId: number;
  clout: number;
  inGovernment: boolean;
  approval: number;
}

export interface CountryProfileView {
  countryId: number;
  key?: string;
  name?: string;
  color?: string;
  treasury: number;
  goldReserveCap?: number;
  isCommandEconomy?: boolean;
  isAutarky?: boolean;
  fxReserve?: number;
  fxWeeklyNet?: number;
  planMaterialCoverage?: number;
  debt: number;
  weeklyIncome: number;
  weeklyExpense: number;
  gdp: number;
  gdpPerCapita: number;
  population: number;
  avgSol: number;
  literacy: number;
  prestige: number;
  rank: number;
  militaryPower: number;
  armyTroops: number;
  regiments: number;
  stateCount: number;
  legitimacy: number;
  laws: number[];
  techLevel: number;
  rulerName: string;
  rulerAge: number;
  rulerIdeologyId: number;
  igs: CountryProfileIgRow[];
  allies: number[];
  rivals: number[];
  atWarWith: number[];
  opinionOfPlayer: number;
}

export interface LedgerView {
  year: number;
  countries: LedgerCountryRow[];
  playerHistory: HistorySeriesPoint[];
}

export interface BuildLensDetailRow {
  stateId: number;
  eligible: boolean;
  reason: '' | 'tech' | 'coast' | 'river' | 'cap';
  curLevel: number;
  cap: number;
  queuedLevels: number;
  estProfit: number;
  roiScore: number;
  peasants: number;
  unemployed: number;
  marketAccess: number;
  infraBalance: number;
}

export interface BuildLensDetailsView {
  countryId: number;
  buildingId: number;
  constructionCost: number;
  rows: BuildLensDetailRow[];
}

export interface TradeLensOpportunityRow {
  direction: 'import' | 'export';
  fromCountryId: number;
  toCountryId: number;
  partnerId: number;
  goodId: number;
  srcPrice: number;
  dstPrice: number;
  shipCost: number;
  unitTariff: number;
  unitMargin: number;
  estVolume: number;
  estProfit: number;
  activeRouteId: number;
}

export interface TradeLensDetailsView {
  countryId: number;
  opportunities: TradeLensOpportunityRow[];
}
