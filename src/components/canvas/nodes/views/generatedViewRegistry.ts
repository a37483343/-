// Generated from nodePluginManifest.json by scripts/generate-canvas-node-registries.mjs.
// Do not edit by hand.
import type { CanvasNodeType } from '../../../../types';
import { promptNodeView, textNodeView } from './text/TextNodeView';
import { modelCallNodeView, imageResultNodeView, imagePreviewNodeView, imageGeneratorNodeView } from './image/ImageNodeViews';
import { scene3DNodeView } from './scene3d/LazyScene3DNodeView';
import { shotblockNodeView } from './shotblock/ShotblockNodeView';
import { videoPreviewNodeView } from './video/VideoNodeViews';
import { agentNodeView } from './agent/AgentNodeView';
import type { CanvasNodeViewModule } from './types';

export const generatedCanvasNodeViews = {
  [promptNodeView.type]: promptNodeView,
  [modelCallNodeView.type]: modelCallNodeView,
  [imageResultNodeView.type]: imageResultNodeView,
  [textNodeView.type]: textNodeView,
  [imagePreviewNodeView.type]: imagePreviewNodeView,
  [scene3DNodeView.type]: scene3DNodeView,
  [shotblockNodeView.type]: shotblockNodeView,
  [videoPreviewNodeView.type]: videoPreviewNodeView,
  [agentNodeView.type]: agentNodeView,
  [imageGeneratorNodeView.type]: imageGeneratorNodeView,
} satisfies Partial<Record<CanvasNodeType, CanvasNodeViewModule>>;
