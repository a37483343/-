import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { findBrowser } from './canvas-smoke/smokeBrowser.mjs';

const targetUrl = process.env.APP_STARTUP_RECOVERY_URL || 'http://127.0.0.1:5175/';
const artifactsDir = resolve('artifacts');

function assert(condition, message, details) {
  if (!condition) throw new Error(message + (details ? `: ${JSON.stringify(details)}` : ''));
}

mkdirSync(artifactsDir, { recursive: true });
const browserPath = findBrowser();
assert(browserPath, 'Chrome or Edge was not found');
const browser = await chromium.launch({ executablePath: browserPath, headless: true });

try {
  const healthyContext = await browser.newContext({ viewport: { width: 1680, height: 947 } });
  const healthyPage = await healthyContext.newPage();
  const healthyErrors = [];
  healthyPage.on('pageerror', (error) => healthyErrors.push(error.message));
  await healthyPage.addInitScript(() => {
    const now = Date.now();
    localStorage.setItem('dark-ai-projects-v1', JSON.stringify([{
      id: 'startup-recovery-image-project',
      name: '运营生图启动检查',
      createdAt: now,
      updatedAt: now,
      revision: 0,
    }]));
    localStorage.setItem('dark-ai-current-project-id-v1', JSON.stringify('startup-recovery-image-project'));
    localStorage.setItem('dark-ai-current-view-v1', JSON.stringify('canvas'));
    localStorage.setItem('dark-ai-current-screen-v1', JSON.stringify('image'));
  });
  await healthyPage.goto(new URL('/operations/image', targetUrl).href, { waitUntil: 'domcontentloaded', timeout: 90_000 });
  await healthyPage.locator('[data-testid="image-skill-workbench"]').waitFor({ state: 'visible', timeout: 60_000 });
  assert(
    healthyPage.url().includes('/projects/startup-recovery-image-project/operations/image'),
    'Legacy image workspace URL was not upgraded to a project-scoped route',
    { url: healthyPage.url() },
  );
  assert(healthyErrors.length === 0, 'Healthy image workspace raised a page error', healthyErrors);
  await healthyPage.screenshot({ path: resolve(artifactsDir, 'app-startup-image-workspace.png'), fullPage: true });
  await healthyContext.close();

  const workflowContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const workflowPage = await workflowContext.newPage();
  const workflowErrors = [];
  workflowPage.on('pageerror', (error) => workflowErrors.push(error.message));
  await workflowPage.addInitScript(() => {
    const now = Date.now();
    const id = 'startup-recovery-corrupt-workflow';
    localStorage.setItem('dark-ai-projects-v1', JSON.stringify([{
      id,
      name: '旧项目恢复检查',
      createdAt: now,
      updatedAt: now,
      revision: 0,
    }]));
    localStorage.setItem('dark-ai-current-project-id-v1', JSON.stringify(id));
    localStorage.setItem('dark-ai-current-view-v1', JSON.stringify('canvas'));
    localStorage.setItem('dark-ai-current-screen-v1', JSON.stringify('image'));
    localStorage.setItem(`dark-ai-project-canvases-v1:${id}`, JSON.stringify([{
      id: 'canvas-main',
      projectId: id,
      title: '主画布',
      createdAt: now,
      updatedAt: now,
    }]));
    localStorage.setItem(`dark-ai-director-workflow-v2:${id}`, JSON.stringify({
      schemaVersion: 999,
      canvasNodes: 'not-an-array',
    }));
  });
  await workflowPage.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 90_000 });
  await workflowPage.locator('[data-testid="image-skill-workbench"]').waitFor({ state: 'visible', timeout: 60_000 });
  assert(
    workflowPage.url().includes('/projects/startup-recovery-corrupt-workflow/operations/image'),
    'Restored image workspace at the root URL was not upgraded to a project-scoped route',
    { url: workflowPage.url() },
  );
  assert(workflowErrors.length === 0, 'Corrupt workflow prevented the image workspace from opening', workflowErrors);
  await workflowContext.close();

  const routedContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const routedPage = await routedContext.newPage();
  const routedErrors = [];
  const routedProjectId = 'startup-route-project-a';
  const storedProjectId = 'startup-route-project-b';
  routedPage.on('pageerror', (error) => routedErrors.push(error.message));
  await routedPage.addInitScript(({ projectA, projectB }) => {
    const now = Date.now();
    localStorage.setItem('dark-ai-projects-v1', JSON.stringify([
      { id: projectA, name: '刷新后必须保留的项目 A', createdAt: now, updatedAt: now, revision: 0 },
      { id: projectB, name: '缓存中的项目 B', createdAt: now - 1, updatedAt: now - 1, revision: 0 },
    ]));
    localStorage.setItem('dark-ai-current-project-id-v1', JSON.stringify(projectB));
    sessionStorage.setItem('dark-ai-current-project-id-v1', JSON.stringify(projectB));
    localStorage.setItem('dark-ai-current-view-v1', JSON.stringify('canvas'));
    localStorage.setItem('dark-ai-current-screen-v1', JSON.stringify('image'));
  }, { projectA: routedProjectId, projectB: storedProjectId });
  const routedUrl = new URL(`/projects/${routedProjectId}/operations/image`, targetUrl).href;
  await routedPage.goto(routedUrl, { waitUntil: 'domcontentloaded', timeout: 90_000 });
  await routedPage.locator('[data-testid="image-skill-workbench"]').waitFor({ state: 'visible', timeout: 60_000 });
  await routedPage.locator(`[data-image-operations-project-id="${routedProjectId}"]`).waitFor({ state: 'visible', timeout: 20_000 });
  await routedPage.reload({ waitUntil: 'domcontentloaded', timeout: 90_000 });
  await routedPage.locator('[data-testid="image-skill-workbench"]').waitFor({ state: 'visible', timeout: 60_000 });
  await routedPage.locator(`[data-image-operations-project-id="${routedProjectId}"]`).waitFor({ state: 'visible', timeout: 20_000 });
  const routedState = await routedPage.evaluate(() => ({
    pathname: window.location.pathname,
    localProjectId: JSON.parse(localStorage.getItem('dark-ai-current-project-id-v1') ?? 'null'),
    sessionProjectId: JSON.parse(sessionStorage.getItem('dark-ai-current-project-id-v1') ?? 'null'),
    background: getComputedStyle(document.body).backgroundColor,
  }));
  assert(routedState.pathname === `/projects/${routedProjectId}/operations/image`, 'Refresh lost the project-scoped image route', routedState);
  assert(routedState.localProjectId === routedProjectId, 'URL project did not replace the stale local project', routedState);
  assert(routedState.sessionProjectId === routedProjectId, 'URL project did not replace the stale session project', routedState);
  assert(routedErrors.length === 0, 'Project-scoped refresh raised a page error', routedErrors);
  await routedPage.screenshot({ path: resolve(artifactsDir, 'app-startup-project-route-refresh.png'), fullPage: true });
  await routedContext.close();

  const removalContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const removalPage = await removalContext.newPage();
  const removalErrors = [];
  const removalProjectId = 'startup-reference-removal';
  const removalAssetId = 'reference-to-remove';
  removalPage.on('pageerror', (error) => removalErrors.push(error.message));
  await removalPage.addInitScript(({ projectId, assetId }) => {
    const originalSetItem = Storage.prototype.setItem;
    window.__referenceRemovalWrites = [];
    Storage.prototype.setItem = function trackedSetItem(key, value) {
      if (key === `dark-ai-director-workflow-v2:${projectId}`) {
        window.__referenceRemovalWrites.push({
          at: Date.now(),
          containsAssetId: value.includes(assetId),
          stack: new Error().stack?.split('\n').slice(1, 6),
        });
      }
      return originalSetItem.call(this, key, value);
    };
    if (sessionStorage.getItem('reference-removal-seeded') === '1') return;
    sessionStorage.setItem('reference-removal-seeded', '1');
    const now = Date.now();
    const isoNow = new Date(now).toISOString();
    const draft = {
      skillId: 'free-generate',
      skillVersion: 1,
      platform: 'none',
      stylePreset: 'none',
      brief: '',
      desiredPromptCount: 1,
      desiredPromptCountMode: 'auto',
      generationConcurrency: 1,
      referenceSlots: { product: assetId },
    };
    const batch = {
      id: 'reference-removal-batch',
      title: '参考图删除检查',
      productAssetId: assetId,
      referenceAssetIds: [assetId],
      createdAt: isoNow,
      updatedAt: isoNow,
      draft,
    };
    localStorage.setItem('dark-ai-projects-v1', JSON.stringify([{
      id: projectId,
      name: '参考图删除检查',
      createdAt: now,
      updatedAt: now,
      revision: 0,
    }]));
    localStorage.setItem('dark-ai-current-project-id-v1', JSON.stringify(projectId));
    localStorage.setItem('dark-ai-current-view-v1', JSON.stringify('canvas'));
    localStorage.setItem('dark-ai-current-screen-v1', JSON.stringify('image'));
    localStorage.setItem(`dark-ai-director-workflow-v2:${projectId}`, JSON.stringify({
      schemaVersion: 2,
      viewport: { x: 0, y: 0, zoom: 1 },
      logs: [],
      canvasEdges: [],
      selectedCanvasNodeIds: [],
      canvasPrefs: { compactTopbar: false, reduceTransparency: false, showMinimap: true },
      canvasNodes: [{
        id: 'reference-removal-node',
        type: 'model-call',
        title: '运营生图任务',
        position: { x: 120, y: 120 },
        size: { width: 620, height: 430 },
        prompt: '',
        referencedAssetIds: [assetId],
        outputAssetIds: [],
        generationConfig: {
          mode: 'image',
          providerId: 'platform-managed-image',
          model: 'managed-image',
          aspectRatio: '1:1',
          imageSize: '1K',
          count: 1,
          strength: 85,
          imageSkill: { ...draft, productBatches: [batch], activeProductBatchId: batch.id },
        },
        workspaceRole: 'image-operations',
        status: 'idle',
        createdAt: isoNow,
        updatedAt: isoNow,
      }],
    }));
  }, { projectId: removalProjectId, assetId: removalAssetId });
  const removalUrl = new URL(`/projects/${removalProjectId}/operations/image`, targetUrl).href;
  await removalPage.goto(removalUrl, { waitUntil: 'domcontentloaded', timeout: 90_000 });
  const removeReferenceButton = removalPage.getByRole('button', { name: '移除第1张参考图' });
  await removeReferenceButton.waitFor({ state: 'visible', timeout: 60_000 });
  await removeReferenceButton.click();
  await removalPage.getByRole('button', { name: /上传参考图片/ }).waitFor({ state: 'visible', timeout: 20_000 });
  const persistedRemoval = await removalPage.evaluate(({ projectId, assetId }) => {
    const payload = JSON.parse(localStorage.getItem(`dark-ai-director-workflow-v2:${projectId}`) ?? '{}');
    const node = payload.canvasNodes?.find((item) => item.id === 'reference-removal-node');
    const skill = node?.generationConfig?.imageSkill;
    const batch = skill?.productBatches?.find((item) => item.id === skill.activeProductBatchId);
    return {
      nodeReferences: node?.referencedAssetIds,
      referenceSlots: skill?.referenceSlots,
      batchReferences: batch?.referenceAssetIds,
      batchProductAssetId: batch?.productAssetId,
      stillContainsAssetId: JSON.stringify(node ?? {}).includes(assetId),
    };
  }, { projectId: removalProjectId, assetId: removalAssetId });
  assert(persistedRemoval.nodeReferences?.length === 0, 'Removed reference remained on the persisted node', persistedRemoval);
  assert(persistedRemoval.batchReferences?.length === 0, 'Removed reference remained in the persisted product batch', persistedRemoval);
  assert(!persistedRemoval.referenceSlots?.product, 'Removed reference remained in persisted reference slots', persistedRemoval);
  assert(!persistedRemoval.batchProductAssetId, 'Removed reference remained as the product cover', persistedRemoval);
  assert(!persistedRemoval.stillContainsAssetId, 'Removed reference id remained anywhere in the active node', persistedRemoval);
  await removalPage.waitForTimeout(1_200);
  const settledRemoval = await removalPage.evaluate(({ projectId, assetId }) => {
    const raw = localStorage.getItem(`dark-ai-director-workflow-v2:${projectId}`) ?? '{}';
    return {
      stillContainsAssetId: raw.includes(assetId),
      writes: window.__referenceRemovalWrites,
    };
  }, { projectId: removalProjectId, assetId: removalAssetId });
  assert(!settledRemoval.stillContainsAssetId, 'A delayed save restored the removed reference', settledRemoval);
  await removalPage.reload({ waitUntil: 'domcontentloaded', timeout: 90_000 });
  await removalPage.locator('[data-testid="image-skill-workbench"]').waitFor({ state: 'visible', timeout: 60_000 });
  const removalReloadState = {
    removeButtons: await removalPage.getByRole('button', { name: /移除第1张参考图/ }).count(),
    uploadButtons: await removalPage.getByRole('button', { name: /上传参考图片/ }).count(),
    text: (await removalPage.locator('[data-testid="image-skill-workbench"]').innerText()).slice(0, 1200),
  };
  await removalPage.screenshot({ path: resolve(artifactsDir, 'app-startup-reference-removal.png'), fullPage: true });
  assert(removalReloadState.removeButtons === 0, 'Removed reference returned after refresh', removalReloadState);
  assert(removalReloadState.uploadButtons > 0, 'Reference gallery did not stay empty after refresh', removalReloadState);
  assert(removalErrors.length === 0, 'Reference removal refresh raised a page error', removalErrors);
  await removalContext.close();

  const malformedContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const malformedPage = await malformedContext.newPage();
  const malformedErrors = [];
  malformedPage.on('pageerror', (error) => malformedErrors.push(error.message));
  await malformedPage.addInitScript(() => {
    localStorage.setItem('dark-ai-projects-v1', JSON.stringify({ legacy: true }));
    localStorage.setItem('dark-ai-current-project-id-v1', JSON.stringify('missing-project'));
    localStorage.setItem('dark-ai-current-screen-v1', JSON.stringify('image'));
  });
  await malformedPage.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 90_000 });
  await malformedPage.locator('#root').waitFor({ state: 'attached', timeout: 30_000 });
  const malformedMetrics = await malformedPage.evaluate(() => ({
    rootChildren: document.querySelector('#root')?.childElementCount ?? 0,
    rootText: document.querySelector('#root')?.textContent?.trim().slice(0, 120) ?? '',
    rootHtml: document.querySelector('#root')?.innerHTML.slice(0, 240) ?? '',
    rootRect: (() => {
      const rect = document.querySelector('#root')?.getBoundingClientRect();
      return rect ? { width: rect.width, height: rect.height } : undefined;
    })(),
    firstChild: (() => {
      const element = document.querySelector('#root')?.firstElementChild;
      if (!element) return undefined;
      const style = getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      return {
        tag: element.tagName,
        className: element.className,
        display: style.display,
        visibility: style.visibility,
        opacity: style.opacity,
        color: style.color,
        background: style.backgroundColor,
        width: rect.width,
        height: rect.height,
      };
    })(),
    bodyHeight: document.body.scrollHeight,
  }));
  assert(malformedMetrics.rootChildren > 0, 'Malformed legacy storage left the React root empty', malformedMetrics);
  assert(malformedErrors.length === 0, 'Malformed legacy storage raised a page error', malformedErrors);
  await malformedPage.screenshot({ path: resolve(artifactsDir, 'app-startup-malformed-storage.png'), fullPage: true });
  await malformedContext.close();

  console.log(JSON.stringify({ healthy: true, malformed: malformedMetrics }, null, 2));
} finally {
  await browser.close();
}
