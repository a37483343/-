import { useCallback, useEffect, useMemo, useState, type PointerEvent } from 'react';
import {
  DEFAULT_ANNOTATION_COLOR,
  DEFAULT_ANNOTATION_STROKE_WIDTH,
  defaultAnnotationLabelPosition,
  imageAnnotationRectForNode,
  worldPointToAnnotationPoint,
} from '../annotations/annotationGeometry';
import {
  annotationRectForElement,
  annotationSurfaceForNode,
  imageAnnotationSurfaceElement,
  isNodeUiTarget,
  screenPointForEvent,
} from './annotationCommandDom';
import {
  defaultMoveScaleEdit,
  moveScaleEditPatch,
} from './annotationMoveScaleState';
import {
  moveScaleHandleAtPoint,
  moveScaleRectByDelta,
  moveScaleRectFromPoints,
  pointInMoveScaleRect,
  resizeMoveScaleRect,
  worldPointToMoveScalePoint,
} from '../annotations/moveScaleGeometry';
import { useAnnotationGenerationCommands } from './useAnnotationGenerationCommands';
import { useAnnotationImageRects } from './useAnnotationImageRects';
import { useAnnotationEscapeCancel } from './useAnnotationEscapeCancel';
import { moveScaleDraftPreviewForDrag } from './annotationMoveScalePreview';
import { useAnnotationEditableNodeState } from './useAnnotationEditableNodeState';
import { useAnnotationMutationCommands } from './useAnnotationMutationCommands';
import type { AnnotationDraft, MoveScaleDraftPreview } from '../layers/CanvasAnnotationLayer';
import type {
  MoveScaleDrag,
  PendingAnnotation,
  UseWorkflowCanvasAnnotationCommandsOptions,
} from './workflowCanvasAnnotationCommandTypes';
import type {
  CanvasImageAnnotationType,
  CanvasImageMoveScaleState,
  CanvasNodeData,
  CanvasPoint,
} from '../../types';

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
  const { imageRects, rememberImageRect } = useAnnotationImageRects(nodes);
  const [labelDraft, setLabelDraft] = useState('');
  const [selectedAnnotationId, setSelectedAnnotationId] = useState<string | undefined>();
  const [activeAnnotationNodeId, setActiveAnnotationNodeId] = useState<string | undefined>();
  const {
    nodeById,
    primaryAssetIdForNode,
    isNodeAnnotatable,
    resolveEditableNode,
    activeEditableNode,
    canAnnotateSelectedNode,
    selectedAnnotations,
    selectedMoveScale,
  } = useAnnotationEditableNodeState({
    nodes,
    selectedNodeIds,
    activeAnnotationNodeId,
    moveScalePreview,
    inputPreviewAssetIdsByNodeId,
  });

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

  const activateEditableNode = useCallback((nodeId?: string) => {
    const targetNode = resolveEditableNode(nodeId);
    if (!targetNode) {
      pushToast({ tone: 'info', title: '请先选中一张图片节点。' });
      return undefined;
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
    canvasRef.current?.focus({ preventScroll: true });
    return targetNode;
  }, [canvasRef, pushToast, rememberImageRect, resolveEditableNode, selectNodes, toWorld]);

  const enterAnnotationMode = useCallback((nodeId?: string) => {
    if (!activateEditableNode(nodeId)) {
      return;
    }
    setToolbarExpanded(true);
    setAnnotationMode(true);
    setMoveScaleMode(false);
  }, [activateEditableNode]);

  const enterMoveScaleMode = useCallback((nodeId?: string) => {
    if (!activateEditableNode(nodeId)) {
      return;
    }
    cancelDraft();
    cancelPendingAnnotation();
    setSelectedAnnotationId(undefined);
    setToolbarExpanded(false);
    setAnnotationMode(false);
    setMoveScaleMode(true);
  }, [activateEditableNode, cancelDraft, cancelPendingAnnotation]);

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
    if ((!annotationMode && !moveScaleMode) || isNodeUiTarget(event.target)) {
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

      if (!nodeById.has(moveScaleDrag.nodeId)) {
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
  }, [draft, moveScaleDrag, nodeById, toWorld]);

  const handlePointerUp = useCallback((event: PointerEvent<HTMLDivElement>) => {
    if (moveScaleDrag) {
      event.preventDefault();
      event.stopPropagation();
      const node = nodeById.get(moveScaleDrag.nodeId);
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
    const node = nodeById.get(draft.nodeId);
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
    nodeById,
    rememberImageRect,
    toWorld,
    updateNode,
  ]);

  const handlePointerCancel = useCallback((event: PointerEvent<HTMLDivElement>) => {
    if (!moveScaleDrag && !draft) {
      return false;
    }
    if (moveScaleDrag) {
      cancelMoveScaleDrag(event.pointerId);
    } else {
      cancelDraft(event.pointerId);
    }
    return true;
  }, [cancelDraft, cancelMoveScaleDrag, draft, moveScaleDrag]);

  const {
    commitPendingAnnotation,
    pendingAnnotationPreview,
    selectAnnotation,
    deleteSelectedAnnotation,
    clearSelectedNodeAnnotations,
    setMoveScaleOperation,
    setMoveScaleStrength,
    clearSelectedMoveScale,
    undoLastAnnotation,
  } = useAnnotationMutationCommands({
    pendingAnnotation,
    annotationColor,
    annotationStrokeWidth,
    labelDraft,
    nodeById,
    activeEditableNode,
    selectedAnnotationId,
    selectedAnnotations,
    selectedMoveScale,
    setPendingAnnotation,
    setLabelDraft,
    setSelectedAnnotationId,
    setActiveAnnotationNodeId,
    setMoveScalePreview,
    selectNodes,
    updateNode,
  });

  const handleAnnotatedEditComplete = useCallback(() => {
    setAnnotationMode(false);
    setToolbarExpanded(false);
    setActiveAnnotationNodeId(undefined);
    setSelectedAnnotationId(undefined);
  }, []);

  const handleMoveScaleEditComplete = useCallback(() => {
    setMoveScaleMode(false);
    setActiveAnnotationNodeId(undefined);
    setMoveScalePreview(null);
  }, []);

  const {
    running,
    runSelectedAnnotatedEdit,
    runSelectedMoveScaleEdit,
  } = useAnnotationGenerationCommands({
    activeEditableNode,
    canAnnotateSelectedNode,
    selectedAnnotations,
    selectedMoveScale,
    nodes,
    imageProviders,
    activeImageProviderId,
    primaryAssetIdForNode,
    addNode,
    updateNode,
    selectNodes,
    pushToast,
    onAnnotatedEditComplete: handleAnnotatedEditComplete,
    onMoveScaleEditComplete: handleMoveScaleEditComplete,
  });

  useAnnotationEscapeCancel({
    annotationMode,
    cancelPendingAnnotation,
    exitAnnotationMode,
    exitMoveScaleMode,
    moveScaleMode,
    pendingAnnotation,
  });

  const moveScaleDraftPreview: MoveScaleDraftPreview | null = useMemo(
    () => moveScaleDraftPreviewForDrag(moveScaleDrag),
    [moveScaleDrag],
  );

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

export type WorkflowCanvasAnnotationCommands = ReturnType<typeof useWorkflowCanvasAnnotationCommands>;
