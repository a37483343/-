import {
  createAssetId,
  createImageThumbnailFromBlob,
  fileToDataUrl,
  readImageDimensions,
  type ImageAssetRecord,
} from '../../utils/assetRepository';

const SUPPORTED_IMAGE_EXTENSION_PATTERN = /\.(png|jpe?g|webp|heic|heif)$/i;
const HEIC_IMAGE_EXTENSION_PATTERN = /\.(heic|heif)$/i;
const HEIC_IMAGE_MIME_PATTERN = /^image\/(heic|heif)(?:-sequence)?$/i;

export function blobToDataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('无法读取 Codex 图片。'));
    reader.readAsDataURL(blob);
  });
}

export function isSupportedImageFile(file: File) {
  return file.type.startsWith('image/') || SUPPORTED_IMAGE_EXTENSION_PATTERN.test(file.name);
}

export function isHeicImageFile(file: Pick<File, 'name' | 'type'>) {
  return HEIC_IMAGE_MIME_PATTERN.test(file.type) || HEIC_IMAGE_EXTENSION_PATTERN.test(file.name);
}

export function heicImageJpegName(name: string) {
  const baseName = name.replace(HEIC_IMAGE_EXTENSION_PATTERN, '').trim() || 'uploaded-image';
  return `${baseName}.jpg`;
}

async function normalizeCanvasImageFile(file: File) {
  if (!isHeicImageFile(file)) {
    return file;
  }

  try {
    const { heicTo } = await import('heic-to/csp');
    const jpegBlob = await heicTo({
      blob: file,
      type: 'image/jpeg',
      quality: 0.92,
    });
    return new File([jpegBlob], heicImageJpegName(file.name), {
      type: 'image/jpeg',
      lastModified: file.lastModified,
    });
  } catch (error) {
    throw new Error(`无法读取 ${file.name || 'HEIC 图片'}，请确认文件未损坏。`, { cause: error });
  }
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
  const normalizedFile = await normalizeCanvasImageFile(file);
  const [dataUrl, thumbnail] = await Promise.all([
    fileToDataUrl(normalizedFile),
    createImageThumbnailFromBlob(normalizedFile).catch(() => undefined),
  ]);
  const dimensions = thumbnail?.originalWidth && thumbnail.originalHeight
    ? {}
    : await readImageDimensions(dataUrl).catch(() => ({}));
  return {
    id: createAssetId('asset'),
    name: normalizedFile.name || 'uploaded-image',
    mimeType: normalizedFile.type || 'image/png',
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
