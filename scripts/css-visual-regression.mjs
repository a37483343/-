import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';
import { chromium } from 'playwright-core';
import { findBrowser } from './canvas-smoke/smokeBrowser.mjs';

const defaultTargetUrl = 'http://127.0.0.1:5175/';
const targetUrl = process.env.CSS_VISUAL_URL || defaultTargetUrl;
const updateBaseline = process.argv.includes('--update');
const maxMismatchRatio = Number(process.env.CSS_VISUAL_MAX_MISMATCH_RATIO || 0.001);
const baselineDir = resolve('artifacts/css-visual-baseline');
const currentDir = resolve('artifacts/css-visual-current');
const diffDir = resolve('artifacts/css-visual-diff');
const projectId = 'css-visual-project';

const scenarioFilter = process.argv.find((argument) => argument.startsWith('--scenario='))?.split('=')[1];
const allScenarios = [
  { name: 'canvas-dark-desktop', screen: 'canvas', theme: 'dark', viewport: { width: 1440, height: 960 } },
  { name: 'canvas-light-desktop', screen: 'canvas', theme: 'light', viewport: { width: 1440, height: 960 } },
  { name: 'canvas-dark-mobile', screen: 'canvas', theme: 'dark', viewport: { width: 375, height: 812 } },
  { name: 'canvas-light-mobile', screen: 'canvas', theme: 'light', viewport: { width: 375, height: 812 } },
  { name: 'projects-dark-desktop', screen: 'projects', theme: 'dark', viewport: { width: 1440, height: 960 } },
  { name: 'projects-light-desktop', screen: 'projects', theme: 'light', viewport: { width: 1440, height: 960 } },
  { name: 'settings-dark-landscape', screen: 'settings', theme: 'dark', viewport: { width: 844, height: 390 } },
  { name: 'settings-light-landscape', screen: 'settings', theme: 'light', viewport: { width: 844, height: 390 } },
  { name: 'ecommerce-dark-desktop', screen: 'canvas', theme: 'dark', fixture: 'ecommerce', selectedNodeId: 'visual-ecommerce', viewport: { width: 1440, height: 960 } },
  { name: 'ecommerce-light-desktop', screen: 'canvas', theme: 'light', fixture: 'ecommerce', selectedNodeId: 'visual-ecommerce', viewport: { width: 1440, height: 960 } },
];
const scenarios = scenarioFilter
  ? allScenarios.filter((scenario) => scenario.name === scenarioFilter)
  : allScenarios;
assert(scenarios.length > 0, `Unknown CSS visual scenario: ${scenarioFilter}`);

function assert(condition, message, details) {
  if (!condition) throw new Error(`${message}${details ? `: ${JSON.stringify(details)}` : ''}`);
}

function wait(delayMs) {
  return new Promise((resolveWait) => setTimeout(resolveWait, delayMs));
}

async function targetIsReachable() {
  try {
    const response = await fetch(targetUrl, { signal: AbortSignal.timeout(2_000) });
    return response.status < 500;
  } catch {
    return false;
  }
}

