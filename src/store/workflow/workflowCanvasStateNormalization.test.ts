import { describe, expect, it } from 'vitest';
import type { CanvasEdgeData, CanvasGenerationHistoryItem, CanvasNodeData } from '../../types';
import { PORTS } from '../../canvas/nodeRegistry';
import { createCanvasNode } from './workflowCanvasNodeFactory';
import {
  normalizeCanvasEdges,
  normalizeCanvasNodes,
  normalizeCanvasPrefs,
} from './workflowCanvasStateNormalization';

function history(count: number): CanvasGenerationHistoryItem[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `history-${index}`,
    assetId: `asset-${index}`,
    providerLabel: 'Test provider',
    model: 'test-model',
    prompt: `Prompt ${index}`,
    aspectRatio: '1:1',
    createdAt: new Date(index).toISOString(),
    status: index % 2 ? 'success' : 'error',
  }));
}

describe('workflow canvas state normalization', () => {
  it('normalizes legacy node types, statuses, references, and history', () => {
    const fallback = [createCanvasNode('model-call', { x: 0, y: 0 }, { id: 'fallback' })];
    const legacyGenerator = {
      ...createCanvasNode('model-call', { x: 10, y: 20 }),
      id: 'legacy-generator',
      type: 'generator',
      status: 'generating',
    } as unknown as CanvasNodeData;
    const prompt = {
      ...createCanvasNode('prompt', { x: 30, y: 40 }),
      id: 'prompt',
      referencedAssetIds: [' asset-a ', 'asset-a', '', 'asset-b'],
      generationHistory: history(35),
      status: 'failed',
    } as unknown as CanvasNodeData;
    const retiredDirector = {
      ...createCanvasNode('prompt', { x: 0, y: 0 }),
      id: 'retired-director',
      type: 'director',
    } as unknown as CanvasNodeData;

    const normalized = normalizeCanvasNodes([legacyGenerator, prompt, retiredDirector], fallback);

    expect(normalized.map((node) => node.id)).toEqual(['legacy-generator', 'prompt']);
    expect(normalized[0]).toMatchObject({ type: 'model-call', status: 'running' });
    expect(normalized[1]).toMatchObject({ status: 'error', referencedAssetIds: ['asset-a', 'asset-b'] });
    expect(normalized[1].generationHistory).toHaveLength(30);
  });

  it('adds a model-call node when a valid graph does not contain one', () => {
    const prompt = createCanvasNode('prompt', { x: 0, y: 0 }, { id: 'prompt' });

    const normalized = normalizeCanvasNodes([prompt], []);

    expect(normalized[0].type).toBe('model-call');
    expect(normalized[1].id).toBe(prompt.id);
  });

  it('drops orphan edges and preserves valid port-normalized edges', () => {
    const prompt = createCanvasNode('prompt', { x: 0, y: 0 }, { id: 'prompt' });
    const model = createCanvasNode('model-call', { x: 10, y: 0 }, { id: 'model' });
    const valid: CanvasEdgeData = {
      id: 'valid',
      fromNodeId: prompt.id,
      fromHandle: 'right',
      fromPortId: PORTS.textOut,
      toNodeId: model.id,
      toHandle: 'input',
      toPortId: PORTS.generatorPromptIn,
      type: 'prompt',
    };
    const orphan = { ...valid, id: 'orphan', fromNodeId: 'missing' };

    expect(normalizeCanvasEdges([valid, orphan], [prompt, model])).toEqual([valid]);
  });

  it('fills missing canvas preferences without overwriting supplied values', () => {
    expect(normalizeCanvasPrefs({ compactTopbar: true })).toEqual({
      compactTopbar: true,
      reduceTransparency: false,
      showMinimap: true,
    });
  });
});
