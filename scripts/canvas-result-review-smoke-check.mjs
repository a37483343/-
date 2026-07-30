import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';

const url = process.env.CANVAS_RESULT_REVIEW_URL || 'http://127.0.0.1:5175/';
const themeMode = process.env.CANVAS_RESULT_REVIEW_THEME === 'light' ? 'light' : 'dark';
const screenshotPath = resolve(
  process.cwd(),
  process.env.CANVAS_RESULT_REVIEW_SCREENSHOT || 'artifacts/canvas-node-result-review.png',
);
const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const projectId = 'canvas-result-review-project';
const now = new Date().toISOString();

function imageSvg(accent, offset = 0) {
  return `
    <svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800" viewBox="0 0 1200 800">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
          <stop stop-color="#171d1b"/><stop offset="1" stop-color="#080b0a"/>
        </linearGradient>
        <linearGradient id="metal" x1="0" x2="1">
          <stop stop-color="#222b27"/><stop offset=".5" stop-color="${accent}"/><stop offset="1" stop-color="#121715"/>
        </linearGradient>
      </defs>
      <rect width="1200" height="800" fill="url(#bg)"/>
      <rect x="48" y="42" width="1104" height="716" rx="20" fill="#d7ddd9"/>
      <g transform="translate(${offset} 0)" fill="url(#metal)" stroke="#303a35" stroke-width="6">
        <path d="M210 186 h120 l38 80 -28 300 -76 86 -76 -86 -28 -300z"/>
        <path d="M450 150 h120 l34 92 -18 382 h-152 l-18 -382z"/>
        <path d="M690 174 h120 l24 98 -42 344 h-84 l-42 -344z"/>
        <path d="M910 158 h112 l36 92 -34 364 h-116 l-34 -364z"/>
      </g>
      <g fill="#1b221f"><rect x="840" y="64" width="280" height="92" rx="10"/><rect x="840" y="176" width="280" height="128" rx="10"/><rect x="840" y="326" width="280" height="128" rx="10"/><rect x="840" y="476" width="280" height="210" rx="10"/></g>
      <rect x="90" y="680" width="690" height="38" rx="8" fill="#222a27"/>
    </svg>`;
}

