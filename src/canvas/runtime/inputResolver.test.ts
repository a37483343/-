import { describe, expect, it } from 'vitest';
import type { CanvasNodeData } from '../../types';
import { resolveGeneratorReferenceAssetIds } from './inputResolver';

const baseNode: CanvasNodeData = {
  id: 'generator',
  type: 'image',
  title: 'Generator',
  position: { x: 0, y: 0 },
  size: { width: 320, height: 240 },
  status: 'idle',
  createdAt: '2026-08-05T00:00:00.000Z',
  updatedAt: '2026-08-05T00:00:00.000Z',
};

describe('resolveGeneratorReferenceAssetIds', () => {
  it('keeps directly uploaded image-skill references without canvas edges', () => {
    const node: CanvasNodeData = {
      ...baseNode,
      referencedAssetIds: ['product-upload', 'extra-upload'],
      generationConfig: {
        mode: 'image',
        providerId: 'provider',
        model: 'gpt-image-2',
        aspectRatio: '1:1',
        imageSize: '2K',
        count: 1,
        strength: 0.8,
        imageSkill: {
          skillId: 'listing',
          skillVersion: 1,
          platform: 'amazon',
          stylePreset: 'default',
          brief: '',
          referenceSlots: { product: 'product-upload' },
        },
      },
    };

    expect(resolveGeneratorReferenceAssetIds(node, [], [])).toEqual([
      'product-upload',
      'extra-upload',
    ]);
  });

  it('orders product, style, and scene before additional uploads', () => {
    const node: CanvasNodeData = {
      ...baseNode,
      referencedAssetIds: ['scene-upload', 'product-upload', 'extra-upload'],
      generationConfig: {
        mode: 'image',
        providerId: 'provider',
        model: 'gpt-image-2',
        aspectRatio: '1:1',
        imageSize: '2K',
        count: 1,
        strength: 0.8,
        imageSkill: {
          skillId: 'listing',
          skillVersion: 1,
          platform: 'amazon',
          stylePreset: 'default',
          brief: '',
          referenceSlots: {
            product: 'product-upload',
            style: 'style-upload',
            scene: 'scene-upload',
          },
        },
      },
    };

    expect(resolveGeneratorReferenceAssetIds(node, ['connected-upload'], ['mentioned-upload'])).toEqual([
      'product-upload',
      'style-upload',
      'scene-upload',
      'extra-upload',
      'mentioned-upload',
    ]);
  });

  it('preserves canvas selection behavior outside the image-skill workbench', () => {
    const node: CanvasNodeData = {
      ...baseNode,
      referencedAssetIds: ['connected-b', 'stale-upload'],
    };

    expect(resolveGeneratorReferenceAssetIds(
      node,
      ['connected-a', 'connected-b'],
      ['mentioned-upload'],
    )).toEqual(['connected-b', 'mentioned-upload']);
  });
});
