import type { CanvasImageEditLayer, CanvasImageEditState, CanvasNodeData } from '../../../../types';

export function uniqueImageRefineStrings(values: Array<string | undefined>) {
  return Array.from(new Set(values.map((value) => value?.trim()).filter(Boolean) as string[]));
}

export function sourceAssetIdsForImageRefineNode(node: CanvasNodeData) {
  return uniqueImageRefineStrings([
    node.assetId,
    ...(node.outputAssetIds ?? []),
  ]);
}

export function createImageRefineLayerName(index: number, assetId: string, node: CanvasNodeData) {
  if (index === 0) {
    return node.title?.trim() ? '当前图片图层' : '原始图层';
  }
  return assetId === node.assetId ? '当前图片图层' : `输出图层 ${index + 1}`;
}

export function createImageRefineLayer(
  assetId: string,
  name: string,
  locked: boolean,
  createId: (prefix: string) => string,
  createdAt = new Date().toISOString(),
): CanvasImageEditLayer {
  return {
    id: createId('image-edit-layer'),
    assetId,
    name,
    visible: true,
    opacity: 1,
    locked,
    createdAt,
  };
}

export function initialImageRefineStateForNode(
  node: CanvasNodeData,
  createId: (prefix: string) => string,
): CanvasImageEditState {
  if (node.imageEditState?.layers?.length) {
    return {
      layers: node.imageEditState.layers,
      activeLayerId: node.imageEditState.activeLayerId ?? node.imageEditState.layers.at(-1)?.id,
      resultAssetIds: node.imageEditState.resultAssetIds ?? [],
      annotations: node.imageEditState.annotations ?? [],
      moveScale: node.imageEditState.moveScale,
      draftMask: node.imageEditState.draftMask,
      maskSnapshots: node.imageEditState.maskSnapshots ?? [],
      activeMaskSnapshotId: node.imageEditState.activeMaskSnapshotId,
      revisions: node.imageEditState.revisions ?? [],
      activeRevisionId: node.imageEditState.activeRevisionId,
    };
  }

  const sourceAssetIds = sourceAssetIdsForImageRefineNode(node);
  const layers = sourceAssetIds.map((assetId, index) => (
    createImageRefineLayer(assetId, createImageRefineLayerName(index, assetId, node), index === 0, createId)
  ));
  return {
    layers,
    activeLayerId: layers.at(-1)?.id,
    resultAssetIds: [],
    annotations: node.imageEditState?.annotations ?? [],
    moveScale: node.imageEditState?.moveScale,
    draftMask: undefined,
    maskSnapshots: [],
    revisions: [],
  };
}
