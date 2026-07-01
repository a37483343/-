import { useCallback, type Dispatch, type MouseEvent, type RefObject, type SetStateAction } from 'react';
import { OPENAI_IMAGE_DEFAULT_MODEL } from '../../services/llm/openaiImageModels';
import { defaultTextModelOption } from '../../services/llm/textModels';
import type { ProviderConfig } from '../../services/llm';
import type { CanvasEdgeData, CanvasEdgeHandle, CanvasNodeData, CanvasNodeType, CanvasPoint, ImageProviderConfig } from '../../types';
import type { ToastMessage } from '../../store/toastStore';
import {
  isCanvasDoubleClickBlockedTarget,
  isInteractiveCanvasTarget,
  isPointInsideCanvasNode,
} from '../features/interaction/canvasInteractionTargets';
import {
  createTextGenerationConfig,
  defaultTextProviderId,
} from './workflowCanvasGenerationConfig';
import type {
  CanvasConnectionActionType,
  ConnectionActionMenuState,
} from '../../components/canvas/CanvasContextMenus';

interface CanvasMenuState {
  x: number;
  y: number;
  world: CanvasPoint;
  nodeId?: string;
  edgeId?: string;
}

type AddCanvasNode = (
  type: CanvasNodeType,
  position: CanvasPoint,
  patch?: Partial<CanvasNodeData>,
) => CanvasNodeData;

type ConnectCanvasNodes = (
  fromNode: CanvasNodeData,
  fromHandle: CanvasEdgeHandle,
  fromPortId: string,
  toNode: CanvasNodeData,
  requestedToHandle?: CanvasEdgeHandle,
) => CanvasEdgeData | undefined;

type PushToast = (toast: Omit<ToastMessage, 'id'>) => void;

interface UseWorkflowCanvasContextMenuCommandsOptions {
  canvasRef: RefObject<HTMLDivElement | null>;
  nodesRef: RefObject<CanvasNodeData[]>;
  textProviders: ProviderConfig[];
  imageProviders: ImageProviderConfig[];
  activeImageProviderId?: string;
  addCanvasNode: AddCanvasNode;
  connectCanvasNodes: ConnectCanvasNodes;
  selectCanvasNode: (id?: string, mode?: 'replace' | 'toggle' | 'add') => void;
  selectCanvasEdge: (id?: string) => void;
  setMenu: Dispatch<SetStateAction<CanvasMenuState | null>>;
  setConnectionActionMenu: Dispatch<SetStateAction<ConnectionActionMenuState | null>>;
  toWorld: (clientX: number, clientY: number) => CanvasPoint;
  pushToast: PushToast;
}

