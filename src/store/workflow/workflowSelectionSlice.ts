import { timeCanvasPerf } from '../../utils/canvasPerf';
import {
  selectCanvasEdgeState,
  selectCanvasNodesState,
  selectCanvasNodeState,
} from './workflowCanvasMutations';
import type { WorkflowStoreSlice } from './workflowSliceTypes';

type WorkflowSelectionAction = 'selectCanvasNode' | 'selectCanvasNodes' | 'selectCanvasEdge';

export const createWorkflowSelectionSlice: WorkflowStoreSlice<WorkflowSelectionAction> = (set) => ({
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
  selectCanvasEdge: (id) => {
    set((state) => selectCanvasEdgeState(state, id));
  },
});
