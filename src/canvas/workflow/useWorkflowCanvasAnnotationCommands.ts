import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent, type RefObject } from 'react';
import {
  DEFAULT_ANNOTATION_COLOR,
  DEFAULT_ANNOTATION_STROKE_WIDTH,
  defaultAnnotationLabelPosition,
  imageAnnotationRectForNode,
  worldPointToAnnotationPoint,
  createAnnotationId,
  type AnnotationRect,
} from '../annotations/annotationGeometry';
import {
  addImageAnnotationPatch,
  clearImageAnnotationsPatch,
  deleteImageAnnotationPatch,
} from '../annotations/annotationState';
import {
  moveScaleHandleAtPoint,
  moveScaleRectByDelta,
  moveScaleRectFromPoints,
  pointInMoveScaleRect,
  resizeMoveScaleRect,
  worldPointToMoveScalePoint,
  type MoveScaleResizeHandle,
} from '../annotations/moveScaleGeometry';
import { runAnnotatedImageEdit } from '../annotations/runAnnotatedImageEdit';
import { runMoveScaleImageEdit } from '../annotations/runMoveScaleImageEdit';
import {
  effectiveImageAssetIdsForNode,
  primaryEffectiveImageAssetId,
} from '../features/image-preview/imagePreviewState';
import type { AnnotationDraft, MoveScaleDraftPreview } from '../layers/CanvasAnnotationLayer';
import type { ToastMessage } from '../../store/toastStore';
import type {
  CanvasImageAnnotation,
  CanvasImageAnnotationType,
  CanvasImageMoveScaleOperation,
  CanvasImageMoveScaleState,
  CanvasImageTransformRect,
  CanvasNodeData,
  CanvasPoint,
  CanvasNodeType,
  ImageProviderConfig,
} from '../../types';

type PushToast = (toast: Omit<ToastMessage, 'id'>) => void;

interface UseWorkflowCanvasAnnotationCommandsOptions {
  canvasRef: RefObject<HTMLDivElement | null>;
  nodes: CanvasNodeData[];
  selectedNodeIds: string[];
  inputPreviewAssetIdsByNodeId: Map<string, string[]>;
  imageProviders: ImageProviderConfig[];
  activeImageProviderId?: string;
  toWorld: (clientX: number, clientY: number) => CanvasPoint;
  addNode: (type: CanvasNodeType, position: CanvasPoint, patch?: Partial<CanvasNodeData>) => CanvasNodeData;
  updateNode: (id: string, patch: Partial<CanvasNodeData>, options?: { persist?: boolean; undo?: boolean }) => void;
  selectNodes: (ids: string[]) => void;
  pushToast: PushToast;
}

interface PendingAnnotation {
  nodeId: string;
  type: CanvasImageAnnotationType;
  imageRect?: AnnotationRect;
  start: CanvasPoint;
  end: CanvasPoint;
  labelPosition: CanvasPoint;
  screen: CanvasPoint;
}

type MoveScaleDrag =
  | {
      kind: 'select';
      nodeId: string;
      imageRect: AnnotationRect;
      start: CanvasPoint;
      end: CanvasPoint;
    }
  | {
      kind: 'move';
      nodeId: string;
      imageRect: AnnotationRect;
      start: CanvasPoint;
      originTarget: CanvasImageTransformRect;
      originEdit: CanvasImageMoveScaleState;
    }
  | {
      kind: 'resize';
      nodeId: string;
      imageRect: AnnotationRect;
      handle: MoveScaleResizeHandle;
      originTarget: CanvasImageTransformRect;
      originEdit: CanvasImageMoveScaleState;
    };

const ANNOTATION_SURFACE_SELECTOR = [
  '[data-canvas-surface="image-preview-stage"]',
  '.image-preview-node-stage',
  '.image-preview-node-tile',
  '.free-image',
  '.free-image-placeholder',
  '.compact-image-surface',
  '.node-preview-stage',
].join(', ');

function screenPointForEvent(canvas: HTMLDivElement | null, event: PointerEvent) {
  const rect = canvas?.getBoundingClientRect();
  return {
    x: Math.round(event.clientX - (rect?.left ?? 0)),
    y: Math.round(event.clientY - (rect?.top ?? 0)),
  };
}

function isNodeUiTarget(target: EventTarget | null) {
  return Boolean((target as HTMLElement | null)?.closest('button, input, select, textarea, .connection-handle, .node-resize-handle'));
}

function imageAnnotationSurfaceElement(target: EventTarget | null) {
  return (target as HTMLElement | null)?.closest(ANNOTATION_SURFACE_SELECTOR) as HTMLElement | null;
}

