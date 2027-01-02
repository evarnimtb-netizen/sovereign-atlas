import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { ASIA_POLITY_BY_KEY } from '../data/asiaPolities.ts';
import { WORLD_POLITY_BY_KEY } from '../data/worldPolities.ts';
import { getRegimeFlagSpec, type FlagSpec } from '../data/flags.ts';
import { GOODS } from '../data/goods.ts';
import { getBookmarkCountries } from '../data/scenario1836.ts';
import { CommandOpcode, DiplomaticKind } from '../types/commands.ts';
import {
  fmtCompact,
  fmtMoney,
  fmtPct,
  fmtSignedMoney,
  openEntityRef,
  openGoodDetail,
  pushToast,
  recordAgreementLocal,
  sendCommand,
  useStoreSlice,
} from '../store/gameStore.ts';
import { GoodIcon, UiIcon, type UiIconName } from './icons/index.tsx';
import { EmptyActionState, PriceHeatBar } from './primitives/index.ts';
import { NestedTooltip } from './NestedTooltip.tsx';
import { Sparkline } from './Sparkline.tsx';

function MiniPartnerFlag({ spec, width = 22, height = 14 }: { spec: FlagSpec; width?: number; height?: number }) {
  const [c0, c1, c2] = spec.colors;
  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 30 20"
      className="market-mini-flag"
      aria-hidden="true"
    >
      {spec.pattern === 'h-bicolor' ? (
        <>
          <rect x={0} y={0} width={30} height={10} fill={c0} />
          <rect x={0} y={10} width={30} height={10} fill={c1} />
        </>
      ) : spec.pattern === 'v-bicolor' ? (
        <>
          <rect x={0} y={0} width={15} height={20} fill={c0} />
          <rect x={15} y={0} width={15} height={20} fill={c1} />
        </>
      ) : spec.pattern === 'h-tricolor' || spec.pattern === 'fess' ? (
        <>
          <rect x={0} y={0} width={30} height={6.7} fill={c0} />
          <rect x={0} y={6.7} width={30} height={6.7} fill={c1} />
          <rect x={0} y={13.3} width={30} height={6.7} fill={c2} />
        </>
      ) : spec.pattern === 'v-tricolor' ? (
        <>
          <rect x={0} y={0} width={10} height={20} fill={c0} />
          <rect x={10} y={0} width={10} height={20} fill={c1} />
          <rect x={20} y={0} width={10} height={20} fill={c2} />
        </>
      ) : spec.pattern === 'cross' || spec.pattern === 'greek-cross' ? (
        <>
          <rect x={0} y={0} width={30} height={20} fill={c0} />
          <rect x={12.5} y={0} width={5} height={20} fill={c1} />
          <rect x={0} y={7.5} width={30} height={5} fill={c1} />
        </>
      ) : spec.pattern === 'nordic-cross' ? (
        <>
          <rect x={0} y={0} width={30} height={20} fill={c0} />
          <rect x={9} y={0} width={4.2} height={20} fill={c1} />
          <rect x={0} y={7.9} width={30} height={4.2} fill={c1} />
        </>
      ) : spec.pattern === 'saltire' || spec.pattern === 'union-jack' ? (
        <>
          <rect x={0} y={0} width={30} height={20} fill={c0} />
          <path d="M0,0 L30,20 M30,0 L0,20" stroke={c1} strokeWidth={3.6} />
          {spec.pattern === 'union-jack' && (
            <>
              <rect x={12.5} y={0} width={5} height={20} fill="#f4efe4" />
              <rect x={0} y={7.5} width={30} height={5} fill="#f4efe4" />
              <rect x={13.5} y={0} width={3} height={20} fill={c2} />
              <rect x={0} y={8.5} width={30} height={3} fill={c2} />
            </>
          )}
        </>
      ) : (
        <rect x={0} y={0} width={30} height={20} fill={c0} />
      )}
      {spec.emblem === 'fleur_de_lis_field' ? (
        <g fill={spec.emblemColor}>
          <circle cx={9} cy={6.5} r={1.8} />
          <circle cx={21} cy={6.5} r={1.8} />
          <circle cx={15} cy={13.5} r={1.8} />
        </g>
      ) : spec.emblem !== 'none' ? (
        <circle cx={15} cy={10} r={3.1} fill={spec.emblemColor} opacity={0.92} />
      ) : null}
      <rect x={0.5} y={0.5} width={29} height={19} fill="none" stroke="rgba(34,22,12,0.55)" strokeWidth={1} />
    </svg>
  );
}

interface TariffStanceDef {
  id: 'sub_high' | 'sub_low' | 'export' | 'rev' | 'mod' | 'neutral' | 'protect' | 'prohibit';
  lvl: number;
  icon: UiIconName;
  short: string;
  title: string;
  impact: string;
  cls: string;
  isSubsidy: boolean;
}

const TARIFF_STANCES: readonly TariffStanceDef[] = [
  {
    id: 'sub_high',
    lvl: -0.25,
    icon: 'treasury',
    short: 'Sub −25%',
    title: 'Heavy Subsidy / Bounty (−25%)',
    impact: 'State subsidy/bounty · Lowers price & boosts flow · Costs Treasury',
    cls: 'tariff-subsidy-high',
    isSubsidy: true,
  },
  {
    id: 'sub_low',
    lvl: -0.1,
    icon: 'wage',
    short: 'Sub −10%',
    title: 'Light Subsidy / Bounty (−10%)',
    impact: 'Mild state support · Eases shortages or promotes exports',
    cls: 'tariff-subsidy-low',
    isSubsidy: true,
  },
  {
    id: 'export',
    lvl: 0.0,
    icon: 'trade',
    short: 'Free 0%',
    title: 'Free Trade (0%)',
    impact: 'Zero border duty · Lowest consumer prices · Peak flow',
    cls: 'tariff-free',
    isSubsidy: false,
  },
  {
    id: 'rev',
    lvl: 0.05,
    icon: 'trade',
    short: 'Rev 5%',
    title: 'Revenue Duty (5% · Cobden-Chevalier)',
    impact: 'Post-1846 light fiscal duty · Minimal trade distortion',
    cls: 'tariff-free',
    isSubsidy: false,
  },
  {
    id: 'mod',
    lvl: 0.15,
    icon: 'legitimacy',
    short: 'Mod 15%',
    title: 'Moderate Tariff (15% · Zollverein)',
    impact: 'Balanced customs revenue · Steady cross-border trade',
    cls: 'tariff-neutral',
    isSubsidy: false,
  },
  {
    id: 'protect',
    lvl: 0.25,
    icon: 'control',
    short: 'Prot 25%',
    title: 'Protective Tariff (25% · Méline / Bismarck)',
    impact: 'Shields domestic workshops & farms · Raises prices',
    cls: 'tariff-protect',
    isSubsidy: false,
  },
  {
    id: 'prohibit',
    lvl: 0.5,
    icon: 'lock',
    short: 'Wall 50%',
    title: 'Prohibitive Wall (50% · McKinley / Smoot-Hawley)',
    impact: 'Heavy mercantilist barrier · High revenue per unit, cuts volume sharply',
    cls: 'tariff-protect',
    isSubsidy: false,
  },
];

