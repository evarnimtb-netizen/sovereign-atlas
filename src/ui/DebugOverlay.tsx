import { memo } from 'react';
import { toggleDebugOverlay, useStoreSlice } from '../store/gameStore.ts';
import { ATLAS_SKIN_META, type AtlasSkinId } from './skinResolver.ts';

const STAGE_LABELS: Record<1 | 2 | 3, string> = {
  1: 'Stage 1: Globe Atlas',
  2: 'Stage 2: Illustrated Map',
  3: 'Stage 3: Cities & Streets',
};

interface DebugOverlayProps {
  activeSkin: AtlasSkinId;
  flagForm: 'banner' | 'flag';
}

export const DebugOverlay = memo(function DebugOverlay({
  activeSkin,
  flagForm,
}: DebugOverlayProps) {
  const open = useStoreSlice((s) => s.debugOpen);
  const fps = useStoreSlice((s) => s.globeFps);
  const simMs = useStoreSlice((s) => s.simMsPerWeek);
  const zoomRatio = useStoreSlice((s) => s.globeZoomRatio);
  const zoomStage = useStoreSlice((s) => s.globeZoomStage);
  const hoveredLoc = useStoreSlice((s) => s.hoveredLocation);
  const hoveredStateId = useStoreSlice((s) => s.hoveredStateId);
  const bookmark = useStoreSlice((s) => s.bookmark);
  const clock = useStoreSlice((s) => s.clock);

  if (!open) return null;

  return (
    <aside className="debug-overlay" aria-label="Debug Telemetry">
      <div className="debug-overlay-head">
        <span className="debug-overlay-title">Debug Telemetry</span>
        <span className="dim num" style={{ fontSize: 9.5 }}>
          Shift+D / `
        </span>
        <button
          type="button"
          className="drawer-close"
          style={{ width: 20, height: 20, fontSize: 13 }}
          onClick={toggleDebugOverlay}
          title="Close debug overlay"
        >
          ×
        </button>
      </div>

      <div className="debug-overlay-rows">
        <div className="debug-row">
          <span className="muted">Renderer FPS</span>
          <span className="num pos">{Math.round(fps)} fps</span>
        </div>
        <div className="debug-row">
          <span className="muted">Sim Kernel</span>
          <span className="num">{simMs.toFixed(2)} ms/wk</span>
        </div>
        <div className="debug-row">
          <span className="muted">Zoom Stage</span>
          <span className="num">{zoomRatio.toFixed(2)}×</span>
        </div>
        <div className="debug-row">
          <span className="dim" style={{ fontSize: 10 }}>
            {STAGE_LABELS[zoomStage]}
          </span>
        </div>
        <div className="debug-row">
          <span className="muted">UI Skin / Flag</span>
          <span className="num">
            {ATLAS_SKIN_META[activeSkin].short} · {flagForm}
          </span>
        </div>
        <div className="debug-row">
          <span className="muted">Hovered Loc / State</span>
          <span className="num">
            {hoveredLoc ? `#${hoveredLoc.id}` : '—'} /{' '}
            {hoveredStateId !== null ? `#${hoveredStateId}` : '—'}
          </span>
        </div>
        <div className="debug-row">
          <span className="muted">Bookmark / Date</span>
          <span className="num">
            {bookmark} · {clock.year} (Wk {clock.totalWeeks})
          </span>
        </div>
      </div>
    </aside>
  );
});
