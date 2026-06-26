import type { GenerateImageInput, GenerateImageResult } from './llm';

export type NormalizedImage = {
  dataUrl: string;
  mimeType: string;
  width?: number;
  height?: number;
  sourceWidth?: number;
  sourceHeight?: number;
  finalWidth?: number;
  finalHeight?: number;
  postProcessed?: boolean;
};

export function dataUrlMimeType(dataUrl: string, fallback = 'image/png') {
  return dataUrl.match(/^data:([^;,]+);base64,/)?.[1] ?? fallback;
}

export function normalizeGenerationCount(count: number | undefined, maxCount: number) {
  return Math.min(Math.max(Math.round(count ?? 1), 1), maxCount);
}

export function imageRequestAbortMessage(signal?: AbortSignal) {
  const reason = signal && 'reason' in signal ? (signal as AbortSignal & { reason?: unknown }).reason : undefined;
  if (reason instanceof Error && reason.message.trim()) {
    return reason.message.trim();
  }
  if (typeof reason === 'string' && reason.trim()) {
    return reason.trim();
  }
  return '请求已取消。';
}

export function imageRequestAbortResult(input: Pick<GenerateImageInput, 'model' | 'signal'>): GenerateImageResult | undefined {
  return input.signal?.aborted
    ? { ok: false, model: input.model, error: imageRequestAbortMessage(input.signal) }
    : undefined;
}

export function imagesFromGenerationResult(result: GenerateImageResult): NormalizedImage[] {
  if (result.images?.length) {
    return result.images.map((image) => ({
      dataUrl: image.dataUrl,
      mimeType: image.mimeType ?? dataUrlMimeType(image.dataUrl),
      width: image.width,
      height: image.height,
      sourceWidth: image.sourceWidth,
      sourceHeight: image.sourceHeight,
      finalWidth: image.finalWidth,
      finalHeight: image.finalHeight,
      postProcessed: image.postProcessed,
    }));
  }

  if (!result.imageDataUrl) {
    return [];
  }

  return [{
    dataUrl: result.imageDataUrl,
    mimeType: result.mimeType ?? dataUrlMimeType(result.imageDataUrl),
    width: result.width,
    height: result.height,
    sourceWidth: result.sourceWidth,
    sourceHeight: result.sourceHeight,
    finalWidth: result.finalWidth,
    finalHeight: result.finalHeight,
    postProcessed: result.postProcessed,
  }];
}

export function stripModelDisplaySuffix(model: string) {
  return model
    .replace(/\s*(?:\[[^\]]+\]|\([^)]*\)|（[^）]*）)\s*$/g, '')
    .trim();
}

export function normalizeImageModelForRequest(model?: string) {
  return (model ?? '').trim();
}

export function normalizeModelKey(model: string) {
  return model.trim().toLowerCase().replace(/^models\//, '');
}

export function compactModelKey(model: string) {
  return normalizeModelKey(stripModelDisplaySuffix(model)).replace(/[\s_-]+/g, '');
}
