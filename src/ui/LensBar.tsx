import { memo, useEffect, useRef, useState } from 'react';
import { BUILDINGS, type BuildingPillar } from '../data/buildings.ts';
import { MAP_MODE_META, type GlobeMapMode } from '../map/index.ts';
import {
  clearLens,
  setGlobeMapMode,
  setLens,
  useStoreSlice,
} from '../store/gameStore.ts';
import {
  BuildingIcon,
  GoodIcon,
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

const BUILD_PILLARS: readonly { id: BuildingPillar; label: string; color: string }[] = [
  { id: 'extraction', label: 'Extraction', color: '#9d7738' },
  { id: 'industry', label: 'Industry', color: '#8c241d' },
  { id: 'logistics', label: 'Logistics', color: '#1f4c66' },
  { id: 'commerce', label: 'Commerce', color: '#5b345c' },
  { id: 'civic', label: 'Civic', color: '#1f5937' },
];

const SHORT_NAMES: Readonly<Record<number, string>> = {
  0: 'Grain',
  1: 'Timber',
  2: 'Coal',
  3: 'Iron',
  4: 'Fiber',
  5: 'Oil',
  6: 'Sawmill',
  7: 'Textiles',
  8: 'Furniture',
  9: 'Tools',
  10: 'Steel',
  11: 'Paper',
  12: 'Luxury',
  13: 'Arms',
  14: 'Power',
  15: 'Roads',
  16: 'Port',
  17: 'Canal',
  18: 'Rail',
  19: 'Market',
  20: 'Warehouse',
  21: 'Bank',
  22: 'Trade Co.',
  23: 'Admin',
  24: 'University',
  25: 'Barracks',
  26: 'Press/Hosp.',
};

interface LensBarProps {
  onFocusEurope: () => void;
  onFocusGlobe: () => void;
}

export const LensBar = memo(function LensBar({ onFocusEurope, onFocusGlobe }: LensBarProps) {
  const activeLens = useStoreSlice((s) => s.activeLens);
  const lensBuildingId = useStoreSlice((s) => s.lensBuildingId);
  const activeMode = useStoreSlice((s) => s.globeMode);
  const techLevel = useStoreSlice((s) => s.snapshot?.country.techLevel ?? 0);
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
      {/* Zero-Scroll 5-Pillar Build Lens Sheet (ALL 27 Buildings with [BuildingIcon] + [Output GoodIcon]) */}
      {activeLens === 'build' && (
        <div className="lens-palette">
          <div className="lens-palette-header">
            <span className="lens-palette-title">
              Build Lens · Click any highlighted province to queue
            </span>
            <button
              type="button"
              className="btn btn-xs btn-danger lens-close-btn"
              onClick={clearLens}
              title="Exit Build Lens (Esc)"
            >
              <UiIcon name="close" size={11} />
              <span>Close</span>
            </button>
          </div>
          <div className="lens-palette-grid">
            {BUILD_PILLARS.map((pillar) => {
              const list = BUILDINGS.filter(
                (b) => b.pillar === pillar.id && b.pms[0].techReq <= techLevel,
              );
              return (
                <div key={pillar.id} className="lens-pillar-col">
                  <div className="lens-pillar-head">
                    <span className="lens-pillar-dot" style={{ background: pillar.color }} />
                    <span>{pillar.label}</span>
                  </div>
                  <div className="lens-pillar-list">
                    {list.map((b) => {
                      const outGoodId = b.pms[0].outputs[0]?.goodId;
                      return (
                        <button
                          key={b.id}
                          type="button"
                          className={`lens-bld-btn ${lensBuildingId === b.id ? 'active' : ''}`}
                          onClick={() => setLens('build', b.id)}
                          title={`${b.name} (${b.constructionCost} pts) — highlight best provinces`}
                        >
                          <span className="lens-bld-icon-frame">
                            <BuildingIcon buildingId={b.id} size={32} />
                          </span>
                          <span className="lens-bld-label">{SHORT_NAMES[b.id] ?? b.name}</span>
                          {outGoodId !== undefined && (
                            <GoodIcon
                              goodId={outGoodId}
                              size={26}
                              className="lens-bld-out-icon"
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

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

      {/* Compact Paradox-Style Bottom-Right Dock: Build/Trade | 5 Icon Map Modes + More | Europe/Globe */}
      <div className="map-dock-bar map-dock-bar-compact">
        {QUICK_LENSES.map((l) => (
          <button
            key={l.id}
            type="button"
            className={`lens-btn lens-btn-compact ${activeLens === l.id ? 'active' : ''}`}
            onClick={() =>
              activeLens === l.id
                ? clearLens()
                : setLens(l.id, l.id === 'build' ? lensBuildingId : undefined)
            }
            title={l.id === 'build' ? 'Build Lens — place buildings on globe' : 'Trade Lens — view trade flows'}
          >
            <LensIcon lens={l.id} size={20} />
            <span>{l.label}</span>
          </button>
        ))}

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
