import type { CanvasNodeData } from '../../types';
import type { CanvasRect } from '../features/viewport/viewportGeometry';
import { SNAP_GRID_SIZE } from './workflowCanvasConstants';

export type AlignMode =
  | 'left'
  | 'centerX'
  | 'right'
  | 'top'
  | 'centerY'
  | 'bottom'
  | 'distributeX'
  | 'distributeY'
  | 'grid';

export function createAlignedNodePatches(
  selectedNodes: CanvasNodeData[],
  selectedBounds: CanvasRect | undefined,
  mode: AlignMode,
): Array<{ id: string; patch: Partial<CanvasNodeData> }> {
  if (!selectedNodes.length || !selectedBounds) {
    return [];
  }

  if (mode === 'grid') {
    return selectedNodes.map((node) => ({
      id: node.id,
      patch: {
        position: {
          x: Math.round(node.position.x / SNAP_GRID_SIZE) * SNAP_GRID_SIZE,
          y: Math.round(node.position.y / SNAP_GRID_SIZE) * SNAP_GRID_SIZE,
        },
      },
    }));
  }

  if (selectedNodes.length < 2) {
    return [];
  }

  if (mode === 'distributeX') {
    if (selectedNodes.length < 3) {
      return [];
    }
    const sorted = [...selectedNodes].sort((a, b) => a.position.x - b.position.x);
    const totalWidth = sorted.reduce((sum, node) => sum + node.size.width, 0);
    const gap = (selectedBounds.right - selectedBounds.left - totalWidth) / (sorted.length - 1);
    let cursor = selectedBounds.left;
    return sorted.map((node) => {
      const patch = { id: node.id, patch: { position: { ...node.position, x: Math.round(cursor) } } };
      cursor += node.size.width + gap;
      return patch;
    });
  }

  if (mode === 'distributeY') {
    if (selectedNodes.length < 3) {
      return [];
    }
    const sorted = [...selectedNodes].sort((a, b) => a.position.y - b.position.y);
    const totalHeight = sorted.reduce((sum, node) => sum + node.size.height, 0);
    const gap = (selectedBounds.bottom - selectedBounds.top - totalHeight) / (sorted.length - 1);
    let cursor = selectedBounds.top;
    return sorted.map((node) => {
      const patch = { id: node.id, patch: { position: { ...node.position, y: Math.round(cursor) } } };
      cursor += node.size.height + gap;
      return patch;
    });
  }

  return selectedNodes.map((node) => {
    const nextPosition = { ...node.position };
    if (mode === 'left') {
      nextPosition.x = selectedBounds.left;
    }
    if (mode === 'centerX') {
      nextPosition.x = Math.round(selectedBounds.centerX - node.size.width / 2);
    }
    if (mode === 'right') {
      nextPosition.x = selectedBounds.right - node.size.width;
    }
    if (mode === 'top') {
      nextPosition.y = selectedBounds.top;
    }
    if (mode === 'centerY') {
      nextPosition.y = Math.round(selectedBounds.centerY - node.size.height / 2);
    }
    if (mode === 'bottom') {
      nextPosition.y = selectedBounds.bottom - node.size.height;
    }
    return { id: node.id, patch: { position: nextPosition } };
  });
}
