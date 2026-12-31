import { memo, useEffect, useMemo, useState } from 'react';
import { BUILDINGS } from '../data/buildings.ts';
import { LAW_CATEGORIES } from '../data/politics.ts';
import { getBookmarkCountries } from '../data/scenario1836.ts';
import {
  fmtCompact,
  fmtPct,
  locateStateOnGlobe,
  openDiplomacyWith,
  openEntityRef,
  requestAutomationView,
  setActiveDrawer,
  useStoreSlice,
} from '../store/gameStore.ts';
import type { HistorySeriesPoint, LedgerCountryRow } from '../types/sim.ts';
import { BuildingIcon, UiIcon, type UiIconName } from './icons/index.tsx';
import { AtlasButton, EmptyActionState } from './primitives/index.ts';

type SortKey = 'gdp' | 'gdpPerCapita' | 'population' | 'sol' | 'literacy' | 'prestige';
type ChartMetric = 'gdp' | 'sol' | 'population' | 'treasury';

const METRIC_META: Readonly<
  Record<ChartMetric, { label: string; color: string; fill: string; icon: UiIconName; fmt: (v: number) => string }>
> = {
  gdp: {
    label: 'Gross Domestic Product',
    color: 'var(--laurel)',
    fill: 'rgba(31, 89, 55, 0.14)',
    icon: 'gdp',
    fmt: (v) => `£${fmtCompact(v)}`,
  },
  sol: {
    label: 'Standard of Living',
    color: 'var(--indigo)',
    fill: 'rgba(31, 76, 102, 0.14)',
    icon: 'sol',
    fmt: (v) => v.toFixed(1),
  },
  population: {
    label: 'Total Population',
    color: 'var(--plum)',
    fill: 'rgba(91, 52, 92, 0.14)',
    icon: 'population',
    fmt: (v) => fmtCompact(v),
  },
  treasury: {
    label: 'Crown Treasury',
    color: 'var(--brass-text)',
    fill: 'rgba(157, 119, 56, 0.16)',
    icon: 'treasury',
    fmt: (v) => `£${fmtCompact(v)}`,
  },
};

const SORT_ICONS: Readonly<Record<SortKey, UiIconName>> = {
  gdp: 'gdp',
  gdpPerCapita: 'treasury',
  population: 'population',
  sol: 'sol',
  literacy: 'literacy',
  prestige: 'prestige',
};

const HistoryChart = memo(function HistoryChart({
  series,
  metric,
  height = 180,
  comparisonRows,
  countries,
  playerCountryId,
}: {
  series: readonly HistorySeriesPoint[];
  metric: ChartMetric;
  height?: number;
  comparisonRows?: readonly LedgerCountryRow[];
  countries?: ReturnType<typeof getBookmarkCountries>;
  playerCountryId?: number;
}) {
  const meta = METRIC_META[metric];
  const w = 540;
  const h = height;
  const padL = 52;
  const padR = 14;
  const padT = 14;
  const padB = 24;

  if (series.length < 2) {
    if (comparisonRows && comparisonRows.length > 0 && countries) {
      const top6 = [...comparisonRows]
        .sort((a, b) => b[metric] - a[metric])
        .slice(0, 6);
      if (playerCountryId !== undefined && !top6.some((r) => r.countryId === playerCountryId)) {
        const me = comparisonRows.find((r) => r.countryId === playerCountryId);
        if (me) top6[top6.length - 1] = me;
      }
      const maxVal = Math.max(1e-4, ...top6.map((r) => r[metric]));
      return (
        <div className="col-gap-sm ledger-compare-wrap">
          <div className="row-between muted u-fs-xs">
            <span className="u-row u-gap-1">
              <UiIcon name={meta.icon} size={16} />
              <span>Top European Powers · {meta.label}</span>
            </span>
            <span>Time series records as months pass</span>
          </div>
          {top6.map((r) => {
            const seed = countries[r.countryId];
            const isMe = r.countryId === playerCountryId;
            return (
              <div
                key={r.countryId}
                className={`fiscal-line ledger-compare-row ${isMe ? 'is-me' : ''}`}
              >
                <span className="ledger-compare-name">
                  {isMe ? <UiIcon name="star" size={11} tone="brass" /> : null}
                  <span className="u-trunc">{seed?.shortName ?? `C${r.countryId}`}</span>
                </span>
                <span className="fiscal-line-bar ledger-compare-bar">
                  <span
                    className="fiscal-line-fill"
                    style={{
                      width: `${Math.max(4, (r[metric] / maxVal) * 100)}%`,
                      background: isMe ? 'var(--brass-dark)' : (seed?.color ?? meta.color),
                    }}
                  />
                </span>
                <span className="num ledger-compare-val">{meta.fmt(r[metric])}</span>
              </div>
            );
          })}
        </div>
      );
    }
    return (
      <EmptyActionState
        icon="gdp"
        title="History Series Pending"
        hint="Unpause time to record monthly historical trajectories for your realm."
      />
    );
  }

  const vals = series.map((p) => p[metric]);
  let min = Math.min(...vals);
  let max = Math.max(...vals);
  if (Math.abs(max - min) < 1e-4) {
    max = min + Math.max(1, Math.abs(min) * 0.1);
  }

  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const coords = series.map((p, i) => {
    const x = padL + (i / (series.length - 1)) * plotW;
    const y = padT + plotH - ((p[metric] - min) / (max - min)) * plotH;
    return { x, y, p };
  });

  const linePts = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
  const areaPts = `${padL},${padT + plotH} ${linePts} ${(padL + plotW).toFixed(1)},${padT + plotH}`;
  const gridFracs = [0, 0.33, 0.67, 1];
  const midPoint = series[Math.floor(series.length / 2)];
  const lastCoord = coords[coords.length - 1];

  return (
    <svg width="100%" height={h} viewBox={`0 0 ${w} ${h}`} className="ledger-chart-svg">
      {gridFracs.map((f) => {
        const y = padT + plotH * (1 - f);
        const val = min + (max - min) * f;
        return (
          <g key={f}>
            <line
              x1={padL}
              y1={y}
              x2={w - padR}
              y2={y}
              className="ledger-chart-grid-line"
              strokeDasharray={f === 0 ? undefined : '3 3'}
            />
            <text
              x={padL - 5}
              y={y + 3}
              textAnchor="end"
              fontSize={9.5}
              className="ledger-chart-axis-text"
            >
              {meta.fmt(val)}
            </text>
          </g>
        );
      })}

      <line x1={padL} y1={padT} x2={padL} y2={padT + plotH} className="ledger-chart-grid-line" />

      <polygon points={areaPts} fill={meta.fill} />
      <polyline
        fill="none"
        stroke={meta.color}
        strokeWidth={2.4}
        strokeLinecap="round"
        strokeLinejoin="round"
        points={linePts}
      />
      <circle
        cx={lastCoord.x}
        cy={lastCoord.y}
        r={3.5}
        fill={meta.color}
        stroke="var(--parchment-bright)"
        strokeWidth={1.4}
      />

      <text x={padL} y={h - 6} fontSize={10} className="ledger-chart-axis-text">
        {series[0].year}
      </text>
      {midPoint && (
        <text
          x={padL + plotW / 2}
          y={h - 6}
          textAnchor="middle"
          fontSize={10}
          className="ledger-chart-axis-text"
        >
          {midPoint.year}
        </text>
      )}
      <text x={w - padR} y={h - 6} textAnchor="end" fontSize={10} className="ledger-chart-axis-text">
        {series[series.length - 1].year}
      </text>
    </svg>
  );
});

