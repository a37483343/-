import { describe, expect, it } from 'vitest';
import type { CanvasGenerationHistoryItem, CanvasNodeData } from '../../../types';
import {
  generationReviewInitialIndex,
  generationReviewItems,
  generationReviewReferenceAssetId,
} from './generationReviewState';

function node(patch: Partial<CanvasNodeData> = {}): CanvasNodeData {
  return {
    id: 'generator-1',
    type: 'model-call',
    title: '生成节点',
    position: { x: 0, y: 0 },
    size: { width: 420, height: 520 },
    status: 'success',
    createdAt: '2026-07-19T00:00:00.000Z',
    updatedAt: '2026-07-19T00:01:00.000Z',
    generationConfig: {
      mode: 'image',
      providerId: 'provider',
      model: 'model',
      aspectRatio: '1:1',
      imageSize: '2K',
      count: 1,
      strength: 85,
    },
    ...patch,
  };
}

function historyItem(patch: Partial<CanvasGenerationHistoryItem> = {}): CanvasGenerationHistoryItem {
  return {
    id: 'history-1',
    assetId: 'asset-history',
    providerLabel: 'Provider',
    model: 'Model',
    prompt: 'Prompt',
    aspectRatio: '1:1',
    imageSize: '2K',
    createdAt: '2026-07-19T00:01:00.000Z',
    status: 'success',
    ...patch,
  };
}

describe('generation review state', () => {
  it('keeps successful image history and adds missing current outputs', () => {
    const items = generationReviewItems(node({
      outputAssetIds: ['asset-current'],
      generationHistory: [
        historyItem(),
        historyItem({ id: 'failed', assetId: 'asset-failed', status: 'error' }),
      ],
    }));

    expect(items.map((item) => item.assetId)).toEqual(['asset-current', 'asset-history']);
  });

  it('opens on the current output when it exists in history', () => {
    const items = [
      historyItem({ id: 'new', assetId: 'asset-new' }),
      historyItem({ id: 'current', assetId: 'asset-current' }),
    ];
    expect(generationReviewInitialIndex(items, 'asset-current')).toBe(1);
  });

  it('prefers the generation-time reference snapshot', () => {
    const item = historyItem({ referenceAssetIds: ['reference-snapshot'] });
    expect(generationReviewReferenceAssetId(item, ['reference-current'])).toBe('reference-snapshot');
    expect(generationReviewReferenceAssetId(historyItem(), ['reference-current'])).toBe('reference-current');
  });
});
