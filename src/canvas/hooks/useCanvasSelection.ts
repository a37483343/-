import { useCanvasInteractionStore } from '../../stores/canvasInteractionStore';

export function useCanvasSelection() {
  return {
    selectedNodeIds: useCanvasInteractionStore((state) => state.selectedNodeIds),
    selectedEdgeId: useCanvasInteractionStore((state) => state.selectedEdgeId),
    selectionBox: useCanvasInteractionStore((state) => state.selectionBox),
    selectNode: useCanvasInteractionStore((state) => state.selectNode),
    selectNodes: useCanvasInteractionStore((state) => state.selectNodes),
    selectEdge: useCanvasInteractionStore((state) => state.selectEdge),
    setSelectionBox: useCanvasInteractionStore((state) => state.setSelectionBox),
  };
}
