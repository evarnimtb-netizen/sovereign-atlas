import { geoInterpolate, type GeoProjection } from 'd3-geo';
import type { LineString } from 'geojson';
import type {
  EuropeGraphData,
  EuropeLocationsData,
  GraphEdge,
  LocationNode,
  StateNode,
} from '../types/map.ts';
import type { BookmarkId, MapMode, WarRoomView } from '../types/sim.ts';
import type { CampView } from '../types/worldLife.ts';
import { ArmyRenderer, type CompactCountryMilitary } from './armyRenderer.ts';
import { CampRenderer } from './campRenderer.ts';
import { GlobeAmbient, type AmbientCitySource } from './globeAmbient.ts';
import { GOODS } from '../data/goods.ts';
import {
  getBookmarkCountries,
  getBookmarkEndowments,
  resolveStateOwnerKey,
} from '../data/scenario1836.ts';
import {
  buildCurvedRealmLabels,
  drawCurvedRealmLabels,
  type CollisionDisc,
  type CurvedRealmLabel,
} from './curvedLabels.ts';
import {
  buildWaterLabels,
  drawWaterLabels,
  type BakedWaterLabel,
} from './waterLabels.ts';
import { CityRenderer } from './cityRenderer.ts';
import { CountrysideRenderer } from './countrysideRenderer.ts';
import { GlobeCamera } from './globeCamera.ts';
import { RiverRenderer } from './riverRenderer.ts';
import { TransportRenderer, type BakedRoadCorridor } from './transportRenderer.ts';
import {
  computeInitialMetric,
  getCountryById,
  getCountryIdByKey,
  getCountryRgbTuple,
  getStateFillRgb,
  normalizeMapMode,
  sampleLensRoiColor,
  setActiveBookmarkCountries,
  type GlobeMapMode,
} from './mapModes.ts';
import {
  GRAPHICS_QUALITY_META,
  loadGraphicsQuality,
  type GraphicsQuality,
} from './graphicsQuality.ts';
import {
  LocationPickBuffer,
  parseEgmMesh,
  parseTerrainPackAsync,
  parseWcmMesh,
  type TerrainPackData,
} from './pickBuffer.ts';
import { WebGLGlobe, type WebGLRenderParams } from './webglGlobe.ts';
import {
  isUnownedCountryId,
  mergeRegionPacks,
  type RegionGraphData,
  type RegionPackId,
  type RegionPackInput,
} from './worldMerge.ts';
import { resolveVerifiedRealCityCoord } from './realCityCoords.ts';
import { getStoreSnapshot } from '../store/gameStore.ts';

const DAYS_BEFORE_MONTH = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334] as const;

function computeSeasonPhaseFromDate(month: number, day: number): number {
  const m = Math.max(1, Math.min(12, Math.floor(month || 1)));
  const d = Math.max(1, Math.min(31, Math.floor(day || 1)));
  return ((DAYS_BEFORE_MONTH[m - 1] + (d - 1)) % 365) / 365;
}

interface PrecomputedArc {
  fromId: number;
  toId: number;
  volume: number;
  kind: number; // 0 = trade route, 1 = re-export, 2 = blockade / theater
  goodId: number; // -1 if unknown / legacy stride 3 or 4
  profit: number;
  tariffPaid: number;
  pairOffset: number; // signed perpendicular offset for parallel routes sharing endpoints
  line: LineString;
  // Updated each rendered frame for exact pill/curve hover hit-testing
  screenMidX: number;
  screenMidY: number;
  screenStartX: number;
  screenStartY: number;
  screenEndX: number;
  screenEndY: number;
  screenCtrlX: number;
  screenCtrlY: number;
  pillRect: [number, number, number, number] | null; // [x, y, w, h]
  visibleOnScreen: boolean;
}

interface LabelCandidate {
  text: string;
  subText?: string;
  x: number;
  y: number;
  priority: number;
  kind: 'capital' | 'majorCity' | 'selected' | 'subLoc';
  alpha: number;
  color?: string;
  isCityState?: boolean;
}

const DEG2RAD = Math.PI / 180;

function hexToRgbTuple(hex: string): [number, number, number] {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** Raw normalized land elevation `elev = max(0, h - seaNorm)` in [0..1] from ETM1. */
function sampleTerrainRawElevFromPack(
  terrain: TerrainPackData,
  lon: number,
  lat: number,
): number {
  const lonSpan = terrain.maxLon - terrain.minLon;
  const latSpan = terrain.maxLat - terrain.minLat;
  if (lonSpan <= 0 || latSpan <= 0) return 0;
  if (
    lon < terrain.minLon ||
    lon > terrain.maxLon ||
    lat < terrain.minLat ||
    lat > terrain.maxLat
  ) {
    return 0;
  }
  const u = Math.max(0, Math.min(1, (lon - terrain.minLon) / lonSpan));
  const v = Math.max(0, Math.min(1, (terrain.maxLat - lat) / latSpan));
  const px = Math.min(terrain.width - 1, Math.max(0, Math.floor(u * (terrain.width - 1))));
  const py = Math.min(terrain.height - 1, Math.max(0, Math.floor(v * (terrain.height - 1))));
  const h = terrain.rgba[(py * terrain.width + px) * 4] / 255;
  return Math.max(0, h - terrain.seaLevel / 255);
}

/** Exact CPU bilinear mirror of LOCATIONS_VS elevation factor: pow(elev, 0.92) * coastGate. */
function sampleTerrainElevFactorFromPack(
  terrain: TerrainPackData,
  lon: number,
  lat: number,
): number {
  const lonSpan = terrain.maxLon - terrain.minLon;
  const latSpan = terrain.maxLat - terrain.minLat;
  if (lonSpan <= 0 || latSpan <= 0) return 0;
  if (
    lon < terrain.minLon ||
    lon > terrain.maxLon ||
    lat < terrain.minLat ||
    lat > terrain.maxLat
  ) {
    return 0;
  }

  const u = Math.max(0, Math.min(1, (lon - terrain.minLon) / lonSpan));
  const v = Math.max(0, Math.min(1, (terrain.maxLat - lat) / latSpan));
  const fx = u * (terrain.width - 1);
  const fy = v * (terrain.height - 1);
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const x1 = Math.min(terrain.width - 1, x0 + 1);
  const y1 = Math.min(terrain.height - 1, y0 + 1);
  const tx = fx - x0;
  const ty = fy - y0;

  const rgba = terrain.rgba;
  const w = terrain.width;
  const h00 = rgba[(y0 * w + x0) * 4];
  const h10 = rgba[(y0 * w + x1) * 4];
  const h01 = rgba[(y1 * w + x0) * 4];
  const h11 = rgba[(y1 * w + x1) * 4];
  const h0 = h00 + (h10 - h00) * tx;
  const h1 = h01 + (h11 - h01) * tx;
  const h = (h0 + (h1 - h0) * ty) / 255;
  const seaNorm = terrain.seaLevel / 255;
  const elev = Math.max(0, h - seaNorm);
  if (elev <= 0.02) return 0;
  const coastGate = smoothstep(0.02, 0.14, elev);
  return Math.pow(Math.min(elev, 0.88), 0.86) * coastGate;
}

function sampleTerrainIsOcean(
  terrain: TerrainPackData,
  lon: number,
  lat: number,
): boolean | null {
  if (
    lon < terrain.minLon ||
    lon > terrain.maxLon ||
    lat < terrain.minLat ||
    lat > terrain.maxLat
  ) {
    return null;
  }
  const lonSpan = terrain.maxLon - terrain.minLon;
  const latSpan = terrain.maxLat - terrain.minLat;
  if (lonSpan <= 0 || latSpan <= 0) return null;
  const px = Math.min(
    terrain.width - 1,
    Math.max(0, Math.floor(((lon - terrain.minLon) / lonSpan) * terrain.width)),
  );
  const py = Math.min(
    terrain.height - 1,
    Math.max(0, Math.floor(((terrain.maxLat - lat) / latSpan) * terrain.height)),
  );
  const idx = (py * terrain.width + px) * 4;
  return terrain.rgba[idx] <= terrain.seaLevel;
}

function buildArcLine(
  from: StateNode,
  to: StateNode,
  fromAnchor?: { lon: number; lat: number } | null,
  toAnchor?: { lon: number; lat: number } | null,
): LineString {
  const fromLon = fromAnchor ? fromAnchor.lon : from.lon;
  const fromLat = fromAnchor ? fromAnchor.lat : from.lat;
  const toLon = toAnchor ? toAnchor.lon : to.lon;
  const toLat = toAnchor ? toAnchor.lat : to.lat;
  const interp = geoInterpolate([fromLon, fromLat], [toLon, toLat]);
  const coords: Array<[number, number]> = [];
  const dx = from.centroid3d[0] - to.centroid3d[0];
  const dy = from.centroid3d[1] - to.centroid3d[1];
  const dz = from.centroid3d[2] - to.centroid3d[2];
  const chord = Math.sqrt(dx * dx + dy * dy + dz * dz);
  const steps = Math.max(6, Math.min(24, Math.round(chord * 34)));
  for (let i = 0; i <= steps; i++) {
    const pt = interp(i / steps);
    coords.push([pt[0], pt[1]]);
  }
  return { type: 'LineString', coordinates: coords };
}

function drawGoldStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
): void {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = -Math.PI * 0.5 + (i * Math.PI) / 5;
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = '#f2c96b';
  ctx.fill();
  ctx.strokeStyle = '#1c140e';
  ctx.lineWidth = 1.25;
  ctx.stroke();
}

export interface GlobeTelemetry {
  fps: number;
  zoomRatio: number;
  zoomStage: 1 | 2 | 3;
}

export interface AudioBiomeHint {
  zoomRatio: number;
  lat: number;
  overWater: boolean;
}

export type AtmosphereMode = 'auto' | 'day' | 'dusk' | 'night';

export interface GlobeRendererCallbacks {
  onSelectState?: (stateId: number | null) => void;
  onHoverState?: (stateId: number | null) => void;
  onSelectLocation?: (locId: number | null, stateId: number | null) => void;
  onHoverLocation?: (locId: number | null, stateId: number | null) => void;
  onLensClickState?: (stateId: number) => void;
  onFps?: (fps: number) => void;
  onTelemetry?: (info: GlobeTelemetry) => void;
  onReady?: () => void;
}

export interface GlobeRendererOptions extends GlobeRendererCallbacks {
  mapBaseUrl?: string;
  initialMode?: GlobeMapMode | MapMode;
  initialBookmark?: BookmarkId;
}

/**
 * v5 Hybrid WebGL2 + Living World Transparent Canvas 2D Overlay Globe Renderer:
 *  - Bottom WebGL2 `<canvas>`: Imperator: Rome / Victoria 3 dual-zoom Float64 relief globe
 *    (`europe-terrain.bin` ETM1 + `world-terrain.bin` WTM1 + `europe-globe-mesh.bin` EGM3)
 *    with colored inner-border ribbons & crisp espresso frontiers.
 *  - Top transparent Canvas 2D overlay: navigable rivers, built railway tracks,
 *    player top-10 trade/war arcs (strictly gated to Market/War), Gold Capital Stars,
 *    City-State harbor diamonds, HUGE curved Paradox serif country names, and crisp labels.
 */
export class GlobeRenderer {
  private readonly overlayCanvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private glCanvas: HTMLCanvasElement | null = null;
  private glGlobe: WebGLGlobe | null = null;
  private folkloreImgs: Partial<Record<'serpent' | 'galleon' | 'compass' | 'whale', HTMLImageElement>> = {};
  private folkloreLoaded = false;
  private readonly camera: GlobeCamera;
  private readonly dioramaProjection: GeoProjection;
  private readonly projectLonLatFn: (lon: number, lat: number) => [number, number] | null;
  private readonly elevationBoostFn: (lon: number, lat: number) => number;
  private readonly callbacks: GlobeRendererCallbacks;
  private readonly mapBaseUrl: string;

  private europeTerrain: TerrainPackData | null = null;
  private asiaTerrain: TerrainPackData | null = null;
  private worldTerrain: TerrainPackData | null = null;
  private extraTerrains: TerrainPackData[] = [];
  private lastUploadedCityVersion = -1;
  private lastUploadedRoadVersion = -1;
  private lastRailEdgesSig = '';
  private countryGovernanceOverrides: Map<number, number> = new Map();

  private dpr = 1;
  private cssWidth = 1280;
  private cssHeight = 720;

  // Map data
  private stateNodes: StateNode[] = [];
  private graphEdges: GraphEdge[] = [];
  private stateCentroids: Array<[number, number, number]> = [];
  private stateById: Map<number, StateNode> = new Map();
  private locations: LocationNode[] = [];
  private locationById: Map<number, LocationNode> = new Map();
  private riverRenderer: RiverRenderer | null = null;
  private countrysideRenderer: CountrysideRenderer | null = null;
  private transportRenderer: TransportRenderer | null = null;
  private cityRenderer: CityRenderer | null = null;
  private armyRenderer: ArmyRenderer | null = null;
  private campRenderer: CampRenderer | null = null;
  private readonly globeAmbient = new GlobeAmbient();
  private oceanProbeFn: ((lon: number, lat: number) => boolean) | null = null;
  private pendingCamps: readonly CampView[] = [];
  private explicitSimDatePhase: number | null = null;
  private pendingWarRoom: WarRoomView | null = null;
  private pendingCountriesMilitary: readonly CompactCountryMilitary[] | null = null;
  private cityStateIds: number[] = [];
  private capitalStateIds: Set<number> = new Set();
  private curvedRealmLabels: CurvedRealmLabel[] = [];
  private waterLabels: BakedWaterLabel[] = buildWaterLabels();

  // Pre-allocated 24-slot VFX ring buffer for build pulses, milestones, crisis rings & floating deltas
  private readonly vfxRing: Array<{
    active: boolean;
    stateId: number;
    kind: 'build' | 'law' | 'tech' | 'milestone' | 'relief' | 'crisis';
    label: string;
    startMs: number;
    durationMs: number;
  }> = Array.from({ length: 24 }, () => ({
    active: false,
    stateId: -1,
    kind: 'build',
    label: '',
    startMs: 0,
    durationMs: 2200,
  }));
  private vfxCursor = 0;

  // Era & development context for Victoria 3 procedural cities
  private activeBookmark: BookmarkId = '1667';
  private lastStateDevelopment: Float32Array | null = null;
  private cachedDevThreshold = 2.6;
  private cachedDevThresholdDirty = true;
  private lastDevSyncYear = -1;
  private techLevel = 0;
  private simYear = 1667;
  private atmosphereMode: AtmosphereMode = 'day';
  private graphicsQuality: GraphicsQuality = loadGraphicsQuality();
  private currentAtmoPhase = 0;
  private targetAtmoPhase = 0;
  private lastEmittedZoomStage: 1 | 2 | 3 = 1;
  private lastMeasuredFps = 60;
  private avgFrameMs = 16.6;
  private readonly labelWidthCache = new Map<string, number>();
  private readonly perfTelemetry: {
    avgFrameMs: number;
    fps: number;
    shadowSkipped: number;
    shadowDrawn: number;
    drawCalls: number;
    forestInstances: number;
    cityInstances: number;
    terrainMatSize?: number;
    iblSource?: string;
    glbLoadedCount?: number;
    neuralNraoCount?: number;
    seasonPhase?: number;
    dpr?: number;
    zoomRatio?: number;
    quality?: GraphicsQuality;
  } = {
    avgFrameMs: 16.6,
    fps: 60,
    shadowSkipped: 0,
    shadowDrawn: 0,
    drawCalls: 0,
    forestInstances: 0,
    cityInstances: 0,
  };
  private readonly markerObstacles: CollisionDisc[] = [];
  private readonly markerObstaclePool: CollisionDisc[] = [];
  private readonly labelCandidates: LabelCandidate[] = [];
  private readonly labelCandidatePool: LabelCandidate[] = [];
  private readonly labelPlacedX1: number[] = [];
  private readonly labelPlacedY1: number[] = [];
  private readonly labelPlacedX2: number[] = [];
  private readonly labelPlacedY2: number[] = [];
  private readonly glRenderParams: WebGLRenderParams = {
    width: 1280,
    height: 720,
    dpr: 1,
    lonDeg: 12,
    latDeg: 49,
    scale: 1,
    zoomRatio: 1,
    hoveredLocId: null,
    selectedLocId: null,
    hoveredStateId: null,
    selectedStateId: null,
    hoveredCountryId: -1,
    mapStyle: 0,
    tiltRad: 0,
    yawRad: 0,
    perspFocalPx: 2000,
    animTimeSec: 0,
    dayNightPhase: 0,
    seasonPhase: 0,
  };
  private currentSeasonPhase = 0;
  private targetSeasonPhase = 0;
  private manualSeasonPhase: number | null = null;
  private startTimeMs = performance.now();

  // Static Europe-cropped 2048×2048 Location picker
  private picker: LocationPickBuffer | null = null;

  // Simulation state fed by worker
  private mode: GlobeMapMode = 'political';
  private playerCountryId: number | null = null;
  private owners: Int32Array = new Int32Array(0);
  private ownersKeyHash = 0;
  private metrics: Float32Array = new Float32Array(0);
  private metricMin = 0;
  private metricMax = 1;
  private modeMetricsCache: Map<
    GlobeMapMode,
    { values: Float32Array; min: number; max: number }
  > = new Map();
  private paletteRgb: Uint8Array = new Uint8Array(0);
  private paletteMeta: Uint8Array = new Uint8Array(0);
  private occupiedStateSet: Set<number> = new Set();

  // Great-circle animated arcs & built railway tracks
  private activeArcs: PrecomputedArc[] = [];
  private railLines: LineString[] = [];
  private arcGeomCache: Map<number, LineString> = new Map();
  private arcPhase = 0;

  // Live Action Lens overlay
  private lensActive = false;
  private lensScores: Float32Array | null = null;
  private lensEligible: Uint8Array | null = null;
  private lensLabel = '';
  private lensMin = 0;
  private lensMax = 1;

