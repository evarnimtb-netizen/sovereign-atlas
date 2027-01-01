import { memo, useMemo, useState } from 'react';
import { getCountryFlagSpec } from '../data/flags.ts';
import { GOODS } from '../data/goods.ts';
import { getBookmarkCountries } from '../data/scenario1836.ts';
import { CommandOpcode } from '../types/commands.ts';
import type { BookmarkId } from '../types/sim.ts';
import {
  clearLens,
  fmtMoney,
  fmtSignedMoney,
  sendCommand,
  setActiveDrawer,
  setLens,
  useStoreSlice,
} from '../store/gameStore.ts';
import { GoodIcon, UiIcon } from './icons/index.tsx';
import { NestedTooltip, type TooltipContent } from './NestedTooltip.tsx';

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

const MiniFlagSwatch = memo(function MiniFlagSwatch({
  countryId,
  bookmark,
}: {
  countryId: number;
  bookmark: BookmarkId;
}) {
  const spec = getCountryFlagSpec(countryId, bookmark);
  const [c0, c1, c2] = spec.colors;
  return (
    <svg className="lens-mini-flag" viewBox="0 0 15 10" width={15} height={10} aria-hidden="true">
      {spec.pattern === 'v-tricolor' ? (
        <>
          <rect x={0} y={0} width={5} height={10} fill={c0} />
          <rect x={5} y={0} width={5} height={10} fill={c1} />
          <rect x={10} y={0} width={5} height={10} fill={c2} />
        </>
      ) : spec.pattern === 'h-tricolor' || spec.pattern === 'fess' ? (
        <>
          <rect x={0} y={0} width={15} height={3.4} fill={c0} />
          <rect x={0} y={3.4} width={15} height={3.3} fill={c1} />
          <rect x={0} y={6.7} width={15} height={3.3} fill={c2} />
        </>
      ) : spec.pattern === 'h-bicolor' ? (
        <>
          <rect x={0} y={0} width={15} height={5} fill={c0} />
          <rect x={0} y={5} width={15} height={5} fill={c1} />
        </>
      ) : spec.pattern === 'v-bicolor' ? (
        <>
          <rect x={0} y={0} width={7.5} height={10} fill={c0} />
          <rect x={7.5} y={0} width={7.5} height={10} fill={c1} />
        </>
      ) : spec.pattern === 'cross' || spec.pattern === 'nordic-cross' || spec.pattern === 'union-jack' ? (
        <>
          <rect x={0} y={0} width={15} height={10} fill={c0} />
          <rect x={spec.pattern === 'nordic-cross' ? 4.4 : 6.2} y={0} width={2.6} height={10} fill={c1} />
          <rect x={0} y={3.7} width={15} height={2.6} fill={c1} />
          {spec.pattern === 'union-jack' && (
            <>
              <rect x={6.8} y={0} width={1.4} height={10} fill={c2} />
              <rect x={0} y={4.3} width={15} height={1.4} fill={c2} />
            </>
          )}
        </>
      ) : spec.pattern === 'saltire' ? (
        <>
          <rect x={0} y={0} width={15} height={10} fill={c0} />
          <line x1={0} y1={0} x2={15} y2={10} stroke={c1} strokeWidth={2} />
          <line x1={15} y1={0} x2={0} y2={10} stroke={c1} strokeWidth={2} />
        </>
      ) : spec.pattern === 'bordered' ? (
        <>
          <rect x={0} y={0} width={15} height={10} fill={c1} />
          <rect x={2} y={1.5} width={11} height={7} fill={c0} />
        </>
      ) : (
        <>
          <rect x={0} y={0} width={15} height={10} fill={c0} />
          {spec.emblemColor && spec.emblem !== 'none' && (
            <circle cx={7.5} cy={5} r={2.2} fill={spec.emblemColor} opacity={0.9} />
          )}
        </>
      )}
    </svg>
  );
});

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
          Routes ({filteredOpps.length})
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
        <div className="lens-trade-filter-bar">
          {lensGoodId >= 0 && (
            <span className="lens-trade-filter-name">
              {GOODS[lensGoodId]?.name ?? `Good #${lensGoodId}`}
            </span>
          )}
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
            <div className="lens-empty">Scanning markets…</div>
          ) : filteredOpps.length === 0 ? (
            <div className="lens-empty">No profitable routes match.</div>
          ) : (
            filteredOpps.map((o) => {
              const goodName = GOODS[o.goodId]?.name ?? `G${o.goodId}`;
              const partnerName = countries[o.partnerId]?.shortName ?? `C${o.partnerId}`;
              const isImport = o.direction === 'import';
              const isActive = o.activeRouteId >= 0;
              const oppTooltip: TooltipContent = {
                title: `${goodName} · ${isImport ? 'Import' : 'Export'}`,
                value: fmtSignedMoney(o.estProfit, '£', '/wk'),
                category: 'economy',
                rows: [
                  { label: 'Partner', value: partnerName },
                  { label: 'Volume', value: `${o.estVolume.toFixed(1)} /wk` },
                  {
                    label: 'Unit Margin',
                    value: `${o.unitMargin < 0 ? '−' : '+'}£${Math.abs(o.unitMargin).toFixed(1)}`,
                    tone: o.unitMargin >= 0 ? 'pos' : 'neg',
                  },
                  { label: 'Price Spread', value: `£${o.srcPrice.toFixed(1)} → £${o.dstPrice.toFixed(1)}` },
                  { label: 'Shipping', value: `−£${o.shipCost.toFixed(1)}`, tone: 'muted' },
                  {
                    label: o.unitTariff < 0 ? 'Bounty' : 'Tariff',
                    value: o.unitTariff < 0 ? `+£${Math.abs(o.unitTariff).toFixed(1)}` : `−£${o.unitTariff.toFixed(1)}`,
                    tone: o.unitTariff < 0 ? 'pos' : 'warn',
                  },
                ],
              };
              return (
                <div
                  key={`${o.fromCountryId}-${o.toCountryId}-${o.goodId}`}
                  className={`lens-trade-row ${isImport ? 'is-import' : 'is-export'}`}
                >
                  <NestedTooltip content={oppTooltip} className="lens-trade-tip-wrap">
                    <div className="lens-trade-card">
                      <span className="lens-trade-icon">
                        <GoodIcon goodId={o.goodId} size={24} />
                      </span>
                      <div className="lens-trade-body">
                        <div className="lens-trade-line1">
                          <span className="lens-prov-name">{goodName}</span>
                          <span className={`lens-metric-pill num ${o.estProfit < -0.05 ? 'is-warn' : isImport ? 'is-import' : 'is-pos'}`}>
                            {fmtSignedMoney(o.estProfit, '£', '/wk')}
                          </span>
                        </div>
                        <div className="lens-trade-line2">
                          <span className={`lens-dir-glyph ${isImport ? 'is-import' : 'is-export'}`} aria-label={isImport ? 'Import' : 'Export'}>
                            {isImport ? '↙' : '↗'}
                          </span>
                          <MiniFlagSwatch countryId={o.partnerId} bookmark={bookmark} />
                          <span className="lens-partner-name">{partnerName}</span>
                        </div>
                      </div>
                    </div>
                  </NestedTooltip>
                  {isActive ? (
                    <button
                      type="button"
                      className="lens-action-btn is-cancel"
                      onClick={() => cancelRoute(o.activeRouteId)}
                      title={`Cancel ${goodName} route`}
                      aria-label={`Cancel ${goodName} route`}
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
                          ? 'Blocked by Autarky'
                          : `Open ${o.direction}: ${goodName} ↔ ${partnerName}`
                      }
                      aria-label={`Start ${o.direction} route for ${goodName} with ${partnerName}`}
                    >
                      +
                    </button>
                  )}
                </div>
              );
            })
          )
        ) : myActiveRoutes.length === 0 ? (
          <div className="lens-empty">No active routes.</div>
        ) : (
          myActiveRoutes.map((r) => {
            const isImport = r.toCountryId === playerCountryId;
            const partnerId = isImport ? r.fromCountryId : r.toCountryId;
            const partnerName = countries[partnerId]?.shortName ?? `C${partnerId}`;
            const goodName = GOODS[r.goodId]?.name ?? `G${r.goodId}`;
            const routeTooltip: TooltipContent = {
              title: `${goodName} · ${r.embargoed ? 'Blocked' : isImport ? 'Import' : 'Export'}`,
              value: fmtSignedMoney(r.profit, '£', '/wk'),
              category: 'economy',
              rows: [
                { label: 'Partner', value: partnerName },
                { label: 'Volume', value: `${r.volume.toFixed(1)} /wk` },
                {
                  label: r.tariffPaid < -0.05 ? 'Bounty' : 'Tariff',
                  value: r.tariffPaid < -0.05 ? `+£${fmtMoney(Math.abs(r.tariffPaid))}` : `£${fmtMoney(r.tariffPaid)}`,
                  tone: r.tariffPaid < -0.05 ? 'pos' : 'muted',
                },
                ...(r.embargoed ? [{ label: 'Status', value: 'Embargoed / War', tone: 'neg' as const }] : []),
              ],
            };
            return (
              <div
                key={r.routeId}
                className={`lens-trade-row ${r.embargoed ? 'is-blocked' : isImport ? 'is-import' : 'is-export'}`}
              >
                <NestedTooltip content={routeTooltip} className="lens-trade-tip-wrap">
                  <div className="lens-trade-card">
                    <span className="lens-trade-icon">
                      <GoodIcon goodId={r.goodId} size={24} />
                    </span>
                    <div className="lens-trade-body">
                      <div className="lens-trade-line1">
                        <span className="lens-prov-name">{goodName}</span>
                        <span className={`lens-metric-pill num ${r.embargoed ? 'is-neg' : r.profit < -0.05 ? 'is-warn' : isImport ? 'is-import' : 'is-pos'}`}>
                          {fmtSignedMoney(r.profit, '£', '/wk')}
                        </span>
                      </div>
                      <div className="lens-trade-line2">
                        <span
                          className={`lens-dir-glyph ${r.embargoed ? 'is-war' : isImport ? 'is-import' : 'is-export'}`}
                          aria-label={r.embargoed ? 'Blocked' : isImport ? 'Import' : 'Export'}
                        >
                          {r.embargoed ? '!' : isImport ? '↙' : '↗'}
                        </span>
                        <MiniFlagSwatch countryId={partnerId} bookmark={bookmark} />
                        <span className="lens-partner-name">{partnerName}</span>
                        {r.embargoed && <span className="lens-blocked-tag">Blocked</span>}
                      </div>
                    </div>
                  </div>
                </NestedTooltip>
                <button
                  type="button"
                  className="lens-action-btn is-cancel"
                  onClick={() => cancelRoute(r.routeId)}
                  title={`Cancel ${goodName} route`}
                  aria-label={`Cancel ${goodName} route with ${partnerName}`}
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
