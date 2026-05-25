const CANVAS_PERF_SLOW_MS = 16;
const CANVAS_PERF_ENABLED = import.meta.env.DEV;
export const CANVAS_RENDER_DIAGNOSTICS_KEY = 'dark-ai-canvas-render-diagnostics';
let renderDiagnosticsEnabledCache = false;
let renderDiagnosticsCheckedAt = 0;

type CanvasRenderDiagnosticValue = string | number | boolean | null | undefined;
export type CanvasRenderDiagnosticDetail = Record<string, CanvasRenderDiagnosticValue>;

interface CanvasRenderDiagnosticsApi {
  renders: Record<string, number>;
  commits: Record<string, number>;
  events: Record<string, number>;
  lastDetails: Record<string, CanvasRenderDiagnosticDetail | undefined>;
  reset: () => void;
  dump: () => {
    renders: Record<string, number>;
    commits: Record<string, number>;
    events: Record<string, number>;
    lastDetails: Record<string, CanvasRenderDiagnosticDetail | undefined>;
  };
}

declare global {
  interface Window {
    __canvasRenderDiagnostics?: CanvasRenderDiagnosticsApi;
  }
}

function canUsePerformance() {
  return CANVAS_PERF_ENABLED && typeof performance !== 'undefined';
}

function canUseRenderDiagnostics() {
  if (!CANVAS_PERF_ENABLED || typeof window === 'undefined') {
    return false;
  }

  const now = typeof performance === 'undefined' ? Date.now() : performance.now();
  if (now - renderDiagnosticsCheckedAt < 500) {
    return renderDiagnosticsEnabledCache;
  }

  try {
    const params = new URLSearchParams(window.location.search);
    renderDiagnosticsEnabledCache = window.localStorage.getItem(CANVAS_RENDER_DIAGNOSTICS_KEY) === '1' ||
      params.get('canvasRenderDebug') === '1';
    renderDiagnosticsCheckedAt = now;
    return renderDiagnosticsEnabledCache;
  } catch {
    renderDiagnosticsEnabledCache = false;
    renderDiagnosticsCheckedAt = now;
    return false;
  }
}

function getRenderDiagnosticsApi() {
  if (typeof window === 'undefined') {
    return undefined;
  }

  if (!window.__canvasRenderDiagnostics) {
    const renders: Record<string, number> = {};
    const commits: Record<string, number> = {};
    const events: Record<string, number> = {};
    const lastDetails: Record<string, CanvasRenderDiagnosticDetail | undefined> = {};
    window.__canvasRenderDiagnostics = {
      renders,
      commits,
      events,
      lastDetails,
      reset: () => {
        Object.keys(renders).forEach((key) => {
          delete renders[key];
        });
        Object.keys(commits).forEach((key) => {
          delete commits[key];
        });
        Object.keys(events).forEach((key) => {
          delete events[key];
        });
        Object.keys(lastDetails).forEach((key) => {
          delete lastDetails[key];
        });
      },
      dump: () => ({
        renders: { ...renders },
        commits: { ...commits },
        events: { ...events },
        lastDetails: { ...lastDetails },
      }),
    };
  }

  return window.__canvasRenderDiagnostics;
}

function recordRenderDiagnosticCount(
  bucket: 'renders' | 'commits',
  component: string,
  renderCount: number,
  detail?: CanvasRenderDiagnosticDetail,
) {
  if (!canUseRenderDiagnostics()) {
    return;
  }

  const api = getRenderDiagnosticsApi();
  if (!api) {
    return;
  }

  api[bucket][component] = (api[bucket][component] ?? 0) + 1;
  api.lastDetails[component] = detail;

  if (canUsePerformance()) {
    performance.mark(`canvas:${component}.${bucket}.${renderCount}`);
  }

  const count = api[bucket][component];
  if (count <= 5 || count % 25 === 0) {
    console.debug(`[canvas-render] ${component} ${bucket} #${count}`, detail ?? {});
  }
}

export function recordCanvasRender(
  component: string,
  renderCount: number,
  detail?: CanvasRenderDiagnosticDetail,
) {
  recordRenderDiagnosticCount('renders', component, renderCount, detail);
}

export function recordCanvasRenderCommit(
  component: string,
  renderCount: number,
  detail?: CanvasRenderDiagnosticDetail,
) {
  recordRenderDiagnosticCount('commits', component, renderCount, detail);
}

export function recordCanvasDiagnosticEvent(name: string, detail?: CanvasRenderDiagnosticDetail) {
  if (!canUseRenderDiagnostics()) {
    return;
  }

  const api = getRenderDiagnosticsApi();
  if (!api) {
    return;
  }

  api.events[name] = (api.events[name] ?? 0) + 1;
  api.lastDetails[name] = detail;

  if (canUsePerformance()) {
    performance.mark(`canvas:${name}`);
  }
  const count = api.events[name];
  if (count <= 5 || count % 25 === 0) {
    console.debug(`[canvas-diagnostic] ${name} #${count}`, detail ?? {});
  }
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
