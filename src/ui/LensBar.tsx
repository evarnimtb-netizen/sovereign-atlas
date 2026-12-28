import { memo, useEffect, useRef, useState } from 'react';
import { BUILDINGS, type BuildingPillar } from '../data/buildings.ts';
import { MAP_MODE_META, type GlobeMapMode } from '../map/index.ts';
import type { LensKind } from '../types/sim.ts';
import {
  clearLens,
  setGlobeMapMode,
  setLens,
  useStoreSlice,
} from '../store/gameStore.ts';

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

const QUICK_LENSES: readonly { id: Exclude<LensKind, 'none'>; label: string }[] = [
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

function MapModeIcon({ mode }: { mode: GlobeMapMode }) {
  switch (mode) {
    case 'political':
      return (
        <svg width={14} height={14} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.55} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M2 12.5L3.5 5l3 2.5L8 3.5l1.5 4 3-2.5 1.5 7.5H2z" />
        </svg>
      );
    case 'terrain':
      return (
        <svg width={14} height={14} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.55} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M1.5 13L6 4.5l3 4.8L11.5 6l3 7H1.5z" />
        </svg>
      );
    case 'market':
      return (
        <svg width={14} height={14} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.55} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx={8} cy={8} r={5.5} />
          <path d="M5.5 8h5M8 5.2v5.6" />
        </svg>
      );
    case 'diplomatic':
      return (
        <svg width={14} height={14} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.55} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 13V3h9l-2 3 2 3H3" />
        </svg>
      );
    case 'warfare':
      return (
        <svg width={14} height={14} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.55} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 13l9.5-9.5M10 3.5h2.5V6M13 13L3.5 3.5M6 3.5H3.5V6" />
        </svg>
      );
    case 'control':
      return (
        <svg width={14} height={14} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.55} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M8 2l5 2v4c0 3.2-2.2 5.2-5 6-2.8-.8-5-2.8-5-6V4l5-2z" />
        </svg>
      );
    case 'gdp':
      return (
        <svg width={14} height={14} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.55} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M2.5 13h11M4 11V8M8 11V5.5M12 11V3" />
        </svg>
      );
    case 'sol':
      return (
        <svg width={14} height={14} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.55} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx={8} cy={8} r={3} />
          <path d="M8 1.8v1.6M8 12.6v1.6M1.8 8h1.6M12.6 8h1.6M3.6 3.6l1.1 1.1M11.3 11.3l1.1 1.1M12.4 3.6l-1.1 1.1M4.7 11.3l-1.1 1.1" />
        </svg>
      );
    case 'ideology':
      return (
        <svg width={14} height={14} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.55} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M8 2.5v11M3.5 5.5h9M2.5 10l2-4.5 2 4.5h-4zM9.5 10l2-4.5 2 4.5h-4z" />
        </svg>
      );
    case 'resources':
      return (
        <svg width={14} height={14} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.55} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4 12.5L10.5 6M8.5 3.5c2 0 3.8 1.4 4.5 3.5l-2.2 1.2C10 6.8 9 6 7.5 5.6L8.5 3.5z" />
        </svg>
      );
  }
}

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
      if (e.key === 'Escape') setMoreOpen(false);
    };
    document.addEventListener('mousedown', onDocDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      window.removeEventListener('keydown', onKey);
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
    <div
      ref={dockRef}
      className="map-dock"
      style={{
        position: 'fixed',
        right: 12,
        bottom: 12,
        left: 'auto',
        transform: 'none',
        alignItems: 'flex-end',
      }}
    >
      {/* Zero-Scroll 5-Pillar Build Lens Sheet (ALL 27 Buildings Immediately Visible) */}
      {activeLens === 'build' && (
        <div className="lens-palette">
          <div className="lens-palette-header">
            <span className="lens-palette-title">
              Build Lens · Click any highlighted province to queue
            </span>
            <button
              type="button"
              className="btn btn-xs btn-danger"
              onClick={clearLens}
              title="Exit Build Lens (Esc)"
            >
              Close ×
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
                    {list.map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        className={`lens-bld-btn ${lensBuildingId === b.id ? 'active' : ''}`}
                        onClick={() => setLens('build', b.id)}
                        title={`${b.name} (${b.constructionCost} pts) — highlight best provinces`}
                      >
                        {SHORT_NAMES[b.id] ?? b.name}
                      </button>
                    ))}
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
          <span
            className="muted"
            style={{ fontWeight: 700, fontSize: 10, textTransform: 'uppercase' }}
          >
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
        <div
          role="menu"
          aria-label="Additional Map Modes"
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr',
            gap: 4,
            minWidth: 184,
            padding: 6,
            borderRadius: 8,
            background: 'var(--panel, rgba(28, 22, 17, 0.96))',
            border: '1px solid var(--border, rgba(196, 160, 92, 0.45))',
            boxShadow: '0 10px 26px rgba(0, 0, 0, 0.48)',
            marginBottom: 4,
          }}
        >
          {EXTRA_MODES.map((id) => {
            const m = MAP_MODE_META.find((x) => x.id === id);
            if (!m) return null;
            const isActive = activeMode === id && activeLens === 'none';
            return (
              <button
                key={id}
                type="button"
                role="menuitem"
                className={`dock-btn ${isActive ? 'active' : ''}`}
                onClick={() => selectMapMode(id)}
                title={`${m.label} [${m.hotkey}] — ${m.description}`}
                style={{
                  justifyContent: 'space-between',
                  width: '100%',
                  padding: '5px 8px',
                  gap: 8,
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <MapModeIcon mode={id} />
                  <span>{m.label}</span>
                </span>
                <span style={{ opacity: 0.55, fontSize: 10, fontWeight: 700 }}>{m.hotkey}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Compact Paradox-Style Bottom-Right Dock: Build/Trade | 5 Icon Map Modes + More | Europe/Globe */}
      <div className="map-dock-bar" style={{ gap: 4, padding: '5px 7px' }}>
        {QUICK_LENSES.map((l) => (
          <button
            key={l.id}
            type="button"
            className={`lens-btn ${activeLens === l.id ? 'active' : ''}`}
            onClick={() =>
              activeLens === l.id
                ? clearLens()
                : setLens(l.id, l.id === 'build' ? lensBuildingId : undefined)
            }
            title={l.id === 'build' ? 'Build Lens — place buildings on globe' : 'Trade Lens — view trade flows'}
            style={{ gap: 4, padding: '4px 8px' }}
          >
            {l.id === 'build' ? (
              <svg width={12} height={12} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.6} aria-hidden="true">
                <path d="M2.5 13.5L9 7M7.5 3.5l5 5-2 2-5-5 2-2z" />
              </svg>
            ) : (
              <svg width={12} height={12} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.6} aria-hidden="true">
                <path d="M2.5 5.5h9.5l-2.2-2.2M13.5 10.5H4l2.2 2.2" />
              </svg>
            )}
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
              className={`dock-btn ${isActive ? 'active' : ''}`}
              onClick={() => selectMapMode(id)}
              title={`${m.label} [${m.hotkey}] — ${m.description}`}
              aria-label={m.label}
              style={{ width: 30, height: 28, padding: 0 }}
            >
              <MapModeIcon mode={id} />
            </button>
          );
        })}

        {/* Expandable More Modes Button */}
        <button
          type="button"
          className={`dock-btn ${moreOpen || isExtraActive ? 'active' : ''}`}
          onClick={() => setMoreOpen((v) => !v)}
          title={isExtraActive ? `Map Mode: ${currentMeta.label} (More Modes)` : 'More Map Modes (Control, GDP, SoL, Ideology, Resources)'}
          aria-expanded={moreOpen}
          aria-label="More Map Modes"
          style={{ width: 30, height: 28, padding: 0 }}
        >
          <svg width={14} height={14} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.55} aria-hidden="true">
            <rect x={2.5} y={2.5} width={4.5} height={4.5} rx={0.8} />
            <rect x={9} y={2.5} width={4.5} height={4.5} rx={0.8} />
            <rect x={2.5} y={9} width={4.5} height={4.5} rx={0.8} />
            <rect x={9} y={9} width={4.5} height={4.5} rx={0.8} />
          </svg>
        </button>

        <div className="dock-sep" />

        {/* Compact Europe / Whole Globe Camera Toggles */}
        <button
          type="button"
          className="dock-cam-btn"
          onClick={onFocusEurope}
          title="Frame Europe"
          style={{ padding: '4px 7px' }}
        >
          Europe
        </button>
        <button
          type="button"
          className="dock-cam-btn"
          onClick={onFocusGlobe}
          title="Whole Globe"
          style={{ padding: '4px 7px' }}
        >
          Globe
        </button>
      </div>
    </div>
  );
});
