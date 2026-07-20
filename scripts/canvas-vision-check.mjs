import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';

const url = process.env.CANVAS_VISION_URL || 'http://127.0.0.1:5175/';
const screenshotPath = resolve(process.cwd(), process.env.CANVAS_VISION_SCREENSHOT || 'artifacts/canvas-vision-check.png');
const minimizedQueueScreenshotPath = resolve(process.cwd(), process.env.CANVAS_VISION_MINIMIZED_SCREENSHOT || 'artifacts/canvas-run-queue-minimized.png');
const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const projectId = 'canvas-vision-project';
const now = new Date().toISOString();
const viewportWidth = Number(process.env.CANVAS_VISION_WIDTH || 1584);
const viewportHeight = Number(process.env.CANVAS_VISION_HEIGHT || 998);
const themeMode = process.env.CANVAS_VISION_THEME === 'light' ? 'light' : 'dark';
const codexExpanded = process.env.CANVAS_VISION_CODEX_EXPANDED === '1';
const transitionCheck = process.env.CANVAS_VISION_TRANSITION_CHECK === '1';
const releaseProbe = process.env.CANVAS_VISION_RELEASE_PROBE === '1';
const transitionScreenshotPath = resolve(process.cwd(), 'artifacts/canvas-node-morph-mid.png');
const transitionCollapseScreenshotPath = resolve(process.cwd(), 'artifacts/canvas-node-morph-collapse-mid.png');
const generatorSelectedScreenshotPath = resolve(process.cwd(), 'artifacts/canvas-generator-selected.png');
const generatorCompactScreenshotPath = resolve(process.cwd(), 'artifacts/canvas-generator-compact-ui.png');
const generatorWideScreenshotPath = resolve(process.cwd(), 'artifacts/canvas-generator-wide-content.png');
const generatorRunningScreenshotPath = resolve(process.cwd(), 'artifacts/canvas-generator-running-progress.png');
const canvasClickPersistScreenshotPath = resolve(process.cwd(), 'artifacts/canvas-node-expanded-after-canvas-click.png');
const dragFollowScreenshotPath = resolve(process.cwd(), 'artifacts/canvas-node-drag-follow.png');

function productSvg({ accent = '#9ee36e', bottleX = 292, glow = '#7ddf9b' } = {}) {
  return `
    <svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1280" viewBox="0 0 640 800">
      <defs>
        <radialGradient id="bg" cx="50%" cy="36%" r="72%"><stop stop-color="#203529"/><stop offset=".52" stop-color="#0c1510"/><stop offset="1" stop-color="#030704"/></radialGradient>
        <linearGradient id="glass" x1="0" x2="1"><stop stop-color="#172c20"/><stop offset=".42" stop-color="#3c694b"/><stop offset=".7" stop-color="#182c20"/><stop offset="1" stop-color="#07110b"/></linearGradient>
        <linearGradient id="cap" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#e8ece8"/><stop offset=".2" stop-color="#5c6660"/><stop offset=".48" stop-color="#111713"/><stop offset=".78" stop-color="#858f88"/><stop offset="1" stop-color="#151b17"/></linearGradient>
        <filter id="glow"><feGaussianBlur stdDeviation="26"/></filter>
      </defs>
      <rect width="640" height="800" fill="url(#bg)"/>
      <circle cx="320" cy="330" r="180" fill="${glow}" opacity=".11" filter="url(#glow)"/>
      <g opacity=".7" fill="#315b3c"><ellipse cx="112" cy="330" rx="30" ry="100" transform="rotate(-45 112 330)"/><ellipse cx="528" cy="370" rx="26" ry="94" transform="rotate(48 528 370)"/><ellipse cx="82" cy="590" rx="38" ry="118" transform="rotate(-68 82 590)"/><ellipse cx="548" cy="606" rx="42" ry="128" transform="rotate(64 548 606)"/></g>
      <path d="M0 650 C130 570 180 700 300 636 C430 567 484 660 640 592 V800 H0Z" fill="#07120b"/>
      <g transform="translate(${bottleX - 292} 0)">
        <rect x="244" y="184" width="96" height="105" rx="14" fill="url(#cap)"/>
        <rect x="224" y="270" width="136" height="30" rx="8" fill="#aab0ac" opacity=".75"/>
        <rect x="160" y="290" width="264" height="356" rx="38" fill="url(#glass)" stroke="#8ba395" stroke-width="4"/>
        <rect x="181" y="316" width="28" height="280" rx="13" fill="#d9eadf" opacity=".1"/>
        <rect x="202" y="402" width="180" height="132" rx="5" fill="#101712" stroke="${accent}" stroke-opacity=".38"/>
        <text x="292" y="452" fill="${accent}" font-family="Georgia,serif" font-size="26" text-anchor="middle" letter-spacing="5">FOREST</text>
        <text x="292" y="486" fill="#dbe4dc" font-family="Arial,sans-serif" font-size="13" text-anchor="middle" letter-spacing="7">NOIR</text>
        <text x="292" y="516" fill="#829486" font-family="Arial,sans-serif" font-size="8" text-anchor="middle" letter-spacing="3">EAU DE PARFUM</text>
      </g>
      <g fill="none" stroke="#9bd4aa" stroke-width="2" opacity=".35"><path d="M0 180 C160 238 110 420 0 470"/><path d="M640 136 C498 230 544 430 640 488"/></g>
    </svg>`;
}

