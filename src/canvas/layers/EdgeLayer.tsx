import { memo, useCallback, type MouseEvent } from 'react';
import { useShallow } from 'zustand/react/shallow';
import type { CanvasEdgeHandle, CanvasNodeData, CanvasPoint } from '../../types';
import {
  selectCanvasEdgeById,
  selectCanvasNodeById,
  useCanvasDataStore,
} from '../../stores/canvasDataStore';
import {
  selectCanvasEdgeInteractionState,
  useCanvasInteractionStore,
} from '../../stores/canvasInteractionStore';
import { useCanvasRenderDiagnostics } from '../hooks/useCanvasRenderDiagnostics';

interface EdgeLayerProps {
  edgeIds: string[];
  registerEdgeElement: (edgeId: string, kind: 'visible' | 'hit', element: SVGPathElement | null) => void;
  nodeHandlePoint: (node: CanvasNodeData, handle: CanvasEdgeHandle) => CanvasPoint;
  edgePath: (from: CanvasPoint, to: CanvasPoint) => string;
  onSelectEdge: (edgeId: string) => void;
  onShowEdgeCutAction: (edgeId: string, event: MouseEvent<SVGPathElement>) => void;
  onScheduleHideEdgeCutAction: () => void;
  onContextMenu: (event: MouseEvent<Element>) => void;
}

interface EdgeItemProps extends Omit<EdgeLayerProps, 'edgeIds'> {
  edgeId: string;
}

const EdgeItem = memo(function EdgeItem({
  edgeId,
  registerEdgeElement,
  nodeHandlePoint,
  edgePath,
  onSelectEdge,
  onShowEdgeCutAction,
  onScheduleHideEdgeCutAction,
  onContextMenu,
}: EdgeItemProps) {
  const edge = useCanvasDataStore(selectCanvasEdgeById(edgeId));
  const from = useCanvasDataStore(selectCanvasNodeById(edge?.fromNodeId));
  const to = useCanvasDataStore(selectCanvasNodeById(edge?.toNodeId));
  const { selected, hovered } = useCanvasInteractionStore(useShallow(selectCanvasEdgeInteractionState(edgeId)));
  useCanvasRenderDiagnostics('EdgeItem', {
    edgeId,
    edgeType: edge?.type,
    selected,
    hovered,
  });

  const registerVisible = useCallback((element: SVGPathElement | null) => {
    registerEdgeElement(edgeId, 'visible', element);
  }, [edgeId, registerEdgeElement]);
  const registerHit = useCallback((element: SVGPathElement | null) => {
    registerEdgeElement(edgeId, 'hit', element);
  }, [edgeId, registerEdgeElement]);

  if (!edge || !from || !to) {
    return null;
  }

  const runningEdge = from.status === 'running' || to.status === 'running' || from.status === 'generating' || to.status === 'generating';
  const pathD = edgePath(nodeHandlePoint(from, edge.fromHandle), nodeHandlePoint(to, edge.toHandle));

  return (
    <g className={`canvas-edge-group ${selected ? 'is-selected' : ''} ${runningEdge ? 'is-running' : ''}`}>
      <path
        className={`canvas-edge-ambient-glow ${selected || runningEdge ? 'is-active' : ''}`}
        d={pathD}
      />
      <path
        ref={registerVisible}
        data-edge-id={edge.id}
        className={[
          'canvas-edge',
          'connection-path',
          selected ? 'is-selected active' : '',
          hovered ? 'is-edge-hovered' : '',
          runningEdge ? 'is-running active has-particle-flow' : '',
          `canvas-edge--${edge.type}`,
        ].filter(Boolean).join(' ')}
        d={pathD}
      />
      <path
        className="canvas-edge-idle-stream"
        d={pathD}
      />
      {(runningEdge || selected) ? (
        <path
          className="canvas-edge-particle-pulse"
          d={pathD}
        />
      ) : null}
      <path
        ref={registerHit}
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
});

export const EdgeLayer = memo(function EdgeLayer({
  edgeIds,
  registerEdgeElement,
  nodeHandlePoint,
  edgePath,
  onSelectEdge,
  onShowEdgeCutAction,
  onScheduleHideEdgeCutAction,
  onContextMenu,
}: EdgeLayerProps) {
  useCanvasRenderDiagnostics('EdgeLayer', { edgeCount: edgeIds.length });

  return (
    <svg className="canvas-edge-layer">
      {edgeIds.map((edgeId) => (
        <EdgeItem
          key={edgeId}
          edgeId={edgeId}
          registerEdgeElement={registerEdgeElement}
          nodeHandlePoint={nodeHandlePoint}
          edgePath={edgePath}
          onSelectEdge={onSelectEdge}
          onShowEdgeCutAction={onShowEdgeCutAction}
          onScheduleHideEdgeCutAction={onScheduleHideEdgeCutAction}
          onContextMenu={onContextMenu}
        />
      ))}
    </svg>
  );
});