function dataUrl(svg) {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const referenceDataUrl = dataUrl(imageSvg('#66706b', -16));
const previousResultDataUrl = dataUrl(imageSvg('#6f8175', -4));
const resultDataUrl = dataUrl(imageSvg('#819b84', 12));
const nodes = [
  {
    id: 'review-reference',
    type: 'image',
    title: '参考图',
    position: { x: 90, y: 250 },
    size: { width: 360, height: 240 },
    assetId: 'review-reference-asset',
    outputAssetIds: ['review-reference-asset'],
    imagePreviewMode: 'thumbnail',
    displayAspectRatio: '3:2',
    status: 'success',
    createdAt: now,
    updatedAt: now,
  },
  {
    id: 'review-generator',
    type: 'model-call',
    title: '角色设定图生成',
    position: { x: 540, y: 190 },
    size: { width: 560, height: 520 },
    prompt: '保持角色装甲轮廓，强化材质与细节',
    referencedAssetIds: ['review-reference-asset'],
    outputAssetIds: ['review-result-asset'],
    imagePreviewMode: 'thumbnail',
    generationConfig: {
      mode: 'image',
      providerId: 'Gemini',
      model: 'gemini-3.1-flash-image-preview',
      aspectRatio: '3:2',
      imageSize: '2K',
      count: 1,
      strength: 85,
    },
    generationHistory: [
      {
        id: 'review-history-previous',
        assetId: 'review-previous-result-asset',
        mediaType: 'image',
        referenceAssetIds: ['review-reference-asset'],
        providerLabel: 'Gemini',
        model: 'gemini-3.1-flash-image-preview',
        prompt: '保持角色装甲轮廓，尝试更克制的材质',
        aspectRatio: '3:2',
        imageSize: '2K',
        createdAt: new Date(Date.parse(now) - 60_000).toISOString(),
        status: 'success',
      },
      {
        id: 'review-history-current',
        assetId: 'review-result-asset',
        mediaType: 'image',
        referenceAssetIds: ['review-reference-asset'],
        providerLabel: 'Gemini',
        model: 'gemini-3.1-flash-image-preview',
        prompt: '保持角色装甲轮廓，强化材质与细节',
        aspectRatio: '3:2',
        imageSize: '2K',
        createdAt: now,
        status: 'success',
      },
    ],
    status: 'success',
    createdAt: now,
    updatedAt: now,
  },
];
const edges = [{
  id: 'review-edge-reference',
  fromNodeId: 'review-reference',
  fromHandle: 'right',
  fromPortId: 'image',
  toNodeId: 'review-generator',
  toHandle: 'reference-1',
  toPortId: 'references',
  type: 'reference',
}];

mkdirSync(resolve(process.cwd(), 'artifacts'), { recursive: true });
const browser = await chromium.launch({ executablePath: chromePath, headless: true });
const page = await browser.newPage({ viewport: { width: 1500, height: 940 }, deviceScaleFactor: 1 });
const pageErrors = [];
page.on('pageerror', (error) => pageErrors.push(error.message));

await page.goto(url, { waitUntil: 'domcontentloaded' });
await page.evaluate(async ({ projectIdValue, nodesValue, edgesValue, nowValue, referenceUrl, previousResultUrl, resultUrl, themeModeValue }) => {
  localStorage.setItem('dark-ai-projects-v1', JSON.stringify([{
    id: projectIdValue,
    name: 'Result Review Smoke Project',
    createdAt: Date.now(),
    updatedAt: Date.now(),
  }]));
  localStorage.setItem('dark-ai-current-project-id-v1', JSON.stringify(projectIdValue));
  localStorage.setItem('dark-ai-current-view-v1', JSON.stringify('canvas'));
  localStorage.setItem('dark-ai-current-screen-v1', JSON.stringify('canvas'));
  localStorage.setItem('dark-ai-canvas-theme-mode-v1', JSON.stringify(themeModeValue));
  localStorage.setItem(`dark-ai-director-workflow-v2:${projectIdValue}`, JSON.stringify({
    viewport: { x: 80, y: 80, zoom: 0.86 },
    logs: [],
    canvasNodes: nodesValue,
    canvasEdges: edgesValue,
    imageProviders: [],
    selectedCanvasNodeIds: [],
    canvasPrefs: { compactTopbar: false, reduceTransparency: false, showMinimap: false },
  }));

  await new Promise((resolvePromise, rejectPromise) => {
    const request = indexedDB.open('dark-ai-canvas-assets', 2);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('assets')) db.createObjectStore('assets', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('thumbnails')) db.createObjectStore('thumbnails', { keyPath: 'id' });
    };
    request.onerror = () => rejectPromise(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const transaction = db.transaction(['assets', 'thumbnails'], 'readwrite');
      const records = [
        { id: 'review-reference-asset', name: 'reference.png', dataUrl: referenceUrl },
        { id: 'review-previous-result-asset', name: 'result_previous.png', dataUrl: previousResultUrl },
        { id: 'review-result-asset', name: 'result_001.png', dataUrl: resultUrl },
      ];
      records.forEach((record) => {
        const asset = {
          ...record,
          mimeType: 'image/svg+xml',
          createdAt: nowValue,
          width: 1200,
          height: 800,
          previewDataUrl: record.dataUrl,
          previewWidth: 900,
          previewHeight: 600,
          previewGeneratedAt: nowValue,
          thumbnailDataUrl: record.dataUrl,
          thumbnailWidth: 360,
          thumbnailHeight: 240,
          thumbnailGeneratedAt: nowValue,
          thumbnailMimeType: 'image/svg+xml',
        };
        transaction.objectStore('assets').put(asset);
        transaction.objectStore('thumbnails').put(asset);
      });
      transaction.oncomplete = () => { db.close(); resolvePromise(); };
      transaction.onerror = () => rejectPromise(transaction.error);
    };
  });
}, {
  projectIdValue: projectId,
  nodesValue: nodes,
  edgesValue: edges,
  nowValue: now,
  referenceUrl: referenceDataUrl,
  previousResultUrl: previousResultDataUrl,
  resultUrl: resultDataUrl,
  themeModeValue: themeMode,
});

