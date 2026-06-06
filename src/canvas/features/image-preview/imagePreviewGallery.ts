import type { CanvasNodeData } from '../../../types';

export interface CanvasImagePreviewGalleryItem {
  assetId: string;
  title: string;
}

export interface CanvasImagePreviewSelection extends CanvasImagePreviewGalleryItem {
  items: CanvasImagePreviewGalleryItem[];
  index: number;
}

function uniqueImagePreviewItems(items: CanvasImagePreviewGalleryItem[]) {
  const seen = new Set<string>();
  return items.filter((item) => {
    if (!item.assetId || seen.has(item.assetId)) {
      return false;
    }
    seen.add(item.assetId);
    return true;
  });
}

function titleForPreviewItem(title: string | undefined, fallback: string) {
  return title?.trim() || fallback;
}

function metaInstructionPreviewItems(node: CanvasNodeData) {
  return uniqueImagePreviewItems(
    (node.metaInstructionState?.branches ?? []).flatMap((branch, branchIndex) => (
      branch.assetIds.map((assetId, assetIndex) => ({
        assetId,
        title: titleForPreviewItem(
          branch.title,
          assetIndex > 0 ? `${node.title} ${branchIndex + 1}-${assetIndex + 1}` : `${node.title} ${branchIndex + 1}`,
        ),
      }))
    )),
  );
}

function outputPreviewItems(node: CanvasNodeData) {
  return uniqueImagePreviewItems(
    (node.outputAssetIds ?? []).map((assetId, index) => ({
      assetId,
      title: titleForPreviewItem(node.title, `输出图片 ${index + 1}`),
    })),
  );
}

function historyPreviewItems(node: CanvasNodeData) {
  return uniqueImagePreviewItems(
    (node.generationHistory ?? [])
      .filter((item) => item.status === 'success')
      .map((item, index) => ({
        assetId: item.assetId,
        title: titleForPreviewItem(item.prompt.split('\n')[0], `${node.title} 历史 ${index + 1}`),
      })),
  );
}

function assetPreviewItems(node: CanvasNodeData) {
  return node.assetId
    ? [{ assetId: node.assetId, title: titleForPreviewItem(node.title, '图片预览') }]
    : [];
}

export function previewSelectionForAsset(
  assetId: string,
  title: string,
  nodes: CanvasNodeData[],
): CanvasImagePreviewSelection {
  const candidateGroups = nodes.flatMap((node) => [
    metaInstructionPreviewItems(node),
    outputPreviewItems(node),
    historyPreviewItems(node),
    assetPreviewItems(node),
  ]);
  const group = candidateGroups.find((items) => items.some((item) => item.assetId === assetId));
  const items = group?.length ? group : [{ assetId, title }];
  const index = Math.max(0, items.findIndex((item) => item.assetId === assetId));
  const current = items[index] ?? { assetId, title };
  return {
    ...current,
    items,
    index,
  };
}
