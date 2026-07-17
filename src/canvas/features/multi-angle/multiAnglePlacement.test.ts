import { describe, expect, it } from 'vitest';
import { createCanvasNode } from '../../../store/workflow/workflowCanvasNodeFactory';
import { multiAngleOutputPositions } from './multiAnglePlacement';

describe('multi-angle output placement', () => {
  it('places results in a stable two-column grid to the right of the source node', () => {
    const source = createCanvasNode('image', { x: 100, y: 200 }, {
      size: { width: 400, height: 300 },
    });

    expect(multiAngleOutputPositions(source, { width: 320, height: 240 }, 5)).toEqual([
      { x: 580, y: 200 },
      { x: 924, y: 200 },
      { x: 580, y: 464 },
      { x: 924, y: 464 },
      { x: 580, y: 728 },
    ]);
  });
});
