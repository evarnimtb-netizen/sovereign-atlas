import { useSyncExternalStore, useRef } from 'react';
import { CommandOpcode, type DiplomaticKind, type SimCommand } from '../types/commands.ts';
import {
  mergeRegionPacks,
  type RegionGraphData,
  type RegionPackId,
  type RegionPackInput,
} from '../map/worldMerge.ts';
import type { EgmMeshData } from '../map/pickBuffer.ts';
import type { EuropeGraphData, EuropeLocationsData, LocationNode } from '../types/map.ts';
import type {
  BookmarkId,
  BuildLensDetailsView,
  CountryProfileView,
  DiplomacyView,
  EventData,
  GoodDetailView,
  JournalView,
  LeaderView,
  LedgerView,
  LensKind,
  MapMode,
  MarketView,
  ParadoxMapMode,
  PoliticsView,
  SimClock,
  SimSpeed,
  StateInspectorData,
  TechTreeView,
  TradeLensDetailsView,
  UiSnapshot,
  WarRoomView,
} from '../types/sim.ts';
import type { MapModeBuffers, WorkerInboundMessage, WorkerOutboundMessage } from '../types/worker.ts';
import type { AutomationView } from '../types/simV9.ts';
import type { ColonizationView } from '../types/colonization.ts';
import type { DaughtersView } from '../types/daughters.ts';
import type { CampView, GovMechanicsView, WorldNewsItem } from '../types/worldLife.ts';
import { clearDynamicDaughterFlags, registerDynamicDaughterFlag } from '../data/flags.ts';
import { clearDynamicCountryMeta, registerDynamicCountryMeta } from '../map/mapModes.ts';
import { formatAiDomainLabel, formatAiLogSummary } from '../data/aiLog.ts';
import { BUILDINGS } from '../data/buildings.ts';
import { GOOD_COUNT, GOODS } from '../data/goods.ts';
import { LAW_GROUPS_16 } from '../data/laws.ts';
import { getBookmarkCountries } from '../data/scenario1836.ts';
import {
  GameplayLoopTracker,
  type CampaignMilestoneRecord,
  type ChronicleCard,
  type MapVfxKind,
} from './gameLoopTracker.ts';
import { ATLAS_SKIN_ORDER, type AtlasSkinPreference } from '../ui/skinResolver.ts';
import {
  detectHardwareProfile,
  loadGraphicsQuality,
  saveGraphicsQuality,
  type GraphicsQuality,
  type HardwareProfile,
} from '../map/graphicsQuality.ts';
import {
  isSfxMuted,
  playBrassClick,
  playBuildComplete,
  playCoinClink,
  playCrisisAlert,
  playDiplomaticChime,
  playLawPassed,
  playMilestoneFanfare,
  playPaperRustle,
  playTechUnlocked,
  playWarHorn,
  toggleSfxMuted,
} from '../audio/sfx.ts';
import {
  ambientAudio,
  playAmbientWarHorn,
  playCampDrum,
  playNewsChime,
  playParchmentClick,
  playTelegraphTick,
  playWaxSeal,
  setAmbientAudioEnabled,
  setAmbientAudioVolume,
} from '../audio/ambientAudio.ts';

export type AtmosphereMode = 'auto' | 'day' | 'dusk' | 'night';

export type EntityRef =
  | { kind: 'pop'; professionId: number; stateId?: number | null }
  | { kind: 'ig'; igId: number }
  | { kind: 'building'; buildingId: number; stateId?: number | null }
  | { kind: 'law'; categoryId: number }
  | { kind: 'country'; countryId: number };

export function resolveAtmosphere(mode: AtmosphereMode, month: number): 'day' | 'dusk' | 'night' {
  if (mode !== 'auto') return mode;
  if (month >= 3 && month <= 8) return 'day';
  if (month >= 9 && month <= 11) return 'dusk';
  return 'night';
}

export type DrawerTab =
  | 'state'
  | 'market'
  | 'trade'
  | 'politics'
  | 'diplomacy'
  | 'tech'
  | 'colonies'
  | 'journal'
  | 'ledger'
  | 'budget'
  | 'war'
  | 'camp'
  | null;

export const FULLSCREEN_DRAWERS: ReadonlySet<DrawerTab> = new Set<DrawerTab>([
  'market',
  'trade',
  'budget',
  'politics',
  'tech',
  'colonies',
  'ledger',
]);

export function isFullScreenDrawer(tab: DrawerTab): boolean {
  return tab !== null && FULLSCREEN_DRAWERS.has(tab);
}

export interface ToastItem {
  id: number;
  text: string;
  severity: 'info' | 'warn' | 'alert';
}

export interface AiActionLogEntry {
  date: string;
  domain: string;
  summary: string;
}

export interface LocalUiPreferences {
  freePortStates: Record<number, boolean>;
  stateDecrees: Record<number, string | number>;
  consumptionTaxes: Record<number, boolean>;
  institutions: [number, number, number, number, number];
  adminScale: number;
  militaryScale: number;
  infraScale: number;
  milManpower: number;
  milQuality: number;
  milSupply: number;
  agreements: Record<string, Set<DiplomaticKind>>;
  theaterMeta: Record<
    number,
    { generalId: number | null; targetStateId: number | null; supplyPriority: number; posture: 0 | 1 | 2 }
  >;
}

export interface GameStoreState {
  ready: boolean;
  loadingStatus: string;
  error: string | null;

  inLobby: boolean;
  /** True once the player clicks Play (or Pick on 3D Globe), gating heavy WebGL2 map loading. */
  mapLoadRequested: boolean;
  /** True once GlobeController finishes initializing terrain packs, meshes, and shaders. */
  mapReady: boolean;
  hardwareProfile: HardwareProfile;
  bookmark: BookmarkId;
  sfxMuted: boolean;
  autoPauseOnEvents: boolean;
  /** Minister Delegation bitmask: bits 0-6 domains, bit 8 noAutoDebt, bit 9 noAutoWar. */
  aiAutoMask: number;
  skinOverride: AtlasSkinPreference;
  atmosphereMode: AtmosphereMode;
  graphicsQuality: GraphicsQuality;

  clock: SimClock;
  snapshot: UiSnapshot | null;
  playerCountryId: number;

  mapMode: MapMode;
  globeMode: ParadoxMapMode;
  mapBuffers: MapModeBuffers | null;
  railEdges: Float32Array | null;
  activeDrawer: DrawerTab;
  activeAlertPopover: string | null;
  outlinerOpen: boolean;
  hasInspectedPop: boolean;
  aiActionLog: AiActionLogEntry[];

  activeLens: LensKind;
  lensBuildingId: number;
  lensGoodId: number;
  lensScores: Float32Array | null;
  lensEligible: Uint8Array | null;
  lensMin: number;
  lensMax: number;
  buildLensDetails: BuildLensDetailsView | null;
  tradeLensDetails: TradeLensDetailsView | null;

  selectedStateId: number | null;
  hoveredStateId: number | null;
  hoveredStateName: string | null;
  selectedLocation: LocationNode | null;
  hoveredLocation: LocationNode | null;

  stateInspector: StateInspectorData | null;
  inspectedCountryProfile: CountryProfileView | null;
  marketView: MarketView | null;
  politicsView: PoliticsView | null;
  cabinet: LeaderView[];
  leaderPool: LeaderView[];
  warRoomView: WarRoomView | null;

  techTreeView: TechTreeView | null;
  journalView: JournalView | null;
  diplomacyView: DiplomacyView | null;
  diplomacyTargetId: number;
  goodDetailView: GoodDetailView | null;
  activeGoodModalId: number | null;
  entityRefStack: EntityRef[];
  ledgerView: LedgerView | null;
  automationView: AutomationView | null;
  colonizationView: ColonizationView | null;
  daughtersView: DaughtersView | null;
  govMechanics: GovMechanicsView | null;
  camps: CampView[];
  worldNews: WorldNewsItem[];
  worldNewsUnread: number;
  worldNewsOpen: boolean;
  lastSeenNewsId: number;
  audioEnabled: boolean;
  audioVolume: number;

  priceHistory: number[][];
  activeEvent: EventData | null;
  dismissedEventIds: Set<number>;

  simMsPerWeek: number;
  globeFps: number;
  globeZoomRatio: number;
  globeZoomStage: 1 | 2 | 3;
  debugOpen: boolean;

  toasts: ToastItem[];
  chronicleCards: ChronicleCard[];
  campaignMilestones: CampaignMilestoneRecord[];
  prefs: LocalUiPreferences;
  graph: EuropeGraphData | null;
}

const SAVE_STORAGE_KEY = 'sovereign_atlas_save_v1';
const AI_AUTO_STORAGE_KEY = 'sa_ai_auto_mask_v1';
const ATMOSPHERE_STORAGE_KEY = 'sa_atmosphere_mode_v1';
const AUTO_PAUSE_STORAGE_KEY = 'sovereign_atlas_autopause_events_v1';
const INSPECTED_POP_STORAGE_KEY = 'sa_has_inspected_pop_v1';
const MAX_SPARKLINE_PTS = 28;

