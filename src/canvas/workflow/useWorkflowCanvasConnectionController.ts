import { useCallback, useRef, type PointerEvent, type RefObject } from 'react';
import { canConnectPorts, PORTS } from '../nodeRegistry';
import {
  connectionCompletionTargetFromClientPoint,
  connectionPreviewTargetFromClientPoint,
} from '../features/connection/connectionTargets';
import { isImageGeneratorNode, isNodeRunning } from '../features/execution/nodeRunState';
import { sourcePortForNode } from '../render/canvasNodeGeometry';
import type {
  CanvasEdgeData,
  CanvasEdgeHandle,
  CanvasNodeData,
  CanvasPoint,
} from '../../types';
import type { CanvasInteractionDragState } from '../features/interaction/canvasInteractionSession';
import { compatibleInputPortForTarget } from './workflowCanvasGeometry';

type ConnectionDragState = Extract<CanvasInteractionDragState, { kind: 'connect' }>;

interface WorkflowConnectionActionMenuState {
  x: number;
  y: number;
  world: CanvasPoint;
  fromNodeId: string;
  fromHandle: CanvasEdgeHandle;
  fromPortId: string;
}

interface WorkflowToast {
  tone: 'success' | 'error' | 'info';
  title: string;
  detail?: string;
}

interface UseWorkflowCanvasConnectionControllerOptions {
  dragRef: RefObject<CanvasInteractionDragState | null>;
  nodes: CanvasNodeData[];
  nodesRef: RefObject<CanvasNodeData[]>;
  pendingReferenceRerunNodeIdsRef: RefObject<Set<string>>;
  beginInteraction: () => void;
  setMenu: (value: null) => void;
  setConnectionActionMenu: (value: WorkflowConnectionActionMenuState | null) => void;
  toWorld: (clientX: number, clientY: number) => CanvasPoint;
  clientToWorld: (clientX: number, clientY: number) => CanvasPoint;
  applyConnectionDraftPreview: (startWorld: CanvasPoint, currentWorld: CanvasPoint) => void;
  selectCanvasNode: (id?: string, mode?: 'replace' | 'toggle' | 'add') => void;
  capturePointer: (pointerId: number) => void;
  connectCanvasNodes: (
    fromNode: CanvasNodeData,
    fromHandle: CanvasEdgeHandle,
    fromPortId: string,
    toNode: CanvasNodeData,
    requestedToHandle?: CanvasEdgeHandle,
  ) => CanvasEdgeData | undefined;
  pushToast: (toast: WorkflowToast) => void;
}