export function useWorkflowCanvasContextMenuCommands({
  canvasRef,
  nodesRef,
  textProviders,
  imageProviders,
  activeImageProviderId,
  addCanvasNode,
  connectCanvasNodes,
  selectCanvasNode,
  selectCanvasEdge,
  setMenu,
  setConnectionActionMenu,
  toWorld,
  pushToast,
}: UseWorkflowCanvasContextMenuCommandsOptions) {
  const defaultImageProviderForNewNode = useCallback(
    () => imageProviders.find((provider) => provider.id === activeImageProviderId) ?? imageProviders[0],
    [activeImageProviderId, imageProviders],
  );

  const createNodeFromConnectionAction = useCallback((type: CanvasConnectionActionType, state: ConnectionActionMenuState) => {
    const fromNode = nodesRef.current?.find((node) => node.id === state.fromNodeId);
    if (!fromNode) {
      pushToast({ tone: 'error', title: '连接失败', detail: '起点节点不存在。' });
      setConnectionActionMenu(null);
      return;
    }

    const position = { x: state.world.x + 56, y: state.world.y - 120 };
    const imageProvider = defaultImageProviderForNewNode();
    const textOption = defaultTextModelOption();
    const textProvider = textProviders.find((item) => item.providerType === textOption.providerType) ?? textProviders[0];
    const baseGenerationConfig = {
      mode: type === 'video' ? 'video' : 'image',
      providerId: imageProvider?.id ?? 'openai-image',
      model: imageProvider?.model ?? OPENAI_IMAGE_DEFAULT_MODEL,
      aspectRatio: '16:9',
      imageSize: '2K',
      count: 1,
      strength: 85,
    } satisfies NonNullable<CanvasNodeData['generationConfig']>;

    let nextNode: CanvasNodeData;
    if (type === 'agent') {
      nextNode = addCanvasNode('agent', position, {
        title: '脚本 / Agent',
        prompt: '',
        size: { width: 520, height: 292 },
        generationConfig: {
          ...createTextGenerationConfig(textProvider?.id ?? defaultTextProviderId, textOption.model),
          mode: 'agent',
        },
      });
    } else if (type === 'image-preview') {
      nextNode = addCanvasNode('image', position, {
        title: '图片预览',
        prompt: '',
        displayAspectRatio: fromNode.displayAspectRatio ??
          fromNode.generationConfig?.aspectRatio ??
          fromNode.metaInstructionState?.settings?.aspectRatio,
      });
    } else {
      nextNode = addCanvasNode('model-call', position, {
        title: type === 'text'
          ? '大模型语言'
          : type === 'video'
            ? '视频生成'
            : '图片生成',
        prompt: '',
        size: { width: 560, height: 315 },
        generationConfig: type === 'text'
          ? createTextGenerationConfig(textProvider?.id ?? defaultTextProviderId, textOption.model)
          : { ...baseGenerationConfig, mode: type },
      });
    }

    const edge = connectCanvasNodes(fromNode, state.fromHandle, state.fromPortId, nextNode);
    selectCanvasNode(nextNode.id, 'replace');
    setConnectionActionMenu(null);
    setMenu(null);
    if (edge) {
      pushToast({ tone: 'success', title: '已创建下一步节点', detail: `已连接到 ${nextNode.title}。` });
    } else {
      pushToast({ tone: 'info', title: '已创建节点', detail: '该节点类型与起点输出不兼容，未自动连线。' });
    }
  }, [
    addCanvasNode,
    connectCanvasNodes,
    defaultImageProviderForNewNode,
    nodesRef,
    pushToast,
    selectCanvasNode,
    setConnectionActionMenu,
    setMenu,
    textProviders,
  ]);

  const openContextMenu = useCallback((event: MouseEvent<Element>) => {
    event.preventDefault();
    const nodeId = (event.target as HTMLElement).closest<HTMLElement>('.node-position')?.dataset.nodeId;
    const edgeId = (event.target as HTMLElement).closest<SVGPathElement>('[data-edge-id]')?.dataset.edgeId;
    const world = toWorld(event.clientX, event.clientY);
    setMenu({ x: event.clientX, y: event.clientY, world, nodeId, edgeId });
    setConnectionActionMenu(null);
    if (nodeId) {
      selectCanvasNode(nodeId, 'replace');
    } else if (edgeId) {
      selectCanvasEdge(edgeId);
    }
  }, [selectCanvasEdge, selectCanvasNode, setConnectionActionMenu, setMenu, toWorld]);

  const openMenuOnCanvasDoubleClick = useCallback((event: MouseEvent<HTMLDivElement>) => {
    if (event.button !== 0 || isInteractiveCanvasTarget(event.target) || isCanvasDoubleClickBlockedTarget(event.target)) {
      return;
    }

    const target = event.target as HTMLElement;
    if (
      target.closest('.node-position') ||
      target.closest('[data-edge-id]') ||
      isPointInsideCanvasNode(canvasRef.current, event.clientX, event.clientY)
    ) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    setMenu({
      x: event.clientX,
      y: event.clientY,
      world: toWorld(event.clientX, event.clientY),
    });
    setConnectionActionMenu(null);
  }, [canvasRef, setConnectionActionMenu, setMenu, toWorld]);

  return {
    createNodeFromConnectionAction,
    openContextMenu,
    openMenuOnCanvasDoubleClick,
  };
}
