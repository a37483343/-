import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { findBrowser } from './canvas-smoke/smokeBrowser.mjs';

const targetUrl = process.env.PROJECT_CANVAS_SMOKE_URL || 'http://127.0.0.1:5175/';
const projectId = 'project-canvas-workspace-smoke';
const artifactsDir = resolve('artifacts');

function assert(condition, message, details) {
  if (!condition) throw new Error(`${message}${details ? `: ${JSON.stringify(details)}` : ''}`);
}

function workflow(title, offset = 0) {
  const now = new Date().toISOString();
  return {
    schemaVersion: 2,
    viewport: { x: 320, y: 160, zoom: 0.76 },
    logs: [],
    canvasEdges: [],
    selectedCanvasNodeIds: [],
    canvasPrefs: { compactTopbar: false, reduceTransparency: false, showMinimap: true },
    canvasNodes: [
      {
        id: `project-canvas-node-${offset}`,
        type: 'prompt',
        title,
        position: { x: 120 + offset, y: 140 },
        size: { width: 480, height: 260 },
        prompt: '验证项目内多画布切换与独立持久化。',
        status: 'idle',
        createdAt: now,
        updatedAt: now,
      },
    ],
  };
}

mkdirSync(artifactsDir, { recursive: true });
const browserPath = findBrowser();
assert(browserPath, 'Chrome or Edge was not found');
const browser = await chromium.launch({ executablePath: browserPath, headless: true });

try {
  const context = await browser.newContext({ viewport: { width: 1728, height: 972 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.addInitScript(({ id, now, primary, secondary }) => {
    const project = { id, name: '品牌短片项目', createdAt: now, updatedAt: now };
    const canvases = [
      { id: 'canvas-main', title: '角色设定', boardX: 92, boardY: 86, createdAt: now, updatedAt: now, nodeCount: 1, imageCount: 0 },
      { id: 'canvas-scenes', title: '场景氛围', boardX: 652, boardY: 86, createdAt: now + 1, updatedAt: now + 1, nodeCount: 1, imageCount: 0 },
    ];
    localStorage.setItem('dark-ai-projects-v1', JSON.stringify([project]));
    localStorage.setItem('dark-ai-current-project-id-v1', JSON.stringify(id));
    localStorage.setItem('dark-ai-current-view-v1', JSON.stringify('canvas'));
    localStorage.setItem('dark-ai-current-screen-v1', JSON.stringify('canvas'));
    localStorage.setItem(`dark-ai-project-canvases-v1:${id}`, JSON.stringify(canvases));
    localStorage.setItem(`dark-ai-active-project-canvas-v1:${id}`, JSON.stringify('canvas-main'));
    localStorage.setItem(`dark-ai-director-workflow-v2:${id}`, JSON.stringify(primary));
    localStorage.setItem(`dark-ai-director-workflow-v2:${id}:canvas:canvas-scenes`, JSON.stringify(secondary));
  }, {
    id: projectId,
    now: Date.now(),
    primary: workflow('角色设定提示词'),
    secondary: workflow('场景氛围提示词', 540),
  });

  await page.goto(targetUrl, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-testid="workflow-canvas"]').waitFor({ state: 'visible', timeout: 30_000 });
  const announcement = page.locator('.system-announcement-modal');
  if (await announcement.isVisible().catch(() => false)) {
    await announcement.locator('button').last().click();
  }
  await page.locator('.canvas-topbar-canvas-workspace-button').evaluate((element) => element.click());
  await page.waitForTimeout(600);
  const workspaceVisible = await page.locator('.project-canvas-workspace-shell').isVisible().catch(() => false);
  assert(workspaceVisible, 'Project canvas workspace did not open', {
    pageErrors,
    viteOverlay: await page.locator('vite-error-overlay').count(),
    bodyClass: await page.locator('body').getAttribute('class'),
  });
  const workspaceCardCount = await page.locator('.project-canvas-workspace-board .project-canvas-card').count();
  assert(workspaceCardCount === 2, 'Workspace should render both project canvases', { workspaceCardCount });
  await page.screenshot({ path: resolve(artifactsDir, 'project-canvas-workspace.png') });

  const board = page.locator('.project-canvas-workspace-board');
  await board.dblclick({ position: { x: 1260, y: 510 } });
  const createCard = page.locator('.project-canvas-create-card');
  await createCard.waitFor({ state: 'visible' });
  const createInput = createCard.locator('input');
  assert(await createInput.evaluate((element) => element === document.activeElement), 'Double-click create input should receive focus');
  await createInput.fill('双击画布');
  await page.screenshot({ path: resolve(artifactsDir, 'project-canvas-double-click-create.png') });
  await createCard.locator('footer button').first().click();
  const afterDoubleClickCount = await page.locator('.project-canvas-workspace-board .project-canvas-card').count();
  assert(afterDoubleClickCount === 3, 'Double-click create should add a canvas', { afterDoubleClickCount });

  await board.click({ button: 'right', position: { x: 1260, y: 250 } });
  const radialMenu = page.locator('.project-canvas-radial-menu');
  await radialMenu.waitFor({ state: 'visible' });
  const radialActionCount = await radialMenu.locator('button').count();
  assert(radialActionCount === 4, 'Radial menu should expose four creation actions', { radialActionCount });
  await page.screenshot({ path: resolve(artifactsDir, 'project-canvas-radial-menu.png') });
  await radialMenu.locator('.is-copy').click();
  const afterCopyCount = await page.locator('.project-canvas-workspace-board .project-canvas-card').count();
  assert(afterCopyCount === 4, 'Copy current canvas should add a canvas', { afterCopyCount });

  await page.locator('.project-canvas-card.is-active .project-canvas-enter-button').click();
  await page.locator('[data-testid="workflow-canvas"]').waitFor({ state: 'visible' });
  await page.locator('[data-testid="canvas-workspace-open-canvas"]').evaluate((element) => element.click());
  await page.locator('.project-canvas-switcher').waitFor({ state: 'visible' });
  const switcherCardCount = await page.locator('.project-canvas-switcher .project-canvas-card').count();
  assert(switcherCardCount === 4, 'Quick switcher should include created and copied canvases', { switcherCardCount });
  await page.screenshot({ path: resolve(artifactsDir, 'project-canvas-switcher.png') });

  const activeCanvasId = await page.evaluate((id) => JSON.parse(localStorage.getItem(`dark-ai-active-project-canvas-v1:${id}`) || 'null'), projectId);
  assert(activeCanvasId && activeCanvasId !== 'canvas-main', 'New canvas should become active', { activeCanvasId });

  assert(pageErrors.length === 0, 'Page errors detected', pageErrors);
  assert(await page.locator('vite-error-overlay').count() === 0, 'Vite error overlay is visible');

  console.log(JSON.stringify({
    ok: true,
    workspaceCardCount,
    afterDoubleClickCount,
    radialActionCount,
    afterCopyCount,
    switcherCardCount,
    activeCanvasId,
  }, null, 2));
} finally {
  await browser.close();
}
