export interface ImageAssetRecord {
  id: string;
  name: string;
  mimeType: string;
  dataUrl: string;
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
