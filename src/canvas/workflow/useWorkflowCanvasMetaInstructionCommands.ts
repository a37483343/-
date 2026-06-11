import { useCallback, type MutableRefObject } from 'react';
import { appendPromptToNodes } from '../canvasCommands';
import {
  ECOMMERCE_POSTER_NODE_TYPE,
  isMetaInstructionNodeType,
  metaInstructionNodeLabel,
} from '../metaInstructionKinds';
import {
  createTextGenerationConfig,
  normalizeMetaInstructionBranchCount,
  normalizeMetaInstructionImageConcurrency,
  resolveMetaInstructionPlanningConfig,
  type MetaInstructionWriteOptions,
} from './workflowCanvasGenerationConfig';
import { canonicalOpenAIImageModel } from '../../services/llm/openaiImageModels';
import type { CanvasMutationOptions } from '../hooks/useCanvasCommands';
import type { ToastMessage } from '../../store/toastStore';
import type { ImageGenerationSize, ProviderConfig } from '../../services/llm';
import type {
  CanvasGenerationConfig,
  CanvasMetaInstructionState,
  CanvasNodeData,
  ImageProviderConfig,
} from '../../types';

type PushToast = (toast: Omit<ToastMessage, 'id'>) => void;

type UpdateCanvasNode = (
  id: string,
  patch: Partial<CanvasNodeData>,
  options?: CanvasMutationOptions,
) => void;

type CreateAutoImagePreviewNode = (
  sourceNode: CanvasNodeData,
  occupiedNodes: CanvasNodeData[],
) => CanvasNodeData | undefined;

type RunCanvasNodeWithImagePreview = (
  sourceNode: CanvasNodeData,
  previewNode?: CanvasNodeData,
) => Promise<unknown>;

interface UseWorkflowCanvasMetaInstructionCommandsOptions {
  nodes: CanvasNodeData[];
  nodesRef: MutableRefObject<CanvasNodeData[]>;
  selectedCanvasNodeIdsRef: MutableRefObject<string[]>;
  textProviders: ProviderConfig[];
  activeTextProviderId: string;
  imageProviders: ImageProviderConfig[];
  updateCanvasNode: UpdateCanvasNode;
  selectCanvasNodes: (ids: string[]) => void;
  createAutoImagePreviewNode: CreateAutoImagePreviewNode;
  runCanvasNodeWithImagePreview: RunCanvasNodeWithImagePreview;
  pushToast: PushToast;
}

function metaInstructionBranchCountFromText(instruction: string) {
  const labeledMatch = instruction.match(/(?:分支数量|生成数量|场景方向|方向数量|图片数量|生成)\s*[：:为是]?\s*(\d{1,2})/);
  const looseMatch = labeledMatch ?? instruction.match(/(\d{1,2})\s*(?:个|条|组|张)?\s*(?:分支|方向|场景|图片)/);
  const count = looseMatch ? Number(looseMatch[1]) : undefined;
  return normalizeMetaInstructionBranchCount(count);
}

function metaInstructionImageStateForNode(
  node: CanvasNodeData,
  imageProviders: ImageProviderConfig[],
  branchCount: number | undefined,
  imageProviderId: string | undefined,
  imageModel: string | undefined,
  imageAspectRatio?: CanvasGenerationConfig['aspectRatio'],
  imageSize?: ImageGenerationSize,
  imageConcurrency?: number,
): CanvasMetaInstructionState | undefined {
  if (!imageProviderId) {
    return undefined;
  }

  const provider = imageProviders.find((item) => item.id === imageProviderId);
  if (!provider) {
    return undefined;
  }

  return {
    status: 'idle',
    branchCount: branchCount ?? node.generationConfig?.count ?? 5,
    concurrency: normalizeMetaInstructionImageConcurrency(imageConcurrency),
    settings: {
      imageProviderId: provider.id,
      imageProviderLabel: provider.label,
      model: canonicalOpenAIImageModel(imageModel || provider.model),
      aspectRatio: imageAspectRatio ?? node.generationConfig?.aspectRatio ?? (node.type === ECOMMERCE_POSTER_NODE_TYPE ? '9:16' : '16:9'),
      imageSize: imageSize ?? node.generationConfig?.imageSize ?? '2K',
    },
    branches: [],
  };
}

