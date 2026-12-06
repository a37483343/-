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
import {
  canConnectMultiSelectionToTarget,
  resolveMultiSelectionImageSources,
} from '../features/connection/multiSelectionConnection';
import { playConnect, playInvalid } from '../interaction/canvasAudio';

type ConnectionDragState = Extract<CanvasInteractionDragState, { kind: 'connect' }>;

interface MultiSelectionBatchResult {
  target?: CanvasNodeData;
  created: CanvasEdgeData[];
  compatibleCount: number;
  duplicateCount: number;
  incompatibleCount: number;
}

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
  connectCanvasNodeBatch: (
    sourceNodeIds: string[],
    targetOrId: CanvasNodeData | string,
  ) => MultiSelectionBatchResult;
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
  connectCanvasNodeBatch,
  pushToast,
}: UseWorkflowCanvasConnectionControllerOptions) {
  const connectionTargetElementRef = useRef<HTMLElement | null>(null);
  const batchTargetIndicatorRef = useRef<HTMLElement | null>(null);

  const clearConnectTargetPreview = useCallback(() => {
    connectionTargetElementRef.current?.classList.remove(
      'is-connect-target',
      'is-connect-invalid-target',
      'is-batch-connect-target',
    );
    batchTargetIndicatorRef.current?.remove();
    batchTargetIndicatorRef.current = null;
    connectionTargetElementRef.current = null;
  }, []);

  const showBatchTargetIndicator = useCallback((card: HTMLElement, count: number) => {
    const label = `将添加 ${count} 张参考图`;
    if (
      batchTargetIndicatorRef.current?.parentElement === card &&
      batchTargetIndicatorRef.current.textContent === label
    ) {
      return;
    }
    batchTargetIndicatorRef.current?.remove();
    const indicator = document.createElement('div');
    indicator.className = 'multi-selection-connect-target-indicator';
    indicator.textContent = label;
    indicator.setAttribute('aria-hidden', 'true');
    card.appendChild(indicator);
    batchTargetIndicatorRef.current = indicator;
  }, []);

  const updateConnectTargetPreview = useCallback((clientX: number, clientY: number, drag: ConnectionDragState) => {
    const { slotTarget, nodeId, card } = connectionPreviewTargetFromClientPoint(clientX, clientY);
    if (!nodeId || !card) {
      clearConnectTargetPreview();
      return;
    }
    const groupSourceNodeIds = drag.groupSourceNodeIds ?? [];
    if (nodeId === drag.fromNodeId || groupSourceNodeIds.includes(nodeId)) {
      clearConnectTargetPreview();
      return;
    }

    const targetNode = nodesRef.current.find((node) => node.id === nodeId);
    const fromNode = nodesRef.current.find((node) => node.id === drag.fromNodeId);
    const groupSources = groupSourceNodeIds.length
      ? resolveMultiSelectionImageSources(nodesRef.current, groupSourceNodeIds)
      : [];
    const valid = groupSources.length
      ? Boolean(targetNode && canConnectMultiSelectionToTarget(groupSources, targetNode))
      : Boolean(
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
    card.classList.toggle('is-batch-connect-target', valid && groupSources.length > 0);
    if (valid && groupSources.length) {
      showBatchTargetIndicator(card, groupSources.length);
    } else {
      batchTargetIndicatorRef.current?.remove();
      batchTargetIndicatorRef.current = null;
    }
  }, [clearConnectTargetPreview, nodesRef, showBatchTargetIndicator]);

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

  const startMultiSelectionConnect = useCallback((
    event: PointerEvent<HTMLButtonElement>,
    sourceNodeIds: string[],
    startWorld: CanvasPoint,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    const sources = resolveMultiSelectionImageSources(nodesRef.current, sourceNodeIds);
    const firstSource = sources[0];
    if (!firstSource || sources.length < 2) {
      pushToast({
        tone: 'info',
        title: '无法批量连接',
        detail: '请至少选择两个具有图片输出的节点。',
      });
      return;
    }
    beginInteraction();
    setConnectionActionMenu(null);
    setMenu(null);
    dragRef.current = {
      kind: 'connect',
      pointerId: event.pointerId,
      fromNodeId: firstSource.node.id,
      fromHandle: 'right',
      fromPortId: firstSource.fromPortId,
      groupSourceNodeIds: sources.map((source) => source.node.id),
      startWorld,
      currentWorld: startWorld,
    };
    applyConnectionDraftPreview(startWorld, startWorld);
    capturePointer(event.pointerId);
  }, [
    applyConnectionDraftPreview,
    beginInteraction,
    capturePointer,
    dragRef,
    nodesRef,
    pushToast,
    setConnectionActionMenu,
    setMenu,
  ]);

  const connectMultiSelectionToTarget = useCallback((
    sourceNodeIds: string[],
    targetOrId: CanvasNodeData | string,
  ) => {
    const result = connectCanvasNodeBatch(sourceNodeIds, targetOrId);
    if (!result.target) {
      pushToast({ tone: 'error', title: '批量连接失败', detail: '目标节点不存在。' });
      return result;
    }
    if (result.created.length) {
      if (isNodeRunning(result.target.status)) {
        pendingReferenceRerunNodeIdsRef.current.add(result.target.id);
      }
      const skipped = result.duplicateCount + result.incompatibleCount;
      pushToast({
        tone: 'success',
        title: `已连接 ${result.created.length} 个节点`,
        detail: skipped
          ? `已跳过 ${skipped} 个重复或不兼容节点。`
          : isNodeRunning(result.target.status)
            ? '当前任务结束后会使用新增参考图自动再生成一次。'
            : '已分别添加到图片生成节点的参考图输入。',
      });
      return result;
    }
    pushToast({
      tone: result.duplicateCount ? 'info' : 'error',
      title: result.duplicateCount ? '连接已经存在' : '没有可连接的节点',
      detail: result.duplicateCount
        ? '所选图片已经连接到这个图片生成节点。'
        : '目标必须是图片生成节点，并且来源需要具有图片输出。',
    });
    return result;
  }, [connectCanvasNodeBatch, pendingReferenceRerunNodeIdsRef, pushToast]);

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
    const movedDistance = Math.hypot(drag.currentWorld.x - drag.startWorld.x, drag.currentWorld.y - drag.startWorld.y);
    if (drag.groupSourceNodeIds?.length) {
      if (!toNode && movedDistance < 24) {
        return;
      }
      if (!toNode || drag.groupSourceNodeIds.includes(toNode.id)) {
        pushToast({
          tone: 'error',
          title: '批量连接未完成',
          detail: '请拖到图片生成节点，或点击聚合加号选择目标。',
        });
        return;
      }
      connectMultiSelectionToTarget(drag.groupSourceNodeIds, toNode);
      return;
    }
    if (slotTarget && toNode) {
      const canUseReferenceSlot = canConnectPorts(fromNode, drag.fromPortId, toNode, PORTS.generatorReferencesIn);
      if (!canUseReferenceSlot) {
        pushToast({ tone: 'error', title: '参考图连接失败', detail: '参考图槽只接受图片输出节点。' });
        return;
      }
    }
    if (!toNode && hoveredNodeId && hoveredNodeId !== fromNode.id) {
      playInvalid();
      const hoveredCard = document.querySelector<HTMLElement>(`[data-node-id="${hoveredNodeId}"] .canvas-node`);
      if (hoveredCard) {
        hoveredCard.classList.add('is-connect-invalid-target');
        window.setTimeout(() => hoveredCard.classList.remove('is-connect-invalid-target'), 400);
      }
      return;
    }

    if (!toNode && (hoveredNodeId === fromNode.id || movedDistance < 24)) {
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
      playInvalid();
      return;
    }

    const edge = connectCanvasNodes(fromNode, drag.fromHandle, drag.fromPortId, toNode, slotTarget?.handle);
    if (edge) {
      playConnect();
      const targetCard = document.querySelector<HTMLElement>(`[data-node-id="${toNode.id}"] .canvas-node`);
      if (targetCard) {
        targetCard.classList.add('is-connect-success');
        window.setTimeout(() => targetCard.classList.remove('is-connect-success'), 750);
      }
      if (isImageGeneratorNode(toNode) && edge.toPortId === PORTS.generatorReferencesIn && isNodeRunning(toNode.status)) {
        pendingReferenceRerunNodeIdsRef.current.add(toNode.id);
        pushToast({
          tone: 'success',
          title: '已连接参考图',
          detail: '当前图片生成结束后，会自动使用新参考图再生成一次。',
        });
      }
    } else {
      playInvalid();
      const targetCard = document.querySelector<HTMLElement>(`[data-node-id="${toNode.id}"] .canvas-node`);
      if (targetCard) {
        targetCard.classList.add('is-connect-invalid-target');
        window.setTimeout(() => targetCard.classList.remove('is-connect-invalid-target'), 400);
      }
    }
  }, [
    connectCanvasNodes,
    connectMultiSelectionToTarget,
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
    connectMultiSelectionToTarget,
    startConnect,
    startMultiSelectionConnect,
    updateConnectTargetPreview,
  };
}
