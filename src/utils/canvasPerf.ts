const CANVAS_PERF_SLOW_MS = 16;
const CANVAS_PERF_ENABLED = import.meta.env.DEV;

function canUsePerformance() {
  return CANVAS_PERF_ENABLED && typeof performance !== 'undefined';
}

export function markCanvasPerf(name: string) {
  if (!canUsePerformance()) {
    return;
  }
  performance.mark(`canvas:${name}`);
}

export function measureCanvasPerf(name: string, start: string, end?: string) {
  if (!canUsePerformance()) {
    return;
  }

  const measureName = `canvas:${name}`;
  const startMark = `canvas:${start}`;
  const endMark = end ? `canvas:${end}` : undefined;

  try {
    const measurement = endMark
      ? performance.measure(measureName, startMark, endMark)
      : performance.measure(measureName, startMark);
    if (measurement.duration >= CANVAS_PERF_SLOW_MS) {
      console.info(`[canvas-perf] ${name}: ${measurement.duration.toFixed(1)}ms`);
    }
    performance.clearMeasures(measureName);
  } catch {
    // Missing marks should never break canvas interaction.
  }
}

export function timeCanvasPerf<T>(name: string, fn: () => T): T {
  if (!canUsePerformance()) {
    return fn();
  }

  const start = performance.now();
  try {
    return fn();
  } finally {
    const duration = performance.now() - start;
    if (duration >= CANVAS_PERF_SLOW_MS) {
      console.info(`[canvas-perf] ${name}: ${duration.toFixed(1)}ms`);
    }
  }
}
