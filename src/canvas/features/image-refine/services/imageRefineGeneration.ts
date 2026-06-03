export interface ImageRefineGeneratedImageResult {
  images?: Array<{ dataUrl: string; mimeType?: string; width?: number; height?: number }>;
  imageDataUrl?: string;
  mimeType?: string;
  width?: number;
  height?: number;
}

export function dataUrlMimeType(dataUrl: string, fallback = 'image/png') {
  return dataUrl.match(/^data:([^;,]+);base64,/)?.[1] ?? fallback;
}

export function generatedImagesFromResult(result: ImageRefineGeneratedImageResult) {
  if (result.images?.length) {
    return result.images;
  }
  if (result.imageDataUrl) {
    return [{
      dataUrl: result.imageDataUrl,
      mimeType: result.mimeType ?? dataUrlMimeType(result.imageDataUrl),
      width: result.width,
      height: result.height,
    }];
  }
  return [];
}
