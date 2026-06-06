import type { HTMLAttributes, ReactNode } from 'react';
import { canvasClassNames } from './classNames';
import type { CanvasControlVariant } from './CanvasButton';
import { canvasUiAttributes } from './designSystem';

export interface CanvasBadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: CanvasControlVariant | 'success' | 'muted';
  children: ReactNode;
}

export function CanvasBadge({ variant = 'default', className, children, ...props }: CanvasBadgeProps) {
  return (
    <span
      {...canvasUiAttributes('badge', { variant })}
      className={canvasClassNames(
        'canvas-ui-badge',
        variant !== 'default' ? `canvas-ui-badge--${variant}` : '',
        className,
      )}
      {...props}
    >
      {children}
    </span>
  );
}
