import { describe, expect, it } from 'vitest';
import type { CanvasNodeData, ImageProviderConfig } from '../../types';
import {
  IMAGE_OPERATIONS_WORKSPACE_ROLE,
  imageOperationsManagedImageProviders,
  resolveImageOperationsNode,
} from './imageOperationsNode';

function imageOperationsNode(
  id: string,
  patch: Partial<CanvasNodeData> = {},
): CanvasNodeData {
  return {
    id,
    type: 'model-call',
    title: id,
    position: { x: 0, y: 0 },
    size: { width: 320, height: 240 },
    status: 'idle',
    generationConfig: {
      mode: 'image',
      providerId: 'provider',
      model: 'model',
      aspectRatio: '1:1',
      imageSize: '2K',
      count: 1,
      strength: 0.8,
      imageSkill: {
        skillId: 'free-generate',
        skillVersion: 1,
        platform: 'general',
        stylePreset: 'none',
        brief: '',
      },
    },
    createdAt: '2026-08-16T00:00:00.000Z',
    updatedAt: '2026-08-16T00:00:00.000Z',
    ...patch,
  };
}

describe('resolveImageOperationsNode', () => {
  it('keeps using the dedicated operations node when other image Skill nodes exist', () => {
    const dedicated = imageOperationsNode('operations', {
      workspaceRole: IMAGE_OPERATIONS_WORKSPACE_ROLE,
    });
    const populatedBranch = imageOperationsNode('branch', {
      generationHistory: [{
        id: 'history-1',
        assetId: 'asset-1',
        providerLabel: 'provider',
        model: 'model',
        prompt: 'prompt',
        aspectRatio: '1:1',
        createdAt: '2026-08-16T01:00:00.000Z',
        status: 'success',
      }],
    });

    expect(resolveImageOperationsNode([populatedBranch, dedicated])?.id).toBe('operations');
  });

  it('recovers the legacy node with generated history before assigning a role', () => {
    const empty = imageOperationsNode('empty');
    const populated = imageOperationsNode('populated', {
      generationHistory: [{
        id: 'history-1',
        assetId: 'asset-1',
        providerLabel: 'provider',
        model: 'model',
        prompt: 'prompt',
        aspectRatio: '1:1',
        createdAt: '2026-08-16T01:00:00.000Z',
        status: 'success',
      }],
    });

    expect(resolveImageOperationsNode([empty, populated])?.id).toBe('populated');
  });
});

describe('imageOperationsManagedImageProviders', () => {
  it('keeps the backend managed provider visible while connection status is pending', () => {
    const managedProvider: ImageProviderConfig = {
      id: 'platform-managed-image',
      label: '管理员专属中转 · 号池免费GPT生图',
      type: 'openai',
      baseUrl: '/api/managed/v1',
      apiKey: 'managed-by-platform',
      model: 'gpt-image-2',
      modelList: ['gpt-image-2'],
      status: 'idle',
    };
    const customProvider: ImageProviderConfig = {
      ...managedProvider,
      id: 'custom-image-provider',
      label: '自定义图片服务',
    };

    expect(imageOperationsManagedImageProviders([managedProvider, customProvider]))
      .toEqual([managedProvider]);
  });
});
