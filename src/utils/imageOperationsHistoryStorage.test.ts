import { describe, expect, it } from 'vitest';
import type { CanvasGenerationHistoryItem } from '../types';
import { mergeImageOperationsHistory } from './imageOperationsHistoryStorage';

function historyItem(id: string, assetId = `asset-${id}`): CanvasGenerationHistoryItem {
  return {
    id,
    assetId,
    providerLabel: 'Provider',
    model: 'image-model',
    prompt: `Prompt ${id}`,
    aspectRatio: '1:1',
    imageSize: '1K',
    createdAt: `2026-08-16T00:00:0${id.length}.000Z`,
    status: 'success',
  };
}

describe('image operations history archive', () => {
  it('keeps current history order and restores only missing archived items', () => {
    const current = [historyItem('new'), historyItem('shared', 'current-asset')];
    const archived = [historyItem('shared', 'archived-asset'), historyItem('old')];

    expect(mergeImageOperationsHistory(current, archived)).toEqual([
      current[0],
      current[1],
      archived[1],
    ]);
  });
});
