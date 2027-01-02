import { lazy, memo, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { BUILDINGS } from './data/buildings.ts';
import type { GlobeController } from './map/index.ts';
import { CommandOpcode } from './types/commands.ts';
import type { BookmarkId, ParadoxMapMode } from './types/sim.ts';
import {
  bootGameEngine,
  clearLens,
  closeGoodDetail,
  disposeGameEngine,
  getStoreSnapshot,
  isFullScreenDrawer,
  popEntityRef,
  pushToast,
  registerGlobeBookmarkListener,
  registerGlobeBufferListener,
  registerGlobeFlyListener,
  registerGlobeLensListener,
  registerGlobeModeListener,
  registerGlobeRailListener,
  registerGlobeVfxListener,
  resolveAtmosphere,
  sendCommand,
  setActiveDrawer,
  setGlobeFps,
  setGlobeMapMode,
  setGlobeTelemetry,
  setHoveredLocation,
  setMapReady,
  setSelectedLocation,
  setSpeed,
  toggleDebugOverlay,
  togglePause,
  toggleWorldNewsDrawer,
  useStoreSlice,
  type AtmosphereMode,
  type DrawerTab,
} from './store/gameStore.ts';
import { updateAmbientEnv } from './audio/ambientAudio.ts';
import { AlertBar } from './ui/AlertBar.tsx';
import { ChronicleToastStack } from './ui/ChronicleToastStack.tsx';
import { BuildLensSidebar } from './ui/BuildLensSidebar.tsx';
import { ConstructionQueueWidget } from './ui/ConstructionQueueWidget.tsx';
import { DebugOverlay } from './ui/DebugOverlay.tsx';
import { LensBar } from './ui/LensBar.tsx';
import { LobbyScreen } from './ui/LobbyScreen.tsx';
import { MapHoverTooltip } from './ui/MapHoverTooltip.tsx';
import { Outliner } from './ui/Outliner.tsx';
import { TopBar } from './ui/TopBar.tsx';
import { TradeLensSidebar } from './ui/TradeLensSidebar.tsx';
import { WorldChronicleDrawer } from './ui/WorldChronicleDrawer.tsx';
import { UiIcon } from './ui/icons/index.tsx';
import { UI_ATLAS_CARDS, UI_ATLAS_RAIL, uiAtlasStyle } from './ui/icons/uiAtlas.ts';
import { resolveAtlasSkin, resolveFlagForm } from './ui/skinResolver.ts';
import type { GraphicsQuality } from './map/graphicsQuality.ts';

const DiplomacyPanel = lazy(() => import('./ui/DiplomacyPanel.tsx').then((m) => ({ default: m.DiplomacyPanel })));
const EconomyPanel = lazy(() => import('./ui/EconomyPanel.tsx').then((m) => ({ default: m.EconomyPanel })));
const EntityInspectorModal = lazy(() => import('./ui/EntityInspectorModal.tsx').then((m) => ({ default: m.EntityInspectorModal })));
const EventModal = lazy(() => import('./ui/EventModal.tsx').then((m) => ({ default: m.EventModal })));
const GameMenuModal = lazy(() => import('./ui/GameMenuModal.tsx').then((m) => ({ default: m.GameMenuModal })));
const GoodsModal = lazy(() => import('./ui/GoodsModal.tsx').then((m) => ({ default: m.GoodsModal })));
const JournalPanel = lazy(() => import('./ui/JournalPanel.tsx').then((m) => ({ default: m.JournalPanel })));
const LedgerPanel = lazy(() => import('./ui/LedgerPanel.tsx').then((m) => ({ default: m.LedgerPanel })));
const MinisterDelegationModal = lazy(() => import('./ui/MinisterDelegationModal.tsx').then((m) => ({ default: m.MinisterDelegationModal })));
const TradePanel = lazy(() => import('./ui/MarketPanel.tsx').then((m) => ({ default: m.TradePanel })));
const PoliticsPanel = lazy(() => import('./ui/PoliticsPanel.tsx').then((m) => ({ default: m.PoliticsPanel })));
const StateInspector = lazy(() => import('./ui/StateInspector.tsx').then((m) => ({ default: m.StateInspector })));
const TechTreePanel = lazy(() => import('./ui/TechTreePanel.tsx').then((m) => ({ default: m.TechTreePanel })));
const ColoniesPanel = lazy(() => import('./ui/ColoniesPanel.tsx').then((m) => ({ default: m.ColoniesPanel })));
const WarRoomPanel = lazy(() => import('./ui/WarRoomPanel.tsx').then((m) => ({ default: m.WarRoomPanel })));
const CampPanel = lazy(() => import('./ui/CampPanel.tsx').then((m) => ({ default: m.CampPanel })));

const GlobeCanvasLayer = memo(function GlobeCanvasLayer({
  canvasRef,
}: {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
}) {
  return (
    <div className="globe-layer">
      <canvas ref={canvasRef} className="globe-canvas" />
    </div>
  );
});

const SidePanelPodIcon = () => (
  <svg width={10} height={10} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.6}>
    <rect x={1.5} y={2.5} width={13} height={11} rx={1} />
    <line x1={6} y1={2.5} x2={6} y2={13.5} />
  </svg>
);

