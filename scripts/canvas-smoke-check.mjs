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
import { runCanvasSmokeScenarios } from './canvas-smoke/canvasSmokeScenarios.mjs';

const DEFAULT_URL = 'http://127.0.0.1:5175/';
const PROJECT_ID = 'canvas-smoke-project';
const SMOKE_ASSET_ID = 'canvas-smoke-image-asset';
const PROJECTS_KEY = 'dark-ai-projects-v1';
const CURRENT_PROJECT_KEY = 'dark-ai-current-project-id-v1';
const CURRENT_VIEW_KEY = 'dark-ai-current-view-v1';
const CURRENT_SCREEN_KEY = 'dark-ai-current-screen-v1';
const LEGACY_WORKFLOW_KEY = 'dark-ai-director-workflow-v2';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const artifactsDir = resolve(repoRoot, 'artifacts');
const smokeUrl = process.env.CANVAS_SMOKE_URL || DEFAULT_URL;
const screenshotPath = resolve(
  repoRoot,
  process.env.CANVAS_SMOKE_SCREENSHOT || 'artifacts/canvas-smoke-check.png',
);
const keepProfile = process.env.CANVAS_SMOKE_KEEP_PROFILE === '1';

function seedStorageExpression(origin) {
  const now = Date.now();
  const isoNow = new Date(now).toISOString();
  const project = {
    id: PROJECT_ID,
    name: 'Canvas Smoke Project',
    createdAt: now,
    updatedAt: now,
  };
  const workflowState = {
    viewport: { x: 280, y: 120, zoom: 0.92 },
    logs: [],
    canvasNodes: [
      {
        id: 'smoke-prompt',
        type: 'prompt',
        title: 'Smoke Prompt',
        position: { x: -420, y: 120 },
        size: { width: 480, height: 260 },
        prompt: 'Smoke test prompt for canvas automation.',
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
        outputAssetIds: [SMOKE_ASSET_ID],
        status: 'success',
        createdAt: isoNow,
        updatedAt: isoNow,
      },
      {
        id: 'smoke-image',
        type: 'image',
        title: 'Smoke Image Preview',
        position: { x: 860, y: 110 },
        size: { width: 560, height: 360 },
        assetId: SMOKE_ASSET_ID,
        outputAssetIds: [SMOKE_ASSET_ID],
        imagePreviewMode: 'thumbnail',
        displayAspectRatio: '1:1',
        status: 'success',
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
      ...Array.from({ length: 8 }, (_, index) => ({
        id: `smoke-bulk-image-${index + 1}`,
        type: 'image',
        title: `Smoke Bulk Image ${index + 1}`,
        position: {
          x: 820 + (index % 4) * 150,
          y: 560 + Math.floor(index / 4) * 130,
        },
        size: { width: 120, height: 92 },
        assetId: SMOKE_ASSET_ID,
        outputAssetIds: [SMOKE_ASSET_ID],
        imagePreviewMode: 'thumbnail',
        displayAspectRatio: '1:1',
        status: 'success',
        createdAt: isoNow,
        updatedAt: isoNow,
      })),
    ],
    canvasEdges: [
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
    ],
    selectedCanvasNodeId: undefined,
    selectedCanvasNodeIds: [],
    canvasPrefs: {
      compactTopbar: false,
      reduceTransparency: false,
      showMinimap: true,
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
  localStorage.setItem(${JSON.stringify(`${LEGACY_WORKFLOW_KEY}:${PROJECT_ID}`)}, JSON.stringify(${JSON.stringify(workflowState)}));
})();
`;
}

function getRetryUrl(targetUrl, retryIndex) {
  const nextUrl = new URL(targetUrl);
  nextUrl.searchParams.set('__canvas_smoke_retry', String(retryIndex));
  return nextUrl.href;
}

async function createSmokeSession(origin) {
  const credentials = {
    email: process.env.CANVAS_SMOKE_ADMIN_EMAIL || 'admin@canvas.local',
    password: process.env.CANVAS_SMOKE_ADMIN_PASSWORD || 'ChangeMe123!',
  };
  const response = await fetch(`${origin}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(credentials),
  });
  if (!response.ok) {
    throw new Error(`Canvas smoke authentication failed with HTTP ${response.status}.`);
  }
  const setCookie = response.headers.get('set-cookie');
  const cookiePair = setCookie?.split(';', 1)[0];
  const separator = cookiePair?.indexOf('=') ?? -1;
  if (!cookiePair || separator <= 0) throw new Error('Canvas smoke authentication did not return a session cookie.');
  return {
    name: cookiePair.slice(0, separator),
    value: cookiePair.slice(separator + 1),
  };
}

