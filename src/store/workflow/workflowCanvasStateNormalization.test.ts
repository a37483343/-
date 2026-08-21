import { describe, expect, it } from 'vitest';
import type { CanvasEdgeData, CanvasGenerationHistoryItem, CanvasNodeData } from '../../types';
import { MAX_IMAGE_GENERATION_COUNT } from '../../canvas/imageGenerationLimits';
import { PORTS } from '../../canvas/nodeRegistry';
import { createCanvasNode } from './workflowCanvasNodeFactory';
import {
  normalizeCanvasEdges,
  normalizeCanvasNodes,
  normalizeCanvasPrefs,
} from './workflowCanvasStateNormalization';
import { normalizeGenerationConfig } from './workflowNodeConfigNormalization';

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
    expect(normalized[1].generationHistory).toHaveLength(35);
  });

  it('preserves complete generation history when a project is reloaded', () => {
    const node = createCanvasNode('image', { x: 0, y: 0 }, {
      id: 'operations-image-node',
      generationHistory: history(75),
    });

    const normalized = normalizeCanvasNodes([node], []);

    expect(normalized.find((item) => item.id === node.id)?.generationHistory).toHaveLength(75);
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
    const result = createCanvasNode('result', { x: 20, y: 0 }, { id: 'result' });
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
    const bottomResult: CanvasEdgeData = {
      id: 'bottom-result',
      fromNodeId: model.id,
      fromHandle: 'right',
      fromPortId: PORTS.generatorImagesOut,
      toNodeId: result.id,
      toHandle: 'bottom-right',
      toPortId: PORTS.imageIn,
      type: 'result',
    };
    const orphan = { ...valid, id: 'orphan', fromNodeId: 'missing' };

    expect(normalizeCanvasEdges([valid, bottomResult, orphan], [prompt, model, result])).toEqual([valid, bottomResult]);
  });

  it('fills missing canvas preferences without overwriting supplied values', () => {
    expect(normalizeCanvasPrefs({ compactTopbar: true })).toEqual({
      compactTopbar: true,
      reduceTransparency: false,
      showMinimap: true,
    });
  });

  it('keeps backward-compatible multi-angle settings and clamps invalid camera values', () => {
    const image = createCanvasNode('image', { x: 0, y: 0 }, {
      id: 'multi-angle-image',
      multiAngleState: {
        mode: 'single',
        presetId: 'custom',
        orbitPreset: 'four',
        yaw: 240,
        pitch: -90,
        distance: 3,
        fieldOfView: 12,
        roll: 45,
        lensStyle: 'wide',
        supplementalPrompt: 'Keep the subject centered.',
        preserveSubject: true,
        preserveMaterials: true,
        preserveText: false,
        providerId: 'provider-a',
        model: 'model-a',
        aspectRatio: '4:3',
        imageSize: '2K',
        variantCount: 2,
      },
    });

    const normalized = normalizeCanvasNodes([image], []);
    expect(normalized.find((node) => node.id === image.id)?.multiAngleState).toMatchObject({
      yaw: 180,
      pitch: -60,
      distance: 2.4,
      fieldOfView: 20,
      roll: 30,
      variantCount: 2,
      providerId: 'provider-a',
      aspectRatio: '4:3',
    });
  });

  it('preserves custom image provider bindings during node normalization', () => {
    const normalized = normalizeGenerationConfig({
      mode: 'image',
      imageInputMode: 'reference',
      providerId: 'image-provider-custom',
      model: 'gpt-image-2',
      aspectRatio: '16:9',
      imageSize: '2K',
      count: 1,
      strength: 0,
    }, 'image');

    expect(normalized).toMatchObject({
      imageInputMode: 'reference',
      providerId: 'image-provider-custom',
      model: 'gpt-image-2',
    });
  });

  it('preserves image generation counts above the old ten-image limit', () => {
    const normalized = normalizeGenerationConfig({
      mode: 'image',
      count: 18,
    }, 'image');

    expect(normalized?.count).toBe(18);
  });

  it('caps image generation requests at the client batch safety limit', () => {
    const normalized = normalizeGenerationConfig({
      mode: 'image',
      count: 1000,
    }, 'image');

    expect(normalized?.count).toBe(MAX_IMAGE_GENERATION_COUNT);
  });

  it('preserves valid video asset-role bindings and removes invalid persisted roles', () => {
    const normalized = normalizeGenerationConfig({
      mode: 'video',
      providerId: 'minimax-h3',
      model: 'MiniMax-H3',
      videoInputBindings: {
        ' image-a ': 'first_frame',
        'video-a': 'source_video',
        'invalid-a': 'not-a-role' as never,
      },
    }, 'video');

    expect(normalized?.videoInputBindings).toEqual({
      'image-a': 'first_frame',
      'video-a': 'source_video',
    });
  });
});