async function ensureTargetServer() {
  if (await targetIsReachable()) return undefined;
  assert(
    targetUrl === defaultTargetUrl,
    `CSS_VISUAL_URL is not reachable: ${targetUrl}`,
  );

  const viteEntry = resolve('node_modules/vite/bin/vite.js');
  assert(existsSync(viteEntry), 'Vite entry was not found; run npm install before CSS visual regression');
  const server = spawn(process.execPath, [viteEntry, '--host', '127.0.0.1', '--port', '5175', '--strictPort'], {
    cwd: resolve('.'),
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  let outputTail = '';
  const captureOutput = (chunk) => {
    outputTail = `${outputTail}${chunk.toString()}`.slice(-4_000);
  };
  server.stdout?.on('data', captureOutput);
  server.stderr?.on('data', captureOutput);

  for (let attempt = 0; attempt < 120; attempt += 1) {
    if (await targetIsReachable()) return server;
    if (server.exitCode !== null) {
      throw new Error(`Managed Vite server exited with code ${server.exitCode}: ${outputTail}`);
    }
    await wait(500);
  }
  server.kill();
  throw new Error(`Managed Vite server did not become ready: ${outputTail}`);
}

async function stopTargetServer(server) {
  if (!server || server.exitCode !== null) return;
  const exited = new Promise((resolveExit) => server.once('exit', resolveExit));
  server.kill();
  await Promise.race([exited, wait(5_000)]);
  if (server.exitCode === null) {
    server.kill('SIGKILL');
    await Promise.race([exited, wait(2_000)]);
  }
}

function seededData(scenario) {
  const timestamp = 1_710_000_000_000;
  const isoNow = new Date(timestamp).toISOString();
  const node = (id, type, title, x, y, width, height, extra = {}) => ({
    id,
    type,
    title,
    position: { x, y },
    size: { width, height },
    prompt: '',
    outputAssetIds: [],
    status: 'idle',
    createdAt: isoNow,
    updatedAt: isoNow,
    ...extra,
  });
  const selectedNodeId = scenario.selectedNodeId ?? 'visual-model';
  const canvasNodes = scenario.fixture === 'ecommerce'
    ? [node('visual-ecommerce', 'ecommerce-poster', '电商海报通用节点', 220, 40, 600, 720, {
        prompt: '为透明玻璃水杯生成竖版电商详情页海报。',
        generationConfig: {
          mode: 'image', providerId: 'gemini-image', model: 'nanobanana2', aspectRatio: '9:16', imageSize: '2K', count: 5, strength: 85,
        },
      })]
    : [
        node('visual-api', 'api', '模型配置', -520, 80, 420, 260),
        node('visual-prompt', 'prompt', '产品主视觉提示词', 20, 90, 460, 250, { prompt: '白色背景产品摄影，清晰材质与自然阴影。' }),
        node('visual-model', 'model-call', '图像生成', 620, 80, 520, 330, {
          prompt: '生成一张方形产品主图',
          generationConfig: {
            mode: 'image', providerId: 'gemini-image', model: 'nanobanana2', aspectRatio: '1:1', imageSize: '1K', count: 1, strength: 40,
          },
        }),
        node('visual-image', 'image', '生成结果', 1280, 90, 500, 360, { imagePreviewMode: 'thumbnail' }),
        node('visual-agent', 'agent', '画布助手', 620, 540, 460, 250, {
          prompt: '分析当前画布并提出下一步建议。',
          generationConfig: { mode: 'agent', providerId: '', model: '', aspectRatio: 'auto', imageSize: '1K', count: 1, strength: 40 },
        }),
      ];
  return {
    project: {
      id: projectId,
      name: 'CSS Visual Baseline',
      createdAt: timestamp,
      updatedAt: timestamp,
      revision: 1,
    },
    workflow: {
      schemaVersion: 2,
      viewport: { x: 210, y: 110, zoom: 0.72 },
      logs: [],
      canvasEdges: scenario.fixture === 'ecommerce' ? [] : [
        {
          id: 'visual-edge-prompt-model',
          fromNodeId: 'visual-prompt',
          fromHandle: 'right',
          fromPortId: 'text',
          toNodeId: 'visual-model',
          toHandle: 'input',
          toPortId: 'prompt',
          type: 'prompt',
        },
      ],
      selectedCanvasNodeId: selectedNodeId,
      selectedCanvasNodeIds: [selectedNodeId],
      canvasPrefs: { compactTopbar: false, reduceTransparency: false, showMinimap: true },
      canvasNodes,
    },
  };
}

async function installSeed(page, scenario) {
  const data = seededData(scenario);
  await page.addInitScript(({ data: seed, scenario: nextScenario, id }) => {
    localStorage.setItem('dark-ai-projects-v1', JSON.stringify([seed.project]));
    localStorage.setItem('dark-ai-current-project-id-v1', JSON.stringify(id));
    localStorage.setItem('dark-ai-current-view-v1', JSON.stringify(nextScenario.screen === 'projects' ? 'projects' : 'canvas'));
    localStorage.setItem('dark-ai-current-screen-v1', JSON.stringify(nextScenario.screen));
    localStorage.setItem('dark-ai-canvas-theme-mode-v1', JSON.stringify(nextScenario.theme));
    localStorage.setItem(`dark-ai-director-workflow-v2:${id}`, JSON.stringify(seed.workflow));
  }, { data, scenario, id: projectId });
}

async function stabilizePage(page, scenario) {
  const selector = scenario.screen === 'canvas'
    ? '[data-testid="workflow-canvas"]'
    : scenario.screen === 'projects'
      ? '.project-workspace-shell'
      : '.workspace-utility-shell';
  await page.locator(selector).waitFor({ state: 'visible', timeout: 30_000 });
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const announcement = page.locator('.system-announcement-modal');
    if (await announcement.isVisible().catch(() => false)) {
      await announcement.locator('.system-announcement-close').click();
      await announcement.waitFor({ state: 'detached', timeout: 10_000 });
      break;
    }
    await page.waitForTimeout(250);
  }
  if (scenario.screen === 'canvas') {
    const selectedNode = page.locator(`[data-testid="canvas-node-card"][data-node-id="${scenario.selectedNodeId ?? 'visual-model'}"]`);
    await selectedNode.waitFor({ state: 'visible', timeout: 30_000 });
    await selectedNode.click();
  }
  await page.addStyleTag({ content: `
    *, *::before, *::after {
      animation-duration: 0.001ms !important;
      animation-delay: 0ms !important;
      transition: none !important;
      caret-color: transparent !important;
    }
  ` });
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((resolveFrame) => requestAnimationFrame(() => requestAnimationFrame(resolveFrame)));
  });
  await page.waitForTimeout(250);

  const metrics = await page.evaluate(() => ({
    width: window.innerWidth,
    documentWidth: document.documentElement.scrollWidth,
    theme: document.documentElement.dataset.canvasTheme,
    hasViteOverlay: Boolean(document.querySelector('vite-error-overlay')),
    overflowElements: Array.from(document.querySelectorAll('body *'))
      .flatMap((element) => {
        const rect = element.getBoundingClientRect();
        return rect.width > 0 && (rect.right > window.innerWidth + 1 || rect.left < -1)
          ? [{
              tag: element.tagName.toLowerCase(),
              className: typeof element.className === 'string' ? element.className.slice(0, 180) : '',
              testId: element.getAttribute('data-testid'),
              left: Math.round(rect.left),
              right: Math.round(rect.right),
              width: Math.round(rect.width),
            }]
          : [];
      })
      .sort((left, right) => right.right - left.right)
      .slice(0, 20),
  }));
  assert(metrics.documentWidth <= metrics.width + 1, `${scenario.name} has horizontal overflow`, metrics);
  assert(metrics.theme === scenario.theme, `${scenario.name} has the wrong theme`, metrics);
  assert(!metrics.hasViteOverlay, `${scenario.name} shows a Vite overlay`, metrics);
}

