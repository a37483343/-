import type { GenerateImageResult } from '../../../../services/llm';
import { cacheCanvasImageAsset } from '../../../../stores/canvasAssetStore';
import {
  createAssetId,
  ensureImageAssetPreview,
  saveImageAsset,
  type ImageAssetRecord,
} from '../../../../utils/assetRepository';
import { withImageFileExtension } from '../../../../utils/imageAssetNaming';
import type { ComposedImageEditLayer } from './layerComposer';
import { dataUrlMimeType, generatedImagesFromResult } from './imageRefineGeneration';

export interface SaveImageRefineRunAssetsInput {
  result: GenerateImageResult;
  composed: ComposedImageEditLayer;
  nodeTitle?: string;
  createdAt?: string;
}

export interface SavedImageRefineRunAssets {
  createdAt: string;
  beforeAsset: ImageAssetRecord;
  resultAssets: ImageAssetRecord[];
}

const FALLBACK_IMAGE_TITLE = '\u56fe\u7247';
const NO_IMAGE_RESULT_ERROR = '\u56fe\u7247\u6a21\u578b\u6ca1\u6709\u8fd4\u56de\u7ed3\u679c\u3002';
const NO_IMAGE_DATA_ERROR = '\u56fe\u7247\u6a21\u578b\u6ca1\u6709\u8fd4\u56de\u56fe\u7247\u6570\u636e\u3002';
const BEFORE_IMAGE_SUFFIX = '\u4fee\u6539\u524d';
const REFINE_RESULT_SUFFIX = '\u7cbe\u4fee';

export function assertImageRefineGenerationResult(result: GenerateImageResult) {
  if (!result.ok) {
    throw new Error(result.error || NO_IMAGE_RESULT_ERROR);
  }

  const images = generatedImagesFromResult(result);
  if (!images.length) {
    throw new Error(NO_IMAGE_DATA_ERROR);
  }
  return images;
}

export async function saveImageRefineRunAssets(
  input: SaveImageRefineRunAssetsInput,
): Promise<SavedImageRefineRunAssets> {
  const createdAt = input.createdAt ?? new Date().toISOString();
  const title = input.nodeTitle || FALLBACK_IMAGE_TITLE;
  const images = assertImageRefineGenerationResult(input.result);
  const beforeAsset = await ensureImageAssetPreview({
    id: createAssetId('image-edit-before'),
    name: withImageFileExtension(`${title}-${BEFORE_IMAGE_SUFFIX}`, input.composed.mimeType),
    mimeType: input.composed.mimeType,
    dataUrl: input.composed.dataUrl,
    width: input.composed.width,
    height: input.composed.height,
    createdAt,
  });
  await saveImageAsset(beforeAsset);
  cacheCanvasImageAsset(beforeAsset);

  const resultAssets = await Promise.all(images.map(async (image, index) => {
    const mimeType = image.mimeType ?? dataUrlMimeType(image.dataUrl);
    const asset = await ensureImageAssetPreview({
      id: createAssetId('image-edit-result'),
      name: withImageFileExtension(`${title}-${REFINE_RESULT_SUFFIX}-${index + 1}`, mimeType),
      mimeType,
      dataUrl: image.dataUrl,
      width: image.width,
      height: image.height,
      createdAt,
    });
    await saveImageAsset(asset);
    cacheCanvasImageAsset(asset);
    return asset;
  }));

  return {
    createdAt,
    beforeAsset,
    resultAssets,
  };
}