await page.reload({ waitUntil: 'networkidle' });
const announcementDismiss = page.locator('.system-announcement-modal .primary-button').first();
await announcementDismiss.waitFor({ state: 'visible', timeout: 2_000 }).catch(() => undefined);
if (await announcementDismiss.count()) await announcementDismiss.click({ force: true });

await page.waitForSelector('[data-testid="canvas-run-queue"]', { timeout: 20_000 });
const nodePreview = page.locator('[data-node-id="review-generator"] .node-preview-stage').first();
await nodePreview.click({ position: { x: 80, y: 80 } });
const reviewTrigger = page.locator('[data-node-id="review-generator"] .node-result-review-trigger');
await reviewTrigger.waitFor({ state: 'visible', timeout: 5_000 });
const closedResultImage = nodePreview.locator('.free-image').first();
await closedResultImage.dblclick();
const imagePreviewModal = page.locator('.image-preview-modal');
await imagePreviewModal.waitFor({ state: 'visible', timeout: 5_000 });
await imagePreviewModal.locator('.image-preview-modal__actions button').last().click();
await imagePreviewModal.waitFor({ state: 'hidden', timeout: 5_000 });
const readPreviewLayoutSize = () => nodePreview.evaluate((element) => ({
  width: element.clientWidth,
  height: element.clientHeight,
}));
const previewBefore = await readPreviewLayoutSize();
await page.locator('.canvas-run-queue-item').first().click();
const review = page.locator('[data-node-id="review-generator"] [data-testid="node-result-review"]');
await review.waitFor({ state: 'visible', timeout: 10_000 });
const toolbar = page.locator('[data-node-id="review-generator"] [data-testid="generation-review-toolbar"]');
await toolbar.waitFor({ state: 'visible', timeout: 10_000 });
await page.waitForTimeout(350);

const previewAfter = await readPreviewLayoutSize();
if (Math.abs(previewBefore.width - previewAfter.width) > 1 || Math.abs(previewBefore.height - previewAfter.height) > 1) {
  throw new Error(`Inline result review changed preview dimensions: ${JSON.stringify({ previewBefore, previewAfter })}`);
}
if (await page.locator('[data-testid="canvas-task-comparison"]').count()) {
  throw new Error('Legacy floating task comparison is still rendered.');
}
if (await review.locator('.node-result-review__header, .node-result-review__labels, .node-result-review__actions').count()) {
  throw new Error('Blocking result review chrome is still rendered over the image.');
}
if (await review.locator('.node-result-review__badges span').count() !== 2) {
  throw new Error('Compact reference/result badges are incomplete.');
}
if (await page.locator('[data-node-id="review-generator"] .node-delete-button').isVisible()) {
  throw new Error('Node delete control is still covering the image during result review.');
}
if (await toolbar.locator('[data-review-action="reference"], [data-review-action="branch"], [data-review-action="output"]').count() !== 3) {
  throw new Error('Generation review toolbar actions are incomplete.');
}
if (!await page.locator('[data-testid="canvas-run-queue"]').isVisible()) {
  throw new Error('Run queue disappeared while opening inline result review.');
}
if (await page.locator('[data-node-id="review-generator"] [data-testid="image-preview-toolbar"]').count()) {
  throw new Error('Default image toolbar was not replaced by generation review mode.');
}

const toolbarRect = await toolbar.evaluate((element) => {
  const rect = element.getBoundingClientRect();
  return { top: rect.top, right: rect.right, bottom: rect.bottom, left: rect.left };
});
const previewRect = await nodePreview.evaluate((element) => {
  const rect = element.getBoundingClientRect();
  return { top: rect.top, right: rect.right, bottom: rect.bottom, left: rect.left };
});
if (toolbarRect.bottom > previewRect.top + 1) {
  throw new Error(`Generation review toolbar overlaps the image: ${JSON.stringify({ toolbarRect, previewRect })}`);
}

