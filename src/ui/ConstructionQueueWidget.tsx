import { memo, useState } from 'react';
import { BUILDINGS } from '../data/buildings.ts';
import { CommandOpcode } from '../types/commands.ts';
import {
  flyToState,
  fmtCompact,
  fmtMoney,
  sendCommand,
  setLens,
  setSelectedState,
  useStoreSlice,
} from '../store/gameStore.ts';
import type { ConstructionQueueItemView } from '../types/sim.ts';
import { BuildingIcon, UiIcon } from './icons/index.tsx';
import { NestedTooltip, type TooltipContent } from './NestedTooltip.tsx';

function estimateEtaWeeks(item: ConstructionQueueItemView, lanePts: number, laneCount: number): number | null {
  const remaining = Math.max(0, item.totalCost - item.progress);
  if (remaining <= 0.01) return 0;
  const effPts = laneCount > 0 ? Math.min(30, lanePts / laneCount) : Math.min(30, lanePts);
  if (effPts <= 0.05) return null;
  return Math.max(1, Math.ceil(remaining / effPts));
}

export const ConstructionQueueWidget = memo(function ConstructionQueueWidget() {
  const country = useStoreSlice((s) => s.snapshot?.country ?? null);
  const playerCountryId = useStoreSlice((s) => s.playerCountryId);
  const graph = useStoreSlice((s) => s.graph);
  const [expanded, setExpanded] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);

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
  const totalQueued = govTotal + privTotal;
  const hasAnyItem = govItems.length > 0 || privItems.length > 0;
  const showMaxPerLane = expanded ? 5 : 1;

  const govBarPct = totalPts > 0.01 ? Math.max(0, Math.min(100, (govPts / totalPts) * 100)) : pubShare * 100;
  const privBarPct = isCmdEcon ? 0 : Math.max(0, 100 - govBarPct);
  const matTone = matCovPct >= 90 ? 'pos' : matCovPct >= 60 ? 'warn' : 'neg';

  const headerTooltip: TooltipContent = {
    title: 'Construction',
    value: `${totalPts.toFixed(1)} pts/wk`,
    category: 'economy',
    rows: isCmdEcon
      ? [
          { label: 'Allocation', value: '100% State Plan' },
          { label: 'Material Coverage', value: `${matCovPct}%`, tone: matTone },
          { label: 'Queued Projects', value: String(totalQueued) },
        ]
      : [
          { label: 'State (Treasury)', value: `${govPts.toFixed(1)} pts/wk (${Math.round(govBarPct)}%)` },
          { label: 'Private (Pool)', value: `${privPts.toFixed(1)} pts/wk (${Math.round(privBarPct)}%)` },
          { label: 'Investment Pool', value: `£${fmtMoney(invPool)}`, tone: 'pos' },
          { label: 'Queued Projects', value: `${govTotal} state · ${privTotal} private` },
        ],
    description: isCmdEcon
      ? 'Command Economy allocates all construction directly from physical materials.'
      : 'Weekly build capacity split between Treasury-funded State works and autonomous Private investment.',
  };

  const govTooltip: TooltipContent = {
    title: isCmdEcon ? 'State Plan Queue' : 'State Construction',
    value: `${govPts.toFixed(1)} pts/wk`,
    category: 'economy',
    rows: [
      { label: 'Queued', value: String(isCmdEcon ? totalQueued : govTotal) },
      { label: 'Share', value: `${Math.round(isCmdEcon ? 100 : govBarPct)}%` },
      ...(isCmdEcon
        ? [{ label: 'Material Coverage', value: `${matCovPct}%`, tone: matTone as 'pos' | 'warn' | 'neg' }]
        : [{ label: 'Funding', value: 'National Treasury' }]),
    ],
    description: 'Click to open the Build Menu and queue a state project.',
  };

  const privTooltip: TooltipContent = {
    title: 'Private Construction',
    value: `£${fmtCompact(invPool)}`,
    category: 'economy',
    rows: [
      { label: 'Capacity', value: `${privPts.toFixed(1)} pts/wk (${Math.round(privBarPct)}%)` },
      { label: 'Pool Reserve', value: `£${fmtMoney(invPool)}`, tone: 'pos' },
      { label: 'Queued', value: String(privTotal) },
    ],
    description: 'Private investors automatically spend the Investment Pool on profitable buildings.',
  };

  const renderItem = (
    item: ConstructionQueueItemView,
    idx: number,
    lane: 'gov' | 'priv',
    lanePts: number,
    laneCount: number,
  ) => {
    const stateLabel = item.stateName ?? graph?.states[item.stateId]?.name ?? `State #${item.stateId}`;
    const bName = BUILDINGS[item.buildingId]?.name ?? `Building #${item.buildingId}`;
    const pct = Math.max(0, Math.min(100, Math.round(item.progressPct * 100)));
    const eta = estimateEtaWeeks(item, lanePts, laneCount);
    const remaining = Math.max(0, item.totalCost - item.progress);
    const itemTip: TooltipContent = {
      title: `${bName}${item.targetLevels > 1 ? ` ×${item.targetLevels}` : ''}`,
      value: `${pct}%`,
      category: 'economy',
      rows: [
        { label: 'Province', value: stateLabel },
        { label: 'Queue', value: lane === 'gov' ? 'State' : 'Private' },
        { label: 'Remaining', value: `${remaining.toFixed(1)} pts` },
        { label: 'ETA', value: eta !== null ? `${eta} wk${eta === 1 ? '' : 's'}` : 'Stalled', tone: eta === null ? 'warn' : 'neutral' },
      ],
      description: 'Click to focus this province.',
    };

    return (
      <div
        key={`${lane}-${item.stateId}-${item.buildingId}-${idx}`}
        className={`cq-item is-${lane}`}
      >
        <NestedTooltip content={itemTip} className="cq-item-wrap">
          <button
            type="button"
            className="cq-item-main"
            onClick={() => {
              flyToState(item.stateId);
              setSelectedState(item.stateId);
            }}
          >
            <span className="cq-item-icon">
              <BuildingIcon buildingId={item.buildingId} size={20} />
            </span>
            <span className="cq-item-body">
              <span className="cq-item-name">
                {bName}
                {item.targetLevels > 1 ? ` ×${item.targetLevels}` : ''}
              </span>
              <span className="cq-item-state">{stateLabel}</span>
            </span>
            <span className="num cq-item-eta">{eta !== null ? `${eta}w` : '—'}</span>
          </button>
        </NestedTooltip>
        <button
          type="button"
          className="cq-item-cancel"
          title={`Cancel ${bName} in ${stateLabel}`}
          aria-label={`Cancel ${bName} in ${stateLabel}`}
          onClick={(e) => {
            e.stopPropagation();
            sendCommand({
              op: CommandOpcode.CancelConstruction,
              countryId: playerCountryId,
              stateId: item.stateId,
              buildingId: item.buildingId,
              fromPrivate: lane === 'priv',
            });
          }}
        >
          ×
        </button>
        <span className="cq-item-bar" aria-hidden="true">
          <span className="cq-item-bar-fill" style={{ width: `${pct}%` }} />
        </span>
      </div>
    );
  };

  if (!hasAnyItem && !panelOpen) {
    return (
      <button
        type="button"
        className="cq-collapsed-pill"
        onClick={() => setPanelOpen(true)}
        title={`Construction capacity: ${totalPts.toFixed(1)}/wk (State ${govPts.toFixed(1)} · Private ${privPts.toFixed(1)} · Pool £${fmtCompact(invPool)})`}
        aria-label="Open Construction Queue"
      >
        <UiIcon name="construction" size={13} />
        <span className="num">{totalPts.toFixed(1)}</span>
      </button>
    );
  }

  return (
    <section
      className={`cq-widget ${hasAnyItem || expanded ? 'is-busy' : 'is-idle'}`}
      aria-label="Construction Queues"
    >
      <div className="cq-header">
        <NestedTooltip content={headerTooltip}>
          <div className="cq-header-title">
            <UiIcon name="construction" size={14} />
            <span className="cq-header-label">Build</span>
            <span className="num cq-total-val">{totalPts.toFixed(1)}</span>
            <span className="cq-total-unit">/wk</span>
            {totalQueued > 0 && <span className="num cq-total-badge">{totalQueued}</span>}
          </div>
        </NestedTooltip>
        <div className="cq-header-actions">
          <button
            type="button"
            className="cq-icon-btn is-add"
            onClick={() => setLens('build')}
            title="Open Build Menu"
            aria-label="Open Build Menu"
          >
            +
          </button>
          {hasAnyItem ? (
            <button
              type="button"
              className={`cq-icon-btn cq-toggle-btn ${expanded ? 'is-open' : ''}`}
              onClick={() => setExpanded((v) => !v)}
              title={expanded ? 'Collapse queue' : 'Expand queue'}
              aria-label={expanded ? 'Collapse construction queue' : 'Expand construction queue'}
              aria-expanded={expanded}
            >
              <UiIcon name="chevron-down" size={11} />
            </button>
          ) : (
            <button
              type="button"
              className="cq-icon-btn"
              onClick={() => setPanelOpen(false)}
              title="Minimize Build tray"
              aria-label="Minimize Construction Queue"
            >
              <UiIcon name="close" size={11} />
            </button>
          )}
        </div>
      </div>

      {/* Slim split capacity gauge — instant visual read of State vs Private ratio */}
      <div className="cq-split-rail" aria-hidden="true">
        <span className="cq-split-gov" style={{ width: `${isCmdEcon ? 100 : govBarPct}%` }} />
        {!isCmdEcon && <span className="cq-split-priv" style={{ width: `${privBarPct}%` }} />}
      </div>

      {!hasAnyItem && !expanded ? (
        isCmdEcon ? (
          <NestedTooltip content={govTooltip} className="cq-strip-wrap">
            <button
              type="button"
              className="cq-idle-cell is-gov is-full"
              onClick={() => setLens('build')}
            >
              <span className="cq-cell-lead">
                <span className="cq-lane-dot is-gov" />
                <span className="cq-cell-name">Plan</span>
              </span>
              <span className="cq-cell-vals">
                <span className={`num cq-mat-pill is-${matTone}`}>{matCovPct}%</span>
                <span className="cq-cell-plus" aria-hidden="true">+</span>
              </span>
            </button>
          </NestedTooltip>
        ) : (
          <div className="cq-idle-strip">
            <NestedTooltip content={govTooltip} className="cq-strip-cell-wrap">
              <button
                type="button"
                className="cq-idle-cell is-gov"
                onClick={() => setLens('build')}
              >
                <span className="cq-cell-lead">
                  <span className="cq-lane-dot is-gov" />
                  <span className="cq-cell-name">State</span>
                </span>
                <span className="num cq-cell-pts">{govPts.toFixed(1)}</span>
                <span className="cq-cell-plus" aria-hidden="true">+</span>
              </button>
            </NestedTooltip>
            <span className="cq-idle-divider" aria-hidden="true" />
            <NestedTooltip content={privTooltip} className="cq-strip-cell-wrap">
              <div className="cq-idle-cell is-priv" role="status">
                <span className="cq-cell-lead">
                  <span className="cq-lane-dot is-priv" />
                  <span className="num cq-cell-pts">{privPts.toFixed(1)}</span>
                </span>
                <span className="num cq-cell-pool">£{fmtCompact(invPool)}</span>
              </div>
            </NestedTooltip>
          </div>
        )
      ) : (
        <div className="cq-lanes">
          {/* State / Plan Lane */}
          <div className={`cq-lane is-gov ${govItems.length === 0 ? 'is-empty' : ''}`}>
            <div className="cq-lane-head">
              <NestedTooltip content={govTooltip}>
                <span className="cq-lane-label">
                  <span className="cq-lane-dot is-gov" />
                  <span>{isCmdEcon ? 'Plan' : 'State'}</span>
                  {govTotal > 0 && (
                    <span className="cq-lane-count num">
                      {isCmdEcon ? totalQueued : govTotal}
                    </span>
                  )}
                </span>
              </NestedTooltip>
              <span className="cq-lane-right">
                <span className="num cq-lane-pts">{govPts.toFixed(1)}</span>
                {isCmdEcon && <span className={`num cq-mat-pill is-${matTone}`}>{matCovPct}%</span>}
                {!expanded && govTotal > 1 && (
                  <button type="button" className="cq-more-pill num" onClick={() => setExpanded(true)}>
                    +{govTotal - 1}
                  </button>
                )}
                {govItems.length === 0 && (
                  <button
                    type="button"
                    className="cq-inline-add"
                    onClick={() => setLens('build')}
                    title="Queue state building"
                    aria-label="Queue state building"
                  >
                    +
                  </button>
                )}
              </span>
            </div>
            {govItems.length > 0 && (
              <div className="cq-lane-list">
                {govItems.slice(0, showMaxPerLane).map((it, idx) =>
                  renderItem(it, idx, 'gov', govPts, govItems.length),
                )}
              </div>
            )}
          </div>

          {/* Private Lane */}
          {!isCmdEcon && (
            <div className={`cq-lane is-priv ${privItems.length === 0 ? 'is-empty' : ''}`}>
              <div className="cq-lane-head">
                <NestedTooltip content={privTooltip}>
                  <span className="cq-lane-label">
                    <span className="cq-lane-dot is-priv" />
                    <span>Private</span>
                    {privTotal > 0 && <span className="cq-lane-count num">{privTotal}</span>}
                  </span>
                </NestedTooltip>
                <span className="cq-lane-right">
                  <span className="num cq-lane-pts">{privPts.toFixed(1)}</span>
                  <span className="num cq-cell-pool">£{fmtCompact(invPool)}</span>
                  {!expanded && privTotal > 1 && (
                    <button type="button" className="cq-more-pill is-priv num" onClick={() => setExpanded(true)}>
                      +{privTotal - 1}
                    </button>
                  )}
                </span>
              </div>
              {privItems.length > 0 && (
                <div className="cq-lane-list">
                  {privItems.slice(0, showMaxPerLane).map((it, idx) =>
                    renderItem(it, idx, 'priv', privPts, privItems.length),
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
});
