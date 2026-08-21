import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { findBrowser } from './canvas-smoke/smokeBrowser.mjs';

const targetUrl = process.env.IMAGE_OPERATIONS_IMAGE_EDIT_URL || 'http://127.0.0.1:5175/';
const workbenchScreenshotPath = resolve('artifacts/image-operations-image-edit-entry.png');
const editorScreenshotPath = resolve('artifacts/image-operations-image-edit-workspace.png');
const mobileWorkbenchScreenshotPath = resolve('artifacts/image-operations-image-edit-entry-mobile.png');
const mobileEditorScreenshotPath = resolve('artifacts/image-operations-image-edit-workspace-mobile.png');
const projectId = 'image-operations-image-edit-smoke';
const sourceAssetId = 'image-operations-image-edit-source';

function assert(condition, message, details) {
  if (!condition) throw new Error(`${message}${details ? `: ${JSON.stringify(details)}` : ''}`);
}

function svgDataUrl(svg) {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const sourceUrl = svgDataUrl(`
  <svg xmlns="http://www.w3.org/2000/svg" width="900" height="1200" viewBox="0 0 900 1200">
    <rect width="900" height="1200" fill="#f0eee8"/>
    <rect x="70" y="70" width="760" height="1060" rx="28" fill="#fafafa"/>
    <circle cx="450" cy="420" r="230" fill="#d8e57c"/>
    <rect x="318" y="255" width="264" height="430" rx="64" fill="#191c19"/>
    <rect x="350" y="310" width="200" height="250" rx="18" fill="#d7fa50"/>
    <text x="450" y="430" fill="#10140e" text-anchor="middle" font-family="Arial" font-size="42" font-weight="700">EDIT</text>
    <text x="450" y="820" fill="#171b17" text-anchor="middle" font-family="Arial" font-size="64" font-weight="700">OPERATIONS</text>
    <text x="450" y="885" fill="#536056" text-anchor="middle" font-family="Arial" font-size="28">IMAGE RESULT</text>
  </svg>`);

mkdirSync(resolve('artifacts'), { recursive: true });
const browserPath = findBrowser();
assert(browserPath, 'Chrome or Edge was not found for operations image-edit smoke testing');
const browser = await chromium.launch({ executablePath: browserPath, headless: true });

try {
  const context = await browser.newContext({ viewport: { width: 1600, height: 980 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const pageErrors = [];
  const consoleErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  await page.route('**/api/account/summary', (route) => route.fulfill({
    contentType: 'application/json',
    body: JSON.stringify({ user: { role: 'admin' }, membership: { active: true } }),
  }));

  await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 45_000 });
  await page.evaluate(async ({ seededProjectId, assetId, assetUrl }) => {
    const registry = await import('/src/canvas/imageSkills/imageSkillRegistry.ts');
    const contract = await import('/src/canvas/imageSkills/imageSkillExecutionContract.ts');
    const assets = await import('/src/utils/assetRepository.ts');
    const now = new Date().toISOString();
    const skill = registry.resolveImageSkill('free-generate');
    const brief = '生成一张运营商品主视觉';
    const variant = {
      id: 'plan-1',
      title: '品牌全身主视觉',
      description: '运营图片编辑验收',
      prompt: brief,
      selected: true,
    };
    const unsignedDraft = {
      ...registry.createDefaultImageSkillConfig(skill.id, brief),
      skillVersion: skill.version,
      contextSignature: registry.imageSkillContextSignature(skill),
      brief,
      outputSpec: { mode: 'single', unitLabel: '张', count: 1, countSource: 'user' },
      desiredPromptCount: 1,
      desiredPromptCountMode: 'manual',
      promptVariants: [variant],
    };
    const imageSkill = {
      ...unsignedDraft,
      promptPlanSignature: contract.imageSkillPlanSignature(skill, unsignedDraft, []),
    };
    const result = {
      id: 'result-1',
      assetId,
      providerLabel: '平台创作算力',
      model: 'gpt-image-2',
      prompt: brief,
      aspectRatio: '3:4',
      imageSize: '2K',
      createdAt: now,
      status: 'success',
      promptVariantId: variant.id,
      promptVariantTitle: variant.title,
    };
    const operationsNode = {
      id: 'image-operations-node',
      type: 'model-call',
      title: '运营生图任务',
      prompt: brief,
      position: { x: 120, y: 120 },
      size: { width: 620, height: 430 },
      assetId,
      outputAssetIds: [assetId],
      generationHistory: [result],
      workspaceRole: 'image-operations',
      status: 'success',
      generationConfig: {
        mode: 'image', providerId: 'platform-managed-image', model: 'gpt-image-2', aspectRatio: '3:4', imageSize: '2K',
        count: 1, strength: 0.8, imageSkill,
      },
      createdAt: now,
      updatedAt: now,
    };
    const imageProvider = {
      id: 'platform-managed-image',
      label: '平台创作算力',
      type: 'openai',
      baseUrl: '/api/managed/v1',
      apiKey: 'managed-by-platform',
      model: 'gpt-image-2',
      modelList: ['gpt-image-2'],
      capabilities: { referenceImages: true, imageEditing: true },
      status: 'success',
    };

    localStorage.setItem('dark-ai-projects-v1', JSON.stringify([{
      id: seededProjectId, name: '运营图片编辑验收', createdAt: Date.now(), updatedAt: Date.now(), revision: 0,
    }]));
    localStorage.setItem('dark-ai-current-project-id-v1', JSON.stringify(seededProjectId));
    localStorage.setItem('dark-ai-current-view-v1', JSON.stringify('image'));
    localStorage.setItem('dark-ai-current-screen-v1', JSON.stringify('image'));
    localStorage.setItem(`dark-ai-director-workflow-v2:${seededProjectId}`, JSON.stringify({
      viewport: { x: 0, y: 0, zoom: 1 }, logs: [], canvasNodes: [operationsNode], canvasEdges: [],
      imageProviders: [imageProvider], selectedCanvasNodeIds: [operationsNode.id], canvasPrefs: {},
    }));
    await assets.saveImageAsset({
      id: assetId,
      name: 'operations-image-edit-source.svg',
      mimeType: 'image/svg+xml',
      dataUrl: assetUrl,
      previewDataUrl: assetUrl,
      thumbnailDataUrl: assetUrl,
      width: 900,
      height: 1200,
      previewWidth: 900,
      previewHeight: 1200,
      thumbnailWidth: 225,
      thumbnailHeight: 300,
      createdAt: now,
      previewGeneratedAt: now,
      thumbnailGeneratedAt: now,
      thumbnailMimeType: 'image/svg+xml',
    });
  }, { seededProjectId: projectId, assetId: sourceAssetId, assetUrl: sourceUrl });

  await page.reload({ waitUntil: 'networkidle', timeout: 45_000 });
  const announcementDismiss = page.locator('.system-announcement-modal .primary-button').first();
  await announcementDismiss.waitFor({ state: 'visible', timeout: 2_000 }).catch(() => undefined);
  if (await announcementDismiss.count()) await announcementDismiss.click({ force: true });

  const workbench = page.locator('[data-testid="image-skill-workbench"]');
  await workbench.waitFor({ state: 'visible', timeout: 30_000 });
  const editButton = page.getByRole('button', { name: '图片编辑', exact: true }).first();
  await editButton.waitFor({ state: 'visible', timeout: 15_000 });
  await editButton.scrollIntoViewIfNeeded();
  const workbenchScreenshot = await page.screenshot({ fullPage: false });

  await editButton.click();
  const editor = page.locator('[data-testid="image-edit-workspace"]');
  await editor.waitFor({ state: 'visible', timeout: 20_000 });
  const editorText = await editor.innerText();
  assert(editorText.includes('图片编辑') || editorText.includes('图片精修'), 'The shared image editor did not open', { editorText: editorText.slice(0, 300) });
  assert(editorText.includes('1 个可见图层'), 'The clicked result was not loaded as one editable source layer', { editorText: editorText.slice(0, 500) });
  await page.waitForTimeout(1000);
  assert(await editor.count() === 1, 'The image editor closed unexpectedly after initialization');
  const editorScreenshot = await page.screenshot({ fullPage: false });
  await editor.locator('[data-testid="image-edit-workspace-close"]').click();
  await editor.waitFor({ state: 'detached', timeout: 10_000 });
  await workbench.waitFor({ state: 'visible', timeout: 10_000 });

  await page.setViewportSize({ width: 390, height: 844 });
  const mobileEditButton = page.getByRole('button', { name: '图片编辑', exact: true }).first();
  await mobileEditButton.scrollIntoViewIfNeeded();
  const mobileWorkbenchScreenshot = await page.screenshot({ fullPage: false });
  await mobileEditButton.click();
  await editor.waitFor({ state: 'visible', timeout: 20_000 });
  const mobileEditorText = await editor.innerText();
  assert(mobileEditorText.includes('1 个可见图层'), 'Mobile editor did not keep the selected source layer');
  const mobileCloseButton = editor.locator('[data-testid="image-edit-workspace-close"]');
  await mobileCloseButton.waitFor({ state: 'visible', timeout: 10_000 });
  const mobileLayout = await editor.evaluate((element) => ({
    clientWidth: element.clientWidth,
    scrollWidth: element.scrollWidth,
  }));
  const mobileCloseBox = await mobileCloseButton.boundingBox();
  assert(mobileLayout.scrollWidth <= mobileLayout.clientWidth, 'Mobile editor has horizontal page overflow', mobileLayout);
  assert(mobileCloseBox && mobileCloseBox.x + mobileCloseBox.width <= 390, 'Mobile close button is clipped', mobileCloseBox);
  const mobileEditorScreenshot = await page.screenshot({ fullPage: false });
  await mobileCloseButton.click();
  await editor.waitFor({ state: 'detached', timeout: 10_000 });

  assert(pageErrors.length === 0, 'Page errors occurred during image-edit smoke test', pageErrors);
  assert(consoleErrors.length === 0, 'Console errors occurred during image-edit smoke test', consoleErrors);
  writeFileSync(workbenchScreenshotPath, workbenchScreenshot);
  writeFileSync(editorScreenshotPath, editorScreenshot);
  writeFileSync(mobileWorkbenchScreenshotPath, mobileWorkbenchScreenshot);
  writeFileSync(mobileEditorScreenshotPath, mobileEditorScreenshot);

  console.log(JSON.stringify({
    ok: true,
    entry: workbenchScreenshotPath,
    workspace: editorScreenshotPath,
    mobileEntry: mobileWorkbenchScreenshotPath,
    mobileWorkspace: mobileEditorScreenshotPath,
  }, null, 2));
} finally {
  await browser.close();
}
