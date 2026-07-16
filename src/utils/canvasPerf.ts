const CANVAS_PERF_SLOW_MS = 16;
export const CANVAS_PERF_ENABLED = import.meta.env.DEV || import.meta.env.VITE_CANVAS_PERF === '1';
export const CANVAS_RENDER_DIAGNOSTICS_KEY = 'dark-ai-canvas-render-diagnostics';
let renderDiagnosticsEnabledCache = false;
let renderDiagnosticsCheckedAt = 0;
let verboseDiagnosticsEnabledCache = false;
let verboseDiagnosticsCheckedAt = 0;

type CanvasRenderDiagnosticValue = string | number | boolean | null | undefined;
export type CanvasRenderDiagnosticDetail = Record<string, CanvasRenderDiagnosticValue>;

interface CanvasPerfMeasureSummary {
  count: number;
  total: number;
  average: number;
  last: number;
  max: number;
  slowCount: number;
}

interface CanvasRenderDiagnosticsApi {
  renders: Record<string, number>;
  commits: Record<string, number>;
  renderDetails: Record<string, number>;
  commitDetails: Record<string, number>;
  events: Record<string, number>;
  measures: Record<string, CanvasPerfMeasureSummary>;
  lastDetails: Record<string, CanvasRenderDiagnosticDetail | undefined>;
  reset: () => void;
  dump: () => {
    renders: Record<string, number>;
    commits: Record<string, number>;
    renderDetails: Record<string, number>;
    commitDetails: Record<string, number>;
    events: Record<string, number>;
    measures: Record<string, CanvasPerfMeasureSummary>;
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

function canLogRenderDiagnostics() {
  if (!CANVAS_PERF_ENABLED || typeof window === 'undefined') {
    return false;
  }
  const now = typeof performance === 'undefined' ? Date.now() : performance.now();
  if (now - verboseDiagnosticsCheckedAt < 500) {
    return verboseDiagnosticsEnabledCache;
  }
  try {
    verboseDiagnosticsEnabledCache = new URLSearchParams(window.location.search).get('canvasPerfVerbose') === '1';
  } catch {
    verboseDiagnosticsEnabledCache = false;
  }
  verboseDiagnosticsCheckedAt = now;
  return verboseDiagnosticsEnabledCache;
}

function getRenderDiagnosticsApi() {
  if (typeof window === 'undefined') {
    return undefined;
  }

  if (!window.__canvasRenderDiagnostics) {
    const renders: Record<string, number> = {};
    const commits: Record<string, number> = {};
    const renderDetails: Record<string, number> = {};
    const commitDetails: Record<string, number> = {};
    const events: Record<string, number> = {};
    const measures: Record<string, CanvasPerfMeasureSummary> = {};
    const lastDetails: Record<string, CanvasRenderDiagnosticDetail | undefined> = {};
    window.__canvasRenderDiagnostics = {
      renders,
      commits,
      renderDetails,
      commitDetails,
      events,
      measures,
      lastDetails,
      reset: () => {
        Object.keys(renders).forEach((key) => {
          delete renders[key];
        });
        Object.keys(commits).forEach((key) => {
          delete commits[key];
        });
        Object.keys(renderDetails).forEach((key) => {
          delete renderDetails[key];
        });
        Object.keys(commitDetails).forEach((key) => {
          delete commitDetails[key];
        });
        Object.keys(events).forEach((key) => {
          delete events[key];
        });
        Object.keys(measures).forEach((key) => {
          delete measures[key];
        });
        Object.keys(lastDetails).forEach((key) => {
          delete lastDetails[key];
        });
      },
      dump: () => ({
        renders: { ...renders },
        commits: { ...commits },
        renderDetails: { ...renderDetails },
        commitDetails: { ...commitDetails },
        events: { ...events },
        measures: Object.fromEntries(Object.entries(measures).map(([key, measure]) => [
          key,
          { ...measure },
        ])),
        lastDetails: { ...lastDetails },
      }),
    };
  }

  return window.__canvasRenderDiagnostics;
}

function renderDetailKey(component: string, detail?: CanvasRenderDiagnosticDetail) {
  if (!detail) {
    return component;
  }

  const detailText = Object.entries(detail)
    .filter((entry): entry is [string, Exclude<CanvasRenderDiagnosticValue, undefined>] => entry[1] !== undefined)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}=${String(value)}`)
    .join('|');

  return detailText ? `${component}|${detailText}` : component;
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
  const detailBucket = bucket === 'renders' ? api.renderDetails : api.commitDetails;
  const detailKey = renderDetailKey(component, detail);
  detailBucket[detailKey] = (detailBucket[detailKey] ?? 0) + 1;

  if (canUsePerformance()) {
    performance.mark(`canvas:${component}.${bucket}.${renderCount}`);
  }

  const count = api[bucket][component];
  if (canLogRenderDiagnostics() && (count <= 5 || count % 25 === 0)) {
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
  if (canLogRenderDiagnostics() && (count <= 5 || count % 25 === 0)) {
    console.debug(`[canvas-diagnostic] ${name} #${count}`, detail ?? {});
  }
}

function recordCanvasPerfDuration(name: string, duration: number) {
  if (!canUseRenderDiagnostics()) {
    return;
  }

  const api = getRenderDiagnosticsApi();
  if (!api) {
    return;
  }

  const current = api.measures[name];
  const nextCount = (current?.count ?? 0) + 1;
  const nextTotal = (current?.total ?? 0) + duration;
  api.measures[name] = {
    count: nextCount,
    total: nextTotal,
    average: nextTotal / nextCount,
    last: duration,
    max: Math.max(current?.max ?? 0, duration),
    slowCount: (current?.slowCount ?? 0) + (duration >= CANVAS_PERF_SLOW_MS ? 1 : 0),
  };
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
    recordCanvasPerfDuration(name, measurement.duration);
    if (canLogRenderDiagnostics() && measurement.duration >= CANVAS_PERF_SLOW_MS) {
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
    recordCanvasPerfDuration(name, duration);
    if (canLogRenderDiagnostics() && duration >= CANVAS_PERF_SLOW_MS) {
      console.info(`[canvas-perf] ${name}: ${duration.toFixed(1)}ms`);
    }
  }
}
