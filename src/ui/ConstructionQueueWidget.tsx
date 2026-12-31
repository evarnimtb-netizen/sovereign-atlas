import { memo, useState } from 'react';
import { BUILDINGS } from '../data/buildings.ts';
import {
  flyToState,
  fmtCompact,
  fmtMoney,
  setLens,
  setSelectedState,
  useStoreSlice,
} from '../store/gameStore.ts';
import type { ConstructionQueueItemView } from '../types/sim.ts';
import { BuildingIcon, UiIcon } from './icons/index.tsx';
import { ThresholdBar } from './primitives/index.ts';

function estimateEtaWeeks(item: ConstructionQueueItemView, lanePts: number, laneCount: number): number | null {
  const remaining = Math.max(0, item.totalCost - item.progress);
  if (remaining <= 0.01) return 0;
  const effPts = laneCount > 0 ? Math.min(30, lanePts / laneCount) : Math.min(30, lanePts);
  if (effPts <= 0.05) return null;
  return Math.max(1, Math.ceil(remaining / effPts));
}

export const ConstructionQueueWidget = memo(function ConstructionQueueWidget() {
  const country = useStoreSlice((s) => s.snapshot?.country ?? null);
  const graph = useStoreSlice((s) => s.graph);
  const [expanded, setExpanded] = useState(false);

  const queue = country?.constructionQueue ?? [];
  const totalPts = country?.constructionPoints ?? 0;
  const isCmdEcon = country?.isCommandEconomy ?? (country?.laws[2] === 4);
  const matCovPct = Math.round((country?.planMaterialCoverage ?? 1) * 100);
  const pubShare = isCmdEcon ? 1 : (country?.constructionPubShare ?? 0.45);
  const govPts = isCmdEcon ? totalPts : (country?.constructionPubPts ?? totalPts * pubShare);
  const privPts = isCmdEcon ? 0 : (country?.constructionPrivPts ?? totalPts * (1 - pubShare));
  const invPool = country?.investmentPool ?? 0;

  const govItems = queue.filter((q) => !q.fromPrivate);
  const privItems = queue.filter((q) => q.fromPrivate);
  const govTotal = country?.constructionGovLen ?? govItems.length;
  const privTotal = country?.constructionPrivLen ?? privItems.length;

  const activeGov = govItems[0] ?? null;
  const activePriv = privItems[0] ?? null;
  const showMaxPerLane = expanded ? 5 : 1;

  const renderItem = (item: ConstructionQueueItemView, idx: number, lane: 'gov' | 'priv', lanePts: number, laneCount: number) => {
    const stateLabel = item.stateName ?? graph?.states[item.stateId]?.name ?? `State #${item.stateId}`;
    const bName = BUILDINGS[item.buildingId]?.name ?? `Building #${item.buildingId}`;
    const pct = Math.max(0, Math.min(100, Math.round(item.progressPct * 100)));
    const eta = estimateEtaWeeks(item, lanePts, laneCount);
    return (
      <button
        key={`${lane}-${item.stateId}-${item.buildingId}-${idx}`}
        type="button"
        className={`cq-item is-${lane}`}
        onClick={() => {
          flyToState(item.stateId);
          setSelectedState(item.stateId);
        }}
        title={`${lane === 'gov' ? 'Government' : 'Private'} · ${bName} in ${stateLabel} (${pct}%) — click to inspect`}
      >
        <div className="cq-item-top">
          <span className="cq-item-lead">
            <span className="cq-item-icon">
              <BuildingIcon buildingId={item.buildingId} size={20} />
            </span>
            <span className="cq-item-name">
              {stateLabel} · {bName}
              {item.targetLevels > 1 ? ` ×${item.targetLevels}` : ''}
            </span>
          </span>
          <span className="num cq-item-meta">
            {eta !== null ? `${eta} wks` : '—'} · {pct}%
          </span>
        </div>
        <ThresholdBar
          value={pct}
          thresholds={[50]}
          tone={lane === 'gov' ? 'brass' : 'pos'}
          height={4}
          ariaLabel={`${bName} progress in ${stateLabel}`}
        />
      </button>
    );
  };

  return (
    <section className="cq-widget" aria-label="Construction Queues">
      <div className="cq-header">
        <span className="cq-header-title">
          <UiIcon name="construction" size={13} />
          <span>Construction</span>
          <span className="num cq-total-pts">{fmtCompact(totalPts)} pts/wk</span>
        </span>
        <div className="cq-header-actions">
          <button
            type="button"
            className="cq-mini-btn"
            onClick={() => setLens('build')}
            title="Open Build Menu to queue new buildings"
            style={{ whiteSpace: 'nowrap' }}
          >
            +
          </button>
          <button
            type="button"
            className="cq-mini-btn"
            onClick={() => setExpanded((v) => !v)}
            title={expanded ? 'Collapse queue list' : 'Show more queued buildings'}
            aria-expanded={expanded}
            style={{ whiteSpace: 'nowrap' }}
          >
            {expanded ? 'Less' : 'More'}
          </button>
        </div>
      </div>

      <div className="cq-lanes">
        {/* Government / State Queue */}
        <div className="cq-lane is-gov">
          <div className="cq-lane-head">
            <span className="cq-lane-label">
              <span className="cq-lane-dot is-gov" />
              <span>{isCmdEcon ? 'State Plan (Materials)' : 'State (Treasury)'}</span>
              <span className="cq-lane-count num">{isCmdEcon ? govTotal + privTotal : govTotal}</span>
            </span>
            <span className="num cq-lane-pts">
              {isCmdEcon ? `${govPts.toFixed(1)} pts/wk · ${matCovPct}% mats` : `${govPts.toFixed(1)} pts/wk`}
            </span>
          </div>
          {govItems.length > 0 ? (
            <div className="cq-lane-list">
              {govItems.slice(0, showMaxPerLane).map((it, idx) =>
                renderItem(it, idx, 'gov', govPts, govItems.length),
              )}
              {!expanded && govTotal > 1 && (
                <button type="button" className="cq-more-btn" onClick={() => setExpanded(true)}>
                  +{govTotal - 1} queued
                </button>
              )}
            </div>
          ) : (
            <button
              type="button"
              className="cq-idle-btn"
              onClick={() => setLens('build')}
              title="Queue a treasury-funded state building"
            >
              <span>No state build queued</span>
              <span className="cq-idle-cta">Build →</span>
            </button>
          )}
        </div>

        {/* Private / Investment Pool Queue (disabled under Command Economy) */}
        {!isCmdEcon ? (
          <div className="cq-lane is-priv">
            <div className="cq-lane-head">
              <span className="cq-lane-label">
                <span className="cq-lane-dot is-priv" />
                <span>Private</span>
                <span className="cq-lane-count num">{privTotal}</span>
              </span>
              <span className="num cq-lane-pts" title={`Investment Pool reserve: £${fmtMoney(invPool)}`}>
                {privPts.toFixed(1)} pts/wk · £{fmtCompact(invPool)}
              </span>
            </div>
            {privItems.length > 0 ? (
              <div className="cq-lane-list">
                {privItems.slice(0, showMaxPerLane).map((it, idx) =>
                  renderItem(it, idx, 'priv', privPts, privItems.length),
                )}
                {!expanded && privTotal > 1 && (
                  <button type="button" className="cq-more-btn" onClick={() => setExpanded(true)}>
                    +{privTotal - 1} queued
                  </button>
                )}
              </div>
            ) : (
              <div className="cq-idle-row" title="Private investors automatically spend your Investment Pool to construct profitable buildings">
                <span>Auto-build pool: £{fmtCompact(invPool)}</span>
                <span className="cq-idle-sub">{activePriv ? 'Building' : activeGov ? 'Waiting' : 'Idle'}</span>
              </div>
            )}
          </div>
        ) : (
          <div className="cq-idle-row" title="Under State Command Economy, all production and construction are directly allocated using physical materials and labor instead of private capital.">
            <span>100% State-planned · £0 domestic cash</span>
            <span className="cq-idle-sub">Mats {matCovPct}%</span>
          </div>
        )}
      </div>
    </section>
  );
});
