import { useCallback, type MutableRefObject } from 'react';
import {
  abortCanvasNodeRuns,
  countCanvasBatchRunFailures,
  createCanvasManualStopPatch,
  isCanvasRunAbortError,
  selectImageGeneratorNodes,
  selectRunnableImageGeneratorNodes,
} from '../runtime';
import { runCanvasNode } from '../execution/canvasRunner';
import {
  canvasRunErrorMessage,
  expectedImageOutputCountForNode,
  isModelCallNode,
  isNodeRunning,
} from '../features/execution/nodeRunState';
import { isMetaInstructionNodeType } from '../metaInstructionKinds';
import type { CanvasMutationOptions } from '../hooks/useCanvasCommands';
import type { ToastMessage } from '../../store/toastStore';
import type { CanvasNodeData } from '../../types';

type PushToast = (toast: Omit<ToastMessage, 'id'>) => void;
type RunCanvasNodeResult = Awaited<ReturnType<typeof runCanvasNode>>;

type UpdateCanvasNode = (
  id: string,
  patch: Partial<CanvasNodeData>,
  options?: CanvasMutationOptions,
) => void;

type CreateAutoImagePreviewNode = (
  sourceNode: CanvasNodeData,
  occupiedNodes: CanvasNodeData[],
) => CanvasNodeData | undefined;

type FinalizeAutoImagePreviewNode = (
  sourceNode: CanvasNodeData,
  previewNode: CanvasNodeData | undefined,
  result: RunCanvasNodeResult,
) => void | Promise<void>;

interface UseWorkflowCanvasExecutionCommandsOptions {
  nodes: CanvasNodeData[];
  selectedNode: CanvasNodeData | undefined;
  nodesRef: MutableRefObject<CanvasNodeData[]>;
  selectedCanvasNodeIdsRef: MutableRefObject<string[]>;
  selectedCanvasEdgeIdRef: MutableRefObject<string | undefined>;
  selectCanvasNode: (id: string | undefined, mode?: 'replace' | 'toggle' | 'add') => void;
  selectCanvasNodes: (ids: string[]) => void;
  selectCanvasEdge: (id?: string) => void;
  updateCanvasNode: UpdateCanvasNode;
  createAutoImagePreviewNode: CreateAutoImagePreviewNode;
  finalizeAutoImagePreviewNode: FinalizeAutoImagePreviewNode;
  metaInstructionDefaultImageConcurrency: number;
  pushToast: PushToast;
}

