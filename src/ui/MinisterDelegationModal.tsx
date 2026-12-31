import { memo, useEffect } from 'react';
import { requestAutomationView, setAiAutoMaskLocal, useStoreSlice } from '../store/gameStore.ts';
import { AI_DOCTRINE_LABELS } from '../data/aiLog.ts';
import { GOODS } from '../data/goods.ts';
import { UiIcon, type UiIconName } from './icons/index.tsx';
import { AtlasButton } from './primitives/index.ts';

export const AI_DOMAINS: readonly {
  bit: number;
  label: string;
  hint: string;
  icon: UiIconName;
}[] = [
  { bit: 0, label: 'Economy & Construction', hint: 'Multi-tier bottleneck ROI builder & profit-checked PM upgrades.', icon: 'construction' },
  { bit: 1, label: 'Trade & Tariffs', hint: 'Scans partners for margins, prunes dead routes, subsidizes scarce inputs.', icon: 'trade' },
  { bit: 2, label: 'Taxes & Budget', hint: 'PID tax/deficit control, luxury taxes, and safe institution scaling.', icon: 'tax' },
  { bit: 3, label: 'Military', hint: 'Manages mobilization, live theater postures, and rational peace.', icon: 'war' },
  { bit: 4, label: 'Diplomacy', hint: 'Orchestrates envoys, alliances, rivalries, and opportunistic plays.', icon: 'envoys' },
  { bit: 5, label: 'Research', hint: 'Prioritizes bottleneck, rail, and synthetic colonial-relief techs.', icon: 'literacy' },
  { bit: 6, label: 'Politics & Laws', hint: 'Scores all 16 law categories, negotiates with IGs, matches leaders.', icon: 'legitimacy' },
];

export const AI_GUARD_NO_DEBT = 1 << 8;
export const AI_GUARD_NO_WAR = 1 << 9;

interface MinisterDelegationModalProps {
  open: boolean;
  onClose: () => void;
  onMaskChange: (mask: number) => void;
}

