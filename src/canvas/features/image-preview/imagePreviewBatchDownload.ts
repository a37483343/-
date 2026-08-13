import { imageAssetExtension, imageDownloadName, safeDownloadName } from '../../runtime/canvasImageFileAssets';
import { getImageAsset, type ImageAssetRecord } from '../../../utils/assetRepository';

export interface ImagePreviewDownloadTarget {
  assetId: string;
  title: string;
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xEDB88320 ^ (value >>> 1) : value >>> 1;
    }
    table[index] = value >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array) {
  let crc = 0xFFFFFFFF;
  for (const byte of bytes) {
    crc = CRC32_TABLE[(crc ^ byte) & 0xFF] ^ (crc >>> 8);
  }
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

function dataUrlToBytes(dataUrl: string) {
  const [header = '', payload = ''] = dataUrl.split(',');
  if (!payload) {
    throw new Error('图片数据为空。');
  }
  if (header.includes(';base64')) {
    const binary = atob(payload);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index);
    }
    return bytes;
  }
  return new TextEncoder().encode(decodeURIComponent(payload));
}

function writeUint16(output: number[], value: number) {
  output.push(value & 0xFF, (value >>> 8) & 0xFF);
}

function writeUint32(output: number[], value: number) {
  output.push(value & 0xFF, (value >>> 8) & 0xFF, (value >>> 16) & 0xFF, (value >>> 24) & 0xFF);
}

function bytesToBlobPart(bytes: Uint8Array): BlobPart {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

function uniqueFilename(name: string, usedNames: Set<string>, index: number) {
  const safeName = safeDownloadName(name, `image-${index + 1}.png`);
  if (!usedNames.has(safeName)) {
    usedNames.add(safeName);
    return safeName;
  }
  const extensionMatch = safeName.match(/(\.[a-z0-9]{2,8})$/i);
  const extension = extensionMatch?.[1] ?? '';
  const base = extension ? safeName.slice(0, -extension.length) : safeName;
  let suffix = 2;
  let candidate = `${base}-${suffix}${extension}`;
  while (usedNames.has(candidate)) {
    suffix += 1;
    candidate = `${base}-${suffix}${extension}`;
  }
  usedNames.add(candidate);
  return candidate;
}

function createZipBlob(files: Array<{ name: string; bytes: Uint8Array }>) {
  const parts: BlobPart[] = [];
  const centralDirectory: number[] = [];
  const encoder = new TextEncoder();
  let offset = 0;

  files.forEach((file) => {
    const nameBytes = encoder.encode(file.name);
    const checksum = crc32(file.bytes);
    const localHeaderOffset = offset;
    const localHeader: number[] = [];

    writeUint32(localHeader, 0x04034B50);
    writeUint16(localHeader, 20);
    writeUint16(localHeader, 0x0800);
    writeUint16(localHeader, 0);
    writeUint16(localHeader, 0);
    writeUint16(localHeader, 0);
    writeUint32(localHeader, checksum);
    writeUint32(localHeader, file.bytes.length);
    writeUint32(localHeader, file.bytes.length);
    writeUint16(localHeader, nameBytes.length);
    writeUint16(localHeader, 0);
    localHeader.push(...nameBytes);
    parts.push(bytesToBlobPart(new Uint8Array(localHeader)), bytesToBlobPart(file.bytes));
    offset += localHeader.length + file.bytes.length;

    writeUint32(centralDirectory, 0x02014B50);
    writeUint16(centralDirectory, 20);
    writeUint16(centralDirectory, 20);
    writeUint16(centralDirectory, 0x0800);
    writeUint16(centralDirectory, 0);
    writeUint16(centralDirectory, 0);
    writeUint16(centralDirectory, 0);
    writeUint32(centralDirectory, checksum);
    writeUint32(centralDirectory, file.bytes.length);
    writeUint32(centralDirectory, file.bytes.length);
    writeUint16(centralDirectory, nameBytes.length);
    writeUint16(centralDirectory, 0);
    writeUint16(centralDirectory, 0);
    writeUint16(centralDirectory, 0);
    writeUint16(centralDirectory, 0);
    writeUint32(centralDirectory, 0);
    writeUint32(centralDirectory, localHeaderOffset);
    centralDirectory.push(...nameBytes);
  });

  const centralDirectoryOffset = offset;
  const endRecord: number[] = [];
  writeUint32(endRecord, 0x06054B50);
  writeUint16(endRecord, 0);
  writeUint16(endRecord, 0);
  writeUint16(endRecord, files.length);
  writeUint16(endRecord, files.length);
  writeUint32(endRecord, centralDirectory.length);
  writeUint32(endRecord, centralDirectoryOffset);
  writeUint16(endRecord, 0);
  parts.push(bytesToBlobPart(new Uint8Array(centralDirectory)), bytesToBlobPart(new Uint8Array(endRecord)));

  return new Blob(parts, { type: 'application/zip' });
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

export async function loadImagePreviewDownloadTargets(targets: ImagePreviewDownloadTarget[]) {
  const records: Array<{ target: ImagePreviewDownloadTarget; asset: ImageAssetRecord }> = [];
  for (const target of targets) {
    const asset = await getImageAsset(target.assetId);
    if (!asset) {
      throw new Error(`图片资产不存在：${target.title || target.assetId}`);
    }
    records.push({ target, asset });
  }
  return records;
}

export async function downloadImagePreviewTargetZip(
  targets: ImagePreviewDownloadTarget[],
  filename: string,
  options?: { preferTargetTitle?: boolean },
) {
  const records = await loadImagePreviewDownloadTargets(targets);
  const usedNames = new Set<string>();
  const files = records.map(({ target, asset }, index) => ({
    name: uniqueFilename(
      options?.preferTargetTitle
        ? `${safeDownloadName(target.title, `image-${index + 1}`)}.${imageAssetExtension(asset)}`
        : imageDownloadName(asset, target.title),
      usedNames,
      index,
    ),
    bytes: dataUrlToBytes(asset.dataUrl),
  }));
  downloadBlob(createZipBlob(files), filename);
}
