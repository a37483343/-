import { useCallback } from 'react';
import type { CanvasNodeData, CanvasNodeType, CanvasPoint } from '../../types';
import {
  addEdgeCommand,
  addNodeCommand,
  canvasCommandBus,
  deleteEdgeCommand,
  deleteNodesCommand,
  moveNodesCommand,
  patchNodeCommand,
  patchNodesCommand,
  type CanvasEdgeInput,
  type CanvasMutationOptions,
} from '../core/CanvasCommandBus';

export type { CanvasEdgeInput, CanvasMutationOptions };

export function useCanvasCommands() {
  const addNode = useCallback((
    type: CanvasNodeType,
    position: CanvasPoint,
    patch?: Partial<CanvasNodeData>,
    options?: CanvasMutationOptions,
  ) => canvasCommandBus.dispatch(addNodeCommand(type, position, patch, options)), []);

  const patchNode = useCallback((
    id: string,
    patch: Partial<CanvasNodeData>,
    options?: CanvasMutationOptions,
  ) => canvasCommandBus.dispatch(patchNodeCommand(id, patch, options)), []);

  const patchNodes = useCallback((
    patches: Array<{ id: string; patch: Partial<CanvasNodeData> }>,
    options?: CanvasMutationOptions,
  ) => canvasCommandBus.dispatch(patchNodesCommand(patches, options)), []);

  const deleteNodes = useCallback((ids: string[], options?: CanvasMutationOptions) => (
    canvasCommandBus.dispatch(deleteNodesCommand(ids, options))
  ), []);

  const addEdge = useCallback((edge: CanvasEdgeInput, options?: CanvasMutationOptions) => (
    canvasCommandBus.dispatch(addEdgeCommand(edge, options))
  ), []);

  const deleteEdge = useCallback((id: string, options?: CanvasMutationOptions) => (
    canvasCommandBus.dispatch(deleteEdgeCommand(id, options))
  ), []);

  const beginTransaction = useCallback((kind: string, meta?: Record<string, unknown>) => (
    canvasCommandBus.beginTransaction(kind, meta)
  ), []);

  const commitMoveNodes = useCallback((
    positions: Array<{ id: string; position: CanvasPoint }>,
    options?: CanvasMutationOptions,
  ) => canvasCommandBus.commitTransaction(moveNodesCommand(positions, options)), []);

  const commitPatchNode = useCallback((
    id: string,
    patch: Partial<CanvasNodeData>,
    options?: CanvasMutationOptions,
  ) => canvasCommandBus.commitTransaction(patchNodeCommand(id, patch, options)), []);

  const commitTransaction = useCallback(() => {
    canvasCommandBus.commitTransaction();
  }, []);

  const cancelTransaction = useCallback(() => {
    canvasCommandBus.cancelTransaction();
  }, []);

  return {
    addNode,
    patchNode,
    patchNodes,
    deleteNodes,
    addEdge,
    deleteEdge,
    beginTransaction,
    commitMoveNodes,
    commitPatchNode,
    commitTransaction,
    cancelTransaction,
  };
}
