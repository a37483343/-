import type { HTMLAttributes, MutableRefObject, ReactNode, Ref } from 'react';
import { forwardRef, useCallback, useRef } from 'react';
import { usePointerGlow } from '../../hooks/usePointerGlow';

interface GlassPanelProps extends HTMLAttributes<HTMLDivElement> {
  active?: boolean;
  children: ReactNode;
}

function assignRef<T>(ref: Ref<T> | undefined, value: T | null) {
  if (!ref) {
    return;
  }
  if (typeof ref === 'function') {
    ref(value);
    return;
  }
  (ref as MutableRefObject<T | null>).current = value;
}

export const GlassPanel = forwardRef<HTMLDivElement, GlassPanelProps>(function GlassPanel(
  { active, className = '', children, ...props },
  forwardedRef,
) {
  const glowRef = useRef<HTMLDivElement | null>(null);
  usePointerGlow(glowRef);
  const setPanelRef = useCallback((node: HTMLDivElement | null) => {
    glowRef.current = node;
    assignRef(forwardedRef, node);
  }, [forwardedRef]);

  return (
    <div ref={setPanelRef} className={`glass-panel ${active ? 'is-active' : ''} ${className}`.trim()} {...props}>
      {children}
    </div>
  );
});
