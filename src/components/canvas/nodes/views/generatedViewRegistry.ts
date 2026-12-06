// Generated from nodePluginManifest.json by scripts/generate-canvas-node-registries.mjs.
// Do not edit by hand.
import type { CanvasNodeType } from '../../../../types';
import { promptNodeView, textNodeView } from './text/TextNodeView';
import { modelCallNodeView, imageResultNodeView, imagePreviewNodeView, imageGeneratorNodeView } from './image/ImageNodeViews';
import { videoPreviewNodeView } from './video/VideoNodeViews';
import { agentNodeView } from './agent/AgentNodeView';
import { loopNodeView } from './loop/LoopNodeView';
import type { CanvasNodeViewModule } from './types';

export const generatedCanvasNodeViews = {
  [promptNodeView.type]: promptNodeView,
  [modelCallNodeView.type]: modelCallNodeView,
  [imageResultNodeView.type]: imageResultNodeView,
  [textNodeView.type]: textNodeView,
  [imagePreviewNodeView.type]: imagePreviewNodeView,
  [videoPreviewNodeView.type]: videoPreviewNodeView,
  [agentNodeView.type]: agentNodeView,
  [imageGeneratorNodeView.type]: imageGeneratorNodeView,
  [loopNodeView.type]: loopNodeView,
} satisfies Partial<Record<CanvasNodeType, CanvasNodeViewModule>>;
