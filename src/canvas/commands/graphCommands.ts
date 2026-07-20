import type { CanvasCommand, CanvasCommandContext, CanvasMutationOptions } from '../core/CanvasCommandBus';
import type { CanvasEdgeData, CanvasNodeData, CanvasNodeType, CanvasPoint } from '../../types';

export type CanvasEdgeInput = Parameters<CanvasCommandContext['workflow']['addCanvasEdge']>[0];

export function addNodeCommand(
  type: CanvasNodeType,
  position: CanvasPoint,
  patch?: Partial<CanvasNodeData>,
  options?: CanvasMutationOptions,
): CanvasCommand<CanvasNodeData> {
  return {
    type: 'graph.addNode',
    label: 'Add canvas node',
    execute: ({ workflow }) => workflow.addCanvasNode(type, position, patch, options),
  };
}

export function patchNodeCommand(
  id: string,
  patch: Partial<CanvasNodeData>,
  options?: CanvasMutationOptions,
): CanvasCommand<void> {
  return {
    type: 'graph.patchNode',
    label: 'Patch canvas node',
    execute: ({ workflow }) => workflow.updateCanvasNode(id, patch, options),
  };
}

export function patchNodesCommand(
  patches: Array<{ id: string; patch: Partial<CanvasNodeData> }>,
  options?: CanvasMutationOptions,
): CanvasCommand<void> {
  return {
    type: 'graph.patchNodes',
    label: 'Patch canvas nodes',
    execute: ({ workflow }) => workflow.updateCanvasNodesBatch(patches, options),
  };
}

export function moveNodesCommand(
  positions: Array<{ id: string; position: CanvasPoint }>,
  options?: CanvasMutationOptions,
): CanvasCommand<void> {
  return {
    type: 'graph.moveNodes',
    label: 'Move canvas nodes',
    execute: ({ workflow }) => workflow.moveCanvasNodesBatch(positions, options),
  };
}

export function deleteNodesCommand(ids: string[], options?: CanvasMutationOptions): CanvasCommand<void> {
  return {
    type: 'graph.deleteNodes',
    label: 'Delete canvas nodes',
    execute: ({ workflow }) => workflow.deleteCanvasNodes(ids, options),
  };
}

export function addEdgeCommand(
  edge: CanvasEdgeInput,
  options?: CanvasMutationOptions,
): CanvasCommand<CanvasEdgeData | undefined> {
  return {
    type: 'graph.addEdge',
    label: 'Add canvas edge',
    execute: ({ workflow }) => workflow.addCanvasEdge(edge, options),
  };
}

export function addEdgesCommand(
  edges: CanvasEdgeInput[],
  options?: CanvasMutationOptions,
): CanvasCommand<CanvasEdgeData[]> {
  return {
    type: 'graph.addEdges',
    label: 'Add canvas edges',
    execute: ({ workflow }) => workflow.addCanvasEdgesBatch(edges, options),
  };
}

export function deleteEdgeCommand(id: string, options?: CanvasMutationOptions): CanvasCommand<void> {
  return {
    type: 'graph.deleteEdge',
    label: 'Delete canvas edge',
    execute: ({ workflow }) => workflow.deleteCanvasEdge(id, options),
  };
}

export function setGraphCommand(
  nodes: CanvasNodeData[],
  edges: CanvasEdgeData[],
  options?: CanvasMutationOptions,
): CanvasCommand<void> {
  return {
    type: 'graph.setGraph',
    label: 'Replace canvas graph',
    execute: ({ workflow }) => workflow.setCanvasGraph(nodes, edges, options),
  };
}

export function clearGraphCommand(options?: CanvasMutationOptions): CanvasCommand<void> {
  return {
    type: 'graph.clearGraph',
    label: 'Clear canvas graph',
    execute: ({ workflow }) => workflow.clearCanvasGraph(options),
  };
}
