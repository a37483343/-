import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { findBrowser } from './canvas-smoke/smokeBrowser.mjs';

const targetUrl = process.env.IMAGE_SKILL_HEADER_SMOKE_URL || 'http://127.0.0.1:5175/';
const projectId = 'image-skill-header-smoke-project';
const artifactsDir = resolve('artifacts');

function assert(condition, message, details) {
  if (!condition) throw new Error(`${message}${details ? `: ${JSON.stringify(details)}` : ''}`);
}

async function installSeed(page) {
  await page.addInitScript(({ id }) => {
    const now = Date.now();
    localStorage.setItem('dark-ai-projects-v1', JSON.stringify([{
      id,
      name: '生图顶栏验收项目',
      createdAt: now,
      updatedAt: now,
      revision: 0,
    }]));
    localStorage.setItem('dark-ai-current-project-id-v1', JSON.stringify(id));
    localStorage.setItem('dark-ai-current-view-v1', JSON.stringify('canvas'));
    localStorage.setItem('dark-ai-current-screen-v1', JSON.stringify('image'));
  }, { id: projectId });
}

async function openImageWorkspace(page) {
  await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 90_000 });
  const announcement = page.locator('.system-announcement-modal');
  if (await announcement.isVisible().catch(() => false)) {
    await announcement.locator('.system-announcement-close').click();
  }
  await page.locator('[data-testid="image-skill-workbench"]').waitFor({ state: 'visible', timeout: 60_000 });
}

async function headerMetrics(page) {
  return page.evaluate(() => {
    const rect = (selector) => {
      const element = document.querySelector(selector);
      if (!element) return undefined;
      const bounds = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      return {
        left: bounds.left,
        right: bounds.right,
        width: bounds.width,
        height: bounds.height,
        visible: style.display !== 'none' && style.visibility !== 'hidden' && bounds.width > 0 && bounds.height > 0,
      };
    };
    return {
      viewportWidth: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      model: rect('.image-skill-header-model'),
      workspace: rect('[data-testid="return-project-workspace"]'),
      canvas: rect('.image-skill-return-canvas'),
      close: rect('.image-skill-workbench__header-actions .is-icon'),
    };
  });
}

mkdirSync(artifactsDir, { recursive: true });
const browserPath = findBrowser();
assert(browserPath, 'Chrome or Edge was not found');
const browser = await chromium.launch({ executablePath: browserPath, headless: true });

try {
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await installSeed(page);
  await openImageWorkspace(page);

  const desktop = await headerMetrics(page);
  assert(desktop.model?.visible, 'Desktop model selector is not visible', desktop);
  assert(desktop.workspace?.visible, 'Desktop return-to-workspace button is not visible', desktop);
  assert(desktop.canvas?.visible, 'Desktop return-to-canvas button is not visible', desktop);
  assert(desktop.model.right < desktop.workspace.left, 'Model selector was not moved before the return actions', desktop);
  assert(desktop.workspace.right < desktop.canvas.left, 'Return actions are not in the requested order', desktop);
  assert(desktop.scrollWidth <= desktop.viewportWidth + 1, 'Desktop header causes horizontal overflow', desktop);
  await page.screenshot({ path: resolve(artifactsDir, 'workspace-image-header-desktop.png'), fullPage: true });

  await page.locator('[data-testid="return-project-workspace"]').click();
  await page.locator('.project-hub-shell').waitFor({ state: 'visible', timeout: 30_000 });

  await page.evaluate(() => localStorage.setItem('dark-ai-current-screen-v1', JSON.stringify('image')));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('[data-testid="image-skill-workbench"]').waitFor({ state: 'visible', timeout: 60_000 });
  await page.locator('.image-skill-return-canvas').click();
  await page.locator('[data-testid="workflow-canvas"]').waitFor({ state: 'visible', timeout: 30_000 });

  await page.evaluate(() => localStorage.setItem('dark-ai-current-screen-v1', JSON.stringify('image')));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('[data-testid="image-skill-workbench"]').waitFor({ state: 'visible', timeout: 60_000 });
  const mobile = await headerMetrics(page);
  assert(mobile.workspace?.visible && mobile.workspace.width >= 40, 'Mobile workspace return is not reachable', mobile);
  assert(mobile.canvas?.visible && mobile.canvas.width >= 40, 'Mobile canvas return is not reachable', mobile);
  assert(mobile.scrollWidth <= mobile.viewportWidth + 1, 'Mobile header causes horizontal overflow', mobile);
  await page.screenshot({ path: resolve(artifactsDir, 'workspace-image-header-mobile.png'), fullPage: true });

  assert(!pageErrors.length, 'Header verification emitted runtime errors', pageErrors);
  console.log(JSON.stringify({ desktop, mobile }, null, 2));
} finally {
  await browser.close();
}
