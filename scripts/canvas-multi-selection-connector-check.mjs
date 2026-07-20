import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';

const url = process.env.CANVAS_MULTI_CONNECT_URL || 'http://127.0.0.1:5175/';
const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const projectId = 'canvas-multi-selection-connector-check';
let seedIndex = 0;
const artifactsDir = resolve(process.cwd(), 'artifacts');
mkdirSync(artifactsDir, { recursive: true });

const now = new Date().toISOString();
const imageNode = (id, title, x, y) => ({
  id,
  type: 'image',
  title,
  position: { x, y },
  size: { width: 300, height: 190 },
  prompt: '',
  outputAssetIds: [],
  status: 'idle',
  createdAt: now,
  updatedAt: now,
});
const generatorNode = (status = 'idle') => ({
  id: 'multi-generator',
  type: 'model-call',
  title: '批量参考图生成',
  position: { x: 760, y: 325 },
  size: { width: 560, height: 315 },
  prompt: '',
  outputAssetIds: [],
  generationConfig: {
    mode: 'image',
    providerId: 'openai-image',
    model: 'gpt-image-1',
    aspectRatio: '16:9',
    imageSize: '1K',
    count: 1,
    strength: 85,
  },
  status,
  createdAt: now,
  updatedAt: now,
});
const textNode = {
  id: 'multi-text',
  type: 'text',
  title: '不兼容文本',
  position: { x: 470, y: 590 },
  size: { width: 300, height: 180 },
  prompt: 'text',
  outputAssetIds: [],
  status: 'idle',
  createdAt: now,
  updatedAt: now,
};

const browser = await chromium.launch({ executablePath: chromePath, headless: true });
let context;
let page;

async function seed({ theme = 'dark', withGenerator = true, includeText = false, running = false } = {}) {
  seedIndex += 1;
  const activeProjectId = `${projectId}-${seedIndex}`;
  const nodes = [
    imageNode('multi-image-a', '角色正面', 120, 160),
    imageNode('multi-image-b', '角色背面', 120, 410),
    ...(includeText ? [textNode] : []),
    ...(withGenerator ? [generatorNode(running ? 'running' : 'idle')] : []),
  ];
  const selectedIds = ['multi-image-a', 'multi-image-b', ...(includeText ? ['multi-text'] : [])];
  await context?.close();
  context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  await context.addInitScript(({ id, nodesValue, selectedIdsValue, themeMode }) => {
    localStorage.setItem('dark-ai-projects-v1', JSON.stringify([
      { id, name: 'Multi Selection Connector Check', createdAt: Date.now(), updatedAt: Date.now() },
    ]));
    localStorage.setItem('dark-ai-current-project-id-v1', JSON.stringify(id));
    localStorage.setItem('dark-ai-current-view-v1', JSON.stringify('canvas'));
    localStorage.setItem('dark-ai-current-screen-v1', JSON.stringify('canvas'));
    localStorage.setItem('dark-ai-canvas-theme-mode-v1', JSON.stringify(themeMode));
    localStorage.setItem('dark-ai-assistant-sidebar-collapsed-v2', JSON.stringify(true));
    localStorage.setItem(`dark-ai-director-workflow-v2:${id}`, JSON.stringify({
      viewport: { x: 96, y: 86, zoom: 0.82 },
      logs: [],
      canvasNodes: nodesValue,
      canvasEdges: [],
      imageProviders: [],
      selectedCanvasNodeId: selectedIdsValue[0],
      selectedCanvasNodeIds: selectedIdsValue,
      canvasPrefs: { compactTopbar: false, reduceTransparency: false, showMinimap: false },
    }));
  }, { id: activeProjectId, nodesValue: nodes, selectedIdsValue: selectedIds, themeMode: theme });
  page = await context.newPage();
  await page.goto(url, { waitUntil: 'networkidle' });
  const announcementDismiss = page.locator('.system-announcement-modal .primary-button').first();
  await announcementDismiss.waitFor({ state: 'visible', timeout: 2_000 }).catch(() => undefined);
  if (await announcementDismiss.isVisible().catch(() => false)) {
    await announcementDismiss.click({ force: true });
  }
  const announcementModal = page.locator('.system-announcement-modal');
  if (await announcementModal.isVisible().catch(() => false)) {
    await announcementModal.locator('button').last().click({ force: true });
  }
  await page.waitForSelector('[data-testid="canvas-multi-selection-connector"]', { timeout: 20_000 });
  await page.waitForTimeout(500);
  await page.locator('.system-announcement-modal').evaluateAll((modals) => modals.forEach((modal) => modal.remove()));
}

const connector = () => page.getByTestId('canvas-multi-selection-connector');
const handle = () => connector().getByRole('button', { name: /批量连接/ });
const uniqueEdgeCount = () => page.locator('[data-edge-id]').evaluateAll((elements) => (
  new Set(elements.map((element) => element.getAttribute('data-edge-id')).filter(Boolean)).size
));

