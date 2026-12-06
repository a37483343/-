import type { CanvasEdgeData } from '../../types';
import { createCanvasNode } from './workflowCanvasNodeFactory';
import {
  addCanvasEdgeState,
  addCanvasEdgesState,
  addCanvasNodeState,
  addCanvasNodesState,
  clearCanvasGraphState,
  deleteCanvasEdgeState,
  deleteCanvasNodesState,
  moveCanvasNodesState,
  setCanvasGraphState,
  undoCanvasState,
  redoCanvasState,
  updateCanvasNodesState,
  updateCanvasNodeState,
} from './workflowCanvasMutations';
import { persistWorkflowState } from './workflowPersistence';
import type { WorkflowStoreSlice } from './workflowSliceTypes';

type WorkflowGraphAction =
  | 'addCanvasNode'
  | 'addCanvasNodesBatch'
  | 'updateCanvasNode'
  | 'moveCanvasNodes'
  | 'moveCanvasNodesBatch'
  | 'updateCanvasNodesBatch'
  | 'persistCanvasState'
  | 'deleteCanvasNode'
  | 'deleteCanvasNodes'
  | 'addCanvasEdge'
  | 'addCanvasEdgesBatch'
  | 'deleteCanvasEdge'
  | 'setCanvasGraph'
  | 'clearCanvasGraph'
  | 'undoCanvas'
  | 'redoCanvas';

export const createWorkflowGraphSlice: WorkflowStoreSlice<WorkflowGraphAction> = (set, get) => ({
  addCanvasNode: (type, position, patch = {}, options) => {
    const node = createCanvasNode(type, position, patch);
    set((state) => {
      const next = addCanvasNodeState(state, node, options);
      if (options?.persist !== false) {
        persistWorkflowState(next);
      }
      return next;
    });
    return node;
  },
  addCanvasNodesBatch: (nodeInputs, options) => {
    if (!nodeInputs.length) {
      return [];
    }
    const createdNodes = nodeInputs.map((input) => createCanvasNode(input.type, input.position, input.patch ?? {}));
    set((state) => {
      const next = addCanvasNodesState(state, createdNodes, options);
      if (options?.persist !== false) {
        persistWorkflowState(next);
      }
      return next;
    });
    return createdNodes;
  },
  updateCanvasNode: (id, patch, options) => {
    set((state) => {
      const next = updateCanvasNodeState(state, id, patch, options);
      if (next === state) {
        return state;
      }
      if (options?.persist !== false) {
        persistWorkflowState(next);
      }
      return next;
    });
  },
  moveCanvasNodes: (positions, options) => {
    set((state) => {
      const next = moveCanvasNodesState(state, positions, options);
      if (next === state) {
        return state;
      }
      if (options?.persist !== false) {
        persistWorkflowState(next);
      }
      return next;
    });
  },
  moveCanvasNodesBatch: (positions, options) => {
    get().moveCanvasNodes(positions, options);
  },
  updateCanvasNodesBatch: (patches, options) => {
    set((state) => {
      const next = updateCanvasNodesState(state, patches, options);
      if (next === state) {
        return state;
      }
      if (options?.persist !== false) {
        persistWorkflowState(next);
      }
      return next;
    });
  },
  persistCanvasState: () => {
    persistWorkflowState(get(), { immediate: true });
  },
  deleteCanvasNode: (id, options) => {
    get().deleteCanvasNodes([id], options);
  },
  deleteCanvasNodes: (ids, options) => {
    set((state) => {
      const next = deleteCanvasNodesState(state, ids, options);
      if (next === state) {
        return state;
      }
      if (options?.persist !== false) {
        persistWorkflowState(next);
      }
      return next;
    });
  },
  addCanvasEdge: (edge, options) => {
    let created: CanvasEdgeData | undefined;
    set((state) => {
      const result = addCanvasEdgeState(state, edge, options);
      if (result.state === state) {
        return state;
      }
      created = result.created;
      if (options?.persist !== false) {
        persistWorkflowState(result.state);
      }
      return result.state;
    });
    return created;
  },
  addCanvasEdgesBatch: (edges, options) => {
    if (!edges.length) {
      return [];
    }
    let created: CanvasEdgeData[] = [];
    set((state) => {
      const result = addCanvasEdgesState(state, edges, options);
      if (result.state === state) {
        return state;
      }
      created = result.created;
      if (options?.persist !== false) {
        persistWorkflowState(result.state);
      }
      return result.state;
    });
    return created;
  },
  deleteCanvasEdge: (id, options) => {
    set((state) => {
      const next = deleteCanvasEdgeState(state, id, options);
      if (next === state) {
        return state;
      }
      if (options?.persist !== false) {
        persistWorkflowState(next);
      }
      return next;
    });
  },
  setCanvasGraph: (nodes, edges, options) => {
    set((state) => {
      const next = setCanvasGraphState(state, nodes, edges, options);
      if (options?.persist !== false) {
        persistWorkflowState(next, { immediate: true });
      }
      return next;
    });
  },
  clearCanvasGraph: (options) => {
    set((state) => {
      const next = clearCanvasGraphState(state, options);
      if (next === state) {
        return state;
      }
      if (options?.persist !== false) {
        persistWorkflowState(next, { immediate: true });
      }
      return next;
    });
  },
  undoCanvas: () => {
    let restored = false;
    set((state) => {
      const result = undoCanvasState(state);
      if (!result.restored) {
        return state;
      }
      restored = true;
      persistWorkflowState(result.state, { immediate: true });
      return result.state;
    });
    return restored;
  },
  redoCanvas: () => {
    let restored = false;
    set((state) => {
      const result = redoCanvasState(state);
      if (!result.restored) {
        return state;
      }
      restored = true;
      persistWorkflowState(result.state, { immediate: true });
      return result.state;
    });
    return restored;
  },
});
