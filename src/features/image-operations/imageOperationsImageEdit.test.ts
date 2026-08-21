import { describe, expect, it } from 'vitest';
import type { CanvasGenerationHistoryItem, CanvasNodeData } from '../../types';
import {
  applyImageOperationsEditPatch,
  createImageOperationsEditNode,
} from './imageOperationsImageEdit';

function historyItem(
  id: string,
  assetId: string,
  patch: Partial<CanvasGenerationHistoryItem> = {},
): CanvasGenerationHistoryItem {
  return {
    id,
    assetId,
    providerLabel: '运营图片通道',
    model: 'image-model',
    prompt: '保留产品主体，优化画面',
    aspectRatio: '3:4',
    imageSize: '2K',
    createdAt: '2026-08-19T02:00:00.000Z',
    status: 'success',
    ...patch,
  };
}

function operationsNode(patch: Partial<CanvasNodeData> = {}): CanvasNodeData {
  return {
    id: 'operations-node',
    type: 'model-call',
    title: '运营生图',
    position: { x: 0, y: 0 },
    size: { width: 320, height: 240 },
    generationConfig: {
      mode: 'image',
      providerId: 'platform-managed-image',
      model: 'image-model',
      aspectRatio: '1:1',
      imageSize: '1K',
      count: 1,
      strength: 0.8,
    },
    status: 'success',
    createdAt: '2026-08-19T01:00:00.000Z',
    updatedAt: '2026-08-19T01:00:00.000Z',
    ...patch,
  };
}

describe('image operations image editing', () => {
  it('opens the clicked result as the editor source and only resumes matching edit state', () => {
    const source = historyItem('source-history', 'source-asset', {
      promptVariantTitle: '品牌全身主视觉',
    });
    const node = operationsNode({
      assetId: 'other-asset',
      outputAssetIds: ['other-asset'],
      imageEditState: {
        layers: [{
          id: 'source-layer',
          assetId: 'source-asset',
          name: '当前图片图层',
          visible: true,
          opacity: 1,
          locked: true,
          createdAt: '2026-08-19T01:30:00.000Z',
        }],
      },
    });

    const editorNode = createImageOperationsEditNode(node, source);

    expect(editorNode.assetId).toBe('source-asset');
    expect(editorNode.outputAssetIds).toEqual(['source-asset']);
    expect(editorNode.imageEditState).toBe(node.imageEditState);
    expect(editorNode.generationConfig).toMatchObject({ aspectRatio: '3:4', imageSize: '2K' });

    const unrelatedEditorNode = createImageOperationsEditNode(node, historyItem('other', 'new-source'));
    expect(unrelatedEditorNode.imageEditState).toBeUndefined();
  });

  it('merges edited results into the existing operations history with source plan ownership', () => {
    const source = historyItem('source-history', 'source-asset', {
      imageSkillId: 'commerce-poster',
      imageSkillVersion: 3,
      imageSkillTitle: '电商海报',
      productBatchId: 'product-1',
      promptVariantId: 'plan-1',
      promptVariantTitle: '品牌全身主视觉',
    });
    const node = operationsNode({
      assetId: source.assetId,
      outputAssetIds: [source.assetId],
      generationHistory: [source],
    });
    const editorNode = createImageOperationsEditNode(node, source);
    const edited = historyItem('edited-history', 'edited-asset', {
      prompt: '移除背景杂物',
      promptVariantTitle: undefined,
      productBatchId: undefined,
    });

    const result = applyImageOperationsEditPatch({
      editorNode,
      operationsNode: node,
      sourceItem: source,
      patch: {
        assetId: edited.assetId,
        outputAssetIds: [source.assetId, edited.assetId],
        generationHistory: [edited, source],
        status: 'success',
      },
    });

    expect(result.persistedPatch.outputAssetIds).toEqual(['edited-asset', 'source-asset']);
    expect(result.persistedPatch.generationHistory).toHaveLength(2);
    expect(result.persistedPatch.generationHistory?.[0]).toMatchObject({
      id: 'edited-history',
      assetId: 'edited-asset',
      imageSkillId: 'commerce-poster',
      productBatchId: 'product-1',
      promptVariantId: 'plan-1',
      promptVariantTitle: '品牌全身主视觉 · 编辑',
    });
    expect(result.persistedPatch.generationHistory?.[1]).toBe(source);
  });
});
