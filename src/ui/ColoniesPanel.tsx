import { memo, useEffect, useMemo, useState } from 'react';
import { getBookmarkCountries } from '../data/scenario1836.ts';
import { GOODS } from '../data/goods.ts';
import { LAW_GROUPS_16 } from '../data/laws.ts';
import { CommandOpcode } from '../types/commands.ts';
import type { ColonialFrontierView, ColonyStakeView } from '../types/colonization.ts';
import {
  DAUGHTER_TIER_OPTIONS,
  type DaughterRecordView,
  type OverseasClusterSuggestion,
} from '../types/daughters.ts';
import {
  fmtMoney,
  fmtPct,
  openGoodDetail,
  pushToast,
  requestColonizationView,
  requestDaughtersView,
  sendCommand,
  setActiveDrawer,
  spawnDaughterCountry,
  useStoreSlice,
} from '../store/gameStore.ts';
import { CountryFlag } from './CountryFlag.tsx';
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

function autoCharterName(
  tier: 0 | 1 | 2 | 3,
  hubName: string,
  parentName: string,
): string {
  switch (tier) {
    case 0:
      return `${hubName} Company`;
    case 1:
      return `New ${parentName}`;
    case 2:
      return `${hubName} Dominion`;
    case 3:
      return `${hubName} Protectorate`;
  }
}

