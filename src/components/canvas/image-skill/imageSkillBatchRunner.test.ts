import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CanvasNodeData } from '../../../types';
import {
  isImageSkillPromptTaskActive,
  runImageSkillPromptBatch,
  type ImageSkillBatchTask,
} from './imageSkillBatchRunner';

const runState = vi.hoisted(() => ({
  active: 0,
  maxActive: 0,
  nextResult: undefined as undefined | {
    ok: boolean;
    error?: string;
    outputs?: {
      imageAssetIds?: string[];
      generationHistory?: unknown[];
    };
  },
}));

vi.mock('../../canvas/execution/runContextFactory', () => ({
  createStoreBackedCanvasRunContext: () => ({}),
}));

vi.mock('../../canvas/nodes/generator/generatorNodeExecutor', () => ({
  runGenerator: vi.fn(async (node: CanvasNodeData) => {
    runState.active += 1;
    runState.maxActive = Math.max(runState.maxActive, runState.active);
    await new Promise((resolve) => setTimeout(resolve, 8));
    runState.active -= 1;
    return runState.nextResult ?? {
      ok: true,
      outputs: {
        imageAssetIds: [node.id],
        generationHistory: [],
      },
    };
  }),
}));

function createTask(index: number): ImageSkillBatchTask {
  const generationConfig = {
    mode: 'image',
    providerId: 'provider',
    model: 'model',
    aspectRatio: '1:1',
    imageSize: '2K',
    count: 1,
  } as NonNullable<CanvasNodeData['generationConfig']>;
  return {
    id: 'task-' + index,
    batchId: 'batch-1',
    variantId: 'variant-' + index,
    variantTitle: 'Variant ' + index,
    prompt: 'Prompt ' + index,
    sourceNode: {
      id: 'source-node',
      type: 'generator',
      title: 'Source',
      prompt: '',
      position: { x: 0, y: 0 },
      size: { width: 320, height: 240 },
      status: 'idle',
      generationConfig,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    } as CanvasNodeData,
    generationConfig,
    count: 1,
  };
}

describe('runImageSkillPromptBatch', () => {
  beforeEach(() => {
    runState.active = 0;
    runState.maxActive = 0;
    runState.nextResult = undefined;
  });

  it('limits independent prompt tasks to the requested concurrency', async () => {
    const updates: string[] = [];
    const result = await runImageSkillPromptBatch({
      tasks: Array.from({ length: 6 }, (_, index) => createTask(index)),
      concurrency: 2,
      onTaskUpdate: (task) => updates.push(task.id + ':' + task.status),
    });

    expect(runState.maxActive).toBe(2);
    expect(result.every((task) => task.status === 'success')).toBe(true);
    expect(result.map((task) => task.assetIds?.[0])).toEqual([
      'task-0',
      'task-1',
      'task-2',
      'task-3',
      'task-4',
      'task-5',
    ]);
    expect(updates).toContain('task-0:queued');
    expect(updates).toContain('task-0:running');
    expect(updates).toContain('task-0:success');
  });

  it('keeps queued work registered until the browser batch has finished', async () => {
    const task = createTask(0);
    const pending = runImageSkillPromptBatch({
      tasks: [task],
      concurrency: 1,
    });

    expect(isImageSkillPromptTaskActive(task.batchId, task.variantId)).toBe(true);
    await pending;
    expect(isImageSkillPromptTaskActive(task.batchId, task.variantId)).toBe(false);
  });

  it('allows concurrency to scale to the complete screen count', async () => {
    const result = await runImageSkillPromptBatch({
      tasks: Array.from({ length: 10 }, (_, index) => createTask(index)),
      concurrency: 10,
    });

    expect(runState.maxActive).toBe(10);
    expect(result.every((task) => task.status === 'success')).toBe(true);
  });

  it('retains completed assets when a multi-image task is only partially successful', async () => {
    runState.nextResult = {
      ok: false,
      error: 'Image generation completed 1 of 4 requested images.',
      outputs: {
        imageAssetIds: ['asset-1'],
        generationHistory: [],
      },
    };
    const task = createTask(0);
    task.count = 4;
    task.generationConfig = { ...task.generationConfig, count: 4 };

    const [result] = await runImageSkillPromptBatch({
      tasks: [task],
      concurrency: 1,
    });

    expect(result.status).toBe('error');
    expect(result.assetIds).toEqual(['asset-1']);
    expect(result.error).toContain('1 of 4');
  });

  it('publishes success without waiting for completed history archival', async () => {
    runState.nextResult = {
      ok: true,
      outputs: {
        imageAssetIds: ['asset-1'],
        generationHistory: [{
          id: 'history-1',
          assetId: 'asset-1',
          providerLabel: 'Provider',
          model: 'image-model',
          prompt: 'Prompt',
          aspectRatio: '1:1',
          imageSize: '1K',
          createdAt: '2026-08-16T00:00:00.000Z',
          status: 'success',
        }],
      },
    };
    const events: string[] = [];
    let releaseArchive: (() => void) | undefined;
    const archiveBlocked = new Promise<void>((resolve) => {
      releaseArchive = resolve;
    });

    const task = createTask(0);
    task.generationConfig = {
      ...task.generationConfig,
      imageSkill: {
        skillId: 'local-custom-skill',
        skillVersion: 7,
        platform: 'general',
        stylePreset: 'none',
        brief: 'Custom task',
      },
    };
    task.imageSkillTitle = 'Custom Skill';

    await runImageSkillPromptBatch({
      tasks: [task],
      concurrency: 1,
      onHistoryReady: async (history) => {
        events.push(`archive:${history[0].batchId}:${history[0].promptVariantId}:${history[0].imageSkillId}`);
        expect(history[0]).toMatchObject({
          imageSkillId: 'local-custom-skill',
          imageSkillVersion: 7,
          imageSkillTitle: 'Custom Skill',
        });
        await archiveBlocked;
      },
      onTaskUpdate: (task) => events.push(`task:${task.status}`),
    });

    expect(events.slice(0, 3)).toEqual([
      'task:queued',
      'task:running',
      'task:success',
    ]);
    await vi.waitFor(() => {
      expect(events[3]).toBe('archive:batch-1:variant-0:local-custom-skill');
    });
    releaseArchive?.();
  });
});

