import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { findBrowser } from './canvas-smoke/smokeBrowser.mjs';

const targetUrl = process.env.IMAGE_SKILL_SEQUENCE_URL || 'http://127.0.0.1:5175/';
const artifactsDir = resolve('artifacts');

function assert(condition, message, details) {
  if (!condition) throw new Error(message + (details ? ': ' + JSON.stringify(details) : ''));
}

mkdirSync(artifactsDir, { recursive: true });
const browserPath = findBrowser();
assert(browserPath, 'Chrome or Edge was not found');
const browser = await chromium.launch({ executablePath: browserPath, headless: true });

try {
  const context = await browser.newContext({ viewport: { width: 1680, height: 947 } });
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.addInitScript(() => {
    const now = Date.now();
    const id = 'image-skill-sequence-count-smoke';
    localStorage.setItem('dark-ai-projects-v1', JSON.stringify([{
      id,
      name: 'Ten screen sequence smoke project',
      createdAt: now,
      updatedAt: now,
      revision: 0,
    }]));
    localStorage.setItem('dark-ai-current-project-id-v1', JSON.stringify(id));
    localStorage.setItem('dark-ai-current-view-v1', JSON.stringify('canvas'));
    localStorage.setItem('dark-ai-current-screen-v1', JSON.stringify('image'));
  });

  await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 90_000 });
  const announcement = page.locator('.system-announcement-modal');
  if (await announcement.isVisible().catch(() => false)) {
    await announcement.locator('.system-announcement-close').click();
  }
  await page.getByTestId('image-skill-workbench').waitFor({ state: 'visible', timeout: 60_000 });

  const assistant = page.locator('.image-skill-conversation-panel');
  await assistant.locator('textarea').fill('请为这个商品制作10屏 Amazon 详情页，每屏是一个独立画面。');
  await assistant.locator('.image-skill-conversation-panel__send').click();

  const cards = page.locator('.image-skill-plan-card');
  await page.waitForFunction(() => document.querySelectorAll('.image-skill-plan-card').length === 10);
  assert(await cards.count() === 10, 'Ten-screen task did not create ten plan cards');
  assert(await page.locator('.image-skill-plan-card.is-selected').count() === 10, 'Sequence plans were not selected by default');

  const planHeader = (await page.locator('.image-skill-plan-board__header').innerText()).replace(/\s+/g, ' ');
  assert(planHeader.includes('页面方案'), 'Sequence plan board did not use the page-plan label', planHeader);
  assert(planHeader.includes('已识别 10屏'), 'Resolved ten-screen count is not visible', planHeader);

  const countSelect = assistant.locator('select');
  assert(await countSelect.inputValue() === 'auto', 'Plan count did not stay in automatic mode');
  assert((await countSelect.locator('option:checked').textContent())?.includes('自动 · 10屏'), 'Automatic count label is incorrect');

  const generateLabel = (await page.getByTestId('run-image-skill').innerText()).replace(/\s+/g, ' ');
  assert(generateLabel.includes('生成完整 10屏'), 'Generate action does not describe the complete sequence', generateLabel);
  assert(generateLabel.includes('10 张图片'), 'Sequence task should generate one image per screen', generateLabel);
  assert(generateLabel.includes('80 算力'), 'Sequence compute-credit estimate is incorrect', generateLabel);
  assert((await page.getByTestId('compute-credit-balance').textContent())?.trim() === '99,991', 'Assistant compute credits were not deducted');

  const layout = await page.evaluate(() => ({
    width: window.innerWidth,
    documentWidth: document.documentElement.scrollWidth,
    cards: document.querySelectorAll('.image-skill-plan-card').length,
  }));
  assert(layout.documentWidth <= layout.width + 1, 'Sequence layout has horizontal overflow', layout);
  await page.screenshot({ path: resolve(artifactsDir, 'image-skill-sequence-10.png') });
  assert(!pageErrors.length, 'Sequence page emitted runtime errors', pageErrors);
  console.log(JSON.stringify({ ...layout, selected: 10, countMode: 'auto', credits: 80 }, null, 2));
} finally {
  await browser.close();
}
