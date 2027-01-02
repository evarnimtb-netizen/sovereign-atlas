import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { BUILDINGS } from '../data/buildings.ts';
import { getRegimeFlagSpec, type FlagSpec } from '../data/flags.ts';
import { GOODS } from '../data/goods.ts';
import { assignMonumentsToStates } from '../data/monuments.ts';
import { getBookmarkCountries } from '../data/scenario1836.ts';
import { isFullScreenDrawer, useStoreSlice } from '../store/gameStore.ts';
import { BuildingIcon, GoodIcon, MapModeIcon, MonumentIcon } from './icons/index.tsx';

function capFirst(s: string): string {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

function diplomaticLabel(val: number): { text: string; tone: string } {
  if (val >= 0.95) return { text: 'Your Realm', tone: 'pos' };
  if (val >= 0.72) return { text: 'Ally / Customs Union', tone: 'pos' };
  if (val >= 0.52) return { text: 'Trade Partner / Cordial', tone: 'pos' };
  if (val >= 0.32) return { text: 'Neutral', tone: 'muted' };
  if (val >= 0.12) return { text: 'Rival / Embargoed', tone: 'warn-txt' };
  return { text: 'At War / Hostile Play', tone: 'neg' };
}

function MiniHoverFlag({ spec, width = 22, height = 15 }: { spec: FlagSpec; width?: number; height?: number }) {
  const [c0, c1, c2] = spec.colors;
  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 30 20"
      className="mini-hover-flag"
      aria-hidden="true"
    >
      {spec.pattern === 'h-bicolor' ? (
        <>
          <rect x={0} y={0} width={30} height={10} fill={c0} />
          <rect x={0} y={10} width={30} height={10} fill={c1} />
        </>
      ) : spec.pattern === 'v-bicolor' ? (
        <>
          <rect x={0} y={0} width={15} height={20} fill={c0} />
          <rect x={15} y={0} width={15} height={20} fill={c1} />
        </>
      ) : spec.pattern === 'h-tricolor' || spec.pattern === 'fess' ? (
        <>
          <rect x={0} y={0} width={30} height={6.7} fill={c0} />
          <rect x={0} y={6.7} width={30} height={6.7} fill={c1} />
          <rect x={0} y={13.3} width={30} height={6.7} fill={c2} />
        </>
      ) : spec.pattern === 'v-tricolor' ? (
        <>
          <rect x={0} y={0} width={10} height={20} fill={c0} />
          <rect x={10} y={0} width={10} height={20} fill={c1} />
          <rect x={20} y={0} width={10} height={20} fill={c2} />
        </>
      ) : spec.pattern === 'cross' || spec.pattern === 'greek-cross' ? (
        <>
          <rect x={0} y={0} width={30} height={20} fill={c0} />
          <rect x={12.5} y={0} width={5} height={20} fill={c1} />
          <rect x={0} y={7.5} width={30} height={5} fill={c1} />
        </>
      ) : spec.pattern === 'nordic-cross' ? (
        <>
          <rect x={0} y={0} width={30} height={20} fill={c0} />
          <rect x={9} y={0} width={4.2} height={20} fill={c1} />
          <rect x={0} y={7.9} width={30} height={4.2} fill={c1} />
        </>
      ) : spec.pattern === 'saltire' || spec.pattern === 'union-jack' ? (
        <>
          <rect x={0} y={0} width={30} height={20} fill={c0} />
          <path d="M0,0 L30,20 M30,0 L0,20" stroke={c1} strokeWidth={3.6} />
          {spec.pattern === 'union-jack' && (
            <>
              <rect x={12.5} y={0} width={5} height={20} fill="#f4efe4" />
              <rect x={0} y={7.5} width={30} height={5} fill="#f4efe4" />
              <rect x={13.5} y={0} width={3} height={20} fill={c2} />
              <rect x={0} y={8.5} width={30} height={3} fill={c2} />
            </>
          )}
        </>
      ) : (
        <rect x={0} y={0} width={30} height={20} fill={c0} />
      )}

      {spec.emblem === 'fleur_de_lis_field' ? (
        <g fill={spec.emblemColor}>
          <circle cx={9} cy={6.5} r={1.8} />
          <circle cx={21} cy={6.5} r={1.8} />
          <circle cx={15} cy={13.5} r={1.8} />
        </g>
      ) : spec.emblem !== 'none' ? (
        <circle cx={15} cy={10} r={3.1} fill={spec.emblemColor} opacity={0.92} />
      ) : null}

      <rect
        x={0.5}
        y={0.5}
        width={29}
        height={19}
        fill="none"
        stroke="rgba(34, 22, 12, 0.55)"
        strokeWidth={1}
      />
    </svg>
  );
}

