import { memo } from 'react';

export interface PriceHeatBarProps {
  /** Relative price delta from base price in range [-0.75, +0.75]. */
  deltaRatio: number;
  /** Optional compact percentage label rendered beside the bar. */
  showLabel?: boolean;
  className?: string;
}

/**
 * Centered `-75% <- 0% -> +75%` Victoria-3 style market equilibrium heat bar.
 * Left half = cheap surplus (laurel green); right half = expensive shortage (ochre/oxblood).
 */
export const PriceHeatBar = memo(function PriceHeatBar({
  deltaRatio,
  showLabel = false,
  className,
}: PriceHeatBarProps) {
  const clamped = Math.max(-0.75, Math.min(0.75, Number.isFinite(deltaRatio) ? deltaRatio : 0));
  const pctFromCenter = (Math.abs(clamped) / 0.75) * 50;
  const isHigh = clamped > 0.02;
  const isLow = clamped < -0.02;
  const isSevere = clamped >= 0.25;
  const fillCls = isSevere
    ? 'price-heat-fill is-shortage'
    : isHigh
      ? 'price-heat-fill is-high'
      : isLow
        ? 'price-heat-fill is-surplus'
        : 'price-heat-fill is-even';
  const pctTxt = `${clamped >= 0 ? '+' : ''}${Math.round(clamped * 100)}%`;

  return (
    <div className={['price-heat-wrap', className ?? ''].filter(Boolean).join(' ')}>
      <div
        className="price-heat-bar"
        role="meter"
        aria-valuemin={-75}
        aria-valuemax={75}
        aria-valuenow={Math.round(clamped * 100)}
        aria-label={`Price delta ${pctTxt}`}
      >
        <span className="price-heat-center" aria-hidden="true" />
        <span
          className={fillCls}
          style={{
            left: clamped >= 0 ? '50%' : `${50 - pctFromCenter}%`,
            width: `${Math.max(2, pctFromCenter)}%`,
          }}
        />
      </div>
      {showLabel && (
        <span
          className={`price-heat-label num ${
            isSevere ? 'neg' : isHigh ? 'warn-txt' : isLow ? 'pos' : 'muted'
          }`}
        >
          {pctTxt}
        </span>
      )}
    </div>
  );
});
