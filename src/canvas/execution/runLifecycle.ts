import type { CanvasNodeData } from '../../types';
import { useToastStore } from '../../store/toastStore';
import { useWorkflowStore } from '../../store/workflowStore';
import {
  createCanvasNodeFailurePatch,
  createCanvasNodeSuccessPatch,
  createCanvasRunFailure,
  mergeCanvasGenerationHistory,
  type CanvasNodeRunResult,
} from '../runtime';

export function failCanvasRunNode(nodeId: string, error: string): CanvasNodeRunResult {
  useWorkflowStore.getState().updateCanvasNode(nodeId, createCanvasNodeFailurePatch(error), { undo: false });
  useToastStore.getState().pushToast({ tone: 'error', title: '运行失败', detail: error });
  return createCanvasRunFailure(error);
}

export function commitCanvasNodeRunSuccess(
  nodeId: string,
  result: CanvasNodeRunResult,
  fallbackNode: CanvasNodeData,
) {
  const latestNode = useWorkflowStore.getState().canvasNodes.find((item) => item.id === nodeId) ?? fallbackNode;
  useWorkflowStore.getState().updateCanvasNode(
    nodeId,
    createCanvasNodeSuccessPatch(result, latestNode),
    { undo: false },
  );
}

export function pushCanvasRunCompletionToast(result: CanvasNodeRunResult) {
  useToastStore.getState().pushToast({
    tone: 'success',
    title: '画布节点运行完成',
    detail: result.outputs?.imageAssetIds?.length
      ? `已生成 ${result.outputs.imageAssetIds.length} 张图片。`
      : undefined,
  });
}

export function commitMetaInstructionBranchRunResult(
  targetNodeId: string,
  result: CanvasNodeRunResult,
  fallbackNode: CanvasNodeData,
  nodeLabel: string,
) {
  const latestNode = useWorkflowStore.getState().canvasNodes.find((item) => item.id === targetNodeId) ?? fallbackNode;
  const generationHistory = mergeCanvasGenerationHistory(result, latestNode);
  const hasFailedBranches = Boolean(latestNode.metaInstructionState?.branches.some((branch) => branch.status === 'error'));

  useWorkflowStore.getState().updateCanvasNode(targetNodeId, {
    status: result.ok && !hasFailedBranches ? 'success' : 'error',
    error: result.ok && !hasFailedBranches ? undefined : result.error ?? '仍有分支图片生成失败。',
    textOutput: result.outputs?.textOutput ?? latestNode.textOutput,
    outputAssetIds: result.outputs?.imageAssetIds ?? latestNode.outputAssetIds,
    generationHistory,
  }, { undo: false });

  useToastStore.getState().pushToast({
    tone: result.ok && !hasFailedBranches ? 'success' : 'error',
    title: result.ok && !hasFailedBranches ? `${nodeLabel}图片分支已重新生成` : '重新生成完成，仍有失败分支',
    detail: result.error,
  });
}
