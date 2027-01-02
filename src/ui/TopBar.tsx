import { memo, useEffect, useRef, useState } from 'react';
import { realmTitleFor } from './realmTitle.ts';
import { CAMP_ARCHETYPES } from '../data/campCatalog.ts';
import { TECH_ERAS } from '../data/politics.ts';
import { getBookmarkCountries } from '../data/scenario1836.ts';
import {
  fmtCompact,
  fmtMoney,
  fmtPct,
  isFullScreenDrawer,
  setActiveDrawer,
  toggleAudioEnabled,
  toggleWorldNewsDrawer,
  useStoreSlice,
} from '../store/gameStore.ts';
import { CountryFlag } from './CountryFlag.tsx';
import { NestedTooltip } from './NestedTooltip.tsx';
import { TimeTelegraph } from './TimeTelegraph.tsx';
import { UiIcon } from './icons/index.tsx';
import {
  badMetricTone,
  evaluateTreasuryStatus,
  goodMetricDeltaTone,
  goodMetricTone,
  toneDeltaClass,
} from './semanticTone.ts';
import type { AtlasSkinId } from './skinResolver.ts';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const ERA_TITLES: readonly string[] = [
  'Age of Absolutism',
  'Enlightenment',
  'Early Steam',
  'Rail & Steel',
  'Bessemer Age',
  'Electrification',
  'Modern Era',
];

interface TopBarHistory {
  lastWeek: number;
  treasury: number[];
  gdp: number[];
  legitimacy: number[];
  population: number[];
  sol: number[];
  literacy: number[];
}

const MAX_HIST_POINTS = 36;

function toLegPct(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(100, Math.round(v <= 1.001 ? v * 100 : v)));
}

function pushSeries(arr: number[], value: number) {
  arr.push(value);
  if (arr.length > MAX_HIST_POINTS) arr.shift();
}

function fmtSignedCash(val: number, symbol = '£', suffix = '/wk'): string {
  const rounded = Math.round(val);
  const sign = rounded < 0 ? '−' : rounded > 0 ? '+' : '';
  return `${sign}${symbol}${fmtMoney(Math.abs(val))}${suffix}`;
}

const OrnateMenuEmblem = ({ activeSkin }: { activeSkin: AtlasSkinId }) => (
  <svg width={34} height={34} viewBox="0 0 36 36" fill="none" aria-hidden="true">
    {/* Sculpted Outer Bezel & Corner Rivets */}
    <circle
      cx={18}
      cy={18}
      r={16}
      fill="var(--mm-body)"
      stroke="var(--mm-rim-hi)"
      strokeWidth={1.6}
    />
    <circle
      cx={18}
      cy={18}
      r={12.8}
      fill="none"
      stroke="var(--mm-fillet)"
      strokeWidth={0.9}
      strokeDasharray={activeSkin === 'vanguard-steel' ? '3 1.5' : '2 2'}
    />
    {/* 4 Cardinal Brass/Steel Rivet Studs */}
    <g fill="var(--mm-rivet)">
      <circle cx={18} cy={3.4} r={1.15} />
      <circle cx={18} cy={32.6} r={1.15} />
      <circle cx={3.4} cy={18} r={1.15} />
      <circle cx={32.6} cy={18} r={1.15} />
    </g>
    {/* Inner Engraved Gear-Crown Settings Emblem */}
    <g
      stroke="var(--mm-icon)"
      strokeWidth={1.45}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx={18} cy={18} r={4.2} />
      <circle cx={18} cy={18} r={1.3} fill="var(--mm-icon)" stroke="none" />
      <path d="M18 10.6v2.2M18 23.2v2.2M10.6 18h2.2M23.2 18h2.2M12.8 12.8l1.6 1.6M21.6 21.6l1.6 1.6M23.2 12.8l-1.6 1.6M14.4 21.6l-1.6 1.6" />
    </g>
  </svg>
);

const HINT_KEY = 'sa_inspect_hint_seen';

interface TopBarProps {
  activeSkin: AtlasSkinId;
  flagForm: 'banner' | 'flag';
  onOpenMenu: () => void;
  onOpenMinisters: () => void;
}

