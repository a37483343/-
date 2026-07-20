import manifest from './nodePluginManifest.json';
import type { CanvasNodeType } from '../../types';
import type { CanvasNodeModuleFamily } from './types';

export const CANVAS_NODE_PLUGIN_MANIFEST_VERSION = 'canvas-node-plugins-v2';

export type CanvasNodePluginViewStatus = 'registered' | 'card-fallback';
export type CanvasNodePluginExecution =
  | 'none'
  | 'planned-placeholder'
  | 'provider-backed'
  | 'ui-inline';
export type CanvasNodePluginExecutorKey =
  | 'agent'
  | 'generator'
  | 'meta-instruction'
  | 'smart-layer'
  | 'video';

export interface CanvasNodePluginManifestEntry {
  type: CanvasNodeType;
  family: CanvasNodeModuleFamily;
  runtimeModule: string;
  runtimeExport: string;
  viewStatus: CanvasNodePluginViewStatus;
  viewModule?: string;
  viewExport?: string;
  viewFallback?: {
    owner: string;
    reason: string;
  };
  execution: CanvasNodePluginExecution;
  executorKey?: CanvasNodePluginExecutorKey;
  capabilities: {
    graphExecutor: boolean;
    providerBacked: boolean;
    inlineAction: boolean;
    planned: boolean;
    passive: boolean;
    registeredView: boolean;
    cardFallbackView: boolean;
  };
}

export interface CanvasNodePluginManifest {
  version: typeof CANVAS_NODE_PLUGIN_MANIFEST_VERSION;
  nodes: CanvasNodePluginManifestEntry[];
}

export const canvasNodePluginManifest = manifest as CanvasNodePluginManifest;

export function getCanvasNodePluginManifestEntry(type: CanvasNodeType) {
  return canvasNodePluginManifest.nodes.find((entry) => entry.type === type);
}
