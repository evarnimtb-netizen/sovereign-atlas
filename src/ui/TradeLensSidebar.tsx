import { memo, useMemo, useState } from 'react';
import { GOODS } from '../data/goods.ts';
import { getBookmarkCountries } from '../data/scenario1836.ts';
import { CommandOpcode } from '../types/commands.ts';
import {
  clearLens,
  fmtMoney,
  sendCommand,
  setActiveDrawer,
  setLens,
  useStoreSlice,
} from '../store/gameStore.ts';
import { GoodIcon, UiIcon } from './icons/index.tsx';

type TradeTab = 'opps' | 'active';
type DirFilter = 'all' | 'import' | 'export';

const TRADE_CATS: readonly { id: number; label: string }[] = [
  { id: 255, label: 'All' },
  { id: 0, label: 'Staples' },
  { id: 1, label: 'Agrarian' },
  { id: 2, label: 'Industrial' },
  { id: 3, label: 'Manuf.' },
  { id: 4, label: 'Military' },
];

export const TradeLensSidebar = memo(function TradeLensSidebar() {
  const activeLens = useStoreSlice((s) => s.activeLens);
  const lensGoodId = useStoreSlice((s) => s.lensGoodId);
  const tradeDetails = useStoreSlice((s) => s.tradeLensDetails);
  const market = useStoreSlice((s) => s.marketView);
  const playerCountryId = useStoreSlice((s) => s.playerCountryId);
  const bookmark = useStoreSlice((s) => s.bookmark);
  const country = useStoreSlice((s) => s.snapshot?.country ?? null);
  const techLevel = country?.techLevel ?? 0;
  const isCmdEcon = country?.isCommandEconomy ?? country?.laws[2] === 4;
  const isAutarky = country?.isAutarky ?? (Boolean(isCmdEcon) && country?.laws[3] === 0);

  const [tab, setTab] = useState<TradeTab>('opps');
  const [dirFilter, setDirFilter] = useState<DirFilter>('all');
  const [catFilter, setCatFilter] = useState<number>(255);

  const countries = useMemo(() => getBookmarkCountries(bookmark), [bookmark]);

  const myActiveRoutes = useMemo(() => {
    if (!market) return [];
    return market.routes.filter(
      (r) =>
        r.active &&
        (r.fromCountryId === playerCountryId || r.toCountryId === playerCountryId) &&
        (lensGoodId < 0 || r.goodId === lensGoodId),
    );
  }, [market, playerCountryId, lensGoodId]);

  const filteredOpps = useMemo(() => {
    if (!tradeDetails) return [];
    return tradeDetails.opportunities.filter((o) =>
      dirFilter === 'all' ? true : o.direction === dirFilter,
    );
  }, [tradeDetails, dirFilter]);

  const tradableGoods = useMemo(
    () =>
      GOODS.filter(
        (g) =>
          (g.unlockTech ?? 0) <= techLevel &&
          (catFilter === 255 || g.category === catFilter),
      ),
    [techLevel, catFilter],
  );

  const activeCategories = useMemo(() => {
    const present = new Set(
      GOODS.filter((g) => (g.unlockTech ?? 0) <= techLevel).map((g) => g.category),
    );
    return TRADE_CATS.filter((c) => c.id === 255 || present.has(c.id));
  }, [techLevel]);

  if (activeLens !== 'trade') return null;

  const startRoute = (fromCountryId: number, toCountryId: number, goodId: number, volume: number) => {
    sendCommand({
      op: CommandOpcode.AddTradeRoute,
      fromCountryId,
      toCountryId,
      goodId,
      volume: Math.max(2, Math.round(volume)),
    });
  };

  const cancelRoute = (routeId: number) => {
    sendCommand({
      op: CommandOpcode.CancelTradeRoute,
      routeId,
    });
  };

  return (
    <aside className="lens-sidebar" aria-label="Trade Lens Sidebar">
      <div className="lens-sidebar-header">
        <div className="lens-sidebar-title-wrap">
          <UiIcon name="trade" size={16} />
          <span className="lens-sidebar-title">Trade Corridors</span>
        </div>
        <div className="lens-header-btns">
          <button
            type="button"
            className="cq-mini-btn"
            onClick={() => setActiveDrawer('trade', true)}
            title="Open the full Trade & Tariff screen"
          >
            Market
          </button>
          <button
            type="button"
            className="drawer-close"
            onClick={clearLens}
            title="Close Trade Lens (Esc)"
            aria-label="Close Trade Lens"
          >
            <UiIcon name="close" size={12} />
          </button>
        </div>
      </div>

      {/* Mode Tabs */}
      <div className="lens-sidebar-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'opps'}
          className={`lens-cat-tab is-wide ${tab === 'opps' ? 'active' : ''}`}
          onClick={() => setTab('opps')}
        >
          Opportunities ({filteredOpps.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'active'}
          className={`lens-cat-tab is-wide ${tab === 'active' ? 'active' : ''}`}
          onClick={() => setTab('active')}
        >
          Active ({myActiveRoutes.length})
        </button>
      </div>

      {/* Category Filter Row */}
      <div className="lens-cat-filter-row" role="tablist" aria-label="Filter goods by category">
        {activeCategories.map((c) => (
          <button
            key={c.id}
            type="button"
            role="tab"
            aria-selected={catFilter === c.id}
            className={`lens-sort-btn ${catFilter === c.id ? 'active' : ''}`}
            onClick={() => setCatFilter(c.id)}
          >
            {c.label}
          </button>
        ))}
      </div>

      {/* Good Filter Strip (syncs with globe Trade Lens overlay!) */}
      <div className="lens-good-strip" aria-label="Filter trade by good">
        <button
          type="button"
          className={`lens-good-chip ${lensGoodId < 0 ? 'active' : ''}`}
          onClick={() => setLens('trade', undefined, -1)}
        >
          All
        </button>
        {tradableGoods.map((g) => (
          <button
            key={g.id}
            type="button"
            className={`lens-good-chip ${lensGoodId === g.id ? 'active' : ''}`}
            onClick={() => setLens('trade', undefined, g.id)}
            title={`Highlight ${g.name} price spreads on the map`}
          >
            <GoodIcon goodId={g.id} size={16} />
          </button>
        ))}
      </div>

      {tab === 'opps' && (
        <div className="lens-selected-banner">
          <div className="lens-selected-info">
            <div className="lens-selected-name">
              {lensGoodId >= 0 ? GOODS[lensGoodId]?.name ?? `Good #${lensGoodId}` : 'Top Profitable Routes'}
            </div>
            <div className="lens-selected-sub">
              Live corridors appear on the map when started.
            </div>
          </div>
          <div className="lens-sort-row">
            {(['all', 'import', 'export'] as const).map((d) => (
              <button
                key={d}
                type="button"
                className={`lens-sort-btn ${dirFilter === d ? 'active' : ''}`}
                onClick={() => setDirFilter(d)}
              >
                {d === 'all' ? 'All' : d === 'import' ? 'Import' : 'Export'}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Scrollable Route List */}
      <div className="lens-sidebar-list">
        {tab === 'opps' ? (
          !tradeDetails ? (
            <div className="lens-empty">Scanning foreign market spreads…</div>
          ) : filteredOpps.length === 0 ? (
            <div className="lens-empty">
              No profitable {dirFilter === 'all' ? '' : `${dirFilter} `}routes found for this filter. Try “All” goods or adjust tariffs in the Folio.
            </div>
          ) : (
            filteredOpps.map((o) => {
              const goodName = GOODS[o.goodId]?.name ?? `G${o.goodId}`;
              const partnerName = countries[o.partnerId]?.shortName ?? `C${o.partnerId}`;
              const isImport = o.direction === 'import';
              const isActive = o.activeRouteId >= 0;
              return (
                <div
                  key={`${o.fromCountryId}-${o.toCountryId}-${o.goodId}`}
                  className={`lens-trade-row ${isImport ? 'is-import' : 'is-export'}`}
                >
                  <div className="lens-trade-main">
                    <div className="lens-trade-top">
                      <span className="lens-trade-lead">
                        <GoodIcon goodId={o.goodId} size={22} />
                        <span className="lens-prov-name">
                          {goodName} · {isImport ? '↙' : '↗'} {partnerName}
                        </span>
                      </span>
                      <span className={`lens-dir-tag ${isImport ? 'is-import' : 'is-export'}`}>
                        {isImport ? 'IMPORT' : 'EXPORT'}
                      </span>
                    </div>
                    <div className="lens-prov-metrics num">
                      <span className="lens-metric-pill is-pos">
                        +£{fmtMoney(o.estProfit)}/wk
                      </span>
                      <span className="lens-labor-txt">
                        Qty {o.estVolume.toFixed(1)} · +£{o.unitMargin.toFixed(1)} each
                      </span>
                    </div>
                    <div className="lens-trade-sub num">
                      £{o.srcPrice.toFixed(1)}→£{o.dstPrice.toFixed(1)} · Ship −£{o.shipCost.toFixed(1)} · Tariff{' '}
                      {o.unitTariff < 0 ? `+£${Math.abs(o.unitTariff).toFixed(1)}` : `−£${o.unitTariff.toFixed(1)}`}
                    </div>
                  </div>
                  {isActive ? (
                    <button
                      type="button"
                      className="lens-action-btn is-cancel"
                      onClick={() => cancelRoute(o.activeRouteId)}
                      title={`Cancel active ${goodName} route`}
                    >
                      ×
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="lens-action-btn"
                      disabled={isAutarky}
                      onClick={() => startRoute(o.fromCountryId, o.toCountryId, o.goodId, o.estVolume)}
                      title={
                        isAutarky
                          ? 'Halted under Autarky (Isolationism)'
                          : `Start ${o.direction} route for ${goodName} with ${partnerName}`
                      }
                    >
                      +
                    </button>
                  )}
                </div>
              );
            })
          )
        ) : myActiveRoutes.length === 0 ? (
          <div className="lens-empty">
            No active trade routes yet. Switch to “Opportunities” to open your first corridor.
          </div>
        ) : (
          myActiveRoutes.map((r) => {
            const isImport = r.toCountryId === playerCountryId;
            const partnerId = isImport ? r.fromCountryId : r.toCountryId;
            const partnerName = countries[partnerId]?.shortName ?? `C${partnerId}`;
            const goodName = GOODS[r.goodId]?.name ?? `G${r.goodId}`;
            return (
              <div
                key={r.routeId}
                className={`lens-trade-row ${isImport ? 'is-import' : 'is-export'}`}
              >
                <div className="lens-trade-main">
                  <div className="lens-trade-top">
                    <span className="lens-trade-lead">
                      <GoodIcon goodId={r.goodId} size={22} />
                      <span className="lens-prov-name">
                        {goodName} · {isImport ? '↙' : '↗'} {partnerName}
                      </span>
                    </span>
                    <span className={`lens-dir-tag ${r.embargoed ? 'is-war' : isImport ? 'is-import' : 'is-export'}`}>
                      {r.embargoed ? 'BLOCKED' : isImport ? 'IMPORT' : 'EXPORT'}
                    </span>
                  </div>
                  <div className="lens-prov-metrics num">
                    <span className={`lens-metric-pill ${r.profit >= 0 ? 'is-pos' : 'is-neg'}`}>
                      {r.profit >= 0 ? '+' : ''}£{fmtMoney(r.profit)}/wk
                    </span>
                    <span className="lens-labor-txt">
                      Qty {r.volume.toFixed(1)}/wk · Tariff{' '}
                      {r.tariffPaid < -0.05 ? `+£${fmtMoney(Math.abs(r.tariffPaid))}` : `£${fmtMoney(r.tariffPaid)}`}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  className="lens-action-btn is-cancel"
                  onClick={() => cancelRoute(r.routeId)}
                  title={`Cancel ${goodName} route with ${partnerName}`}
                >
                  ×
                </button>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
});