  // Interaction state
  private hoveredLocId: number | null = null;
  private selectedLocId: number | null = null;
  private hoveredStateId: number | null = null;
  private selectedStateId: number | null = null;
  private hoveredArcRef: PrecomputedArc | null = null;
  private lastVisibleArcs: PrecomputedArc[] = [];
  private activePointerId: number | null = null;
  private dragMode: 'none' | 'pan' | 'orbit' = 'none';
  private lastRightUpMs = 0;
  private suppressNextContextMenu = false;
  private pointerDownX = 0;
  private pointerDownY = 0;
  private pointerLastX = 0;
  private pointerLastY = 0;
  private pointerLastTime = 0;
  private pointerMovedDist = 0;
  private hoverRafPending = false;
  private lastHoverX = -1;
  private lastHoverY = -1;
  private lastCameraHoverSyncMs = 0;

  // Render loop & FPS tracking
  private rafId: number | null = null;
  private inFrame = false;
  private pendingFollowup = false;
  private autoDprScale = 1.0;
  private emaDtMs = 16.67;
  private slowFrameStreak = 0;
  private fastFrameStreak = 0;
  private lastFrameTime = 0;
  private lastIdleDrawMs = 0;
  private fpsFrames = 0;
  private fpsAccumMs = 0;
  private lastFpsEmitMs = 0;
  private sceneDirty = true;
  private destroyed = false;
  private ready = false;
  private resizeObserver: ResizeObserver | null = null;

  constructor(canvas: HTMLCanvasElement, options: GlobeRendererOptions = {}) {
    this.overlayCanvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) {
      throw new Error('Could not acquire 2D overlay context for GlobeRenderer');
    }
    this.ctx = ctx;
    this.callbacks = options;
    this.mapBaseUrl = (options.mapBaseUrl ?? `${import.meta.env.BASE_URL ?? '/'}maps`).replace(/\/+$/, '');
    this.mode = options.initialMode ? normalizeMapMode(options.initialMode) : 'political';
    if (options.initialBookmark) {
      this.activeBookmark = options.initialBookmark;
      this.simYear = options.initialBookmark === '1836' ? 1836 : 1667;
      this.techLevel = options.initialBookmark === '1836' ? 2 : 0;
      setActiveBookmarkCountries(options.initialBookmark);
    }

    this.mountWebGLSibling();

