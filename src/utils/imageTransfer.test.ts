import { describe, expect, it } from 'vitest';
import { hasImageTransfer, imageFilesFromDataTransfer } from './imageTransfer';

describe('HEIC image transfer', () => {
  it('accepts a dragged HEIC file when the browser reports a generic MIME type', () => {
    const file = new File([], 'camera-photo.HEIC', { type: 'application/octet-stream' });
    const dataTransfer = {
      files: [],
      items: [
        {
          kind: 'file',
          type: 'application/octet-stream',
          getAsFile: () => file,
        },
      ],
      types: ['Files'],
    } as unknown as DataTransfer;

    expect(imageFilesFromDataTransfer(dataTransfer)).toEqual([file]);
    expect(hasImageTransfer(dataTransfer)).toBe(true);
  });
});
