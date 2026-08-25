import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';

const baseUrl = process.env.GLASS_PREVIEW_URL || 'http://127.0.0.1:5175';
const outputDir = resolve(process.cwd(), 'artifacts');
const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const now = new Date().toISOString();
const projectId = 'glass-preview-project';

const canvasGlassCss = `
  .workflow-canvas {
    --glass-preview-bg: rgba(12, 18, 14, 0.58);
    --glass-preview-bg-strong: rgba(11, 16, 13, 0.76);
    --glass-preview-border: rgba(244, 255, 248, 0.16);
    --glass-preview-highlight: rgba(255, 255, 255, 0.24);
  }
  .workflow-canvas :is(
    .canvas-workspace-rail,
    .canvas-topbar,
    .canvas-bottom-right-hud,
    .canvas-zoom,
    .canvas-minimap,
    .canvas-run-queue,
    .canvas-run-queue-trigger,
    .ai-assistant-sidebar,
    .canvas-quick-create-popover,
    .canvas-inspector,
    .canvas-log-drawer,
    .knowledge-panel
  ) {
    background:
      linear-gradient(145deg, rgba(255,255,255,.13) 0%, rgba(255,255,255,.035) 26%, rgba(255,255,255,.012) 100%),
      var(--glass-preview-bg) !important;
    border-color: var(--glass-preview-border) !important;
    box-shadow:
      0 24px 64px rgba(0,0,0,.52),
      inset 0 1px 0 var(--glass-preview-highlight),
      inset 0 -1px 0 rgba(0,0,0,.42),
      0 0 0 1px rgba(255,255,255,.025) !important;
    -webkit-backdrop-filter: blur(22px) saturate(165%) brightness(1.04) !important;
    backdrop-filter: blur(22px) saturate(165%) brightness(1.04) !important;
  }
  .workflow-canvas .canvas-workspace-rail,
  .workflow-canvas .canvas-topbar,
  .workflow-canvas .canvas-minimap,
  .workflow-canvas .canvas-bottom-right-hud,
  .workflow-canvas .canvas-zoom,
  .workflow-canvas .canvas-run-queue,
  .workflow-canvas .ai-assistant-sidebar {
    border-radius: 18px !important;
  }
  .workflow-canvas :is(.canvas-node-card, .free-node, [data-testid="canvas-node-card"]) {
    background:
      linear-gradient(150deg, rgba(255,255,255,.105), rgba(255,255,255,.022) 34%, rgba(255,255,255,.008)),
      var(--glass-preview-bg-strong) !important;
    box-shadow:
      0 20px 48px rgba(0,0,0,.5),
      inset 0 1px 0 rgba(255,255,255,.19),
      inset 0 -1px 0 rgba(0,0,0,.38) !important;
    -webkit-backdrop-filter: blur(13px) saturate(145%) !important;
    backdrop-filter: blur(13px) saturate(145%) !important;
  }
  .workflow-canvas :is(.canvas-tool-button, .canvas-workspace-rail-button, .canvas-zoom button, .canvas-bottom-right-hud button):not(.is-active):not(.primary-button) {
    background-color: rgba(255,255,255,.035) !important;
    box-shadow: inset 0 1px 0 rgba(255,255,255,.08) !important;
  }
  .workflow-canvas :is(input, textarea, select, .generator-select-shell, .canvas-select-shell) {
    background-color: rgba(5,8,6,.48) !important;
    -webkit-backdrop-filter: blur(10px) !important;
    backdrop-filter: blur(10px) !important;
  }
`;

