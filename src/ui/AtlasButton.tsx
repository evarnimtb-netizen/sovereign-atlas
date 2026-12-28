import { forwardRef, type ButtonHTMLAttributes } from 'react';

export type AtlasButtonVariant = 'primary' | 'secondary' | 'ghost' | 'icon' | 'danger';
export type AtlasButtonSize = 'sm' | 'md' | 'lg';

export interface AtlasButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: AtlasButtonVariant;
  size?: AtlasButtonSize;
  active?: boolean;
}

/**
 * Single unified button used across all panels. Styling lives entirely in atlas.css
 * (`.atlas-btn` + variant/size modifiers) so it adapts to all 5 era skins.
 */
export const AtlasButton = forwardRef<HTMLButtonElement, AtlasButtonProps>(function AtlasButton(
  { variant = 'secondary', size = 'md', active = false, className, type = 'button', ...rest },
  ref,
) {
  const cls = [
    'atlas-btn',
    `atlas-btn-${variant}`,
    `atlas-btn-${size}`,
    active ? 'is-active' : '',
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ');
  return <button ref={ref} type={type} className={cls} {...rest} />;
});