function dataUrl(svg) {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const referenceUrl = dataUrl(productSvg({ accent: '#bedf76', bottleX: 292, glow: '#72c98e' }));
const resultUrl = dataUrl(productSvg({ accent: '#d8ff82', bottleX: 304, glow: '#9adf72' }));

const nodes = [
  {
    id: 'vision-reference', type: 'image', title: '参考图', position: { x: 105, y: 216 }, size: { width: 183, height: 240 },
    assetId: 'vision-reference-asset', outputAssetIds: ['vision-reference-asset'], imagePreviewMode: 'thumbnail', displayAspectRatio: '4:5', status: 'success', createdAt: now, updatedAt: now,
  },
  {
    id: 'vision-prompt', type: 'prompt', title: '提示词', position: { x: 102, y: 476 }, size: { width: 202, height: 186 },
    prompt: '在黑色背景下拍摄一瓶绿色香水，高端产品摄影，烟雾环境，玻璃反射，深黑的岩石底座，电影光效，超清细节。', status: 'idle', createdAt: now, updatedAt: now,
  },
  {
    id: 'vision-generator', type: 'model-call', title: '图像生成', position: { x: 394, y: 270 }, size: { width: 196, height: 284 },
    prompt: '高级香水产品摄影', referencedAssetIds: ['vision-reference-asset'], outputAssetIds: ['vision-result-asset'], imagePreviewMode: transitionCheck ? 'thumbnail' : 'hidden',
    generationConfig: { mode: 'image', providerId: 'Midjourney', model: 'MJ v6.1', aspectRatio: transitionCheck ? '16:9' : '4:5', imageSize: '1K', count: 1, strength: 40, targetDimensions: transitionCheck ? { width: 1024, height: 576 } : { width: 1024, height: 1280 } },
    generationHistory: [{ id: 'vision-history', assetId: 'vision-result-asset', mediaType: 'image', providerLabel: 'Midjourney', model: 'MJ v6.1', prompt: '高级香水产品摄影', aspectRatio: '4:5', imageSize: '1K', createdAt: now, status: 'success' }],
    status: 'success', createdAt: now, updatedAt: now,
  },
  {
    id: 'vision-result', type: 'result', title: '生成结果', position: { x: 652, y: 264 }, size: { width: 194, height: 328 },
    assetId: 'vision-result-asset', outputAssetIds: ['vision-result-asset'], displayAspectRatio: '4:5', status: 'success', createdAt: now, updatedAt: now,
  },
  {
    id: 'vision-queue-running', type: 'model-call', title: '生成任务 1', position: { x: 475, y: 634 }, size: { width: 223, height: 269 },
    prompt: '香水产品摄影运行任务', referencedAssetIds: ['vision-reference-asset'], outputAssetIds: ['vision-result-asset'], imagePreviewMode: 'hidden',
    generationConfig: { mode: 'image', providerId: 'Midjourney', model: 'MJ v6.1', aspectRatio: '4:5', imageSize: '1K', count: 1, strength: 40, targetDimensions: { width: 1024, height: 1280 } },
    generationHistory: [{ id: 'vision-running-history', assetId: 'vision-result-asset', mediaType: 'image', providerLabel: 'Midjourney', model: 'MJ v6.1', prompt: '香水产品摄影运行任务', aspectRatio: '4:5', imageSize: '1K', createdAt: now, status: 'success' }],
    status: 'running', createdAt: now, updatedAt: now,
  },
  {
    id: 'vision-queue-partial', type: 'model-call', title: '生成任务 4', position: { x: 475, y: 634 }, size: { width: 223, height: 269 },
    prompt: '香水产品摄影部分完成', referencedAssetIds: ['vision-reference-asset'], outputAssetIds: ['vision-result-asset'], imagePreviewMode: 'hidden',
    generationConfig: { mode: 'image', providerId: 'Midjourney', model: 'MJ v6.1', aspectRatio: '4:5', imageSize: '1K', count: 1, strength: 40, targetDimensions: { width: 1024, height: 1280 } },
    generationHistory: [{ id: 'vision-partial-history', assetId: 'vision-result-asset', mediaType: 'image', providerLabel: 'Midjourney', model: 'MJ v6.1', prompt: '香水产品摄影部分完成', aspectRatio: '4:5', imageSize: '1K', createdAt: now, status: 'error' }],
    status: 'error', error: '部分结果未完成', createdAt: now, updatedAt: now,
  },
  {
    id: 'vision-generator-2', type: 'model-call', title: '图像生成 2', position: { x: 475, y: 634 }, size: { width: 223, height: 269 },
    prompt: '香水产品摄影备选方案', referencedAssetIds: [], outputAssetIds: ['vision-result-asset'], imagePreviewMode: 'hidden',
    generationConfig: { mode: 'image', providerId: 'Gemini', model: 'gemini-3.1-flash-image-preview', aspectRatio: '4:5', imageSize: '1K', count: 1, strength: 40, targetDimensions: { width: 1024, height: 1280 } },
    generationHistory: [{ id: 'vision-waiting-history', assetId: 'vision-result-asset', mediaType: 'image', providerLabel: 'Gemini', model: 'gemini-3.1-flash-image-preview', prompt: '香水产品摄影备选方案', aspectRatio: '4:5', imageSize: '1K', createdAt: now, status: 'success' }],
    status: 'idle', createdAt: now, updatedAt: now,
  },
];

const edges = [
  { id: 'vision-edge-ref', fromNodeId: 'vision-reference', fromHandle: 'right', fromPortId: 'image', toNodeId: 'vision-generator', toHandle: 'reference-1', toPortId: 'references', type: 'reference' },
  { id: 'vision-edge-prompt', fromNodeId: 'vision-prompt', fromHandle: 'right', fromPortId: 'text', toNodeId: 'vision-generator', toHandle: 'input', toPortId: 'prompt', type: 'prompt' },
  { id: 'vision-edge-result', fromNodeId: 'vision-generator', fromHandle: 'right', fromPortId: 'generatedImages', toNodeId: 'vision-result', toHandle: 'input', toPortId: 'source', type: 'result' },
  { id: 'vision-edge-result-2', fromNodeId: 'vision-generator-2', fromHandle: 'right', fromPortId: 'generatedImages', toNodeId: 'vision-result', toHandle: 'bottom-right', toPortId: 'source', type: 'result' },
];

mkdirSync(resolve(process.cwd(), 'artifacts'), { recursive: true });

const browser = await chromium.launch({ executablePath: chromePath, headless: true });
const page = await browser.newPage({ viewport: { width: viewportWidth, height: viewportHeight }, deviceScaleFactor: 1 });
await page.goto(url, { waitUntil: 'domcontentloaded' });
await page.evaluate(async ({ projectIdValue, nodesValue, edgesValue, nowValue, referenceDataUrl, resultDataUrl, codexExpandedValue, themeModeValue }) => {
  localStorage.setItem('dark-ai-projects-v1', JSON.stringify([{ id: projectIdValue, name: 'Canvas Smoke Project', createdAt: Date.now(), updatedAt: Date.now() }]));
  localStorage.setItem('dark-ai-current-project-id-v1', JSON.stringify(projectIdValue));
  localStorage.setItem('dark-ai-current-view-v1', JSON.stringify('canvas'));
  localStorage.setItem('dark-ai-current-screen-v1', JSON.stringify('canvas'));
  localStorage.setItem('dark-ai-canvas-theme-mode-v1', JSON.stringify(themeModeValue));
  if (codexExpandedValue) {
    localStorage.setItem('dark-ai-assistant-sidebar-collapsed-v2', JSON.stringify(false));
    localStorage.setItem('ai-canvas-agent-engine-v1', JSON.stringify({
      engine: 'codex-sidecar',
      codexAuthMode: 'default',
      reasoningEffort: 'medium',
      model: 'gpt-5.5',
      speed: 'auto',
      codexImageSettings: {
        backend: 'openai-image-api',
        aspectRatio: '1:1',
        imageSize: '2K',
      },
    }));
  }
  localStorage.setItem(`dark-ai-director-workflow-v2:${projectIdValue}`, JSON.stringify({
    viewport: { x: 92, y: 76, zoom: 0.86 }, logs: [], canvasNodes: nodesValue, canvasEdges: edgesValue,
    imageProviders: [{ id: 'Midjourney', label: 'Midjourney', type: 'openai', baseUrl: 'https://example.invalid/v1', apiKey: '', model: 'MJ v6.1', modelList: ['MJ v6.1'] }], activeImageProviderId: 'Midjourney',
    selectedCanvasNodeId: 'vision-result', selectedCanvasNodeIds: ['vision-result'], canvasPrefs: { compactTopbar: false, reduceTransparency: false, showMinimap: true },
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
        { id: 'vision-reference-asset', name: 'perfume_ref.jpg', dataUrl: referenceDataUrl },
        { id: 'vision-result-asset', name: 'result_001.png', dataUrl: resultDataUrl },
      ];
      for (const record of records) {
        const asset = { ...record, mimeType: 'image/svg+xml', createdAt: nowValue, width: 1024, height: 1280, previewDataUrl: record.dataUrl, previewWidth: 640, previewHeight: 800, previewGeneratedAt: nowValue, thumbnailDataUrl: record.dataUrl, thumbnailWidth: 320, thumbnailHeight: 400, thumbnailGeneratedAt: nowValue, thumbnailMimeType: 'image/svg+xml' };
        transaction.objectStore('assets').put(asset);
        transaction.objectStore('thumbnails').put({ id: asset.id, name: asset.name, mimeType: asset.mimeType, createdAt: asset.createdAt, width: asset.width, height: asset.height, thumbnailDataUrl: asset.thumbnailDataUrl, thumbnailWidth: asset.thumbnailWidth, thumbnailHeight: asset.thumbnailHeight, thumbnailGeneratedAt: asset.thumbnailGeneratedAt, thumbnailMimeType: asset.thumbnailMimeType });
      }
      transaction.oncomplete = () => { db.close(); resolvePromise(); };
      transaction.onerror = () => rejectPromise(transaction.error);
    };
  });
}, {
  projectIdValue: projectId,
  nodesValue: nodes,
  edgesValue: edges,
  nowValue: now,
  referenceDataUrl: referenceUrl,
  resultDataUrl: resultUrl,
  codexExpandedValue: codexExpanded,
  themeModeValue: themeMode,
});

