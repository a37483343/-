import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';

const url = process.env.MULTI_ANGLE_SMOKE_URL || 'http://127.0.0.1:5175/';
const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const artifactsDir = resolve(process.cwd(), 'artifacts');
const desktopScreenshot = resolve(artifactsDir, 'multi-angle-3d-desktop.png');
const narrowScreenshot = resolve(artifactsDir, 'multi-angle-3d-narrow.png');
const compactScreenshot = resolve(artifactsDir, 'multi-angle-3d-compact.png');
const toolbarScreenshot = resolve(artifactsDir, 'multi-angle-toolbar-entry.png');
const projectId = 'multi-angle-smoke-project';
const assetId = 'multi-angle-smoke-asset';
const now = new Date().toISOString();

const productSvg = `
  <svg xmlns="http://www.w3.org/2000/svg" width="900" height="900" viewBox="0 0 900 900">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#d9c5a5"/><stop offset="1" stop-color="#786c5a"/></linearGradient>
      <linearGradient id="cup" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#111315"/><stop offset=".5" stop-color="#353a3d"/><stop offset="1" stop-color="#090a0b"/></linearGradient>
    </defs>
    <rect width="900" height="900" fill="url(#bg)"/>
    <rect x="0" y="590" width="900" height="310" fill="#7e674d"/>
    <ellipse cx="450" cy="704" rx="260" ry="64" fill="#31291f" opacity=".36"/>
    <g transform="translate(250 180)">
      <rect x="80" y="116" width="240" height="420" rx="52" fill="url(#cup)" stroke="#b9c2c5" stroke-width="8"/>
      <ellipse cx="200" cy="116" rx="120" ry="34" fill="#090b0c" stroke="#d7dcde" stroke-width="8"/>
      <rect x="82" y="340" width="236" height="122" fill="#805632"/>
      <path d="M82 366 C135 322 180 416 236 360 C272 325 297 344 318 374 V462 H82Z" fill="#a8794d" opacity=".78"/>
      <text x="200" y="407" fill="#f1e3ce" font-family="Arial,sans-serif" font-size="28" text-anchor="middle" letter-spacing="5">NORTH</text>
    </g>
    <circle cx="132" cy="150" r="72" fill="#f4dfae" opacity=".65"/>
  </svg>`;
const productDataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(productSvg)}`;

mkdirSync(artifactsDir, { recursive: true });
const browser = await chromium.launch({ executablePath: chromePath, headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 960 }, deviceScaleFactor: 1 });
const consoleErrors = [];
const pageErrors = [];
page.on('console', (message) => {
  if (message.type() === 'error') consoleErrors.push(message.text());
});
page.on('pageerror', (error) => pageErrors.push(error.message));

await page.goto(url, { waitUntil: 'domcontentloaded' });
await page.evaluate(async ({ projectIdValue, assetIdValue, nowValue, productUrl }) => {
  const imageNode = {
    id: 'multi-angle-source',
    type: 'image',
    title: '保温杯产品图',
    position: { x: 420, y: 210 },
    size: { width: 430, height: 430 },
    assetId: assetIdValue,
    outputAssetIds: [assetIdValue],
    imagePreviewMode: 'thumbnail',
    displayAspectRatio: '1:1',
    status: 'success',
    createdAt: nowValue,
    updatedAt: nowValue,
  };
  const modelNode = {
    id: 'multi-angle-model',
    type: 'model-call',
    title: '图片生成',
    position: { x: -260, y: 250 },
    size: { width: 520, height: 320 },
    prompt: '产品摄影',
    generationConfig: {
      mode: 'image', providerId: 'smoke-image', model: 'gpt-image-2', aspectRatio: '1:1', imageSize: '2K', count: 1, strength: 0.75,
    },
    outputAssetIds: [],
    status: 'idle',
    createdAt: nowValue,
    updatedAt: nowValue,
  };
  localStorage.setItem('dark-ai-projects-v1', JSON.stringify([{ id: projectIdValue, name: 'Multi-angle Smoke', createdAt: Date.now(), updatedAt: Date.now() }]));
  localStorage.setItem('dark-ai-current-project-id-v1', JSON.stringify(projectIdValue));
  localStorage.setItem('dark-ai-current-view-v1', JSON.stringify('canvas'));
  localStorage.setItem('dark-ai-current-screen-v1', JSON.stringify('canvas'));
  localStorage.setItem(`dark-ai-director-workflow-v2:${projectIdValue}`, JSON.stringify({
    viewport: { x: 180, y: 90, zoom: 0.9 },
    logs: [],
    canvasNodes: [modelNode, imageNode],
    canvasEdges: [],
    imageProviders: [{
      id: 'smoke-image', label: 'GPT Image', type: 'openai', baseUrl: 'https://example.invalid/v1', apiKey: 'smoke-key', model: 'gpt-image-2', modelList: ['gpt-image-2'], status: 'success',
    }],
    activeImageProviderId: 'smoke-image',
    selectedCanvasNodeIds: [],
    canvasPrefs: { compactTopbar: false, reduceTransparency: false, showMinimap: true },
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
      const asset = {
        id: assetIdValue, name: 'insulated-cup.png', mimeType: 'image/svg+xml', dataUrl: productUrl, createdAt: nowValue, width: 900, height: 900,
        previewDataUrl: productUrl, previewWidth: 640, previewHeight: 640, previewGeneratedAt: nowValue,
        thumbnailDataUrl: productUrl, thumbnailWidth: 320, thumbnailHeight: 320, thumbnailGeneratedAt: nowValue, thumbnailMimeType: 'image/svg+xml',
      };
      transaction.objectStore('assets').put(asset);
      transaction.objectStore('thumbnails').put(asset);
      transaction.oncomplete = () => { db.close(); resolvePromise(); };
      transaction.onerror = () => rejectPromise(transaction.error);
    };
  });
}, { projectIdValue: projectId, assetIdValue: assetId, nowValue: now, productUrl: productDataUrl });

await page.reload({ waitUntil: 'networkidle' });
const announcementButton = page.locator('.system-announcement-modal .primary-button').first();
await announcementButton.waitFor({ state: 'visible', timeout: 2_500 }).catch(() => undefined);
if (await announcementButton.count()) await announcementButton.click({ force: true });

const sourceNode = page.locator('[data-node-id="multi-angle-source"] [data-testid="canvas-node-card"]').first();
await sourceNode.waitFor({ state: 'visible', timeout: 20_000 });
await sourceNode.click({ position: { x: 120, y: 120 }, force: true });
const openButton = page.locator('[data-testid="image-preview-toolbar-multi-angle"]');
await openButton.waitFor({ state: 'visible', timeout: 10_000 });
const toolbarBox = await page.locator('[data-testid="image-preview-toolbar"]').boundingBox();
if (!toolbarBox || toolbarBox.x < 0 || toolbarBox.x + toolbarBox.width > 1440 || toolbarBox.y < 0) {
  throw new Error(`Image toolbar escaped the viewport: ${JSON.stringify(toolbarBox)}`);
}
await page.screenshot({ path: toolbarScreenshot, fullPage: true });
await openButton.click();
await page.locator('[data-testid="multi-angle-workspace"]').waitFor({ state: 'visible', timeout: 10_000 });
await page.locator('.multi-angle-stage__image').waitFor({ state: 'visible', timeout: 10_000 });
const stage = page.locator('[data-testid="multi-angle-3d-stage"]');
const rigCanvas = stage.locator('canvas');
await rigCanvas.waitFor({ state: 'visible', timeout: 10_000 });
await page.getByText('3D 机位', { exact: true }).waitFor({ state: 'visible', timeout: 5_000 });
await page.locator('.multi-angle-lens-monitor').waitFor({ state: 'visible', timeout: 5_000 });

await page.getByRole('button', { name: '角度组' }).click();
await page.getByRole('button', { name: /八视图/ }).click();
await page.waitForTimeout(400);

const initialYaw = Number(await stage.getAttribute('data-camera-yaw'));
const stageBox = await stage.boundingBox();
if (!stageBox) throw new Error('3D camera stage has no measurable bounds.');
await page.mouse.move(stageBox.x + stageBox.width * 0.42, stageBox.y + stageBox.height * 0.44);
await page.mouse.down();
await page.mouse.move(stageBox.x + stageBox.width * 0.62, stageBox.y + stageBox.height * 0.38, { steps: 8 });
await page.mouse.up();
await page.waitForFunction((before) => {
  const element = document.querySelector('[data-testid="multi-angle-3d-stage"]');
  return element instanceof HTMLElement && Number(element.dataset.cameraYaw) !== before;
}, initialYaw);
const draggedYaw = Number(await stage.getAttribute('data-camera-yaw'));
const syncedYaw = Number(await page.locator('.multi-angle-range-row input[type="range"]').first().inputValue());
if (!Number.isFinite(draggedYaw) || draggedYaw === initialYaw || Math.abs(draggedYaw - syncedYaw) > 1) {
  throw new Error(`3D stage drag did not synchronize camera yaw: ${JSON.stringify({ initialYaw, draggedYaw, syncedYaw })}`);
}
await page.getByText('模型推断', { exact: true }).waitFor({ state: 'visible', timeout: 5_000 });

const readLayout = () => page.evaluate(() => {
  const chrome = document.querySelector('.multi-angle-workspace__chrome');
  const stage = document.querySelector('.multi-angle-stage');
  const canvas = stage?.querySelector('canvas');
  const lensMonitor = stage?.querySelector('.multi-angle-lens-monitor');
  const stagePanel = document.querySelector('.multi-angle-stage-panel');
  const parameterPanel = document.querySelector('.multi-angle-parameter-panel');
  const promptArea = document.querySelector('.multi-angle-prompt-area');
  const footer = document.querySelector('.multi-angle-workspace__footer');
  if (!(chrome instanceof HTMLElement) || !(stage instanceof HTMLElement) || !(canvas instanceof HTMLCanvasElement) || !(lensMonitor instanceof HTMLElement) || !(stagePanel instanceof HTMLElement) || !(parameterPanel instanceof HTMLElement) || !(promptArea instanceof HTMLElement) || !(footer instanceof HTMLElement)) return undefined;
  const chromeRect = chrome.getBoundingClientRect();
  const stageRect = stage.getBoundingClientRect();
  const canvasRect = canvas.getBoundingClientRect();
  const lensRect = lensMonitor.getBoundingClientRect();
  const stagePanelRect = stagePanel.getBoundingClientRect();
  const parameterPanelRect = parameterPanel.getBoundingClientRect();
  const promptAreaRect = promptArea.getBoundingClientRect();
  const footerRect = footer.getBoundingClientRect();
  return {
    viewport: { width: innerWidth, height: innerHeight },
    chrome: { left: chromeRect.left, top: chromeRect.top, right: chromeRect.right, bottom: chromeRect.bottom, width: chromeRect.width, height: chromeRect.height },
    stage: { left: stageRect.left, top: stageRect.top, right: stageRect.right, bottom: stageRect.bottom, width: stageRect.width, height: stageRect.height },
    canvas: { width: canvasRect.width, height: canvasRect.height, pixelsWide: canvas.width, pixelsHigh: canvas.height },
    lensMonitor: { left: lensRect.left, top: lensRect.top, right: lensRect.right, bottom: lensRect.bottom },
    footer: { top: footerRect.top, bottom: footerRect.bottom },
    sectionOverlap: innerWidth <= 940 && (stagePanelRect.bottom > parameterPanelRect.top + 1 || parameterPanelRect.bottom > promptAreaRect.top + 1 || promptAreaRect.bottom > footerRect.top + 1),
    outputText: document.querySelector('.multi-angle-output-summary')?.textContent?.replace(/\s+/g, ' ').trim(),
    horizontalOverflow: document.documentElement.scrollWidth > innerWidth + 1,
    hasViteOverlay: Boolean(document.querySelector('vite-error-overlay')),
    controlCount: document.querySelectorAll('.multi-angle-workspace button, .multi-angle-workspace select, .multi-angle-workspace textarea, .multi-angle-workspace input').length,
    has3dLabel: Array.from(document.querySelectorAll('.multi-angle-stage-badge')).some((element) => element.textContent?.trim() === '3D 机位'),
    hasLensMonitor: Boolean(document.querySelector('.multi-angle-lens-monitor__viewport')),
  };
});

const desktopMetrics = await readLayout();
if (!desktopMetrics || desktopMetrics.outputText !== '8 张输出' || desktopMetrics.horizontalOverflow || desktopMetrics.hasViteOverlay || desktopMetrics.sectionOverlap || desktopMetrics.controlCount < 24 || !desktopMetrics.has3dLabel || !desktopMetrics.hasLensMonitor || desktopMetrics.canvas.width < 200 || desktopMetrics.canvas.height < 200 || desktopMetrics.canvas.pixelsWide < 200 || desktopMetrics.canvas.pixelsHigh < 200) {
  throw new Error(`Desktop multi-angle layout failed: ${JSON.stringify(desktopMetrics)}`);
}
if (desktopMetrics.chrome.left < 0 || desktopMetrics.chrome.right > desktopMetrics.viewport.width || desktopMetrics.chrome.top < 0 || desktopMetrics.chrome.bottom > desktopMetrics.viewport.height) {
  throw new Error(`Desktop workspace escaped viewport: ${JSON.stringify(desktopMetrics)}`);
}
await page.screenshot({ path: desktopScreenshot, fullPage: true });

await page.setViewportSize({ width: 760, height: 860 });
await page.waitForTimeout(500);
const narrowMetrics = await readLayout();
if (!narrowMetrics || narrowMetrics.horizontalOverflow || narrowMetrics.hasViteOverlay || narrowMetrics.sectionOverlap || narrowMetrics.chrome.right > narrowMetrics.viewport.width + 1 || narrowMetrics.canvas.width < 200 || narrowMetrics.canvas.height < 200 || narrowMetrics.lensMonitor.right > narrowMetrics.stage.right + 1 || narrowMetrics.lensMonitor.bottom > narrowMetrics.stage.bottom + 1) {
  throw new Error(`Narrow multi-angle layout failed: ${JSON.stringify(narrowMetrics)}`);
}
await page.screenshot({ path: narrowScreenshot, fullPage: false });

await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(500);
const compactMetrics = await readLayout();
if (!compactMetrics || compactMetrics.horizontalOverflow || compactMetrics.hasViteOverlay || compactMetrics.sectionOverlap || compactMetrics.chrome.left < -1 || compactMetrics.chrome.right > compactMetrics.viewport.width + 1 || compactMetrics.canvas.width < 300 || compactMetrics.canvas.height < 280 || compactMetrics.lensMonitor.right > compactMetrics.stage.right + 1 || compactMetrics.lensMonitor.bottom > compactMetrics.stage.bottom + 1) {
  throw new Error(`Compact multi-angle layout failed: ${JSON.stringify(compactMetrics)}`);
}
await page.screenshot({ path: compactScreenshot, fullPage: false });

await page.keyboard.press('Escape');
await page.locator('[data-testid="multi-angle-workspace"]').waitFor({ state: 'detached', timeout: 5_000 });
await page.setViewportSize({ width: 1440, height: 960 });
await page.waitForTimeout(300);
await openButton.waitFor({ state: 'visible', timeout: 5_000 });
await openButton.click();
await page.locator('[data-testid="multi-angle-workspace"]').waitFor({ state: 'visible', timeout: 5_000 });
const restoredEight = await page.getByRole('button', { name: /八视图/ }).getAttribute('aria-pressed');
if (restoredEight !== 'true') {
  throw new Error('Multi-angle workspace did not restore the saved angle group.');
}

if (pageErrors.length || consoleErrors.some((message) => !message.includes('favicon'))) {
  throw new Error(`Runtime errors detected: ${JSON.stringify({ pageErrors, consoleErrors })}`);
}

console.log(JSON.stringify({ ok: true, drag: { initialYaw, draggedYaw, syncedYaw }, desktopMetrics, narrowMetrics, compactMetrics, toolbarScreenshot, desktopScreenshot, narrowScreenshot, compactScreenshot }, null, 2));
await browser.close();
