export interface ImageAssetRecord {
  id: string;
  name: string;
  mimeType: string;
  dataUrl: string;
  /** Original provider URL when the generated media must be reused by that provider (for example VEO extension). */
  sourceUrl?: string;
  sourceProviderId?: string;
  sourceModel?: string;
  sourceTaskId?: string;
  /** Stateful provider interaction used to continue editing generated media. */
  sourceInteractionId?: string;
  /** Source asset for edits, extensions, or regeneration. */
  parentAssetId?: string;
  createdAt: string;
  width?: number;
  height?: number;
  thumbnailDataUrl?: string;
  thumbnailWidth?: number;
  thumbnailHeight?: number;
  thumbnailGeneratedAt?: string;
  thumbnailMimeType?: string;
  previewDataUrl?: string;
  previewWidth?: number;
  previewHeight?: number;
  previewGeneratedAt?: string;
}

export interface ImageAssetThumbnailRecord {
  id: string;
  name: string;
  mimeType: string;
  createdAt: string;
  width?: number;
  height?: number;
  thumbnailDataUrl: string;
  thumbnailWidth?: number;
  thumbnailHeight?: number;
  thumbnailGeneratedAt?: string;
  thumbnailMimeType?: string;
}
