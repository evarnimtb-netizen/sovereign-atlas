export interface DaughterLibertyFactors {
  baseTier: number;
  gdpRatio: number;
  distance: number;
  unrest: number;
  parentWar: number;
  relations: number;
  total: number;
  isDistant: boolean;
}

export interface DaughterRecordView {
  childId: number;
  parentId: number;
  tier: number;
  tierName: string;
  tributeRate: number;
  weeklyTribute: number;
  libertyDesire: number;
  highLibertyWeeks: number;
  formedWeek: number;
  ageWeeks: number;
  canAnnex: boolean;
  annexBlockReason: string;
  colorRgb: [number, number, number];
  name: string;
  gdp: number;
  pop: number;
  treasury: number;
  atIndependenceWar: boolean;
  libertyFactors: DaughterLibertyFactors;
  stateIds: number[];
  stateCount: number;
}

export interface DynamicDaughterMeta {
  childId: number;
  parentId: number;
  tier: number;
  active: boolean;
  colorRgb: [number, number, number];
  name: string;
}

export interface OverseasClusterSuggestion {
  hubStateId: number;
  disconnected: boolean;
  minDistanceKm: number;
  maxDistanceKm: number;
  totalPop: number;
  totalGdp: number;
  stateIds: number[];
}

export interface DaughtersView {
  countryId: number;
  nCountries: number;
  maxCountries: number;
  daughters: DaughterRecordView[];
  asSubject: DaughterRecordView | null;
  allDynamic: DynamicDaughterMeta[];
  suggestions: OverseasClusterSuggestion[];
}

export const DAUGHTER_TIER_OPTIONS: readonly {
  id: 0 | 1 | 2 | 3;
  label: string;
  tributePct: number;
  drift: string;
  summary: string;
}[] = [
  { id: 0, label: 'Charter Company', tributePct: 30, drift: '+0.25/wk', summary: '30% tribute · Shared market' },
  { id: 1, label: 'Colony', tributePct: 20, drift: '+0.18/wk', summary: '20% tribute · Shared market' },
  { id: 2, label: 'Dominion', tributePct: 10, drift: '+0.06/wk', summary: '10% tribute · Shared market' },
  { id: 3, label: 'Protectorate', tributePct: 5, drift: '+0.02/wk', summary: '5% tribute · Defensive pact' },
];
