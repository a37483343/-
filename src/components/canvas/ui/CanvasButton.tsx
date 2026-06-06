import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { GlassButton } from '../../ui/GlassButton';
import { canvasClassNames } from './classNames';
import { canvasUiAttributes } from './designSystem';

export type CanvasControlVariant = 'default' | 'primary' | 'danger' | 'warning';

export interface CanvasButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  active?: boolean;
  variant?: CanvasControlVariant;
  icon?: ReactNode;
  label?: ReactNode;
  children?: ReactNode;
  iconClassName?: string;
  labelClassName?: string;
}

export function CanvasButton({
  active,
  variant = 'default',
  icon,
  label,
  children,
  className,
  iconClassName = 'canvas-ui-button__icon',
  labelClassName = 'canvas-ui-button__label',
  ...props
}: CanvasButtonProps) {
  const content = children ?? (
    <>
      {icon ? (
        <span className={iconClassName} aria-hidden="true">
          {icon}
        </span>
      ) : null}
      {label ? <span className={labelClassName}>{label}</span> : null}
    </>
  );

  return (
    <GlassButton
      {...canvasUiAttributes('button', { active, disabled: props.disabled, variant })}
      active={active}
      variant={variant}
      className={canvasClassNames('canvas-ui-button', className)}
      {...props}
    >
      {content}
    </GlassButton>
  );
}
