import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { findBrowser } from './canvas-smoke/smokeBrowser.mjs';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const artifactsDir = resolve(repoRoot, 'artifacts');
const targetUrl = process.env.SHOTBLOCK_SMOKE_URL || 'http://127.0.0.1:5175/';
const projectId = 'shotblock-smoke-project';
const nodeId = 'smoke-shotblock';

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

function seededState() {
  const now = Date.now();
  const isoNow = new Date(now).toISOString();
  const project = {
    id: projectId,
    name: 'Shotblock Smoke Project',
    createdAt: now,
    updatedAt: now,
  };
  const workflow = {
    viewport: { x: 820, y: 180, zoom: 0.9 },
    logs: [],
    canvasNodes: [
      {
        id: nodeId,
        type: 'shotblock',
        title: 'Shotblock Smoke Node',
        position: { x: 0, y: 0 },
        size: { width: 560, height: 360 },
        prompt: '',
        outputAssetIds: [],
        status: 'idle',
        createdAt: isoNow,
        updatedAt: isoNow,
      },
      {
        id: 'shotblock-smoke-model',
        type: 'model-call',
        title: 'Smoke Model',
        position: { x: 760, y: 0 },
        size: { width: 560, height: 315 },
        prompt: '',
        outputAssetIds: [],
        status: 'idle',
        createdAt: isoNow,
        updatedAt: isoNow,
      },
    ],
    canvasEdges: [],
    selectedCanvasNodeIds: [],
    canvasPrefs: {
      compactTopbar: false,
      reduceTransparency: false,
      showMinimap: true,
    },
  };
  return { project, workflow };
}

async function installSeed(page) {
  const { project, workflow } = seededState();
  await page.addInitScript(({ project: nextProject, workflow: nextWorkflow, id }) => {
    localStorage.setItem('dark-ai-projects-v1', JSON.stringify([nextProject]));
    localStorage.setItem('dark-ai-current-project-id-v1', JSON.stringify(id));
    localStorage.setItem('dark-ai-current-view-v1', JSON.stringify('canvas'));
    localStorage.setItem('dark-ai-current-screen-v1', JSON.stringify('canvas'));
    localStorage.setItem(`dark-ai-director-workflow-v2:${id}`, JSON.stringify(nextWorkflow));
  }, { project, workflow, id: projectId });
}

async function dismissAnnouncement(page) {
  await page.locator('.system-announcement-modal').waitFor({ state: 'visible', timeout: 5_000 }).catch(() => undefined);
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const announcement = page.locator('.system-announcement-modal');
    if (!await announcement.isVisible().catch(() => false)) {
      return;
    }
    await announcement.locator('.system-announcement-close').click();
    await announcement.waitFor({ state: 'detached', timeout: 5_000 });
    await page.waitForTimeout(200);
  }
  assert(!await page.locator('.system-announcement-modal').isVisible().catch(() => false), 'System announcement could not be dismissed.');
}

