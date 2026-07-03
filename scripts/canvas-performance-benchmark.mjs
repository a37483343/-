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
  const extraNodes = Array.from({ length: extraCount }, (_, offset) => {
    const index = offset + baseNodes.length;
    const column = index % columns;
    const row = Math.floor(index / columns);
    const isPrompt = index % 2 === 0;
    return {
      id: `perf-node-${index}`,
      type: isPrompt ? 'prompt' : 'model-call',
      title: `Perf Node ${index + 1}`,
      position: { x: column * xGap, y: row * yGap },
      size: { width: isPrompt ? 300 : 420, height: isPrompt ? 150 : 240 },
      prompt: isPrompt ? `Benchmark prompt ${index + 1}` : `Generate benchmark output ${index + 1}`,
      generationConfig: isPrompt ? undefined : {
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
      reduceTransparency: true,
      showMinimap: false,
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

async function resetDiagnostics(client) {
  await evaluateOnPage(client, `(() => {
    localStorage.setItem('dark-ai-canvas-render-diagnostics', '1');
    window.__canvasRenderDiagnostics?.reset?.();
    return Boolean(window.__canvasRenderDiagnostics);
  })()`);
  await wait(360);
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
    frames = 12,
  } = options;
  if (selectedNodeIds.length) {
    await selectBenchmarkNodes(client, selectedNodeIds);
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
  return result.diagnostics;
}

async function panBenchmarkCanvas(client) {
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
      root.dispatchEvent(new PointerEvent('pointerdown', eventBase));
      let step = 0;
      const move = () => {
        step += 1;
        window.dispatchEvent(new PointerEvent('pointermove', {
          ...eventBase,
          clientX: startX - (360 * step) / 12,
          clientY: startY - (220 * step) / 12,
        }));
        if (step < 12) {
          requestAnimationFrame(move);
          return;
        }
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

  return evaluateOnPage(client, `(() => window.__canvasRenderDiagnostics?.dump?.())()`, { timeout: 15000 });
}

function summarizeDiagnostics(diagnostics) {
  const measures = diagnostics?.measures ?? {};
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
  return {
    measures: {
      nodeDragFrame: measures['nodeDrag.frame'],
      edgeSync: measures['edgeRender.syncConnectedEdges'],
      visibleNodes: measures['WorkflowCanvas.visibleNodes'],
      applyViewport: measures['viewport.applyViewport'],
    },
    events: {
      nodeDragFrame: events['nodeDrag.frame'] ?? 0,
      edgeSync: events['edgeRender.syncConnectedEdges'] ?? 0,
      panCullingBegin: events['viewport.panCulling.begin'] ?? 0,
      panCullingRefresh: events['viewport.panCulling.refresh'] ?? 0,
      panCullingEnd: events['viewport.panCulling.end'] ?? 0,
    },
    topRenders: renderEntries,
    topCommits: commitEntries,
    topRenderDetails: renderDetailEntries,
    topCommitDetails: commitDetailEntries,
  };
}

async function runBenchmarkForCount({ browser, targetUrl, nodeCount }) {
  const url = new URL(withBenchmarkParams(targetUrl, nodeCount));
  const profileDir = resolve(artifactsDir, `canvas-perf-profile-${nodeCount}-${process.pid}`);
  const port = await getFreePort();
  const { browserProcess, browserErrors } = launchSmokeBrowser(browser, port, profileDir);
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
    await client.send('Page.navigate', { url: url.href }, 20000).catch(() => {
      client.fire('Page.navigate', { url: url.href });
    });
    const canvas = await waitForBenchmarkCanvas(client, nodeCount);
    const dragDiagnostics = await dragBenchmarkNode(client);
    const selectedDragDiagnostics = await dragBenchmarkNode(client, {
      selectedNodeIds: [BENCHMARK_DRAG_NODE_ID],
    });
    const multiSelectedDragDiagnostics = await dragBenchmarkNode(client, {
      selectedNodeIds: BENCHMARK_MULTI_DRAG_NODE_IDS,
    });
    const panDiagnostics = await panBenchmarkCanvas(client);
    const consoleErrors = client.consoleMessages.filter((message) => message.type === 'error');
    const logErrors = client.logEntries.filter((entry) => entry.level === 'error');
    return {
      nodeCount,
      canvas,
      drag: summarizeDiagnostics(dragDiagnostics),
      selectedDrag: summarizeDiagnostics(selectedDragDiagnostics),
      multiSelectedDrag: summarizeDiagnostics(multiSelectedDragDiagnostics),
      pan: summarizeDiagnostics(panDiagnostics),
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
