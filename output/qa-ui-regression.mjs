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
  waitForNoSelector,
  waitForSelector,
} from '../scripts/canvas-smoke/smokeAssertions.mjs';

const repoRoot = resolve(import.meta.dirname, '..');
const outputDir = resolve(repoRoot, 'output');
const targetUrl = process.env.QA_CANVAS_URL || 'http://127.0.0.1:5180/';
const projectId = 'qa-ui-regression';

function seedStorage(origin) {
  const now = new Date().toISOString();
  const project = { id: projectId, name: 'QA Canvas Project', createdAt: Date.now(), updatedAt: Date.now() };
  const workflow = {
    viewport: { x: 80, y: 100, zoom: 0.82 },
    logs: [],
    canvasNodes: [
      {
        id: 'qa-prompt', type: 'prompt', title: 'QA Prompt', position: { x: 1180, y: 120 },
        size: { width: 520, height: 390 }, prompt: '检查短视口下 Prompt 与底部操作栏是否重叠。',
        outputAssetIds: [], status: 'idle', createdAt: now, updatedAt: now,
      },
      {
        id: 'qa-generator', type: 'model-call', title: 'QA Image Generator', position: { x: 1120, y: 600 },
        size: { width: 560, height: 315 }, prompt: 'QA image prompt',
        generationConfig: {
          mode: 'image', providerId: 'gemini-image', model: 'nanobanana2', aspectRatio: '16:9',
          imageSize: '2K', count: 1, strength: 85,
        },
        outputAssetIds: [], status: 'idle', createdAt: now, updatedAt: now,
      },
    ],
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
    localStorage.setItem(${JSON.stringify(`dark-ai-director-workflow-v2:${projectId}`)}, JSON.stringify(${JSON.stringify(workflow)}));
  })();`;
}

async function setViewport(client, width, height = 900) {
  await client.send('Emulation.setDeviceMetricsOverride', {
    width, height, deviceScaleFactor: 1, mobile: false,
  });
  await wait(220);
}

async function clearSelection(client) {
  await evaluateOnPage(client, `(() => {
    const canvas = document.querySelector('[data-testid="workflow-canvas"]');
    if (canvas instanceof HTMLElement) canvas.click();
  })()`);
  await wait(120);
}

async function selectNode(client, id) {
  await clickSelector(client, `[data-testid="canvas-node-card"][data-node-id="${id}"]`, id);
  await waitForSelector(client, '.canvas-inspector', 'inspector');
  await wait(260);
}

async function screenshot(client, name) {
  const shot = await client.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  const path = resolve(outputDir, name);
  writeFileSync(path, Buffer.from(shot.data, 'base64'));
  return path;
}

async function dismissAnnouncement(client) {
  for (let attempt = 0; attempt < 12; attempt += 1) {
    await evaluateOnPage(client, `(() => {
      const button = document.querySelector('.system-announcement-close, .system-announcement-footer .primary-button');
      if (button instanceof HTMLElement) button.click();
    })()`);
    await wait(160);
  }
}

async function run() {
  mkdirSync(outputDir, { recursive: true });
  const browser = findBrowser();
  if (!browser) throw new Error('Chromium browser not found.');
  const port = await getFreePort();
  const profileRoot = resolve(tmpdir(), 'codex-canvas-qa-profiles');
  const profileDir = resolve(profileRoot, `qa-ui-profile-${process.pid}`);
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
    await setViewport(client, 1600);
    await client.send('Page.navigate', { url: targetUrl });
    await wait(1200);
    const hasBody = await evaluateOnPage(client, `Boolean(document.body?.innerText || document.querySelector('#root')?.children.length)`);
    if (!hasBody) {
      await client.send('Page.stopLoading').catch(() => undefined);
      await client.send('Page.navigate', { url: `${targetUrl}?qa_ui_retry=1` });
    }
    try {
      await waitForSelector(client, '[data-testid="workflow-canvas"]', 'workflow canvas', { attempts: 80, intervalMs: 200 });
    } catch (error) {
      const diagnostics = await evaluateOnPage(client, `(() => ({
        href: location.href,
        readyState: document.readyState,
        bodyText: document.body?.innerText?.slice(0, 500),
        hasViteOverlay: Boolean(document.querySelector('vite-error-overlay')),
        currentProject: localStorage.getItem('dark-ai-current-project-id-v1'),
        currentView: localStorage.getItem('dark-ai-current-view-v1'),
      }))()`);
      diagnostics.console = client.consoleMessages.slice(-5).map((message) => ({
        type: message.type,
        text: message.args?.map((arg) => arg.value || arg.description).join(' '),
      }));
      diagnostics.exceptions = client.exceptions.slice(-5).map((item) => item.exceptionDetails?.exception?.description || item.exceptionDetails?.text);
      throw new Error(`${error.message}: ${JSON.stringify(diagnostics)}`);
    }
    await dismissAnnouncement(client);

    await selectNode(client, 'qa-prompt');
    await clickSelector(client, '[data-testid="canvas-topbar-more"]', 'more menu');
    await waitForSelector(client, '[data-testid="canvas-more-menu"]', 'more menu');
    const moreLayer = await evaluateOnPage(client, `(() => {
      const menu = document.querySelector('[data-testid="canvas-more-menu"]');
      const inspector = document.querySelector('.canvas-inspector');
      const command = document.querySelector('.canvas-workspace-command-trigger');
      const rect = menu.getBoundingClientRect();
      const commandRect = command.getBoundingClientRect();
      const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + 30);
      return {
        menuZ: getComputedStyle(menu).zIndex,
        inspectorZ: getComputedStyle(inspector).zIndex,
        centerHitsMenu: menu.contains(hit),
        commandTarget: { width: commandRect.width, height: commandRect.height },
      };
    })()`);
    assertSmoke(moreLayer.centerHitsMenu, 'More menu is still blocked by inspector', moreLayer);
    assertSmoke(moreLayer.commandTarget.height >= 44, 'Quick search target is below 44px', moreLayer);
    await clickSelector(client, '[data-testid="canvas-topbar-more"]', 'close more menu');

    await clickSelector(client, '[data-testid="canvas-workspace-knowledge"]', 'knowledge');
    await waitForSelector(client, '[data-testid="knowledge-panel"]', 'knowledge panel', { attempts: 80, intervalMs: 200 });
    await waitForNoSelector(client, '.canvas-inspector', 'inspector after knowledge open');
    await clickSelector(client, '[data-testid="knowledge-panel-close"]', 'close knowledge panel');

    await selectNode(client, 'qa-prompt');
    await clickSelector(client, '[data-testid="canvas-workspace-api-settings"]', 'api settings');
    await waitForSelector(client, '[data-testid="canvas-api-settings-popover"]', 'api settings', { attempts: 80, intervalMs: 200 });
    await waitForNoSelector(client, '.canvas-inspector', 'inspector after API settings open');
    await clickSelector(client, '[data-testid="canvas-workspace-api-settings"]', 'close api settings');

    await selectNode(client, 'qa-generator');
    const generatorInspector = await evaluateOnPage(client, `(() => {
      const inspector = document.querySelector('.canvas-inspector');
      const node = document.querySelector('[data-testid="canvas-node"][data-node-id="qa-generator"]');
      return {
        hasSummary: Boolean(inspector.querySelector('.canvas-inspector-generation-summary')),
        inspectorSelectCount: inspector.querySelectorAll('select').length,
        inspectorTextareaCount: inspector.querySelectorAll('textarea').length,
        inlineControlCount: node?.querySelectorAll('.generator-select-shell, .node-rich-prompt-field').length || 0,
      };
    })()`);
    assertSmoke(generatorInspector.hasSummary, 'Generator inspector summary is missing', generatorInspector);
    assertSmoke(generatorInspector.inspectorSelectCount === 0 && generatorInspector.inspectorTextareaCount === 0, 'Generator inspector still duplicates inline controls', generatorInspector);
    assertSmoke(generatorInspector.inlineControlCount > 0, 'Generator inline controls are missing', generatorInspector);

    await setViewport(client, 1366, 800);
    await selectNode(client, 'qa-prompt');
    const desktopLayout = await evaluateOnPage(client, `(() => {
      const node = document.querySelector('[data-testid="canvas-node-card"][data-node-id="qa-prompt"]');
      const inspector = document.querySelector('.canvas-inspector');
      const prompt = inspector.querySelector('textarea');
      const actions = inspector.querySelector('.canvas-inspector-actions');
      const run = document.querySelector('[data-testid="canvas-topbar-run"]');
      const label = run.querySelector('.canvas-action-label');
      const close = inspector.querySelector('.canvas-inspector-header-actions button');
      const brandTitle = document.querySelector('.canvas-brand-copy strong');
      const projectName = document.querySelector('.canvas-brand-copy small');
      const brandStats = document.querySelector('.canvas-brand-stats');
      const nr = node.getBoundingClientRect();
      const ir = inspector.getBoundingClientRect();
      const pr = prompt.getBoundingClientRect();
      const ar = actions.getBoundingClientRect();
      const rr = run.getBoundingClientRect();
      const cr = close.getBoundingClientRect();
      return {
        nodeAvoidsInspector: nr.right <= ir.left - 20,
        nodeRight: nr.right,
        inspectorLeft: ir.left,
        promptAvoidsActions: pr.bottom <= ar.top,
        promptBottom: pr.bottom,
        actionsTop: ar.top,
        runTarget: { width: rr.width, height: rr.height },
        closeTarget: { width: cr.width, height: cr.height },
        runLabelDisplay: getComputedStyle(label).display,
        brandTitleDisplay: getComputedStyle(brandTitle).display,
        projectNameDisplay: getComputedStyle(projectName).display,
        brandStatsDisplay: getComputedStyle(brandStats).display,
      };
    })()`);
    assertSmoke(desktopLayout.nodeAvoidsInspector, 'Selected node still overlaps inspector', desktopLayout);
    assertSmoke(desktopLayout.promptAvoidsActions, 'Prompt still overlaps inspector actions', desktopLayout);
    assertSmoke(desktopLayout.runTarget.width >= 44 && desktopLayout.runTarget.height >= 44, 'Topbar target is below 44px', desktopLayout);
    assertSmoke(desktopLayout.closeTarget.width >= 44 && desktopLayout.closeTarget.height >= 44, 'Inspector close target is below 44px', desktopLayout);
    assertSmoke(desktopLayout.brandTitleDisplay === 'none' && desktopLayout.brandStatsDisplay === 'none', 'Brand hierarchy is still crowded', desktopLayout);
    await dismissAnnouncement(client);
    const desktopShot = await screenshot(client, 'qa-fixed-1366.png');

    await setViewport(client, 1180, 800);
    const mediumTopbar = await evaluateOnPage(client, `(() => {
      const run = document.querySelector('[data-testid="canvas-topbar-run"]');
      const label = run.querySelector('.canvas-action-label');
      const rect = run.getBoundingClientRect();
      return { labelDisplay: getComputedStyle(label).display, width: rect.width, height: rect.height };
    })()`);
    assertSmoke(mediumTopbar.labelDisplay === 'none', 'Topbar label is not hidden at 1180px', mediumTopbar);
    assertSmoke(mediumTopbar.width >= 44 && mediumTopbar.height >= 44, 'Medium topbar target is below 44px', mediumTopbar);

    await setViewport(client, 760, 800);
    await clickSelector(client, '[data-testid="canvas-workspace-quick-create"]', 'quick create');
    await waitForSelector(client, '.canvas-quick-create-popover', 'quick create popover');
    await waitForNoSelector(client, '.canvas-inspector', 'narrow inspector after quick create');
    const narrowLayout = await evaluateOnPage(client, `(() => {
      const menu = document.querySelector('.canvas-quick-create-popover');
      const rect = menu.getBoundingClientRect();
      const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + Math.min(80, rect.height / 2));
      return {
        centerHitsMenu: menu.contains(hit),
        menuRect: { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom },
        viewport: { width: innerWidth, height: innerHeight },
        horizontalOverflow: document.documentElement.scrollWidth > innerWidth,
      };
    })()`);
    assertSmoke(narrowLayout.centerHitsMenu, 'Quick create is still blocked at 760px', narrowLayout);
    assertSmoke(!narrowLayout.horizontalOverflow, 'Narrow layout has horizontal overflow', narrowLayout);
    const narrowShot = await screenshot(client, 'qa-fixed-760.png');

    const runtimeIssues = {
      consoleErrors: client.consoleMessages.filter((message) => message.type === 'error').length,
      exceptions: client.exceptions.length,
      logErrors: client.logEntries.filter((entry) => entry.level === 'error').length,
    };
    assertSmoke(!runtimeIssues.consoleErrors && !runtimeIssues.exceptions && !runtimeIssues.logErrors, 'Runtime errors detected', runtimeIssues);
    console.log(JSON.stringify({ ok: true, moreLayer, desktopLayout, mediumTopbar, narrowLayout, runtimeIssues, screenshots: [desktopShot, narrowShot] }, null, 2));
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