await page.reload({ waitUntil: 'networkidle' });
const announcementDismiss = page.locator('.system-announcement-modal .primary-button').first();
await announcementDismiss.waitFor({ state: 'visible', timeout: 3_000 }).catch(() => undefined);
if (await announcementDismiss.count()) {
  await announcementDismiss.click({ force: true });
}
await page.waitForSelector('[data-testid="canvas-run-queue"]', { timeout: 20_000 });
if (codexExpanded) {
  await page.waitForSelector('.workflow-canvas.codex-sidecar-expanded .ai-assistant-sidebar:not(.is-collapsed)', { timeout: 20_000 });
}
await page.waitForTimeout(1_500);
const readWorldTransform = () => page.locator('.canvas-world').evaluate((element) => element.style.transform);
const readQueueScroll = () => page.locator('.canvas-run-queue-list').evaluate((element) => ({
  scrollTop: element.scrollTop,
  scrollHeight: element.scrollHeight,
  clientHeight: element.clientHeight,
}));
const queueBeforeWheel = await readWorldTransform();
const queueScrollBefore = await readQueueScroll();
const queueBox = await page.locator('[data-testid="canvas-run-queue"]').boundingBox();
if (!queueBox) {
  throw new Error('Unable to resolve run queue bounds for wheel isolation check.');
}
await page.mouse.move(queueBox.x + queueBox.width / 2, queueBox.y + queueBox.height / 2);
await page.mouse.wheel(0, 360);
await page.waitForTimeout(260);
const queueAfterWheel = await readWorldTransform();
const queueScrollAfter = await readQueueScroll();
if (queueAfterWheel !== queueBeforeWheel) {
  throw new Error(`Run queue wheel leaked into canvas zoom: ${JSON.stringify({ queueBeforeWheel, queueAfterWheel })}`);
}
if (queueScrollBefore.scrollHeight > queueScrollBefore.clientHeight && queueScrollAfter.scrollTop <= queueScrollBefore.scrollTop) {
  throw new Error(`Run queue did not consume wheel scrolling: ${JSON.stringify({ queueScrollBefore, queueScrollAfter })}`);
}

await page.getByRole('button', { name: '最小化运行队列' }).click();
await page.locator('.canvas-run-queue-trigger').waitFor({ state: 'visible', timeout: 5_000 });
if (await page.locator('[data-testid="canvas-run-queue"]').count()) {
  throw new Error('Run queue remained expanded after minimizing.');
}
await page.locator('.canvas-run-queue-trigger').click();
await page.locator('[data-testid="canvas-run-queue"]').waitFor({ state: 'visible', timeout: 5_000 });

