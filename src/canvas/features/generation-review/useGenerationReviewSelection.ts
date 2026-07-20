import { useCallback, useEffect, useMemo, useState } from 'react';
import type { CanvasGenerationHistoryItem, CanvasNodeData } from '../../../types';
import {
  generationReviewInitialIndex,
  generationReviewItems,
} from './generationReviewState';

export interface GenerationReviewSelection {
  itemCount: number;
  selectedIndex: number;
  selectedItem?: CanvasGenerationHistoryItem;
  selectRelativeItem: (direction: -1 | 1) => void;
}

export function useGenerationReviewSelection(node: CanvasNodeData): GenerationReviewSelection {
  const items = useMemo(() => generationReviewItems(node), [node]);
  const currentOutputAssetId = node.outputAssetIds?.[0];
  const itemsKey = items.map((item) => item.id).join('|');
  const [selectedIndex, setSelectedIndex] = useState(() => (
    generationReviewInitialIndex(items, currentOutputAssetId)
  ));

  useEffect(() => {
    setSelectedIndex(generationReviewInitialIndex(items, currentOutputAssetId));
  }, [currentOutputAssetId, items, itemsKey]);

  const boundedIndex = Math.min(selectedIndex, Math.max(0, items.length - 1));
  const selectRelativeItem = useCallback((direction: -1 | 1) => {
    if (items.length < 2) {
      return;
    }
    setSelectedIndex((current) => (current + direction + items.length) % items.length);
  }, [items.length]);

  return {
    itemCount: items.length,
    selectedIndex: boundedIndex,
    selectedItem: items[boundedIndex],
    selectRelativeItem,
  };
}