export function useWorkflowCanvasConnectionController({
  dragRef,
  nodes,
  nodesRef,
  pendingReferenceRerunNodeIdsRef,
  beginInteraction,
  setMenu,
  setConnectionActionMenu,
  toWorld,
  clientToWorld,
  applyConnectionDraftPreview,
  selectCanvasNode,
  capturePointer,
  connectCanvasNodes,
  pushToast,
}: UseWorkflowCanvasConnectionControllerOptions) {
  const connectionTargetElementRef = useRef<HTMLElement | null>(null);

  const clearConnectTargetPreview = useCallback(() => {
    connectionTargetElementRef.current?.classList.remove('is-connect-target', 'is-connect-invalid-target');
    connectionTargetElementRef.current = null;
  }, []);

  const updateConnectTargetPreview = useCallback((clientX: number, clientY: number, drag: ConnectionDragState) => {
    const { slotTarget, nodeId, card } = connectionPreviewTargetFromClientPoint(clientX, clientY);
    if (!nodeId || !card) {
      clearConnectTargetPreview();
      return;
    }
    if (nodeId === drag.fromNodeId) {
      clearConnectTargetPreview();
      return;
    }

    const targetNode = nodesRef.current.find((node) => node.id === nodeId);
    const fromNode = nodesRef.current.find((node) => node.id === drag.fromNodeId);
    const valid = Boolean(
      fromNode &&
      targetNode &&
      targetNode.id !== drag.fromNodeId &&
      (
        slotTarget
          ? canConnectPorts(fromNode, drag.fromPortId, targetNode, PORTS.generatorReferencesIn)
          : compatibleInputPortForTarget(fromNode, drag.fromPortId, targetNode)
      ),
    );
    if (connectionTargetElementRef.current !== card) {
      clearConnectTargetPreview();
      connectionTargetElementRef.current = card;
    }
    card.classList.toggle('is-connect-target', valid);
    card.classList.toggle('is-connect-invalid-target', !valid);
  }, [clearConnectTargetPreview, nodesRef]);

  const applyConnectionDraftAtClientPoint = useCallback((clientX: number, clientY: number) => {
    const drag = dragRef.current;
    if (!drag || drag.kind !== 'connect') {
      return undefined;
    }
    const nextDraft = {
      ...drag,
      currentWorld: clientToWorld(clientX, clientY),
    };
    dragRef.current = nextDraft;
    applyConnectionDraftPreview(nextDraft.startWorld, nextDraft.currentWorld);
    return nextDraft;
  }, [applyConnectionDraftPreview, clientToWorld, dragRef]);

  const startConnect = useCallback((event: PointerEvent<HTMLButtonElement>, node: CanvasNodeData, handle: CanvasEdgeHandle) => {
    event.preventDefault();
    event.stopPropagation();
    beginInteraction();
    setConnectionActionMenu(null);
    setMenu(null);
    const fromPortId = sourcePortForNode(node);
    if (!fromPortId) {
      pushToast({ tone: 'error', title: '暂不支持该连接', detail: '当前节点没有可连接的输出端口。' });
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const handleCenter = toWorld(rect.left + rect.width / 2, rect.top + rect.height / 2);
    dragRef.current = {
      kind: 'connect',
      pointerId: event.pointerId,
      fromNodeId: node.id,
      fromHandle: handle,
      fromPortId,
      startWorld: handleCenter,
      currentWorld: handleCenter,
    };
    applyConnectionDraftPreview(handleCenter, handleCenter);
    selectCanvasNode(node.id, 'replace');
    capturePointer(event.pointerId);
  }, [
    applyConnectionDraftPreview,
    beginInteraction,
    capturePointer,
    dragRef,
    pushToast,
    selectCanvasNode,
    setConnectionActionMenu,
    setMenu,
    toWorld,
  ]);

  const completeConnection = useCallback((event: PointerEvent<HTMLDivElement>, drag: ConnectionDragState) => {
    const { slotTarget, hoveredNodeId, targetNodeId } = connectionCompletionTargetFromClientPoint(
      event.clientX,
      event.clientY,
      drag.fromNodeId,
    );
    const fromNode = nodes.find((node) => node.id === drag.fromNodeId);
    if (!fromNode) {
      pushToast({ tone: 'error', title: '连接失败', detail: '起点节点不存在。' });
      return;
    }

    const toNode = nodes.find((node) => node.id === targetNodeId);
    if (slotTarget && toNode) {
      const canUseReferenceSlot = canConnectPorts(fromNode, drag.fromPortId, toNode, PORTS.generatorReferencesIn);
      if (!canUseReferenceSlot) {
        pushToast({ tone: 'error', title: '参考图连接失败', detail: '参考图槽只接受图片输出节点。' });
        return;
      }
    }
    if (!toNode && hoveredNodeId && hoveredNodeId !== fromNode.id) {
      const hovered = nodes.find((node) => node.id === hoveredNodeId);
      pushToast({
        tone: 'error',
        title: '连接目标不兼容',
        detail: hovered
          ? `无法把当前输出连接到“${hovered.title}”。请拖到兼容节点，或拖到空白处选择下一步操作。`
          : '请拖到兼容节点，或拖到空白画布选择下一步操作。',
      });
      return;
    }

    const movedDistance = Math.hypot(drag.currentWorld.x - drag.startWorld.x, drag.currentWorld.y - drag.startWorld.y);
    if (!toNode && (hoveredNodeId === fromNode.id || movedDistance < 24)) {
      pushToast({ tone: 'error', title: '连接未完成', detail: '请从手柄拖到兼容节点，或拖到空白画布选择下一步操作。' });
      return;
    }

    if (!toNode) {
      const position = toWorld(event.clientX, event.clientY);
      setConnectionActionMenu({
        x: event.clientX,
        y: event.clientY,
        world: position,
        fromNodeId: fromNode.id,
        fromHandle: drag.fromHandle,
        fromPortId: drag.fromPortId,
      });
      return;
    }

    if (toNode.id === fromNode.id) {
      pushToast({ tone: 'error', title: '连接失败', detail: '不能连接到自身节点。' });
      return;
    }

    const edge = connectCanvasNodes(fromNode, drag.fromHandle, drag.fromPortId, toNode, slotTarget?.handle);
    if (edge) {
      if (isImageGeneratorNode(toNode) && edge.toPortId === PORTS.generatorReferencesIn && isNodeRunning(toNode.status)) {
        pendingReferenceRerunNodeIdsRef.current.add(toNode.id);
        pushToast({
          tone: 'success',
          title: '已连接参考图',
          detail: '当前图片生成结束后，会自动使用新参考图再生成一次。',
        });
      } else {
        pushToast({ tone: 'success', title: '已创建节点连接' });
      }
    } else {
      pushToast({ tone: 'error', title: '连接未创建', detail: '两个端口类型不匹配，或这两个节点之间已经有相同连接。' });
    }
  }, [
    connectCanvasNodes,
    nodes,
    pendingReferenceRerunNodeIdsRef,
    pushToast,
    setConnectionActionMenu,
    toWorld,
  ]);

  return {
    applyConnectionDraftAtClientPoint,
    clearConnectTargetPreview,
    completeConnection,
    startConnect,
    updateConnectTargetPreview,
  };
}
