import type {
  CanvasEdgeHandle,
  CanvasNodeData,
  CanvasNodeType,
  CanvasPoint,
  CanvasSize,
  CanvasViewport,
} from '../../../types';
import { clamp, normalizeViewport, type CanvasRect } from '../viewport/viewportGeometry';
import { isNodeInsideSelectionBox, type SelectionBox } from '../selection/selectionBox';

export type ResizeHandle = 'right' | 'bottom' | 'corner';

export type CanvasInteractionDragState =
  | {
      kind: 'node';
      pointerId: number;
    }
  | {
      kind: 'pan';
      pointerId: number;
      startX: number;
      startY: number;
      originX: number;
      originY: number;
    }
  | {
      kind: 'select';
      pointerId: number;
      additive: boolean;
    }
  | {
      kind: 'resize';
      pointerId: number;
      nodeId: string;
      handle: ResizeHandle;
      startX: number;
      startY: number;
      originSize: CanvasSize;
    }
  | {
      kind: 'connect';
      pointerId: number;
      fromNodeId: string;
      fromHandle: CanvasEdgeHandle;
      fromPortId: string;
      startWorld: CanvasPoint;
      currentWorld: CanvasPoint;
    };

export interface CanvasClientPoint {
  clientX: number;
  clientY: number;
}

const MAX_NODE_SIZE: CanvasSize = { width: 1400, height: 1200 };

export function minSizeForInteractionNode(type: CanvasNodeType): CanvasSize {
  if (type === 'api') {
    return { width: 520, height: 420 };
  }
  if (type === 'model-call' || type === 'agent' || type === 'generator') {
    return { width: 420, height: 220 };
  }
  if (type === 'result' || type === 'image') {
    return { width: 360, height: 240 };
  }
  if (type === 'prompt' || type === 'text') {
    return { width: 320, height: 180 };
  }
  return { width: 320, height: 160 };
}

export function clampInteractionNodeSize(type: CanvasNodeType, size: CanvasSize): CanvasSize {
  const min = minSizeForInteractionNode(type);
  return {
    width: Math.round(clamp(size.width, min.width, MAX_NODE_SIZE.width)),
    height: Math.round(clamp(size.height, min.height, MAX_NODE_SIZE.height)),
  };
}

export function proportionalInteractionResizeSize(type: CanvasNodeType, origin: CanvasSize, dx: number, dy: number) {
  const min = minSizeForInteractionNode(type);
  const widthScale = (origin.width + dx) / Math.max(origin.width, 1);
  const heightScale = (origin.height + dy) / Math.max(origin.height, 1);
  const dominantScale = Math.abs(widthScale - 1) >= Math.abs(heightScale - 1) ? widthScale : heightScale;
  const minScale = Math.max(min.width / origin.width, min.height / origin.height);
  const maxScale = Math.min(MAX_NODE_SIZE.width / origin.width, MAX_NODE_SIZE.height / origin.height);
  const scale = clamp(dominantScale, minScale, maxScale);

  return {
    width: Math.round(origin.width * scale),
    height: Math.round(origin.height * scale),
  };
}

export function createPanDragState(input: {
  pointerId: number;
  clientX: number;
  clientY: number;
  viewport: CanvasViewport;
}): Extract<CanvasInteractionDragState, { kind: 'pan' }> {
  return {
    kind: 'pan',
    pointerId: input.pointerId,
    startX: input.clientX,
    startY: input.clientY,
    originX: input.viewport.x,
    originY: input.viewport.y,
  };
}

export function viewportForPanDrag(
  drag: Extract<CanvasInteractionDragState, { kind: 'pan' }>,
  point: CanvasClientPoint,
  activeViewport: CanvasViewport,
  normalize: (viewport: CanvasViewport) => CanvasViewport = normalizeViewport,
) {
  return normalize({
    ...activeViewport,
    x: Math.round(drag.originX + point.clientX - drag.startX),
    y: Math.round(drag.originY + point.clientY - drag.startY),
  });
}

export function createResizeDragState(input: {
  pointerId: number;
  nodeId: string;
  handle: ResizeHandle;
  clientX: number;
  clientY: number;
  originSize: CanvasSize;
}): Extract<CanvasInteractionDragState, { kind: 'resize' }> {
  return {
    kind: 'resize',
    pointerId: input.pointerId,
    nodeId: input.nodeId,
    handle: input.handle,
    startX: input.clientX,
    startY: input.clientY,
    originSize: input.originSize,
  };
}

export function resizedNodeSizeForDrag(input: {
  drag: Extract<CanvasInteractionDragState, { kind: 'resize' }>;
  nodeType: CanvasNodeType;
  point: CanvasClientPoint;
  zoom: number;
}) {
  const dx = Math.round((input.point.clientX - input.drag.startX) / input.zoom);
  const dy = Math.round((input.point.clientY - input.drag.startY) / input.zoom);
  if (input.nodeType === 'image') {
    return proportionalInteractionResizeSize(input.nodeType, input.drag.originSize, dx, dy);
  }
  return clampInteractionNodeSize(input.nodeType, {
    width: input.drag.handle === 'bottom' ? input.drag.originSize.width : input.drag.originSize.width + dx,
    height: input.drag.handle === 'right' ? input.drag.originSize.height : input.drag.originSize.height + dy,
  });
}

export function createSelectionDragState(
  pointerId: number,
  additive: boolean,
): Extract<CanvasInteractionDragState, { kind: 'select' }> {
  return { kind: 'select', pointerId, additive };
}

export function createSelectionBox(start: CanvasPoint, startWorld: CanvasPoint, additive: boolean): SelectionBox {
  return {
    start,
    current: start,
    startWorld,
    currentWorld: startWorld,
    additive,
  };
}

export function updateSelectionBox(box: SelectionBox, current: CanvasPoint, currentWorld: CanvasPoint): SelectionBox {
  return {
    ...box,
    current,
    currentWorld,
  };
}

export function isSelectionBoxClick(box: SelectionBox, threshold = 4) {
  return Math.abs(box.current.x - box.start.x) < threshold &&
    Math.abs(box.current.y - box.start.y) < threshold;
}

export function selectionWorldRect(box: SelectionBox): Pick<CanvasRect, 'left' | 'right' | 'top' | 'bottom'> {
  return {
    left: Math.min(box.startWorld.x, box.currentWorld.x),
    right: Math.max(box.startWorld.x, box.currentWorld.x),
    top: Math.min(box.startWorld.y, box.currentWorld.y),
    bottom: Math.max(box.startWorld.y, box.currentWorld.y),
  };
}

export function selectedNodeIdsForSelectionBox(box: SelectionBox, candidates: CanvasNodeData[]) {
  if (isSelectionBoxClick(box)) {
    return [];
  }
  return candidates
    .filter((node) => isNodeInsideSelectionBox(node, box))
    .map((node) => node.id);
}
