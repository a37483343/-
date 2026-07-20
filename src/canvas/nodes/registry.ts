import type {
  CanvasNodeData,
  CanvasNodeDefinition,
  CanvasNodeType,
  CanvasRunContext,
  CanvasRunResult,
} from '../../types';
import type { CanvasNodePluginExecutorKey } from './pluginManifest';
import { getCanvasNodeModules, getCanvasNodePluginEntry } from './pluginRegistry';

export type CanvasNodeExecutor = (
  node: CanvasNodeData,
  context: CanvasRunContext,
) => Promise<CanvasRunResult>;

export interface CanvasNodeRegistryExecutors {
  runAgent: CanvasNodeExecutor;
  runGenerator: CanvasNodeExecutor;
  runMetaInstruction: CanvasNodeExecutor;
  runSmartLayer: CanvasNodeExecutor;
  runVideo: CanvasNodeExecutor;
}

export function createCanvasNodeDefinitions(executors: CanvasNodeRegistryExecutors) {
  const executorByKey: Record<CanvasNodePluginExecutorKey, CanvasNodeExecutor> = {
    agent: executors.runAgent,
    generator: executors.runGenerator,
    'meta-instruction': executors.runMetaInstruction,
    'smart-layer': executors.runSmartLayer,
    video: executors.runVideo,
  };
  return Object.fromEntries(
    Object.values(getCanvasNodeModules()).map((module) => {
      const executorKey = getCanvasNodePluginEntry(module.type).executorKey;
      const executor = executorKey ? executorByKey[executorKey] : undefined;
      return [
        module.type,
        executor
          ? { ...module.definition, executor }
          : module.definition,
      ];
    }),
  ) as Record<CanvasNodeType, CanvasNodeDefinition>;
}
