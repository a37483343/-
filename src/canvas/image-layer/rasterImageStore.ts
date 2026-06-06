import { useEffect, type RefObject } from 'react';
import { create } from 'zustand';
import { requestCanvasRasterImageLayerDraw } from './rasterImageEvents';

export interface CanvasRasterImageSlot {
  id: string;
  assetId: string;
  alt: string;
  element: HTMLElement;
  opacity: number;
}

interface CanvasRasterImageSlotState {
  slotsById: Map<string, CanvasRasterImageSlot>;
  version: number;
  registerSlot: (slot: CanvasRasterImageSlot) => void;
  unregisterSlot: (slotId: string) => void;
  clear: () => void;
}

export const useCanvasRasterImageSlotStore = create<CanvasRasterImageSlotState>((set) => ({
  slotsById: new Map(),
  version: 0,
  registerSlot: (slot) => {
    set((state) => {
      const slotsById = new Map(state.slotsById);
      const current = slotsById.get(slot.id);
      if (
        current &&
        current.assetId === slot.assetId &&
        current.alt === slot.alt &&
        current.element === slot.element &&
        current.opacity === slot.opacity
      ) {
        return state;
      }
      slotsById.set(slot.id, slot);
      return {
        slotsById,
        version: state.version + 1,
      };
    });
    requestCanvasRasterImageLayerDraw();
  },
  unregisterSlot: (slotId) => {
    set((state) => {
      if (!state.slotsById.has(slotId)) {
        return state;
      }
      const slotsById = new Map(state.slotsById);
      slotsById.delete(slotId);
      return {
        slotsById,
        version: state.version + 1,
      };
    });
    requestCanvasRasterImageLayerDraw();
  },
  clear: () => {
    set((state) => (
      state.slotsById.size
        ? { slotsById: new Map(), version: state.version + 1 }
        : state
    ));
    requestCanvasRasterImageLayerDraw();
  },
}));

export function getCanvasRasterImageSlots() {
  return Array.from(useCanvasRasterImageSlotStore.getState().slotsById.values());
}

export function useRegisterCanvasRasterImageSlot({
  enabled,
  slotId,
  assetId,
  alt,
  elementRef,
  opacity = 1,
}: {
  enabled: boolean;
  slotId: string;
  assetId?: string;
  alt: string;
  elementRef: RefObject<HTMLElement | null>;
  opacity?: number;
}) {
  useEffect(() => {
    const element = elementRef.current;
    if (!enabled || !assetId || !element) {
      useCanvasRasterImageSlotStore.getState().unregisterSlot(slotId);
      return undefined;
    }

    useCanvasRasterImageSlotStore.getState().registerSlot({
      id: slotId,
      assetId,
      alt,
      element,
      opacity,
    });

    return () => {
      useCanvasRasterImageSlotStore.getState().unregisterSlot(slotId);
    };
  }, [alt, assetId, elementRef, enabled, opacity, slotId]);
}