export const MinisterDelegationModal = memo(function MinisterDelegationModal({
  open,
  onClose,
  onMaskChange,
}: MinisterDelegationModalProps) {
  const mask = useStoreSlice((s) => s.aiAutoMask);
  const automation = useStoreSlice((s) => s.automationView);
  const aiLog = useStoreSlice((s) => s.aiActionLog);

  useEffect(() => {
    if (open) {
      requestAutomationView();
    }
  }, [open]);

  if (!open) return null;

  const toggleBit = (bit: number) => {
    const next = mask ^ (1 << bit);
    setAiAutoMaskLocal(next);
    onMaskChange(next);
    setTimeout(requestAutomationView, 120);
  };

  const setAll = (on: boolean) => {
    let next = mask & ~0x7f;
    if (on) next |= 0x7f;
    setAiAutoMaskLocal(next);
    onMaskChange(next);
    setTimeout(requestAutomationView, 120);
  };

  const doc = automation?.doctrine;
  const topAxes = doc
    ? doc.weights
        .map((w, i) => ({ label: AI_DOCTRINE_LABELS[i] ?? `#${i}`, val: w }))
        .sort((a, b) => b.val - a.val)
        .slice(0, 4)
    : [];
  const bottleneckLabel =
    doc && doc.bottleneckGood >= 0 && doc.bottleneckGood < GOODS.length
      ? GOODS[doc.bottleneckGood]?.name
      : null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Minister Delegation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-card minister-card">
        <header className="modal-header game-menu-header">
          <div>
            <div className="modal-kicker">Cabinet Automation</div>
            <h2 className="modal-title minister-title-lg">Minister Delegation</h2>
          </div>
          <button type="button" className="drawer-close" onClick={onClose} aria-label="Close">
            <UiIcon name="close" size={14} />
          </button>
        </header>

        <div className="modal-body">
          {doc && (
            <div
              className="card"
              style={{
                padding: '8px 10px',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              <div className="row-between" style={{ gap: 8 }}>
                <span className="u-row u-gap-1" style={{ flexWrap: 'wrap' }}>
                  <span className="badge badge-brass">{doc.primaryName}</span>
                  <span className="badge">{doc.secondaryName}</span>
                </span>
                <span className="muted u-fs-xs" style={{ whiteSpace: 'nowrap' }}>
                  Focus: <strong>{doc.goalName}</strong>
                </span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 6 }}>
                {topAxes.map((ax) => (
                  <div key={ax.label} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <div className="row-between u-fs-xs">
                      <span className="muted">{ax.label}</span>
                      <span className="num">{ax.val}</span>
                    </div>
                    <div
                      style={{
                        height: 4,
                        borderRadius: 2,
                        background: 'rgba(74, 53, 36, 0.16)',
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        style={{
                          width: `${Math.min(100, Math.max(0, ax.val))}%`,
                          height: '100%',
                          background: 'linear-gradient(90deg, #8b6a35, #c89d4e)',
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
              <div className="row-between u-fs-xs muted">
                <span>
                  {bottleneckLabel ? (
                    <>
                      Top Bottleneck: <strong>{bottleneckLabel}</strong>
                    </>
                  ) : (
                    'Market supplies balanced'
                  )}
                </span>
                <span className="num">
                  Readiness {Math.round((doc.warPrepScore / 255) * 100)}%
                  {doc.deficitStreak > 0 ? ` · Deficit streak ${doc.deficitStreak}` : ''}
                </span>
              </div>
            </div>
          )}

          <div className="row-between">
            <span className="muted u-fs-sm">
              Delegate whole domains to AI ministers. You can always override.
            </span>
            <span className="row-center u-gap-1">
              <AtlasButton size="sm" onClick={() => setAll(true)}>
                All Auto
              </AtlasButton>
              <AtlasButton size="sm" variant="ghost" onClick={() => setAll(false)}>
                All Manual
              </AtlasButton>
            </span>
          </div>

          <div className="minister-grid">
            {AI_DOMAINS.map((d) => {
              const on = (mask & (1 << d.bit)) !== 0;
              return (
                <button
                  key={d.bit}
                  type="button"
                  className={`minister-row ${on ? 'on' : ''}`}
                  onClick={() => toggleBit(d.bit)}
                  aria-pressed={on}
                >
                  <span className="minister-row-icon">
                    <UiIcon name={d.icon} size={28} />
                  </span>
                  <span className="minister-row-body">
                    <span className="minister-row-label">{d.label}</span>
                    <span className="minister-row-hint">{d.hint}</span>
                  </span>
                  <span className={`minister-row-state ${on ? 'on' : ''}`}>{on ? 'AI Auto' : 'Manual'}</span>
                </button>
              );
            })}
          </div>

          <div className="game-menu-section">
            <div className="game-menu-section-title u-row u-gap-1">
              <UiIcon name="warn" size={18} />
              <span>Safety Guardrails</span>
            </div>
            <div className="game-menu-btn-row">
              <AtlasButton
                className="minister-guard-btn"
                active={(mask & AI_GUARD_NO_DEBT) !== 0}
                onClick={() => toggleBit(8)}
              >
                Don&apos;t auto-borrow
              </AtlasButton>
              <AtlasButton
                className="minister-guard-btn"
                active={(mask & AI_GUARD_NO_WAR) !== 0}
                onClick={() => toggleBit(9)}
              >
                Never auto-declare war
              </AtlasButton>
            </div>
          </div>

          {aiLog.length > 0 && (
            <div className="game-menu-section">
              <div className="row-between">
                <div className="game-menu-section-title u-row u-gap-1">
                  <UiIcon name="cabinet" size={16} />
                  <span>Recent Cabinet Decisions</span>
                </div>
                <span className="muted u-fs-xs num">{aiLog.length} logged</span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 3, maxHeight: 112, overflowY: 'auto' }}>
                {aiLog
                  .slice(-5)
                  .reverse()
                  .map((entry, i) => (
                    <div key={`${entry.date}-${i}`} className="row-between u-fs-xs" style={{ gap: 6 }}>
                      <span className="u-row u-gap-1" style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        <span className="badge badge-brass num">{entry.date}</span>
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{entry.summary}</span>
                      </span>
                    </div>
                  ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
});