const FullScreenPodIcon = () => (
  <svg width={10} height={10} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.7}>
    <path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4" />
  </svg>
);

const CornerExpandPip = () => (
  <span className="rail-expand-pip" aria-hidden="true">
    <svg width={6} height={6} viewBox="0 0 8 8" fill="none" stroke="currentColor" strokeWidth={1.4}>
      <path d="M3 1h4v4M7 1L3 5" />
    </svg>
  </span>
);

type SideTab = 'state' | 'war' | 'journal' | 'diplomacy' | 'camp';
type RealmTab = 'market' | 'trade' | 'politics' | 'tech' | 'colonies' | 'ledger';
type RailTab = SideTab | RealmTab;

const BASE_URL = import.meta.env.BASE_URL;

const DRAWER_META: Record<
  RailTab,
  { label: string; folioTab: string; short: string; hotkey: string; iconKey: string; iconSheet?: 'rail' | 'cards'; tier: 'side' | 'folio' }
> = {
  state: {
    label: 'Province Inspector',
    folioTab: 'Province',
    short: 'State',
    hotkey: 'F1',
    tier: 'side',
    iconKey: 'icons/icon-state',
  },
  war: {
    label: 'War Room & Theaters',
    folioTab: 'War Room',
    short: 'War',
    hotkey: 'F2',
    tier: 'side',
    iconKey: 'icons/icon-war',
  },
  journal: {
    label: 'Journal & Chronicle',
    folioTab: 'Journal',
    short: 'Goals',
    hotkey: 'F3',
    tier: 'side',
    iconKey: 'icons/icon-journal',
  },
  market: {
    label: 'Economy & Treasury',
    folioTab: 'Economy',
    short: 'Econ',
    hotkey: 'F5',
    tier: 'folio',
    iconKey: 'icons/icon-econ',
  },
  trade: {
    label: 'Trade & Markets',
    folioTab: 'Trade',
    short: 'Trade',
    hotkey: 'F6',
    tier: 'folio',
    iconKey: 'icons/icon-trade',
  },
  politics: {
    label: 'Politics & Cabinet',
    folioTab: 'Politics',
    short: 'Laws',
    hotkey: 'F7',
    tier: 'folio',
    iconKey: 'icons/icon-pol',
  },
  diplomacy: {
    label: 'Diplomatic Chancery',
    folioTab: 'Diplomacy',
    short: 'Diplo',
    hotkey: 'F4',
    tier: 'side',
    iconKey: 'icons/icon-diplo',
  },
  tech: {
    label: 'Technology Tree',
    folioTab: 'Technology',
    short: 'Tech',
    hotkey: 'F8',
    tier: 'folio',
    iconKey: 'icons/icon-tech',
  },
  colonies: {
    label: 'Overseas Colonies & Charters',
    folioTab: 'Colonies',
    short: 'Colony',
    hotkey: 'F10',
    tier: 'folio',
    iconKey: 'laws/law_compass',
    iconSheet: 'cards',
  },
  ledger: {
    label: 'Grand Atlas Ledger',
    folioTab: 'Grand Ledger',
    short: 'Stats',
    hotkey: 'F9',
    tier: 'folio',
    iconKey: 'icons/icon-ledger',
  },
  camp: {
    label: 'Landless Camp & Expeditions',
    folioTab: 'Camp',
    short: 'Camp',
    hotkey: 'F11',
    tier: 'side',
    iconKey: 'laws/law_compass',
    iconSheet: 'cards',
  },
};

