import { memo, useState } from 'react';
import { getBookmarkCountries } from '../data/scenario1836.ts';
import {
  openEntityRef,
  setActiveDrawer,
  setLens,
  triggerJournalDecision,
  useStoreSlice,
} from '../store/gameStore.ts';
import { UiIcon, type UiIconName } from './icons/index.tsx';
import { AtlasButton, EmptyActionState } from './primitives/index.ts';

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
  const campaignMilestones = useStoreSlice((s) => s.campaignMilestones);
  const market = useStoreSlice((s) => s.marketView);
  const politics = useStoreSlice((s) => s.politicsView);
  const inspector = useStoreSlice((s) => s.stateInspector);
  const diplomacy = useStoreSlice((s) => s.diplomacyView);
  const hasInspectedPop = useStoreSlice((s) => s.hasInspectedPop);
  const bookmark = useStoreSlice((s) => s.bookmark);
  const countries = getBookmarkCountries(bookmark);
  const [showAllMilestones, setShowAllMilestones] = useState(false);

  if (!journal) {
    return (
      <EmptyActionState
        icon="decree"
        title="Waiting for Realm Journal"
        hint="Campaign objectives, systemic situations, and chronicle entries will populate shortly."
      />
    );
  }

  const activeEntries = journal.entries.filter((e) => e.active && !e.completed);
  const completedEntries = journal.entries.filter((e) => e.completed);
  const brewingCrises = journal.brewingCrises ?? [];
  const comebackWeeks = journal.comebackWeeks ?? 0;

  const hasQueuedBuild = (inspector?.constructionQueueLen ?? 0) > 0;
  const hasTradeRoute = (market?.routes.length ?? 0) > 0;
  const hasActiveLaw = Boolean(politics?.activeEnactment);
  const hasActiveTreaty = Boolean(
    diplomacy?.relations.some((r) => r.allied || r.defensivePact || r.tradePact || r.customsUnion),
  );

  const statecraftSteps: readonly {
    id: string;
    icon: UiIconName;
    label: string;
    hint: string;
    done: boolean;
    cta: string;
    onClick: () => void;
  }[] = [
    {
      id: 'build',
      icon: 'build',
      label: 'Expand Provincial Industry',
      hint: 'Use the Build Lens to construct workshops or estates on the map',
      done: hasQueuedBuild,
      cta: 'Build Lens',
      onClick: () => setLens('build', 0),
    },
    {
      id: 'trade',
      icon: 'trade',
      label: 'Open a Trade Route',
      hint: 'Import scarce goods or export domestic surpluses in Trade',
      done: hasTradeRoute,
      cta: 'Trade',
      onClick: () => setActiveDrawer('trade', true),
    },
    {
      id: 'law',
      icon: 'decree',
      label: 'Debate a Constitutional Law',
      hint: 'Advance reforms across all 16 constitutional law domains',
      done: hasActiveLaw,
      cta: 'Laws',
      onClick: () => setActiveDrawer('politics', true),
    },
    {
      id: 'diplo',
      icon: 'alliance',
      label: 'Forge a Diplomatic Pact',
      hint: 'Negotiate alliances or commercial treaties in the Chancery',
      done: hasActiveTreaty,
      cta: 'Chancery',
      onClick: () => setActiveDrawer('diplomacy', true),
    },
    {
      id: 'pop',
      icon: 'population',
      label: 'Inspect a Social Stratum',
      hint: 'Click Aristocrats or any estate to view assets, taxes & needs',
      done: hasInspectedPop,
      cta: 'Inspect',
      onClick: () => openEntityRef({ kind: 'pop', professionId: 0 }),
    },
  ];

  const nextObjective = statecraftSteps.find((st) => !st.done) ?? statecraftSteps[0];

  const renderActiveSituationsCard = () => (
    <div className="card card-brass">
      <div className="card-title">
        <span className="journal-card-head-label">
          <span className="folio-icon-badge">
            <UiIcon name="warn" size={22} />
          </span>
          <span>Active Situations &amp; Journal ({activeEntries.length})</span>
        </span>
      </div>

      {activeEntries.length === 0 ? (
        <EmptyActionState
          icon="literacy"
          title="No Emergent Crises Active"
          hint="Situations trigger organically from trade, railways, literacy, debt, or shortages."
          actionLabel="Inspect Economy"
          onAction={() => setActiveDrawer('market', true)}
        />
      ) : (
        <div className="col-gap-sm">
          {activeEntries.map((entry) => {
            const pct = Math.max(0, Math.min(100, Math.round(entry.progress)));
            return (
              <div key={entry.templateId} className="building-card">
                <div className="row-between">
                  <strong className="journal-entry-title">
                    <UiIcon name="decree" size={18} tone="brass" />
                    <span>{entry.title}</span>
                  </strong>
                  <span className="badge badge-brass num">{pct}%</span>
                </div>
                <div className="journal-entry-desc">{entry.description}</div>
                <div className="meter tech-meter-md">
                  <div
                    className="meter-fill tech-meter-fill-brass"
                    style={{ width: `${pct}%` }}
                  />
                </div>
                {entry.decisionLabel && (
                  <div className="row-between journal-entry-foot">
                    <span className="dim u-fs-xs">Triggered Wk {entry.triggeredWeek}</span>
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
  );

  const visibleMilestones = showAllMilestones
    ? campaignMilestones.slice().reverse()
    : campaignMilestones.slice().reverse().slice(0, 12);

  return (
    <div className="col-gap-md">
      {/* Above-the-Fold Primary Action Banner */}
      <div className="card card-brass journal-cta-banner">
        <div className="journal-cta-copy">
          <span className="folio-icon-badge is-lg">
            <UiIcon name={nextObjective.icon} size={26} />
          </span>
          <div className="u-min-w-0">
            <div className="journal-cta-title">{nextObjective.label}</div>
            <div className="journal-cta-hint">{nextObjective.hint}</div>
          </div>
        </div>
        <AtlasButton variant="primary" size="sm" onClick={nextObjective.onClick} className="u-shrink-0">
          {nextObjective.cta} →
        </AtlasButton>
      </div>

      {/* Comeback Momentum active recovery bonus */}
      {comebackWeeks > 0 && (
        <div className="card card-brass">
          <div className="card-title">
            <span className="journal-card-head-label">
              <span className="folio-icon-badge">
                <UiIcon name="check" size={22} />
              </span>
              <span>Comeback Momentum</span>
            </span>
            <span className="badge badge-sage num">{comebackWeeks} wks left</span>
          </div>
          <div className="journal-entry-desc">
            Having overcome a national crisis, the realm enjoys a temporary rally:{' '}
            <strong>+8% Legitimacy</strong>, <strong>+12% Construction</strong>, and{' '}
            <strong>+6% Industrial Output</strong>.
          </div>
        </div>
      )}

      {/* Urgent: Brewing Multi-Stage Crisis Chains (surfaced above Statecraft Objectives when non-empty) */}
      {brewingCrises.length > 0 && (
        <div className="card card-brass">
          <div className="card-title">
            <span className="journal-card-head-label">
              <span className="folio-icon-badge">
                <UiIcon name="radicals" size={22} />
              </span>
              <span>Brewing Crisis Chains ({brewingCrises.length})</span>
            </span>
            <span className="badge badge-terracotta num">
              Escalating
            </span>
          </div>
          <div className="col-gap-sm">
            {brewingCrises.map((bc) => {
              const stageLabel = bc.stage === 3 ? 'Stage III · Climax' : 'Stage II · Escalating';
              const toneCls =
                bc.tension >= 70 || bc.stage >= 3
                  ? 'badge-terracotta'
                  : bc.tension >= 45
                    ? 'badge-ochre'
                    : 'badge-sage';
              const fillCls =
                bc.tension >= 70 || bc.stage >= 3
                  ? 'is-danger'
                  : bc.tension >= 45
                    ? 'tech-meter-fill-brass'
                    : 'is-sage';
              const remedyDrawer =
                bc.family === 0 || bc.family === 3
                  ? ('market' as const)
                  : bc.family === 4
                    ? ('war' as const)
                    : bc.family === 5
                      ? ('trade' as const)
                      : ('politics' as const);
              const remedyLabel =
                bc.family === 0 || bc.family === 3
                  ? 'Economy'
                  : bc.family === 4
                    ? 'War Room'
                    : bc.family === 5
                      ? 'Trade'
                      : 'Politics';
              return (
                <div key={`${bc.family}-${bc.kind}`} className="building-card">
                  <div className="row-between">
                    <strong className="journal-entry-title">
                      <UiIcon name="warn" size={18} tone="brass" />
                      <span>{bc.title}</span>
                    </strong>
                    <span className={`badge ${toneCls} num`}>
                      {stageLabel} · {bc.weeksLeft} wks
                    </span>
                  </div>
                  <div className="journal-entry-desc">
                    <strong>{bc.familyName}</strong> — {bc.variantLabel} (triggered by{' '}
                    <em>{bc.reasonLabel}</em>).
                  </div>
                  <div className="row-between u-fs-xs muted">
                    <span>Crisis tension: <strong className="num">{bc.tension}%</strong></span>
                    <span>Escalates in <strong className="num">{bc.weeksLeft} wks</strong></span>
                  </div>
                  <div
                    className="meter tech-meter-md"
                    role="progressbar"
                    aria-label="Crisis tension"
                    aria-valuenow={Math.max(0, Math.min(100, bc.tension))}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  >
                    <div
                      className={`meter-fill ${fillCls}`}
                      style={{ width: `${Math.max(4, Math.min(100, bc.tension))}%` }}
                    />
                  </div>
                  <div className="row-between journal-entry-foot">
                    <span className="dim u-fs-xs">{bc.pressureHint}</span>
                    <button
                      type="button"
                      className="btn btn-xs"
                      onClick={() => setActiveDrawer(remedyDrawer, true)}
                    >
                      Open {remedyLabel} →
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Active Systemic Situations (surfaced above Statecraft Objectives when non-empty) */}
      {activeEntries.length > 0 && renderActiveSituationsCard()}

      {/* First-Campaign Statecraft Guide */}
      <div className="card">
        <div className="card-title">
          <span className="journal-card-head-label">
            <span className="folio-icon-badge">
              <UiIcon name="decree" size={22} />
            </span>
            <span>Statecraft Objectives</span>
          </span>
          <span className="badge badge-brass num">
            {statecraftSteps.filter((st) => st.done).length}/{statecraftSteps.length}
          </span>
        </div>
        <div className="col-gap-sm">
          {statecraftSteps.map((step) => (
            <div key={step.id} className="row-between journal-step-row">
              <div className="u-min-w-0 u-row u-gap-2">
                <span className="folio-icon-badge">
                  <UiIcon name={step.done ? 'check' : step.icon} size={22} />
                </span>
                <div className="u-min-w-0">
                  <div className={`journal-step-label ${step.done ? 'is-done' : ''}`}>
                    <span>{step.label}</span>
                  </div>
                  <div className="journal-step-hint">{step.hint}</div>
                </div>
              </div>
              <button
                type="button"
                className={`btn btn-xs u-shrink-0 ${step.done ? '' : 'btn-primary'}`}
                onClick={step.onClick}
              >
                {step.cta}
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Empty Active Situations card stays below Statecraft Objectives when calm */}
      {activeEntries.length === 0 && renderActiveSituationsCard()}

      {/* Live Campaign Milestones & Comebacks */}
      {campaignMilestones.length > 0 && (
        <div className="card card-brass">
          <div className="card-title">
            <span className="journal-card-head-label">
              <span className="folio-icon-badge">
                <UiIcon name="star" size={22} />
              </span>
              <span>Campaign Milestones &amp; Comebacks</span>
            </span>
            <span className="badge badge-brass num">{campaignMilestones.length}</span>
          </div>
          <div className="col-gap-sm">
            {visibleMilestones.map((m) => (
              <div key={m.id} className="row-between journal-chronicle-row">
                <span className="u-min-w-0">
                  <strong className="num journal-chronicle-year">{m.year}</strong>
                  <strong>{m.title}</strong> — <span className="muted">{m.detail}</span>
                </span>
                <span
                  className={`badge u-shrink-0 ${
                    m.kind === 'comeback' || m.kind === 'relief'
                      ? 'badge-sage'
                      : m.kind === 'overtake'
                        ? 'badge-brass'
                        : 'badge-ochre'
                  }`}
                >
                  {m.kind === 'overtake'
                    ? 'Rank Up'
                    : m.kind === 'comeback'
                      ? 'Comeback'
                      : m.kind === 'relief'
                        ? 'Relief'
                        : m.kind === 'law'
                          ? 'Law'
                          : 'Tech'}
                </span>
              </div>
            ))}
            {campaignMilestones.length > 12 && (
              <button
                type="button"
                className="btn btn-xs"
                onClick={() => setShowAllMilestones((v) => !v)}
              >
                {showAllMilestones ? 'Show fewer' : `Show all (${campaignMilestones.length})`}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Completed Milestones */}
      {completedEntries.length > 0 && (
        <div className="card">
          <div className="card-title">
            <span className="journal-card-head-label">
              <span className="folio-icon-badge">
                <UiIcon name="star" size={22} />
              </span>
              <span>Completed Milestones ({completedEntries.length})</span>
            </span>
          </div>
          <div className="badge-row">
            {completedEntries.map((e) => (
              <span key={e.templateId} className="badge badge-sage u-row u-gap-1" title={e.description}>
                <UiIcon name="check" size={14} />
                <span>{e.title}</span>
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Realm Chronicle */}
      <div className="card">
        <div className="card-title">
          <span className="journal-card-head-label">
            <span className="folio-icon-badge">
              <UiIcon name="globe" size={22} />
            </span>
            <span>Realm Chronicle</span>
          </span>
          <span className="num muted u-fs-sm">{journal.chronicle.length} events</span>
        </div>
        {journal.chronicle.length === 0 ? (
          <EmptyActionState
            icon="globe"
            title="History Awaits"
            hint="Major treaties, technologies, and diplomatic plays will be chronicled here."
            actionLabel="Open Diplomacy"
            onAction={() => setActiveDrawer('diplomacy', true)}
          />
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
                  <div key={`${item.week}-${idx}`} className="row-between journal-chronicle-row">
                    <span className="u-min-w-0">
                      <strong className="num journal-chronicle-year">{item.year}</strong>
                      {item.summary
                        ? formatChronicleSummary(item.summary)
                        : `${nameA}${nameB ? ` · ${nameB}` : ''}`}
                    </span>
                    <span className="row-center u-gap-1 u-shrink-0">
                      {nameA && (
                        <button
                          type="button"
                          className="entity-chip journal-country-chip"
                          onClick={() => openEntityRef({ kind: 'country', countryId: item.countryA })}
                        >
                          {nameA}
                        </button>
                      )}
                      {nameB && item.countryB !== item.countryA && (
                        <button
                          type="button"
                          className="entity-chip journal-country-chip"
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
