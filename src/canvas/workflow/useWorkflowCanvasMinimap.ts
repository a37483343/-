import { useCallback, useMemo } from 'react';
import type { CSSProperties, MouseEvent } from 'react';
import type { CanvasMinimapEdgeItem, CanvasMinimapNodeItem } from '../../components/canvas/CanvasHud';
import type { CanvasEdgeData, CanvasNodeData, CanvasSize, CanvasViewport } from '../../types';
import { timeCanvasPerf } from '../../utils/canvasPerf';
import { canvasNodePresentationFrame } from '../render/canvasNodeGeometry';
import {
  EMPTY_MINIMAP_BOUNDS,
  minimapBoundsForCanvas,
  minimapViewportStyle,
} from '../render/canvasMinimapLayout';

const EMPTY_MINIMAP_NODES: CanvasMinimapNodeItem[] = [];
const EMPTY_MINIMAP_EDGES: CanvasMinimapEdgeItem[] = [];
const EMPTY_MINIMAP_STYLE: CSSProperties = {};

interface UseWorkflowCanvasMinimapOptions {
  showMinimap: boolean;
  nodes: CanvasNodeData[];
  selectedNodeIds: string[];
  edges: CanvasEdgeData[];
  canvasSize: CanvasSize;
  viewport: CanvasViewport;
  focusViewportAtWorldPoint: (worldX: number, worldY: number) => void;
}

export function useWorkflowCanvasMinimap({
  showMinimap,
  nodes,
  selectedNodeIds,
  edges,
  canvasSize,
  viewport,
  focusViewportAtWorldPoint,
}: UseWorkflowCanvasMinimapOptions) {
  const selectedNodeIdSet = useMemo(() => new Set(selectedNodeIds), [selectedNodeIds]);
  const presentationNodes = useMemo(
    () => nodes.map((node) => {
      const frame = canvasNodePresentationFrame(node, selectedNodeIdSet.has(node.id));
      if (frame.width === node.size.width && frame.height === node.size.height) {
        return node;
      }
      return {
        ...node,
        size: { width: frame.width, height: frame.height },
      };
    }),
    [nodes, selectedNodeIdSet],
  );
  const minimapBounds = useMemo(
    () => (
      showMinimap
        ? minimapBoundsForCanvas(presentationNodes, canvasSize)
        : EMPTY_MINIMAP_BOUNDS
    ),
    [canvasSize, presentationNodes, showMinimap],
  );

  const minimapNodes = useMemo<CanvasMinimapNodeItem[]>(
    () => {
      if (!showMinimap) {
        return EMPTY_MINIMAP_NODES;
      }
      return timeCanvasPerf('WorkflowCanvas.minimapNodes', () => presentationNodes.map((node) => {
        const centerX = node.position.x + node.size.width / 2;
        const centerY = node.position.y + node.size.height / 2;
        return {
          id: node.id,
          x: (centerX - minimapBounds.left) / minimapBounds.width,
          y: (centerY - minimapBounds.top) / minimapBounds.height,
          width: node.size.width / minimapBounds.width,
          height: node.size.height / minimapBounds.height,
        };
      }));
    },
    [minimapBounds, presentationNodes, showMinimap],
  );

  const minimapEdges = useMemo<CanvasMinimapEdgeItem[]>(() => {
    if (!showMinimap) {
      return EMPTY_MINIMAP_EDGES;
    }
    const nodePoints = new Map(minimapNodes.map((node) => [node.id, node]));
    return edges.flatMap((edge) => {
      const from = nodePoints.get(edge.fromNodeId);
      const to = nodePoints.get(edge.toNodeId);
      return from && to ? [{
        id: edge.id,
        fromX: from.x,
        fromY: from.y,
        toX: to.x,
        toY: to.y,
      }] : [];
    });
  }, [edges, minimapNodes, showMinimap]);

  const minimapViewportOverlayStyle = useMemo(
    () => (showMinimap ? minimapViewportStyle(minimapBounds, viewport, canvasSize) : EMPTY_MINIMAP_STYLE),
    [canvasSize, minimapBounds, showMinimap, viewport],
  );

  const focusMinimapPoint = useCallback((event: MouseEvent<HTMLDivElement>) => {
    const stage = event.currentTarget.querySelector<HTMLElement>('.canvas-minimap-stage');
    const rect = stage?.getBoundingClientRect() ?? event.currentTarget.getBoundingClientRect();
    const worldX = minimapBounds.left + ((event.clientX - rect.left) / rect.width) * minimapBounds.width;
    const worldY = minimapBounds.top + ((event.clientY - rect.top) / rect.height) * minimapBounds.height;
    focusViewportAtWorldPoint(worldX, worldY);
  }, [focusViewportAtWorldPoint, minimapBounds]);

  return {
    minimapNodes,
    minimapEdges,
    minimapViewportOverlayStyle,
    focusMinimapPoint,
  };
}
