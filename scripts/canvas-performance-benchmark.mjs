import { mkdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CdpClient } from './canvas-smoke/cdpClient.mjs';
import {
  fetchJson,
  findBrowser,
  getFreePort,
  launchSmokeBrowser,
  removeProfileDir,
  wait,
  waitForCdp,
  waitForProcessExit,
} from './canvas-smoke/smokeBrowser.mjs';
import {
  assertSmoke,
  evaluateOnPage,
  waitForSmokeCondition,
} from './canvas-smoke/smokeAssertions.mjs';

const DEFAULT_URL = 'http://127.0.0.1:5175/';
const PROJECTS_KEY = 'dark-ai-projects-v1';
const CURRENT_PROJECT_KEY = 'dark-ai-current-project-id-v1';
const CURRENT_VIEW_KEY = 'dark-ai-current-view-v1';
const CURRENT_SCREEN_KEY = 'dark-ai-current-screen-v1';
const LEGACY_WORKFLOW_KEY = 'dark-ai-director-workflow-v2';
const BENCHMARK_DRAG_NODE_ID = 'smoke-model';
const BENCHMARK_MULTI_DRAG_NODE_IDS = ['smoke-prompt', 'smoke-model', 'smoke-image', 'smoke-result'];

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const artifactsDir = resolve(repoRoot, 'artifacts');
const benchmarkUrl = process.env.CANVAS_PERF_URL || DEFAULT_URL;
const benchmarkRuntime = process.env.CANVAS_PERF_RUNTIME || 'development';
const benchmarkShowMinimap = process.env.CANVAS_PERF_SHOW_MINIMAP !== '0';
const benchmarkReduceTransparency = process.env.CANVAS_PERF_REDUCE_TRANSPARENCY === '1';
const benchmarkGpuEnabled = process.env.CANVAS_PERF_DISABLE_GPU !== '1';
const benchmarkImageNodeCount = Math.max(
  1,
  Number.parseInt(process.env.CANVAS_PERF_IMAGE_NODES || '24', 10) || 24,
);
const benchmarkFrameCount = Math.max(
  12,
  Number.parseInt(process.env.CANVAS_PERF_FRAMES || '60', 10) || 60,
);
const requestedScenarios = new Set(
  (process.env.CANVAS_PERF_SCENARIOS || 'drag,selectedDrag,multiSelectedDrag,pan,wheelZoom')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean),
);
const outputPath = resolve(
  repoRoot,
  process.env.CANVAS_PERF_OUTPUT || 'artifacts/canvas-performance-benchmark.json',
);
const keepProfile = process.env.CANVAS_PERF_KEEP_PROFILE === '1';

function nodeCountsFromEnv() {
  const raw = process.env.CANVAS_PERF_NODE_COUNTS || '100,500,1000';
  const values = raw
    .split(',')
    .map((value) => Number.parseInt(value.trim(), 10))
    .filter((value) => Number.isFinite(value) && value > 1);
  return values.length ? values : [100, 500, 1000];
}

function withBenchmarkParams(targetUrl, nodeCount) {
  const url = new URL(targetUrl);
  url.searchParams.set('canvasRenderDebug', '1');
  url.searchParams.set('__canvas_perf_nodes', String(nodeCount));
  return url.href;
}

