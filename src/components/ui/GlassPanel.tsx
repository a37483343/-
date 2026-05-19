import type { HTMLAttributes, ReactNode } from 'react';
import { useRef } from 'react';
import { usePointerGlow } from '../../hooks/usePointerGlow';

interface GlassPanelProps extends HTMLAttributes<HTMLDivElement> {
  active?: boolean;
  children: ReactNode;
}

export function GlassPanel({ active, className = '', children, ...props }: GlassPanelProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  usePointerGlow(ref);

  return (
    <div ref={ref} className={`glass-panel ${active ? 'is-active' : ''} ${className}`.trim()} {...props}>
      {children}
    </div>
  );
}
