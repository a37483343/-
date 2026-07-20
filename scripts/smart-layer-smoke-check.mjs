import { mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { readPsd } from 'ag-psd';
import { chromium } from 'playwright-core';

const url = process.env.SMART_LAYER_SMOKE_URL || 'http://127.0.0.1:5175/';
const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const artifactsDir = resolve(process.cwd(), 'artifacts');
const screenshotPath = resolve(artifactsDir, 'smart-layer-workspace.png');
const mobileScreenshotPath = resolve(artifactsDir, 'smart-layer-workspace-mobile.png');
const loadingScreenshotPath = resolve(artifactsDir, 'smart-layer-loading-progress.png');
const psdPath = resolve(artifactsDir, 'smart-layer-smoke.psd');
const projectPath = resolve(artifactsDir, 'smart-layer-smoke.smart-layer-project.json');
const projectId = 'smart-layer-smoke-project';
const documentId = 'smart-layer-smoke-document';
const now = new Date().toISOString();

function svgDataUrl(svg) {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const backgroundUrl = svgDataUrl(`
  <svg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="0 0 640 400">
    <defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#243140"/><stop offset="1" stop-color="#10171f"/></linearGradient></defs>
    <rect width="640" height="400" fill="url(#bg)"/><circle cx="520" cy="80" r="120" fill="#3e6272" opacity=".28"/>
  </svg>`);
const objectUrl = svgDataUrl(`
  <svg xmlns="http://www.w3.org/2000/svg" width="240" height="250" viewBox="0 0 240 250">
    <rect x="42" y="20" width="156" height="206" rx="34" fill="#e1aa5c"/><rect x="64" y="56" width="112" height="126" rx="20" fill="#fff4dc"/>
    <circle cx="120" cy="119" r="34" fill="#ef6b58"/><path d="M95 210h50" stroke="#6f3f24" stroke-width="12" stroke-linecap="round"/>
  </svg>`);
const sourceUrl = svgDataUrl(`
  <svg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="0 0 640 400">
    <defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#243140"/><stop offset="1" stop-color="#10171f"/></linearGradient></defs>
    <rect width="640" height="400" fill="url(#bg)"/><circle cx="520" cy="80" r="120" fill="#3e6272" opacity=".28"/>
    <g transform="translate(76 118)"><rect x="42" y="20" width="156" height="206" rx="34" fill="#e1aa5c"/><rect x="64" y="56" width="112" height="126" rx="20" fill="#fff4dc"/><circle cx="120" cy="119" r="34" fill="#ef6b58"/><path d="M95 210h50" stroke="#6f3f24" stroke-width="12" stroke-linecap="round"/></g>
    <text x="350" y="172" fill="#f6f0df" font-family="Arial" font-size="44" font-weight="700">SMART LAYER</text>
    <text x="352" y="214" fill="#8de0be" font-family="Arial" font-size="21">Editable canvas text</text>
  </svg>`);
const maskUrl = svgDataUrl('<svg xmlns="http://www.w3.org/2000/svg" width="240" height="250"><rect width="240" height="250" rx="24" fill="white"/></svg>');

mkdirSync(artifactsDir, { recursive: true });
const browser = await chromium.launch({ executablePath: chromePath, headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 920 }, deviceScaleFactor: 1 });
const consoleErrors = [];
const pageErrors = [];
page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
page.on('pageerror', (error) => pageErrors.push(error.message));

await page.goto(url, { waitUntil: 'domcontentloaded' });
await page.evaluate(async ({ projectIdValue, documentIdValue, nowValue, source, background, object, mask }) => {
  const sourceAssetId = 'smart-layer-source';
  const backgroundAssetId = 'smart-layer-background';
  const objectAssetId = 'smart-layer-object';
  const maskAssetId = 'smart-layer-mask';
  const node = {
    id: 'smart-layer-node', type: 'smart-layer', title: '智能分层演示', position: { x: 320, y: 180 }, size: { width: 520, height: 340 },
    assetId: sourceAssetId, referencedAssetIds: [sourceAssetId], outputAssetIds: [sourceAssetId], status: 'success', createdAt: nowValue, updatedAt: nowValue,
    smartLayerState: { schemaVersion: 1, sourceAssetId, documentId: documentIdValue, previewAssetId: sourceAssetId, status: 'ready', layerCount: 3, textLayerCount: 1, objectLayerCount: 1, needsReviewCount: 0 },
  };
  localStorage.setItem('dark-ai-projects-v1', JSON.stringify([{ id: projectIdValue, name: 'Smart Layer Smoke', createdAt: Date.now(), updatedAt: Date.now() }]));
  localStorage.setItem('dark-ai-current-project-id-v1', JSON.stringify(projectIdValue));
  localStorage.setItem('dark-ai-current-view-v1', JSON.stringify('canvas'));
  localStorage.setItem('dark-ai-current-screen-v1', JSON.stringify('canvas'));
  localStorage.setItem(`dark-ai-director-workflow-v2:${projectIdValue}`, JSON.stringify({
    viewport: { x: 280, y: 120, zoom: 1 }, logs: [], canvasNodes: [node], canvasEdges: [], imageProviders: [], selectedCanvasNodeIds: [], canvasPrefs: { showMinimap: true },
  }));

  const assets = [
    { id: sourceAssetId, name: 'source.svg', mimeType: 'image/svg+xml', dataUrl: source, width: 640, height: 400 },
    { id: backgroundAssetId, name: 'clean-background.svg', mimeType: 'image/svg+xml', dataUrl: background, width: 640, height: 400 },
    { id: objectAssetId, name: 'object.svg', mimeType: 'image/svg+xml', dataUrl: object, width: 240, height: 250 },
    { id: maskAssetId, name: 'mask.svg', mimeType: 'image/svg+xml', dataUrl: mask, width: 240, height: 250 },
  ].map((asset) => ({ ...asset, createdAt: nowValue, previewDataUrl: asset.dataUrl, previewWidth: asset.width, previewHeight: asset.height, previewGeneratedAt: nowValue, thumbnailDataUrl: asset.dataUrl, thumbnailWidth: Math.min(320, asset.width), thumbnailHeight: Math.min(320, asset.height), thumbnailGeneratedAt: nowValue, thumbnailMimeType: asset.mimeType }));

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
      assets.forEach((asset) => { transaction.objectStore('assets').put(asset); transaction.objectStore('thumbnails').put(asset); });
      transaction.oncomplete = () => { db.close(); resolvePromise(); };
      transaction.onerror = () => rejectPromise(transaction.error);
    };
  });

  await new Promise((resolvePromise, rejectPromise) => {
    const request = indexedDB.open('dark-ai-smart-layer-documents', 1);
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore('documents', { keyPath: 'id' });
      store.createIndex('projectId', 'projectId', { unique: false });
    };
    request.onerror = () => rejectPromise(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const transaction = db.transaction('documents', 'readwrite');
      transaction.objectStore('documents').put({
        id: documentIdValue, projectId: projectIdValue, schemaVersion: 1, sourceAssetId, sourceHash: 'smoke', width: 640, height: 400, revision: 1,
        layers: [
          { id: 'background', type: 'background', name: '干净背景', assetId: backgroundAssetId, repaired: true, visible: true, locked: true, opacity: 1, transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 }, createdAt: nowValue, updatedAt: nowValue },
          { id: 'object', type: 'object', name: '商品主体', assetId: objectAssetId, maskAssetId, originalBounds: { x: 0.11875, y: 0.295, width: 0.375, height: 0.625 }, confidence: .96, visible: true, opacity: 1, transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 }, createdAt: nowValue, updatedAt: nowValue },
          { id: 'title', type: 'text', name: '标题文字', text: 'SMART LAYER', originalText: 'SMART LAYER', bounds: { x: .545, y: .31, width: .42, height: .24 }, style: { fontFamily: 'Arial', fontSize: 44, fontWeight: 700, fontStyle: 'normal', color: '#f6f0df', textAlign: 'left', lineHeight: 1.15, letterSpacing: 1 }, confidence: .99, visible: true, opacity: 1, transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 }, createdAt: nowValue, updatedAt: nowValue },
        ],
        previewAssetId: sourceAssetId, analysis: { providerLabel: 'Smoke', model: 'vision', textCandidateCount: 1, objectCandidates: [], warnings: [], createdAt: nowValue }, createdAt: nowValue, updatedAt: nowValue,
      });
      transaction.oncomplete = () => { db.close(); resolvePromise(); };
      transaction.onerror = () => rejectPromise(transaction.error);
    };
  });
}, { projectIdValue: projectId, documentIdValue: documentId, nowValue: now, source: sourceUrl, background: backgroundUrl, object: objectUrl, mask: maskUrl });