export function useWorkflowCanvasExecutionCommands({
  nodes,
  selectedNode,
  nodesRef,
  selectedCanvasNodeIdsRef,
  selectedCanvasEdgeIdRef,
  selectCanvasNode,
  selectCanvasNodes,
  selectCanvasEdge,
  updateCanvasNode,
  createAutoImagePreviewNode,
  finalizeAutoImagePreviewNode,
  metaInstructionDefaultImageConcurrency,
  pushToast,
}: UseWorkflowCanvasExecutionCommandsOptions) {
  const restoreCanvasSelection = useCallback((nodeIds: string[], edgeId?: string) => {
    if (edgeId) {
      selectCanvasEdge(edgeId);
      return;
    }
    if (nodeIds.length) {
      selectCanvasNodes(nodeIds);
      return;
    }
    selectCanvasNode(undefined);
  }, [selectCanvasEdge, selectCanvasNode, selectCanvasNodes]);

  const runCanvasNodeWithImagePreview = useCallback(async (
    sourceNode: CanvasNodeData,
    previewNode?: CanvasNodeData,
  ) => {
    try {
      const runningSourcePatch: Partial<CanvasNodeData> = {
        status: 'running',
        error: undefined,
      };
      if (isMetaInstructionNodeType(sourceNode.type)) {
        runningSourcePatch.metaInstructionState = {
          ...(sourceNode.metaInstructionState ?? {
            branchCount: sourceNode.generationConfig?.count ?? 5,
            concurrency: metaInstructionDefaultImageConcurrency,
            branches: [],
          }),
          status: sourceNode.metaInstructionState?.status === 'generating' ? 'generating' : 'planning',
          branchCount: expectedImageOutputCountForNode(sourceNode),
          branches: sourceNode.metaInstructionState?.branches ?? [],
          endedAt: undefined,
        };
      }
      updateCanvasNode(sourceNode.id, runningSourcePatch, { undo: false, persist: false });
      if (previewNode) {
        updateCanvasNode(previewNode.id, {
          status: 'running',
          error: undefined,
          displayAspectRatio: sourceNode.metaInstructionState?.settings?.aspectRatio ?? sourceNode.generationConfig?.aspectRatio,
          generationConfig: sourceNode.generationConfig ? { ...sourceNode.generationConfig } : previewNode.generationConfig,
        }, { undo: false, persist: false });
      }
      const result = await runCanvasNode(sourceNode.id);
      if (!isCanvasRunAbortError(result.error)) {
        await finalizeAutoImagePreviewNode(sourceNode, previewNode, result);
      }
      return result;
    } catch (error) {
      if (isCanvasRunAbortError(error)) {
        return { ok: false, error: error instanceof Error ? error.message : '已手动停止。' };
      }
      const message = canvasRunErrorMessage(error);
      updateCanvasNode(sourceNode.id, {
        status: 'error',
        error: message,
      });
      if (previewNode) {
        updateCanvasNode(previewNode.id, {
          status: 'error',
          error: message,
        });
      }
      pushToast({ tone: 'error', title: '图片生成失败', detail: message });
      return { ok: false, error: message };
    }
  }, [
    finalizeAutoImagePreviewNode,
    metaInstructionDefaultImageConcurrency,
    pushToast,
    updateCanvasNode,
  ]);

  const runImageGeneratorNodesBatch = useCallback(async (targetNodes: CanvasNodeData[]) => {
    const runnableNodes = selectRunnableImageGeneratorNodes(targetNodes);
    if (!runnableNodes.length) {
      pushToast({ tone: 'info', title: '没有可批量生成的图片节点' });
      return;
    }

    pushToast({
      tone: 'info',
      title: `开始批量生成 ${runnableNodes.length} 个图片节点`,
    });
    const previousNodeIds = selectedCanvasNodeIdsRef.current;
    const previousEdgeId = selectedCanvasEdgeIdRef.current;
    const createdPreviewNodes: CanvasNodeData[] = [];
    const results = await Promise.allSettled(runnableNodes.map((node) => {
      const previewNode = createAutoImagePreviewNode(node, [...nodesRef.current, ...createdPreviewNodes]);
      if (previewNode) {
        createdPreviewNodes.push(previewNode);
      }
      return runCanvasNodeWithImagePreview(node, previewNode);
    }));
    if (createdPreviewNodes.length) {
      restoreCanvasSelection(previousNodeIds, previousEdgeId);
    }
    const failedCount = countCanvasBatchRunFailures(results);

    pushToast({
      tone: failedCount ? 'error' : 'success',
      title: failedCount
        ? `批量生成完成，${failedCount} 个节点失败`
        : `批量生成完成，${runnableNodes.length} 个图片节点`,
    });
  }, [
    createAutoImagePreviewNode,
    nodesRef,
    pushToast,
    restoreCanvasSelection,
    runCanvasNodeWithImagePreview,
    selectedCanvasEdgeIdRef,
    selectedCanvasNodeIdsRef,
  ]);

  const generateForNode = useCallback(async (node: CanvasNodeData) => {
    const previousNodeIds = selectedCanvasNodeIdsRef.current;
    const previousEdgeId = selectedCanvasEdgeIdRef.current;
    const previewNode = createAutoImagePreviewNode(node, nodesRef.current);
    if (previewNode) {
      restoreCanvasSelection(previousNodeIds, previousEdgeId);
    }
    return runCanvasNodeWithImagePreview(node, previewNode);
  }, [
    createAutoImagePreviewNode,
    nodesRef,
    restoreCanvasSelection,
    runCanvasNodeWithImagePreview,
    selectedCanvasEdgeIdRef,
    selectedCanvasNodeIdsRef,
  ]);

  const runSelectedGeneratorNodes = useCallback(async (nodeIds = selectedCanvasNodeIdsRef.current) => {
    const targetNodes = selectImageGeneratorNodes(nodesRef.current, nodeIds);
    await runImageGeneratorNodesBatch(targetNodes);
  }, [nodesRef, runImageGeneratorNodesBatch, selectedCanvasNodeIdsRef]);

  const runSelectedNode = useCallback(async () => {
    const selectedImageGenerators = selectImageGeneratorNodes(nodesRef.current, selectedCanvasNodeIdsRef.current);
    if (selectedImageGenerators.length > 1) {
      await runImageGeneratorNodesBatch(selectedImageGenerators);
      return;
    }

    const node = selectedNode ?? nodes.find(isModelCallNode);
    if (!node) {
      pushToast({
        tone: 'error',
        title: '没有可运行节点',
        detail: '请先创建或选中模型调用节点。',
      });
      return;
    }
    await generateForNode(node);
  }, [
    generateForNode,
    nodes,
    nodesRef,
    pushToast,
    runImageGeneratorNodesBatch,
    selectedCanvasNodeIdsRef,
    selectedNode,
  ]);

  const stopRunningNodes = useCallback(() => {
    const running = nodes.filter((node) => isNodeRunning(node.status));
    abortCanvasNodeRuns(running.map((node) => node.id));
    running.forEach((node) => {
      updateCanvasNode(node.id, createCanvasManualStopPatch(node), { undo: false });
    });
    pushToast({
      tone: running.length ? 'error' : 'info',
      title: running.length ? '已停止运行节点' : '当前没有运行中的节点',
    });
  }, [nodes, pushToast, updateCanvasNode]);

  return {
    generateForNode,
    runCanvasNodeWithImagePreview,
    runSelectedGeneratorNodes,
    runSelectedNode,
    stopRunningNodes,
  };
}
