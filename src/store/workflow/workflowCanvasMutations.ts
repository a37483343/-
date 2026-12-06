import { PORTS } from '../../canvas/nodeRegistry';
import { normalizeReferenceInputHandles } from '../../canvas/referenceInputSlots';
import type { CanvasEdgeData, CanvasNodeData } from '../../types';
import { buildCanvasEdge } from './workflowCanvasEdgeNormalization';
import { canvasEdgeKey, captureCanvasUndoSnapshot, pushCanvasUndoSnapshot, sameStringList } from './workflowCanvasHistory';
import {
  normalizeCanvasEdges,
  normalizeCanvasNodes,
} from './workflowCanvasStateNormalization';
import { createDefaultWorkflowState } from './workflowInitialState';
import { createWorkflowId } from './workflowIds';
import type {
  CanvasEdgeInput,
  CanvasMutationOptions,
  WorkflowStore,
} from './workflowStoreTypes';

function canvasUndoStackForMutation(state: WorkflowStore, options?: CanvasMutationOptions) {
  return options?.undo === false || options?.persist === false
    ? state.canvasUndoStack
    : pushCanvasUndoSnapshot(state);
}

function canvasRedoStackForMutation(state: WorkflowStore, options?: CanvasMutationOptions) {
  return options?.undo === false || options?.persist === false
    ? state.canvasRedoStack
    : [];
}

function canvasNodePatchChanged(node: CanvasNodeData, patch: Partial<CanvasNodeData>) {
  return Object.entries(patch).some(([key, value]) => node[key as keyof CanvasNodeData] !== value);
}

export function addCanvasNodeState(
  state: WorkflowStore,
  node: CanvasNodeData,
  options?: CanvasMutationOptions,
): WorkflowStore {
  return {
    ...state,
    canvasNodes: [...state.canvasNodes, node],
    selectedCanvasNodeId: node.id,
    selectedCanvasNodeIds: [node.id],
    selectedCanvasEdgeId: undefined,
    canvasUndoStack: canvasUndoStackForMutation(state, options),
    canvasRedoStack: canvasRedoStackForMutation(state, options),
  };
}

export function addCanvasNodesState(
  state: WorkflowStore,
  nodes: CanvasNodeData[],
  options?: CanvasMutationOptions,
): WorkflowStore {
  if (!nodes.length) {
    return state;
  }
  return {
    ...state,
    canvasNodes: [...state.canvasNodes, ...nodes],
    selectedCanvasNodeId: nodes[0]?.id,
    selectedCanvasNodeIds: nodes.map((node) => node.id),
    selectedCanvasEdgeId: undefined,
    canvasUndoStack: canvasUndoStackForMutation(state, options),
    canvasRedoStack: canvasRedoStackForMutation(state, options),
  };
}

export function updateCanvasNodeState(
  state: WorkflowStore,
  id: string,
  patch: Partial<CanvasNodeData>,
  options?: CanvasMutationOptions,
): WorkflowStore {
  let changed = false;
  const updatedAt = new Date().toISOString();
  const canvasNodes = state.canvasNodes.map((node) => {
    if (node.id !== id || !canvasNodePatchChanged(node, patch)) {
      return node;
    }
    changed = true;
    return { ...node, ...patch, updatedAt };
  });

  if (!changed) {
    return state;
  }
  return {
    ...state,
    canvasNodes,
    canvasUndoStack: canvasUndoStackForMutation(state, options),
    canvasRedoStack: canvasRedoStackForMutation(state, options),
  };
}

export function moveCanvasNodesState(
  state: WorkflowStore,
  positions: Array<{ id: string; position: CanvasNodeData['position'] }>,
  options?: CanvasMutationOptions,
): WorkflowStore {
  const positionById = new Map(positions.map((item) => [item.id, item.position]));
  const updatedAt = new Date().toISOString();
  let changed = false;
  const canvasNodes = state.canvasNodes.map((node) => {
    const position = positionById.get(node.id);
    if (!position || (position.x === node.position.x && position.y === node.position.y)) {
      return node;
    }
    changed = true;
    return { ...node, position, updatedAt };
  });

  if (!changed) {
    return state;
  }
  return {
    ...state,
    canvasNodes,
    canvasUndoStack: canvasUndoStackForMutation(state, options),
    canvasRedoStack: canvasRedoStackForMutation(state, options),
  };
}

