import { memo } from 'react';
import type { CanvasSnapGuide } from '../../hooks/useCanvasInteractionLayer';

interface SelectionLayerProps {
  registerSelectionBoxElement: (element: HTMLDivElement | null) => void;
  registerSnapGuideElement: (axis: CanvasSnapGuide['axis'], element: HTMLDivElement | null) => void;
}

export const WorldSelectionLayer = memo(function WorldSelectionLayer({
  registerSnapGuideElement,
}: Pick<SelectionLayerProps, 'registerSnapGuideElement'>) {
  return (
    <>
      <div
        ref={(element) => registerSnapGuideElement('vertical', element)}
        className="canvas-snap-guide canvas-snap-guide--vertical"
        style={{ display: 'none' }}
      />
      <div
        ref={(element) => registerSnapGuideElement('horizontal', element)}
        className="canvas-snap-guide canvas-snap-guide--horizontal"
        style={{ display: 'none' }}
      />
    </>
  );
});

export const SelectionLayer = memo(function SelectionLayer({
  registerSelectionBoxElement,
}: Pick<SelectionLayerProps, 'registerSelectionBoxElement'>) {
  return <div ref={registerSelectionBoxElement} className="canvas-selection-box" style={{ display: 'none' }} />;
});