await page.mouse.click(Math.min(800, viewportWidth * 0.5), 180);
await page.getByRole('button', { name: '最小化运行队列' }).click();
await page.locator('.canvas-run-queue-trigger').waitFor({ state: 'visible', timeout: 5_000 });
const minimizedDockMetrics = await page.evaluate(() => {
  const queueTrigger = document.querySelector('.canvas-run-queue-trigger');
  const assistant = document.querySelector('.ai-assistant-sidebar.is-collapsed');
  if (!(queueTrigger instanceof HTMLElement) || !(assistant instanceof HTMLElement)) return undefined;
  const queueRect = queueTrigger.getBoundingClientRect();
  const assistantRect = assistant.getBoundingClientRect();
  return {
    queue: { left: queueRect.left, top: queueRect.top, right: queueRect.right, bottom: queueRect.bottom },
    assistant: { left: assistantRect.left, top: assistantRect.top, right: assistantRect.right, bottom: assistantRect.bottom },
    hasInspector: Boolean(document.querySelector('.canvas-inspector')),
    rightAligned: Math.abs(queueRect.right - assistantRect.right) <= 1,
    overlaps: !(queueRect.right <= assistantRect.left || queueRect.left >= assistantRect.right || queueRect.bottom <= assistantRect.top || queueRect.top >= assistantRect.bottom),
  };
});
if ((!codexExpanded && (!minimizedDockMetrics || minimizedDockMetrics.hasInspector || !minimizedDockMetrics.rightAligned)) || minimizedDockMetrics?.overlaps) {
  throw new Error(`Minimized queue overlapped the collapsed assistant: ${JSON.stringify(minimizedDockMetrics)}`);
}
await page.screenshot({ path: minimizedQueueScreenshotPath, fullPage: true });
await page.locator('.canvas-run-queue-trigger').click();
await page.locator('[data-testid="canvas-run-queue"]').waitFor({ state: 'visible', timeout: 5_000 });
const compactGeneratorCard = page.locator('[data-node-id="vision-generator"] > [data-testid="canvas-node-card"]');
const compactGeneratorBefore = await compactGeneratorCard.getAttribute('class');
const compactGeneratorBeforeBox = await compactGeneratorCard.boundingBox();
if (!compactGeneratorBefore?.includes('is-compact-generator-config') || !compactGeneratorBeforeBox) {
  throw new Error(`Generator did not render its compact summary state: ${JSON.stringify({ className: compactGeneratorBefore, box: compactGeneratorBeforeBox })}`);
}
const readCompactGeneratorUi = (locator) => locator.evaluate((card) => {
  const rectFor = (selector) => {
    const target = card.querySelector(selector);
    if (!(target instanceof HTMLElement)) return null;
    const rect = target.getBoundingClientRect();
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
  };
  const progressFill = card.querySelector('.compact-generator-progress-track > i');
  const progressTrack = card.querySelector('.compact-generator-progress-track');
  const model = card.querySelector('.compact-generator-model-copy > strong');
  const cardRect = card.getBoundingClientRect();
  return {
    card: { x: cardRect.x, y: cardRect.y, width: cardRect.width, height: cardRect.height },
    header: rectFor('.compact-generator-card-header'),
    body: rectFor('.compact-generator-card-body'),
    footer: rectFor('.compact-generator-card-footer'),
    overview: rectFor('.compact-generator-overview'),
    preview: rectFor('.compact-generator-output-preview'),
    previewFrame: rectFor('.compact-generator-output-frame'),
    previewImageCount: card.querySelectorAll('.compact-generator-output-frame .free-image').length,
    previewCaption: card.querySelector('.compact-generator-output-caption')?.textContent?.trim(),
    progressLabel: card.querySelector('.compact-generator-progress-label')?.textContent?.trim(),
    progressText: card.querySelector('.compact-generator-card-footer')?.textContent?.trim(),
    progressAnimationName: progressFill instanceof HTMLElement ? getComputedStyle(progressFill).animationName : null,
    progressAnimationDuration: progressFill instanceof HTMLElement ? getComputedStyle(progressFill).animationDuration : null,
    progressTransform: progressFill instanceof HTMLElement ? getComputedStyle(progressFill).transform : null,
    progressTrackBoxShadow: progressTrack instanceof HTMLElement ? getComputedStyle(progressTrack).boxShadow : null,
    progressHeadAnimationName: progressFill instanceof HTMLElement ? getComputedStyle(progressFill, '::after').animationName : null,
    progressHeadContent: progressFill instanceof HTMLElement ? getComputedStyle(progressFill, '::after').content : null,
    actionLabel: card.querySelector('.compact-generator-progress-action')?.textContent?.trim(),
    modelText: model?.textContent?.trim(),
    modelFullyVisible: model instanceof HTMLElement
      ? model.scrollHeight <= model.clientHeight + 1 && model.scrollWidth <= model.clientWidth + 1
      : false,
    referenceAddVisible: Boolean(card.querySelector('.compact-generator-reference-add')),
  };
});
const readEdgeAnchorAlignment = (nodeId, edgeId, handle = 'right') => page.evaluate(({ nodeIdValue, edgeIdValue, handleValue }) => {
  const handleElement = document.querySelector(
    `[data-node-id="${nodeIdValue}"] .connection-handle[data-connect-handle="${handleValue}"]`,
  );
  const edgeElement = document.querySelector(`.canvas-edge[data-edge-id="${edgeIdValue}"]`);
  if (!(handleElement instanceof HTMLElement) || !(edgeElement instanceof SVGPathElement)) {
    return null;
  }
  const handleRect = handleElement.getBoundingClientRect();
  const edgePoint = edgeElement.getPointAtLength(0);
  const edgeMatrix = edgeElement.getScreenCTM();
  if (!edgeMatrix) {
    return null;
  }
  const edgeStart = new DOMPoint(edgePoint.x, edgePoint.y).matrixTransform(edgeMatrix);
  const handleCenter = {
    x: handleRect.left + handleRect.width / 2,
    y: handleRect.top + handleRect.height / 2,
  };
  return {
    handleCenter,
    edgeStart: { x: edgeStart.x, y: edgeStart.y },
    delta: {
      x: edgeStart.x - handleCenter.x,
      y: edgeStart.y - handleCenter.y,
      distance: Math.hypot(edgeStart.x - handleCenter.x, edgeStart.y - handleCenter.y),
    },
  };
}, { nodeIdValue: nodeId, edgeIdValue: edgeId, handleValue: handle });
const compactGeneratorUiBefore = await readCompactGeneratorUi(compactGeneratorCard);
if (
  !compactGeneratorUiBefore.overview ||
  !compactGeneratorUiBefore.preview ||
  !compactGeneratorUiBefore.previewFrame ||
  compactGeneratorUiBefore.previewImageCount !== 1 ||
  compactGeneratorUiBefore.progressLabel !== '生成完成' ||
  compactGeneratorUiBefore.actionLabel !== '查看结果' ||
  /\d+%/.test(compactGeneratorUiBefore.progressText ?? '')
) {
  throw new Error(`Compact generator professional UI is incomplete: ${JSON.stringify(compactGeneratorUiBefore)}`);
}
await compactGeneratorCard.locator('.compact-generator-progress-action').click();
await page.waitForTimeout(320);
const expandedGeneratorClass = await compactGeneratorCard.getAttribute('class');
const expandedGeneratorBox = await compactGeneratorCard.boundingBox();
const expandedGeneratorEdgeAlignment = await readEdgeAnchorAlignment('vision-generator', 'vision-edge-result');
await page.screenshot({ path: generatorSelectedScreenshotPath, fullPage: true });
if (expandedGeneratorClass?.includes('is-compact-generator-config') || !expandedGeneratorBox || Math.abs(expandedGeneratorBox.height - compactGeneratorBeforeBox.height) <= 20) {
  throw new Error(`Generator did not expand into its selected workbench state: ${JSON.stringify({ compactGeneratorBefore, compactGeneratorBeforeBox, expandedGeneratorClass, expandedGeneratorBox })}`);
}
if (!expandedGeneratorEdgeAlignment || expandedGeneratorEdgeAlignment.delta.distance > 2) {
  throw new Error(`Expanded generator edge missed its output handle: ${JSON.stringify(expandedGeneratorEdgeAlignment)}`);
}
await page.mouse.click(Math.min(800, viewportWidth * 0.5), 180);
await page.waitForTimeout(320);
const restoredCompactGeneratorCard = page.locator('[data-node-id="vision-generator"] > [data-testid="canvas-node-card"]');
const restoredGeneratorClass = await restoredCompactGeneratorCard.getAttribute('class');
const restoredGeneratorBox = await restoredCompactGeneratorCard.boundingBox();
const compactGeneratorEdgeAlignment = await readEdgeAnchorAlignment('vision-generator', 'vision-edge-result');
if (!restoredGeneratorClass?.includes('is-compact-generator-config') || !restoredGeneratorBox || Math.abs(restoredGeneratorBox.height - expandedGeneratorBox.height) <= 20) {
  throw new Error(`Generator did not restore its compact summary state: ${JSON.stringify({ restoredGeneratorClass, restoredGeneratorBox, expandedGeneratorBox })}`);
}
if (!compactGeneratorEdgeAlignment || compactGeneratorEdgeAlignment.delta.distance > 2) {
  throw new Error(`Compact generator edge missed its output handle: ${JSON.stringify(compactGeneratorEdgeAlignment)}`);
}
await restoredCompactGeneratorCard.screenshot({ path: generatorCompactScreenshotPath });
const originalCompactWidth = await restoredCompactGeneratorCard.evaluate((card) => {
  const previousWidth = card.style.width;
  card.style.width = '420px';
  return previousWidth;
});
await page.waitForTimeout(80);
const wideCompactGeneratorUi = await readCompactGeneratorUi(restoredCompactGeneratorCard);
await restoredCompactGeneratorCard.screenshot({ path: generatorWideScreenshotPath });
const wideSectionRatios = {
  header: (wideCompactGeneratorUi.header?.width ?? 0) / wideCompactGeneratorUi.card.width,
  body: (wideCompactGeneratorUi.body?.width ?? 0) / wideCompactGeneratorUi.card.width,
  footer: (wideCompactGeneratorUi.footer?.width ?? 0) / wideCompactGeneratorUi.card.width,
};
if (Object.values(wideSectionRatios).some((ratio) => ratio < 0.95)) {
  throw new Error(`Wide compact generator left excessive side gutters: ${JSON.stringify({ wideCompactGeneratorUi, wideSectionRatios })}`);
}
await restoredCompactGeneratorCard.evaluate((card, width) => {
  card.style.width = width;
}, originalCompactWidth);
await page.waitForTimeout(50);
const runningCompactGeneratorCard = page.locator('[data-node-id="vision-queue-running"] > [data-testid="canvas-node-card"]');
const runningCompactGeneratorUi = await readCompactGeneratorUi(runningCompactGeneratorCard);
if (
  runningCompactGeneratorUi.progressLabel !== '模型生成中' ||
  runningCompactGeneratorUi.actionLabel !== '查看进度' ||
  runningCompactGeneratorUi.progressAnimationName !== 'compactGeneratorProgressSweep' ||
  runningCompactGeneratorUi.progressAnimationDuration !== '1.35s' ||
  runningCompactGeneratorUi.progressHeadAnimationName !== 'compactGeneratorProgressHeadPulse' ||
  runningCompactGeneratorUi.progressHeadContent === 'none' ||
  /\d+%/.test(runningCompactGeneratorUi.progressText ?? '')
) {
  throw new Error(`Running generator UI exposed fake or incomplete progress: ${JSON.stringify(runningCompactGeneratorUi)}`);
}
const runningFrameZIndex = await runningCompactGeneratorCard.evaluate((card) => {
  const frame = card.parentElement;
  if (!(frame instanceof HTMLElement)) return { value: '', priority: '' };
  const previous = {
    value: frame.style.getPropertyValue('z-index'),
    priority: frame.style.getPropertyPriority('z-index'),
  };
  frame.style.setProperty('z-index', '90', 'important');
  return previous;
});
const runningBlockerFrames = page.locator([
  '[data-testid="canvas-node"][data-node-id="vision-queue-partial"]',
  '[data-testid="canvas-node"][data-node-id="vision-generator-2"]',
].join(', '));
const runningBlockerVisibility = await runningBlockerFrames.evaluateAll((frames) => frames.map((frame) => {
  if (!(frame instanceof HTMLElement)) return '';
  const previous = frame.style.visibility;
  frame.style.visibility = 'hidden';
  return previous;
}));
await page.waitForTimeout(50);
await runningCompactGeneratorCard.locator('.compact-generator-card-footer').hover();
const runningCompactGeneratorHoverUi = await readCompactGeneratorUi(runningCompactGeneratorCard);
if (
  runningCompactGeneratorHoverUi.progressAnimationDuration !== '0.92s' ||
  runningCompactGeneratorHoverUi.progressTrackBoxShadow === runningCompactGeneratorUi.progressTrackBoxShadow
) {
  throw new Error(`Running progress did not respond to hover: ${JSON.stringify({ rest: runningCompactGeneratorUi, hover: runningCompactGeneratorHoverUi })}`);
}
await runningCompactGeneratorCard.screenshot({ path: generatorRunningScreenshotPath });
await page.mouse.move(800, 180);
await runningCompactGeneratorCard.evaluate((card, zIndex) => {
  const frame = card.parentElement;
  if (frame instanceof HTMLElement) {
    if (zIndex.value) frame.style.setProperty('z-index', zIndex.value, zIndex.priority);
    else frame.style.removeProperty('z-index');
  }
}, runningFrameZIndex);
await runningBlockerFrames.evaluateAll((frames, visibility) => {
  frames.forEach((frame, index) => {
    if (!(frame instanceof HTMLElement)) return;
    frame.style.visibility = visibility[index] ?? '';
  });
}, runningBlockerVisibility);
const longModelCompactGeneratorUi = await readCompactGeneratorUi(
  page.locator('[data-node-id="vision-generator-2"] > [data-testid="canvas-node-card"]'),
);
if (
  longModelCompactGeneratorUi.modelText !== 'gemini-3.1-flash-image-preview' ||
  !longModelCompactGeneratorUi.modelFullyVisible ||
  !longModelCompactGeneratorUi.referenceAddVisible
) {
  throw new Error(`Compact generator clipped its model or optional reference action: ${JSON.stringify(longModelCompactGeneratorUi)}`);
}
const compactGeneratorUi = {
  success: compactGeneratorUiBefore,
  wide: { ...wideCompactGeneratorUi, sectionRatios: wideSectionRatios },
  running: runningCompactGeneratorUi,
  runningHover: runningCompactGeneratorHoverUi,
  longModel: longModelCompactGeneratorUi,
};
const compactGeneratorState = {
  compactHeight: Math.round(compactGeneratorBeforeBox.height),
  expandedHeight: Math.round(expandedGeneratorBox.height),
  restoredHeight: Math.round(restoredGeneratorBox.height),
  expandedEdgeAlignment: expandedGeneratorEdgeAlignment,
  compactEdgeAlignment: compactGeneratorEdgeAlignment,
};
const queueInteractionMetrics = {
  wheelTransformStable: queueAfterWheel === queueBeforeWheel,
  listScrollable: queueScrollBefore.scrollHeight > queueScrollBefore.clientHeight,
  listScrollDelta: queueScrollAfter.scrollTop - queueScrollBefore.scrollTop,
  restoredAfterMinimize: true,
  minimizedDockMetrics,
};
let releaseProbeMetrics;
if (releaseProbe) {
  const probeNode = page.locator('[data-node-id="vision-prompt"] [data-testid="canvas-node-card"]').first();
  const readProbeState = () => probeNode.evaluate((card) => {
    const frame = card.closest('[data-testid="canvas-node"]');
    const rect = card.getBoundingClientRect();
    const cardComputed = getComputedStyle(card);
    const frameComputed = frame ? getComputedStyle(frame) : undefined;
    return {
      rect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
      cardTransform: cardComputed.transform,
      cardTransition: cardComputed.transition,
      frameTransform: frameComputed?.transform,
      frameTransition: frameComputed?.transition,
      frameClassName: frame?.className,
      animationCount: frame?.getAnimations({ subtree: true }).length ?? 0,
    };
  });
  const box = await probeNode.boundingBox();
  if (!box) {
    throw new Error('Unable to resolve the release probe node bounds.');
  }
  const start = { x: box.x + 18, y: box.y + 18 };
  const before = await readProbeState();
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + 96, start.y + 64);
  await page.waitForTimeout(40);
  const during = await readProbeState();
  await page.mouse.up();
  const immediate = await readProbeState();
  await page.waitForTimeout(50);
  const after50 = await readProbeState();
  await page.waitForTimeout(180);
  const after230 = await readProbeState();
  releaseProbeMetrics = { before, during, immediate, after50, after230 };
  if (
    immediate.frameClassName?.includes('is-selected') ||
    Math.abs(immediate.rect.width - during.rect.width) > 1 ||
    Math.abs(immediate.rect.height - during.rect.height) > 1 ||
    Math.abs(after230.rect.left - immediate.rect.left) > 1 ||
    Math.abs(after230.rect.top - immediate.rect.top) > 1 ||
    after230.animationCount > 0
  ) {
    throw new Error(`Node changed presentation after drag release: ${JSON.stringify(releaseProbeMetrics)}`);
  }
}
let transitionMetrics;
if (transitionCheck) {
  const transitionNodeId = 'vision-generator';
  const readNodeDimensions = (nodeId) => page.locator(`[data-node-id="${nodeId}"] [data-testid="canvas-node-card"]`).first().evaluate((card) => {
    const rect = card.getBoundingClientRect();
    const previewRect = card.querySelector('.node-preview-stage')?.getBoundingClientRect();
    return {
      rect: { width: rect.width, height: rect.height },
      previewRect: previewRect ? { width: previewRect.width, height: previewRect.height } : undefined,
    };
  });
  const readTransitionState = () => page.locator(`[data-node-id="${transitionNodeId}"] [data-testid="canvas-node-card"]`).first().evaluate((card) => {
    const rect = card.getBoundingClientRect();
    const previewRect = card.querySelector('.node-preview-stage')?.getBoundingClientRect();
    const frame = card.closest('[data-testid="canvas-node"]');
    const computed = getComputedStyle(card);
    const frameComputed = frame ? getComputedStyle(frame) : undefined;
    return {
      rect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
      previewRect: previewRect
        ? { left: previewRect.left, top: previewRect.top, width: previewRect.width, height: previewRect.height }
        : undefined,
      morph: frame?.getAttribute('data-node-selection-morph'),
      animationCount: frame?.getAnimations({ subtree: true }).length ?? 0,
      frameAnimationCount: frame?.getAnimations().length ?? 0,
      frameClassName: frame?.className,
      frameInlineTransform: frame instanceof HTMLElement ? frame.style.transform : undefined,
      frameTransitionDuration: frameComputed?.transitionDuration,
      frameAnimationName: frameComputed?.animationName,
      transform: computed.transform,
      translate: computed.translate,
      scale: computed.scale,
      opacity: computed.opacity,
      frameTransform: frameComputed?.transform,
      frameOpacity: frameComputed?.opacity,
    };
  });

  const before = await readTransitionState();
  await page.locator(`[data-node-id="${transitionNodeId}"] [data-testid="canvas-node-card"]`).first().click({ position: { x: 12, y: 12 } });
  await page.waitForTimeout(110);
  const mid = await readTransitionState();
  await page.screenshot({ path: transitionScreenshotPath, fullPage: true });
  await page.waitForTimeout(460);
  const after = await readTransitionState();
  await page.mouse.click(1_090, 840);
  await page.waitForTimeout(120);
  const afterCanvasClick = await readTransitionState();
  await page.screenshot({ path: canvasClickPersistScreenshotPath, fullPage: true });
  const referenceBefore = await readNodeDimensions('vision-reference');
  await page.locator('[data-node-id="vision-reference"] [data-testid="canvas-node-card"]').first().click({ position: { x: 12, y: 12 } });
  await page.waitForTimeout(90);
  const collapseMid = await readTransitionState();
  await page.screenshot({ path: transitionCollapseScreenshotPath, fullPage: true });
  await page.waitForTimeout(360);
  const collapseAfter = await readTransitionState();
  const referenceSelected = await readNodeDimensions('vision-reference');

  const transitionNode = page.locator(`[data-node-id="${transitionNodeId}"] [data-testid="canvas-node-card"]`).first();
  await transitionNode.dispatchEvent('click');
  await page.waitForTimeout(80);
  const referenceDeselected = await readNodeDimensions('vision-reference');
  const dragMorphBeforePointer = await readTransitionState();
  const dragBox = await transitionNode.boundingBox();
  if (!dragBox) {
    throw new Error('Unable to resolve the image node bounds for drag verification.');
  }
  const dragStart = {
    x: dragBox.x + Math.min(24, dragBox.width / 2),
    y: dragBox.y + Math.min(24, dragBox.height / 2),
  };
  await page.mouse.move(dragStart.x, dragStart.y);
  await page.mouse.down();
  await page.mouse.move(dragStart.x + 72, dragStart.y + 46);
  await page.waitForTimeout(50);
  const dragFirstMove = await readTransitionState();
  await page.mouse.move(dragStart.x + 126, dragStart.y + 78);
  await page.waitForTimeout(50);
  const dragSecondMove = await readTransitionState();
  await page.screenshot({ path: dragFollowScreenshotPath, fullPage: true });
  await page.mouse.up();
  await page.waitForTimeout(80);
  const dragAfterRelease = await readTransitionState();
  transitionMetrics = {
    before,
    mid,
    after,
    afterCanvasClick,
    collapseMid,
    collapseAfter,
    referenceBefore,
    referenceSelected,
    referenceDeselected,
    dragMorphBeforePointer,
    dragFirstMove,
    dragSecondMove,
    dragAfterRelease,
    transitionScreenshotPath,
    transitionCollapseScreenshotPath,
    canvasClickPersistScreenshotPath,
    dragFollowScreenshotPath,
  };

  if (
    mid.morph ||
    mid.frameAnimationCount > 0 ||
    after.morph ||
    Math.abs(mid.rect.width - before.rect.width) > 1 ||
    Math.abs(mid.rect.height - before.rect.height) > 1 ||
    Math.abs(after.rect.width - before.rect.width) > 1 ||
    Math.abs(after.rect.height - before.rect.height) > 1 ||
    Math.abs((after.previewRect?.width ?? 0) - (before.previewRect?.width ?? 0)) > 1 ||
    Math.abs((after.previewRect?.height ?? 0) - (before.previewRect?.height ?? 0)) > 1
  ) {
    throw new Error(`Image node size changed when selected: ${JSON.stringify(transitionMetrics)}`);
  }
  if (
    afterCanvasClick.morph ||
    afterCanvasClick.frameAnimationCount > 0 ||
    Math.abs(afterCanvasClick.rect.width - before.rect.width) > 1 ||
    Math.abs(afterCanvasClick.rect.height - before.rect.height) > 1 ||
    Math.abs((afterCanvasClick.previewRect?.width ?? 0) - (before.previewRect?.width ?? 0)) > 1 ||
    Math.abs((afterCanvasClick.previewRect?.height ?? 0) - (before.previewRect?.height ?? 0)) > 1
  ) {
    throw new Error(`Image node size changed after a canvas click: ${JSON.stringify(transitionMetrics)}`);
  }
  if (
    collapseMid.morph ||
    collapseMid.frameAnimationCount > 0 ||
    collapseAfter.morph ||
    collapseAfter.frameAnimationCount > 0 ||
    Math.abs(collapseMid.rect.width - before.rect.width) > 1 ||
    Math.abs(collapseMid.rect.height - before.rect.height) > 1 ||
    Math.abs(collapseAfter.rect.width - before.rect.width) > 1 ||
    Math.abs(collapseAfter.rect.height - before.rect.height) > 1 ||
    Math.abs((collapseAfter.previewRect?.width ?? 0) - (before.previewRect?.width ?? 0)) > 1 ||
    Math.abs((collapseAfter.previewRect?.height ?? 0) - (before.previewRect?.height ?? 0)) > 1
  ) {
    throw new Error(`Image node size changed after selecting another node: ${JSON.stringify(transitionMetrics)}`);
  }
  if (
    Math.abs(referenceSelected.rect.width - referenceBefore.rect.width) > 1 ||
    Math.abs(referenceSelected.rect.height - referenceBefore.rect.height) > 1 ||
    Math.abs((referenceSelected.previewRect?.width ?? 0) - (referenceBefore.previewRect?.width ?? 0)) > 1 ||
    Math.abs((referenceSelected.previewRect?.height ?? 0) - (referenceBefore.previewRect?.height ?? 0)) > 1 ||
    Math.abs(referenceDeselected.rect.width - referenceBefore.rect.width) > 1 ||
    Math.abs(referenceDeselected.rect.height - referenceBefore.rect.height) > 1 ||
    Math.abs((referenceDeselected.previewRect?.width ?? 0) - (referenceBefore.previewRect?.width ?? 0)) > 1 ||
    Math.abs((referenceDeselected.previewRect?.height ?? 0) - (referenceBefore.previewRect?.height ?? 0)) > 1
  ) {
    throw new Error(`Reference image node size changed across selection states: ${JSON.stringify(transitionMetrics)}`);
  }
  if (
    dragMorphBeforePointer.morph ||
    dragMorphBeforePointer.frameAnimationCount > 0 ||
    Math.abs(dragMorphBeforePointer.rect.width - before.rect.width) > 1 ||
    Math.abs(dragMorphBeforePointer.rect.height - before.rect.height) > 1
  ) {
    throw new Error(`Image node was not stable before drag verification: ${JSON.stringify(transitionMetrics)}`);
  }
  if (
    dragFirstMove.morph ||
    dragFirstMove.frameAnimationCount > 0 ||
    !dragFirstMove.frameClassName?.includes('is-dragging') ||
    dragFirstMove.frameTransitionDuration !== '0s' ||
    dragFirstMove.frameAnimationName !== 'none'
  ) {
    throw new Error(`Node drag did not interrupt movement animation immediately: ${JSON.stringify(transitionMetrics)}`);
  }
  if (
    Math.abs(dragSecondMove.rect.left - dragFirstMove.rect.left) < 20 ||
    Math.abs(dragSecondMove.rect.top - dragFirstMove.rect.top) < 12
  ) {
    throw new Error(`Node did not track consecutive pointer moves directly: ${JSON.stringify(transitionMetrics)}`);
  }
  if (
    dragAfterRelease.morph ||
    Math.abs(dragAfterRelease.rect.left - dragSecondMove.rect.left) > 1 ||
    Math.abs(dragAfterRelease.rect.top - dragSecondMove.rect.top) > 1
  ) {
    throw new Error(`Node position continued animating after drag release: ${JSON.stringify(transitionMetrics)}`);
  }
}
const readGenerationMotion = () => page.evaluate(() => {
  const node = document.querySelector('[data-node-id="vision-queue-running"][data-canvas-node-status="running"]');
  const activity = node?.querySelector('.canvas-node-generation-activity');
  const statusDot = node?.querySelector('.compact-generator-card-status.is-running > i, .canvas-node-status-dot--running');
  const progressFill = node?.querySelector('.compact-generator-progress-track.is-running > i');
  if (!(activity instanceof HTMLElement) || !(statusDot instanceof HTMLElement) || !(progressFill instanceof HTMLElement)) {
    return null;
  }
  const frameStyle = getComputedStyle(activity, '::before');
  const trackStyle = getComputedStyle(activity, '::after');
  const dotStyle = getComputedStyle(statusDot);
  return {
    frameAnimationName: frameStyle.animationName,
    framePosition: frameStyle.backgroundPosition,
    trackAnimationName: trackStyle.animationName,
    trackPosition: trackStyle.backgroundPosition,
    dotAnimationName: dotStyle.animationName,
    progressAnimationName: getComputedStyle(progressFill).animationName,
    progressTransform: getComputedStyle(progressFill).transform,
    progressHeadAnimationName: getComputedStyle(progressFill, '::after').animationName,
    pointerEvents: getComputedStyle(activity).pointerEvents,
  };
});
const generationMotionStart = await readGenerationMotion();
await page.waitForTimeout(240);
const generationMotionEnd = await readGenerationMotion();
const generationMotion = {
  start: generationMotionStart,
  end: generationMotionEnd,
  frameMoved: generationMotionStart?.framePosition !== generationMotionEnd?.framePosition,
  trackMoved: generationMotionStart?.trackPosition !== generationMotionEnd?.trackPosition,
  progressMoved: generationMotionStart?.progressTransform !== generationMotionEnd?.progressTransform,
};
if (
  !generationMotionStart ||
  !generationMotionEnd ||
  generationMotionStart.frameAnimationName !== 'canvasNodeGenerationFrameSweep' ||
  generationMotionStart.trackAnimationName !== 'canvasNodeGenerationTrack' ||
  generationMotionStart.dotAnimationName !== 'canvasNodeGenerationPulse' ||
  generationMotionStart.progressAnimationName !== 'compactGeneratorProgressSweep' ||
  generationMotionStart.progressHeadAnimationName !== 'compactGeneratorProgressHeadPulse' ||
  generationMotionStart.pointerEvents !== 'none' ||
  (!generationMotion.frameMoved && !generationMotion.trackMoved) ||
  !generationMotion.progressMoved
) {
  throw new Error(`Running generator motion is unavailable: ${JSON.stringify(generationMotion)}`);
}

