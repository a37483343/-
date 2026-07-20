import { useMemo, type PointerEvent } from 'react';
import { useStableEvent } from '../hooks/useStableCanvasValues';
import type { CanvasNodeData } from '../../types';
import type { WorkflowCanvasAnnotationCommands } from './useWorkflowCanvasAnnotationCommands';
import type { WorkflowCanvasWorldLayerProps } from './workflowCanvasLayerProps';

interface UseWorkflowCanvasAnnotationEventBridgeOptions {
  annotationCommands: WorkflowCanvasAnnotationCommands;
  startCreateMenuGesture: (event: PointerEvent<HTMLDivElement>) => boolean;
  startCanvasPointer: (event: PointerEvent<HTMLDivElement>) => void;
  moveDrag: (event: PointerEvent<HTMLDivElement>) => void;
  stopDrag: (event: PointerEvent<HTMLDivElement>) => void;
  cancelDrag: (event: PointerEvent<HTMLDivElement>) => void;
  startNodeDrag: (event: PointerEvent<HTMLDivElement>, nodeId: string) => void;
}

export function useWorkflowCanvasAnnotationEventBridge({
  annotationCommands,
  startCreateMenuGesture,
  startCanvasPointer,
  moveDrag,
  stopDrag,
  cancelDrag,
  startNodeDrag,
}: UseWorkflowCanvasAnnotationEventBridgeOptions) {
  const handleCanvasPointerDown = useStableEvent((event: PointerEvent<HTMLDivElement>) => {
    if (annotationCommands.handleCanvasPointerDown(event)) {
      return;
    }
    if (startCreateMenuGesture(event)) {
      return;
    }
    startCanvasPointer(event);
  });
  const handleCanvasPointerMove = useStableEvent((event: PointerEvent<HTMLDivElement>) => {
    if (annotationCommands.handlePointerMove(event)) {
      return;
    }
    moveDrag(event);
  });
  const handleCanvasPointerUp = useStableEvent((event: PointerEvent<HTMLDivElement>) => {
    if (annotationCommands.handlePointerUp(event)) {
      return;
    }
    stopDrag(event);
  });
  const handleCanvasPointerCancel = useStableEvent((event: PointerEvent<HTMLDivElement>) => {
    if (annotationCommands.handlePointerCancel(event)) {
      return;
    }
    cancelDrag(event);
  });
  const handleCanvasNodePointerDown = useStableEvent((event: PointerEvent<HTMLDivElement>, nodeId: string) => {
    if (annotationCommands.handleNodePointerDown(event, nodeId)) {
      return;
    }
    startNodeDrag(event, nodeId);
  });
  const handleStartAnnotation = useStableEvent((node: CanvasNodeData) => {
    annotationCommands.enterAnnotationMode(node.id);
  });
  const handleStartMoveScale = useStableEvent((node: CanvasNodeData) => {
    annotationCommands.enterMoveScaleMode(node.id);
  });
  const handleRunSelectedMoveScaleEdit = useStableEvent(() => {
    void annotationCommands.runSelectedMoveScaleEdit();
  });
  const annotationActiveMoveScale = useMemo<WorkflowCanvasWorldLayerProps['annotationLayer']['activeMoveScale']>(() => (
    annotationCommands.selectedNode ? {
      nodeId: annotationCommands.selectedNode.id,
      edit: annotationCommands.selectedMoveScale,
      running: annotationCommands.running,
    } : undefined
  ), [annotationCommands.running, annotationCommands.selectedMoveScale, annotationCommands.selectedNode]);

  return {
    handleCanvasPointerDown,
    handleCanvasPointerMove,
    handleCanvasPointerUp,
    handleCanvasPointerCancel,
    handleCanvasNodePointerDown,
    handleStartAnnotation,
    handleStartMoveScale,
    handleRunSelectedMoveScaleEdit,
    annotationActiveMoveScale,
  };
}
