import { useEffect, useMemo } from 'react';
import { assetIdsForNode, uniqueAssetIds } from '../features/assets/nodeAssetIds';
import { previewAssetIdsForNode } from '../features/image-preview/imagePreviewState';
import {
  getCachedCanvasImageAsset,
  getCachedCanvasPreviewAsset,
} from '../../stores/canvasAssetStore';
import type { CanvasNodeData } from '../../types';

const BACKFILL_IDLE_TIMEOUT_MS = 1200;
const BACKFILL_BATCH_SIZE = 2;
const BACKFILL_ASSET_ID_SEPARATOR = '\n';

function scheduleIdle(callback: () => void) {
  const idleWindow = typeof window !== 'undefined'
    ? (window as Window & { requestIdleCallback?: (callback: () => void, options?: { timeout?: number }) => number })
    : undefined;
  if (idleWindow?.requestIdleCallback) {
    return idleWindow.requestIdleCallback(callback, { timeout: BACKFILL_IDLE_TIMEOUT_MS });
  }
  return window.setTimeout(callback, 60);
}

function cancelIdle(id: number) {
  const idleWindow = typeof window !== 'undefined'
    ? (window as Window & {
      cancelIdleCallback?: (id: number) => void;
    })
    : undefined;
  if (idleWindow?.cancelIdleCallback) {
    idleWindow.cancelIdleCallback(id);
    return;
  }
  window.clearTimeout(id);
}

export function useCanvasImageThumbnailBackfill(nodes: CanvasNodeData[], enabled: boolean) {
  const assetIds = useMemo(() => uniqueAssetIds(nodes.flatMap((node) => [
    ...assetIdsForNode(node),
    ...previewAssetIdsForNode(node),
  ])), [nodes]);
  const assetIdKey = assetIds.join(BACKFILL_ASSET_ID_SEPARATOR);

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') {
      return undefined;
    }

    let cancelled = false;
    let idleId: number | undefined;
    const backfillAssetIds = assetIdKey ? assetIdKey.split(BACKFILL_ASSET_ID_SEPARATOR) : [];
    let cursor = 0;

    async function processBatch() {
      if (cancelled) {
        return;
      }
      const batch = backfillAssetIds.slice(cursor, cursor + BACKFILL_BATCH_SIZE);
      cursor += BACKFILL_BATCH_SIZE;
      await Promise.all(batch.map(async (assetId) => {
        const asset = await getCachedCanvasImageAsset(assetId).catch(() => undefined);
        if (!asset || !asset.mimeType.startsWith('image/') || (asset.thumbnailDataUrl && asset.thumbnailWidth && asset.thumbnailHeight)) {
          return;
        }
        await getCachedCanvasPreviewAsset(asset).catch(() => undefined);
      }));

      if (!cancelled && cursor < backfillAssetIds.length) {
        idleId = scheduleIdle(() => {
          void processBatch();
        });
      }
    }

    idleId = scheduleIdle(() => {
      void processBatch();
    });

    return () => {
      cancelled = true;
      if (idleId !== undefined) {
        cancelIdle(idleId);
      }
    };
  }, [assetIdKey, enabled]);
}