function benchmarkNodes(nodeCount) {
  const now = Date.now();
  const isoNow = new Date(now).toISOString();
  const columns = Math.max(4, Math.ceil(Math.sqrt(nodeCount)));
  const xGap = 360;
  const yGap = 220;
  const baseNodes = [
    {
      id: 'smoke-prompt',
      type: 'prompt',
      title: 'Smoke Prompt',
      position: { x: -420, y: 120 },
      size: { width: 480, height: 260 },
      prompt: 'Smoke test prompt for canvas performance automation.',
      generationConfig: {
        mode: 'text',
        providerId: 'openai-main',
        model: 'gpt-5.1',
        aspectRatio: 'auto',
        imageSize: '1K',
        count: 1,
        strength: 40,
      },
      outputAssetIds: [],
      status: 'idle',
      createdAt: isoNow,
      updatedAt: isoNow,
    },
    {
      id: 'smoke-model',
      type: 'model-call',
      title: 'Smoke Image Generator',
      position: { x: 180, y: 120 },
      size: { width: 560, height: 315 },
      prompt: 'Generate one smoke test image.',
      generationConfig: {
        mode: 'image',
        providerId: 'gemini-image',
        model: 'nanobanana2',
        aspectRatio: '1:1',
        imageSize: '1K',
        count: 1,
        strength: 40,
      },
      outputAssetIds: [],
      status: 'idle',
      createdAt: isoNow,
      updatedAt: isoNow,
    },
    {
      id: 'smoke-image',
      type: 'image',
      title: 'Smoke Image Preview',
      position: { x: 860, y: 110 },
      size: { width: 560, height: 360 },
      outputAssetIds: [],
      imagePreviewMode: 'thumbnail',
      displayAspectRatio: '1:1',
      status: 'idle',
      createdAt: isoNow,
      updatedAt: isoNow,
    },
    {
      id: 'smoke-result',
      type: 'result',
      title: 'Smoke Result',
      position: { x: 1520, y: 120 },
      size: { width: 520, height: 315 },
      status: 'idle',
      createdAt: isoNow,
      updatedAt: isoNow,
    },
  ];
  const extraCount = Math.max(0, nodeCount - baseNodes.length);
  const extraImageCount = Math.max(0, Math.min(extraCount, benchmarkImageNodeCount - 1));
  const extraNodes = Array.from({ length: extraCount }, (_, offset) => {
    const index = offset + baseNodes.length;
    const column = index % columns;
    const row = Math.floor(index / columns);
    const isImage = offset < extraImageCount;
    const isPrompt = !isImage && index % 2 === 0;
    return {
      id: `perf-node-${index}`,
      type: isImage ? 'image' : isPrompt ? 'prompt' : 'model-call',
      title: `Perf Node ${index + 1}`,
      position: { x: column * xGap, y: row * yGap },
      size: { width: isImage ? 360 : isPrompt ? 300 : 420, height: isImage ? 240 : isPrompt ? 150 : 240 },
      prompt: isImage ? undefined : isPrompt ? `Benchmark prompt ${index + 1}` : `Generate benchmark output ${index + 1}`,
      generationConfig: isPrompt || isImage ? undefined : {
        mode: 'text',
        providerId: 'openai-main',
        model: 'gpt-5.1',
        aspectRatio: 'auto',
        imageSize: '1K',
        count: 1,
        strength: 40,
      },
      outputAssetIds: isImage ? [`perf-asset-${index}`] : [],
      imagePreviewMode: isImage ? 'thumbnail' : undefined,
      displayAspectRatio: isImage ? '3:2' : undefined,
      status: 'idle',
      createdAt: isoNow,
      updatedAt: isoNow,
    };
  });
  return [...baseNodes.slice(0, Math.min(baseNodes.length, nodeCount)), ...extraNodes];
}

function benchmarkEdges(nodeCount) {
  const edges = nodeCount >= 3 ? [
    {
      id: 'smoke-edge-generated-image',
      fromNodeId: 'smoke-model',
      fromHandle: 'right',
      fromPortId: 'generatedImages',
      toNodeId: 'smoke-image',
      toHandle: 'input',
      toPortId: 'source',
      type: 'result',
    },
  ] : [];
  for (let index = 4; index + 1 < nodeCount; index += 2) {
    edges.push({
      id: `perf-edge-${index}`,
      fromNodeId: `perf-node-${index}`,
      fromHandle: 'right',
      fromPortId: 'text',
      toNodeId: `perf-node-${index + 1}`,
      toHandle: 'input',
      toPortId: 'prompt',
      type: 'prompt',
    });
  }
  return edges;
}

function seedStorageExpression(origin, nodeCount) {
  const now = Date.now();
  const projectId = `canvas-perf-${nodeCount}`;
  const project = {
    id: projectId,
    name: `Canvas Perf ${nodeCount}`,
    createdAt: now,
    updatedAt: now,
  };
  const workflowState = {
    viewport: { x: 280, y: 120, zoom: 0.92 },
    logs: [],
    canvasNodes: benchmarkNodes(nodeCount),
    canvasEdges: benchmarkEdges(nodeCount),
    selectedCanvasNodeId: undefined,
    selectedCanvasNodeIds: [],
    canvasPrefs: {
      compactTopbar: false,
      reduceTransparency: benchmarkReduceTransparency,
      showMinimap: benchmarkShowMinimap,
    },
  };
  return `
(() => {
  if (location.origin !== ${JSON.stringify(origin)}) {
    return;
  }
  const project = ${JSON.stringify(project)};
  localStorage.setItem(${JSON.stringify(PROJECTS_KEY)}, JSON.stringify([project]));
  localStorage.setItem(${JSON.stringify(CURRENT_PROJECT_KEY)}, JSON.stringify(project.id));
  localStorage.setItem(${JSON.stringify(CURRENT_VIEW_KEY)}, JSON.stringify('canvas'));
  localStorage.setItem(${JSON.stringify(CURRENT_SCREEN_KEY)}, JSON.stringify('canvas'));
  localStorage.setItem('dark-ai-canvas-render-diagnostics', '1');
  localStorage.setItem(${JSON.stringify(`${LEGACY_WORKFLOW_KEY}:${projectId}`)}, JSON.stringify(${JSON.stringify(workflowState)}));
})();
`;
}

