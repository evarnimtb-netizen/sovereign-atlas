import { memo, type CSSProperties } from 'react';
import {
  dismissChronicleCard,
  flyToState,
  isFullScreenDrawer,
  pauseChronicleCardTimer,
  setActiveDrawer,
  useStoreSlice,
} from '../store/gameStore.ts';
import type { ChronicleCard } from '../store/gameLoopTracker.ts';
import { UiIcon, type UiIconName } from './icons/index.tsx';

function iconForCard(kind: ChronicleCard['kind']): UiIconName {
  switch (kind) {
    case 'milestone':
      return 'star';
    case 'comeback':
      return 'check';
    case 'law':
      return 'decree';
    case 'tech':
      return 'literacy';
    case 'relief':
      return 'trade';
    case 'crisis':
      return 'warn';
    case 'year':
    default:
      return 'globe';
  }
}

export const ChronicleToastStack = memo(function ChronicleToastStack() {
  const cards = useStoreSlice((s) => s.chronicleCards);
  const activeDrawer = useStoreSlice((s) => s.activeDrawer);
  const activeLens = useStoreSlice((s) => s.activeLens);
  if (cards.length === 0) return null;

  const fullScreen = isFullScreenDrawer(activeDrawer);
  const leftSafe = fullScreen
    ? 76
    : activeDrawer === 'diplomacy'
      ? 566
      : activeDrawer === 'war' || activeDrawer === 'journal'
        ? 538
        : activeDrawer !== null
          ? 518
          : activeLens === 'build' || activeLens === 'trade'
            ? 430
            : 76;
  const rightSafe = fullScreen ? 24 : 296;

  const handleOpen = (card: ChronicleCard) => {
    if (card.targetStateId !== undefined) {
      flyToState(card.targetStateId);
    }
    if (card.targetDrawer) {
      setActiveDrawer(card.targetDrawer, true);
    }
    dismissChronicleCard(card.id);
  };

  return (
    <div
      className="chronicle-toast-stack"
      aria-live="polite"
      aria-label="Realm Milestones"
      style={
        {
          '--toast-left': `${leftSafe}px`,
          '--toast-right': `${rightSafe}px`,
        } as CSSProperties
      }
    >
      {cards.map((card) => (
        <article
          key={card.id}
          className={`chronicle-toast is-${card.kind}`}
          onMouseEnter={() => pauseChronicleCardTimer(card.id, true)}
          onMouseLeave={() => pauseChronicleCardTimer(card.id, false)}
        >
          <button
            type="button"
            className="chronicle-toast-body"
            onClick={() => handleOpen(card)}
          >
            <span className="chronicle-toast-icon" aria-hidden="true">
              <UiIcon name={iconForCard(card.kind)} size={18} />
            </span>
            <span className="chronicle-toast-copy">
              <span className="chronicle-toast-head">
                <span className="chronicle-toast-title">{card.title}</span>
                <span className="chronicle-toast-badge num">{card.badge}</span>
              </span>
              <span className="chronicle-toast-detail">{card.detail}</span>
            </span>
          </button>
          <button
            type="button"
            className="chronicle-toast-close"
            onClick={() => dismissChronicleCard(card.id)}
            aria-label="Dismiss notification"
          >
            ×
          </button>
        </article>
      ))}
    </div>
  );
});
