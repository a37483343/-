import { useCallback, useMemo } from 'react';
import type { CSSProperties, MouseEvent } from 'react';
import type { CanvasMinimapNodeItem } from '../../components/canvas/CanvasHud';
import type { CanvasNodeData, CanvasSize, CanvasViewport } from '../../types';
import { timeCanvasPerf } from '../../utils/canvasPerf';
import {
  EMPTY_MINIMAP_BOUNDS,
  minimapBoundsForCanvas,
  minimapViewportStyle,
} from '../render/canvasMinimapLayout';
import { MINIMAP_NODE_DIMENSION } from './workflowCanvasConstants';

const EMPTY_MINIMAP_NODES: CanvasMinimapNodeItem[] = [];
const EMPTY_MINIMAP_STYLE: CSSProperties = {};

interface UseWorkflowCanvasMinimapOptions {
  showMinimap: boolean;
  nodes: CanvasNodeData[];
  canvasSize: CanvasSize;
  viewport: CanvasViewport;
  focusViewportAtWorldPoint: (worldX: number, worldY: number) => void;
}

export function useWorkflowCanvasMinimap({
  showMinimap,
  nodes,
  canvasSize,
  viewport,
  focusViewportAtWorldPoint,
}: UseWorkflowCanvasMinimapOptions) {
  const minimapBounds = useMemo(
    () => (
      showMinimap
        ? minimapBoundsForCanvas(nodes, canvasSize)
        : EMPTY_MINIMAP_BOUNDS
    ),
    [canvasSize, nodes, showMinimap],
  );

  const minimapNodes = useMemo<CanvasMinimapNodeItem[]>(
    () => {
      if (!showMinimap) {
        return EMPTY_MINIMAP_NODES;
      }
      return timeCanvasPerf('WorkflowCanvas.minimapNodes', () => nodes.map((node) => {
        const centerX = node.position.x + node.size.width / 2;
        const centerY = node.position.y + node.size.height / 2;
        return {
          id: node.id,
          left: `${((centerX - minimapBounds.left) / minimapBounds.width) * 100}%`,
          top: `${((centerY - minimapBounds.top) / minimapBounds.height) * 100}%`,
          width: MINIMAP_NODE_DIMENSION,
          height: MINIMAP_NODE_DIMENSION,
        };
      }));
    },
    [minimapBounds, nodes, showMinimap],
  );

  const minimapViewportOverlayStyle = useMemo(
    () => (showMinimap ? minimapViewportStyle(minimapBounds, viewport, canvasSize) : EMPTY_MINIMAP_STYLE),
    [canvasSize, minimapBounds, showMinimap, viewport],
  );

  const focusMinimapPoint = useCallback((event: MouseEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const worldX = minimapBounds.left + ((event.clientX - rect.left) / rect.width) * minimapBounds.width;
    const worldY = minimapBounds.top + ((event.clientY - rect.top) / rect.height) * minimapBounds.height;
    focusViewportAtWorldPoint(worldX, worldY);
  }, [focusViewportAtWorldPoint, minimapBounds]);

  return {
    minimapNodes,
    minimapViewportOverlayStyle,
    focusMinimapPoint,
  };
}
