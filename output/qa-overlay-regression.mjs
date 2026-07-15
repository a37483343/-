import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { CdpClient } from '../scripts/canvas-smoke/cdpClient.mjs';
import {
  fetchJson,
  findBrowser,
  getFreePort,
  launchSmokeBrowser,
  removeProfileDir,
  wait,
  waitForCdp,
  waitForProcessExit,
} from '../scripts/canvas-smoke/smokeBrowser.mjs';
import {
  assertSmoke,
  clickSelector,
  evaluateOnPage,
  waitForSelector,
} from '../scripts/canvas-smoke/smokeAssertions.mjs';

const repoRoot = resolve(import.meta.dirname, '..');
const outputDir = resolve(repoRoot, 'output');
const targetUrl = 'http://127.0.0.1:5180/';
const projectId = 'qa-overlay-regression';

function seedStorage(origin) {
  const now = Date.now();
  const project = { id: projectId, name: '顶部布局复查项目', createdAt: now, updatedAt: now };
  const workflow = {
    viewport: { x: 180, y: 120, zoom: 0.85 },
    logs: [],
    canvasNodes: [],
    canvasEdges: [],
    selectedCanvasNodeId: undefined,
    selectedCanvasNodeIds: [],
    canvasPrefs: { compactTopbar: false, reduceTransparency: false, showMinimap: true },
  };
  return `(() => {
    if (location.origin !== ${JSON.stringify(origin)}) return;
    localStorage.setItem('dark-ai-projects-v1', JSON.stringify([${JSON.stringify(project)}]));
    localStorage.setItem('dark-ai-current-project-id-v1', JSON.stringify(${JSON.stringify(projectId)}));
    localStorage.setItem('dark-ai-current-view-v1', JSON.stringify('canvas'));
    localStorage.setItem('dark-ai-current-screen-v1', JSON.stringify('canvas'));
    localStorage.setItem('dark-ai-assistant-sidebar-collapsed-v2', JSON.stringify(false));
    localStorage.setItem('ai-canvas-agent-engine-v1', JSON.stringify({ engine: 'codex-sidecar' }));
    localStorage.setItem(${JSON.stringify(`dark-ai-director-workflow-v2:${projectId}`)}, JSON.stringify(${JSON.stringify(workflow)}));
  })();`;
}

async function setViewport(client, width, height = 900) {
  await client.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await wait(260);
}

async function dismissAnnouncement(client) {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    await evaluateOnPage(client, `document.querySelector('.system-announcement-close, .system-announcement-footer .primary-button')?.click()`);
    await wait(120);
  }
}

async function capture(client, name) {
  const screenshot = await client.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  const path = resolve(outputDir, name);
  writeFileSync(path, Buffer.from(screenshot.data, 'base64'));
  return path;
}

async function readLayout(client) {
  return evaluateOnPage(client, `(() => {
    const rect = (element) => {
      const value = element.getBoundingClientRect();
      return { left: value.left, top: value.top, right: value.right, bottom: value.bottom, width: value.width, height: value.height };
    };
    const topbar = document.querySelector('[data-testid="canvas-topbar"]');
    const assistant = document.querySelector('.ai-assistant-sidebar.is-codex-mode:not(.is-collapsed)');
    const header = assistant?.querySelector('.ai-assistant-header');
    const collapse = header?.querySelector('.icon-button');
    const brandTitle = topbar?.querySelector('.canvas-brand-copy strong');
    const projectName = topbar?.querySelector('.canvas-brand-copy small');
    const rail = document.querySelector('.canvas-workspace-rail');
    const zoom = document.querySelector('[data-testid="canvas-zoom-hud"]');
    const zoomOut = zoom?.querySelector('button[title="缩小"]');
    const zoomPercent = zoom?.querySelector('span');
    const minimap = document.querySelector('.canvas-minimap');
    const collapseRect = rect(collapse);
    const zoomOutRect = rect(zoomOut);
    const collapseHit = document.elementFromPoint(collapseRect.left + collapseRect.width / 2, collapseRect.top + collapseRect.height / 2);
    const zoomOutHit = document.elementFromPoint(zoomOutRect.left + zoomOutRect.width / 2, zoomOutRect.top + zoomOutRect.height / 2);
    return {
      viewport: { width: innerWidth, height: innerHeight },
      topbar: rect(topbar),
      assistant: rect(assistant),
      header: rect(header),
      collapse: collapseRect,
      collapseClickable: collapse?.contains(collapseHit) || collapse === collapseHit,
      brandTitle: rect(brandTitle),
      projectName: rect(projectName),
      brandTitleDisplay: getComputedStyle(brandTitle).display,
      projectNameDisplay: getComputedStyle(projectName).display,
      rail: rect(rail),
      zoom: rect(zoom),
      zoomOut: zoomOutRect,
      zoomOutClickable: zoomOut?.contains(zoomOutHit) || zoomOut === zoomOutHit,
      zoomPercent: rect(zoomPercent),
      minimap: rect(minimap),
      horizontalOverflow: document.documentElement.scrollWidth > innerWidth,
    };
  })()`);
}

