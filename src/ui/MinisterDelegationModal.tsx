import { memo } from 'react';
import { setAiAutoMaskLocal, useStoreSlice } from '../store/gameStore.ts';
import { AtlasButton } from './AtlasButton.tsx';

export const AI_DOMAINS: readonly { bit: number; label: string; hint: string }[] = [
  { bit: 0, label: 'Economy & Construction', hint: 'Queues buildings and production methods using the investment pool.' },
  { bit: 1, label: 'Trade & Tariffs', hint: 'Opens profitable trade routes and keeps tariffs balanced.' },
  { bit: 2, label: 'Taxes & Budget', hint: 'Adjusts tax rates and budget sliders to stay solvent.' },
  { bit: 3, label: 'Military', hint: 'Sets theater postures and supply priorities.' },
  { bit: 4, label: 'Diplomacy', hint: 'Improves relations, signs pacts, answers diplomatic plays.' },
  { bit: 5, label: 'Research', hint: 'Chooses the next technology when none is active.' },
  { bit: 6, label: 'Politics & Laws', hint: 'Proposes laws and manages the coalition.' },
];

export const AI_GUARD_NO_DEBT = 1 << 8;
export const AI_GUARD_NO_WAR = 1 << 9;

interface MinisterDelegationModalProps {
  open: boolean;
  onClose: () => void;
  onMaskChange: (mask: number) => void;
}

function DomainIcon({ bit }: { bit: number }) {
  return (
    <svg
      width={14}
      height={14}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {bit === 0 && <path d="M3 16.5h14M5 16.5V9l5-4 5 4v7.5M8.500 16.500v-4h3v4" />}
      {bit === 1 && <path d="M3 13.500h14l-1.500 3h-11zM10 3.500v10M10 4.500l5 7H10" />}
      {bit === 2 && <path d="M10 3.500v13M6.500 16.500h7M4.500 6.500h11M4.500 6.500L3 11a2 2 0 0 0 3 0zM15.500 6.500L14 11a2 2 0 0 0 3 0z" />}
      {bit === 3 && <path d="M4 16L15 5M12 4l4 4M5 4l11 11" />}
      {bit === 4 && <path d="M4 4h12v12H4zM10 7v6M7 10h6" />}
      {bit === 5 && <path d="M10 3.500a5 5 0 0 0-3 9v2h6v-2a5 5 0 0 0-3-9zM8 17.500h4" />}
      {bit === 6 && <path d="M10 3l7 4H3zM5 9v6M10 9v6M15 9v6M3 17h14" />}
    </svg>
  );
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
            <h2 className="modal-title" style={{ fontSize: 20 }}>
              Minister Delegation
            </h2>
          </div>
          <button type="button" className="drawer-close" onClick={onClose} aria-label="Close">
            ×
          </button>
        </header>

        <div className="modal-body">
          <div className="row-between">
            <span className="muted" style={{ fontSize: 11 }}>
              Delegate whole domains to AI ministers. You can always override.
            </span>
            <span className="row-center" style={{ gap: 4 }}>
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
                    <DomainIcon bit={d.bit} />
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
            <div className="game-menu-section-title">Safety Guardrails</div>
            <div className="game-menu-btn-row">
              <AtlasButton
                style={{ flex: 1 }}
                active={(mask & AI_GUARD_NO_DEBT) !== 0}
                onClick={() => toggleBit(8)}
              >
                Don&apos;t auto-borrow
              </AtlasButton>
              <AtlasButton
                style={{ flex: 1 }}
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
