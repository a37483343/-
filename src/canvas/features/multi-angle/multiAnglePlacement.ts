import type { CanvasNodeData, CanvasPoint, CanvasSize } from '../../../types';

const OUTPUT_GAP = 24;
const SOURCE_OFFSET = 80;
const OUTPUT_COLUMNS = 2;

export function multiAngleOutputPositions(
  sourceNode: CanvasNodeData,
  size: CanvasSize,
  count: number,
): CanvasPoint[] {
  return Array.from({ length: count }, (_, index) => ({
    x: Math.round(sourceNode.position.x + sourceNode.size.width + SOURCE_OFFSET + (index % OUTPUT_COLUMNS) * (size.width + OUTPUT_GAP)),
    y: Math.round(sourceNode.position.y + Math.floor(index / OUTPUT_COLUMNS) * (size.height + OUTPUT_GAP)),
  }));
}
