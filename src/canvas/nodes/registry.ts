import type {
  CanvasNodeData,
  CanvasNodeDefinition,
  CanvasNodeType,
  CanvasRunContext,
  CanvasRunResult,
} from '../../types';
import { getCanvasNodeModules } from './pluginRegistry';

export type CanvasNodeExecutor = (
  node: CanvasNodeData,
  context: CanvasRunContext,
) => Promise<CanvasRunResult>;

export interface CanvasNodeRegistryExecutors {
  runAgent: CanvasNodeExecutor;
  runGenerator: CanvasNodeExecutor;
  runMetaInstruction: CanvasNodeExecutor;
  runVideo: CanvasNodeExecutor;
}

export function createCanvasNodeDefinitions(executors: CanvasNodeRegistryExecutors) {
  const executorByType: Partial<Record<CanvasNodeType, CanvasNodeExecutor>> = {
    agent: executors.runAgent,
    'ecommerce-poster': executors.runMetaInstruction,
    generator: executors.runGenerator,
    'model-call': executors.runGenerator,
    video: executors.runVideo,
  };
  return Object.fromEntries(
    Object.values(getCanvasNodeModules()).map((module) => {
      const executor = executorByType[module.type];
      return [
        module.type,
        executor
          ? { ...module.definition, executor }
          : module.definition,
      ];
    }),
  ) as Record<CanvasNodeType, CanvasNodeDefinition>;
}