const operationsGlassCss = `
  .operations-shell {
    grid-template-columns: 232px minmax(0, 1fr) !important;
    column-gap: 14px;
    padding: 14px;
    background: #080a09 !important;
  }
  .operations-shell__sidebar {
    height: calc(100vh - 28px);
    border: 1px solid rgba(255,255,255,.14) !important;
    border-radius: 18px;
    overflow: hidden;
    background:
      linear-gradient(145deg, rgba(255,255,255,.13), rgba(255,255,255,.025) 34%, rgba(255,255,255,.008)),
      rgba(13,16,14,.68) !important;
    box-shadow: 0 24px 64px rgba(0,0,0,.5), inset 0 1px 0 rgba(255,255,255,.22) !important;
    -webkit-backdrop-filter: blur(22px) saturate(160%) !important;
    backdrop-filter: blur(22px) saturate(160%) !important;
  }
  .operations-shell__workspace { min-width: 0; }
  .operations-shell__header {
    min-height: 72px;
    margin-bottom: 16px;
    border: 1px solid rgba(255,255,255,.13) !important;
    border-radius: 18px;
    background:
      linear-gradient(145deg, rgba(255,255,255,.11), rgba(255,255,255,.018)),
      rgba(11,14,12,.64) !important;
    box-shadow: 0 18px 52px rgba(0,0,0,.4), inset 0 1px 0 rgba(255,255,255,.2) !important;
    -webkit-backdrop-filter: blur(20px) saturate(155%) !important;
    backdrop-filter: blur(20px) saturate(155%) !important;
  }
  .operations-shell__launchers,
  .operations-shell__skill-list { padding: 12px 0 0 !important; }
  .operations-shell__launchers > button,
  .operations-shell__skill-list > button,
  .operations-shell__history {
    border: 1px solid rgba(255,255,255,.14) !important;
    border-radius: 18px !important;
    background:
      linear-gradient(145deg, rgba(255,255,255,.12), rgba(255,255,255,.018) 38%, rgba(255,255,255,.006)),
      rgba(16,20,17,.62) !important;
    box-shadow: 0 22px 58px rgba(0,0,0,.45), inset 0 1px 0 rgba(255,255,255,.2) !important;
    -webkit-backdrop-filter: blur(20px) saturate(155%) !important;
    backdrop-filter: blur(20px) saturate(155%) !important;
  }
  .operations-shell__sidebar button:not(.is-active) { background: rgba(255,255,255,.025) !important; }
`;

const adminGlassCss = `
  .business-admin {
    grid-template-columns: 250px minmax(0, 1fr) !important;
    column-gap: 14px;
    padding: 14px;
    background: var(--business-bg) !important;
  }
  .business-admin-sidebar {
    height: calc(100vh - 28px) !important;
    padding: 20px 14px !important;
    border: 1px solid rgba(255,255,255,.16) !important;
    border-radius: 18px;
    overflow: hidden;
    background:
      linear-gradient(145deg, rgba(255,255,255,.12), rgba(255,255,255,.025) 34%, rgba(255,255,255,.006)),
      rgba(21,27,24,.84) !important;
    box-shadow: 0 24px 58px rgba(25,35,29,.2), inset 0 1px 0 rgba(255,255,255,.18) !important;
    -webkit-backdrop-filter: blur(22px) saturate(145%) !important;
    backdrop-filter: blur(22px) saturate(145%) !important;
  }
  .business-admin-main { height: calc(100vh - 28px) !important; padding-top: 24px !important; }
  .business-admin-header {
    padding: 16px 18px;
    border: 1px solid rgba(255,255,255,.72);
    border-radius: 16px;
    background: rgba(255,255,255,.54);
    box-shadow: 0 18px 48px rgba(30,50,39,.08), inset 0 1px 0 rgba(255,255,255,.9);
    -webkit-backdrop-filter: blur(20px) saturate(130%);
    backdrop-filter: blur(20px) saturate(130%);
  }
  .business-stats,
  .business-admin-section {
    border: 1px solid rgba(255,255,255,.76) !important;
    border-radius: 16px !important;
    background:
      linear-gradient(145deg, rgba(255,255,255,.78), rgba(255,255,255,.34) 44%, rgba(255,255,255,.22)),
      rgba(255,255,255,.52) !important;
    box-shadow: 0 20px 52px rgba(34,61,45,.09), inset 0 1px 0 rgba(255,255,255,.94) !important;
    -webkit-backdrop-filter: blur(20px) saturate(130%) !important;
    backdrop-filter: blur(20px) saturate(130%) !important;
  }
  .business-stats article { background: transparent !important; }
  .business-admin :is(input, select, textarea, .business-table-wrap) {
    background-color: rgba(255,255,255,.42) !important;
    -webkit-backdrop-filter: blur(12px) !important;
    backdrop-filter: blur(12px) !important;
  }
`;

