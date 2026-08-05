import { describe, expect, it } from 'vitest';
import { createCanvasNode } from '../../store/workflow/workflowCanvasNodeFactory';
import {
  IMAGE_GENERATOR_FRAME_BLOCK_CHROME,
  IMAGE_GENERATOR_FRAME_INLINE_CHROME,
  IMAGE_GENERATOR_OUTPUT_PORT_RATIO,
  nodeConnectionFrame,
} from '../render/canvasNodeGeometry';
import { nodeHandlePoint } from './workflowCanvasGeometry';

function imageGenerator() {
  return createCanvasNode('model-call', { x: 120, y: 240 }, {
    id: 'geometry-image-generator',
    size: { width: 560, height: 315 },
    generationConfig: {
      mode: 'image',
      providerId: 'test-provider',
      model: 'test-model',
      aspectRatio: '16:9',
      imageSize: '1K',
      count: 1,
      strength: 85,
    },
  });
}

describe('workflow canvas connection geometry', () => {
  it('anchors a full image generator output to the visible right-handle center', () => {
    const node = imageGenerator();
    const frame = nodeConnectionFrame(node);
    const point = nodeHandlePoint(node, 'right');

    expect(IMAGE_GENERATOR_OUTPUT_PORT_RATIO).toBe(0.5);
    expect(point).toEqual({
      x: frame.x + frame.width,
      y: frame.y + frame.height / 2,
    });
  });

  it('keeps compact and full image generator output anchors on the same vertical rule', () => {
    const node = imageGenerator();
    const fullPoint = nodeHandlePoint(node, 'right');
    const compactFrame = nodeConnectionFrame(node, { compactGeneratorConfig: true });
    const compactPoint = nodeHandlePoint(node, 'right', undefined, { compactGeneratorConfig: true });

    expect(fullPoint.y).toBe(nodeConnectionFrame(node).y + nodeConnectionFrame(node).height / 2);
    expect(compactPoint).toEqual({
      x: compactFrame.x + compactFrame.width,
      y: compactFrame.y + compactFrame.height / 2,
    });
  });
  it('uses the generated image display ratio for the visible frame', () => {
    const node = imageGenerator();
    node.displayAspectRatio = '9:16';

    const frame = nodeConnectionFrame(node);
    expect(frame).toMatchObject({
      width: 293,
      height: 547,
    });
    expect(
      (frame.width - IMAGE_GENERATOR_FRAME_INLINE_CHROME) /
      (frame.height - IMAGE_GENERATOR_FRAME_BLOCK_CHROME),
    ).toBeCloseTo(9 / 16, 2);
  });
});
