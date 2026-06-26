import { useCallback, useMemo } from 'react';
import { createAnnotationId } from '../annotations/annotationGeometry';
import {
  addImageAnnotationPatch,
  clearImageAnnotationsPatch,
  deleteImageAnnotationPatch,
} from '../annotations/annotationState';
import { moveScaleEditPatch } from './annotationMoveScaleState';
import type {
  PendingAnnotation,
  UseWorkflowCanvasAnnotationCommandsOptions,
} from './workflowCanvasAnnotationCommandTypes';
import type {
  CanvasImageAnnotation,
  CanvasImageMoveScaleOperation,
  CanvasImageMoveScaleState,
  CanvasNodeData,
} from '../../types';

interface UseAnnotationMutationCommandsOptions {
  pendingAnnotation: PendingAnnotation | null;
  annotationColor: string;
  annotationStrokeWidth: number;
  labelDraft: string;
  nodeById: Map<string, CanvasNodeData>;
  activeEditableNode?: CanvasNodeData;
  selectedAnnotationId?: string;
  selectedAnnotations: CanvasImageAnnotation[];
  selectedMoveScale?: CanvasImageMoveScaleState;
  setPendingAnnotation: (annotation: PendingAnnotation | null) => void;
  setLabelDraft: (label: string) => void;
  setSelectedAnnotationId: (annotationId: string | undefined) => void;
  setActiveAnnotationNodeId: (nodeId: string | undefined) => void;
  setMoveScalePreview: (moveScale: CanvasImageMoveScaleState | null) => void;
  selectNodes: UseWorkflowCanvasAnnotationCommandsOptions['selectNodes'];
  updateNode: UseWorkflowCanvasAnnotationCommandsOptions['updateNode'];
}

export function useAnnotationMutationCommands({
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
}: UseAnnotationMutationCommandsOptions) {
  const commitPendingAnnotation = useCallback(() => {
    if (!pendingAnnotation) {
      return;
    }
    const node = nodeById.get(pendingAnnotation.nodeId);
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
    nodeById,
    pendingAnnotation,
    setLabelDraft,
    setPendingAnnotation,
    setSelectedAnnotationId,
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
  }, [selectNodes, setActiveAnnotationNodeId, setSelectedAnnotationId]);

  const deleteSelectedAnnotation = useCallback(() => {
    if (!activeEditableNode || !selectedAnnotationId) {
      return;
    }
    updateNode(activeEditableNode.id, deleteImageAnnotationPatch(activeEditableNode, selectedAnnotationId));
    setSelectedAnnotationId(undefined);
  }, [activeEditableNode, selectedAnnotationId, setSelectedAnnotationId, updateNode]);

  const clearSelectedNodeAnnotations = useCallback(() => {
    if (!activeEditableNode) {
      return;
    }
    updateNode(activeEditableNode.id, clearImageAnnotationsPatch(activeEditableNode));
    setSelectedAnnotationId(undefined);
  }, [activeEditableNode, setSelectedAnnotationId, updateNode]);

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
  }, [activeEditableNode, selectedMoveScale, setMoveScalePreview, updateNode]);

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
  }, [activeEditableNode, setMoveScalePreview, updateNode]);

  const undoLastAnnotation = useCallback(() => {
    if (!activeEditableNode || !selectedAnnotations.length) {
      return;
    }
    const lastAnnotation = selectedAnnotations[selectedAnnotations.length - 1];
    updateNode(activeEditableNode.id, deleteImageAnnotationPatch(activeEditableNode, lastAnnotation.id));
    setSelectedAnnotationId(undefined);
  }, [activeEditableNode, selectedAnnotations, setSelectedAnnotationId, updateNode]);

  return {
    commitPendingAnnotation,
    pendingAnnotationPreview,
    selectAnnotation,
    deleteSelectedAnnotation,
    clearSelectedNodeAnnotations,
    setMoveScaleOperation,
    setMoveScaleStrength,
    clearSelectedMoveScale,
    undoLastAnnotation,
  };
}
