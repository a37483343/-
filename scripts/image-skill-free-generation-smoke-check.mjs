import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { findBrowser } from './canvas-smoke/smokeBrowser.mjs';

const targetUrl = process.env.IMAGE_SKILL_FREE_GENERATION_URL || 'http://127.0.0.1:5175/';
const projectId = 'image-skill-free-generation-smoke-project';
const artifactsDir = resolve('artifacts');

function assert(condition, message, details) {
  if (!condition) throw new Error(message + (details ? ': ' + JSON.stringify(details) : ''));
}

async function installSeed(page) {
  await page.addInitScript(({ id }) => {
    const now = Date.now();
    localStorage.setItem('dark-ai-projects-v1', JSON.stringify([{
      id,
      name: 'Free generation smoke project',
      createdAt: now,
      updatedAt: now,
      revision: 0,
    }]));
    localStorage.setItem('dark-ai-current-project-id-v1', JSON.stringify(id));
    localStorage.setItem('dark-ai-current-view-v1', JSON.stringify('canvas'));
    localStorage.setItem('dark-ai-current-screen-v1', JSON.stringify('image'));
  }, { id: projectId });
}

async function openWorkspace(page) {
  await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 90_000 });
  const announcement = page.locator('.system-announcement-modal');
  if (await announcement.isVisible().catch(() => false)) {
    await announcement.locator('.system-announcement-close').click();
  }
  await page.locator('[data-testid="image-skill-workbench"]').waitFor({ state: 'visible', timeout: 60_000 });
}

mkdirSync(artifactsDir, { recursive: true });
const browserPath = findBrowser();
assert(browserPath, 'Chrome or Edge was not found');
const browser = await chromium.launch({ executablePath: browserPath, headless: true });

try {
  const context = await browser.newContext({ viewport: { width: 1680, height: 947 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await installSeed(page);
  await openWorkspace(page);

  const freeEntry = page.locator('.image-skill-navigation__idea-entry');
  await freeEntry.click();
  assert(await freeEntry.getAttribute('aria-pressed') === 'true', 'Free generation entry did not activate');

  const assistant = page.locator('.image-skill-conversation-panel');
  assert(await assistant.locator('header select').count() === 0, 'Free generation must not show a fixed plan-count selector');
  const input = assistant.locator('textarea');
  await input.fill('Clean studio product hero image\n\nWarm home lifestyle scene');
  await assistant.locator('.image-skill-conversation-panel__send').click();

  const cards = page.locator('.image-skill-plan-card');
  await page.waitForFunction(() => document.querySelectorAll('.image-skill-plan-card').length === 2, undefined, { timeout: 20_000 });
  assert(await cards.count() === 2, 'Two prompt groups did not create two free tasks');
  assert(await page.locator('.image-skill-plan-card.is-selected').count() === 2, 'Free tasks must be selected for concurrent generation by default');
  assert((await page.locator('.image-skill-plan-board__header strong').textContent())?.includes('\u81ea\u7531\u4efb\u52a1'), 'Free task board heading is missing');

  await input.fill('Outdoor campaign image with stronger sunlight');
  await assistant.locator('.image-skill-conversation-panel__send').click();
  await page.waitForFunction(() => document.querySelectorAll('.image-skill-plan-card').length === 3, undefined, { timeout: 20_000 });
  assert(await page.locator('.image-skill-plan-card.is-selected').count() === 3, 'Follow-up prompt was not appended as a selected task');
  await page.screenshot({ path: resolve(artifactsDir, 'image-skill-free-generation-desktop.png') });

  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('[data-testid="image-skill-workbench"]').waitFor({ state: 'visible', timeout: 60_000 });
  assert(await page.locator('.image-skill-navigation__idea-entry').getAttribute('aria-pressed') === 'true', 'Free generation selection was not restored');
  assert(await page.locator('.image-skill-plan-card').count() === 3, 'Free tasks were not restored after reload');
  assert(await page.locator('.image-skill-plan-card.is-selected').count() === 3, 'Free task selections were not restored after reload');
  assert(!pageErrors.length, 'Free generation emitted runtime errors', pageErrors);
  console.log(JSON.stringify({ cards: 3, selected: 3, messages: await page.locator('.image-skill-conversation-message').count() }, null, 2));
} finally {
  await browser.close();
}
