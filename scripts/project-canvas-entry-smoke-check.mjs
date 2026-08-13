import { chromium } from 'playwright-core';
import { findBrowser } from './canvas-smoke/smokeBrowser.mjs';

const targetUrl = process.env.PROJECT_CANVAS_ENTRY_SMOKE_URL || 'http://127.0.0.1:5175/';
const projectId = 'project-canvas-entry-smoke';

function assert(condition, message, details) {
  if (!condition) throw new Error(`${message}${details ? `: ${JSON.stringify(details)}` : ''}`);
}

const browserPath = findBrowser();
assert(browserPath, 'Chrome or Edge was not found');
const browser = await chromium.launch({ executablePath: browserPath, headless: true });

try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.addInitScript(({ id, now }) => {
    const canvasId = 'canvas-main';
    localStorage.setItem('dark-ai-projects-v1', JSON.stringify([{
      id,
      name: 'Canvas entry regression',
      createdAt: now,
      updatedAt: now,
    }]));
    localStorage.setItem('dark-ai-current-project-id-v1', JSON.stringify(id));
    localStorage.setItem('dark-ai-current-view-v1', JSON.stringify('canvas'));
    localStorage.setItem('dark-ai-current-screen-v1', JSON.stringify('canvas-workspace'));
    localStorage.setItem(`dark-ai-project-canvases-v1:${id}`, JSON.stringify([{
      id: canvasId,
      title: 'Main canvas',
      boardX: 92,
      boardY: 86,
      createdAt: now,
      updatedAt: now,
      nodeCount: 0,
      imageCount: 0,
    }]));
    localStorage.setItem(`dark-ai-active-project-canvas-v1:${id}`, JSON.stringify(canvasId));
    localStorage.setItem(`dark-ai-director-workflow-v2:${id}`, JSON.stringify({
      schemaVersion: 2,
      viewport: { x: 320, y: 160, zoom: 0.8 },
      logs: [],
      canvasEdges: [],
      canvasNodes: [],
      selectedCanvasNodeIds: [],
      canvasPrefs: { compactTopbar: false, reduceTransparency: false, showMinimap: true },
    }));
  }, { id: projectId, now: Date.now() });

  await page.goto(targetUrl, { waitUntil: 'domcontentloaded' });
  const announcement = page.locator('.system-announcement-modal');
  if (await announcement.isVisible().catch(() => false)) {
    await announcement.locator('button').last().click();
  }

  await page.locator('.project-canvas-workspace-shell').waitFor({ state: 'visible', timeout: 30_000 });
  await page.locator('.project-canvas-card.is-active .project-canvas-enter-button').click();
  await page.locator('[data-testid="workflow-canvas"]').waitFor({ state: 'visible', timeout: 30_000 });

  const currentScreen = await page.evaluate(() => JSON.parse(localStorage.getItem('dark-ai-current-screen-v1') || 'null'));
  assert(currentScreen === 'canvas', 'Canvas entry returned to the wrong screen', { currentScreen });
  assert(await page.locator('.project-canvas-workspace-shell').count() === 0, 'Canvas workspace remained open after entry');
  assert(pageErrors.length === 0, 'Page errors detected', pageErrors);
  assert(await page.locator('vite-error-overlay').count() === 0, 'Vite error overlay is visible');

  console.log(JSON.stringify({ ok: true, currentScreen }, null, 2));
} finally {
  await browser.close();
}
