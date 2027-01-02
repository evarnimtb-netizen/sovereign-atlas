import { memo, useMemo, useState } from 'react';
import {
  WORLD_NEWS_CATEGORIES,
  WORLD_NEWS_META,
  type WorldNewsCategory,
} from '../data/campCatalog.ts';
import {
  locateStateOnGlobe,
  requestWorldNews,
  toggleWorldNewsDrawer,
  useStoreSlice,
} from '../store/gameStore.ts';
import { UiIcon } from './icons/index.tsx';

function toneForCategory(c: WorldNewsCategory): string {
  switch (c) {
    case 'wars': return 'tone-war';
    case 'diplomacy': return 'tone-diplo';
    case 'empires': return 'tone-empire';
    case 'camps': return 'tone-camp';
    case 'expeditions': return 'tone-exp';
    case 'crises': return 'tone-crisis';
  }
}

export const WorldChronicleDrawer = memo(function WorldChronicleDrawer() {
  const open = useStoreSlice((s) => s.worldNewsOpen);
  const items = useStoreSlice((s) => s.worldNews);
  const [filter, setFilter] = useState<WorldNewsCategory | 'all'>('all');

  const visibleItems = useMemo(() => {
    if (filter === 'all') return items;
    return items.filter((item) => WORLD_NEWS_META[item.kind]?.category === filter);
  }, [items, filter]);

  if (!open) return null;

  return (
    <aside className="chronicle-drawer" aria-label="World Chronicle">
      <header className="chronicle-head">
        <div className="chronicle-head-title">
          <svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
            <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
          </svg>
          <span>World Chronicle</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            type="button"
            className="wl-btn wl-btn-xs"
            onClick={() => requestWorldNews(0)}
            title="Refresh dispatches"
          >
            Sync
          </button>
          <button
            type="button"
            className="topbar-icon-btn"
            onClick={() => toggleWorldNewsDrawer(false)}
            aria-label="Close World Chronicle"
            title="Close (Esc)"
          >
            <UiIcon name="close" size={13} />
          </button>
        </div>
      </header>

      <div className="chronicle-filters" role="tablist" aria-label="Filter dispatches">
        {WORLD_NEWS_CATEGORIES.map((chip) => (
          <button
            key={chip.id}
            type="button"
            role="tab"
            aria-selected={filter === chip.id}
            className={`wl-chip-btn ${filter === chip.id ? 'is-active' : ''}`}
            onClick={() => setFilter(chip.id)}
          >
            {chip.label}
          </button>
        ))}
      </div>

      <div className="chronicle-list">
        {visibleItems.length === 0 ? (
          <div className="chronicle-empty">
            <strong>No dispatches yet</strong>
            <span>
              Wars, regime shifts, roaming camps, and polar discoveries will appear here as the world turns.
            </span>
          </div>
        ) : (
          visibleItems.map((item) => {
            const meta = WORLD_NEWS_META[item.kind];
            const cat: WorldNewsCategory = meta?.category ?? 'empires';
            const kindLabel = meta?.label ?? item.kind;
            const weekInYear = (Math.max(0, item.week) % 52) + 1;
            return (
              <article key={item.id} className={`chronicle-item ${toneForCategory(cat)}`}>
                <div className="chronicle-item-top">
                  <span className="chronicle-kind-pill">{kindLabel}</span>
                  <span className="chronicle-date">
                    {item.year} · Wk {weekInYear}
                  </span>
                </div>
                <div className="chronicle-headline">{item.headline}</div>
                {item.subtext && <div className="chronicle-subtext">{item.subtext}</div>}
                {item.stateId >= 0 && (
                  <div className="chronicle-foot">
                    <button
                      type="button"
                      className="wl-btn wl-btn-xs"
                      onClick={() => {
                        locateStateOnGlobe(item.stateId, 2.2);
                        toggleWorldNewsDrawer(false);
                      }}
                    >
                      <UiIcon name="pin" size={11} />
                      <span>Go to map</span>
                    </button>
                  </div>
                )}
              </article>
            );
          })
        )}
      </div>
    </aside>
  );
});
