import { useCallback, type ChangeEvent } from 'react';
import { createImageNodeFromAsset } from '../canvasCommands';
import { fileToAsset, isSupportedImageFile } from '../runtime/canvasImageFileAssets';
import { parseCanvasProjectImportFile } from '../features/import-export/canvasProjectImport';
import type { CanvasRect } from '../features/viewport/viewportGeometry';
import { OPENAI_IMAGE_DEFAULT_MODEL } from '../../services/llm/openaiImageModels';
import type { ToastMessage } from '../../store/toastStore';
import type {
  CanvasEdgeData,
  CanvasNodeData,
  CanvasNodeType,
  CanvasPoint,
  CanvasViewport,
  ImageProviderConfig,
} from '../../types';
import {
  createAssetId,
  saveImageAsset,
  type ImageAssetRecord,
} from '../../utils/assetRepository';
import type { GeneratedHistoryItem } from '../../utils/generatedHistoryStorage';
import { withImageFileExtension } from '../../utils/imageAssetNaming';
import {
  DROPPED_IMAGE_NODE_COLUMNS,
  DROPPED_IMAGE_NODE_GAP,
} from './workflowCanvasConstants';
import { createAlignedNodePatches, type AlignMode } from './workflowCanvasAlignment';

export type { AlignMode };

type PushToast = (toast: Omit<ToastMessage, 'id'>) => void;

type AddCanvasNode = (
  type: CanvasNodeType,
  position: CanvasPoint,
  patch?: Partial<CanvasNodeData>,
) => CanvasNodeData;

type UpdateCanvasNodesBatch = (
  patches: Array<{ id: string; patch: Partial<CanvasNodeData> }>,
) => void;

interface UseWorkflowCanvasNodeCommandsOptions {
  addCanvasNode: AddCanvasNode;
  updateCanvasNodesBatch: UpdateCanvasNodesBatch;
  setCanvasGraph: (nodes: CanvasNodeData[], edges: CanvasEdgeData[]) => void;
  clearCanvasGraph: () => void;
  applyViewport: (viewport: CanvasViewport) => void;
  selectCanvasNodes: (ids: string[]) => void;
  imageProviders: ImageProviderConfig[];
  activeImageProviderId: string | undefined;
  selectedNodes: CanvasNodeData[];
  selectedBounds: CanvasRect | undefined;
  defaultMenuPosition: CanvasPoint | undefined;
  toWorld: (x: number, y: number) => CanvasPoint;
  closeCreateMenu: () => void;
  closeConnectionActionMenu: () => void;
  pushToast: PushToast;
}

const DEFAULT_CREATE_POSITION: CanvasPoint = { x: 140, y: 140 };

