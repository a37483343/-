import type { CanvasNodeData, CanvasPoint } from '../../../types';

export interface SelectionBox {
  start: CanvasPoint;
  current: CanvasPoint;
  startWorld: CanvasPoint;
  currentWorld: CanvasPoint;
  additive: boolean;
}

export function isNodeInsideSelectionBox(node: CanvasNodeData, box: SelectionBox) {
  const left = Math.min(box.startWorld.x, box.currentWorld.x);
  const right = Math.max(box.startWorld.x, box.currentWorld.x);
  const top = Math.min(box.startWorld.y, box.currentWorld.y);
  const bottom = Math.max(box.startWorld.y, box.currentWorld.y);
  const nodeRight = node.position.x + node.size.width;
  const nodeBottom = node.position.y + node.size.height;
  return node.position.x <= right && nodeRight >= left && node.position.y <= bottom && nodeBottom >= top;
}
