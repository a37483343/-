import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';

const url = process.env.CANVAS_PIE_URL || 'http://127.0.0.1:5175/';
const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const projectId = 'canvas-pie-menu-check';
const artifactsDir = resolve(process.cwd(), 'artifacts');
mkdirSync(artifactsDir, { recursive: true });

const browser = await chromium.launch({ executablePath: chromePath, headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });

async function seedProject(theme = 'dark') {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.evaluate(({ id, themeMode }) => {
    localStorage.setItem('dark-ai-projects-v1', JSON.stringify([
      { id, name: 'Pie Menu Check', createdAt: Date.now(), updatedAt: Date.now() },
    ]));
    localStorage.setItem('dark-ai-current-project-id-v1', JSON.stringify(id));
    localStorage.setItem('dark-ai-current-view-v1', JSON.stringify('canvas'));
    localStorage.setItem('dark-ai-current-screen-v1', JSON.stringify('canvas'));
    localStorage.setItem('dark-ai-canvas-theme-mode-v1', JSON.stringify(themeMode));
    localStorage.setItem('dark-ai-assistant-sidebar-collapsed-v2', JSON.stringify(true));
    localStorage.setItem(`dark-ai-director-workflow-v2:${id}`, JSON.stringify({
      viewport: { x: 0, y: 0, zoom: 1 },
      logs: [],
      canvasNodes: [],
      canvasEdges: [],
      imageProviders: [],
      selectedCanvasNodeIds: [],
      canvasPrefs: { compactTopbar: false, reduceTransparency: false, showMinimap: false },
    }));
  }, { id: projectId, themeMode: theme });
  await page.reload({ waitUntil: 'networkidle' });
  const announcementDismiss = page.locator('.system-announcement-modal .primary-button').first();
  await announcementDismiss.waitFor({ state: 'visible', timeout: 2_000 }).catch(() => undefined);
  if (await announcementDismiss.isVisible().catch(() => false)) {
    await announcementDismiss.click({ force: true });
  }
  await page.waitForSelector('.workflow-canvas', { timeout: 20_000 });
}

function menu() {
  return page.getByTestId('canvas-node-pie-menu');
}

async function closeMenu() {
  if (await menu().isVisible().catch(() => false)) {
    await page.keyboard.press('Escape');
    await menu().waitFor({ state: 'detached', timeout: 4_000 }).catch(() => undefined);
  }
}

