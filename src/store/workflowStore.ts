import { create } from 'zustand';
import type {
  CanvasEdgeData,
  VideoProviderConfig,
} from '../types';
import { setProviderSecret } from '../utils/localProviderSecrets';
import {
  canvasProjectRepository,
} from '../utils/projectRepository';
import { timeCanvasPerf } from '../utils/canvasPerf';
import { createCanvasNode } from './workflow/workflowCanvasNodeFactory';
import {
  normalizeDirector,
} from './workflow/workflowCanvasStateNormalization';
import { defaultNodes } from './workflow/workflowDefaults';
import { defaultImageProviders } from './workflow/workflowImageProviders';
import {
  addCanvasEdgeState,
  addCanvasEdgesState,
  addCanvasNodeState,
  addCanvasNodesState,
  clearCanvasGraphState,
  deleteCanvasEdgeState,
  deleteCanvasNodesState,
  moveCanvasNodesState,
  selectCanvasEdgeState,
  selectCanvasNodesState,
  selectCanvasNodeState,
  setCanvasGraphState,
  undoCanvasState,
  updateCanvasNodesState,
  updateCanvasNodeState,
} from './workflow/workflowCanvasMutations';
import {
  createDefaultWorkflowState,
  loadWorkflowState,
} from './workflow/workflowInitialState';
import {
  updateImageProviderConfig,
  updateVideoProviderConfig,
} from './workflow/workflowProviderUpdates';
import {
  defaultVideoProviders,
  normalizeVideoProviderProtocol,
} from './workflow/workflowVideoProviders';
import { createWorkflowId } from './workflow/workflowIds';
import {
  deferWorkflowPersistence,
  flushWorkflowPersistence,
  persistWorkflowState as persist,
  resumeWorkflowPersistence,
  suspendWorkflowPersistence,
} from './workflow/workflowPersistence';
import type {
  WorkflowStore,
} from './workflow/workflowStoreTypes';

export { createWorkflowId } from './workflow/workflowIds';
export {
  deferWorkflowPersistence,
  flushWorkflowPersistence,
  resumeWorkflowPersistence,
  suspendWorkflowPersistence,
} from './workflow/workflowPersistence';
export { createCanvasNode } from './workflow/workflowCanvasNodeFactory';

const initialProjectId = canvasProjectRepository.readCurrentProjectId();
const initialState = loadWorkflowState(initialProjectId);