function loadHasInspectedPop(): boolean {
  try {
    return localStorage.getItem(INSPECTED_POP_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function loadAtmosphereMode(): AtmosphereMode {
  try {
    const raw = localStorage.getItem(ATMOSPHERE_STORAGE_KEY);
    if (raw === 'auto' || raw === 'day' || raw === 'dusk' || raw === 'night') return raw;
    return 'auto';
  } catch {
    return 'day';
  }
}

function loadAutoPausePref(): boolean {
  try {
    const raw = localStorage.getItem(AUTO_PAUSE_STORAGE_KEY);
    if (raw === '0' || raw === 'false') return false;
    return true;
  } catch {
    return true;
  }
}

const DEFAULT_CLOCK: SimClock = {
  totalWeeks: 0,
  year: 1667,
  month: 1,
  day: 1,
  paused: true,
  speed: 1,
};

function freshPrefs(): LocalUiPreferences {
  return {
    freePortStates: {},
    stateDecrees: {},
    consumptionTaxes: {},
    institutions: [1, 1, 1, 0, 1],
    adminScale: 1.0,
    militaryScale: 1.0,
    infraScale: 1.0,
    milManpower: 1.0,
    milQuality: 1.0,
    milSupply: 1.0,
    agreements: {},
    theaterMeta: {},
  };
}

const DECREE_ID_TO_KEY: readonly string[] = [
  'none',
  'road_maintenance',
  'encourage_industry',
  'martial_law',
  'promote_literacy',
  'tax_relief',
];

const DECREE_LABELS: readonly string[] = [
  'No Decree',
  'Road Maintenance',
  'Encourage Industry',
  'Martial Law',
  'Promote Literacy',
  'Tax Relief',
];

function decreeKeyToId(decree: string | number): number {
  if (typeof decree === 'number') return Math.max(0, Math.min(5, Math.round(decree)));
  const norm = decree.trim().toLowerCase();
  const idx = DECREE_ID_TO_KEY.indexOf(norm);
  if (idx >= 0) return idx;
  if (norm.includes('road')) return 1;
  if (norm.includes('industr') || norm.includes('mfg') || norm.includes('manufact')) return 2;
  if (norm.includes('martial') || norm.includes('order') || norm.includes('garrison')) return 3;
  if (norm.includes('lit') || norm.includes('school') || norm.includes('educ')) return 4;
  if (norm.includes('tax') || norm.includes('relief')) return 5;
  return 0;
}

const LOG_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function formatClockDate(c: SimClock): string {
  return `${String(c.day).padStart(2, '0')} ${LOG_MONTHS[(c.month - 1) % 12] ?? 'Jan'} ${c.year}`;
}

const AI_DOMAIN_NAMES = [
  'Economy & Construction',
  'Trade & Tariffs',
  'Taxes & Budget',
  'Military',
  'Diplomacy',
  'Research',
  'Politics & Laws',
] as const;

const initialPrefs: LocalUiPreferences = freshPrefs();

let state: GameStoreState = {
  ready: false,
  loadingStatus: 'Loading European cartography…',
  error: null,

  inLobby: true,
  mapLoadRequested: false,
  mapReady: false,
  hardwareProfile: detectHardwareProfile(),
  bookmark: '1667',
  sfxMuted: isSfxMuted(),
  autoPauseOnEvents: loadAutoPausePref(),
  aiAutoMask: loadAiAutoMask(),
  skinOverride: 'auto',
  atmosphereMode: loadAtmosphereMode(),
  graphicsQuality: loadGraphicsQuality(),

  clock: DEFAULT_CLOCK,
  snapshot: null,
  playerCountryId: 0, // Venice default

  mapMode: 'political',
  globeMode: 'political',
  mapBuffers: null,
  railEdges: null,
  activeDrawer: 'state',
  activeAlertPopover: null,
  outlinerOpen: false,
  hasInspectedPop: loadHasInspectedPop(),
  aiActionLog: [],

  activeLens: 'none',
  lensBuildingId: 0,
  lensGoodId: -1,
  lensScores: null,
  lensEligible: null,
  lensMin: 0,
  lensMax: 1,
  buildLensDetails: null,
  tradeLensDetails: null,

  selectedStateId: null,
  hoveredStateId: null,
  hoveredStateName: null,
  selectedLocation: null,
  hoveredLocation: null,

  stateInspector: null,
  inspectedCountryProfile: null,
  marketView: null,
  politicsView: null,
  cabinet: [],
  leaderPool: [],
  warRoomView: null,

  techTreeView: null,
  journalView: null,
  diplomacyView: null,
  diplomacyTargetId: 3, // France default target
  goodDetailView: null,
  activeGoodModalId: null,
  entityRefStack: [],
  ledgerView: null,
  automationView: null,
  colonizationView: null,
  daughtersView: null,
  govMechanics: null,
  camps: [],
  worldNews: [],
  worldNewsUnread: 0,
  worldNewsOpen: false,
  lastSeenNewsId: 0,
  audioEnabled: ambientAudio.getEnabled(),
  audioVolume: ambientAudio.getVolume(),

  priceHistory: Array.from({ length: GOOD_COUNT }, () => []),
  activeEvent: null,
  dismissedEventIds: new Set<number>(),

  simMsPerWeek: 0.3,
  globeFps: 60,
  globeZoomRatio: 1.0,
  globeZoomStage: 1,
  debugOpen: false,

  toasts: [],
  chronicleCards: [],
  campaignMilestones: [],
  prefs: initialPrefs,
  graph: null,
};

const listeners = new Set<() => void>();
let worker: Worker | null = null;
let lastTickWallMs = 0;
let lastTickWeeks = 0;
let lastPanelRefreshMs = 0;
let lastRecordedPriceWeek = -1;
let lastRecordedPriceCountry = -1;
let toastSeq = 1;
let lastEventPollWeek = -1;
let mapBufferCallback: ((buffers: MapModeBuffers) => void) | null = null;
let activeMapModeCallback: ((mode: ParadoxMapMode) => void) | null = null;
let lensOverlayCallback:
  | ((scores: Float32Array | null, eligible: Uint8Array | null, active: boolean, label?: string) => void)
  | null = null;
let flyToStateCallback: ((stateId: number, zoomScale?: number) => void) | null = null;
let vfxCallback: ((stateId: number, kind: MapVfxKind, label: string) => void) | null = null;
let railEdgesCallback: ((edges: Float32Array | null) => void) | null = null;
const loopTracker = new GameplayLoopTracker();
const chronicleTimers = new Map<number, number>();

function railEdgesEqual(a: Float32Array | null, b: Float32Array | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}
let bookmarkCallback: ((bookmark: BookmarkId) => void) | null = null;

function emit() {
  for (const listener of listeners) {
    listener();
  }
}

function setState(patch: Partial<GameStoreState>) {
  state = { ...state, ...patch };
  emit();
}

export function registerGlobeBufferListener(cb: ((buffers: MapModeBuffers) => void) | null) {
  mapBufferCallback = cb;
  if (cb && state.mapBuffers) {
    cb(state.mapBuffers);
  }
}

export function registerGlobeModeListener(cb: ((mode: ParadoxMapMode) => void) | null) {
  activeMapModeCallback = cb;
}

export function registerGlobeLensListener(
  cb: ((scores: Float32Array | null, eligible: Uint8Array | null, active: boolean, label?: string) => void) | null,
) {
  lensOverlayCallback = cb;
  if (cb && state.activeLens !== 'none') {
    cb(state.lensScores, state.lensEligible, true, state.activeLens);
  }
}

export function registerGlobeFlyListener(cb: ((stateId: number, zoomScale?: number) => void) | null) {
  flyToStateCallback = cb;
}

export function registerGlobeVfxListener(
  cb: ((stateId: number, kind: MapVfxKind, label: string) => void) | null,
) {
  vfxCallback = cb;
}

export function emitMapVfx(stateId: number, kind: MapVfxKind, label: string) {
  vfxCallback?.(stateId, kind, label);
}

export function dismissChronicleCard(cardId: number) {
  const timer = chronicleTimers.get(cardId);
  if (timer !== undefined) {
    window.clearTimeout(timer);
    chronicleTimers.delete(cardId);
  }
  setState({ chronicleCards: state.chronicleCards.filter((c) => c.id !== cardId) });
}

export function pauseChronicleCardTimer(cardId: number, paused: boolean) {
  const existing = chronicleTimers.get(cardId);
  if (paused) {
    if (existing !== undefined) {
      window.clearTimeout(existing);
      chronicleTimers.delete(cardId);
    }
    return;
  }
  if (!state.chronicleCards.some((c) => c.id === cardId)) return;
  if (existing !== undefined) window.clearTimeout(existing);
  const handle = window.setTimeout(() => dismissChronicleCard(cardId), 3200);
  chronicleTimers.set(cardId, handle);
}

function scheduleChronicleCard(card: ChronicleCard) {
  const existing = chronicleTimers.get(card.id);
  if (existing !== undefined) window.clearTimeout(existing);
  const duration = card.kind === 'year' ? 6800 : 5600;
  const handle = window.setTimeout(() => dismissChronicleCard(card.id), duration);
  chronicleTimers.set(card.id, handle);
}

function resetLoopTracking() {
  loopTracker.reset();
  for (const t of chronicleTimers.values()) {
    window.clearTimeout(t);
  }
  chronicleTimers.clear();
}

function findPlayerCapitalStateId(playerId: number): number {
  const g = state.graph;
  if (!g) return 0;
  const countries = getBookmarkCountries(state.bookmark);
  const c = countries[playerId];
  if (c?.capitalHubName) {
    const cap = g.states.find((s) => s.name === c.capitalHubName);
    if (cap) return cap.id;
  }
  const owners = state.mapBuffers?.stateOwners;
  if (owners) {
    for (let i = 0; i < owners.length; i++) {
      if (owners[i] === playerId) return i;
    }
  }
  return 0;
}

export function registerGlobeRailListener(cb: ((edges: Float32Array | null) => void) | null) {
  railEdgesCallback = cb;
  if (cb && state.railEdges) {
    cb(state.railEdges);
  }
}

export function registerGlobeBookmarkListener(cb: ((bookmark: BookmarkId) => void) | null) {
  bookmarkCallback = cb;
  if (cb) {
    cb(state.bookmark);
  }
}

export function flyToState(stateId: number, zoomScale?: number) {
  flyToStateCallback?.(stateId, zoomScale);
}

export function locateStateOnGlobe(stateId: number, zoomScale?: number) {
  if (isFullScreenDrawer(state.activeDrawer)) {
    setState({ activeDrawer: null });
  }
  flyToState(stateId, zoomScale);
}

export function pushToast(text: string, severity: 'info' | 'warn' | 'alert' = 'info') {
  const id = toastSeq++;
  const next = [...state.toasts.slice(-3), { id, text, severity }];
  setState({ toasts: next });
  window.setTimeout(() => {
    setState({ toasts: state.toasts.filter((t) => t.id !== id) });
  }, 3600);
}

function post(msg: WorkerInboundMessage) {
  worker?.postMessage(msg);
}

function recordPriceHistory(market: MarketView) {
  if (market.countryId !== state.playerCountryId) return;
  if (
    state.clock.totalWeeks === lastRecordedPriceWeek &&
    market.countryId === lastRecordedPriceCountry &&
    state.priceHistory[0]?.length > 0
  ) {
    return;
  }
  lastRecordedPriceWeek = state.clock.totalWeeks;
  lastRecordedPriceCountry = market.countryId;
  const nextHist = state.priceHistory.map((arr) => arr.slice());
  for (const row of market.goods) {
    if (row.goodId >= 0 && row.goodId < GOOD_COUNT) {
      const series = nextHist[row.goodId];
      const val = Number.isFinite(row.price) ? row.price : row.basePrice;
      series.push(val);
      if (series.length > MAX_SPARKLINE_PTS) {
        series.shift();
      }
    }
  }
  state = { ...state, priceHistory: nextHist };
}

function refreshActivePanelViews(force = false) {
  const now = performance.now();
  if (!force && !state.clock.paused) {
    const minInterval = state.clock.speed >= 5 ? 350 : state.clock.speed >= 3 ? 200 : 0;
    if (minInterval > 0 && now - lastPanelRefreshMs < minInterval) {
      return;
    }
  }
  lastPanelRefreshMs = now;
  const cid = state.playerCountryId;
  if (state.selectedStateId !== null && state.activeDrawer === 'state') {
    post({ type: 'inspect_state', stateId: state.selectedStateId });
    if (state.inspectedCountryProfile !== null) {
      post({ type: 'request_country_profile', countryId: state.inspectedCountryProfile.countryId });
    }
  }
  if (state.activeDrawer === 'market' || state.activeDrawer === 'trade') {
    post({ type: 'request_market', countryId: cid });
  } else if (state.activeDrawer === 'politics') {
    post({ type: 'request_politics', countryId: cid });
    post({ type: 'request_leaders', countryId: cid });
  } else if (state.activeDrawer === 'diplomacy') {
    post({
      type: 'requestDiplomacy',
      actorCountryId: cid,
      targetCountryId: state.diplomacyTargetId,
    });
  } else if (state.activeDrawer === 'tech') {
    post({ type: 'requestTechTree', countryId: cid });
  } else if (state.activeDrawer === 'journal') {
    post({ type: 'requestJournal', countryId: cid });
  } else if (state.activeDrawer === 'ledger') {
    post({ type: 'requestLedger' });
  } else if (state.activeDrawer === 'war') {
    post({ type: 'request_war_room' });
    post({ type: 'request_leaders', countryId: cid });
  }
  if (state.activeGoodModalId !== null) {
    post({ type: 'requestGoodDetail', countryId: cid, goodId: state.activeGoodModalId });
  }
  if (state.clock.totalWeeks !== lastEventPollWeek && state.clock.totalWeeks % 4 === 0) {
    lastEventPollWeek = state.clock.totalWeeks;
    post({ type: 'request_politics', countryId: cid });
    post({ type: 'requestJournal', countryId: cid });
    post({
      type: 'requestDiplomacy',
      actorCountryId: cid,
      targetCountryId: state.diplomacyTargetId,
    });
  }
}

function handleWorkerMessage(evt: MessageEvent<WorkerOutboundMessage>) {
  const msg = evt.data;
  switch (msg.type) {
    case 'ready': {
      lastTickWallMs = performance.now();
      lastTickWeeks = msg.clock.totalWeeks;
      const rails = msg.railEdges ?? msg.mapBuffers.railEdges ?? null;
      setState({
        ready: true,
        error: null,
        loadingStatus: 'Ready',
        clock: msg.clock,
        snapshot: msg.snapshot,
        playerCountryId: msg.snapshot.playerCountryId,
        mapBuffers: msg.mapBuffers,
        railEdges: rails,
      });
      mapBufferCallback?.(msg.mapBuffers);
      railEdgesCallback?.(rails);
      const cid = msg.snapshot.playerCountryId;
      post({ type: 'request_market', countryId: cid });
      post({ type: 'request_politics', countryId: cid });
      post({ type: 'request_leaders', countryId: cid });
      post({ type: 'request_war_room' });
      post({ type: 'requestTechTree', countryId: cid });
      post({ type: 'requestJournal', countryId: cid });
      post({ type: 'requestDiplomacy', actorCountryId: cid, targetCountryId: state.diplomacyTargetId });
      post({ type: 'requestLedger' });
      post({ type: 'requestGovMechanics', countryId: cid });
      post({ type: 'requestCamps' });
      post({ type: 'requestWorldNews', sinceId: 0 });
      const capId = findPlayerCapitalStateId(cid);
      const staleSelected =
        state.selectedStateId === null || !state.graph?.states[state.selectedStateId];
      const nextSelected = staleSelected ? capId : state.selectedStateId;
      if (staleSelected) {
        setState({ selectedStateId: capId });
      }
      if (nextSelected !== null) {
        post({ type: 'inspect_state', stateId: nextSelected });
      }
      break;
    }
    case 'tick': {
      const now = performance.now();
      const dt = now - lastTickWallMs;
      const dw = Math.max(0, msg.clock.totalWeeks - lastTickWeeks);
      const workerMs = (msg as { msPerWeek?: number }).msPerWeek;
      let nextMs = state.simMsPerWeek;
      if (typeof workerMs === 'number' && Number.isFinite(workerMs) && workerMs >= 0) {
        nextMs = workerMs;
      } else if (dw > 0 && dt > 0 && dt < 2000) {
        const inst = dt / dw;
        nextMs = nextMs * 0.78 + Math.min(inst, 40) * 0.22;
      }
      lastTickWallMs = now;
      lastTickWeeks = msg.clock.totalWeeks;

      const rawBufs = msg.mapBuffers as MapModeBuffers & {
        ownersUnchanged?: boolean;
        arcsUnchanged?: boolean;
        railsUnchanged?: boolean;
      };
      const prevBufs = state.mapBuffers;
      const ownersChanged = !rawBufs.ownersUnchanged && rawBufs.stateOwners.length > 0;
      const arcsChanged = !rawBufs.arcsUnchanged;
      const devChanged = rawBufs.stateDevelopment !== undefined;
      const incomingRails = msg.railEdges ?? rawBufs.railEdges;
      const railsChanged =
        !rawBufs.railsUnchanged && incomingRails !== undefined && !railEdgesEqual(incomingRails, state.railEdges);
      const rails = railsChanged ? incomingRails! : state.railEdges;
      const mergedMapBuffers: MapModeBuffers = prevBufs
        ? {
            mode: rawBufs.mode,
            stateOwners: ownersChanged ? rawBufs.stateOwners : prevBufs.stateOwners,
            stateMetric: rawBufs.stateMetric,
            stateMetricMin: rawBufs.stateMetricMin,
            stateMetricMax: rawBufs.stateMetricMax,
            activeArcs: arcsChanged ? rawBufs.activeArcs : prevBufs.activeArcs,
            railEdges: rails ?? undefined,
            stateDevelopment: devChanged ? rawBufs.stateDevelopment : prevBufs.stateDevelopment,
            version: rawBufs.version,
          }
        : rawBufs;
      const modeChanged = prevBufs === null || prevBufs.mode !== mergedMapBuffers.mode;
      const needGlobeSync =
        modeChanged ||
        mergedMapBuffers.mode !== 'political' ||
        ownersChanged ||
        arcsChanged ||
        devChanged ||
        railsChanged;
      const extMsg = msg as unknown as {
        stateInspector?: StateInspectorData;
        marketView?: MarketView;
        politicsView?: PoliticsView;
        diplomacyView?: DiplomacyView;
        warRoomView?: WarRoomView;
        techTreeView?: TechTreeView;
        journalView?: JournalView;
        ledgerView?: LedgerView;
        aiActionLog?: AiActionLogEntry[];
      };
      const prevQueueLen = state.snapshot?.country.constructionQueue?.length ?? 0;
      const nextQueue = msg.snapshot.country.constructionQueue ?? [];
      let nextAiLog = state.aiActionLog;
      if (Array.isArray(extMsg.aiActionLog) && extMsg.aiActionLog.length > 0) {
        nextAiLog = extMsg.aiActionLog.slice(-60);
      } else if ((state.aiAutoMask & 0x01) !== 0 && nextQueue.length > prevQueueLen) {
        const newest = nextQueue[nextQueue.length - 1];
        if (newest) {
          nextAiLog = [
            ...nextAiLog.slice(-59),
            {
              date: formatClockDate(msg.clock),
              domain: 'Economy & Construction',
              summary: `Queued construction in ${newest.stateName ?? `Province #${newest.stateId}`}`,
            },
          ];
        }
      }
      if (extMsg.marketView) {
        recordPriceHistory(extMsg.marketView);
      }
      if ((state.aiAutoMask & 0x7f) !== 0 && msg.clock.totalWeeks % 4 === 0) {
        post({ type: 'requestAutomation' });
      }
      if (state.activeDrawer === 'colonies' && msg.clock.totalWeeks % 2 === 0) {
        post({ type: 'requestColonization' });
      }
      // Request ledger periodically so rival overtake milestones work passively (lightweight!)
      if (!state.inLobby && msg.clock.totalWeeks > 0 && msg.clock.totalWeeks % 8 === 0) {
        post({ type: 'requestLedger' });
      }
      if (!state.inLobby && msg.clock.totalWeeks > 0 && msg.clock.totalWeeks % 2 === 0) {
        post({ type: 'requestWorldNews', sinceId: state.lastSeenNewsId });
      }
      if (!state.inLobby && msg.clock.totalWeeks > 0 && (msg.clock.totalWeeks % 4 === 0 || state.activeDrawer === 'camp')) {
        post({ type: 'requestCamps' });
      }
      if (!state.inLobby && state.activeDrawer === 'politics' && msg.clock.totalWeeks % 4 === 0) {
        post({ type: 'requestGovMechanics', countryId: state.playerCountryId });
      }

      const nextMarket = extMsg.marketView ?? state.marketView;
      const nextPolitics = extMsg.politicsView ?? state.politicsView;
      const nextJournal = extMsg.journalView ?? state.journalView;
      const nextLedger = extMsg.ledgerView ?? state.ledgerView;

      let nextCards = state.chronicleCards;
      let nextMilestones = state.campaignMilestones;
      let pendingNewCards: ChronicleCard[] = [];
      let shouldPlayBuildSfx = false;
      let shouldPlayCrisisSfx = false;
      if (!state.inLobby) {
        const countries = getBookmarkCountries(state.bookmark);
        const capId = findPlayerCapitalStateId(state.playerCountryId);
        const activeEnact = nextPolitics?.activeEnactment
          ? {
              categoryId: nextPolitics.activeEnactment.category,
              optionId: nextPolitics.activeEnactment.targetLaw,
            }
          : null;
        const loopOut = loopTracker.update({
          nowMs: performance.now(),
          playerCountryId: state.playerCountryId,
          year: msg.clock.year,
          totalWeeks: msg.clock.totalWeeks,
          gdp: msg.snapshot.country.gdp,
          prestige: msg.snapshot.country.prestige,
          legitimacy: msg.snapshot.country.legitimacy,
          techLevel: msg.snapshot.country.techLevel,
          laws: msg.snapshot.country.laws,
          capitalStateId: capId,
          constructionQueue: nextQueue,
          activeLawEnactment: activeEnact,
          marketView: nextMarket,
          brewingCrises: nextJournal?.brewingCrises ?? [],
          ledgerView: nextLedger,
          getBuildingName: (id) => BUILDINGS[id]?.name ?? `Building #${id}`,
          getStateName: (id) => state.graph?.states[id]?.name ?? `Province #${id}`,
          getGoodName: (id) => GOODS[id]?.name ?? `Good #${id}`,
          getCountryName: (id) => countries[id]?.shortName ?? countries[id]?.name ?? `Nation #${id}`,
          getLawLabel: (cat, opt) =>
            LAW_GROUPS_16[cat]?.options[opt]?.name ?? `Law ${cat}:${opt}`,
        });
        for (const v of loopOut.vfx) {
          vfxCallback?.(v.stateId, v.kind, v.label);
        }
        if (loopOut.cards.length > 0) {
          pendingNewCards = loopOut.cards;
          nextCards = [...state.chronicleCards, ...loopOut.cards].slice(-2);
        }
        if (loopOut.milestones.length > 0) {
          nextMilestones = [...state.campaignMilestones, ...loopOut.milestones].slice(-40);
        }
        shouldPlayBuildSfx = loopOut.playBuildSfx;
        shouldPlayCrisisSfx = loopOut.playCrisisSfx;
      }

      state = {
        ...state,
        clock: msg.clock,
        snapshot: msg.snapshot,
        mapBuffers: mergedMapBuffers,
        railEdges: railsChanged ? rails : state.railEdges,
        simMsPerWeek: nextMs,
        aiActionLog: nextAiLog,
        chronicleCards: nextCards,
        campaignMilestones: nextMilestones,
        ...(extMsg.stateInspector ? { stateInspector: extMsg.stateInspector } : {}),
        ...(extMsg.marketView ? { marketView: extMsg.marketView } : {}),
        ...(extMsg.politicsView ? { politicsView: extMsg.politicsView } : {}),
        ...(extMsg.diplomacyView ? { diplomacyView: extMsg.diplomacyView } : {}),
        ...(extMsg.warRoomView ? { warRoomView: extMsg.warRoomView } : {}),
        ...(extMsg.techTreeView ? { techTreeView: extMsg.techTreeView } : {}),
        ...(extMsg.journalView ? { journalView: extMsg.journalView } : {}),
        ...(extMsg.ledgerView ? { ledgerView: extMsg.ledgerView } : {}),
      };
      if (needGlobeSync) {
        mapBufferCallback?.(mergedMapBuffers);
      }
      if (railsChanged) {
        railEdgesCallback?.(rails);
      }
      if (shouldPlayBuildSfx) playBuildComplete();
      if (shouldPlayCrisisSfx) playCrisisAlert();
      for (const card of pendingNewCards) {
        scheduleChronicleCard(card);
        if (card.sfx === 'law') playLawPassed();
        else if (card.sfx === 'tech') playTechUnlocked();
        else if (card.sfx === 'milestone') playMilestoneFanfare();
      }
      emit();
      const hasBundledActiveView =
        (state.activeDrawer === 'state' && Boolean(extMsg.stateInspector)) ||
        ((state.activeDrawer === 'market' || state.activeDrawer === 'trade') && Boolean(extMsg.marketView)) ||
        (state.activeDrawer === 'politics' && Boolean(extMsg.politicsView)) ||
        (state.activeDrawer === 'diplomacy' && Boolean(extMsg.diplomacyView)) ||
        (state.activeDrawer === 'tech' && Boolean(extMsg.techTreeView)) ||
        (state.activeDrawer === 'journal' && Boolean(extMsg.journalView)) ||
        (state.activeDrawer === 'ledger' && Boolean(extMsg.ledgerView)) ||
        (state.activeDrawer === 'war' && Boolean(extMsg.warRoomView));
      if (!hasBundledActiveView) {
        refreshActivePanelViews();
      }
      break;
    }
    case 'state_inspector': {
      const ext = msg.data as StateInspectorData & { decreeId?: number; freePort?: boolean };
      let nextPrefs = state.prefs;
      if (ext.decreeId !== undefined || ext.freePort !== undefined) {
        nextPrefs = {
          ...state.prefs,
          ...(ext.decreeId !== undefined
            ? {
                stateDecrees: {
                  ...state.prefs.stateDecrees,
                  [msg.data.stateId]: ext.decreeId,
                },
              }
            : {}),
          ...(ext.freePort !== undefined
            ? {
                freePortStates: {
                  ...state.prefs.freePortStates,
                  [msg.data.stateId]: ext.freePort,
                },
              }
            : {}),
        };
      }
      const prevOwner = state.inspectedCountryProfile?.countryId;
      setState({ stateInspector: msg.data, prefs: nextPrefs });
      if (
        msg.data.ownerId >= 0 &&
        (state.clock.paused || state.clock.speed < 3 || prevOwner !== msg.data.ownerId)
      ) {
        post({ type: 'request_country_profile', countryId: msg.data.ownerId });
      }
      break;
    }
    case 'country_profile': {
      setState({ inspectedCountryProfile: msg.data });
      break;
    }
    case 'market_view': {
      recordPriceHistory(msg.data);
      setState({ marketView: msg.data });
      break;
    }
    case 'politics_view': {
      const prevActive = state.activeEvent;
      let nextActive = prevActive;
      if (!state.inLobby && !nextActive && msg.data.pendingEvents.length > 0) {
        const candidate = msg.data.pendingEvents.find((ev) => !state.dismissedEventIds.has(ev.eventId));
        if (candidate) nextActive = candidate;
      } else if (nextActive && !msg.data.pendingEvents.some((ev) => ev.eventId === nextActive!.eventId)) {
        nextActive = null;
      }
      const openedNewEvent =
        nextActive !== null && (prevActive === null || prevActive.eventId !== nextActive.eventId);
      const extPol = msg.data as PoliticsView & { institutions?: number[] };
      let nextPrefs = state.prefs;
      if (Array.isArray(extPol.institutions) && extPol.institutions.length >= 4) {
        const inst: [number, number, number, number, number] = [
          extPol.institutions[0] ?? state.prefs.institutions[0],
          extPol.institutions[1] ?? state.prefs.institutions[1],
          extPol.institutions[2] ?? state.prefs.institutions[2],
          extPol.institutions[3] ?? state.prefs.institutions[3],
          extPol.institutions[4] ?? state.prefs.institutions[4],
        ];
        nextPrefs = { ...state.prefs, institutions: inst };
      }
      setState({ politicsView: msg.data, activeEvent: nextActive, prefs: nextPrefs });
      if (openedNewEvent) {
        playPaperRustle();
        if (state.autoPauseOnEvents && !state.clock.paused) {
          setSpeed(state.clock.speed || 1, true);
        }
      }
      break;
    }
    case 'leaders_view': {
      if (msg.countryId === state.playerCountryId) {
        setState({ cabinet: msg.cabinet, leaderPool: msg.pool });
      }
      break;
    }
    case 'war_room_view': {
      const extWar = msg.data as WarRoomView & {
        theaterMeta?: Array<{ theaterId: number; priority: number; generalIdx: number }>;
      };
      let nextPrefs = state.prefs;
      if (Array.isArray(extWar.theaterMeta) && extWar.theaterMeta.length > 0) {
        const tm = { ...state.prefs.theaterMeta };
        for (const row of extWar.theaterMeta) {
          const prev = tm[row.theaterId] ?? {
            generalId: null,
            targetStateId: null,
            supplyPriority: 1.0,
            posture: 1 as const,
          };
          tm[row.theaterId] = {
            ...prev,
            supplyPriority: row.priority,
            generalId: row.generalIdx >= 0 ? row.generalIdx : null,
          };
        }
        nextPrefs = { ...state.prefs, theaterMeta: tm };
      }
      setState({ warRoomView: msg.data, prefs: nextPrefs });
      break;
    }
    case 'techTreeView': {
      setState({ techTreeView: msg.data });
      break;
    }
    case 'journalView': {
      setState({ journalView: msg.data });
      break;
    }
    case 'diplomacyView': {
      setState({ diplomacyView: msg.data });
      break;
    }
    case 'goodDetailView': {
      setState({ goodDetailView: msg.data });
      break;
    }
    case 'buildLensDetailsView': {
      setState({ buildLensDetails: msg.data });
      break;
    }
    case 'tradeLensDetailsView': {
      setState({ tradeLensDetails: msg.data });
      break;
    }
    case 'ledgerView': {
      setState({ ledgerView: msg.data });
      break;
    }
    case 'colonizationView': {
      setState({ colonizationView: msg.data });
      break;
    }
    case 'daughtersView': {
      const dv = msg.data;
      clearDynamicDaughterFlags();
      clearDynamicCountryMeta();
      const childCounters = new Map<number, number>();
      for (const d of dv.allDynamic) {
        const idx = childCounters.get(d.parentId) ?? 0;
        childCounters.set(d.parentId, idx + 1);
        registerDynamicDaughterFlag(d.childId, d.parentId, idx, d.tier);
        registerDynamicCountryMeta(d.childId, d.parentId, d.name, d.colorRgb);
      }
      setState({ daughtersView: dv });
      break;
    }
    case 'govMechanicsView': {
      setState({ govMechanics: msg.data });
      break;
    }
    case 'campsView': {
      const nextCamps = msg.data ?? [];
      setState({ camps: nextCamps });
      if (pendingSwitchToNewCamp) {
        const created =
          nextCamps.find((c) => !prevCampIdsBeforeFound.has(c.countryId)) ??
          (nextCamps.length > 0 ? nextCamps[nextCamps.length - 1] : null);
        if (created) {
          const desiredName = pendingNewCampName;
          pendingSwitchToNewCamp = false;
          pendingNewCampName = null;
          prevCampIdsBeforeFound.clear();
          if (desiredName) {
            post({ type: 'setCampName', countryId: created.countryId, name: desiredName });
          }
          switchPlayerCountry(created.countryId);
          setState({ activeDrawer: 'camp' });
          post({ type: 'requestGovMechanics', countryId: created.countryId });
        }
      }
      break;
    }
    case 'worldNewsView': {
      const incoming = msg.data;
      if (!incoming || incoming.length === 0) {
        if (!msg.append) setState({ worldNews: [] });
        break;
      }
      const existingById = new Map<number, WorldNewsItem>();
      if (msg.append) {
        for (const item of state.worldNews) existingById.set(item.id, item);
      }
      let newCount = 0;
      let maxId = state.lastSeenNewsId;
      for (const item of incoming) {
        if (!existingById.has(item.id)) {
          existingById.set(item.id, item);
          if (item.id > state.lastSeenNewsId) newCount++;
        }
        if (item.id > maxId) maxId = item.id;
      }
      const merged = Array.from(existingById.values())
        .sort((a, b) => b.id - a.id)
        .slice(0, 120);
      const unread = state.worldNewsOpen
        ? 0
        : Math.min(99, state.worldNewsUnread + (msg.append ? newCount : 0));
      setState({
        worldNews: merged,
        lastSeenNewsId: maxId,
        worldNewsUnread: unread,
      });
      if (msg.append && newCount > 0 && !state.inLobby) {
        const top = merged[0];
        if (top && (top.kind === 'war_declared' || top.kind === 'crisis_event')) {
          playAmbientWarHorn();
        } else {
          playNewsChime();
        }
      }
      break;
    }
    case 'automationView': {
      const av = msg.data;
      const g = state.graph;
      const formatted = av.recentLog
        .slice()
        .reverse()
        .map((e) => ({
          date: `Wk ${e.week}`,
          domain: formatAiDomainLabel(e.domain),
          summary: formatAiLogSummary(e, {
            stateName: (id) => g?.states[id]?.name ?? `Province #${id}`,
            countryName: (id) => getBookmarkCountries(state.bookmark)[id]?.name ?? `Nation #${id}`,
          }),
        }));
      setState({
        automationView: av,
        ...(formatted.length > 0 ? { aiActionLog: formatted.slice(-60) } : {}),
      });
      break;
    }
    case 'lensData': {
      setState({
        activeLens: msg.lensKind,
        lensScores: msg.scores,
        lensEligible: msg.eligible,
        lensMin: msg.min,
        lensMax: msg.max,
      });
      lensOverlayCallback?.(msg.scores, msg.eligible, msg.lensKind !== 'none', msg.lensKind);
      break;
    }
    case 'saved': {
      void (async () => {
        const rawBytes = msg.data;
        const payload = await compressSaveBytes(rawBytes);
        const compressed = isSaz1Bytes(payload);
        const rawKb = Math.round(rawBytes.byteLength / 1024);
        const savedKb = Math.round(payload.byteLength / 1024);
        try {
          const b64 = uint8ToBase64(payload);
          localStorage.setItem(SAVE_STORAGE_KEY, b64);
          playPaperRustle();
          pushToast(
            compressed
              ? `Saved campaign (${savedKb} KB · ${rawKb} KB raw)`
              : `Saved campaign (${rawKb} KB)`,
          );
        } catch {
          downloadBytes(rawBytes, `sovereign-atlas-${state.clock.year}.sav`);
          pushToast('Downloaded save file (storage quota full)', 'warn');
        }
      })();
      break;
    }
    case 'loaded': {
      lastTickWallMs = performance.now();
      lastTickWeeks = msg.clock.totalWeeks;
      lastRecordedPriceWeek = -1;
      lastRecordedPriceCountry = -1;
      lastEventPollWeek = -1;
      lastPanelRefreshMs = 0;
      resetLoopTracking();
      const extLoaded = msg as typeof msg & { bookmark?: BookmarkId; railEdges?: Float32Array };
      const nextBookmark: BookmarkId =
        extLoaded.bookmark ?? (msg.clock.year >= 1836 ? '1836' : '1667');
      const bookmarkChanged = nextBookmark !== state.bookmark;
      const loadedCid = msg.snapshot.playerCountryId;
      const loadedCountries = getBookmarkCountries(nextBookmark);
      const nextDiploTarget =
        state.diplomacyTargetId === loadedCid
          ? (loadedCid + 1) % Math.max(1, loadedCountries.length)
          : state.diplomacyTargetId;
      const rails = extLoaded.railEdges ?? msg.mapBuffers.railEdges ?? null;
      const prevSelectedValid =
        state.selectedStateId !== null &&
        Boolean(state.graph?.states[state.selectedStateId]) &&
        !bookmarkChanged &&
        loadedCid === state.playerCountryId;
      let nextSelectedStateId = state.selectedStateId;
      if (!prevSelectedValid && state.graph) {
        const capName = loadedCountries[loadedCid]?.capitalHubName;
        const capState = capName ? state.graph.states.find((s) => s.name === capName) : undefined;
        if (capState) {
          nextSelectedStateId = capState.id;
        } else {
          const owners = msg.mapBuffers.stateOwners;
          let fallbackId = 0;
          for (let i = 0; i < owners.length; i++) {
            if (owners[i] === loadedCid) {
              fallbackId = i;
              break;
            }
          }
          nextSelectedStateId = fallbackId;
        }
      }

      setState({
        inLobby: false,
        bookmark: nextBookmark,
        clock: msg.clock,
        snapshot: msg.snapshot,
        playerCountryId: loadedCid,
        diplomacyTargetId: nextDiploTarget,
        selectedStateId: nextSelectedStateId,
        mapBuffers: msg.mapBuffers,
        railEdges: rails,
        priceHistory: Array.from({ length: GOOD_COUNT }, () => []),
        activeEvent: null,
        activeGoodModalId: null,
        activeAlertPopover: null,
        dismissedEventIds: new Set<number>(),
        entityRefStack: [],
        inspectedCountryProfile: null,
        stateInspector: null,
        marketView: null,
        politicsView: null,
        cabinet: [],
        leaderPool: [],
        warRoomView: null,
        techTreeView: null,
        journalView: null,
        diplomacyView: null,
        goodDetailView: null,
        buildLensDetails: null,
        tradeLensDetails: null,
        ledgerView: null,
        automationView: null,
        colonizationView: null,
        daughtersView: null,
        govMechanics: null,
        camps: [],
        worldNews: [],
        worldNewsUnread: 0,
        lastSeenNewsId: 0,
        prefs: freshPrefs(),
        aiActionLog: [],
        chronicleCards: [],
        campaignMilestones: [],
      });
      if (bookmarkChanged) {
        bookmarkCallback?.(nextBookmark);
      }
      clearDynamicDaughterFlags();
      clearDynamicCountryMeta();
      mapBufferCallback?.(msg.mapBuffers);
      railEdgesCallback?.(rails);
      post({ type: 'request_market', countryId: loadedCid });
      post({ type: 'request_politics', countryId: loadedCid });
      post({ type: 'request_leaders', countryId: loadedCid });
      post({ type: 'request_war_room' });
      post({ type: 'requestJournal', countryId: loadedCid });
      post({ type: 'requestTechTree', countryId: loadedCid });
      post({ type: 'requestDiplomacy', actorCountryId: loadedCid, targetCountryId: nextDiploTarget });
      post({ type: 'requestLedger' });
      post({ type: 'requestDaughters' });
      post({ type: 'requestGovMechanics', countryId: loadedCid });
      post({ type: 'requestCamps' });
      post({ type: 'requestWorldNews', sinceId: 0 });
      refreshActivePanelViews(false);
      playPaperRustle();
      pushToast(`Loaded ${msg.clock.year}-${String(msg.clock.month).padStart(2, '0')}`);
      break;
    }
    case 'error': {
      setState({ error: msg.message, loadingStatus: 'Simulation error' });
      pushToast(msg.message, 'alert');
      break;
    }
  }
}

/** 4-byte ASCII magic header ("SAZ1") marking deflate-compressed save payloads in localStorage. */
export const SAVE_ZIP_MAGIC = new Uint8Array([0x53, 0x41, 0x5a, 0x31]);

export function isSaz1Bytes(bytes: Uint8Array): boolean {
  return (
    bytes.byteLength >= 4 &&
    bytes[0] === SAVE_ZIP_MAGIC[0] &&
    bytes[1] === SAVE_ZIP_MAGIC[1] &&
    bytes[2] === SAVE_ZIP_MAGIC[2] &&
    bytes[3] === SAVE_ZIP_MAGIC[3]
  );
}

/**
 * Compresses raw save bytes with native `CompressionStream('deflate')` and prefixes `"SAZ1"`.
 * Gracefully falls back to raw bytes when `CompressionStream` is unavailable.
 */
export async function compressSaveBytes(raw: Uint8Array): Promise<Uint8Array> {
  if (typeof CompressionStream === 'undefined') return raw;
  try {
    const copy = new Uint8Array(raw.byteLength);
    copy.set(raw);
    const stream = new Blob([copy]).stream().pipeThrough(new CompressionStream('deflate'));
    const compressed = new Uint8Array(await new Response(stream).arrayBuffer());
    const out = new Uint8Array(SAVE_ZIP_MAGIC.byteLength + compressed.byteLength);
    out.set(SAVE_ZIP_MAGIC, 0);
    out.set(compressed, SAVE_ZIP_MAGIC.byteLength);
    return out;
  } catch {
    return raw;
  }
}

/**
 * Decompresses `"SAZ1"`-prefixed deflate save payloads via native `DecompressionStream('deflate')`.
 * Passes legacy uncompressed `"SATL"` payloads through unchanged.
 */
export async function decompressSaveBytes(bytes: Uint8Array): Promise<Uint8Array> {
  if (!isSaz1Bytes(bytes)) return bytes;
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('This browser cannot decompress SAZ1 saves (DecompressionStream unavailable)');
  }
  const payload = new Uint8Array(bytes.byteLength - SAVE_ZIP_MAGIC.byteLength);
  payload.set(bytes.subarray(SAVE_ZIP_MAGIC.byteLength));
  const stream = new Blob([payload]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function uint8ToBase64(bytes: Uint8Array): string {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function base64ToUint8(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function downloadBytes(bytes: Uint8Array, filename: string) {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy], { type: 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

let bootStarted = false;

function resolvePublicUrl(relPath: string): string {
  const base = import.meta.env.BASE_URL || '/';
  const cleanRel = relPath.replace(/^\/+/, '');
  return new URL(`${base}${cleanRel}`, window.location.href).href;
}

export async function bootGameEngine(bookmark: BookmarkId = state.bookmark) {
  if (bootStarted) return;
  bootStarted = true;
  try {
    setState({ loadingStatus: 'Loading global province graph…' });
    const OPTIONAL_PACKS: readonly RegionPackId[] = [
      'asia',
      'africa',
      'namerica',
      'samerica',
      'oceania',
      'antarctica',
    ];
    const [euRes, euLocsRes, ...optPackResults] = await Promise.all([
      fetch(resolvePublicUrl('maps/europe-graph.json')),
      fetch(resolvePublicUrl('maps/europe-locations.json')).catch(() => null),
      ...OPTIONAL_PACKS.map(async (id) => {
        const [gRes, lRes] = await Promise.all([
          fetch(resolvePublicUrl(`maps/${id}-graph.json`)).catch(() => null),
          fetch(resolvePublicUrl(`maps/${id}-locations.json`)).catch(() => null),
        ]);
        const gOk = gRes && gRes.ok && !(gRes.headers.get('content-type') || '').includes('text/html');
        if (!gOk) return null;
        const graphData = (await gRes.json().catch(() => null)) as RegionGraphData | null;
        if (!graphData) return null;
        const lOk = lRes && lRes.ok && !(lRes.headers.get('content-type') || '').includes('text/html');
        const locData = lOk ? ((await lRes.json().catch(() => null)) as EuropeLocationsData | null) : null;
        return { id, graphData, locData };
      }),
    ]);
    if (!euRes.ok) throw new Error(`Failed to fetch europe-graph.json (${euRes.status})`);
    const euGraph = (await euRes.json()) as RegionGraphData;
    const euLocs =
      (euLocsRes && euLocsRes.ok ? ((await euLocsRes.json().catch(() => null)) as EuropeLocationsData | null) : null) ??
      { version: 1, locations: [] };
    const mkEmptyMesh = (stateCount: number, locationCount: number): EgmMeshData => ({
      version: 3,
      vertexCount: 0,
      triIndexCount: 0,
      locBorderVertCount: 0,
      stateBorderVertCount: 0,
      coastBorderVertCount: 0,
      locationCount,
      stateCount,
      vertices: new Float32Array(0),
      lonLat: new Float32Array(0),
      vertexLocId: new Uint16Array(0),
      vertexStateId: new Uint16Array(0),
      triIndices: new Uint32Array(0),
      locBorders: new Float32Array(0),
      stateBorders: new Float32Array(0),
      stateBorderPairs: new Uint16Array(0),
      coastBorders: new Float32Array(0),
    });
    const packs: RegionPackInput[] = [
      { id: 'europe', mesh: mkEmptyMesh(euGraph.states.length, euLocs.locations.length), graph: euGraph, locations: euLocs },
    ];
    for (const entry of optPackResults) {
      if (!entry) continue;
      const locs = entry.locData ?? { version: 1, locations: [] };
      packs.push({
        id: entry.id,
        mesh: mkEmptyMesh(entry.graphData.states.length, locs.locations.length),
        graph: entry.graphData,
        locations: locs,
      });
    }
    const graph = mergeRegionPacks(packs).graph;
    setState({ graph, bookmark, loadingStatus: 'Initializing Rust/WASM simulation kernel…' });

    worker = new Worker(new URL('../sim/worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = handleWorkerMessage;
    worker.onerror = (err) => {
      setState({ error: err.message || 'Worker crashed' });
    };

    post({
      type: 'init',
      payload: {
        graph,
        playerCountryId: state.playerCountryId,
        seed: bookmark === '1836' ? 18360101 : 16670101,
        wasmUrl: resolvePublicUrl('wasm/sim_core.wasm'),
        bookmark,
      },
    });
  } catch (err) {
    bootStarted = false;
    setState({ error: err instanceof Error ? err.message : String(err) });
  }
}

export function disposeGameEngine() {
  worker?.terminate();
  worker = null;
  bootStarted = false;
}

/* ---------- Lobby & Bookmark Actions ---------- */

export function setBookmark(bookmark: BookmarkId) {
  if (state.bookmark === bookmark && state.ready) return;
  playPaperRustle();
  const nextYear = bookmark === '1836' ? 1836 : 1667;
  resetLoopTracking();
  setState({
    bookmark,
    selectedStateId: null,
    stateInspector: null,
    clock: { ...state.clock, year: nextYear, month: 1, day: 1, totalWeeks: 0, paused: true },
    railEdges: null,
    priceHistory: Array.from({ length: GOOD_COUNT }, () => []),
    activeEvent: null,
    activeGoodModalId: null,
    activeAlertPopover: null,
    dismissedEventIds: new Set<number>(),
    entityRefStack: [],
    inspectedCountryProfile: null,
    prefs: freshPrefs(),
    aiActionLog: [],
    chronicleCards: [],
    campaignMilestones: [],
    techTreeView: null,
    journalView: null,
    diplomacyView: null,
    ledgerView: null,
    automationView: null,
    colonizationView: null,
    daughtersView: null,
  });
  clearDynamicDaughterFlags();
  clearDynamicCountryMeta();
  railEdgesCallback?.(null);
  bookmarkCallback?.(bookmark);
  if (state.graph && worker) {
    post({
      type: 'init',
      payload: {
        graph: state.graph,
        playerCountryId: state.playerCountryId,
        seed: bookmark === '1836' ? 18360101 : 16670101,
        wasmUrl: resolvePublicUrl('wasm/sim_core.wasm'),
        bookmark,
      },
    });
  }
}

export function requestMapLoad() {
  if (state.mapLoadRequested) return;
  setState({ mapLoadRequested: true });
}

export function setMapReady(mapReady: boolean) {
  if (state.mapReady === mapReady) return;
  setState({ mapReady });
}

export function startCampaign() {
  playDiplomaticChime();
  setState({ inLobby: false, mapLoadRequested: true, activeDrawer: 'state' });
  setSpeed(1, true);
  refreshActivePanelViews();
}

export function returnToLobby() {
  playPaperRustle();
  resetLoopTracking();
  setSpeed(state.clock.speed || 1, true);
  setState({ inLobby: true, activeEvent: null, chronicleCards: [] });
}

export function selectRandomNation() {
  playBrassClick();
  const list = getBookmarkCountries(state.bookmark);
  const idx = Math.floor(Math.random() * list.length);
  switchPlayerCountry(list[idx].id);
  const cap = state.graph?.states.find((s) => s.name === list[idx].capitalHubName);
  if (cap) {
    flyToState(cap.id);
    setSelectedState(cap.id);
  }
}

export function toggleMute() {
  const next = toggleSfxMuted();
  setState({ sfxMuted: next });
}

export function setAutoPauseOnEvents(enabled: boolean) {
  playBrassClick();
  try {
    localStorage.setItem(AUTO_PAUSE_STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // ignore storage quota errors
  }
  setState({ autoPauseOnEvents: enabled });
}

export function toggleAutoPauseOnEvents() {
  setAutoPauseOnEvents(!state.autoPauseOnEvents);
}

function loadAiAutoMask(): number {
  try {
    const raw = localStorage.getItem(AI_AUTO_STORAGE_KEY);
    if (raw === null) return 0x300; // both safety guardrails ON, all domains manual
    const n = Number(raw);
    return Number.isFinite(n) ? n | 0 : 0x300;
  } catch {
    return 0x300;
  }
}

/** Persist the delegation mask locally; the caller dispatches the SimCommand to the kernel. */
export function setAiAutoMaskLocal(mask: number) {
  playBrassClick();
  const prev = state.aiAutoMask;
  try {
    localStorage.setItem(AI_AUTO_STORAGE_KEY, String(mask));
  } catch {
    // ignore storage quota errors
  }
  const diff = prev ^ mask;
  const additions: AiActionLogEntry[] = [];
  const dateStr = formatClockDate(state.clock);
  for (let bit = 0; bit < AI_DOMAIN_NAMES.length; bit++) {
    if ((diff & (1 << bit)) !== 0) {
      const enabled = (mask & (1 << bit)) !== 0;
      additions.push({
        date: dateStr,
        domain: AI_DOMAIN_NAMES[bit],
        summary: enabled ? 'Delegated to AI Minister' : 'Returned to Manual Control',
      });
    }
  }
  setState({
    aiAutoMask: mask,
    ...(additions.length > 0 ? { aiActionLog: [...state.aiActionLog, ...additions].slice(-60) } : {}),
  });
}

export function pushAiActionLog(domain: string, summary: string, date?: string) {
  const entry: AiActionLogEntry = {
    date: date ?? formatClockDate(state.clock),
    domain,
    summary,
  };
  setState({ aiActionLog: [...state.aiActionLog.slice(-59), entry] });
}

export function setActiveAlertPopover(id: string | null) {
  if (state.activeAlertPopover === id) return;
  setState({ activeAlertPopover: id });
}

export function setSkinOverride(pref: AtlasSkinPreference) {
  playBrassClick();
  setState({ skinOverride: pref });
}

export function cycleSkinOverride() {
  const order: readonly AtlasSkinPreference[] = ['auto', ...ATLAS_SKIN_ORDER];
  const idx = order.indexOf(state.skinOverride);
  const next = order[(idx + 1) % order.length];
  setSkinOverride(next);
}

export function setAtmosphereMode(mode: AtmosphereMode) {
  playBrassClick();
  try {
    localStorage.setItem(ATMOSPHERE_STORAGE_KEY, mode);
  } catch {
    // ignore storage quota errors
  }
  setState({ atmosphereMode: mode });
}

export function cycleAtmosphereMode() {
  const order: readonly AtmosphereMode[] = ['auto', 'day', 'dusk', 'night'];
  const idx = order.indexOf(state.atmosphereMode);
  const next = order[(idx + 1) % order.length];
  setAtmosphereMode(next);
}

export function setGraphicsQuality(q: GraphicsQuality) {
  playBrassClick();
  saveGraphicsQuality(q);
  setState({ graphicsQuality: q });
}

/* ---------- Simulation Clock & Map Mode Actions ---------- */

export function setSpeed(speed: SimSpeed, paused?: boolean) {
  playTelegraphTick();
  const nextPaused = paused !== undefined ? paused : speed === 0 ? true : false;
  const nextSpeed: SimSpeed = speed === 0 ? state.clock.speed || 1 : speed;
  setState({
    clock: { ...state.clock, speed: nextSpeed, paused: nextPaused },
  });
  post({ type: 'set_speed', speed: nextSpeed, paused: nextPaused });
}

export function togglePause() {
  playTelegraphTick();
  setSpeed(state.clock.speed || 1, !state.clock.paused);
}

export function stepOnce() {
  playBrassClick();
  post({ type: 'step_once' });
}

export function paradoxModeToWorkerMode(mode: ParadoxMapMode): MapMode {
  switch (mode) {
    case 'political':
      return 'political';
    case 'terrain':
      return 'terrain';
    case 'market':
      return 'market_access';
    case 'control':
      return 'control';
    case 'gdp':
      return 'wealth';
    case 'sol':
      return 'literacy';
    case 'ideology':
      return 'unrest';
    case 'resources':
      return 'trade_volume';
    case 'diplomatic':
      return 'diplomatic' as unknown as MapMode;
    case 'warfare':
      return 'war';
  }
}

export function setGlobeMapMode(mode: ParadoxMapMode) {
  playBrassClick();
  const simMode = mode as unknown as MapMode;
  setState({ globeMode: mode, mapMode: simMode });
  activeMapModeCallback?.(mode);
  post({ type: 'set_map_mode', mode: simMode });
}

export function setMapMode(mode: MapMode) {
  setState({ mapMode: mode });
  post({ type: 'set_map_mode', mode });
}

export function setLens(lensKind: LensKind, buildingId?: number, goodId?: number) {
  playBrassClick();
  const bId = buildingId ?? state.lensBuildingId;
  const gId = goodId !== undefined ? goodId : lensKind === 'trade' ? state.lensGoodId : -1;
  const closeDrawer =
    lensKind === 'build' || lensKind === 'trade'
      ? state.activeDrawer !== null
      : lensKind !== 'none' && isFullScreenDrawer(state.activeDrawer);
  setState({
    activeLens: lensKind,
    lensBuildingId: bId,
    lensGoodId: gId,
    ...(closeDrawer ? { activeDrawer: null } : {}),
  });
  if (lensKind === 'none') {
    lensOverlayCallback?.(null, null, false);
  }
  post({ type: 'setLens', lensKind, buildingId: bId, goodId: gId });
}

export function clearLens() {
  setLens('none');
}

export function toggleOutliner() {
  playPaperRustle();
  setState({ outlinerOpen: !state.outlinerOpen });
}

export function setActiveDrawer(tab: DrawerTab, forceOpen = false) {
  const normalized: DrawerTab = tab === 'budget' ? 'market' : tab;
  const next = !forceOpen && state.activeDrawer === normalized ? null : normalized;
  if (next !== state.activeDrawer) {
    playPaperRustle();
    playParchmentClick();
  }
  setState({ activeDrawer: next, activeAlertPopover: null });
  const cid = state.playerCountryId;
  if (next === 'state' && state.selectedStateId !== null) {
    post({ type: 'inspect_state', stateId: state.selectedStateId });
  } else if (next === 'market' || next === 'trade') {
    post({ type: 'request_market', countryId: cid });
  } else if (next === 'politics') {
    post({ type: 'request_politics', countryId: cid });
    post({ type: 'request_leaders', countryId: cid });
    post({ type: 'requestGovMechanics', countryId: cid });
  } else if (next === 'camp') {
    post({ type: 'requestCamps' });
  } else if (next === 'diplomacy') {
    post({
      type: 'requestDiplomacy',
      actorCountryId: cid,
      targetCountryId: state.diplomacyTargetId,
    });
    post({ type: 'requestLedger' });
  } else if (next === 'tech') {
    post({ type: 'requestTechTree', countryId: cid });
  } else if (next === 'colonies') {
    post({ type: 'requestColonization' });
    post({ type: 'requestDaughters' });
  } else if (next === 'journal') {
    post({ type: 'requestJournal', countryId: cid });
  } else if (next === 'ledger') {
    post({ type: 'requestLedger' });
  } else if (next === 'war') {
    post({ type: 'request_war_room' });
    post({ type: 'request_leaders', countryId: cid });
  }
}

export function setSelectedState(stateId: number | null) {
  if (state.inLobby && stateId !== null) {
    const owner = state.mapBuffers?.stateOwners[stateId];
    if (owner !== undefined && owner >= 0) {
      switchPlayerCountry(owner);
    }
  }
  const openingDrawer = stateId !== null && !state.inLobby;
  setState({
    selectedStateId: stateId,
    activeDrawer: openingDrawer ? 'state' : state.activeDrawer,
  });
  if (stateId !== null) {
    post({ type: 'inspect_state', stateId });
  }
}

export function setSelectedLocation(loc: LocationNode | null, stateId: number | null) {
  if (state.inLobby && stateId !== null) {
    const owner = state.mapBuffers?.stateOwners[stateId];
    if (owner !== undefined && owner >= 0) {
      switchPlayerCountry(owner);
    }
  } else if (stateId !== null) {
    playBrassClick();
  }
  const openingDrawer = stateId !== null && !state.inLobby;
  setState({
    selectedLocation: loc,
    selectedStateId: stateId,
    activeDrawer: openingDrawer ? 'state' : state.activeDrawer,
  });
  if (stateId !== null) {
    post({ type: 'inspect_state', stateId });
  }
}

export function setHoveredLocation(loc: LocationNode | null, stateId: number | null) {
  const prevLocId = state.hoveredLocation?.id ?? null;
  const nextLocId = loc?.id ?? null;
  if (prevLocId === nextLocId && state.hoveredStateId === stateId) return;

  const countries = getBookmarkCountries(state.bookmark);
  const stateObj =
    stateId !== null && state.graph?.states[stateId] ? state.graph.states[stateId] : null;
  const ownerId =
    stateId !== null && state.mapBuffers?.stateOwners[stateId] !== undefined
      ? state.mapBuffers.stateOwners[stateId]
      : null;
  const ownerName =
    ownerId !== null && countries[ownerId]
      ? countries[ownerId].name
      : stateObj
        ? countries.find((c) => c.key === stateObj.initialCountryId)?.name ?? null
        : null;

  let chip: string | null = null;
  if (loc && stateObj) {
    if (loc.isCityState || loc.name === stateObj.name) {
      chip = ownerName ? `${loc.name} · ${ownerName}` : loc.name;
    } else {
      chip = ownerName
        ? `${loc.name} · ${stateObj.name} · ${ownerName}`
        : `${loc.name} · ${stateObj.name}`;
    }
  } else if (stateObj) {
    chip = ownerName ? `${stateObj.name} · ${ownerName}` : stateObj.name;
  }

  setState({
    hoveredLocation: loc,
    hoveredStateId: stateId,
    hoveredStateName: chip,
  });
}

export function setHoveredState(stateId: number | null) {
  if (state.hoveredStateId === stateId) return;
  const name =
    stateId !== null && state.graph?.states[stateId] ? state.graph.states[stateId].name : null;
  setState({ hoveredStateId: stateId, hoveredStateName: name });
}

export function setGlobeFps(fps: number) {
  if (Math.abs(fps - state.globeFps) < 0.8) return;
  setState({ globeFps: fps });
}

export function setGlobeTelemetry(fps: number, zoomRatio: number, zoomStage: 1 | 2 | 3) {
  const fpsDiff = Math.abs(fps - state.globeFps);
  const zoomDiff = Math.abs(zoomRatio - state.globeZoomRatio);
  if (fpsDiff < 0.8 && zoomDiff < 0.04 && zoomStage === state.globeZoomStage) return;
  setState({ globeFps: fps, globeZoomRatio: zoomRatio, globeZoomStage: zoomStage });
}

export function toggleDebugOverlay() {
  setState({ debugOpen: !state.debugOpen });
}

/* ---------- Command Dispatch & v5 Paradox Commands ---------- */

export function sendCommand(command: SimCommand) {
  if (
    command.op === CommandOpcode.Build ||
    command.op === CommandOpcode.AddTradeRoute ||
    command.op === CommandOpcode.SetTariff ||
    command.op === CommandOpcode.SetBulkTariff
  ) {
    playCoinClink();
  } else if (
    command.op === CommandOpcode.DeclareWar ||
    command.op === CommandOpcode.StartDiplomaticPlay
  ) {
    playWarHorn();
    playAmbientWarHorn();
  } else if (
    command.op === CommandOpcode.GovAction ||
    command.op === CommandOpcode.StartLawEnactment ||
    command.op === CommandOpcode.SetStateDecree ||
    command.op === CommandOpcode.CreateDaughter ||
    command.op === CommandOpcode.AnnexDaughter
  ) {
    playWaxSeal();
  } else if (
    command.op === CommandOpcode.CampFound ||
    command.op === CommandOpcode.CampMove ||
    command.op === CommandOpcode.CampUpgrade ||
    command.op === CommandOpcode.CampAction ||
    command.op === CommandOpcode.CampSettle
  ) {
    playCampDrum();
  } else if (
    command.op === CommandOpcode.SelectTech ||
    command.op === CommandOpcode.DiplomaticAction ||
    command.op === CommandOpcode.CreateAgreement
  ) {
    playDiplomaticChime();
  } else {
    playBrassClick();
    playParchmentClick();
  }
  post({ type: 'command', command });
}

export function setEnvoyTask(slot: number, taskMode: number) {
  playDiplomaticChime();
  const cid = state.playerCountryId;
  post({ type: 'set_envoy_task', countryId: cid, slot, taskMode });
}

export function setGovernmentCoalition(coalitionMask: number) {
  playBrassClick();
  const cid = state.playerCountryId;
  post({ type: 'set_government_coalition', countryId: cid, coalitionMask });
  pushToast('Formed new government coalition');
}

export function setIgStance(igId: number, stance: -1 | 0 | 1) {
  playBrassClick();
  const cid = state.playerCountryId;
  post({ type: 'set_ig_stance', countryId: cid, igId, stance });
}

export function setPartyStance(partyId: number, stance: -1 | 0 | 1) {
  playBrassClick();
  const cid = state.playerCountryId;
  post({ type: 'set_party_stance', countryId: cid, partyId, stance });
}

export function setActivistStance(movementId: number, stance: -1 | 0 | 1) {
  playBrassClick();
  const cid = state.playerCountryId;
  post({ type: 'set_activist_stance', countryId: cid, movementId, stance });
}

export function requestAutomationView() {
  post({ type: 'requestAutomation' });
}

export function requestColonizationView() {
  post({ type: 'requestColonization' });
}

export function requestDaughtersView() {
  post({ type: 'requestDaughters' });
}

export function spawnDaughterCountry(
  tier: 0 | 1 | 2 | 3,
  stateIds: number[],
  customName?: string,
) {
  post({
    type: 'spawnDaughter',
    parentId: state.playerCountryId,
    tier,
    stateIds,
    customName,
  });
}

/* ---------- World Life: Audio, Chronicle, Government Mechanics & Camps ---------- */

export function setAudioEnabled(enabled: boolean) {
  setAmbientAudioEnabled(enabled);
  setState({ audioEnabled: enabled });
  if (enabled) playParchmentClick();
}

export function toggleAudioEnabled() {
  setAudioEnabled(!state.audioEnabled);
}

export function setAudioVolume(volume: number) {
  const clamped = Math.max(0, Math.min(1, volume));
  setAmbientAudioVolume(clamped);
  setState({ audioVolume: clamped });
}

export function toggleWorldNewsDrawer(forceOpen?: boolean) {
  const next = forceOpen !== undefined ? forceOpen : !state.worldNewsOpen;
  if (next !== state.worldNewsOpen) {
    playParchmentClick();
  }
  setState({
    worldNewsOpen: next,
    ...(next ? { worldNewsUnread: 0 } : {}),
  });
  if (next) {
    post({ type: 'requestWorldNews', sinceId: 0 });
  }
}

export function requestGovMechanics(countryId: number = state.playerCountryId) {
  post({ type: 'requestGovMechanics', countryId });
}

export function requestCamps() {
  post({ type: 'requestCamps' });
}

export function requestWorldNews(sinceId = 0) {
  post({ type: 'requestWorldNews', sinceId });
}

export function sendGovAction(actionKind: number, param: number, value?: number) {
  sendCommand({
    op: CommandOpcode.GovAction,
    countryId: state.playerCountryId,
    actionKind,
    param,
    value,
  });
  post({ type: 'requestGovMechanics', countryId: state.playerCountryId });
}

let pendingSwitchToNewCamp = false;
let pendingNewCampName: string | null = null;
const prevCampIdsBeforeFound = new Set<number>();

export function foundCamp(
  archetype: number,
  hostStateId: number,
  mode = 0,
  switchToNewCamp = false,
  customName?: string,
) {
  if (switchToNewCamp) {
    prevCampIdsBeforeFound.clear();
    for (const c of state.camps) {
      prevCampIdsBeforeFound.add(c.countryId);
    }
    pendingSwitchToNewCamp = true;
    pendingNewCampName = customName?.trim() || null;
  }
  sendCommand({
    op: CommandOpcode.CampFound,
    countryId: state.playerCountryId,
    archetype,
    hostStateId,
    mode,
  });
  post({ type: 'requestCamps' });
}

export function moveCamp(targetStateId: number, travelMode = 0) {
  sendCommand({
    op: CommandOpcode.CampMove,
    countryId: state.playerCountryId,
    targetStateId,
    travelMode,
  });
  post({ type: 'requestCamps' });
}

export function upgradeCamp(moduleId: number, delta = 1) {
  sendCommand({
    op: CommandOpcode.CampUpgrade,
    countryId: state.playerCountryId,
    moduleId,
    delta,
  });
  post({ type: 'requestCamps' });
}

export function performCampAction(actionCode: number, targetId: number, extra = 0) {
  sendCommand({
    op: CommandOpcode.CampAction,
    countryId: state.playerCountryId,
    actionCode,
    targetId,
    extra,
  });
  post({ type: 'requestCamps' });
}

export function settleCamp(targetStateId: number, conquest = false) {
  sendCommand({
    op: CommandOpcode.CampSettle,
    countryId: state.playerCountryId,
    targetStateId,
    conquest,
  });
  post({ type: 'requestCamps' });
}

export function inspectCountry(countryId: number) {
  if (countryId < 0) return;
  post({ type: 'request_country_profile', countryId });
}

export function batchSetBuildingPm(buildingId: number, pm: 0 | 1 | 2) {
  sendCommand({
    op: CommandOpcode.BatchSetBuildingPm,
    countryId: state.playerCountryId,
    buildingId,
    pm,
  });
  pushToast(`Upgraded PM across realm`);
}

export function selectTech(techId: number) {
  sendCommand({
    op: CommandOpcode.SelectTech,
    countryId: state.playerCountryId,
    techId,
  });
  post({ type: 'requestTechTree', countryId: state.playerCountryId });
}

export function openDiplomacyWith(targetCountryId: number) {
  const safeTarget =
    targetCountryId === state.playerCountryId
      ? (targetCountryId + 1) % getBookmarkCountries(state.bookmark).length
      : targetCountryId;
  setState({ diplomacyTargetId: safeTarget, activeDrawer: 'diplomacy' });
  playPaperRustle();
  post({
    type: 'requestDiplomacy',
    actorCountryId: state.playerCountryId,
    targetCountryId: safeTarget,
  });
  post({ type: 'requestLedger' });
}

export function doDiplomaticAction(
  targetCountryId: number,
  actionKind: 0 | 1 | 2 | 3 | 4 | 5 | 6,
) {
  sendCommand({
    op: CommandOpcode.DiplomaticAction,
    actorCountryId: state.playerCountryId,
    targetCountryId,
    actionKind,
  });
}

export function startDiplomaticPlay(target: number, goalKind: number, goalStateId: number) {
  sendCommand({
    op: CommandOpcode.StartDiplomaticPlay,
    initiator: state.playerCountryId,
    target,
    goalKind,
    goalStateId,
  });
}

export function backDownPlay(playId: number) {
  sendCommand({
    op: CommandOpcode.BackDownPlay,
    playId,
    countryId: state.playerCountryId,
  });
}

export function supportPlaySide(playId: number, side: 1 | 2) {
  sendCommand({
    op: CommandOpcode.SupportPlaySide,
    playId,
    countryId: state.playerCountryId,
    side,
  });
}

export function congressIntervene(playId: number, action: 0 | 1 | 2 | 3) {
  sendCommand({
    op: CommandOpcode.CongressIntervene,
    countryId: state.playerCountryId,
    playId,
    action,
  });
}

export function offerPeaceDeal(warId: number, termFlags: number, cededStates: number[]) {
  post({
    type: 'offer_peace_deal',
    warId,
    fromCountryId: state.playerCountryId,
    termFlags,
    cededStates,
  });
}

export function triggerJournalDecision(templateId: number, choiceIdx = 0) {
  sendCommand({
    op: CommandOpcode.TriggerJournalDecision,
    countryId: state.playerCountryId,
    templateId,
    choiceIdx,
  });
}

export function openGoodDetail(goodId: number) {
  playPaperRustle();
  setState({ activeGoodModalId: goodId });
  post({ type: 'requestGoodDetail', countryId: state.playerCountryId, goodId });
}

export function closeGoodDetail() {
  setState({ activeGoodModalId: null });
}

export function openEntityRef(ref: EntityRef) {
  playPaperRustle();
  const prev = state.entityRefStack;
  const top = prev[prev.length - 1];
  const sameTop =
    top &&
    top.kind === ref.kind &&
    JSON.stringify(top) === JSON.stringify(ref);
  const nextStack = sameTop ? prev : [...prev.slice(-11), ref];
  if (ref.kind === 'pop' && !state.hasInspectedPop) {
    try {
      localStorage.setItem(INSPECTED_POP_STORAGE_KEY, '1');
    } catch {
      /* ignore */
    }
    setState({ entityRefStack: nextStack, activeGoodModalId: null, hasInspectedPop: true });
  } else {
    setState({ entityRefStack: nextStack, activeGoodModalId: null });
  }
  // Ensure live supporting views are hydrated for the inspector
  if (!state.politicsView) {
    post({ type: 'request_politics', countryId: state.playerCountryId });
  }
  if (!state.marketView) {
    post({ type: 'request_market', countryId: state.playerCountryId });
  }
  if (ref.kind === 'country' && !state.ledgerView) {
    post({ type: 'requestLedger' });
  }
}

export function popEntityRef() {
  if (state.entityRefStack.length <= 1) {
    setState({ entityRefStack: [] });
  } else {
    setState({ entityRefStack: state.entityRefStack.slice(0, -1) });
  }
}

export function closeEntityRef() {
  setState({ entityRefStack: [] });
}

export function switchPlayerCountry(countryId: number) {
  const countries = getBookmarkCountries(state.bookmark);
  const nextTarget =
    state.diplomacyTargetId === countryId
      ? (countryId + 1) % countries.length
      : state.diplomacyTargetId;
  post({ type: 'command', command: { op: CommandOpcode.SetPlayerCountry, countryId } });
  resetLoopTracking();
  setState({
    playerCountryId: countryId,
    diplomacyTargetId: nextTarget,
    priceHistory: Array.from({ length: GOOD_COUNT }, () => []),
    activeEvent: null,
    activeGoodModalId: null,
    activeAlertPopover: null,
    dismissedEventIds: new Set<number>(),
    entityRefStack: [],
    inspectedCountryProfile: null,
    prefs: freshPrefs(),
    aiActionLog: [],
    chronicleCards: [],
    campaignMilestones: [],
  });
  post({ type: 'request_market', countryId });
  post({ type: 'request_politics', countryId });
  post({ type: 'request_leaders', countryId });
  post({ type: 'requestGovMechanics', countryId });
  post({ type: 'requestCamps' });
  post({ type: 'request_war_room' });
  post({ type: 'requestTechTree', countryId });
  post({ type: 'requestJournal', countryId });
  post({ type: 'requestDiplomacy', actorCountryId: countryId, targetCountryId: nextTarget });
  post({ type: 'requestLedger' });
  const c = countries[countryId];
  if (c && !state.inLobby) pushToast(`Now playing ${c.name}`);
}

export function saveGame() {
  post({ type: 'save' });
}

export function loadGame() {
  try {
    const b64 = localStorage.getItem(SAVE_STORAGE_KEY);
    if (!b64) {
      pushToast('No saved campaign found in browser storage', 'warn');
      return;
    }
    const raw = base64ToUint8(b64);
    void decompressSaveBytes(raw)
      .then((data) => {
        post({ type: 'load', data });
      })
      .catch((err) => {
        pushToast(err instanceof Error ? err.message : 'Failed to decompress save', 'alert');
      });
  } catch (err) {
    pushToast(err instanceof Error ? err.message : 'Failed to load save', 'alert');
  }
}

export function loadGameFromFile(file: File) {
  void file
    .arrayBuffer()
    .then((buf) => decompressSaveBytes(new Uint8Array(buf)))
    .then((data) => {
      post({ type: 'load', data });
    })
    .catch((err) => {
      pushToast(err instanceof Error ? err.message : 'Failed to load save file', 'alert');
    });
}

export function resolveEventChoice(
  event: EventData,
  choiceIndex: number,
  extraCommands?: readonly SimCommand[],
) {
  if (extraCommands) {
    for (const cmd of extraCommands) {
      sendCommand(cmd);
    }
  }
  sendCommand({
    op: CommandOpcode.ResolveEvent,
    countryId: state.playerCountryId,
    eventId: event.eventId,
    choiceIndex,
  });
  const dismissed = new Set(state.dismissedEventIds);
  dismissed.add(event.eventId);
  setState({ activeEvent: null, dismissedEventIds: dismissed });
}

export function dismissEventModal() {
  if (!state.activeEvent) return;
  const dismissed = new Set(state.dismissedEventIds);
  dismissed.add(state.activeEvent.eventId);
  setState({ activeEvent: null, dismissedEventIds: dismissed });
}

export function openPendingEvent(eventId: number) {
  const ev = state.politicsView?.pendingEvents.find((e) => e.eventId === eventId);
  if (!ev) return;
  const dismissed = new Set(state.dismissedEventIds);
  dismissed.delete(eventId);
  setState({ activeEvent: ev, dismissedEventIds: dismissed, activeAlertPopover: null });
}

/* ---------- Real WASM Policy Dispatchers (with Optimistic Sync) ---------- */

const OP_SET_STATE_DECREE = 48;
const OP_SET_FREE_PORT = 49;
const OP_SET_INSTITUTION_LEVEL = 50;
const OP_SET_THEATER_META = 51;

export function setStateDecree(stateId: number, decreeId: number) {
  const clamped = Math.max(0, Math.min(5, Math.round(decreeId)));
  const next = { ...state.prefs.stateDecrees, [stateId]: clamped };
  setState({ prefs: { ...state.prefs, stateDecrees: next } });
  sendCommand({
    op: OP_SET_STATE_DECREE as CommandOpcode,
    countryId: state.playerCountryId,
    stateId,
    decreeId: clamped,
  } as unknown as SimCommand);
  const label = DECREE_LABELS[clamped] ?? `Decree ${clamped}`;
  pushToast(clamped === 0 ? 'Provincial decree lifted' : `Enacted ${label}`);
}

export function setFreePort(stateId: number, enabled: boolean) {
  const next = { ...state.prefs.freePortStates, [stateId]: enabled };
  setState({ prefs: { ...state.prefs, freePortStates: next } });
  sendCommand({
    op: OP_SET_FREE_PORT as CommandOpcode,
    countryId: state.playerCountryId,
    stateId,
    enabled,
  } as unknown as SimCommand);
  pushToast(enabled ? 'Free Port Zone chartered' : 'Standard port customs restored');
}

export function setInstitutionLevel(instId: number, level: number) {
  const idx = Math.max(0, Math.min(4, Math.round(instId)));
  const clamped = Math.max(0, Math.min(5, Math.round(level)));
  const nextInst = [...state.prefs.institutions] as [number, number, number, number, number];
  nextInst[idx] = clamped;
  setState({ prefs: { ...state.prefs, institutions: nextInst } });
  sendCommand({
    op: OP_SET_INSTITUTION_LEVEL as CommandOpcode,
    countryId: state.playerCountryId,
    instId: idx,
    level: clamped,
  } as unknown as SimCommand);
}

export function setTheaterMeta(theaterId: number, priority: number, generalIdx: number) {
  const clampedPriority = Math.max(0.5, Math.min(1.5, Number(priority.toFixed(2))));
  const prev = state.prefs.theaterMeta[theaterId] ?? {
    generalId: null,
    targetStateId: null,
    supplyPriority: 1.0,
    posture: 1 as const,
  };
  setState({
    prefs: {
      ...state.prefs,
      theaterMeta: {
        ...state.prefs.theaterMeta,
        [theaterId]: {
          ...prev,
          supplyPriority: clampedPriority,
          generalId: generalIdx >= 0 ? generalIdx : null,
        },
      },
    },
  });
  sendCommand({
    op: OP_SET_THEATER_META as CommandOpcode,
    countryId: state.playerCountryId,
    theaterId,
    priority: clampedPriority,
    generalIdx,
  } as unknown as SimCommand);
}

/* Backwards-compatible aliases delegating directly to real WASM dispatchers */
export function toggleFreePortLocal(stateId: number) {
  setFreePort(stateId, !state.prefs.freePortStates[stateId]);
}

export function setStateDecreeLocal(stateId: number, decree: string | number) {
  setStateDecree(stateId, decreeKeyToId(decree));
}

export function toggleConsumptionTaxLocal(goodId: number) {
  playBrassClick();
  const next = { ...state.prefs.consumptionTaxes, [goodId]: !state.prefs.consumptionTaxes[goodId] };
  setState({ prefs: { ...state.prefs, consumptionTaxes: next } });
}

export function setInstitutionLocal(idx: 0 | 1 | 2 | 3 | 4, level: number) {
  setInstitutionLevel(idx, level);
}

export function setBudgetSlidersLocal(adminScale: number, militaryScale: number, infraScale: number) {
  setState({
    prefs: { ...state.prefs, adminScale, militaryScale, infraScale },
  });
  sendCommand({
    op: CommandOpcode.SetBudgetSliders,
    countryId: state.playerCountryId,
    adminScale,
    militaryScale,
    infraScale,
  });
}

export function setMilitaryFactorsLocal(manpower: number, quality: number, supply: number) {
  setState({
    prefs: { ...state.prefs, milManpower: manpower, milQuality: quality, milSupply: supply },
  });
  sendCommand({
    op: CommandOpcode.SetMilitaryFactors,
    countryId: state.playerCountryId,
    manpower,
    quality,
    supply,
  });
}

export function recordAgreementLocal(a: number, b: number, kind: DiplomaticKind, add: boolean) {
  const key = `${Math.min(a, b)}:${Math.max(a, b)}`;
  const prevSet = state.prefs.agreements[key] ?? new Set<DiplomaticKind>();
  const nextSet = new Set(prevSet);
  if (add) nextSet.add(kind);
  else nextSet.delete(kind);
  setState({
    prefs: { ...state.prefs, agreements: { ...state.prefs.agreements, [key]: nextSet } },
  });
}

export function setTheaterMetaLocal(
  theaterId: number,
  patch: Partial<{ generalId: number | null; targetStateId: number | null; supplyPriority: number; posture: 0 | 1 | 2 }>,
) {
  const prev = state.prefs.theaterMeta[theaterId] ?? {
    generalId: null,
    targetStateId: null,
    supplyPriority: 1.0,
    posture: 1 as const,
  };
  const merged = { ...prev, ...patch };
  setState({
    prefs: {
      ...state.prefs,
      theaterMeta: {
        ...state.prefs.theaterMeta,
        [theaterId]: merged,
      },
    },
  });
  if (patch.supplyPriority !== undefined || patch.generalId !== undefined) {
    setTheaterMeta(theaterId, merged.supplyPriority, merged.generalId ?? -1);
  }
}

/* ---------- Fine-Grained Selector Hook ---------- */

function shallowEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || a === null || typeof b !== 'object' || b === null) {
    return false;
  }
  const ka = Object.keys(a as Record<string, unknown>);
  const kb = Object.keys(b as Record<string, unknown>);
  if (ka.length !== kb.length) return false;
  for (const k of ka) {
    if (!Object.is((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k])) {
      return false;
    }
  }
  return true;
}

export function useStoreSlice<T>(selector: (s: GameStoreState) => T): T {
  const cacheRef = useRef<{ value: T; initialized: boolean }>({
    value: undefined as T,
    initialized: false,
  });

  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
    () => {
      const next = selector(state);
      if (cacheRef.current.initialized && shallowEqual(cacheRef.current.value, next)) {
        return cacheRef.current.value;
      }
      cacheRef.current = { value: next, initialized: true };
      return next;
    },
    () => selector(state),
  );
}

export function getStoreSnapshot(): GameStoreState {
  return state;
}

/* ---------- Formatting Helpers ---------- */

export function fmtCompact(n: number): string {
  if (!Number.isFinite(n)) return '0';
  const abs = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 10_000) return `${sign}${(abs / 1_000).toFixed(1)}k`;
  if (abs >= 1_000) return `${sign}${(abs / 1_000).toFixed(2)}k`;
  if (abs >= 100) return `${sign}${Math.round(abs)}`;
  return `${sign}${abs.toFixed(1)}`;
}

export function fmtMoney(n: number, showSign = false): string {
  if (!Number.isFinite(n)) return '0';
  const sign = n < 0 ? '-' : showSign && n > 0 ? '+' : '';
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 10_000) return `${sign}${(abs / 1_000).toFixed(1)}k`;
  return `${sign}${Math.round(abs).toLocaleString('en-US')}`;
}

/**
 * Formats signed currency with typographic minus before the currency symbol
 * (e.g. `−£262/wk`, `+£906/wk`, `£0/wk`). Never emits `£-262`, `+£-262`, or `−£0`.
 */
export function fmtSignedMoney(n: number, symbol = '£', suffix = ''): string {
  if (!Number.isFinite(n) || Math.abs(n) < 0.5) return `${symbol}0${suffix}`;
  const sign = n < 0 ? '−' : '+';
  return `${sign}${symbol}${fmtMoney(Math.abs(n))}${suffix}`;
}

export function fmtPct(n: number, decimals = 0): string {
  if (!Number.isFinite(n)) return '0%';
  return `${(n * 100).toFixed(decimals)}%`;
}
