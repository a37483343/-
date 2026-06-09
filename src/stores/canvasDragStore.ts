import { create } from 'zustand';

interface CanvasDragState {
  draggingNodeIds: string[];
  clearDraggingNodeIds: () => void;
  setDraggingNodeIds: (nodeIds: Iterable<string>) => void;
}

function sameStringList(left: string[], right: string[]) {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

export const useCanvasDragStore = create<CanvasDragState>((set) => ({
  draggingNodeIds: [],
  clearDraggingNodeIds: () => {
    set((state) => state.draggingNodeIds.length ? { draggingNodeIds: [] } : state);
  },
  setDraggingNodeIds: (nodeIds) => {
    const nextNodeIds = Array.from(new Set(nodeIds));
    set((state) => (
      sameStringList(state.draggingNodeIds, nextNodeIds)
        ? state
        : { draggingNodeIds: nextNodeIds }
    ));
  },
}));

