import type { CodexPanelMessage } from '../../../store/agentEngineStore';
import { fetchCodexAssetBlob } from '../../../services/codexSidecar';
import { blobToDataUrl } from '../../runtime/canvasImageFileAssets';
import {
  createAssetId,
  ensureImageAssetPreview,
  saveImageAsset,
} from '../../../utils/assetRepository';

export function codexSidebarImageTitle(message: CodexPanelMessage) {
  return message.content
    .split('\n')
    .map((line) => line.trim())
    .find(Boolean)
    ?.replace(/\.[^.]+$/, '')
    .slice(0, 80) || 'Codex 图片';
}

export async function importCodexGeneratedImage(
  path: string,
  itemTitle: string,
  imageIndex: number,
  sidecarUrl?: string,
) {
  const blob = await fetchCodexAssetBlob(path, sidecarUrl);
  const dataUrl = await blobToDataUrl(blob);
  const ext = blob.type.includes('jpeg')
    ? 'jpg'
    : blob.type.includes('webp')
      ? 'webp'
      : 'png';
  const asset = await ensureImageAssetPreview({
    id: createAssetId('codex-image'),
    name: `${itemTitle || 'codex-image'}-${imageIndex + 1}.${ext}`,
    mimeType: blob.type || 'image/png',
    dataUrl,
    createdAt: new Date().toISOString(),
  });
  await saveImageAsset(asset);
  return asset;
}
