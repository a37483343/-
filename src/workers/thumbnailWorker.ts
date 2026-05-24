/// <reference lib="webworker" />

interface ThumbnailRequest {
  id: string;
  dataUrl?: string;
  blob?: Blob;
  maxEdge: number;
  quality: number;
}

interface ThumbnailSuccessResponse {
  id: string;
  ok: true;
  thumbnailDataUrl: string;
  thumbnailWidth?: number;
  thumbnailHeight?: number;
  width?: number;
  height?: number;
  mimeType: string;
}

interface ThumbnailErrorResponse {
  id: string;
  ok: false;
  error: string;
}

const scope = self as DedicatedWorkerGlobalScope;

function canvasBlobToDataUrl(blob: Blob) {
  const reader = new FileReaderSync();
  return reader.readAsDataURL(blob);
}

function scaledSize(width: number, height: number, maxEdge: number) {
  const imageMaxEdge = Math.max(width, height);
  if (!width || !height || imageMaxEdge <= maxEdge) {
    return { width, height };
  }
  const scale = maxEdge / imageMaxEdge;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

async function createThumbnail({ dataUrl, blob, maxEdge, quality }: ThumbnailRequest): Promise<Omit<ThumbnailSuccessResponse, 'id' | 'ok'>> {
  const sourceBlob = blob ?? (dataUrl ? await (await fetch(dataUrl)).blob() : undefined);
  if (!sourceBlob) {
    throw new Error('Missing thumbnail source.');
  }
  const bitmap = await createImageBitmap(sourceBlob);
  const width = bitmap.width;
  const height = bitmap.height;
  const thumbnailSize = scaledSize(width, height, maxEdge);

  if (!thumbnailSize.width || !thumbnailSize.height) {
    bitmap.close();
    return {
      thumbnailDataUrl: dataUrl ?? canvasBlobToDataUrl(sourceBlob),
      width,
      height,
      mimeType: sourceBlob.type || 'image/png',
    };
  }

  const canvas = new OffscreenCanvas(thumbnailSize.width, thumbnailSize.height);
  const context = canvas.getContext('2d', { alpha: true });
  if (!context) {
    bitmap.close();
    return {
      thumbnailDataUrl: dataUrl ?? canvasBlobToDataUrl(sourceBlob),
      width,
      height,
      mimeType: sourceBlob.type || 'image/png',
    };
  }

  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'medium';
  context.drawImage(bitmap, 0, 0, thumbnailSize.width, thumbnailSize.height);
  bitmap.close();

  const outputBlob = await canvas.convertToBlob({
    type: 'image/webp',
    quality,
  });

  return {
    thumbnailDataUrl: canvasBlobToDataUrl(outputBlob),
    thumbnailWidth: thumbnailSize.width,
    thumbnailHeight: thumbnailSize.height,
    width,
    height,
    mimeType: outputBlob.type || 'image/webp',
  };
}

scope.onmessage = (event: MessageEvent<ThumbnailRequest>) => {
  const request = event.data;
  void createThumbnail(request)
    .then((result) => {
      scope.postMessage({
        id: request.id,
        ok: true,
        ...result,
      } satisfies ThumbnailSuccessResponse);
    })
    .catch((error) => {
      scope.postMessage({
        id: request.id,
        ok: false,
        error: error instanceof Error ? error.message : 'Unable to create thumbnail.',
      } satisfies ThumbnailErrorResponse);
    });
};

export {};
