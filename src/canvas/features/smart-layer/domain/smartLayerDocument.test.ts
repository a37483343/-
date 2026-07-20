import { describe, expect, it } from 'vitest';
import {
  appendSmartLayerLayers,
  createSmartLayerDocument,
  patchSmartLayerText,
  smartLayerDocumentAssetIds,
  smartLayerStateFromDocument,
} from './smartLayerDocument';
import { defaultSmartLayerTransform, type SmartLayerText } from './smartLayerTypes';

const now = '2026-07-19T00:00:00.000Z';

function textLayer(): SmartLayerText {
  return {
    id: 'text-1',
    type: 'text',
    name: '标题',
    text: '原始标题',
    originalText: '原始标题',
    bounds: { x: 0.1, y: 0.1, width: 0.5, height: 0.12 },
    style: {
      fontFamily: 'sans-serif',
      fontSize: 64,
      fontWeight: 700,
      color: '#ffffff',
      textAlign: 'left',
      lineHeight: 1.2,
      letterSpacing: 0,
    },
    confidence: 0.92,
    visible: true,
    opacity: 1,
    transform: defaultSmartLayerTransform(),
    createdAt: now,
    updatedAt: now,
  };
}

describe('smart layer document', () => {
  it('creates a versioned document with a locked background', () => {
    const document = createSmartLayerDocument({
      id: 'doc-1',
      projectId: 'project-1',
      sourceAssetId: 'source-1',
      backgroundAssetId: 'background-1',
      width: 1024,
      height: 1024,
      now,
    });

    expect(document.schemaVersion).toBe(1);
    expect(document.layers[0]).toMatchObject({
      type: 'background',
      assetId: 'background-1',
      locked: true,
      repaired: true,
    });
  });

  it('tracks semantic counts and leaves the source immutable', () => {
    const base = createSmartLayerDocument({
      id: 'doc-1',
      projectId: 'project-1',
      sourceAssetId: 'source-1',
      backgroundAssetId: 'background-1',
      width: 1024,
      height: 1024,
      now,
    });
    const withText = appendSmartLayerLayers(base, [textLayer()], now);
    const edited = patchSmartLayerText(withText, 'text-1', { text: 'AI Token' }, now);

    expect(base.layers).toHaveLength(1);
    expect(edited.layers).toHaveLength(2);
    expect((edited.layers[1] as SmartLayerText).text).toBe('AI Token');
    expect((edited.layers[1] as SmartLayerText).useOriginalRaster).toBe(false);
    expect(smartLayerStateFromDocument(edited)).toMatchObject({
      sourceAssetId: 'source-1',
      status: 'ready',
      layerCount: 2,
      textLayerCount: 1,
      objectLayerCount: 0,
    });
  });

  it('collects every persisted asset reference without duplicates', () => {
    const document = appendSmartLayerLayers(createSmartLayerDocument({
      id: 'doc-1',
      projectId: 'project-1',
      sourceAssetId: 'source-1',
      backgroundAssetId: 'source-1',
      width: 512,
      height: 512,
      now,
    }), [{ ...textLayer(), originalRasterAssetId: 'text-raster-1' }], now);

    expect(smartLayerDocumentAssetIds(document)).toEqual(['source-1', 'text-raster-1']);
  });
});