function sameAnnotationRect(left?: AnnotationRect, right?: AnnotationRect) {
  if (!left || !right) {
    return left === right;
  }
  return left.x === right.x &&
    left.y === right.y &&
    left.width === right.width &&
    left.height === right.height;
}

function moveScaleEditPatch(
  node: CanvasNodeData,
  moveScale: CanvasImageMoveScaleState | undefined,
): Partial<CanvasNodeData> {
  return {
    imageEditState: {
      ...node.imageEditState,
      layers: node.imageEditState?.layers ?? [],
      moveScale,
    },
  };
}

function defaultMoveScaleEdit(
  sourceRect: CanvasImageTransformRect,
  current?: CanvasImageMoveScaleState,
): CanvasImageMoveScaleState {
  return {
    sourceRect,
    targetRect: current?.targetRect ?? sourceRect,
    operation: current?.operation ?? 'move',
    strength: current?.strength ?? 30,
    updatedAt: new Date().toISOString(),
  };
}

function annotationRectForElement(
  element: HTMLElement | null | undefined,
  toWorld: (clientX: number, clientY: number) => CanvasPoint,
): AnnotationRect | undefined {
  const rect = element?.getBoundingClientRect();
  if (!rect || rect.width < 1 || rect.height < 1) {
    return undefined;
  }
  const topLeft = toWorld(rect.left, rect.top);
  const bottomRight = toWorld(rect.right, rect.bottom);
  const x = Math.min(topLeft.x, bottomRight.x);
  const y = Math.min(topLeft.y, bottomRight.y);
  return {
    x,
    y,
    width: Math.max(1, Math.abs(bottomRight.x - topLeft.x)),
    height: Math.max(1, Math.abs(bottomRight.y - topLeft.y)),
  };
}

function annotationSurfaceForNode(canvas: HTMLElement | null, nodeId: string) {
  if (!canvas) {
    return undefined;
  }
  const nodeElements = canvas.querySelectorAll<HTMLElement>('[data-node-id]');
  for (const element of Array.from(nodeElements)) {
    if (element.dataset.nodeId !== nodeId) {
      continue;
    }
    const surface = element.matches(ANNOTATION_SURFACE_SELECTOR)
      ? element
      : element.querySelector<HTMLElement>(ANNOTATION_SURFACE_SELECTOR);
    if (surface) {
      return surface;
    }
  }
  return undefined;
}