function assertDesktopLayout(layout) {
  assertSmoke(layout.topbar.right <= layout.assistant.left - 8, 'Topbar still overlaps expanded assistant', layout);
  assertSmoke(layout.collapseClickable, 'Assistant collapse button is still covered', layout);
  assertSmoke(layout.brandTitleDisplay !== 'none' && layout.projectNameDisplay !== 'none', 'Brand rows should both be visible on wide screens', layout);
  assertSmoke(Math.abs(layout.brandTitle.left - layout.projectName.left) <= 1, 'Brand rows are not left aligned', layout);
  assertSmoke(layout.brandTitle.bottom <= layout.projectName.top + 1, 'Brand title and project name still overlap', layout);
  assertSmoke(layout.zoom.left >= layout.rail.right + 8, 'Zoom HUD still sits under the workspace rail', layout);
  assertSmoke(layout.zoomOut.left >= layout.rail.right + 8 && layout.zoomOutClickable, 'Zoom-out button is still hidden', layout);
  assertSmoke(layout.zoomOut.width >= 44 && layout.zoomOut.height >= 44, 'Zoom button target is below 44px', layout);
  assertSmoke(layout.minimap.bottom <= layout.zoom.top - 8, 'Minimap and zoom HUD are still crowded', layout);
  assertSmoke(!layout.horizontalOverflow, 'Layout has horizontal overflow', layout);
}

async function run() {
  mkdirSync(outputDir, { recursive: true });
  const browser = findBrowser();
  if (!browser) throw new Error('Chromium browser not found.');
  const port = await getFreePort();
  const profileRoot = resolve(tmpdir(), 'codex-canvas-qa-profiles');
  const profileDir = resolve(profileRoot, `qa-overlay-${process.pid}`);
  mkdirSync(profileRoot, { recursive: true });
  const { browserProcess } = launchSmokeBrowser(browser, port, profileDir);
  let client;
  try {
    await waitForCdp(port);
    const tab = await fetchJson(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' });
    client = new CdpClient(tab.webSocketDebuggerUrl);
    await client.open();
    await client.send('Runtime.enable');
    await client.send('Log.enable');
    await client.send('Page.enable');
    await client.send('Page.addScriptToEvaluateOnNewDocument', { source: seedStorage(new URL(targetUrl).origin) });
    await setViewport(client, 2048, 900);
    await client.send('Page.navigate', { url: targetUrl });
    await wait(1200);
    if (!await evaluateOnPage(client, `Boolean(document.querySelector('#root')?.children.length)`)) {
      await client.send('Page.stopLoading').catch(() => undefined);
      await client.send('Page.navigate', { url: `${targetUrl}?qa_overlay_retry=1` });
    }
    await waitForSelector(client, '[data-testid="workflow-canvas"]', 'workflow canvas', { attempts: 80, intervalMs: 200 });
    await waitForSelector(client, '.ai-assistant-sidebar.is-codex-mode:not(.is-collapsed)', 'expanded Codex assistant', { attempts: 80, intervalMs: 200 });
    await dismissAnnouncement(client);

    const wide = await readLayout(client);
    assertDesktopLayout(wide);
    const wideScreenshot = await capture(client, 'qa-overlay-fixed-2048.png');

    await clickSelector(client, '.ai-assistant-sidebar .ai-assistant-header .icon-button', 'assistant collapse');
    await waitForSelector(client, '.ai-assistant-sidebar.is-collapsed', 'collapsed assistant');
    await clickSelector(client, '.ai-assistant-sidebar.is-collapsed .ai-assistant-header .icon-button', 'assistant expand');
    await waitForSelector(client, '.ai-assistant-sidebar:not(.is-collapsed)', 'expanded assistant');

    await setViewport(client, 1024, 800);
    const tablet = await readLayout(client);
    assertSmoke(tablet.topbar.right <= tablet.assistant.left - 8, '1024px topbar overlaps assistant', tablet);
    assertSmoke(tablet.collapseClickable, '1024px assistant collapse button is covered', tablet);
    assertSmoke(tablet.zoom.left >= tablet.rail.right + 8, '1024px zoom HUD sits under rail', tablet);
    assertSmoke(tablet.zoomOutClickable, '1024px zoom-out button is covered by another HUD', tablet);

    await setViewport(client, 900, 800);
    const narrow = await readLayout(client);
    assertSmoke(narrow.topbar.bottom <= narrow.assistant.top - 8, '900px assistant is not below topbar', narrow);
    assertSmoke(narrow.assistant.left >= narrow.rail.right + 8, '900px assistant is still covered by the workspace rail', narrow);
    assertSmoke(narrow.collapseClickable, '900px assistant collapse button is covered', narrow);
    assertSmoke(narrow.zoom.left >= narrow.rail.right + 8, '900px zoom HUD sits under rail', narrow);
    assertSmoke(!narrow.horizontalOverflow, '900px layout has horizontal overflow', narrow);
    const narrowScreenshot = await capture(client, 'qa-overlay-fixed-900.png');

    const runtimeIssues = {
      consoleErrors: client.consoleMessages.filter((message) => message.type === 'error').length,
      exceptions: client.exceptions.length,
      logErrors: client.logEntries.filter((entry) => entry.level === 'error').length,
    };
    assertSmoke(!runtimeIssues.consoleErrors && !runtimeIssues.exceptions && !runtimeIssues.logErrors, 'Runtime errors detected', runtimeIssues);
    console.log(JSON.stringify({ ok: true, wide, tablet, narrow, runtimeIssues, screenshots: [wideScreenshot, narrowScreenshot] }, null, 2));
  } finally {
    client?.close();
    if (!browserProcess.killed) browserProcess.kill('SIGKILL');
    await waitForProcessExit(browserProcess);
    await removeProfileDir(profileDir, { artifactsDir: profileRoot, keepProfile: false });
  }
}

run().catch((error) => {
  console.error(error.stack || String(error));
  process.exitCode = 1;
});