async function waitForBenchmarkCanvas(client, nodeCount) {
  return waitForSmokeCondition(
    client,
    `(() => {
      const root = document.querySelector('[data-testid="workflow-canvas"]');
      const dragNode = document.querySelector('[data-testid="canvas-node"][data-node-id="${BENCHMARK_DRAG_NODE_ID}"]');
      const statusText = document.querySelector('[data-testid="canvas-status-bar"]')?.textContent || '';
      const statusNodeCount = Number((statusText.match(/\\d+/) || [])[0] || 0);
      return {
        hasCanvas: Boolean(root),
        hasDragNode: Boolean(dragNode),
        hasPerfBenchmarkApi: typeof window.__canvasPerfBenchmark?.dragNode === 'function',
        visibleNodeCount: document.querySelectorAll('[data-testid="canvas-node"]').length,
        visibleEdgeCount: document.querySelectorAll('.canvas-edge').length,
        statusText,
        statusNodeCount,
        hasViteOverlay: Boolean(document.querySelector('vite-error-overlay')),
      };
    })()`,
    (value) => Boolean(
        value?.hasCanvas &&
        value.hasDragNode &&
        value.hasPerfBenchmarkApi &&
        value.visibleNodeCount >= 1 &&
        value.statusNodeCount >= nodeCount &&
        !value.hasViteOverlay,
    ),
    `Benchmark canvas ${nodeCount} nodes`,
    { attempts: 100, intervalMs: 250, timeout: 10000 },
  );
}

async function reloadBenchmarkCanvas(client, url, nodeCount, settleMs = 1000) {
  await client.send('Page.navigate', { url: url.href }, 20000).catch(() => {
    client.fire('Page.navigate', { url: url.href });
  });
  const canvas = await waitForBenchmarkCanvas(client, nodeCount);
  await wait(settleMs);
  return canvas;
}

async function resetDiagnostics(client) {
  await evaluateOnPage(client, `(() => {
    localStorage.setItem('dark-ai-canvas-render-diagnostics', '1');
    window.__canvasRenderDiagnostics?.reset?.();
    return Boolean(window.__canvasRenderDiagnostics);
  })()`);
  await wait(360);
}

