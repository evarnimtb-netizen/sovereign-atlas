import { memo } from 'react';

export type ThresholdTone = 'auto' | 'pos' | 'warn' | 'neg' | 'brass' | 'info';

export interface ThresholdBarProps {
  /** Value between 0 and 100 (or 0..1 when `normalized` is true). */
  value: number;
  normalized?: boolean;
  /** Visual tier tick positions in percent (defaults to `[25, 50, 75]`). */
  thresholds?: readonly number[];
  tone?: ThresholdTone;
  height?: number;
  ariaLabel?: string;
  className?: string;
}

const DEFAULT_THRESHOLDS: readonly number[] = [25, 50, 75];

/**
 * Progress bar with crisp visual tier notches (`25% | 50% | 75%`) so thresholds
 * (e.g. Legitimacy bands, Control, Market Access, Supply) read instantaneously without text.
 */
export const ThresholdBar = memo(function ThresholdBar({
  value,
  normalized = false,
  thresholds = DEFAULT_THRESHOLDS,
  tone = 'auto',
  height,
  ariaLabel,
  className,
}: ThresholdBarProps) {
  const raw = Number.isFinite(value) ? (normalized ? value * 100 : value) : 0;
  const pct = Math.max(0, Math.min(100, raw));
  const resolvedTone =
    tone === 'auto'
      ? pct >= 70
        ? 'pos'
        : pct >= 45
          ? 'warn'
          : 'neg'
      : tone;

  return (
    <div
      className={['threshold-bar', className ?? ''].filter(Boolean).join(' ')}
      style={height !== undefined ? { height } : undefined}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(pct)}
      aria-label={ariaLabel}
    >
      <div
        className={`threshold-bar-fill threshold-tone-${resolvedTone}`}
        style={{ width: `${pct}%` }}
      />
      {thresholds.map((t) => (
        <span
          key={t}
          className="threshold-bar-tick"
          style={{ left: `${t}%` }}
          aria-hidden="true"
        />
      ))}
    </div>
  );
});
