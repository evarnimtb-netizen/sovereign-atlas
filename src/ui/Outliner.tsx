import { memo } from 'react';
import { GOODS } from '../data/goods.ts';
import { LAW_GROUPS_16 } from '../data/laws.ts';
import { getBookmarkCountries } from '../data/scenario1836.ts';
import {
  flyToState,
  fmtCompact,
  openGoodDetail,
  setActiveDrawer,
  setLens,
  setSelectedState,
  toggleOutliner,
  useStoreSlice,
} from '../store/gameStore.ts';

export const Outliner = memo(function Outliner() {
  const open = useStoreSlice((s) => s.outlinerOpen);
  if (!open) {
    return (
      <button
        type="button"
        className="outliner-collapsed-btn"
        onClick={toggleOutliner}
        title="Open Empire Outliner"
      >
        <span>Outliner</span>
      </button>
    );
  }
  return <OutlinerBody />;
});

const OutlinerBody = memo(function OutlinerBody() {
  const country = useStoreSlice((s) => s.snapshot?.country ?? null);
  const inspector = useStoreSlice((s) => s.stateInspector);
  const politics = useStoreSlice((s) => s.politicsView);
  const market = useStoreSlice((s) => s.marketView);
  const warRoom = useStoreSlice((s) => s.warRoomView);
  const journal = useStoreSlice((s) => s.journalView);
  const diplomacy = useStoreSlice((s) => s.diplomacyView);
  const bookmark = useStoreSlice((s) => s.bookmark);
  const graph = useStoreSlice((s) => s.graph);
  const countries = getBookmarkCountries(bookmark);

  const techLevel = country?.techLevel ?? 0;
  const shortages = market
    ? market.goods
        .filter((g) => {
          const def = GOODS[g.goodId];
          if (def && (def.unlockTech ?? 0) > techLevel) return false;
          return g.basePrice > 0 && g.price > g.basePrice * 1.15;
        })
        .sort((a, b) => (b.price / b.basePrice) - (a.price / a.basePrice))
        .slice(0, 3)
    : [];

  const activeEnact = politics?.activeEnactment ?? country?.activeEnactment ?? null;
  const activeLawName = activeEnact
    ? LAW_GROUPS_16[activeEnact.category]?.options[activeEnact.targetLaw]?.name ?? 'Law'
    : null;

  return (
    <aside className="outliner" aria-label="Empire Outliner">
      <div className="outliner-header">
        <span className="outliner-title">Outliner</span>
        <button
          type="button"
          className="drawer-close"
          style={{ width: 24, height: 24, minWidth: 24 }}
          onClick={toggleOutliner}
          title="Collapse Outliner"
          aria-label="Close Outliner"
        >
          <svg
            width={11}
            height={11}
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

      <div className="outliner-body">
        {/* Construction Capacity & Queue */}
        <div className="outliner-section">
          <div className="section-label">
            <span>Construction</span>
            <span className="num">{fmtCompact(country?.constructionPoints ?? 0)} pts</span>
          </div>
          {inspector && inspector.constructionQueueLen > 0 ? (
            <button
              type="button"
              className="outliner-row"
              onClick={() => {
                flyToState(inspector.stateId);
                setSelectedState(inspector.stateId);
              }}
            >
              <span>{inspector.name}</span>
              <span className="num" style={{ color: 'var(--primary)' }}>
                {inspector.constructionQueueLen} queued
              </span>
            </button>
          ) : (
            <button
              type="button"
              className="outliner-row"
              onClick={() => setLens('build', 0)}
              title="Open Build Lens to construct industries on the map"
            >
              <span className="muted">Idle · Open Build Lens</span>
              <span className="num" style={{ color: 'var(--primary)' }}>+ Build</span>
            </button>
          )}
        </div>

        {/* Law Enactment */}
        <div className="outliner-section">
          <div className="section-label">
            <span>Law Enactment</span>
          </div>
          {activeEnact && activeLawName ? (
            <button
              type="button"
              className="outliner-row"
              onClick={() => setActiveDrawer('politics')}
            >
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {activeLawName}
              </span>
              <span className="num pos">
                {Math.min(3, Math.floor(activeEnact.progress * 3) + 1)}/3 ·{' '}
                {Math.round(activeEnact.chance * 100)}%
              </span>
            </button>
          ) : (
            <button
              type="button"
              className="outliner-row"
              onClick={() => setActiveDrawer('politics')}
              title="Open Constitutional Laws & Cabinet"
            >
              <span className="muted">No active debate</span>
              <span className="num" style={{ color: 'var(--brass-dark)' }}>Laws →</span>
            </button>
          )}
        </div>

        {/* Critical Market Shortages */}
        <div className="outliner-section">
          <div className="section-label">
            <span>Market Shortages</span>
          </div>
          {shortages.length > 0 ? (
            shortages.map((g) => {
              const pct = Math.round(((g.price - g.basePrice) / g.basePrice) * 100);
              return (
                <button
                  key={g.goodId}
                  type="button"
                  className="outliner-row"
                  onClick={() => openGoodDetail(g.goodId)}
                  title={`Inspect ${GOODS[g.goodId]?.name ?? 'good'} market dossier`}
                >
                  <span>{GOODS[g.goodId]?.name ?? `G${g.goodId}`}</span>
                  <span className={`num ${pct > 30 ? 'neg' : 'warn-txt'}`}>+{pct}%</span>
                </button>
              );
            })
          ) : (
            <div className="pos" style={{ fontSize: 11, padding: '2px 4px' }}>
              Markets balanced
            </div>
          )}
        </div>

        {/* Active Journal Situations */}
        {journal && journal.entries.some((e) => e.active && !e.completed) && (
          <div className="outliner-section">
            <div className="section-label">
              <span>Journal</span>
            </div>
            {journal.entries
              .filter((e) => e.active && !e.completed)
              .slice(0, 3)
              .map((entry) => (
                <button
                  key={entry.templateId}
                  type="button"
                  className="outliner-row"
                  onClick={() => setActiveDrawer('journal', true)}
                >
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {entry.title}
                  </span>
                  <span className="num" style={{ color: 'var(--brass-dark)' }}>
                    {Math.round(entry.progress)}%
                  </span>
                </button>
              ))}
          </div>
        )}

        {/* Active Diplomatic Plays */}
        {diplomacy && diplomacy.plays.some((p) => p.active) && (
          <div className="outliner-section">
            <div className="section-label">
              <span>Diplomatic Plays</span>
            </div>
            {diplomacy.plays
              .filter((p) => p.active)
              .slice(0, 3)
              .map((pl) => {
                const a = countries[pl.initiator]?.shortName ?? `C${pl.initiator}`;
                const b = countries[pl.target]?.shortName ?? `C${pl.target}`;
                return (
                  <button
                    key={pl.id}
                    type="button"
                    className="outliner-row"
                    onClick={() => setActiveDrawer('diplomacy', true)}
                  >
                    <span>
                      {a} vs {b}
                    </span>
                    <span className="num neg">{pl.weeksLeft}w</span>
                  </button>
                );
              })}
          </div>
        )}

        {/* Active War Theaters */}
        <div className="outliner-section">
          <div className="section-label">
            <span>War Theaters</span>
            <span className="num">{warRoom?.theaters.length ?? 0}</span>
          </div>
          {warRoom && warRoom.theaters.length > 0 ? (
            warRoom.theaters.slice(0, 4).map((th) => {
              const focusName = graph?.states[th.focusStateId]?.name ?? `Front #${th.theaterId}`;
              return (
                <button
                  key={th.theaterId}
                  type="button"
                  className="outliner-row"
                  onClick={() => {
                    flyToState(th.focusStateId);
                    setActiveDrawer('war');
                  }}
                >
                  <span>{focusName}</span>
                  <span className="num" style={{ color: 'var(--secondary)' }}>
                    {Math.round(th.frontProgress * 100)}%
                  </span>
                </button>
              );
            })
          ) : (
            <div className="muted" style={{ fontSize: 11, padding: '2px 4px' }}>
              Realm at peace
            </div>
          )}
        </div>
      </div>
    </aside>
  );
});
