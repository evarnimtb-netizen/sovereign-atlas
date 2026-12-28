import { memo } from 'react';

interface SparklineProps {
  data: readonly number[];
  baseline?: number;
  width?: number;
  height?: number;
  color?: string;
}

export const Sparkline = memo(function Sparkline({
  data,
  baseline,
  width = 58,
  height = 18,
  color,
}: SparklineProps) {
  if (!data || data.length < 2) {
    const y = height / 2;
    return (
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
        <line
          x1={2}
          y1={y}
          x2={width - 2}
          y2={y}
          stroke="rgba(74,53,36,0.28)"
          strokeWidth={1}
          strokeDasharray="2 2"
        />
      </svg>
    );
  }

  let min = data[0];
  let max = data[0];
  for (let i = 1; i < data.length; i++) {
    const v = data[i];
    if (v < min) min = v;
    if (v > max) max = v;
  }
  if (baseline !== undefined) {
    if (baseline < min) min = baseline;
    if (baseline > max) max = baseline;
  }
  const span = Math.max(max - min, 0.01);
  const pad = 2;
  const innerW = width - pad * 2;
  const innerH = height - pad * 2;

  const pts: string[] = [];
  for (let i = 0; i < data.length; i++) {
    const x = pad + (i / (data.length - 1)) * innerW;
    const y = pad + (1 - (data[i] - min) / span) * innerH;
    pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
  }

  const last = data[data.length - 1];
  const first = data[0];
  const stroke =
    color ?? (last > first * 1.01 ? '#8c241d' : last < first * 0.99 ? '#1f5937' : '#856022');

  const baseLineY =
    baseline !== undefined ? pad + (1 - (baseline - min) / span) * innerH : null;

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      {baseLineY !== null && (
        <line
          x1={pad}
          y1={baseLineY}
          x2={width - pad}
          y2={baseLineY}
          stroke="rgba(74,53,36,0.24)"
          strokeWidth={0.8}
          strokeDasharray="2 2"
        />
      )}
      <polyline
        fill="none"
        stroke={stroke}
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        points={pts.join(' ')}
      />
      <circle
        cx={width - pad}
        cy={pad + (1 - (last - min) / span) * innerH}
        r={1.9}
        fill={stroke}
      />
    </svg>
  );
});
