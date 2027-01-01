import { memo, useEffect, useMemo, useState } from 'react';
import { getBookmarkCountries } from '../data/scenario1836.ts';
import { GOODS } from '../data/goods.ts';
import { LAW_GROUPS_16 } from '../data/laws.ts';
import { CommandOpcode } from '../types/commands.ts';
import type { ColonialFrontierView, ColonyStakeView } from '../types/colonization.ts';
import {
  fmtMoney,
  fmtPct,
  openGoodDetail,
  pushToast,
  requestColonizationView,
  sendCommand,
  setActiveDrawer,
  useStoreSlice,
} from '../store/gameStore.ts';
import { GoodIcon } from './icons/index.tsx';

const ZONE_LABELS = ['Americas', 'Atlantic & Boreal', 'Africa', 'Asia', 'Pacific'] as const;
const ZONE_FILTERS: { id: string; label: string }[] = [
  { id: 'all', label: 'All Frontiers' },
  { id: 'mine', label: 'My Charters' },
  { id: '0', label: 'Americas' },
  { id: '1', label: 'Atlantic & Boreal' },
  { id: '2', label: 'Africa' },
  { id: '3', label: 'Asia' },
  { id: '4', label: 'Pacific' },
];

const POLICY_OPTIONS: { id: 0 | 1 | 2; label: string; hint: string }[] = [
  { id: 0, label: 'Extraction', hint: '+35% goods output · higher resistance & autonomy drift' },
  { id: 1, label: 'Settler', hint: '+42% growth speed · higher upkeep · balanced unrest' },
  { id: 2, label: 'Protectorate', hint: 'Lowers resistance & friction · −20% raw extraction' },
];

const FUND_COST = 4000;
const PACIFY_COST = 3500;

