import type { CanvasNodeType } from '../../../../types';
import { agentNodeView } from './agent';
import {
  imageGeneratorNodeView,
  imagePreviewNodeView,
  imageResultNodeView,
  modelCallNodeView,
} from './image';
import { scene3DNodeView } from './scene3d';
import { shotblockNodeView } from './shotblock';
import { promptNodeView, textNodeView } from './text';
import { videoPreviewNodeView } from './video';
import type { CanvasNodeViewModule } from './types';

const canvasNodeViews: Partial<Record<CanvasNodeType, CanvasNodeViewModule>> = {
  [agentNodeView.type]: agentNodeView,
  [imagePreviewNodeView.type]: imagePreviewNodeView,
  [scene3DNodeView.type]: scene3DNodeView,
  [shotblockNodeView.type]: shotblockNodeView,
  [imageResultNodeView.type]: imageResultNodeView,
  [imageGeneratorNodeView.type]: imageGeneratorNodeView,
  [modelCallNodeView.type]: modelCallNodeView,
  [promptNodeView.type]: promptNodeView,
  [textNodeView.type]: textNodeView,
  [videoPreviewNodeView.type]: videoPreviewNodeView,
};

export function getCanvasNodeView(type: CanvasNodeType) {
  return canvasNodeViews[type];
}

export function getCanvasNodeViews() {
  return canvasNodeViews;
}
