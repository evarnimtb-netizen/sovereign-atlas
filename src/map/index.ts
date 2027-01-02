import type { LocationNode } from '../types/map.ts';
import type { BookmarkId, MapMode, WarRoomView } from '../types/sim.ts';
import type { CampView } from '../types/worldLife.ts';
import type { CompactCountryMilitary } from './armyRenderer.ts';
import {
  MAP_MODE_META,
  IDEOLOGY_PALETTE,
  RESOURCE_SWATCHES,
  DIPLOMATIC_SWATCHES,
  getActiveBookmark,
  getCountryById,
  getCountryColor,
  getCountryRgbTuple,
  getMapModeIndex,
  getMapModeMeta,
  getPoliticalLegendSwatches,
  normalizeMapMode,
  sampleLensRoiColor,
  setActiveBookmarkCountries,
  type GlobeMapMode,
  type MapModeLegendStop,
  type MapModeMeta,
  type MapModeSwatch,
} from './mapModes.ts';
import {
  GlobeRenderer,
  type AtmosphereMode,
  type AudioBiomeHint,
  type GlobeRendererOptions,
  type GlobeTelemetry,
} from './renderer.ts';
import type { GraphicsQuality } from './graphicsQuality.ts';

export type GlobeControllerOptions = GlobeRendererOptions;

/**
 * Public facade for mounting and driving the v5 WebGL2 3D Europe globe.
 */
export class GlobeController {
  private readonly renderer: GlobeRenderer;

  constructor(canvas: HTMLCanvasElement, options: GlobeControllerOptions = {}) {
    this.renderer = new GlobeRenderer(canvas, options);
  }

  /** Loads ETM1/WTM1 terrain packs, EGM3/WCM3 meshes, bakes 2048×2048 picker, starts WebGL2 + overlay. */
  async init(): Promise<void> {
    await this.renderer.init();
  }

  /** Switches active Paradox map mode (accepts GlobeMapMode 0..9, legacy MapMode, or numeric index). */
  setMapMode(mode: GlobeMapMode | MapMode | number): void {
    this.renderer.setMapMode(mode);
  }

  /** Returns the currently active GlobeMapMode identifier. */
  getMapMode(): GlobeMapMode {
    return this.renderer.getMapMode();
  }

  /** Sets optional Day / Dusk / Night atmospheric color-grading mode on the 3D globe. */
  setAtmosphereMode(mode: AtmosphereMode, autoPhase?: number): void {
    this.renderer.setAtmosphereMode(mode, autoPhase);
  }

  /** Switches runtime graphics quality preset (High / Balanced / Low-Tier PC). */
  setGraphicsQuality(q: GraphicsQuality): void {
    this.renderer.setGraphicsQuality(q);
  }

  /** Returns the active graphics quality preset. */
  getGraphicsQuality(): GraphicsQuality {
    return this.renderer.getGraphicsQuality();
  }

  /** Updates live state owners, map-mode metrics, optional trade/warfare arcs, and state development scores. */
  setData(
    owners: Int32Array | ArrayLike<number>,
    metrics: Float32Array | ArrayLike<number> | null,
    arcs?: Float32Array | null,
    arcCount?: number,
    stateDevelopment?: Float32Array | null,
  ): void {
    this.renderer.setData(owners, metrics, arcs, arcCount, stateDevelopment);
  }

  /** Updates active tech level & calendar year so procedural Victoria 3 cities evolve visually across eras. */
  setEraContext(techLevel: number, year: number): void {
    this.renderer.setEraContext(techLevel, year);
  }

  /** Updates simulation week/date for smooth seasonal shader tints across both hemispheres. */
  setSimDate(week: number, month?: number, day?: number, year?: number): void {
    this.renderer.setSimDate(week, month, day, year);
  }

  /** Convenience week-based setter for seasonal globe cycle. */
  setSimWeek(week: number): void {
    this.renderer.setSimWeek(week);
  }

  /** Pins or releases the continuous 0..1 seasonal shader phase. */
  setSeason(phase: number | null): void {
    this.renderer.setSeasonPhase(phase);
  }

  /** Updates active landless camps rendered as upgradeable 3D miniature encampments. */
  setCamps(camps: readonly CampView[]): void {
    this.renderer.setCamps(camps);
  }

  /** Non-blocking hit-test returning the CampView under screen CSS coordinates, if any. */
  hitTestCamp(screenX: number, screenY: number): CampView | null {
    return this.renderer.hitTestCamp(screenX, screenY);
  }

  /** Lightweight camera/biome hint for dynamic Web Audio ambient soundscapes. */
  getAudioBiomeHint(): AudioBiomeHint {
    return this.renderer.getAudioBiomeHint();
  }

