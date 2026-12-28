import { memo, useMemo, useState, type ReactNode } from 'react';
import { getCountryChronicle, type CountryChronicle } from '../data/countryChronicles.ts';
import { getRegimeFlagSpec, type FlagSpec } from '../data/flags.ts';
import { LAW_CATEGORIES } from '../data/politics.ts';
import { BOOKMARKS, getBookmarkCountries } from '../data/scenario1836.ts';
import {
  flyToState,
  fmtCompact,
  fmtMoney,
  fmtPct,
  loadGame,
  selectRandomNation,
  setBookmark,
  setSelectedState,
  startCampaign,
  switchPlayerCountry,
  useStoreSlice,
} from '../store/gameStore.ts';
import { CountryFlag } from './CountryFlag.tsx';
import { GLOSSARY } from './glossary.ts';
import { NestedTooltip } from './NestedTooltip.tsx';
import { realmTitleFor } from './realmTitle.ts';
import { resolveAtlasSkin, resolveFlagForm } from './skinResolver.ts';

type RosterFilter = 'all' | 'great' | 'city' | 'republic';

const GREAT_POWER_KEYS = new Set([
  'france',
  'england',
  'spain',
  'austria',
  'prussia',
  'russia',
  'ottoman',
  'poland',
  'sweden',
  'dutch',
]);

const CITY_STATE_KEYS = new Set([
  'venice',
  'genoa',
  'ragusa',
  'hamburg',
  'lubeck',
  'frankfurt',
  'danzig',
  'lucca',
  'geneva',
  'malta',
]);

const ROLE_LABELS: Record<string, string> = {
  ruler: 'Head of State',
  chancellor: 'Chancellor',
  treasurer: 'Treasurer',
  marshal: 'Field Marshal',
  admiral: 'Grand Admiral',
};

const ROLE_BRIEF: Record<string, string> = {
  ruler: 'Directs sovereign policy, balances factions, and anchors national legitimacy.',
  chancellor: 'Governs provincial administration, bureaucracy throughput, and legislative passage.',
  treasurer: 'Oversees crown revenues, coinage, sovereign credit, and market stability.',
  marshal: 'Commands land theaters, army doctrine, siege logistics, and frontline morale.',
  admiral: 'Protects sea lanes, convoy lifelines, blockades, and overseas trade projection.',
};

const ROLE_PRIMARY_DOMAIN: Record<
  string,
  { key: 'admin' | 'econ' | 'diplo' | 'military'; label: string; color: string }
> = {
  ruler: { key: 'admin', label: 'Statecraft', color: '#8f6920' },
  chancellor: { key: 'admin', label: 'Administration', color: '#33507a' },
  treasurer: { key: 'econ', label: 'Treasury & Finance', color: '#266b43' },
  marshal: { key: 'military', label: 'Military Command', color: '#8e2820' },
  admiral: { key: 'diplo', label: 'Maritime & Trade', color: '#256c75' },
};

function MinisterOfficeEmblem({ role }: { role: string }) {
  const palette: Record<string, { bg: string; ink: string }> = {
    ruler: { bg: 'linear-gradient(145deg, #6e2024, #3d0f13)', ink: '#f7d87c' },
    chancellor: { bg: 'linear-gradient(145deg, #274469, #152740)', ink: '#f4e0a3' },
    treasurer: { bg: 'linear-gradient(145deg, #23593a, #123622)', ink: '#f3d478' },
    marshal: { bg: 'linear-gradient(145deg, #75251c, #44120c)', ink: '#f2d084' },
    admiral: { bg: 'linear-gradient(145deg, #1d5761, #0f343b)', ink: '#f2dba0' },
  };
  const pal = palette[role] ?? palette.chancellor;

  return (
    <span
      className="council-emblem-medallion"
      style={{ background: pal.bg, color: pal.ink }}
      aria-hidden="true"
    >
      <svg
        width={16}
        height={16}
        viewBox="0 0 20 20"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.65}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {role === 'ruler' && (
          <>
            <path d="M3 14.5h14l1-7.5-4.2 3L10 4.5 6.2 10 2 7l1 7.5z" />
            <path d="M3.5 17h13" />
          </>
        )}
        {role === 'chancellor' && (
          <>
            <path d="M16.5 3.5c-4 .5-7.5 3.3-9 7.2l-1.3 3.6-2.2 2.2 2.2-1 3.6-1.3c3.9-1.5 6.7-5 7.2-9z" />
            <path d="M7.5 12.5L13 7" />
          </>
        )}
        {role === 'treasurer' && (
          <>
            <path d="M10 3v14M6 17h8M4 6.5h12" />
            <path d="M4 6.5L2.5 11.5a2 2 0 0 0 3 0L4 6.5zM16 6.5l-1.5 5a2 2 0 0 0 3 0l-1.5-5z" />
          </>
        )}
        {role === 'marshal' && (
          <>
            <path d="M4.5 15.5L15.5 4.5M12.5 4l3.5 3.5M4.5 4.5l11 11M4 7.5L7.5 4" />
          </>
        )}
        {role === 'admiral' && (
          <>
            <circle cx={10} cy={5.5} r={2} />
            <path d="M10 7.5V16.5M6.5 10h7M4.5 13a5.5 5.5 0 0 0 11 0" />
          </>
        )}
        {!palette[role] && <circle cx={10} cy={10} r={5} />}
      </svg>
    </span>
  );
}