export function useWorkflowCanvasAnnotationCommands({
  canvasRef,
  nodes,
  selectedNodeIds,
  inputPreviewAssetIdsByNodeId,
  imageProviders,
  activeImageProviderId,
  toWorld,
  addNode,
  updateNode,
  selectNodes,
  pushToast,
}: UseWorkflowCanvasAnnotationCommandsOptions) {
  const [annotationMode, setAnnotationMode] = useState(false);
  const [moveScaleMode, setMoveScaleMode] = useState(false);
  const [toolbarExpanded, setToolbarExpanded] = useState(false);
  const [annotationTool, setAnnotationToolState] = useState<CanvasImageAnnotationType>('circle-text');
  const [annotationColor, setAnnotationColor] = useState(DEFAULT_ANNOTATION_COLOR);
  const [annotationStrokeWidth, setAnnotationStrokeWidth] = useState(DEFAULT_ANNOTATION_STROKE_WIDTH);
  const [draft, setDraft] = useState<AnnotationDraft | null>(null);
  const [pendingAnnotation, setPendingAnnotation] = useState<PendingAnnotation | null>(null);
  const [moveScaleDrag, setMoveScaleDrag] = useState<MoveScaleDrag | null>(null);
  const [moveScalePreview, setMoveScalePreview] = useState<CanvasImageMoveScaleState | null>(null);
  const [imageRects, setImageRects] = useState<Record<string, AnnotationRect>>({});
  const imageRectNodePositionRef = useRef<Map<string, CanvasPoint>>(new Map());
  const [labelDraft, setLabelDraft] = useState('');
  const [selectedAnnotationId, setSelectedAnnotationId] = useState<string | undefined>();
  const [running, setRunning] = useState(false);
  const [activeAnnotationNodeId, setActiveAnnotationNodeId] = useState<string | undefined>();
  const nodeById = useMemo(() => new Map(nodes.map((node) => [node.id, node])), [nodes]);
  const selectedNode = useMemo(
    () => selectedNodeIds.length === 1 ? nodeById.get(selectedNodeIds[0]) : undefined,
    [nodeById, selectedNodeIds],
  );
  const effectiveAssetIdsForNode = useCallback((node?: CanvasNodeData) => (
    effectiveImageAssetIdsForNode(node, node ? inputPreviewAssetIdsByNodeId.get(node.id) : undefined)
  ), [inputPreviewAssetIdsByNodeId]);
  const primaryAssetIdForNode = useCallback((node?: CanvasNodeData) => (
    primaryEffectiveImageAssetId(node, node ? inputPreviewAssetIdsByNodeId.get(node.id) : undefined)
  ), [inputPreviewAssetIdsByNodeId]);
  const isNodeAnnotatable = useCallback((node?: CanvasNodeData) => (
    Boolean(node && effectiveAssetIdsForNode(node).length > 0)
  ), [effectiveAssetIdsForNode]);
  const resolveEditableNode = useCallback((nodeId?: string) => {
    const node = nodeId ? nodeById.get(nodeId) : selectedNode;
    return node && isNodeAnnotatable(node) ? node : undefined;
  }, [isNodeAnnotatable, nodeById, selectedNode]);
  const activeAnnotationNode = activeAnnotationNodeId
    ? nodeById.get(activeAnnotationNodeId)
    : selectedNode;
  const activeEditableNode = activeAnnotationNode && isNodeAnnotatable(activeAnnotationNode)
    ? activeAnnotationNode
    : selectedNode;
  const canAnnotateSelectedNode = isNodeAnnotatable(activeEditableNode);
  const selectedAnnotations = activeEditableNode?.imageEditState?.annotations ?? [];
  const selectedMoveScale = moveScalePreview ?? activeEditableNode?.imageEditState?.moveScale;

  const rememberImageRect = useCallback((nodeId: string, imageRect: AnnotationRect, nodePosition?: CanvasPoint) => {
    if (nodePosition) {
      imageRectNodePositionRef.current.set(nodeId, { ...nodePosition });
    }
    setImageRects((current) => (
      sameAnnotationRect(current[nodeId], imageRect)
        ? current
        : { ...current, [nodeId]: imageRect }
    ));
  }, []);

  useEffect(() => {
    const nodeById = new Map(nodes.map((node) => [node.id, node]));
    setImageRects((current) => {
      let next = current;
      Object.entries(current).forEach(([nodeId, imageRect]) => {
        const node = nodeById.get(nodeId);
        const anchoredPosition = imageRectNodePositionRef.current.get(nodeId);
        if (!node || !anchoredPosition) {
          return;
        }
        const dx = node.position.x - anchoredPosition.x;
        const dy = node.position.y - anchoredPosition.y;
        if (!dx && !dy) {
          return;
        }
        if (next === current) {
          next = { ...current };
        }
        next[nodeId] = {
          ...imageRect,
          x: imageRect.x + dx,
          y: imageRect.y + dy,
        };
        imageRectNodePositionRef.current.set(nodeId, { ...node.position });
      });
      return next;
    });
  }, [nodes]);

  const cancelDraft = useCallback((pointerId?: number) => {
    if (pointerId !== undefined && canvasRef.current?.hasPointerCapture?.(pointerId)) {
      canvasRef.current.releasePointerCapture(pointerId);
    }
    setDraft(null);
  }, [canvasRef]);

  const cancelMoveScaleDrag = useCallback((pointerId?: number) => {
    if (pointerId !== undefined && canvasRef.current?.hasPointerCapture?.(pointerId)) {
      canvasRef.current.releasePointerCapture(pointerId);
    }
    setMoveScaleDrag(null);
    setMoveScalePreview(null);
  }, [canvasRef]);

  const cancelPendingAnnotation = useCallback(() => {
    setPendingAnnotation(null);
    setLabelDraft('');
  }, []);

  const exitAnnotationMode = useCallback(() => {
    cancelDraft();
    cancelPendingAnnotation();
    setActiveAnnotationNodeId(undefined);
    setAnnotationMode(false);
    setToolbarExpanded(false);
    setSelectedAnnotationId(undefined);
  }, [cancelDraft, cancelPendingAnnotation]);

  const exitMoveScaleMode = useCallback(() => {
    cancelMoveScaleDrag();
    setActiveAnnotationNodeId(undefined);
    setMoveScaleMode(false);
  }, [cancelMoveScaleDrag]);

  const enterAnnotationMode = useCallback((nodeId?: string) => {
    const targetNode = resolveEditableNode(nodeId);
    if (!targetNode) {
      pushToast({ tone: 'info', title: '请先选中一张图片节点。' });
      return;
    }
    setActiveAnnotationNodeId(targetNode.id);
    selectNodes([targetNode.id]);
    const imageRect = annotationRectForElement(
      annotationSurfaceForNode(canvasRef.current, targetNode.id),
      toWorld,
    );
    if (imageRect) {
      rememberImageRect(targetNode.id, imageRect, targetNode.position);
    }
    setToolbarExpanded(true);
    setAnnotationMode(true);
    setMoveScaleMode(false);
    canvasRef.current?.focus({ preventScroll: true });
  }, [canvasRef, pushToast, rememberImageRect, resolveEditableNode, selectNodes, toWorld]);

  const enterMoveScaleMode = useCallback((nodeId?: string) => {
    const targetNode = resolveEditableNode(nodeId);
    if (!targetNode) {
      pushToast({ tone: 'info', title: '请先选中一张图片节点。' });
      return;
    }
    setActiveAnnotationNodeId(targetNode.id);
    selectNodes([targetNode.id]);
    const imageRect = annotationRectForElement(
      annotationSurfaceForNode(canvasRef.current, targetNode.id),
      toWorld,
    );
    if (imageRect) {
      rememberImageRect(targetNode.id, imageRect, targetNode.position);
    }
    cancelDraft();
    cancelPendingAnnotation();
    setSelectedAnnotationId(undefined);
    setToolbarExpanded(false);
    setAnnotationMode(false);
    setMoveScaleMode(true);
    canvasRef.current?.focus({ preventScroll: true });
  }, [
    cancelDraft,
    cancelPendingAnnotation,
    canvasRef,
    pushToast,
    rememberImageRect,
    resolveEditableNode,
    selectNodes,
    toWorld,
  ]);

  useEffect(() => {
    if (canAnnotateSelectedNode) {
      return;
    }
    setAnnotationMode(false);
    setMoveScaleMode(false);
    setToolbarExpanded(false);
    setSelectedAnnotationId(undefined);
    setDraft(null);
    setMoveScaleDrag(null);
    setMoveScalePreview(null);
    setPendingAnnotation(null);
    setLabelDraft('');
  }, [canAnnotateSelectedNode]);

  useEffect(() => {
    if ((!annotationMode && !moveScaleMode) || !activeEditableNode) {
      return;
    }
    const imageRect = annotationRectForElement(
      annotationSurfaceForNode(canvasRef.current, activeEditableNode.id),
      toWorld,
    );
    if (imageRect) {
      rememberImageRect(activeEditableNode.id, imageRect, activeEditableNode.position);
    }
  }, [
    activeEditableNode?.id,
    activeEditableNode?.position.x,
    activeEditableNode?.position.y,
    activeEditableNode?.size.width,
    activeEditableNode?.size.height,
    annotationMode,
    canvasRef,
    moveScaleMode,
    rememberImageRect,
    toWorld,
  ]);

  const setAnnotationTool = useCallback((tool: CanvasImageAnnotationType) => {
    setAnnotationToolState(tool);
    setDraft((current) => current ? { ...current, type: tool } : current);
    setPendingAnnotation((current) => current ? { ...current, type: tool } : current);
  }, []);

  const activeMoveScaleEditForNode = useCallback((node: CanvasNodeData) => (
    activeEditableNode?.id === node.id && moveScalePreview
      ? moveScalePreview
      : node.imageEditState?.moveScale
  ), [activeEditableNode?.id, moveScalePreview]);

  const handleMoveScaleNodePointerDown = useCallback((event: PointerEvent<HTMLDivElement>, nodeId: string) => {
    if (!moveScaleMode) {
      return false;
    }
    const node = nodeById.get(nodeId);
    const annotationSurface = imageAnnotationSurfaceElement(event.target);
    if (!annotationSurface && isNodeUiTarget(event.target)) {
      return false;
    }
    if (event.button !== 0) {
      return true;
    }
    if (!node || !isNodeAnnotatable(node) || nodeId !== activeEditableNode?.id || !annotationSurface) {
      event.preventDefault();
      event.stopPropagation();
      canvasRef.current?.focus({ preventScroll: true });
      return true;
    }
    event.preventDefault();
    event.stopPropagation();
    canvasRef.current?.focus({ preventScroll: true });
    canvasRef.current?.setPointerCapture?.(event.pointerId);
    selectNodes([nodeId]);

    const start = toWorld(event.clientX, event.clientY);
    const imageRect = annotationRectForElement(annotationSurface, toWorld) ?? imageAnnotationRectForNode(node);
    const normalizedStart = worldPointToMoveScalePoint(start, imageRect);
    const currentEdit = activeMoveScaleEditForNode(node);
    rememberImageRect(nodeId, imageRect, node.position);

    if (currentEdit?.targetRect) {
      const handle = moveScaleHandleAtPoint(normalizedStart, currentEdit.targetRect);
      if (handle) {
        setMoveScaleDrag({
          kind: 'resize',
          nodeId,
          imageRect,
          handle,
          originTarget: currentEdit.targetRect,
          originEdit: currentEdit,
        });
        return true;
      }
      if (pointInMoveScaleRect(normalizedStart, currentEdit.targetRect)) {
        setMoveScaleDrag({
          kind: 'move',
          nodeId,
          imageRect,
          start: normalizedStart,
          originTarget: currentEdit.targetRect,
          originEdit: currentEdit,
        });
        return true;
      }
    }

    setMoveScaleDrag({
      kind: 'select',
      nodeId,
      imageRect,
      start,
      end: start,
    });
    setMoveScalePreview(null);
    return true;
  }, [
    activeMoveScaleEditForNode,
    activeEditableNode?.id,
    canvasRef,
    isNodeAnnotatable,
    moveScaleMode,
    nodeById,
    rememberImageRect,
    selectNodes,
    toWorld,
  ]);

  const handleNodePointerDown = useCallback((event: PointerEvent<HTMLDivElement>, nodeId: string) => {
    if (handleMoveScaleNodePointerDown(event, nodeId)) {
      return true;
    }
    if (!annotationMode) {
      return false;
    }
    const node = nodeById.get(nodeId);
    const annotationSurface = imageAnnotationSurfaceElement(event.target);
    if (!annotationSurface && isNodeUiTarget(event.target)) {
      return false;
    }
    if (event.button !== 0) {
      return true;
    }
    if (!node || !isNodeAnnotatable(node) || nodeId !== activeEditableNode?.id || !annotationSurface) {
      event.preventDefault();
      event.stopPropagation();
      canvasRef.current?.focus({ preventScroll: true });
      return true;
    }
    event.preventDefault();
    event.stopPropagation();
    canvasRef.current?.focus({ preventScroll: true });
    canvasRef.current?.setPointerCapture?.(event.pointerId);
    selectNodes([nodeId]);
    setSelectedAnnotationId(undefined);
    const start = toWorld(event.clientX, event.clientY);
    const imageRect = annotationRectForElement(annotationSurface, toWorld) ?? imageAnnotationRectForNode(node);
    rememberImageRect(nodeId, imageRect, node.position);
    setDraft({
      nodeId,
      type: annotationTool,
      imageRect,
      start,
      end: start,
      color: annotationColor,
      strokeWidth: annotationStrokeWidth,
    });
    return true;
  }, [
    annotationColor,
    annotationMode,
    annotationStrokeWidth,
    annotationTool,
    activeEditableNode?.id,
    canvasRef,
    isNodeAnnotatable,
    nodeById,
    rememberImageRect,
    selectNodes,
    toWorld,
    handleMoveScaleNodePointerDown,
  ]);

  const handleCanvasPointerDown = useCallback((event: PointerEvent<HTMLDivElement>) => {
    if (moveScaleMode) {
      if (isNodeUiTarget(event.target)) {
        return false;
      }
      event.preventDefault();
      event.stopPropagation();
      canvasRef.current?.focus({ preventScroll: true });
      return true;
    }
    if (!annotationMode) {
      return false;
    }
    if (isNodeUiTarget(event.target)) {
      return false;
    }
    event.preventDefault();
    event.stopPropagation();
    canvasRef.current?.focus({ preventScroll: true });
    return true;
  }, [annotationMode, canvasRef, moveScaleMode]);

  const handlePointerMove = useCallback((event: PointerEvent<HTMLDivElement>) => {
    if (moveScaleDrag) {
      event.preventDefault();
      const world = toWorld(event.clientX, event.clientY);
      if (moveScaleDrag.kind === 'select') {
        setMoveScaleDrag((current) => current?.kind === 'select' ? { ...current, end: world } : current);
        return true;
      }

      const node = nodes.find((item) => item.id === moveScaleDrag.nodeId);
      if (!node) {
        return true;
      }
      const point = worldPointToMoveScalePoint(world, moveScaleDrag.imageRect);
      const targetRect = moveScaleDrag.kind === 'move'
        ? moveScaleRectByDelta(moveScaleDrag.originTarget, {
            x: point.x - moveScaleDrag.start.x,
            y: point.y - moveScaleDrag.start.y,
          })
        : resizeMoveScaleRect(moveScaleDrag.originTarget, moveScaleDrag.handle, point);
      setMoveScalePreview({
        ...moveScaleDrag.originEdit,
        targetRect,
        updatedAt: new Date().toISOString(),
      });
      return true;
    }
    if (!draft) {
      return false;
    }
    event.preventDefault();
    const end = toWorld(event.clientX, event.clientY);
    setDraft((current) => current ? { ...current, end } : current);
    return true;
  }, [draft, moveScaleDrag, nodes, toWorld]);

  const handlePointerUp = useCallback((event: PointerEvent<HTMLDivElement>) => {
    if (moveScaleDrag) {
      event.preventDefault();
      event.stopPropagation();
      const node = nodes.find((item) => item.id === moveScaleDrag.nodeId);
      if (!node) {
        cancelMoveScaleDrag(event.pointerId);
        return true;
      }
      if (moveScaleDrag.kind === 'select') {
        const end = toWorld(event.clientX, event.clientY);
        const distance = Math.hypot(end.x - moveScaleDrag.start.x, end.y - moveScaleDrag.start.y);
        if (distance < 8) {
          cancelMoveScaleDrag(event.pointerId);
          return true;
        }
        const sourceRect = moveScaleRectFromPoints(
          worldPointToMoveScalePoint(moveScaleDrag.start, moveScaleDrag.imageRect),
          worldPointToMoveScalePoint(end, moveScaleDrag.imageRect),
        );
        const edit = defaultMoveScaleEdit(sourceRect, node.imageEditState?.moveScale);
        updateNode(node.id, moveScaleEditPatch(node, edit));
        rememberImageRect(node.id, moveScaleDrag.imageRect, node.position);
        cancelMoveScaleDrag(event.pointerId);
        return true;
      }

      const edit = moveScalePreview ?? {
        ...moveScaleDrag.originEdit,
        updatedAt: new Date().toISOString(),
      };
      updateNode(node.id, moveScaleEditPatch(node, edit));
      rememberImageRect(node.id, moveScaleDrag.imageRect, node.position);
      cancelMoveScaleDrag(event.pointerId);
      return true;
    }
    if (!draft) {
      return false;
    }
    event.preventDefault();
    event.stopPropagation();
    const node = nodes.find((item) => item.id === draft.nodeId);
    if (!node) {
      cancelDraft(event.pointerId);
      return true;
    }
    const end = toWorld(event.clientX, event.clientY);
    const distance = Math.hypot(end.x - draft.start.x, end.y - draft.start.y);
    if (distance < 8) {
      cancelDraft(event.pointerId);
      return true;
    }
    const rect = draft.imageRect ?? imageRects[draft.nodeId] ?? imageAnnotationRectForNode(node);
    const startPoint = worldPointToAnnotationPoint(draft.start, rect);
    const endPoint = worldPointToAnnotationPoint(end, rect);
    rememberImageRect(node.id, rect, node.position);
    setPendingAnnotation({
      nodeId: node.id,
      type: draft.type,
      imageRect: rect,
      start: startPoint,
      end: endPoint,
      labelPosition: defaultAnnotationLabelPosition(draft.type, draft.start, end, rect),
      screen: screenPointForEvent(canvasRef.current, event),
    });
    setLabelDraft('');
    cancelDraft(event.pointerId);
    return true;
  }, [
    cancelDraft,
    cancelMoveScaleDrag,
    canvasRef,
    draft,
    imageRects,
    moveScaleDrag,
    moveScalePreview,
    nodes,
    rememberImageRect,
    toWorld,
    updateNode,
  ]);

  const handlePointerCancel = useCallback((event: PointerEvent<HTMLDivElement>) => {
    if (moveScaleDrag) {
      cancelMoveScaleDrag(event.pointerId);
      return true;
    }
    if (!draft) {
      return false;
    }
    cancelDraft(event.pointerId);
    return true;
  }, [cancelDraft, cancelMoveScaleDrag, draft, moveScaleDrag]);

  const commitPendingAnnotation = useCallback(() => {
    if (!pendingAnnotation) {
      return;
    }
    const node = nodes.find((item) => item.id === pendingAnnotation.nodeId);
    if (!node) {
      setPendingAnnotation(null);
      return;
    }
    const now = new Date().toISOString();
    const annotation: CanvasImageAnnotation = {
      id: createAnnotationId(),
      type: pendingAnnotation.type,
      color: annotationColor,
      strokeWidth: annotationStrokeWidth,
      start: pendingAnnotation.start,
      end: pendingAnnotation.end,
      label: labelDraft.trim(),
      labelPosition: pendingAnnotation.labelPosition,
      createdAt: now,
      updatedAt: now,
    };
    updateNode(node.id, addImageAnnotationPatch(node, annotation));
    setSelectedAnnotationId(annotation.id);
    setPendingAnnotation(null);
    setLabelDraft('');
  }, [
    annotationColor,
    annotationStrokeWidth,
    labelDraft,
    nodes,
    pendingAnnotation,
    updateNode,
  ]);

  const pendingAnnotationPreview = useMemo(() => {
    if (!pendingAnnotation) {
      return null;
    }
    const now = new Date().toISOString();
    return {
      nodeId: pendingAnnotation.nodeId,
      imageRect: pendingAnnotation.imageRect,
      annotation: {
        id: 'pending-image-annotation',
        type: pendingAnnotation.type,
        color: annotationColor,
        strokeWidth: annotationStrokeWidth,
        start: pendingAnnotation.start,
        end: pendingAnnotation.end,
        label: labelDraft.trim(),
        labelPosition: pendingAnnotation.labelPosition,
        createdAt: now,
        updatedAt: now,
      } satisfies CanvasImageAnnotation,
    };
  }, [annotationColor, annotationStrokeWidth, labelDraft, pendingAnnotation]);

  const selectAnnotation = useCallback((nodeId: string, annotationId: string) => {
    selectNodes([nodeId]);
    setActiveAnnotationNodeId(nodeId);
    setSelectedAnnotationId(annotationId);
  }, [selectNodes]);

  const deleteSelectedAnnotation = useCallback(() => {
    if (!activeEditableNode || !selectedAnnotationId) {
      return;
    }
    updateNode(activeEditableNode.id, deleteImageAnnotationPatch(activeEditableNode, selectedAnnotationId));
    setSelectedAnnotationId(undefined);
  }, [activeEditableNode, selectedAnnotationId, updateNode]);

  const clearSelectedNodeAnnotations = useCallback(() => {
    if (!activeEditableNode) {
      return;
    }
    updateNode(activeEditableNode.id, clearImageAnnotationsPatch(activeEditableNode));
    setSelectedAnnotationId(undefined);
  }, [activeEditableNode, updateNode]);

  const patchSelectedMoveScale = useCallback((patch: Partial<CanvasImageMoveScaleState>) => {
    if (!activeEditableNode) {
      return;
    }
    const current = selectedMoveScale ?? activeEditableNode.imageEditState?.moveScale;
    if (!current) {
      return;
    }
    const next: CanvasImageMoveScaleState = {
      ...current,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    setMoveScalePreview(null);
    updateNode(activeEditableNode.id, moveScaleEditPatch(activeEditableNode, next));
  }, [activeEditableNode, selectedMoveScale, updateNode]);

  const setMoveScaleOperation = useCallback((operation: CanvasImageMoveScaleOperation) => {
    patchSelectedMoveScale({ operation });
  }, [patchSelectedMoveScale]);

  const setMoveScaleStrength = useCallback((strength: number) => {
    patchSelectedMoveScale({ strength: Math.max(0, Math.min(100, Math.round(strength))) });
  }, [patchSelectedMoveScale]);

  const clearSelectedMoveScale = useCallback(() => {
    if (!activeEditableNode) {
      return;
    }
    setMoveScalePreview(null);
    updateNode(activeEditableNode.id, moveScaleEditPatch(activeEditableNode, undefined));
  }, [activeEditableNode, updateNode]);

  const undoLastAnnotation = useCallback(() => {
    if (!activeEditableNode || !selectedAnnotations.length) {
      return;
    }
    const lastAnnotation = selectedAnnotations[selectedAnnotations.length - 1];
    updateNode(activeEditableNode.id, deleteImageAnnotationPatch(activeEditableNode, lastAnnotation.id));
    setSelectedAnnotationId(undefined);
  }, [activeEditableNode, selectedAnnotations, updateNode]);

  const runSelectedAnnotatedEdit = useCallback(async () => {
    if (!activeEditableNode || !canAnnotateSelectedNode) {
      pushToast({ tone: 'error', title: 'Select an image node first.' });
      return;
    }
    const sourceAssetId = primaryAssetIdForNode(activeEditableNode);
    if (!sourceAssetId) {
      pushToast({ tone: 'error', title: 'Could not find the selected source image asset.' });
      return;
    }
    if (!selectedAnnotations.length) {
      pushToast({ tone: 'info', title: 'Add annotations before generating.' });
      return;
    }
    setRunning(true);
    try {
      pushToast({ tone: 'info', title: 'Generating revised image from annotations...' });
      const result = await runAnnotatedImageEdit({
        sourceNode: activeEditableNode,
        sourceAssetId,
        nodes,
        imageProviders,
        activeImageProviderId,
        addNode,
        updateNode,
        selectNodes,
      });
      pushToast({
        tone: 'success',
        title: 'Revised image added beside the original.',
        detail: result.resultAsset.name,
      });
      setAnnotationMode(false);
      setToolbarExpanded(false);
      setActiveAnnotationNodeId(undefined);
      setSelectedAnnotationId(undefined);
    } catch (error) {
      pushToast({
        tone: 'error',
        title: 'Annotation edit failed',
        detail: error instanceof Error ? error.message : 'Unknown error',
      });
    } finally {
      setRunning(false);
    }
  }, [
    activeImageProviderId,
    activeEditableNode,
    addNode,
    canAnnotateSelectedNode,
    imageProviders,
    nodes,
    primaryAssetIdForNode,
    pushToast,
    selectNodes,
    selectedAnnotations.length,
    updateNode,
  ]);

  const runSelectedMoveScaleEdit = useCallback(async () => {
    if (!activeEditableNode || !canAnnotateSelectedNode) {
      pushToast({ tone: 'error', title: '请先选中一张图片节点。' });
      return;
    }
    const sourceAssetId = primaryAssetIdForNode(activeEditableNode);
    if (!sourceAssetId) {
      pushToast({ tone: 'error', title: 'Could not find the selected source image asset.' });
      return;
    }
    const edit = selectedMoveScale ?? activeEditableNode.imageEditState?.moveScale;
    if (!edit?.sourceRect || !edit.targetRect) {
      pushToast({ tone: 'info', title: '请先框选产品并移动到目标位置。' });
      return;
    }
    setRunning(true);
    try {
      pushToast({ tone: 'info', title: '正在根据移动缩放框生成修改图...' });
      const result = await runMoveScaleImageEdit({
        sourceNode: {
          ...activeEditableNode,
          imageEditState: {
            ...activeEditableNode.imageEditState,
            layers: activeEditableNode.imageEditState?.layers ?? [],
            moveScale: edit,
          },
        },
        sourceAssetId,
        nodes,
        imageProviders,
        activeImageProviderId,
        addNode,
        updateNode,
        selectNodes,
      });
      pushToast({
        tone: 'success',
        title: '移动缩放结果已添加到右侧。',
        detail: result.resultAsset.name,
      });
      setMoveScaleMode(false);
      setActiveAnnotationNodeId(undefined);
      setMoveScalePreview(null);
    } catch (error) {
      pushToast({
        tone: 'error',
        title: '移动缩放生成失败',
        detail: error instanceof Error ? error.message : 'Unknown error',
      });
    } finally {
      setRunning(false);
    }
  }, [
    activeImageProviderId,
    activeEditableNode,
    addNode,
    canAnnotateSelectedNode,
    imageProviders,
    nodes,
    primaryAssetIdForNode,
    pushToast,
    selectNodes,
    selectedMoveScale,
    updateNode,
  ]);

  useEffect(() => {
    if (!annotationMode && !moveScaleMode && !pendingAnnotation) {
      return undefined;
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      if (pendingAnnotation) {
        cancelPendingAnnotation();
        return;
      }
      if (moveScaleMode) {
        exitMoveScaleMode();
        return;
      }
      exitAnnotationMode();
    }
    window.addEventListener('keydown', handleKeyDown, { capture: true });
    return () => {
      window.removeEventListener('keydown', handleKeyDown, { capture: true });
    };
  }, [
    annotationMode,
    cancelPendingAnnotation,
    exitAnnotationMode,
    exitMoveScaleMode,
    moveScaleMode,
    pendingAnnotation,
  ]);

  const moveScaleDraftPreview: MoveScaleDraftPreview | null = useMemo(() => {
    if (!moveScaleDrag || moveScaleDrag.kind !== 'select') {
      return null;
    }
    return {
      nodeId: moveScaleDrag.nodeId,
      imageRect: moveScaleDrag.imageRect,
      start: moveScaleDrag.start,
      end: moveScaleDrag.end,
    };
  }, [moveScaleDrag]);

  return {
    annotationMode,
    moveScaleMode,
    toolbarExpanded,
    setToolbarExpanded,
    setAnnotationMode,
    enterAnnotationMode,
    exitAnnotationMode,
    enterMoveScaleMode,
    exitMoveScaleMode,
    annotationTool,
    setAnnotationTool,
    annotationColor,
    setAnnotationColor,
    annotationStrokeWidth,
    setAnnotationStrokeWidth,
    draft,
    moveScaleDraftPreview,
    selectedMoveScale,
    imageRects,
    pendingAnnotation,
    pendingAnnotationPreview,
    labelDraft,
    setLabelDraft,
    selectedAnnotationId,
    selectedNode: activeEditableNode,
    activeNode: activeEditableNode,
    canAnnotateSelectedNode,
    selectedAnnotations,
    running,
    handleCanvasPointerDown,
    handleNodePointerDown,
    handlePointerMove,
    handlePointerUp,
    handlePointerCancel,
    commitPendingAnnotation,
    cancelPendingAnnotation,
    selectAnnotation,
    deleteSelectedAnnotation,
    undoLastAnnotation,
    clearSelectedNodeAnnotations,
    runSelectedAnnotatedEdit,
    setMoveScaleOperation,
    setMoveScaleStrength,
    clearSelectedMoveScale,
    runSelectedMoveScaleEdit,
  };
}