try {
  await seedProject('dark');

  // No movement pins the menu for normal click operation.
  await page.mouse.move(610, 410);
  await page.mouse.down({ button: 'right' });
  await page.mouse.up({ button: 'right' });
  await menu().waitFor({ state: 'visible', timeout: 5_000 });
  if (await menu().getAttribute('data-menu-mode') !== 'pinned') {
    throw new Error('Right-click without movement did not pin the node menu.');
  }
  const primaryActions = menu().locator('.canvas-node-pie-menu__desktop .canvas-node-pie-menu__action');
  if (await primaryActions.count() !== 8) {
    throw new Error(`Expected eight primary directions, received ${await primaryActions.count()}.`);
  }
  const everyPrimaryActionHasIcon = await primaryActions.evaluateAll((actions) => (
    actions.every((action) => Boolean(action.querySelector('.canvas-node-pie-menu__action-icon > svg')))
  ));
  if (!everyPrimaryActionHasIcon) {
    throw new Error('One or more primary actions are missing Lucide SVG icons.');
  }

  // Wheel input over the menu must not zoom the canvas behind it.
  const transformBeforeWheel = await page.locator('.canvas-world').evaluate((element) => element.style.transform);
  await page.mouse.move(610, 410);
  await page.mouse.wheel(0, 420);
  await page.waitForTimeout(180);
  const transformAfterWheel = await page.locator('.canvas-world').evaluate((element) => element.style.transform);
  if (transformAfterWheel !== transformBeforeWheel) {
    throw new Error('Pie menu wheel input leaked into canvas zoom.');
  }

  // Template is a focused sub-pie instead of two more primary sectors.
  await menu().getByRole('menuitem', { name: /工作流模板/ }).click();
  if (await menu().getAttribute('data-menu-mode') !== 'templates') {
    throw new Error('Template action did not open the template sub-pie.');
  }
  if (await menu().locator('.canvas-node-pie-menu__desktop .canvas-node-pie-menu__action').count() !== 2) {
    throw new Error('Template sub-pie does not contain exactly two templates.');
  }
  await page.screenshot({ path: resolve(artifactsDir, 'canvas-node-pie-menu-dark.png'), fullPage: true });
  await closeMenu();

  // Shift+A pins the wheel at the last canvas pointer position.
  await page.mouse.move(720, 460);
  await page.keyboard.press('Shift+A');
  await menu().waitFor({ state: 'visible', timeout: 5_000 });
  if (await menu().getAttribute('data-menu-mode') !== 'pinned') {
    throw new Error('Shift+A did not open the pinned node wheel.');
  }
  await closeMenu();

  // F3 opens search, supports aliases, keyboard selection, and contained scrolling.
  await page.keyboard.press('F3');
  await menu().waitFor({ state: 'visible', timeout: 5_000 });
  if (await menu().getAttribute('data-menu-mode') !== 'search') {
    throw new Error('F3 did not open node search.');
  }
  const searchInput = menu().getByRole('textbox', { name: '搜索节点或工作流' }).first();
  await searchInput.fill('机位');
  await menu().getByRole('menuitem', { name: /Shotblock 3D/ }).waitFor({ state: 'visible' });
  await page.keyboard.press('Escape');
  if (await menu().getAttribute('data-menu-mode') !== 'pinned') {
    throw new Error('Escape from search did not return to the pinned wheel.');
  }
  await closeMenu();

  // A directional right-button gesture creates immediately on release.
  const nodeCountBefore = await page.locator('.node-position').count();
  await page.mouse.move(600, 420);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(690, 420, { steps: 4 });
  await page.mouse.up({ button: 'right' });
  await page.waitForFunction((count) => document.querySelectorAll('.node-position').length > count, nodeCountBefore);
  if (await menu().count()) {
    throw new Error('Direct gesture creation left the pie menu open.');
  }

  // Clamping keeps the visual UI on-screen while the insertion point stays at the click origin.
  const edgeInsertionPoint = { x: 90, y: 180 };
  const edgeNodeCountBefore = await page.locator('.node-position').count();
  await page.mouse.dblclick(edgeInsertionPoint.x, edgeInsertionPoint.y);
  await menu().waitFor({ state: 'visible', timeout: 5_000 });
  const edgeBox = await menu().boundingBox();
  if (!edgeBox || edgeBox.x < -1 || edgeBox.y < -1 || edgeBox.x + edgeBox.width > 1441 || edgeBox.y + edgeBox.height > 901) {
    throw new Error(`Edge-clamped menu is outside the viewport: ${JSON.stringify(edgeBox)}`);
  }
  await menu().getByRole('menuitem', { name: /^文本，/ }).click();
  await page.waitForFunction((count) => document.querySelectorAll('.node-position').length > count, edgeNodeCountBefore);
  const edgeInsertedNodeBox = await page.locator('.node-position').nth(edgeNodeCountBefore).boundingBox();
  if (!edgeInsertedNodeBox || Math.abs(edgeInsertedNodeBox.x - edgeInsertionPoint.x) > 80) {
    throw new Error(`Visual clamping changed the node insertion origin: ${JSON.stringify({ edgeInsertionPoint, edgeInsertedNodeBox })}`);
  }

  // Light theme and reduced motion use the same interaction model.
  await page.evaluate(() => localStorage.setItem('dark-ai-canvas-theme-mode-v1', JSON.stringify('light')));
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('.workflow-canvas.theme-light', { timeout: 20_000 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.keyboard.press('Shift+A');
  await menu().waitFor({ state: 'visible', timeout: 5_000 });
  const animationDuration = await menu().locator('.canvas-node-pie-menu__ring').evaluate(
    (element) => getComputedStyle(element).animationDuration,
  );
  if (!['0s', '0.001s'].includes(animationDuration)) {
    throw new Error(`Reduced-motion duration was not minimized: ${animationDuration}`);
  }
  await page.screenshot({ path: resolve(artifactsDir, 'canvas-node-pie-menu-light.png'), fullPage: true });
  await closeMenu();

  // Narrow viewports fall back to a scroll-contained bottom panel.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.keyboard.press('Shift+A');
  await menu().waitFor({ state: 'visible', timeout: 5_000 });
  const mobileDisplay = await menu().locator('.canvas-node-pie-menu__mobile').evaluate(
    (element) => getComputedStyle(element).display,
  );
  const desktopDisplay = await menu().locator('.canvas-node-pie-menu__desktop').evaluate(
    (element) => getComputedStyle(element).display,
  );
  const mobileBox = await menu().locator('.canvas-node-pie-menu__mobile').boundingBox();
  if (mobileDisplay === 'none' || desktopDisplay !== 'none' || !mobileBox || Math.abs(mobileBox.y + mobileBox.height - 844) > 2) {
    throw new Error(`Narrow-screen fallback is invalid: ${JSON.stringify({ mobileDisplay, desktopDisplay, mobileBox })}`);
  }
  await page.screenshot({ path: resolve(artifactsDir, 'canvas-node-pie-menu-mobile.png'), fullPage: true });

  console.log(JSON.stringify({
    ok: true,
    primaryActions: 8,
    directGestureCreatedNode: true,
    clampedWorldInsertionPreserved: true,
    wheelIsolated: true,
    keyboard: ['Shift+A', 'F3', 'Escape'],
    themes: ['dark', 'light'],
    mobileFallback: true,
  }));
} finally {
  await browser.close();
}
