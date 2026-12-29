import { memo, type ReactNode } from 'react';
import { UiIcon, type UiIconName } from '../icons/index.tsx';

export type MetricTone = 'neutral' | 'pos' | 'neg' | 'warn' | 'brass' | 'info';

export interface MetricChipProps {
  icon?: UiIconName | ReactNode;
  label?: string;
  value: string | number;
  unit?: string;
  delta?: string;
  tone?: MetricTone;
  compact?: boolean;
  onClick?: () => void;
  title?: string;
  className?: string;
}

const TONE_CLS: Readonly<Record<MetricTone, string>> = {
  neutral: '',
  pos: 'metric-chip-pos',
  neg: 'metric-chip-neg',
  warn: 'metric-chip-warn',
  brass: 'metric-chip-brass',
  info: 'metric-chip-info',
};

/**
 * Unified icon + value + unit + optional delta/label chip.
 * Token-driven styling lives in `atlas.css` so it passes WCAG >= 4.5:1 across all 15 skin x atmosphere themes.
 */
export const MetricChip = memo(function MetricChip({
  icon,
  label,
  value,
  unit,
  delta,
  tone = 'neutral',
  compact = false,
  onClick,
  title,
  className,
}: MetricChipProps) {
  const cls = [
    'metric-chip',
    TONE_CLS[tone],
    compact ? 'metric-chip-compact' : '',
    onClick ? 'metric-chip-interactive' : '',
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ');

  const iconEl =
    typeof icon === 'string' ? (
      <UiIcon name={icon as UiIconName} size={compact ? 17 : 20} />
    ) : (
      icon
    );

  const inner = (
    <>
      {iconEl ? <span className="metric-chip-icon">{iconEl}</span> : null}
      {label ? <span className="metric-chip-label">{label}</span> : null}
      <span className="metric-chip-value num">
        {value}
        {unit ? <span className="metric-chip-unit">{unit}</span> : null}
      </span>
      {delta ? <span className="metric-chip-delta num">{delta}</span> : null}
    </>
  );

  if (onClick) {
    return (
      <button type="button" className={cls} onClick={onClick} title={title}>
        {inner}
      </button>
    );
  }

  return (
    <span className={cls} title={title}>
      {inner}
    </span>
  );
});
