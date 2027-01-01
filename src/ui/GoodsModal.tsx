import { memo } from 'react';
import { BUILDINGS } from '../data/buildings.ts';
import { GOODS } from '../data/goods.ts';
import { PROFESSIONS } from '../data/politics.ts';
import { POP_NEED_BASKETS, stratumIndex } from '../data/popReference.ts';
import { CommandOpcode } from '../types/commands.ts';
import {
  closeGoodDetail,
  setActiveDrawer,
  flyToState,
  fmtCompact,
  openEntityRef,
  openGoodDetail,
  pushToast,
  sendCommand,
  setLens,
  setSelectedState,
  useStoreSlice,
} from '../store/gameStore.ts';
import {
  BuildingIcon,
  GoodIcon,
  ProfessionIcon,
  UiIcon,
  type UiIconName,
} from './icons/index.tsx';
import { FlowStrip, PriceHeatBar } from './primitives/index.ts';
import { Sparkline } from './Sparkline.tsx';

const EMPTY_PRICE_HIST: readonly number[] = [];

const MODAL_POLICY_STANCES: readonly {
  id: string;
  lvl: number;
  label: string;
  icon: UiIconName;
  cls: string;
  tip: string;
}[] = [
  {
    id: 'sub_high',
    lvl: -0.25,
    label: 'Sub -25%',
    icon: 'treasury',
    cls: 'tariff-subsidy-high',
    tip: 'Heavy State Subsidy (-25%): lowers price, boosts output & draws imports (costs Treasury)',
  },
  {
    id: 'sub_low',
    lvl: -0.1,
    label: 'Sub -10%',
    icon: 'wage',
    cls: 'tariff-subsidy-low',
    tip: 'Light State Subsidy (-10%): eases domestic shortage at modest Treasury cost',
  },
  {
    id: 'free',
    lvl: 0,
    label: 'Free 0%',
    icon: 'trade',
    cls: 'tariff-free',
    tip: 'Free Trade (0%): zero border duty for maximum import & export flow',
  },
  {
    id: 'rev',
    lvl: 0.05,
    label: 'Rev 5%',
    icon: 'trade',
    cls: 'tariff-free',
    tip: 'Revenue Duty (5% · Cobden-Chevalier): light fiscal duty with minimal distortion',
  },
  {
    id: 'neutral',
    lvl: 0.15,
    label: 'Mod 15%',
    icon: 'legitimacy',
    cls: 'tariff-neutral',
    tip: 'Moderate Tariff (15% · Zollverein): balanced customs revenue with steady trade',
  },
  {
    id: 'protect',
    lvl: 0.25,
    label: 'Prot 25%',
    icon: 'control',
    cls: 'tariff-protect',
    tip: 'Protective Tariff (25% · Méline / Bismarck): shields domestic workshops',
  },
  {
    id: 'prohibit',
    lvl: 0.5,
    label: 'Wall 50%',
    icon: 'lock',
    cls: 'tariff-protect',
    tip: 'Prohibitive Wall (50% · McKinley / Smoot-Hawley): steep mercantilist barrier',
  },
];

function activeStanceIdFor(tariff: number): string {
  if (tariff <= -0.18) return 'sub_high';
  if (tariff < -0.02) return 'sub_low';
  if (tariff <= 0.02) return 'free';
  if (tariff <= 0.09) return 'rev';
  if (tariff <= 0.2) return 'neutral';
  if (tariff <= 0.36) return 'protect';
  return 'prohibit';
}

export const GoodsModal = memo(function GoodsModal() {
  const activeGoodId = useStoreSlice((s) => s.activeGoodModalId);
  if (activeGoodId === null) return null;
  return <GoodsModalInner activeGoodId={activeGoodId} />;
});

