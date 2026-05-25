import { useCanvasInteractionStore } from '../../stores/canvasInteractionStore';

export function useCanvasConnection() {
  return {
    connectionDraft: useCanvasInteractionStore((state) => state.connectionDraft),
    setConnectionDraft: useCanvasInteractionStore((state) => state.setConnectionDraft),
  };
}
