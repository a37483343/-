import type { MoveScaleDraftPreview } from '../layers/CanvasAnnotationLayer';
import type { MoveScaleDrag } from './workflowCanvasAnnotationCommandTypes';

export function moveScaleDraftPreviewForDrag(moveScaleDrag: MoveScaleDrag | null): MoveScaleDraftPreview | null {
  if (!moveScaleDrag || moveScaleDrag.kind !== 'select') {
    return null;
  }
  return {
    nodeId: moveScaleDrag.nodeId,
    imageRect: moveScaleDrag.imageRect,
    start: moveScaleDrag.start,
    end: moveScaleDrag.end,
  };
}
