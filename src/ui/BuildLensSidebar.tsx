import { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  BUILDINGS,
  BUILD_GROUPS,
  BUILDING_CONSTRUCTION_MATERIALS,
  type BuildGroup,
} from '../data/buildings.ts';
import { GOODS } from '../data/goods.ts';
import { CommandOpcode } from '../types/commands.ts';
import {
  clearLens,
  flyToState,
  fmtCompact,
  fmtMoney,
  sendCommand,
  setLens,
  setSelectedState,
  useStoreSlice,
} from '../store/gameStore.ts';
import { BuildingIcon, GoodIcon, UiIcon } from './icons/index.tsx';

type GroupFilter = 'all' | BuildGroup;
type SortKey = 'score' | 'level' | 'labor';

const GROUP_TABS: readonly { id: GroupFilter; label: string; title: string }[] = [
  { id: 'all', label: 'All', title: 'Show all 4 building groups' },
  ...BUILD_GROUPS.map((g) => ({ id: g.id, label: g.shortLabel, title: g.hint })),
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

const REASON_LABELS: Readonly<Record<string, string>> = {
  tech: 'Era Locked',
  coast: 'Needs Coast',
  river: 'Needs River',
  cap: 'At Max Cap',
};

export const BuildLensSidebar = memo(function BuildLensSidebar() {
  const activeLens = useStoreSlice((s) => s.activeLens);
  const lensBuildingId = useStoreSlice((s) => s.lensBuildingId);
  const details = useStoreSlice((s) => s.buildLensDetails);
  const graph = useStoreSlice((s) => s.graph);
  const playerCountryId = useStoreSlice((s) => s.playerCountryId);
  const country = useStoreSlice((s) => s.snapshot?.country ?? null);
  const techLevel = country?.techLevel ?? 0;
  const treasury = country?.treasury ?? 0;
  const isCmdEcon = country?.isCommandEconomy ?? (country?.laws[2] === 4);
  const isAutarky = country?.isAutarky ?? (isCmdEcon && country?.laws[3] === 0);
  const fxReserve = country?.fxReserve ?? 0;
  const matCovPct = Math.round((country?.planMaterialCoverage ?? 1) * 100);
  const selectedStateId = useStoreSlice((s) => s.selectedStateId);

  const [group, setGroup] = useState<GroupFilter>('all');
  const [sortBy, setSortBy] = useState<SortKey>('score');
  const [showIneligible, setShowIneligible] = useState(false);
  const [confirmDemolishStateId, setConfirmDemolishStateId] = useState<number | null>(null);
  const demolishTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setConfirmDemolishStateId(null);
    if (demolishTimerRef.current !== null) {
      window.clearTimeout(demolishTimerRef.current);
      demolishTimerRef.current = null;
    }
  }, [lensBuildingId]);

  useEffect(() => {
    return () => {
      if (demolishTimerRef.current !== null) {
        window.clearTimeout(demolishTimerRef.current);
      }
    };
  }, []);

  const groupedSections = useMemo(() => {
    const groupsToShow =
      group === 'all' ? BUILD_GROUPS : BUILD_GROUPS.filter((g) => g.id === group);
    return groupsToShow
      .map((gm) => ({
        meta: gm,
        items: BUILDINGS.filter(
          (b) => b.pms[0].techReq <= techLevel && b.buildGroup === gm.id,
        ).sort((a, b) => a.constructionCost - b.constructionCost || a.id - b.id),
      }))
      .filter((sec) => sec.items.length > 0);
  }, [group, techLevel]);

  const selectedBuilding = BUILDINGS[lensBuildingId] ?? BUILDINGS[0];
  const isProductive = selectedBuilding.id < 15;
  const selectedMats = BUILDING_CONSTRUCTION_MATERIALS[selectedBuilding.id] ?? [];

  const sortedRows = useMemo(() => {
    if (!details || details.buildingId !== selectedBuilding.id) return [];
    const list = details.rows.filter((r) => showIneligible || r.eligible);
    return [...list].sort((a, b) => {
      if (a.eligible !== b.eligible) return a.eligible ? -1 : 1;
      if (sortBy === 'level') return b.curLevel - a.curLevel || b.roiScore - a.roiScore;
      if (sortBy === 'labor') {
        return b.peasants + b.unemployed - (a.peasants + a.unemployed) || b.roiScore - a.roiScore;
      }
      return b.roiScore - a.roiScore;
    });
  }, [details, selectedBuilding.id, showIneligible, sortBy]);

  if (activeLens !== 'build') return null;

  const handleBuild = (stateId: number) => {
    sendCommand({
      op: CommandOpcode.Build,
      countryId: playerCountryId,
      stateId,
      buildingId: selectedBuilding.id,
      levels: 1,
    });
  };

  const handleDemolish = (stateId: number) => {
    if (confirmDemolishStateId !== stateId) {
      setConfirmDemolishStateId(stateId);
      if (demolishTimerRef.current !== null) {
        window.clearTimeout(demolishTimerRef.current);
      }
      demolishTimerRef.current = window.setTimeout(() => {
        setConfirmDemolishStateId(null);
        demolishTimerRef.current = null;
      }, 3000);
      return;
    }
    if (demolishTimerRef.current !== null) {
      window.clearTimeout(demolishTimerRef.current);
      demolishTimerRef.current = null;
    }
    setConfirmDemolishStateId(null);
    sendCommand({
      op: CommandOpcode.Demolish,
      countryId: playerCountryId,
      stateId,
      buildingId: selectedBuilding.id,
      levels: 1,
    });
  };

  const renderTile = (b: (typeof BUILDINGS)[number]) => {
    const active = b.id === selectedBuilding.id;
    const outGoodId = b.pms[0].outputs[0]?.goodId;
    const cashEst = b.constructionCost * 20;
    return (
      <button
        key={b.id}
        type="button"
        className={`lens-bld-tile ${active ? 'active' : ''}`}
        onClick={() => setLens('build', b.id)}
        title={
          isCmdEcon
            ? `${b.name} · Tier ${b.complexityTier} · ${b.constructionCost} pts (Direct Material Allocation)`
            : `${b.name} · Tier ${b.complexityTier} · ${b.constructionCost} pts (~£${fmtCompact(cashEst)})`
        }
      >
        <span className="lens-bld-tile-icon">
          <BuildingIcon buildingId={b.id} size={28} />
          {outGoodId !== undefined && (
            <span className="lens-bld-tile-good">
              <GoodIcon goodId={outGoodId} size={14} />
            </span>
          )}
        </span>
        <span className="lens-bld-tile-name">{SHORT_NAMES[b.id] ?? b.name}</span>
        <span className={`lens-bld-tile-cost num tier-${b.complexityTier}`}>
          {b.constructionCost}p
        </span>
      </button>
    );
  };

  return (
    <aside className="lens-sidebar" aria-label="Build Menu Sidebar">
      <div className="lens-sidebar-header">
        <div className="lens-sidebar-title-wrap">
          <UiIcon name="build" size={16} />
          <span className="lens-sidebar-title">Build Menu</span>
          {isCmdEcon && (
            <span
              className="lens-mode-pill"
              title={
                isAutarky
                  ? 'Command Economy + Isolationism: direct material construction only, zero foreign trade'
                  : 'Command Economy: direct material construction with no domestic cash cost'
              }
            >
              {isAutarky ? 'Autarky Plan' : 'State Plan'}
            </span>
          )}
        </div>
        <button
          type="button"
          className="drawer-close"
          onClick={clearLens}
          title="Close Build Menu (Esc)"
          aria-label="Close Build Menu"
        >
          <UiIcon name="close" size={12} />
        </button>
      </div>

      {/* 4 Requested Group Tabs */}
      <div className="lens-sidebar-tabs" role="tablist" aria-label="Building groups">
        {GROUP_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={group === t.id}
            className={`lens-cat-tab ${group === t.id ? 'active' : ''}`}
            onClick={() => setGroup(t.id)}
            title={t.title}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Grouped Building Picker */}
      <div className="lens-bld-groups-scroll">
        {groupedSections.map((sec) => (
          <div key={sec.meta.id} className="lens-bld-group">
            {group === 'all' && (
              <div className="lens-bld-group-head" title={sec.meta.hint}>
                <span>{sec.meta.label}</span>
                <span className="num lens-bld-group-count">{sec.items.length}</span>
              </div>
            )}
            <div className="lens-bld-grid">{sec.items.map(renderTile)}</div>
          </div>
        ))}
      </div>

      {/* Selected Building Summary + Material Bill + Sort Bar */}
      <div className="lens-selected-banner">
        <div className="lens-selected-lead">
          <span className="lens-selected-icon">
            <BuildingIcon buildingId={selectedBuilding.id} size={30} />
          </span>
          <div className="lens-selected-info">
            <div className="lens-selected-name">
              {selectedBuilding.name}{' '}
              <span className={`lens-tier-tag tier-${selectedBuilding.complexityTier}`}>
                T{selectedBuilding.complexityTier}
              </span>
            </div>
            <div className="lens-selected-sub num">
              {isCmdEcon ? (
                <>
                  {selectedBuilding.constructionCost} pts · Mats {matCovPct}%
                  {!isAutarky ? ` · FX ₠${fmtCompact(fxReserve)}` : ' · Autarky'}
                </>
              ) : (
                <>
                  {selectedBuilding.constructionCost} pts (~£{fmtCompact(selectedBuilding.constructionCost * 20)}) · £{fmtCompact(treasury)}
                </>
              )}
            </div>
          </div>
        </div>

        {selectedMats.length > 0 && (
          <div className="lens-mat-strip" title="Weekly physical materials demanded per queued level">
            <span className="lens-mat-label">Mats:</span>
            {selectedMats.map((m) => (
              <span key={m.goodId} className="lens-mat-chip num" title={GOODS[m.goodId]?.name}>
                <GoodIcon goodId={m.goodId} size={13} />
                <span>{m.amount.toFixed(1)}</span>
              </span>
            ))}
          </div>
        )}

        <div className="lens-sort-row">
          <button
            type="button"
            className={`lens-sort-btn ${sortBy === 'score' ? 'active' : ''}`}
            onClick={() => setSortBy('score')}
            title={isProductive ? 'Sort by highest weekly profit/output' : 'Sort by highest realm impact'}
          >
            {isCmdEcon ? (isProductive ? 'Output' : 'Impact') : isProductive ? 'Profit' : 'Impact'}
          </button>
          <button
            type="button"
            className={`lens-sort-btn ${sortBy === 'labor' ? 'active' : ''}`}
            onClick={() => setSortBy('labor')}
            title="Sort by most available peasants and unemployed workers"
          >
            Workers
          </button>
          <button
            type="button"
            className={`lens-sort-btn ${sortBy === 'level' ? 'active' : ''}`}
            onClick={() => setSortBy('level')}
            title="Sort by most levels already built"
          >
            Built
          </button>
          <button
            type="button"
            className={`lens-sort-btn ${showIneligible ? 'active' : ''}`}
            onClick={() => setShowIneligible((v) => !v)}
            title="Show provinces that are capped or missing coast/river"
          >
            Show All
          </button>
        </div>
      </div>

      {/* Column Header */}
      <div className="lens-col-head">
        <span>Province · Built</span>
        <span>
          {isProductive ? (isCmdEcon ? 'Est. Surplus/wk' : 'Weekly Profit') : 'Impact (score)'} · Workers
        </span>
      </div>

      {/* Scrollable Province List */}
      <div className="lens-sidebar-list">
        {!details || details.buildingId !== selectedBuilding.id ? (
          <div className="lens-empty">Calculating province candidates…</div>
        ) : sortedRows.length === 0 ? (
          <div className="lens-empty">
            No eligible provinces for {selectedBuilding.name}. Try toggling “Show All” or picking another building.
          </div>
        ) : (
          sortedRows.map((row) => {
            const stName = graph?.states[row.stateId]?.name ?? `State #${row.stateId}`;
            const isSel = selectedStateId === row.stateId;
            const profitPos = row.estProfit >= 0;
            return (
              <div
                key={row.stateId}
                className={`lens-prov-row ${isSel ? 'is-selected' : ''} ${!row.eligible ? 'is-disabled' : ''}`}
              >
                <button
                  type="button"
                  className="lens-prov-main"
                  onClick={() => {
                    flyToState(row.stateId);
                    setSelectedState(row.stateId);
                  }}
                  title={`Fly to ${stName}`}
                >
                  <div className="lens-prov-top">
                    <span className="lens-prov-name">{stName}</span>
                    <span
                      className="lens-prov-lvl num"
                      title={`Level ${Math.round(row.curLevel)}${row.cap >= 0 ? ` of ${Math.round(row.cap)}` : ''}${row.queuedLevels > 0 ? ` (+${row.queuedLevels} queued)` : ''}`}
                    >
                      {Math.round(row.curLevel)}
                      {row.cap >= 0 ? `/${Math.round(row.cap)}` : ''}
                      {row.queuedLevels > 0 ? ` (+${row.queuedLevels})` : ''}
                    </span>
                  </div>
                  <div className="lens-prov-metrics num">
                    {isProductive ? (
                      <span className={`lens-metric-pill ${profitPos ? 'is-pos' : 'is-neg'}`}>
                        {isCmdEcon
                          ? `Surplus ${profitPos ? '+' : ''}${fmtMoney(row.estProfit)} val/wk`
                          : `${profitPos ? '+' : ''}£${fmtMoney(row.estProfit)}/wk`}
                      </span>
                    ) : (
                      <span
                        className="lens-metric-pill is-gold"
                        title="Composite realm impact score (0–10+ scale) from roads, ports, taxes, or literacy; higher is better"
                      >
                        Impact {row.roiScore.toFixed(2)}
                      </span>
                    )}
                    <span
                      className="lens-labor-txt"
                      title={`Peasants available: ${Math.round(row.peasants).toLocaleString()} · Unemployed workers: ${Math.round(row.unemployed).toLocaleString()}`}
                    >
                      {Math.round(row.peasants / 1000)}k peas.
                      {row.unemployed >= 100 ? ` · ${Math.round(row.unemployed / 1000)}k free` : ''}
                    </span>
                  </div>
                  {!row.eligible && row.reason && (
                    <div className="lens-reason-tag">{REASON_LABELS[row.reason] ?? row.reason}</div>
                  )}
                </button>
                <div className="lens-action-pair">
                  <button
                    type="button"
                    className={`lens-action-btn is-minus ${confirmDemolishStateId === row.stateId ? 'is-confirm' : ''}`}
                    disabled={row.curLevel < 1}
                    onClick={() => handleDemolish(row.stateId)}
                    title={
                      confirmDemolishStateId === row.stateId
                        ? 'Click again to demolish 1 level'
                        : row.curLevel >= 1
                          ? `Downsize −1 ${selectedBuilding.name} in ${stName}`
                          : 'No built levels to downsize'
                    }
                    aria-label={
                      confirmDemolishStateId === row.stateId
                        ? `Confirm demolishing 1 level of ${selectedBuilding.name} in ${stName}`
                        : `Downsize ${selectedBuilding.name} in ${stName}`
                    }
                  >
                    {confirmDemolishStateId === row.stateId ? '?' : '−'}
                  </button>
                  <button
                    type="button"
                    className="lens-action-btn"
                    disabled={!row.eligible}
                    onClick={() => handleBuild(row.stateId)}
                    title={
                      row.eligible
                        ? isCmdEcon
                          ? `Allocate +1 ${selectedBuilding.name} in ${stName} (${selectedBuilding.constructionCost} pts, materials)`
                          : `Queue +1 ${selectedBuilding.name} in ${stName} (${selectedBuilding.constructionCost} pts)`
                        : REASON_LABELS[row.reason] ?? 'Unavailable'
                    }
                    aria-label={`Build ${selectedBuilding.name} in ${stName}`}
                  >
                    +
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
});
