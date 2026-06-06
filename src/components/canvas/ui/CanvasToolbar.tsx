import type { HTMLAttributes, ReactNode } from 'react';
import { canvasClassNames } from './classNames';
import { canvasUiAttributes } from './designSystem';

export interface CanvasToolbarProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
}

export function CanvasToolbar({ className, children, role = 'toolbar', ...props }: CanvasToolbarProps) {
  return (
    <div
      {...canvasUiAttributes('toolbar')}
      className={canvasClassNames('canvas-ui-toolbar', className)}
      role={role}
      {...props}
    >
      {children}
    </div>
  );
}
