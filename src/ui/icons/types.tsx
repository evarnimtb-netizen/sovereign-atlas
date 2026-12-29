import type { ReactNode } from 'react';

export type IconTone = 'inherit' | 'pos' | 'neg' | 'warn' | 'brass' | 'info' | 'muted';

export interface BaseIconProps {
  size?: number;
  className?: string;
  title?: string;
  tone?: IconTone;
}

const TONE_CLASS: Readonly<Record<IconTone, string>> = {
  inherit: '',
  pos: 'icon-tone-pos',
  neg: 'icon-tone-neg',
  warn: 'icon-tone-warn',
  brass: 'icon-tone-brass',
  info: 'icon-tone-info',
  muted: 'icon-tone-muted',
};

export function SvgFrame({
  size = 18,
  className,
  title,
  tone = 'inherit',
  children,
}: BaseIconProps & { children: ReactNode }) {
  const cls = ['atlas-icon', TONE_CLASS[tone], className ?? ''].filter(Boolean).join(' ');
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.65}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cls}
      aria-hidden={title ? undefined : true}
      role={title ? 'img' : undefined}
    >
      {title ? <title>{title}</title> : null}
      {children}
    </svg>
  );
}
