import { create } from 'zustand';
import { useWorkflowStore } from '../store/workflowStore';
import {
  indexCanvasNodeRenderSnapshots,
  type CanvasNodeRenderSnapshot,
} from '../canvas/render/canvasNodeRenderSnapshot';
import type { CanvasEdgeData, CanvasNodeData, CanvasPoint } from '../types';

export type CanvasNodeId = string;
export type CanvasEdgeId = string;

export interface CanvasDataState {
  projectId?: string;
  nodes: CanvasNodeData[];
  nodesById: Record<CanvasNodeId, CanvasNodeData>;
  nodeRenderSnapshotsById: Record<CanvasNodeId, CanvasNodeRenderSnapshot>;
  nodeOrder: CanvasNodeId[];
  edges: CanvasEdgeData[];
  edgesById: Record<CanvasEdgeId, CanvasEdgeData>;
  edgeOrder: CanvasEdgeId[];
  graphVersion: number;
  setGraph: (input: { projectId?: string; nodes: CanvasNodeData[]; edges: CanvasEdgeData[] }) => void;
  applyNodePositions: (positions: Array<{ id: string; position: CanvasPoint }>) => void;
  commitNodePositions: (positions: Array<{ id: string; position: CanvasPoint }>, options?: { persist?: boolean; undo?: boolean }) => void;
}

function indexById<T extends { id: string }>(items: T[]) {
  return Object.fromEntries(items.map((item) => [item.id, item])) as Record<string, T>;
}

function idOrder<T extends { id: string }>(items: T[]) {
  return items.map((item) => item.id);
}

function sameOrder(left: string[], right: string[]) {
  return left.length === right.length && left.every((id, index) => id === right[index]);
}

function sameIndexedRefs<T>(left: Record<string, T>, right: Record<string, T>, order: string[]) {
  return order.every((id) => left[id] === right[id]);
}

export function selectCanvasNodes(state: CanvasDataState) {
  return state.nodes;
}

export function selectCanvasEdges(state: CanvasDataState) {
  return state.edges;
}

export function selectCanvasNodeById(nodeId?: CanvasNodeId) {
  return (state: CanvasDataState) => (nodeId ? state.nodesById[nodeId] : undefined);
}

export function selectCanvasNodeRenderSnapshotById(nodeId: CanvasNodeId) {
  return (state: CanvasDataState) => state.nodeRenderSnapshotsById[nodeId];
}

export function selectCanvasEdgeById(edgeId: CanvasEdgeId) {
  return (state: CanvasDataState) => state.edgesById[edgeId];
}

export const useCanvasDataStore = create<CanvasDataState>((set) => ({
  projectId: undefined,
  nodes: [],
  nodesById: {},
  nodeRenderSnapshotsById: {},
  nodeOrder: [],
  edges: [],
  edgesById: {},
  edgeOrder: [],
  graphVersion: 0,
  setGraph: ({ projectId, nodes, edges }) => {
    const nodesById = indexById(nodes);
    const nodeOrder = idOrder(nodes);
    const edgesById = indexById(edges);
    const edgeOrder = idOrder(edges);

    set((state) => {
      const nodeRenderSnapshotsById = indexCanvasNodeRenderSnapshots(nodes, state.nodeRenderSnapshotsById);
      const unchanged = state.projectId === projectId &&
        sameOrder(state.nodeOrder, nodeOrder) &&
        sameOrder(state.edgeOrder, edgeOrder) &&
        sameIndexedRefs(state.nodesById, nodesById, nodeOrder) &&
        sameIndexedRefs(state.edgesById, edgesById, edgeOrder);
      if (unchanged) {
        return state;
      }
      return {
        projectId,
        nodes,
        nodesById,
        nodeRenderSnapshotsById,
        nodeOrder,
        edges,
        edgesById,
        edgeOrder,
        graphVersion: state.graphVersion + 1,
      };
    });
  },
  applyNodePositions: (positions) => {
    if (!positions.length) {
      return;
    }
    const positionById = new Map(positions.map((item) => [item.id, item.position]));
    set((state) => {
      let changed = false;
      const nodes = state.nodes.map((node) => {
        const position = positionById.get(node.id);
        if (!position || (position.x === node.position.x && position.y === node.position.y)) {
          return node;
        }
        changed = true;
        return { ...node, position };
      });
      if (!changed) {
        return state;
      }
      return {
        ...state,
        nodes,
        nodesById: indexById(nodes),
        nodeRenderSnapshotsById: indexCanvasNodeRenderSnapshots(nodes, state.nodeRenderSnapshotsById),
        nodeOrder: idOrder(nodes),
        graphVersion: state.graphVersion + 1,
      };
    });
  },
  commitNodePositions: (positions, options) => {
    if (!positions.length) {
      return;
    }
    useCanvasDataStore.getState().applyNodePositions(positions);
    useWorkflowStore.getState().moveCanvasNodesBatch(positions, options);
  },
}));

function syncFromWorkflowState(state = useWorkflowStore.getState()) {
  useCanvasDataStore.getState().setGraph({
    projectId: state.currentProjectId,
    nodes: state.canvasNodes,
    edges: state.canvasEdges,
  });
}

syncFromWorkflowState();

const unsubscribeCanvasDataWorkflowSync = useWorkflowStore.subscribe((state, previous) => {
  if (
    state.currentProjectId === previous.currentProjectId &&
    state.canvasNodes === previous.canvasNodes &&
    state.canvasEdges === previous.canvasEdges
  ) {
    return;
  }
  syncFromWorkflowState(state);
});

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    unsubscribeCanvasDataWorkflowSync();
  });
}