const nodes = [
  {
    id: 'glass-prompt', type: 'prompt', title: '产品摄影提示词', position: { x: 40, y: 92 }, size: { width: 310, height: 226 },
    prompt: '黑色背景下的绿色香水，高端产品摄影，玻璃反射，电影轮廓光，超清细节。',
    generationConfig: { mode: 'text', providerId: 'openai-main', model: 'gpt-5.1', aspectRatio: 'auto', imageSize: '1K', count: 1, strength: 40 },
    outputAssetIds: [], status: 'idle', createdAt: now, updatedAt: now,
  },
  {
    id: 'glass-reference', type: 'image', title: '产品参考图', position: { x: 52, y: 370 }, size: { width: 286, height: 264 },
    assetId: 'glass-preview-asset', outputAssetIds: ['glass-preview-asset'], imagePreviewMode: 'thumbnail', displayAspectRatio: '4:5', status: 'success', createdAt: now, updatedAt: now,
  },
  {
    id: 'glass-generator', type: 'model-call', title: '图像生成', position: { x: 470, y: 170 }, size: { width: 390, height: 340 },
    prompt: '高级香水产品摄影', referencedAssetIds: ['glass-preview-asset'], outputAssetIds: ['glass-preview-result'], imagePreviewMode: 'hidden',
    generationConfig: { mode: 'image', providerId: 'Midjourney', model: 'MJ v6.1', aspectRatio: '4:5', imageSize: '1K', count: 1, strength: 40, targetDimensions: { width: 1024, height: 1280 } },
    status: 'success', createdAt: now, updatedAt: now,
  },
  {
    id: 'glass-result', type: 'result', title: '生成结果', position: { x: 995, y: 174 }, size: { width: 304, height: 384 },
    assetId: 'glass-preview-result', outputAssetIds: ['glass-preview-result'], displayAspectRatio: '4:5', status: 'success', createdAt: now, updatedAt: now,
  },
];

const edges = [
  { id: 'glass-edge-prompt', fromNodeId: 'glass-prompt', fromHandle: 'right', fromPortId: 'text', toNodeId: 'glass-generator', toHandle: 'input', toPortId: 'prompt', type: 'prompt' },
  { id: 'glass-edge-ref', fromNodeId: 'glass-reference', fromHandle: 'right', fromPortId: 'image', toNodeId: 'glass-generator', toHandle: 'reference-1', toPortId: 'references', type: 'reference' },
  { id: 'glass-edge-result', fromNodeId: 'glass-generator', fromHandle: 'right', fromPortId: 'generatedImages', toNodeId: 'glass-result', toHandle: 'input', toPortId: 'source', type: 'result' },
];

function productDataUrl(accent) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="800" viewBox="0 0 640 800"><defs><radialGradient id="g"><stop stop-color="#25402e"/><stop offset=".62" stop-color="#08100b"/><stop offset="1" stop-color="#020403"/></radialGradient><linearGradient id="b"><stop stop-color="#1a3021"/><stop offset=".5" stop-color="#41694d"/><stop offset="1" stop-color="#07100a"/></linearGradient></defs><rect width="640" height="800" fill="url(#g)"/><ellipse cx="320" cy="690" rx="170" ry="35" fill="#000" opacity=".7"/><rect x="254" y="130" width="132" height="125" rx="18" fill="#c4cbc6"/><rect x="190" y="238" width="260" height="390" rx="48" fill="url(#b)" stroke="#93a99a" stroke-width="4"/><rect x="225" y="368" width="190" height="136" rx="8" fill="#101712" stroke="${accent}" stroke-opacity=".55"/><text x="320" y="426" fill="${accent}" font-family="Arial" font-size="28" text-anchor="middle">FOREST</text><text x="320" y="466" fill="#e6ece8" font-family="Arial" font-size="15" text-anchor="middle">NOIR</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

async function login(context) {
  const response = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: process.env.CANVAS_SMOKE_ADMIN_EMAIL || 'admin@canvas.local',
      password: process.env.CANVAS_SMOKE_ADMIN_PASSWORD || 'ChangeMe123!',
    }),
  });
  if (!response.ok) throw new Error(`Login failed with HTTP ${response.status}`);
  const cookiePair = response.headers.get('set-cookie')?.split(';', 1)[0];
  const separator = cookiePair?.indexOf('=') ?? -1;
  if (!cookiePair || separator < 1) throw new Error('Login did not return a session cookie.');
  await context.addCookies([{ name: cookiePair.slice(0, separator), value: cookiePair.slice(separator + 1), url: baseUrl, httpOnly: true, sameSite: 'Lax' }]);
}