async function readCanvasPixels(canvas) {
  return canvas.evaluate(async (element) => {
    await new Promise((resolveFrame) => requestAnimationFrame(() => requestAnimationFrame(resolveFrame)));
    const gl = element.getContext('webgl2') || element.getContext('webgl');
    if (!gl) {
      return { width: element.width, height: element.height, error: 'WebGL context unavailable' };
    }
    const width = Math.min(gl.drawingBufferWidth, 192);
    const height = Math.min(gl.drawingBufferHeight, 192);
    const x = Math.max(0, Math.floor((gl.drawingBufferWidth - width) / 2));
    const y = Math.max(0, Math.floor((gl.drawingBufferHeight - height) / 2));
    const pixels = new Uint8Array(width * height * 4);
    gl.readPixels(x, y, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    let coloredPixels = 0;
    let minLuma = 255;
    let maxLuma = 0;
    const colors = new Set();
    for (let index = 0; index < pixels.length; index += 4) {
      const red = pixels[index];
      const green = pixels[index + 1];
      const blue = pixels[index + 2];
      const alpha = pixels[index + 3];
      const luma = Math.round(red * 0.2126 + green * 0.7152 + blue * 0.0722);
      if (alpha > 0 && (red > 0 || green > 0 || blue > 0)) {
        coloredPixels += 1;
      }
      minLuma = Math.min(minLuma, luma);
      maxLuma = Math.max(maxLuma, luma);
      if (index % 64 === 0) {
        colors.add(`${red},${green},${blue},${alpha}`);
      }
    }
    return {
      width: gl.drawingBufferWidth,
      height: gl.drawingBufferHeight,
      coloredPixels,
      sampledPixels: width * height,
      lumaRange: maxLuma - minLuma,
      sampledColors: colors.size,
    };
  });
}

async function openWorkspace(page) {
  const node = page.locator('.free-node--shotblock');
  await node.waitFor({ state: 'visible', timeout: 20_000 });
  const beforeResources = await page.evaluate(() => performance.getEntriesByType('resource').map((entry) => entry.name));
  assert(!beforeResources.some((name) => name.includes('ShotblockWorkspace')), 'Shotblock loaded before the node was opened.');
  await node.getByRole('button', { name: 'Open', exact: true }).evaluate((button) => button.click());
  const overlay = page.locator('.shotblock-workspace-overlay');
  await overlay.waitFor({ state: 'visible', timeout: 30_000 });
  const canvas = page.locator('.shotblock-workspace-host').locator('.viewport canvas').first();
  await canvas.waitFor({ state: 'visible', timeout: 30_000 });
  await page.waitForTimeout(1_200);
  const pixelStats = await readCanvasPixels(canvas);
  assert(!pixelStats.error, pixelStats.error);
  assert(pixelStats.width >= 120 && pixelStats.height >= 120, `Unexpected canvas size: ${JSON.stringify(pixelStats)}`);
  assert(pixelStats.coloredPixels > pixelStats.sampledPixels * 0.5, `Canvas appears blank: ${JSON.stringify(pixelStats)}`);
  assert(pixelStats.lumaRange > 8 && pixelStats.sampledColors > 4, `Canvas lacks rendered variation: ${JSON.stringify(pixelStats)}`);
  return { overlay, pixelStats };
}

async function runDesktop(browser) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await installSeed(page);
  await page.goto(targetUrl, { waitUntil: 'networkidle', timeout: 45_000 });
  await dismissAnnouncement(page);
  await page.screenshot({ path: resolve(artifactsDir, 'shotblock-canvas-smoke.png'), fullPage: true });
  await page.locator('.free-node--shotblock').screenshot({ path: resolve(artifactsDir, 'shotblock-node-smoke.png') });
  const { pixelStats } = await openWorkspace(page);
  const modelResponse = await page.request.get(new URL('/library/models/character.glb', targetUrl).href);
  assert(modelResponse.ok(), `Built-in GLB returned ${modelResponse.status()}.`);
  assert(Number(modelResponse.headers()['content-length'] || 0) > 1_000, 'Built-in GLB response is unexpectedly small.');
  await page.screenshot({ path: resolve(artifactsDir, 'shotblock-workspace-smoke.png'), fullPage: true });
  await page.getByRole('button', { name: 'Close Shotblock workspace' }).click();
  await page.locator('.shotblock-workspace-overlay').waitFor({ state: 'detached', timeout: 10_000 });
  const persisted = await page.evaluate((scopeId) => Boolean(localStorage.getItem(`shotblock-project-v1:${scopeId}`)), nodeId);
  assert(persisted, 'Shotblock node-scoped project was not persisted on close.');
  assert(await page.locator('.shotblock-workspace-host canvas').count() === 0, 'WebGL canvas remained mounted after closing Shotblock.');
  assert(pageErrors.length === 0, `Page errors: ${JSON.stringify(pageErrors)}`);
  await context.close();
  return pixelStats;
}

async function runMobile(browser) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  await installSeed(page);
  await page.goto(targetUrl, { waitUntil: 'networkidle', timeout: 45_000 });
  await dismissAnnouncement(page);
  const { pixelStats } = await openWorkspace(page);
  const overlayBox = await page.locator('.shotblock-workspace-overlay').boundingBox();
  assert(overlayBox && overlayBox.width <= 390 && overlayBox.height <= 844, `Mobile overlay overflowed: ${JSON.stringify(overlayBox)}`);
  await page.screenshot({ path: resolve(artifactsDir, 'shotblock-workspace-mobile-smoke.png'), fullPage: true });
  await context.close();
  return pixelStats;
}

mkdirSync(artifactsDir, { recursive: true });
const browserPath = findBrowser();
assert(browserPath, 'Chrome or Edge was not found for Shotblock smoke testing.');
const browser = await chromium.launch({
  executablePath: browserPath,
  headless: true,
  args: ['--enable-webgl', '--ignore-gpu-blocklist', '--use-angle=swiftshader'],
});

try {
  const desktopPixels = await runDesktop(browser);
  const mobilePixels = await runMobile(browser);
  console.log(JSON.stringify({ ok: true, desktopPixels, mobilePixels }, null, 2));
} finally {
  await browser.close();
}