async function startInteractionProbe(client) {
  return evaluateOnPage(client, `(() => {
    window.__canvasPerfInteractionProbe?.cancel?.();
    const frameSamples = [];
    const longTasks = [];
    const longAnimationFrames = [];
    const phaseMarks = {};
    const measureSnapshots = {};
    const startedAt = performance.now();
    let animationFrameId = 0;
    let previousFrameAt;
    let observer;
    let longAnimationFrameObserver;
    const onFrame = (timestamp) => {
      if (previousFrameAt !== undefined) {
        frameSamples.push({
          startTime: timestamp - startedAt - (timestamp - previousFrameAt),
          endTime: timestamp - startedAt,
          duration: timestamp - previousFrameAt,
        });
      }
      previousFrameAt = timestamp;
      animationFrameId = requestAnimationFrame(onFrame);
    };
    if (typeof PerformanceObserver !== 'undefined') {
      try {
        observer = new PerformanceObserver((list) => {
          list.getEntries().forEach((entry) => longTasks.push({
            startTime: entry.startTime - startedAt,
            duration: entry.duration,
          }));
        });
        observer.observe({ type: 'longtask' });
      } catch {
        observer = undefined;
      }
      try {
        longAnimationFrameObserver = new PerformanceObserver((list) => {
          list.getEntries().forEach((entry) => longAnimationFrames.push({
            startTime: entry.startTime - startedAt,
            duration: entry.duration,
            blockingDuration: entry.blockingDuration,
            renderStart: entry.renderStart - startedAt,
            styleAndLayoutStart: entry.styleAndLayoutStart - startedAt,
            scripts: Array.from(entry.scripts ?? []).slice(0, 12).map((script) => ({
              duration: script.duration,
              forcedStyleAndLayoutDuration: script.forcedStyleAndLayoutDuration,
              invoker: script.invoker,
              sourceFunctionName: script.sourceFunctionName,
              sourceURL: script.sourceURL,
            })),
          }));
        });
        longAnimationFrameObserver.observe({ type: 'long-animation-frame' });
      } catch {
        longAnimationFrameObserver = undefined;
      }
    }
    animationFrameId = requestAnimationFrame(onFrame);
    window.__canvasPerfInteractionProbe = {
      cancel: () => {
        cancelAnimationFrame(animationFrameId);
        observer?.disconnect();
        longAnimationFrameObserver?.disconnect();
      },
      markPhase: (name) => {
        phaseMarks[name] = performance.now() - startedAt;
        measureSnapshots[name] = window.__canvasRenderDiagnostics?.dump?.().measures ?? {};
      },
      finish: () => {
        cancelAnimationFrame(animationFrameId);
        observer?.takeRecords?.().forEach((entry) => longTasks.push({
          startTime: entry.startTime - startedAt,
          duration: entry.duration,
        }));
        longAnimationFrameObserver?.takeRecords?.().forEach((entry) => longAnimationFrames.push({
          startTime: entry.startTime - startedAt,
          duration: entry.duration,
          blockingDuration: entry.blockingDuration,
          renderStart: entry.renderStart - startedAt,
          styleAndLayoutStart: entry.styleAndLayoutStart - startedAt,
          scripts: Array.from(entry.scripts ?? []).slice(0, 12).map((script) => ({
            duration: script.duration,
            forcedStyleAndLayoutDuration: script.forcedStyleAndLayoutDuration,
            invoker: script.invoker,
            sourceFunctionName: script.sourceFunctionName,
            sourceURL: script.sourceURL,
          })),
        }));
        observer?.disconnect();
        longAnimationFrameObserver?.disconnect();
        const summarizeFrames = (samples) => {
          const intervals = samples.map((sample) => sample.duration);
          const sorted = [...intervals].sort((left, right) => left - right);
          const percentile = (ratio) => {
            if (!sorted.length) return 0;
            return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * ratio) - 1))];
          };
          const overBudgetCount = intervals.filter((duration) => duration > 16.7).length;
          const droppedFrameCount = intervals.filter((duration) => duration > 33.4).length;
          return {
            count: intervals.length,
            average: intervals.length
              ? intervals.reduce((total, duration) => total + duration, 0) / intervals.length
              : 0,
            p50: percentile(0.5),
            p95: percentile(0.95),
            p99: percentile(0.99),
            max: sorted[sorted.length - 1] ?? 0,
            overBudgetCount,
            overBudgetRate: intervals.length ? overBudgetCount / intervals.length : 0,
            droppedFrameCount,
            droppedFrameRate: intervals.length ? droppedFrameCount / intervals.length : 0,
          };
        };
        const summarizeLongTasks = (entries) => {
          const total = entries.reduce((sum, entry) => sum + entry.duration, 0);
          return {
            count: entries.length,
            total,
            max: entries.length ? Math.max(...entries.map((entry) => entry.duration)) : 0,
            entries: entries.slice(0, 8),
          };
        };
        const activeStart = phaseMarks.activeStart ?? 0;
        const activeEnd = phaseMarks.activeEnd;
        const activeFrameSamples = typeof activeEnd === 'number'
          ? frameSamples.filter((sample) => sample.startTime >= activeStart && sample.endTime <= activeEnd)
          : frameSamples;
        const activeLongTasks = typeof activeEnd === 'number'
          ? longTasks.filter((entry) => entry.startTime >= activeStart && entry.startTime + entry.duration <= activeEnd)
          : longTasks;
        const activeLongAnimationFrames = typeof activeEnd === 'number'
          ? longAnimationFrames.filter((entry) => entry.startTime >= activeStart && entry.startTime + entry.duration <= activeEnd)
          : longAnimationFrames;
        const result = {
          frames: summarizeFrames(frameSamples),
          longTasks: summarizeLongTasks(longTasks),
          longAnimationFrames: longAnimationFrames.slice(0, 8),
          active: {
            startedAt: activeStart,
            endedAt: activeEnd,
            frames: summarizeFrames(activeFrameSamples),
            longTasks: summarizeLongTasks(activeLongTasks),
            longAnimationFrames: activeLongAnimationFrames.slice(0, 8),
          },
          phases: phaseMarks,
          measureSnapshots,
          dom: {
            elementCount: document.getElementsByTagName('*').length,
            canvasNodeCount: document.querySelectorAll('[data-testid="canvas-node"]').length,
            minimapNodeCount: Number(document.querySelector('.canvas-minimap-node-layer')?.dataset.nodeCount ?? 0),
          },
          memory: typeof performance.memory?.usedJSHeapSize === 'number'
            ? { usedJSHeapSize: performance.memory.usedJSHeapSize }
            : undefined,
        };
        delete window.__canvasPerfInteractionProbe;
        return result;
      },
    };
    return true;
  })()`);
}

