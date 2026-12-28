import { memo, useState } from 'react';
import { BUILDINGS, type BuildingPillar } from '../data/buildings.ts';
import {
  batchSetBuildingPm,
  openEntityRef,
  setLens,
  useStoreSlice,
} from '../store/gameStore.ts';

const PILLARS: readonly { id: BuildingPillar; label: string }[] = [
  { id: 'extraction', label: 'Extr.' },
  { id: 'industry', label: 'Ind.' },
  { id: 'logistics', label: 'Logist.' },
  { id: 'commerce', label: 'Comm.' },
  { id: 'civic', label: 'Civic' },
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
          <span>Batch PM / Macro Manager</span>
          <span className="badge badge-brass">Era {techLevel}</span>
        </div>
        <div className="muted" style={{ fontSize: 11, marginBottom: 6 }}>
          Apply a Production Method across every owned province at once, or jump straight to the globe with a live ROI Build Lens.
        </div>
        <div className="badge-row">
          {recs.map((b) => (
            <button
              key={b.id}
              type="button"
              className="btn btn-xs btn-sage"
              onClick={() => setLens('build', b.id)}
              title={`Open Build Lens for ${b.name}`}
            >
              Lens: {b.name}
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
              className={`subtab-btn ${pillar === p.id ? 'active' : ''}`}
              onClick={() => setPillar(p.id)}
            >
              {p.label}
            </button>
          ))}
        </div>
      )}

      <div className="col-gap-sm">
        {buildings.map((b) => (
          <div key={b.id} className="building-card">
            <div className="row-between">
              <button
                type="button"
                className="atlas-inline-link"
                style={{ fontSize: 12, fontWeight: 700 }}
                onClick={() => openEntityRef({ kind: 'building', buildingId: b.id })}
              >
                {b.name}
              </button>
              <button
                type="button"
                className="btn btn-xs"
                onClick={() => setLens('build', b.id)}
                title="Highlight best provinces on the globe"
              >
                Build Lens
              </button>
            </div>
            <div className="pm-pills">
              {b.pms.map((pm) => {
                const locked = pm.techReq > techLevel;
                return (
                  <button
                    key={pm.index}
                    type="button"
                    className="pm-pill"
                    disabled={locked}
                    title={
                      locked
                        ? `Requires Era ${pm.techReq}`
                        : `Switch ALL owned ${b.name} buildings to ${pm.name}`
                    }
                    onClick={() => batchSetBuildingPm(b.id, pm.index)}
                  >
                    All → E{pm.era} {pm.name.split(' ')[0]}
                    {locked ? ' 🔒' : ''}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
});
