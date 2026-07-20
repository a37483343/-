import { describe, expect, it } from 'vitest';
import type { CanvasNodeData } from '../../types';
import { boundsForDraggedNodes, snapDragToNodes } from './workflowCanvasSnap';

function canvasNode(id: string, x: number, y: number, width = 100, height = 80): CanvasNodeData {
  return {
    id,
    type: 'image',
    title: id,
    position: { x, y },
    size: { width, height },
    outputAssetIds: [],
    status: 'idle',
    createdAt: '2026-07-19T00:00:00.000Z',
    updatedAt: '2026-07-19T00:00:00.000Z',
  };
}

describe('workflow canvas node snapping', () => {
  it('snaps a multi-node group by its aggregate bounds', () => {
    const origins = [
      { id: 'moving-a', x: 0, y: 0, width: 100, height: 80 },
      { id: 'moving-b', x: 0, y: 120, width: 100, height: 80 },
    ];
    const originBounds = boundsForDraggedNodes(origins);
    const result = snapDragToNodes(
      new Set(origins.map((origin) => origin.id)),
      originBounds!,
      [
        canvasNode('moving-a', 0, 0),
        canvasNode('moving-b', 0, 120),
        canvasNode('target', 210, 20),
      ],
      101,
      0,
      1,
      true,
    );

    expect(result.dx).toBe(110);
    expect(result.dy).toBe(0);
    expect(result.guides).toContainEqual(expect.objectContaining({
      axis: 'vertical',
      x: 210,
      kind: 'node',
      alignment: 'end',
    }));
    expect(result.feedback?.label).toContain('节点吸附');
  });

  it('keeps grid snapping available when node alignment snapping is disabled', () => {
    const originBounds = boundsForDraggedNodes([
      { id: 'moving', x: 3, y: 0, width: 100, height: 80 },
    ]);
    const result = snapDragToNodes(
      new Set(['moving']),
      originBounds!,
      [canvasNode('moving', 3, 0)],
      8,
      0,
      1,
      false,
    );

    expect(result.dx).toBe(11);
    expect(result.guides).toContainEqual(expect.objectContaining({ axis: 'vertical', x: 64, kind: 'grid' }));
    expect(result.feedback?.label).toContain('网格吸附');
  });

  it('uses screen-space tolerance consistently across zoom levels', () => {
    const originBounds = boundsForDraggedNodes([
      { id: 'moving', x: 5, y: 0, width: 100, height: 80 },
    ]);
    const nodes = [canvasNode('moving', 5, 0), canvasNode('target', 213, 0)];

    const zoomedOut = snapDragToNodes(
      new Set(['moving']),
      originBounds!,
      nodes,
      100,
      0,
      0.5,
      true,
    );
    const zoomedIn = snapDragToNodes(
      new Set(['moving']),
      originBounds!,
      nodes,
      100,
      0,
      2,
      true,
    );

    expect(zoomedOut.dx).toBe(108);
    expect(zoomedIn.dx).toBe(100);
  });
});
