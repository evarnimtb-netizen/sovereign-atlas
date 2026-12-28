import { memo } from 'react';
import { MAP_MODE_META, type MapModeMeta } from '../map/index.ts';
import { setGlobeMapMode, useStoreSlice } from '../store/gameStore.ts';

interface MapModeDockProps {
  onFocusEurope: () => void;
  onFocusGlobe: () => void;
  modes?: readonly MapModeMeta[];
}

export const MapModeDock = memo(function MapModeDock({
  onFocusEurope,
  onFocusGlobe,
  modes = MAP_MODE_META,
}: MapModeDockProps) {
  const activeMode = useStoreSlice((s) => s.globeMode);
  const currentMeta = modes.find((m) => m.id === activeMode) ?? modes[0];

  const items = currentMeta?.swatches ?? currentMeta?.legendStops ?? [];

  return (
    <div className="map-dock">
      {currentMeta && items.length > 0 && (
        <div className="map-legend-strip" title={currentMeta.description}>
          <span
            className="muted"
            style={{ fontWeight: 600, fontSize: 9.5, textTransform: 'uppercase' }}
          >
            {currentMeta.label}:
          </span>
          {items.map((st) => (
            <span key={st.label} className="legend-stop">
              <span className="legend-swatch" style={{ background: st.color }} />
              <span>{st.label}</span>
            </span>
          ))}
        </div>
      )}

      <div className="map-dock-bar">
        {modes.map((m) => (
          <button
            key={m.id}
            type="button"
            className={`dock-btn ${activeMode === m.id ? 'active' : ''}`}
            onClick={() => setGlobeMapMode(m.id)}
            title={m.description}
          >
            {m.label}
          </button>
        ))}

        <div className="dock-sep" />

        <button type="button" className="dock-btn" onClick={onFocusEurope} title="Frame Europe">
          Europe
        </button>
        <button type="button" className="dock-btn" onClick={onFocusGlobe} title="Whole Globe">
          Globe
        </button>
      </div>
    </div>
  );
});