function StatFieldIcon({ kind }: { kind: 'pop' | 'output' | 'literacy' | 'treasury' }) {
  return (
    <svg
      width={13}
      height={13}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ color: 'var(--brass-dark)', flexShrink: 0 }}
      aria-hidden="true"
    >
      {kind === 'pop' && (
        <>
          <circle cx={8} cy={6.5} r={2.6} />
          <path d="M3.5 16a4.5 4.5 0 0 1 9 0" />
          <circle cx={14} cy={7.5} r={2} />
          <path d="M12.5 15.5a3.5 3.5 0 0 1 4.5-2" />
        </>
      )}
      {kind === 'output' && (
        <>
          <path d="M3 16.5h14M5 16.5V11M10 16.5V7.5M15 16.5V4.5" />
          <path d="M4.5 9.5l5-4 5.5-2" />
        </>
      )}
      {kind === 'literacy' && (
        <path d="M2.5 4.5h5a2.5 2.5 0 0 1 2.5 2.5v9.5a2 2 0 0 0-2-2H2.5V4.5zM17.5 4.5h-5A2.5 2.5 0 0 0 10 7v9.5a2 2 0 0 1 2-2h5.5V4.5z" />
      )}
      {kind === 'treasury' && (
        <>
          <ellipse cx={10} cy={6.5} rx={5.8} ry={2.6} />
          <path d="M4.2 6.5v4c0 1.4 2.6 2.6 5.8 2.6s5.8-1.2 5.8-2.6v-4" />
          <path d="M4.2 10.5v3.5c0 1.4 2.6 2.6 5.8 2.6s5.8-1.2 5.8-2.6v-3.5" />
        </>
      )}
    </svg>
  );
}

function GildedStarPips({ score }: { score: number }) {
  // Score 1..10 mapped cleanly onto 5 gilded pips
  const filled = Math.max(1, Math.min(5, Math.round(score / 2)));
  return (
    <span className="council-stars" aria-label={`${score} out of 10`}>
      {[0, 1, 2, 3, 4].map((i) => (
        <svg
          key={i}
          width={10}
          height={10}
          viewBox="0 0 16 16"
          aria-hidden="true"
          className={i < filled ? 'council-star-on' : 'council-star-off'}
        >
          <path
            d="M8 1.5l2 4.2 4.6.6-3.4 3.2.8 4.6L8 11.9 4 14.1l.8-4.6L1.4 6.3 6 5.7z"
            fill="currentColor"
          />
        </svg>
      ))}
    </span>
  );
}

/** Pure non-interactive miniature SVG regime flag swatch (zero nested <button>!). */
function MiniRegimeFlag({ spec }: { spec: FlagSpec }) {
  const [c0, c1, c2] = spec.colors;
  return (
    <span className="lobby-mini-flag" aria-hidden="true">
      <svg width={28} height={19} viewBox="0 0 30 20">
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

        <rect
          x={0.5}
          y={0.5}
          width={29}
          height={19}
          fill="none"
          stroke="rgba(34, 22, 12, 0.55)"
          strokeWidth={1}
        />
      </svg>
    </span>
  );
}

function ChronicleProse({ chronicle }: { chronicle: CountryChronicle }) {
  const { prose, highlights } = chronicle;
  if (!highlights || highlights.length === 0) {
    return <p className="lobby-chronicle-prose">{prose}</p>;
  }

  // Locate non-overlapping verbatim highlight spans in chronological order
  const spans: Array<{ start: number; end: number; phrase: string; termKey: string }> = [];
  for (const h of highlights) {
    const idx = prose.indexOf(h.phrase);
    if (idx !== -1 && GLOSSARY[h.termKey]) {
      spans.push({ start: idx, end: idx + h.phrase.length, phrase: h.phrase, termKey: h.termKey });
    }
  }
  spans.sort((a, b) => a.start - b.start);

  const nodes: ReactNode[] = [];
  let cursor = 0;
  for (const sp of spans) {
    if (sp.start < cursor) continue;
    if (sp.start > cursor) {
      nodes.push(prose.slice(cursor, sp.start));
    }
    const entry = GLOSSARY[sp.termKey];
    nodes.push(
      <NestedTooltip
        key={`${sp.termKey}-${sp.start}`}
        content={{
          title: entry.title,
          description: entry.description,
          termKeys: entry.relatedTerms,
        }}
      >
        <span className="nt-term lobby-chronicle-term">{sp.phrase}</span>
      </NestedTooltip>,
    );
    cursor = sp.end;
  }
  if (cursor < prose.length) {
    nodes.push(prose.slice(cursor));
  }

  return <p className="lobby-chronicle-prose">{nodes}</p>;
}

