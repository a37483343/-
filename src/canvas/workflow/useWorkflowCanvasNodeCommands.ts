import { useCallback, type ChangeEvent } from 'react';
import { createImageNodeFromAsset } from '../canvasCommands';
import { PORTS } from '../nodeRegistry';
import {
  fileToAsset,
  isHeicImageFile,
  isSupportedImageFile,
} from '../runtime/canvasImageFileAssets';
import { parseCanvasProjectImportFile } from '../features/import-export/canvasProjectImport';
import type { CanvasRect } from '../features/viewport/viewportGeometry';
import { OPENAI_IMAGE_DEFAULT_MODEL } from '../../services/llm/openaiImageModels';
import type { ToastMessage } from '../../store/toastStore';
import type { CanvasEdgeInput } from '../hooks/useCanvasCommands';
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
import { calculateAutoLayout } from '../layout/canvasAutoLayout';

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
  addCanvasEdge: (edge: CanvasEdgeInput) => CanvasEdgeData | undefined;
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
  allNodes?: CanvasNodeData[];
  allEdges?: CanvasEdgeData[];
}

const DEFAULT_CREATE_POSITION: CanvasPoint = { x: 140, y: 140 };
const VIDEO_REFERENCE_TEMPLATE_BOUNDS = { width: 1704, height: 688 };

function videoReferenceViewportRightInset() {
  const fallbackInset = window.innerWidth <= 760 ? 24 : 112;
  const assistantRect = document
    .querySelector<HTMLElement>('.ai-assistant-sidebar:not(.is-collapsed)')
    ?.getBoundingClientRect();

  if (!assistantRect || assistantRect.left <= window.innerWidth * 0.35) {
    return fallbackInset;
  }

  return Math.max(fallbackInset, Math.round(window.innerWidth - assistantRect.left + 40));
}

function viewportForVideoReferenceTemplate(position: CanvasPoint): CanvasViewport {
  if (typeof window === 'undefined') {
    return { x: 0, y: 0, zoom: 0.78 };
  }
  const compactViewport = window.innerWidth <= 760;
  const horizontalPadding = compactViewport ? 24 : 112;
  const rightInset = videoReferenceViewportRightInset();
  const verticalPadding = compactViewport ? 214 : 168;
  const bottomPadding = compactViewport ? 132 : 112;
  const availableWidth = Math.max(
    compactViewport ? 320 : 560,
    window.innerWidth - horizontalPadding - rightInset,
  );
  const availableHeight = Math.max(360, window.innerHeight - verticalPadding - bottomPadding);
  const zoom = Math.min(
    0.86,
    Math.max(
      compactViewport ? 0.4 : rightInset > horizontalPadding ? 0.5 : 0.58,
      Math.min(
        availableWidth / VIDEO_REFERENCE_TEMPLATE_BOUNDS.width,
        availableHeight / VIDEO_REFERENCE_TEMPLATE_BOUNDS.height,
      ),
    ),
  );

  return {
    x: Math.round(horizontalPadding - position.x * zoom),
    y: Math.round(verticalPadding - position.y * zoom),
    zoom: Number(zoom.toFixed(3)),
  };
}