const BULK_STANCES: readonly TariffStanceDef[] = [
  TARIFF_STANCES[0], // Sub -25%
  TARIFF_STANCES[2], // Free 0%
  TARIFF_STANCES[4], // Mod 15%
  TARIFF_STANCES[5], // Prot 25%
  TARIFF_STANCES[6], // Wall 50%
];

function resolveTariffStance(tariffLvl: number): TariffStanceDef {
  if (tariffLvl <= -0.18) return TARIFF_STANCES[0];
  if (tariffLvl < -0.02) return TARIFF_STANCES[1];
  if (tariffLvl <= 0.02) return TARIFF_STANCES[2];
  if (tariffLvl <= 0.09) return TARIFF_STANCES[3];
  if (tariffLvl <= 0.20) return TARIFF_STANCES[4];
  if (tariffLvl <= 0.36) return TARIFF_STANCES[5];
  return TARIFF_STANCES[6];
}

/** Exact 1:1 mirror of `budget.rs::good_subsidy_expense` (FISCAL_SCALE = 0.50). */
function estimateSubsidyWeeklyCost(
  basePrice: number,
  supply: number,
  imported: number,
  exported: number,
  lvl: number,
  mode: 'import' | 'export',
): number {
  if (lvl >= 0) return 0;
  const sub = Math.min(0.3, Math.abs(lvl));
  if (mode === 'export') {
    return Math.max(0, Math.round(exported * basePrice * sub * 0.5 * 0.45));
  }
  const baseVal = (Math.max(0, supply) * 0.35 + Math.max(0, imported) * 0.85) * basePrice;
  return Math.max(0, Math.round(baseVal * sub * 0.5 * 0.28));
}

const GOOD_CATEGORIES: readonly { id: number; label: string; icon: UiIconName }[] = [
  { id: 255, label: 'All', icon: 'globe' },
  { id: 0, label: 'Staples', icon: 'supply' },
  { id: 1, label: 'Agrarian', icon: 'sol' },
  { id: 2, label: 'Industrial', icon: 'construction' },
  { id: 3, label: 'Manufactured', icon: 'gdp' },
  { id: 4, label: 'Military', icon: 'war' },
];

/** Category mapping backed by the 68-good catalog (with row override when present). */
function goodCategoryOf(goodId: number, rowCat?: number): number {
  if (typeof rowCat === 'number') return rowCat;
  return GOODS[goodId]?.category ?? 3;
}

/** Era gate for anachronistic modern goods (Oil, Electricity, Rubber, etc.) in 1667. */
function isGoodEraUnlocked(goodId: number, techLevel: number, rowActive?: boolean): boolean {
  if (typeof rowActive === 'boolean') return rowActive;
  const def = GOODS[goodId];
  if (def && typeof def.unlockTech === 'number') {
    return techLevel >= def.unlockTech;
  }
  if (goodId === 5) return techLevel >= 4; // Crude Oil
  if (goodId === 9) return techLevel >= 5; // Electricity
  return true;
}

type TreatyFilter = 'top' | 'neighbors' | 'great';

