import {
  useCallback,
  useEffect,
  useRef,
  type Dispatch,
  type MouseEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  type SetStateAction,
} from 'react';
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
import {
  getCanvasNodePieActionAtPoint,
  type CanvasNodePieMenuState,
} from '../features/create-menu/canvasNodePieMenu';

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
  setMenu: Dispatch<SetStateAction<CanvasNodePieMenuState | null>>;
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
  const trackingGestureRef = useRef<{
    pointerId: number;
    origin: CanvasPoint;
  } | null>(null);
  const lastPointerRef = useRef<CanvasPoint | null>(null);
  const suppressContextMenuRef = useRef(false);
  const commitIdRef = useRef(0);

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
    if (suppressContextMenuRef.current) {
      suppressContextMenuRef.current = false;
      event.stopPropagation();
      return;
    }
    const nodeId = (event.target as HTMLElement).closest<HTMLElement>('.node-position')?.dataset.nodeId;
    const edgeId = (event.target as HTMLElement).closest<SVGPathElement>('[data-edge-id]')?.dataset.edgeId;
    const world = toWorld(event.clientX, event.clientY);
    setMenu({ x: event.clientX, y: event.clientY, world, nodeId, edgeId, mode: 'pinned' });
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
      mode: 'pinned',
    });
    setConnectionActionMenu(null);
  }, [canvasRef, setConnectionActionMenu, setMenu, toWorld]);

  const startCreateMenuGesture = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 2 || event.pointerType === 'touch') {
      return false;
    }
    const target = event.target as HTMLElement;
    if (
      isInteractiveCanvasTarget(target) ||
      target.closest('.node-position') ||
      target.closest('[data-edge-id]') ||
      isPointInsideCanvasNode(canvasRef.current, event.clientX, event.clientY)
    ) {
      return false;
    }

    event.preventDefault();
    event.stopPropagation();
    const origin = { x: event.clientX, y: event.clientY };
    lastPointerRef.current = origin;
    trackingGestureRef.current = { pointerId: event.pointerId, origin };
    suppressContextMenuRef.current = false;
    setMenu({
      ...origin,
      world: toWorld(event.clientX, event.clientY),
      mode: 'tracking',
      pointerId: event.pointerId,
    });
    setConnectionActionMenu(null);
    return true;
  }, [canvasRef, setConnectionActionMenu, setMenu, toWorld]);

  useEffect(() => {
    const handlePointerMove = (event: PointerEvent) => {
      lastPointerRef.current = { x: event.clientX, y: event.clientY };
      const tracking = trackingGestureRef.current;
      if (!tracking || tracking.pointerId !== event.pointerId) {
        return;
      }
      event.preventDefault();
      const activeAction = getCanvasNodePieActionAtPoint(tracking.origin, {
        x: event.clientX,
        y: event.clientY,
      });
      setMenu((current) => current?.mode === 'tracking' && current.pointerId === event.pointerId
        ? { ...current, activeAction }
        : current);
    };
    const handlePointerUp = (event: PointerEvent) => {
      const tracking = trackingGestureRef.current;
      if (!tracking || tracking.pointerId !== event.pointerId) {
        return;
      }
      event.preventDefault();
      trackingGestureRef.current = null;
      suppressContextMenuRef.current = true;
      const action = getCanvasNodePieActionAtPoint(tracking.origin, {
        x: event.clientX,
        y: event.clientY,
      });
      setMenu((current) => {
        if (!current || current.pointerId !== event.pointerId) {
          return current;
        }
        if (!action) {
          return { ...current, mode: 'pinned', pointerId: undefined, activeAction: undefined };
        }
        if (action === 'templates') {
          return { ...current, mode: 'templates', pointerId: undefined, activeAction: undefined };
        }
        commitIdRef.current += 1;
        return {
          ...current,
          mode: 'pinned',
          pointerId: undefined,
          activeAction: action,
          committedAction: action,
          commitId: commitIdRef.current,
        };
      });
      window.setTimeout(() => {
        suppressContextMenuRef.current = false;
      }, 600);
    };
    const handlePointerCancel = (event: PointerEvent) => {
      if (trackingGestureRef.current?.pointerId !== event.pointerId) {
        return;
      }
      trackingGestureRef.current = null;
      suppressContextMenuRef.current = true;
      setMenu(null);
      window.setTimeout(() => {
        suppressContextMenuRef.current = false;
      }, 600);
    };
    window.addEventListener('pointermove', handlePointerMove, { capture: true, passive: false });
    window.addEventListener('pointerup', handlePointerUp, { capture: true, passive: false });
    window.addEventListener('pointercancel', handlePointerCancel, true);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove, true);
      window.removeEventListener('pointerup', handlePointerUp, true);
      window.removeEventListener('pointercancel', handlePointerCancel, true);
    };
  }, [setMenu]);

  useEffect(() => {
    const isEditableTarget = (target: EventTarget | null) => {
      const element = target instanceof HTMLElement ? target : null;
      return Boolean(element?.closest('input, textarea, select, [contenteditable="true"]'));
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      const openPinned = event.shiftKey && !event.ctrlKey && !event.metaKey && event.key.toLocaleLowerCase() === 'a';
      const openSearch = event.key === 'F3';
      if (
        event.defaultPrevented ||
        (!openPinned && !openSearch) ||
        isEditableTarget(event.target) ||
        document.querySelector('[role="dialog"][aria-modal="true"]')
      ) {
        return;
      }
      const canvas = canvasRef.current;
      if (!canvas) {
        return;
      }
      const rect = canvas.getBoundingClientRect();
      const lastPointer = lastPointerRef.current;
      const point = lastPointer &&
        lastPointer.x >= rect.left && lastPointer.x <= rect.right &&
        lastPointer.y >= rect.top && lastPointer.y <= rect.bottom
        ? lastPointer
        : { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
      event.preventDefault();
      event.stopPropagation();
      setMenu({
        x: point.x,
        y: point.y,
        world: toWorld(point.x, point.y),
        mode: openSearch ? 'search' : 'pinned',
      });
      setConnectionActionMenu(null);
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [canvasRef, setConnectionActionMenu, setMenu, toWorld]);

  return {
    createNodeFromConnectionAction,
    openContextMenu,
    openMenuOnCanvasDoubleClick,
    startCreateMenuGesture,
  };
}