export function updateCanvasNodesState(
  state: WorkflowStore,
  patches: Array<{ id: string; patch: Partial<CanvasNodeData> }>,
  options?: CanvasMutationOptions,
): WorkflowStore {
  const patchById = new Map(patches.map((item) => [item.id, item.patch]));
  const updatedAt = new Date().toISOString();
  let changed = false;
  const canvasNodes = state.canvasNodes.map((node) => {
    const patch = patchById.get(node.id);
    if (!patch || !canvasNodePatchChanged(node, patch)) {
      return node;
    }
    changed = true;
    return { ...node, ...patch, updatedAt };
  });

  if (!changed) {
    return state;
  }
  return {
    ...state,
    canvasNodes,
    canvasUndoStack: canvasUndoStackForMutation(state, options),
    canvasRedoStack: canvasRedoStackForMutation(state, options),
  };
}

export function deleteCanvasNodesState(
  state: WorkflowStore,
  ids: string[],
  options?: CanvasMutationOptions,
): WorkflowStore {
  const idSet = new Set(ids);
  if (!idSet.size) {
    return state;
  }
  const canvasNodes = state.canvasNodes.filter((node) => !idSet.has(node.id));
  const canvasEdges = state.canvasEdges.filter((edge) => !idSet.has(edge.fromNodeId) && !idSet.has(edge.toNodeId));
  if (canvasNodes.length === state.canvasNodes.length && canvasEdges.length === state.canvasEdges.length) {
    return state;
  }
  const selectedCanvasNodeIds = state.selectedCanvasNodeIds.filter((nodeId) => !idSet.has(nodeId));
  return {
    ...state,
    canvasNodes,
    canvasEdges,
    selectedCanvasNodeIds,
    selectedCanvasNodeId: selectedCanvasNodeIds[0],
    selectedCanvasEdgeId: canvasEdges.some((edge) => edge.id === state.selectedCanvasEdgeId)
      ? state.selectedCanvasEdgeId
      : undefined,
    canvasUndoStack: canvasUndoStackForMutation(state, options),
    canvasRedoStack: canvasRedoStackForMutation(state, options),
  };
}

export function selectCanvasNodeState(
  state: WorkflowStore,
  id?: string,
  mode: 'replace' | 'toggle' | 'add' = 'replace',
): WorkflowStore {
  let selectedCanvasNodeIds: string[];
  if (!id) {
    selectedCanvasNodeIds = [];
  } else if (mode === 'toggle') {
    selectedCanvasNodeIds = state.selectedCanvasNodeIds.includes(id)
      ? state.selectedCanvasNodeIds.filter((nodeId) => nodeId !== id)
      : [...state.selectedCanvasNodeIds, id];
  } else if (mode === 'add') {
    selectedCanvasNodeIds = state.selectedCanvasNodeIds.includes(id)
      ? state.selectedCanvasNodeIds
      : [...state.selectedCanvasNodeIds, id];
  } else {
    selectedCanvasNodeIds = [id];
  }

  if (
    sameStringList(selectedCanvasNodeIds, state.selectedCanvasNodeIds) &&
    state.selectedCanvasNodeId === selectedCanvasNodeIds[0] &&
    state.selectedCanvasEdgeId === undefined
  ) {
    return state;
  }

  return {
    ...state,
    selectedCanvasNodeIds,
    selectedCanvasNodeId: selectedCanvasNodeIds[0],
    selectedCanvasEdgeId: undefined,
  };
}

