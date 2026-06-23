import { isMetaInstructionNodeType } from '../../metaInstructionKinds';
import { previewAssetIdsForNode } from '../image-preview/imagePreviewState';
import type {
  CanvasImagePreviewSourceState,
  CanvasMetaInstructionBranch,
  CanvasNodeData,
} from '../../../types';

export function isNodeRunning(status: CanvasNodeData['status']) {
  return status === 'running' || status === 'generating';
}

export function isNodeError(status: CanvasNodeData['status']) {
  return status === 'error' || status === 'failed';
}

export function canvasRunErrorMessage(error: unknown, fallback = '图片生成失败') {
  if (error instanceof Error) {
    return error.message || error.name || fallback;
  }
  if (typeof error === 'string' && error.trim()) {
    return error.trim();
  }
  return fallback;
}

export function expectedImageOutputCountForNode(node: CanvasNodeData) {
  return Math.max(
    1,
    node.metaInstructionState?.branchCount ?? 0,
    node.generationConfig?.count ?? 0,
  );
}

function nonEmptyUniqueMessages(messages: Array<string | undefined>) {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const message of messages) {
    const value = message?.trim();
    if (!value || seen.has(value)) {
      continue;
    }
    seen.add(value);
    result.push(value);
  }
  return result;
}

export function metaInstructionBranchFailureMessages(branches: CanvasMetaInstructionBranch[]) {
  return nonEmptyUniqueMessages(branches
    .filter((branch) => branch.status === 'error')
    .map((branch, index) => {
      const detail = branch.error?.trim();
      if (detail && branch.title) {
        return `${branch.title}: ${detail}`;
      }
      return detail || `${branch.title || `分支 ${index + 1}`} 生成失败`;
    }));
}

export function imagePreviewSourceStateForNode(node: CanvasNodeData): CanvasImagePreviewSourceState {
  const assetIds = previewAssetIdsForNode(node);
  const metaState = isMetaInstructionNodeType(node.type) ? node.metaInstructionState : undefined;
  const branches = metaState?.branches ?? [];
  const completedCount = assetIds.length;
  const branchFailedCount = branches.filter((branch) => branch.status === 'error').length;
  const runningCount = branches.filter((branch) => branch.status === 'running').length;
  const queuedCount = branches.filter((branch) => branch.status === 'queued').length;
  const expectedCount = Math.max(
    1,
    completedCount,
    branches.length,
    metaState?.branchCount ?? 0,
    node.generationConfig?.count ?? 0,
  );
  const failedCount = Math.max(
    branchFailedCount,
    isNodeError(node.status) && completedCount < expectedCount ? expectedCount - completedCount : 0,
  );
  const resolvedCount = completedCount + failedCount;
  const status = metaState?.status ?? node.status;
  const isRunning = resolvedCount < expectedCount && (
    isNodeRunning(node.status) ||
    status === 'planning' ||
    status === 'generating' ||
    runningCount > 0 ||
    queuedCount > 0
  );
  const failedMessages = nonEmptyUniqueMessages([
    ...metaInstructionBranchFailureMessages(branches),
    node.error,
  ]);

  return {
    sourceNodeId: node.id,
    sourceTitle: node.title,
    status,
    expectedCount,
    completedCount,
    failedCount,
    runningCount,
    queuedCount,
    isRunning,
    hasError: isNodeError(node.status) || status === 'error' || failedCount > 0,
    aspectRatio: metaState?.settings?.aspectRatio ?? node.generationConfig?.aspectRatio ?? node.displayAspectRatio,
    error: failedMessages[0],
    failedMessages: failedMessages.length ? failedMessages : undefined,
  };
}

export function mergeImagePreviewSourceStates(
  current: CanvasImagePreviewSourceState | undefined,
  next: CanvasImagePreviewSourceState,
): CanvasImagePreviewSourceState {
  if (!current) {
    return next;
  }
  const isRunning = current.isRunning || next.isRunning;
  const hasError = current.hasError || next.hasError;
  const failedMessages = nonEmptyUniqueMessages([
    ...(current.failedMessages ?? []),
    ...(next.failedMessages ?? []),
    current.error,
    next.error,
  ]);
  return {
    sourceNodeId: current.sourceNodeId === next.sourceNodeId ? current.sourceNodeId : 'multiple',
    sourceTitle: current.sourceNodeId === next.sourceNodeId ? current.sourceTitle : '多来源生成结果',
    status: isRunning ? 'generating' : hasError ? 'error' : next.status,
    expectedCount: current.expectedCount + next.expectedCount,
    completedCount: current.completedCount + next.completedCount,
    failedCount: current.failedCount + next.failedCount,
    runningCount: current.runningCount + next.runningCount,
    queuedCount: current.queuedCount + next.queuedCount,
    isRunning,
    hasError,
    aspectRatio: current.aspectRatio === next.aspectRatio ? current.aspectRatio : undefined,
    error: failedMessages[0],
    failedMessages: failedMessages.length ? failedMessages : undefined,
  };
}

export function isModelCallNode(node: CanvasNodeData) {
  return node.type === 'model-call' || node.type === 'generator';
}

export function isImageGeneratorNode(node: CanvasNodeData) {
  return isModelCallNode(node) && node.generationConfig?.mode === 'image';
}

export function isVideoGeneratorNode(node: CanvasNodeData) {
  return node.type === 'video' || (isModelCallNode(node) && node.generationConfig?.mode === 'video');
}

export function isGeneratorInputNode(node: CanvasNodeData) {
  return isModelCallNode(node) || node.type === 'video';
}

export function isCodexImageGeneratorNode(node: CanvasNodeData) {
  return isImageGeneratorNode(node) && node.generationConfig?.providerId === 'codex-sidecar';
}
