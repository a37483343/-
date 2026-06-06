import type { HTMLAttributes, ReactNode } from 'react';
import { canvasClassNames } from './classNames';
import { canvasUiAttributes } from './designSystem';

export interface CanvasEmptyStateProps extends Omit<HTMLAttributes<HTMLDivElement>, 'title'> {
  icon?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
}

export function CanvasEmptyState({
  icon,
  title,
  description,
  actions,
  className,
  ...props
}: CanvasEmptyStateProps) {
  return (
    <div
      {...canvasUiAttributes('empty-state')}
      className={canvasClassNames('canvas-ui-empty-state', className)}
      {...props}
    >
      {icon ? <span className="canvas-ui-empty-state__icon">{icon}</span> : null}
      <strong>{title}</strong>
      {description ? <span>{description}</span> : null}
      {actions ? <div className="canvas-ui-empty-state__actions">{actions}</div> : null}
    </div>
  );
}