export const ColoniesPanel = memo(function ColoniesPanel() {
  const view = useStoreSlice((s) => s.colonizationView);
  const bookmark = useStoreSlice((s) => s.bookmark);
  const playerCountryId = useStoreSlice((s) => s.playerCountryId);
  const [zoneFilter, setZoneFilter] = useState<string>('all');
  const [confirmAbandonId, setConfirmAbandonId] = useState<number | null>(null);
  const [confirmDisputeKey, setConfirmDisputeKey] = useState<string | null>(null);

  useEffect(() => {
    requestColonizationView();
  }, [playerCountryId]);

  const countries = useMemo(() => getBookmarkCountries(bookmark), [bookmark]);
  const countryName = (id: number) => countries[id]?.name ?? `Nation #${id}`;

  const refreshSoon = () => {
    window.setTimeout(requestColonizationView, 90);
  };

  if (!view) {
    return (
      <div className="colonies-panel">
        <div className="card colonies-empty">Loading Overseas Charter Registry…</div>
      </div>
    );
  }

  const colLawDef = LAW_GROUPS_16[13]?.options?.[view.colonialLaw];
  const money = (n: number) => `£${fmtMoney(n)}`;
  const accessBadge = view.isCoastal
    ? { label: `Coastal Ports (${view.portLevels.toFixed(0)})`, cls: 'is-pos' }
    : view.hasCoastalPact
      ? { label: 'Treaty Sea Transit', cls: 'is-warn' }
      : { label: 'Overland Charter', cls: '' };

  const visibleFrontiers = view.frontiers.filter((f) => {
    if (zoneFilter === 'all') return true;
    if (zoneFilter === 'mine') return f.stakes.some((st) => st.isMine);
    return String(f.zone) === zoneFilter;
  });

  const handleFound = (f: ColonialFrontierView) => {
    sendCommand({
      op: CommandOpcode.ColonyFound,
      countryId: playerCountryId,
      frontierId: f.id,
      policy: 1,
    });
    pushToast(`Chartered Survey Expedition: ${f.name} (−${money(f.foundCost)})`);
    refreshSoon();
  };

  const handlePolicy = (col: ColonyStakeView, policy: 0 | 1 | 2 | 3, frontierName: string) => {
    sendCommand({
      op: CommandOpcode.ColonyPolicy,
      countryId: playerCountryId,
      colonyId: col.id,
      policy,
    });
    if (policy === 3) {
      setConfirmAbandonId(null);
      pushToast(`Abandoned charter in ${frontierName}`, 'warn');
    } else {
      const label = POLICY_OPTIONS.find((p) => p.id === policy)?.label ?? 'Policy';
      pushToast(`${frontierName} → ${label}`);
    }
    refreshSoon();
  };

  const handleInvest = (col: ColonyStakeView, mode: 0 | 1, frontierName: string) => {
    sendCommand({
      op: CommandOpcode.ColonyInvest,
      countryId: playerCountryId,
      colonyId: col.id,
      mode,
    });
    pushToast(
      mode === 0
        ? `Funded expedition boost in ${frontierName} (−${money(FUND_COST)})`
        : `Dispatched pacification mission to ${frontierName} (−${money(PACIFY_COST)})`,
    );
    refreshSoon();
  };

  const handleDispute = (targetId: number, f: ColonialFrontierView) => {
    const key = `${f.id}:${targetId}`;
    if (confirmDisputeKey !== key) {
      setConfirmDisputeKey(key);
      return;
    }
    setConfirmDisputeKey(null);
    sendCommand({
      op: CommandOpcode.ColonyDispute,
      countryId: playerCountryId,
      targetCountryId: targetId,
      frontierId: f.id,
    });
    pushToast(`Launched Colonial Dispute vs ${countryName(targetId)} over ${f.name}`, 'alert');
    refreshSoon();
  };

  return (
    <div className="colonies-panel">
      {/* Glance strip: 6 core numbers with units */}
      <div className="card colonies-summary-strip">
        <div className="colonies-stat">
          <span className="colonies-stat-label">Active Charters</span>
          <span className={`colonies-stat-value ${view.activeCount > view.softCap ? 'is-warn' : ''}`}>
            {view.activeCount} / {view.softCap}
          </span>
          <span className="colonies-stat-sub">Hard limit {view.hardCap}</span>
        </div>

        <div className="colonies-stat">
          <span className="colonies-stat-label">Weekly Upkeep</span>
          <span className="colonies-stat-value">{money(view.weeklyUpkeep)}/wk</span>
          <span className="colonies-stat-sub">Treasury {money(view.treasury)}</span>
        </div>

        <div className="colonies-stat">
          <span className="colonies-stat-label">Charter Access</span>
          <span className={`colonies-stat-value ${accessBadge.cls}`}>
            {fmtPct(view.accessEff)}
          </span>
          <span className="colonies-stat-sub">{accessBadge.label}</span>
        </div>

        <div className="colonies-stat">
          <span className="colonies-stat-label">Convoy Status</span>
          <span className={`colonies-stat-value ${view.blockadePenalty > 0.01 ? 'is-neg' : 'is-pos'}`}>
            {view.blockadePenalty > 0.01 ? `−${Math.round(view.blockadePenalty * 100)}%` : 'Clear'}
          </span>
          <span className="colonies-stat-sub">
            {view.blockadePenalty > 0.01 ? 'War disruption' : 'Open sea lanes'}
          </span>
        </div>

        <div className="colonies-stat">
          <span className="colonies-stat-label">Overseas Policy</span>
          <button
            type="button"
            className="colonies-law-link"
            onClick={() => setActiveDrawer('politics', true)}
            title="Change Overseas Policy law or Colonial Admin tier in Politics"
          >
            {colLawDef?.name ?? `Tier ${view.colonialLaw}`}
          </button>
          <span className="colonies-stat-sub">Colonial Admin Tier {view.instLevel}</span>
        </div>

        <div className="colonies-stat">
          <span className="colonies-stat-label">Tech Relief</span>
          <div className="colonies-tech-pills">
            <span className={`colonies-pill ${view.techFlags.chem ? 'on' : ''}`} title="Industrial Chemistry (Tech 7): -55% climate drag & synthetic dyes/beverages/oil">Sanit.</span>
            <span className={`colonies-pill ${view.techFlags.steam ? 'on' : ''}`} title="Steam Navigation Docks (Tech 15): -35% distance friction">Steam</span>
            <span className={`colonies-pill ${view.techFlags.telegraph ? 'on' : ''}`} title="Telegraph Clearing (Tech 17): +20% charter growth">Telegr.</span>
            <span className={`colonies-pill ${view.techFlags.bureau ? 'on' : ''}`} title="Statistical Bureaus / Civil Service: lower upkeep & autonomy drift">Admin</span>
          </div>
          <span className="colonies-stat-sub">Era 4–6 synthetics rival colonies</span>
        </div>
      </div>

      {/* Filter bar + equal-access fairness explainer */}
      <div className="colonies-toolbar">
        <div className="subtabs colonies-filter-tabs" role="tablist" aria-label="Filter frontiers">
          {ZONE_FILTERS.map((zf) => (
            <button
              key={zf.id}
              type="button"
              role="tab"
              aria-selected={zoneFilter === zf.id}
              className={`subtab-btn ${zoneFilter === zf.id ? 'active' : ''}`}
              onClick={() => setZoneFilter(zf.id)}
            >
              {zf.label}
              {zf.id === 'mine' && view.activeCount > 0 ? ` (${view.activeCount})` : ''}
            </button>
          ))}
        </div>
        <div className="colonies-fairness-note">
          Same charter rules for every nation. Landlocked realms may stake commercial charters via treaty or overland access.
        </div>
      </div>

      {/* 2-column frontier cards */}
      {visibleFrontiers.length === 0 ? (
        <div className="card colonies-empty">
          No charters match this filter. Switch to <strong>All Frontiers</strong> to launch your first expedition.
        </div>
      ) : (
        <div className="colonies-grid">
          {visibleFrontiers.map((f) => {
            const myStake = f.stakes.find((s) => s.isMine) ?? null;
            const rivals = f.stakes.filter((s) => !s.isMine);
            const capPct = Math.min(100, Math.round((f.usedShare / Math.max(1, f.capacity)) * 100));
            const tensionCls = f.tensionPct >= 75 ? 'is-neg' : f.tensionPct >= 50 ? 'is-warn' : 'is-pos';

            return (
              <article
                key={f.id}
                className={`card colonies-card ${myStake ? 'is-owned' : ''}`}
              >
                <header className="colonies-card-head">
                  <div>
                    <div className="colonies-card-zone">{ZONE_LABELS[f.zone] ?? 'Overseas'}</div>
                    <h3 className="colonies-card-title">{f.name}</h3>
                  </div>
                  <div className="colonies-cap-box">
                    <div className="colonies-cap-label">
                      <span>Claims {f.usedShare.toFixed(1)}/{f.capacity.toFixed(0)}</span>
                      <span className={tensionCls}>{f.tensionPct}% full</span>
                    </div>
                    <div className="colonies-bar">
                      <div
                        className={`colonies-bar-fill ${tensionCls}`}
                        style={{ width: `${capPct}%` }}
                      />
                    </div>
                  </div>
                </header>

                {/* Goods medallions with live price heat */}
                <div className="colonies-goods-row">
                  {f.goods.map((gy) => {
                    const gDef = GOODS[gy.goodId];
                    const deltaPct = Math.round((gy.priceRatio - 1) * 100);
                    const toneCls = deltaPct >= 12 ? 'is-scarce' : deltaPct <= -12 ? 'is-cheap' : '';
                    return (
                      <button
                        key={gy.goodId}
                        type="button"
                        className={`colonies-good-chip ${toneCls}`}
                        onClick={() => openGoodDetail(gy.goodId)}
                        title={`Open ${gDef?.name ?? `Good #${gy.goodId}`} market breakdown`}
                      >
                        <GoodIcon goodId={gy.goodId} size={18} />
                        <span className="colonies-good-name">{gDef?.name ?? `Good #${gy.goodId}`}</span>
                        <span className="colonies-good-price">
                          {deltaPct >= 0 ? `+${deltaPct}%` : `${deltaPct}%`}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Geographic friction pills */}
                <div className="colonies-friction-row">
                  <span className="colonies-metric-pill" title="Climate/disease growth drag (cut 55% by Industrial Chemistry)">
                    Climate <strong>{Math.round(f.climateSeverity * 100)}%</strong>
                  </span>
                  <span className="colonies-metric-pill" title="Sea lane distance drag (cut 35% by Steam Navigation)">
                    Distance <strong>{Math.round(f.baseDistance * 100)}%</strong>
                  </span>
                  <span className="colonies-metric-pill" title="Baseline indigenous resistance & garrison demand">
                    Resistance <strong>{Math.round(f.baseResistance * 100)}%</strong>
                  </span>
                </div>

                {/* Player charter controls OR Found button */}
                {myStake ? (
                  <div className="colonies-my-box">
                    <div className="colonies-my-top">
                      <div>
                        <span className="colonies-tier-badge">{myStake.tierName}</span>
                        <span className="colonies-share-txt"> · Share {myStake.share.toFixed(1)}</span>
                      </div>
                      <span className="colonies-delivery-txt">
                        {myStake.tier === 0 ? 'No goods yet (surveying)' : `Output ×${myStake.deliveryEff.toFixed(2)}`}
                      </span>
                    </div>

                    {myStake.tier < 3 && (
                      <div className="colonies-prog-row">
                        <span className="colonies-prog-label">Tier progress</span>
                        <div className="colonies-bar">
                          <div
                            className="colonies-bar-fill is-gold"
                            style={{ width: `${Math.min(100, myStake.progress)}%` }}
                          />
                        </div>
                        <span className="colonies-prog-pct">{Math.round(myStake.progress)}%</span>
                      </div>
                    )}

                    <div className="colonies-my-stats">
                      <span className={myStake.resistance >= 0.65 ? 'is-neg' : myStake.resistance >= 0.4 ? 'is-warn' : ''}>
                        Unrest {Math.round(myStake.resistance * 100)}%
                      </span>
                      <span className={myStake.autonomy >= 0.65 ? 'is-neg' : ''}>
                        Autonomy {Math.round(myStake.autonomy * 100)}%
                      </span>
                      {myStake.investBoost > 0.05 && (
                        <span className="is-pos">Boost +{Math.round(myStake.investBoost * 100)}%</span>
                      )}
                    </div>

                    <div className="colonies-policy-row" role="group" aria-label="Charter policy">
                      {POLICY_OPTIONS.map((po) => (
                        <button
                          key={po.id}
                          type="button"
                          className={`colonies-pol-btn ${myStake.policy === po.id ? 'active' : ''}`}
                          onClick={() => handlePolicy(myStake, po.id, f.name)}
                          title={po.hint}
                        >
                          {po.label}
                        </button>
                      ))}
                    </div>

                    <div className="colonies-action-row">
                      <button
                        type="button"
                        className="colonies-act-btn"
                        disabled={view.treasury < FUND_COST || myStake.tier >= 3}
                        onClick={() => handleInvest(myStake, 0, f.name)}
                        title={`Spend ${money(FUND_COST)} to boost growth & add +14% progress`}
                      >
                        Fund ({money(FUND_COST)})
                      </button>
                      <button
                        type="button"
                        className="colonies-act-btn"
                        disabled={view.treasury < PACIFY_COST || myStake.resistance <= 0.05}
                        onClick={() => handleInvest(myStake, 1, f.name)}
                        title={`Spend ${money(PACIFY_COST)} to calm unrest (−24%) & autonomy (−12%)`}
                      >
                        Pacify ({money(PACIFY_COST)})
                      </button>
                      {confirmAbandonId === myStake.id ? (
                        <button
                          type="button"
                          className="colonies-act-btn is-danger"
                          onClick={() => handlePolicy(myStake, 3, f.name)}
                        >
                          Confirm Drop
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="colonies-act-btn is-muted"
                          onClick={() => setConfirmAbandonId(myStake.id)}
                          title="Liquidate this charter and recover salvage"
                        >
                          Abandon
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="colonies-found-row">
                    <div className="colonies-found-meta">
                      {f.canFound ? (
                        <>Launch Survey Expedition · <strong>{money(f.foundCost)}</strong></>
                      ) : (
                        <span className="is-warn">{f.blockReason}</span>
                      )}
                    </div>
                    <button
                      type="button"
                      className="colonies-found-btn"
                      disabled={!f.canFound}
                      onClick={() => handleFound(f)}
                    >
                      Charter ({money(f.foundCost)})
                    </button>
                  </div>
                )}

                {/* Competing stakeholders */}
                <div className="colonies-rivals-box">
                  <span className="colonies-rivals-label">
                    Rival Stakes ({rivals.length})
                  </span>
                  {rivals.length === 0 ? (
                    <span className="colonies-rivals-empty">No other powers here yet</span>
                  ) : (
                    <div className="colonies-rivals-list">
                      {rivals.map((r) => (
                        <div key={r.id} className="colonies-rival-chip">
                          <span>
                            <strong>{countryName(r.countryId)}</strong> · {r.tierName} ({r.share.toFixed(1)})
                          </span>
                          {myStake && (() => {
                            const disputeKey = `${f.id}:${r.countryId}`;
                            const armed = confirmDisputeKey === disputeKey;
                            return (
                              <button
                                type="button"
                                className={`colonies-dispute-btn ${armed ? 'is-danger' : ''}`}
                                onClick={() => handleDispute(r.countryId, f)}
                                title={
                                  armed
                                    ? `Click again to launch Diplomatic Play vs ${countryName(r.countryId)}`
                                    : `Launch Diplomatic Play against ${countryName(r.countryId)} over ${f.name}`
                                }
                              >
                                {armed ? 'Confirm Play' : 'Dispute'}
                              </button>
                            );
                          })()}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
});