async function recoverPageLoad(client, targetUrl, retryIndex) {
  const retryUrl = getRetryUrl(targetUrl, retryIndex);
  await client.send('Page.stopLoading', {}, 5000).catch(() => undefined);
  await client.send('Page.navigate', { url: retryUrl }, 10000).catch(() => {
    client.fire('Page.navigate', { url: retryUrl });
  });
}

async function waitForCanvas(client, targetUrl) {
  let lastMetrics;
  let recoveryCount = 0;
  const recentMetrics = [];
  for (let attempt = 0; attempt < 100; attempt += 1) {
    await wait(500);
    try {
      const result = await client.send('Runtime.evaluate', {
        expression: `(() => {
          const text = document.body?.innerText || '';
          return {
            title: document.title,
            readyState: document.readyState,
            hasCanvas: Boolean(document.querySelector('.workflow-canvas')),
            nodeCount: document.querySelectorAll('[data-testid="canvas-node"], .node-position').length,
            edgeCount: document.querySelectorAll('.canvas-edge').length,
          hasTopbar: Boolean(document.querySelector('[data-testid="canvas-topbar"], .canvas-topbar')),
          hasHud: Boolean(document.querySelector('[data-testid="canvas-bottom-right-hud"], .canvas-bottom-right-hud')),
          hasAnnouncementModal: Boolean(document.querySelector('.system-announcement-modal')),
          hasViteOverlay: Boolean(document.querySelector('vite-error-overlay')),
          bodyText: text.slice(0, 240),
        };
      })()`,
        returnByValue: true,
      }, 5000);
      lastMetrics = result.result?.value;
      recentMetrics.push(lastMetrics);
      if (recentMetrics.length > 5) {
        recentMetrics.shift();
      }
    } catch {
      continue;
    }
    if (
      lastMetrics?.hasCanvas &&
      lastMetrics.nodeCount >= 4 &&
      lastMetrics.edgeCount >= 1 &&
      lastMetrics.hasTopbar &&
      lastMetrics.hasHud &&
      !lastMetrics.hasViteOverlay
    ) {
      return lastMetrics;
    }

    const isBlankDocument = (
      lastMetrics &&
      !lastMetrics.hasCanvas &&
      !lastMetrics.hasTopbar &&
      !lastMetrics.hasHud &&
      !lastMetrics.bodyText
    );
    if (isBlankDocument && attempt >= 8 && recoveryCount < 3 && attempt % 12 === 0) {
      recoveryCount += 1;
      await recoverPageLoad(client, targetUrl, recoveryCount);
    }
  }
  throw new Error(`Canvas smoke DOM checks failed: ${JSON.stringify({
    lastMetrics,
    recentMetrics,
  })}`);
}

function summarizeRuntimeIssues(client) {
  const consoleErrors = client.consoleMessages.filter((message) => message.type === 'error');
  const logErrors = client.logEntries.filter((entry) => entry.level === 'error');
  return {
    consoleErrorCount: consoleErrors.length,
    exceptionCount: client.exceptions.length,
    logErrorCount: logErrors.length,
    firstConsoleError: consoleErrors[0]?.args?.map((arg) => arg.value || arg.description).join(' '),
    firstException: client.exceptions[0]?.exceptionDetails?.text,
    firstLogError: logErrors[0]?.text,
  };
}

