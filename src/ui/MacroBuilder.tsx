import { memo, useState } from 'react';
import { BUILDINGS, type BuildingPillar } from '../data/buildings.ts';
import {
  batchSetBuildingPm,
  openEntityRef,
  openGoodDetail,
  setLens,
  useStoreSlice,
} from '../store/gameStore.ts';
import { BuildingIcon, UiIcon } from './icons/index.tsx';
import { FlowStrip } from './primitives/index.ts';

const PILLARS: readonly { id: BuildingPillar; label: string; sampleBuildingId: number }[] = [
  { id: 'extraction', label: 'Raw', sampleBuildingId: 0 },
  { id: 'industry', label: 'Industry', sampleBuildingId: 9 },
  { id: 'logistics', label: 'Transit', sampleBuildingId: 15 },
  { id: 'commerce', label: 'Trade', sampleBuildingId: 19 },
  { id: 'civic', label: 'Civic', sampleBuildingId: 23 },
];

export const MacroBuilder = memo(function MacroBuilder() {
  const techLevel = useStoreSlice((s) => s.snapshot?.country.techLevel ?? 0);
  const market = useStoreSlice((s) => s.marketView);
  const [pillar, setPillar] = useState<BuildingPillar>('industry');

  const buildings = BUILDINGS.filter(
    (b) => b.pillar === pillar && b.pms[0].techReq <= techLevel,
  );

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
          Apply a Production Method across every owned province at once, or jump straight to the globe with a live ROI Build Lens.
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

      {market && (
        <div className="subtabs">
          {PILLARS.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`subtab-btn macro-pillar-btn ${pillar === p.id ? 'active' : ''}`}
              onClick={() => setPillar(p.id)}
            >
              <BuildingIcon buildingId={p.sampleBuildingId} size={20} />
              <span>{p.label}</span>
            </button>
          ))}
        </div>
      )}

      <div className="col-gap-sm">
        {buildings.map((b) => {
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
        })}
      </div>
    </div>
  );
});
