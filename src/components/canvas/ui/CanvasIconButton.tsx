import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { CanvasButton, type CanvasControlVariant } from './CanvasButton';
import { canvasClassNames } from './classNames';
import { canvasUiAttributes } from './designSystem';

export interface CanvasIconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  active?: boolean;
  variant?: CanvasControlVariant;
  surface?: 'plain' | 'glass';
  children: ReactNode;
}

export function CanvasIconButton({
  active,
  variant = 'default',
  surface = 'plain',
  className,
  children,
  type = 'button',
  ...props
}: CanvasIconButtonProps) {
  const nextClassName = canvasClassNames('canvas-ui-icon-button', 'icon-button', className);

  if (surface === 'glass') {
    return (
      <CanvasButton
        data-canvas-ui="icon-button"
        active={active}
        variant={variant}
        className={nextClassName}
        type={type}
        {...props}
      >
        {children}
      </CanvasButton>
    );
  }

  return (
    <button
      {...canvasUiAttributes('icon-button', { active, disabled: props.disabled, variant })}
      className={nextClassName}
      type={type}
      {...props}
    >
      {children}
    </button>
  );
}
