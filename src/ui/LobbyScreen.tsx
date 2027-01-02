import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ASIA_POLITY_BY_KEY } from '../data/asiaPolities.ts';
import { WORLD_POLITY_BY_KEY } from '../data/worldPolities.ts';
import { getCountryChronicle, type CountryChronicle } from '../data/countryChronicles.ts';
import { getRegimeFlagSpec, type FlagSpec } from '../data/flags.ts';
import { LAW_GROUPS_16 } from '../data/laws.ts';
import { BOOKMARKS, getBookmarkCountries } from '../data/scenario1836.ts';
import { CAMP_ARCHETYPES, QUICK_START_CAMPS, type QuickStartCampConcept } from '../data/campCatalog.ts';
import type { BookmarkId } from '../types/sim.ts';
import {
  flyToState,
  fmtCompact,
  fmtMoney,
  fmtPct,
  foundCamp,
  loadGame,
  pushToast,
  requestMapLoad,
  selectRandomNation,
  setActiveDrawer,
  setBookmark,
  setGraphicsQuality,
  setSelectedState,
  startCampaign,
  switchPlayerCountry,
  useStoreSlice,
} from '../store/gameStore.ts';
import { CountryFlag } from './CountryFlag.tsx';
import { GLOSSARY } from './glossary.ts';
import { UiIcon, type UiIconName } from './icons/index.tsx';
import { NestedTooltip } from './NestedTooltip.tsx';
import { realmTitleFor } from './realmTitle.ts';
import { resolveAtlasSkin, resolveFlagForm } from './skinResolver.ts';

type RosterFilter =
  | 'all'
  | 'europe'
  | 'asia'
  | 'africa'
  | 'namerica'
  | 'samerica'
  | 'oceania'
  | 'great'
  | 'city'
  | 'republic';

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
  'qing',
  'mughal',
  'safavid',
  'tokugawa',
  'maratha',
  'bengal',
  'joseon',
  'ayutthaya',
  'morocco',
  'egypt',
  'ethiopia',
  'ashanti',
  'kongo',
  'new_spain',
  'new_france',
  'peru',
  'rio_de_janeiro',
  'rio_de_la_plata',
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