await page.reload({ waitUntil: 'networkidle' });
const announcementButton = page.locator('.system-announcement-modal .primary-button').first();
await announcementButton.waitFor({ state: 'visible', timeout: 2_500 }).catch(() => undefined);
if (await announcementButton.count()) await announcementButton.click({ force: true });

const nodeCard = page.locator('[data-node-id="smart-layer-node"] [data-testid="canvas-node-card"]').first();
await nodeCard.waitFor({ state: 'visible', timeout: 20_000 });
await nodeCard.click({ position: { x: 180, y: 120 }, force: true });
const openButton = page.locator('[data-testid="image-preview-toolbar-smart-layer"]');
await openButton.waitFor({ state: 'visible', timeout: 10_000 });
await openButton.click();
const workspace = page.locator('[data-testid="smart-layer-workspace"]');
await workspace.waitFor({ state: 'visible', timeout: 10_000 });
await page.locator('.smart-layer-stage-background').waitFor({ state: 'visible', timeout: 10_000 });

const titleRow = page.locator('.smart-layer-layer-select').filter({ hasText: '标题文字' });
await titleRow.click();
const textInput = page.locator('.smart-layer-context-toolbar label').filter({ hasText: '文字' }).locator('input');
await textInput.fill('已修改标题');
await page.locator('.smart-layer-text-layer').filter({ hasText: '已修改标题' }).waitFor({ state: 'visible' });

