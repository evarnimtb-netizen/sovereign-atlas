import type { SimCommand } from './commands.ts';
import type { EuropeGraphData } from './map.ts';
import type {
  BookmarkId,
  BuildLensDetailsView,
  CountryProfileView,
  DiplomacyView,
  GoodDetailView,
  JournalView,
  LeaderView,
  LedgerView,
  LensKind,
  MapMode,
  MarketView,
  PoliticsView,
  SimClock,
  SimSpeed,
  StateInspectorData,
  TechTreeView,
  TradeLensDetailsView,
  UiSnapshot,
  WarRoomView,
} from './sim.ts';
import type { AutomationView } from './simV9.ts';
import type { ColonizationView } from './colonization.ts';
import type { DaughtersView } from './daughters.ts';
import type { CampView, GovMechanicsView, WorldNewsItem } from './worldLife.ts';

export interface SimInitPayload {
  graph: EuropeGraphData;
  playerCountryId: number;
  seed: number;
  wasmUrl: string;
  bookmark?: BookmarkId;
}

export type WorkerInboundMessage =
  | { type: 'init'; payload: SimInitPayload }
  | { type: 'set_speed'; speed: SimSpeed; paused: boolean }
  | { type: 'step_once' }
  | { type: 'command'; command: SimCommand }
  | { type: 'set_map_mode'; mode: MapMode }
  | { type: 'setLens'; lensKind: LensKind; buildingId?: number; goodId?: number }
  | { type: 'inspect_state'; stateId: number }
  | { type: 'request_country_profile'; countryId: number }
  | { type: 'request_market'; countryId: number }
  | { type: 'request_politics'; countryId: number }
  | { type: 'request_leaders'; countryId: number }
  | { type: 'request_war_room' }
  | { type: 'offer_peace_deal'; warId: number; fromCountryId: number; termFlags: number; cededStates: number[] }
  | { type: 'requestTechTree'; countryId: number }
  | { type: 'requestJournal'; countryId: number }
  | { type: 'requestDiplomacy'; actorCountryId: number; targetCountryId: number }
  | { type: 'requestGoodDetail'; countryId: number; goodId: number }
  | { type: 'requestBuildLensDetails'; countryId: number; buildingId: number }
  | { type: 'requestTradeLensDetails'; countryId: number; goodId: number }
  | { type: 'requestLedger' }
  | { type: 'requestAutomation' }
  | { type: 'requestColonization' }
  | { type: 'requestDaughters' }
  | { type: 'spawnDaughter'; parentId: number; tier: 0 | 1 | 2 | 3; stateIds: number[]; customName?: string }
  | { type: 'requestGovMechanics'; countryId: number }
  | { type: 'requestCamps' }
  | { type: 'setCampName'; countryId: number; name: string }
  | { type: 'requestWorldNews'; sinceId?: number }
  | { type: 'set_envoy_task'; countryId: number; slot: number; taskMode: number }
  | { type: 'set_government_coalition'; countryId: number; coalitionMask: number }
  | { type: 'set_ig_stance'; countryId: number; igId: number; stance: -1 | 0 | 1 }
  | { type: 'set_party_stance'; countryId: number; partyId: number; stance: -1 | 0 | 1 }
  | { type: 'set_activist_stance'; countryId: number; movementId: number; stance: -1 | 0 | 1 }
  | { type: 'set_state_decree'; countryId: number; stateId: number; decreeId: number }
  | { type: 'set_free_port'; countryId: number; stateId: number; enabled: boolean }
  | { type: 'set_institution_level'; countryId: number; instId: number; level: number }
  | { type: 'set_theater_meta'; theaterId: number; priority: number; generalIdx: number }
  | { type: 'save' }
  | { type: 'load'; data: Uint8Array };

export interface MapModeBuffers {
  mode: MapMode;
  stateOwners: Int32Array;
  stateMetric: Float32Array;
  stateMetricMin: number;
  stateMetricMax: number;
  /** Optional trade arc triplets for active routes: [fromState, toState, volume]. */
  activeArcs: Float32Array;
  /** Optional built railway edge pairs: [fromStateId, toStateId]. */
  railEdges?: Float32Array;
  /** Live per-state GDP/wealth development metric for procedural city tiers. */
  stateDevelopment?: Float32Array;
  version: number;
}

export type WorkerOutboundMessage =
  | {
      type: 'ready';
      clock: SimClock;
      nStates: number;
      nCountries: number;
      snapshot: UiSnapshot;
      mapBuffers: MapModeBuffers;
      railEdges?: Float32Array;
    }
  | {
      type: 'tick';
      clock: SimClock;
      snapshot: UiSnapshot;
      mapBuffers: MapModeBuffers;
      railEdges?: Float32Array;
    }
  | { type: 'state_inspector'; data: StateInspectorData }
  | { type: 'country_profile'; data: CountryProfileView }
  | { type: 'market_view'; data: MarketView }
  | { type: 'politics_view'; data: PoliticsView }
  | { type: 'leaders_view'; countryId: number; cabinet: LeaderView[]; pool: LeaderView[] }
  | { type: 'war_room_view'; data: WarRoomView }
  | { type: 'techTreeView'; data: TechTreeView }
  | { type: 'journalView'; data: JournalView }
  | { type: 'diplomacyView'; data: DiplomacyView }
  | { type: 'goodDetailView'; data: GoodDetailView }
  | { type: 'buildLensDetailsView'; data: BuildLensDetailsView }
  | { type: 'tradeLensDetailsView'; data: TradeLensDetailsView }
  | { type: 'ledgerView'; data: LedgerView }
  | { type: 'automationView'; data: AutomationView }
  | { type: 'colonizationView'; data: ColonizationView }
  | { type: 'daughtersView'; data: DaughtersView }
  | { type: 'govMechanicsView'; data: GovMechanicsView | null }
  | { type: 'campsView'; data: CampView[] }
  | { type: 'worldNewsView'; data: WorldNewsItem[]; append?: boolean }
  | { type: 'saved'; data: Uint8Array }
  | { type: 'loaded'; clock: SimClock; snapshot: UiSnapshot; mapBuffers: MapModeBuffers }
  | {
      type: 'lensData';
      lensKind: LensKind;
      buildingId?: number;
      goodId?: number;
      scores: Float32Array;
      eligible: Uint8Array;
      min: number;
      max: number;
    }
  | { type: 'error'; message: string };
