import { afterEach, describe, expect, it } from 'vitest';
import {
  abortCanvasNodeRun,
  abortCanvasNodeRuns,
  attachCanvasRunCancellationNode,
  CanvasRunAbortError,
  finishCanvasRunCancellation,
  getCanvasNodeAbortSignal,
  isCanvasRunCancelled,
  startCanvasRunCancellation,
  throwIfCanvasRunCancelled,
  type CanvasRunCancellation,
} from './runCancellation';

const activeCancellations: CanvasRunCancellation[] = [];

function start(nodeId: string) {
  const cancellation = startCanvasRunCancellation(nodeId);
  activeCancellations.push(cancellation);
  return cancellation;
}

afterEach(() => {
  activeCancellations.splice(0).forEach(finishCanvasRunCancellation);
});

describe('canvas run cancellation', () => {
  it('cancels a run through any attached node and exposes the same signal', () => {
    const cancellation = start('target');
    attachCanvasRunCancellationNode(cancellation, 'upstream');

    expect(getCanvasNodeAbortSignal('upstream')).toBe(cancellation.signal);
    expect(abortCanvasNodeRun('upstream', 'manual stop')).toBe(true);
    expect(isCanvasRunCancelled(cancellation)).toBe(true);
    expect(() => throwIfCanvasRunCancelled(cancellation)).toThrowError(CanvasRunAbortError);
    expect(() => throwIfCanvasRunCancelled(cancellation)).toThrow('manual stop');
  });

  it('automatically cancels an older run for the same target', () => {
    const first = start('target');
    const second = start('target');

    expect(first.signal.aborted).toBe(true);
    expect(second.signal.aborted).toBe(false);
    expect(() => first.throwIfCancelled()).toThrow('上一轮运行已取消');
  });

  it('deduplicates multiple node ids belonging to one run', () => {
    const cancellation = start('target');
    attachCanvasRunCancellationNode(cancellation, 'upstream-a');
    attachCanvasRunCancellationNode(cancellation, 'upstream-b');

    expect(abortCanvasNodeRuns(['target', 'upstream-a', 'upstream-b'])).toBe(1);
  });

  it('removes node mappings after a run finishes', () => {
    const cancellation = start('target');
    attachCanvasRunCancellationNode(cancellation, 'upstream');

    finishCanvasRunCancellation(cancellation);

    expect(getCanvasNodeAbortSignal('target')).toBeUndefined();
    expect(getCanvasNodeAbortSignal('upstream')).toBeUndefined();
    expect(abortCanvasNodeRun('target')).toBe(false);
  });
});
