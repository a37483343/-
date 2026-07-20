import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatSmartLayerElapsed, runSmartLayerProgressPhase, smartLayerPhaseProgress } from './smartLayerProgress';

afterEach(() => {
  vi.useRealTimers();
});

describe('smart layer progress heartbeat', () => {
  it('advances within a phase without reaching the next phase boundary', () => {
    expect(smartLayerPhaseProgress(0, 0.12, 0.42)).toBe(0.12);
    expect(smartLayerPhaseProgress(30_000, 0.12, 0.42)).toBeGreaterThan(0.12);
    expect(smartLayerPhaseProgress(300_000, 0.12, 0.42)).toBeLessThanOrEqual(0.42);
  });

  it('emits heartbeat progress while the provider request is pending', async () => {
    vi.useFakeTimers();
    let complete!: (value: string) => void;
    const updates: Array<{ progress: number; message: string }> = [];
    const task = runSmartLayerProgressPhase({
      phase: 'analyzing',
      startProgress: 0.12,
      endProgress: 0.42,
      message: '正在识别',
      intervalMs: 1_000,
      onProgress: (progress) => updates.push(progress),
      task: () => new Promise<string>((resolve) => { complete = resolve; }),
    });
    await vi.advanceTimersByTimeAsync(4_000);
    expect(updates.length).toBeGreaterThanOrEqual(5);
    expect(updates.at(-1)?.progress).toBeGreaterThan(0.12);
    expect(updates.at(-1)?.message).toContain('已等待 4秒');
    complete('done');
    await expect(task).resolves.toBe('done');
  });

  it('formats long waits clearly', () => {
    expect(formatSmartLayerElapsed(75_000)).toBe('1分15秒');
  });
});
