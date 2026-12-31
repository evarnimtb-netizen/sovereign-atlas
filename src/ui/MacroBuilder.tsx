import { memo, useMemo, useState } from 'react';
import {
  BUILDINGS,
  BUILD_GROUPS,
  type BuildGroup,
} from '../data/buildings.ts';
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

type MacroFilter = 'all' | BuildGroup;

const GROUP_PILLS: readonly { id: MacroFilter; label: string; sampleBuildingId: number | null }[] = [
  { id: 'all', label: 'All', sampleBuildingId: null },
  { id: 'infrastructure', label: 'Infra', sampleBuildingId: 15 },
  { id: 'agriculture', label: 'Agri', sampleBuildingId: 0 },
  { id: 'raw_resources', label: 'Raw', sampleBuildingId: 2 },
  { id: 'refined_resources', label: 'Refined', sampleBuildingId: 10 },
];

export const MacroBuilder = memo(function MacroBuilder() {
  const techLevel = useStoreSlice((s) => s.snapshot?.country.techLevel ?? 0);
  const [group, setGroup] = useState<MacroFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const buildings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return BUILDINGS.filter((b) => {
      if (b.pms[0].techReq > techLevel) return false;
      if (group !== 'all' && b.buildGroup !== group) return false;
      if (!q) return true;
      const gLabel = BUILD_GROUPS.find((g) => g.id === b.buildGroup)?.label.toLowerCase() ?? '';
      if (b.name.toLowerCase().includes(q) || gLabel.includes(q)) return true;
      return b.pms.some(
        (pm) =>
          pm.name.toLowerCase().includes(q) ||
          pm.outputs.some((o) => (GOODS[o.goodId]?.name ?? '').toLowerCase().includes(q)) ||
          pm.inputs.some((i) => (GOODS[i.goodId]?.name ?? '').toLowerCase().includes(q)),
      );
    }).sort((a, b) => a.constructionCost - b.constructionCost);
  }, [group, searchQuery, techLevel]);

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
          {GROUP_PILLS.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`subtab-btn macro-pillar-btn ${group === p.id ? 'active' : ''}`}
              onClick={() => setGroup(p.id)}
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
              setGroup('all');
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
                    const inText =
                      pm.inputs.length > 0
                        ? pm.inputs.map((i) => `${i.amount} ${GOODS[i.goodId]?.name ?? `G${i.goodId}`}`).join(' + ')
                        : 'No inputs';
                    const outText =
                      pm.outputs.length > 0
                        ? pm.outputs.map((o) => `${o.amount} ${GOODS[o.goodId]?.name ?? `G${o.goodId}`}`).join(' + ')
                        : 'Service';
                    return (
                      <button
                        key={pm.index}
                        type="button"
                        className="pm-pill state-pm-btn"
                        disabled={locked}
                        title={
                          locked
                            ? `Requires Era ${pm.techReq} · ${pm.name}: ${inText} → ${outText}`
                            : `Switch ALL owned ${b.name} buildings to ${pm.name} (${inText} → ${outText})`
                        }
                        onClick={() => batchSetBuildingPm(b.id, pm.index)}
                      >
                        <span>
                          {pm.name}
                          {locked ? ` · Req Era ${pm.techReq}` : ''}
                        </span>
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
