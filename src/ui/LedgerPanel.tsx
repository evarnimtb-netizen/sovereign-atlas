import { memo, useMemo, useState } from 'react';
import { BUILDINGS } from '../data/buildings.ts';
import { LAW_CATEGORIES } from '../data/politics.ts';
import { getBookmarkCountries } from '../data/scenario1836.ts';
import type { HistorySeriesPoint, LedgerCountryRow } from '../types/sim.ts';
import { AtlasButton } from './AtlasButton.tsx';
import {
  fmtCompact,
  fmtPct,
  locateStateOnGlobe,
  openDiplomacyWith,
  openEntityRef,
  useStoreSlice,
} from '../store/gameStore.ts';

type SortKey = 'gdp' | 'gdpPerCapita' | 'population' | 'sol' | 'literacy' | 'prestige';
type ChartMetric = 'gdp' | 'sol' | 'population' | 'treasury';

const METRIC_META: Readonly<
  Record<ChartMetric, { label: string; color: string; fill: string; fmt: (v: number) => string }>
> = {
  gdp: {
    label: 'Gross Domestic Product',
    color: 'var(--laurel)',
    fill: 'rgba(31, 89, 55, 0.14)',
    fmt: (v) => `£${fmtCompact(v)}`,
  },
  sol: {
    label: 'Standard of Living',
    color: 'var(--indigo)',
    fill: 'rgba(31, 76, 102, 0.14)',
    fmt: (v) => v.toFixed(1),
  },
  population: {
    label: 'Total Population',
    color: 'var(--plum)',
    fill: 'rgba(91, 52, 92, 0.14)',
    fmt: (v) => fmtCompact(v),
  },
  treasury: {
    label: 'Crown Treasury',
    color: 'var(--brass)',
    fill: 'rgba(157, 119, 56, 0.16)',
    fmt: (v) => `£${fmtCompact(v)}`,
  },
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
        <div className="col-gap-sm" style={{ padding: '4px 2px' }}>
          <div className="row-between muted" style={{ fontSize: 10 }}>
            <span>Top European Powers · {meta.label}</span>
            <span>Time series records as months pass</span>
          </div>
          {top6.map((r) => {
            const seed = countries[r.countryId];
            const isMe = r.countryId === playerCountryId;
            return (
              <div
                key={r.countryId}
                className="fiscal-line"
                style={{
                  gridTemplateColumns: '98px 1fr 68px',
                  fontWeight: isMe ? 700 : 500,
                }}
              >
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {isMe ? '★ ' : ''}{seed?.shortName ?? `C${r.countryId}`}
                </span>
                <span className="fiscal-line-bar" style={{ height: 9 }}>
                  <span
                    className="fiscal-line-fill"
                    style={{
                      width: `${Math.max(4, (r[metric] / maxVal) * 100)}%`,
                      background: isMe ? '#9d7738' : (seed?.color ?? meta.color),
                    }}
                  />
                </span>
                <span className="num" style={{ textAlign: 'right' }}>{meta.fmt(r[metric])}</span>
              </div>
            );
          })}
        </div>
      );
    }
    return (
      <div className="empty-state" style={{ padding: 24 }}>
        Run time to record history.
      </div>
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
    <svg width="100%" height={h} viewBox={`0 0 ${w} ${h}`} style={{ display: 'block' }}>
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
              stroke="rgba(74, 53, 36, 0.2)"
              strokeDasharray={f === 0 ? undefined : '3 3'}
            />
            <text
              x={padL - 5}
              y={y + 3}
              textAnchor="end"
              fontSize={9.5}
              fill="#574434"
              fontFamily="monospace"
            >
              {meta.fmt(val)}
            </text>
          </g>
        );
      })}

      <line x1={padL} y1={padT} x2={padL} y2={padT + plotH} stroke="rgba(74, 53, 36, 0.34)" />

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
        stroke="#fbf6ea"
        strokeWidth={1.4}
      />

      <text x={padL} y={h - 6} fontSize={10} fill="#574434" fontFamily="monospace">
        {series[0].year}
      </text>
      {midPoint && (
        <text
          x={padL + plotW / 2}
          y={h - 6}
          textAnchor="middle"
          fontSize={10}
          fill="#574434"
          fontFamily="monospace"
        >
          {midPoint.year}
        </text>
      )}
      <text
        x={w - padR}
        y={h - 6}
        textAnchor="end"
        fontSize={10}
        fill="#574434"
        fontFamily="monospace"
      >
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
      className="building-card"
      onClick={onSelect}
      style={{
        textAlign: 'left',
        cursor: 'pointer',
        borderColor: active ? meta.color : undefined,
        background: active ? 'var(--sovereign-bg)' : undefined,
      }}
    >
      <div className="row-between" style={{ width: '100%' }}>
        <span className="stat-box-label">{metric.toUpperCase()}</span>
        <span className="num" style={{ fontSize: 11.5, fontWeight: 700, color: meta.color }}>
          {latest !== null ? meta.fmt(latest) : '—'}
        </span>
      </div>
      {pts ? (
        <svg width="100%" height={36} viewBox="0 0 140 36" style={{ display: 'block' }}>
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
        <div className="muted num" style={{ fontSize: 10, padding: '6px 0' }}>
          {fallbackRank && totalPowers
            ? `European Rank #${fallbackRank} of ${totalPowers}`
            : 'Opening baseline'}
        </div>
      )}
      <div className="row-between" style={{ width: '100%', fontSize: 9.5 }}>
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
    return <div className="empty-state">Waiting for Grand Ledger…</div>;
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
  const arrow = (k: SortKey) => (sortBy === k ? (sortAsc ? ' ▲' : ' ▼') : '');

  return (
    <div
      className="folio-grid-2"
      style={{ '--folio-cols': '1.45fr 1fr' } as React.CSSProperties}
    >
      {/* Column 1: 28-Power Sortable European Ledger */}
      <div className="folio-col">
        <div className="card">
          <div className="row-between" style={{ marginBottom: 8, gap: 8 }}>
            <div className="card-title" style={{ margin: 0, border: 'none', padding: 0 }}>
              <span>European Powers Ledger ({ledger.year})</span>
            </div>
            <input
              type="text"
              className="atlas-input"
              style={{ width: 190 }}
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
                <th style={{ cursor: 'pointer' }} onClick={() => handleSort('gdp')}>
                  GDP{arrow('gdp')}
                </th>
                <th style={{ cursor: 'pointer' }} onClick={() => handleSort('gdpPerCapita')}>
                  £/cap{arrow('gdpPerCapita')}
                </th>
                <th style={{ cursor: 'pointer' }} onClick={() => handleSort('population')}>
                  Pop{arrow('population')}
                </th>
                <th style={{ cursor: 'pointer' }} onClick={() => handleSort('sol')}>
                  SoL{arrow('sol')}
                </th>
                <th style={{ cursor: 'pointer' }} onClick={() => handleSort('literacy')}>
                  Lit{arrow('literacy')}
                </th>
                <th style={{ cursor: 'pointer' }} onClick={() => handleSort('prestige')}>
                  Prestige{arrow('prestige')}
                </th>
                <th style={{ textAlign: 'right' }}>Actions</th>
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
                  <tr
                    key={row.countryId}
                    style={{
                      background: isMe ? 'rgba(157, 119, 56, 0.22)' : undefined,
                      fontWeight: isMe ? 700 : undefined,
                    }}
                  >
                    <td className="num muted">{idx + 1}</td>
                    <td>
                      <div className="row-center" style={{ gap: 5 }}>
                        <span
                          style={{
                            width: 9,
                            height: 9,
                            borderRadius: 1,
                            background: seed?.color ?? '#888',
                            border: '1px solid rgba(0,0,0,0.4)',
                            flexShrink: 0,
                          }}
                        />
                        <span>{seed?.shortName ?? `C${row.countryId}`}</span>
                      </div>
                    </td>
                    <td className="muted" style={{ fontSize: 10 }}>
                      {govName}
                    </td>
                    <td className="num">£{fmtCompact(row.gdp)}</td>
                    <td className="num">£{row.gdpPerCapita.toFixed(1)}</td>
                    <td className="num">{fmtCompact(row.population)}</td>
                    <td className="num">{row.sol.toFixed(1)}</td>
                    <td className="num">{fmtPct(row.literacy)}</td>
                    <td className="num">{Math.round(row.prestige)}</td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <div className="row-center" style={{ justifyContent: 'flex-end', gap: 3 }}>
                        {cap && (
                          <button
                            type="button"
                            className="btn btn-xs"
                            onClick={() => locateStateOnGlobe(cap.id)}
                          >
                            Locate
                          </button>
                        )}
                        {!isMe && (
                          <button
                            type="button"
                            className="btn btn-xs"
                            onClick={() => openDiplomacyWith(row.countryId)}
                          >
                            Diplo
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
            <div className="row-between" style={{ marginBottom: 7 }}>
              <div className="row-center" style={{ gap: 7 }}>
                <span
                  className="nation-crest"
                  style={{ background: playerSeed?.color ?? '#9d7738', width: 18, height: 18 }}
                />
                <strong style={{ fontFamily: 'var(--font-display)', fontSize: 16 }}>
                  {playerSeed?.name ?? 'Your Realm'} — Standing
                </strong>
              </div>
              <span className="badge badge-brass num">
                {playerRanks.total} European Powers
              </span>
            </div>

            <div className="stat-grid-3">
              <div className="stat-box">
                <div className="stat-box-label">GDP Rank</div>
                <div className="stat-box-val">
                  #{playerRanks.gdp} · {fmtCompact(playerRanks.row.gdp)}
                </div>
              </div>
              <div className="stat-box">
                <div className="stat-box-label">£/Capita Rank</div>
                <div className="stat-box-val">
                  #{playerRanks.gdpPerCapita} · £{playerRanks.row.gdpPerCapita.toFixed(1)}
                </div>
              </div>
              <div className="stat-box">
                <div className="stat-box-label">Population Rank</div>
                <div className="stat-box-val">
                  #{playerRanks.population} · {fmtCompact(playerRanks.row.population)}
                </div>
              </div>
              <div className="stat-box">
                <div className="stat-box-label">SoL Rank</div>
                <div className="stat-box-val">
                  #{playerRanks.sol} · {playerRanks.row.sol.toFixed(1)}
                </div>
              </div>
              <div className="stat-box">
                <div className="stat-box-label">Literacy Rank</div>
                <div className="stat-box-val">
                  #{playerRanks.literacy} · {fmtPct(playerRanks.row.literacy)}
                </div>
              </div>
              <div className="stat-box">
                <div className="stat-box-label">Prestige Rank</div>
                <div className="stat-box-val">
                  #{playerRanks.prestige} · {Math.round(playerRanks.row.prestige)}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Primary Historical Trajectory / Day-1 Great Powers Comparison Chart */}
        <div className="card">
          <div className="row-between" style={{ marginBottom: 6, flexWrap: 'wrap', gap: 5 }}>
            <div className="card-title" style={{ margin: 0, border: 'none', padding: 0 }}>
              {ledger.playerHistory.length >= 2 ? 'Historical Trajectory' : 'Great Powers Comparison'}
            </div>
            <div className="row-center" style={{ gap: 3 }}>
              {(['gdp', 'sol', 'population', 'treasury'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  className={`btn btn-xs ${chartMetric === m ? 'btn-active' : ''}`}
                  onClick={() => setChartMetric(m)}
                >
                  {m.toUpperCase()}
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
            <span>Macro Series</span>
          </div>
          <div className="stat-grid">
            {(['gdp', 'sol', 'population', 'treasury'] as const).map((m) => {
              const rankMap: Record<ChartMetric, number | undefined> = {
                gdp: playerRanks?.gdp,
                sol: playerRanks?.sol,
                population: playerRanks?.population,
                treasury: [...ledger.countries]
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
  fmt: (v: number) => string;
}

const ALL_COLS: readonly ColDef[] = [
  { key: 'gdp', label: 'GDP', fmt: (v) => fmtCompact(v) },
  { key: 'gdpPerCapita', label: '£/cap', fmt: (v) => v.toFixed(1) },
  { key: 'population', label: 'Population', fmt: (v) => fmtCompact(v) },
  { key: 'sol', label: 'SoL', fmt: (v) => v.toFixed(1) },
  { key: 'literacy', label: 'Literacy', fmt: (v) => fmtPct(v) },
  { key: 'treasury', label: 'Treasury', fmt: (v) => fmtCompact(v) },
  { key: 'debt', label: 'Debt', fmt: (v) => fmtCompact(v) },
  { key: 'militaryPower', label: 'Military', fmt: (v) => fmtCompact(v) },
  { key: 'prestige', label: 'Prestige', fmt: (v) => String(Math.round(v)) },
  { key: 'techLevel', label: 'Tech Era', fmt: (v) => String(v) },
  { key: 'stateCount', label: 'Provinces', fmt: (v) => String(v) },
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

  if (!ledger) return <div className="empty-state">Waiting for Grand Ledger…</div>;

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
        <div className="row-between" style={{ gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
          <input
            type="text"
            className="atlas-input"
            style={{ width: 190 }}
            placeholder="Search powers…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <div className="row-center" style={{ gap: 4 }}>
            <span className="muted" style={{ fontSize: 10.5 }}>Group</span>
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
          <div className="badge-row" style={{ marginBottom: 8 }}>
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
              <th style={{ width: 22 }} aria-label="Compare" />
              <th>Polity</th>
              {cols.map((c) => (
                <th
                  key={c.key}
                  style={{ cursor: 'pointer' }}
                  onClick={() => {
                    if (sortBy === c.key) setAsc((v) => !v);
                    else {
                      setSortBy(c.key);
                      setAsc(false);
                    }
                  }}
                >
                  {c.label}
                  {sortBy === c.key ? (asc ? ' ▲' : ' ▼') : ''}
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
            <span>Comparison</span>
            <AtlasButton size="sm" variant="ghost" onClick={() => setPicked([])}>
              Clear
            </AtlasButton>
          </div>
          {(['gdp', 'population', 'sol', 'prestige'] as const).map((m) => {
            const max = Math.max(1e-6, ...compareRows.map((r) => r[m]));
            const col = ALL_COLS.find((c) => c.key === m)!;
            return (
              <div key={m} style={{ marginBottom: 6 }}>
                <div className="section-label">{col.label}</div>
                {compareRows.map((r) => (
                  <div key={r.countryId} className="fiscal-line" style={{ gridTemplateColumns: '90px 1fr 60px' }}>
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
          <tr key={r.countryId} style={{ background: isMe ? 'rgba(157, 119, 56, 0.22)' : undefined }}>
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
                className="atlas-inline-link row-center"
                style={{ gap: 5 }}
                onClick={() => openEntityRef({ kind: 'country', countryId: r.countryId })}
                title={`Inspect ${seed?.name ?? `Realm ${r.countryId}`} dossier`}
              >
                <span
                  style={{
                    width: 9,
                    height: 9,
                    borderRadius: 1,
                    background: seed?.color ?? '#888',
                    border: '1px solid rgba(0,0,0,0.4)',
                  }}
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
  const bookmark = useStoreSlice((s) => s.bookmark);
  const playerCountryId = useStoreSlice((s) => s.playerCountryId);
  const inspector = useStoreSlice((s) => s.stateInspector);
  const countries = getBookmarkCountries(bookmark);
  const [countryId, setCountryId] = useState<number>(playerCountryId);
  const [stateId, setStateId] = useState<number | null>(null);

  const states = useMemo(() => {
    if (!graph || !owners) return [];
    return graph.states.filter((st) => owners[st.id] === countryId);
  }, [graph, owners, countryId]);

  const slotMap = inspector && stateId === inspector.stateId ? inspector.buildings : null;

  return (
    <div className="col-gap-md">
      <div className="card">
        <div className="row-between" style={{ gap: 8 }}>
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
          <span className="badge num">{states.length} provinces</span>
        </div>
      </div>

      <div className="card">
        <div className="card-title">
          <span>Provinces</span>
        </div>
        <div className="col-gap-sm">
          {states.map((st) => (
            <button
              key={st.id}
              type="button"
              className={`diplo-roster-row ${stateId === st.id ? 'active' : ''}`}
              onClick={() => {
                setStateId(st.id);
                locateStateOnGlobe(st.id);
              }}
            >
              <span style={{ fontWeight: 600 }}>{st.name}</span>
              <span className="muted" style={{ fontSize: 10.5 }}>
                {st.terrain.charAt(0).toUpperCase() + st.terrain.slice(1)}
                {st.coastal ? ' · Coastal' : ''}
              </span>
            </button>
          ))}
        </div>
      </div>

      {stateId !== null && (
        <div className="card card-brass">
          <div className="card-title">
            <span>Buildings</span>
          </div>
          {slotMap ? (
            <div className="col-gap-sm">
              {slotMap
                .filter((b) => b.level > 0)
                .map((b) => (
                  <div key={b.buildingId} className="row-between" style={{ fontSize: 11.5 }}>
                    <span>{BUILDINGS[b.buildingId]?.name ?? `Building ${b.buildingId}`}</span>
                    <span className="num">Lv.{b.level}</span>
                  </div>
                ))}
              {slotMap.every((b) => b.level === 0) && <div className="muted">No buildings yet.</div>}
            </div>
          ) : (
            <div className="muted" style={{ fontSize: 11 }}>
              Province selected on the globe — building detail loads in the Province panel (F1).
            </div>
          )}
        </div>
      )}
    </div>
  );
});

const AiLogTab = memo(function AiLogTab() {
  return (
    <div className="card">
      <div className="card-title">
        <span>AI Minister Log</span>
      </div>
      <div className="empty-state" style={{ padding: 14 }}>
        No automated actions recorded yet. Delegate domains with the Ministers button in the top bar.
      </div>
    </div>
  );
});

export const LedgerPanel = memo(function LedgerPanel() {
  const [tab, setTab] = useState<'overview' | 'explorer' | 'drill' | 'ai'>('overview');
  return (
    <div className="col-gap-md" style={{ minHeight: 0, height: '100%' }}>
      <div className="subtabs">
        {(
          [
            ['overview', 'Overview'],
            ['explorer', 'Power Matrix'],
            ['drill', 'Provinces & Buildings'],
            ['ai', 'AI Minister Log'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={`subtab-btn ${tab === id ? 'active' : ''}`}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>
      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
        {tab === 'overview' && <OverviewTab />}
        {tab === 'explorer' && <ExplorerTab />}
        {tab === 'drill' && <DrillTab />}
        {tab === 'ai' && <AiLogTab />}
      </div>
    </div>
  );
});