const ROLE_ICON_MAP: Record<string, UiIconName> = {
  ruler: 'cabinet',
  chancellor: 'decree',
  treasurer: 'treasury',
  marshal: 'war',
  admiral: 'trade',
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

const ROW_H = 56;
const ROW_GAP = 5;
const ROW_STEP = ROW_H + ROW_GAP;

function MinisterOfficeEmblem({ role }: { role: string }) {
  const iconName = ROLE_ICON_MAP[role] ?? 'cabinet';
  const roleCls = role in ROLE_ICON_MAP ? `role-${role}` : 'role-chancellor';

  return (
    <span className={`council-emblem-medallion ${roleCls}`} aria-hidden="true">
      <UiIcon name={iconName} size={24} />
    </span>
  );
}

function GildedStarPips({ score }: { score: number }) {
  const filled = Math.max(1, Math.min(5, Math.round(score / 2)));
  return (
    <span className="council-stars" aria-label={`${score} out of 10`}>
      {[0, 1, 2, 3, 4].map((i) => (
        <UiIcon
          key={i}
          name="star"
          size={12}
          className={i < filled ? 'council-star-on' : 'council-star-off'}
        />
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

function isCityStateInBookmark(key: string, govLaw: number, bookmark: BookmarkId): boolean {
  if (!CITY_STATE_KEYS.has(key)) return false;
  return bookmark === '1667' || govLaw === 3 || govLaw === 6;
}

function regimeShortLabel(key: string, govLaw: number, bookmark: BookmarkId): string {
  if (isCityStateInBookmark(key, govLaw, bookmark)) return 'City-State';
  if (govLaw === 3 || govLaw === 4 || govLaw === 6) return 'Republic';
  if (govLaw === 5) return 'Commonwealth';
  if (govLaw === 7) return 'Directorate';
  if (govLaw === 8) return 'Commune';
  if (govLaw === 2) return 'Constitutional';
  return 'Monarchy';
}

export const LobbyScreen = memo(function LobbyScreen() {
  const bookmark = useStoreSlice((s) => s.bookmark);
  const playerCountryId = useStoreSlice((s) => s.playerCountryId);
  const country = useStoreSlice((s) => s.snapshot?.country ?? null);
  const graph = useStoreSlice((s) => s.graph);
  const skinOverride = useStoreSlice((s) => s.skinOverride);
  const graphicsQuality = useStoreSlice((s) => s.graphicsQuality);
  const hardwareProfile = useStoreSlice((s) => s.hardwareProfile);

  const [peekingGlobe, setPeekingGlobe] = useState(false);
  const [hwBannerDismissed, setHwBannerDismissed] = useState(false);
  const [setupMode, setSetupMode] = useState<'realms' | 'camps'>('realms');
  const [selectedCampId, setSelectedCampId] = useState<string>(QUICK_START_CAMPS[0]?.id ?? '');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<RosterFilter>('all');
  const [listScrollTop, setListScrollTop] = useState(0);
  const [listViewportH, setListViewportH] = useState(420);
  const listRef = useRef<HTMLDivElement | null>(null);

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
      const isAsia = ASIA_POLITY_BY_KEY.has(c.key);
      const worldMeta = WORLD_POLITY_BY_KEY.get(c.key);
      if (filter === 'europe' && (isAsia || worldMeta)) return false;
      if (filter === 'asia' && !isAsia) return false;
      if (filter === 'africa' && worldMeta?.continent !== 'africa') return false;
      if (filter === 'namerica' && worldMeta?.continent !== 'namerica') return false;
      if (filter === 'samerica' && worldMeta?.continent !== 'samerica') return false;
      if (filter === 'oceania' && worldMeta?.continent !== 'oceania') return false;
      if (filter === 'great' && !GREAT_POWER_KEYS.has(c.key)) return false;
      if (filter === 'city' && !isCityStateInBookmark(c.key, c.laws[0], bookmark)) return false;
      if (filter === 'republic' && c.laws[0] !== 3 && c.laws[0] !== 4 && c.laws[0] !== 6) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.shortName.toLowerCase().includes(q) ||
        c.capitalHubName.toLowerCase().includes(q)
      );
    });
  }, [countries, filter, search]);

  useEffect(() => {
    const el = listRef.current;
    if (!el || peekingGlobe) return;
    const measure = () => {
      const h = el.clientHeight;
      if (h > 0) setListViewportH(h);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [peekingGlobe]);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = 0;
    }
    setListScrollTop(0);
  }, [filter, search, bookmark]);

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

  const resolveNearestStateId = (lon: number, lat: number): number => {
    const states = graph?.states ?? [];
    if (states.length === 0) return 0;
    let bestId = 0;
    let bestDist = Infinity;
    for (const s of states) {
      const dx = s.lon - lon;
      const dy = s.lat - lat;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestDist) {
        bestDist = d2;
        bestId = s.id;
      }
    }
    return bestId;
  };

  const handleLaunchCamp = (camp: QuickStartCampConcept) => {
    const hostStateId = resolveNearestStateId(camp.lon, camp.lat);
    setSelectedState(hostStateId);
    foundCamp(camp.archetype, hostStateId, 0, true, camp.suggestedName);
    startCampaign();
    setActiveDrawer('camp', true);
    flyToState(hostStateId, 3.6);
    pushToast(`Founded ${camp.suggestedName} in ${camp.regionLabel}`);
  };

  // Collapsed Live Globe Peek Mode: unobstructed 3D globe clicking with sleek bottom return bar
  if (peekingGlobe) {
    return (
      <div className="lobby-peek-dock">
        <div className="modal-card lobby-peek-card">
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
          <div className="lobby-peek-meta">
            <div className="lobby-peek-kicker u-trunc">
              Showing Live 3D Globe · Click any Realm
            </div>
            <div className="lobby-peek-title u-trunc">
              {selectedRealmTitle.fullTitle}{' '}
              <span className="lobby-peek-sub">
                · {activeBookmarkMeta.year} · {selected.capitalHubName}
              </span>
            </div>
          </div>
          <button
            type="button"
            className="icon-btn lobby-footer-action"
            onClick={() => setPeekingGlobe(false)}
          >
            <UiIcon name="europe" size={18} />
            <span>Return to Setup</span>
          </button>
          <button
            type="button"
            className="lobby-start-btn lobby-peek-start"
            onClick={startCampaign}
          >
            <UiIcon name="play" size={18} />
            <span>BEGIN CAMPAIGN →</span>
          </button>
        </div>
      </div>
    );
  }

  // Strictly window polity list items inside the visible scroll viewport so scrolled rows NEVER overlap the footer bar
  const totalListHeight = Math.max(0, filteredCountries.length * ROW_STEP - ROW_GAP);
  const startIdx = Math.max(0, Math.ceil(listScrollTop / ROW_STEP));
  const rawEndIdx = Math.floor((listScrollTop + listViewportH - ROW_H + 2) / ROW_STEP);
  const endIdx = Math.min(filteredCountries.length - 1, Math.max(startIdx, rawEndIdx));
  const visibleSlice =
    filteredCountries.length > 0 ? filteredCountries.slice(startIdx, endIdx + 1) : [];

  return (
    <div
      role="dialog"
      aria-label="Meridian 1667 Campaign Setup"
      className="lobby-backdrop"
    >
      <div className="modal-card lobby-modal-shell">
        {/* Full-Width Top Campaign Masthead */}
        <header className="modal-header lobby-masthead">
          <div className="lobby-brand-col lobby-brand-row">
            <img
              src={`${import.meta.env.BASE_URL}assets/ui/meridian-emblem.webp`}
              alt=""
              width={48}
              height={48}
              className="lobby-brand-emblem"
            />
            <div>
              <div className="lobby-brand-title">Meridian 1667</div>
              <div className="num lobby-brand-years">1667 — 1936</div>
            </div>
          </div>

          {/* Mode Switch: Settled Realms vs Landless Camps */}
          <div className="lobby-mode-strip" role="tablist" aria-label="Campaign Mode">
            <button
              type="button"
              role="tab"
              aria-selected={setupMode === 'realms'}
              className={`lobby-mode-btn ${setupMode === 'realms' ? 'is-active' : ''}`}
              onClick={() => setSetupMode('realms')}
            >
              Settled Realms
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={setupMode === 'camps'}
              className={`lobby-mode-btn ${setupMode === 'camps' ? 'is-active' : ''}`}
              onClick={() => setSetupMode('camps')}
            >
              Landless Camps
            </button>
          </div>

          {/* Side-by-Side Era Bookmark Cards */}
          <div className="lobby-bookmarks-grid">
            {BOOKMARKS.map((bm) => {
              const active = bookmark === bm.id;
              const eraLabel = bm.title.replace(/^\d{4}\s*[·:—-]\s*/i, '').trim() || bm.title;
              return (
                <button
                  key={bm.id}
                  type="button"
                  onClick={() => setBookmark(bm.id)}
                  className={`lobby-bookmark-btn ${active ? 'is-active' : ''}`}
                >
                  <span className="lobby-bookmark-inner">
                    <span className="num lobby-bookmark-year">{bm.year}</span>
                    <span className="lobby-bookmark-sep">·</span>
                    <span className="lobby-bookmark-label">{eraLabel}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </header>

        {/* Body: Settled Realms (3-Column Setup) OR Landless Camps Quick-Start */}
        {setupMode === 'camps' ? (
          <div className="lobby-camps-body">
            <p className="lobby-camps-intro">
              Begin without fixed borders: command a roaming steppe horde, Silk Road caravan, free mercenary company, exiled royal court, or polar expedition. Upgrade 6 camp modules, take contracts, raid or trade, and settle down when ready.
            </p>
            <div className="lobby-camps-grid">
              {QUICK_START_CAMPS.map((camp) => {
                const arch = CAMP_ARCHETYPES[camp.archetype] ?? CAMP_ARCHETYPES[0];
                const isSel = selectedCampId === camp.id;
                return (
                  <article
                    key={camp.id}
                    className={`lobby-camp-card ${isSel ? 'is-selected' : ''}`}
                    onClick={() => setSelectedCampId(camp.id)}
                  >
                    <div className="lobby-camp-card-head">
                      <span
                        className="camp-archetype-tag"
                        style={{ borderColor: camp.colorHex }}
                      >
                        {arch.shortName}
                      </span>
                      <span className="wl-pill is-info">{camp.regionLabel}</span>
                    </div>
                    <div className="lobby-camp-title">{camp.suggestedName}</div>
                    <div className="lobby-camp-desc">{camp.tagline}</div>
                    <div className="gov-pill-row">
                      <span className="wl-pill is-effect">{arch.startBonus}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 4 }}>
                      <button
                        type="button"
                        className="wl-btn wl-btn-md wl-btn-accent"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleLaunchCamp(camp);
                        }}
                      >
                        Begin Journey →
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        ) : (
        <div className="lobby-columns">
          {/* Left Column: All 398 Playable Global Polities Directory */}
          <section aria-label="Playable Global Polities" className="card lobby-polity-col">
            <div className="lobby-col-head">
              <span className="lobby-col-title">
                <span className="folio-icon-badge is-sm">
                  <UiIcon name="globe" size={18} />
                </span>
                <span>Global Polities</span>
              </span>
              <span className="badge num">{filteredCountries.length} / {countries.length}</span>
            </div>

            <div className="lobby-search-wrap">
              <span className="lobby-search-icon" aria-hidden="true">
                <UiIcon name="search" size={15} />
              </span>
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search realm or capital…"
                aria-label="Search global polities"
                className="lobby-search-input"
              />
            </div>

            <div className="subtabs lobby-filter-tabs">
              {(
                [
                  ['all', `All (${countries.length})`],
                  ['europe', 'Europe'],
                  ['asia', 'Asia'],
                  ['africa', 'Africa'],
                  ['namerica', 'N. America'],
                  ['samerica', 'S. America'],
                  ['oceania', 'Oceania'],
                  ['great', 'Powers'],
                  ['city', 'Cities'],
                  ['republic', 'Republics'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className={`subtab-btn lobby-filter-btn ${filter === id ? 'active' : ''}`}
                  onClick={() => setFilter(id)}
                >
                  {label}
                </button>
              ))}
            </div>

            <div
              ref={listRef}
              className="lobby-country-viewport"
              onScroll={(e) => setListScrollTop(e.currentTarget.scrollTop)}
            >
              <div className="lobby-country-spacer" style={{ height: totalListHeight }}>
                {visibleSlice.map((c, offset) => {
                  const idx = startIdx + offset;
                  const isSel = c.id === playerCountryId;
                  const reg = regimeShortLabel(c.key, c.laws[0], bookmark);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      className={`lobby-country-row ${isSel ? 'is-selected' : ''}`}
                      style={{ top: idx * ROW_STEP, height: ROW_H }}
                      onClick={() => handlePickNation(c.id)}
                    >
                      <MiniRegimeFlag
                        spec={getRegimeFlagSpec(c.key, c.laws[0], bookmark, c.laws[2])}
                      />
                      <div className="lobby-country-info">
                        <div className="lobby-country-name">{c.name}</div>
                        <div className="lobby-country-cap">{c.capitalHubName}</div>
                      </div>
                      <span
                        className={`badge lobby-regime-badge ${
                          reg === 'City-State'
                            ? 'badge-brass'
                            : reg === 'Republic'
                              ? 'badge-cobalt'
                              : ''
                        }`}
                      >
                        {reg}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Center Column: Selected Realm Grand Dossier */}
          <section aria-label="Selected Realm Dossier" className="card card-brass lobby-dossier-col">
            {/* Hero Banner Row with CountryFlag */}
            <div className="lobby-hero-banner">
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
              <div className="u-flex-1 u-min-w-0">
                <div className="lobby-hero-title">{selectedRealmTitle.fullTitle}</div>
                <div className="lobby-hero-sub">
                  {selectedRealmTitle.governmentLabel} · Capital:{' '}
                  <strong>{selected.capitalHubName}</strong> · {activeBookmarkMeta.year}
                </div>
              </div>
            </div>

            {/* 4-Metric Macro Stat Grid with Unified UiIcons & Pinnable Tooltips */}
            <div className="lobby-kpi-grid">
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
                    <span className="folio-icon-badge">
                      <UiIcon name="population" size={22} />
                    </span>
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
                    <span className="folio-icon-badge">
                      <UiIcon name="gdp" size={22} />
                    </span>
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
                    <span className="folio-icon-badge">
                      <UiIcon name="literacy" size={22} />
                    </span>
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
                    <span className="folio-icon-badge">
                      <UiIcon name="treasury" size={22} />
                    </span>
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
                  { catId: 0, label: 'Governance', icon: 'cabinet' as UiIconName },
                  { catId: 2, label: 'Economy', icon: 'legitimacy' as UiIconName },
                  { catId: 3, label: 'Trade', icon: 'trade' as UiIconName },
                ] as const
              ).map(({ catId, label, icon }) => {
                const cat = LAW_GROUPS_16[catId];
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
                      <span className="folio-icon-badge">
                        <UiIcon name={icon} size={22} />
                      </span>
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
                  <span className="folio-icon-badge">
                    <UiIcon name="tax" size={22} />
                  </span>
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

          {/* Right Column: Full 5-Ministry Starting Cabinet */}
          <section aria-label="Starting Cabinet and Simulation Overview" className="lobby-cabinet-col">
            <div className="card council-chamber-card lobby-council-card">
              <div className="lobby-col-head">
                <span className="lobby-col-title">
                  <span className="folio-icon-badge is-sm">
                    <UiIcon name="cabinet" size={18} />
                  </span>
                  <span>Royal Council Chamber</span>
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
                      label: `+${cab.admin * 2}% Tax Efficiency`,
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
        )}

        {/* Hardware Auto-Detection Recommendation Banner */}
        {hardwareProfile.isWeak && !hwBannerDismissed && (
          <div
            className={`lobby-hw-banner ${graphicsQuality === 'low' ? 'is-applied' : 'is-warn'}`}
            role="status"
            aria-live="polite"
          >
            <div className="lobby-hw-banner-body">
              <span className="lobby-hw-banner-icon" aria-hidden="true">
                <UiIcon name={graphicsQuality === 'low' ? 'check' : 'warn'} size={16} />
              </span>
              <div className="lobby-hw-banner-copy">
                <strong className="lobby-hw-banner-title">
                  {graphicsQuality === 'low'
                    ? 'Your PC is too weak for High settings — Low-Tier PC graphics are enabled.'
                    : 'Your PC is too weak — we recommend turning on Low-Tier PC graphics!'}
                </strong>
                {hardwareProfile.reason && (
                  <span className="lobby-hw-banner-reason">{hardwareProfile.reason}</span>
                )}
              </div>
            </div>
            <div className="lobby-hw-banner-actions">
              {graphicsQuality !== 'low' ? (
                <>
                  <button
                    type="button"
                    className="btn btn-xs lobby-hw-cta"
                    onClick={() => setGraphicsQuality('low')}
                  >
                    Turn on Low-Tier PC
                  </button>
                  <button
                    type="button"
                    className="btn btn-xs"
                    onClick={() => setHwBannerDismissed(true)}
                  >
                    Keep Current
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    className="btn btn-xs"
                    onClick={() => setGraphicsQuality('balanced')}
                  >
                    Use Balanced
                  </button>
                  <button
                    type="button"
                    className="btn btn-xs"
                    onClick={() => setHwBannerDismissed(true)}
                  >
                    Got It
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {/* Full-Width PC Bottom Launch Bar */}
        <footer className="lobby-footer lobby-footer-bar">
          <div className="lobby-footer-left">
            <button
              type="button"
              className="icon-btn lobby-footer-action"
              onClick={selectRandomNation}
              title="Pick a random polity"
            >
              <UiIcon name="reset" size={18} />
              <span>Random Nation</span>
            </button>
            <button
              type="button"
              className="icon-btn lobby-footer-action"
              onClick={() => {
                requestMapLoad();
                setPeekingGlobe(true);
              }}
              title="Load and inspect the 3D globe directly to pick a realm"
            >
              <UiIcon name="globe" size={18} />
              <span>Pick on 3D Globe</span>
            </button>
            {hasSavedCampaign && (
              <button
                type="button"
                className="icon-btn lobby-footer-action"
                onClick={handleLoadSaved}
                title="Resume your previously saved campaign from browser storage"
              >
                <UiIcon name="play" size={18} />
                <span>Load Saved Campaign</span>
              </button>
            )}
          </div>

          <button
            type="button"
            className="lobby-start-btn lobby-launch-btn"
            onClick={startCampaign}
          >
            <UiIcon name="play" size={18} />
            <span>BEGIN CAMPAIGN →</span>
          </button>
        </footer>
      </div>
    </div>
  );
});