async function dismissAnnouncementModal(client) {
  let dismissed = false;
  let lastState;
  for (let attempt = 0; attempt < 16; attempt += 1) {
    const result = await client.send('Runtime.evaluate', {
      expression: `(() => {
        const modal = document.querySelector('.system-announcement-modal');
        const button = document.querySelector('.system-announcement-close, .system-announcement-footer .primary-button');
        if (modal && button instanceof HTMLElement) {
          button.click();
          return { hasModal: true, clicked: true };
        }
        return { hasModal: Boolean(modal), clicked: false };
      })()`,
      returnByValue: true,
    }, 5000).catch(() => undefined);
    lastState = result?.result?.value;
    dismissed = dismissed || Boolean(lastState?.clicked);
    if (attempt >= 4 && !lastState?.hasModal) {
      return { dismissed, lastState };
    }
    await wait(250);
  }
  return { dismissed, lastState };
}

async function run() {
  mkdirSync(artifactsDir, { recursive: true });

  const browser = findBrowser();
  if (!browser) {
    throw new Error('No Edge/Chrome browser found. Set CANVAS_SMOKE_BROWSER to a Chromium executable.');
  }

  const url = new URL(smokeUrl);
  const profileDir = resolve(artifactsDir, `canvas-smoke-profile-${process.pid}`);
  const port = await getFreePort();
  const { browserProcess, browserErrors } = launchSmokeBrowser(browser, port, profileDir);

  let client;
  try {
    await waitForCdp(port);
    const tab = await fetchJson(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' });
    if (!tab?.webSocketDebuggerUrl) {
      throw new Error('No smoke browser page target found.');
    }

    client = new CdpClient(tab.webSocketDebuggerUrl);
    await client.open();
    await client.send('Runtime.enable');
    await client.send('Log.enable');
    await client.send('Page.enable');
    await client.send('Network.enable');
    const smokeSession = await createSmokeSession(url.origin);
    await client.send('Network.setCookie', {
      ...smokeSession,
      url: url.origin,
      httpOnly: true,
      sameSite: 'Lax',
    });
    await client.send('Page.addScriptToEvaluateOnNewDocument', {
      source: seedStorageExpression(url.origin),
    });
    await client.send('Page.navigate', { url: smokeUrl }, 15000).catch(() => {
      client.fire('Page.navigate', { url: smokeUrl });
    });

    const metrics = await waitForCanvas(client, smokeUrl);
    const announcementDismissal = await dismissAnnouncementModal(client);
    const scenarios = await runCanvasSmokeScenarios(client);

    const runtimeIssues = summarizeRuntimeIssues(client);
    if (runtimeIssues.consoleErrorCount || runtimeIssues.exceptionCount || runtimeIssues.logErrorCount) {
      throw new Error(`Canvas runtime errors found: ${JSON.stringify(runtimeIssues)}`);
    }

    const screenshot = await client.send('Page.captureScreenshot', {
      format: 'png',
      captureBeyondViewport: false,
    }, 15000);
    writeFileSync(screenshotPath, Buffer.from(screenshot.data, 'base64'));

    const result = {
      ok: true,
      url: smokeUrl,
      browser,
      screenshotPath,
      screenshotBytes: statSync(screenshotPath).size,
      metrics,
      scenarios,
      runtimeIssues,
      announcementDismissal,
      browserWarningCount: browserErrors.length,
    };
    console.log(JSON.stringify(result, null, 2));
  } finally {
    client?.close();
    if (!browserProcess.killed) {
      browserProcess.kill('SIGKILL');
    }
    await waitForProcessExit(browserProcess);
    await removeProfileDir(profileDir, { artifactsDir, keepProfile });
  }
}

run().catch((error) => {
  console.error(error.stack || String(error));
  process.exitCode = 1;
});