/**
 * Snappy, zero-bloat cursor-following parchment tooltip for hovered provinces & realms.
 * - In Lobby Globe-Pick mode: leads with Country Flag + Bold Realm Name (never random villages).
 * - In Active Gameplay: leads with State / Administrative Center + Regime Flag & Country Name.
 * Uses direct DOM translate3d positioning on mousemove (zero React re-renders per pixel).
 */
export const MapHoverTooltip = memo(function MapHoverTooltip() {
  const elRef = useRef<HTMLDivElement | null>(null);
  const posRef = useRef({ x: -9999, y: -9999, onGlobe: false });
  const [shiftHeld, setShiftHeld] = useState(false);

  const hoveredLoc = useStoreSlice((s) => s.hoveredLocation);
  const hoveredStateId = useStoreSlice((s) => s.hoveredStateId);
  const graph = useStoreSlice((s) => s.graph);
  const mapBuffers = useStoreSlice((s) => (s.hoveredStateId !== null ? s.mapBuffers : null));
  const globeMode = useStoreSlice((s) => s.globeMode);
  const globeZoomRatio = useStoreSlice((s) => (s.hoveredStateId !== null ? s.globeZoomRatio : 1));
  const activeLens = useStoreSlice((s) => s.activeLens);
  const lensBuildingId = useStoreSlice((s) => s.lensBuildingId);
  const lensScores = useStoreSlice((s) => (s.hoveredStateId !== null ? s.lensScores : null));
  const lensEligible = useStoreSlice((s) => (s.hoveredStateId !== null ? s.lensEligible : null));
  const buildLensDetails = useStoreSlice((s) => (s.activeLens === 'build' ? s.buildLensDetails : null));
  const bookmark = useStoreSlice((s) => s.bookmark);
  const year = useStoreSlice((s) => s.clock.year);
  const inLobby = useStoreSlice((s) => s.inLobby);
  const activeDrawer = useStoreSlice((s) => s.activeDrawer);
  const monumentsByState = useMemo(
    () => (graph ? assignMonumentsToStates(graph.states, year) : null),
    [graph, year],
  );

  const visible =
    (inLobby || !isFullScreenDrawer(activeDrawer)) &&
    hoveredStateId !== null &&
    !!graph?.states[hoveredStateId];

  const syncPos = useCallback(() => {
    const el = elRef.current;
    if (!el) return;
    const { x, y, onGlobe } = posRef.current;
    if (!onGlobe || x < 0) {
      el.style.opacity = '0';
      return;
    }
    const w = el.offsetWidth || 236;
    const h = el.offsetHeight || 52;
    let left = x + 16;
    let top = y + 14;
    if (left + w > window.innerWidth - 10) left = Math.max(10, x - w - 14);
    if (top + h > window.innerHeight - 10) top = Math.max(10, y - h - 12);
    el.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0)`;
    el.style.opacity = '1';
  }, []);

  // Mount global mouse/keyboard listeners ONCE (zero teardown churn on hover changes)
  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      const onGlobe = !!target && target.classList.contains('globe-canvas');
      posRef.current = { x: e.clientX, y: e.clientY, onGlobe };
      syncPos();
    };

    const onLeave = () => {
      posRef.current.onGlobe = false;
      syncPos();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Shift') setShiftHeld(true);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Shift') setShiftHeld(false);
    };
    const onBlur = () => setShiftHeld(false);

    window.addEventListener('mousemove', onMove, { passive: true });
    window.addEventListener('mouseleave', onLeave);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseleave', onLeave);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [syncPos]);

  useLayoutEffect(() => {
    if (visible) syncPos();
  }, [visible, hoveredStateId, hoveredLoc?.id, inLobby, syncPos]);

  if (!visible || hoveredStateId === null || !graph) return null;

  const st = graph.states[hoveredStateId];
  const countries = getBookmarkCountries(bookmark);
  const rawOwnerId = mapBuffers?.stateOwners[hoveredStateId];
  const isUnowned =
    rawOwnerId !== undefined
      ? rawOwnerId < 0
      : !st.initialCountryId || st.initialCountryId === 'antarctica_unclaimed';
  const owner = isUnowned
    ? null
    : rawOwnerId !== undefined && countries[rawOwnerId]
      ? countries[rawOwnerId]
      : countries.find((c) => c.key === st.initialCountryId) ?? null;
  const isPolarUnclaimed =
    isUnowned &&
    (st.initialCountryId === 'antarctica_unclaimed' ||
      st.lat <= -52 ||
      /^(ice_sheet|tundra|glacier)$/i.test(String(hoveredLoc?.terrain ?? st.terrain)));

  const ownerFlagSpec = owner
    ? getRegimeFlagSpec(owner.key, owner.laws[0], bookmark, owner.laws[2])
    : null;

  // LOBBY GLOBE-PICK MODE: Country Flag + Bold Realm Name FIRST (never random villages!)
  if (inLobby) {
    const realmName = owner?.name ?? st.name;
    const regionSubtitle = owner
      ? st.name === owner.capitalHubName
        ? `Capital: ${owner.capitalHubName}`
        : `${st.name} · Capital: ${owner.capitalHubName}`
      : isPolarUnclaimed
        ? 'Glacial Ice Shelf · Unclaimed Polar Territory'
        : isUnowned
          ? 'Unclaimed Territory'
          : st.name;

    return (
      <div
        ref={elRef}
        className="map-hover-tooltip map-hover-lobby"
        style={{ opacity: posRef.current.onGlobe ? 1 : 0 }}
        role="status"
        aria-live="off"
      >
        <div className="map-hover-lobby-head">
          {ownerFlagSpec && <MiniHoverFlag spec={ownerFlagSpec} width={24} height={16} />}
          <span className="map-hover-lobby-title">
            {realmName}
          </span>
        </div>
        <div className="map-hover-line2 map-hover-lobby-sub">
          <span className="muted map-hover-lobby-region">
            {regionSubtitle}
          </span>
          {!isUnowned && (
            <span className="map-hover-lobby-cta">
              Click to select realm
            </span>
          )}
        </div>
      </div>
    );
  }

  // ACTIVE GAMEPLAY MODE: State / Administrative Center + Regime Flag & Country Name
  const showSubLocation =
    globeZoomRatio >= 6.0 &&
    hoveredLoc !== null &&
    !hoveredLoc.isCityState &&
    hoveredLoc.name !== st.name;

  const primaryTitle = showSubLocation ? `${st.name} (${hoveredLoc!.name})` : st.name;

  const metric = mapBuffers?.stateMetric[hoveredStateId] ?? 0;
  const rgoGoodId = hoveredLoc !== null ? hoveredLoc.rgoGoodId : 0;
  const rgoName = GOODS[rgoGoodId]?.name ?? 'Grain';

  let line2Label = '';
  let line2Val = '';
  let line2Tone = 'muted';

  if (activeLens === 'build') {
    const elig = lensEligible ? lensEligible[hoveredStateId] === 1 : false;
    const score = lensScores ? lensScores[hoveredStateId] : 0;
    const bName = BUILDINGS[lensBuildingId]?.name ?? 'Building';
    const isProductive = lensBuildingId < 15;
    const detailRow =
      buildLensDetails && buildLensDetails.buildingId === lensBuildingId
        ? buildLensDetails.rows.find((r) => r.stateId === hoveredStateId) ?? null
        : null;
    line2Label = `Build ${bName}:`;
    if (elig) {
      if (isProductive && detailRow) {
        const p = detailRow.estProfit;
        const pTxt = Math.abs(p) < 0.5 ? '£0/wk' : `${p < 0 ? '−' : '+'}£${Math.round(Math.abs(p)).toLocaleString('en-US')}/wk`;
        line2Val = `${pTxt} · Click to queue`;
        line2Tone = p >= 0 ? 'pos' : 'warn-txt';
      } else {
        line2Val = `${isProductive ? 'Score' : 'Impact'} ${score.toFixed(2)} · Click to queue`;
        line2Tone = 'pos';
      }
    } else {
      line2Val = 'Not eligible';
      line2Tone = 'neg';
    }
  } else {
    switch (globeMode) {
      case 'political': {
        if (isUnowned) {
          line2Label = isPolarUnclaimed ? 'Glacial Ice Shelf' : capFirst(hoveredLoc?.terrain ?? st.terrain);
          line2Val = isPolarUnclaimed ? 'Unclaimed Polar Territory' : 'Unclaimed Territory';
          break;
        }
        const terrain = capFirst(hoveredLoc?.terrain ?? st.terrain);
        if (st.coastal && st.harborQuality >= 0.45) {
          line2Label = `${terrain} · Coastal`;
          line2Val = `Harbor ${Math.round(st.harborQuality * 100)}%`;
        } else {
          line2Label = terrain;
          line2Val = rgoName;
        }
        break;
      }
      case 'terrain': {
        if (isPolarUnclaimed) {
          line2Label = 'Glacial Ice Shelf';
          line2Val = 'Unclaimed Polar Territory';
          break;
        }
        line2Label = capFirst(hoveredLoc?.terrain ?? st.terrain);
        line2Val = st.riverId
          ? `River ${st.riverId}`
          : st.coastal
            ? `Harbor ${Math.round(st.harborQuality * 100)}%`
            : 'Inland';
        break;
      }
      case 'gdp': {
        line2Label = 'Development / GDP:';
        line2Val = `£${metric.toFixed(1)} / cap`;
        line2Tone = metric >= 4.0 ? 'pos' : metric >= 1.5 ? 'warn-txt' : 'muted';
        break;
      }
      case 'market': {
        line2Label = 'Market Access:';
        line2Val = `${Math.round(metric * 100)}%`;
        line2Tone = metric >= 0.8 ? 'pos' : metric >= 0.55 ? 'warn-txt' : 'neg';
        break;
      }
      case 'control': {
        line2Label = 'State Control:';
        line2Val = `${Math.round(metric * 100)}%`;
        line2Tone = metric >= 0.78 ? 'pos' : metric >= 0.5 ? 'warn-txt' : 'neg';
        break;
      }
      case 'sol': {
        line2Label = 'Standard of Living:';
        line2Val = metric.toFixed(1);
        line2Tone = metric >= 8 ? 'pos' : metric >= 4 ? 'muted' : 'neg';
        break;
      }
      case 'ideology': {
        line2Label = 'Unrest / Tension:';
        line2Val = `${Math.round(Math.min(1, Math.max(0, metric)) * 100)}%`;
        line2Tone = metric > 0.3 ? 'neg' : metric > 0.14 ? 'warn-txt' : 'pos';
        break;
      }
      case 'resources': {
        if (isUnowned) {
          line2Label = isPolarUnclaimed ? 'Glacial Ice Shelf' : capFirst(st.terrain);
          line2Val = isPolarUnclaimed ? 'Unclaimed Polar Territory' : 'Unclaimed Territory';
          break;
        }
        line2Label = `Local Resource: ${rgoName}`;
        line2Val = metric > 0.1 ? `Trade ${metric.toFixed(1)}` : capFirst(st.terrain);
        break;
      }
      case 'diplomatic': {
        const d = diplomaticLabel(metric);
        line2Label = 'Standing:';
        line2Val = d.text;
        line2Tone = d.tone;
        break;
      }
      case 'warfare': {
        line2Label = 'Front / Devastation:';
        line2Val = metric > 0.02 ? `${Math.round(metric * 100)}%` : 'At Peace';
        line2Tone = metric > 0.25 ? 'neg' : metric > 0.02 ? 'warn-txt' : 'pos';
        break;
      }
    }
  }

  const isMinimalMode = activeLens !== 'build' && !shiftHeld;
  const hoveredMonuments = monumentsByState?.get(hoveredStateId) ?? null;
  const primaryMonument = hoveredMonuments && hoveredMonuments.length > 0 ? hoveredMonuments[0] : null;
  const extraMonumentCount = hoveredMonuments ? hoveredMonuments.length - 1 : 0;
  const terrainKind = hoveredLoc?.terrain ?? st.terrain;
  const isAlpineBarrier = terrainKind === 'mountains';

  if (isMinimalMode) {
    const terrainTxt = capFirst(terrainKind);
    const metaTxt =
      globeMode === 'political'
        ? `${terrainTxt} · ${rgoName}`
        : globeMode === 'terrain'
          ? st.riverId
            ? `${terrainTxt} · ${st.riverId}`
            : st.coastal
              ? `${terrainTxt} · Harbor ${Math.round(st.harborQuality * 100)}%`
              : terrainTxt
          : `${line2Label.replace(/:$/, '')} ${line2Val}`;

    return (
      <div
        ref={elRef}
        className="map-hover-minimal"
        style={{ opacity: posRef.current.onGlobe ? 1 : 0 }}
        role="status"
        aria-live="off"
      >
        <div className="map-hover-minimal-line1">
          {ownerFlagSpec && <MiniHoverFlag spec={ownerFlagSpec} width={16} height={11} />}
          <span>{primaryTitle}</span>
          {owner && <span className="map-hover-minimal-realm">· {owner.shortName}</span>}
        </div>
        <div className="map-hover-minimal-line2">
          {isUnowned ? (
            <span className="map-hover-rgo-inline">
              <span>
                {isPolarUnclaimed
                  ? 'Glacial Ice Shelf · Unclaimed Polar Territory'
                  : `${terrainTxt} · Unclaimed Territory`}
              </span>
            </span>
          ) : globeMode === 'political' ? (
            <span className="map-hover-rgo-inline">
              {isAlpineBarrier && <MapModeIcon mode="terrain" size={22} />}
              <span>{terrainTxt} ·</span>
              <GoodIcon goodId={rgoGoodId} size={28} />
              <span>{rgoName}</span>
            </span>
          ) : (
            <span className="map-hover-rgo-inline">
              {isAlpineBarrier && <MapModeIcon mode="terrain" size={22} />}
              <span>{metaTxt}</span>
            </span>
          )}
        </div>
        {isAlpineBarrier && !isUnowned && (
          <div className="map-hover-mountain-barrier">
            <MapModeIcon mode="terrain" size={22} />
            <span>Impassable peaks block roads — use mountain passes</span>
          </div>
        )}
        {primaryMonument && (
          <div className="map-hover-minimal-monument">
            <MonumentIcon
              monumentId={primaryMonument.id}
              archetype={primaryMonument.archetype}
              size={28}
            />
            <span>
              {primaryMonument.name}
              {extraMonumentCount > 0 ? ` +${extraMonumentCount}` : ''}
            </span>
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      ref={elRef}
      className="map-hover-tooltip map-hover-detailed"
      style={{ opacity: posRef.current.onGlobe ? 1 : 0 }}
      role="status"
      aria-live="off"
    >
      <div className="map-hover-line1">
        <span className="map-hover-loc map-hover-detailed-loc">{primaryTitle}</span>
        {owner && (
          <span className="map-hover-owner map-hover-detailed-owner">
            {ownerFlagSpec ? (
              <MiniHoverFlag spec={ownerFlagSpec} width={16} height={11} />
            ) : (
              <span className="map-hover-dot" style={{ background: owner.color }} />
            )}
            <span>{owner.shortName}</span>
          </span>
        )}
      </div>
      <div className="map-hover-line2 map-hover-detailed-line2">
        <span className="map-hover-detailed-label map-hover-rgo-inline">
          {activeLens === 'build' ? (
            <BuildingIcon buildingId={lensBuildingId} size={22} />
          ) : !isUnowned && (globeMode === 'resources' || globeMode === 'political') ? (
            <GoodIcon goodId={rgoGoodId} size={28} />
          ) : null}
          <span>{line2Label}</span>
        </span>
        <span className={`num ${line2Tone}`}>{line2Val}</span>
      </div>
      {isAlpineBarrier && !isUnowned && (
        <div className="map-hover-mountain-barrier">
          <MapModeIcon mode="terrain" size={22} />
          <span>Impassable peaks block roads — use mountain passes</span>
        </div>
      )}
      {primaryMonument && (
        <div className="map-hover-minimal-monument map-hover-detailed-monument">
          <MonumentIcon
            monumentId={primaryMonument.id}
            archetype={primaryMonument.archetype}
            size={28}
          />
          <span>
            {primaryMonument.name}
            {extraMonumentCount > 0 ? ` +${extraMonumentCount}` : ''}
          </span>
        </div>
      )}
    </div>
  );
});
