import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CanvasNodeData, ImageProviderConfig } from '../../../types';
import { createCanvasNode } from '../../../store/workflow/workflowCanvasNodeFactory';
import { generateImagesByCount } from '../../../services/imageGeneration';
import { ensureImageAssetPreview, getImageAsset, saveImageAsset } from '../../../utils/assetRepository';
import { DEFAULT_MULTI_ANGLE_STATE } from './multiAngleConfig';
import { runMultiAngleGeneration } from './runMultiAngleGeneration';

vi.mock('../../../services/imageGeneration', () => ({
  generateImagesByCount: vi.fn(),
}));

vi.mock('../../../utils/assetRepository', () => ({
  createAssetId: vi.fn((prefix: string) => `${prefix}-${Math.random()}`),
  ensureImageAssetPreview: vi.fn(async (asset) => asset),
  getImageAsset: vi.fn(),
  saveImageAsset: vi.fn(async () => undefined),
}));

const provider: ImageProviderConfig = {
  id: 'image-provider',
  label: 'Image Provider',
  type: 'openai',
  baseUrl: 'https://example.com/v1',
  apiKey: 'test-key',
  model: 'gpt-image-2',
  modelList: ['gpt-image-2'],
};

function createDependencies() {
  const added: CanvasNodeData[] = [];
  const updates: Array<{ id: string; patch: Partial<CanvasNodeData> }> = [];
  const selections: string[][] = [];
  return {
    added,
    updates,
    selections,
    addNode: (type: Parameters<typeof createCanvasNode>[0], position: Parameters<typeof createCanvasNode>[1], patch?: Partial<CanvasNodeData>) => {
      const node = createCanvasNode(type, position, { ...patch, id: `result-${added.length + 1}` });
      added.push(node);
      return node;
    },
    updateNode: (id: string, patch: Partial<CanvasNodeData>) => updates.push({ id, patch }),
    selectNodes: (ids: string[]) => selections.push(ids),
  };
}

describe('multi-angle generation runner', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getImageAsset).mockResolvedValue({
      id: 'source-asset',
      name: 'source.png',
      mimeType: 'image/png',
      dataUrl: 'data:image/png;base64,source',
      createdAt: '2026-01-01T00:00:00.000Z',
      width: 1024,
      height: 1024,
    });
    vi.mocked(ensureImageAssetPreview).mockImplementation(async (asset) => asset);
    vi.mocked(saveImageAsset).mockResolvedValue(undefined);
  });

  it('creates one reference-image request per orbit angle and preserves partial results', async () => {
    vi.mocked(generateImagesByCount)
      .mockResolvedValueOnce({ ok: true, images: [{ dataUrl: 'data:image/png;base64,one', mimeType: 'image/png', width: 1024, height: 1024 }] })
      .mockResolvedValueOnce({ ok: false, error: 'provider timeout' })
      .mockResolvedValueOnce({ ok: true, images: [{ dataUrl: 'data:image/png;base64,three', mimeType: 'image/png', width: 1024, height: 1024 }] });
    const sourceNode = createCanvasNode('image', { x: 100, y: 200 }, {
      id: 'source-node',
      title: 'Product',
      assetId: 'source-asset',
      outputAssetIds: ['source-asset'],
      size: { width: 400, height: 400 },
    });
    const deps = createDependencies();
    const progress: number[] = [];

    const result = await runMultiAngleGeneration({
      sourceNode,
      sourceAssetId: 'source-asset',
      settings: { ...DEFAULT_MULTI_ANGLE_STATE, mode: 'orbit', orbitPreset: 'three', providerId: provider.id, model: provider.model },
      imageProviders: [provider],
      activeImageProviderId: provider.id,
      addNode: deps.addNode,
      updateNode: deps.updateNode,
      selectNodes: deps.selectNodes,
      onProgress: (completed) => progress.push(completed),
    });

    expect(result).toMatchObject({ total: 3, successCount: 2, failedCount: 1 });
    expect(deps.added).toHaveLength(3);
    expect(generateImagesByCount).toHaveBeenCalledTimes(3);
    expect(vi.mocked(generateImagesByCount).mock.calls.every(([, input]) => input.referenceImages?.[0]?.dataUrl === 'data:image/png;base64,source')).toBe(true);
    expect(deps.updates.filter((update) => update.patch.status === 'success')).toHaveLength(2);
    expect(deps.updates.filter((update) => update.patch.status === 'error')).toHaveLength(1);
    expect(progress.sort((left, right) => left - right)).toEqual([1, 2, 3]);
    expect(deps.selections.at(-1)).toEqual(['result-1', 'result-2', 'result-3']);
  });

  it('rejects an unconfigured provider before creating placeholders', async () => {
    const sourceNode = createCanvasNode('image', { x: 0, y: 0 }, { id: 'source-node' });
    const deps = createDependencies();

    await expect(runMultiAngleGeneration({
      sourceNode,
      sourceAssetId: 'source-asset',
      settings: DEFAULT_MULTI_ANGLE_STATE,
      imageProviders: [{ ...provider, apiKey: '' }],
      addNode: deps.addNode,
      updateNode: deps.updateNode,
      selectNodes: deps.selectNodes,
    })).rejects.toThrow('请先配置可用的图片 Provider');
    expect(deps.added).toHaveLength(0);
  });
});
