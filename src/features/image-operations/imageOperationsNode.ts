import type { CanvasNodeData, ImageProviderConfig } from '../../types';

export const IMAGE_OPERATIONS_WORKSPACE_ROLE = 'image-operations' as const;

export function imageOperationsManagedImageProviders(providers: ImageProviderConfig[]) {
  return providers.filter((provider) => provider.id === 'platform-managed-image');
}

export function isImageOperationsNode(node: CanvasNodeData) {
  return node.generationConfig?.mode === 'image' && Boolean(node.generationConfig.imageSkill);
}

function imageOperationsNodeContentScore(node: CanvasNodeData) {
  const successfulHistoryCount = (node.generationHistory ?? []).filter((item) => (
    item.status === 'success' && Boolean(item.assetId)
  )).length;
  const promptVariantCount = node.generationConfig?.imageSkill?.promptVariants?.length ?? 0;
  const productBatchCount = node.generationConfig?.imageSkill?.productBatches?.length ?? 0;

  return successfulHistoryCount * 10_000
    + (node.generationHistory?.length ?? 0) * 1_000
    + (node.outputAssetIds?.length ?? 0) * 100
    + promptVariantCount * 10
    + productBatchCount;
}

function oldestNodeFirst(left: CanvasNodeData, right: CanvasNodeData) {
  return left.createdAt.localeCompare(right.createdAt) || left.id.localeCompare(right.id);
}

export function resolveImageOperationsNode(nodes: CanvasNodeData[]) {
  const candidates = nodes.filter(isImageOperationsNode);
  const dedicated = candidates
    .filter((node) => node.workspaceRole === IMAGE_OPERATIONS_WORKSPACE_ROLE)
    .sort(oldestNodeFirst)[0];
  if (dedicated) return dedicated;

  return candidates.sort((left, right) => (
    imageOperationsNodeContentScore(right) - imageOperationsNodeContentScore(left)
    || oldestNodeFirst(left, right)
  ))[0];
}
