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
  runLoop: CanvasNodeExecutor;
  runMetaInstruction: CanvasNodeExecutor;
  runVideo: CanvasNodeExecutor;
}

export function createCanvasNodeDefinitions(executors: CanvasNodeRegistryExecutors) {
  const executorByKey: Record<CanvasNodePluginExecutorKey, CanvasNodeExecutor> = {
    agent: executors.runAgent,
    generator: executors.runGenerator,
    loop: executors.runLoop,
    'meta-instruction': executors.runMetaInstruction,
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
