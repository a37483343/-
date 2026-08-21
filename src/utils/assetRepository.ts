import {
  createAssetId,
  createImageThumbnailFromBlob,
  deleteImageAsset,
  deleteImageAssets,
  ensureImageAssetPreview,
  fileToDataUrl,
  getImageAsset,
  getImageAssetThumbnail,
  listImageAssetIds,
  listImageAssets,
  readImageDimensions,
  saveImageAsset,
  withImageDimensions,
  type ImageAssetRecord,
} from './imageAssets';

export type { ImageAssetRecord };

export {
  createAssetId,
  createImageThumbnailFromBlob,
  deleteImageAsset,
  deleteImageAssets,
  ensureImageAssetPreview,
  fileToDataUrl,
  getImageAsset,
  getImageAssetThumbnail,
  listImageAssetIds,
  listImageAssets,
  readImageDimensions,
  saveImageAsset,
  withImageDimensions,
};

export interface ImageAssetRepository {
  createAssetId: typeof createAssetId;
  createImageThumbnailFromBlob: typeof createImageThumbnailFromBlob;
  deleteImageAsset: typeof deleteImageAsset;
  deleteImageAssets: typeof deleteImageAssets;
  ensureImageAssetPreview: typeof ensureImageAssetPreview;
  fileToDataUrl: typeof fileToDataUrl;
  getImageAsset: typeof getImageAsset;
  getImageAssetThumbnail: typeof getImageAssetThumbnail;
  listImageAssetIds: typeof listImageAssetIds;
  listImageAssets: typeof listImageAssets;
  readImageDimensions: typeof readImageDimensions;
  saveImageAsset: typeof saveImageAsset;
  withImageDimensions: typeof withImageDimensions;
}

export const browserImageAssetRepository: ImageAssetRepository = {
  createAssetId,
  createImageThumbnailFromBlob,
  deleteImageAsset,
  deleteImageAssets,
  ensureImageAssetPreview,
  fileToDataUrl,
  getImageAsset,
  getImageAssetThumbnail,
  listImageAssetIds,
  listImageAssets,
  readImageDimensions,
  saveImageAsset,
  withImageDimensions,
};

export const imageAssetRepository = browserImageAssetRepository;
