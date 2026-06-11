import { create } from 'zustand';

interface CanvasDragState {
  draggingNodeIds: string[];
  draggingNodeIdSet: ReadonlySet<string>;
  clearDraggingNodeIds: () => void;
  setDraggingNodeIds: (nodeIds: Iterable<string>) => void;
}

function sameStringList(left: string[], right: string[]) {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

export function selectCanvasNodeDragging(nodeId: string) {
  return (state: CanvasDragState) => state.draggingNodeIdSet.has(nodeId);
}

export const useCanvasDragStore = create<CanvasDragState>((set) => ({
  draggingNodeIds: [],
  draggingNodeIdSet: new Set(),
  clearDraggingNodeIds: () => {
    set((state) => state.draggingNodeIds.length ? { draggingNodeIds: [], draggingNodeIdSet: new Set() } : state);
  },
  setDraggingNodeIds: (nodeIds) => {
    const nextNodeIds = Array.from(new Set(nodeIds));
    set((state) => (
      sameStringList(state.draggingNodeIds, nextNodeIds)
        ? state
        : { draggingNodeIds: nextNodeIds, draggingNodeIdSet: new Set(nextNodeIds) }
    ));
  },
}));
