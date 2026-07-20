import {
  SMART_LAYER_SCHEMA_VERSION,
  defaultSmartLayerTransform,
  type CanvasSmartLayerState,
  type SmartLayerDocument,
  type SmartLayerDocumentLayer,
  type SmartLayerText,
} from './smartLayerTypes';

function uniqueStrings(values: Array<string | undefined>) {
  return Array.from(new Set(values.filter(Boolean) as string[]));
}

export function smartLayerDocumentAssetIds(document?: SmartLayerDocument) {
  if (!document) {
    return [];
  }
  return uniqueStrings([
    document.sourceAssetId,
    document.previewAssetId,
    ...document.layers.flatMap((layer) => {
      if (layer.type === 'background') {
        return [layer.assetId];
      }
      if (layer.type === 'object') {
        return [layer.assetId, layer.maskAssetId];
      }
      if (layer.type === 'text') {
        return [layer.originalRasterAssetId];
      }
      return [];
    }),
  ]);
}

export function createSmartLayerDocument(input: {
  id: string;
  projectId: string;
  sourceAssetId: string;
  sourceHash?: string;
  width: number;
  height: number;
  backgroundAssetId: string;
  now?: string;
}): SmartLayerDocument {
  const now = input.now ?? new Date().toISOString();
  return {
    id: input.id,
    projectId: input.projectId,
    schemaVersion: SMART_LAYER_SCHEMA_VERSION,
    sourceAssetId: input.sourceAssetId,
    sourceHash: input.sourceHash,
    width: Math.max(1, Math.round(input.width)),
    height: Math.max(1, Math.round(input.height)),
    revision: 1,
    layers: [{
      id: `${input.id}-background`,
      type: 'background',
      name: '干净背景',
      assetId: input.backgroundAssetId,
      repaired: input.backgroundAssetId !== input.sourceAssetId,
      visible: true,
      locked: true,
      opacity: 1,
      transform: defaultSmartLayerTransform(),
      createdAt: now,
      updatedAt: now,
    }],
    createdAt: now,
    updatedAt: now,
  };
}

export function appendSmartLayerLayers(
  document: SmartLayerDocument,
  layers: SmartLayerDocumentLayer[],
  now = new Date().toISOString(),
): SmartLayerDocument {
  const existingIds = new Set(document.layers.map((layer) => layer.id));
  const nextLayers = layers.filter((layer) => !existingIds.has(layer.id));
  if (!nextLayers.length) {
    return document;
  }
  return {
    ...document,
    layers: [...document.layers, ...nextLayers],
    revision: document.revision + 1,
    updatedAt: now,
  };
}

export function patchSmartLayerText(
  document: SmartLayerDocument,
  layerId: string,
  patch: Partial<Pick<SmartLayerText, 'text' | 'style' | 'transform' | 'visible' | 'locked'>>,
  now = new Date().toISOString(),
) {
  let changed = false;
  const layers = document.layers.map((layer) => {
    if (layer.id !== layerId || layer.type !== 'text') {
      return layer;
    }
    changed = true;
    return {
      ...layer,
      ...patch,
      useOriginalRaster: patch.text !== undefined && patch.text !== layer.originalText
        ? false
        : layer.useOriginalRaster,
      updatedAt: now,
    } satisfies SmartLayerText;
  });
  return changed
    ? { ...document, layers, revision: document.revision + 1, updatedAt: now }
    : document;
}

export function smartLayerStateFromDocument(
  document: SmartLayerDocument,
  current?: CanvasSmartLayerState,
): CanvasSmartLayerState {
  const textLayerCount = document.layers.filter((layer) => layer.type === 'text').length;
  const objectLayerCount = document.layers.filter((layer) => layer.type === 'object').length;
  const needsReviewCount = document.layers.filter((layer) => (
    (layer.type === 'text' || layer.type === 'object') && layer.confidence < 0.8
  )).length;
  return {
    ...current,
    schemaVersion: SMART_LAYER_SCHEMA_VERSION,
    sourceAssetId: document.sourceAssetId,
    sourceHash: document.sourceHash,
    documentId: document.id,
    previewAssetId: document.previewAssetId,
    status: needsReviewCount ? 'needs-review' : 'ready',
    layerCount: document.layers.length,
    textLayerCount,
    objectLayerCount,
    needsReviewCount,
    lastCompletedAt: document.updatedAt,
  };
}

