import { useEffect, useState, type RefObject } from 'react';
import type { StageViewportSize } from '../../../canvas/features/image-refine';

export function useImageEditStageViewportSize(stageViewportRef: RefObject<HTMLDivElement | null>) {
  const [stageViewportSize, setStageViewportSize] = useState<StageViewportSize>({ width: 0, height: 0 });

  useEffect(() => {
    const element = stageViewportRef.current;
    if (!element) {
      return undefined;
    }
    const observedElement = element;

    function updateViewportSize() {
      const rect = observedElement.getBoundingClientRect();
      setStageViewportSize((current) => {
        const width = Math.max(0, Math.floor(rect.width));
        const height = Math.max(0, Math.floor(rect.height));
        return current.width === width && current.height === height
          ? current
          : { width, height };
      });
    }

    updateViewportSize();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', updateViewportSize);
      return () => window.removeEventListener('resize', updateViewportSize);
    }

    const observer = new ResizeObserver(updateViewportSize);
    observer.observe(observedElement);
    return () => observer.disconnect();
  }, [stageViewportRef]);

  return stageViewportSize;
}
