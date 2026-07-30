import { describe, expect, it } from 'vitest';
import { shouldOpenRunQueueByDefault } from './CanvasRunQueuePanel';

describe('shouldOpenRunQueueByDefault', () => {
  it('keeps the queue collapsed on compact canvas viewports', () => {
    expect(shouldOpenRunQueueByDefault(375)).toBe(false);
    expect(shouldOpenRunQueueByDefault(900)).toBe(false);
  });

  it('opens the queue by default when the canvas has desktop room', () => {
    expect(shouldOpenRunQueueByDefault(901)).toBe(true);
    expect(shouldOpenRunQueueByDefault(1440)).toBe(true);
  });
});