function compareImages(name, baselinePath, currentPath) {
  const baseline = PNG.sync.read(readFileSync(baselinePath));
  const current = PNG.sync.read(readFileSync(currentPath));
  assert(
    baseline.width === current.width && baseline.height === current.height,
    `${name} dimensions changed`,
    { baseline: [baseline.width, baseline.height], current: [current.width, current.height] },
  );
  const diff = new PNG({ width: baseline.width, height: baseline.height });
  const mismatchedPixels = pixelmatch(baseline.data, current.data, diff.data, baseline.width, baseline.height, {
    threshold: 0.1,
    includeAA: false,
  });
  const mismatchRatio = mismatchedPixels / (baseline.width * baseline.height);
  if (mismatchRatio > maxMismatchRatio) {
    mkdirSync(diffDir, { recursive: true });
    writeFileSync(resolve(diffDir, `${name}.png`), PNG.sync.write(diff));
  }
  return { mismatchedPixels, mismatchRatio };
}

mkdirSync(baselineDir, { recursive: true });
mkdirSync(currentDir, { recursive: true });
const browserPath = findBrowser();
assert(browserPath, 'Chrome or Edge was not found for CSS visual regression');
const results = [];
const managedServer = await ensureTargetServer();
let browser;

try {
  browser = await chromium.launch({ executablePath: browserPath, headless: true });
  for (const scenario of scenarios) {
    const context = await browser.newContext({
      viewport: scenario.viewport,
      deviceScaleFactor: 1,
      colorScheme: scenario.theme,
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    const pageErrors = [];
    const consoleErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text());
    });
    await installSeed(page, scenario);
    await page.goto(targetUrl, { waitUntil: 'networkidle', timeout: 45_000 });
    await stabilizePage(page, scenario);
    const currentPath = resolve(currentDir, `${scenario.name}.png`);
    const baselinePath = resolve(baselineDir, `${scenario.name}.png`);
    await page.screenshot({ path: currentPath, animations: 'disabled' });
    assert(pageErrors.length === 0, `${scenario.name} page errors`, pageErrors);
    assert(consoleErrors.length === 0, `${scenario.name} console errors`, consoleErrors);

    if (updateBaseline) {
      writeFileSync(baselinePath, readFileSync(currentPath));
      results.push({ name: scenario.name, updated: true, mismatchRatio: 0 });
    } else {
      assert(
        existsSync(baselinePath),
        `${scenario.name} is missing a visual baseline; create it explicitly with --update`,
      );
      results.push({ name: scenario.name, updated: false, ...compareImages(scenario.name, baselinePath, currentPath) });
    }
    await context.close();
  }
} finally {
  await browser?.close();
  await stopTargetServer(managedServer);
}

const failures = results.filter((result) => result.mismatchRatio > maxMismatchRatio);
console.log(JSON.stringify({
  ok: failures.length === 0,
  updateBaseline,
  targetUrl,
  maxMismatchRatio,
  results,
}, null, 2));
if (failures.length) {
  throw new Error(`${failures.length} CSS visual scenario(s) exceeded the mismatch budget`);
}
