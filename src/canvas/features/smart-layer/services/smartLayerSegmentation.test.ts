import { describe, expect, it } from 'vitest';
import { selectSmartLayerSegmentationCandidates, smartLayerDifferenceAlpha } from './smartLayerSegmentation';

describe('smart layer segmentation helpers', () => {
  it('turns source/background pixel differences into a soft alpha value', () => {
    expect(smartLayerDifferenceAlpha(100, 100, 100, 100, 100, 100)).toBe(0);
    expect(smartLayerDifferenceAlpha(240, 20, 20, 20, 220, 220)).toBeGreaterThan(245);
    const soft = smartLayerDifferenceAlpha(120, 120, 120, 100, 100, 100);
    expect(soft).toBeGreaterThan(0);
    expect(soft).toBeLessThan(255);
  });

  it('keeps the strongest non-overlapping editable object candidates', () => {
    const selected = selectSmartLayerSegmentationCandidates([
      { id: 'product', label: '商品', bounds: { x: 0.1, y: 0.1, width: 0.5, height: 0.5 }, confidence: 0.95, editable: true },
      { id: 'duplicate', label: '重复商品', bounds: { x: 0.11, y: 0.11, width: 0.48, height: 0.48 }, confidence: 0.7, editable: true },
      { id: 'badge', label: '徽章', bounds: { x: 0.72, y: 0.1, width: 0.12, height: 0.12 }, confidence: 0.8, editable: true },
      { id: 'fixed', label: '固定装饰', bounds: { x: 0.1, y: 0.8, width: 0.1, height: 0.1 }, confidence: 1, editable: false },
    ]);
    expect(selected.map((candidate) => candidate.id)).toEqual(['product', 'badge']);
  });
});