async function stopInteractionProbe(client) {
  return evaluateOnPage(
    client,
    `(() => window.__canvasPerfInteractionProbe?.finish?.())()`,
    { timeout: 15000 },
  );
}

async function measureIdleFrameCadence(client) {
  await startInteractionProbe(client);
  await evaluateOnPage(
    client,
    `new Promise((resolve) => {
      let frame = 0;
      const tick = () => {
        frame += 1;
        if (frame >= ${JSON.stringify(benchmarkFrameCount)}) {
          resolve(true);
          return;
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    })`,
    { awaitPromise: true, timeout: 30000 },
  );
  return stopInteractionProbe(client);
}

async function selectBenchmarkNodes(client, nodeIds) {
  const selection = await evaluateOnPage(
    client,
    `window.__canvasPerfBenchmark?.selectNodes?.(${JSON.stringify(nodeIds)})`,
    { awaitPromise: true, timeout: 15000 },
  );
  assertSmoke(selection?.ok, 'Benchmark selection API failed', selection);
  await waitForSmokeCondition(
    client,
    `(() => {
      const ids = ${JSON.stringify(nodeIds)};
      const selected = ids.filter((nodeId) => {
        const frame = document.querySelector('[data-testid="canvas-node"][data-node-id="' + nodeId + '"]');
        return frame instanceof HTMLElement && frame.classList.contains('is-selected');
      });
      return { selectedCount: selected.length, expectedCount: ids.length, selected };
    })()`,
    (value) => value?.selectedCount === value?.expectedCount,
    `Benchmark selected nodes ${nodeIds.join(',')}`,
    { attempts: 60, intervalMs: 100, timeout: 6000 },
  );
}

async function clearBenchmarkSelection(client) {
  await evaluateOnPage(
    client,
    `window.__canvasPerfBenchmark?.selectNodes?.([])`,
    { awaitPromise: true, timeout: 15000 },
  );
  await wait(120);
}

async function dragBenchmarkNode(client, options = {}) {
  const {
    selectedNodeIds = [],
    deltaX = 260,
    deltaY = 140,
    frames = benchmarkFrameCount,
  } = options;
  if (selectedNodeIds.length) {
    await selectBenchmarkNodes(client, selectedNodeIds);
    await wait(1200);
  } else {
    await clearBenchmarkSelection(client);
  }

  const initial = await evaluateOnPage(client, `(() => {
    const frame = document.querySelector('[data-testid="canvas-node"][data-node-id="${BENCHMARK_DRAG_NODE_ID}"]');
    if (!(frame instanceof HTMLElement)) {
      return { ok: false, reason: 'missing-node' };
    }
    const rect = frame.getBoundingClientRect();
    return {
      ok: true,
      before: { left: rect.left, top: rect.top },
    };
  })()`, { timeout: 10000 });
  assertSmoke(initial.ok, 'Benchmark drag node missing', initial);

  await resetDiagnostics(client);
  await startInteractionProbe(client);
  const dragInput = await evaluateOnPage(
    client,
    `window.__canvasPerfBenchmark?.dragNode?.({
      nodeId: ${JSON.stringify(BENCHMARK_DRAG_NODE_ID)},
      deltaX: ${JSON.stringify(deltaX)},
      deltaY: ${JSON.stringify(deltaY)},
      frames: ${JSON.stringify(frames)},
    })`,
    { awaitPromise: true, timeout: 30000 },
  );
  assertSmoke(dragInput?.ok, 'Benchmark drag API failed', dragInput);
  const interaction = await stopInteractionProbe(client);

  const result = await evaluateOnPage(client, `(() => {
    const frame = document.querySelector('[data-testid="canvas-node"][data-node-id="${BENCHMARK_DRAG_NODE_ID}"]');
    const after = frame instanceof HTMLElement ? frame.getBoundingClientRect() : undefined;
    return {
      moved: after ? Math.abs(after.left - ${JSON.stringify(initial.before.left)}) > 12 ||
        Math.abs(after.top - ${JSON.stringify(initial.before.top)}) > 12 : false,
      diagnostics: window.__canvasRenderDiagnostics?.dump?.(),
    };
  })()`, { timeout: 15000 });
  assertSmoke(result.moved, 'Benchmark drag did not move the node', result);
  return { ...result.diagnostics, interaction };
}