export const TopBar = memo(function TopBar({
  activeSkin,
  flagForm,
  onOpenMenu,
  onOpenMinisters,
}: TopBarProps) {
  const [showHint, setShowHint] = useState<boolean>(() => {
    try {
      return localStorage.getItem(HINT_KEY) !== '1';
    } catch {
      return false;
    }
  });
  useEffect(() => {
    if (!showHint) return;
    const dismiss = () => {
      setShowHint(false);
      try {
        localStorage.setItem(HINT_KEY, '1');
      } catch {
        /* ignore */
      }
    };
    const t = window.setTimeout(dismiss, 12000);
    const onAux = (e: MouseEvent) => {
      if (e.button === 1 || e.button === 2) dismiss();
    };
    window.addEventListener('mousedown', onAux);
    window.addEventListener('contextmenu', dismiss);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('mousedown', onAux);
      window.removeEventListener('contextmenu', dismiss);
    };
  }, [showHint]);
  const autoMask = useStoreSlice((s) => s.aiAutoMask);
  const activeDrawer = useStoreSlice((s) => s.activeDrawer);
  const activeLens = useStoreSlice((s) => s.activeLens);
  const hasFullScreenFolio = useStoreSlice((s) => isFullScreenDrawer(s.activeDrawer));
  const audioEnabled = useStoreSlice((s) => s.audioEnabled);
  const worldNewsOpen = useStoreSlice((s) => s.worldNewsOpen);
  const worldNewsUnread = useStoreSlice((s) => s.worldNewsUnread);
  const activeCamp = useStoreSlice(
    (s) => s.camps.find((c) => c.countryId === s.playerCountryId) ?? null,
  );
  const isPlayingCamp = activeCamp !== null;
  const autoCount = [0, 1, 2, 3, 4, 5, 6].filter((i) => (autoMask & (1 << i)) !== 0).length;
  const historyMapRef = useRef<Map<string, TopBarHistory>>(new Map());

  const clock = useStoreSlice((s) => s.clock);
  const country = useStoreSlice((s) => s.snapshot?.country ?? null);
  const ledgerHistory = useStoreSlice((s) => s.ledgerView?.playerHistory ?? null);
  const playerCountryId = useStoreSlice((s) => s.playerCountryId);
  const bookmark = useStoreSlice((s) => s.bookmark);

  const countries = getBookmarkCountries(bookmark);
  const seed = countries[playerCountryId] ?? countries[0];
  const govLaw = country?.laws[0] ?? seed.laws[0];
  const econLaw = country?.laws[2] ?? seed.laws[2];
  const isRepublic = govLaw >= 3;
  const realmTitle = activeCamp
    ? {
        fullTitle: activeCamp.name,
        governmentLabel: `${CAMP_ARCHETYPES[activeCamp.archetype]?.name ?? 'Landless Camp'} · Mobile`,
      }
    : realmTitleFor(
        seed.name,
        govLaw,
        false,
        govLaw === 3,
        econLaw === 4,
      );
  const headerClickDrawer = activeCamp ? 'camp' : 'politics';
  const headerFlagId = activeCamp
    ? activeCamp.exiledFromCountryId >= 0
      ? activeCamp.exiledFromCountryId
      : activeCamp.originCountryId >= 0
        ? activeCamp.originCountryId
        : seed.id
    : seed.id;

  // Maintain rolling live history series per (bookmark, countryId) for pinnable sparkline charts
  const histKey = `${bookmark}:${playerCountryId}`;
  let hist = historyMapRef.current.get(histKey);
  if (country) {
    if (!hist) {
      hist = {
        lastWeek: clock.totalWeeks,
        treasury: [seed.treasury, country.treasury],
        gdp: [country.gdp, country.gdp],
        legitimacy: [toLegPct(country.legitimacy), toLegPct(country.legitimacy)],
        population: [country.population, country.population],
        sol: [country.sol, country.sol],
        literacy: [country.literacy * 100, country.literacy * 100],
      };
      historyMapRef.current.set(histKey, hist);
    } else if (clock.totalWeeks !== hist.lastWeek) {
      hist.lastWeek = clock.totalWeeks;
      pushSeries(hist.treasury, country.treasury);
      pushSeries(hist.gdp, country.gdp);
      pushSeries(hist.legitimacy, toLegPct(country.legitimacy));
      pushSeries(hist.population, country.population);
      pushSeries(hist.sol, country.sol);
      pushSeries(hist.literacy, country.literacy * 100);
    }
  }

  const treasurySeries =
    hist && hist.treasury.length >= 2
      ? hist.treasury
      : ledgerHistory && ledgerHistory.length >= 2
        ? ledgerHistory.map((p) => p.treasury)
        : [seed.treasury, country?.treasury ?? seed.treasury];

  const gdpSeries =
    hist && hist.gdp.length >= 2
      ? hist.gdp
      : ledgerHistory && ledgerHistory.length >= 2
        ? ledgerHistory.map((p) => p.gdp)
        : [country?.gdp ?? 1000, country?.gdp ?? 1000];

  const popSeries =
    hist && hist.population.length >= 2
      ? hist.population
      : ledgerHistory && ledgerHistory.length >= 2
        ? ledgerHistory.map((p) => p.population)
        : [country?.population ?? 1000, country?.population ?? 1000];

  const solSeries =
    hist && hist.sol.length >= 2
      ? hist.sol
      : ledgerHistory && ledgerHistory.length >= 2
        ? ledgerHistory.map((p) => p.sol)
        : [country?.sol ?? 10, country?.sol ?? 10];

  const legPct = toLegPct(country?.legitimacy ?? 0);
  const legSeries = hist?.legitimacy ?? [legPct, legPct];
  const litSeries = hist?.literacy ?? [(country?.literacy ?? 0.2) * 100, (country?.literacy ?? 0.2) * 100];

  const debtPct = country ? Math.min(1, country.debt / Math.max(1, country.creditLimit)) : 0;
  const reserveCap = Math.max(
    5_000,
    country?.goldReserveCap ?? (country?.creditLimit ?? 10_000) * 0.45,
  );
  const reservePct = country ? Math.min(1, Math.max(0, country.treasury) / reserveCap) : 0;
  const reserveOverflow = country ? country.treasury >= reserveCap * 0.999 : false;
  const techEra = TECH_ERAS[country?.techLevel ?? 0] ?? TECH_ERAS[0];
  const dateLabel = `${String(clock.day).padStart(2, '0')} ${MONTHS[(clock.month - 1) % 12] ?? 'Jan'} ${clock.year}`;

  const treasuryStatus = evaluateTreasuryStatus(country);
  const isCmdEcon = country?.isCommandEconomy ?? econLaw === 4;
  const isAutarky = country?.isAutarky ?? (isCmdEcon && (country?.laws[3] ?? seed.laws[3]) === 0);
  const fxRes = country?.fxReserve ?? 0;
  const fxNet = country?.fxWeeklyNet ?? 0;
  const matCovPct = Math.round((country?.planMaterialCoverage ?? 1) * 100);
  const weeklyTone = !country
    ? 'neutral'
    : isCmdEcon
      ? isAutarky
        ? goodMetricTone(matCovPct, 90, 75, 50)
        : fxNet >= 0
          ? 'pos'
          : fxRes > 100
            ? 'neutral'
            : 'neg'
      : treasuryStatus.tone;
  const weeklyToneCls = toneDeltaClass(weeklyTone);
  const gdpDeltaTone = gdpSeries.length >= 2 ? goodMetricDeltaTone(gdpSeries[gdpSeries.length - 1] - gdpSeries[0], 1) : 'neutral';
  const popDeltaTone = popSeries.length >= 2 ? goodMetricDeltaTone(popSeries[popSeries.length - 1] - popSeries[0], 10) : 'neutral';
  const solTone = country ? goodMetricTone(country.sol, 14, 10, 7) : 'neutral';
  const litTone = country ? goodMetricTone(country.literacy, 0.55, 0.3, 0.15) : 'neutral';
  const infTone = country ? badMetricTone(country.inflation, 0.03, 0.06, 0.015) : 'neutral';

  const [showMoreStats, setShowMoreStats] = useState(false);
  const statDeckRef = useRef<HTMLDivElement>(null);

  // Auto-close the secondary metrics dropdown whenever a folio/drawer opens
  // so it never floats above Economy/Trade/Politics tabs.
  useEffect(() => {
    if (hasFullScreenFolio || activeDrawer !== null) {
      setShowMoreStats(false);
    }
  }, [hasFullScreenFolio, activeDrawer]);

  useEffect(() => {
    if (!showMoreStats) return;
    const onPointerDown = (e: PointerEvent) => {
      if (statDeckRef.current && !statDeckRef.current.contains(e.target as Node)) {
        setShowMoreStats(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowMoreStats(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [showMoreStats]);
  const legToneCls =
    legPct >= 65 ? 'topbar-leg-tone-high' : legPct >= 45 ? 'topbar-leg-tone-mid' : 'topbar-leg-tone-low';
  const legBreakdown = country?.legitimacyBreakdown ?? [];
  const envoys = (country?.envoys ?? []).filter((e) => e.unlocked);
  const totalEnvoys = country?.envoyCount ?? (envoys.length > 0 ? envoys.length : 3);
  const activeEnvoyCount = envoys.filter((e) => e.taskMode > 0).length;

  const tb = country?.taxBreakdown;
  const effectiveTax = tb?.effectiveTax ?? country?.weeklyIncome ?? 0;
  const tariffInc = tb?.tariffIncome ?? 0;
  const otherInc = Math.max(0, (country?.weeklyIncome ?? 0) - effectiveTax - tariffInc);
  const interestWk = tb?.interestCost ?? ((country?.debt ?? 0) * (country?.interestRate ?? 0)) / 52;
  const stateAndMilExp = Math.max(0, (country?.weeklyExpense ?? 0) - interestWk);

  return (
    <header className="topbar">
      {showHint && !hasFullScreenFolio && (activeDrawer === null || activeDrawer === 'state') && activeLens === 'none' && (
        <div className="topbar-hint" role="note">
          Right-click any badge to pin details
        </div>
      )}
      {/* Left-Anchored Deck: Dynamic Flag + Dynamic Realm Title + Two-Tier Victoria 3 Stat Block */}
      <div className="topbar-group topbar-left-deck">
        <div className={`topbar-flag-slot ${flagForm}`}>
          <CountryFlag
            countryId={headerFlagId}
            bookmark={bookmark}
            skin={activeSkin}
            flagForm={flagForm}
            governanceLaw={govLaw}
            econLaw={econLaw}
            isRepublic={isRepublic}
            size="topbar"
            onClick={() => setActiveDrawer(headerClickDrawer)}
            title={`${realmTitle.fullTitle} (${realmTitle.governmentLabel})`}
          />
        </div>

        <button
          type="button"
          className="realm-title-btn"
          onClick={() => setActiveDrawer(headerClickDrawer)}
          title={`${realmTitle.fullTitle} · ${realmTitle.governmentLabel}`}
        >
          <span className="realm-title-main">{realmTitle.fullTitle}</span>
          <span className="realm-title-sub">{realmTitle.governmentLabel}</span>
        </button>

        {country && (
          <div ref={statDeckRef} className="topbar-stat-deck" aria-label="Realm vital statistics">
            {/* Upper Tier: Primary Economic & State Capacity */}
            <div className="topbar-tier-primary">
              {/* Treasury & Weekly Net Balance (or Command Economy FX Reserve / Autarky) */}
              {isCmdEcon ? (
                <NestedTooltip
                  content={{
                    title: isAutarky ? 'Autarky Plan' : 'Foreign Exchange Clearing Reserve',
                    value: isAutarky ? `Mats ${matCovPct}%` : `₠${fmtMoney(fxRes)}`,
                    category: 'economy',
                    description: isAutarky
                      ? 'Domestic money is abolished and foreign trade is shut off. Production and construction run purely on domestic materials, labor, and synthetic chemistry.'
                      : 'Domestic production runs without money via direct physical allocation. Exports earn hard-currency FX credits (₠) to pay for non-barter imports.',
                    rows: [
                      {
                        label: 'Construction Materials',
                        value: `${matCovPct}% covered`,
                        tone: matCovPct >= 80 ? 'pos' : 'warn',
                      },
                      {
                        label: 'FX Trade Balance',
                        value: isAutarky ? 'Closed (Isolationism)' : fmtSignedCash(fxNet, '₠'),
                        tone: isAutarky ? 'muted' : fxNet >= 0 ? 'pos' : 'neg',
                      },
                      {
                        label: 'Domestic Debt / Inflation',
                        value: 'Superseded (0%)',
                        tone: 'pos',
                      },
                    ],
                  }}
                >
                  <button
                    type="button"
                    className="topbar-stat topbar-stat-btn"
                    onClick={() => setActiveDrawer('market', true)}
                  >
                    <span className="topbar-stat-icon topbar-kpi-badge">
                      <UiIcon name={isAutarky ? 'lock' : 'trade'} size={18} />
                    </span>
                    <span className="topbar-stat-val">
                      {isAutarky ? `Plan ${matCovPct}%` : `₠${fmtMoney(fxRes)}`}
                    </span>
                    <span className={`topbar-stat-delta ${weeklyToneCls}`}>
                      {isAutarky ? 'Autarky' : fmtSignedCash(fxNet, '₠')}
                    </span>
                    <span className="topbar-debt-tag is-plan">
                      {isAutarky ? 'Autarky' : 'Plan'}
                    </span>
                  </button>
                </NestedTooltip>
              ) : (
                <NestedTooltip
                  content={{
                    title: 'Royal Treasury & Weekly Balance',
                    value: `£${fmtMoney(country.treasury)}`,
                    category: 'economy',
                    description: reserveOverflow
                      ? 'Gold reserves are full! Above the 20% annual fiscal GDP reserve cap, 75% of weekly surplus is lost to hoarding inefficiency. Cut taxes, subsidize goods, or fund construction.'
                      : 'Liquid sovereign bullion reserve. Surpluses build gold reserves up to 20% of annual fiscal GDP; deficits draw credit against national GDP.',
                    chart: {
                      label: 'Treasury Reserve Trend',
                      values: treasurySeries,
                      color:
                        treasuryStatus.tone === 'pos'
                          ? '#2f7a4a'
                          : treasuryStatus.tone === 'neg'
                            ? '#a83127'
                            : treasuryStatus.tone === 'warn'
                              ? '#b27b26'
                              : '#8b7a5e',
                      latest: fmtSignedCash(treasuryStatus.effectiveNet),
                      zeroLine: true,
                    },
                    extraContent: (
                      <div className="nt-credit-meter">
                        <div className="nt-credit-meter-head">
                          <span>
                            {country.debt > 0
                              ? `Sovereign Debt (${Math.round(debtPct * 100)}% of limit)`
                              : reserveOverflow
                                ? 'Gold Reserve Full (−75% surplus)'
                                : `Gold Reserve (${Math.round(reservePct * 100)}% of £${fmtMoney(reserveCap)})`}
                          </span>
                          <strong className="num">
                            {(country.interestRate * 100).toFixed(1)}% Interest/yr
                          </strong>
                        </div>
                        <div className="nt-credit-bar">
                          <div
                            className="nt-credit-gold"
                            style={{ width: `${Math.round(reservePct * 50)}%` }}
                          />
                          <div
                            className="nt-credit-debt"
                            style={{ width: `${Math.round(debtPct * 50)}%` }}
                          />
                        </div>
                      </div>
                    ),
                    rows: [
                      {
                        label: 'Effective Net (with build)',
                        value: fmtSignedCash(treasuryStatus.effectiveNet),
                        tone: treasuryStatus.tone === 'warn' ? 'warn' : treasuryStatus.tone === 'pos' ? 'pos' : treasuryStatus.tone === 'neg' ? 'neg' : 'neutral',
                      },
                      ...(treasuryStatus.constructionSpend > 0.5
                        ? [
                            {
                              label: 'State Construction Spend',
                              value: `−£${fmtMoney(Math.abs(treasuryStatus.constructionSpend))}/wk`,
                              tone: 'muted' as const,
                            },
                            {
                              label: 'Fixed Balance (no build)',
                              value: fmtSignedCash(treasuryStatus.structuralNet),
                              tone: treasuryStatus.structuralNet >= 0 ? ('pos' as const) : ('neg' as const),
                            },
                          ]
                        : []),
                      {
                        label: 'Gold Reserve Cap',
                        value: `£${fmtMoney(country.treasury)} / £${fmtMoney(reserveCap)}`,
                        tone: reserveOverflow ? 'warn' : 'muted',
                      },
                      ...(reserveOverflow && country.weeklyBalance > 0
                        ? [
                            {
                              label: 'Reserve Overflow',
                              value: '−75% surplus efficiency',
                              tone: 'warn' as const,
                            },
                          ]
                        : []),
                      { label: 'Taxes Collected', value: `+£${fmtMoney(effectiveTax)}`, tone: 'pos' },
                      { label: 'Customs Tariffs', value: `+£${fmtMoney(tariffInc)}`, tone: 'pos' },
                      ...(otherInc > 0.5
                        ? [{ label: 'Excises & Other', value: `+£${fmtMoney(otherInc)}`, tone: 'pos' as const }]
                        : []),
                      { label: 'Administration & Military', value: `−£${fmtMoney(stateAndMilExp)}`, tone: 'neg' },
                      { label: 'Debt Interest', value: interestWk < 0.5 ? '£0' : `−£${fmtMoney(interestWk)}`, tone: interestWk > 0.5 ? 'warn' : 'muted' },
                      {
                        label: 'Credit Limit',
                        value: `£${fmtMoney(country.debt)} / £${fmtMoney(country.creditLimit)}`,
                        tone: debtPct > 0.5 ? 'neg' : 'muted',
                      },
                    ],
                    termKeys: ['credit_limit', 'interest_rate'],
                  }}
                >
                  <button
                    type="button"
                    className={`topbar-stat topbar-stat-btn topbar-treasury-btn ${weeklyToneCls}`}
                    onClick={() => setActiveDrawer('market', true)}
                    title={
                      treasuryStatus.effectiveNet < 0
                        ? 'Weekly deficit — click to open Economy & Budget (F5) · Right-click to pin'
                        : 'Click to open Economy & Budget (F5) · Right-click to pin'
                    }
                  >
                    <span className="topbar-stat-icon topbar-kpi-badge">
                      <UiIcon name="treasury" size={18} />
                    </span>
                    <span className="topbar-stat-val">£{fmtMoney(country.treasury)}</span>
                    <span className={`topbar-stat-delta num ${weeklyToneCls}`}>
                      {fmtSignedCash(treasuryStatus.effectiveNet)}
                    </span>
                    {country.debt > 1 && <span className="topbar-debt-tag">Debt</span>}
                    {reserveOverflow && treasuryStatus.effectiveNet >= 0 && (
                      <span className="topbar-debt-tag is-warn">Cap</span>
                    )}
                  </button>
                </NestedTooltip>
              )}

              <span className="topbar-mini-sep" aria-hidden="true" />

              {/* Gross Domestic Product */}
              <NestedTooltip
                content={{
                  title: 'Gross Domestic Product',
                  value: `£${fmtCompact(country.gdp)}`,
                  category: 'economy',
                  description:
                    'Annualized value added across every farm, mine, workshop, factory, and port in your realm.',
                  chart: {
                    label: 'Gross Output Growth',
                    values: gdpSeries,
                    color: '#9d7738',
                    latest: `£${fmtCompact(country.gdp)}`,
                  },
                  rows: [
                    {
                      label: 'Output per Capita',
                      value: `£${(country.gdp / Math.max(1, country.population / 1000)).toFixed(1)}`,
                      tone: 'pos',
                    },
                    { label: 'Investment Pool', value: `£${fmtMoney(country.investmentPool)}`, tone: 'pos' },
                    { label: 'Construction Points', value: `${country.constructionPoints.toFixed(1)}`, tone: 'muted' },
                    { label: 'Avg Market Access', value: fmtPct(country.avgMarketAccess), tone: country.avgMarketAccess >= 0.75 ? 'pos' : 'warn' },
                  ],
                  termKeys: ['gdp', 'throughput'],
                }}
              >
                <button
                  type="button"
                  className="topbar-stat topbar-stat-btn"
                  onClick={() => setActiveDrawer('ledger', true)}
                >
                  <span className="topbar-stat-icon topbar-kpi-badge">
                    <UiIcon name="gdp" size={18} />
                  </span>
                  <span className="topbar-stat-unit">GDP</span>
                  <span className={`topbar-stat-val sem-${gdpDeltaTone}`}>£{fmtCompact(country.gdp)}</span>
                </button>
              </NestedTooltip>

              <span className="topbar-mini-sep" aria-hidden="true" />

              {/* Government Legitimacy (clickable -> opens Politics with live breakdown) */}
              <NestedTooltip
                content={{
                  title: 'Government Legitimacy',
                  value: `${legPct}%`,
                  category: 'politics',
                  description:
                    'Higher legitimacy passes laws faster and keeps citizens calm. Click to manage your coalition.',
                  chart: {
                    label: 'Legitimacy Trend (%)',
                    values: legSeries,
                    color: legPct >= 65 ? '#2f7a4a' : legPct >= 45 ? '#b37f32' : '#a83127',
                    latest: `${legPct}%`,
                  },
                  rows:
                    legBreakdown.length > 0
                      ? legBreakdown.map((f) => {
                          const pct = Math.round(Math.abs(f.delta) <= 1.001 ? f.delta * 100 : f.delta);
                          return {
                            label: f.label,
                            value: `${pct >= 0 ? '+' : ''}${pct}%`,
                            tone: pct > 0 ? ('pos' as const) : pct < 0 ? ('neg' as const) : ('muted' as const),
                          };
                        })
                      : [
                          { label: 'Current Legitimacy', value: `${legPct}%`, tone: legPct >= 65 ? 'pos' : 'warn' },
                          { label: 'How to raise', value: 'Add strong groups or cut taxes', tone: 'muted' },
                        ],
                  termKeys: ['legitimacy'],
                }}
              >
                <button
                  type="button"
                  className={`topbar-stat topbar-stat-btn topbar-leg-btn ${legPct < 45 ? 'is-low' : ''}`}
                  onClick={() => setActiveDrawer('politics', true)}
                >
                  <span className={`topbar-stat-icon topbar-kpi-badge ${legToneCls}`}>
                    <UiIcon name="legitimacy" size={18} />
                  </span>
                  <span className={`topbar-stat-val is-strong ${legToneCls}`}>
                    {legPct}%
                  </span>
                </button>
              </NestedTooltip>
              <button
                type="button"
                className={`topbar-more-toggle ${showMoreStats ? 'is-open' : ''}`}
                onClick={() => setShowMoreStats((v) => !v)}
                aria-expanded={showMoreStats}
                title={showMoreStats ? 'Hide secondary metrics' : 'Show Population, SoL, Literacy, Envoys & Prestige'}
                aria-label={showMoreStats ? 'Hide secondary metrics' : 'Show secondary metrics'}
              >
                <UiIcon name="chevron-down" size={12} />
              </button>
            </div>

            {/* Lower Tier: Compact Secondary Realm Indicators (tucked away by default for calm map) */}
            {showMoreStats && (
            <div className="topbar-tier-secondary is-dropdown">
              <NestedTooltip
                content={{
                  title: 'National Population',
                  value: fmtCompact(country.population),
                  category: 'society',
                  description:
                    'Total inhabitants across all owned provinces. Determines available labor, soldiers, and domestic market demand.',
                  chart: {
                    label: 'Population Trajectory',
                    values: popSeries,
                    color: '#3b70a3',
                    latest: fmtCompact(country.population),
                  },
                  rows: [
                    { label: 'Standard of Living', value: country.sol.toFixed(1), tone: 'pos' },
                    { label: 'Literacy', value: fmtPct(country.literacy), tone: 'muted' },
                  ],
                }}
              >
                <span className="topbar-mini-stat">
                  <span className="topbar-mini-icon-badge">
                    <UiIcon name="population" size={15} />
                  </span>
                  <span className={`num sem-${popDeltaTone}`}>{fmtCompact(country.population)}</span>
                </span>
              </NestedTooltip>

              <NestedTooltip
                content={{
                  title: 'Standard of Living',
                  value: country.sol.toFixed(1),
                  category: 'society',
                  description:
                    'Composite material wellbeing across social strata from real wages versus local commodity prices.',
                  chart: {
                    label: 'Standard of Living Trend',
                    values: solSeries,
                    color: '#599869',
                    latest: country.sol.toFixed(1),
                  },
                  rows: [
                    { label: 'Avg Market Access', value: fmtPct(country.avgMarketAccess), tone: country.avgMarketAccess >= 0.75 ? 'pos' : 'warn' },
                    { label: 'Inflation', value: fmtPct(country.inflation), tone: infTone === 'pos' ? 'pos' : infTone === 'neg' ? 'neg' : infTone === 'warn' ? 'warn' : 'muted' },
                  ],
                  termKeys: ['sol', 'radicals'],
                }}
              >
                <span className="topbar-mini-stat">
                  <span className="topbar-mini-icon-badge">
                    <UiIcon name="sol" size={15} />
                  </span>
                  <span className="topbar-mini-unit">SoL</span>
                  <span className={`num sem-${solTone}`}>{country.sol.toFixed(1)}</span>
                </span>
              </NestedTooltip>

              <NestedTooltip
                content={{
                  title: 'National Literacy',
                  value: fmtPct(country.literacy),
                  category: 'science',
                  description:
                    'Share of literate citizens able to staff skilled workshops, universities, and meritocratic ministries.',
                  chart: {
                    label: 'Literacy Progress (%)',
                    values: litSeries,
                    color: '#3f8f96',
                    latest: fmtPct(country.literacy),
                  },
                  rows: [
                    { label: 'Innovation / mo', value: `+${country.innovation.toFixed(2)}`, tone: 'pos' },
                  ],
                  termKeys: ['literacy', 'qual_ratio'],
                }}
              >
                <span className="topbar-mini-stat">
                  <span className="topbar-mini-icon-badge">
                    <UiIcon name="literacy" size={15} />
                  </span>
                  <span className={`num sem-${litTone}`}>{fmtPct(country.literacy)}</span>
                </span>
              </NestedTooltip>

              <NestedTooltip
                content={{
                  title: 'Diplomatic Envoys',
                  value: `${activeEnvoyCount}/${totalEnvoys} Active`,
                  category: 'diplomacy',
                  description:
                    'Assign envoys to automatically improve relations, calm rivals, or build trade ties. Click to manage.',
                  rows:
                    envoys.length > 0
                      ? envoys.map((e) => ({
                          label: `Envoy ${e.slot + 1}`,
                          value:
                            e.taskMode > 0 && e.targetName
                              ? `${e.targetName} (${e.monthlyDelta >= 0 ? '+' : ''}${e.monthlyDelta.toFixed(1)}/mo)`
                              : e.status || 'Idle',
                          tone: e.taskMode > 0 ? ('pos' as const) : ('muted' as const),
                        }))
                      : [{ label: 'Available Envoys', value: `${totalEnvoys} ready`, tone: 'pos' }],
                }}
              >
                <button
                  type="button"
                  className="topbar-mini-stat topbar-envoy-btn kpi-hide-sm"
                  onClick={() => setActiveDrawer('diplomacy', true)}
                  title="Open Automated Diplomatic Corps (F4)"
                >
                  <span className="topbar-mini-icon-badge">
                    <UiIcon name="envoys" size={15} />
                  </span>
                  <span className={`num ${activeEnvoyCount > 0 ? 'sem-pos' : 'sem-warn'}`}>{activeEnvoyCount > 0 ? `${activeEnvoyCount}/${totalEnvoys}` : `${totalEnvoys} Env`}</span>
                </button>
              </NestedTooltip>

              <NestedTooltip
                content={{
                  title: 'Realm Prestige',
                  value: String(Math.round(country.prestige)),
                  category: 'politics',
                  description:
                    'Ranks your standing across Eurasia from GDP, military power, and landmarks.',
                  rows: [
                    { label: 'Prestige Score', value: `${Math.round(country.prestige)}`, tone: 'pos' },
                  ],
                }}
              >
                <span className="topbar-mini-stat kpi-hide-md" title="Realm Prestige">
                  <span className="topbar-mini-icon-badge">
                    <UiIcon name="prestige" size={15} />
                  </span>
                  <span className="num">{Math.round(country.prestige)}</span>
                </span>
              </NestedTooltip>
            </div>
            )}
          </div>
        )}
      </div>

      {/* Far-Right: Clean Era Pill, Ornate Sculpted Menu Medallion & Curved Time Telegraph */}
      <div className="topbar-group topbar-right-cluster">
        {country && (
          <NestedTooltip
            content={{
              title: `Technology Era ${techEra.level}`,
              value:
                techEra.level < TECH_ERAS.length - 1
                  ? `${Math.round(Math.max(0, Math.min(1, country.techProgress)) * 100)}%`
                  : 'MAX',
              category: 'science',
              description:
                techEra.level < TECH_ERAS.length - 1
                  ? 'Progress toward the next technology era. Click to open the Technology Tree (F8).'
                  : 'Highest era unlocked. Click to open the Technology Tree (F8).',
              rows: [
                { label: 'Innovation / mo', value: `+${country.innovation.toFixed(2)}`, tone: 'pos' },
                { label: 'Historical Year', value: String(techEra.yearHint), tone: 'muted' },
              ],
            }}
          >
            <button
              type="button"
              className="era-badge kpi-hide-md"
              onClick={() => setActiveDrawer('tech', true)}
              title={`Tech Era ${techEra.level + 1}: ${ERA_TITLES[techEra.level] ?? ''} (historical benchmark ${techEra.yearHint}) — Click to open Technology Tree (F8)`}
            >
              <span>
                Tech Era {techEra.level + 1}
                <span className="era-badge-sub"> · {ERA_TITLES[techEra.level] ?? `Era ${techEra.level}`}</span>
              </span>
            </button>
          </NestedTooltip>
        )}

        <button
          type="button"
          className={`topbar-minister-btn ${autoCount > 0 ? 'is-on' : ''}`}
          onClick={onOpenMinisters}
          title="Cabinet Automation — delegate economic, trade, or military domains to AI ministers"
          aria-label="Open Cabinet Automation"
        >
          <UiIcon name="cabinet" size={18} />
          <span>Cabinet</span>
          <span className="topbar-minister-state">{autoCount > 0 ? `Auto (${autoCount})` : 'Manual'}</span>
        </button>

        <button
          type="button"
          className="topbar-menu-medallion"
          data-skin={activeSkin}
          onClick={onOpenMenu}
          title="Campaign Menu — Save, Load, Sound, Era Craft Skin & Switch Realm (Esc / Tab)"
          aria-label="Open Campaign Menu"
        >
          <OrnateMenuEmblem activeSkin={activeSkin} />
        </button>

        {isPlayingCamp && (
          <button
            type="button"
            className="topbar-camp-badge"
            onClick={() => setActiveDrawer('camp', true)}
            title="Landless Camp — Manage provisions, modules, contracts & settlement"
          >
            <span>Camp</span>
          </button>
        )}

        <button
          type="button"
          className={`topbar-icon-btn ${worldNewsOpen ? 'is-active' : ''}`}
          onClick={() => toggleWorldNewsDrawer()}
          title="World Chronicle — Live wars, treaties, camps & expeditions"
          aria-label="Toggle World Chronicle"
        >
          <svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
            <path d="M13.73 21a2 2 0 0 1-3.46 0" />
          </svg>
          {worldNewsUnread > 0 && (
            <span className="topbar-unread-dot">{worldNewsUnread > 9 ? '9+' : worldNewsUnread}</span>
          )}
        </button>

        <button
          type="button"
          className={`topbar-icon-btn ${!audioEnabled ? 'is-muted' : ''}`}
          onClick={toggleAudioEnabled}
          title={audioEnabled ? 'Mute ambient wind & tactile audio' : 'Unmute ambient wind & tactile audio'}
          aria-label={audioEnabled ? 'Mute audio' : 'Unmute audio'}
        >
          {audioEnabled ? (
            <svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
              <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
              <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
            </svg>
          ) : (
            <svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
              <line x1="23" y1="9" x2="17" y2="15" />
              <line x1="17" y1="9" x2="23" y2="15" />
            </svg>
          )}
        </button>

        <TimeTelegraph
          dateLabel={dateLabel}
          eraLevel={techEra.level}
          paused={clock.paused}
          speed={clock.speed}
          activeSkin={activeSkin}
        />
      </div>
    </header>
  );
});
