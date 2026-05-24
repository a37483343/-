import { memo, type MouseEvent } from 'react';
import type { CanvasEdgeData, CanvasEdgeHandle, CanvasNodeData, CanvasPoint } from '../../types';

interface EdgeLayerProps {
  edges: CanvasEdgeData[];
  nodeById: Map<string, CanvasNodeData>;
  selectedEdgeId?: string;
  hoveredEdgeId?: string;
  registerEdgeElement: (edgeId: string, kind: 'visible' | 'hit', element: SVGPathElement | null) => void;
  nodeHandlePoint: (node: CanvasNodeData, handle: CanvasEdgeHandle) => CanvasPoint;
  edgePath: (from: CanvasPoint, to: CanvasPoint) => string;
  onSelectEdge: (edgeId: string) => void;
  onShowEdgeCutAction: (edgeId: string, event: MouseEvent<SVGPathElement>) => void;
  onScheduleHideEdgeCutAction: () => void;
  onContextMenu: (event: MouseEvent<Element>) => void;
}

export const EdgeLayer = memo(function EdgeLayer({
  edges,
  nodeById,
  selectedEdgeId,
  hoveredEdgeId,
  registerEdgeElement,
  nodeHandlePoint,
  edgePath,
  onSelectEdge,
  onShowEdgeCutAction,
  onScheduleHideEdgeCutAction,
  onContextMenu,
}: EdgeLayerProps) {
  return (
    <svg className="canvas-edge-layer">
      {edges.map((edge) => {
        const from = nodeById.get(edge.fromNodeId);
        const to = nodeById.get(edge.toNodeId);
        if (!from || !to) {
          return null;
        }

        const runningEdge = from.status === 'running' || to.status === 'running' || from.status === 'generating' || to.status === 'generating';
        const pathD = edgePath(nodeHandlePoint(from, edge.fromHandle), nodeHandlePoint(to, edge.toHandle));
        const edgeHovered = hoveredEdgeId === edge.id;

        return (
          <g key={edge.id}>
            <path
              ref={(element) => registerEdgeElement(edge.id, 'visible', element)}
              data-edge-id={edge.id}
              className={[
                'canvas-edge',
                'connection-path',
                selectedEdgeId === edge.id ? 'is-selected active' : '',
                edgeHovered ? 'is-edge-hovered' : '',
                runningEdge ? 'is-running active' : '',
                `canvas-edge--${edge.type}`,
              ].filter(Boolean).join(' ')}
              d={pathD}
            />
            <path
              ref={(element) => registerEdgeElement(edge.id, 'hit', element)}
              data-edge-id={edge.id}
              className="canvas-edge-hit-path"
              d={pathD}
              onClick={(event) => {
                event.stopPropagation();
                onSelectEdge(edge.id);
              }}
              onMouseEnter={(event) => onShowEdgeCutAction(edge.id, event)}
              onMouseMove={(event) => onShowEdgeCutAction(edge.id, event)}
              onMouseLeave={onScheduleHideEdgeCutAction}
              onContextMenu={onContextMenu}
            />
          </g>
        );
      })}
    </svg>
  );
});
