import { create } from 'zustand';
import {
  deleteGeneratedHistoryItem,
  listGeneratedHistoryItems,
  type GeneratedHistoryItem,
  type GeneratedHistoryMediaType,
} from '../utils/generatedHistoryStorage';

interface GeneratedHistoryStore {
  items: GeneratedHistoryItem[];
  loading: boolean;
  loaded: boolean;
  panelOpen: boolean;
  activeType: GeneratedHistoryMediaType;
  loadHistory: () => Promise<void>;
  deleteItem: (id: string) => Promise<void>;
  setPanelOpen: (open: boolean) => void;
  setActiveType: (type: GeneratedHistoryMediaType) => void;
}

export const useGeneratedHistoryStore = create<GeneratedHistoryStore>((set, get) => ({
  items: [],
  loading: false,
  loaded: false,
  panelOpen: false,
  activeType: 'image',
  loadHistory: async () => {
    if (get().loading) {
      return;
    }
    set({ loading: true });
    try {
      const items = await listGeneratedHistoryItems();
      set({ items, loaded: true, loading: false });
    } catch {
      set({ loading: false });
    }
  },
  deleteItem: async (id) => {
    await deleteGeneratedHistoryItem(id);
    set((state) => ({
      items: state.items.filter((item) => item.id !== id),
    }));
  },
  setPanelOpen: (open) => {
    set({ panelOpen: open });
    if (open && !get().loaded) {
      void get().loadHistory();
    }
  },
  setActiveType: (type) => set({ activeType: type }),
}));
