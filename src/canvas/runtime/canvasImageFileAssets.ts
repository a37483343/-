import {
  createAssetId,
  createImageThumbnailFromBlob,
  fileToDataUrl,
  readImageDimensions,
  type ImageAssetRecord,
} from '../../utils/assetRepository';

export function blobToDataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('无法读取 Codex 图片。'));
    reader.readAsDataURL(blob);
  });
}

export function isSupportedImageFile(file: File) {
  return file.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(file.name);
}

export function isLikelyCodexSkillTransfer(dataTransfer: DataTransfer | null | undefined) {
  if (!dataTransfer) {
    return false;
  }
  const files = Array.from(dataTransfer.files ?? []);
  if (files.some((file) => file.name === 'SKILL.md' || /\.zip$/i.test(file.name))) {
    return true;
  }
  return Array.from(dataTransfer.items ?? []).some((item) => {
    const entry = item.webkitGetAsEntry();
    return Boolean(entry?.isDirectory || entry?.name === 'SKILL.md' || (entry?.name && /\.zip$/i.test(entry.name)));
  });
}

export async function fileToAsset(file: File): Promise<ImageAssetRecord> {
  const [dataUrl, thumbnail] = await Promise.all([
    fileToDataUrl(file),
    createImageThumbnailFromBlob(file).catch(() => undefined),
  ]);
  const dimensions = thumbnail?.originalWidth && thumbnail.originalHeight
    ? {}
    : await readImageDimensions(dataUrl).catch(() => ({}));
  return {
    id: createAssetId('asset'),
    name: file.name || 'uploaded-image',
    mimeType: file.type || 'image/png',
    dataUrl,
    createdAt: new Date().toISOString(),
    width: thumbnail?.originalWidth ?? dimensions.width,
    height: thumbnail?.originalHeight ?? dimensions.height,
    thumbnailDataUrl: thumbnail?.dataUrl,
    thumbnailWidth: thumbnail?.width,
    thumbnailHeight: thumbnail?.height,
    thumbnailGeneratedAt: thumbnail ? new Date().toISOString() : undefined,
    thumbnailMimeType: thumbnail?.mimeType,
  };
}

export function imageAssetExtension(asset: ImageAssetRecord) {
  const mime = asset.mimeType?.toLowerCase() ?? '';
  if (mime.includes('jpeg') || mime.includes('jpg')) {
    return 'jpg';
  }
  if (mime.includes('webp')) {
    return 'webp';
  }
  if (mime.includes('gif')) {
    return 'gif';
  }
  return 'png';
}

export function safeDownloadName(value: string, fallback: string) {
  const clean = value
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
  return clean || fallback;
}

export function imageDownloadName(asset: ImageAssetRecord, title: string) {
  const rawName = safeDownloadName(asset.name || title || 'image', 'image');
  if (/\.[a-z0-9]{2,5}$/i.test(rawName)) {
    return rawName;
  }
  return `${rawName}.${imageAssetExtension(asset)}`;
}
