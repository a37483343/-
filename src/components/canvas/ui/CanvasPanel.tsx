import type { HTMLAttributes, ReactNode } from 'react';
import { GlassPanel } from '../../ui/GlassPanel';
import { canvasClassNames } from './classNames';
import { canvasUiAttributes } from './designSystem';

export interface CanvasPanelProps extends HTMLAttributes<HTMLDivElement> {
  active?: boolean;
  children: ReactNode;
}

export function CanvasPanel({ active, className, children, ...props }: CanvasPanelProps) {
  return (
    <GlassPanel
      {...canvasUiAttributes('panel', { active })}
      active={active}
      className={canvasClassNames('canvas-ui-panel', className)}
      {...props}
    >
      {children}
    </GlassPanel>
  );
}
