import type { LabelHTMLAttributes, PointerEvent, ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { canvasClassNames } from './classNames';
import { canvasUiAttributes } from './designSystem';

export interface CanvasSelectShellOption {
  disabled?: boolean;
  label: ReactNode;
  value: string;
}

export interface CanvasSelectShellProps extends Omit<LabelHTMLAttributes<HTMLLabelElement>, 'children' | 'onChange'> {
  ariaLabel: string;
  displayValue: ReactNode;
  disabled?: boolean;
  icon?: ReactNode;
  onSelectPointerDown?: (event: PointerEvent<HTMLElement>) => void;
  onValueChange: (value: string) => void;
  options: readonly CanvasSelectShellOption[];
  selectName?: string;
  selectValue: string;
  valueClassName?: string;
}

export function CanvasSelectShell({
  ariaLabel,
  className,
  disabled,
  displayValue,
  icon,
  onSelectPointerDown,
  onValueChange,
  options,
  selectName,
  selectValue,
  valueClassName,
  ...props
}: CanvasSelectShellProps) {
  return (
    <label
      {...canvasUiAttributes('select-shell', { disabled })}
      className={canvasClassNames('canvas-ui-select-shell', className)}
      {...props}
    >
      {icon}
      <span className={canvasClassNames('canvas-ui-select-shell__value', 'generator-select-value', valueClassName)}>
        {displayValue}
      </span>
      <span className="canvas-ui-select-shell__chevron generator-select-chevron" aria-hidden="true">
        <ChevronDown size={14} />
      </span>
      <select
        name={selectName}
        value={selectValue}
        aria-label={ariaLabel}
        disabled={disabled}
        onPointerDown={(event) => onSelectPointerDown?.(event)}
        onChange={(event) => onValueChange(event.target.value)}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value} disabled={option.disabled}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}
