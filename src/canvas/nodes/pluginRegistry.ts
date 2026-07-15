import type { CanvasNodeType } from '../../types';
import { agentNodeModule } from './agent';
import { imageGeneratorNodeModule, imagePreviewNodeModule, imageResultNodeModule } from './image';
import { audioNodeModule } from './media';
import { metaInstructionNodeModule } from './meta';
import { modelCallNodeModule } from './model';
import {
  CANVAS_NODE_PLUGIN_MANIFEST_VERSION,
  canvasNodePluginManifest,
  getCanvasNodePluginManifestEntry,
  type CanvasNodePluginManifestEntry,
} from './pluginManifest';
import { promptNodeModule } from './prompt';
import { apiNodeModule } from './system';
import { mediaPromptNodeModule, textNodeModule, textOrganizeNodeModule } from './text';
import { scene3DNodeModule } from './scene3d';
import { shotblockNodeModule } from './shotblock';
import { directorNodeModule } from './director';
import type { CanvasNodeModule } from './types';
import { videoPreviewNodeModule } from './video';

export interface CanvasNodePlugin<TType extends CanvasNodeType = CanvasNodeType> {
  type: TType;
  module: CanvasNodeModule<TType>;
  manifest: CanvasNodePluginManifestEntry & { type: TType };
}

export const canvasNodeModules = {
  [promptNodeModule.type]: promptNodeModule,
  [metaInstructionNodeModule.type]: metaInstructionNodeModule,
  [modelCallNodeModule.type]: modelCallNodeModule,
  [textNodeModule.type]: textNodeModule,
  [textOrganizeNodeModule.type]: textOrganizeNodeModule,
  [mediaPromptNodeModule.type]: mediaPromptNodeModule,
  [apiNodeModule.type]: apiNodeModule,
  [imagePreviewNodeModule.type]: imagePreviewNodeModule,
  [scene3DNodeModule.type]: scene3DNodeModule,
  [shotblockNodeModule.type]: shotblockNodeModule,
  [directorNodeModule.type]: directorNodeModule,
  [imageResultNodeModule.type]: imageResultNodeModule,
  [imageGeneratorNodeModule.type]: imageGeneratorNodeModule,
  [videoPreviewNodeModule.type]: videoPreviewNodeModule,
  [audioNodeModule.type]: audioNodeModule,
  [agentNodeModule.type]: agentNodeModule,
} satisfies Record<CanvasNodeType, CanvasNodeModule>;

const canvasNodePluginManifestEntries = canvasNodePluginManifest.nodes.reduce((entries, entry) => {
  entries[entry.type] = entry;
  return entries;
}, {} as Record<CanvasNodeType, CanvasNodePluginManifestEntry>);

export const canvasNodePlugins = Object.fromEntries(
  Object.entries(canvasNodeModules).map(([type, module]) => [
    type,
    {
      type,
      module,
      manifest: canvasNodePluginManifestEntries[type as CanvasNodeType],
    },
  ]),
) as Record<CanvasNodeType, CanvasNodePlugin>;

export function getCanvasNodePlugin<TType extends CanvasNodeType>(type: TType): CanvasNodePlugin<TType> {
  return canvasNodePlugins[type] as CanvasNodePlugin<TType>;
}

export function getCanvasNodePlugins() {
  return canvasNodePlugins;
}

export function getCanvasNodeModule<TType extends CanvasNodeType>(type: TType): CanvasNodeModule<TType> {
  return getCanvasNodePlugin(type).module;
}

export function getCanvasNodeModules() {
  return canvasNodeModules;
}

export function getCanvasNodePluginEntry<TType extends CanvasNodeType>(type: TType) {
  return getCanvasNodePluginManifestEntry(type) as CanvasNodePluginManifestEntry & { type: TType };
}

export function getCanvasNodePluginEntries() {
  return canvasNodePluginManifest.nodes;
}

export function getCanvasNodeFallbackPluginEntries() {
  return canvasNodePluginManifest.nodes.filter((entry) => entry.viewStatus === 'card-fallback');
}

export function getCanvasNodeRegisteredViewPluginEntries() {
  return canvasNodePluginManifest.nodes.filter((entry) => entry.viewStatus === 'registered');
}

export function getCanvasNodeExecutablePluginEntries() {
  return canvasNodePluginManifest.nodes.filter((entry) => entry.capabilities.graphExecutor || entry.capabilities.inlineAction);
}

export function getCanvasNodePluginSummary() {
  const entries = canvasNodePluginManifest.nodes;
  return {
    version: CANVAS_NODE_PLUGIN_MANIFEST_VERSION,
    nodeCount: entries.length,
    registeredViewCount: getCanvasNodeRegisteredViewPluginEntries().length,
    cardFallbackViewCount: getCanvasNodeFallbackPluginEntries().length,
    graphExecutorCount: entries.filter((entry) => entry.capabilities.graphExecutor).length,
    inlineActionCount: entries.filter((entry) => entry.capabilities.inlineAction).length,
    plannedPlaceholderCount: entries.filter((entry) => entry.capabilities.planned).length,
  };
}