function regimeShortLabel(key: string, govLaw: number): string {
  if (CITY_STATE_KEYS.has(key)) return 'City-State';
  if (govLaw === 3 || govLaw === 4) return 'Republic';
  if (govLaw === 2) return 'Constitutional';
  return 'Monarchy';
}

export const LobbyScreen = memo(function LobbyScreen() {
  const bookmark = useStoreSlice((s) => s.bookmark);
  const playerCountryId = useStoreSlice((s) => s.playerCountryId);
  const country = useStoreSlice((s) => s.snapshot?.country ?? null);
  const graph = useStoreSlice((s) => s.graph);
  const skinOverride = useStoreSlice((s) => s.skinOverride);

  const [peekingGlobe, setPeekingGlobe] = useState(false);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<RosterFilter>('all');

  const countries = useMemo(() => getBookmarkCountries(bookmark), [bookmark]);
  const selected = countries[playerCountryId] ?? countries[0];
  const activeBookmarkMeta = BOOKMARKS.find((b) => b.id === bookmark) ?? BOOKMARKS[0];

  const hasSavedCampaign = useMemo(() => {
    try {
      return Boolean(localStorage.getItem('sovereign_atlas_save_v1'));
    } catch {
      return false;
    }
  }, []);

  const activeLaws = country?.laws ?? selected.laws;
  const activeGovLaw = activeLaws[0] ?? selected.laws[0];
  const activeEconLaw = activeLaws[2] ?? selected.laws[2];
  const activeTechLevel = country?.techLevel ?? selected.techLevel;
  const activeSkin =
    skinOverride === 'auto'
      ? resolveAtlasSkin(activeBookmarkMeta.year, activeTechLevel, activeLaws, false, 0)
      : skinOverride;
  const flagForm = resolveFlagForm(activeSkin, activeBookmarkMeta.year, activeLaws);
  const isRepublic = activeGovLaw === 3 || activeGovLaw === 4;
  const selectedRealmTitle = realmTitleFor(
    selected.name,
    activeGovLaw,
    false,
    activeGovLaw === 3,
    activeEconLaw === 4,
  );
  const chronicle = useMemo(
    () => getCountryChronicle(selected.key, bookmark),
    [selected.key, bookmark],
  );

  const filteredCountries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return countries.filter((c) => {
      if (filter === 'great' && !GREAT_POWER_KEYS.has(c.key)) return false;
      if (filter === 'city' && !CITY_STATE_KEYS.has(c.key)) return false;
      if (filter === 'republic' && c.laws[0] !== 3 && c.laws[0] !== 4) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.shortName.toLowerCase().includes(q) ||
        c.capitalHubName.toLowerCase().includes(q)
      );
    });
  }, [countries, filter, search]);

  const handlePickNation = (id: number) => {
    switchPlayerCountry(id);
    const seed = countries[id];
    const cap = graph?.states.find((s) => s.name === seed?.capitalHubName);
    if (cap) {
      flyToState(cap.id);
      setSelectedState(cap.id);
    }
  };

  const handleLoadSaved = () => {
    loadGame();
    startCampaign();
  };

  // Collapsed Live Globe Peek Mode: unobstructed 3D globe clicking with sleek bottom return bar
  if (peekingGlobe) {
    return (
      <div
        style={{
          position: 'fixed',
          left: '50%',
          bottom: 18,
          transform: 'translateX(-50%)',
          zIndex: 26,
          pointerEvents: 'auto',
          maxWidth: 'calc(100vw - 32px)',
        }}
      >
        <div
          className="modal-card"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 14,
            padding: '14px 20px',
            width: 'min(760px, calc(100vw - 40px))',
            maxWidth: 'calc(100vw - 40px)',
            boxSizing: 'border-box',
          }}
        >
          <CountryFlag
            countryId={selected.id}
            bookmark={bookmark}
            skin={activeSkin}
            flagForm="flag"
            governanceLaw={activeGovLaw}
            econLaw={activeEconLaw}
            isRepublic={isRepublic}
            size="topbar"
            title={selectedRealmTitle.fullTitle}
          />
          <div style={{ flex: 1, minWidth: 160, overflow: 'hidden' }}>
            <div
              style={{
                fontSize: 10,
                textTransform: 'uppercase',
                letterSpacing: '0.09em',
                color: 'var(--ink-muted)',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              Showing Live 3D Globe · Click any European Realm
            </div>
            <div
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: 17,
                fontWeight: 700,
                color: 'var(--ink)',
                lineHeight: 1.15,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {selectedRealmTitle.fullTitle}{' '}
              <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-muted)' }}>
                · {activeBookmarkMeta.year} · {selected.capitalHubName}
              </span>
            </div>
          </div>
          <button
            type="button"
            className="icon-btn"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              lineHeight: 1,
              height: 36,
              padding: '0 14px',
              whiteSpace: 'nowrap',
              flexShrink: 0,
            }}
            onClick={() => setPeekingGlobe(false)}
          >
            Return to Setup Window
          </button>
          <button
            type="button"
            className="lobby-start-btn"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              lineHeight: 1,
              flex: 'none',
              flexShrink: 0,
              padding: '1px 18px 0 22px',
              height: 36,
              fontSize: 13.5,
              whiteSpace: 'nowrap',
            }}
            onClick={startCampaign}
          >
            BEGIN CAMPAIGN →
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      role="dialog"
      aria-label="Sovereign Atlas Campaign Setup"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 26,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '20px 28px',
        background:
          'radial-gradient(circle at 50% 45%, rgba(16, 12, 9, 0.42) 0%, rgba(10, 7, 5, 0.72) 100%)',
        pointerEvents: 'auto',
      }}
    >
      <div
        className="modal-card"
        style={{
          width: 'min(1220px, calc(100vw - 48px))',
          height: 'min(780px, calc(100vh - 44px))',
          maxWidth: 'none',
          maxHeight: 'none',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        {/* Full-Width Top Campaign Masthead */}
        <header
          className="modal-header"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 18,
            padding: '16px 22px',
            flexShrink: 0,
          }}
        >
          <div style={{ minWidth: 250 }}>
            <div
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: 25,
                fontWeight: 700,
                letterSpacing: '0.07em',
                textTransform: 'uppercase',
                color: 'var(--cream)',
                lineHeight: 1.05,
              }}
            >
              Sovereign Atlas
            </div>
            <div
              className="num"
              style={{
                fontSize: 11.5,
                color: 'var(--brass-highlight)',
                marginTop: 3,
                letterSpacing: '0.16em',
                fontWeight: 600,
              }}
            >
              1667 — 1936
            </div>
          </div>

          {/* Side-by-Side Era Bookmark Cards (Clean Year + Era Name Only) */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: `repeat(${BOOKMARKS.length}, minmax(0, 1fr))`,
              gap: 10,
              flex: '0 1 560px',
              minWidth: 0,
            }}
          >
            {BOOKMARKS.map((bm) => {
              const active = bookmark === bm.id;
              const eraLabel = bm.title.replace(/^\d{4}\s*[·:—-]\s*/i, '').trim() || bm.title;
              return (
                <button
                  key={bm.id}
                  type="button"
                  onClick={() => setBookmark(bm.id)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    padding: '10px 14px',
                    borderRadius: 'var(--radius-sm)',
                    border: active
                      ? '1.5px solid var(--brass-highlight)'
                      : '1px solid rgba(223, 193, 127, 0.28)',
                    background: active
                      ? 'linear-gradient(180deg, rgba(197, 155, 78, 0.26), rgba(117, 86, 34, 0.22))'
                      : 'rgba(18, 12, 8, 0.34)',
                    color: 'var(--cream)',
                    cursor: 'pointer',
                    boxShadow: active
                      ? 'inset 0 1px 0 rgba(255, 244, 210, 0.28)'
                      : 'none',
                    transition: 'border-color 120ms ease, background 120ms ease',
                  }}
                >
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 8,
                      minWidth: 0,
                    }}
                  >
                    <span
                      className="num"
                      style={{
                        fontFamily: 'var(--font-display)',
                        fontSize: 15,
                        fontWeight: 700,
                        color: active ? 'var(--brass-highlight)' : 'var(--cream)',
                        flexShrink: 0,
                      }}
                    >
                      {bm.year}
                    </span>
                    <span style={{ opacity: 0.45, flexShrink: 0 }}>·</span>
                    <span
                      style={{
                        fontFamily: 'var(--font-display)',
                        fontSize: 13.5,
                        fontWeight: 600,
                        color: active ? 'var(--cream)' : 'var(--cream-muted)',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {eraLabel}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </header>

        {/* 3-Column Widescreen Desktop Setup Body */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '0.92fr 1.2fr 1.18fr',
            gap: 14,
            flex: 1,
            minHeight: 0,
            overflow: 'hidden',
            padding: '14px 22px',
          }}
        >
          {/* Left Column: All 28 Playable European Polities Directory */}
          <section
            aria-label="Playable European Polities"
            className="card"
            style={{
              display: 'flex',
              flexDirection: 'column',
              minHeight: 0,
              overflow: 'hidden',
              margin: 0,
              padding: 10,
              gap: 8,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 6,
              }}
            >
              <span
                style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: 14,
                  fontWeight: 700,
                  color: 'var(--ink)',
                }}
              >
                European Polities
              </span>
              <span className="badge">{filteredCountries.length} / {countries.length}</span>
            </div>

            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search realm or capital…"
              aria-label="Search European polities"
              style={{
                width: '100%',
                height: 30,
                padding: '0 9px',
                borderRadius: 'var(--radius-xs)',
                border: '1px solid var(--parchment-line)',
                background: 'var(--parchment-well)',
                color: 'var(--ink)',
                fontSize: 12,
                boxShadow: 'inset 0 1px 3px rgba(42, 31, 22, 0.16)',
              }}
            />

            <div className="subtabs" style={{ marginBottom: 0 }}>
              {(
                [
                  ['all', `All (${countries.length})`],
                  ['great', 'Great Powers'],
                  ['city', 'City-States'],
                  ['republic', 'Republics'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className={`subtab-btn ${filter === id ? 'active' : ''}`}
                  onClick={() => setFilter(id)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    lineHeight: 1,
                    fontSize: 10.5,
                    height: 24,
                    padding: '0 6px',
                  }}
                >
                  {label}
                </button>
              ))}
            </div>

            <div
              style={{
                flex: 1,
                minHeight: 0,
                overflowY: 'auto',
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
                paddingRight: 2,
              }}
            >
              {filteredCountries.map((c) => {
                const isSel = c.id === playerCountryId;
                const reg = regimeShortLabel(c.key, c.laws[0]);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => handlePickNation(c.id)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 9,
                      padding: '6px 8px',
                      borderRadius: 'var(--radius-xs)',
                      border: isSel
                        ? '1.5px solid var(--brass-dark)'
                        : '1px solid var(--parchment-line-soft)',
                      background: isSel
                        ? 'linear-gradient(180deg, #f3e4c0, #e6d09c)'
                        : 'rgba(255, 250, 238, 0.58)',
                      color: 'var(--ink)',
                      cursor: 'pointer',
                      textAlign: 'left',
                      flexShrink: 0,
                    }}
                  >
                    <MiniRegimeFlag
                      spec={getRegimeFlagSpec(c.key, c.laws[0], bookmark, c.laws[2])}
                    />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div
                        style={{
                          fontFamily: 'var(--font-display)',
                          fontSize: 13,
                          fontWeight: 700,
                          lineHeight: 1.15,
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {c.name}
                      </div>
                      <div
                        className="muted"
                        style={{
                          fontSize: 10.5,
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {c.capitalHubName}
                      </div>
                    </div>
                    <span
                      className={`badge ${
                        reg === 'City-State'
                          ? 'badge-brass'
                          : reg === 'Republic'
                            ? 'badge-cobalt'
                            : ''
                      }`}
                      style={{ fontSize: 9.5, flexShrink: 0 }}
                    >
                      {reg}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Center Column: Selected Realm Grand Dossier */}
          <section
            aria-label="Selected Realm Dossier"
            className="card card-brass"
            style={{
              display: 'flex',
              flexDirection: 'column',
              minHeight: 0,
              overflowY: 'auto',
              margin: 0,
              padding: 14,
              gap: 11,
            }}
          >
            {/* Hero Banner Row with CountryFlag */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 14,
                paddingBottom: 10,
                borderBottom: '1px solid var(--parchment-line)',
              }}
            >
              <CountryFlag
                countryId={selected.id}
                bookmark={bookmark}
                skin={activeSkin}
                flagForm={flagForm}
                governanceLaw={activeGovLaw}
                econLaw={activeEconLaw}
                isRepublic={isRepublic}
                size="card"
                title={selectedRealmTitle.fullTitle}
              />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontSize: 22,
                    fontWeight: 700,
                    lineHeight: 1.1,
                    color: 'var(--ink)',
                  }}
                >
                  {selectedRealmTitle.fullTitle}
                </div>
                <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
                  {selectedRealmTitle.governmentLabel} · Capital:{' '}
                  <strong style={{ color: 'var(--ink)' }}>{selected.capitalHubName}</strong> ·{' '}
                  {activeBookmarkMeta.year}
                </div>
              </div>
            </div>

            {/* 4-Metric Macro Stat Grid with Crisp Icons & Pinnable Tooltips (Zero Cryptic Acronyms) */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
                gap: 8,
              }}
            >
              <NestedTooltip
                content={{
                  title: 'National Population',
                  value: country ? fmtCompact(country.population) : '—',
                  category: 'society',
                  description:
                    'Total subjects residing across all provinces of your realm. Supplies farmhands, artisans, clerks, and soldiers.',
                  effects: [
                    { label: 'Workforce Capacity', tone: 'pos' },
                    { label: 'Consumer Market Demand', tone: 'neutral' },
                  ],
                }}
              >
                <div className="stat-box lobby-stat-interactive">
                  <div className="stat-box-label lobby-stat-head">
                    <StatFieldIcon kind="pop" />
                    <span>Population</span>
                  </div>
                  <div className="stat-box-val">
                    {country ? fmtCompact(country.population) : '—'}
                  </div>
                </div>
              </NestedTooltip>

              <NestedTooltip
                content={{
                  title: 'Gross Domestic Product',
                  value: country ? fmtCompact(country.gdp) : '—',
                  category: 'economy',
                  description:
                    'Annualized value of all goods produced by farms, mines, workshops, and manufactories across the realm.',
                  effects: [
                    { label: 'Raises Sovereign Credit Limit', tone: 'pos' },
                    { label: 'Drives Tax Base & Prestige', tone: 'pos' },
                  ],
                  termKeys: ['gdp', 'credit_limit'],
                }}
              >
                <div className="stat-box lobby-stat-interactive">
                  <div className="stat-box-label lobby-stat-head">
                    <StatFieldIcon kind="output" />
                    <span>Gross Output</span>
                  </div>
                  <div className="stat-box-val">{country ? fmtCompact(country.gdp) : '—'}</div>
                </div>
              </NestedTooltip>

              <NestedTooltip
                content={{
                  title: 'National Literacy',
                  value: country ? fmtPct(country.literacy) : fmtPct(selected.baseLiteracy),
                  category: 'science',
                  description:
                    'Share of citizens able to read and write. Higher literacy speeds technological innovation and trains skilled engineers & clerks.',
                  effects: [
                    { label: 'Boosts Research Innovation', tone: 'pos' },
                    { label: 'Elevates Minister Talent Pool', tone: 'pos' },
                  ],
                  termKeys: ['literacy', 'qual_ratio'],
                }}
              >
                <div className="stat-box lobby-stat-interactive">
                  <div className="stat-box-label lobby-stat-head">
                    <StatFieldIcon kind="literacy" />
                    <span>Literacy</span>
                  </div>
                  <div className="stat-box-val">
                    {country ? fmtPct(country.literacy) : fmtPct(selected.baseLiteracy)}
                  </div>
                </div>
              </NestedTooltip>

              <NestedTooltip
                content={{
                  title: 'Royal Treasury',
                  value: `£${fmtMoney(selected.treasury)}`,
                  category: 'economy',
                  description:
                    'Starting liquid bullion reserve available to fund early construction, port expansions, and military campaigns without borrowing.',
                  effects: [
                    { label: 'Debt-Free Construction Runway', tone: 'pos' },
                    { label: 'Buffers Wartime Deficits', tone: 'neutral' },
                  ],
                  termKeys: ['credit_limit', 'interest_rate'],
                }}
              >
                <div className="stat-box lobby-stat-interactive">
                  <div className="stat-box-label lobby-stat-head">
                    <StatFieldIcon kind="treasury" />
                    <span>Treasury</span>
                  </div>
                  <div className="stat-box-val">£{fmtMoney(selected.treasury)}</div>
                </div>
              </NestedTooltip>
            </div>

            {/* Literary Historical Chronicle with Inline Pinnable Concept Highlights */}
            <div className="lobby-chronicle-card">
              <div className="lobby-chronicle-kicker">
                Chronicle · {activeBookmarkMeta.year}
              </div>
              <ChronicleProse chronicle={chronicle} />
            </div>

            {/* Compact 4-Item Inline Realm Summary (Governance, Economy, Trade, Taxation) */}
            <div className="lobby-charter-facts">
              {(
                [
                  { catId: 0, label: 'Governance', icon: 'crown' as const },
                  { catId: 2, label: 'Economy', icon: 'scales' as const },
                  { catId: 3, label: 'Trade', icon: 'ship' as const },
                ] as const
              ).map(({ catId, label, icon }) => {
                const cat = LAW_CATEGORIES.find((c) => c.id === catId);
                const optIdx = selected.laws[catId] ?? 0;
                const opt = cat?.options[optIdx] ?? cat?.options[0];
                return (
                  <NestedTooltip
                    key={catId}
                    content={{
                      title: opt?.name ?? label,
                      value: label,
                      category: catId === 0 ? 'politics' : 'economy',
                      description:
                        opt?.summary ??
                        `Defines your realm's starting ${label.toLowerCase()} system.`,
                      effects: [
                        { label: `Active in ${activeBookmarkMeta.year}`, tone: 'neutral' },
                        { label: 'Reformable via Politics Folio', tone: 'pos' },
                      ],
                    }}
                  >
                    <div className="lobby-charter-fact">
                      <svg
                        width={13}
                        height={13}
                        viewBox="0 0 20 20"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={1.65}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="lobby-charter-fact-icon"
                        aria-hidden="true"
                      >
                        {icon === 'crown' && (
                          <path d="M3 14.5h14l1-7.5-4.2 3L10 4.5 6.2 10 2 7l1 7.5zM3.5 17h13" />
                        )}
                        {icon === 'scales' && (
                          <>
                            <path d="M10 3v14M6 17h8M4 6.5h12" />
                            <path d="M4 6.5L2.5 11.5a2 2 0 0 0 3 0L4 6.5zM16 6.5l-1.5 5a2 2 0 0 0 3 0l-1.5-5z" />
                          </>
                        )}
                        {icon === 'ship' && (
                          <>
                            <path d="M3 14.5h14l-1.5 3h-11l-1.5-3zM10 3.5v11M10 4.5l5.5 7.5H10" />
                          </>
                        )}
                      </svg>
                      <div className="lobby-charter-fact-body">
                        <span className="lobby-charter-fact-label">{label}</span>
                        <strong className="lobby-charter-fact-val">{opt?.name ?? '—'}</strong>
                      </div>
                    </div>
                  </NestedTooltip>
                );
              })}

              <NestedTooltip
                content={{
                  title: 'Starting Taxation & Tariffs',
                  value: `${Math.round(selected.taxRate * 100)}% / ${Math.round(selected.tariffLevel * 100)}%`,
                  category: 'economy',
                  description:
                    'Initial domestic taxation and border customs tariff rates. Adjustable anytime inside the Economy Folio.',
                  effects: [
                    { label: `Taxation ${Math.round(selected.taxRate * 100)}%`, tone: 'neutral' },
                    { label: `Customs Tariffs ${Math.round(selected.tariffLevel * 100)}%`, tone: 'neutral' },
                  ],
                }}
              >
                <div className="lobby-charter-fact">
                  <svg
                    width={13}
                    height={13}
                    viewBox="0 0 20 20"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={1.65}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="lobby-charter-fact-icon"
                    aria-hidden="true"
                  >
                    <ellipse cx={10} cy={6.5} rx={5.5} ry={2.4} />
                    <path d="M4.5 6.5v4c0 1.3 2.5 2.4 5.5 2.4s5.5-1.1 5.5-2.4v-4M4.5 10.5v3.5c0 1.3 2.5 2.4 5.5 2.4s5.5-1.1 5.5-2.4v-3.5" />
                  </svg>
                  <div className="lobby-charter-fact-body">
                    <span className="lobby-charter-fact-label">Taxation</span>
                    <strong className="lobby-charter-fact-val num">
                      Tax {Math.round(selected.taxRate * 100)}% · Tariff{' '}
                      {Math.round(selected.tariffLevel * 100)}%
                    </strong>
                  </div>
                </div>
              </NestedTooltip>
            </div>
          </section>

          {/* Right Column: Full 5-Ministry Starting Cabinet & Zero-Hardcoding Charter */}
          <section
            aria-label="Starting Cabinet and Simulation Overview"
            style={{
              display: 'flex',
              flexDirection: 'column',
              minHeight: 0,
              gap: 10,
              overflow: 'hidden',
            }}
          >
            <div
              className="card council-chamber-card"
              style={{
                flex: 1,
                minHeight: 0,
                display: 'flex',
                flexDirection: 'column',
                margin: 0,
                padding: 11,
                gap: 8,
                overflowY: 'auto',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <span
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontSize: 14.5,
                    fontWeight: 700,
                    color: 'var(--ink)',
                  }}
                >
                  Royal Council Chamber
                </span>
                <span className="badge badge-brass">5 Offices</span>
              </div>

              <div className="council-chamber-grid">
                {selected.cabinet.map((cab, idx) => {
                  const officeLabel = ROLE_LABELS[cab.role] ?? cab.role;
                  const domain = ROLE_PRIMARY_DOMAIN[cab.role] ?? ROLE_PRIMARY_DOMAIN.chancellor;
                  const primaryScore = cab[domain.key];
                  const pct = Math.min(100, Math.max(12, (primaryScore / 10) * 100));
                  const isSovereignSeat = idx === 0;

                  const effects = [
                    {
                      label: `+${cab.admin * 2}% Bureaucracy Efficiency`,
                      tone: (cab.admin >= 6 ? 'pos' : 'neutral') as 'pos' | 'neutral',
                    },
                    {
                      label: `+${cab.econ}% Tax & Minting Yield`,
                      tone: (cab.econ >= 6 ? 'pos' : 'neutral') as 'pos' | 'neutral',
                    },
                    {
                      label: `+${cab.diplo * 2}% Trade & Envoy Reach`,
                      tone: (cab.diplo >= 6 ? 'pos' : 'neutral') as 'pos' | 'neutral',
                    },
                    {
                      label: `+${cab.military * 2}% Theater Command`,
                      tone: (cab.military >= 6 ? 'pos' : 'neutral') as 'pos' | 'neutral',
                    },
                  ];

                  return (
                    <NestedTooltip
                      key={cab.role}
                      className={isSovereignSeat ? 'council-seat-span2' : ''}
                      content={{
                        title: cab.name,
                        value: `${officeLabel} · Age ${cab.age}`,
                        category: 'cabinet',
                        description:
                          ROLE_BRIEF[cab.role] ??
                          'Advises the realm and applies direct competence bonuses to state administration.',
                        effects,
                        rows: [
                          { label: 'Administration', value: `${cab.admin} / 10`, tone: cab.admin >= 7 ? 'pos' : 'neutral' },
                          { label: 'Treasury & Finance', value: `${cab.econ} / 10`, tone: cab.econ >= 7 ? 'pos' : 'neutral' },
                          { label: 'Trade & Diplomacy', value: `${cab.diplo} / 10`, tone: cab.diplo >= 7 ? 'pos' : 'neutral' },
                          { label: 'Military Command', value: `${cab.military} / 10`, tone: cab.military >= 7 ? 'pos' : 'neutral' },
                        ],
                        termKeys: ['bureaucracy', 'legitimacy'],
                      }}
                    >
                      <div className={`council-seat-card ${isSovereignSeat ? 'is-sovereign' : ''}`}>
                        <div className="council-seat-top">
                          <MinisterOfficeEmblem role={cab.role} />
                          <div className="council-seat-meta">
                            <div className="council-seat-office">{officeLabel}</div>
                            <div className="council-seat-name">{cab.name}</div>
                          </div>
                        </div>

                        <div className="council-seat-foot">
                          <div className="council-seat-rating-row">
                            <span className="council-seat-domain">{domain.label}</span>
                            <GildedStarPips score={primaryScore} />
                          </div>
                          <div className="council-competence-bar">
                            <div
                              className="council-competence-fill"
                              style={{ width: `${pct}%`, background: domain.color }}
                            />
                          </div>
                        </div>
                      </div>
                    </NestedTooltip>
                  );
                })}
              </div>
            </div>
          </section>
        </div>

        {/* Full-Width PC Bottom Launch Bar */}
        <footer
          className="lobby-footer"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            padding: '16px 22px',
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="icon-btn"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                lineHeight: 1,
                height: 38,
                padding: '0 15px',
                flexShrink: 0,
              }}
              onClick={selectRandomNation}
              title="Pick a random European polity"
            >
              Random Nation
            </button>
            <button
              type="button"
              className="icon-btn"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                lineHeight: 1,
                height: 38,
                padding: '0 15px',
                flexShrink: 0,
              }}
              onClick={() => setPeekingGlobe(true)}
              title="Minimize setup window to inspect and pick directly on the 3D globe"
            >
              Pick on 3D Globe
            </button>
            {hasSavedCampaign && (
              <button
                type="button"
                className="icon-btn"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  lineHeight: 1,
                  height: 38,
                  padding: '0 15px',
                  flexShrink: 0,
                }}
                onClick={handleLoadSaved}
                title="Resume your previously saved campaign from browser storage"
              >
                Load Saved Campaign
              </button>
            )}
          </div>

          <button
            type="button"
            className="lobby-start-btn"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              lineHeight: 1,
              flex: 'none',
              flexShrink: 0,
              minWidth: 230,
              height: 40,
              padding: '1px 22px 0 26px',
              fontSize: 14,
              letterSpacing: '0.08em',
              whiteSpace: 'nowrap',
            }}
            onClick={startCampaign}
          >
            BEGIN CAMPAIGN →
          </button>
        </footer>
      </div>
    </div>
  );
});
