const IMAGE_FILE_EXTENSION_PATTERN = /\.(?:png|jpe?g|webp|gif|avif|bmp|tiff?)$/i;
const VIDEO_FILE_EXTENSION_PATTERN = /\.(?:mp4|mov|webm|m4v)$/i;

export function imageFileExtensionForMimeType(mimeType?: string) {
  const normalized = (mimeType ?? '').toLowerCase();
  if (normalized.includes('jpeg') || normalized.includes('jpg')) {
    return 'jpg';
  }
  if (normalized.includes('webp')) {
    return 'webp';
  }
  if (normalized.includes('gif')) {
    return 'gif';
  }
  if (normalized.includes('avif')) {
    return 'avif';
  }
  if (normalized.includes('png')) {
    return 'png';
  }
  return 'png';
}

export function withImageFileExtension(name: string | undefined, mimeType?: string, fallbackName = 'image') {
  const baseName = (name ?? '').trim() || fallbackName;
  return `${baseName.replace(IMAGE_FILE_EXTENSION_PATTERN, '')}.${imageFileExtensionForMimeType(mimeType)}`;
}

export function videoFileExtensionForMimeType(mimeType?: string) {
  const normalized = (mimeType ?? '').toLowerCase();
  if (normalized.includes('webm')) {
    return 'webm';
  }
  if (normalized.includes('quicktime') || normalized.includes('mov')) {
    return 'mov';
  }
  if (normalized.includes('m4v')) {
    return 'm4v';
  }
  return 'mp4';
}

export function withVideoFileExtension(name: string | undefined, mimeType?: string, fallbackName = 'video') {
  const baseName = (name ?? '').trim() || fallbackName;
  return `${baseName.replace(VIDEO_FILE_EXTENSION_PATTERN, '')}.${videoFileExtensionForMimeType(mimeType)}`;
}
