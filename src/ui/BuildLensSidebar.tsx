import { memo, useMemo, useState } from 'react';
import { BUILDINGS, type BuildingPillar } from '../data/buildings.ts';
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

type PillarFilter = 'all' | BuildingPillar;
type SortKey = 'score' | 'level' | 'labor';

const PILLAR_TABS: readonly { id: PillarFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'extraction', label: 'Raw' },
  { id: 'industry', label: 'Industry' },
  { id: 'logistics', label: 'Transit' },
  { id: 'commerce', label: 'Trade' },
  { id: 'civic', label: 'Civic' },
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
  const techLevel = useStoreSlice((s) => s.snapshot?.country.techLevel ?? 0);
  const treasury = useStoreSlice((s) => s.snapshot?.country.treasury ?? 0);
  const selectedStateId = useStoreSlice((s) => s.selectedStateId);

  const [pillar, setPillar] = useState<PillarFilter>('all');
  const [sortBy, setSortBy] = useState<SortKey>('score');
  const [showIneligible, setShowIneligible] = useState(false);

  const visibleBuildings = useMemo(
    () =>
      BUILDINGS.filter(
        (b) => b.pms[0].techReq <= techLevel && (pillar === 'all' || b.pillar === pillar),
      ),
    [pillar, techLevel],
  );

  const selectedBuilding = BUILDINGS[lensBuildingId] ?? BUILDINGS[0];
  const isProductive = selectedBuilding.id < 15;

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
    sendCommand({
      op: CommandOpcode.Demolish,
      countryId: playerCountryId,
      stateId,
      buildingId: selectedBuilding.id,
      levels: 1,
    });
  };

  return (
    <aside className="lens-sidebar" aria-label="Build Menu Sidebar">
      <div className="lens-sidebar-header">
        <div className="lens-sidebar-title-wrap">
          <UiIcon name="build" size={16} />
          <span className="lens-sidebar-title">Build Menu</span>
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

      {/* Category Filter Tabs */}
      <div className="lens-sidebar-tabs" role="tablist" aria-label="Building categories">
        {PILLAR_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={pillar === t.id}
            className={`lens-cat-tab ${pillar === t.id ? 'active' : ''}`}
            onClick={() => setPillar(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Compact Building Picker Grid (Icons + Names) */}
      <div className="lens-bld-grid">
        {visibleBuildings.map((b) => {
          const active = b.id === selectedBuilding.id;
          const outGoodId = b.pms[0].outputs[0]?.goodId;
          return (
            <button
              key={b.id}
              type="button"
              className={`lens-bld-tile ${active ? 'active' : ''}`}
              onClick={() => setLens('build', b.id)}
              title={`${b.name} · ${b.constructionCost} pts`}
            >
              <span className="lens-bld-tile-icon">
                <BuildingIcon buildingId={b.id} size={28} />
                {outGoodId !== undefined && (
                  <span className="lens-bld-tile-good">
                    <GoodIcon goodId={outGoodId} size={15} />
                  </span>
                )}
              </span>
              <span className="lens-bld-tile-name">{SHORT_NAMES[b.id] ?? b.name}</span>
            </button>
          );
        })}
      </div>

      {/* Selected Building Summary + Sort Bar */}
      <div className="lens-selected-banner">
        <div className="lens-selected-lead">
          <span className="lens-selected-icon">
            <BuildingIcon buildingId={selectedBuilding.id} size={30} />
          </span>
          <div className="lens-selected-info">
            <div className="lens-selected-name">{selectedBuilding.name}</div>
            <div className="lens-selected-sub num">
              Build cost: {selectedBuilding.constructionCost} pts · Treasury: £{fmtCompact(treasury)}
            </div>
          </div>
        </div>
        <div className="lens-sort-row">
          <button
            type="button"
            className={`lens-sort-btn ${sortBy === 'score' ? 'active' : ''}`}
            onClick={() => setSortBy('score')}
            title={isProductive ? 'Sort by highest weekly profit' : 'Sort by highest realm impact'}
          >
            {isProductive ? 'Profit' : 'Impact'}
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
        <span>{isProductive ? 'Weekly Profit' : 'Impact'} · Workers</span>
      </div>

      {/* Scrollable Province List */}
      <div className="lens-sidebar-list">
        {!details || details.buildingId !== selectedBuilding.id ? (
          <div className="lens-empty">Calculating province candidates…</div>
        ) : sortedRows.length === 0 ? (
          <div className="lens-empty">
            No eligible provinces for {selectedBuilding.name}. Try toggling “All” or picking another building.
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
                    <span className="lens-prov-lvl num">
                      Lvl {Math.round(row.curLevel)}
                      {row.cap >= 0 ? `/${Math.round(row.cap)}` : ''}
                      {row.queuedLevels > 0 ? ` (+${row.queuedLevels})` : ''}
                    </span>
                  </div>
                  <div className="lens-prov-metrics num">
                    {isProductive ? (
                      <span className={`lens-metric-pill ${profitPos ? 'is-pos' : 'is-neg'}`}>
                        {profitPos ? '+' : ''}£{fmtMoney(row.estProfit)}/wk
                      </span>
                    ) : (
                      <span
                        className="lens-metric-pill is-gold"
                        title="Estimated impact on roads, ports, taxes, or literacy (higher is better)"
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
                    className="lens-action-btn is-minus"
                    disabled={row.curLevel < 1}
                    onClick={() => handleDemolish(row.stateId)}
                    title={
                      row.curLevel >= 1
                        ? `Downsize −1 ${selectedBuilding.name} in ${stName}`
                        : 'No built levels to downsize'
                    }
                    aria-label={`Downsize ${selectedBuilding.name} in ${stName}`}
                  >
                    −
                  </button>
                  <button
                    type="button"
                    className="lens-action-btn"
                    disabled={!row.eligible}
                    onClick={() => handleBuild(row.stateId)}
                    title={
                      row.eligible
                        ? `Queue +1 ${selectedBuilding.name} in ${stName}`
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