const MiniSparkCard = memo(function MiniSparkCard({
  series,
  metric,
  active,
  onSelect,
  fallbackValue,
  fallbackRank,
  totalPowers,
}: {
  series: readonly HistorySeriesPoint[];
  metric: ChartMetric;
  active: boolean;
  onSelect: () => void;
  fallbackValue?: number;
  fallbackRank?: number;
  totalPowers?: number;
}) {
  const meta = METRIC_META[metric];
  const latest = series.length > 0 ? series[series.length - 1][metric] : (fallbackValue ?? null);
  const first = series.length > 0 ? series[0][metric] : (fallbackValue ?? null);
  const delta = latest !== null && first !== null ? latest - first : 0;

  let pts = '';
  if (series.length >= 2) {
    const vals = series.map((p) => p[metric]);
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const span = Math.max(1e-4, max - min);
    pts = series
      .map((p, i) => {
        const x = 4 + (i / (series.length - 1)) * 132;
        const y = 32 - ((p[metric] - min) / span) * 26;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  }

  return (
    <button
      type="button"
      className={`building-card ledger-spark-card ${active ? 'is-active' : ''}`}
      onClick={onSelect}
    >
      <div className="row-between u-full-w">
        <span className="stat-box-label u-row u-gap-1">
          <UiIcon name={meta.icon} size={18} />
          <span>{metric === 'sol' ? 'LIVING STD.' : metric.toUpperCase()}</span>
        </span>
        <span className={`num ledger-spark-val metric-${metric}`}>
          {latest !== null ? meta.fmt(latest) : '—'}
        </span>
      </div>
      {pts ? (
        <svg width="100%" height={36} viewBox="0 0 140 36" className="ledger-chart-svg">
          <polyline
            fill="none"
            stroke={meta.color}
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            points={pts}
          />
        </svg>
      ) : (
        <div className="muted num ledger-spark-fallback">
          {fallbackRank && totalPowers
            ? `European Rank #${fallbackRank} of ${totalPowers}`
            : 'Opening baseline'}
        </div>
      )}
      <div className="row-between ledger-spark-foot">
        <span className="muted">{pts ? 'Since start' : 'Click to compare'}</span>
        <span className={`num ${delta >= 0 ? 'pos' : 'neg'}`}>
          {pts
            ? `${delta >= 0 ? '+' : ''}${metric === 'sol' ? delta.toFixed(1) : fmtCompact(delta)}`
            : 'Day 1'}
        </span>
      </div>
    </button>
  );
});

const OverviewTab = memo(function OverviewTab() {
  const ledger = useStoreSlice((s) => s.ledgerView);
  const bookmark = useStoreSlice((s) => s.bookmark);
  const playerCountryId = useStoreSlice((s) => s.playerCountryId);
  const graph = useStoreSlice((s) => s.graph);
  const [sortBy, setSortBy] = useState<SortKey>('gdp');
  const [sortAsc, setSortAsc] = useState(false);
  const [search, setSearch] = useState('');
  const [chartMetric, setChartMetric] = useState<ChartMetric>('gdp');

  const countries = getBookmarkCountries(bookmark);

  const handleSort = (key: SortKey) => {
    if (sortBy === key) {
      setSortAsc((v) => !v);
    } else {
      setSortBy(key);
      setSortAsc(false);
    }
  };

  const playerRanks = useMemo(() => {
    if (!ledger) return null;
    const total = ledger.countries.length;
    const rankOf = (key: SortKey) => {
      const ordered = [...ledger.countries].sort((a, b) => b[key] - a[key]);
      const idx = ordered.findIndex((r) => r.countryId === playerCountryId);
      return idx >= 0 ? idx + 1 : total;
    };
    const row = ledger.countries.find((r) => r.countryId === playerCountryId) ?? null;
    return {
      total,
      row,
      gdp: rankOf('gdp'),
      gdpPerCapita: rankOf('gdpPerCapita'),
      population: rankOf('population'),
      sol: rankOf('sol'),
      literacy: rankOf('literacy'),
      prestige: rankOf('prestige'),
    };
  }, [ledger, playerCountryId]);

  if (!ledger) {
    return (
      <EmptyActionState
        icon="gdp"
        title="Waiting for Grand Ledger"
        hint="European power rankings and economic indices are loading."
      />
    );
  }

  const q = search.trim().toLowerCase();
  const sorted: LedgerCountryRow[] = [...ledger.countries]
    .filter((row) => {
      if (!q) return true;
      const seed = countries[row.countryId];
      return (
        seed?.name.toLowerCase().includes(q) || seed?.shortName.toLowerCase().includes(q)
      );
    })
    .sort((a, b) => (sortAsc ? a[sortBy] - b[sortBy] : b[sortBy] - a[sortBy]));

  const playerSeed = countries[playerCountryId];

  const renderSortIcon = (k: SortKey) =>
    sortBy === k ? <UiIcon name={sortAsc ? 'arrow-up' : 'arrow-down'} size={10} /> : null;

  return (
    <div className="folio-grid-2 ledger-overview-grid">
      {/* Column 1: 28-Power Sortable European Ledger */}
      <div className="folio-col">
        <div className="card">
          <div className="row-between ledger-head-row">
            <div className="card-title ledger-head-title">
              <span className="folio-icon-badge is-sm">
                <UiIcon name="europe" size={18} />
              </span>
              <span>European Powers Ledger ({ledger.year})</span>
            </div>
            <input
              type="text"
              className="atlas-input ledger-search-input"
              placeholder="Filter polity…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Filter European ledger"
            />
          </div>

          <table className="atlas-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Polity</th>
                <th>Regime</th>
                {(
                  [
                    ['gdp', 'GDP'],
                    ['gdpPerCapita', '£/cap'],
                    ['population', 'Pop'],
                    ['sol', 'Living Std.'],
                    ['literacy', 'Lit'],
                    ['prestige', 'Prestige'],
                  ] as const
                ).map(([k, label]) => (
                  <th key={k} className="ledger-sort-th" onClick={() => handleSort(k)}>
                    <span className="ledger-sort-th-inner">
                      <UiIcon name={SORT_ICONS[k]} size={14} />
                      <span>{label}</span>
                      {renderSortIcon(k)}
                    </span>
                  </th>
                ))}
                <th className="ledger-actions-col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((row, idx) => {
                const seed = countries[row.countryId];
                const isMe = row.countryId === playerCountryId;
                const govName =
                  LAW_CATEGORIES[0].options[seed?.laws[0] ?? 0]?.name.split(' ')[0] ?? 'Realm';
                const cap = graph?.states.find((s) => s.name === seed?.capitalHubName);
                return (
                  <tr key={row.countryId} className={isMe ? 'ledger-row-me' : undefined}>
                    <td className="num muted">{idx + 1}</td>
                    <td>
                      <div className="row-center u-gap-1">
                        <span
                          className="ledger-swatch"
                          style={{ background: seed?.color ?? '#888' }}
                        />
                        <span>{seed?.shortName ?? `C${row.countryId}`}</span>
                      </div>
                    </td>
                    <td className="muted u-fs-xs">{govName}</td>
                    <td className="num">£{fmtCompact(row.gdp)}</td>
                    <td className="num">£{row.gdpPerCapita.toFixed(1)}</td>
                    <td className="num">{fmtCompact(row.population)}</td>
                    <td className="num">{row.sol.toFixed(1)}</td>
                    <td className="num">{fmtPct(row.literacy)}</td>
                    <td className="num">{Math.round(row.prestige)}</td>
                    <td className="ledger-actions-col">
                      <div className="row-center ledger-actions-row">
                        {cap && (
                          <button
                            type="button"
                            className="btn btn-xs u-row u-gap-1"
                            onClick={() => locateStateOnGlobe(cap.id)}
                          >
                            <UiIcon name="locate" size={10} />
                            <span>Locate</span>
                          </button>
                        )}
                        {!isMe && (
                          <button
                            type="button"
                            className="btn btn-xs u-row u-gap-1"
                            onClick={() => openDiplomacyWith(row.countryId)}
                          >
                            <UiIcon name="envoys" size={10} />
                            <span>Diplo</span>
                          </button>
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

      {/* Column 2: Your Realm's Standing & Historical Trajectory */}
      <div className="folio-col">
        {playerRanks && playerRanks.row && (
          <div className="card card-brass">
            <div className="row-between ledger-standing-head">
              <div className="row-center u-gap-2">
                <span
                  className="nation-crest ledger-standing-crest"
                  style={{ background: playerSeed?.color ?? '#9d7738' }}
                />
                <strong className="ledger-standing-name">
                  {playerSeed?.name ?? 'Your Realm'} — Standing
                </strong>
              </div>
              <span className="badge badge-brass num">
                {playerRanks.total} European Powers
              </span>
            </div>

            <div className="stat-grid-3">
              <div className="stat-box">
                <div className="stat-box-label u-row u-gap-1">
                  <UiIcon name="gdp" size={18} />
                  <span>GDP Rank</span>
                </div>
                <div className="stat-box-val">
                  #{playerRanks.gdp} · {fmtCompact(playerRanks.row.gdp)}
                </div>
              </div>
              <div className="stat-box">
                <div className="stat-box-label u-row u-gap-1">
                  <UiIcon name="treasury" size={18} />
                  <span>£/Capita Rank</span>
                </div>
                <div className="stat-box-val">
                  #{playerRanks.gdpPerCapita} · £{playerRanks.row.gdpPerCapita.toFixed(1)}
                </div>
              </div>
              <div className="stat-box">
                <div className="stat-box-label u-row u-gap-1">
                  <UiIcon name="population" size={18} />
                  <span>Population Rank</span>
                </div>
                <div className="stat-box-val">
                  #{playerRanks.population} · {fmtCompact(playerRanks.row.population)}
                </div>
              </div>
              <div className="stat-box">
                <div className="stat-box-label u-row u-gap-1">
                  <UiIcon name="sol" size={18} />
                  <span>Living Standard Rank</span>
                </div>
                <div className="stat-box-val">
                  #{playerRanks.sol} · {playerRanks.row.sol.toFixed(1)}
                </div>
              </div>
              <div className="stat-box">
                <div className="stat-box-label u-row u-gap-1">
                  <UiIcon name="literacy" size={18} />
                  <span>Literacy Rank</span>
                </div>
                <div className="stat-box-val">
                  #{playerRanks.literacy} · {fmtPct(playerRanks.row.literacy)}
                </div>
              </div>
              <div className="stat-box">
                <div className="stat-box-label u-row u-gap-1">
                  <UiIcon name="prestige" size={18} />
                  <span>Prestige Rank</span>
                </div>
                <div className="stat-box-val">
                  #{playerRanks.prestige} · {Math.round(playerRanks.row.prestige)}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Primary Historical Trajectory / Day-1 Great Powers Comparison Chart */}
        <div className="card">
          <div className="row-between ledger-head-row u-wrap">
            <div className="card-title ledger-head-title">
              <span className="folio-icon-badge is-sm">
                <UiIcon name={METRIC_META[chartMetric].icon} size={18} />
              </span>
              <span>
                {ledger.playerHistory.length >= 2 ? 'Historical Trajectory' : 'Great Powers Comparison'}
              </span>
            </div>
            <div className="row-center u-gap-1">
              {(['gdp', 'sol', 'population', 'treasury'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  className={`btn btn-xs ${chartMetric === m ? 'btn-active' : ''}`}
                  onClick={() => setChartMetric(m)}
                >
                  {m === 'sol' ? 'LIVING STD.' : m.toUpperCase()}
                </button>
              ))}
            </div>
          </div>
          <HistoryChart
            series={ledger.playerHistory}
            metric={chartMetric}
            height={180}
            comparisonRows={ledger.countries}
            countries={countries}
            playerCountryId={playerCountryId}
          />
        </div>

        {/* 2x2 Mini Trajectory Overview Grid */}
        <div className="card">
          <div className="card-title">
            <span className="u-row u-gap-2">
              <span className="folio-icon-badge is-sm">
                <UiIcon name="gdp" size={18} />
              </span>
              <span>Macro Series</span>
            </span>
          </div>
          <div className="stat-grid">
            {(['gdp', 'sol', 'population', 'treasury'] as const).map((m) => {
              const rankMap: Record<ChartMetric, number | undefined> = {
                gdp: playerRanks?.gdp,
                sol: playerRanks?.sol,
                population: playerRanks?.population,
                treasury:
                  [...ledger.countries]
                    .sort((a, b) => b.treasury - a.treasury)
                    .findIndex((r) => r.countryId === playerCountryId) + 1,
              };
              return (
                <MiniSparkCard
                  key={m}
                  series={ledger.playerHistory}
                  metric={m}
                  active={chartMetric === m}
                  onSelect={() => setChartMetric(m)}
                  fallbackValue={playerRanks?.row?.[m]}
                  fallbackRank={rankMap[m]}
                  totalPowers={playerRanks?.total}
                />
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
});

/* ---------------- Strategic Ledger: Explorer / Drill-down / AI Minister Log ---------------- */

type ColKey =
  | 'gdp'
  | 'gdpPerCapita'
  | 'population'
  | 'sol'
  | 'literacy'
  | 'treasury'
  | 'debt'
  | 'militaryPower'
  | 'prestige'
  | 'techLevel'
  | 'stateCount';

interface ColDef {
  key: ColKey;
  label: string;
  icon: UiIconName;
  fmt: (v: number) => string;
}

const ALL_COLS: readonly ColDef[] = [
  { key: 'gdp', label: 'GDP', icon: 'gdp', fmt: (v) => fmtCompact(v) },
  { key: 'gdpPerCapita', label: '£/cap', icon: 'treasury', fmt: (v) => v.toFixed(1) },
  { key: 'population', label: 'Population', icon: 'population', fmt: (v) => fmtCompact(v) },
  { key: 'sol', label: 'Living Std.', icon: 'sol', fmt: (v) => v.toFixed(1) },
  { key: 'literacy', label: 'Literacy', icon: 'literacy', fmt: (v) => fmtPct(v) },
  { key: 'treasury', label: 'Treasury', icon: 'treasury', fmt: (v) => fmtCompact(v) },
  { key: 'debt', label: 'Debt', icon: 'debt', fmt: (v) => fmtCompact(v) },
  { key: 'militaryPower', label: 'Military', icon: 'war', fmt: (v) => fmtCompact(v) },
  { key: 'prestige', label: 'Prestige', icon: 'prestige', fmt: (v) => String(Math.round(v)) },
  { key: 'techLevel', label: 'Tech Era', icon: 'literacy', fmt: (v) => String(v) },
  { key: 'stateCount', label: 'Provinces', icon: 'europe', fmt: (v) => String(v) },
];

type GroupBy = 'none' | 'regime' | 'tech';

const ExplorerTab = memo(function ExplorerTab() {
  const ledger = useStoreSlice((s) => s.ledgerView);
  const bookmark = useStoreSlice((s) => s.bookmark);
  const playerCountryId = useStoreSlice((s) => s.playerCountryId);
  const countries = getBookmarkCountries(bookmark);

  const [visible, setVisible] = useState<ReadonlySet<ColKey>>(
    new Set<ColKey>(['gdp', 'gdpPerCapita', 'population', 'sol', 'prestige']),
  );
  const [pickerOpen, setPickerOpen] = useState(false);
  const [sortBy, setSortBy] = useState<ColKey>('gdp');
  const [asc, setAsc] = useState(false);
  const [search, setSearch] = useState('');
  const [groupBy, setGroupBy] = useState<GroupBy>('none');
  const [picked, setPicked] = useState<readonly number[]>([]);

  if (!ledger) {
    return (
      <EmptyActionState
        icon="filter"
        title="Waiting for Grand Ledger"
        hint="Comparative power matrix will populate shortly."
      />
    );
  }

  const cols = ALL_COLS.filter((c) => visible.has(c.key));
  const q = search.trim().toLowerCase();
  const rows = ledger.countries
    .filter((r) => {
      if (!q) return true;
      const seed = countries[r.countryId];
      return !!seed && (seed.name.toLowerCase().includes(q) || seed.shortName.toLowerCase().includes(q));
    })
    .sort((a, b) => (asc ? a[sortBy] - b[sortBy] : b[sortBy] - a[sortBy]));

  const groupOf = (countryId: number, tech: number): string => {
    if (groupBy === 'regime') {
      return LAW_CATEGORIES[0].options[countries[countryId]?.laws[0] ?? 0]?.name ?? 'Other';
    }
    if (groupBy === 'tech') return `Tech Era ${tech}`;
    return '';
  };
  const groups = new Map<string, typeof rows>();
  for (const r of rows) {
    const g = groupOf(r.countryId, r.techLevel);
    const list = groups.get(g);
    if (list) list.push(r);
    else groups.set(g, [r]);
  }

  const togglePick = (id: number) =>
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length >= 4 ? p : [...p, id]));
  const toggleCol = (k: ColKey) =>
    setVisible((prev) => {
      const next = new Set(prev);
      if (next.has(k)) {
        if (next.size > 1) next.delete(k);
      } else next.add(k);
      return next;
    });

  const compareRows = ledger.countries.filter((r) => picked.includes(r.countryId));

  return (
    <div className="col-gap-md">
      <div className="card">
        <div className="row-between ledger-explorer-bar">
          <input
            type="text"
            className="atlas-input ledger-search-input"
            placeholder="Search powers…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <div className="row-center u-gap-1">
            <span className="muted u-fs-sm">Group</span>
            {(['none', 'regime', 'tech'] as const).map((g) => (
              <AtlasButton key={g} size="sm" active={groupBy === g} onClick={() => setGroupBy(g)}>
                {g === 'none' ? 'None' : g === 'regime' ? 'Regime' : 'Tech Era'}
              </AtlasButton>
            ))}
            <AtlasButton size="sm" active={pickerOpen} onClick={() => setPickerOpen((v) => !v)}>
              Columns
            </AtlasButton>
          </div>
        </div>

        {pickerOpen && (
          <div className="badge-row ledger-col-picker">
            {ALL_COLS.map((c) => (
              <AtlasButton key={c.key} size="sm" active={visible.has(c.key)} onClick={() => toggleCol(c.key)}>
                {c.label}
              </AtlasButton>
            ))}
          </div>
        )}

        <table className="atlas-table">
          <thead>
            <tr>
              <th className="ledger-checkbox-th" aria-label="Compare" />
              <th>Polity</th>
              {cols.map((c) => (
                <th
                  key={c.key}
                  className="ledger-sort-th"
                  onClick={() => {
                    if (sortBy === c.key) setAsc((v) => !v);
                    else {
                      setSortBy(c.key);
                      setAsc(false);
                    }
                  }}
                >
                  <span className="ledger-sort-th-inner">
                    <UiIcon name={c.icon} size={14} />
                    <span>{c.label}</span>
                    {sortBy === c.key ? <UiIcon name={asc ? 'arrow-up' : 'arrow-down'} size={12} /> : null}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[...groups.entries()].map(([g, list]) => (
              <GroupRows
                key={g || 'all'}
                title={g}
                list={list}
                cols={cols}
                playerCountryId={playerCountryId}
                picked={picked}
                onPick={togglePick}
                countries={countries}
              />
            ))}
          </tbody>
        </table>
      </div>

      {compareRows.length > 0 && (
        <div className="card card-brass">
          <div className="card-title">
            <span className="u-row u-gap-1">
              <UiIcon name="gdp" size={14} tone="brass" />
              <span>Comparison</span>
            </span>
            <AtlasButton size="sm" variant="ghost" onClick={() => setPicked([])}>
              Clear
            </AtlasButton>
          </div>
          {(['gdp', 'population', 'sol', 'prestige'] as const).map((m) => {
            const max = Math.max(1e-6, ...compareRows.map((r) => r[m]));
            const col = ALL_COLS.find((c) => c.key === m)!;
            return (
              <div key={m} className="ledger-compare-section">
                <div className="section-label">{col.label}</div>
                {compareRows.map((r) => (
                  <div key={r.countryId} className="fiscal-line ledger-compare-matrix-row">
                    <span>{countries[r.countryId]?.shortName ?? r.countryId}</span>
                    <span className="fiscal-line-bar">
                      <span
                        className="fiscal-line-fill"
                        style={{
                          width: `${(r[m] / max) * 100}%`,
                          background: countries[r.countryId]?.color ?? '#9d7738',
                        }}
                      />
                    </span>
                    <span className="num">{col.fmt(r[m])}</span>
                  </div>
                ))}
              </div>
            );
          })}
          {picked.includes(playerCountryId) && ledger.playerHistory.length >= 2 && (
            <div>
              <div className="section-label">Your GDP trend</div>
              <HistoryChart series={ledger.playerHistory} metric="gdp" height={120} />
            </div>
          )}
        </div>
      )}
    </div>
  );
});

function GroupRows({
  title,
  list,
  cols,
  playerCountryId,
  picked,
  onPick,
  countries,
}: {
  title: string;
  list: readonly LedgerCountryRow[];
  cols: readonly ColDef[];
  playerCountryId: number;
  picked: readonly number[];
  onPick: (id: number) => void;
  countries: ReturnType<typeof getBookmarkCountries>;
}) {
  return (
    <>
      {title && (
        <tr>
          <td colSpan={cols.length + 2} className="ledger-group-head">
            {title} · {list.length}
          </td>
        </tr>
      )}
      {list.map((r) => {
        const seed = countries[r.countryId];
        const isMe = r.countryId === playerCountryId;
        return (
          <tr key={r.countryId} className={isMe ? 'ledger-row-me' : undefined}>
            <td>
              <input
                type="checkbox"
                checked={picked.includes(r.countryId)}
                onChange={() => onPick(r.countryId)}
                aria-label={`Compare ${seed?.shortName ?? r.countryId}`}
              />
            </td>
            <td>
              <button
                type="button"
                className="atlas-inline-link row-center u-gap-1"
                onClick={() => openEntityRef({ kind: 'country', countryId: r.countryId })}
                title={`Inspect ${seed?.name ?? `Realm ${r.countryId}`} dossier`}
              >
                <span
                  className="ledger-swatch"
                  style={{ background: seed?.color ?? '#888' }}
                />
                <span>{seed?.shortName ?? `C${r.countryId}`}</span>
              </button>
            </td>
            {cols.map((c) => (
              <td key={c.key} className="num">
                {c.fmt(r[c.key])}
              </td>
            ))}
          </tr>
        );
      })}
    </>
  );
}

const DrillTab = memo(function DrillTab() {
  const graph = useStoreSlice((s) => s.graph);
  const owners = useStoreSlice((s) => s.mapBuffers?.stateOwners ?? null);
  const stateDev = useStoreSlice((s) => s.mapBuffers?.stateDevelopment ?? null);
  const bookmark = useStoreSlice((s) => s.bookmark);
  const playerCountryId = useStoreSlice((s) => s.playerCountryId);
  const inspector = useStoreSlice((s) => s.stateInspector);
  const countries = getBookmarkCountries(bookmark);
  const [countryId, setCountryId] = useState<number>(playerCountryId);
  const [stateId, setStateId] = useState<number | null>(null);
  const [provinceSearch, setProvinceSearch] = useState('');
  const [provinceSort, setProvinceSort] = useState<'name' | 'gdp' | 'pop' | 'unrest'>('gdp');

  const states = useMemo(() => {
    if (!graph || !owners) return [];
    const q = provinceSearch.trim().toLowerCase();
    const list = graph.states
      .filter((st) => owners[st.id] === countryId)
      .filter((st) => !q || st.name.toLowerCase().includes(q) || st.terrain.toLowerCase().includes(q));

    const devScore = (id: number) => (stateDev && id < stateDev.length ? stateDev[id] : 0);
    const popProxy = (st: (typeof list)[number]) =>
      Math.max(1, st.areaKm2) * (1 + devScore(st.id) * 0.25);
    const unrestProxy = (st: (typeof list)[number]) =>
      inspector && inspector.stateId === st.id ? inspector.unrest : 0;

    return [...list].sort((a, b) => {
      if (provinceSort === 'name') return a.name.localeCompare(b.name);
      if (provinceSort === 'gdp') return devScore(b.id) - devScore(a.id) || a.name.localeCompare(b.name);
      if (provinceSort === 'pop') return popProxy(b) - popProxy(a);
      return unrestProxy(b) - unrestProxy(a) || a.name.localeCompare(b.name);
    });
  }, [graph, owners, countryId, provinceSearch, provinceSort, stateDev, inspector]);

  const slotMap = inspector && stateId === inspector.stateId ? inspector.buildings : null;

  return (
    <div className="col-gap-md">
      <div className="card">
        <div className="row-between ledger-drill-controls">
          <select
            className="atlas-select"
            value={countryId}
            onChange={(e) => {
              setCountryId(Number(e.target.value));
              setStateId(null);
            }}
          >
            {countries.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <input
            type="text"
            className="atlas-input ledger-search-input"
            placeholder="Filter provinces…"
            value={provinceSearch}
            onChange={(e) => setProvinceSearch(e.target.value)}
            aria-label="Filter provinces"
          />
          <div className="row-center u-gap-1">
            <span className="muted u-fs-sm">Sort</span>
            {(
              [
                ['gdp', 'GDP'],
                ['pop', 'Pop'],
                ['unrest', 'Unrest'],
                ['name', 'A–Z'],
              ] as const
            ).map(([k, lbl]) => (
              <AtlasButton
                key={k}
                size="sm"
                active={provinceSort === k}
                onClick={() => setProvinceSort(k)}
              >
                {lbl}
              </AtlasButton>
            ))}
          </div>
          <span className="badge num">{states.length} provinces</span>
        </div>
      </div>

      <div className="card">
        <div className="card-title">
          <span className="u-row u-gap-2">
            <span className="folio-icon-badge is-sm">
              <UiIcon name="europe" size={18} />
            </span>
            <span>Provinces</span>
          </span>
        </div>
        {states.length === 0 ? (
          <EmptyActionState
            icon="search"
            title="No Matching Provinces"
            hint="Clear your province filter or pick another realm above."
            actionLabel={provinceSearch ? 'Clear Filter' : undefined}
            onAction={provinceSearch ? () => setProvinceSearch('') : undefined}
          />
        ) : (
          <div className="col-gap-sm">
            {states.map((st) => {
              const dev = stateDev && st.id < stateDev.length ? stateDev[st.id] : 0;
              return (
                <button
                  key={st.id}
                  type="button"
                  className={`diplo-roster-row ${stateId === st.id ? 'active' : ''}`}
                  onClick={() => {
                    setStateId(st.id);
                    locateStateOnGlobe(st.id);
                  }}
                >
                  <span className="u-fw-bold">{st.name}</span>
                  <span className="muted u-fs-sm num">
                    {st.terrain.charAt(0).toUpperCase() + st.terrain.slice(1)}
                    {st.coastal ? ' · Coastal' : ''}
                    {dev > 0 ? ` · Dev ${dev.toFixed(1)}` : ''}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {stateId !== null && (
        <div className="card card-brass">
          <div className="card-title">
            <span className="u-row u-gap-2">
              <span className="folio-icon-badge is-sm">
                <UiIcon name="construction" size={18} />
              </span>
              <span>Buildings</span>
            </span>
          </div>
          {slotMap ? (
            <div className="col-gap-sm">
              {slotMap
                .filter((b) => b.level > 0)
                .map((b) => (
                  <div key={b.buildingId} className="row-between ledger-drill-building-row">
                    <span className="u-row u-gap-2">
                      <BuildingIcon buildingId={b.buildingId} size={32} />
                      <span>{BUILDINGS[b.buildingId]?.name ?? `Building ${b.buildingId}`}</span>
                    </span>
                    <span className="num">Level {b.level}</span>
                  </div>
                ))}
              {slotMap.every((b) => b.level === 0) && (
                <div className="muted">No buildings yet.</div>
              )}
            </div>
          ) : (
            <div className="muted u-fs-sm">
              Province selected on the globe — building detail loads in the Province panel (F1).
            </div>
          )}
        </div>
      )}
    </div>
  );
});

const AI_DOMAIN_META: readonly { bit: number; label: string; icon: UiIconName }[] = [
  { bit: 0, label: 'Economy', icon: 'construction' },
  { bit: 1, label: 'Trade', icon: 'trade' },
  { bit: 2, label: 'Budget', icon: 'tax' },
  { bit: 3, label: 'Military', icon: 'war' },
  { bit: 4, label: 'Diplomacy', icon: 'envoys' },
  { bit: 5, label: 'Research', icon: 'literacy' },
  { bit: 6, label: 'Politics', icon: 'legitimacy' },
];

const AiLogTab = memo(function AiLogTab() {
  const aiActionLog = useStoreSlice((s) => s.aiActionLog);
  const aiAutoMask = useStoreSlice((s) => s.aiAutoMask);
  const activeDomains = AI_DOMAIN_META.filter((d) => (aiAutoMask & (1 << d.bit)) !== 0);

  useEffect(() => {
    requestAutomationView();
  }, []);

  return (
    <div className="col-gap-md">
      <div className="card">
        <div className="card-title">
          <span className="u-row u-gap-2">
            <span className="folio-icon-badge is-sm">
              <UiIcon name="cabinet" size={18} />
            </span>
            <span>AI Minister Log</span>
          </span>
          <span className="badge badge-brass num">
            {activeDomains.length}/7 domains delegated
          </span>
        </div>

        {activeDomains.length > 0 && (
          <div className="badge-row ledger-ai-domains">
            {activeDomains.map((d) => (
              <span key={d.bit} className="badge badge-sage u-row u-gap-1">
                <UiIcon name={d.icon} size={13} />
                <span>{d.label}: Auto</span>
              </span>
            ))}
          </div>
        )}

        {aiActionLog.length === 0 ? (
          <EmptyActionState
            icon="cabinet"
            title="No Automated Actions Recorded"
            hint="Delegate economy, trade, diplomacy, or research domains to AI ministers via the Ministers control in the top bar."
            actionLabel="Inspect Politics & Cabinet"
            onAction={() => setActiveDrawer('politics', true)}
          />
        ) : (
          <div className="col-gap-sm">
            {aiActionLog
              .slice()
              .reverse()
              .map((entry, idx) => (
                <div key={`${entry.date}-${idx}`} className="row-between ledger-ai-log-row">
                  <span className="u-row u-gap-2 u-min-w-0">
                    <span className="badge badge-brass num ledger-ai-date">{entry.date}</span>
                    <strong className="ledger-ai-domain">{entry.domain}</strong>
                    <span className="u-min-w-0">{entry.summary}</span>
                  </span>
                </div>
              ))}
          </div>
        )}
      </div>
    </div>
  );
});

export const LedgerPanel = memo(function LedgerPanel() {
  const [tab, setTab] = useState<'overview' | 'explorer' | 'drill' | 'ai'>('overview');
  return (
    <div className="col-gap-md ledger-root">
      <div className="subtabs">
        {(
          [
            ['overview', 'Overview', 'gdp' as UiIconName],
            ['explorer', 'Power Matrix', 'filter' as UiIconName],
            ['drill', 'Provinces & Buildings', 'europe' as UiIconName],
            ['ai', 'AI Minister Log', 'cabinet' as UiIconName],
          ] as const
        ).map(([id, label, icon]) => (
          <button
            key={id}
            type="button"
            className={`subtab-btn ledger-tab-btn ${tab === id ? 'active' : ''}`}
            onClick={() => setTab(id)}
          >
            <UiIcon name={icon} size={20} />
            <span>{label}</span>
          </button>
        ))}
      </div>
      <div className="ledger-scroll-body">
        {tab === 'overview' && <OverviewTab />}
        {tab === 'explorer' && <ExplorerTab />}
        {tab === 'drill' && <DrillTab />}
        {tab === 'ai' && <AiLogTab />}
      </div>
    </div>
  );
});
