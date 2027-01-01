import { memo, useEffect, useRef, useState } from 'react';
import { MAP_MODE_META, type GlobeMapMode } from '../map/index.ts';
import {
  clearLens,
  setGlobeMapMode,
  setLens,
  useStoreSlice,
} from '../store/gameStore.ts';
import {
  LensIcon,
  MapModeIcon,
  UiIcon,
  type LensIconKey,
} from './icons/index.tsx';

const PRIMARY_MODES: readonly GlobeMapMode[] = [
  'political',
  'terrain',
  'market',
  'diplomatic',
  'warfare',
];

const EXTRA_MODES: readonly GlobeMapMode[] = [
  'control',
  'gdp',
  'sol',
  'ideology',
  'resources',
];

const QUICK_LENSES: readonly { id: LensIconKey; label: string }[] = [
  { id: 'build', label: 'Build' },
  { id: 'trade', label: 'Trade' },
];

interface LensBarProps {
  onFocusEurope: () => void;
  onFocusGlobe: () => void;
}

export const LensBar = memo(function LensBar({ onFocusEurope, onFocusGlobe }: LensBarProps) {
  const activeLens = useStoreSlice((s) => s.activeLens);
  const lensBuildingId = useStoreSlice((s) => s.lensBuildingId);
  const activeMode = useStoreSlice((s) => s.globeMode);
  const [moreOpen, setMoreOpen] = useState(false);
  const dockRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!moreOpen) return;
    const onDocDown = (e: MouseEvent) => {
      if (dockRef.current && !dockRef.current.contains(e.target as Node)) {
        setMoreOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        setMoreOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocDown);
    window.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [moreOpen]);

  const currentMeta = MAP_MODE_META.find((m) => m.id === activeMode) ?? MAP_MODE_META[0];
  // NEVER show a POLITICAL ATLAS or Terrain legend strip — show compact color scale ONLY for analytical choropleth modes!
  const showAnalyticalLegend =
    activeLens === 'none' &&
    currentMeta.id !== 'political' &&
    currentMeta.id !== 'terrain';
  const legendItems = showAnalyticalLegend
    ? currentMeta.swatches ?? currentMeta.legendStops ?? []
    : [];

  const isExtraActive = activeLens === 'none' && EXTRA_MODES.includes(activeMode);

  const selectMapMode = (id: GlobeMapMode) => {
    if (activeLens !== 'none') clearLens();
    setGlobeMapMode(id);
    setMoreOpen(false);
  };

  return (
    <div ref={dockRef} className="map-dock map-dock-br">
      {/* Compact Analytical Map Mode Color-Scale Legend (hidden in Political & Terrain modes!) */}
      {showAnalyticalLegend && legendItems.length > 0 && (
        <div className="map-legend-strip" title={currentMeta.description}>
          <span className="muted lens-legend-title">
            {currentMeta.label}:
          </span>
          {legendItems.map((st) => (
            <span key={st.label} className="legend-stop">
              <span className="legend-swatch" style={{ background: st.color }} />
              <span>{st.label}</span>
            </span>
          ))}
        </div>
      )}

      {/* Expandable Upward Popover for Analytical Map Modes (Control, GDP, SoL, Ideology, Resources) */}
      {moreOpen && (
        <div role="menu" aria-label="Additional Map Modes" className="lens-more-popover">
          {EXTRA_MODES.map((id) => {
            const m = MAP_MODE_META.find((x) => x.id === id);
            if (!m) return null;
            const isActive = activeMode === id && activeLens === 'none';
            return (
              <button
                key={id}
                type="button"
                role="menuitem"
                className={`dock-btn lens-more-item ${isActive ? 'active' : ''}`}
                onClick={() => selectMapMode(id)}
                title={`${m.label} [${m.hotkey}] — ${m.description}`}
              >
                <span className="lens-more-item-lead">
                  <MapModeIcon mode={id} size={22} />
                  <span>{m.label}</span>
                </span>
                <span className="lens-more-hotkey">{m.hotkey}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Compact Paradox-Style Bottom-Right Dock: Ornate Build/Trade Plaques | 5 Icon Map Modes + More | Europe/Globe */}
      <div className="map-dock-bar map-dock-bar-compact">
        <div className="dock-lenses-group" role="group" aria-label="Map Lenses">
          {QUICK_LENSES.map((l) => {
            const isActive = activeLens === l.id;
            return (
              <button
                key={l.id}
                type="button"
                aria-pressed={isActive}
                className={`lens-btn lens-btn-compact lens-btn-ornate lens-btn-${l.id} ${isActive ? 'active' : ''}`}
                onClick={() =>
                  isActive
                    ? clearLens()
                    : setLens(l.id, l.id === 'build' ? lensBuildingId : undefined)
                }
                title={l.id === 'build' ? 'Build Lens — place buildings on globe' : 'Trade Lens — view trade flows'}
              >
                <span className="lens-ornate-sheen" aria-hidden="true" />
                <span className="lens-ornate-pip" aria-hidden="true" />
                <span className="lens-medallion" aria-hidden="true">
                  <LensIcon lens={l.id} size={22} className="lens-medallion-icon" />
                </span>
                <span className="lens-ornate-label-stack">
                  <span className="lens-ornate-label">{l.label}</span>
                  <span className="lens-ornate-flourish" aria-hidden="true" />
                </span>
              </button>
            );
          })}
        </div>

        <div className="dock-sep" />

        {/* 5 Crisp Icon-Led Quick Map Modes */}
        {PRIMARY_MODES.map((id) => {
          const m = MAP_MODE_META.find((x) => x.id === id);
          if (!m) return null;
          const isActive = activeMode === id && activeLens === 'none';
          return (
            <button
              key={id}
              type="button"
              className={`dock-btn dock-icon-btn ${isActive ? 'active' : ''}`}
              onClick={() => selectMapMode(id)}
              title={`${m.label} [${m.hotkey}] — ${m.description}`}
              aria-label={m.label}
            >
              <MapModeIcon mode={id} size={22} />
            </button>
          );
        })}

        {/* Expandable More Modes Button */}
        <button
          type="button"
          className={`dock-btn dock-icon-btn ${moreOpen || isExtraActive ? 'active' : ''}`}
          onClick={() => setMoreOpen((v) => !v)}
          title={isExtraActive ? `Map Mode: ${currentMeta.label} (More Modes)` : 'More Map Modes (Control, GDP, SoL, Ideology, Resources)'}
          aria-expanded={moreOpen}
          aria-label="More Map Modes"
        >
          <UiIcon name="filter" size={20} />
        </button>

        <div className="dock-sep" />

        {/* Compact Europe / Whole Globe Camera Toggles */}
        <button
          type="button"
          className="dock-cam-btn dock-cam-btn-compact"
          onClick={onFocusEurope}
          title="Frame Europe"
        >
          Europe
        </button>
        <button
          type="button"
          className="dock-cam-btn dock-cam-btn-compact"
          onClick={onFocusGlobe}
          title="Whole Globe"
        >
          Globe
        </button>
      </div>
    </div>
  );
});