export const ColoniesPanel = memo(function ColoniesPanel() {
  const view = useStoreSlice((s) => s.colonizationView);
  const daughtersView = useStoreSlice((s) => s.daughtersView);
  const bookmark = useStoreSlice((s) => s.bookmark);
  const playerCountryId = useStoreSlice((s) => s.playerCountryId);
  const graph = useStoreSlice((s) => s.graph);
  const mapOwners = useStoreSlice((s) => s.mapBuffers?.stateOwners);
  const [section, setSection] = useState<'frontiers' | 'daughters'>('frontiers');
  const [zoneFilter, setZoneFilter] = useState<string>('all');
  const [confirmAbandonId, setConfirmAbandonId] = useState<number | null>(null);
  const [confirmDisputeKey, setConfirmDisputeKey] = useState<string | null>(null);
  const [confirmReleaseId, setConfirmReleaseId] = useState<number | null>(null);
  const [confirmAnnexId, setConfirmAnnexId] = useState<number | null>(null);
  const [selectedStates, setSelectedStates] = useState<number[]>([]);
  const [customTier, setCustomTier] = useState<0 | 1 | 2 | 3>(1);
  const [customName, setCustomName] = useState<string>('');

  useEffect(() => {
    requestColonizationView();
    requestDaughtersView();
  }, [playerCountryId]);

  const countries = useMemo(() => getBookmarkCountries(bookmark), [bookmark]);
  const countryName = (id: number) => countries[id]?.name ?? `Nation #${id}`;
  const stateName = (id: number) => graph?.states[id]?.name ?? `State #${id + 1}`;

  const charterableStates = useMemo(() => {
    if (!graph || !mapOwners) return [];
    const capName = countries[playerCountryId]?.capitalHubName?.toLowerCase() ?? '';
    const list: { id: number; name: string }[] = [];
    for (let s = 0; s < mapOwners.length; s++) {
      if (mapOwners[s] === playerCountryId) {
        const sName = graph.states[s]?.name ?? `State #${s + 1}`;
        if (capName && sName.toLowerCase() === capName) continue;
        list.push({ id: s, name: sName });
      }
    }
    return list;
  }, [graph, mapOwners, playerCountryId, countries]);

  const toggleState = (sid: number) => {
    setSelectedStates((prev) =>
      prev.includes(sid) ? prev.filter((x) => x !== sid) : [...prev, sid],
    );
  };

  const handleCharterSuggestion = (cl: OverseasClusterSuggestion, tier: 0 | 1 | 2 | 3 = 1) => {
    const label = autoCharterName(tier, stateName(cl.hubStateId), countryName(playerCountryId));
    spawnDaughterCountry(tier, cl.stateIds, label);
    pushToast(`Chartered ${label} (${cl.stateIds.length} states)`);
  };

  const handleCreateCustomCharter = () => {
    if (selectedStates.length === 0) return;
    if (selectedStates.length >= charterableStates.length + 1) return;
    const hub = selectedStates[0];
    const finalName =
      customName.trim() ||
      autoCharterName(customTier, stateName(hub), countryName(playerCountryId));
    spawnDaughterCountry(customTier, selectedStates, finalName);
    pushToast(`Chartered ${finalName} (${selectedStates.length} states)`);
    setSelectedStates([]);
    setCustomName('');
  };

  const handleSetDaughterTier = (d: DaughterRecordView, tier: 0 | 1 | 2 | 3 | 4) => {
    sendCommand({
      op: CommandOpcode.SetDaughterTier,
      countryId: playerCountryId,
      childId: d.childId,
      tier,
    });
    if (tier === 4) {
      setConfirmReleaseId(null);
      pushToast(`Granted independence to ${d.name}`, 'warn');
    } else {
      const opt = DAUGHTER_TIER_OPTIONS.find((t) => t.id === tier);
      pushToast(`${d.name} → ${opt?.label ?? 'Subject'}`);
    }
  };

  const handleAnnexDaughter = (d: DaughterRecordView) => {
    if (confirmAnnexId !== d.childId) {
      setConfirmAnnexId(d.childId);
      return;
    }
    setConfirmAnnexId(null);
    sendCommand({
      op: CommandOpcode.AnnexDaughter,
      countryId: playerCountryId,
      childId: d.childId,
    });
    pushToast(`Integrated ${d.name} back into the realm`);
  };

  const daughterCount = daughtersView?.daughters.length ?? 0;
  const suggestionCount = daughtersView?.suggestions.length ?? 0;

  if (!view && section === 'frontiers') {
    return (
      <div className="colonies-panel">
        <div className="card colonies-empty">Loading Overseas Charter Registry…</div>
      </div>
    );
  }

  const colLawDef = view ? LAW_GROUPS_16[13]?.options?.[view.colonialLaw] : undefined;
  const money = (n: number) => `£${fmtMoney(n)}`;
  const accessBadge = view?.isCoastal
    ? { label: `Coastal Ports (${view.portLevels.toFixed(0)})`, cls: 'is-pos' }
    : view?.hasCoastalPact
      ? { label: 'Treaty Sea Transit', cls: 'is-warn' }
      : { label: 'Overland Charter', cls: '' };

  const visibleFrontiers = (view?.frontiers ?? []).filter((f) => {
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
  };

  return (
    <div className="colonies-panel">
      {/* Top section switcher: Overseas Frontiers vs Daughter Countries & Charters */}
      <div className="colonies-toolbar">
        <div className="subtabs colonies-filter-tabs" role="tablist" aria-label="Colonial registry view">
          <button
            type="button"
            role="tab"
            aria-selected={section === 'frontiers'}
            className={`subtab-btn ${section === 'frontiers' ? 'active' : ''}`}
            onClick={() => setSection('frontiers')}
          >
            Overseas Frontiers{view && view.activeCount > 0 ? ` (${view.activeCount})` : ''}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={section === 'daughters'}
            className={`subtab-btn ${section === 'daughters' ? 'active' : ''}`}
            onClick={() => setSection('daughters')}
          >
            Daughter Countries & Charters
            {daughterCount > 0 ? ` (${daughterCount})` : ''}
            {suggestionCount > 0 ? ` · ${suggestionCount} suggested` : ''}
          </button>
        </div>
        <div className="colonies-fairness-note">
          Identical rules for every polity on Earth — charter any non-capital states or overseas cluster.
        </div>
      </div>

      {section === 'daughters' ? (
        <div className="colonies-panel">
          {daughtersView?.asSubject && (
            <div className="card colonies-summary-strip">
              <div className="colonies-stat">
                <span className="colonies-stat-label">Overlord</span>
                <span className="colonies-stat-value">{countryName(daughtersView.asSubject.parentId)}</span>
                <span className="colonies-stat-sub">{daughtersView.asSubject.tierName}</span>
              </div>
              <div className="colonies-stat">
                <span className="colonies-stat-label">Tribute Paid</span>
                <span className="colonies-stat-value is-warn">
                  {money(daughtersView.asSubject.weeklyTribute)}/wk
                </span>
                <span className="colonies-stat-sub">
                  {Math.round(daughtersView.asSubject.tributeRate * 100)}% rate
                </span>
              </div>
              <div className="colonies-stat">
                <span className="colonies-stat-label">Liberty Desire</span>
                <span
                  className={`colonies-stat-value ${daughtersView.asSubject.libertyDesire >= 85 ? 'is-neg' : daughtersView.asSubject.libertyDesire >= 50 ? 'is-warn' : 'is-pos'}`}
                >
                  {daughtersView.asSubject.libertyDesire.toFixed(0)} / 100
                </span>
                <span className="colonies-stat-sub">
                  {daughtersView.asSubject.libertyFactors.total >= 0 ? '+' : ''}
                  {daughtersView.asSubject.libertyFactors.total.toFixed(2)}/wk drift
                </span>
              </div>
            </div>
          )}

          {/* Symmetric Suggested Overseas Clusters (opt-in!) */}
          {daughtersView && daughtersView.suggestions.length > 0 && (
            <div className="card colonies-card">
              <header className="colonies-card-head">
                <div>
                  <div className="colonies-card-zone">Symmetric Overseas-Cluster Suggestion</div>
                  <h3 className="colonies-card-title">Form Colonial Charter?</h3>
                </div>
                <span className="colonies-stat-sub">3+ states disconnected or ≥ 2,000 km away</span>
              </header>
              <div className="colonies-rivals-list">
                {daughtersView.suggestions.map((cl) => (
                  <div key={cl.hubStateId} className="colonies-rival-chip">
                    <span>
                      <strong>{stateName(cl.hubStateId)}</strong> · {cl.stateIds.length} states ·{' '}
                      {cl.disconnected ? 'Overseas' : `${Math.round(cl.minDistanceKm)} km`} ·{' '}
                      GDP {fmtMoney(cl.totalGdp)}
                    </span>
                    <div className="colonies-action-row">
                      <button
                        type="button"
                        className="colonies-act-btn"
                        onClick={() => handleCharterSuggestion(cl, 0)}
                      >
                        Company (30%)
                      </button>
                      <button
                        type="button"
                        className="colonies-found-btn"
                        onClick={() => handleCharterSuggestion(cl, 1)}
                      >
                        Colony (20%)
                      </button>
                      <button
                        type="button"
                        className="colonies-act-btn"
                        onClick={() => handleCharterSuggestion(cl, 2)}
                      >
                        Dominion (10%)
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Active Daughter Countries */}
          <div className="colonies-grid">
            {(daughtersView?.daughters ?? []).length === 0 ? (
              <div className="card colonies-empty">
                No active daughter countries yet. Charter an overseas cluster above or select states below.
              </div>
            ) : (
              (daughtersView?.daughters ?? []).map((d) => {
                const lf = d.libertyFactors;
                const libPct = Math.min(100, Math.max(0, d.libertyDesire));
                const libCls = d.libertyDesire >= 85 ? 'is-neg' : d.libertyDesire >= 50 ? 'is-warn' : 'is-pos';
                const breakdownTitle = [
                  `Tier base: ${lf.baseTier >= 0 ? '+' : ''}${lf.baseTier.toFixed(2)}/wk`,
                  `GDP ratio: ${lf.gdpRatio >= 0 ? '+' : ''}${lf.gdpRatio.toFixed(2)}/wk`,
                  `Distance: ${lf.distance >= 0 ? '+' : ''}${lf.distance.toFixed(2)}/wk`,
                  `Unrest: ${lf.unrest >= 0 ? '+' : ''}${lf.unrest.toFixed(2)}/wk`,
                  `Parent war: ${lf.parentWar >= 0 ? '+' : ''}${lf.parentWar.toFixed(2)}/wk`,
                  `Relations: ${lf.relations >= 0 ? '+' : ''}${lf.relations.toFixed(2)}/wk`,
                  `Total: ${lf.total >= 0 ? '+' : ''}${lf.total.toFixed(2)}/wk`,
                ].join('\n');

                return (
                  <article key={d.childId} className="card colonies-card is-owned">
                    <header className="colonies-card-head">
                      <div className="colonies-my-top">
                        <CountryFlag
                          countryId={d.childId}
                          bookmark={bookmark}
                          skin="baroque-wood"
                          flagForm="flag"
                          size="topbar"
                        />
                        <div>
                          <div className="colonies-card-zone">{d.tierName}</div>
                          <h3 className="colonies-card-title">{d.name}</h3>
                        </div>
                      </div>
                      <div className="colonies-cap-box" title={breakdownTitle}>
                        <div className="colonies-cap-label">
                          <span>Liberty</span>
                          <span className={libCls}>
                            {d.libertyDesire.toFixed(0)} / 100
                          </span>
                        </div>
                        <div className="colonies-bar">
                          <div className={`colonies-bar-fill ${libCls}`} style={{ width: `${libPct}%` }} />
                        </div>
                      </div>
                    </header>

                    <div className="colonies-friction-row">
                      <span className="colonies-metric-pill">
                        Tribute <strong>{money(d.weeklyTribute)}/wk</strong> ({Math.round(d.tributeRate * 100)}%)
                      </span>
                      <span className="colonies-metric-pill">
                        States <strong>{d.stateCount}</strong>
                      </span>
                      <span className="colonies-metric-pill">
                        GDP <strong>{fmtMoney(d.gdp)}</strong>
                      </span>
                      <span className="colonies-metric-pill">
                        Age <strong>{d.ageWeeks}w</strong>
                      </span>
                    </div>

                    {d.atIndependenceWar && (
                      <div className="colonies-fairness-note is-neg">
                        Active War of Independence — white peace or defeat releases this subject.
                      </div>
                    )}

                    <div className="colonies-policy-row" role="group" aria-label={`Tier for ${d.name}`}>
                      {DAUGHTER_TIER_OPTIONS.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          className={`colonies-pol-btn ${d.tier === t.id ? 'active' : ''}`}
                          onClick={() => handleSetDaughterTier(d, t.id)}
                          title={t.summary}
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>

                    <div className="colonies-action-row">
                      {confirmAnnexId === d.childId ? (
                        <button
                          type="button"
                          className="colonies-act-btn is-danger"
                          onClick={() => handleAnnexDaughter(d)}
                        >
                          Confirm Annex
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="colonies-act-btn"
                          disabled={!d.canAnnex}
                          title={d.canAnnex ? 'Reintegrate all states into the parent realm' : d.annexBlockReason}
                          onClick={() => handleAnnexDaughter(d)}
                        >
                          Annex
                        </button>
                      )}
                      {confirmReleaseId === d.childId ? (
                        <button
                          type="button"
                          className="colonies-act-btn is-danger"
                          onClick={() => handleSetDaughterTier(d, 4)}
                        >
                          Confirm Release
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="colonies-act-btn is-muted"
                          onClick={() => setConfirmReleaseId(d.childId)}
                          title="End subjecthood peacefully while keeping relations warm"
                        >
                          Release Independent
                        </button>
                      )}
                    </div>
                  </article>
                );
              })
            )}
          </div>

          {/* Create Custom Charter */}
          <div className="card colonies-card">
            <header className="colonies-card-head">
              <div>
                <div className="colonies-card-zone">Manual Custom Charter</div>
                <h3 className="colonies-card-title">Create Daughter Country</h3>
              </div>
              <span className="colonies-stat-sub">
                {selectedStates.length} selected · Capital protected
              </span>
            </header>

            <div className="colonies-policy-row" role="group" aria-label="New daughter tier">
              {DAUGHTER_TIER_OPTIONS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className={`colonies-pol-btn ${customTier === t.id ? 'active' : ''}`}
                  onClick={() => setCustomTier(t.id)}
                  title={t.summary}
                >
                  {t.label} ({t.tributePct}%)
                </button>
              ))}
            </div>

            <div className="colonies-action-row">
              <input
                type="text"
                className="colonies-act-btn"
                placeholder="Optional custom name (auto-generated if blank)"
                value={customName}
                maxLength={48}
                onChange={(e) => setCustomName(e.target.value)}
              />
              <button
                type="button"
                className="colonies-found-btn"
                disabled={selectedStates.length === 0 || (daughtersView?.nCountries ?? 0) >= (daughtersView?.maxCountries ?? 512)}
                onClick={handleCreateCustomCharter}
              >
                Charter ({selectedStates.length})
              </button>
            </div>

            <div className="daughter-state-chips">
              {charterableStates.slice(0, 60).map((st) => {
                const checked = selectedStates.includes(st.id);
                return (
                  <button
                    key={st.id}
                    type="button"
                    className={`colonies-good-chip daughter-state-chip ${checked ? 'is-scarce is-selected' : ''}`}
                    onClick={() => toggleState(st.id)}
                  >
                    <span className="colonies-good-name">{checked ? '✓ ' : ''}{st.name}</span>
                  </button>
                );
              })}
              {charterableStates.length === 0 && (
                <span className="colonies-rivals-empty">
                  Requires at least one owned non-capital state.
                </span>
              )}
            </div>
          </div>
        </div>
      ) : view && (
        <>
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
        </>
      )}
    </div>
  );
});
