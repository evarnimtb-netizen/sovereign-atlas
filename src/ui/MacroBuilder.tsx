import { memo, useMemo, useState } from 'react';
import { BUILDINGS, type BuildingPillar } from '../data/buildings.ts';
import { GOODS } from '../data/goods.ts';
import {
  batchSetBuildingPm,
  openEntityRef,
  openGoodDetail,
  setLens,
  useStoreSlice,
} from '../store/gameStore.ts';
import { BuildingIcon, UiIcon } from './icons/index.tsx';
import { EmptyActionState, FlowStrip } from './primitives/index.ts';

type MacroFilter = 'all' | BuildingPillar;

const PILLARS: readonly { id: MacroFilter; label: string; sampleBuildingId: number | null }[] = [
  { id: 'all', label: 'All', sampleBuildingId: null },
  { id: 'extraction', label: 'Raw', sampleBuildingId: 0 },
  { id: 'industry', label: 'Industry', sampleBuildingId: 9 },
  { id: 'logistics', label: 'Transit', sampleBuildingId: 15 },
  { id: 'commerce', label: 'Trade', sampleBuildingId: 19 },
  { id: 'civic', label: 'Civic', sampleBuildingId: 23 },
];

export const MacroBuilder = memo(function MacroBuilder() {
  const techLevel = useStoreSlice((s) => s.snapshot?.country.techLevel ?? 0);
  const [pillar, setPillar] = useState<MacroFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const buildings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return BUILDINGS.filter((b) => {
      if (b.pms[0].techReq > techLevel) return false;
      if (pillar !== 'all' && b.pillar !== pillar) return false;
      if (!q) return true;
      if (b.name.toLowerCase().includes(q) || b.pillar.toLowerCase().includes(q)) return true;
      return b.pms.some(
        (pm) =>
          pm.name.toLowerCase().includes(q) ||
          pm.outputs.some((o) => (GOODS[o.goodId]?.name ?? '').toLowerCase().includes(q)) ||
          pm.inputs.some((i) => (GOODS[i.goodId]?.name ?? '').toLowerCase().includes(q)),
      );
    });
  }, [pillar, searchQuery, techLevel]);

  // Recommend top unlocked buildings with upgraded PMs
  const recs = BUILDINGS.filter(
    (b) =>
      b.pms[0].techReq <= techLevel &&
      (b.pms[1].techReq <= techLevel || b.pms[2].techReq <= techLevel),
  ).slice(0, 3);

  return (
    <div className="col-gap-md">
      <div className="card card-brass">
        <div className="card-title">
          <span className="econ-card-heading">
            <span className="econ-icon-badge econ-badge-brass">
              <UiIcon name="build" size={22} />
            </span>
            <span>Batch PM / Macro Manager</span>
          </span>
          <span className="badge badge-brass">Era {techLevel}</span>
        </div>
        <div className="muted macro-intro">
          Apply a Production Method across every owned province at once, or jump straight to the globe with a live Profit Build Lens.
        </div>
        <div className="badge-row">
          {recs.map((b) => (
            <button
              key={b.id}
              type="button"
              className="btn btn-xs btn-sage macro-rec-btn"
              onClick={() => setLens('build', b.id)}
              title={`Open Build Lens for ${b.name}`}
            >
              <BuildingIcon buildingId={b.id} size={24} />
              <span>Lens: {b.name}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Search & Category Tabs across all unlocked buildings */}
      <div className="macro-filter-bar">
        <div className="macro-search-wrap">
          <UiIcon name="search" size={16} tone="muted" className="macro-search-icon" />
          <input
            type="text"
            className="atlas-input macro-search-input"
            placeholder="Search buildings, production methods, or goods…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            aria-label="Search buildings"
          />
          {searchQuery && (
            <button
              type="button"
              className="btn btn-xs macro-search-clear"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
            >
              <UiIcon name="close" size={12} />
            </button>
          )}
        </div>

        <div className="subtabs macro-pillar-tabs">
          {PILLARS.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`subtab-btn macro-pillar-btn ${pillar === p.id ? 'active' : ''}`}
              onClick={() => setPillar(p.id)}
            >
              {p.sampleBuildingId !== null ? (
                <BuildingIcon buildingId={p.sampleBuildingId} size={18} />
              ) : (
                <UiIcon name="globe" size={16} />
              )}
              <span>{p.label}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="col-gap-sm">
        {buildings.length === 0 ? (
          <EmptyActionState
            icon="search"
            title="No matching buildings"
            hint="Try clearing the search query or switching to the All category."
            actionLabel="Show All Buildings"
            onAction={() => {
              setSearchQuery('');
              setPillar('all');
            }}
          />
        ) : (
          buildings.map((b) => {
            const pm0 = b.pms[0];
            return (
              <div key={b.id} className="building-card">
                <div className="row-between">
                  <div className="macro-bld-head">
                    <span className="econ-icon-tile">
                      <BuildingIcon buildingId={b.id} size={34} />
                    </span>
                    <button
                      type="button"
                      className="atlas-inline-link macro-bld-link"
                      onClick={() => openEntityRef({ kind: 'building', buildingId: b.id })}
                    >
                      {b.name}
                    </button>
                  </div>
                  <button
                    type="button"
                    className="btn btn-xs macro-lens-btn"
                    onClick={() => setLens('build', b.id)}
                    title="Highlight best provinces on the globe"
                  >
                    <UiIcon name="locate" size={15} />
                    <span>Build Lens</span>
                  </button>
                </div>
                {(pm0.inputs.length > 0 || pm0.outputs.length > 0) && (
                  <FlowStrip
                    inputs={pm0.inputs}
                    outputs={pm0.outputs}
                    iconSize={28}
                    onClickGood={openGoodDetail}
                    className="macro-bld-flow"
                  />
                )}
                <div className="pm-pills">
                  {b.pms.map((pm) => {
                    const locked = pm.techReq > techLevel;
                    return (
                      <button
                        key={pm.index}
                        type="button"
                        className="pm-pill state-pm-btn"
                        disabled={locked}
                        title={
                          locked
                            ? `Requires Era ${pm.techReq}`
                            : `Switch ALL owned ${b.name} buildings to ${pm.name}`
                        }
                        onClick={() => batchSetBuildingPm(b.id, pm.index)}
                      >
                        <span>All → E{pm.era} {pm.name.split(' ')[0]}</span>
                        {locked && <UiIcon name="lock" size={12} />}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
});
