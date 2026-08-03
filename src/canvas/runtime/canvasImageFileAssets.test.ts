import { describe, expect, it } from 'vitest';
import {
  heicImageJpegName,
  isHeicImageFile,
  isSupportedImageFile,
} from './canvasImageFileAssets';

function imageFile(name: string, type = '') {
  return new File([], name, { type });
}

describe('canvas image file support', () => {
  it('recognizes HEIC and HEIF files by extension when the browser omits the MIME type', () => {
    expect(isSupportedImageFile(imageFile('portrait.HEIC'))).toBe(true);
    expect(isSupportedImageFile(imageFile('portrait.heif', 'application/octet-stream'))).toBe(true);
    expect(isHeicImageFile(imageFile('portrait.HEIC'))).toBe(true);
    expect(isHeicImageFile(imageFile('portrait.heif', 'application/octet-stream'))).toBe(true);
  });

  it('recognizes the standard HEIC and HEIF MIME types', () => {
    expect(isHeicImageFile(imageFile('upload', 'image/heic'))).toBe(true);
    expect(isHeicImageFile(imageFile('upload', 'image/heif-sequence'))).toBe(true);
  });

  it('renames converted HEIC assets with a JPEG extension', () => {
    expect(heicImageJpegName('IMG_2048.HEIC')).toBe('IMG_2048.jpg');
    expect(heicImageJpegName('scan.heif')).toBe('scan.jpg');
    expect(heicImageJpegName('')).toBe('uploaded-image.jpg');
  });

  it('does not treat unrelated files as images', () => {
    expect(isSupportedImageFile(imageFile('notes.txt', 'text/plain'))).toBe(false);
    expect(isHeicImageFile(imageFile('notes.txt', 'text/plain'))).toBe(false);
  });
});