async function panBenchmarkCanvas(client) {
  await clearBenchmarkSelection(client);
  const initial = await evaluateOnPage(client, `(() => {
    const root = document.querySelector('[data-testid="workflow-canvas"]');
    if (!(root instanceof HTMLElement)) {
      return { ok: false, reason: 'missing-canvas-root' };
    }
    const rect = root.getBoundingClientRect();
    return {
      ok: true,
      startX: rect.left + Math.min(rect.width - 40, Math.max(40, rect.width / 2)),
      startY: rect.top + Math.min(rect.height - 40, Math.max(40, rect.height / 2)),
    };
  })()`, { timeout: 10000 });
  assertSmoke(initial.ok, 'Benchmark pan root missing', initial);

  await resetDiagnostics(client);
  await startInteractionProbe(client);
  const panInput = await evaluateOnPage(
    client,
    `new Promise((resolve) => {
      const root = document.querySelector('[data-testid="workflow-canvas"]');
      if (!(root instanceof HTMLElement)) {
        resolve({ ok: false, reason: 'missing-canvas-root' });
        return;
      }
      const pointerId = 992;
      const startX = ${JSON.stringify(initial.startX)};
      const startY = ${JSON.stringify(initial.startY)};
      const eventBase = {
        pointerId,
        pointerType: 'mouse',
        bubbles: true,
        cancelable: true,
        button: 1,
        buttons: 4,
        clientX: startX,
        clientY: startY,
      };
      window.__canvasPerfInteractionProbe?.markPhase?.('activeStart');
      root.dispatchEvent(new PointerEvent('pointerdown', eventBase));
      let step = 0;
      const move = () => {
        step += 1;
        window.dispatchEvent(new PointerEvent('pointermove', {
          ...eventBase,
          clientX: startX - (360 * step) / ${JSON.stringify(benchmarkFrameCount)},
          clientY: startY - (220 * step) / ${JSON.stringify(benchmarkFrameCount)},
        }));
        if (step < ${JSON.stringify(benchmarkFrameCount)}) {
          requestAnimationFrame(move);
          return;
        }
        window.__canvasPerfInteractionProbe?.markPhase?.('activeEnd');
        window.dispatchEvent(new PointerEvent('pointerup', {
          ...eventBase,
          button: 1,
          buttons: 0,
          clientX: startX - 360,
          clientY: startY - 220,
        }));
        setTimeout(() => resolve({ ok: true }), 260);
      };
      requestAnimationFrame(move);
    })`,
    { awaitPromise: true, timeout: 30000 },
  );
  assertSmoke(panInput?.ok, 'Benchmark pan pointer dispatch failed', panInput);
  const interaction = await stopInteractionProbe(client);
  const diagnostics = await evaluateOnPage(
    client,
    `(() => window.__canvasRenderDiagnostics?.dump?.())()`,
    { timeout: 15000 },
  );
  return { ...diagnostics, interaction };
}

async function wheelZoomBenchmarkCanvas(client) {
  await clearBenchmarkSelection(client);
  const initialTransform = await evaluateOnPage(client, `(() => {
    const world = document.querySelector('.canvas-world');
    return world instanceof HTMLElement ? world.style.transform : '';
  })()`);
  await resetDiagnostics(client);
  await startInteractionProbe(client);
  const wheelInput = await evaluateOnPage(
    client,
    `new Promise((resolve) => {
      const root = document.querySelector('[data-testid="workflow-canvas"]');
      if (!(root instanceof HTMLElement)) {
        resolve({ ok: false, reason: 'missing-canvas-root' });
        return;
      }
      const rect = root.getBoundingClientRect();
      const clientX = rect.left + rect.width * 0.55;
      const clientY = rect.top + rect.height * 0.45;
      window.__canvasPerfInteractionProbe?.markPhase?.('activeStart');
      let frame = 0;
      const dispatchFrame = () => {
        frame += 1;
        for (let eventIndex = 0; eventIndex < 4; eventIndex += 1) {
          root.dispatchEvent(new WheelEvent('wheel', {
            bubbles: true,
            cancelable: true,
            clientX,
            clientY,
            deltaMode: WheelEvent.DOM_DELTA_PIXEL,
          deltaY: frame <= ${JSON.stringify(Math.floor(benchmarkFrameCount / 2))} ? -1.2 : 0.9,
          }));
        }
        if (frame < ${JSON.stringify(benchmarkFrameCount)}) {
          requestAnimationFrame(dispatchFrame);
          return;
        }
        requestAnimationFrame(() => {
          window.__canvasPerfInteractionProbe?.markPhase?.('activeEnd');
          resolve({ ok: true });
        });
      };
      requestAnimationFrame(dispatchFrame);
    })`,
    { awaitPromise: true, timeout: 30000 },
  );
  assertSmoke(wheelInput?.ok, 'Benchmark wheel zoom failed', wheelInput);
  const interaction = await stopInteractionProbe(client);
  const result = await evaluateOnPage(client, `(() => {
    const world = document.querySelector('.canvas-world');
    return {
      transform: world instanceof HTMLElement ? world.style.transform : '',
      diagnostics: window.__canvasRenderDiagnostics?.dump?.(),
    };
  })()`, { timeout: 15000 });
  assertSmoke(result.transform !== initialTransform, 'Benchmark wheel zoom did not update viewport', result);
  return { ...result.diagnostics, interaction };
}

