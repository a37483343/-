import { useCallback } from 'react';
import type { CanvasEdgeData, CanvasNodeData, CanvasNodeType, CanvasPoint, CanvasPrefs, CanvasViewport } from '../../types';
import {
  canvasCommandBus,
  type CanvasMutationOptions,
} from '../core/CanvasCommandBus';
import {
  addEdgeCommand,
  addEdgesCommand,
  addNodeCommand,
  clearGraphCommand,
  deleteEdgeCommand,
  deleteNodesCommand,
  moveNodesCommand,
  patchNodeCommand,
  patchNodesCommand,
  setGraphCommand,
  type CanvasEdgeInput,
} from '../commands/graphCommands';
import {
  commitViewportCommand,
  resetViewportCommand,
  setViewportCommand,
  type SetViewportOptions,
} from '../commands/viewportCommands';
import { updateCanvasPrefsCommand } from '../commands/preferenceCommands';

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

  const addEdges = useCallback((edges: CanvasEdgeInput[], options?: CanvasMutationOptions) => (
    canvasCommandBus.dispatch(addEdgesCommand(edges, options))
  ), []);

  const deleteEdge = useCallback((id: string, options?: CanvasMutationOptions) => (
    canvasCommandBus.dispatch(deleteEdgeCommand(id, options))
  ), []);

  const setGraph = useCallback((
    nodes: CanvasNodeData[],
    edges: CanvasEdgeData[],
    options?: CanvasMutationOptions,
  ) => canvasCommandBus.dispatch(setGraphCommand(nodes, edges, options)), []);

  const clearGraph = useCallback((options?: CanvasMutationOptions) => (
    canvasCommandBus.dispatch(clearGraphCommand(options))
  ), []);

  const setViewport = useCallback((viewport: CanvasViewport, options?: SetViewportOptions) => (
    canvasCommandBus.dispatch(setViewportCommand(viewport, options))
  ), []);

  const commitViewport = useCallback((viewport: CanvasViewport) => (
    canvasCommandBus.dispatch(commitViewportCommand(viewport))
  ), []);

  const resetViewport = useCallback(() => (
    canvasCommandBus.dispatch(resetViewportCommand())
  ), []);

  const updatePrefs = useCallback((patch: Partial<CanvasPrefs>) => (
    canvasCommandBus.dispatch(updateCanvasPrefsCommand(patch))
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
    addEdges,
    deleteEdge,
    setGraph,
    clearGraph,
    setViewport,
    commitViewport,
    resetViewport,
    updatePrefs,
    beginTransaction,
    commitMoveNodes,
    commitPatchNode,
    commitTransaction,
    cancelTransaction,
  };
}
