import { create } from 'zustand';
import { useWorkflowStore } from '../store/workflowStore';
import type { CanvasEdgeHandle, CanvasPoint } from '../types';

export interface CanvasSelectionBoxState {
  start: CanvasPoint;
  current: CanvasPoint;
  startWorld: CanvasPoint;
  currentWorld: CanvasPoint;
  additive: boolean;
}

export interface CanvasConnectionDraftState {
  fromNodeId: string;
  fromHandle: CanvasEdgeHandle;
  fromPortId: string;
  startWorld: CanvasPoint;
  currentWorld: CanvasPoint;
}

export interface CanvasInteractionState {
  selectedNodeIds: string[];
  selectedNodeIdSet: ReadonlySet<string>;
  selectedEdgeId?: string;
  hoveredNodeId?: string;
  hoveredEdgeId?: string;
  selectionBox?: CanvasSelectionBoxState;
  connectionDraft?: CanvasConnectionDraftState;
  setHoveredNodeId: (id?: string) => void;
  setHoveredEdgeId: (id?: string) => void;
  setSelectionBox: (box?: CanvasSelectionBoxState) => void;
  setConnectionDraft: (draft?: CanvasConnectionDraftState) => void;
  selectNode: (id?: string, mode?: 'replace' | 'toggle' | 'add') => void;
  selectNodes: (ids: string[]) => void;
  selectEdge: (id?: string) => void;
}

export function selectCanvasNodeSelectionState(nodeId: string) {
  return (state: CanvasInteractionState) => ({
    selected: state.selectedNodeIdSet.has(nodeId),
    selectedNodeCount: state.selectedNodeIds.length,
  });
}

export function selectCanvasNodeSelected(nodeId: string) {
  return (state: CanvasInteractionState) => state.selectedNodeIdSet.has(nodeId);
}

export function selectCanvasSelectedNodeCount(state: CanvasInteractionState) {
  return state.selectedNodeIds.length;
}

export function selectCanvasEdgeInteractionState(edgeId: string) {
  return (state: CanvasInteractionState) => ({
    selected: state.selectedEdgeId === edgeId,
    hovered: state.hoveredEdgeId === edgeId,
  });
}

export const useCanvasInteractionStore = create<CanvasInteractionState>((set) => ({
  selectedNodeIds: [],
  selectedNodeIdSet: new Set(),
  selectedEdgeId: undefined,
  hoveredNodeId: undefined,
  hoveredEdgeId: undefined,
  selectionBox: undefined,
  connectionDraft: undefined,
  setHoveredNodeId: (id) => set((state) => (state.hoveredNodeId === id ? state : { hoveredNodeId: id })),
  setHoveredEdgeId: (id) => set((state) => (state.hoveredEdgeId === id ? state : { hoveredEdgeId: id })),
  setSelectionBox: (selectionBox) => set({ selectionBox }),
  setConnectionDraft: (connectionDraft) => set({ connectionDraft }),
  selectNode: (id, mode = 'replace') => {
    useWorkflowStore.getState().selectCanvasNode(id, mode);
  },
  selectNodes: (ids) => {
    useWorkflowStore.getState().selectCanvasNodes(ids);
  },
  selectEdge: (id) => {
    useWorkflowStore.getState().selectCanvasEdge(id);
  },
}));
