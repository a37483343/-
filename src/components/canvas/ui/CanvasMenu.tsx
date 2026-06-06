import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { CanvasPanel, type CanvasPanelProps } from './CanvasPanel';
import { canvasClassNames } from './classNames';
import type { CanvasControlVariant } from './CanvasButton';
import { canvasUiAttributes } from './designSystem';

export interface CanvasMenuProps extends CanvasPanelProps {
  children: ReactNode;
}

export function CanvasMenu({ className, children, ...props }: CanvasMenuProps) {
  return (
    <CanvasPanel data-canvas-ui="menu" className={canvasClassNames('canvas-menu', className)} {...props}>
      {children}
    </CanvasPanel>
  );
}

export interface CanvasMenuItemButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  active?: boolean;
  baseClassName?: string;
  variant?: CanvasControlVariant;
  children: ReactNode;
}

export function CanvasMenuItemButton({
  active,
  baseClassName = 'canvas-menu-item',
  variant = 'default',
  className,
  children,
  type = 'button',
  ...props
}: CanvasMenuItemButtonProps) {
  return (
    <button
      {...canvasUiAttributes('menu-item', { active, disabled: props.disabled, variant })}
      className={canvasClassNames(
        'canvas-ui-menu-item',
        baseClassName,
        variant !== 'default' ? `${baseClassName}--${variant}` : '',
        active ? 'is-active' : '',
        className,
      )}
      type={type}
      {...props}
    >
      {children}
    </button>
  );
}