async function seedCanvas(page) {
  await page.evaluate(async ({ projectIdValue, nowValue, nodesValue, edgesValue, referenceUrl, resultUrl }) => {
    localStorage.setItem('dark-ai-projects-v1', JSON.stringify([{ id: projectIdValue, name: '产品视觉项目', createdAt: Date.now(), updatedAt: Date.now() }]));
    localStorage.setItem('dark-ai-current-project-id-v1', JSON.stringify(projectIdValue));
    localStorage.setItem('dark-ai-current-view-v1', JSON.stringify('canvas'));
    localStorage.setItem('dark-ai-current-screen-v1', JSON.stringify('canvas'));
    localStorage.setItem('dark-ai-canvas-theme-mode-v1', JSON.stringify('dark'));
    localStorage.setItem(`dark-ai-director-workflow-v2:${projectIdValue}`, JSON.stringify({
      viewport: { x: 170, y: 112, zoom: 0.82 }, logs: [], canvasNodes: nodesValue, canvasEdges: edgesValue,
      imageProviders: [{ id: 'Midjourney', label: 'Midjourney', type: 'openai', baseUrl: 'https://example.invalid/v1', apiKey: '', model: 'MJ v6.1', modelList: ['MJ v6.1'] }],
      activeImageProviderId: 'Midjourney', selectedCanvasNodeId: 'glass-generator', selectedCanvasNodeIds: ['glass-generator'],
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
        const records = [
          { id: 'glass-preview-asset', name: 'product-reference.svg', dataUrl: referenceUrl },
          { id: 'glass-preview-result', name: 'product-result.svg', dataUrl: resultUrl },
        ];
        for (const record of records) {
          const asset = { ...record, mimeType: 'image/svg+xml', createdAt: nowValue, width: 640, height: 800, previewDataUrl: record.dataUrl, previewWidth: 640, previewHeight: 800, previewGeneratedAt: nowValue, thumbnailDataUrl: record.dataUrl, thumbnailWidth: 320, thumbnailHeight: 400, thumbnailGeneratedAt: nowValue, thumbnailMimeType: 'image/svg+xml' };
          transaction.objectStore('assets').put(asset);
          transaction.objectStore('thumbnails').put({ id: asset.id, name: asset.name, mimeType: asset.mimeType, createdAt: asset.createdAt, width: asset.width, height: asset.height, thumbnailDataUrl: asset.thumbnailDataUrl, thumbnailWidth: asset.thumbnailWidth, thumbnailHeight: asset.thumbnailHeight, thumbnailGeneratedAt: asset.thumbnailGeneratedAt, thumbnailMimeType: asset.thumbnailMimeType });
        }
        transaction.oncomplete = () => { db.close(); resolvePromise(); };
        transaction.onerror = () => rejectPromise(transaction.error);
      };
    });
  }, { projectIdValue: projectId, nowValue: now, nodesValue: nodes, edgesValue: edges, referenceUrl: productDataUrl('#b7ef43'), resultUrl: productDataUrl('#d8ff5f') });
}

async function dismissAnnouncement(page) {
  const button = page.locator('.system-announcement-close, .system-announcement-footer .primary-button').first();
  await button.waitFor({ state: 'visible', timeout: 2500 }).catch(() => undefined);
  if (await button.count()) await button.click({ force: true }).catch(() => undefined);
}

async function captureCanvas(context) {
  const page = await context.newPage();
  await page.goto(`${baseUrl}/canvas`, { waitUntil: 'domcontentloaded' });
  await seedCanvas(page);
  await page.reload({ waitUntil: 'networkidle' });
  await dismissAnnouncement(page);
  await page.waitForSelector('.workflow-canvas', { timeout: 30000 });
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="canvas-node"], .node-position').length >= 4, undefined, { timeout: 30000 });
  await page.addStyleTag({ content: canvasGlassCss });
  await page.waitForTimeout(1200);
  const path = resolve(outputDir, 'actual-canvas-reference-glass.png');
  await page.screenshot({ path, fullPage: false });
  await page.close();
  return path;
}

async function captureOperations(context) {
  const page = await context.newPage();
  await page.goto(`${baseUrl}/operations`, { waitUntil: 'networkidle' });
  await dismissAnnouncement(page);
  await page.waitForSelector('.operations-shell', { timeout: 30000 });
  await page.addStyleTag({ content: operationsGlassCss });
  await page.waitForTimeout(900);
  const path = resolve(outputDir, 'actual-operations-reference-glass.png');
  await page.screenshot({ path, fullPage: false });
  await page.close();
  return path;
}

async function captureAdmin(context) {
  const page = await context.newPage();
  await page.goto(`${baseUrl}/admin`, { waitUntil: 'networkidle' });
  await page.waitForSelector('.business-admin', { timeout: 30000 });
  await page.addStyleTag({ content: adminGlassCss });
  await page.waitForTimeout(900);
  const path = resolve(outputDir, 'actual-admin-reference-glass.png');
  await page.screenshot({ path, fullPage: false });
  await page.close();
  return path;
}

mkdirSync(outputDir, { recursive: true });
const browser = await chromium.launch({ executablePath: chromePath, headless: true });
const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1 });

try {
  await login(context);
  const canvasPath = await captureCanvas(context);
  const operationsPath = await captureOperations(context);
  const adminPath = await captureAdmin(context);
  console.log(JSON.stringify({ canvasPath, operationsPath, adminPath }, null, 2));
} finally {
  await context.close();
  await browser.close();
}
