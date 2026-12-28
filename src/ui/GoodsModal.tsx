import { memo } from 'react';
import { BUILDINGS } from '../data/buildings.ts';
import { GOODS } from '../data/goods.ts';
import { PROFESSIONS } from '../data/politics.ts';
import { POP_NEED_BASKETS, stratumIndex } from '../data/popReference.ts';
import { CommandOpcode } from '../types/commands.ts';
import {
  closeGoodDetail,
  flyToState,
  fmtCompact,
  openEntityRef,
  sendCommand,
  setSelectedState,
  useStoreSlice,
} from '../store/gameStore.ts';
import { Sparkline } from './Sparkline.tsx';

const EMPTY_PRICE_HIST: readonly number[] = [];

export const GoodsModal = memo(function GoodsModal() {
  const activeGoodId = useStoreSlice((s) => s.activeGoodModalId);
  if (activeGoodId === null) return null;
  return <GoodsModalInner activeGoodId={activeGoodId} />;
});

const GoodsModalInner = memo(function GoodsModalInner({ activeGoodId }: { activeGoodId: number }) {
  const detail = useStoreSlice((s) => s.goodDetailView);
  const priceHistory = useStoreSlice((s) => s.priceHistory[activeGoodId] ?? EMPTY_PRICE_HIST);
  const playerCountryId = useStoreSlice((s) => s.playerCountryId);
  const graph = useStoreSlice((s) => s.graph);

  const def = GOODS[activeGoodId];
  const data = detail && detail.goodId === activeGoodId ? detail : null;
  const price = data?.price ?? def.basePrice;
  const base = data?.basePrice ?? def.basePrice;
  const delta = base > 0 ? (price - base) / base : 0;
  const hist = data && data.priceHistory.length >= 2 ? data.priceHistory : priceHistory;

  const setTariff = (level: number) => {
    sendCommand({
      op: CommandOpcode.SetTariff,
      countryId: playerCountryId,
      goodId: activeGoodId,
      level,
    });
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={closeGoodDetail}>
      <div className="goods-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="row-between">
            <div>
              <div className="modal-kicker">Commodity Ledger · MAPI & Market Balance</div>
              <h2 className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span
                  style={{
                    width: 12,
                    height: 12,
                    borderRadius: 2,
                    background: def.color,
                    border: '1px solid #f4ebd6',
                  }}
                />
                {def.name}
              </h2>
            </div>
            <button type="button" className="drawer-close" onClick={closeGoodDetail} aria-label="Close">
              <svg
                width={12}
                height={12}
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth={2.2}
                strokeLinecap="round"
                style={{ display: 'block', overflow: 'visible' }}
                aria-hidden="true"
              >
                <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" />
              </svg>
            </button>
          </div>
        </div>

        <div className="modal-body" style={{ overflowY: 'auto' }}>
          <div className="stat-grid-3">
            <div className="stat-box">
              <div className="stat-box-label">Market Price</div>
              <div className="stat-box-val">
                £{price.toFixed(1)}{' '}
                <span className={delta > 0.15 ? 'neg' : delta < -0.15 ? 'pos' : 'muted'} style={{ fontSize: 10 }}>
                  ({delta >= 0 ? '+' : ''}
                  {Math.round(delta * 100)}%)
                </span>
              </div>
            </div>
            <div className="stat-box">
              <div className="stat-box-label">Sell / Buy</div>
              <div className="stat-box-val">
                {fmtCompact(data?.supply ?? 0)} / {fmtCompact(data?.demand ?? 0)}
              </div>
            </div>
            <div className="stat-box">
              <div className="stat-box-label">Warehouse Stock</div>
              <div className="stat-box-val">{fmtCompact(data?.stockpile ?? 0)}</div>
            </div>
          </div>

          <div className="card">
            <div className="row-between" style={{ marginBottom: 4 }}>
              <span className="section-label" style={{ margin: 0 }}>
                Price Trajectory (Base £{base})
              </span>
              <div className="row-center" style={{ gap: 3 }}>
                <button type="button" className="btn btn-xs" onClick={() => setTariff(0.25)}>
                  Protect 25%
                </button>
                <button type="button" className="btn btn-xs" onClick={() => setTariff(0.1)}>
                  Neutral 10%
                </button>
                <button type="button" className="btn btn-xs btn-sage" onClick={() => setTariff(0)}>
                  Free 0%
                </button>
              </div>
            </div>
            <Sparkline data={hist} baseline={base} width={470} height={54} />
          </div>

          <div className="stat-grid">
            <div className="card">
              <div className="card-title" style={{ fontSize: 13 }}>
                <span>Top Producers</span>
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
                      <span>{graph?.states[p.stateId]?.name ?? `State ${p.stateId}`}</span>
                      <span className="num pos">+{fmtCompact(p.output)}</span>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="muted" style={{ fontSize: 11 }}>
                  No domestic production recorded.
                </div>
              )}
            </div>

            <div className="card">
              <div className="card-title" style={{ fontSize: 13 }}>
                <span>Top Consumers</span>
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
                      <span>{graph?.states[c.stateId]?.name ?? `State ${c.stateId}`}</span>
                      <span className="num neg">-{fmtCompact(c.input)}</span>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="muted" style={{ fontSize: 11 }}>
                  No major domestic consumers yet.
                </div>
              )}
            </div>
          </div>

          {(() => {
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
            const relatedBuildings = BUILDINGS.filter((b) =>
              b.pms.some(
                (pm) =>
                  pm.outputs.some((o) => o.goodId === activeGoodId) ||
                  pm.inputs.some((i) => i.goodId === activeGoodId),
              ),
            );
            if (consumingProfs.length === 0 && relatedBuildings.length === 0) return null;
            return (
              <div className="card">
                <div className="card-title" style={{ fontSize: 13 }}>
                  <span>Linked Strata &amp; Industries</span>
                  <span className="muted" style={{ fontSize: 10 }}>Click to inspect</span>
                </div>
                {consumingProfs.length > 0 && (
                  <div style={{ marginBottom: relatedBuildings.length > 0 ? 6 : 0 }}>
                    <div className="section-label" style={{ marginBottom: 4 }}>Consumed by Population Strata</div>
                    <div className="badge-row" style={{ gap: 4 }}>
                      {consumingProfs.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          className="btn btn-xs"
                          onClick={() => openEntityRef({ kind: 'pop', professionId: p.id })}
                        >
                          {p.name} ›
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {relatedBuildings.length > 0 && (
                  <div>
                    <div className="section-label" style={{ marginBottom: 4 }}>Produced / Used by Buildings</div>
                    <div className="badge-row" style={{ gap: 4 }}>
                      {relatedBuildings.slice(0, 8).map((b) => (
                        <button
                          key={b.id}
                          type="button"
                          className="btn btn-xs"
                          onClick={() => openEntityRef({ kind: 'building', buildingId: b.id })}
                        >
                          {b.name} ›
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}
        </div>
      </div>
    </div>
  );
});
