import { previewAssetIdsForGeneratorSource } from '../../generatorInputSources';
import { getPortDefinition, PORTS } from '../../nodeRegistry';
import { uniqueAssetIds } from '../../features/assets/nodeAssetIds';
import type { CodexImageReferenceInput } from '../../../services/codexSidecar';
import type { CanvasNodeData } from '../../../types';
import {
  getImageAsset,
  type ImageAssetRecord,
} from '../../../utils/assetRepository';

export function codexReferenceOutputPort(node: CanvasNodeData) {
  if (getPortDefinition(node, PORTS.imageOut, 'output')) {
    return PORTS.imageOut;
  }
  if (getPortDefinition(node, PORTS.generatorImagesOut, 'output')) {
    return PORTS.generatorImagesOut;
  }
  return undefined;
}

export async function codexReferenceImagesForNodes(referenceNodes: CanvasNodeData[]): Promise<CodexImageReferenceInput[]> {
  const assetIds = uniqueAssetIds(referenceNodes.flatMap((node) => previewAssetIdsForGeneratorSource(node))).slice(0, 6);
  const assets = (await Promise.all(assetIds.map((assetId) => getImageAsset(assetId))))
    .filter(Boolean) as ImageAssetRecord[];
  return assets
    .filter((asset) => Boolean(asset.dataUrl?.startsWith('data:image/')))
    .map((asset, index) => ({
      name: asset.name || `reference-${index + 1}.png`,
      mimeType: asset.mimeType || 'image/png',
      dataUrl: asset.dataUrl,
      width: asset.width,
      height: asset.height,
    }));
}
