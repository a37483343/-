import type { CanvasGenerationHistoryItem, CanvasNodeData } from '../../types';
import type { CanvasNodeRunResult } from './nodeRuntimeResult';

export const MAX_CANVAS_GENERATION_HISTORY = 30;

export function mergeCanvasGenerationHistory(
  result: CanvasNodeRunResult,
  latestNode: CanvasNodeData,
  limit = MAX_CANVAS_GENERATION_HISTORY,
): CanvasGenerationHistoryItem[] | undefined {
  return result.outputs?.generationHistory?.length
    ? [
      ...result.outputs.generationHistory,
      ...(latestNode.generationHistory ?? []),
    ].slice(0, limit)
    : latestNode.generationHistory;
}

export function createCanvasNodeSuccessPatch(
  result: CanvasNodeRunResult,
  latestNode: CanvasNodeData,
): Partial<CanvasNodeData> {
  return createCanvasNodeCompletionPatch(result, latestNode, { ok: true });
}

export function createCanvasNodeCompletionPatch(
  result: CanvasNodeRunResult,
  latestNode: CanvasNodeData,
  options: { ok: boolean; error?: string },
): Partial<CanvasNodeData> {
  const generatedOutputAssetIds = result.outputs?.videoAssetIds ??
    result.outputs?.imageAssetIds ??
    result.outputs?.audioAssetIds ??
    latestNode.outputAssetIds;
  // Image Skill reruns create a new history batch. Keep the explicitly adopted
  // output stable until the user chooses a history item as the new output.
  const preserveAdoptedImageSkillOutput = latestNode.generationConfig?.mode === 'image'
    && Boolean(latestNode.generationConfig.imageSkill)
    && Boolean(latestNode.outputAssetIds?.length);
  const outputAssetIds = preserveAdoptedImageSkillOutput
    ? latestNode.outputAssetIds
    : generatedOutputAssetIds;
  return {
    status: options.ok ? 'success' : 'error',
    error: options.ok ? undefined : options.error ?? result.error,
    textOutput: result.outputs?.textOutput ?? latestNode.textOutput,
    outputAssetIds,
    lastFrameAssetIds: result.outputs?.lastFrameAssetIds ?? latestNode.lastFrameAssetIds,
    generationHistory: mergeCanvasGenerationHistory(result, latestNode),
  };
}

export function createCanvasNodeFailurePatch(error: string): Partial<CanvasNodeData> {
  return {
    status: 'error',
    error,
  };
}
