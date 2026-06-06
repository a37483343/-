import { useRef, type Dispatch, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent, type RefObject, type SetStateAction } from 'react';
import {
  changeImageRefineLayerBlendMode,
  changeImageRefineLayerOpacity,
  clampNumber,
  duplicateImageRefineLayer,
  moveImageRefineLayer,
  nextTransform,
  normalizeImageLayerTransform,
  pushImageEditHistory,
  removeImageRefineLayer,
  renameImageRefineLayer,
  selectImageRefineLayer,
  setImageRefineLayerTransform,
  toggleImageRefineLayerLock,
  toggleImageRefineLayerVisibility,
  type ImageEditHistoryState,
} from '../../../canvas/features/image-refine';
import { createWorkflowId } from '../../../store/workflowStore';
import type {
  CanvasImageEditLayer,
  CanvasImageEditLayerBlendMode,
  CanvasImageEditLayerTransform,
  CanvasImageEditState,
} from '../../../types';

type ImageLayerMoveDirection = 'up' | 'down';

interface LayerDragState {
  pointerId: number;
  layerId: string;
  startX: number;
  startY: number;
  startTransform: CanvasImageEditLayerTransform;
}

interface ImageEditLayerControllerInput {
  activeLayer?: CanvasImageEditLayer;
  editState: CanvasImageEditState;
  editStateRef: RefObject<CanvasImageEditState | null>;
  maskMode: boolean;
  stageRef: RefObject<HTMLElement | null>;
  setEditHistory: Dispatch<SetStateAction<ImageEditHistoryState>>;
  commitEditState: (nextState: CanvasImageEditState, options?: { recordHistory?: boolean }) => void;
  clearRevisionCompare: () => void;
}

