import { describe, expect, it } from 'vitest';
import { shouldOpenRunQueueByDefault } from './CanvasRunQueuePanel';

describe('shouldOpenRunQueueByDefault', () => {
  it('keeps the queue collapsed so the assistant owns the initial workspace', () => {
    expect(shouldOpenRunQueueByDefault(375)).toBe(false);
    expect(shouldOpenRunQueueByDefault(900)).toBe(false);
    expect(shouldOpenRunQueueByDefault(901)).toBe(false);
    expect(shouldOpenRunQueueByDefault(1440)).toBe(false);
  });
});