export function useWorkflowCanvasNodeCommands({
  addCanvasNode,
  addCanvasEdge,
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
  allNodes = [],
  allEdges = [],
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
    const node = addCanvasNode(type, position);
    selectCanvasNodes([node.id]);
    closeCreateMenu();
  }, [addCanvasNode, closeCreateMenu, defaultPosition, selectCanvasNodes]);

  const addImageGenerationNode = useCallback((position = defaultPosition()) => {
    const imageProvider = defaultImageProviderForNewNode();
    const node = addCanvasNode('model-call', position, {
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
    selectCanvasNodes([node.id]);
    closeCreateMenu();
    return node;
  }, [addCanvasNode, closeCreateMenu, defaultImageProviderForNewNode, defaultPosition, selectCanvasNodes]);

  const addImagePreviewNode = useCallback((position = defaultPosition()) => {
    const node = addCanvasNode('image', position, {
      title: '图片预览节点',
      prompt: '',
    });
    selectCanvasNodes([node.id]);
    closeCreateMenu();
  }, [addCanvasNode, closeCreateMenu, defaultPosition, selectCanvasNodes]);

  const addVideoReferenceTemplate = useCallback((position = defaultPosition()) => {
    const imageProvider = defaultImageProviderForNewNode();
    const templateId = `video-reference-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const templateLabel = '视频同款链路';
    const templateMeta = (stepIndex: number, stepLabel: string) => ({
      id: templateId,
      kind: 'video-reference' as const,
      label: templateLabel,
      stepIndex,
      stepLabel,
    });
    const generatorConfig: NonNullable<CanvasNodeData['generationConfig']> = {
      mode: 'image',
      providerId: imageProvider?.id ?? 'openai-image',
      model: imageProvider?.model ?? OPENAI_IMAGE_DEFAULT_MODEL,
      aspectRatio: '16:9',
      imageSize: '2K',
      count: 1,
      strength: 85,
    };
    const promptNode = addCanvasNode('prompt', position, {
      title: '文本提示 · 画布引用',
      prompt: [
        '使用画布里的角色图片与构图参考，生成一张主体稳定、构图清晰的画面。',
        '可在这里输入 @ 选择具体素材，或把画布图片直接连接到生成节点。',
      ].join('\n\n'),
      workflowTemplate: templateMeta(1, '写提示词'),
      size: { width: 540, height: 236 },
    });
    const generatorNode = addCanvasNode('model-call', {
      x: position.x + 660,
      y: position.y + 72,
    }, {
      title: '图片生成 · 文本 + 参考图',
      prompt: '',
      generationConfig: generatorConfig,
      workflowTemplate: templateMeta(2, '生成图片'),
      size: { width: 560, height: 315 },
    });
    const previewNode = addCanvasNode('image', {
      x: position.x + 1284,
      y: position.y + 72,
    }, {
      title: '生成结果预览',
      prompt: `来源：${generatorNode.title}`,
      displayAspectRatio: generatorConfig.aspectRatio,
      generationConfig: generatorConfig,
      outputAssetIds: [],
      status: 'idle',
      workflowTemplate: templateMeta(3, '看结果'),
      size: { width: 420, height: 236 },
    });

    addCanvasEdge({
      fromNodeId: promptNode.id,
      fromHandle: 'right',
      fromPortId: PORTS.textOut,
      toNodeId: generatorNode.id,
      toHandle: 'left',
      toPortId: PORTS.generatorPromptIn,
      type: 'prompt',
    });
    addCanvasEdge({
      fromNodeId: generatorNode.id,
      fromHandle: 'right',
      fromPortId: PORTS.generatorImagesOut,
      toNodeId: previewNode.id,
      toHandle: 'input',
      toPortId: PORTS.imageIn,
      type: 'result',
    });

    selectCanvasNodes([promptNode.id]);
    applyViewport(viewportForVideoReferenceTemplate(position));
    closeCreateMenu();
    pushToast({
      tone: 'success',
      title: '视频同款链路已创建',
      detail: '已定位到第 1 步。按提示写画面目标后，可在步骤卡片里跳到下一步。',
    });
  }, [
    addCanvasEdge,
    addCanvasNode,
    applyViewport,
    closeCreateMenu,
    defaultImageProviderForNewNode,
    defaultPosition,
    pushToast,
    selectCanvasNodes,
  ]);

  const addImageFile = useCallback(async (file: File, position: CanvasPoint, options?: { quiet?: boolean }) => {
    if (!isSupportedImageFile(file)) {
      if (!options?.quiet) {
        pushToast({ tone: 'error', title: '不支持的文件', detail: '请拖入 PNG、JPG、WebP、HEIC 或 HEIF 图片。' });
      }
      return undefined;
    }
    try {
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
    } catch (error) {
      pushToast({
        tone: 'error',
        title: isHeicImageFile(file) ? 'HEIC 图片导入失败' : '图片导入失败',
        detail: error instanceof Error ? error.message : '无法读取该图片。',
      });
      return undefined;
    }
  }, [addCanvasNode, pushToast]);

  const addImageFiles = useCallback(async (files: File[], position: CanvasPoint) => {
    const imageFiles = files.filter(isSupportedImageFile);
    if (!imageFiles.length) {
      if (files.length) {
        pushToast({ tone: 'error', title: '不支持的文件', detail: '请拖入 PNG、JPG、WebP、HEIC 或 HEIF 图片。' });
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
    const skippedCount = files.length - createdNodes.length;
    pushToast({
      tone: 'success',
      title: createdNodes.length === 1 ? '图片已加入画布' : `已加入 ${createdNodes.length} 张图片`,
      detail: skippedCount ? `有 ${skippedCount} 个文件未能导入。` : undefined,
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

  const autoLayoutCanvas = useCallback(() => {
    const targetNodes = selectedNodes.length > 1 ? selectedNodes : allNodes;
    if (targetNodes.length <= 1) {
      pushToast({ tone: 'info', title: '画布节点较少，无需额外整理' });
      return;
    }

    const calculatedPositions = calculateAutoLayout(targetNodes, allEdges);
    if (!calculatedPositions.length) return;

    const patches = calculatedPositions.map((pos) => ({
      id: pos.id,
      patch: { position: { x: pos.x, y: pos.y } },
    }));

    updateCanvasNodesBatch(patches);
    pushToast({
      tone: 'success',
      title: '已完成画布自动整理',
      detail: `已优化重排 ${patches.length} 个节点，消解重叠并理顺流向。`,
    });
  }, [allEdges, allNodes, selectedNodes, updateCanvasNodesBatch, pushToast]);

  return {
    addNode,
    addImageFile,
    addImageFiles,
    addAssistantImageAsset,
    addImageGenerationNode,
    addImagePreviewNode,
    addVideoReferenceTemplate,
    createNodeFromGeneratedHistoryItem,
    importCanvasFile,
    clearCanvas,
    alignSelectedNodes,
    autoLayoutCanvas,
  };
}