const SIDE_POD_ORDER: readonly SideTab[] = ['state', 'war', 'journal', 'diplomacy', 'camp'];
const REALM_POD_ORDER: readonly RealmTab[] = ['market', 'trade', 'politics', 'tech', 'ledger', 'colonies'];
const FKEY_ORDER: readonly RailTab[] = ['state', 'war', 'journal', 'diplomacy', ...REALM_POD_ORDER, 'camp'];

const HOTKEY_MAP_MODES: Readonly<Record<string, ParadoxMapMode>> = {
  q: 'political',
  w: 'terrain',
  e: 'market',
  r: 'control',
  t: 'gdp',
  y: 'sol',
  u: 'ideology',
  i: 'resources',
  o: 'diplomatic',
  p: 'warfare',
};

const EMPTY_LAWS: readonly number[] = [];

const GlobeWarRoomSync = memo(function GlobeWarRoomSync({
  globeRef,
}: {
  globeRef: React.RefObject<GlobeController | null>;
}) {
  const mapReady = useStoreSlice((s) => s.mapReady);
  const countriesCompact = useStoreSlice((s) => s.snapshot?.countriesCompact ?? null);
  const warRoomView = useStoreSlice((s) => s.warRoomView);
  const occupiedStateIds = useStoreSlice((s) => s.snapshot?.occupiedStateIds ?? null);
  const playerCountryId = useStoreSlice((s) => s.snapshot?.country.countryId ?? -1);
  const playerGovLaw = useStoreSlice((s) => s.snapshot?.country.laws?.[0] ?? -1);
  const camps = useStoreSlice((s) => s.camps);
  const simYear = useStoreSlice((s) => s.clock.year);
  const simMonth = useStoreSlice((s) => s.clock.month);
  const simDay = useStoreSlice((s) => s.clock.day);
  const zoomRatio = useStoreSlice((s) => s.globeZoomRatio);
  const hoveredStateId = useStoreSlice((s) => s.hoveredStateId);
  const selectedStateId = useStoreSlice((s) => s.selectedStateId);
  const graph = useStoreSlice((s) => s.graph);
  useEffect(() => {
    if (!mapReady) return;
    globeRef.current?.setWarRoom(warRoomView, countriesCompact);
  }, [globeRef, mapReady, warRoomView, countriesCompact]);
  useEffect(() => {
    if (!mapReady) return;
    if (occupiedStateIds) {
      globeRef.current?.setOccupiedStates(occupiedStateIds);
    }
  }, [globeRef, mapReady, occupiedStateIds]);
  useEffect(() => {
    if (!mapReady) return;
    if (playerCountryId >= 0 && playerGovLaw >= 0) {
      globeRef.current?.setCountryGovernance(playerCountryId, playerGovLaw);
    }
  }, [globeRef, mapReady, playerCountryId, playerGovLaw]);
  useEffect(() => {
    if (!mapReady) return;
    globeRef.current?.setCamps?.(camps);
  }, [globeRef, mapReady, camps]);
  useEffect(() => {
    if (!mapReady) return;
    globeRef.current?.setSimDate?.(simYear, simMonth, simDay);
  }, [globeRef, mapReady, simYear, simMonth, simDay]);
  // Low-cadence (~3 Hz) environment hint feed to Web Audio bed (wind / surf / polar shimmer)
  useEffect(() => {
    const refId = hoveredStateId ?? selectedStateId;
    const st = refId !== null ? graph?.states[refId] : null;
    const timer = window.setInterval(() => {
      const env = globeRef.current?.getAudioBiomeHint?.();
      if (env) {
        updateAmbientEnv(env);
      } else {
        updateAmbientEnv({
          zoomRatio,
          lat: st?.lat ?? 42,
          overWater: refId === null,
        });
      }
    }, 340);
    return () => window.clearInterval(timer);
  }, [globeRef, zoomRatio, hoveredStateId, selectedStateId, graph]);
  return null;
});

