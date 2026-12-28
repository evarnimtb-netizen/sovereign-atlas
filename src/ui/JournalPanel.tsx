import { memo } from 'react';
import { getBookmarkCountries } from '../data/scenario1836.ts';
import {
  openEntityRef,
  setActiveDrawer,
  setLens,
  triggerJournalDecision,
  useStoreSlice,
} from '../store/gameStore.ts';

const GOAL_LABELS: readonly string[] = [
  'Open Market',
  'Tariff Cap',
  'War Reparations',
  'Forced Customs Union',
  'State Cession',
];

function formatChronicleSummary(raw: string): string {
  return raw.replace(/goal\s*#(\d+)/gi, (_match, numStr: string) => {
    const idx = Number(numStr);
    return GOAL_LABELS[idx] ?? `Goal ${idx}`;
  });
}

export const JournalPanel = memo(function JournalPanel() {
  const journal = useStoreSlice((s) => s.journalView);
  const market = useStoreSlice((s) => s.marketView);
  const politics = useStoreSlice((s) => s.politicsView);
  const inspector = useStoreSlice((s) => s.stateInspector);
  const diplomacy = useStoreSlice((s) => s.diplomacyView);
  const bookmark = useStoreSlice((s) => s.bookmark);
  const countries = getBookmarkCountries(bookmark);

  if (!journal) {
    return <div className="empty-state">Waiting for Realm Journal & Chronicle…</div>;
  }

  const activeEntries = journal.entries.filter((e) => e.active && !e.completed);
  const completedEntries = journal.entries.filter((e) => e.completed);

  const hasQueuedBuild = (inspector?.constructionQueueLen ?? 0) > 0;
  const hasTradeRoute = (market?.routes.length ?? 0) > 0;
  const hasActiveLaw = Boolean(politics?.activeEnactment);
  const hasActiveTreaty = Boolean(
    diplomacy?.relations.some((r) => r.allied || r.defensivePact || r.tradePact || r.customsUnion),
  );
  const statecraftSteps = [
    {
      id: 'pop',
      label: 'Inspect a Social Stratum',
      hint: 'Click Aristocrats or any estate to view assets, taxes & needs',
      done: false,
      cta: 'Inspect',
      onClick: () => openEntityRef({ kind: 'pop', professionId: 0 }),
    },
    {
      id: 'build',
      label: 'Expand Provincial Industry',
      hint: 'Use the Build Lens to construct workshops or estates on the map',
      done: hasQueuedBuild,
      cta: 'Build Lens',
      onClick: () => setLens('build', 0),
    },
    {
      id: 'trade',
      label: 'Open a Trade Route',
      hint: 'Import scarce goods or export domestic surpluses in Trade',
      done: hasTradeRoute,
      cta: 'Trade',
      onClick: () => setActiveDrawer('trade', true),
    },
    {
      id: 'law',
      label: 'Debate a Constitutional Law',
      hint: 'Advance reforms across all 16 constitutional law domains',
      done: hasActiveLaw,
      cta: 'Laws',
      onClick: () => setActiveDrawer('politics', true),
    },
    {
      id: 'diplo',
      label: 'Forge a Diplomatic Pact',
      hint: 'Negotiate alliances or commercial treaties in the Chancery',
      done: hasActiveTreaty,
      cta: 'Chancery',
      onClick: () => setActiveDrawer('diplomacy', true),
    },
  ];

  return (
    <div className="col-gap-md">
      {/* First-Campaign Statecraft Guide (Victoria 3 "Learn the Game" compact checklist) */}
      <div className="card">
        <div className="card-title">
          <span>Statecraft Objectives</span>
          <span className="badge badge-brass num">
            {statecraftSteps.filter((st) => st.done).length}/{statecraftSteps.length}
          </span>
        </div>
        <div className="col-gap-sm">
          {statecraftSteps.map((step) => (
            <div
              key={step.id}
              className="row-between"
              style={{
                padding: '4px 6px',
                background: 'var(--parchment-bright)',
                border: '1px solid var(--parchment-line-soft)',
                borderRadius: 2,
                gap: 6,
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: step.done ? 'var(--sage)' : 'var(--ink)' }}>
                  {step.done ? '✓ ' : '• '}
                  {step.label}
                </div>
                <div className="muted" style={{ fontSize: 9.5 }}>
                  {step.hint}
                </div>
              </div>
              <button
                type="button"
                className={`btn btn-xs ${step.done ? '' : 'btn-primary'}`}
                onClick={step.onClick}
                style={{ flexShrink: 0 }}
              >
                {step.cta}
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Active Systemic Situations */}
      <div className="card card-brass">
        <div className="card-title">
          <span>Active Situations & Journal ({activeEntries.length})</span>
        </div>

        {activeEntries.length === 0 ? (
          <div className="empty-state" style={{ padding: 10 }}>
            No emergent crises or industrial transformations currently active. Situations trigger
            organically from trade, railways, literacy, debt, or shortages.
          </div>
        ) : (
          <div className="col-gap-sm">
            {activeEntries.map((entry) => {
              const pct = Math.max(0, Math.min(100, Math.round(entry.progress)));
              return (
                <div key={entry.templateId} className="building-card">
                  <div className="row-between">
                    <strong style={{ fontSize: 12.5, fontFamily: 'var(--font-display)' }}>
                      {entry.title}
                    </strong>
                    <span className="badge badge-brass num">{pct}%</span>
                  </div>
                  <div className="muted" style={{ fontSize: 11 }}>
                    {entry.description}
                  </div>
                  <div className="meter" style={{ height: 6 }}>
                    <div
                      className="meter-fill"
                      style={{ width: `${pct}%`, background: '#9d7738' }}
                    />
                  </div>
                  {entry.decisionLabel && (
                    <div className="row-between" style={{ marginTop: 3 }}>
                      <span className="dim" style={{ fontSize: 10 }}>
                        Triggered Wk {entry.triggeredWeek}
                      </span>
                      <button
                        type="button"
                        className="btn btn-xs btn-primary"
                        onClick={() => triggerJournalDecision(entry.templateId, 0)}
                      >
                        {entry.decisionLabel}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Completed Milestones */}
      {completedEntries.length > 0 && (
        <div className="card">
          <div className="card-title">
            <span>Completed Milestones ({completedEntries.length})</span>
          </div>
          <div className="badge-row">
            {completedEntries.map((e) => (
              <span key={e.templateId} className="badge badge-sage" title={e.description}>
                ✓ {e.title}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Realm Chronicle */}
      <div className="card">
        <div className="card-title">
          <span>Realm Chronicle</span>
          <span className="num muted" style={{ fontSize: 10.5 }}>
            {journal.chronicle.length} events
          </span>
        </div>
        {journal.chronicle.length === 0 ? (
          <div className="empty-state" style={{ padding: 10 }}>
            History is being written — major treaties, technologies, and plays will appear here.
          </div>
        ) : (
          <div className="col-gap-sm">
            {journal.chronicle
              .slice()
              .reverse()
              .slice(0, 24)
              .map((item, idx) => {
                const nameA = countries[item.countryA]?.shortName ?? '';
                const nameB = item.countryB >= 0 ? countries[item.countryB]?.shortName ?? '' : '';
                return (
                  <div
                    key={`${item.week}-${idx}`}
                    className="row-between"
                    style={{
                      padding: '4px 6px',
                      background: 'var(--parchment-bright)',
                      border: '1px solid var(--parchment-line-soft)',
                      borderRadius: 2,
                      fontSize: 11,
                      gap: 6,
                    }}
                  >
                    <span style={{ minWidth: 0 }}>
                      <strong className="num" style={{ color: 'var(--brass-dark)', marginRight: 6 }}>
                        {item.year}
                      </strong>
                      {item.summary
                        ? formatChronicleSummary(item.summary)
                        : `${nameA}${nameB ? ` · ${nameB}` : ''}`}
                    </span>
                    <span className="row-center" style={{ gap: 4, flexShrink: 0 }}>
                      {nameA && (
                        <button
                          type="button"
                          className="entity-chip"
                          style={{ fontSize: 9.5, padding: '0 4px' }}
                          onClick={() => openEntityRef({ kind: 'country', countryId: item.countryA })}
                        >
                          {nameA}
                        </button>
                      )}
                      {nameB && item.countryB !== item.countryA && (
                        <button
                          type="button"
                          className="entity-chip"
                          style={{ fontSize: 9.5, padding: '0 4px' }}
                          onClick={() => openEntityRef({ kind: 'country', countryId: item.countryB })}
                        >
                          {nameB}
                        </button>
                      )}
                    </span>
                  </div>
                );
              })}
          </div>
        )}
      </div>
    </div>
  );
});
