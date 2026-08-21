import type { CanvasGenerationHistoryItem, CanvasNodeData } from '../../types';

function uniqueStrings(values: Array<string | undefined>) {
  return Array.from(new Set(values.map((value) => value?.trim()).filter(Boolean) as string[]));
}

function canResumeImageEdit(node: CanvasNodeData, sourceAssetId: string) {
  return Boolean(node.imageEditState?.layers.some((layer) => layer.assetId === sourceAssetId));
}

export function createImageOperationsEditNode(
  operationsNode: CanvasNodeData,
  sourceItem: CanvasGenerationHistoryItem,
): CanvasNodeData {
  const sourceTitle = sourceItem.promptVariantTitle?.trim() || operationsNode.title;
  const generationConfig = operationsNode.generationConfig
    ? {
        ...operationsNode.generationConfig,
        model: sourceItem.model || operationsNode.generationConfig.model,
        aspectRatio: sourceItem.aspectRatio,
        imageSize: sourceItem.imageSize ?? operationsNode.generationConfig.imageSize,
      }
    : undefined;

  return {
    ...operationsNode,
    title: `${sourceTitle} · 图片编辑`,
    assetId: sourceItem.assetId,
    outputAssetIds: [sourceItem.assetId],
    referencedAssetIds: sourceItem.referenceAssetIds ?? operationsNode.referencedAssetIds,
    prompt: sourceItem.prompt || operationsNode.prompt,
    generationConfig,
    imageEditState: canResumeImageEdit(operationsNode, sourceItem.assetId)
      ? operationsNode.imageEditState
      : undefined,
    status: 'success',
    error: undefined,
  };
}

function enrichEditedHistoryItem(
  item: CanvasGenerationHistoryItem,
  sourceItem: CanvasGenerationHistoryItem,
): CanvasGenerationHistoryItem {
  const sourceTitle = sourceItem.promptVariantTitle?.trim();
  return {
    ...item,
    imageSkillId: sourceItem.imageSkillId,
    imageSkillVersion: sourceItem.imageSkillVersion,
    imageSkillTitle: sourceItem.imageSkillTitle,
    productBatchId: sourceItem.productBatchId,
    promptVariantId: sourceItem.promptVariantId,
    promptVariantTitle: sourceTitle ? `${sourceTitle} · 编辑` : '图片编辑结果',
  };
}

function mergeHistory(
  addedItems: CanvasGenerationHistoryItem[],
  currentItems: CanvasGenerationHistoryItem[],
) {
  const seen = new Set<string>();
  return [...addedItems, ...currentItems].filter((item) => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
}

export interface ApplyImageOperationsEditPatchInput {
  editorNode: CanvasNodeData;
  operationsNode: CanvasNodeData;
  sourceItem: CanvasGenerationHistoryItem;
  patch: Partial<CanvasNodeData>;
}

export function applyImageOperationsEditPatch({
  editorNode,
  operationsNode,
  sourceItem,
  patch,
}: ApplyImageOperationsEditPatchInput) {
  const normalizedPatch: Partial<CanvasNodeData> = { ...patch };
  if (patch.assetId) {
    normalizedPatch.outputAssetIds = uniqueStrings([
      patch.assetId,
      ...(patch.outputAssetIds ?? editorNode.outputAssetIds ?? []),
    ]);
  }

  const persistedPatch: Partial<CanvasNodeData> = {};
  if ('imageEditState' in normalizedPatch) persistedPatch.imageEditState = normalizedPatch.imageEditState;
  if ('assetId' in normalizedPatch) persistedPatch.assetId = normalizedPatch.assetId;
  if ('outputAssetIds' in normalizedPatch) persistedPatch.outputAssetIds = normalizedPatch.outputAssetIds;
  if ('generationConfig' in normalizedPatch) persistedPatch.generationConfig = normalizedPatch.generationConfig;
  if ('prompt' in normalizedPatch) persistedPatch.prompt = normalizedPatch.prompt;
  if ('status' in normalizedPatch) persistedPatch.status = normalizedPatch.status;
  if ('error' in normalizedPatch) persistedPatch.error = normalizedPatch.error;

  if (normalizedPatch.generationHistory) {
    const editorHistoryIds = new Set((editorNode.generationHistory ?? []).map((item) => item.id));
    const addedItems = normalizedPatch.generationHistory
      .filter((item) => !editorHistoryIds.has(item.id))
      .map((item) => enrichEditedHistoryItem(item, sourceItem));
    if (addedItems.length) {
      persistedPatch.generationHistory = mergeHistory(
        addedItems,
        operationsNode.generationHistory ?? [],
      );
    }
  }

  const nextEditorNode: CanvasNodeData = {
    ...editorNode,
    ...normalizedPatch,
    ...(persistedPatch.generationHistory
      ? { generationHistory: persistedPatch.generationHistory }
      : {}),
  };

  return { nextEditorNode, persistedPatch };
}
