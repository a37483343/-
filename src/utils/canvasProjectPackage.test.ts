import { describe, expect, it } from 'vitest';
import { normalizeCanvasProjectPackagePayload, rewriteSmartLayerDocument } from './canvasProjectPackage';
import { defaultSmartLayerTransform, type SmartLayerDocument } from '../canvas/features/smart-layer/domain/smartLayerTypes';

const now = '2026-07-19T00:00:00.000Z';

function smartLayerDocument(): SmartLayerDocument {
  return {
    id: 'old-document',
    projectId: 'old-project',
    schemaVersion: 1,
    sourceAssetId: 'source',
    previewAssetId: 'preview',
    width: 100,
    height: 80,
    revision: 3,
    selectedLayerIds: ['object', 'missing-object'],
    layers: [
      { id: 'background', type: 'background', name: '背景', assetId: 'background-asset', repaired: true, visible: true, locked: true, opacity: 1, transform: defaultSmartLayerTransform(), createdAt: now, updatedAt: now },
      { id: 'object', type: 'object', name: '主体', assetId: 'object-asset', maskAssetId: 'mask-asset', originalBounds: { x: 0.1, y: 0.1, width: 0.5, height: 0.5 }, confidence: 1, visible: true, opacity: 1, transform: defaultSmartLayerTransform(), createdAt: now, updatedAt: now },
      { id: 'missing-object', type: 'object', name: '缺失主体', assetId: 'missing', originalBounds: { x: 0, y: 0, width: 0.2, height: 0.2 }, confidence: 1, visible: true, opacity: 1, transform: defaultSmartLayerTransform(), createdAt: now, updatedAt: now },
    ],
    createdAt: now,
    updatedAt: now,
  };
}

describe('canvas project package v2', () => {
  it('normalizes schema v1 packages with an empty smart-layer document list', () => {
    const normalized = normalizeCanvasProjectPackagePayload({
      format: 'dark-ai-canvas-project-package',
      schemaVersion: 1,
      manifest: {},
      project: { id: 'project', name: '旧项目', createdAt: 1, updatedAt: 1 },
      workflow: { canvasNodes: [], canvasEdges: [] },
      assets: [],
    });
    expect(normalized.schemaVersion).toBe(2);
    expect(normalized.smartLayerDocuments).toEqual([]);
  });

  it('rewrites smart-layer document, asset and selection ids during import', () => {
    const rewritten = rewriteSmartLayerDocument(
      smartLayerDocument(),
      'new-project',
      'new-document',
      new Map([
        ['source', 'new-source'],
        ['preview', 'new-preview'],
        ['background-asset', 'new-background'],
        ['object-asset', 'new-object'],
        ['mask-asset', 'new-mask'],
      ]),
    );
    expect(rewritten).toMatchObject({
      id: 'new-document',
      projectId: 'new-project',
      sourceAssetId: 'new-source',
      previewAssetId: 'new-preview',
      selectedLayerIds: ['object'],
    });
    expect(rewritten?.layers.find((layer) => layer.type === 'object')).toMatchObject({
      assetId: 'new-object',
      maskAssetId: 'new-mask',
    });
    expect(rewritten?.layers.some((layer) => layer.id === 'missing-object')).toBe(false);
  });
});
