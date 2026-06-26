import type {
  CanvasImageMoveScaleState,
  CanvasImageTransformRect,
  CanvasNodeData,
} from '../../types';

export function moveScaleEditPatch(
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

export function defaultMoveScaleEdit(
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
