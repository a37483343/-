import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { findBrowser } from './canvas-smoke/smokeBrowser.mjs';

const baseUrl = process.env.IMAGE_SKILL_REFERENCE_A_URL || 'http://127.0.0.1:5175/';
const artifactsDir = resolve('artifacts');

function assert(condition, message, details) {
  if (!condition) throw new Error(`${message}${details ? `: ${JSON.stringify(details)}` : ''}`);
}

async function seedWorkspace(page) {
  await page.addInitScript(() => {
    const id = 'reference-a-demo-project';
    const now = Date.now();
    localStorage.setItem('dark-ai-projects-v1', JSON.stringify([{ id, name: 'Reference A Demo', createdAt: now, updatedAt: now, revision: 0 }]));
    localStorage.setItem('dark-ai-current-project-id-v1', JSON.stringify(id));
    localStorage.setItem('dark-ai-current-view-v1', JSON.stringify('canvas'));
    localStorage.setItem('dark-ai-current-screen-v1', JSON.stringify('image'));
  });
}

async function dismissAnnouncement(page) {
  const announcement = page.locator('.system-announcement-modal');
  if (await announcement.isVisible().catch(() => false)) {
    await announcement.locator('.system-announcement-close').click();
  }
}

mkdirSync(artifactsDir, { recursive: true });
const browserPath = findBrowser();
assert(browserPath, 'Chrome or Edge was not found');
const browser = await chromium.launch({ executablePath: browserPath, headless: true });

try {
  const context = await browser.newContext({ viewport: { width: 1672, height: 941 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await seedWorkspace(page);
  await page.goto(`${baseUrl}?imageSkillDemo=reference-a`, { waitUntil: 'domcontentloaded', timeout: 90_000 });
  await dismissAnnouncement(page);
  const demo = page.locator('[data-testid="image-skill-reference-a-demo"]');
  await demo.waitFor({ state: 'visible', timeout: 60_000 });

  const metrics = await page.evaluate(() => {
    const form = document.querySelector('.image-skill-reference-a-form')?.getBoundingClientRect();
    const results = document.querySelector('.image-skill-reference-a-results')?.getBoundingClientRect();
    return {
      viewportWidth: innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      form: form ? { left: form.left, right: form.right, width: form.width } : undefined,
      results: results ? { left: results.left, right: results.right, width: results.width } : undefined,
    };
  });
  assert(metrics.form && metrics.results, 'Reference A columns are missing', metrics);
  assert(metrics.form.right <= metrics.results.left + 1, 'Reference A columns overlap', metrics);
  assert(metrics.scrollWidth <= metrics.viewportWidth + 1, 'Reference A demo overflows horizontally', metrics);
  assert(await page.locator('.image-skill-reference-a-current-batch__grid .image-skill-reference-a-result').count() === 8, 'Current batch must contain eight demo results');
  assert(await page.locator('.image-skill-reference-a-history__grid > article').count() === 3, 'History must contain three demo batches');
  await page.screenshot({ path: resolve(artifactsDir, 'image-skill-reference-a-demo.png'), fullPage: true });

  const skillSelector = page.locator('.image-skill-current-selector');
  await skillSelector.click();
  const commandPalette = page.locator('[data-testid="image-skill-command-palette"]');
  await commandPalette.waitFor({ state: 'visible' });
  await commandPalette.locator('[data-skill-id="product-scene"] .image-skill-command__option-main').click();
  assert((await skillSelector.textContent())?.includes('电影级写实风格 Skill'), 'Browsing a Skill must not mutate the applied Skill');
  assert(await commandPalette.locator('[data-testid="apply-image-skill"]').isEnabled(), 'Pending Skill must require an explicit apply action');
  await page.screenshot({ path: resolve(artifactsDir, 'image-skill-command-palette.png'), fullPage: true });
  await commandPalette.locator('[data-testid="apply-image-skill"]').click();
  assert((await skillSelector.textContent())?.includes('商品场景图'), 'Applying a Skill must update the current Skill');

  await page.keyboard.press('Control+K');
  await commandPalette.waitFor({ state: 'visible' });
  await page.keyboard.press('Escape');
  await commandPalette.waitFor({ state: 'hidden' });

  await page.goto(`${baseUrl}?imageSkillDemo=reference-a&imageSkillQA=1`, { waitUntil: 'domcontentloaded', timeout: 90_000 });
  await dismissAnnouncement(page);
  await page.locator('.image-skill-reference-a-demo__qa-overlay').waitFor({ state: 'visible', timeout: 60_000 });
  await page.screenshot({ path: resolve(artifactsDir, 'image-skill-reference-a-demo-qa.png'), fullPage: true });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('[data-testid="image-skill-reference-a-demo"]').waitFor({ state: 'visible', timeout: 60_000 });
  const mobileScrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  assert(mobileScrollWidth <= 391, 'Reference A mobile demo overflows horizontally', { mobileScrollWidth });
  await page.locator('.image-skill-current-selector').click();
  await page.locator('[data-testid="image-skill-command-palette"]').waitFor({ state: 'visible' });
  const mobilePaletteMetrics = await page.locator('[data-testid="image-skill-command-palette"]').evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, width: rect.width, height: rect.height };
  });
  assert(mobilePaletteMetrics.left >= -1 && mobilePaletteMetrics.right <= 391, 'Mobile command palette must stay inside the viewport', mobilePaletteMetrics);
  await page.screenshot({ path: resolve(artifactsDir, 'image-skill-command-palette-mobile.png'), fullPage: true });

  await page.setViewportSize({ width: 375, height: 812 });
  const narrowMetrics = await page.locator('[data-testid="image-skill-command-palette"]').evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return { scrollWidth: document.documentElement.scrollWidth, left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
  });
  assert(narrowMetrics.scrollWidth <= 376 && narrowMetrics.left >= -1 && narrowMetrics.right <= 376, '375px command palette overflows horizontally', narrowMetrics);

  await page.setViewportSize({ width: 844, height: 390 });
  const landscapeMetrics = await page.locator('[data-testid="image-skill-command-palette"]').evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return { scrollWidth: document.documentElement.scrollWidth, left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
  });
  assert(landscapeMetrics.scrollWidth <= 845 && landscapeMetrics.top >= -1 && landscapeMetrics.bottom <= 391, 'Landscape command palette must stay inside the viewport', landscapeMetrics);
  assert(!pageErrors.length, 'Reference A demo emitted runtime errors', pageErrors);
  console.log(JSON.stringify({ metrics, mobileScrollWidth, mobilePaletteMetrics, narrowMetrics, landscapeMetrics, results: 8, historyBatches: 3 }, null, 2));
} finally {
  await browser.close();
}
