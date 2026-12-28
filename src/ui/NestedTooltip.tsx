import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { GLOSSARY } from './glossary.ts';

const HOVER_TOOLTIPS_STORAGE_KEY = 'sa_hover_tooltips';

let hoverTooltipsEnabledState: boolean = (() => {
  try {
    return localStorage.getItem(HOVER_TOOLTIPS_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
})();

const hoverListeners = new Set<() => void>();

export function getHoverTooltipsEnabled(): boolean {
  return hoverTooltipsEnabledState;
}

export function setHoverTooltipsEnabled(enabled: boolean): void {
  const next = Boolean(enabled);
  if (next === hoverTooltipsEnabledState) return;
  hoverTooltipsEnabledState = next;
  try {
    localStorage.setItem(HOVER_TOOLTIPS_STORAGE_KEY, next ? 'true' : 'false');
  } catch {
    // ignore storage errors
  }
  for (const fn of hoverListeners) fn();
}

export function useHoverTooltipsEnabled(): boolean {
  return useSyncExternalStore(
    (cb) => {
      hoverListeners.add(cb);
      return () => {
        hoverListeners.delete(cb);
      };
    },
    getHoverTooltipsEnabled,
    () => false,
  );
}

export type TooltipCategory =
  | 'economy'
  | 'politics'
  | 'military'
  | 'diplomacy'
  | 'society'
  | 'science'
  | 'cabinet'
  | 'law';

export interface TooltipEffectChip {
  label: string;
  tone?: 'pos' | 'neg' | 'warn' | 'neutral';
}

export interface TooltipRow {
  label: string;
  value: string;
  tone?: 'pos' | 'neg' | 'warn' | 'muted' | 'neutral';
  /** Optional glossary term key to open or pin a nested concept card! */
  termKey?: string;
}

export interface TooltipChartSpec {
  label: string;
  values: readonly number[];
  color?: string;
  latest?: string;
  zeroLine?: boolean;
}

export interface TooltipContent {
  title: string;
  value?: string;
  category?: TooltipCategory;
  description?: string;
  chart?: TooltipChartSpec;
  extraContent?: ReactNode;
  effects?: readonly TooltipEffectChip[];
  rows?: readonly TooltipRow[];
  termKeys?: readonly string[];
}

const HOVER_DELAY_MS = 750;
const RING_RADIUS = 10.5;
const RING_CIRCUMFERENCE = Number((2 * Math.PI * RING_RADIUS).toFixed(3));

function CategoryEmblem({ category }: { category?: TooltipCategory }) {
  if (!category) return null;
  const props = {
    width: 14,
    height: 14,
    viewBox: '0 0 20 20',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.7,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true as const,
  };
  switch (category) {
    case 'economy':
      return (
        <span className="nt-cat-icon nt-cat-economy">
          <svg {...props}>
            <circle cx={10} cy={10} r={7} />
            <path d="M10 5.5v9M7.5 8c0-1 1.1-1.6 2.5-1.6s2.5.6 2.5 1.6-1 1.4-2.5 1.8-2.5.8-2.5 1.9 1.1 1.8 2.5 1.8 2.5-.7 2.5-1.8" />
          </svg>
        </span>
      );
    case 'politics':
    case 'law':
      return (
        <span className="nt-cat-icon nt-cat-politics">
          <svg {...props}>
            <path d="M10 3v14M6 17h8M4 6.5h12" />
            <path d="M4 6.5L2.5 11.5a2 2 0 0 0 3 0L4 6.5zM16 6.5l-1.5 5a2 2 0 0 0 3 0l-1.5-5z" />
          </svg>
        </span>
      );
    case 'military':
      return (
        <span className="nt-cat-icon nt-cat-military">
          <svg {...props}>
            <path d="M4 16L15 5M12 4l4 4M5 4l11 11M4 8l4-4" />
          </svg>
        </span>
      );
    case 'diplomacy':
      return (
        <span className="nt-cat-icon nt-cat-diplomacy">
          <svg {...props}>
            <path d="M4 4h12v12H4z" />
            <circle cx={10} cy={10} r={2.5} fill="currentColor" />
          </svg>
        </span>
      );
    case 'science':
      return (
        <span className="nt-cat-icon nt-cat-science">
          <svg {...props}>
            <circle cx={10} cy={10} r={6.5} />
            <circle cx={10} cy={10} r={2} />
            <path d="M10 3.5v2M10 14.5v2M3.5 10h2M14.5 10h2" />
          </svg>
        </span>
      );
    case 'cabinet':
      return (
        <span className="nt-cat-icon nt-cat-cabinet">
          <svg {...props}>
            <path d="M3 14.5h14l1-7.5-4.2 3L10 4.5 6.2 10 2 7l1 7.5zM3.5 17h13" />
          </svg>
        </span>
      );
    case 'society':
    default:
      return (
        <span className="nt-cat-icon nt-cat-society">
          <svg {...props}>
            <circle cx={10} cy={6.5} r={3} />
            <path d="M4.5 16.5a5.5 5.5 0 0 1 11 0" />
          </svg>
        </span>
      );
  }
}

function TooltipSparkline({ chart }: { chart: TooltipChartSpec }) {
  const raw = chart.values.length >= 2 ? chart.values : [chart.values[0] ?? 0, chart.values[0] ?? 0];
  const w = 256;
  const h = 48;
  const padX = 5;
  const padY = 6;
  const color = chart.color ?? '#9d7738';

  let min = Infinity;
  let max = -Infinity;
  for (const v of raw) {
    if (v < min) min = v;
    if (v > max) max = v;
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) {
    min = 0;
    max = 1;
  }
  if (Math.abs(max - min) < 1e-6) {
    const bump = Math.max(1, Math.abs(max) * 0.08);
    min -= bump;
    max += bump;
  }

  const spanX = w - padX * 2;
  const spanY = h - padY * 2;
  const pts = raw.map((v, i) => {
    const x = padX + (i / Math.max(1, raw.length - 1)) * spanX;
    const y = padY + (1 - (v - min) / (max - min)) * spanY;
    return [Number(x.toFixed(1)), Number(y.toFixed(1))] as const;
  });

  const lineD = pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x},${y}`).join(' ');
  const areaD = `${lineD} L${pts[pts.length - 1][0]},${h - padY} L${pts[0][0]},${h - padY} Z`;
  const last = pts[pts.length - 1];
  const zeroY =
    chart.zeroLine && min < 0 && max > 0
      ? Number((padY + (1 - (0 - min) / (max - min)) * spanY).toFixed(1))
      : null;

  return (
    <div className="nt-chart-box">
      <div className="nt-chart-head">
        <span>{chart.label}</span>
        {chart.latest && <strong className="num">{chart.latest}</strong>}
      </div>
      <svg
        className="nt-chart-svg"
        viewBox={`0 0 ${w} ${h}`}
        width="100%"
        height={48}
        aria-hidden="true"
      >
        <line
          x1={padX}
          y1={h * 0.5}
          x2={w - padX}
          y2={h * 0.5}
          stroke="rgba(74, 53, 36, 0.14)"
          strokeWidth={0.8}
          strokeDasharray="2.5 2.5"
        />
        {zeroY !== null && (
          <line
            x1={padX}
            y1={zeroY}
            x2={w - padX}
            y2={zeroY}
            stroke="rgba(140, 36, 29, 0.45)"
            strokeWidth={0.9}
            strokeDasharray="3 2"
          />
        )}
        <path d={areaD} fill={color} fillOpacity={0.18} />
        <path
          d={lineD}
          fill="none"
          stroke={color}
          strokeWidth={1.8}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx={last[0]} cy={last[1]} r={2.8} fill={color} stroke="#f6efe0" strokeWidth={1.1} />
      </svg>
    </div>
  );
}

interface FloatingCardProps {
  content: TooltipContent;
  anchorRect: DOMRect;
  pinned: boolean;
  sideBySide?: boolean;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
  onClose?: () => void;
  depth?: number;
}

function computePosition(
  anchor: DOMRect,
  width = 304,
  estHeight = 200,
  sideBySide = false,
): { top: number; left: number } {
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  if (sideBySide) {
    let left = anchor.right + 10;
    if (left + width > vw - 12) {
      left = Math.max(12, anchor.left - width - 10);
    }
    let top = anchor.top - 8;
    if (top + estHeight > vh - 12) {
      top = Math.max(12, vh - estHeight - 12);
    }
    return { top: Math.max(12, top), left };
  }

  let left = anchor.left;
  let top = anchor.bottom + 8;

  if (left + width > vw - 12) {
    left = Math.max(12, vw - width - 12);
  }
  if (top + estHeight > vh - 12) {
    top = Math.max(12, anchor.top - estHeight - 8);
  }
  return { top: Math.max(12, top), left };
}

function FloatingCard({
  content,
  anchorRect,
  pinned,
  sideBySide = false,
  onMouseEnter,
  onMouseLeave,
  onClose,
  depth = 0,
}: FloatingCardProps) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [nested, setNested] = useState<{
    key: string;
    rect: DOMRect;
    pinned: boolean;
  } | null>(null);
  const closeNestedTimer = useRef<number | null>(null);

  const estHeight =
    168 +
    (content.chart ? 76 : 0) +
    (content.extraContent ? 34 : 0) +
    (content.rows?.length ?? 0) * 19 +
    (content.effects?.length ? 34 : 0) +
    (content.termKeys?.length ? 28 : 0);
  const pos = computePosition(anchorRect, 304, estHeight, sideBySide);
  const finalLeft = Math.max(12, Math.min(window.innerWidth - 316, pos.left));
  const finalTop = Math.max(12, Math.min(window.innerHeight - 140, pos.top));

  useEffect(() => {
    return () => {
      if (closeNestedTimer.current) window.clearTimeout(closeNestedTimer.current);
    };
  }, []);

  const openNested = (key: string, el: HTMLElement, pinIt = false) => {
    if (closeNestedTimer.current) {
      window.clearTimeout(closeNestedTimer.current);
      closeNestedTimer.current = null;
    }
    const cardBox = cardRef.current?.getBoundingClientRect() ?? el.getBoundingClientRect();
    setNested((prev) => ({
      key,
      rect: cardBox,
      pinned: pinIt || (prev?.key === key && prev.pinned),
    }));
  };

  const scheduleCloseNested = () => {
    if (closeNestedTimer.current) window.clearTimeout(closeNestedTimer.current);
    closeNestedTimer.current = window.setTimeout(() => {
      setNested((prev) => (prev?.pinned ? prev : null));
    }, 120);
  };

  const handleTermPin = (e: ReactMouseEvent<HTMLElement>, key: string) => {
    e.preventDefault();
    e.stopPropagation();
    openNested(key, e.currentTarget, true);
  };

  const hoverEnabled = useHoverTooltipsEnabled();
  const nestedEntry = nested ? GLOSSARY[nested.key] : null;
  const hasTerms =
    (content.termKeys && content.termKeys.length > 0) ||
    Boolean(content.rows?.some((r) => r.termKey && GLOSSARY[r.termKey]));

  return createPortal(
    <>
      <div
        ref={cardRef}
        className={`nt-portal ${pinned ? 'pinned' : ''}`}
        data-nt-card="true"
        style={{ top: finalTop, left: finalLeft, zIndex: 60 + depth * 2 }}
        onMouseEnter={onMouseEnter}
        onMouseLeave={onMouseLeave}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
      >
        <div className="nt-header">
          <div className="nt-header-left">
            <CategoryEmblem category={content.category} />
            <span className="nt-title">{content.title}</span>
          </div>
          <div className="nt-header-right">
            {content.value && <span className="nt-value">{content.value}</span>}
            {pinned && (
              <>
                <span className="nt-pin-badge" title="Pinned tooltip">
                  Pinned
                </span>
                {onClose && (
                  <button
                    type="button"
                    className="nt-close-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      onClose();
                    }}
                    title="Close pinned tooltip (Esc)"
                    aria-label="Close pinned tooltip"
                  >
                    <svg
                      width={10}
                      height={10}
                      viewBox="0 0 12 12"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={2}
                      strokeLinecap="round"
                      aria-hidden="true"
                    >
                      <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" />
                    </svg>
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        {content.description && <div className="nt-desc">{content.description}</div>}

        {content.chart && <TooltipSparkline chart={content.chart} />}

        {content.extraContent && <div className="nt-extra-content">{content.extraContent}</div>}

        {content.effects && content.effects.length > 0 && (
          <div className="nt-effects-block">
            <div className="nt-section-kicker">Realm Effects</div>
            <div className="nt-effects-chips">
              {content.effects.map((ef, i) => (
                <span
                  key={`${ef.label}-${i}`}
                  className={`nt-effect-chip nt-effect-${ef.tone ?? 'neutral'}`}
                >
                  {ef.label}
                </span>
              ))}
            </div>
          </div>
        )}

        {content.rows && content.rows.length > 0 && (
          <div className="nt-rows">
            {content.rows.map((r, i) => {
              const valCls =
                r.tone === 'pos'
                  ? 'pos'
                  : r.tone === 'neg'
                    ? 'neg'
                    : r.tone === 'warn'
                      ? 'warn-txt'
                      : r.tone === 'muted'
                        ? 'muted'
                        : '';
              return (
                <div key={`${r.label}-${i}`} className="nt-row">
                  {r.termKey && GLOSSARY[r.termKey] ? (
                    <span
                      className="nt-term"
                      onMouseEnter={(e) => {
                        if (hoverEnabled) openNested(r.termKey!, e.currentTarget, false);
                      }}
                      onMouseLeave={scheduleCloseNested}
                      onClick={(e) => handleTermPin(e, r.termKey!)}
                      onMouseDown={(e) => {
                        if (e.button === 1) handleTermPin(e, r.termKey!);
                      }}
                      onAuxClick={(e) => {
                        if (e.button === 1) {
                          e.preventDefault();
                          e.stopPropagation();
                        }
                      }}
                      onContextMenu={(e) => handleTermPin(e, r.termKey!)}
                    >
                      {r.label}
                    </span>
                  ) : (
                    <span className="muted">{r.label}</span>
                  )}
                  <span className={`num ${valCls}`}>{r.value}</span>
                </div>
              );
            })}
          </div>
        )}

        {content.termKeys && content.termKeys.length > 0 && (
          <div className="nt-terms-strip">
            {content.termKeys.map((k) => {
              const g = GLOSSARY[k];
              if (!g) return null;
              return (
                <span
                  key={k}
                  className="nt-term nt-term-chip"
                  onMouseEnter={(e) => {
                    if (hoverEnabled) openNested(k, e.currentTarget, false);
                  }}
                  onMouseLeave={scheduleCloseNested}
                  onClick={(e) => handleTermPin(e, k)}
                  onMouseDown={(e) => {
                    if (e.button === 1) handleTermPin(e, k);
                  }}
                  onAuxClick={(e) => {
                    if (e.button === 1) {
                      e.preventDefault();
                      e.stopPropagation();
                    }
                  }}
                  onContextMenu={(e) => handleTermPin(e, k)}
                >
                  {g.title}
                </span>
              );
            })}
          </div>
        )}

        <div className="nt-footer-hint">
          {pinned
            ? hasTerms
              ? 'Middle-click or 2-finger tap any underlined concept to pin side-by-side'
              : 'Pinned · Esc, ✕, or click outside to close'
            : 'Middle-click or 2-finger tap to pin'}
        </div>
      </div>

      {nested && nestedEntry && depth < 3 && (
        <FloatingCard
          content={{
            title: nestedEntry.title,
            description: nestedEntry.description,
            termKeys: nestedEntry.relatedTerms,
          }}
          anchorRect={nested.rect}
          pinned={nested.pinned}
          sideBySide={true}
          depth={depth + 1}
          onClose={() => setNested(null)}
          onMouseEnter={() => {
            if (closeNestedTimer.current) {
              window.clearTimeout(closeNestedTimer.current);
              closeNestedTimer.current = null;
            }
          }}
          onMouseLeave={scheduleCloseNested}
        />
      )}
    </>,
    document.body,
  );
}

interface NestedTooltipProps {
  content: TooltipContent;
  children: ReactNode;
  className?: string;
}

/**
 * Deliberate Cursor-Ring + Middle-Click / Two-Finger-Tap Pinnable Tooltip:
 * - Hovering shows ONLY a sleek 26×26px golden circular progress ring around the cursor for 750ms;
 *   the descriptor box stays hidden until the ring completes (never auto-pins on hover!).
 * - Moving away cancels the ring immediately and closes any unpinned tooltip with zero ghosting.
 * - Middle-click (mouse wheel press) OR two-finger trackpad tap (context menu) cancels the ring,
 *   opens the tooltip immediately, and pins it on screen until Esc / ✕ / outside click.
 */
export function NestedTooltip({ content, children, className }: NestedTooltipProps) {
  const hoverTooltipsEnabled = useHoverTooltipsEnabled();
  const triggerRef = useRef<HTMLSpanElement | null>(null);
  const ringRef = useRef<HTMLDivElement | null>(null);
  const cursorPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const hoveringTriggerRef = useRef(false);
  const hoveringCardRef = useRef(false);
  const pinnedRef = useRef(false);

  const [charging, setCharging] = useState(false);
  const [ringKey, setRingKey] = useState(0);
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [rect, setRect] = useState<DOMRect | null>(null);

  const chargeTimer = useRef<number | null>(null);
  const closeTimer = useRef<number | null>(null);

  pinnedRef.current = pinned;

  const clearTimers = useCallback(() => {
    if (chargeTimer.current !== null) {
      window.clearTimeout(chargeTimer.current);
      chargeTimer.current = null;
    }
    if (closeTimer.current !== null) {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  }, []);

  const closeAll = useCallback(() => {
    clearTimers();
    hoveringTriggerRef.current = false;
    hoveringCardRef.current = false;
    setCharging(false);
    setOpen(false);
    setPinned(false);
  }, [clearTimers]);

  const cancelChargingImmediate = useCallback(() => {
    if (chargeTimer.current !== null) {
      window.clearTimeout(chargeTimer.current);
      chargeTimer.current = null;
    }
    setCharging(false);
  }, []);

  useEffect(() => clearTimers, [clearTimers]);

  // If Hover Tooltips is switched OFF while charging or showing an unpinned tooltip, dismiss immediately
  useEffect(() => {
    if (!hoverTooltipsEnabled) {
      cancelChargingImmediate();
      if (!pinnedRef.current) {
        setOpen(false);
      }
    }
  }, [hoverTooltipsEnabled, cancelChargingImmediate]);

  // Position the cursor ring immediately on mount without waiting for a mousemove event
  useEffect(() => {
    if (!charging || !ringRef.current) return;
    const { x, y } = cursorPosRef.current;
    ringRef.current.style.transform = `translate3d(${x - 13}px, ${y - 13}px, 0)`;
  }, [charging, ringKey]);

  // Defensive guards so charging rings & unpinned tooltips NEVER stick open on fast moves/scrolls/blur
  useEffect(() => {
    if (!charging && (!open || pinned)) return;

    const onBlurOrScroll = () => {
      if (!pinnedRef.current) closeAll();
    };

    const onDocMove = (e: MouseEvent) => {
      if (pinnedRef.current) return;
      cursorPosRef.current = { x: e.clientX, y: e.clientY };
      if (ringRef.current) {
        ringRef.current.style.transform = `translate3d(${e.clientX - 13}px, ${e.clientY - 13}px, 0)`;
      }
      const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
      const inTrigger = Boolean(el && triggerRef.current?.contains(el));
      const inCard = Boolean(el && el.closest('[data-nt-card="true"]'));

      if (charging && !inTrigger) {
        hoveringTriggerRef.current = false;
        cancelChargingImmediate();
      } else if (open && !inTrigger && !inCard) {
        hoveringTriggerRef.current = false;
        hoveringCardRef.current = false;
        if (closeTimer.current === null) {
          closeTimer.current = window.setTimeout(() => {
            if (!pinnedRef.current && !hoveringTriggerRef.current && !hoveringCardRef.current) {
              setOpen(false);
            }
            closeTimer.current = null;
          }, 120);
        }
      }
    };

    window.addEventListener('blur', onBlurOrScroll);
    window.addEventListener('scroll', onBlurOrScroll, true);
    window.addEventListener('mousemove', onDocMove, { passive: true });
    return () => {
      window.removeEventListener('blur', onBlurOrScroll);
      window.removeEventListener('scroll', onBlurOrScroll, true);
      window.removeEventListener('mousemove', onDocMove);
    };
  }, [charging, open, pinned, closeAll, cancelChargingImmediate]);

  // Dismiss pinned tooltip on Escape or outside left-click
  useEffect(() => {
    if (!pinned) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeAll();
      }
    };

    const onMouseDown = (e: MouseEvent) => {
      if (e.button !== 0) return;
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (triggerRef.current?.contains(target)) return;
      if (target.closest('[data-nt-card="true"]')) return;
      closeAll();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('mousedown', onMouseDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('mousedown', onMouseDown);
    };
  }, [pinned, closeAll]);

  const pinNow = () => {
    clearTimers();
    setCharging(false);
    if (triggerRef.current) {
      setRect(triggerRef.current.getBoundingClientRect());
    }
    setOpen(true);
    setPinned(true);
  };

  const handleEnter = (e: ReactMouseEvent<HTMLSpanElement>) => {
    hoveringTriggerRef.current = true;
    cursorPosRef.current = { x: e.clientX, y: e.clientY };

    if (!hoverTooltipsEnabled) return;

    if (closeTimer.current !== null) {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }

    if (open || pinned) return;

    if (chargeTimer.current !== null) {
      window.clearTimeout(chargeTimer.current);
      chargeTimer.current = null;
    }

    setCharging(true);
    setRingKey((k) => k + 1);

    chargeTimer.current = window.setTimeout(() => {
      chargeTimer.current = null;
      setCharging(false);
      if (!hoveringTriggerRef.current || !triggerRef.current?.isConnected) return;
      setRect(triggerRef.current.getBoundingClientRect());
      setOpen(true);
    }, HOVER_DELAY_MS);
  };

  const handleMove = (e: ReactMouseEvent<HTMLSpanElement>) => {
    cursorPosRef.current = { x: e.clientX, y: e.clientY };
    if (ringRef.current) {
      ringRef.current.style.transform = `translate3d(${e.clientX - 13}px, ${e.clientY - 13}px, 0)`;
    }
  };

  const handleTriggerLeave = () => {
    hoveringTriggerRef.current = false;
    // Always cancel charging ring immediately on exit so descriptor never pops up late!
    cancelChargingImmediate();

    if (pinnedRef.current) return;
    if (!open) return;

    if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => {
      if (!pinnedRef.current && !hoveringTriggerRef.current && !hoveringCardRef.current) {
        setOpen(false);
      }
      closeTimer.current = null;
    }, 120);
  };

  const handleCardEnter = () => {
    hoveringCardRef.current = true;
    if (closeTimer.current !== null) {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  };

  const handleCardLeave = () => {
    hoveringCardRef.current = false;
    if (pinnedRef.current) return;
    if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => {
      if (!pinnedRef.current && !hoveringTriggerRef.current && !hoveringCardRef.current) {
        setOpen(false);
      }
      closeTimer.current = null;
    }, 100);
  };

  return (
    <span
      ref={triggerRef}
      className={`nt-trigger ${className ?? ''}`}
      onMouseEnter={handleEnter}
      onMouseMove={handleMove}
      onMouseLeave={handleTriggerLeave}
      onMouseDown={(e) => {
        if (e.button === 1) {
          e.preventDefault();
          e.stopPropagation();
          pinNow();
        } else if (e.button === 0) {
          cancelChargingImmediate();
        }
      }}
      onAuxClick={(e) => {
        if (e.button === 1) {
          e.preventDefault();
          e.stopPropagation();
        }
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        pinNow();
      }}
    >
      {children}

      {/* 26×26px Cursor Circular Progress Ring shown ONLY during the 750ms hover charge */}
      {charging &&
        !open &&
        createPortal(
          <div
            ref={ringRef}
            key={ringKey}
            className="nt-cursor-ring"
            aria-hidden="true"
            style={{
              transform: `translate3d(${cursorPosRef.current.x - 13}px, ${cursorPosRef.current.y - 13}px, 0)`,
            }}
          >
            <svg width={26} height={26} viewBox="0 0 26 26">
              <circle
                cx={13}
                cy={13}
                r={RING_RADIUS}
                fill="none"
                stroke="rgba(20, 13, 7, 0.56)"
                strokeWidth={2.7}
              />
              <circle
                cx={13}
                cy={13}
                r={RING_RADIUS}
                fill="none"
                stroke="rgba(236, 196, 105, 0.28)"
                strokeWidth={0.8}
              />
              <circle
                className="nt-cursor-ring-arc"
                cx={13}
                cy={13}
                r={RING_RADIUS}
                fill="none"
                stroke="#ecc469"
                strokeWidth={2.6}
                strokeLinecap="round"
                strokeDasharray={RING_CIRCUMFERENCE}
                strokeDashoffset={RING_CIRCUMFERENCE}
                transform="rotate(-90 13 13)"
              />
            </svg>
          </div>,
          document.body,
        )}

      {open && rect && (
        <FloatingCard
          content={content}
          anchorRect={rect}
          pinned={pinned}
          onClose={closeAll}
          onMouseEnter={handleCardEnter}
          onMouseLeave={handleCardLeave}
        />
      )}
    </span>
  );
}