const pager = toolbar.locator('.generation-review-toolbar__pager');
await pager.waitFor({ state: 'visible', timeout: 5_000 });
if ((await pager.locator('span').textContent())?.trim() !== '2 / 2') {
  throw new Error('Inline result review did not open on the current output history item.');
}
await pager.locator('button').first().click();
if ((await pager.locator('span').textContent())?.trim() !== '1 / 2') {
  throw new Error('Inline result review history navigation did not move to the previous item.');
}
if ((await toolbar.locator('[data-review-action="output"]').textContent())?.trim() !== '设为输出') {
  throw new Error('Previous history item cannot be selected as the current output.');
}

const comparisonRange = review.locator('.node-result-review__range');
await comparisonRange.fill('68');
const dividerLeft = await review.locator('.node-result-review__divider').evaluate((element) => (
  getComputedStyle(element).left
));
const expectedDividerLeft = await review.locator('.node-result-review__stage').evaluate((element) => (
  element.clientWidth * 0.68
));
if (Math.abs(Number.parseFloat(dividerLeft) - expectedDividerLeft) > 1) {
  throw new Error(`Comparison slider did not move the divider: ${JSON.stringify({ dividerLeft, expectedDividerLeft })}`);
}

const setOutputButton = toolbar.locator('[data-review-action="output"]');
await setOutputButton.click();
await page.waitForFunction(() => {
  const button = document.querySelector('[data-testid="generation-review-toolbar"] [data-review-action="output"]');
  return button?.textContent?.trim() === '当前输出' && button.hasAttribute('disabled');
}, undefined, { timeout: 5_000 });

await page.screenshot({ path: screenshotPath, fullPage: true });
await toolbar.locator('[data-review-action="close"]').click();
await review.waitFor({ state: 'hidden', timeout: 5_000 });
await reviewTrigger.waitFor({ state: 'visible', timeout: 5_000 });
await reviewTrigger.click();
await review.waitFor({ state: 'visible', timeout: 5_000 });
await toolbar.waitFor({ state: 'visible', timeout: 5_000 });

const nodeCountBeforeReference = await page.locator('[data-testid="canvas-node"]').count();
await toolbar.locator('[data-review-action="reference"]').click();
await page.waitForFunction((previousCount) => (
  document.querySelectorAll('[data-testid="canvas-node"]').length >= previousCount + 1
), nodeCountBeforeReference, { timeout: 10_000 });
const nodeCountAfterReference = await page.locator('[data-testid="canvas-node"]').count();
if (nodeCountAfterReference < nodeCountBeforeReference + 1) {
  throw new Error(`Use as reference did not add an image node: ${JSON.stringify({ nodeCountBeforeReference, nodeCountAfterReference })}`);
}

await page.locator('.canvas-run-queue-item').first().click();
await review.waitFor({ state: 'visible', timeout: 5_000 });
await toolbar.waitFor({ state: 'visible', timeout: 5_000 });
const nodeCountBeforeBranch = await page.locator('[data-testid="canvas-node"]').count();
await toolbar.locator('[data-review-action="branch"]').click();
await page.waitForFunction((previousCount) => (
  document.querySelectorAll('[data-testid="canvas-node"]').length >= previousCount + 2
), nodeCountBeforeBranch, { timeout: 10_000 });
const nodeCountAfterBranch = await page.locator('[data-testid="canvas-node"]').count();
if (nodeCountAfterBranch < nodeCountBeforeBranch + 2) {
  throw new Error(`Create branch did not add a reference and generator node: ${JSON.stringify({ nodeCountBeforeBranch, nodeCountAfterBranch })}`);
}
if (pageErrors.length) {
  throw new Error(`Page errors occurred during inline result review smoke check: ${JSON.stringify(pageErrors)}`);
}
await browser.close();
console.log(JSON.stringify({
  screenshotPath,
  themeMode,
  previewBefore,
  previewAfter,
  toolbarRect,
  previewRect,
  nodeCountBeforeReference,
  nodeCountAfterReference,
  nodeCountBeforeBranch,
  nodeCountAfterBranch,
}, null, 2));