function summarizeDiagnostics(diagnostics) {
  const measures = diagnostics?.measures ?? {};
  const activeMeasures = diagnostics?.interaction?.measureSnapshots?.activeEnd ?? measures;
  const events = diagnostics?.events ?? {};
  const renders = diagnostics?.renders ?? {};
  const commits = diagnostics?.commits ?? {};
  const renderDetails = diagnostics?.renderDetails ?? {};
  const commitDetails = diagnostics?.commitDetails ?? {};
  const renderEntries = Object.entries(renders)
    .sort((left, right) => right[1] - left[1])
    .slice(0, 12)
    .map(([name, count]) => ({ name, count }));
  const commitEntries = Object.entries(commits)
    .sort((left, right) => right[1] - left[1])
    .slice(0, 12)
    .map(([name, count]) => ({ name, count }));
  const renderDetailEntries = Object.entries(renderDetails)
    .sort((left, right) => right[1] - left[1])
    .slice(0, 16)
    .map(([name, count]) => ({ name, count }));
  const commitDetailEntries = Object.entries(commitDetails)
    .sort((left, right) => right[1] - left[1])
    .slice(0, 16)
    .map(([name, count]) => ({ name, count }));
  const selectMeasures = (source) => ({
    nodeDragFrame: source['nodeDrag.frame'],
    inputToFirstFrame: source['nodeDrag.pointerdownToFirstFrame'],
    edgeSync: source['edgeRender.syncConnectedEdges'],
    visibleNodes: source['WorkflowCanvas.visibleNodes'],
    applyViewport: source['viewport.applyViewport'],
    rasterDraw: source['rasterImageLayer.draw'],
  });
  return {
    measures: selectMeasures(measures),
    activeMeasures: selectMeasures(activeMeasures),
    events: {
      nodeDragFrame: events['nodeDrag.frame'] ?? 0,
      edgeSync: events['edgeRender.syncConnectedEdges'] ?? 0,
      panCullingBegin: events['viewport.panCulling.begin'] ?? 0,
      panCullingRefresh: events['viewport.panCulling.refresh'] ?? 0,
      panCullingEnd: events['viewport.panCulling.end'] ?? 0,
      nodeLayerPropsChanged: events['NodeLayer.propsChanged'] ?? 0,
    },
    topRenders: renderEntries,
    topCommits: commitEntries,
    topRenderDetails: renderDetailEntries,
    topCommitDetails: commitDetailEntries,
    interaction: diagnostics?.interaction,
    lastDetails: {
      nodeLayerPropsChanged: diagnostics?.lastDetails?.['NodeLayer.propsChanged'],
    },
  };
}