export function useImageEditLayerController({
  activeLayer,
  editState,
  editStateRef,
  maskMode,
  stageRef,
  setEditHistory,
  commitEditState,
  clearRevisionCompare,
}: ImageEditLayerControllerInput) {
  const layerDragRef = useRef<LayerDragState | null>(null);
  const continuousLayerEditRef = useRef(false);

  function beginContinuousLayerEdit() {
    if (continuousLayerEditRef.current) {
      return;
    }
    continuousLayerEditRef.current = true;
    setEditHistory((history) => pushImageEditHistory(history, editStateRef.current ?? editState));
  }

  function endContinuousLayerEdit() {
    continuousLayerEditRef.current = false;
  }

  function handleContinuousSliderKeyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'].includes(event.key)) {
      beginContinuousLayerEdit();
    }
  }

  const continuousSliderHandlers = {
    onPointerDown: beginContinuousLayerEdit,
    onPointerUp: endContinuousLayerEdit,
    onPointerCancel: endContinuousLayerEdit,
    onBlur: endContinuousLayerEdit,
    onKeyDown: handleContinuousSliderKeyDown,
    onKeyUp: endContinuousLayerEdit,
  };

  function selectLayer(layerId: string) {
    clearRevisionCompare();
    commitEditState(selectImageRefineLayer(editState, layerId), { recordHistory: false });
  }

  function toggleLayer(layerId: string) {
    commitEditState(toggleImageRefineLayerVisibility(editState, layerId));
  }

  function toggleLayerLock(layerId: string) {
    commitEditState(toggleImageRefineLayerLock(editState, layerId));
  }

  function changeLayerOpacity(layerId: string, opacity: number, options?: { recordHistory?: boolean }) {
    commitEditState(changeImageRefineLayerOpacity(editState, layerId, opacity), options);
  }

  function changeLayerBlendMode(layerId: string, blendMode: CanvasImageEditLayerBlendMode) {
    commitEditState(changeImageRefineLayerBlendMode(editState, layerId, blendMode));
  }

  function removeLayer(layerId: string) {
    const nextState = removeImageRefineLayer(editState, layerId);
    if (nextState) {
      commitEditState(nextState);
    }
  }

  function renameLayer(layerId: string, name: string) {
    const nextState = renameImageRefineLayer(editState, layerId, name);
    if (nextState) {
      commitEditState(nextState);
    }
  }

  function duplicateLayer(layerId: string) {
    const nextState = duplicateImageRefineLayer(editState, layerId, {
      id: createWorkflowId('image-edit-layer'),
      createdAt: new Date().toISOString(),
    });
    if (nextState) {
      commitEditState(nextState);
    }
  }

  function moveLayer(layerId: string, direction: ImageLayerMoveDirection) {
    const nextState = moveImageRefineLayer(editState, layerId, direction);
    if (nextState) {
      commitEditState(nextState);
    }
  }

  function setLayerTransform(
    layerId: string,
    transform: CanvasImageEditLayerTransform | undefined,
    options?: { recordHistory?: boolean },
  ) {
    const currentState = editStateRef.current ?? editState;
    commitEditState(setImageRefineLayerTransform(currentState, layerId, transform), options);
  }

  function patchActiveLayerTransform(patch: Partial<CanvasImageEditLayerTransform>, options?: { recordHistory?: boolean }) {
    if (!activeLayer || activeLayer.locked) {
      return;
    }
    setLayerTransform(activeLayer.id, nextTransform(activeLayer.transform, patch), options);
  }

  function resetActiveLayerTransform() {
    if (!activeLayer || activeLayer.locked) {
      return;
    }
    setLayerTransform(activeLayer.id, undefined);
  }

  function centerActiveLayer() {
    patchActiveLayerTransform({ x: 0, y: 0 });
  }

  function flipActiveLayer(axis: 'x' | 'y') {
    if (!activeLayer || activeLayer.locked) {
      return;
    }
    const transform = normalizeImageLayerTransform(activeLayer.transform);
    patchActiveLayerTransform(axis === 'x' ? { flipX: !transform.flipX } : { flipY: !transform.flipY });
  }

  function nudgeActiveLayer(deltaX: number, deltaY: number) {
    if (!activeLayer || activeLayer.locked || maskMode) {
      return;
    }
    const transform = normalizeImageLayerTransform(activeLayer.transform);
    patchActiveLayerTransform({
      x: clampNumber(transform.x + deltaX, -2, 2),
      y: clampNumber(transform.y + deltaY, -2, 2),
    });
  }

  function handleStagePointerDown(event: PointerEvent<HTMLElement>) {
    if (maskMode || !activeLayer || activeLayer.locked || event.button !== 0) {
      return;
    }
    const stage = stageRef.current;
    if (!stage) {
      return;
    }
    event.preventDefault();
    stage.setPointerCapture(event.pointerId);
    layerDragRef.current = {
      pointerId: event.pointerId,
      layerId: activeLayer.id,
      startX: event.clientX,
      startY: event.clientY,
      startTransform: normalizeImageLayerTransform(activeLayer.transform),
    };
    setEditHistory((history) => pushImageEditHistory(history, editState));
  }

  function handleStagePointerMove(event: PointerEvent<HTMLElement>) {
    const drag = layerDragRef.current;
    const stage = stageRef.current;
    if (!drag || drag.pointerId !== event.pointerId || !stage) {
      return;
    }
    const rect = stage.getBoundingClientRect();
    const deltaX = rect.width ? (event.clientX - drag.startX) / rect.width : 0;
    const deltaY = rect.height ? (event.clientY - drag.startY) / rect.height : 0;
    setLayerTransform(drag.layerId, {
      ...drag.startTransform,
      x: clampNumber(drag.startTransform.x + deltaX, -2, 2),
      y: clampNumber(drag.startTransform.y + deltaY, -2, 2),
    }, { recordHistory: false });
  }

  function finishStageTransformGesture(event: PointerEvent<HTMLElement>) {
    const drag = layerDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }
    layerDragRef.current = null;
    if (stageRef.current?.hasPointerCapture(event.pointerId)) {
      stageRef.current.releasePointerCapture(event.pointerId);
    }
  }

  return {
    beginContinuousLayerEdit,
    endContinuousLayerEdit,
    continuousSliderHandlers,
    selectLayer,
    toggleLayer,
    toggleLayerLock,
    changeLayerOpacity,
    changeLayerBlendMode,
    removeLayer,
    renameLayer,
    duplicateLayer,
    moveLayer,
    setLayerTransform,
    patchActiveLayerTransform,
    resetActiveLayerTransform,
    centerActiveLayer,
    flipActiveLayer,
    nudgeActiveLayer,
    handleStagePointerDown,
    handleStagePointerMove,
    finishStageTransformGesture,
  };
}
