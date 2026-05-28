import { memo, type PointerEvent } from 'react';
import { Scissors } from 'lucide-react';
import type { CanvasPoint } from '../../types';

interface EdgeCutActionState {
  edgeId: string;
  world: CanvasPoint;
}

interface InteractionLayerProps {
  edgeCutAction: EdgeCutActionState | null;
  registerConnectionDraftElement: (element: SVGPathElement | null) => void;
  onClearEdgeCutHideTimer: () => void;
  onScheduleHideEdgeCutAction: () => void;
  onCutEdge: (edgeId: string) => void;
}

export const InteractionLayer = memo(function InteractionLayer({
  edgeCutAction,
  registerConnectionDraftElement,
  onClearEdgeCutHideTimer,
  onScheduleHideEdgeCutAction,
  onCutEdge,
}: InteractionLayerProps) {
  return (
    <>
      <svg className="canvas-edge-layer canvas-interaction-edge-layer">
        <path
          ref={registerConnectionDraftElement}
          className="canvas-edge connection-path canvas-edge--draft active"
          style={{ display: 'none' }}
        />
      </svg>

      {edgeCutAction ? (
        <button
          className="edge-cut-button"
          type="button"
          title="断开连接"
          style={{
            left: edgeCutAction.world.x,
            top: edgeCutAction.world.y,
          }}
          onPointerEnter={onClearEdgeCutHideTimer}
          onPointerLeave={onScheduleHideEdgeCutAction}
          onPointerDown={(event: PointerEvent<HTMLButtonElement>) => {
            event.preventDefault();
            event.stopPropagation();
            if (event.button === 0) {
              onCutEdge(edgeCutAction.edgeId);
            }
          }}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
          }}
        >
          <Scissors size={16} />
        </button>
      ) : null}
    </>
  );
});