export function useWorkflowCanvasNodeCommands({
  addCanvasNode,
  updateCanvasNodesBatch,
  setCanvasGraph,
  clearCanvasGraph,
  applyViewport,
  selectCanvasNodes,
  imageProviders,
  activeImageProviderId,
  selectedNodes,
  selectedBounds,
  defaultMenuPosition,
  toWorld,
  closeCreateMenu,
  closeConnectionActionMenu,
  pushToast,
}: UseWorkflowCanvasNodeCommandsOptions) {
  const defaultPosition = useCallback(
    () => defaultMenuPosition ?? DEFAULT_CREATE_POSITION,
    [defaultMenuPosition],
  );

  const defaultImageProviderForNewNode = useCallback(
    () => imageProviders.find((provider) => provider.id === activeImageProviderId) ?? imageProviders[0],
    [activeImageProviderId, imageProviders],
  );

  const addNode = useCallback((type: CanvasNodeType, position = defaultPosition()) => {
    addCanvasNode(type, position);
    closeCreateMenu();
  }, [addCanvasNode, closeCreateMenu, defaultPosition]);

  const addImageGenerationNode = useCallback((position = defaultPosition()) => {
    const imageProvider = defaultImageProviderForNewNode();
    addCanvasNode('model-call', position, {
      title: '图片生成节点',
      prompt: '',
      generationConfig: {
        mode: 'image',
        providerId: imageProvider?.id ?? 'openai-image',
        model: imageProvider?.model ?? OPENAI_IMAGE_DEFAULT_MODEL,
        aspectRatio: '16:9',
        imageSize: '2K',
        count: 1,
        strength: 85,
      },
      size: { width: 560, height: 315 },
    });
    closeCreateMenu();
  }, [addCanvasNode, closeCreateMenu, defaultImageProviderForNewNode, defaultPosition]);

  const addImagePreviewNode = useCallback((position = defaultPosition()) => {
    const node = addCanvasNode('image', position, {
      title: '图片预览节点',
      prompt: '',
    });
    selectCanvasNodes([node.id]);
    closeCreateMenu();
  }, [addCanvasNode, closeCreateMenu, defaultPosition, selectCanvasNodes]);

  const addImageFile = useCallback(async (file: File, position: CanvasPoint, options?: { quiet?: boolean }) => {
    if (!isSupportedImageFile(file)) {
      if (!options?.quiet) {
        pushToast({ tone: 'error', title: '不支持的文件', detail: '请拖入 PNG、JPG 或 WebP 图片。' });
      }
      return undefined;
    }
    const asset = await fileToAsset(file);
    const node = await createImageNodeFromAsset({
      asset,
      position,
      deps: { addNode: addCanvasNode, saveImageAsset },
      titleFallback: '图片',
      prompt: '',
    });
    if (!options?.quiet) {
      pushToast({ tone: 'success', title: '图片已加入画布' });
    }
    return node;
  }, [addCanvasNode, pushToast]);

  const addImageFiles = useCallback(async (files: File[], position: CanvasPoint) => {
    const imageFiles = files.filter(isSupportedImageFile);
    if (!imageFiles.length) {
      if (files.length) {
        pushToast({ tone: 'error', title: '不支持的文件', detail: '请拖入 PNG、JPG 或 WebP 图片。' });
      }
      return;
    }

    const createdNodes: CanvasNodeData[] = [];
    let nextPosition = { ...position };
    let rowHeight = 0;
    let column = 0;

    for (const file of imageFiles) {
      const node = await addImageFile(file, nextPosition, { quiet: true });
      if (!node) {
        continue;
      }

      createdNodes.push(node);
      rowHeight = Math.max(rowHeight, node.size.height);
      column += 1;

      if (column >= DROPPED_IMAGE_NODE_COLUMNS) {
        column = 0;
        nextPosition = {
          x: position.x,
          y: nextPosition.y + rowHeight + DROPPED_IMAGE_NODE_GAP,
        };
        rowHeight = 0;
      } else {
        nextPosition = {
          x: nextPosition.x + node.size.width + DROPPED_IMAGE_NODE_GAP,
          y: nextPosition.y,
        };
      }
    }

    if (!createdNodes.length) {
      return;
    }

    selectCanvasNodes(createdNodes.map((node) => node.id));
    const skippedCount = files.length - imageFiles.length;
    pushToast({
      tone: 'success',
      title: createdNodes.length === 1 ? '图片已加入画布' : `已加入 ${createdNodes.length} 张图片`,
      detail: skippedCount ? `已跳过 ${skippedCount} 个非图片文件。` : undefined,
    });
  }, [addImageFile, pushToast, selectCanvasNodes]);

  const addAssistantImageAsset = useCallback(async (asset: ImageAssetRecord, position?: CanvasPoint) => {
    await createImageNodeFromAsset({
      asset,
      position: position ?? toWorld(window.innerWidth - 520, window.innerHeight / 2),
      deps: { addNode: addCanvasNode, saveImageAsset },
      titleFallback: 'AI 助手图片',
      prompt: '来自 AI 助手',
    });
    pushToast({ tone: 'success', title: 'AI 助手图片已加入画布' });
  }, [addCanvasNode, pushToast, toWorld]);

  const createNodeFromGeneratedHistoryItem = useCallback(async (item: GeneratedHistoryItem) => {
    if (item.type !== 'image') {
      pushToast({ tone: 'error', title: '该类型暂不支持加入画布' });
      return;
    }
    const mimeType = item.mimeType || 'image/png';
    const asset: ImageAssetRecord = {
      id: createAssetId('history-image'),
      name: withImageFileExtension(item.title || '历史图片', mimeType),
      mimeType,
      dataUrl: item.dataUrl,
      createdAt: new Date().toISOString(),
      width: item.width,
      height: item.height,
      thumbnailDataUrl: item.thumbnailDataUrl,
      thumbnailWidth: item.thumbnailWidth,
      thumbnailHeight: item.thumbnailHeight,
      previewDataUrl: item.thumbnailDataUrl,
      previewWidth: item.thumbnailWidth,
      previewHeight: item.thumbnailHeight,
    };
    await createImageNodeFromAsset({
      asset,
      position: toWorld(Math.round(window.innerWidth / 2 - 160), Math.round(window.innerHeight / 2 - 120)),
      deps: { addNode: addCanvasNode, saveImageAsset },
      titleFallback: item.title || '历史图片',
      prompt: item.prompt ? `来自历史记录\n\n${item.prompt}` : '来自历史记录',
    });
    pushToast({ tone: 'success', title: '历史图片已加入画布' });
  }, [addCanvasNode, pushToast, toWorld]);

  const importCanvasFile = useCallback(async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      return;
    }
    try {
      const payload = await parseCanvasProjectImportFile(file);
      setCanvasGraph(payload.nodes, payload.edges);
      if (payload.viewport) {
        applyViewport(payload.viewport);
      }
      pushToast({ tone: 'success', title: '画布已导入', detail: `${payload.nodes.length} 个节点 / ${payload.edges.length} 条连线` });
    } catch (error) {
      pushToast({ tone: 'error', title: '导入失败', detail: error instanceof Error ? error.message : '文件格式不正确。' });
    }
  }, [applyViewport, pushToast, setCanvasGraph]);

  const clearCanvas = useCallback(() => {
    clearCanvasGraph();
    closeCreateMenu();
    closeConnectionActionMenu();
    pushToast({ tone: 'success', title: '画布已清空' });
  }, [clearCanvasGraph, closeConnectionActionMenu, closeCreateMenu, pushToast]);

  const alignSelectedNodes = useCallback((mode: AlignMode) => {
    const patches = createAlignedNodePatches(selectedNodes, selectedBounds, mode);
    if (patches.length) {
      updateCanvasNodesBatch(patches);
    }
  }, [selectedBounds, selectedNodes, updateCanvasNodesBatch]);

  return {
    addNode,
    addImageFile,
    addImageFiles,
    addAssistantImageAsset,
    addImageGenerationNode,
    addImagePreviewNode,
    createNodeFromGeneratedHistoryItem,
    importCanvasFile,
    clearCanvas,
    alignSelectedNodes,
  };
}
