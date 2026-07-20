import { describe, expect, it } from 'vitest';
import {
  alignSelectedSmartLayers,
  groupSelectedSmartLayers,
  moveSelectedSmartLayers,
  moveSelectedSmartLayersInStack,
  selectSmartLayers,
  ungroupSelectedSmartLayers,
} from './smartLayerActions';
import { appendSmartLayerLayers, createSmartLayerDocument } from './smartLayerDocument';
import { defaultSmartLayerTransform, type SmartLayerText } from './smartLayerTypes';

const now = '2026-07-19T00:00:00.000Z';

function text(id: string, x: number): SmartLayerText {
  return {
    id,
    type: 'text',
    name: id,
    text: id,
    originalText: id,
    bounds: { x, y: 0.1, width: 0.2, height: 0.1 },
    style: { fontFamily: 'sans-serif', fontSize: 20, fontWeight: 400, color: '#fff', textAlign: 'left', lineHeight: 1.2, letterSpacing: 0 },
    confidence: 1,
    visible: true,
    opacity: 1,
    transform: defaultSmartLayerTransform(),
    createdAt: now,
    updatedAt: now,
  };
}

function document() {
  return appendSmartLayerLayers(createSmartLayerDocument({
    id: 'doc', projectId: 'project', sourceAssetId: 'source', backgroundAssetId: 'source', width: 100, height: 100, now,
  }), [text('a', 0.1), text('b', 0.5)], now);
}

describe('smart layer document actions', () => {
  it('moves every selected editable layer together', () => {
    const selected = selectSmartLayers(document(), ['a', 'b']);
    const moved = moveSelectedSmartLayers(selected, 0.05, -0.02, now);
    expect(moved.layers.slice(1).map((layer) => layer.transform)).toEqual([
      expect.objectContaining({ x: 0.05, y: -0.02 }),
      expect.objectContaining({ x: 0.05, y: -0.02 }),
    ]);
  });

  it('aligns selected layers without changing their source bounds', () => {
    const selected = selectSmartLayers(document(), ['a', 'b']);
    const aligned = alignSelectedSmartLayers(selected, 'left', now);
    expect(aligned.layers[1].transform.x).toBe(0);
    expect(aligned.layers[2].transform.x).toBeCloseTo(-0.4);
    expect((aligned.layers[2] as SmartLayerText).bounds.x).toBe(0.5);
  });

  it('groups layers and moves the grouped children together', () => {
    const grouped = groupSelectedSmartLayers(selectSmartLayers(document(), ['a', 'b']), '组合', now);
    const group = grouped.layers.find((layer) => layer.type === 'group');
    expect(group?.type === 'group' ? group.childLayerIds : []).toEqual(['a', 'b']);
    const moved = moveSelectedSmartLayers(grouped, 0.1, 0.1, now);
    expect(moved.layers.filter((layer) => layer.type === 'text').map((layer) => layer.transform.x)).toEqual([0.1, 0.1]);
    const ungrouped = ungroupSelectedSmartLayers(moved, now);
    expect(ungrouped.layers.some((layer) => layer.type === 'group')).toBe(false);
    expect(ungrouped.selectedLayerIds).toEqual(['a', 'b']);
  });

  it('moves selected layers through the visual stack without crossing the background', () => {
    const selected = selectSmartLayers(document(), ['a']);
    const front = moveSelectedSmartLayersInStack(selected, 'front', now);
    expect(front.layers.map((layer) => layer.id)).toEqual(['doc-background', 'b', 'a']);
    const back = moveSelectedSmartLayersInStack(front, 'back', now);
    expect(back.layers.map((layer) => layer.id)).toEqual(['doc-background', 'a', 'b']);
  });
});
