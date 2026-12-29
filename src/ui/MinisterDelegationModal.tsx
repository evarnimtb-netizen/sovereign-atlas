import { memo } from 'react';
import { setAiAutoMaskLocal, useStoreSlice } from '../store/gameStore.ts';
import { UiIcon, type UiIconName } from './icons/index.tsx';
import { AtlasButton } from './primitives/index.ts';

export const AI_DOMAINS: readonly {
  bit: number;
  label: string;
  hint: string;
  icon: UiIconName;
}[] = [
  { bit: 0, label: 'Economy & Construction', hint: 'Queues buildings and production methods using the investment pool.', icon: 'construction' },
  { bit: 1, label: 'Trade & Tariffs', hint: 'Opens profitable trade routes and keeps tariffs balanced.', icon: 'trade' },
  { bit: 2, label: 'Taxes & Budget', hint: 'Adjusts tax rates and budget sliders to stay solvent.', icon: 'tax' },
  { bit: 3, label: 'Military', hint: 'Sets theater postures and supply priorities.', icon: 'war' },
  { bit: 4, label: 'Diplomacy', hint: 'Improves relations, signs pacts, answers diplomatic plays.', icon: 'envoys' },
  { bit: 5, label: 'Research', hint: 'Chooses the next technology when none is active.', icon: 'literacy' },
  { bit: 6, label: 'Politics & Laws', hint: 'Proposes laws and manages the coalition.', icon: 'legitimacy' },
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
  if (!open) return null;

  const toggleBit = (bit: number) => {
    const next = mask ^ (1 << bit);
    setAiAutoMaskLocal(next);
    onMaskChange(next);
  };

  const setAll = (on: boolean) => {
    let next = mask & ~0x7f;
    if (on) next |= 0x7f;
    setAiAutoMaskLocal(next);
    onMaskChange(next);
  };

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
        </div>
      </div>
    </div>
  );
});
