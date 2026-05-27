import { create } from 'zustand';

export type CanvasInteractionMode = 'idle' | 'interacting' | 'pan';

interface CanvasInteractionModeState {
  mode: CanvasInteractionMode;
}

export const selectCanvasIsPanning = (state: CanvasInteractionModeState) => state.mode === 'pan';

export const useCanvasInteractionModeStore = create<CanvasInteractionModeState>(() => ({
  mode: 'idle',
}));

export function setCanvasInteractionMode(mode: CanvasInteractionMode) {
  useCanvasInteractionModeStore.setState((state) => (
    state.mode === mode ? state : { mode }
  ));
}
