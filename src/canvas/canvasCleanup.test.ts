import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CanvasGenerationHistoryItem, CanvasNodeData } from '../types';

const assetRepositoryMocks = vi.hoisted(() => ({
  listImageAssetIds: vi.fn<() => Promise<string[]>>(),
  deleteImageAssets: vi.fn<(ids: Array<string | undefined>) => Promise<void>>(),
}));

const projectRepositoryMocks = vi.hoisted(() => ({
  readProjects: vi.fn(),
  readProjectWorkflowRaw: vi.fn(),
}));

vi.mock('../utils/assetRepository', () => assetRepositoryMocks);
vi.mock('../utils/projectRepository', () => ({
  canvasProjectRepository: projectRepositoryMocks,
}));

import { cleanupCanvasStorage } from './canvasCleanup';

function historyItem(id: string, assetId: string): CanvasGenerationHistoryItem {
  return {
    id,
    assetId,
    providerLabel: 'Test provider',
    model: 'gpt-image-2',
    prompt: 'Test prompt',
    aspectRatio: '1:1',
    imageSize: '1K',
    createdAt: '2026-08-20T00:00:00.000Z',
    status: 'success',
  } as CanvasGenerationHistoryItem;
}

function imageNode(patch: Partial<CanvasNodeData> = {}): CanvasNodeData {
  return {
    id: 'node-1',
    type: 'image',
    title: 'Image',
    position: { x: 0, y: 0 },
    size: { width: 320, height: 240 },
    status: 'idle',
    createdAt: '2026-08-20T00:00:00.000Z',
    updatedAt: '2026-08-20T00:00:00.000Z',
    ...patch,
  };
}

describe('cleanupCanvasStorage', () => {
  beforeEach(() => {
    assetRepositoryMocks.listImageAssetIds.mockReset();
    assetRepositoryMocks.deleteImageAssets.mockReset();
    projectRepositoryMocks.readProjects.mockReset();
    projectRepositoryMocks.readProjectWorkflowRaw.mockReset();
    assetRepositoryMocks.listImageAssetIds.mockResolvedValue(['asset-kept', 'asset-orphan']);
    assetRepositoryMocks.deleteImageAssets.mockResolvedValue();
    projectRepositoryMocks.readProjects.mockReturnValue([{ id: 'project-current' }]);
  });

  it('indexes asset keys without hydrating image payloads and deletes only orphans', async () => {
    const result = await cleanupCanvasStorage({
      currentProjectId: 'project-current',
      currentNodes: [imageNode({
        assetId: 'asset-kept',
        generationHistory: [historyItem('missing-history', 'asset-missing')],
      })],
    });

    expect(assetRepositoryMocks.listImageAssetIds).toHaveBeenCalledOnce();
    expect(assetRepositoryMocks.deleteImageAssets).toHaveBeenCalledWith(['asset-orphan']);
    expect(result).toMatchObject({
      changedNodeIds: ['node-1'],
      removedHistoryItems: 1,
      deletedOrphanAssets: 1,
      totalIndexedAssets: 2,
      retainedAssetRefs: 1,
    });
  });
});
