import type {
  CanvasGenerationConfig,
  CanvasImageEditRevision,
  CanvasImageEditState,
  CanvasNodeData,
  ImageProviderConfig,
} from '../../../../types';
import type { ImageAssetRecord } from '../../../../utils/assetRepository';

export interface ResolvedImageRefineWorkflowAsset {
  assetId: string;
  asset: ImageAssetRecord | undefined;
}

export interface ImageRefineWorkflowExportControls {
  aspectRatio: CanvasGenerationConfig['aspectRatio'];
  imageSize: CanvasGenerationConfig['imageSize'];
  editMode: CanvasImageEditRevision['editMode'];
}

export interface ImageRefineWorkflowExportInput {
  node: CanvasNodeData;
  prompt: string;
  editState: CanvasImageEditState;
  assets: ImageAssetRecord[];
  provider?: ImageProviderConfig;
  selectedModel?: string;
  controls: ImageRefineWorkflowExportControls;
  exportedAt?: string;
}

export function missingImageRefineWorkflowAssetIds(items: ResolvedImageRefineWorkflowAsset[]) {
  return items
    .filter((item) => !item.asset)
    .map((item) => item.assetId);
}

export function resolvedImageRefineWorkflowAssets(items: ResolvedImageRefineWorkflowAsset[]) {
  return items
    .map((item) => item.asset)
    .filter((asset): asset is ImageAssetRecord => Boolean(asset));
}

export function serializeImageRefineWorkflowAsset(asset: ImageAssetRecord) {
  return {
    id: asset.id,
    name: asset.name,
    mimeType: asset.mimeType,
    width: asset.width,
    height: asset.height,
    createdAt: asset.createdAt,
    dataUrl: asset.dataUrl,
    previewDataUrl: asset.previewDataUrl,
    thumbnailDataUrl: asset.thumbnailDataUrl,
  };
}

export function createImageRefineWorkflowExportPayload(input: ImageRefineWorkflowExportInput) {
  const { node, provider } = input;

  return {
    format: 'canvas-image-edit-workflow',
    version: 1,
    exportedAt: input.exportedAt ?? new Date().toISOString(),
    node: {
      id: node.id,
      type: node.type,
      title: node.title,
      prompt: input.prompt,
      assetId: node.assetId,
      outputAssetIds: node.outputAssetIds,
      generationConfig: node.generationConfig,
    },
    imageEditState: input.editState,
    assets: input.assets.map(serializeImageRefineWorkflowAsset),
    provider: provider ? {
      id: provider.id,
      label: provider.label,
      type: provider.type,
      baseUrl: provider.baseUrl,
      model: input.selectedModel || provider.model,
      modelList: provider.modelList,
    } : undefined,
    controls: input.controls,
  };
}
