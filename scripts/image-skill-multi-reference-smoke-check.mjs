import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { findBrowser } from './canvas-smoke/smokeBrowser.mjs';

const targetUrl = process.env.IMAGE_SKILL_MULTI_REFERENCE_URL || 'http://127.0.0.1:5175/';
const screenshotPath = resolve('artifacts/image-skill-multi-reference-gallery.png');
const galleryScreenshotPath = resolve('artifacts/image-skill-multi-reference-gallery-detail.png');
const projectId = 'image-skill-multi-reference-smoke';

function assert(condition, message, details) {
  if (!condition) throw new Error(`${message}${details ? `: ${JSON.stringify(details)}` : ''}`);
}

function referenceSvg(label, background, foreground) {
  return Buffer.from(`
    <svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" viewBox="0 0 240 240">
      <rect width="240" height="240" fill="${background}"/>
      <circle cx="120" cy="96" r="58" fill="${foreground}" opacity="0.92"/>
      <rect x="56" y="160" width="128" height="32" rx="8" fill="${foreground}" opacity="0.7"/>
      <text x="120" y="112" text-anchor="middle" font-family="Arial" font-size="50" font-weight="700" fill="${background}">${label}</text>
    </svg>
  `);
}

mkdirSync(resolve('artifacts'), { recursive: true });
const browserPath = findBrowser();
assert(browserPath, 'Chrome or Edge was not found');
const browser = await chromium.launch({ executablePath: browserPath, headless: true });

try {
  const context = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.route('**/api/account/summary', (route) => route.fulfill({
    contentType: 'application/json',
    body: JSON.stringify({ user: { role: 'admin' }, membership: { active: true } }),
  }));

  await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 45_000 });
  await page.evaluate(async ({ seededProjectId }) => {
    const registry = await import('/src/canvas/imageSkills/imageSkillRegistry.ts');
    const now = new Date().toISOString();
    const skill = registry.resolveImageSkill('free-generate');
    const imageSkill = registry.createDefaultImageSkillConfig(skill.id, '');
    const node = {
      id: 'image-skill-multi-reference-node',
      type: 'model-call',
      title: 'Multi reference smoke check',
      prompt: '',
      position: { x: 120, y: 120 },
      size: { width: 620, height: 430 },
      status: 'idle',
      generationConfig: {
        mode: 'image',
        providerId: 'multi-reference-provider',
        model: 'gpt-image-2',
        aspectRatio: '1:1',
        imageSize: '1K',
        count: 1,
        strength: 0.8,
        imageSkill,
      },
      createdAt: now,
      updatedAt: now,
    };
    const provider = {
      id: 'multi-reference-provider',
      label: 'Multi reference provider',
      type: 'openai',
      baseUrl: 'https://example.invalid/v1',
      apiKey: 'smoke-key',
      model: 'gpt-image-2',
      modelList: ['gpt-image-2'],
    };

    localStorage.setItem('dark-ai-projects-v1', JSON.stringify([{
      id: seededProjectId,
      name: 'Multi reference smoke check',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      revision: 0,
    }]));
    localStorage.setItem('dark-ai-current-project-id-v1', JSON.stringify(seededProjectId));
    localStorage.setItem('dark-ai-current-view-v1', JSON.stringify('image'));
    localStorage.setItem('dark-ai-current-screen-v1', JSON.stringify('image'));
    localStorage.setItem(`dark-ai-director-workflow-v2:${seededProjectId}`, JSON.stringify({
      viewport: { x: 0, y: 0, zoom: 1 },
      logs: [],
      canvasNodes: [node],
      canvasEdges: [],
      imageProviders: [provider],
      activeImageProviderId: provider.id,
      selectedCanvasNodeId: node.id,
      selectedCanvasNodeIds: [node.id],
      canvasPrefs: {},
    }));
  }, { seededProjectId: projectId });

  await page.reload({ waitUntil: 'networkidle', timeout: 45_000 });
  const announcementDismiss = page.locator('.system-announcement-modal .primary-button').first();
  await announcementDismiss.waitFor({ state: 'visible', timeout: 2_000 }).catch(() => undefined);
  if (await announcementDismiss.count()) await announcementDismiss.click({ force: true });

  const workbench = page.locator('[data-testid="image-skill-workbench"]');
  await workbench.waitFor({ state: 'visible', timeout: 30_000 });
  const fileInput = workbench.locator('input[type="file"][multiple]').first();
  assert(await fileInput.count() === 1, 'Expected one multi-file reference input');
  await fileInput.setInputFiles([
    {
      name: 'product-primary.svg',
      mimeType: 'image/svg+xml',
      buffer: referenceSvg('A', '#f4f7ef', '#33443a'),
    },
    {
      name: 'product-detail.svg',
      mimeType: 'image/svg+xml',
      buffer: referenceSvg('B', '#172019', '#c2f64f'),
    },
  ]);

  const gallery = workbench.locator('.image-skill-reference-gallery');
  await gallery.waitFor({ state: 'visible', timeout: 10_000 });
  const items = gallery.locator('.image-skill-reference-gallery__item');
  await items.first().waitFor({ state: 'visible', timeout: 10_000 });
  assert(await items.count() === 2, 'Multi-file upload did not retain both files', {
    count: await items.count(),
  });
  assert(await items.filter({ has: page.locator('.image-skill-reference-gallery__role', { hasText: '主参考' }) }).count() === 1,
    'Exactly one image must be the primary reference');

  const promotedPreviewSource = await items.nth(1).locator('img').getAttribute('src');
  await items.nth(1).locator('.is-set-primary').click();
  await page.waitForFunction((expectedSource) => {
    const galleryItems = [...document.querySelectorAll('.image-skill-reference-gallery__item')];
    const firstImage = galleryItems[0]?.querySelector('img');
    return galleryItems.length === 2
      && galleryItems[0]?.classList.contains('is-primary')
      && firstImage?.getAttribute('src') === expectedSource;
  }, promotedPreviewSource);

  await page.screenshot({ path: screenshotPath, fullPage: true });
  await gallery.screenshot({ path: galleryScreenshotPath });
  await page.reload({ waitUntil: 'networkidle', timeout: 45_000 });
  await page.locator('[data-testid="image-skill-workbench"]').waitFor({ state: 'visible', timeout: 30_000 });
  const persistedItems = page.locator('.image-skill-reference-gallery__item');
  await persistedItems.first().waitFor({ state: 'visible', timeout: 10_000 });
  assert(await persistedItems.count() === 2, 'References were not preserved after reload', {
    count: await persistedItems.count(),
  });
  assert(pageErrors.length === 0, 'Page errors occurred', pageErrors);

  console.log(JSON.stringify({
    screenshotPath,
    galleryScreenshotPath,
    itemCount: await persistedItems.count(),
    primaryIndexAfterReload: await persistedItems.evaluateAll((elements) => (
      elements.findIndex((element) => element.classList.contains('is-primary'))
    )),
    pageErrors,
  }, null, 2));
} finally {
  await browser.close();
}