const GoodsModalInner = memo(function GoodsModalInner({ activeGoodId }: { activeGoodId: number }) {
  const detail = useStoreSlice((s) => s.goodDetailView);
  const marketRow = useStoreSlice(
    (s) => s.marketView?.goods.find((g) => g.goodId === activeGoodId) ?? null,
  );
  const priceHistory = useStoreSlice((s) => s.priceHistory[activeGoodId] ?? EMPTY_PRICE_HIST);
  const playerCountryId = useStoreSlice((s) => s.playerCountryId);
  const graph = useStoreSlice((s) => s.graph);

  const def = GOODS[activeGoodId];
  const data = detail && detail.goodId === activeGoodId ? detail : null;
  const price = data?.price ?? marketRow?.price ?? def.basePrice;
  const base = data?.basePrice ?? marketRow?.basePrice ?? def.basePrice;
  const delta = base > 0 ? (price - base) / base : 0;
  const hist = data && data.priceHistory.length >= 2 ? data.priceHistory : priceHistory;
  const activeStanceId = activeStanceIdFor(marketRow?.tariff ?? 0);

  const setTariff = (level: number, label: string) => {
    sendCommand({
      op: CommandOpcode.SetTariff,
      countryId: playerCountryId,
      goodId: activeGoodId,
      level,
    });
    pushToast(`${def.name} policy set: ${label}`);
  };

  const producingBuildings = BUILDINGS.filter((b) =>
    b.pms.some((pm) => pm.outputs.some((o) => o.goodId === activeGoodId)),
  );
  const consumingBuildings = BUILDINGS.filter(
    (b) =>
      !producingBuildings.some((pb) => pb.id === b.id) &&
      b.pms.some((pm) => pm.inputs.some((i) => i.goodId === activeGoodId)),
  );

  const matchingBaskets = POP_NEED_BASKETS.filter((bk) =>
    bk.members.some((m) => m.goodId === activeGoodId),
  );
  const consumingProfs =
    matchingBaskets.length > 0
      ? PROFESSIONS.filter((p) => {
          const si = stratumIndex(p.stratum);
          return matchingBaskets.some((bk) => bk.shares[si] >= 0.06);
        })
      : [];

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={closeGoodDetail}>
      <div className="goods-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="row-between">
            <div>
              <div className="modal-kicker">Commodity Ledger · Market Prices &amp; Balance</div>
              <h2 className="modal-title goods-modal-title">
                <GoodIcon goodId={activeGoodId} size={44} />
                <span>{def.name}</span>
              </h2>
            </div>
            <button type="button" className="drawer-close" onClick={closeGoodDetail} aria-label="Close">
              <UiIcon name="close" size={18} />
            </button>
          </div>
        </div>

        <div className="modal-body goods-modal-body">
          <div className="stat-grid-3">
            <div className="stat-box">
              <div className="stat-box-label econ-kpi-head">
                <span className="econ-icon-badge-sm econ-badge-brass">
                  <UiIcon name="treasury" size={19} />
                </span>
                <span>Market Price</span>
              </div>
              <div className="stat-box-val">
                £{price.toFixed(1)}{' '}
                <span className={`goods-modal-delta ${delta > 0.15 ? 'neg' : delta < -0.15 ? 'pos' : 'muted'}`}>
                  ({delta >= 0 ? '+' : ''}
                  {Math.round(delta * 100)}%)
                </span>
              </div>
            </div>
            <div className="stat-box">
              <div className="stat-box-label econ-kpi-head">
                <span className="econ-icon-badge-sm econ-badge-info">
                  <UiIcon name="trade" size={19} />
                </span>
                <span>Sell / Buy</span>
              </div>
              <div className="stat-box-val">
                {data ? `${fmtCompact(data.supply)} / ${fmtCompact(data.demand)}` : '—'}
              </div>
            </div>
            <div className="stat-box">
              <div className="stat-box-label econ-kpi-head">
                <span className="econ-icon-badge-sm">
                  <UiIcon name="supply" size={19} />
                </span>
                <span>Warehouse Stock</span>
              </div>
              <div className="stat-box-val">{data ? fmtCompact(data.stockpile) : '—'}</div>
            </div>
          </div>

          {(def.origin === 'colonial' || def.syntheticAlt) && (
            <div className="card" style={{ padding: '8px 12px', display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div className="row-between">
                <span className="badge badge-ochre pd-badge-xs">Colonial / Overseas Resource</span>
                <button
                  type="button"
                  className="btn-inline"
                  style={{ fontSize: 10.5, padding: '2px 7px' }}
                  onClick={() => {
                    closeGoodDetail();
                    setActiveDrawer('colonies', true);
                  }}
                >
                  Open Overseas Colonies →
                </button>
              </div>
              <div className="muted pd-muted-xs">
                {def.syntheticAlt
                  ? <>Early game: import via <strong>Trade Companies</strong> or sea trade. Synthetic alternative: <strong>{def.syntheticAlt}</strong>.</>
                  : <>Imported via <strong>Trade Companies</strong> and overseas sea lanes.</>}
              </div>
            </div>
          )}

          <div className="card">
            <div className="goods-modal-heat-row">
              <span className="section-label goods-modal-section-label">
                Market Equilibrium (Base £{base})
              </span>
              <PriceHeatBar deltaRatio={delta} showLabel className="goods-modal-heat" />
            </div>
            <div className="row-between goods-modal-traj-head">
              <span className="muted econ-meta-xs">Tariff &amp; Subsidy Policy</span>
              <div className="goods-modal-tariff-btns">
                {MODAL_POLICY_STANCES.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    className={`btn btn-xs goods-modal-tariff-btn ${st.cls} ${activeStanceId === st.id ? 'is-selected' : ''}`}
                    title={st.tip}
                    onClick={() => setTariff(st.lvl, st.label)}
                  >
                    <UiIcon name={st.icon} size={16} />
                    <span>{st.label}</span>
                  </button>
                ))}
              </div>
            </div>
            <Sparkline data={hist} baseline={base} width={470} height={54} />
          </div>

          {/* Loop 1 Fix: Direct 1-click "Build on Map ->" for every producing building */}
          {producingBuildings.length > 0 && (
            <div className="card card-brass">
              <div className="card-title goods-modal-card-title">
                <span className="econ-card-heading">
                  <span className="econ-icon-badge econ-badge-brass">
                    <UiIcon name="build" size={22} />
                  </span>
                  <span>Expand Production · Producing Buildings</span>
                </span>
                <span className="muted econ-meta-xs">1-click Build Lens</span>
              </div>
              <div className="goods-producer-list">
                {producingBuildings.map((b) => {
                  const prodPm =
                    b.pms.find((pm) => pm.outputs.some((o) => o.goodId === activeGoodId)) ?? b.pms[0];
                  return (
                    <div key={b.id} className="goods-producer-row">
                      <div className="goods-producer-left">
                        <span className="econ-icon-tile econ-icon-tile-lg">
                          <BuildingIcon buildingId={b.id} size={36} />
                        </span>
                        <div className="goods-producer-info">
                          <button
                            type="button"
                            className="atlas-inline-link goods-producer-name"
                            onClick={() => openEntityRef({ kind: 'building', buildingId: b.id })}
                          >
                            {b.name}
                          </button>
                          <FlowStrip
                            inputs={prodPm.inputs}
                            outputs={prodPm.outputs}
                            iconSize={28}
                            onClickGood={openGoodDetail}
                          />
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-xs btn-primary goods-build-cta"
                        onClick={() => {
                          setLens('build', b.id);
                          closeGoodDetail();
                        }}
                        title={`Highlight profitable provinces and build ${b.name} directly on the map`}
                      >
                        <UiIcon name="build" size={15} />
                        <span>Build on Map →</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="stat-grid">
            <div className="card">
              <div className="card-title goods-modal-card-title">
                <span className="econ-card-heading">
                  <span className="econ-icon-badge-sm econ-badge-pos">
                    <UiIcon name="arrow-up" size={15} />
                  </span>
                  <span>Top Producers</span>
                </span>
              </div>
              {data && data.topProducers.length > 0 ? (
                <div className="col-gap-sm">
                  {data.topProducers.slice(0, 6).map((p) => (
                    <button
                      key={p.stateId}
                      type="button"
                      className="outliner-row"
                      onClick={() => {
                        closeGoodDetail();
                        flyToState(p.stateId);
                        setSelectedState(p.stateId);
                      }}
                    >
                      <span className="u-row u-gap-1">
                        <UiIcon name="locate" size={15} tone="muted" />
                        <span>{graph?.states[p.stateId]?.name ?? `State ${p.stateId}`}</span>
                      </span>
                      <span className="num pos">+{fmtCompact(p.output)}</span>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="muted goods-modal-empty">
                  No domestic production recorded.
                </div>
              )}
            </div>

            <div className="card">
              <div className="card-title goods-modal-card-title">
                <span className="econ-card-heading">
                  <span className="econ-icon-badge-sm econ-badge-neg">
                    <UiIcon name="arrow-down" size={15} />
                  </span>
                  <span>Top Consumers</span>
                </span>
              </div>
              {data && data.topConsumers.length > 0 ? (
                <div className="col-gap-sm">
                  {data.topConsumers.slice(0, 6).map((c) => (
                    <button
                      key={c.stateId}
                      type="button"
                      className="outliner-row"
                      onClick={() => {
                        closeGoodDetail();
                        flyToState(c.stateId);
                        setSelectedState(c.stateId);
                      }}
                    >
                      <span className="u-row u-gap-1">
                        <UiIcon name="locate" size={15} tone="muted" />
                        <span>{graph?.states[c.stateId]?.name ?? `State ${c.stateId}`}</span>
                      </span>
                      <span className="num neg">-{fmtCompact(c.input)}</span>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="muted goods-modal-empty">
                  No major domestic consumers yet.
                </div>
              )}
            </div>
          </div>

          {(consumingProfs.length > 0 || consumingBuildings.length > 0) && (
            <div className="card">
              <div className="card-title goods-modal-card-title">
                <span className="econ-card-heading">
                  <span className="econ-icon-badge econ-badge-brass">
                    <UiIcon name="population" size={22} />
                  </span>
                  <span>Linked Strata &amp; Consuming Industries</span>
                </span>
                <span className="muted econ-meta-xs">Click to inspect</span>
              </div>
              {consumingProfs.length > 0 && (
                <div className={consumingBuildings.length > 0 ? 'goods-modal-strata-block' : ''}>
                  <div className="section-label goods-modal-sub-label">Consumed by Population Strata</div>
                  <div className="badge-row goods-modal-chips">
                    {consumingProfs.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        className="btn btn-xs goods-modal-chip-btn"
                        onClick={() => openEntityRef({ kind: 'pop', professionId: p.id })}
                      >
                        <ProfessionIcon professionId={p.id} size={26} />
                        <span>{p.name}</span>
                        <UiIcon name="chevron-right" size={13} />
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {consumingBuildings.length > 0 && (
                <div>
                  <div className="section-label goods-modal-sub-label">Used as Input by Buildings</div>
                  <div className="badge-row goods-modal-chips">
                    {consumingBuildings.slice(0, 8).map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        className="btn btn-xs goods-modal-chip-btn"
                        onClick={() => openEntityRef({ kind: 'building', buildingId: b.id })}
                      >
                        <BuildingIcon buildingId={b.id} size={24} />
                        <span>{b.name}</span>
                        <UiIcon name="chevron-right" size={13} />
                      </button>
                    ))}
                    {consumingBuildings.length > 8 && (
                      <span className="muted u-fs-xs">
                        +{consumingBuildings.length - 8} more
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
});
