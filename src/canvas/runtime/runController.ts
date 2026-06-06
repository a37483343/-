import type { CanvasNodeData } from '../../types';
import { isImageGeneratorNode, isNodeRunning } from '../features/execution/nodeRunState';
import type { CanvasNodeRunResult } from './nodeRuntimeResult';

export const CANVAS_MANUAL_STOP_ERROR = '已手动停止。';

export function selectCanvasNodesByIds(nodes: CanvasNodeData[], nodeIds: readonly string[]) {
  const selectedIdSet = new Set(nodeIds);
  return nodes.filter((node) => selectedIdSet.has(node.id));
}

export function selectImageGeneratorNodes(nodes: CanvasNodeData[], nodeIds?: readonly string[]) {
  const candidates = nodeIds ? selectCanvasNodesByIds(nodes, nodeIds) : nodes;
  return candidates.filter(isImageGeneratorNode);
}

export function selectRunnableImageGeneratorNodes(nodes: CanvasNodeData[], nodeIds?: readonly string[]) {
  return selectImageGeneratorNodes(nodes, nodeIds).filter((node) => !isNodeRunning(node.status));
}

export function countCanvasBatchRunFailures(results: Array<PromiseSettledResult<CanvasNodeRunResult>>) {
  return results.reduce((count, result) => (
    result.status === 'rejected' || (result.status === 'fulfilled' && !result.value.ok)
      ? count + 1
      : count
  ), 0);
}

export function createCanvasManualStopPatch(
  node: CanvasNodeData,
  stoppedAt = new Date().toISOString(),
): Partial<CanvasNodeData> {
  const metaInstructionState = node.metaInstructionState
    ? {
        ...node.metaInstructionState,
        status: 'error' as const,
        endedAt: stoppedAt,
        branches: node.metaInstructionState.branches.map((branch) => (
          branch.status === 'running' || branch.status === 'queued'
            ? {
                ...branch,
                status: 'error' as const,
                error: CANVAS_MANUAL_STOP_ERROR,
                endedAt: stoppedAt,
              }
            : branch
        )),
      }
    : undefined;

  return {
    status: 'error',
    error: CANVAS_MANUAL_STOP_ERROR,
    ...(metaInstructionState ? { metaInstructionState } : {}),
  };
}
