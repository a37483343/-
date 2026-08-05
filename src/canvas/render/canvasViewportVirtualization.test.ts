import { describe, expect, it } from 'vitest';
import { createCanvasNode } from '../../store/workflow/workflowCanvasNodeFactory';
import type { CanvasNodeData, CanvasNodeType } from '../../types';
import { buildCanvasSpatialIndex, type CanvasSpatialIndex } from '../canvasSpatialIndex';
import { resolveVisibleCanvasNodeIds } from './canvasViewportVirtualization';

function node(
  id: string,
  x: number,
  y: number,
  type: CanvasNodeType = 'text',
): CanvasNodeData {
  return createCanvasNode(type, { x, y }, {
    id,
    title: id,
    size: { width: 100, height: 80 },
  });
}

const viewportRect = {
  left: 0,
  top: 0,
  right: 500,
  bottom: 400,
  centerX: 250,
  centerY: 200,
  width: 500,
  height: 400,
};

function resolve(
  nodes: CanvasNodeData[],
  options: {
    cullingEnabled?: boolean;
    imageHeavyCullingEnabled?: boolean;
    imageCullingRect?: typeof viewportRect;
    forcedVisibleNodeIds?: Set<string>;
    spatialIndex?: CanvasSpatialIndex;
  } = {},
) {
  return resolveVisibleCanvasNodeIds({
    cullingEnabled: options.cullingEnabled ?? true,
    imageHeavyCullingEnabled: options.imageHeavyCullingEnabled ?? false,
    nodes,
    nodeById: new Map(nodes.map((item) => [item.id, item])),
    spatialIndex: options.spatialIndex ?? buildCanvasSpatialIndex(nodes, 128),
    cullingRect: viewportRect,
    imageCullingRect: options.imageCullingRect ?? viewportRect,
    forcedVisibleNodeIds: options.forcedVisibleNodeIds ?? new Set(),
  });
}

describe('canvas viewport virtualization', () => {
  it('returns only nodes intersecting the culling rectangle', () => {
    const nodes = [
      node('inside', 120, 100),
      node('overlap-edge', 480, 360),
      node('outside', 900, 800),
    ];

    expect([...resolve(nodes)].sort()).toEqual(['inside', 'overlap-edge']);
  });

  it('keeps an existing forced node visible without admitting unknown ids', () => {
    const nodes = [node('inside', 120, 100), node('selected-offscreen', 900, 800)];

    expect([...resolve(nodes, {
      forcedVisibleNodeIds: new Set(['selected-offscreen', 'missing']),
    })].sort()).toEqual(['inside', 'selected-offscreen']);
  });

  it('recovers visible nodes when a stale spatial index returns no matches', () => {
    const nodes = [node('inside', 120, 100), node('outside', 900, 800)];
    const staleIndex: CanvasSpatialIndex = {
      queryRect: () => [],
      queryNear: () => [],
    };

    expect([...resolve(nodes, { spatialIndex: staleIndex })]).toEqual(['inside']);
  });

  it('uses the tighter image rectangle only for image-like nodes', () => {
    const nodes = [
      node('text-in-overscan', 420, 300),
      node('image-in-overscan', 420, 300, 'image'),
    ];
    const tightImageRect = {
      ...viewportRect,
      right: 300,
      bottom: 250,
      centerX: 150,
      centerY: 125,
      width: 300,
      height: 250,
    };

    expect([...resolve(nodes, {
      imageHeavyCullingEnabled: true,
      imageCullingRect: tightImageRect,
    })]).toEqual(['text-in-overscan']);
  });

  it('returns the complete graph when culling is disabled', () => {
    const nodes = [node('inside', 120, 100), node('outside', 900, 800)];

    expect([...resolve(nodes, { cullingEnabled: false })]).toEqual(['inside', 'outside']);
  });
});
