const IMAGE_FILE_EXTENSION_PATTERN = /\.(png|jpe?g|webp|gif|bmp|avif|heic|heif)$/i;

export function isImageTransferFile(file: File) {
  return file.type.startsWith('image/') || IMAGE_FILE_EXTENSION_PATTERN.test(file.name);
}

export function imageFilesFromList(files: FileList | File[] | null | undefined) {
  return Array.from(files ?? []).filter(isImageTransferFile);
}

export function imageFilesFromDataTransfer(dataTransfer: DataTransfer | null | undefined) {
  if (!dataTransfer) {
    return [];
  }

  const files = imageFilesFromList(dataTransfer.files);
  for (const item of Array.from(dataTransfer.items ?? [])) {
    if (item.kind !== 'file') {
      continue;
    }
    const file = item.getAsFile();
    if (file && isImageTransferFile(file)) {
      files.push(file);
    }
  }

  const seen = new Set<string>();
  return files.filter((file) => {
    const key = `${file.name}-${file.type}-${file.size}-${file.lastModified}`;
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}

export function hasImageTransfer(dataTransfer: DataTransfer | null | undefined) {
  if (!dataTransfer) {
    return false;
  }
  if (imageFilesFromList(dataTransfer.files).length) {
    return true;
  }
  const items = Array.from(dataTransfer.items ?? []);
  if (items.some((item) => {
    if (item.kind !== 'file') {
      return false;
    }
    const file = item.getAsFile();
    return item.type.startsWith('image/') || Boolean(file && isImageTransferFile(file));
  })) {
    return true;
  }
  return Array.from(dataTransfer.types ?? []).includes('Files');
}
