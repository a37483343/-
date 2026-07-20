import type {
  CanvasGenerationConfig,
  CanvasGenerationHistoryItem,
  CanvasImageEditLayer,
  CanvasImageEditRevision,
  CanvasImageEditState,
  CanvasNodeData,
  ImageProviderConfig,
} from '../../../../types';
import type { ImageAssetRecord } from '../../../../utils/assetRepository';
import {
  appendImageRefineRevisionResults,
  createImageRefineRevisions,
} from './imageRefineRevisions';
import { uniqueImageRefineStrings } from './imageRefineState';

export interface BuildImageRefineRunResultInput {
  node: CanvasNodeData;
  baseEditState: CanvasImageEditState;
  beforeAsset: ImageAssetRecord;
  resultAssets: ImageAssetRecord[];
  prompt: string;
  editMode: CanvasImageEditRevision['editMode'];
  provider: ImageProviderConfig;
  model: string;
  aspectRatio: CanvasGenerationConfig['aspectRatio'];
  imageSize: CanvasGenerationConfig['imageSize'];
  createdAt: string;
  maskSnapshotId?: string;
  createLayer: (assetId: string, name: string) => CanvasImageEditLayer;
  createRevisionId: () => string;
  createHistoryId: () => string;
}

export interface ImageRefineRunResult {
  nextEditState: CanvasImageEditState;
  nextNodePatch: Partial<CanvasNodeData>;
  resultAssetIds: string[];
  historyItems: CanvasGenerationHistoryItem[];
}

const RESULT_LAYER_NAME = '\u6539\u56fe\u7ed3\u679c';

export function imageRefineResultLayerName(index: number, total: number) {
  return total > 1 ? `${RESULT_LAYER_NAME} ${index + 1}` : RESULT_LAYER_NAME;
}

export function buildImageRefineRunResult(input: BuildImageRefineRunResultInput): ImageRefineRunResult {
  const resultLayers = input.resultAssets.map((asset, index) => (
    input.createLayer(asset.id, imageRefineResultLayerName(index, input.resultAssets.length))
  ));
  const resultAssetIds = input.resultAssets.map((asset) => asset.id);
  const revisions = createImageRefineRevisions({
    afterAssets: input.resultAssets,
    beforeAssetId: input.beforeAsset.id,
    prompt: input.prompt,
    editMode: input.editMode,
    providerLabel: input.provider.label,
    model: input.model,
    maskSnapshotId: input.maskSnapshotId,
    fallbackCreatedAt: input.createdAt,
    createRevisionId: input.createRevisionId,
  });
  const nextEditState = appendImageRefineRevisionResults(input.baseEditState, {
    resultLayers,
    resultAssetIds,
    revisions,
  });
  const historyItems = input.resultAssets.map((asset) => ({
    id: input.createHistoryId(),
    assetId: asset.id,
    providerLabel: input.provider.label,
    model: input.model,
    prompt: input.prompt,
    aspectRatio: input.aspectRatio,
    imageSize: input.imageSize,
    referenceAssetIds: [input.beforeAsset.id],
    createdAt: asset.createdAt || input.createdAt,
    status: 'success' as const,
  }));
  const outputAssetIds = uniqueImageRefineStrings([
    ...(input.node.outputAssetIds ?? []),
    ...resultAssetIds,
  ]);
  const nextNodePatch: Partial<CanvasNodeData> = {
    outputAssetIds,
    imageEditState: nextEditState,
    generationConfig: {
      ...(input.node.generationConfig ?? {
        mode: 'image' as const,
        providerId: input.provider.id,
        model: input.model,
        aspectRatio: input.aspectRatio,
        imageSize: input.imageSize,
        count: 1,
        strength: 85,
      }),
      mode: 'image',
      providerId: input.provider.id,
      model: input.model,
      aspectRatio: input.aspectRatio,
      imageSize: input.imageSize,
    },
    generationHistory: [...historyItems, ...(input.node.generationHistory ?? [])].slice(0, 30),
    prompt: input.prompt,
    status: 'success',
    error: undefined,
  };
  nextNodePatch.assetId = resultAssetIds[0];

  return {
    nextEditState,
    nextNodePatch,
    resultAssetIds,
    historyItems,
  };
}
