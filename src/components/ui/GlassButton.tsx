import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { useRef } from 'react';
import { usePointerGlow } from '../../hooks/usePointerGlow';

interface GlassButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  active?: boolean;
  variant?: 'default' | 'primary' | 'danger' | 'warning';
  children: ReactNode;
}

export function GlassButton({
  active,
  variant = 'default',
  className = '',
  children,
  ...props
}: GlassButtonProps) {
  const ref = useRef<HTMLButtonElement | null>(null);
  usePointerGlow(ref);

  return (
    <button
      ref={ref}
      className={[
        'glass-button',
        variant !== 'default' ? `glass-button--${variant}` : '',
        active ? 'is-active' : '',
        className,
      ].filter(Boolean).join(' ')}
      type="button"
      {...props}
    >
      {children}
    </button>
  );
}