    this.camera = new GlobeCamera(1280, 720);
    this.elevationBoostFn = (lon: number, lat: number) => this.sampleTerrainRadialBoost(lon, lat);
    this.projectLonLatFn = (lon: number, lat: number) =>
      this.camera.projectLonLat(lon, lat, this.sampleTerrainRadialBoost(lon, lat));
    // Reusable zero-GC elevation-locked tilted diorama GeoProjection adapter
    const adapter = ((pt: [number, number]) =>
      this.projectLonLatFn(pt[0], pt[1])) as unknown as GeoProjection;
    adapter.scale = (() => this.camera.getScale()) as unknown as GeoProjection['scale'];
    adapter.translate = (() => [this.cssWidth * 0.5, this.cssHeight * 0.5] as [number, number]) as unknown as GeoProjection['translate'];
    this.dioramaProjection = adapter;
    this.measureCanvas(true);
    this.attachEvents();
  }

  private mountWebGLSibling(): void {
    const parent = this.overlayCanvas.parentElement;
    if (!parent) return;

    if (typeof getComputedStyle === 'function' && getComputedStyle(parent).position === 'static') {
      parent.style.position = 'relative';
    }

    const glCanvas = document.createElement('canvas');
    glCanvas.setAttribute('aria-hidden', 'true');
    glCanvas.style.position = 'absolute';
    glCanvas.style.inset = '0';
    glCanvas.style.width = '100%';
    glCanvas.style.height = '100%';
    glCanvas.style.pointerEvents = 'none';
    glCanvas.style.display = 'block';
    glCanvas.style.zIndex = '0';

    this.overlayCanvas.style.position = 'relative';
    this.overlayCanvas.style.zIndex = '1';
    this.overlayCanvas.style.background = 'transparent';

    parent.insertBefore(glCanvas, this.overlayCanvas);
    this.glCanvas = glCanvas;
  }

  async init(): Promise<void> {
    if (this.destroyed) return;

    const fetchOptionalBin = async (url: string): Promise<ArrayBuffer | null> => {
      try {
        const res = await fetch(url);
        if (!res.ok) return null;
        const ct = res.headers.get('content-type') || '';
        if (ct.includes('text/html')) return null;
        return await res.arrayBuffer();
      } catch {
        return null;
      }
    };

    const fetchOptionalJson = async <T,>(url: string): Promise<T | null> => {
      try {
        const res = await fetch(url);
        if (!res.ok) return null;
        const ct = res.headers.get('content-type') || '';
        if (ct.includes('text/html')) return null;
        return (await res.json()) as T;
      } catch {
        return null;
      }
    };

    const OPTIONAL_PACK_IDS: readonly RegionPackId[] = [
      'asia',
      'africa',
      'namerica',
      'samerica',
      'oceania',
      'antarctica',
    ];

    const [
      egmRes,
      wcmRes,
      euTerRes,
      wdTerRes,
      graphRes,
      locsRes,
      roadsRes,
      sdfPngRes,
      parcelPngRes,
      asSdfPngRes,
      asParcelPngRes,
      optionalPacksRaw,
    ] = await Promise.all([
      fetch(`${this.mapBaseUrl}/europe-globe-mesh.bin`),
      fetch(`${this.mapBaseUrl}/world-context-mesh.bin`),
      fetch(`${this.mapBaseUrl}/europe-terrain.bin`),
      fetch(`${this.mapBaseUrl}/world-terrain.bin`),
      fetch(`${this.mapBaseUrl}/europe-graph.json`),
      fetch(`${this.mapBaseUrl}/europe-locations.json`),
      fetch(`${this.mapBaseUrl}/europe-roads.json`).catch(() => null),
      fetch(`${this.mapBaseUrl}/europe-world-sdf.png`).catch(() => null),
      fetch(`${this.mapBaseUrl}/europe-parcel-map.png`).catch(() => null),
      fetch(`${this.mapBaseUrl}/asia-world-sdf.png`).catch(() => null),
      fetch(`${this.mapBaseUrl}/asia-parcel-map.png`).catch(() => null),
      Promise.all(
        OPTIONAL_PACK_IDS.map(async (id) => {
          const [meshBuf, terBuf, graphData, locsData, roadsData] = await Promise.all([
            fetchOptionalBin(`${this.mapBaseUrl}/${id}-globe-mesh.bin`),
            fetchOptionalBin(`${this.mapBaseUrl}/${id}-terrain.bin`),
            fetchOptionalJson<RegionGraphData>(`${this.mapBaseUrl}/${id}-graph.json`),
            fetchOptionalJson<EuropeLocationsData>(`${this.mapBaseUrl}/${id}-locations.json`),
            fetchOptionalJson<{ version: number; corridors: BakedRoadCorridor[] }>(
              `${this.mapBaseUrl}/${id}-roads.json`,
            ),
          ]);
          return { id, meshBuf, terBuf, graphData, locsData, roadsData };
        }),
      ),
    ]);

    if (!egmRes.ok || !wcmRes.ok || !graphRes.ok || !locsRes.ok) {
      throw new Error('Failed to load v5 WebGL2 globe assets from ' + this.mapBaseUrl);
    }

    const decodePngRgba = async (res: Response | null): Promise<{ width: number; height: number; rgba: Uint8Array } | null> => {
      if (!res || !res.ok || typeof createImageBitmap === 'undefined' || typeof document === 'undefined') return null;
      const ct = res.headers.get('content-type') || '';
      if (ct.includes('text/html')) return null;
      try {
        const blob = await res.blob();
        const bmp = await createImageBitmap(blob);
        const c = document.createElement('canvas');
        c.width = bmp.width;
        c.height = bmp.height;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        if (!ctx) { bmp.close(); return null; }
        ctx.drawImage(bmp, 0, 0);
        const px = ctx.getImageData(0, 0, bmp.width, bmp.height).data;
        const out = new Uint8Array(px.buffer, px.byteOffset, px.byteLength);
        const w = bmp.width;
        const h = bmp.height;
        bmp.close();
        return { width: w, height: h, rgba: out };
      } catch {
        return null;
      }
    };

    const [
      egmBuf,
      wcmBuf,
      euTerBuf,
      wdTerBuf,
      euGraph,
      euLocsData,
      euRoadsData,
      preSdf,
      preParcel,
      preAsiaSdf,
      preAsiaParcel,
    ] = await Promise.all([
      egmRes.arrayBuffer(),
      wcmRes.arrayBuffer(),
      euTerRes.ok ? euTerRes.arrayBuffer() : Promise.resolve(null),
      wdTerRes.ok ? wdTerRes.arrayBuffer() : Promise.resolve(null),
      graphRes.json() as Promise<EuropeGraphData>,
      locsRes.json() as Promise<EuropeLocationsData>,
      roadsRes && roadsRes.ok
        ? (roadsRes.json() as Promise<{ version: number; corridors: BakedRoadCorridor[] }>).catch(
            () => null,
          )
        : Promise.resolve(null),
      decodePngRgba(sdfPngRes),
      decodePngRgba(parcelPngRes),
      decodePngRgba(asSdfPngRes),
      decodePngRgba(asParcelPngRes),
    ]);

    if (this.destroyed) return;

    const euEgm = parseEgmMesh(egmBuf);
    const packInputs: RegionPackInput<BakedRoadCorridor>[] = [
      {
        id: 'europe',
        mesh: euEgm,
        graph: euGraph,
        locations: euLocsData,
        corridors: euRoadsData?.corridors ?? null,
      },
    ];
    let hasNonEurasiaPack = false;
    let asTerBuf: ArrayBuffer | null = null;
    const extraTerBufs: ArrayBuffer[] = [];

    for (const opt of optionalPacksRaw) {
      if (opt.id === 'asia' && opt.terBuf) {
        asTerBuf = opt.terBuf;
      } else if (opt.terBuf) {
        extraTerBufs.push(opt.terBuf);
      }
      if (opt.meshBuf && opt.graphData && opt.locsData) {
        packInputs.push({
          id: opt.id,
          mesh: parseEgmMesh(opt.meshBuf),
          graph: opt.graphData,
          locations: opt.locsData,
          corridors: opt.roadsData?.corridors ?? null,
        });
        if (opt.id !== 'asia') hasNonEurasiaPack = true;
      }
    }

    const merged = mergeRegionPacks<BakedRoadCorridor>(packInputs);
    const egm = merged.mesh;
    const graph = merged.graph;
    const locsData = merged.locations;
    const roadsData = merged.corridors.length > 0 ? { version: 1, corridors: merged.corridors } : null;

    const wcm = parseWcmMesh(wcmBuf);
    const [europeTerrain, asiaTerrain, worldTerrain, ...extraTerrains] = await Promise.all([
      euTerBuf ? parseTerrainPackAsync(euTerBuf, 'ETM1') : Promise.resolve(null),
      asTerBuf ? parseTerrainPackAsync(asTerBuf, 'ETM1').catch(() => null) : Promise.resolve(null),
      wdTerBuf ? parseTerrainPackAsync(wdTerBuf, 'WTM1') : Promise.resolve(null),
      ...extraTerBufs.map((buf) => parseTerrainPackAsync(buf, 'ETM1').catch(() => null)),
    ]);
    this.europeTerrain = europeTerrain;
    this.asiaTerrain = asiaTerrain;
    this.worldTerrain = worldTerrain;
    this.extraTerrains = extraTerrains.filter((p): p is TerrainPackData => Boolean(p));

    // Snap major European state anchors (Dublin, Edinburgh, Stockholm, York, Manchester, etc.) to true geographic city coordinates
    // so 3D cities, map labels, coastal harbors, and road endpoints all converge on the exact real-world city!
    for (const st of graph.states) {
      const exact = resolveVerifiedRealCityCoord(st.name, st.lon, st.lat, 4.5);
      if (exact) {
        st.lon = exact[0];
        st.lat = exact[1];
        const lonR = exact[0] * (Math.PI / 180);
        const latR = exact[1] * (Math.PI / 180);
        const cLat = Math.cos(latR);
        st.centroid3d = [cLat * Math.cos(lonR), cLat * Math.sin(lonR), Math.sin(latR)];
      }
    }

    this.stateNodes = graph.states;
    this.graphEdges = graph.edges;
    this.stateCentroids = graph.states.map((s) => s.centroid3d);
    this.stateById = new Map(graph.states.map((s) => [s.id, s]));
    this.locations = locsData.locations;
    this.locationById = new Map(locsData.locations.map((l) => [l.id, l]));
    this.cityStateIds = graph.states.filter((s) => s.isCityState).map((s) => s.id);
    this.paletteRgb = new Uint8Array(this.stateNodes.length * 3);

    const hiResTerrains: TerrainPackData[] = [
      ...(europeTerrain ? [europeTerrain] : []),
      ...(asiaTerrain ? [asiaTerrain] : []),
      ...this.extraTerrains,
    ];
    const allTerrains: TerrainPackData[] = [
      ...hiResTerrains,
      ...(worldTerrain ? [worldTerrain] : []),
    ];

    this.riverRenderer = new RiverRenderer(graph.rivers);
    const oceanProbe: ((lon: number, lat: number) => boolean) | null =
      allTerrains.length > 0
        ? (lon: number, lat: number): boolean => {
            for (let i = 0; i < allTerrains.length; i++) {
              const hit = sampleTerrainIsOcean(allTerrains[i], lon, lat);
              if (hit !== null) return hit;
            }
            return false;
          }
        : null;
    if (oceanProbe) {
      const elevProbe = allTerrains.length > 0
        ? (lon: number, lat: number): number | null => {
            for (let i = 0; i < allTerrains.length; i++) {
              const pack = allTerrains[i];
              const { width, height, minLon, maxLon, minLat, maxLat, rgba } = pack;
              if (lon < minLon || lon > maxLon || lat < minLat || lat > maxLat) continue;
              const px = Math.min(width - 1, Math.max(0, Math.floor(((lon - minLon) / (maxLon - minLon)) * width)));
              const py = Math.min(height - 1, Math.max(0, Math.floor(((maxLat - lat) / (maxLat - minLat)) * height)));
              return rgba[(py * width + px) * 4];
            }
            return null;
          }
        : null;
      this.riverRenderer.setOceanProbe(oceanProbe, elevProbe);
      this.waterLabels = buildWaterLabels(this.riverRenderer.getLakeLabelMetas());
    }

    this.countrysideRenderer = new CountrysideRenderer(
      this.stateNodes,
      this.locations,
      (lon: number, lat: number) =>
        this.riverRenderer ? this.riverRenderer.isInsideLake(lon, lat) : false,
    );
    if (oceanProbe) {
      this.countrysideRenderer.setOceanProbe(oceanProbe);
    }

    this.transportRenderer = new TransportRenderer(
      this.stateNodes,
      this.graphEdges,
      this.riverRenderer,
    );
    if (oceanProbe) {
      this.transportRenderer.setOceanProbe(oceanProbe);
    }
    if (allTerrains.length > 0) {
      const elevFactorProbe = (lon: number, lat: number): number => {
        for (let i = 0; i < allTerrains.length; i++) {
          const p = allTerrains[i];
          if (lon >= p.minLon && lon <= p.maxLon && lat >= p.minLat && lat <= p.maxLat) {
            return sampleTerrainElevFactorFromPack(p, lon, lat);
          }
        }
        return 0;
      };
      this.transportRenderer.setElevationFactorProbe(elevFactorProbe);
      this.countrysideRenderer.setElevationFactorProbe(elevFactorProbe);
    }
    this.transportRenderer.setEra(this.techLevel, this.simYear);
    if (this.railLines.length > 0) {
      this.transportRenderer.setRailLines(this.railLines);
    }

    if (this.owners.length !== this.stateNodes.length) {
      const initOwners = new Int32Array(this.stateNodes.length);
      for (const s of this.stateNodes) {
        if (isUnownedCountryId(s.initialCountryId)) {
          initOwners[s.id] = -1;
          continue;
        }
        const key = resolveStateOwnerKey(s.name, s.initialCountryId, this.activeBookmark);
        initOwners[s.id] = isUnownedCountryId(key) ? -1 : getCountryIdByKey(key);
      }
      this.owners = initOwners;
      this.ownersKeyHash = this.computeOwnersHash(initOwners);
    }
    if (!this.lastStateDevelopment || this.lastStateDevelopment.length !== this.stateNodes.length) {
      this.lastStateDevelopment = this.computeBookmarkDevelopment(this.activeBookmark);
      this.cachedDevThresholdDirty = true;
    }

    const cached = this.modeMetricsCache.get(this.mode);
    if (cached && cached.values.length === this.stateNodes.length) {
      this.metrics = cached.values.slice();
      this.metricMin = cached.min;
      this.metricMax = cached.max;
    } else {
      this.metrics = new Float32Array(this.stateNodes.length);
      this.applyInitialMetricsForMode();
    }

    this.picker = new LocationPickBuffer(
      egm,
      hasNonEurasiaPack
        ? { minLon: -180, maxLon: 180, minLat: -90, maxLat: 90 }
        : europeTerrain
          ? {
              minLon: europeTerrain.minLon,
              maxLon: asiaTerrain ? Math.max(europeTerrain.maxLon, asiaTerrain.maxLon) : europeTerrain.maxLon,
              minLat: asiaTerrain ? Math.min(europeTerrain.minLat, asiaTerrain.minLat) : europeTerrain.minLat,
              maxLat: europeTerrain.maxLat,
            }
          : undefined,
    );

    this.cityRenderer = new CityRenderer(
      this.stateNodes,
      this.locations,
      this.picker,
      this.riverRenderer,
    );
    if (oceanProbe) {
      this.cityRenderer.setOceanProbe(oceanProbe);
    }
    if (allTerrains.length > 0) {
      this.cityRenderer.setElevationProbe((lon: number, lat: number) => {
        for (let i = 0; i < allTerrains.length; i++) {
          const p = allTerrains[i];
          if (lon >= p.minLon && lon <= p.maxLon && lat >= p.minLat && lat <= p.maxLat) {
            return sampleTerrainRawElevFromPack(p, lon, lat);
          }
        }
        return 0;
      });
    }

    this.transportRenderer.setSettlementAnchors((stateId: number) =>
      this.cityRenderer ? this.cityRenderer.getSettlementAnchor(stateId) : null,
    );
    if (roadsData && Array.isArray(roadsData.corridors) && roadsData.corridors.length > 0) {
      this.transportRenderer.setBakedRoadCorridors(roadsData.corridors);
      this.countrysideRenderer.setRoadCorridors(roadsData.corridors);
    }

    if (this.glCanvas) {
      try {
        const isLake = (lon: number, lat: number): boolean =>
          this.riverRenderer ? this.riverRenderer.isInsideLake(lon, lat) : false;
        const lookupStateId = (lon: number, lat: number): number => {
          if (!this.picker) return -1;
          const hit = this.picker.pickLonLat(lon, lat);
          if (hit) return hit.stateId;
          const eps = 0.08;
          return (
            this.picker.pickLonLat(lon + eps, lat)?.stateId ??
            this.picker.pickLonLat(lon - eps, lat)?.stateId ??
            this.picker.pickLonLat(lon, lat + eps)?.stateId ??
            this.picker.pickLonLat(lon, lat - eps)?.stateId ??
            -1
          );
        };
        this.glGlobe = new WebGLGlobe(
          this.glCanvas,
          egm,
          wcm,
          europeTerrain,
          worldTerrain,
          isLake,
          lookupStateId,
          this.graphicsQuality,
          asiaTerrain,
        );
        this.glGlobe.resize(this.cssWidth, this.cssHeight, this.dpr);
        if (preSdf && preParcel && preSdf.width === preParcel.width && preSdf.height === preParcel.height) {
          this.glGlobe.setPrebakedParcelSdf({
            width: preSdf.width,
            height: preSdf.height,
            sdfRgba: preSdf.rgba,
            parcelRgba: preParcel.rgba,
          });
        }
        if (
          preAsiaSdf &&
          preAsiaParcel &&
          preAsiaSdf.width === preAsiaParcel.width &&
          preAsiaSdf.height === preAsiaParcel.height
        ) {
          this.glGlobe.setPrebakedAsiaParcelSdf({
            width: preAsiaSdf.width,
            height: preAsiaParcel.height,
            sdfRgba: preAsiaSdf.rgba,
            parcelRgba: preAsiaParcel.rgba,
          });
        }
        this.glGlobe.updateOwnershipBorders(
          this.owners,
          this.stateCentroids,
          getCountryRgbTuple,
          this.picker,
        );
        if (this.riverRenderer) {
          this.glGlobe.setRiverNetwork(this.riverRenderer.getGroundRiverPolylines());
        }
      } catch (err) {
        console.warn('WebGL2 globe init failed; overlay-only fallback active:', err);
        this.glGlobe = null;
      }
    }

    this.recomputeCapitalStars();
    this.cityRenderer.setCapitals(this.capitalStateIds);
    this.armyRenderer = new ArmyRenderer(this.stateNodes, oceanProbe);
    this.oceanProbeFn = oceanProbe;
    this.campRenderer = new CampRenderer(this.stateNodes);
    if (this.pendingCamps.length > 0) {
      this.campRenderer.setCamps(this.pendingCamps);
      this.globeAmbient.setCampSources(this.campRenderer.getSmokeSources());
    }
    this.rebuildAmbientCitySources();
    this.armyRenderer.setBookmark(this.activeBookmark);
    this.armyRenderer.setEra(this.techLevel);
    this.armyRenderer.setCapitals(this.capitalStateIds, this.owners);
    if (this.pendingWarRoom || this.pendingCountriesMilitary) {
      this.armyRenderer.setWarRoom(this.pendingWarRoom, this.pendingCountriesMilitary);
    }
    this.syncPoliticalFlags();
    if (this.lastStateDevelopment) {
      this.cityRenderer.setDevelopment(this.lastStateDevelopment, this.techLevel, this.simYear);
      this.transportRenderer.setDevelopment(this.lastStateDevelopment);
      this.countrysideRenderer.setDevelopment(this.lastStateDevelopment);
    }
    this.syncCityMeshes(true);
    this.glGlobe?.setLocationProps(
      this.locations.map((l) => ({
        lon: l.lon,
        lat: l.lat,
        rgoGoodId: l.rgoGoodId,
        coastal: l.coastal,
        terrain: l.terrain,
        seed: l.id,
      })),
    );
    this.syncRoadMeshes(true);
    this.curvedRealmLabels = buildCurvedRealmLabels(this.stateNodes, this.owners, this.graphEdges);
    this.uploadPalette();

    this.ready = true;
    this.measureCanvas(false);
    this.sceneDirty = true;
    this.requestRender();
    this.callbacks.onReady?.();
  }

  getLocationMeta(locId: number): LocationNode | null {
    return this.locationById.get(locId) ?? null;
  }

  /** Computes immediate universal initial development per state from bookmark endowments & country seeds. */
  private computeBookmarkDevelopment(bookmark: BookmarkId): Float32Array {
    const n = this.stateNodes.length;
    const dev = new Float32Array(n);
    const countries = getBookmarkCountries(bookmark);
    const endowments = getBookmarkEndowments(bookmark);

    for (let i = 0; i < n; i++) {
      const s = this.stateNodes[i];
      const ownerId = this.owners[s.id] ?? getCountryIdByKey(resolveStateOwnerKey(s.name, s.initialCountryId, bookmark));
      const cSeed = ownerId >= 0 ? countries[ownerId] : undefined;
      const end = endowments[s.name];

      let score = 0.6;
      if (cSeed) {
        score += cSeed.baseLiteracy * 1.6 + cSeed.techLevel * 0.55 + (cSeed.popScale - 1.0) * 0.7;
      }
      if (end) {
        let totalLevels = 0;
        for (let b = 0; b < end.buildings.length; b++) {
          totalLevels += end.buildings[b].level * (1 + (end.buildings[b].pm ?? 0) * 0.35);
        }
        score +=
          (end.literacy ?? 0.35) * 1.4 +
          ((end.popMult ?? 1.0) - 1.0) * 0.9 +
          totalLevels * 0.14;
      }
      if (s.isCityState) score += 1.5;
      if (s.coastal) score += s.harborQuality * 0.75;
      if (s.riverId) score += 0.35;
      dev[s.id] = Math.max(0.2, score);
    }
    return dev;
  }

  /**
   * Switches active bookmark (`1667` / `1836`) live on the globe:
   * immediately updates 283 state owners, borders, country labels, development-scaled 3D cities,
   * road tiers, and fluttering regime flags in < 10 ms even before WASM finishes re-init.
   */
  setBookmark(bookmark: BookmarkId): void {
    this.activeBookmark = bookmark;
    this.lastDevSyncYear = -1;
    setActiveBookmarkCountries(bookmark);
    this.simYear = bookmark === '1836' ? 1836 : 1667;
    this.techLevel = bookmark === '1836' ? 2 : 0;
    if (this.ready && this.stateNodes.length > 0) {
      const nextOwners = new Int32Array(this.stateNodes.length);
      for (let i = 0; i < this.stateNodes.length; i++) {
        const s = this.stateNodes[i];
        if (isUnownedCountryId(s.initialCountryId)) {
          nextOwners[s.id] = -1;
          continue;
        }
        const key = resolveStateOwnerKey(s.name, s.initialCountryId, bookmark);
        nextOwners[s.id] = isUnownedCountryId(key) ? -1 : getCountryIdByKey(key);
      }
      this.owners = nextOwners;
      this.ownersKeyHash = this.computeOwnersHash(nextOwners);
      this.lastStateDevelopment = this.computeBookmarkDevelopment(bookmark);
      this.cachedDevThresholdDirty = true;
      this.modeMetricsCache.clear();
      this.applyInitialMetricsForMode();

      this.recomputeCapitalStars();
      this.cityRenderer?.setCapitals(this.capitalStateIds);
      this.armyRenderer?.setBookmark(bookmark);
      this.armyRenderer?.setEra(this.techLevel);
      this.armyRenderer?.setCapitals(this.capitalStateIds, this.owners);
      this.countryGovernanceOverrides.clear();
      this.syncPoliticalFlags();
      this.cityRenderer?.setDevelopment(this.lastStateDevelopment, this.techLevel, this.simYear);
      this.transportRenderer?.setEra(this.techLevel, this.simYear);
      this.transportRenderer?.setDevelopment(this.lastStateDevelopment);
      this.countrysideRenderer?.setDevelopment(this.lastStateDevelopment);
      this.syncCityMeshes(true);
      this.syncRoadMeshes(true);
      this.curvedRealmLabels = buildCurvedRealmLabels(this.stateNodes, this.owners, this.graphEdges);
      this.glGlobe?.updateOwnershipBorders(
        this.owners,
        this.stateCentroids,
        getCountryRgbTuple,
        this.picker,
      );
      this.uploadPalette();
    }
    this.sceneDirty = true;
    this.requestRender();
  }

  /** Updates era & calendar year so procedural Victoria 3 cities, bridges & locomotives evolve. */
  setEraContext(techLevel: number, year: number): void {
    if (techLevel === this.techLevel && year === this.simYear) return;
    this.techLevel = techLevel;
    this.simYear = year;
    this.cityRenderer?.setDevelopment(this.lastStateDevelopment, this.techLevel, this.simYear);
    this.transportRenderer?.setEra(this.techLevel, this.simYear);
    this.armyRenderer?.setEra(this.techLevel);
    this.rebuildAmbientCitySources();
    this.syncCityMeshes(false);
    this.syncRoadMeshes(false);
    this.sceneDirty = true;
    this.requestRender();
  }

  /** Updates visible built railway tracks `[fromStateId, toStateId, ...]` rendered on the globe. */
  setRailEdges(edges: Float32Array | null): void {
    const len = edges ? edges.length : 0;
    let sig = `${len}`;
    if (edges && len >= 2) {
      let h = 2166136261 >>> 0;
      for (let i = 0; i < len; i++) {
        h = Math.imul(h ^ Math.round(edges[i]), 16777619) >>> 0;
      }
      sig += `:${h}`;
    }
    if (sig === this.lastRailEdgesSig) return;
    this.lastRailEdgesSig = sig;
    this.railLines = [];
    if (edges && edges.length >= 2 && this.stateById.size > 0) {
      const count = Math.floor(edges.length / 2);
      const seen = new Set<number>();
      for (let i = 0; i < count; i++) {
        const a = Math.round(edges[i * 2]);
        const b = Math.round(edges[i * 2 + 1]);
        if (a === b) continue;
        const lo = a < b ? a : b;
        const hi = a < b ? b : a;
        const key = (lo << 10) | hi;
        if (seen.has(key)) continue;
        seen.add(key);

        const sA = this.stateById.get(lo);
        const sB = this.stateById.get(hi);
        if (!sA || !sB) continue;

        const railKey = key | (1 << 21);
        let line = this.arcGeomCache.get(railKey);
        if (!line) {
          const ancA = this.cityRenderer?.getSettlementAnchor(lo) ?? null;
          const ancB = this.cityRenderer?.getSettlementAnchor(hi) ?? null;
          line = buildArcLine(sA, sB, ancA, ancB);
          this.arcGeomCache.set(railKey, line);
        }
        this.railLines.push(line);
      }
    }
    this.transportRenderer?.setRailLines(this.railLines);
    this.syncRoadMeshes(false);
    this.sceneDirty = true;
    this.requestRender();
  }

  setMapMode(mode: GlobeMapMode | MapMode | number): void {
    const next = normalizeMapMode(mode);
    if (next === this.mode) return;
    this.mode = next;
    const cached = this.modeMetricsCache.get(next);
    if (cached && cached.values.length === this.stateNodes.length) {
      this.metrics = cached.values.slice();
      this.metricMin = cached.min;
      this.metricMax = cached.max;
    } else if (this.stateNodes.length > 0) {
      if (this.metrics.length !== this.stateNodes.length) {
        this.metrics = new Float32Array(this.stateNodes.length);
      }
      this.applyInitialMetricsForMode();
    }
    if (this.ready) this.uploadPalette();
    this.sceneDirty = true;
    this.requestRender();
  }

  getMapMode(): GlobeMapMode {
    return this.mode;
  }

  /** Sets optional Day / Dusk / Night atmospheric color-grading mode (0=day, 0.5=dusk, 1=night). */
  setAtmosphereMode(mode: AtmosphereMode, autoPhase?: number): void {
    this.atmosphereMode = mode;
    if (mode === 'day') {
      this.targetAtmoPhase = 0;
    } else if (mode === 'dusk') {
      this.targetAtmoPhase = 0.5;
    } else if (mode === 'night') {
      this.targetAtmoPhase = 1.0;
    } else {
      this.targetAtmoPhase =
        autoPhase !== undefined && Number.isFinite(autoPhase)
          ? Math.max(0, Math.min(1, autoPhase))
          : 0;
    }
    this.sceneDirty = true;
    this.requestRender();
  }

  getAtmosphereMode(): AtmosphereMode {
    return this.atmosphereMode;
  }

  /** Switches runtime graphics quality preset (High / Balanced / Low-Tier PC). */
  setGraphicsQuality(q: GraphicsQuality): void {
    if (this.graphicsQuality === q) return;
    this.graphicsQuality = q;
    this.autoDprScale = 1.0;
    this.emaDtMs = 16.67;
    this.slowFrameStreak = 0;
    this.fastFrameStreak = 0;
    this.glGlobe?.setGraphicsQuality(q);
    this.measureCanvas(false);
    this.sceneDirty = true;
    this.requestRender();
  }

  getGraphicsQuality(): GraphicsQuality {
    return this.graphicsQuality;
  }

  /** Optionally pins a specific 0..1 seasonal phase (or pass null to resume live simulation calendar sync). */
  setSeasonPhase(phase: number | null): void {
    this.manualSeasonPhase =
      phase !== null && Number.isFinite(phase) ? ((phase % 1) + 1) % 1 : null;
    if (this.manualSeasonPhase !== null) {
      this.targetSeasonPhase = this.manualSeasonPhase;
      this.currentSeasonPhase = this.manualSeasonPhase;
    }
    this.sceneDirty = true;
    this.requestRender();
  }

  /** Updates simulation week/date for smooth seasonal cycle uniforms without relying solely on store snapshots. */
  setSimDate(week: number, month?: number, day?: number, year?: number): void {
    if (year !== undefined && Number.isFinite(year) && year !== this.simYear) {
      this.simYear = year;
    }
    if (month !== undefined && day !== undefined && Number.isFinite(month) && Number.isFinite(day)) {
      this.explicitSimDatePhase = computeSeasonPhaseFromDate(month, day);
    } else if (Number.isFinite(week)) {
      const w = ((Math.floor(week) % 52) + 52) % 52;
      this.explicitSimDatePhase = w / 52;
    }
    if (this.explicitSimDatePhase !== null && this.manualSeasonPhase === null) {
      this.targetSeasonPhase = this.explicitSimDatePhase;
    }
    this.sceneDirty = true;
    this.requestRender();
  }

  /** Convenience helper matching week-based callers. */
  setSimWeek(week: number): void {
    this.setSimDate(week);
  }

  /** Returns lightweight camera/biome hint for dynamic Web Audio ambient soundscapes. */
  getAudioBiomeHint(): AudioBiomeHint {
    const [lon, lat] = this.camera.getLonLat();
    const zoomRatio = this.camera.getZoomRatio();
    const overWater = this.oceanProbeFn ? this.oceanProbeFn(lon, lat) : false;
    return { zoomRatio, lat, overWater };
  }

  /** Updates active landless CampViews rendered as upgradeable 3D miniature encampments. */
  setCamps(camps: readonly CampView[]): void {
    this.pendingCamps = camps;
    if (this.campRenderer) {
      this.campRenderer.setCamps(camps);
      this.globeAmbient.setCampSources(this.campRenderer.getSmokeSources());
    }
    this.sceneDirty = true;
    this.requestRender();
  }

  /** Non-blocking hit-test against visible camp encampments on the overlay. */
  hitTestCamp(screenX: number, screenY: number): CampView | null {
    return this.campRenderer ? this.campRenderer.hitTestCamp(screenX, screenY) : null;
  }

  private rebuildAmbientCitySources(): void {
    const out: AmbientCitySource[] = [];
    const seen = new Set<number>();
    const dev = this.lastStateDevelopment;
    // Prefer capitals first for smoke & warm dusk/night lanterns across the globe
    for (const sid of this.capitalStateIds) {
      const st = this.stateById.get(sid);
      if (!st) continue;
      seen.add(sid);
      const d = dev && sid < dev.length ? dev[sid] : 2.2;
      out.push({
        lon: st.lon,
        lat: st.lat,
        vec3: st.centroid3d,
        development: d,
        isIndustrial: this.techLevel >= 2 && d >= 3.0,
      });
    }
    // Add top high-development / coastal hub states up to 140 sources
    if (out.length < 140) {
      const candidates: Array<{ st: StateNode; d: number }> = [];
      for (let i = 0; i < this.stateNodes.length; i++) {
        const st = this.stateNodes[i];
        if (seen.has(st.id)) continue;
        const d = dev && st.id < dev.length ? dev[st.id] : 1.0;
        if (d >= 2.1 || st.coastal) {
          candidates.push({ st, d });
        }
      }
      candidates.sort((a, b) => b.d - a.d);
      const room = 140 - out.length;
      for (let i = 0; i < candidates.length && i < room; i++) {
        const c = candidates[i];
        out.push({
          lon: c.st.lon,
          lat: c.st.lat,
          vec3: c.st.centroid3d,
          development: c.d,
          isIndustrial: this.techLevel >= 2 && c.d >= 3.2,
        });
      }
    }
    this.globeAmbient.setCitySources(out);
  }

  setPlayerCountry(countryId: number | null): void {
    const next = countryId !== null && countryId >= 0 ? countryId : null;
    if (next === this.playerCountryId) return;
    this.playerCountryId = next;
    if (this.mode === 'diplomatic' && this.ready && !this.modeMetricsCache.has('diplomatic')) {
      this.applyInitialMetricsForMode();
      this.uploadPalette();
    }
    this.sceneDirty = true;
    this.requestRender();
  }

  setData(
    owners: Int32Array | ArrayLike<number>,
    metrics: Float32Array | ArrayLike<number> | null,
    arcs?: Float32Array | null,
    arcCount?: number,
    stateDevelopment?: Float32Array | null,
  ): void {
    let ownersChanged = false;
    const n = this.stateNodes.length || owners.length;
    if (n > 0 && owners.length >= n) {
      if (this.owners.length !== n) {
        this.owners = new Int32Array(n);
      }
      let nextHash = 2166136261 >>> 0;
      for (let i = 0; i < n; i++) {
        const v = owners[i] | 0;
        this.owners[i] = v;
        nextHash = Math.imul(nextHash ^ v, 16777619) >>> 0;
      }
      if (nextHash !== this.ownersKeyHash) {
        this.ownersKeyHash = nextHash;
        ownersChanged = true;
        if (this.ready) {
          this.glGlobe?.updateOwnershipBorders(
            this.owners,
            this.stateCentroids,
            getCountryRgbTuple,
            this.picker,
          );
          this.recomputeCapitalStars();
          this.cityRenderer?.setCapitals(this.capitalStateIds);
          this.armyRenderer?.setCapitals(this.capitalStateIds, this.owners);
          this.syncPoliticalFlags();
          this.syncCityMeshes(false);
          this.curvedRealmLabels = buildCurvedRealmLabels(this.stateNodes, this.owners, this.graphEdges);
        }
      }
    }

    // Annual development visual tier sync (eliminates weekly GDP-noise road/city VBO churn & GC spikes at Speed 5!)
    if (stateDevelopment && stateDevelopment.length > 0) {
      if (this.lastDevSyncYear < 0 || this.simYear !== this.lastDevSyncYear) {
        this.lastDevSyncYear = this.simYear;
        if (!this.lastStateDevelopment || this.lastStateDevelopment.length !== stateDevelopment.length) {
          this.lastStateDevelopment = stateDevelopment.slice();
        } else {
          this.lastStateDevelopment.set(stateDevelopment);
        }
        this.cachedDevThresholdDirty = true;
        this.cityRenderer?.setDevelopment(this.lastStateDevelopment, this.techLevel, this.simYear);
        this.transportRenderer?.setDevelopment(this.lastStateDevelopment);
        this.countrysideRenderer?.setDevelopment(this.lastStateDevelopment);
        this.rebuildAmbientCitySources();
        this.syncCityMeshes(false);
        this.syncRoadMeshes(false);
      }
    }

    if (metrics && metrics.length >= n && n > 0) {
      if (this.metrics.length !== n) {
        this.metrics = new Float32Array(n);
      }
      let minV = Infinity;
      let maxV = -Infinity;
      let anyFinite = false;
      for (let i = 0; i < n; i++) {
        const val = Number(metrics[i]);
        if (Number.isFinite(val)) {
          this.metrics[i] = val;
          if (val < minV) minV = val;
          if (val > maxV) maxV = val;
          anyFinite = true;
        } else {
          this.metrics[i] = 0;
        }
      }
      if (anyFinite) {
        this.metricMin = minV;
        this.metricMax = maxV;
        const prevCache = this.modeMetricsCache.get(this.mode);
        if (prevCache && prevCache.values.length === this.metrics.length) {
          prevCache.values.set(this.metrics);
          prevCache.min = minV;
          prevCache.max = maxV;
        } else {
          this.modeMetricsCache.set(this.mode, {
            values: this.metrics.slice(),
            min: minV,
            max: maxV,
          });
        }
      }
    }

    if (arcs !== undefined) {
      this.updateArcs(arcs, arcCount);
    }

    // Skip redundant 512+ state palette rebuild & texSubImage2D on Political ticks when ownership didn't change (Speed-5 win!)
    if (this.ready && (ownersChanged || this.lensActive || this.mode !== 'political')) {
      this.uploadPalette();
    }
    this.sceneDirty = true;
    this.requestRender();
  }

  setSelectedState(stateId: number | null): void {
    const normalized = stateId !== null && stateId >= 0 ? stateId : null;
    if (normalized === this.selectedStateId) return;
    this.selectedStateId = normalized;
    if (normalized === null) {
      this.selectedLocId = null;
    } else if (this.selectedLocId !== null) {
      const loc = this.locationById.get(this.selectedLocId);
      if (!loc || loc.stateId !== normalized) {
        this.selectedLocId = null;
      }
    }
    this.sceneDirty = true;
    this.requestRender();
  }

  setLensOverlay(
    scores: Float32Array | null,
    eligible: Uint8Array | null,
    active: boolean,
    label?: string,
  ): void {
    this.lensActive = Boolean(active);
    this.lensScores = scores ? scores.slice() : null;
    this.lensEligible = eligible ? eligible.slice() : null;
    this.lensLabel = label ?? '';

    let minV = Infinity;
    let maxV = -Infinity;
    if (this.lensScores && this.lensEligible) {
      const len = Math.min(this.lensScores.length, this.lensEligible.length);
      for (let i = 0; i < len; i++) {
        if (this.lensEligible[i] !== 1) continue;
        const v = this.lensScores[i];
        if (!Number.isFinite(v)) continue;
        if (v < minV) minV = v;
        if (v > maxV) maxV = v;
      }
    }
    this.lensMin = Number.isFinite(minV) ? minV : 0;
    this.lensMax = Number.isFinite(maxV) ? maxV : 1;

    if (this.ready) this.uploadPalette();
    this.sceneDirty = true;
    this.requestRender();
  }

  focusEurope(): void {
    this.camera.focusEurope(false);
    this.sceneDirty = true;
    this.requestRender();
  }

  focusGlobe(): void {
    this.camera.focusGlobe(false);
    this.sceneDirty = true;
    this.requestRender();
  }

  private clearHoverState(): void {
    this.lastHoverX = -1;
    this.lastHoverY = -1;
    if (
      this.hoveredStateId !== null ||
      this.hoveredLocId !== null ||
      this.hoveredArcRef !== null
    ) {
      this.hoveredStateId = null;
      this.hoveredLocId = null;
      this.hoveredArcRef = null;
      this.overlayCanvas.style.cursor = 'grab';
      this.callbacks.onHoverLocation?.(null, null);
      this.callbacks.onHoverState?.(null);
    }
  }

  flyTo(lon: number, lat: number, scale?: number): void {
    this.clearHoverState();
    this.camera.flyTo(lon, lat, scale, 700);
    this.sceneDirty = true;
    this.requestRender();
  }

  flyToZoomRatio(lon: number, lat: number, zoomRatio: number, durationMs = 700): void {
    this.clearHoverState();
    const targetScale = this.camera.getGlobeScale() * zoomRatio;
    this.camera.flyTo(lon, lat, targetScale, durationMs);
    this.sceneDirty = true;
    this.requestRender();
  }

  flyToState(stateId: number, zoomScale?: number): void {
    const state = this.stateById.get(stateId);
    if (!state) return;
    this.clearHoverState();
    const resolvedScale =
      zoomScale !== undefined && Number.isFinite(zoomScale)
        ? zoomScale < 25
          ? this.camera.getGlobeScale() * zoomScale
          : zoomScale
        : Math.max(this.camera.getEuropeScale() * 1.45, this.camera.getScale());
    this.camera.flyTo(state.lon, state.lat, resolvedScale, 680);
    this.sceneDirty = true;
    this.requestRender();
  }

  resize(): void {
    this.measureCanvas(false);
    this.sceneDirty = true;
    this.requestRender();
  }

  destroy(): void {
    this.destroyed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.detachEvents();
    this.glGlobe?.dispose();
    this.glGlobe = null;
    if (this.glCanvas?.parentElement) {
      this.glCanvas.parentElement.removeChild(this.glCanvas);
    }
    this.glCanvas = null;
    this.arcGeomCache.clear();
  }

  // ---- Internal helpers ----

  private applyInitialMetricsForMode(): void {
    let minV = Infinity;
    let maxV = -Infinity;
    for (let i = 0; i < this.stateNodes.length; i++) {
      const v = computeInitialMetric(this.mode, this.stateNodes[i], this.playerCountryId);
      this.metrics[i] = v;
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
    }
    this.metricMin = Number.isFinite(minV) ? minV : 0;
    this.metricMax = Number.isFinite(maxV) ? maxV : 1;
  }

  private computeOwnersHash(owners: Int32Array): number {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < owners.length; i++) {
      h = Math.imul(h ^ (owners[i] | 0), 16777619) >>> 0;
    }
    return h;
  }

  private recomputeCapitalStars(): void {
    const caps = new Set<number>();
    const ownedFirst = new Map<number, number>();
    for (let i = 0; i < this.stateNodes.length; i++) {
      const s = this.stateNodes[i];
      const ownerId = this.owners[i] ?? -1;
      if (ownerId < 0) continue;
      const seed = getCountryById(ownerId);
      if (seed && s.name === seed.capitalHubName) {
        caps.add(s.id);
      }
      if (!ownedFirst.has(ownerId)) {
        ownedFirst.set(ownerId, s.id);
      }
    }
    // Fallback if a country's historic capital was annexed: pick its first owned state
    for (const [ownerId, firstId] of ownedFirst.entries()) {
      let hasCap = false;
      for (const cid of caps) {
        if ((this.owners[cid] ?? -1) === ownerId) {
          hasCap = true;
          break;
        }
      }
      if (!hasCap) caps.add(firstId);
    }
    this.capitalStateIds = caps;
  }

  private uploadPalette(): void {
    const n = this.stateNodes.length;
    if (n === 0) return;
    if (this.paletteRgb.length !== n * 3) {
      this.paletteRgb = new Uint8Array(n * 3);
    }
    if (this.paletteMeta.length !== n) {
      this.paletteMeta = new Uint8Array(n);
    }
    const lensSpan = Math.max(1e-4, this.lensMax - this.lensMin);

    for (let i = 0; i < n; i++) {
      let rgb: [number, number, number];
      if (this.lensActive && this.lensEligible) {
        if (this.lensEligible[i] === 1) {
          const rawScore = this.lensScores ? this.lensScores[i] ?? 0 : 0.5;
          const norm =
            this.lensMin >= 0 && this.lensMax <= 1.05
              ? rawScore
              : (rawScore - this.lensMin) / lensSpan;
          rgb = hexToRgbTuple(sampleLensRoiColor(norm));
        } else {
          rgb = [33, 40, 50];
        }
      } else {
        rgb = getStateFillRgb({
          mode: this.mode,
          stateId: i,
          ownerId: this.owners[i] ?? -1,
          metric: this.metrics[i] ?? 0,
          metricMin: this.metricMin,
          metricMax: this.metricMax,
          state: this.stateNodes[i],
        });
      }
      const o = i * 3;
      this.paletteRgb[o] = rgb[0];
      this.paletteRgb[o + 1] = rgb[1];
      this.paletteRgb[o + 2] = rgb[2];

      const ownerCid = this.owners[i] ?? -1;
      let govPat = 0;
      if (ownerCid >= 0) {
        const govLaw = this.countryGovernanceOverrides.get(ownerCid) ?? getCountryById(ownerCid)?.laws[0] ?? 0;
        govPat = Math.min(15, Math.max(1, govLaw + 1));
      }
      const occBit = this.occupiedStateSet.has(i) ? 64 : 0;
      this.paletteMeta[i] = (govPat & 0x3f) | occBit;
    }

    this.glGlobe?.updateStatePalette(this.paletteRgb, this.paletteMeta);
  }

  private updateArcs(arcs: Float32Array | null, arcCount?: number): void {
    this.activeArcs = [];
    this.hoveredArcRef = null;
    this.lastVisibleArcs = [];
    if (!arcs || arcs.length < 3 || this.stateById.size === 0) return;

    let stride = 3;
    if (arcCount !== undefined && arcCount > 0) {
      if (arcs.length >= arcCount * 6 && arcs.length % 6 === 0) stride = 6;
      else if (arcs.length >= arcCount * 4 && arcs.length % 4 === 0) stride = 4;
      else stride = 3;
    } else if (arcs.length % 6 === 0) {
      stride = 6;
    }
    const count =
      arcCount !== undefined && arcCount > 0
        ? Math.min(arcCount, Math.floor(arcs.length / stride))
        : Math.floor(arcs.length / stride);

    const maxRenderArcs = 96;
    const limit = Math.min(count, maxRenderArcs);

    const rawParsed: Array<{
      fromId: number;
      toId: number;
      volume: number;
      kind: number;
      goodId: number;
      profit: number;
      tariffPaid: number;
    }> = [];
    const pairCounts = new Map<number, number>();

    for (let i = 0; i < limit; i++) {
      const base = i * stride;
      const fromId = Math.round(arcs[base]);
      const toId = Math.round(arcs[base + 1]);
      const volume = arcs[base + 2];
      if (fromId === toId || !Number.isFinite(volume) || volume <= 0.01) continue;
      if (!this.stateById.has(fromId) || !this.stateById.has(toId)) continue;

      const kind = stride === 4 ? Math.round(arcs[base + 3]) : 0;
      const goodId = stride === 6 ? Math.round(arcs[base + 3]) : -1;
      const profit = stride === 6 && Number.isFinite(arcs[base + 4]) ? arcs[base + 4] : 0;
      const tariffPaid = stride === 6 && Number.isFinite(arcs[base + 5]) ? arcs[base + 5] : 0;
      const lo = Math.min(fromId, toId);
      const hi = Math.max(fromId, toId);
      const pairKey = (lo << 12) | hi;
      pairCounts.set(pairKey, (pairCounts.get(pairKey) ?? 0) + 1);
      rawParsed.push({ fromId, toId, volume, kind, goodId, profit, tariffPaid });
    }

    const pairCursor = new Map<number, number>();
    for (const r of rawParsed) {
      const fromState = this.stateById.get(r.fromId)!;
      const toState = this.stateById.get(r.toId)!;
      const cacheKey = (r.fromId << 10) | r.toId;
      let line = this.arcGeomCache.get(cacheKey);
      if (!line) {
        line = buildArcLine(fromState, toState);
        this.arcGeomCache.set(cacheKey, line);
      }
      const lo = Math.min(r.fromId, r.toId);
      const hi = Math.max(r.fromId, r.toId);
      const pairKey = (lo << 12) | hi;
      const total = pairCounts.get(pairKey) ?? 1;
      const idx = pairCursor.get(pairKey) ?? 0;
      pairCursor.set(pairKey, idx + 1);
      // Fan parallel corridors gracefully so multiple goods between the same realms never collide!
      const dirSign = r.fromId < r.toId ? 1 : -1;
      const pairOffset = total <= 1 ? 0 : (idx - (total - 1) * 0.5) * dirSign;

      this.activeArcs.push({
        ...r,
        pairOffset,
        line,
        screenMidX: 0,
        screenMidY: 0,
        screenStartX: 0,
        screenStartY: 0,
        screenEndX: 0,
        screenEndY: 0,
        screenCtrlX: 0,
        screenCtrlY: 0,
        pillRect: null,
        visibleOnScreen: false,
      });
    }
  }

  private measureCanvas(resetToEurope: boolean): void {
    const parent = this.overlayCanvas.parentElement;
    const rect = parent
      ? parent.getBoundingClientRect()
      : this.overlayCanvas.getBoundingClientRect();
    const w = Math.max(120, Math.round(rect.width || window.innerWidth));
    const h = Math.max(120, Math.round(rect.height || window.innerHeight));
    const qDprCap = GRAPHICS_QUALITY_META[this.graphicsQuality].dprCap;
    const baseDpr = Math.min(qDprCap, window.devicePixelRatio || 1);
    const nextDpr = Math.max(this.graphicsQuality === 'low' ? 0.72 : 0.75, baseDpr * this.autoDprScale);

    if (w !== this.cssWidth || h !== this.cssHeight || Math.abs(nextDpr - this.dpr) > 0.02 || resetToEurope) {
      this.cssWidth = w;
      this.cssHeight = h;
      this.dpr = nextDpr;
      this.overlayCanvas.width = Math.max(1, Math.round(w * nextDpr));
      this.overlayCanvas.height = Math.max(1, Math.round(h * nextDpr));
      this.overlayCanvas.style.width = '100%';
      this.overlayCanvas.style.height = '100%';
      this.glGlobe?.resize(w, h, nextDpr);
      if (!this.glGlobe && this.glCanvas) {
        this.glCanvas.width = Math.max(1, Math.round(w * nextDpr));
        this.glCanvas.height = Math.max(1, Math.round(h * nextDpr));
      }
      this.camera.setViewport(w, h, resetToEurope);
    }
  }

  private pointerToLocal(e: { clientX: number; clientY: number }): [number, number] {
    const rect = this.overlayCanvas.getBoundingClientRect();
    const rw = rect.width;
    const rh = rect.height;
    if (rw > 0 && rh > 0) {
      const qDprCap = GRAPHICS_QUALITY_META[this.graphicsQuality].dprCap;
    const baseDpr = Math.min(qDprCap, window.devicePixelRatio || 1);
    const nextDpr = Math.max(this.graphicsQuality === 'low' ? 0.72 : 0.75, baseDpr * this.autoDprScale);
      if (
        Math.round(rw) !== this.cssWidth ||
        Math.round(rh) !== this.cssHeight ||
        Math.abs(nextDpr - this.dpr) > 0.02
      ) {
        this.measureCanvas(false);
      }
      return [
        ((e.clientX - rect.left) / rw) * this.cssWidth,
        ((e.clientY - rect.top) / rh) * this.cssHeight,
      ];
    }
    return [e.clientX - rect.left, e.clientY - rect.top];
  }

  private readonly onWindowResize = (): void => {
    if (!this.destroyed) this.resize();
  };

  // ---- Input event wiring ----

  private readonly onPointerDown = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 2) return;
    const isOrbit = e.button === 2 || (e.button === 0 && e.shiftKey);
    this.activePointerId = e.pointerId;
    this.dragMode = isOrbit ? 'orbit' : 'pan';
    this.overlayCanvas.setPointerCapture(e.pointerId);
    const [x, y] = this.pointerToLocal(e);
    this.pointerDownX = x;
    this.pointerDownY = y;
    this.pointerLastX = x;
    this.pointerLastY = y;
    this.pointerLastTime = performance.now();
    this.pointerMovedDist = 0;
    if (isOrbit) {
      this.camera.beginOrbit();
      this.overlayCanvas.style.cursor = 'move';
    } else {
      this.camera.beginDrag();
      this.overlayCanvas.style.cursor = 'grabbing';
    }
  };

  private readonly onPointerMove = (e: PointerEvent): void => {
    const [x, y] = this.pointerToLocal(e);

    if (this.activePointerId === e.pointerId) {
      const now = performance.now();
      const dt = (now - this.pointerLastTime) / 1000;
      const dx = x - this.pointerLastX;
      const dy = y - this.pointerLastY;
      this.pointerMovedDist += Math.hypot(dx, dy);
      this.pointerLastX = x;
      this.pointerLastY = y;
      this.pointerLastTime = now;

      if (this.dragMode === 'orbit') {
        this.camera.orbitBy(dx, dy, dt);
      } else {
        this.camera.dragBy(dx, dy, dt);
      }
      this.sceneDirty = true;
      this.requestRender();
      return;
    }

    this.lastHoverX = x;
    this.lastHoverY = y;
    if (!this.hoverRafPending) {
      this.hoverRafPending = true;
      requestAnimationFrame(() => {
        this.hoverRafPending = false;
        if (this.destroyed || this.activePointerId !== null) return;
        this.updateHover(this.lastHoverX, this.lastHoverY);
      });
    }
  };

  private readonly onPointerUp = (e: PointerEvent): void => {
    if (this.activePointerId !== e.pointerId) return;
    const [x, y] = this.pointerToLocal(e);
    const mode = this.dragMode;

    if (this.overlayCanvas.hasPointerCapture(e.pointerId)) {
      this.overlayCanvas.releasePointerCapture(e.pointerId);
    }
    this.activePointerId = null;
    this.dragMode = 'none';
    this.lastHoverX = x;
    this.lastHoverY = y;
    this.updateHover(x, y);
    this.overlayCanvas.style.cursor = this.hoveredStateId !== null ? 'pointer' : 'grab';

    if (mode === 'orbit') {
      this.camera.endOrbit();
      if (this.pointerMovedDist > 4) {
        this.suppressNextContextMenu = true;
      } else if (e.button === 2) {
        const now = performance.now();
        if (now - this.lastRightUpMs < 360) {
          this.suppressNextContextMenu = true;
          this.camera.resetOrientation();
          this.sceneDirty = true;
        }
        this.lastRightUpMs = now;
      }
      this.requestRender();
      return;
    }

    this.camera.endDrag();

    if (this.pointerMovedDist < 5 && Math.hypot(x - this.pointerDownX, y - this.pointerDownY) < 6) {
      const picked = this.pickAt(x, y, true);
      const locId = picked?.locationId ?? null;
      const stateId = picked?.stateId ?? null;

      if (
        this.lensActive &&
        stateId !== null &&
        this.lensEligible &&
        this.lensEligible[stateId] === 1 &&
        this.callbacks.onLensClickState
      ) {
        this.callbacks.onLensClickState(stateId);
        this.sceneDirty = true;
        this.requestRender();
      } else {
        this.selectedLocId = locId;
        this.setSelectedState(stateId);
        this.callbacks.onSelectLocation?.(locId, stateId);
        this.callbacks.onSelectState?.(stateId);
      }
    } else {
      this.requestRender();
    }
  };

  private readonly onContextMenu = (e: MouseEvent): void => {
    if (this.suppressNextContextMenu || this.dragMode === 'orbit') {
      e.preventDefault();
      this.suppressNextContextMenu = false;
    }
  };

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (e.key !== 'Home') return;
    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
    ) {
      return;
    }
    this.camera.resetOrientation();
    this.sceneDirty = true;
    this.requestRender();
  };

  private readonly onPointerLeave = (): void => {
    if (
      this.activePointerId === null &&
      (this.hoveredStateId !== null || this.hoveredLocId !== null)
    ) {
      this.hoveredStateId = null;
      this.hoveredLocId = null;
      this.callbacks.onHoverLocation?.(null, null);
      this.callbacks.onHoverState?.(null);
      this.sceneDirty = true;
      this.requestRender();
    }
  };

  private readonly onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    const [x, y] = this.pointerToLocal(e);
    let dy = e.deltaY;
    if (e.deltaMode === 1) dy *= 28;
    else if (e.deltaMode === 2) dy *= 280;
    this.camera.zoomAt(x, y, dy);
    this.sceneDirty = true;
    this.requestRender();
  };

  private readonly onDoubleClick = (e: MouseEvent): void => {
    const [x, y] = this.pointerToLocal(e);
    const picked = this.pickAt(x, y, true);
    if (picked !== null) {
      const loc = this.locationById.get(picked.locationId);
      if (loc) {
        this.flyTo(
          loc.lon,
          loc.lat,
          Math.max(this.camera.getEuropeScale() * 1.9, this.camera.getScale()),
        );
      } else {
        this.flyToState(picked.stateId);
      }
      this.selectedLocId = picked.locationId;
      this.setSelectedState(picked.stateId);
      this.callbacks.onSelectLocation?.(picked.locationId, picked.stateId);
      this.callbacks.onSelectState?.(picked.stateId);
    }
  };

  private attachEvents(): void {
    this.overlayCanvas.style.cursor = 'grab';
    this.overlayCanvas.style.touchAction = 'none';
    this.overlayCanvas.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
    this.overlayCanvas.addEventListener('pointerleave', this.onPointerLeave);
    this.overlayCanvas.addEventListener('wheel', this.onWheel, { passive: false });
    this.overlayCanvas.addEventListener('dblclick', this.onDoubleClick);
    this.overlayCanvas.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('resize', this.onWindowResize);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        if (!this.destroyed) this.resize();
      });
      this.resizeObserver.observe(this.overlayCanvas.parentElement ?? this.overlayCanvas);
    }
  }

  private detachEvents(): void {
    this.overlayCanvas.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    this.overlayCanvas.removeEventListener('pointerleave', this.onPointerLeave);
    this.overlayCanvas.removeEventListener('wheel', this.onWheel);
    this.overlayCanvas.removeEventListener('dblclick', this.onDoubleClick);
    this.overlayCanvas.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('resize', this.onWindowResize);
  }

  private pickAt(x: number, y: number, exactGpu = false): { locationId: number; stateId: number } | null {
    // Use 0.002 ms CPU picking for hover/pan/zoom/inertia to avoid synchronous gl.readPixels() GPU stalls on Metal/TBDR.
    // Reserve the pixel-exact 3D-displaced GPU ID-buffer pick for actual clicks/double-clicks!
    if (!exactGpu && this.picker) {
      const ll = this.camera.safeInvert(x, y);
      if (!ll) return null;
      return this.picker.pickLonLat(ll[0], ll[1]);
    }
    const gpuPick = this.glGlobe?.pickLocationAtScreen(x, y);
    if (gpuPick !== undefined) return gpuPick;

    if (!this.picker) return null;
    const ll = this.camera.safeInvert(x, y);
    if (!ll) return null;
    return this.picker.pickLonLat(ll[0], ll[1]);
  }

  private hitTestArc(x: number, y: number): PrecomputedArc | null {
    const arcs = this.lastVisibleArcs;
    if (arcs.length === 0) return null;
    // Check midpoint pill badges first (highest precision & clickability)
    for (let i = arcs.length - 1; i >= 0; i--) {
      const a = arcs[i];
      if (!a.visibleOnScreen || !a.pillRect) continue;
      const [px, py, pw, ph] = a.pillRect;
      if (x >= px - 3 && x <= px + pw + 3 && y >= py - 3 && y <= py + ph + 3) {
        return a;
      }
    }
    // Fall back to quadratic Bezier curve proximity (<= 9 px)
    let best: PrecomputedArc | null = null;
    let bestDist2 = 9 * 9;
    for (let i = 0; i < arcs.length; i++) {
      const a = arcs[i];
      if (!a.visibleOnScreen) continue;
      const samples = 16;
      for (let s = 0; s <= samples; s++) {
        const t = s / samples;
        const omt = 1 - t;
        const cx = omt * omt * a.screenStartX + 2 * omt * t * a.screenCtrlX + t * t * a.screenEndX;
        const cy = omt * omt * a.screenStartY + 2 * omt * t * a.screenCtrlY + t * t * a.screenEndY;
        const d2 = (x - cx) * (x - cx) + (y - cy) * (y - cy);
        if (d2 < bestDist2) {
          bestDist2 = d2;
          best = a;
        }
      }
    }
    return best;
  }

  private updateHover(x: number, y: number): void {
    const arcHit = this.hitTestArc(x, y);
    if (arcHit !== this.hoveredArcRef) {
      this.hoveredArcRef = arcHit;
      this.sceneDirty = true;
      this.requestRender();
    }
    if (arcHit) {
      this.overlayCanvas.style.cursor = 'pointer';
    }

    const picked = this.pickAt(x, y, false);
    const locId = picked?.locationId ?? null;
    const stateId = picked?.stateId ?? null;

    if (locId !== this.hoveredLocId || stateId !== this.hoveredStateId) {
      this.hoveredLocId = locId;
      this.hoveredStateId = stateId;
      this.overlayCanvas.style.cursor = arcHit || stateId !== null ? 'pointer' : 'grab';
      this.callbacks.onHoverLocation?.(locId, stateId);
      this.callbacks.onHoverState?.(stateId);
      this.sceneDirty = true;
      this.requestRender();
    }
  }

  // ---- Smart RAF loop ----

  private requestRender(): void {
    if (this.destroyed) return;
    if (this.inFrame) {
      this.pendingFollowup = true;
      return;
    }
    if (this.rafId !== null) return;
    this.lastFrameTime = performance.now();
    this.rafId = requestAnimationFrame(this.frame);
  }

  /** Show only the player's (or selected state's) top 10 primary arcs on matching Trade/War modes. */
  private getVisibleArcs(): PrecomputedArc[] {
    if (this.activeArcs.length === 0) return [];
    const showTrade =
      this.mode === 'market' || (this.lensActive && /trade/i.test(this.lensLabel));
    const showWar =
      this.mode === 'warfare' || (this.lensActive && /war/i.test(this.lensLabel));
    if (!showTrade && !showWar) return [];

    const player = this.playerCountryId;
    const sel = this.selectedStateId;
    if (player === null && sel === null) return [];

    const filtered: PrecomputedArc[] = [];
    for (let i = 0; i < this.activeArcs.length; i++) {
      const arc = this.activeArcs[i];
      const matchesMode = arc.kind === 2 ? showWar : showTrade;
      if (!matchesMode) continue;
      const touchesPlayer =
        player !== null &&
        (this.owners[arc.fromId] === player || this.owners[arc.toId] === player);
      const touchesSelected =
        sel !== null && (arc.fromId === sel || arc.toId === sel);
      if (touchesPlayer || touchesSelected) {
        filtered.push(arc);
      }
    }
    if (filtered.length > 1) {
      filtered.sort((a, b) => b.volume - a.volume);
    }
    return filtered.length > 10 ? filtered.slice(0, 10) : filtered;
  }

  private readonly frame = (now: number): void => {
    this.rafId = null;
    if (this.destroyed) return;
    this.inFrame = true;
    this.pendingFollowup = false;
    let shouldContinue = false;
    try {

    const dtMs = Math.min(50, Math.max(0, now - this.lastFrameTime));
    const dtSec = dtMs / 1000;
    this.lastFrameTime = now;

    const cameraMoved = this.camera.update(dtSec);
    // Keep hover tooltip & cursor live-synced while panning/zooming via WASD, wheel, flyTo, or drag inertia (zero stuck tooltips!)
    if (
      cameraMoved &&
      this.activePointerId === null &&
      this.lastHoverX >= 0 &&
      this.lastHoverY >= 0 &&
      now - this.lastCameraHoverSyncMs >= 50
    ) {
      this.lastCameraHoverSyncMs = now;
      this.updateHover(this.lastHoverX, this.lastHoverY);
    }
    // Smoothly ease Day/Dusk/Night atmospheric color-grading when toggled (~0.55s transition, zero idle cost once settled)
    let atmoMoving = false;
    const atmoDiff = this.targetAtmoPhase - this.currentAtmoPhase;
    if (Math.abs(atmoDiff) > 0.002) {
      const step = Math.min(1, dtSec * 3.8);
      this.currentAtmoPhase += atmoDiff * step;
      if (Math.abs(this.targetAtmoPhase - this.currentAtmoPhase) <= 0.002) {
        this.currentAtmoPhase = this.targetAtmoPhase;
      } else {
        atmoMoving = true;
      }
    }

    // Continuous GPU 4-Season Cycle sync from simulation calendar (shortest circular wrap across Dec->Jan, zero VBO churn!)
    let seasonMoving = false;
    if (this.manualSeasonPhase !== null) {
      this.targetSeasonPhase = this.manualSeasonPhase;
    } else if (this.explicitSimDatePhase !== null) {
      this.targetSeasonPhase = this.explicitSimDatePhase;
    } else {
      const clk = getStoreSnapshot().clock;
      this.targetSeasonPhase = computeSeasonPhaseFromDate(clk.month, clk.day);
    }
    let sDiff = this.targetSeasonPhase - this.currentSeasonPhase;
    if (sDiff > 0.5) sDiff -= 1.0;
    if (sDiff < -0.5) sDiff += 1.0;
    if (Math.abs(sDiff) > 0.0005) {
      if (Math.abs(sDiff) > 0.28) {
        this.currentSeasonPhase = this.targetSeasonPhase;
      } else {
        const sStep = Math.min(1, dtSec * 6.0);
        this.currentSeasonPhase = (((this.currentSeasonPhase + sDiff * sStep) % 1) + 1) % 1;
        if (Math.abs(sDiff) > 0.002) seasonMoving = true;
      }
    }
    const zoomRatio = this.camera.getZoomRatio();
    const zoomStage: 1 | 2 | 3 = zoomRatio < 2.3 ? 1 : zoomRatio < 5.8 ? 2 : 3;
    const hasArcs = this.getVisibleArcs().length > 0;
    let hasActiveVfx = false;
    for (let vi = 0; vi < this.vfxRing.length; vi++) {
      const slot = this.vfxRing[vi];
      if (!slot.active) continue;
      if (now - slot.startMs >= slot.durationMs) {
        slot.active = false;
      } else {
        hasActiveVfx = true;
      }
    }
    const hasTrains =
      !this.lensActive &&
      zoomRatio >= 2.2 &&
      Boolean(this.transportRenderer?.hasAnimatedTrains());
    const hasActiveWars = !this.lensActive && Boolean(this.armyRenderer?.hasActiveWars());
    const hasCamps = !this.lensActive && Boolean(this.campRenderer?.hasCamps());
    const hasAmbient =
      !this.lensActive &&
      GRAPHICS_QUALITY_META[this.graphicsQuality].ambientLevel !== 'off' &&
      zoomRatio >= 1.4;
    const hasLivingAnim =
      hasTrains || hasActiveWars || hasCamps || hasAmbient || (!this.lensActive && zoomRatio >= 3.6);
    if (hasArcs) {
      this.arcPhase += dtSec * 34;
    }

    const camBusy = cameraMoved || this.camera.isAnimating() || atmoMoving || seasonMoving;
    const needsImmediate =
      this.sceneDirty || camBusy || this.camera.isDirty() || hasArcs || hasActiveVfx;
    // Idle Stage-3 ambient micro-animations (windmills, wagons, boats, flags, trains) throttle to ~15 FPS
    // (cuts fanless laptop GPU/battery load ~25% while keeping calm ambient motion smooth!)
    let shouldDraw = needsImmediate;
    const qIdleThrottle = GRAPHICS_QUALITY_META[this.graphicsQuality].idleThrottleMs;
    if (!shouldDraw && hasLivingAnim && now - this.lastIdleDrawMs >= qIdleThrottle) {
      shouldDraw = true;
    }
    if (shouldDraw) {
      this.lastIdleDrawMs = now;
      const t0 = performance.now();
      this.drawFrame((now - this.startTimeMs) / 1000);
      const frameCostMs = performance.now() - t0;
      this.avgFrameMs = this.avgFrameMs * 0.88 + frameCostMs * 0.12;
      // Adaptive GPU DPR scaler: High/Balanced stay rock-steady at 1.0x on HiDPI displays (zero transient FBO realloc!).
      // Falls back cleanly to 0.85x only on genuinely sustained frame pressure (>28ms EMA for 30 frames).
      if (needsImmediate && dtMs > 0 && dtMs < 150 && this.graphicsQuality !== 'low') {
        this.emaDtMs = this.emaDtMs * 0.88 + dtMs * 0.12;
        const minScale = 0.85;
        if (this.emaDtMs > 28.0) {
          this.slowFrameStreak += 1;
          this.fastFrameStreak = 0;
          if (this.slowFrameStreak >= 30 && this.autoDprScale > minScale + 0.01) {
            this.autoDprScale = minScale;
            this.slowFrameStreak = 0;
            this.emaDtMs = 16.67;
            this.measureCanvas(false);
          }
        } else if (this.emaDtMs < 17.5) {
          this.fastFrameStreak += 1;
          this.slowFrameStreak = 0;
          if (this.fastFrameStreak >= 300 && this.autoDprScale < 1.0) {
            this.autoDprScale = 1.0;
            this.fastFrameStreak = 0;
            this.measureCanvas(false);
          }
        } else {
          this.slowFrameStreak = 0;
        }
      }
      this.sceneDirty = false;
      this.camera.markClean();

      this.fpsFrames += 1;
      this.fpsAccumMs += dtMs;
      const stageChanged = zoomStage !== this.lastEmittedZoomStage;
      if ((now - this.lastFpsEmitMs >= 250 && this.fpsAccumMs > 0) || stageChanged) {
        if (this.fpsAccumMs > 0) {
          this.lastMeasuredFps = Math.min(240, Math.max(0, Math.round((this.fpsFrames * 1000) / this.fpsAccumMs)));
          this.fpsFrames = 0;
          this.fpsAccumMs = 0;
        }
        this.lastEmittedZoomStage = zoomStage;
        this.lastFpsEmitMs = now;
        this.callbacks.onFps?.(this.lastMeasuredFps);
        this.callbacks.onTelemetry?.({
          fps: this.lastMeasuredFps,
          zoomRatio,
          zoomStage,
        });
      }

      if (typeof window !== 'undefined') {
        const pt = this.perfTelemetry;
        pt.avgFrameMs = Number(this.avgFrameMs.toFixed(2));
        pt.fps = this.lastMeasuredFps;
        if (this.glGlobe) {
          const st = this.glGlobe.getPerfStats();
          pt.shadowSkipped = st.shadowSkipped;
          pt.shadowDrawn = st.shadowDrawn;
          pt.drawCalls = st.drawCalls;
          pt.forestInstances = st.forestInstances;
          pt.cityInstances = st.cityInstances;
          pt.terrainMatSize = st.terrainMatSize;
          pt.iblSource = st.iblSource;
          pt.glbLoadedCount = st.glbLoadedCount;
          pt.neuralNraoCount = st.neuralNraoCount;
        }
        pt.seasonPhase = Number(this.currentSeasonPhase.toFixed(3));
        pt.dpr = Number(this.dpr.toFixed(2));
        pt.zoomRatio = Number(zoomRatio.toFixed(2));
        pt.quality = this.graphicsQuality;
        (window as unknown as { __SA_PERF__?: typeof pt }).__SA_PERF__ = pt;
      }
    }

      shouldContinue =
        this.camera.isAnimating() || atmoMoving || seasonMoving || hasArcs || hasLivingAnim || hasActiveVfx;
    } finally {
      this.inFrame = false;
    }
    if (
      !this.destroyed &&
      this.rafId === null &&
      (this.pendingFollowup || this.sceneDirty || shouldContinue)
    ) {
      this.pendingFollowup = false;
      this.rafId = requestAnimationFrame(this.frame);
    }
  };

  /** Emits a crisp 2D expanding ring + floating delta label over a province centroid (zero-alloc ring buffer). */
  emitMapVfx(
    stateId: number,
    kind: 'build' | 'law' | 'tech' | 'milestone' | 'relief' | 'crisis',
    label: string,
  ): void {
    if (!this.stateById.has(stateId)) return;
    const slot = this.vfxRing[this.vfxCursor];
    this.vfxCursor = (this.vfxCursor + 1) % this.vfxRing.length;
    slot.active = true;
    slot.stateId = stateId;
    slot.kind = kind;
    slot.label = label;
    slot.startMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    slot.durationMs = kind === 'build' ? 2100 : kind === 'crisis' ? 2600 : 2800;
    this.sceneDirty = true;
    this.requestRender();
  }

  private drawMapVfx(ctx: CanvasRenderingContext2D, camVec: [number, number, number]): void {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    let any = false;
    for (let i = 0; i < this.vfxRing.length; i++) {
      if (this.vfxRing[i].active) {
        any = true;
        break;
      }
    }
    if (!any) return;

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    for (let i = 0; i < this.vfxRing.length; i++) {
      const slot = this.vfxRing[i];
      if (!slot.active) continue;
      const elapsed = now - slot.startMs;
      if (elapsed >= slot.durationMs) {
        slot.active = false;
        continue;
      }
      const st = this.stateById.get(slot.stateId);
      if (!st) continue;
      const dot =
        st.centroid3d[0] * camVec[0] +
        st.centroid3d[1] * camVec[1] +
        st.centroid3d[2] * camVec[2];
      if (dot < 0.08) continue;
      const pt = this.projectLonLatFn(st.lon, st.lat);
      if (!pt) continue;
      const [px, py] = pt;
      if (px < -60 || px > this.cssWidth + 60 || py < -60 || py > this.cssHeight + 60) continue;

      const t = Math.max(0, Math.min(1, elapsed / slot.durationMs));
      const easeOut = 1 - Math.pow(1 - t, 3);
      const alpha = t < 0.16 ? t / 0.16 : 1 - (t - 0.16) / 0.84;

      let ringRgb = '238, 196, 98';
      let textColor = '#fbe29b';
      if (slot.kind === 'relief') {
        ringRgb = '106, 224, 156';
        textColor = '#9df0be';
      } else if (slot.kind === 'tech') {
        ringRgb = '112, 204, 240';
        textColor = '#a8e4ff';
      } else if (slot.kind === 'crisis') {
        ringRgb = '232, 92, 82';
        textColor = '#ffb4ad';
      } else if (slot.kind === 'law' || slot.kind === 'milestone') {
        ringRgb = '246, 212, 118';
        textColor = '#fff0bc';
      }

      const maxR = slot.kind === 'build' ? 36 : 58;
      const radius = 8 + easeOut * maxR;
      ctx.globalAlpha = Math.max(0, alpha * 0.85);
      ctx.strokeStyle = `rgb(${ringRgb})`;
      ctx.lineWidth = slot.kind === 'build' ? 2.1 : 2.8;
      ctx.beginPath();
      ctx.arc(px, py, radius, 0, Math.PI * 2);
      ctx.stroke();

      if (slot.kind === 'milestone' || slot.kind === 'law' || slot.kind === 'tech') {
        const innerR = 6 + easeOut * (maxR * 0.56);
        ctx.globalAlpha = Math.max(0, alpha * 0.5);
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(px, py, innerR, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Floating delta pill text rising gently above centroid
      const riseY = py - 14 - easeOut * (slot.kind === 'build' ? 32 : 44);
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.font =
        slot.kind === 'build'
          ? '700 12px "Inter", system-ui, sans-serif'
          : '700 13px "Crimson Pro", "Georgia", serif';
      ctx.strokeStyle = 'rgba(14, 10, 6, 0.92)';
      ctx.lineWidth = 3.2;
      ctx.strokeText(slot.label, px, riseY);
      ctx.fillStyle = textColor;
      ctx.fillText(slot.label, px, riseY);
    }
    ctx.restore();
  }

  /** Exact CPU elevation radial boost matching WebGLGlobe squeezed LOCATIONS_VS formula. */
  private sampleTerrainRadialBoost(lon: number, lat: number): number {
    let elevFactor = 0;
    const eu = this.europeTerrain;
    const as = this.asiaTerrain;
    const wd = this.worldTerrain;
    if (
      eu &&
      lon >= eu.minLon &&
      lon <= eu.maxLon &&
      lat >= eu.minLat &&
      lat <= eu.maxLat
    ) {
      elevFactor = sampleTerrainElevFactorFromPack(eu, lon, lat);
    } else if (
      as &&
      lon >= as.minLon &&
      lon <= as.maxLon &&
      lat >= as.minLat &&
      lat <= as.maxLat
    ) {
      elevFactor = sampleTerrainElevFactorFromPack(as, lon, lat);
    } else {
      let matchedExtra = false;
      for (let i = 0; i < this.extraTerrains.length; i++) {
        const p = this.extraTerrains[i];
        if (lon >= p.minLon && lon <= p.maxLon && lat >= p.minLat && lat <= p.maxLat) {
          elevFactor = sampleTerrainElevFactorFromPack(p, lon, lat);
          matchedExtra = true;
          break;
        }
      }
      if (
        !matchedExtra &&
        wd &&
        lon >= wd.minLon &&
        lon <= wd.maxLon &&
        lat >= wd.minLat &&
        lat <= wd.maxLat
      ) {
        elevFactor = sampleTerrainElevFactorFromPack(wd, lon, lat);
      }
    }
    if (elevFactor <= 0) return 0;
    const tiltT = smoothstep(0.04, 0.48, this.camera.getTiltRad());
    const reliefAmp = 0.0036 + tiltT * 0.0040;
    return elevFactor * reliefAmp;
  }

  /** Updates active wars, strategic theaters, and national military power for 3D map armies & fleets. */
  setWarRoom(
    warRoom: WarRoomView | null,
    countriesCompact?: readonly CompactCountryMilitary[] | null,
  ): void {
    this.pendingWarRoom = warRoom;
    if (countriesCompact !== undefined) {
      this.pendingCountriesMilitary = countriesCompact;
    }
    this.armyRenderer?.setWarRoom(warRoom, countriesCompact);
    this.sceneDirty = true;
    this.requestRender();
  }

  /** Updates a country's live governance law so fluttering flags & territory patterns reflect regime changes. */
  setCountryGovernance(countryId: number, governanceLaw: number): void {
    if (this.countryGovernanceOverrides.get(countryId) === governanceLaw) return;
    this.countryGovernanceOverrides.set(countryId, governanceLaw);
    this.armyRenderer?.setGovernanceOverrides(this.countryGovernanceOverrides);
    this.syncPoliticalFlags();
    this.uploadPalette();
    this.sceneDirty = true;
    this.requestRender();
  }

  /** Marks war-occupied provinces with diagonal frontline occupation stripes on the 3D globe. */
  setOccupiedStates(occupiedStateIds: readonly number[]): void {
    if (
      occupiedStateIds.length === this.occupiedStateSet.size &&
      occupiedStateIds.every((id) => this.occupiedStateSet.has(id))
    ) {
      return;
    }
    this.occupiedStateSet = new Set(occupiedStateIds);
    this.uploadPalette();
    this.sceneDirty = true;
    this.requestRender();
  }

  /** Forwards live state ownership & per-country governance laws to CityRenderer for fluttering flags. */
  private syncPoliticalFlags(): void {
    if (!this.cityRenderer || this.owners.length === 0) return;
    const countryKeys: string[] = [];
    const govByCountry: Record<number, number> = {};
    const countries = getBookmarkCountries(this.activeBookmark);
    const maxCid = countries.length;
    for (let cid = 0; cid < maxCid; cid++) {
      const seed = countries[cid] ?? getCountryById(cid);
      if (!seed) continue;
      countryKeys[cid] = seed.key;
      govByCountry[cid] = this.countryGovernanceOverrides.get(cid) ?? seed.laws[0] ?? 0;
    }
    this.cityRenderer.setPoliticalOwners(this.owners, govByCountry, countryKeys);
  }

  /** Uploads 3D WebGL miniature city instances ONLY when settlement tiers/capitals/era change. */
  private syncCityMeshes(force: boolean): void {
    if (!this.glGlobe || !this.cityRenderer) return;
    const ver = this.cityRenderer.getCityMeshVersion();
    if (!force && ver === this.lastUploadedCityVersion) return;
    this.lastUploadedCityVersion = ver;
    this.glGlobe.setCitySettlements(this.cityRenderer.getCityMeshSeeds(), this.simYear);
  }

  /** Uploads 3D WebGL terrain-draped road/rail ribbons ONLY when geometry, tiers, or built rails change. */
  private syncRoadMeshes(force: boolean): void {
    if (!this.glGlobe || !this.transportRenderer) return;
    const ver = this.transportRenderer.getRoadMeshVersion();
    if (!force && ver === this.lastUploadedRoadVersion) return;
    this.lastUploadedRoadVersion = ver;
    this.glGlobe.setRoadNetwork(this.transportRenderer.getGroundRoadPolylines());
  }

  // ---- Frame render: WebGL2 base + Living World transparent Canvas 2D overlay ----

  private drawFrame(timeSec = 0): void {
    const w = this.cssWidth;
    const h = this.cssHeight;
    const cx = w * 0.5;
    const cy = h * 0.5;
    const r = this.camera.getSphereRadiusPx();
    const zoomRatio = this.camera.getZoomRatio();
    const [camLon, camLat] = this.camera.getLonLat();
    const camVec = this.camera.getCenter3d();
    const cosCone = this.camera.getCosCone();

    const mapStyle: 0 | 1 | 2 | 3 = this.lensActive
      ? 3
      : this.mode === 'political'
        ? 0
        : this.mode === 'terrain'
          ? 1
          : 2;

    const tiltRad = this.camera.getTiltRad();
    const yawRad = this.camera.getYawRad();
    const perspFocalPx = this.camera.getPerspFocalPx();

    const hoveredCountryId =
      this.hoveredStateId !== null ? (this.owners[this.hoveredStateId] ?? -1) : -1;

    // 1. WebGL2 Sphere Globe (zero-alloc reusable params struct)
    const profOn =
      typeof window !== 'undefined' &&
      Boolean((window as unknown as { __SA_ENABLE_GPU_PROFILE__?: boolean }).__SA_ENABLE_GPU_PROFILE__);
    const glT0 = profOn ? performance.now() : 0;
    if (this.glGlobe) {
      const rp = this.glRenderParams;
      rp.width = w;
      rp.height = h;
      rp.dpr = this.dpr;
      rp.lonDeg = camLon;
      rp.latDeg = camLat;
      rp.scale = this.camera.getScale();
      rp.zoomRatio = zoomRatio;
      rp.hoveredLocId = this.hoveredLocId;
      rp.selectedLocId = this.selectedLocId;
      rp.hoveredStateId = this.hoveredStateId;
      rp.selectedStateId = this.selectedStateId;
      rp.hoveredCountryId = hoveredCountryId;
      rp.mapStyle = mapStyle;
      rp.tiltRad = tiltRad;
      rp.yawRad = yawRad;
      rp.perspFocalPx = perspFocalPx;
      rp.animTimeSec = timeSec;
      rp.dayNightPhase = this.currentAtmoPhase;
      rp.seasonPhase = this.currentSeasonPhase;
      const qMeta = GRAPHICS_QUALITY_META[this.graphicsQuality];
      rp.cloudStrength = qMeta.clouds ? (this.graphicsQuality === 'balanced' ? 0.55 : 1.0) : 0.0;
      rp.roadEraStage = this.transportRenderer?.getRoadEraStage() ?? 0;
      this.glGlobe.render(rp);
    }
    const c2dT0 = profOn ? performance.now() : 0;

    // 2. Transparent Living World Canvas 2D Overlay
    const ctx = this.ctx;
    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    ctx.save();
    // Skip expensive Skia anti-aliased circle stencil clip whenever the entire viewport sits strictly inside the globe!
    if (tiltRad <= 1e-4 && Math.hypot(cx, cy) > r - 2) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.clip();
    }

    // 2.0 Far-Zoom Antique Cartographic Ocean Folklore Illustrations (copperplate engravings fading out smoothly as zoom > 2.2x!)
    if (zoomRatio < 4.2 && !this.lensActive) {
      if (!this.folkloreLoaded && typeof Image !== 'undefined') {
        this.folkloreLoaded = true;
        const base = import.meta.env.BASE_URL;
        (['serpent', 'galleon', 'compass', 'whale'] as const).forEach((k) => {
          const img = new Image();
          img.onload = () => {
            this.folkloreImgs[k] = img;
            this.sceneDirty = true;
            this.requestRender();
          };
          img.src = `${base}assets/map/folklore-${k}.png`;
        });
      }
      const paperAlpha = Math.max(0, Math.min(1, 1 - (zoomRatio - 2.1) / 1.9));
      const nightDamp = 1 - Math.max(0, Math.min(0.65, (this.currentAtmoPhase - 0.35) * 1.1));
      const alpha = paperAlpha * 0.56 * nightDamp;
      if (alpha > 0.02) {
        const spots: ReadonlyArray<{ key: 'serpent' | 'galleon' | 'compass' | 'whale'; lon: number; lat: number; sizePx: number }> = [
          { key: 'compass', lon: -15.0, lat: 45.0, sizePx: 118 },
          { key: 'compass', lon: 17.5, lat: 35.0, sizePx: 66 },
          { key: 'galleon', lon: -19.5, lat: 38.6, sizePx: 108 },
          { key: 'serpent', lon: -4.8, lat: 62.2, sizePx: 98 },
          { key: 'whale', lon: -24.5, lat: 52.8, sizePx: 96 },
        ];
        const scaleZoom = Math.max(0.65, Math.min(1.55, zoomRatio / 1.55));
        ctx.save();
        ctx.globalAlpha = alpha;
        for (const sp of spots) {
          const img = this.folkloreImgs[sp.key];
          if (!img || !img.complete || img.naturalWidth === 0) continue;
          const pt = this.projectLonLatFn(sp.lon, sp.lat);
          if (!pt) continue;
          const dw = sp.sizePx * scaleZoom;
          const dh = dw * (img.naturalHeight / img.naturalWidth);
          if (pt[0] + dw < 0 || pt[0] - dw > w || pt[1] + dh < 0 || pt[1] - dh > h) continue;
          ctx.drawImage(img, pt[0] - dw * 0.5, pt[1] - dh * 0.5, dw, dh);
        }
        ctx.restore();
      }
    }

    const fastSpin = this.camera.isFastSpinning();
    const tp = profOn ? [performance.now()] : null;

    // 2a. Curved Cartographic River Labels & Uncarved Minor Lakes (3D animated river water renders natively in WebGL2 Pass 2.2!)
    this.riverRenderer?.draw(
      ctx,
      this.dioramaProjection,
      camVec,
      zoomRatio,
      this.lensActive,
      timeSec,
      this.projectLonLatFn,
      fastSpin,
      this.glGlobe !== null,
    );
    if (tp) tp.push(performance.now());

    // 2a-water. Curved Cartographic Sea, Ocean, Gulf, Bay, Strait & Lake Names (etched beneath trade pills, cities & realm labels)
    drawWaterLabels(
      ctx,
      this.waterLabels,
      this.projectLonLatFn,
      camVec,
      cosCone,
      zoomRatio,
      w,
      h,
      this.mode === 'political' ? 'political' : this.mode === 'terrain' ? 'terrain' : 'other',
      this.lensActive,
      this.currentAtmoPhase,
      fastSpin,
    );
    if (tp) tp.push(performance.now());

    // 2a-bis. Living Provincial Countryside Diorama (skip 2D wagons when WebGL2 renders ground-synced 3D wagons!)
    if (!this.lensActive && GRAPHICS_QUALITY_META[this.graphicsQuality].countryside) {
      this.countrysideRenderer?.draw(
        ctx,
        this.camera,
        mapStyle,
        timeSec,
        this.elevationBoostFn,
        fastSpin,
        this.glGlobe !== null,
      );
    }
    if (tp) tp.push(performance.now());

    // 2b. Subtle Stone/Iron Bridges & Animated Trains (3D ground roads/rails rendered in WebGL2 Pass 2.5)
    this.transportRenderer?.draw(
      ctx,
      this.dioramaProjection,
      camVec,
      zoomRatio,
      timeSec,
      this.lensActive,
      this.camera,
      this.elevationBoostFn,
      this.glGlobe !== null,
    );
    if (tp) tp.push(performance.now());

    // 2c. Player top-10 Trade / Warfare arcs (curved Bezier corridors, direction chevrons, good pills & hover dossier!)
    const visibleArcs = this.getVisibleArcs();
    this.lastVisibleArcs = visibleArcs;
    if (visibleArcs.length > 0) {
      const player = this.playerCountryId;
      const getArcRole = (a: PrecomputedArc): { label: string; color: string; textColor: string; glow: string } => {
        if (a.kind === 2) {
          return { label: 'WAR / BLOCKADE', color: '#e85b52', textColor: '#ff8a80', glow: 'rgba(232, 91, 82, 0.28)' };
        }
        const fromOwner = this.owners[a.fromId];
        const toOwner = this.owners[a.toId];
        if (player !== null && fromOwner === player) {
          if (a.profit < -0.05) {
            return { label: 'EXPORT (LOSS)', color: '#ea9252', textColor: '#f7b476', glow: 'rgba(234, 146, 82, 0.26)' };
          }
          return { label: 'EXPORT', color: '#58d68b', textColor: '#7cf0aa', glow: 'rgba(88, 214, 139, 0.26)' };
        }
        if (player !== null && toOwner === player) {
          if (a.profit < -0.05) {
            return { label: 'IMPORT (COST)', color: '#ea9252', textColor: '#f7b476', glow: 'rgba(234, 146, 82, 0.26)' };
          }
          return { label: 'IMPORT', color: '#56c2eb', textColor: '#78d8ff', glow: 'rgba(86, 194, 235, 0.26)' };
        }
        return { label: a.kind === 1 ? 'RE-EXPORT' : 'TRADE', color: '#efbf6d', textColor: '#f7d894', glow: 'rgba(239, 191, 109, 0.22)' };
      };

      const hasHoveredArc = this.hoveredArcRef !== null;
      const placedPills: Array<[number, number, number, number]> = [];
      const drawnHubs = new Map<number, string>();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // First pass: curved corridor paths, animated directional chevrons, and endpoint hubs
      for (let i = 0; i < visibleArcs.length; i++) {
        const arc = visibleArcs[i];
        const fromSt = this.stateById.get(arc.fromId);
        const toSt = this.stateById.get(arc.toId);
        arc.visibleOnScreen = false;
        arc.pillRect = null;
        if (!fromSt || !toSt) continue;

        const p0 = this.projectLonLatFn(fromSt.lon, fromSt.lat);
        const p1 = this.projectLonLatFn(toSt.lon, toSt.lat);
        if (!p0 || !p1) continue;

        const dx = p1[0] - p0[0];
        const dy = p1[1] - p0[1];
        const dist = Math.hypot(dx, dy);
        if (dist < 14) continue;

        // Gentle cartographic arc curvature + perpendicular fan offset for parallel multi-good routes
        const nx = -dy / dist;
        const ny = dx / dist;
        const baseBow = Math.min(44, dist * 0.14) * (arc.fromId < arc.toId ? 1 : -1);
        const offset = baseBow + arc.pairOffset * Math.min(28, 16 + dist * 0.045);
        const ctrlX = (p0[0] + p1[0]) * 0.5 + nx * offset;
        const ctrlY = (p0[1] + p1[1]) * 0.5 + ny * offset;
        const midX = 0.25 * p0[0] + 0.5 * ctrlX + 0.25 * p1[0];
        const midY = 0.25 * p0[1] + 0.5 * ctrlY + 0.25 * p1[1];

        arc.screenStartX = p0[0];
        arc.screenStartY = p0[1];
        arc.screenEndX = p1[0];
        arc.screenEndY = p1[1];
        arc.screenCtrlX = ctrlX;
        arc.screenCtrlY = ctrlY;
        arc.screenMidX = midX;
        arc.screenMidY = midY;
        arc.visibleOnScreen = true;

        const isHovered = arc === this.hoveredArcRef;
        const dimAlpha = hasHoveredArc && !isHovered ? 0.26 : 1.0;
        const role = getArcRole(arc);
        const width = Math.max(1.5, Math.min(4.0, 1.15 + Math.log10(arc.volume + 1) * 1.25)) + (isHovered ? 1.1 : 0);

        ctx.save();
        ctx.globalAlpha = dimAlpha;

        // Soft dark grounding casing for high contrast over both dark seas and bright plains
        ctx.beginPath();
        ctx.moveTo(p0[0], p0[1]);
        ctx.quadraticCurveTo(ctrlX, ctrlY, p1[0], p1[1]);
        ctx.strokeStyle = isHovered ? 'rgba(14, 11, 8, 0.78)' : 'rgba(14, 11, 8, 0.45)';
        ctx.lineWidth = width + 2.4;
        ctx.stroke();

        // Translucent solid corridor ribbon
        ctx.beginPath();
        ctx.moveTo(p0[0], p0[1]);
        ctx.quadraticCurveTo(ctrlX, ctrlY, p1[0], p1[1]);
        ctx.strokeStyle = role.glow;
        ctx.lineWidth = width + 0.9;
        ctx.stroke();

        // Crisp dashed flow core moving strictly from Exporter -> Importer
        ctx.beginPath();
        ctx.moveTo(p0[0], p0[1]);
        ctx.quadraticCurveTo(ctrlX, ctrlY, p1[0], p1[1]);
        ctx.setLineDash([8, 9]);
        const speedMult = 0.65 + Math.min(0.95, Math.log10(arc.volume + 1) * 0.35);
        ctx.lineDashOffset = -this.arcPhase * (arc.kind === 2 ? 0.75 : speedMult);
        ctx.strokeStyle = role.color;
        ctx.lineWidth = width * 0.92;
        ctx.stroke();
        ctx.setLineDash([]);

        // Animated directional flow chevrons (>>> strictly Exporter -> Importer!)
        const chevCount = Math.max(2, Math.min(5, Math.floor(dist / 78)));
        const flowT = (this.arcPhase * 0.0085 * speedMult) % 1;
        ctx.strokeStyle = isHovered ? '#fff8e8' : role.color;
        ctx.lineWidth = Math.max(1.4, width * 0.7);
        const chevSize = Math.max(3.6, Math.min(5.6, width + 1.8));
        for (let c = 0; c < chevCount; c++) {
          const t = (c / chevCount + flowT) % 1;
          if (t < 0.08 || t > 0.92) continue;
          const omt = 1 - t;
          const px = omt * omt * p0[0] + 2 * omt * t * ctrlX + t * t * p1[0];
          const py = omt * omt * p0[1] + 2 * omt * t * ctrlY + t * t * p1[1];
          const tx = 2 * omt * (ctrlX - p0[0]) + 2 * t * (p1[0] - ctrlX);
          const ty = 2 * omt * (ctrlY - p0[1]) + 2 * t * (p1[1] - ctrlY);
          const ang = Math.atan2(ty, tx);
          ctx.beginPath();
          ctx.moveTo(px - Math.cos(ang - 0.58) * chevSize, py - Math.sin(ang - 0.58) * chevSize);
          ctx.lineTo(px + Math.cos(ang) * (chevSize * 0.35), py + Math.sin(ang) * (chevSize * 0.35));
          ctx.lineTo(px - Math.cos(ang + 0.58) * chevSize, py - Math.sin(ang + 0.58) * chevSize);
          ctx.stroke();
        }
        ctx.restore();

        drawnHubs.set(arc.fromId, role.color);
        if (!drawnHubs.has(arc.toId)) drawnHubs.set(arc.toId, role.color);
      }

      // Draw crisp endpoint origin/destination pins
      for (const [sid, color] of drawnHubs) {
        const s = this.stateById.get(sid);
        if (!s) continue;
        const dot =
          s.centroid3d[0] * camVec[0] +
          s.centroid3d[1] * camVec[1] +
          s.centroid3d[2] * camVec[2];
        if (dot < 0.05) continue;
        const pt = this.projectLonLatFn(s.lon, s.lat);
        if (!pt) continue;
        ctx.beginPath();
        ctx.arc(pt[0], pt[1], 3.3, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
        ctx.strokeStyle = 'rgba(18, 13, 9, 0.92)';
        ctx.lineWidth = 1.25;
        ctx.stroke();
      }

      // Second pass: rotated cartographic labels running cleanly ALONG each curved corridor (no chunky horizontal boxes!)
      ctx.font = '700 10.5px "Inter", system-ui, -apple-system, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'center';
      for (let i = 0; i < visibleArcs.length; i++) {
        const arc = visibleArcs[i];
        if (!arc.visibleOnScreen) continue;
        const isHovered = arc === this.hoveredArcRef;
        const good = arc.goodId >= 0 && arc.goodId < GOODS.length ? GOODS[arc.goodId] : null;
        if (!good && arc.kind !== 2) continue;
        const dx = arc.screenEndX - arc.screenStartX;
        const dy = arc.screenEndY - arc.screenStartY;
        const screenDist = Math.hypot(dx, dy);
        if (!isHovered && screenDist < 54) continue;

        const role = getArcRole(arc);
        const arrow =
          player !== null && this.owners[arc.fromId] === player
            ? '↗ '
            : player !== null && this.owners[arc.toId] === player
              ? '↙ '
              : '→ ';
        const volStr = arc.volume >= 100 ? `${Math.round(arc.volume)}` : arc.volume.toFixed(arc.volume >= 10 ? 0 : 1);
        const label = arc.kind === 2 ? `Blockade · ${volStr}` : `${arrow}${good!.name} · ${volStr}`;
        const arcWKey = `arc|${label}`;
        let textW = this.labelWidthCache.get(arcWKey);
        if (textW === undefined) {
          textW = ctx.measureText(label).width;
          if (this.labelWidthCache.size > 2048) this.labelWidthCache.clear();
          this.labelWidthCache.set(arcWKey, textW);
        }
        const totalW = textW + (good ? 11 : 0);

        // Keep label readable left-to-right and always right-side-up along the Bezier tangent at t = 0.5
        let ang = Math.atan2(dy, dx);
        if (ang > Math.PI * 0.5 || ang < -Math.PI * 0.5) {
          ang += Math.PI;
        }
        // Offset perpendicular above the dashed corridor line so flow arrows stay clear
        const perpX = Math.sin(ang);
        const perpY = -Math.cos(ang);
        const lift = isHovered ? 10 : 8.5;
        const lx = arc.screenMidX + perpX * lift;
        const ly = arc.screenMidY + perpY * lift;

        // Compact screen-aligned bounding box for collision avoidance & hover hit testing
        const absC = Math.abs(Math.cos(ang));
        const absS = Math.abs(Math.sin(ang));
        const bw = totalW * absC + 14 * absS;
        const bh = totalW * absS + 14 * absC;
        const bx = lx - bw * 0.5;
        const by = ly - bh * 0.5;

        if (!isHovered) {
          let overlaps = false;
          for (const [ox, oy, ow, oh] of placedPills) {
            if (bx < ox + ow + 3 && bx + bw + 3 > ox && by < oy + oh + 3 && by + bh + 3 > oy) {
              overlaps = true;
              break;
            }
          }
          if (overlaps) continue;
        }
        placedPills.push([bx, by, bw, bh]);
        arc.pillRect = [bx, by, bw, bh];

        ctx.save();
        ctx.translate(lx, ly);
        ctx.rotate(ang);
        ctx.globalAlpha = hasHoveredArc && !isHovered ? 0.28 : 0.98;

        const textOffsetX = good ? 5.5 : 0;
        // Subtle cartographic halo for crisp legibility over sea, mountains, and country borders
        ctx.strokeStyle = isHovered ? 'rgba(8, 6, 4, 0.96)' : 'rgba(12, 10, 8, 0.90)';
        ctx.lineWidth = isHovered ? 4.0 : 3.2;
        ctx.lineJoin = 'round';
        ctx.miterLimit = 2;
        ctx.strokeText(label, textOffsetX, 0);

        // Commodity color swatch dot riding along the same baseline
        if (good) {
          const dotX = -totalW * 0.5 + 3.5;
          ctx.beginPath();
          ctx.arc(dotX, 0, 3.1, 0, Math.PI * 2);
          ctx.fillStyle = good.color;
          ctx.fill();
          ctx.strokeStyle = 'rgba(12, 10, 8, 0.92)';
          ctx.lineWidth = 1.0;
          ctx.stroke();
        }

        // Color-coded text matching the corridor role/profit health
        ctx.fillStyle = isHovered ? '#fff9e6' : role.textColor;
        ctx.fillText(label, textOffsetX, 0);
        ctx.restore();
      }

      // Third pass: sleek floating hover dossier card for the hovered trade corridor
      if (this.hoveredArcRef && this.hoveredArcRef.visibleOnScreen) {
        const a = this.hoveredArcRef;
        const role = getArcRole(a);
        const fromOwner = this.owners[a.fromId];
        const toOwner = this.owners[a.toId];
        const fromName = getCountryById(fromOwner)?.shortName ?? this.stateById.get(a.fromId)?.name ?? 'Origin';
        const toName = getCountryById(toOwner)?.shortName ?? this.stateById.get(a.toId)?.name ?? 'Destination';
        const good = a.goodId >= 0 && a.goodId < GOODS.length ? GOODS[a.goodId] : null;
        const title = `${fromName}  →  ${toName}`;
        const sub = `${role.label}${good ? ` · ${good.name}` : ''}`;
        const volLine = `Volume: ${a.volume.toFixed(1)} units/wk`;
        const profitSign = a.profit >= 0 ? '+' : '';
        const profitLine = `Profit: ${profitSign}£${a.profit.toFixed(1)}/wk   Tariff: £${a.tariffPaid.toFixed(1)}/wk`;

        const cardW = Math.max(210, Math.ceil(Math.max(title.length * 6.8, profitLine.length * 5.8) + 28));
        const cardH = 74;
        let cx = Math.round(a.screenMidX - cardW * 0.5);
        let cy = Math.round(a.screenMidY - cardH - 18);
        if (cx < 16) cx = 16;
        if (cx + cardW > w - 16) cx = w - cardW - 16;
        if (cy < 54) cy = Math.round(a.screenMidY + 18);

        ctx.save();
        ctx.fillStyle = 'rgba(20, 16, 12, 0.96)';
        ctx.strokeStyle = role.color;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.roundRect(cx, cy, cardW, cardH, 8);
        ctx.fill();
        ctx.stroke();

        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.font = '700 12px "Inter", system-ui, sans-serif';
        ctx.fillStyle = '#f8efd9';
        ctx.fillText(title, cx + 12, cy + 10);

        ctx.font = '600 10px "Inter", system-ui, sans-serif';
        ctx.fillStyle = role.color;
        ctx.fillText(sub, cx + 12, cy + 28);

        ctx.font = '500 10.5px "Inter", system-ui, sans-serif';
        ctx.fillStyle = '#d8ccb4';
        ctx.fillText(volLine, cx + 12, cy + 43);

        ctx.fillStyle = a.profit >= 0 ? '#7be2a0' : '#f09464';
        ctx.fillText(profitLine, cx + 12, cy + 57);
        ctx.restore();
      }
    }

    // 2c-bis. Foreshortened City Ground Plazas, Moored Harbor Boats & Smoke under WebGL2 3D Cities
    if (tp) tp.push(performance.now());
    this.cityRenderer?.draw(
      ctx,
      this.dioramaProjection,
      camVec,
      cosCone,
      zoomRatio,
      w,
      h,
      timeSec,
      this.lensActive,
      this.projectLonLatFn,
      tiltRad,
      this.glGlobe !== null,
      fastSpin,
    );
    if (tp) tp.push(performance.now());

    // 2c-ter. Living 3D-Projected Peacetime Garrisons, Naval Squadrons & Wartime Field Armies + Battle FX
    this.armyRenderer?.draw(
      ctx,
      camVec,
      cosCone,
      zoomRatio,
      w,
      h,
      timeSec,
      this.lensActive,
      this.projectLonLatFn,
      fastSpin,
    );

    // 2c-quater. Upgradeable 3D-Projected Landless Camp Dioramas (modules 0..5)
    this.campRenderer?.draw(
      ctx,
      camVec,
      cosCone,
      zoomRatio,
      w,
      h,
      timeSec,
      this.lensActive,
      this.projectLonLatFn,
      fastSpin,
      this.currentAtmoPhase,
    );

    // 2c-quinquies. Living 3D World Ambient FX (smoke wisps, trade ships, caravans, orbital clouds, dusk lanterns)
    this.globeAmbient.draw(
      ctx,
      camVec,
      cosCone,
      zoomRatio,
      w,
      h,
      timeSec,
      this.currentAtmoPhase,
      this.techLevel,
      this.lensActive,
      fastSpin,
      GRAPHICS_QUALITY_META[this.graphicsQuality].ambientLevel,
      this.projectLonLatFn,
    );
    if (tp) tp.push(performance.now());

    // 2d. Gold Capital Stars & City-State Harbor Diamonds (registered in unified collision obstacles!)
    const markerObstacles = this.markerObstacles;
    const obstaclePool = this.markerObstaclePool;
    markerObstacles.length = 0;
    let obstacleCount = 0;
    if (zoomRatio >= 1.8 && !this.lensActive) {
      const starScale = Math.max(3.6, Math.min(6.4, 2.8 + zoomRatio * 0.45));
      for (const sid of this.capitalStateIds) {
        const s = this.stateById.get(sid);
        if (!s) continue;
        const dot =
          s.centroid3d[0] * camVec[0] +
          s.centroid3d[1] * camVec[1] +
          s.centroid3d[2] * camVec[2];
        if (dot < cosCone) continue;
        const pt = this.projectLonLatFn(s.lon, s.lat);
        if (!pt) continue;
        if (pt[0] < 8 || pt[0] > w - 8 || pt[1] < 8 || pt[1] > h - 8) continue;
        const sy = pt[1] - (zoomRatio >= 2.6 ? 9 : 0);
        drawGoldStar(ctx, pt[0], sy, starScale, starScale * 0.46);
        let obs = obstaclePool[obstacleCount];
        if (!obs) {
          obs = { x: 0, y: 0, r: 0 };
          obstaclePool[obstacleCount] = obs;
        }
        obs.x = pt[0];
        obs.y = sy;
        obs.r = starScale + 7;
        markerObstacles.push(obs);
        obstacleCount++;
      }
    }

    const showDeepDetails = zoomRatio >= 3.0;
    if (showDeepDetails && this.cityStateIds.length > 0) {
      const dSize = Math.max(3.6, Math.min(5.4, 2.8 + zoomRatio * 0.25));
      for (let i = 0; i < this.cityStateIds.length; i++) {
        const sid = this.cityStateIds[i];
        if (this.capitalStateIds.has(sid)) continue; // already adorned with Gold Capital Star
        const s = this.stateNodes[sid];
        if (!s) continue;
        const dot =
          s.centroid3d[0] * camVec[0] +
          s.centroid3d[1] * camVec[1] +
          s.centroid3d[2] * camVec[2];
        if (dot < cosCone) continue;
        const pt = this.projectLonLatFn(s.lon, s.lat);
        if (!pt) continue;
        const mx = pt[0];
        const my = pt[1] - 10;
        ctx.beginPath();
        ctx.moveTo(mx, my - dSize);
        ctx.lineTo(mx + dSize, my);
        ctx.lineTo(mx, my + dSize);
        ctx.lineTo(mx - dSize, my);
        ctx.closePath();
        ctx.fillStyle = s.coastal ? '#88d7a5' : '#efbf6d';
        ctx.fill();
        ctx.strokeStyle = '#1c140e';
        ctx.lineWidth = 1.25;
        ctx.stroke();
        let obs = obstaclePool[obstacleCount];
        if (!obs) {
          obs = { x: 0, y: 0, r: 0 };
          obstaclePool[obstacleCount] = obs;
        }
        obs.x = mx;
        obs.y = my;
        obs.r = dSize + 6;
        markerObstacles.push(obs);
        obstacleCount++;
      }
    }

    // 2e. Target reticle ring on selected/hovered Location centroid
    const ringLocId =
      this.lensActive && this.hoveredLocId !== null ? this.hoveredLocId : this.selectedLocId;
    if (ringLocId !== null) {
      const loc = this.locationById.get(ringLocId);
      if (loc) {
        const dot =
          loc.centroid3d[0] * camVec[0] +
          loc.centroid3d[1] * camVec[1] +
          loc.centroid3d[2] * camVec[2];
        if (dot > 0.05) {
          const pt = this.projectLonLatFn(loc.lon, loc.lat);
          if (pt) {
            const isLensTarget =
              this.lensActive &&
              this.lensEligible !== null &&
              this.lensEligible[loc.stateId] === 1;
            ctx.beginPath();
            ctx.arc(pt[0], pt[1], isLensTarget ? 7.5 : 5.5, 0, Math.PI * 2);
            ctx.strokeStyle = isLensTarget ? '#88d7a5' : '#f2c96b';
            ctx.lineWidth = isLensTarget ? 2.0 : 1.65;
            if (isLensTarget) ctx.setLineDash([3, 3]);
            ctx.stroke();
            ctx.setLineDash([]);
          }
        }
      }
    }

    ctx.restore(); // end sphere clip

    // 2f. HUGE Curved Paradox Serif Country Names (full crisp opacity through campaign start zoom 5.2, fade 5.2 -> 7.2!)
    if (zoomRatio < 7.2) {
      const rawCurvedAlpha =
        zoomRatio <= 5.2
          ? 0.96
          : Math.max(0, 1 - (zoomRatio - 5.2) / 2.0);
      const curvedAlpha = this.lensActive
        ? rawCurvedAlpha * 0.52
        : this.mode === 'terrain'
          ? rawCurvedAlpha * 0.78
          : rawCurvedAlpha;
      drawCurvedRealmLabels(
        ctx,
        this.curvedRealmLabels,
        this.dioramaProjection,
        camVec,
        cosCone,
        zoomRatio,
        w,
        h,
        curvedAlpha,
        this.projectLonLatFn,
        markerObstacles,
      );
    }

    // 2g. Collision-culled Capitals, City-States & close-zoom Administrative Center labels
    if (tp) tp.push(performance.now());
    this.drawLabels(ctx, zoomRatio, camVec, cosCone, markerObstacles);
    if (tp) tp.push(performance.now());

    ctx.restore();
    if (profOn && typeof window !== 'undefined') {
      const c2dEnd = performance.now();
      const wObj = window as unknown as {
        __SA_GPU_PROFILE__?: {
          glRenderMs?: number;
          c2dMs?: number;
          c2dParts?: Record<string, number>;
        };
      };
      if (wObj.__SA_GPU_PROFILE__) {
        const glMs = c2dT0 - glT0;
        const c2dMs = c2dEnd - c2dT0;
        wObj.__SA_GPU_PROFILE__.glRenderMs = Number((((wObj.__SA_GPU_PROFILE__.glRenderMs ?? glMs) * 0.86) + glMs * 0.14).toFixed(3));
        wObj.__SA_GPU_PROFILE__.c2dMs = Number((((wObj.__SA_GPU_PROFILE__.c2dMs ?? c2dMs) * 0.86) + c2dMs * 0.14).toFixed(3));
        if (tp && tp.length >= 10) {
          const prevParts = wObj.__SA_GPU_PROFILE__.c2dParts ?? {};
          const keys = ['river', 'water', 'country', 'transport', 'city', 'army', 'realm', 'labels'] as const;
          const samples = [
            tp[1] - tp[0],
            tp[2] - tp[1],
            tp[3] - tp[2],
            tp[4] - tp[3],
            tp[6] - tp[5],
            tp[7] - tp[6],
            tp[8] - tp[7],
            tp[9] - tp[8],
          ];
          for (let ki = 0; ki < keys.length; ki++) {
            const k = keys[ki];
            const v = samples[ki];
            prevParts[k] = Number((((prevParts[k] ?? v) * 0.86) + v * 0.14).toFixed(3));
          }
          wObj.__SA_GPU_PROFILE__.c2dParts = prevParts;
        }
      }
    }
  }

  private drawLabels(
    ctx: CanvasRenderingContext2D,
    zoomRatio: number,
    camVec: [number, number, number],
    cosCone: number,
    markerObstacles: readonly CollisionDisc[] = [],
  ): void {
    const candidates = this.labelCandidates;
    const candidatePool = this.labelCandidatePool;
    candidates.length = 0;
    let candIdx = 0;

    // Determine dynamic development threshold (cached until stateDevelopment changes — zero per-frame sort!)
    if (this.cachedDevThresholdDirty && this.lastStateDevelopment && this.lastStateDevelopment.length > 0) {
      const sorted = Float32Array.from(this.lastStateDevelopment).sort();
      this.cachedDevThreshold = sorted[Math.floor(sorted.length * 0.65)] ?? 2.6;
      this.cachedDevThresholdDirty = false;
    }
    const devThreshold = this.cachedDevThreshold;

    // 1. Hide ALL region/province/capital names at far & mid zoom (only curved Realm/Country names show!).
    //    Reveal clean BOXLESS cartographic text overlaid directly on the map ONLY when zoomed up close (zoomRatio >= 5.5,
    //    with NO upper zoom cap so street/city close-ups always keep readable boxless region labels!) or Build Lens hover.
    if (zoomRatio >= 5.5 || this.lensActive) {
      const closeFade = this.lensActive ? 0.94 : Math.min(0.95, (zoomRatio - 5.5) / 1.3);
      const cityOffsetY = -18;

      for (let i = 0; i < this.stateNodes.length; i++) {
        const s = this.stateNodes[i];
        const dot =
          s.centroid3d[0] * camVec[0] +
          s.centroid3d[1] * camVec[1] +
          s.centroid3d[2] * camVec[2];
        if (dot < cosCone) continue;

        const isSel = s.id === this.selectedStateId;
        const isHov = s.id === this.hoveredStateId;
        const isElig =
          this.lensActive &&
          this.lensEligible !== null &&
          this.lensEligible[s.id] === 1;
        const isCap = this.capitalStateIds.has(s.id);
        const isCS = Boolean(s.isCityState);
        const dev = this.lastStateDevelopment?.[s.id] ?? 0;
        const isRegionalHub =
          s.harborQuality >= 0.80 ||
          (this.lastStateDevelopment !== null && dev >= devThreshold && dev > 0.5);

        if (this.lensActive) {
          if (!isHov || !isElig) continue;
        } else if (zoomRatio < 7.5) {
          if (!isCap && !isSel && !isCS && !isRegionalHub && !isHov) continue;
        }

        const pt = this.projectLonLatFn(s.lon, s.lat);
        if (!pt) continue;

        const kind: LabelCandidate['kind'] =
          isSel || isHov ? 'selected' : isCap ? 'capital' : 'majorCity';
        const alpha = isSel || isHov ? 0.98 : Math.max(0, closeFade);
        if (alpha <= 0.05) continue;

        const priority =
          (isSel ? 600 : 0) +
          (isHov ? 540 : 0) +
          (isCap ? 260 : 0) +
          (isElig ? 120 : 0) +
          (isCS ? 95 : 0) +
          dev * 6 +
          s.harborQuality * 25;

        let cand = candidatePool[candIdx];
        if (!cand) {
          cand = {
            text: '',
            subText: undefined,
            x: 0,
            y: 0,
            priority: 0,
            kind: 'majorCity',
            alpha: 1,
            color: undefined,
            isCityState: false,
          };
          candidatePool[candIdx] = cand;
        }
        candIdx++;
        cand.text = s.name;
        cand.subText = isHov && isElig && this.lensLabel ? this.lensLabel : undefined;
        cand.x = pt[0];
        cand.y = pt[1] + cityOffsetY;
        cand.priority = priority;
        cand.kind = kind;
        cand.alpha = alpha;
        cand.isCityState = isCS;
        cand.color = isSel
          ? '#f7dca0'
          : isHov
            ? isElig
              ? '#95e2b0'
              : '#fffbf0'
            : isCap
              ? '#fbf0d4'
              : '#efe6d0';
        candidates.push(cand);
      }
    }

    // 2. Show selected/hovered sub-location label ONLY at deep Stage 3 close zoom (>= 5.5) so country picking stays spotless!
    if (!this.lensActive && zoomRatio >= 5.5 && (this.hoveredLocId !== null || this.selectedLocId !== null)) {
      for (let li = 0; li < 2; li++) {
        const lid = li === 0 ? this.selectedLocId : this.hoveredLocId;
        if (lid === null) continue;
        const loc = this.locationById.get(lid);
        if (!loc || loc.terrain === 'mountains') continue;
        // Skip duplicate if Location has the exact same name as its parent State already queued above
        const parentState = this.stateById.get(loc.stateId);
        if (parentState && parentState.name === loc.name && (loc.stateId === this.selectedStateId || loc.stateId === this.hoveredStateId)) {
          continue;
        }
        const dot =
          loc.centroid3d[0] * camVec[0] +
          loc.centroid3d[1] * camVec[1] +
          loc.centroid3d[2] * camVec[2];
        if (dot < 0.05) continue;
        const pt = this.projectLonLatFn(loc.lon, loc.lat);
        if (!pt) continue;
        let cand = candidatePool[candIdx];
        if (!cand) {
          cand = {
            text: '',
            subText: undefined,
            x: 0,
            y: 0,
            priority: 0,
            kind: 'majorCity',
            alpha: 1,
            color: undefined,
            isCityState: false,
          };
          candidatePool[candIdx] = cand;
        }
        candIdx++;
        cand.text = loc.name;
        cand.subText = undefined;
        cand.x = pt[0];
        cand.y = pt[1] - 24;
        cand.priority = lid === this.selectedLocId ? 620 : 560;
        cand.kind = 'subLoc';
        cand.alpha = 0.92;
        cand.isCityState = false;
        cand.color = lid === this.selectedLocId ? '#f7dfa0' : '#f4eedd';
        candidates.push(cand);
      }
    }

    candidates.sort((a, b) => b.priority - a.priority);

    const placedX1 = this.labelPlacedX1;
    const placedY1 = this.labelPlacedY1;
    const placedX2 = this.labelPlacedX2;
    const placedY2 = this.labelPlacedY2;
    placedX1.length = 0;
    placedY1.length = 0;
    placedX2.length = 0;
    placedY2.length = 0;
    for (let mi = 0; mi < markerObstacles.length; mi++) {
      const m = markerObstacles[mi];
      placedX1.push(m.x - m.r);
      placedY1.push(m.y - m.r);
      placedX2.push(m.x + m.r);
      placedY2.push(m.y + m.r);
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    let lastFont = '';

    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i];
      if (c.x < 24 || c.x > this.cssWidth - 24 || c.y < 64 || c.y > this.cssHeight - 64) continue;

      const nextFont =
        c.kind === 'capital'
          ? '700 12.5px "Crimson Pro", "Georgia", serif'
          : c.kind === 'selected'
            ? '600 12px "Crimson Pro", "Georgia", serif'
            : c.kind === 'subLoc'
              ? 'italic 600 11px "Crimson Pro", "Georgia", serif'
              : '600 11px "Crimson Pro", "Georgia", serif';
      if (nextFont !== lastFont) {
        ctx.font = nextFont;
        lastFont = nextFont;
      }

      const displayText = c.kind === 'capital' ? c.text.toUpperCase() : c.text;
      // Generous screen breathing clearance so 3D forests, lakes, rivers & cities stay unobstructed!
      const cacheKey = `${lastFont}|${displayText}`;
      let rawW = this.labelWidthCache.get(cacheKey);
      if (rawW === undefined) {
        rawW = ctx.measureText(displayText).width;
        if (this.labelWidthCache.size > 2048) this.labelWidthCache.clear();
        this.labelWidthCache.set(cacheKey, rawW);
      }
      const boxW = c.kind === 'capital' ? Math.max(rawW + 40, 110) : Math.max(rawW + 52, 136);
      const boxH = c.kind === 'capital' ? 46 : 64;
      const x1 = c.x - boxW * 0.5;
      const y1 = c.y - boxH * 0.5;
      const x2 = c.x + boxW * 0.5;
      const y2 = c.y + boxH * 0.5;

      if (c.kind !== 'selected') {
        let collides = false;
        const pLen = placedX1.length;
        for (let j = 0; j < pLen; j++) {
          if (x1 < placedX2[j] && x2 > placedX1[j] && y1 < placedY2[j] && y2 > placedY1[j]) {
            collides = true;
            break;
          }
        }
        if (collides) continue;
      }
      placedX1.push(x1);
      placedY1.push(y1);
      placedX2.push(x2);
      placedY2.push(y2);

      ctx.globalAlpha = c.alpha;

      // Pure BOXLESS cartographic text overlaid directly on the map (ZERO rectangular plaques, ZERO expensive shadowBlur/save/restore!)
      ctx.strokeStyle = c.kind === 'subLoc' ? 'rgba(18, 14, 10, 0.80)' : 'rgba(16, 12, 8, 0.92)';
      ctx.lineWidth = c.kind === 'capital' ? 3.2 : c.kind === 'subLoc' ? 2.6 : 3.0;
      ctx.strokeText(displayText, c.x, c.y);

      ctx.fillStyle = c.color ?? 'rgba(246, 238, 220, 0.96)';
      ctx.fillText(displayText, c.x, c.y);

      if (c.subText) {
        const subFont = '600 10px "Source Code Pro", monospace';
        if (subFont !== lastFont) {
          ctx.font = subFont;
          lastFont = subFont;
        }
        ctx.strokeStyle = 'rgba(16, 12, 8, 0.90)';
        ctx.lineWidth = 2.6;
        ctx.strokeText(c.subText, c.x, c.y + 14);
        ctx.fillStyle = '#f2c96b';
        ctx.fillText(c.subText, c.x, c.y + 14);
      }
    }

    ctx.globalAlpha = 1;
    this.drawMapVfx(ctx, camVec);
  }
}

export { DEG2RAD };
