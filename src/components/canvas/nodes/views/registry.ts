import type { CanvasNodeType } from '../../../../types';
import { generatedCanvasNodeViews } from './generatedViewRegistry';
import type { CanvasNodeViewModule } from './types';

const canvasNodeViews: Partial<Record<CanvasNodeType, CanvasNodeViewModule>> = generatedCanvasNodeViews;

export function getCanvasNodeView(type: CanvasNodeType) {
  return canvasNodeViews[type];
}

export function getCanvasNodeViews() {
  return canvasNodeViews;
}