export const useWorkflowStore = create<WorkflowStore>((set) => ({
  ...initialState,
  currentProjectId: initialProjectId,
  canvasUndoStack: [],
  loadProject: (projectId) => {
    flushWorkflowPersistence();
    set({
      ...loadWorkflowState(projectId),
      currentProjectId: projectId,
      canvasUndoStack: [],
    });
  },
  resetForProject: (projectId) => {
    flushWorkflowPersistence();
    const next = {
      ...createDefaultWorkflowState(projectId),
      currentProjectId: projectId,
      canvasUndoStack: [],
    };
    persist(next, { immediate: true });
    set(next);
  },
  clearProject: () => {
    flushWorkflowPersistence();
    set({
      ...createDefaultWorkflowState(),
      currentProjectId: undefined,
      canvasUndoStack: [],
    });
  },
  selectNode: (id) => {
    set((state) => {
      const next = { ...state, selectedNodeId: id };
      persist(next);
      return next;
    });
  },
  moveNode: (id, position) => {
    set((state) => {
      const nodes = state.nodes.map((node) => (node.id === id ? { ...node, position } : node));
      const next = { ...state, nodes };
      persist(next);
      return next;
    });
  },
  setViewport: (viewport, options) => {
    set((state) => {
      const next = { ...state, viewport };
      if (options?.persist !== false) {
        persist(next);
      }
      return next;
    });
  },
  commitViewport: (viewport) => {
    set((state) => {
      const next = { ...state, viewport };
      persist(next);
      return next;
    });
  },
  updateDirector: (patch) => {
    set((state) => {
      const next = { ...state, director: normalizeDirector({ ...state.director, ...patch }, state.currentProjectId) };
      persist(next);
      return next;
    });
  },
  updateModelCall: (patch) => {
    set((state) => {
      const next = { ...state, modelCall: { ...state.modelCall, ...patch } };
      persist(next);
      return next;
    });
  },
  setNodeStatus: (id, status) => {
    set((state) => {
      const nodes = state.nodes.map((node) => (node.id === id ? { ...node, status } : node));
      const next = { ...state, nodes };
      persist(next);
      return next;
    });
  },
  setShots: (shots) => {
    set((state) => {
      const selected = new Set(state.selectedShotIds);
      const next = {
        ...state,
        shots,
        selectedShotIds: shots.filter((shot) => selected.has(shot.id)).map((shot) => shot.id),
      };
      persist(next);
      return next;
    });
  },
  updateShot: (id, patch) => {
    set((state) => {
      const shots = state.shots.map((shot) =>
        shot.id === id ? { ...shot, ...patch, updatedAt: new Date().toISOString() } : shot,
      );
      const next = { ...state, shots };
      persist(next);
      return next;
    });
  },
  toggleShotSelection: (id) => {
    set((state) => {
      const selected = new Set(state.selectedShotIds);
      if (selected.has(id)) {
        selected.delete(id);
      } else {
        selected.add(id);
      }
      const next = { ...state, selectedShotIds: Array.from(selected) };
      persist(next);
      return next;
    });
  },
  selectAllShots: () => {
    set((state) => {
      const next = { ...state, selectedShotIds: state.shots.map((shot) => shot.id) };
      persist(next);
      return next;
    });
  },
  clearShotSelection: () => {
    set((state) => {
      const next = { ...state, selectedShotIds: [] };
      persist(next);
      return next;
    });
  },
  clearResults: () => {
    set((state) => {
      const nodes = state.nodes.map((node) => ({ ...node, status: 'idle' as const }));
      const next = { ...state, shots: [], selectedShotIds: [], nodes };
      persist(next);
      return next;
    });
  },
  addLog: (log, options) => {
    set((state) => {
      const next = { ...state, logs: [log, ...state.logs].slice(0, 200) };
      if (options?.persist !== false) {
        persist(next);
      }
      return next;
    });
  },
  clearLogs: () => {
    set((state) => {
      const next = { ...state, logs: [] };
      persist(next);
      return next;
    });
  },
  resetViewport: () => {
    set((state) => {
      const next = { ...state, viewport: { x: 0, y: 0, zoom: 1 } };
      persist(next);
      return next;
    });
  },
  resetNodeLayout: () => {
    set((state) => {
      const next = { ...state, nodes: defaultNodes };
      persist(next);
      return next;
    });
  },
  addCanvasNode: (type, position, patch = {}, options) => {
    const node = createCanvasNode(type, position, patch);
    set((state) => {
      const next = addCanvasNodeState(state, node, options);
      if (options?.persist !== false) {
        persist(next);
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
        persist(next);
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
        persist(next);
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
        persist(next);
      }
      return next;
    });
  },
  moveCanvasNodesBatch: (positions, options) => {
    useWorkflowStore.getState().moveCanvasNodes(positions, options);
  },
  updateCanvasNodesBatch: (patches, options) => {
    set((state) => {
      const next = updateCanvasNodesState(state, patches, options);
      if (next === state) {
        return state;
      }
      if (options?.persist !== false) {
        persist(next);
      }
      return next;
    });
  },
  persistCanvasState: () => {
    persist(useWorkflowStore.getState(), { immediate: true });
  },
  deleteCanvasNode: (id, options) => {
    useWorkflowStore.getState().deleteCanvasNodes([id], options);
  },
  deleteCanvasNodes: (ids, options) => {
    set((state) => {
      const next = deleteCanvasNodesState(state, ids, options);
      if (next === state) {
        return state;
      }
      if (options?.persist !== false) {
        persist(next);
      }
      return next;
    });
  },
  selectCanvasNode: (id, mode = 'replace') => {
    timeCanvasPerf('workflowStore.selectCanvasNode', () => set((state) => {
      return selectCanvasNodeState(state, id, mode);
    }));
  },
  selectCanvasNodes: (ids) => {
    timeCanvasPerf('workflowStore.selectCanvasNodes', () => set((state) => {
      return selectCanvasNodesState(state, ids);
    }));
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
        persist(result.state);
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
        persist(result.state);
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
        persist(next);
      }
      return next;
    });
  },
  selectCanvasEdge: (id) => {
    set((state) => {
      return selectCanvasEdgeState(state, id);
    });
  },
  setCanvasGraph: (nodes, edges, options) => {
    set((state) => {
      const next = setCanvasGraphState(state, nodes, edges, options);
      if (options?.persist !== false) {
        persist(next, { immediate: true });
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
        persist(next, { immediate: true });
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
      persist(result.state, { immediate: true });
      return result.state;
    });
    return restored;
  },
  updateCanvasPrefs: (patch) => {
    set((state) => {
      const next = { ...state, canvasPrefs: { ...state.canvasPrefs, ...patch } };
      persist(next);
      return next;
    });
  },
  updateImageProvider: (id, patch) => {
    if ('apiKey' in patch) {
      setProviderSecret('image', id, patch.apiKey);
    }
    set((state) => {
      const imageProviders = state.imageProviders.map((provider) => (
        provider.id === id
          ? updateImageProviderConfig(provider, patch)
          : provider
      ));
      const next = { ...state, imageProviders };
      persist(next);
      return next;
    });
  },
  setActiveImageProvider: (id) => {
    set((state) => {
      const next = { ...state, activeImageProviderId: id };
      persist(next);
      return next;
    });
  },
  updateVideoProvider: (id, patch) => {
    if ('apiKey' in patch) {
      setProviderSecret('video', id, patch.apiKey);
    }
    set((state) => {
      const videoProviders = state.videoProviders.map((provider) => (
        provider.id === id
          ? updateVideoProviderConfig(provider, patch)
          : provider
      ));
      const next = { ...state, videoProviders };
      persist(next);
      return next;
    });
  },
  setActiveVideoProvider: (id) => {
    set((state) => {
      const next = { ...state, activeVideoProviderId: id };
      persist(next);
      return next;
    });
  },
  addVideoProvider: (protocol = 'seedance-relay') => {
    const normalizedProtocol = normalizeVideoProviderProtocol(protocol);
    const fallback = defaultVideoProviders.find((provider) => provider.protocol === normalizedProtocol) ?? defaultVideoProviders[1];
    const id = createWorkflowId('video-provider');
    set((state) => {
      const provider: VideoProviderConfig = {
        ...fallback,
        id,
        label: `${fallback.label} ${state.videoProviders.filter((item) => item.protocol === normalizedProtocol).length + 1}`,
        baseUrl: normalizedProtocol === 'ark-content-generation' ? fallback.baseUrl : '',
        apiKey: '',
        status: 'idle',
        error: undefined,
        lastCheckedAt: undefined,
      };
      const next = {
        ...state,
        videoProviders: [...state.videoProviders, provider],
        activeVideoProviderId: id,
      };
      persist(next);
      return next;
    });
    return id;
  },
  deleteVideoProvider: (id) => {
    let deleted = false;
    set((state) => {
      if (state.videoProviders.length <= 1) {
        return state;
      }
      const videoProviders = state.videoProviders.filter((provider) => provider.id !== id);
      if (videoProviders.length === state.videoProviders.length) {
        return state;
      }
      setProviderSecret('video', id, '');
      const next = {
        ...state,
        videoProviders,
        activeVideoProviderId: state.activeVideoProviderId === id
          ? videoProviders[0].id
          : state.activeVideoProviderId,
      };
      persist(next);
      deleted = true;
      return next;
    });
    return deleted;
  },
}));