export const TradePanel = memo(function TradePanel() {
  const market = useStoreSlice((s) => s.marketView);
  const priceHistory = useStoreSlice((s) => s.priceHistory);
  const playerCountryId = useStoreSlice((s) => s.playerCountryId);
  const techLevel = useStoreSlice((s) => s.snapshot?.country.techLevel ?? 0);
  const countrySnap = useStoreSlice((s) => s.snapshot?.country ?? null);
  const isCmdEcon = countrySnap?.isCommandEconomy ?? (countrySnap?.laws[2] === 4);
  const isAutarky = countrySnap?.isAutarky ?? (isCmdEcon && countrySnap?.laws[3] === 0);
  const fxRes = countrySnap?.fxReserve ?? 0;
  const fxNet = countrySnap?.fxWeeklyNet ?? 0;
  const bookmark = useStoreSlice((s) => s.bookmark);
  const agreements = useStoreSlice((s) => s.prefs.agreements);
  const diplomacyView = useStoreSlice((s) => s.diplomacyView);
  const ledger = useStoreSlice((s) => s.ledgerView);
  const graph = useStoreSlice((s) => s.graph);
  const owners = useStoreSlice((s) => s.mapBuffers?.stateOwners ?? null);
  const countries = getBookmarkCountries(bookmark);

  const [partnerId, setPartnerId] = useState<number>(playerCountryId === 2 ? 4 : 2);
  const [goodId, setGoodId] = useState<number>(0);
  const [goodPickerOpen, setGoodPickerOpen] = useState(false);
  const [goodPickerSearch, setGoodPickerSearch] = useState('');
  const [goodPickerCat, setGoodPickerCat] = useState<number>(255);
  const [partnerPickerOpen, setPartnerPickerOpen] = useState(false);
  const [partnerPickerSearch, setPartnerPickerSearch] = useState('');
  const [partnerPickerScope, setPartnerPickerScope] = useState<'all' | 'neighbors' | 'europe' | 'asia' | 'africa' | 'americas' | 'oceania'>('all');
  const goodPickerRef = useRef<HTMLDivElement | null>(null);
  const partnerPickerRef = useRef<HTMLDivElement | null>(null);
  const [direction, setDirection] = useState<'import' | 'export' | 'reexport'>('import');
  const [volume, setVolume] = useState<number>(20);
  const [activeCategory, setActiveCategory] = useState<number>(255);
  const [goodSearch, setGoodSearch] = useState('');
  const [shortagesOnly, setShortagesOnly] = useState(false);
  const [routeScope, setRouteScope] = useState<'mine' | 'world'>('mine');
  const [showAllRoutes, setShowAllRoutes] = useState(false);
  const [lockedRoutes, setLockedRoutes] = useState<Record<number, boolean>>({});

  // Single Tariff & Subsidy Settings Popover state
  const [tariffOpenGoodId, setTariffOpenGoodId] = useState<number | null>(null);
  const [tariffMode, setTariffMode] = useState<'import' | 'export'>('import');
  const tariffPopoverRef = useRef<HTMLDivElement | null>(null);

  // Scalable Commercial Treaties Matrix state
  const [forgeOpen, setForgeOpen] = useState(false);
  const [treatyFilter, setTreatyFilter] = useState<TreatyFilter>('top');
  const [treatySearch, setTreatySearch] = useState('');

  const forgeRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (forgeOpen) {
      forgeRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [forgeOpen]);

  useEffect(() => {
    if (partnerId === playerCountryId) {
      const fallback = countries.find((c) => c.id !== playerCountryId)?.id ?? 0;
      setPartnerId(fallback);
    }
  }, [playerCountryId, partnerId, countries]);

  useEffect(() => {
    if (!goodPickerOpen && !partnerPickerOpen) return;
    const onDown = (e: MouseEvent) => {
      if (goodPickerOpen && goodPickerRef.current && !goodPickerRef.current.contains(e.target as Node)) {
        setGoodPickerOpen(false);
      }
      if (partnerPickerOpen && partnerPickerRef.current && !partnerPickerRef.current.contains(e.target as Node)) {
        setPartnerPickerOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [goodPickerOpen, partnerPickerOpen]);

  useEffect(() => {
    if (tariffOpenGoodId === null) return;
    const onDown = (e: MouseEvent) => {
      if (tariffPopoverRef.current && !tariffPopoverRef.current.contains(e.target as Node)) {
        setTariffOpenGoodId(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        setTariffOpenGoodId(null);
      }
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [tariffOpenGoodId]);

  const gdpByCountry = useMemo(() => {
    const map = new Map<number, number>();
    for (const r of ledger?.countries ?? []) map.set(r.countryId, r.gdp);
    return map;
  }, [ledger]);

  const neighborIds = useMemo(() => {
    const set = new Set<number>();
    if (!graph || !owners) return set;
    for (const e of graph.edges) {
      const ca = owners[e.from];
      const cb = owners[e.to];
      if (ca === playerCountryId && cb !== playerCountryId && cb >= 0) set.add(cb);
      if (cb === playerCountryId && ca !== playerCountryId && ca >= 0) set.add(ca);
    }
    return set;
  }, [graph, owners, playerCountryId]);

  const relationByCountry = useMemo(() => {
    const map = new Map<number, { tradePact: boolean; customsUnion: boolean; embargoed: boolean }>();
    if (diplomacyView && diplomacyView.actorCountryId === playerCountryId) {
      for (const rel of diplomacyView.relations) {
        map.set(rel.countryId, {
          tradePact: rel.tradePact,
          customsUnion: rel.customsUnion,
          embargoed: rel.embargoed,
        });
      }
    }
    return map;
  }, [diplomacyView, playerCountryId]);

  const getTreatyFlags = (otherId: number) => {
    const live = relationByCountry.get(otherId);
    const key = `${Math.min(playerCountryId, otherId)}:${Math.max(playerCountryId, otherId)}`;
    const localSet = agreements[key];
    return {
      hasPact: live ? live.tradePact : (localSet?.has(DiplomaticKind.TradePact) ?? false),
      hasCU: live ? live.customsUnion : (localSet?.has(DiplomaticKind.CustomsUnion) ?? false),
      hasEmb: live ? live.embargoed : (localSet?.has(DiplomaticKind.Embargo) ?? false),
    };
  };

  const activeTreatyEntries = useMemo(() => {
    const list: Array<{
      country: (typeof countries)[number];
      hasPact: boolean;
      hasCU: boolean;
      hasEmb: boolean;
    }> = [];
    for (const c of countries) {
      if (c.id === playerCountryId) continue;
      const { hasPact, hasCU, hasEmb } = getTreatyFlags(c.id);
      if (hasPact || hasCU || hasEmb) {
        list.push({ country: c, hasPact, hasCU, hasEmb });
      }
    }
    return list;
  }, [countries, playerCountryId, agreements, relationByCountry]);

  const treatyCandidates = useMemo(() => {
    const q = treatySearch.trim().toLowerCase();
    const others = countries
      .filter((c) => c.id !== playerCountryId)
      .sort((a, b) => (gdpByCountry.get(b.id) ?? 0) - (gdpByCountry.get(a.id) ?? 0));

    if (q) {
      return others.filter(
        (c) => c.name.toLowerCase().includes(q) || c.shortName.toLowerCase().includes(q),
      );
    }
    if (treatyFilter === 'neighbors') {
      const nb = others.filter((c) => neighborIds.has(c.id));
      return nb.length > 0 ? nb : others.slice(0, 8);
    }
    if (treatyFilter === 'great') {
      return others.slice(0, 8);
    }
    return others.slice(0, 10);
  }, [countries, playerCountryId, gdpByCountry, neighborIds, treatyFilter, treatySearch]);

  const activeTradeGoods = useMemo(() => {
    return GOODS.filter((g) => {
      const row = market?.goods.find((m) => m.goodId === g.id);
      const ext = row as unknown as { active?: boolean } | undefined;
      return isGoodEraUnlocked(g.id, techLevel, ext?.active);
    });
  }, [market, techLevel]);

  const effectiveGoodId = activeTradeGoods.some((g) => g.id === goodId)
    ? goodId
    : (activeTradeGoods[0]?.id ?? 0);

  const selectedGoodDef = GOODS[effectiveGoodId] ?? activeTradeGoods[0];
  const selectedPartner = countries[partnerId] ?? countries.find((c) => c.id !== playerCountryId) ?? countries[0];

  const filteredTradeGoods = useMemo(() => {
    const q = goodPickerSearch.trim().toLowerCase();
    return activeTradeGoods.filter((g) => {
      if (goodPickerCat !== 255 && goodCategoryOf(g.id) !== goodPickerCat) return false;
      if (!q) return true;
      return g.name.toLowerCase().includes(q);
    });
  }, [activeTradeGoods, goodPickerCat, goodPickerSearch]);

  const filteredPartnerCountries = useMemo(() => {
    const q = partnerPickerSearch.trim().toLowerCase();
    return countries.filter((c) => {
      if (c.id === playerCountryId) return false;
      const isAsia = ASIA_POLITY_BY_KEY.has(c.key);
      const wm = WORLD_POLITY_BY_KEY.get(c.key);
      if (partnerPickerScope === 'neighbors' && !neighborIds.has(c.id)) return false;
      if (partnerPickerScope === 'europe' && (isAsia || wm)) return false;
      if (partnerPickerScope === 'asia' && !isAsia) return false;
      if (partnerPickerScope === 'africa' && wm?.continent !== 'africa') return false;
      if (partnerPickerScope === 'americas' && wm?.continent !== 'namerica' && wm?.continent !== 'samerica') return false;
      if (partnerPickerScope === 'oceania' && wm?.continent !== 'oceania') return false;
      if (!q) return true;
      return (
        c.shortName.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q) ||
        c.capitalHubName.toLowerCase().includes(q)
      );
    });
  }, [countries, playerCountryId, neighborIds, partnerPickerScope, partnerPickerSearch]);

  if (!market) {
    return (
      <EmptyActionState
        icon="trade"
        title="Loading National Market"
        hint="Waiting for live commodity prices, tariffs, and trade corridor balances."
      />
    );
  }

  const handleOpenRoute = () => {
    const fromCountryId = direction === 'import' ? partnerId : playerCountryId;
    const toCountryId = direction === 'import' ? playerCountryId : partnerId;
    sendCommand({
      op: CommandOpcode.AddTradeRoute,
      fromCountryId,
      toCountryId,
      goodId: effectiveGoodId,
      volume,
    });
  };

  const toggleAgreement = (otherId: number, kind: DiplomaticKind) => {
    const flags = getTreatyFlags(otherId);
    const has =
      kind === DiplomaticKind.TradePact
        ? flags.hasPact
        : kind === DiplomaticKind.CustomsUnion
          ? flags.hasCU
          : flags.hasEmb;
    recordAgreementLocal(playerCountryId, otherId, kind, !has);
    sendCommand({
      op: has ? CommandOpcode.BreakAgreement : CommandOpcode.CreateAgreement,
      countryA: playerCountryId,
      countryB: otherId,
      kind,
    });
  };

  return (
    <div className="folio-grid-2 market-folio-grid">
      {/* COL 1: Icon-First National Market with 5-Stance Subsidy & Tariff Popover */}
      <div className="folio-col">
        {isCmdEcon && (
          <div className="card cmd-econ-banner">
            <div className="card-title">
              <span className="econ-card-heading">
                <UiIcon name={isAutarky ? 'lock' : 'trade'} size={18} />
                <span>{isAutarky ? 'Closed Autarky' : 'Command Economy · FX Bridge'}</span>
              </span>
              <span className="num badge badge-sage">
                {isAutarky ? 'No Foreign Trade' : `₠${fmtMoney(fxRes)} (${fmtSignedMoney(fxNet, '₠', '/wk')})`}
              </span>
            </div>
            <div className="muted u-fs-sm">
              {isAutarky
                ? 'Foreign routes halted — rely on domestic stock & synthetics.'
                : 'Exports earn FX (₠) for market imports; pacts clear via barter.'}
            </div>
          </div>
        )}
        <div className="stat-grid">
          <NestedTooltip
            className="nt-block"
            content={{
              title: 'Average Market Access',
              value: fmtPct(market.avgMarketAccess),
              category: 'economy',
              description:
                'How tightly your provinces connect to the national market via roads, canals, ports, and railways.',
              rows: [
                {
                  label: 'Effect',
                  value: market.avgMarketAccess >= 0.85 ? 'Full price convergence' : 'Local price isolation',
                  tone: market.avgMarketAccess >= 0.85 ? 'pos' : 'warn',
                },
              ],
              termKeys: ['market_access'],
            }}
          >
            <div className="stat-box market-kpi-box">
              <div className="row-center market-kpi-row">
                <span className="econ-icon-badge-lg econ-badge-info">
                  <UiIcon name="access" size={26} />
                </span>
                <div>
                  <div className="stat-box-label nt-term">Market Access</div>
                  <div className="stat-box-val">{fmtPct(market.avgMarketAccess)}</div>
                  <div className="muted market-kpi-sub">Province link to national prices</div>
                </div>
              </div>
            </div>
          </NestedTooltip>
          <NestedTooltip
            className="nt-block"
            content={{
              title: 'Average Freight Cost',
              value: `£${market.avgShipCost.toFixed(2)}/u`,
              category: 'economy',
              description:
                'Weighted shipping cost per unit of goods along your trade corridors; lower freight boosts export margins.',
              rows: [{ label: 'Reduced by', value: 'Ports, Canals, Railways', tone: 'pos' }],
            }}
          >
            <div className="stat-box market-kpi-box">
              <div className="row-center market-kpi-row">
                <span className="econ-icon-badge-lg econ-badge-brass">
                  <UiIcon name="trade" size={26} />
                </span>
                <div>
                  <div className="stat-box-label nt-term">Freight Cost</div>
                  <div className="stat-box-val">£{market.avgShipCost.toFixed(2)}/u</div>
                  <div className="muted market-kpi-sub">Shipping cost per unit traded</div>
                </div>
              </div>
            </div>
          </NestedTooltip>
        </div>

        <div className="card market-card-overflow">
          <div className="card-title market-card-head">
            <span className="econ-card-heading">
              <span className="econ-icon-badge econ-badge-brass">
                <UiIcon name="legitimacy" size={22} />
              </span>
              <span>National Market</span>
            </span>
            <div className="row-center market-bulk-row">
              <span className="muted market-bulk-label">
                Bulk ({activeCategory === 255 ? 'All' : GOOD_CATEGORIES.find((c) => c.id === activeCategory)?.label}):
              </span>
              {BULK_STANCES.map((st) => (
                <button
                  key={st.id}
                  type="button"
                  className={`pm-pill market-bulk-pill ${st.cls}`}
                  title={`Apply ${st.title} to ${activeCategory === 255 ? 'all active goods' : 'this category'}`}
                  onClick={() => {
                    sendCommand({
                      op: CommandOpcode.SetBulkTariff,
                      countryId: playerCountryId,
                      category: activeCategory,
                      level: st.lvl,
                    });
                    const catLabel =
                      activeCategory === 255
                        ? 'all active goods'
                        : (GOOD_CATEGORIES.find((c) => c.id === activeCategory)?.label ?? 'category');
                    pushToast(`Bulk policy set: ${st.short} (${catLabel})`);
                  }}
                >
                  <UiIcon name={st.icon} size={16} />
                  <span>{st.short}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="subtabs market-cat-tabs">
            {GOOD_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                className={`subtab-btn market-cat-btn ${activeCategory === cat.id ? 'active' : ''}`}
                onClick={() => setActiveCategory(cat.id)}
              >
                <UiIcon name={cat.icon} size={18} />
                <span>{cat.label}</span>
              </button>
            ))}
          </div>

          <div className="market-filter-bar">
            <input
              type="text"
              className="atlas-input market-good-search"
              placeholder="Filter goods…"
              value={goodSearch}
              onChange={(e) => setGoodSearch(e.target.value)}
              aria-label="Filter market goods"
            />
            <button
              type="button"
              className={`btn btn-xs market-shortage-toggle ${shortagesOnly ? 'btn-active' : ''}`}
              aria-pressed={shortagesOnly}
              onClick={() => setShortagesOnly((v) => !v)}
              title="Show only goods priced >15% above baseline"
            >
              Shortages
            </button>
          </div>

          <table className="atlas-table market-table">
            <thead>
              <tr>
                <th className="market-col-good">Good</th>
                <th className="market-col-bal">Bal</th>
                <th className="market-col-price">Price</th>
                <th className="market-col-trend">Trend</th>
                <th className="market-col-tariff">Imp / Exp Duty</th>
              </tr>
            </thead>
            <tbody>
              {market.goods
                .filter((row) => {
                  const ext = row as unknown as { category?: number; active?: boolean };
                  if (!isGoodEraUnlocked(row.goodId, techLevel, ext.active)) return false;
                  if (activeCategory !== 255 && goodCategoryOf(row.goodId, ext.category) !== activeCategory) return false;
                  if (shortagesOnly) {
                    const d = row.basePrice > 0 ? (row.price - row.basePrice) / row.basePrice : 0;
                    if (d <= 0.15) return false;
                  }
                  const q = goodSearch.trim().toLowerCase();
                  if (q) {
                    const name = (GOODS[row.goodId]?.name ?? '').toLowerCase();
                    if (!name.includes(q)) return false;
                  }
                  return true;
                })
                .map((row) => {
                  const def = GOODS[row.goodId];
                  const delta = row.basePrice > 0 ? (row.price - row.basePrice) / row.basePrice : 0;
                  const pillCls =
                    delta > 0.15
                      ? 'badge-terracotta'
                      : delta < -0.15
                        ? 'badge-sage'
                        : 'badge-ochre';
                  const currentStance = resolveTariffStance(row.tariff);
                  const isPopoverOpen = tariffOpenGoodId === row.goodId;

                  return (
                    <tr key={row.goodId}>
                      <td className="market-td-good">
                        <button
                          type="button"
                          className="row-center market-good-btn"
                          onClick={() => openGoodDetail(row.goodId)}
                          title={`Inspect ${def?.name ?? 'Good'}`}
                        >
                          <GoodIcon goodId={row.goodId} size={34} />
                          <span className="nt-term market-good-name">
                            {def?.name ?? `G${row.goodId}`}
                          </span>
                        </button>
                      </td>
                      <td className={`num market-td-bal ${row.balance >= 0 ? 'pos' : 'neg'}`}>
                        {row.balance >= 0 ? '+' : ''}
                        {fmtCompact(row.balance)}
                      </td>
                      <td>
                        <NestedTooltip
                          content={{
                            title: `${def?.name ?? 'Commodity'} Price`,
                            value: `£${row.price.toFixed(1)} (${delta >= 0 ? '+' : ''}${Math.round(delta * 100)}%)`,
                            category: 'economy',
                            description:
                              delta > 0.15
                                ? 'Shortage raises living costs and factory input bills — expand production, import, or subsidize.'
                                : delta < -0.15
                                  ? 'Surplus makes inputs cheap and creates profitable export routes.'
                                  : 'Balanced supply and demand near baseline price.',
                            rows: [
                              { label: 'Base Price', value: `£${row.basePrice.toFixed(1)}`, tone: 'muted' },
                              {
                                label: 'Net Balance',
                                value: `${row.balance >= 0 ? '+' : ''}${fmtCompact(row.balance)}`,
                                tone: row.balance >= 0 ? 'pos' : 'neg',
                              },
                              {
                                label: row.tariff < -0.02 ? 'Active Subsidy' : 'Active Tariff',
                                value: currentStance.short,
                                tone: row.tariff < -0.02 ? 'pos' : 'neutral',
                              },
                            ],
                          }}
                        >
                          <span className={`badge num market-price-pill ${pillCls}`}>
                            {delta >= 0 ? '+' : ''}
                            {Math.round(delta * 100)}%
                          </span>
                        </NestedTooltip>
                      </td>
                      <td>
                        {(() => {
                          const hist = priceHistory[row.goodId] ?? [];
                          const hasTrend =
                            hist.length >= 2 && Math.max(...hist) - Math.min(...hist) > 0.05;
                          return hasTrend ? (
                            <Sparkline
                              data={hist}
                              baseline={row.basePrice}
                              width={52}
                              height={18}
                            />
                          ) : (
                            <PriceHeatBar deltaRatio={delta} />
                          );
                        })()}
                      </td>
                      <td className="market-td-tariff">
                        <div className="tariff-cell-wrap" ref={isPopoverOpen ? tariffPopoverRef : null}>
                          <button
                            type="button"
                            className={`tariff-trigger-btn ${currentStance.cls} ${isPopoverOpen ? 'open' : ''}`}
                            onClick={() =>
                              setTariffOpenGoodId((prev) => (prev === row.goodId ? null : row.goodId))
                            }
                            aria-expanded={isPopoverOpen}
                            aria-haspopup="dialog"
                            title={`Configure ${def?.name ?? 'commodity'} import & export duties or bounties`}
                          >
                            <UiIcon name={currentStance.icon} size={15} />
                            <span className="num">
                              {Math.round(row.tariff * 100)}% / {Math.round((row.exportTariff ?? 0) * 100)}%
                            </span>
                            <UiIcon name="chevron-down" size={12} className="tariff-caret" />
                          </button>

                          {isPopoverOpen && (
                            <div className="tariff-popover" role="dialog" aria-label={`${def?.name ?? 'Good'} Import and Export Duties`}>
                              <div className="tariff-popover-head">
                                <span className="row-center market-popover-head-title">
                                  <GoodIcon goodId={row.goodId} size={26} />
                                  <strong>{def?.name ?? 'Commodity'} Customs</strong>
                                </span>
                                <button
                                  type="button"
                                  className="nt-close-btn"
                                  onClick={() => setTariffOpenGoodId(null)}
                                  aria-label="Close tariff settings"
                                >
                                  <UiIcon name="close" size={13} />
                                </button>
                              </div>
                              <div className="subtabs tariff-mode-tabs">
                                <button
                                  type="button"
                                  className={`subtab-btn ${tariffMode === 'import' ? 'active' : ''}`}
                                  onClick={() => setTariffMode('import')}
                                >
                                  Import Duty ({Math.round(row.tariff * 100)}%)
                                </button>
                                <button
                                  type="button"
                                  className={`subtab-btn ${tariffMode === 'export' ? 'active' : ''}`}
                                  onClick={() => setTariffMode('export')}
                                >
                                  Export / Bounty ({Math.round((row.exportTariff ?? 0) * 100)}%)
                                </button>
                              </div>
                              <div className="col-gap-sm">
                                {TARIFF_STANCES.map((st) => {
                                  const activeVal = tariffMode === 'import' ? row.tariff : (row.exportTariff ?? 0);
                                  const active = resolveTariffStance(activeVal).id === st.id;
                                  const subCost = estimateSubsidyWeeklyCost(
                                    row.basePrice,
                                    row.supply,
                                    row.imported,
                                    row.exported,
                                    st.lvl,
                                    tariffMode,
                                  );
                                  return (
                                    <button
                                      key={st.id}
                                      type="button"
                                      className={`tariff-option-card ${st.cls} ${active ? 'active' : ''}`}
                                      onClick={() => {
                                        sendCommand({
                                          op:
                                            tariffMode === 'import'
                                              ? CommandOpcode.SetTariff
                                              : CommandOpcode.SetExportTariff,
                                          countryId: playerCountryId,
                                          goodId: row.goodId,
                                          level: st.lvl,
                                        });
                                        setTariffOpenGoodId(null);
                                      }}
                                    >
                                      <div className="row-between market-option-head">
                                        <span className="row-center market-option-label">
                                          <UiIcon name={st.icon} size={15} />
                                          <span>{st.title}</span>
                                        </span>
                                        <span className="row-center u-gap-1">
                                          {st.isSubsidy && subCost > 0 && (
                                            <span className="num warn-txt market-option-cost">
                                              ~−£{fmtMoney(subCost)}/w
                                            </span>
                                          )}
                                          {active && <span className="badge badge-brass market-badge-xs">Active</span>}
                                        </span>
                                      </div>
                                      <div className="tariff-option-impact">{st.impact}</div>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      </div>

      {/* COL 2: Trade & Scalable Commercial Treaties */}
      <div className="folio-col">
        {/* Trade Route Manager (Player-first default + era-gated goods) */}
        {(() => {
          const eraRoutes = market.routes.filter((r) => isGoodEraUnlocked(r.goodId, techLevel));
          const myRoutes = eraRoutes.filter(
            (r) => r.fromCountryId === playerCountryId || r.toCountryId === playerCountryId,
          );
          const displayedRoutes = routeScope === 'mine' ? myRoutes : eraRoutes;
          return (
            <div className="card card-brass">
              <div className="card-title">
                <span className="econ-card-heading">
                  <span className="econ-icon-badge econ-badge-brass">
                    <UiIcon name="supply" size={22} />
                  </span>
                  <span>Trade Routes</span>
                </span>
                <div className="row-center u-gap-1">
                  <button
                    type="button"
                    className={`btn btn-xs ${routeScope === 'mine' ? 'btn-active' : ''}`}
                    onClick={() => setRouteScope('mine')}
                  >
                    My Routes ({myRoutes.length})
                  </button>
                  <button
                    type="button"
                    className={`btn btn-xs ${routeScope === 'world' ? 'btn-active' : ''}`}
                    onClick={() => setRouteScope('world')}
                  >
                    World ({eraRoutes.length})
                  </button>
                </div>
              </div>

              <div className="col-gap-sm">
                <div className="row-between market-route-form-row">
                  <select
                    className="atlas-select market-select-dir"
                    value={direction}
                    onChange={(e) =>
                      setDirection(e.target.value as 'import' | 'export' | 'reexport')
                    }
                  >
                    <option value="import">Import</option>
                    <option value="export">Export</option>
                    <option value="reexport">Re-Export</option>
                  </select>
                  <div ref={goodPickerRef} className="market-select-good war-picker-anchor">
                    <button
                      type="button"
                      className="atlas-select atlas-picker-trigger u-full-w"
                      aria-label="Select trade good"
                      aria-expanded={goodPickerOpen}
                      onClick={() => {
                        setGoodPickerOpen((v) => !v);
                        setPartnerPickerOpen(false);
                      }}
                    >
                      <GoodIcon goodId={effectiveGoodId} size={18} />
                      <span className="u-trunc">{selectedGoodDef?.name ?? 'Select Good'}</span>
                      <UiIcon name="chevron-down" size={12} />
                    </button>
                    {goodPickerOpen && (
                      <div className="card atlas-picker-popover" role="listbox" aria-label="Trade goods">
                        <input
                          type="text"
                          className="atlas-input atlas-picker-search"
                          placeholder="Search commodity…"
                          value={goodPickerSearch}
                          onChange={(e) => setGoodPickerSearch(e.target.value)}
                          autoFocus
                        />
                        <div className="atlas-picker-tabs">
                          {GOOD_CATEGORIES.map((cat) => (
                            <button
                              key={cat.id}
                              type="button"
                              className={`btn btn-xs ${goodPickerCat === cat.id ? 'btn-active' : ''}`}
                              onClick={() => setGoodPickerCat(cat.id)}
                            >
                              {cat.label}
                            </button>
                          ))}
                        </div>
                        <div className="atlas-picker-list">
                          {filteredTradeGoods.length === 0 ? (
                            <div className="muted u-fs-xs atlas-picker-empty">No matching goods</div>
                          ) : (
                            filteredTradeGoods.map((g) => {
                              const row = market.goods.find((m) => m.goodId === g.id);
                              const pct =
                                row && row.basePrice > 0
                                  ? Math.round(((row.price - row.basePrice) / row.basePrice) * 100)
                                  : 0;
                              return (
                                <button
                                  key={g.id}
                                  type="button"
                                  role="option"
                                  aria-selected={g.id === effectiveGoodId}
                                  className={`atlas-picker-item ${g.id === effectiveGoodId ? 'is-selected' : ''}`}
                                  onClick={() => {
                                    setGoodId(g.id);
                                    setGoodPickerOpen(false);
                                  }}
                                >
                                  <GoodIcon goodId={g.id} size={18} />
                                  <span className="u-trunc">{g.name}</span>
                                  <span className={`num u-fs-xs ${pct > 15 ? 'neg' : pct < -15 ? 'pos' : 'muted'}`}>
                                    {pct >= 0 ? `+${pct}%` : `${pct}%`}
                                  </span>
                                </button>
                              );
                            })
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <div className="row-between market-route-form-row">
                  <div ref={partnerPickerRef} className="market-select-partner war-picker-anchor">
                    <button
                      type="button"
                      className="atlas-select atlas-picker-trigger u-full-w"
                      aria-label="Select trade partner"
                      aria-expanded={partnerPickerOpen}
                      onClick={() => {
                        setPartnerPickerOpen((v) => !v);
                        setGoodPickerOpen(false);
                      }}
                    >
                      {selectedPartner && (
                        <MiniPartnerFlag
                          spec={getRegimeFlagSpec(selectedPartner.key, selectedPartner.laws[0], bookmark, selectedPartner.laws[2])}
                          width={18}
                          height={12}
                        />
                      )}
                      <span className="u-trunc">{selectedPartner?.shortName ?? 'Select Partner'}</span>
                      <UiIcon name="chevron-down" size={12} />
                    </button>
                    {partnerPickerOpen && (
                      <div className="card atlas-picker-popover" role="listbox" aria-label="Trade partners">
                        <input
                          type="text"
                          className="atlas-input atlas-picker-search"
                          placeholder="Search partner or capital…"
                          value={partnerPickerSearch}
                          onChange={(e) => setPartnerPickerSearch(e.target.value)}
                          autoFocus
                        />
                        <div className="atlas-picker-tabs">
                          {(
                            [
                              ['all', 'All'],
                              ['neighbors', 'Neighbors'],
                              ['europe', 'Europe'],
                              ['asia', 'Asia'],
                              ['africa', 'Africa'],
                              ['americas', 'Americas'],
                              ['oceania', 'Oceania'],
                            ] as const
                          ).map(([id, label]) => (
                            <button
                              key={id}
                              type="button"
                              className={`btn btn-xs ${partnerPickerScope === id ? 'btn-active' : ''}`}
                              onClick={() => setPartnerPickerScope(id)}
                            >
                              {label}
                            </button>
                          ))}
                        </div>
                        <div className="atlas-picker-list">
                          {filteredPartnerCountries.length === 0 ? (
                            <div className="muted u-fs-xs atlas-picker-empty">No matching partners</div>
                          ) : (
                            filteredPartnerCountries.map((c) => (
                              <button
                                key={c.id}
                                type="button"
                                role="option"
                                aria-selected={c.id === partnerId}
                                className={`atlas-picker-item ${c.id === partnerId ? 'is-selected' : ''}`}
                                onClick={() => {
                                  setPartnerId(c.id);
                                  setPartnerPickerOpen(false);
                                }}
                              >
                                <MiniPartnerFlag
                                  spec={getRegimeFlagSpec(c.key, c.laws[0], bookmark, c.laws[2])}
                                  width={18}
                                  height={12}
                                />
                                <span className="u-trunc">{c.shortName}</span>
                                <span className="muted u-fs-xs u-trunc">{c.capitalHubName}</span>
                              </button>
                            ))
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                  <label className="row-center muted market-qty-label">
                    <span>Qty</span>
                    <input
                      type="number"
                      min={5}
                      max={200}
                      step={5}
                      value={volume}
                      onChange={(e) => setVolume(Math.max(5, Number(e.target.value) || 10))}
                      className="atlas-input num market-qty-input"
                      title="Route shipment volume (units per week)"
                    />
                  </label>
                  <button
                    type="button"
                    className="btn btn-primary u-row u-gap-1"
                    disabled={isAutarky}
                    title={isAutarky ? 'Halted under Autarky (Isolationism)' : 'Open trade route'}
                    onClick={handleOpenRoute}
                  >
                    <UiIcon name="trade" size={16} />
                    <span>Open</span>
                  </button>
                </div>
              </div>

              {displayedRoutes.length === 0 ? (
                <div className="muted market-routes-empty">
                  No active routes for your realm yet — select a good, partner &amp; Qty above and click <strong>Open</strong>.
                </div>
              ) : (
                <div className="col-gap-sm market-routes-list">
                  {(showAllRoutes ? displayedRoutes : displayedRoutes.slice(0, 14)).map((r) => {
                    const fromSeed = countries[r.fromCountryId];
                    const toSeed = countries[r.toCountryId];
                    const from = fromSeed?.shortName ?? `C${r.fromCountryId}`;
                    const to = toSeed?.shortName ?? `C${r.toCountryId}`;
                    const fromFlag = fromSeed
                      ? getRegimeFlagSpec(fromSeed.key, fromSeed.laws[0], bookmark, fromSeed.laws[2])
                      : null;
                    const toFlag = toSeed
                      ? getRegimeFlagSpec(toSeed.key, toSeed.laws[0], bookmark, toSeed.laws[2])
                      : null;
                    const good = GOODS[r.goodId]?.name ?? `G${r.goodId}`;
                    const isMine =
                      r.fromCountryId === playerCountryId || r.toCountryId === playerCountryId;
                    return (
                      <div key={r.routeId} className="building-card">
                        <div className="row-between">
                          <div className="market-route-flow">
                            <span className="market-route-corridor">
                              <button
                                type="button"
                                className="entity-link market-route-nation"
                                onClick={() => openEntityRef({ kind: 'country', countryId: r.fromCountryId })}
                                title={`Exporter: ${from}`}
                              >
                                {fromFlag && <MiniPartnerFlag spec={fromFlag} width={28} height={19} />}
                                <span>{from}</span>
                              </button>
                              <UiIcon name="chevron-right" size={16} tone="muted" />
                              <button
                                type="button"
                                className="entity-link market-route-good-link u-row u-gap-1"
                                onClick={() => openGoodDetail(r.goodId)}
                                title={`Inspect ${good}`}
                              >
                                <GoodIcon goodId={r.goodId} size={28} />
                                <span>{good}</span>
                              </button>
                              <UiIcon name="chevron-right" size={16} tone="muted" />
                              <button
                                type="button"
                                className="entity-link market-route-nation"
                                onClick={() => openEntityRef({ kind: 'country', countryId: r.toCountryId })}
                                title={`Importer: ${to}`}
                              >
                                {toFlag && <MiniPartnerFlag spec={toFlag} width={28} height={19} />}
                                <span>{to}</span>
                              </button>
                            </span>
                          </div>
                          {isMine ? (
                            <div className="row-center market-route-actions">
                              <button
                                type="button"
                                className={`btn btn-xs u-row u-gap-1 ${lockedRoutes[r.routeId] ? 'btn-active' : ''}`}
                                title={lockedRoutes[r.routeId] ? 'Route locked from AI Minister changes' : 'Lock route from AI Minister'}
                                onClick={() => {
                                  const next = !lockedRoutes[r.routeId];
                                  setLockedRoutes((prev) => ({ ...prev, [r.routeId]: next }));
                                  sendCommand({
                                    op: 38 as CommandOpcode,
                                    countryId: playerCountryId,
                                    routeId: r.routeId,
                                    locked: next,
                                  } as unknown as Parameters<typeof sendCommand>[0]);
                                }}
                              >
                                <UiIcon name={lockedRoutes[r.routeId] ? 'lock' : 'unlock'} size={13} />
                                <span>{lockedRoutes[r.routeId] ? 'Locked' : 'Lock'}</span>
                              </button>
                              <button
                                type="button"
                                className="btn btn-xs btn-danger"
                                title="Cancel trade route"
                                aria-label={`Cancel ${good} route`}
                                onClick={() =>
                                  sendCommand({
                                    op: CommandOpcode.CancelTradeRoute,
                                    routeId: r.routeId,
                                  })
                                }
                              >
                                <UiIcon name="close" size={13} />
                              </button>
                            </div>
                          ) : (
                            <span className="badge market-badge-xs">Foreign</span>
                          )}
                        </div>
                        <div className="row-between muted num market-route-meta">
                          <span>Vol {r.volume.toFixed(1)} u/wk</span>
                          <span className={r.profit >= 0 ? 'pos' : 'neg'}>
                            Profit {fmtSignedMoney(r.profit, '£', '/wk')}
                          </span>
                          <span>
                            {r.tariffPaid < -0.05
                              ? `Subsidy £${fmtMoney(Math.abs(r.tariffPaid))}`
                              : `Duty £${fmtMoney(r.tariffPaid)}`}
                          </span>
                          {r.embargoed && <span className="badge badge-terracotta">Embargoed</span>}
                        </div>
                        {(() => {
                          const ext = r as unknown as {
                            srcPrice?: number;
                            dstPrice?: number;
                            shipCost?: number;
                            unitTariff?: number;
                          };
                          if (ext.srcPrice === undefined || ext.dstPrice === undefined) return null;
                          const ship = ext.shipCost ?? 0;
                          const unitT = ext.unitTariff ?? 0;
                          return (
                            <div className="market-route-margin num muted">
                              <span>Buy £{ext.srcPrice.toFixed(1)} → Sell £{ext.dstPrice.toFixed(1)}</span>
                              <span>Freight −£{ship.toFixed(1)}/u</span>
                              <span>
                                {unitT < -0.02
                                  ? `Subsidy +£${Math.abs(unitT).toFixed(1)}/u`
                                  : `Duty −£${Math.max(0, unitT).toFixed(1)}/u`}
                              </span>
                            </div>
                          );
                        })()}
                      </div>
                    );
                  })}
                  {displayedRoutes.length > 14 && (
                    <button
                      type="button"
                      className="btn btn-xs market-show-all-btn"
                      onClick={() => setShowAllRoutes((v) => !v)}
                    >
                      {showAllRoutes ? 'Show fewer' : `Show all (${displayedRoutes.length})`}
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })()}

        {/* Scalable Commercial Treaties (Active Visual Cards + Categorized Partner Matrix) */}
        <div className="card">
          <div className="card-title">
            <span className="econ-card-heading">
              <span className="econ-icon-badge econ-badge-brass">
                <UiIcon name="decree" size={22} />
              </span>
              <span>Commercial Treaties</span>
            </span>
            <button
              type="button"
              className={`btn btn-xs ${forgeOpen ? 'btn-active' : 'btn-primary'}`}
              onClick={() => setForgeOpen((v) => !v)}
            >
              {forgeOpen ? 'Done' : '+ Forge Treaty'}
            </button>
          </div>

          {/* Active Treaties Visual Card Grid */}
          {activeTreatyEntries.length === 0 ? (
            <div className="muted market-treaty-empty">
              No active commercial treaties. Click <strong>+ Forge Treaty</strong> to negotiate pacts or customs unions.
            </div>
          ) : (
            <div className={`treaty-active-grid ${forgeOpen ? 'market-treaty-grid-open' : ''}`}>
              {activeTreatyEntries.map(({ country: c, hasPact, hasCU, hasEmb }) => {
                const flagSpec = getRegimeFlagSpec(c.key, c.laws[0], bookmark, c.laws[2]);
                return (
                  <div key={c.id} className="treaty-active-card">
                    <div className="row-between market-treaty-row">
                      <div className="row-center market-treaty-row u-min-w-0">
                        <MiniPartnerFlag spec={flagSpec} width={28} height={19} />
                        <button
                          type="button"
                          className="entity-link market-treaty-name"
                          onClick={() => openEntityRef({ kind: 'country', countryId: c.id })}
                        >
                          {c.shortName}
                        </button>
                      </div>
                    </div>
                    <div className="badge-row market-treaty-badges">
                      {hasPact && (
                        <button
                          type="button"
                          className="badge badge-sage market-treaty-pill"
                          title="Click to cancel Trade Pact (0% bilateral tariffs)"
                          onClick={() => toggleAgreement(c.id, DiplomaticKind.TradePact)}
                        >
                          <UiIcon name="trade-pact" size={13} />
                          <span>Trade Pact</span>
                          <UiIcon name="close" size={11} />
                        </button>
                      )}
                      {hasCU && (
                        <button
                          type="button"
                          className="badge badge-brass market-treaty-pill"
                          title="Click to leave Customs Union (shared market)"
                          onClick={() => toggleAgreement(c.id, DiplomaticKind.CustomsUnion)}
                        >
                          <UiIcon name="customs-union" size={13} />
                          <span>Customs Union</span>
                          <UiIcon name="close" size={11} />
                        </button>
                      )}
                      {hasEmb && (
                        <button
                          type="button"
                          className="badge badge-terracotta market-treaty-pill"
                          title="Click to lift Trade Embargo"
                          onClick={() => toggleAgreement(c.id, DiplomaticKind.Embargo)}
                        >
                          <UiIcon name="embargo" size={13} />
                          <span>Embargo</span>
                          <UiIcon name="close" size={11} />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Intelligent Searchable Partner Matrix (Scales to 28 or 200+ Countries!) */}
          {forgeOpen && (
            <div ref={forgeRef} className="treaty-matrix-drawer">
              <div className="subtabs market-treaty-tabs">
                {(
                  [
                    { id: 'top', label: 'Top Partners' },
                    { id: 'neighbors', label: 'Neighbors' },
                    { id: 'great', label: 'Great Powers' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className={`subtab-btn market-treaty-tab-btn ${treatyFilter === t.id ? 'active' : ''}`}
                    onClick={() => setTreatyFilter(t.id)}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <input
                type="text"
                className="atlas-input market-treaty-search"
                placeholder="Search any partner realm…"
                value={treatySearch}
                onChange={(e) => setTreatySearch(e.target.value)}
                aria-label="Search treaty partner"
              />

              <div className="treaty-partner-matrix">
                {treatyCandidates.map((c) => {
                  const { hasPact, hasCU, hasEmb } = getTreatyFlags(c.id);
                  const flagSpec = getRegimeFlagSpec(c.key, c.laws[0], bookmark, c.laws[2]);

                  return (
                    <div key={c.id} className="treaty-partner-tile">
                      <div className="row-center market-treaty-row u-min-w-0">
                        <MiniPartnerFlag spec={flagSpec} width={22} height={15} />
                        <span className="market-treaty-name">{c.shortName}</span>
                      </div>
                      <div className="row-center market-treaty-actions">
                        <button
                          type="button"
                          className={`pm-pill market-treaty-pill-btn ${hasPact ? 'active' : ''}`}
                          title="Trade Pact — waives bilateral tariffs"
                          onClick={() => toggleAgreement(c.id, DiplomaticKind.TradePact)}
                        >
                          Pact
                        </button>
                        <button
                          type="button"
                          className={`pm-pill market-treaty-pill-btn ${hasCU ? 'active' : ''}`}
                          title="Customs Union — merges national markets"
                          onClick={() => toggleAgreement(c.id, DiplomaticKind.CustomsUnion)}
                        >
                          Union
                        </button>
                        <button
                          type="button"
                          className={`btn btn-xs market-treaty-emb-btn ${hasEmb ? 'btn-danger' : ''}`}
                          title="Trade Embargo — halts partner routes"
                          onClick={() => toggleAgreement(c.id, DiplomaticKind.Embargo)}
                        >
                          Emb
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
});