async function runBenchmarkForCount({ browser, targetUrl, nodeCount }) {
  const url = new URL(withBenchmarkParams(targetUrl, nodeCount));
  const profileDir = resolve(artifactsDir, `canvas-perf-profile-${nodeCount}-${process.pid}`);
  const port = await getFreePort();
  const { browserProcess, browserErrors } = launchSmokeBrowser(browser, port, profileDir, {
    disableGpu: !benchmarkGpuEnabled,
  });
  let client;
  try {
    await waitForCdp(port);
    const tab = await fetchJson(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' });
    if (!tab?.webSocketDebuggerUrl) {
      throw new Error('No benchmark browser page target found.');
    }

    client = new CdpClient(tab.webSocketDebuggerUrl);
    await client.open();
    await client.send('Runtime.enable');
    await client.send('Log.enable');
    await client.send('Page.enable');
    await client.send('Page.addScriptToEvaluateOnNewDocument', {
      source: seedStorageExpression(url.origin, nodeCount),
    });
    const canvas = await reloadBenchmarkCanvas(client, url, nodeCount, 1500);
    const idle = await measureIdleFrameCadence(client);
    const runIsolatedScenario = async (enabled, runScenario) => {
      if (!enabled) {
        return undefined;
      }
      await reloadBenchmarkCanvas(client, url, nodeCount);
      return runScenario();
    };
    const dragDiagnostics = await runIsolatedScenario(
      requestedScenarios.has('drag'),
      () => dragBenchmarkNode(client),
    );
    const selectedDragDiagnostics = await runIsolatedScenario(
      requestedScenarios.has('selectedDrag'),
      () => dragBenchmarkNode(client, { selectedNodeIds: [BENCHMARK_DRAG_NODE_ID] }),
    );
    const multiSelectedDragDiagnostics = await runIsolatedScenario(
      requestedScenarios.has('multiSelectedDrag'),
      () => dragBenchmarkNode(client, { selectedNodeIds: BENCHMARK_MULTI_DRAG_NODE_IDS }),
    );
    const panDiagnostics = await runIsolatedScenario(
      requestedScenarios.has('pan'),
      () => panBenchmarkCanvas(client),
    );
    const wheelZoomDiagnostics = await runIsolatedScenario(
      requestedScenarios.has('wheelZoom'),
      () => wheelZoomBenchmarkCanvas(client),
    );
    const consoleErrors = client.consoleMessages.filter((message) => message.type === 'error');
    const logErrors = client.logEntries.filter((entry) => entry.level === 'error');
    return {
      nodeCount,
      canvas,
      idle,
      ...(dragDiagnostics ? { drag: summarizeDiagnostics(dragDiagnostics) } : {}),
      ...(selectedDragDiagnostics ? { selectedDrag: summarizeDiagnostics(selectedDragDiagnostics) } : {}),
      ...(multiSelectedDragDiagnostics ? { multiSelectedDrag: summarizeDiagnostics(multiSelectedDragDiagnostics) } : {}),
      ...(panDiagnostics ? { pan: summarizeDiagnostics(panDiagnostics) } : {}),
      ...(wheelZoomDiagnostics ? { wheelZoom: summarizeDiagnostics(wheelZoomDiagnostics) } : {}),
      runtimeIssues: {
        consoleErrorCount: consoleErrors.length,
        exceptionCount: client.exceptions.length,
        logErrorCount: logErrors.length,
        firstConsoleError: consoleErrors[0]?.args?.map((arg) => arg.value || arg.description).join(' '),
        firstException: client.exceptions[0]?.exceptionDetails?.text,
        firstLogError: logErrors[0]?.text,
      },
      browserWarningCount: browserErrors.length,
    };
  } finally {
    client?.close();
    if (!browserProcess.killed) {
      browserProcess.kill('SIGKILL');
    }
    await waitForProcessExit(browserProcess);
    await removeProfileDir(profileDir, { artifactsDir, keepProfile });
  }
}

async function run() {
  mkdirSync(artifactsDir, { recursive: true });
  const browser = process.env.CANVAS_PERF_BROWSER || findBrowser();
  if (!browser) {
    throw new Error('No Edge/Chrome browser found. Set CANVAS_PERF_BROWSER to a Chromium executable.');
  }
  const counts = nodeCountsFromEnv();
  const results = [];
  for (const nodeCount of counts) {
    const result = await runBenchmarkForCount({
      browser,
      targetUrl: benchmarkUrl,
      nodeCount,
    });
    results.push(result);
  }
  const output = {
    ok: true,
    url: benchmarkUrl,
    browser,
    nodeCounts: counts,
    profile: {
      runtime: benchmarkRuntime,
      showMinimap: benchmarkShowMinimap,
      reduceTransparency: benchmarkReduceTransparency,
      gpuEnabled: benchmarkGpuEnabled,
      imageNodeCount: benchmarkImageNodeCount,
      frameCount: benchmarkFrameCount,
      scenarios: Array.from(requestedScenarios),
    },
    generatedAt: new Date().toISOString(),
    results,
  };
  writeFileSync(outputPath, JSON.stringify(output, null, 2));
  console.log(JSON.stringify({
    ...output,
    outputPath,
    outputBytes: statSync(outputPath).size,
  }, null, 2));
}

run().catch((error) => {
  console.error(error.stack || String(error));
  process.exitCode = 1;
});
