import { useCallback, type Dispatch, type SetStateAction } from 'react';
import { getCachedCanvasImageAsset } from '../../../stores/canvasAssetStore';
import type { ImageAssetRecord } from '../../../utils/assetRepository';

export function useImageEditAssetResolver(
  assetById: Map<string, ImageAssetRecord>,
  setAssetById: Dispatch<SetStateAction<Map<string, ImageAssetRecord>>>,
) {
  return useCallback(async (assetId: string) => {
    const cached = assetById.get(assetId);
    if (cached) {
      return cached;
    }
    const asset = await getCachedCanvasImageAsset(assetId);
    if (asset) {
      setAssetById((current) => new Map(current).set(asset.id, asset));
    }
    return asset;
  }, [assetById, setAssetById]);
}
