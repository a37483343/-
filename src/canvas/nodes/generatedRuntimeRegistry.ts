// Generated from nodePluginManifest.json by scripts/generate-canvas-node-registries.mjs.
// Do not edit by hand.
import type { CanvasNodeType } from '../../types';
import { promptNodeModule } from './prompt/promptNodeModule';
import { metaInstructionNodeModule } from './meta/metaInstructionNodeModule';
import { modelCallNodeModule } from './model/modelCallNodeModule';
import { imageResultNodeModule } from './image/imageResultNodeModule';
import { textOrganizeNodeModule } from './text/textOrganizeNodeModule';
import { mediaPromptNodeModule } from './text/mediaPromptNodeModule';
import { apiNodeModule } from './system/apiNodeModule';
import { textNodeModule } from './text/textNodeModule';
import { imagePreviewNodeModule } from './image/imagePreviewNodeModule';
import { smartLayerNodeModule } from './image/smartLayerNodeModule';
import { shotblockNodeModule } from './shotblock/shotblockNodeModule';
import { videoPreviewNodeModule } from './video/videoPreviewNodeModule';
import { audioNodeModule } from './media/audioNodeModule';
import { agentNodeModule } from './agent/agentNodeModule';
import { imageGeneratorNodeModule } from './image/imageGeneratorNodeModule';
import type { CanvasNodeModule } from './types';

export const generatedCanvasNodeModules = {
  [promptNodeModule.type]: promptNodeModule,
  [metaInstructionNodeModule.type]: metaInstructionNodeModule,
  [modelCallNodeModule.type]: modelCallNodeModule,
  [imageResultNodeModule.type]: imageResultNodeModule,
  [textOrganizeNodeModule.type]: textOrganizeNodeModule,
  [mediaPromptNodeModule.type]: mediaPromptNodeModule,
  [apiNodeModule.type]: apiNodeModule,
  [textNodeModule.type]: textNodeModule,
  [imagePreviewNodeModule.type]: imagePreviewNodeModule,
  [smartLayerNodeModule.type]: smartLayerNodeModule,
  [shotblockNodeModule.type]: shotblockNodeModule,
  [videoPreviewNodeModule.type]: videoPreviewNodeModule,
  [audioNodeModule.type]: audioNodeModule,
  [agentNodeModule.type]: agentNodeModule,
  [imageGeneratorNodeModule.type]: imageGeneratorNodeModule,
} satisfies Record<CanvasNodeType, CanvasNodeModule>;