export function selectCanvasNodesState(state: WorkflowStore, ids: string[]): WorkflowStore {
  const nodeIds = new Set(state.canvasNodes.map((node) => node.id));
  const selectedCanvasNodeIds = ids.filter((id) => nodeIds.has(id));
  if (
    sameStringList(selectedCanvasNodeIds, state.selectedCanvasNodeIds) &&
    state.selectedCanvasNodeId === selectedCanvasNodeIds[0] &&
    state.selectedCanvasEdgeId === undefined
  ) {
    return state;
  }

  return {
    ...state,
    selectedCanvasNodeIds,
    selectedCanvasNodeId: selectedCanvasNodeIds[0],
    selectedCanvasEdgeId: undefined,
  };
}

export function addCanvasEdgeState(
  state: WorkflowStore,
  edge: CanvasEdgeInput,
  options?: CanvasMutationOptions,
): { state: WorkflowStore; created?: CanvasEdgeData } {
  const fromNode = state.canvasNodes.find((node) => node.id === edge.fromNodeId);
  const toNode = state.canvasNodes.find((node) => node.id === edge.toNodeId);
  if (!fromNode || !toNode) {
    return { state };
  }
  const nextEdge = buildCanvasEdge(edge, fromNode, toNode);
  if (!nextEdge) {
    return { state };
  }
  const exists = state.canvasEdges.some(
    (item) =>
      item.fromNodeId === nextEdge.fromNodeId &&
      item.toNodeId === nextEdge.toNodeId &&
      item.fromPortId === nextEdge.fromPortId &&
      item.toPortId === nextEdge.toPortId &&
      item.type === nextEdge.type,
  );
  if (exists) {
    return { state };
  }

  return {
    created: nextEdge,
    state: {
      ...state,
      canvasEdges: [...state.canvasEdges, nextEdge],
      selectedCanvasEdgeId: nextEdge.id,
      selectedCanvasNodeIds: [],
      selectedCanvasNodeId: undefined,
      canvasUndoStack: canvasUndoStackForMutation(state, options),
    canvasRedoStack: canvasRedoStackForMutation(state, options),
    },
  };
}

export function addCanvasEdgesState(
  state: WorkflowStore,
  edges: CanvasEdgeInput[],
  options?: CanvasMutationOptions,
): { state: WorkflowStore; created: CanvasEdgeData[] } {
  const nodeById = new Map(state.canvasNodes.map((node) => [node.id, node]));
  const existing = new Set(state.canvasEdges.map(canvasEdgeKey));
  const nextEdges: CanvasEdgeData[] = [];

  edges.forEach((edge) => {
    const fromNode = nodeById.get(edge.fromNodeId);
    const toNode = nodeById.get(edge.toNodeId);
    if (!fromNode || !toNode) {
      return;
    }
    const nextEdge = buildCanvasEdge(edge, fromNode, toNode, createWorkflowId('edge'));
    if (!nextEdge) {
      return;
    }
    const key = canvasEdgeKey(nextEdge);
    if (existing.has(key)) {
      return;
    }
    existing.add(key);
    nextEdges.push(nextEdge);
  });

  if (!nextEdges.length) {
    return { state, created: [] };
  }

  return {
    created: nextEdges,
    state: {
      ...state,
      canvasEdges: [...state.canvasEdges, ...nextEdges],
      selectedCanvasEdgeId: nextEdges[nextEdges.length - 1]?.id,
      selectedCanvasNodeIds: [],
      selectedCanvasNodeId: undefined,
      canvasUndoStack: canvasUndoStackForMutation(state, options),
    canvasRedoStack: canvasRedoStackForMutation(state, options),
    },
  };
}