const longQueueModelProbe = '图像生成 · gemini-3.1-flash-image-preview';
const queueModelProbe = page.locator('.canvas-run-queue-item.is-success .canvas-run-queue-item-model').first();
if (await queueModelProbe.count()) {
  await queueModelProbe.evaluate((element, value) => {
    element.textContent = value;
  }, longQueueModelProbe);
  await page.waitForTimeout(50);
}

const metrics = await page.evaluate(() => ({
  queueItems: document.querySelectorAll('[data-testid="canvas-run-queue-item"]').length,
  hasComparison: Boolean(document.querySelector('[data-testid="canvas-task-comparison"]')),
  nodeCount: document.querySelectorAll('[data-testid="canvas-node"]').length,
  edges: Array.from(document.querySelectorAll('.canvas-edge[data-edge-id]')).map((element) => ({
    id: element.getAttribute('data-edge-id'),
    d: element.getAttribute('d'),
    display: getComputedStyle(element).display,
    visibility: getComputedStyle(element).visibility,
    opacity: getComputedStyle(element).opacity,
  })),
  inspectorVisible: Boolean(document.querySelector('.canvas-inspector') && getComputedStyle(document.querySelector('.canvas-inspector')).display !== 'none'),
  resultHandles: Array.from(document.querySelectorAll('[data-node-id="vision-result"] [data-connect-handle]')).map((element) => ({
    handle: element.getAttribute('data-connect-handle'),
    rect: (() => {
      const rect = element.getBoundingClientRect();
      return { x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.width), height: Math.round(rect.height) };
    })(),
  })),
  allHandles: Array.from(document.querySelectorAll('[data-connect-handle], .connection-handle--prompt-input')).map((element) => {
    const rect = element.getBoundingClientRect();
    return {
      nodeId: element.closest('[data-testid="canvas-node"]')?.getAttribute('data-node-id'),
      handle: element.getAttribute('data-connect-handle') ?? 'prompt-input',
      x: Math.round(rect.x),
      y: Math.round(rect.y),
      width: Math.round(rect.width),
      height: Math.round(rect.height),
      centerX: Math.round(rect.x + rect.width / 2),
      centerY: Math.round(rect.y + rect.height / 2),
    };
  }),
  queueCards: Array.from(document.querySelectorAll('[data-testid="canvas-run-queue-item"]')).map((element) => {
    const rect = element.getBoundingClientRect();
    const thumbnail = element.querySelector('.canvas-run-queue-thumbnail')?.getBoundingClientRect();
    const bodyElement = element.querySelector('.canvas-run-queue-item-body');
    const body = bodyElement?.getBoundingClientRect();
    const title = element.querySelector('.canvas-run-queue-item-title > strong')?.getBoundingClientRect();
    const modelElement = element.querySelector('.canvas-run-queue-item-model');
    const model = modelElement?.getBoundingClientRect();
    const actionsElement = element.querySelector('.canvas-run-queue-item-actions');
    const actions = actionsElement?.getBoundingClientRect();
    const progress = element.querySelector('.canvas-run-queue-progress-row')?.getBoundingClientRect();
    const roundRect = (value) => value ? {
      x: Math.round(value.x), y: Math.round(value.y), width: Math.round(value.width), height: Math.round(value.height),
    } : null;
    return {
      rect: roundRect(rect),
      thumbnail: roundRect(thumbnail),
      body: roundRect(body),
      title: roundRect(title),
      model: roundRect(model),
      actions: roundRect(actions),
      progress: roundRect(progress),
      gridTemplateColumns: getComputedStyle(element).gridTemplateColumns,
      bodyWidth: bodyElement ? getComputedStyle(bodyElement).width : null,
      actionsPosition: actionsElement ? getComputedStyle(actionsElement).position : null,
      actionsCenterDelta: actions && model
        ? Math.round(((actions.y + actions.height / 2) - (model.y + model.height / 2)) * 10) / 10
        : null,
      modelText: modelElement?.textContent ?? null,
      modelFullyVisible: modelElement
        ? modelElement.scrollWidth <= modelElement.clientWidth + 1 && modelElement.scrollHeight <= modelElement.clientHeight + 1
        : null,
      modelWhiteSpace: modelElement ? getComputedStyle(modelElement).whiteSpace : null,
      modelTextOverflow: modelElement ? getComputedStyle(modelElement).textOverflow : null,
    };
  }),
  resultCard: (() => {
    const rect = document.querySelector('[data-node-id="vision-result"] [data-testid="canvas-node-card"]')?.getBoundingClientRect();
    return rect ? { x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.width), height: Math.round(rect.height) } : null;
  })(),
  nodeCards: Array.from(document.querySelectorAll('[data-testid="canvas-node-card"]')).map((element) => {
    const rect = element.getBoundingClientRect();
    return {
      id: element.getAttribute('data-node-id'),
      type: element.closest('[data-testid="canvas-node"]')?.getAttribute('data-node-type'),
      x: Math.round(rect.x),
      y: Math.round(rect.y),
      width: Math.round(rect.width),
      height: Math.round(rect.height),
    };
  }),
  surfaces: (() => {
    const selectors = {
      workspaceRail: '.canvas-workspace-rail',
      workspaceRailFooter: '.canvas-workspace-rail-footer',
      apiSettingsButton: '[data-testid="canvas-workspace-api-settings"]',
      projectBrand: '.canvas-project-brand',
      topbar: '.canvas-topbar',
      assistant: '.ai-assistant-sidebar',
      composer: '.codex-composer',
      snapshot: '.canvas-task-snapshot-toast',
      comparison: '[data-testid="canvas-task-comparison"]',
      comparisonStage: '.canvas-task-comparison-stage',
      comparisonLabels: '.canvas-task-comparison-labels',
      comparisonActions: '.canvas-task-comparison-actions',
      queue: '[data-testid="canvas-run-queue"]',
      minimap: '.canvas-minimap',
      minimapTitle: '.canvas-minimap-title',
      minimapStage: '.canvas-minimap-stage',
      zoom: '.canvas-zoom',
      zoomButton: '.canvas-zoom .icon-button',
      utility: '.canvas-viewport-utility-bar',
      utilityButton: '.canvas-viewport-utility-bar button',
      bottomHud: '.canvas-bottom-right-hud',
    };
    return Object.fromEntries(Object.entries(selectors).map(([key, selector]) => {
      const rect = document.querySelector(selector)?.getBoundingClientRect();
      return [key, rect ? {
        x: Math.round(rect.x),
        y: Math.round(rect.y),
        width: Math.round(rect.width),
        height: Math.round(rect.height),
      } : null];
    }));
  })(),
  topbar: (() => {
    const centerElement = document.querySelector('.canvas-topbar-center');
    const toolstripElement = document.querySelector('.canvas-topbar-toolstrip');
    const center = centerElement?.getBoundingClientRect();
    const toolstrip = toolstripElement?.getBoundingClientRect();
    const actions = document.querySelector('.canvas-topbar-actions')?.getBoundingClientRect();
    const centerDelta = center && toolstrip
      ? Math.round((toolstrip.x + toolstrip.width / 2) - (center.x + center.width / 2))
      : null;
    return {
      center: center ? { x: Math.round(center.x), width: Math.round(center.width) } : null,
      toolstrip: toolstrip ? { x: Math.round(toolstrip.x), width: Math.round(toolstrip.width) } : null,
      actions: actions ? { x: Math.round(actions.x), width: Math.round(actions.width) } : null,
      centerDelta,
      centerJustify: centerElement ? getComputedStyle(centerElement).justifyContent : null,
      toolstripJustify: toolstripElement ? getComputedStyle(toolstripElement).justifyContent : null,
    };
  })(),
  resultTopPoint: document.elementsFromPoint(652, 309).slice(0, 8).map((element) => ({
    tag: element.tagName,
    className: typeof element.className === 'string' ? element.className : '',
    testId: element.getAttribute('data-testid'),
  })),
  viewport: {
    width: window.innerWidth,
    height: window.innerHeight,
    horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth,
    utilityVisible: (() => {
      const element = document.querySelector('.canvas-viewport-utility-bar');
      return Boolean(element && getComputedStyle(element).display !== 'none');
    })(),
    queueRect: (() => {
      const rect = document.querySelector('[data-testid="canvas-run-queue"]')?.getBoundingClientRect();
      return rect ? { left: Math.round(rect.left), right: Math.round(rect.right), top: Math.round(rect.top), bottom: Math.round(rect.bottom) } : null;
    })(),
  },
}));
const overlappingQueueCard = metrics.queueCards.find((card) => (
  card.actions &&
  card.model &&
  card.model.x + card.model.width > card.actions.x - 6
));
if (overlappingQueueCard) {
  throw new Error(`Queue item text overlaps its actions: ${JSON.stringify(overlappingQueueCard)}`);
}
const hiddenQueueModel = metrics.queueCards.find((card) => (
  card.modelText === longQueueModelProbe &&
  (
    !card.modelFullyVisible ||
    card.modelWhiteSpace !== 'normal' ||
    card.modelTextOverflow === 'ellipsis'
  )
));
if (hiddenQueueModel) {
  throw new Error(`Queue item model name is truncated: ${JSON.stringify(hiddenQueueModel)}`);
}
const offCenterQueueActions = metrics.queueCards.find((card) => (
  card.actionsCenterDelta !== null && Math.abs(card.actionsCenterDelta) > 1
));
if (offCenterQueueActions) {
  throw new Error(`Queue item actions are not vertically centered: ${JSON.stringify(offCenterQueueActions)}`);
}
const shouldCenterDesktopToolstrip = (
  (viewportWidth > 1280 && !codexExpanded) ||
  (viewportWidth > 1600 && codexExpanded)
);
if (shouldCenterDesktopToolstrip && (
  Math.abs(metrics.topbar.centerDelta ?? Number.POSITIVE_INFINITY) > 2 ||
  metrics.topbar.centerJustify !== 'center' ||
  metrics.topbar.toolstripJustify !== 'center'
)) {
  throw new Error(`Desktop topbar toolstrip is not centered: ${JSON.stringify(metrics.topbar)}`);
}
await page.screenshot({ path: screenshotPath, fullPage: true });
await page.emulateMedia({ reducedMotion: 'reduce' });
await page.waitForTimeout(50);
const reducedGenerationMotion = await readGenerationMotion();
if (
  !reducedGenerationMotion ||
  reducedGenerationMotion.frameAnimationName !== 'none' ||
  reducedGenerationMotion.trackAnimationName !== 'none' ||
  reducedGenerationMotion.dotAnimationName !== 'none' ||
  reducedGenerationMotion.progressAnimationName !== 'none' ||
  reducedGenerationMotion.progressHeadAnimationName !== 'none'
) {
  throw new Error(`Running generator motion ignores reduced-motion: ${JSON.stringify(reducedGenerationMotion)}`);
}
await browser.close();
console.log(JSON.stringify({ ok: true, screenshotPath, minimizedQueueScreenshotPath, generatorSelectedScreenshotPath, generatorCompactScreenshotPath, generatorWideScreenshotPath, generatorRunningScreenshotPath, queueInteractionMetrics, compactGeneratorState, compactGeneratorUi, generationMotion, reducedGenerationMotion, releaseProbeMetrics, transitionMetrics, metrics }, null, 2));
