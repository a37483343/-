import { describe, expect, it } from 'vitest';
import type { CanvasGenerationHistoryItem, CanvasNodeData } from '../../../types';
import { imageSkillResultBatches } from './ImageSkillResultBoard';

function historyItem(
  id: string,
  startedAt: string,
  createdAt = startedAt,
): CanvasGenerationHistoryItem {
  return {
    id,
    assetId: `asset-${id}`,
    providerLabel: 'Test Image Provider',
    model: 'gpt-image-2',
    prompt: 'Generate a product scene.',
    aspectRatio: '16:9',
    imageSize: '2K',
    createdAt,
    startedAt,
    endedAt: new Date(Date.parse(startedAt) + 10_000).toISOString(),
    durationMs: 10_000,
    status: 'success',
  };
}

describe('image skill result batches', () => {
  it('keeps more than four successful images visible in the result archive', () => {
    const startedAt = '2026-07-30T08:00:00.000Z';
    const node = {
      generationHistory: Array.from({ length: 8 }, (_, index) => (
        historyItem(String(index + 1), startedAt, new Date(Date.parse(startedAt) + index).toISOString())
      )),
    } as CanvasNodeData;

    const batches = imageSkillResultBatches(node);

    expect(batches).toHaveLength(1);
    expect(batches[0].items).toHaveLength(8);
    expect(batches.flatMap((batch) => batch.items).map((item) => item.id)).toEqual([
      '1', '2', '3', '4', '5', '6', '7', '8',
    ]);
  });

  it('groups results by generation run while preserving newest-first batch order', () => {
    const newerRun = '2026-07-30T09:00:00.000Z';
    const olderRun = '2026-07-30T08:00:00.000Z';
    const node = {
      generationHistory: [
        historyItem('new-1', newerRun),
        historyItem('new-2', newerRun),
        historyItem('old-1', olderRun),
        historyItem('old-2', olderRun),
      ],
    } as CanvasNodeData;

    const batches = imageSkillResultBatches(node);

    expect(batches.map((batch) => batch.items.map((item) => item.id))).toEqual([
      ['new-1', 'new-2'],
      ['old-1', 'old-2'],
    ]);
  });
});