export function deleteCanvasEdgeState(
  state: WorkflowStore,
  id: string,
  options?: CanvasMutationOptions,
): WorkflowStore {
  const canvasEdges = normalizeReferenceInputHandles(
    state.canvasEdges.filter((edge) => edge.id !== id),
    PORTS.generatorReferencesIn,
  );
  if (canvasEdges.length === state.canvasEdges.length) {
    return state;
  }
  return {
    ...state,
    canvasEdges,
    selectedCanvasEdgeId: state.selectedCanvasEdgeId === id ? undefined : state.selectedCanvasEdgeId,
    canvasUndoStack: canvasUndoStackForMutation(state, options),
    canvasRedoStack: canvasRedoStackForMutation(state, options),
  };
}

export function selectCanvasEdgeState(state: WorkflowStore, id?: string): WorkflowStore {
  if (state.selectedCanvasEdgeId === id && !state.selectedCanvasNodeIds.length && !state.selectedCanvasNodeId) {
    return state;
  }

  return {
    ...state,
    selectedCanvasEdgeId: id,
    selectedCanvasNodeIds: [],
    selectedCanvasNodeId: undefined,
  };
}

export function setCanvasGraphState(
  state: WorkflowStore,
  nodes: CanvasNodeData[],
  edges: CanvasEdgeData[],
  options?: CanvasMutationOptions,
): WorkflowStore {
  const canvasNodes = normalizeCanvasNodes(nodes, createDefaultWorkflowState().canvasNodes);
  const canvasEdges = normalizeCanvasEdges(edges, canvasNodes);
  return {
    ...state,
    canvasNodes,
    canvasEdges,
    selectedCanvasNodeId: undefined,
    selectedCanvasNodeIds: [],
    selectedCanvasEdgeId: undefined,
    canvasUndoStack: canvasUndoStackForMutation(state, options),
    canvasRedoStack: canvasRedoStackForMutation(state, options),
  };
}

export function clearCanvasGraphState(state: WorkflowStore, options?: CanvasMutationOptions): WorkflowStore {
  if (!state.canvasNodes.length && !state.canvasEdges.length) {
    return state;
  }
  return {
    ...state,
    canvasNodes: [],
    canvasEdges: [],
    selectedCanvasNodeId: undefined,
    selectedCanvasNodeIds: [],
    selectedCanvasEdgeId: undefined,
    canvasUndoStack: canvasUndoStackForMutation(state, options),
    canvasRedoStack: canvasRedoStackForMutation(state, options),
  };
}

export function undoCanvasState(state: WorkflowStore): { state: WorkflowStore; restored: boolean } {
  const snapshot = state.canvasUndoStack.at(-1);
  if (!snapshot) {
    return { state, restored: false };
  }
  const currentSnapshot = captureCanvasUndoSnapshot(state);
  return {
    restored: true,
    state: {
      ...state,
      canvasNodes: snapshot.canvasNodes,
      canvasEdges: snapshot.canvasEdges,
      selectedCanvasNodeId: snapshot.selectedCanvasNodeId,
      selectedCanvasNodeIds: snapshot.selectedCanvasNodeIds,
      selectedCanvasEdgeId: snapshot.selectedCanvasEdgeId,
      canvasUndoStack: state.canvasUndoStack.slice(0, -1),
      canvasRedoStack: [...(state.canvasRedoStack || []), currentSnapshot],
    },
  };
}

export function redoCanvasState(state: WorkflowStore): { state: WorkflowStore; restored: boolean } {
  const snapshot = state.canvasRedoStack?.at(-1);
  if (!snapshot) {
    return { state, restored: false };
  }
  const currentSnapshot = captureCanvasUndoSnapshot(state);
  return {
    restored: true,
    state: {
      ...state,
      canvasNodes: snapshot.canvasNodes,
      canvasEdges: snapshot.canvasEdges,
      selectedCanvasNodeId: snapshot.selectedCanvasNodeId,
      selectedCanvasNodeIds: snapshot.selectedCanvasNodeIds,
      selectedCanvasEdgeId: snapshot.selectedCanvasEdgeId,
      canvasUndoStack: [...state.canvasUndoStack, currentSnapshot],
      canvasRedoStack: state.canvasRedoStack.slice(0, -1),
    },
  };
}
