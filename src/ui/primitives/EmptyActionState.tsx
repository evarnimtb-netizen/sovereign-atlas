import { memo, type ReactNode } from 'react';
import { AtlasButton } from '../AtlasButton.tsx';
import { UiIcon, type UiIconName } from '../icons/index.tsx';

export interface EmptyActionStateProps {
  icon?: UiIconName | ReactNode;
  title: string;
  hint?: string;
  actionLabel?: string;
  onAction?: () => void;
  className?: string;
}

/**
 * Clear, non-dead empty state: engraved icon + short plain-English guidance + single primary CTA.
 */
export const EmptyActionState = memo(function EmptyActionState({
  icon = 'info',
  title,
  hint,
  actionLabel,
  onAction,
  className,
}: EmptyActionStateProps) {
  const iconEl =
    typeof icon === 'string' ? <UiIcon name={icon as UiIconName} size={22} tone="brass" /> : icon;

  return (
    <div className={['empty-action-state', className ?? ''].filter(Boolean).join(' ')}>
      {iconEl ? <span className="empty-action-icon">{iconEl}</span> : null}
      <div className="empty-action-title">{title}</div>
      {hint ? <div className="empty-action-hint">{hint}</div> : null}
      {actionLabel && onAction ? (
        <AtlasButton variant="primary" size="sm" onClick={onAction}>
          {actionLabel}
        </AtlasButton>
      ) : null}
    </div>
  );
});
