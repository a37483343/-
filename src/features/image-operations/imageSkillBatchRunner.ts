import { createStoreBackedCanvasRunContext } from '../../canvas/execution/runContextFactory';
import { runGenerator } from '../../canvas/nodes/generator/generatorNodeExecutor';
import {
  abortCanvasNodeRun,
  finishCanvasRunCancellation,
  isCanvasRunAbortError,
  startCanvasRunCancellation,
} from '../../canvas/runtime';
import type {
  CanvasGenerationHistoryItem,
  CanvasImageSkillPromptStatus,
  CanvasNodeData,
} from '../../types';

export interface ImageSkillBatchTask {
  id: string;
  batchId: string;
  variantId: string;
  variantTitle: string;
  prompt: string;
  sourceNode: CanvasNodeData;
  generationConfig: NonNullable<CanvasNodeData['generationConfig']>;
  planningProviderLabel?: string;
  planningModel?: string;
  count: number;
  productBatchId?: string;
}

export interface ImageSkillBatchTaskState extends ImageSkillBatchTask {
  status: CanvasImageSkillPromptStatus;
  assetIds?: string[];
  history?: CanvasGenerationHistoryItem[];
  error?: string;
  startedAt?: string;
  endedAt?: string;
}

export interface RunImageSkillPromptBatchOptions {
  tasks: ImageSkillBatchTask[];
  concurrency: number;
  signal?: AbortSignal;
  onTaskUpdate?: (task: ImageSkillBatchTaskState) => void;
}

function cancelledTask(task: ImageSkillBatchTask, message = 'Batch generation was stopped.'): ImageSkillBatchTaskState {
  return {
    ...task,
    status: 'cancelled',
    error: message,
    endedAt: new Date().toISOString(),
  };
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error || 'Image generation failed.');
}

function notify(
  state: ImageSkillBatchTaskState,
  onTaskUpdate: RunImageSkillPromptBatchOptions['onTaskUpdate'],
) {
  onTaskUpdate?.({ ...state, assetIds: state.assetIds ? [...state.assetIds] : undefined });
}

export async function runImageSkillPromptBatch({
  tasks,
  concurrency,
  signal,
  onTaskUpdate,
}: RunImageSkillPromptBatchOptions): Promise<ImageSkillBatchTaskState[]> {
  const states: ImageSkillBatchTaskState[] = tasks.map((task) => ({ ...task, status: 'queued' }));
  states.forEach((state) => notify(state, onTaskUpdate));
  const workerCount = Math.min(Math.max(1, Math.round(concurrency)), tasks.length);
  let nextIndex = 0;

  async function runNext() {
    while (nextIndex < tasks.length) {
      const index = nextIndex;
      nextIndex += 1;
      const task = tasks[index];
      if (signal?.aborted) {
        states[index] = cancelledTask(task);
        notify(states[index], onTaskUpdate);
        continue;
      }

      const startedAt = new Date().toISOString();
      let state: ImageSkillBatchTaskState = {
        ...task,
        status: 'running',
        startedAt,
      };
      states[index] = state;
      notify(state, onTaskUpdate);

      const cancellation = startCanvasRunCancellation(task.id);
      const abortTask = () => abortCanvasNodeRun(task.id, 'Batch generation was stopped.');
      signal?.addEventListener('abort', abortTask, { once: true });
      try {
        const result = await runGenerator({
          ...task.sourceNode,
          id: task.id,
          prompt: task.prompt,
          error: undefined,
          status: 'idle',
          outputAssetIds: [],
          generationHistory: [],
          generationConfig: task.generationConfig,
        }, createStoreBackedCanvasRunContext(cancellation));

        const assetIds = result.outputs?.imageAssetIds ?? [];
        const history = (result.outputs?.generationHistory ?? []).map((item) => ({
          ...item,
          batchId: task.batchId,
          promptVariantId: task.variantId,
          promptVariantTitle: task.variantTitle,
          planningProviderLabel: task.planningProviderLabel,
          planningModel: task.planningModel,
          ...(task.productBatchId ? { productBatchId: task.productBatchId } : {}),
        }));
        if (signal?.aborted || cancellation.signal.aborted) {
          state = cancelledTask(task);
        } else if (!result.ok) {
          state = {
            ...task,
            status: 'error',
            assetIds,
            history,
            error: result.error || 'Image generation failed.',
            startedAt,
            endedAt: new Date().toISOString(),
          };
        } else {
          state = {
            ...task,
            status: 'success',
            assetIds,
            history,
            startedAt,
            endedAt: new Date().toISOString(),
          };
        }
      } catch (error) {
        state = signal?.aborted || cancellation.signal.aborted || isCanvasRunAbortError(error)
          ? cancelledTask(task)
          : {
              ...task,
              status: 'error',
              error: errorMessage(error),
              startedAt,
              endedAt: new Date().toISOString(),
            };
      } finally {
        signal?.removeEventListener('abort', abortTask);
        finishCanvasRunCancellation(cancellation);
      }
      states[index] = state;
      notify(state, onTaskUpdate);
    }
  }

  if (workerCount > 0) {
    await Promise.all(Array.from({ length: workerCount }, () => runNext()));
  }
  return states;
}

export function stopImageSkillPromptTask(taskId: string) {
  return abortCanvasNodeRun(taskId, 'Batch generation was stopped.');
}