const ActiveDrawerContainer = memo(function ActiveDrawerContainer() {
  const activeDrawer = useStoreSlice((s) => s.activeDrawer);
  const stateName = useStoreSlice((s) => s.stateInspector?.name ?? null);
  const stateOwner = useStoreSlice((s) => s.stateInspector?.ownerName ?? null);

  if (!activeDrawer) return null;

  const normalized: RailTab = activeDrawer === 'budget' ? 'market' : activeDrawer;
  const meta = DRAWER_META[normalized];
  let title = meta.label;
  let subtitle = '';
  let content: ReactNode = null;

  switch (normalized) {
    case 'state':
      title = stateName ?? 'Select a Province';
      subtitle = stateOwner ?? 'Click a province on the globe';
      content = <StateInspector />;
      break;
    case 'war':
      content = <WarRoomPanel />;
      break;
    case 'journal':
      content = <JournalPanel />;
      break;
    case 'market':
      content = <EconomyPanel />;
      break;
    case 'trade':
      content = <TradePanel />;
      break;
    case 'politics':
      content = <PoliticsPanel />;
      break;
    case 'diplomacy':
      content = <DiplomacyPanel />;
      break;
    case 'tech':
      content = <TechTreePanel />;
      break;
    case 'colonies':
      content = <ColoniesPanel />;
      break;
    case 'ledger':
      content = <LedgerPanel />;
      break;
    case 'camp':
      content = <CampPanel />;
      break;
  }

  // Tier 2: Full-Screen Realm Folio
  if (isFullScreenDrawer(normalized)) {
    return (
      <section className="fullscreen-folio" aria-label={meta.folioTab}>
        <header className="folio-header">
          <div className="folio-header-left">
            <span
              className="folio-header-icon"
              style={uiAtlasStyle(meta.iconSheet === 'cards' ? UI_ATLAS_CARDS : UI_ATLAS_RAIL, meta.iconKey, 32)}
              aria-hidden="true"
            />
            <h2 className="folio-title">{meta.folioTab}</h2>
          </div>

          <div className="folio-switcher" role="tablist" aria-label="Realm Screens">
            {REALM_POD_ORDER.map((tab) => {
              const m = DRAWER_META[tab];
              return (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={normalized === tab}
                  className={`folio-tab-btn ${normalized === tab ? 'active' : ''}`}
                  onClick={() => setActiveDrawer(tab, true)}
                >
                  <span>{m.folioTab}</span>
                  <span className="folio-tab-key">{m.hotkey}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            className="folio-return-btn folio-close-icon-btn"
            onClick={() => setActiveDrawer(null)}
            title="Close (Esc)"
            aria-label="Close"
          >
            <UiIcon name="close" size={14} />
          </button>
        </header>

        <div className="folio-body"><Suspense fallback={null}>{content}</Suspense></div>
      </section>
    );
  }

  // Tier 1: Compact Side Panel (Globe stays open beside it)
  const sideCls =
    normalized === 'war'
      ? 'side-war'
        : normalized === 'diplomacy'
          ? 'side-diplo'
          : normalized === 'journal'
            ? 'side-journal'
            : '';

  return (
    <aside className={`drawer-panel ${sideCls}`}>
      <div className="drawer-header">
        <div>
          <h2 className="drawer-title">{title}</h2>
          {subtitle && <div className="drawer-subtitle">{subtitle}</div>}
        </div>
        <button
          type="button"
          className="drawer-close"
          onClick={() => setActiveDrawer(null)}
          title="Collapse side panel (Esc)"
          aria-label="Close"
        >
          <UiIcon name="close" size={12} />
        </button>
      </div>
      <div className="drawer-body"><Suspense fallback={null}>{content}</Suspense></div>
    </aside>
  );
});

const LeftRail = memo(function LeftRail() {
  const activeDrawer = useStoreSlice((s) => s.activeDrawer);
  const warCount = useStoreSlice((s) => s.warRoomView?.activeWars.length ?? 0);
  const playCount = useStoreSlice(
    (s) => s.diplomacyView?.plays.filter((p) => p.active).length ?? 0,
  );
  const eventCount = useStoreSlice((s) => s.politicsView?.pendingEvents.length ?? 0);
  const journalCount = useStoreSlice(
    (s) =>
      (s.journalView?.entries.filter((e) => e.active && !e.completed).length ?? 0) +
      (s.journalView?.brewingCrises?.length ?? 0),
  );

  const badgeFor = (tab: RailTab): number => {
    if (tab === 'war') return warCount;
    if (tab === 'diplomacy') return playCount;
    if (tab === 'politics') return eventCount;
    if (tab === 'journal') return journalCount;
    return 0;
  };

  const renderBtn = (tab: RailTab) => {
    const meta = DRAWER_META[tab];
    const badge = badgeFor(tab);
    const isActive =
      activeDrawer === tab || (tab === 'market' && activeDrawer === 'budget');
    const tierHint = meta.tier === 'folio' ? 'Full Screen' : 'Map Drawer';
    return (
      <button
        key={tab}
        type="button"
        className={`rail-btn ${isActive ? 'active' : ''}`}
        onClick={() => setActiveDrawer(tab)}
        title={`${meta.label} (${meta.hotkey}) · ${tierHint}`}
      >
        {meta.tier === 'folio' && badge === 0 && <CornerExpandPip />}
        <span className="rail-icon-socket">
          <span
            className="rail-icon-img"
            style={uiAtlasStyle(meta.iconSheet === 'cards' ? UI_ATLAS_CARDS : UI_ATLAS_RAIL, meta.iconKey, 40)}
            aria-hidden="true"
          />
        </span>
        <span>{meta.short}</span>
        {badge > 0 && <span className="rail-badge">{badge}</span>}
      </button>
    );
  };

  return (
    <nav className="left-rail-stack" aria-label="Primary navigation">
      {/* Pod 1: MAP (Map Drawers alongside live globe) */}
      <div className="rail-pod" aria-label="Map drawers">
        <div className="rail-pod-head" title="Map Drawers — globe stays visible">
          <SidePanelPodIcon />
          <span>MAP</span>
        </div>
        {SIDE_POD_ORDER.map(renderBtn)}
      </div>

      {/* Pod 2: REALM (Full-Screen Screens) */}
      <div className="rail-pod rail-pod-realm" aria-label="Realm management screens">
        <div className="rail-pod-head" title="Full-Screen Realm Screens">
          <FullScreenPodIcon />
          <span>REALM</span>
        </div>
        {REALM_POD_ORDER.map(renderBtn)}
      </div>
    </nav>
  );
});

const ToastStack = memo(function ToastStack() {
  const toasts = useStoreSlice((s) => s.toasts);
  if (toasts.length === 0) return null;
  return (
    <div className="toast-bar">
      {toasts.map((t) => (
        <div key={t.id} className={`toast-item ${t.severity}`}>
          {t.text}
        </div>
      ))}
    </div>
  );
});

const LoadingOverlay = memo(function LoadingOverlay() {
  const ready = useStoreSlice((s) => s.ready);
  const mapLoadRequested = useStoreSlice((s) => s.mapLoadRequested);
  const mapReady = useStoreSlice((s) => s.mapReady);
  const status = useStoreSlice((s) => s.loadingStatus);
  const error = useStoreSlice((s) => s.error);

  const loadingMap = mapLoadRequested && !mapReady;
  if (ready && !loadingMap) return null;

  return (
    <div className="atlas-loading">
      <img
        src={`${import.meta.env.BASE_URL}assets/ui/meridian-emblem.webp`}
        alt=""
        width={64}
        height={64}
        style={{ width: 64, height: 64, marginBottom: 10, filter: 'drop-shadow(0 6px 14px rgba(0,0,0,0.55))' }}
      />
      <div className="atlas-loading-title">Meridian 1667</div>
      {error ? (
        <div className="neg atlas-loading-error">
          {error}
        </div>
      ) : (
        <>
          <div className="atlas-spinner" />
          <div className="atlas-loading-sub">
            {ready && loadingMap ? 'Building 3D Eurasian Atlas & Terrain…' : status}
          </div>
        </>
      )}
    </div>
  );
});

export function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const globeRef = useRef<GlobeController | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [ministersOpen, setMinistersOpen] = useState(false);
  const ministersOpenRef = useRef(false);
  ministersOpenRef.current = ministersOpen;
  const menuOpenRef = useRef(false);
  menuOpenRef.current = menuOpen;

  const selectedStateId = useStoreSlice((s) => s.selectedStateId);
  const playerCountryId = useStoreSlice((s) => s.playerCountryId);
  const inLobby = useStoreSlice((s) => s.inLobby);
  const mapLoadRequested = useStoreSlice((s) => s.mapLoadRequested);
  const atmosphereMode = useStoreSlice((s) => s.atmosphereMode);
  const graphicsQuality = useStoreSlice((s) => s.graphicsQuality);
  const year = useStoreSlice((s) => s.clock.year);
  const resolvedAtmo = useStoreSlice((s) => resolveAtmosphere(s.atmosphereMode, s.clock.month));
  const techLevel = useStoreSlice((s) => s.snapshot?.country.techLevel ?? 0);
  const { activeSkin, flagForm } = useStoreSlice((s) => {
    const c = s.snapshot?.country;
    const laws = c?.laws ?? EMPTY_LAWS;
    const tu = s.politicsView?.igs.find((ig) => ig.igId === 2);
    const skin =
      s.skinOverride === 'auto'
        ? resolveAtlasSkin(s.clock.year, c?.techLevel ?? 0, laws, !!tu?.inGovernment, tu?.clout ?? 0)
        : s.skinOverride;
    return { activeSkin: skin, flagForm: resolveFlagForm(skin, s.clock.year, laws) };
  });

  const openGameMenu = useCallback(() => {
    const snap = getStoreSnapshot();
    if (!snap.clock.paused) {
      setSpeed(snap.clock.speed, true);
    }
    setMenuOpen(true);
  }, []);

  const closeGameMenu = useCallback(() => {
    setMenuOpen(false);
  }, []);

  const openMinisters = useCallback(() => setMinistersOpen(true), []);
  const closeMinisters = useCallback(() => setMinistersOpen(false), []);
  const handleFocusEurope = useCallback(() => globeRef.current?.focusEurope(), []);
  const handleFocusGlobe = useCallback(() => globeRef.current?.focusGlobe(), []);
  const handleMinistersMaskChange = useCallback((mask: number) => {
    sendCommand({
      op: 36 as CommandOpcode,
      countryId: getStoreSnapshot().playerCountryId,
      mask,
    } as unknown as Parameters<typeof sendCommand>[0]);
  }, []);

  useEffect(() => {
    if (inLobby) setMenuOpen(false);
  }, [inLobby]);

  // Defer WebGL2 map bundle download & initialization until the player clicks Play (or Pick on 3D Globe).
  useEffect(() => {
    if (!mapLoadRequested) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    let cancelled = false;
    let activeController: GlobeController | null = null;

    setMapReady(false);
    void import('./map/index.ts').then(({ GlobeController: GlobeControllerCtor }) => {
      if (cancelled) return;
      const initialSnap = getStoreSnapshot();
      const controller = new GlobeControllerCtor(canvas, {
        mapBaseUrl: `${BASE_URL}maps`,
        initialMode: initialSnap.globeMode,
        initialBookmark: initialSnap.bookmark,
        onSelectLocation: (locId, stateId) => {
          const loc = locId !== null ? controller.getLocationMeta(locId) : null;
          setSelectedLocation(loc, stateId);
        },
        onHoverLocation: (locId, stateId) => {
          const loc = locId !== null ? controller.getLocationMeta(locId) : null;
          setHoveredLocation(loc, stateId);
        },
        onFps: (fps) => {
          setGlobeFps(fps);
        },
        onReady: () => {
          if (cancelled) return;
          const cur = getStoreSnapshot();
          if (cur.selectedStateId !== null) {
            controller.setSelectedState(cur.selectedStateId);
            controller.flyToState(cur.selectedStateId);
          }
          setMapReady(true);
        },
        ...({
          onTelemetry: (info: { fps: number; zoomRatio: number; zoomStage: 1 | 2 | 3 }) => {
            setGlobeTelemetry(info.fps, info.zoomRatio, info.zoomStage);
          },
        } as Record<string, unknown>),
        onLensClickState: (stateId: number) => {
          const snap = getStoreSnapshot();
          if (snap.activeLens === 'build') {
            sendCommand({
              op: CommandOpcode.Build,
              countryId: snap.playerCountryId,
              stateId,
              buildingId: snap.lensBuildingId,
              levels: 1,
            });
            const bName = BUILDINGS[snap.lensBuildingId]?.name ?? 'Building';
            const sName = snap.graph?.states[stateId]?.name ?? `State ${stateId}`;
            pushToast(`Queued ${bName} in ${sName}`);
          }
        },
      });
      activeController = controller;
      globeRef.current = controller;
      controller.setPlayerCountry(initialSnap.playerCountryId);
      controller.setAtmosphereMode(initialSnap.atmosphereMode);
      controller.setGraphicsQuality(initialSnap.graphicsQuality);
      const initTech = initialSnap.snapshot?.country.techLevel ?? 0;
      const initYear = initialSnap.clock.year;
      controller.setEraContext(initTech, initYear);
      if (initialSnap.selectedStateId !== null) {
        controller.setSelectedState(initialSnap.selectedStateId);
      }

      registerGlobeBufferListener((buffers) => {
        const dev = (buffers as { stateDevelopment?: Float32Array }).stateDevelopment;
        (
          controller.setData as (
            o: Int32Array,
            m: Float32Array,
            a?: Float32Array | null,
            c?: number,
            d?: Float32Array | null,
          ) => void
        )(
          buffers.stateOwners,
          buffers.stateMetric,
          buffers.activeArcs,
          buffers.activeArcs ? Math.floor(buffers.activeArcs.length / 6) : 0,
          dev ?? null,
        );
      });

      registerGlobeModeListener((mode) => {
        controller.setMapMode(mode);
      });

      registerGlobeLensListener((scores, eligible, active, label) => {
        controller.setLensOverlay(scores, eligible, active, label);
      });

      registerGlobeFlyListener((stateId, zoomScale) => {
        controller.flyToState(stateId, zoomScale);
      });

      registerGlobeVfxListener((stateId, kind, label) => {
        controller.emitMapVfx(stateId, kind, label);
      });

      registerGlobeRailListener((edges) => {
        controller.setRailEdges(edges);
      });

      registerGlobeBookmarkListener((bm: BookmarkId) => {
        controller.setBookmark(bm);
      });

      void controller.init();
    });

    return () => {
      cancelled = true;
      registerGlobeBufferListener(null);
      registerGlobeModeListener(null);
      registerGlobeLensListener(null);
      registerGlobeFlyListener(null);
      registerGlobeVfxListener(null);
      registerGlobeRailListener(null);
      registerGlobeBookmarkListener(null);
      activeController?.destroy();
      activeController = null;
      globeRef.current = null;
      setMapReady(false);
    };
  }, [mapLoadRequested]);

  useEffect(() => {
    globeRef.current?.setSelectedState(selectedStateId);
  }, [selectedStateId]);

  useEffect(() => {
    globeRef.current?.setPlayerCountry(playerCountryId);
  }, [playerCountryId]);

  useEffect(() => {
    const c = globeRef.current as unknown as {
      setEraContext?: (tech: number, yr: number) => void;
    } | null;
    c?.setEraContext?.(techLevel, year);
  }, [techLevel, year]);

  useEffect(() => {
    const c = globeRef.current as unknown as {
      setAtmosphereMode?: (m: AtmosphereMode) => void;
    } | null;
    c?.setAtmosphereMode?.(atmosphereMode);
  }, [atmosphereMode]);

  useEffect(() => {
    const c = globeRef.current as unknown as {
      setGraphicsQuality?: (q: GraphicsQuality) => void;
    } | null;
    c?.setGraphicsQuality?.(graphicsQuality);
  }, [graphicsQuality]);

  useEffect(() => {
    void bootGameEngine();
    return () => {
      disposeGameEngine();
    };
  }, []);

  // Full Paradox Keyboard Shortcuts: Space, 1-5, F1-F8 (exact Pod order), Q..P, Esc
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA')
      ) {
        return;
      }
      if (e.key === '`' || (e.shiftKey && (e.key === 'D' || e.key === 'd'))) {
        e.preventDefault();
        toggleDebugOverlay();
        return;
      }
      const snap = getStoreSnapshot();
      if (snap.inLobby) return;

      if (e.key === 'Escape') {
        e.preventDefault();
        const hasBlockingEvent =
          Boolean(snap.activeEvent) ||
          Boolean(document.querySelector('.event-modal-backdrop')) ||
          Boolean(
            snap.politicsView?.pendingEvents?.some(
              (ev) => !snap.dismissedEventIds.has(ev.eventId),
            ),
          );
        if (ministersOpenRef.current) {
          setMinistersOpen(false);
        } else if (menuOpenRef.current) {
          setMenuOpen(false);
        } else if (hasBlockingEvent) {
          // Decision EventModal stays in focus; never close background drawers or pop pause menu
          return;
        } else if (snap.activeGoodModalId !== null) {
          closeGoodDetail();
        } else if (snap.worldNewsOpen) {
          toggleWorldNewsDrawer(false);
        } else if (snap.entityRefStack.length > 0) {
          popEntityRef();
        } else if (snap.activeLens !== 'none') {
          clearLens();
        } else if (snap.activeDrawer !== null) {
          setActiveDrawer(null);
        } else {
          openGameMenu();
        }
        return;
      }

      if (e.key === 'Tab') {
        e.preventDefault();
        const hasBlockingEvent =
          Boolean(snap.activeEvent) ||
          Boolean(document.querySelector('.event-modal-backdrop')) ||
          Boolean(
            snap.politicsView?.pendingEvents?.some(
              (ev) => !snap.dismissedEventIds.has(ev.eventId),
            ),
          );
        if (hasBlockingEvent) return;
        if (menuOpenRef.current) {
          setMenuOpen(false);
        } else {
          openGameMenu();
        }
        return;
      }

      if (menuOpenRef.current || ministersOpenRef.current) return;

      if (e.code === 'Space') {
        e.preventDefault();
        togglePause();
      } else if (e.key === '1') {
        setSpeed(1, false);
      } else if (e.key === '2') {
        setSpeed(2, false);
      } else if (e.key === '3') {
        setSpeed(3, false);
      } else if (e.key === '4' || e.key === '5') {
        setSpeed(5, false);
      } else if (/^F([1-9]|10|11)$/.test(e.key)) {
        const idx = Number(e.key.slice(1)) - 1;
        if (idx >= 0 && idx < FKEY_ORDER.length) {
          e.preventDefault();
          const targetTab: DrawerTab = FKEY_ORDER[idx];
          setActiveDrawer(targetTab);
        }
      } else {
        const lower = e.key.toLowerCase();
        const mode = HOTKEY_MAP_MODES[lower];
        if (mode && !e.metaKey && !e.ctrlKey && !e.altKey) {
          if (snap.activeLens !== 'none') clearLens();
          if (isFullScreenDrawer(snap.activeDrawer)) setActiveDrawer(null);
          setGlobeMapMode(mode);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [openGameMenu]);

  return (
    <div
      className="atlas-shell"
      data-skin={activeSkin}
      data-flag-form={flagForm}
      data-atmo={resolvedAtmo}
    >
      <GlobeCanvasLayer canvasRef={canvasRef} />
      <GlobeWarRoomSync globeRef={globeRef} />
      {inLobby ? (
        <LobbyScreen />
      ) : (
        <>
          <TopBar
            activeSkin={activeSkin}
            flagForm={flagForm}
            onOpenMenu={openGameMenu}
            onOpenMinisters={openMinisters}
          />
          <AlertBar />
          <LeftRail />
          <ActiveDrawerContainer />
          <BuildLensSidebar />
          <TradeLensSidebar />
          <div className="right-hud-stack">
            <ConstructionQueueWidget />
            <Outliner />
          </div>
          <ToastStack />
          <ChronicleToastStack />
          <WorldChronicleDrawer />
          <LensBar
            onFocusEurope={handleFocusEurope}
            onFocusGlobe={handleFocusGlobe}
            onFocusRegion={(lon, lat, scale) => {
              const ctrl = globeRef.current as
                | (GlobeController & {
                    flyToZoomRatio?: (lon: number, lat: number, zoomRatio?: number) => void;
                  })
                | null;
              if (ctrl?.flyToZoomRatio) {
                ctrl.flyToZoomRatio(lon, lat, scale ?? 2);
              } else {
                ctrl?.flyTo(lon, lat);
              }
            }}
          />
          <Suspense fallback={null}>
            <EventModal />
            <EntityInspectorModal />
            <GoodsModal />
            <GameMenuModal open={menuOpen} onClose={closeGameMenu} activeSkin={activeSkin} />
            <MinisterDelegationModal
              open={ministersOpen}
              onClose={closeMinisters}
              onMaskChange={handleMinistersMaskChange}
            />
          </Suspense>
        </>
      )}
      <MapHoverTooltip />
      <DebugOverlay activeSkin={activeSkin} flagForm={flagForm} />
      <LoadingOverlay />
    </div>
  );
}