const objectLayer = page.locator('.smart-layer-object-layer');
const objectBox = await objectLayer.boundingBox();
if (!objectBox) throw new Error('Object layer has no measurable bounds.');
await page.mouse.move(objectBox.x + objectBox.width / 2, objectBox.y + objectBox.height / 2);
await page.mouse.down();
await page.mouse.move(objectBox.x + objectBox.width / 2 + 42, objectBox.y + objectBox.height / 2 + 18, { steps: 6 });
await page.mouse.up();

const objectRow = page.locator('.smart-layer-layer-select').filter({ hasText: '商品主体' });
await objectRow.click();
await titleRow.click({ modifiers: ['Shift'] });
await page.getByRole('button', { name: '组合', exact: true }).first().click();
await page.locator('.smart-layer-layer-select').filter({ hasText: '图层组' }).waitFor({ state: 'visible' });
await page.waitForTimeout(450);

await page.screenshot({ path: screenshotPath, fullPage: false });

await page.getByLabel('打开导出菜单').click();
const psdDownloadPromise = page.waitForEvent('download', { timeout: 120_000 });
await page.getByRole('menuitem', { name: /Photoshop PSD/ }).click();
const psdDownload = await psdDownloadPromise.catch(async (error) => {
  const toastText = await page.locator('.toast').allTextContents();
  throw new Error(`PSD download did not start: ${JSON.stringify({ toastText, consoleErrors, pageErrors, cause: error.message })}`);
});
await psdDownload.saveAs(psdPath);

await page.getByLabel('打开导出菜单').click();
const projectDownloadPromise = page.waitForEvent('download');
await page.getByRole('menuitem', { name: /分层工程 JSON/ }).click();
const projectDownload = await projectDownloadPromise;
await projectDownload.saveAs(projectPath);

const savedDocument = await page.evaluate(async (id) => new Promise((resolvePromise, rejectPromise) => {
  const request = indexedDB.open('dark-ai-smart-layer-documents', 1);
  request.onerror = () => rejectPromise(request.error);
  request.onsuccess = () => {
    const db = request.result;
    const getRequest = db.transaction('documents', 'readonly').objectStore('documents').get(id);
    getRequest.onsuccess = () => { db.close(); resolvePromise(getRequest.result); };
    getRequest.onerror = () => rejectPromise(getRequest.error);
  };
}), documentId);
if (!savedDocument || savedDocument.layers.find((layer) => layer.id === 'title')?.text !== '已修改标题' || savedDocument.layers.find((layer) => layer.id === 'object')?.transform?.x <= 0) {
  throw new Error(`Smart-layer edits were not persisted: ${JSON.stringify(savedDocument)}`);
}

const psd = readPsd(readFileSync(psdPath), { skipLayerImageData: true, skipCompositeImageData: true, skipThumbnail: true });
const flattened = [];
const visit = (layers = []) => layers.forEach((layer) => { flattened.push(layer); visit(layer.children); });
visit(psd.children);
if (!flattened.some((layer) => layer.children?.length >= 2) || !flattened.some((layer) => layer.text?.text === '已修改标题')) {
  throw new Error(`PSD did not preserve editable groups/text: ${JSON.stringify(flattened.map((layer) => ({ name: layer.name, text: layer.text?.text, children: layer.children?.length })))}`);
}
const portableProject = JSON.parse(readFileSync(projectPath, 'utf8'));
if (portableProject.format !== 'dark-ai-smart-layer-project' || portableProject.document?.id !== documentId || portableProject.assets?.length !== 4) {
  throw new Error(`Portable smart-layer project is incomplete: ${JSON.stringify({ format: portableProject.format, documentId: portableProject.document?.id, assetCount: portableProject.assets?.length })}`);
}

