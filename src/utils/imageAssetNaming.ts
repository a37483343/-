const IMAGE_FILE_EXTENSION_PATTERN = /\.(?:png|jpe?g|webp|gif|avif|bmp|tiff?)$/i;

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