export function useWorkflowCanvasMetaInstructionCommands({
  nodes,
  nodesRef,
  selectedCanvasNodeIdsRef,
  textProviders,
  activeTextProviderId,
  imageProviders,
  updateCanvasNode,
  selectCanvasNodes,
  createAutoImagePreviewNode,
  runCanvasNodeWithImagePreview,
  pushToast,
}: UseWorkflowCanvasMetaInstructionCommandsOptions) {
  const appendPromptToSelectedNodes = useCallback((instruction: string) => {
    const updatedCount = appendPromptToNodes({
      nodes,
      nodeIds: selectedCanvasNodeIdsRef.current,
      instruction,
      updateNode: updateCanvasNode,
    });
    if (!updatedCount) {
      pushToast({
        tone: 'error',
        title: '没有写入节点',
        detail: '请先选中可写入内容的画布节点，或确认内容没有重复。',
      });
      return 0;
    }
    pushToast({
      tone: 'success',
      title: '已追加提示词内容',
      detail: `${updatedCount} 个节点已更新。`,
    });
    return updatedCount;
  }, [nodes, pushToast, selectedCanvasNodeIdsRef, updateCanvasNode]);

  const writeToSelectedMetaInstructionNode = useCallback((
    instruction: string,
    options?: MetaInstructionWriteOptions,
  ) => {
    const cleanInstruction = instruction.trim();
    if (!cleanInstruction) {
      return { ok: false, message: '没有可写入电商海报通用节点的内容。' };
    }

    const initialSelectedNodeIds = selectedCanvasNodeIdsRef.current;
    const selectedIdSet = new Set(initialSelectedNodeIds);
    const targetNodes = nodesRef.current.filter((node) => selectedIdSet.has(node.id) && isMetaInstructionNodeType(node.type));
    if (!targetNodes.length) {
      pushToast({
        tone: 'error',
        title: '未选择电商海报通用节点',
        detail: '请先在画布中选择一个电商海报通用节点。',
      });
      return { ok: false, message: '请先在画布中选择一个电商海报通用节点。' };
    }
    const targetLabel = targetNodes.length === 1
      ? metaInstructionNodeLabel(targetNodes[0].type)
      : '电商海报通用节点';

    const branchCount = normalizeMetaInstructionBranchCount(options?.branchCount) ?? metaInstructionBranchCountFromText(cleanInstruction);
    const runTargets: CanvasNodeData[] = [];
    targetNodes.forEach((node) => {
      const selectedImageState = metaInstructionImageStateForNode(
        node,
        imageProviders,
        branchCount,
        options?.imageProviderId,
        options?.imageModel,
        options?.imageAspectRatio,
        options?.imageSize,
        options?.imageConcurrency,
      );
      const planningConfig = resolveMetaInstructionPlanningConfig(node, textProviders, activeTextProviderId);
      const baseGenerationConfig = node.generationConfig ?? createTextGenerationConfig(
        planningConfig.providerId,
        planningConfig.model,
      );
      const nextMetaInstructionState = selectedImageState
        ? {
            ...selectedImageState,
            status: options?.run ? 'planning' as const : selectedImageState.status,
            branches: [],
            endedAt: undefined,
          }
        : undefined;
      const nextGenerationConfig: CanvasGenerationConfig = {
        ...baseGenerationConfig,
        mode: 'text',
        providerId: planningConfig.providerId,
        model: planningConfig.model,
        ...(branchCount !== undefined ? { count: branchCount } : {}),
        ...(options?.imageAspectRatio ? { aspectRatio: options.imageAspectRatio } : {}),
        ...(options?.imageSize ? { imageSize: options.imageSize } : {}),
      };
      const nodePatch: Partial<CanvasNodeData> = {
        prompt: cleanInstruction,
        textOutput: undefined,
        outputAssetIds: [],
        generationHistory: [],
        metaInstructionState: nextMetaInstructionState,
        status: options?.run ? 'running' : 'idle',
        error: undefined,
        generationConfig: nextGenerationConfig,
      };
      const nextNode: CanvasNodeData = {
        ...node,
        ...nodePatch,
        status: nodePatch.status ?? node.status,
        metaInstructionState: nextMetaInstructionState,
        generationConfig: nextGenerationConfig,
      };

      updateCanvasNode(node.id, nodePatch);
      if (options?.run) {
        runTargets.push(nextNode);
      }
    });

    if (options?.run) {
      const createdPreviewNodes: CanvasNodeData[] = [];
      runTargets.forEach((node) => {
        const previewNode = createAutoImagePreviewNode(node, [...nodesRef.current, ...createdPreviewNodes]);
        if (previewNode) {
          createdPreviewNodes.push(previewNode);
        }
        window.setTimeout(() => {
          void runCanvasNodeWithImagePreview(node, previewNode);
        }, 0);
      });
      if (createdPreviewNodes.length) {
        selectCanvasNodes(initialSelectedNodeIds);
      }
      pushToast({
        tone: 'success',
        title: '已写入并开始生成',
        detail: `${targetNodes.length} 个${targetLabel}已启动。`,
      });
      return {
        ok: true,
        message: `已写入 ${targetNodes.length} 个${targetLabel}，并开始规划生成。`,
      };
    }

    pushToast({
      tone: 'success',
      title: `已写入${targetLabel}`,
      detail: `${targetNodes.length} 个节点已更新。`,
    });
    return {
      ok: true,
      message: `已写入 ${targetNodes.length} 个${targetLabel}。你可以检查内容后点击节点生成。`,
    };
  }, [
    activeTextProviderId,
    createAutoImagePreviewNode,
    imageProviders,
    nodesRef,
    pushToast,
    runCanvasNodeWithImagePreview,
    selectCanvasNodes,
    selectedCanvasNodeIdsRef,
    textProviders,
    updateCanvasNode,
  ]);

  return {
    appendPromptToSelectedNodes,
    writeToSelectedMetaInstructionNode,
  };
}