await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(350);
const mobileMetrics = await page.evaluate(() => {
  const chrome = document.querySelector('.smart-layer-workspace__chrome');
  const rect = chrome?.getBoundingClientRect();
  return rect ? { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, scrollWidth: document.documentElement.scrollWidth, viewportWidth: innerWidth } : undefined;
});
if (!mobileMetrics || mobileMetrics.left < -1 || mobileMetrics.right > mobileMetrics.viewportWidth + 1 || mobileMetrics.scrollWidth > mobileMetrics.viewportWidth + 1) {
  throw new Error(`Smart-layer mobile layout overflowed: ${JSON.stringify(mobileMetrics)}`);
}
await page.screenshot({ path: mobileScreenshotPath, fullPage: false });

await page.keyboard.press('Escape');
await workspace.waitFor({ state: 'detached', timeout: 5_000 });
await page.setViewportSize({ width: 1440, height: 920 });
await page.evaluate(({ projectIdValue, stale }) => {
  const key = `dark-ai-director-workflow-v2:${projectIdValue}`;
  const workflow = JSON.parse(localStorage.getItem(key));
  const node = workflow.canvasNodes.find((item) => item.id === 'smart-layer-node');
  const heartbeat = new Date(Date.now() - (stale ? 35_000 : 0)).toISOString();
  node.status = 'running';
  node.error = undefined;
  node.smartLayerState = {
    ...node.smartLayerState,
    documentId: undefined,
    previewAssetId: undefined,
    status: 'analyzing',
    job: {
      id: 'loading-smoke-job',
      phase: 'analyzing',
      progress: 0.12,
      message: '正在识别文字、版面与主体…',
      startedAt: new Date(Date.now() - 8_000).toISOString(),
      updatedAt: heartbeat,
    },
  };
  localStorage.setItem(key, JSON.stringify(workflow));
  localStorage.setItem('dark-ai-canvas-ui-session-v1', JSON.stringify({ projectId: projectIdValue, surface: 'smart-layer', nodeId: 'smart-layer-node' }));
}, { projectIdValue: projectId, stale: false });
await page.reload({ waitUntil: 'networkidle' });
const loadingWorkspace = page.locator('[data-testid="smart-layer-workspace"]');
await loadingWorkspace.waitFor({ state: 'visible', timeout: 10_000 });
const spinner = page.locator('.smart-layer-progress-spinner');
await spinner.waitFor({ state: 'visible', timeout: 5_000 });
const firstTransform = await spinner.evaluate((element) => getComputedStyle(element).transform);
await page.waitForTimeout(320);
const secondTransform = await spinner.evaluate((element) => getComputedStyle(element).transform);
const animationName = await spinner.evaluate((element) => getComputedStyle(element).animationName);
if (animationName !== 'smart-layer-spin' || firstTransform === secondTransform) {
  throw new Error(`Smart-layer loading spinner is not rotating: ${JSON.stringify({ animationName, firstTransform, secondTransform })}`);
}
await page.locator('.smart-layer-progress-track[role="progressbar"]').waitFor({ state: 'visible' });
await page.screenshot({ path: loadingScreenshotPath, fullPage: false });

await loadingWorkspace.locator('.smart-layer-header-actions > button:last-child').click({ force: true });
await loadingWorkspace.waitFor({ state: 'detached', timeout: 5_000 });
await page.evaluate((projectIdValue) => {
  const key = `dark-ai-director-workflow-v2:${projectIdValue}`;
  const workflow = JSON.parse(localStorage.getItem(key));
  const node = workflow.canvasNodes.find((item) => item.id === 'smart-layer-node');
  node.smartLayerState.job.updatedAt = new Date(Date.now() - 35_000).toISOString();
  localStorage.setItem(key, JSON.stringify(workflow));
  localStorage.setItem('dark-ai-canvas-ui-session-v1', JSON.stringify({ projectId: projectIdValue, surface: 'smart-layer', nodeId: 'smart-layer-node' }));
}, projectId);
await page.reload({ waitUntil: 'networkidle' });
await page.getByText('任务响应已中断', { exact: true }).waitFor({ state: 'visible', timeout: 8_000 });
await page.getByRole('button', { name: '重新运行', exact: true }).waitFor({ state: 'visible' });

if (pageErrors.length || consoleErrors.some((message) => !message.includes('favicon'))) {
  throw new Error(`Runtime errors detected: ${JSON.stringify({ pageErrors, consoleErrors })}`);
}

console.log(JSON.stringify({ ok: true, screenshotPath, mobileScreenshotPath, loadingScreenshotPath, psdPath, projectPath, psdLayers: flattened.length, mobileMetrics, spinner: { animationName, firstTransform, secondTransform } }, null, 2));
await browser.close();
