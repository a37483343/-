import { describe, expect, it } from 'vitest';
import { createCanvasNode } from '../../../store/workflow/workflowCanvasNodeFactory';
import { PORTS } from '../../nodeRegistry';
import type { CanvasEdgeData } from '../../../types';
import {
  canConnectMultiSelectionToTarget,
  planMultiSelectionReferenceEdges,
  resolveMultiSelectionImageSources,
} from './multiSelectionConnection';

function imageNode(id: string) {
  return createCanvasNode('image', { x: 0, y: 0 }, { id, title: id });
}

function imageGenerator(id: string) {
  return createCanvasNode('model-call', { x: 600, y: 0 }, {
    id,
    title: id,
    generationConfig: {
      mode: 'image',
      providerId: 'test-provider',
      model: 'test-model',
      aspectRatio: '1:1',
      imageSize: '1K',
      count: 1,
      strength: 85,
    },
  });
}

function referenceEdge(id: string, fromNodeId: string, toNodeId: string, index: number): CanvasEdgeData {
  return {
    id,
    fromNodeId,
    fromHandle: 'right',
    fromPortId: PORTS.imageOut,
    toNodeId,
    toHandle: `reference-${index}`,
    toPortId: PORTS.generatorReferencesIn,
    type: 'reference',
  };
}

describe('multi-selection image sources', () => {
  it('keeps selected order and excludes non-image outputs', () => {
    const first = imageNode('image-a');
    const second = imageNode('image-b');
    const text = createCanvasNode('text', { x: 0, y: 0 }, { id: 'text-a' });
    const sources = resolveMultiSelectionImageSources(
      [first, second, text],
      ['image-b', 'text-a', 'image-a'],
    );
    expect(sources.map((source) => source.node.id)).toEqual(['image-b', 'image-a']);
    expect(sources.every((source) => source.fromPortId === PORTS.imageOut)).toBe(true);
  });

  it('accepts image generators and rejects incompatible targets', () => {
    const sources = resolveMultiSelectionImageSources(
      [imageNode('image-a'), imageNode('image-b')],
      ['image-a', 'image-b'],
    );
    expect(canConnectMultiSelectionToTarget(sources, imageGenerator('generator'))).toBe(true);
    expect(canConnectMultiSelectionToTarget(sources, createCanvasNode('text', { x: 0, y: 0 }))).toBe(false);
  });
});

describe('multi-selection reference edge planning', () => {
  it('creates one real edge per source with sequential reference slots', () => {
    const first = imageNode('image-a');
    const second = imageNode('image-b');
    const target = imageGenerator('generator');
    const existing = referenceEdge('existing', 'image-existing', target.id, 1);
    const plan = planMultiSelectionReferenceEdges({
      sources: resolveMultiSelectionImageSources([first, second], [first.id, second.id]),
      target,
      existingEdges: [existing],
    });
    expect(plan.edges).toHaveLength(2);
    expect(plan.edges.map((edge) => edge.fromNodeId)).toEqual([first.id, second.id]);
    expect(plan.edges.map((edge) => edge.toHandle)).toEqual(['reference-2', 'reference-3']);
    expect(plan.edges.every((edge) => edge.toPortId === PORTS.generatorReferencesIn)).toBe(true);
  });

  it('skips duplicates without leaving gaps in new slot numbering', () => {
    const first = imageNode('image-a');
    const second = imageNode('image-b');
    const target = imageGenerator('generator');
    const plan = planMultiSelectionReferenceEdges({
      sources: resolveMultiSelectionImageSources([first, second], [first.id, second.id]),
      target,
      existingEdges: [referenceEdge('existing', first.id, target.id, 1)],
    });
    expect(plan.duplicateCount).toBe(1);
    expect(plan.edges).toHaveLength(1);
    expect(plan.edges[0]?.fromNodeId).toBe(second.id);
    expect(plan.edges[0]?.toHandle).toBe('reference-2');
  });

  it('rejects non-generator targets as one incompatible batch', () => {
    const sources = resolveMultiSelectionImageSources(
      [imageNode('image-a'), imageNode('image-b')],
      ['image-a', 'image-b'],
    );
    const plan = planMultiSelectionReferenceEdges({
      sources,
      target: imageNode('preview'),
      existingEdges: [],
    });
    expect(plan.edges).toEqual([]);
    expect(plan.incompatibleCount).toBe(2);
  });
});