  /** Alias for getAudioBiomeHint() used by soundscape callers. */
  getAudioEnv(): AudioBiomeHint {
    return this.renderer.getAudioBiomeHint();
  }

  /** Updates visible built railway tracks `[fromStateId, toStateId, ...]` rendered on the globe. */
  setRailEdges(edges: Float32Array | null): void {
    this.renderer.setRailEdges(edges);
  }

  /** Updates active wars, theaters & military strengths for 3D map regiments, naval squadrons & battle FX. */
  setWarRoom(
    warRoom: WarRoomView | null,
    countriesCompact?: readonly CompactCountryMilitary[] | null,
  ): void {
    this.renderer.setWarRoom(warRoom, countriesCompact);
  }

  /** Updates a country's live governance law so fluttering flags & cartographic territory patterns update live. */
  setCountryGovernance(countryId: number, governanceLaw: number): void {
    this.renderer.setCountryGovernance(countryId, governanceLaw);
  }

  /** Marks enemy-occupied states with live diagonal war occupation stripes on the 3D globe. */
  setOccupiedStates(occupiedStateIds: readonly number[]): void {
    this.renderer.setOccupiedStates(occupiedStateIds);
  }

  /** Switches active bookmark (`1667` / `1836`) country names, capitals & border ribbon colors live. */
  setBookmark(bookmark: BookmarkId): void {
    this.renderer.setBookmark(bookmark);
  }

  /** Highlights the currently selected state. */
  setSelectedState(id: number | null): void {
    this.renderer.setSelectedState(id);
  }

  /** Sets active player country so Trade/War modes show only the player's top 10 primary routes. */
  setPlayerCountry(countryId: number | null): void {
    this.renderer.setPlayerCountry(countryId);
  }

  /** Returns metadata for a Tier-1 EU5 Location by ID (or null if unavailable). */
  getLocationMeta(locId: number): LocationNode | null {
    return this.renderer.getLocationMeta(locId);
  }

  /** Activates or clears the live Action Lens ROI heatmap overlay (emerald→gold). */
  setLensOverlay(
    scores: Float32Array | null,
    eligible: Uint8Array | null,
    active: boolean,
    label?: string,
  ): void {
    this.renderer.setLensOverlay(scores, eligible, active, label);
  }

  /** Smoothly animates camera back to primary Europe framing. */
  focusEurope(): void {
    this.renderer.focusEurope();
  }

  /** Smoothly zooms out to show the full 3D planet. */
  focusGlobe(): void {
    this.renderer.focusGlobe();
  }

  /** Smoothly flies camera to focus a specific European state by ID. */
  flyToState(id: number, zoomScale?: number): void {
    this.renderer.flyToState(id, zoomScale);
  }

  /** Emits an expanding pulse ring and floating delta label over a province. */
  emitMapVfx(
    stateId: number,
    kind: 'build' | 'law' | 'tech' | 'milestone' | 'relief' | 'crisis',
    label: string,
  ): void {
    this.renderer.emitMapVfx(stateId, kind, label);
  }

  /** Smoothly flies camera to arbitrary geographic coordinates. */
  flyTo(lon: number, lat: number, zoomScale?: number): void {
    this.renderer.flyTo(lon, lat, zoomScale);
  }

  /** Smoothly flies camera to geographic coordinates using a zoom ratio (`1.0` = whole globe). */
  flyToZoomRatio(lon: number, lat: number, zoomRatio: number, durationMs = 700): void {
    this.renderer.flyToZoomRatio(lon, lat, zoomRatio, durationMs);
  }

  /** Forces canvas viewport resize measurement. */
  resize(): void {
    this.renderer.resize();
  }

  /** Cleans up WebGL2 resources, RAF loop, observers, and DOM event listeners. */
  destroy(): void {
    this.renderer.destroy();
  }
}

export function createGlobeController(
  canvas: HTMLCanvasElement,
  options: GlobeControllerOptions = {},
): GlobeController {
  return new GlobeController(canvas, options);
}

export {
  MAP_MODE_META,
  IDEOLOGY_PALETTE,
  RESOURCE_SWATCHES,
  DIPLOMATIC_SWATCHES,
  getActiveBookmark,
  getCountryById,
  getCountryColor,
  getCountryRgbTuple,
  getMapModeIndex,
  getMapModeMeta,
  getPoliticalLegendSwatches,
  normalizeMapMode,
  sampleLensRoiColor,
  setActiveBookmarkCountries,
};
export type { AudioBiomeHint, GlobeMapMode, GlobeTelemetry, MapModeLegendStop, MapModeMeta, MapModeSwatch };