try {
  // The aggregate connector keeps logical bounds for placement without drawing a group frame.
  await seed();
  const connectorChrome = await connector().evaluate((element) => {
    const style = getComputedStyle(element);
    return {
      borderTopStyle: style.borderTopStyle,
      borderTopWidth: style.borderTopWidth,
    };
  });
  if (connectorChrome.borderTopStyle !== 'none' || connectorChrome.borderTopWidth !== '0px') {
    throw new Error(`Aggregate connector rendered an unexpected group frame: ${JSON.stringify(connectorChrome)}`);
  }

  // Multi-node movement uses the lightweight image path, hides the connector, and snaps as one group.
  const dragSource = page.locator('[data-node-id="multi-image-a"] .canvas-node');
  const dragSourceBox = await dragSource.boundingBox();
  if (!dragSourceBox) {
    throw new Error('Unable to resolve multi-node drag source bounds.');
  }
  const dragStart = {
    x: dragSourceBox.x + dragSourceBox.width / 2,
    y: dragSourceBox.y + dragSourceBox.height / 2,
  };
  await page.mouse.move(dragStart.x, dragStart.y);
  await page.mouse.down();
  await page.mouse.move(dragStart.x + 20, dragStart.y, { steps: 2 });
  await page.waitForFunction(() => document.querySelector('.canvas-multi-selection-connector')?.classList.contains('is-node-dragging'));
  const movingState = await page.evaluate(() => ({
    connectorOpacity: getComputedStyle(document.querySelector('[data-testid="canvas-multi-selection-connector"]')).opacity,
    compositorNodeCount: Array.from(document.querySelectorAll('.node-position[data-node-id="multi-image-a"], .node-position[data-node-id="multi-image-b"]'))
      .filter((element) => element.style.willChange === 'transform').length,
  }));
  if (movingState.connectorOpacity !== '0' || movingState.compositorNodeCount !== 2) {
    throw new Error(`Multi-node compositor drag state was not applied: ${JSON.stringify(movingState)}`);
  }
  await page.mouse.move(dragStart.x + 271, dragStart.y, { steps: 10 });
  const snapFeedback = page.locator('.canvas-snap-feedback.is-visible');
  await snapFeedback.waitFor({ state: 'visible', timeout: 4_000 });
  const snapFeedbackState = await snapFeedback.evaluate((element) => ({
    label: element.getAttribute('aria-label'),
    nodeChipVisible: !element.querySelector('.canvas-snap-feedback__chip.is-node')?.hidden,
    gridChipVisible: !element.querySelector('.canvas-snap-feedback__chip.is-grid')?.hidden,
  }));
  if (
    !snapFeedbackState.label?.includes('节点') ||
    !snapFeedbackState.label.includes('网格') ||
    !snapFeedbackState.nodeChipVisible ||
    !snapFeedbackState.gridChipVisible
  ) {
    throw new Error(`Snap feedback did not expose both active snap types: ${JSON.stringify(snapFeedbackState)}`);
  }
  const snapGuideAppearance = await page.evaluate(() => {
    const vertical = document.querySelector('.canvas-snap-guide--vertical');
    const horizontal = document.querySelector('.canvas-snap-guide--horizontal');
    const verticalStyle = vertical ? getComputedStyle(vertical) : undefined;
    const horizontalStyle = horizontal ? getComputedStyle(horizontal) : undefined;
    return {
      verticalKind: vertical?.dataset.snapKind,
      verticalColor: verticalStyle?.borderLeftColor,
      verticalLineStyle: verticalStyle?.borderLeftStyle,
      verticalWidth: verticalStyle?.borderLeftWidth,
      verticalZIndex: verticalStyle?.zIndex,
      verticalLabel: vertical ? getComputedStyle(vertical, '::after').content : undefined,
      horizontalKind: horizontal?.dataset.snapKind,
      horizontalColor: horizontalStyle?.borderTopColor,
      horizontalLineStyle: horizontalStyle?.borderTopStyle,
      horizontalWidth: horizontalStyle?.borderTopWidth,
      horizontalZIndex: horizontalStyle?.zIndex,
      horizontalLabel: horizontal ? getComputedStyle(horizontal, '::after').content : undefined,
    };
  });
  if (
    snapGuideAppearance.verticalKind !== 'node' ||
    snapGuideAppearance.horizontalKind !== 'grid' ||
    snapGuideAppearance.verticalColor === snapGuideAppearance.horizontalColor ||
    snapGuideAppearance.verticalLineStyle !== 'solid' ||
    snapGuideAppearance.horizontalLineStyle !== 'dashed' ||
    !snapGuideAppearance.verticalLabel?.includes('节点') ||
    !snapGuideAppearance.horizontalLabel?.includes('网格') ||
    Number(snapGuideAppearance.verticalZIndex) < 100 ||
    Number(snapGuideAppearance.horizontalZIndex) < 100
  ) {
    throw new Error(`Snap guide styles were not visually distinct: ${JSON.stringify(snapGuideAppearance)}`);
  }
  await page.screenshot({ path: resolve(artifactsDir, 'canvas-node-snap-feedback-dark.png'), fullPage: true });
  await page.mouse.up();
  await page.waitForFunction(() => {
    const connector = document.querySelector('.canvas-multi-selection-connector');
    return connector &&
      !connector.classList.contains('is-node-dragging') &&
      !connector.classList.contains('is-node-drag-settling');
  });
  const snappedSourceX = await page.locator('.node-position[data-node-id="multi-image-a"]').evaluate((element) => {
    const transform = element.style.transform;
    const match = transform.match(/translate3d\(([-\d.]+)px/);
    return match ? Number(match[1]) : Number.NaN;
  });
  if (snappedSourceX !== 460) {
    throw new Error(`Multi-node drag did not snap the aggregate right edge to the target node: ${snappedSourceX}`);
  }

  await seed({ includeText: true });
  const handleLabel = await handle().getAttribute('title');
  if (!handleLabel?.includes('2/3')) {
    throw new Error(`Mixed selection did not report compatible count: ${handleLabel}`);
  }

  // Clicking offers a non-drag alternative with existing targets.
  await handle().click();
  const menu = connector().getByRole('menu', { name: '批量连接目标' });
  await menu.waitFor({ state: 'visible', timeout: 4_000 });
  await menu.getByRole('menuitem', { name: /批量参考图生成/ }).click();
  await page.waitForFunction(() => new Set(
    Array.from(document.querySelectorAll('[data-edge-id]')).map((element) => element.getAttribute('data-edge-id')),
  ).size === 2);
  if (await uniqueEdgeCount() !== 2) {
    throw new Error('Click target selection did not create two real edges.');
  }

  // Reset and verify the single-preview drag flow.
  await seed({ running: true });
  await page.screenshot({ path: resolve(artifactsDir, 'canvas-multi-selection-connector-dark.png'), fullPage: true });
  const handleBox = await handle().boundingBox();
  const targetBox = await page.locator('[data-node-id="multi-generator"] .canvas-node').boundingBox();
  if (!handleBox || !targetBox) {
    throw new Error('Unable to resolve aggregate handle or generator bounds.');
  }
  const start = { x: handleBox.x + handleBox.width / 2, y: handleBox.y + handleBox.height / 2 };
  const target = { x: targetBox.x + targetBox.width / 2, y: targetBox.y + targetBox.height / 2 };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + 12, start.y, { steps: 2 });
  const draft = page.locator('.canvas-edge--draft');
  await page.waitForTimeout(120);
  const visibleDraftCount = await page.locator('.canvas-edge--draft').evaluateAll((elements) => elements.filter((element) => (
    getComputedStyle(element).display !== 'none' && Boolean(element.getAttribute('d'))
  )).length);
  if (visibleDraftCount !== 1) {
    throw new Error(`Expected one aggregate preview line, received ${visibleDraftCount}.`);
  }
  await page.mouse.move(target.x, target.y, { steps: 8 });
  await page.getByText('将添加 2 张参考图', { exact: true }).waitFor({ state: 'visible', timeout: 4_000 });
  await page.mouse.up();
  await page.getByText('当前任务结束后会使用新增参考图自动再生成一次。', { exact: true })
    .waitFor({ state: 'visible', timeout: 4_000 });
  await page.waitForFunction(() => new Set(
    Array.from(document.querySelectorAll('[data-edge-id]')).map((element) => element.getAttribute('data-edge-id')),
  ).size === 2);
  if (await connector().count()) {
    throw new Error('Aggregate connector remained visible after the batch edge selection was committed.');
  }
  await page.screenshot({ path: resolve(artifactsDir, 'canvas-multi-selection-connected-dark.png'), fullPage: true });

  // Clicking "new image generator" creates the target and connects in one operation.
  await seed({ withGenerator: false, theme: 'light' });
  const nodeCountBeforeCreate = await page.locator('.node-position').count();
  await handle().click();
  await page.screenshot({ path: resolve(artifactsDir, 'canvas-multi-selection-menu-light.png'), fullPage: true });
  await connector().getByRole('menuitem', { name: /新建图片生成/ }).click();
  await page.waitForFunction((count) => document.querySelectorAll('.node-position').length > count, nodeCountBeforeCreate);
  await page.waitForFunction(() => new Set(
    Array.from(document.querySelectorAll('[data-edge-id]')).map((element) => element.getAttribute('data-edge-id')),
  ).size === 2);
  await page.screenshot({ path: resolve(artifactsDir, 'canvas-multi-selection-created-light.png'), fullPage: true });

  console.log(JSON.stringify({
    ok: true,
    compatibleCountBadge: '2/3',
    clickExistingTarget: true,
    noAggregateFrame: true,
    compositorGroupDrag: true,
    aggregateNodeSnap: true,
    strengthenedSnapThreshold: true,
    snapFeedback: true,
    singleDraftLine: true,
    batchEdgesCreated: 2,
    createAndConnect: true,
    themes: ['dark', 'light'],
  }));
} finally {
  await context?.close();
  await browser.close();
}
