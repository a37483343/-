import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { findBrowser } from './canvas-smoke/smokeBrowser.mjs';

const targetUrl = process.env.WORKSPACE_SMOKE_URL || 'http://127.0.0.1:5175/';
const projectId = 'workspace-navigation-smoke-project';
const artifactsDir = resolve('artifacts');
const imageAssetId = 'workspace-smoke-image-asset';
const videoAssetId = 'workspace-smoke-video-asset';

function assert(condition, message, details) {
  if (!condition) {
    throw new Error(`${message}${details ? `: ${JSON.stringify(details)}` : ''}`);
  }
}

function seededState() {
  const now = Date.now();
  const isoNow = new Date(now).toISOString();
  const previousBatchStartedAt = new Date(now - 60_000).toISOString();
  const imageGenerationHistory = Array.from({ length: 8 }, (_, index) => {
    const startedAt = index < 4 ? isoNow : previousBatchStartedAt;
    return {
      id: `workspace-smoke-image-history-${index + 1}`,
      assetId: imageAssetId,
      mediaType: 'image',
      providerLabel: 'Smoke image provider',
      model: 'gpt-image-1',
      prompt: 'Workspace smoke image result',
      aspectRatio: '1:1',
      imageSize: '2K',
      finalWidth: 1024,
      finalHeight: 1024,
      createdAt: new Date(Date.parse(startedAt) + (index % 4)).toISOString(),
      startedAt,
      endedAt: new Date(Date.parse(startedAt) + 10_000).toISOString(),
      durationMs: 10_000,
      status: 'success',
    };
  });
  return {
    project: {
      id: projectId,
      name: '固定工作台验收项目',
      createdAt: now,
      updatedAt: now,
    },
    workflow: {
      viewport: { x: 320, y: 160, zoom: 0.9 },
      logs: [],
      canvasEdges: [],
      selectedCanvasNodeIds: [],
      canvasPrefs: {
        compactTopbar: false,
        reduceTransparency: false,
        showMinimap: true,
      },
      canvasNodes: [
        {
          id: 'workspace-smoke-prompt',
          type: 'prompt',
          title: '工作台验收提示词',
          position: { x: 80, y: 100 },
          size: { width: 480, height: 260 },
          prompt: '验证固定工作台与无限画布之间的项目级导航。',
          outputAssetIds: [],
          status: 'idle',
          createdAt: isoNow,
          updatedAt: isoNow,
        },
        {
          id: 'workspace-smoke-image-operations',
          type: 'model-call',
          title: '运营生图任务',
          position: { x: 660, y: 100 },
          size: { width: 620, height: 430 },
          prompt: 'Workspace smoke image result',
          outputAssetIds: [imageAssetId],
          generationConfig: {
            mode: 'image',
            providerId: 'codex-sidecar',
            model: 'gpt-image-1',
            aspectRatio: '1:1',
            imageSize: '2K',
            count: 1,
            strength: 85,
            imageSkill: {
              skillId: 'product-scene',
              skillVersion: 1,
              platform: 'xiaohongshu',
              stylePreset: 'forest-fresh',
              brief: '工作台导航验收',
              promptVariants: [{
                id: 'workspace-smoke-plan',
                title: '工作台验收方案',
                prompt: 'Workspace smoke image result',
                selected: true,
              }],
            },
          },
          generationHistory: imageGenerationHistory,
          status: 'running',
          createdAt: isoNow,
          updatedAt: isoNow,
        },
      ],
    },
  };
}

async function installSeed(page) {
  const { project, workflow } = seededState();
  await page.addInitScript(({ nextProject, nextWorkflow, id }) => {
    localStorage.setItem('dark-ai-projects-v1', JSON.stringify([nextProject]));
    localStorage.setItem('dark-ai-current-project-id-v1', JSON.stringify(id));
    localStorage.setItem('dark-ai-current-view-v1', JSON.stringify('canvas'));
    localStorage.setItem('dark-ai-current-screen-v1', JSON.stringify('canvas'));
    localStorage.setItem(`dark-ai-director-workflow-v2:${id}`, JSON.stringify(nextWorkflow));
  }, { nextProject: project, nextWorkflow: workflow, id: projectId });
}

async function seedStudioResults(page) {
  const imageDataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  await page.evaluate(async ({ id, imageId, videoId, imageUrl }) => {
    const now = new Date().toISOString();
    const imageAsset = {
      id: imageId,
      name: 'workspace-smoke-image.png',
      mimeType: 'image/png',
      dataUrl: imageUrl,
      previewDataUrl: imageUrl,
      thumbnailDataUrl: imageUrl,
      width: 1,
      height: 1,
      previewWidth: 1,
      previewHeight: 1,
      thumbnailWidth: 1,
      thumbnailHeight: 1,
      createdAt: now,
    };
    const videoAsset = {
      id: videoId,
      name: 'workspace-smoke-video.mp4',
      mimeType: 'video/mp4',
      dataUrl: 'data:video/mp4;base64,AAAA',
      width: 1280,
      height: 720,
      createdAt: now,
    };
    await new Promise((resolvePromise, rejectPromise) => {
      const request = indexedDB.open('dark-ai-canvas-assets', 2);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains('assets')) {
          db.createObjectStore('assets', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('thumbnails')) {
          db.createObjectStore('thumbnails', { keyPath: 'id' });
        }
      };
      request.onerror = () => rejectPromise(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const transaction = db.transaction('assets', 'readwrite');
        const store = transaction.objectStore('assets');
        store.put(imageAsset);
        store.put(videoAsset);
        transaction.oncomplete = () => {
          db.close();
          resolvePromise();
        };
        transaction.onerror = () => {
          db.close();
          rejectPromise(transaction.error);
        };
      };
    });
    localStorage.setItem(`dark-ai-studio-image-results-v1:${id}`, JSON.stringify([{
      id: 'workspace-smoke-image-result',
      prompt: 'Workspace smoke image result',
      ratio: '1:1',
      resolution: '1K',
      providerLabel: 'Smoke image provider',
      model: 'smoke-image-model',
      createdAt: now,
      assetId: imageId,
      width: 1,
      height: 1,
      mimeType: 'image/png',
    }]));
    localStorage.setItem(`dark-ai-studio-video-results-v1:${id}`, JSON.stringify([{
      id: 'workspace-smoke-video-result',
      prompt: 'Workspace smoke video result',
      duration: '5 秒',
      aspect: '16:9',
      resolution: '720p',
      referenceMode: 'text',
      providerLabel: 'Smoke video provider',
      model: 'seedance2.0',
      createdAt: now,
      assetId: videoId,
      mimeType: 'video/mp4',
    }]));
  }, { id: projectId, imageId: imageAssetId, videoId: videoAssetId, imageUrl: imageDataUrl });
}

async function dismissAnnouncement(page, attempts = 12) {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const modal = page.locator('.system-announcement-modal');
    if (await modal.isVisible().catch(() => false)) {
      await modal.locator('.system-announcement-close').click();
      await modal.waitFor({ state: 'detached', timeout: 10_000 });
      return true;
    }
    await page.waitForTimeout(250);
  }
  return false;
}

async function clickNav(page, testId, targetSelector) {
  await dismissAnnouncement(page, 1);
  await page.locator(`[data-testid="${testId}"]`).click();
  await page.locator(targetSelector).waitFor({ state: 'visible', timeout: 30_000 });
}

async function layoutMetrics(page, rootSelector) {
  return page.evaluate((selector) => {
    const root = document.querySelector(selector);
    const rail = document.querySelector('.canvas-workspace-rail');
    const topbar = root?.querySelector('.studio-topbar, .video-pro-topbar, .video-operations-header, .workspace-utility-topbar, .canvas-topbar');
    const returnAction = root?.querySelector('.workspace-utility-topbar .primary-button');
    const rootRect = root?.getBoundingClientRect();
    const railRect = rail?.getBoundingClientRect();
    const topbarRect = topbar?.getBoundingClientRect();
    const returnActionRect = returnAction?.getBoundingClientRect();
    const returnActionStyle = returnAction ? getComputedStyle(returnAction) : undefined;
    const clippedTopbarButtons = topbar && topbarRect
      ? Array.from(topbar.querySelectorAll('button'))
          .filter((button) => {
            const style = getComputedStyle(button);
            const rect = button.getBoundingClientRect();
            return !button.closest('.canvas-topbar-toolstrip') &&
              style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 0 && rect.height > 0 && (
              rect.left < topbarRect.left - 1 || rect.right > topbarRect.right + 1
            );
          })
          .map((button) => ({
            testId: button.getAttribute('data-testid'),
            title: button.getAttribute('title'),
            rect: (() => {
              const rect = button.getBoundingClientRect();
              return { left: rect.left, right: rect.right, width: rect.width };
            })(),
          }))
      : [];
    return {
      viewport: { width: window.innerWidth, height: window.innerHeight },
      documentWidth: document.documentElement.scrollWidth,
      root: rootRect ? { left: rootRect.left, right: rootRect.right, width: rootRect.width } : undefined,
      rail: railRect ? { left: railRect.left, right: railRect.right, width: railRect.width } : undefined,
      topbar: topbarRect ? { left: topbarRect.left, right: topbarRect.right, width: topbarRect.width } : undefined,
      topbarClientWidth: topbar?.clientWidth || 0,
      topbarScrollWidth: topbar?.scrollWidth || 0,
      clippedTopbarButtons,
      returnAction: returnActionRect && returnActionStyle ? {
        left: returnActionRect.left,
        right: returnActionRect.right,
        width: returnActionRect.width,
        height: returnActionRect.height,
        color: returnActionStyle.color,
        backgroundColor: returnActionStyle.backgroundColor,
        backgroundImage: returnActionStyle.backgroundImage,
        opacity: Number(returnActionStyle.opacity),
        visibility: returnActionStyle.visibility,
      } : undefined,
      activeNavCount: document.querySelectorAll('.canvas-workspace-rail-button[aria-current="page"]').length,
      canvasNodeCount: document.querySelectorAll('[data-testid="canvas-node"]').length,
      hasViteOverlay: Boolean(document.querySelector('vite-error-overlay')),
    };
  }, rootSelector);
}

function assertMobileLayout(metrics, label) {
  assert(metrics.documentWidth <= metrics.viewport.width + 1, `${label} has horizontal overflow`, metrics);
  assert(metrics.activeNavCount === 1, `${label} should expose one active navigation item`, metrics);
  const railVisible = Boolean(metrics.rail && metrics.rail.width > 0);
  const topbarVisible = Boolean(metrics.topbar && metrics.topbar.width > 0);
  assert(!railVisible || (topbarVisible && metrics.topbar.left >= metrics.rail.right), `${label} topbar overlaps the navigation rail`, metrics);
  assert(!topbarVisible || metrics.topbarScrollWidth <= metrics.topbarClientWidth + 1, `${label} topbar content overflows horizontally`, metrics);
  assert(metrics.clippedTopbarButtons.length === 0, `${label} has clipped topbar actions`, metrics);
  assert(!metrics.hasViteOverlay, `${label} shows a Vite error overlay`, metrics);
}

async function imageSkillLayoutMetrics(page) {
  return page.evaluate(() => {
    const root = document.querySelector('[data-testid="image-skill-workbench"]');
    const chrome = root?.querySelector('.image-skill-workbench__chrome');
    const returnAction = root?.querySelector('.image-skill-return-canvas');
    const closeAction = root?.querySelector('.image-skill-close');
    const chromeRect = chrome?.getBoundingClientRect();
    const returnRect = returnAction?.getBoundingClientRect();
    const closeRect = closeAction?.getBoundingClientRect();
    const returnStyle = returnAction ? getComputedStyle(returnAction) : undefined;
    const closeStyle = closeAction ? getComputedStyle(closeAction) : undefined;
    return {
      viewport: { width: window.innerWidth, height: window.innerHeight },
      documentWidth: document.documentElement.scrollWidth,
      rootPresent: Boolean(root),
      chrome: chromeRect ? {
        left: chromeRect.left,
        top: chromeRect.top,
        right: chromeRect.right,
        bottom: chromeRect.bottom,
        width: chromeRect.width,
        height: chromeRect.height,
      } : undefined,
      returnAction: returnRect ? {
        width: returnRect.width,
        height: returnRect.height,
        display: returnStyle?.display,
        visibility: returnStyle?.visibility,
      } : undefined,
      closeAction: closeRect ? {
        width: closeRect.width,
        height: closeRect.height,
        display: closeStyle?.display,
        visibility: closeStyle?.visibility,
      } : undefined,
      canvasNodeCount: document.querySelectorAll('[data-testid="canvas-node"]').length,
      legacyStudioCount: document.querySelectorAll('.studio-shell--image').length,
      hasViteOverlay: Boolean(document.querySelector('vite-error-overlay')),
    };
  });
}

function assertImageSkillLayout(metrics, label) {
  assert(metrics.rootPresent, `${label} did not render the Skill workbench`, metrics);
  assert(metrics.documentWidth <= metrics.viewport.width + 1, `${label} has horizontal overflow`, metrics);
  assert(metrics.chrome, `${label} workbench chrome is missing`, metrics);
  assert(
    metrics.chrome.left >= 0 && metrics.chrome.top >= 0 &&
      metrics.chrome.right <= metrics.viewport.width + 1 && metrics.chrome.bottom <= metrics.viewport.height + 1,
    `${label} workbench is clipped outside the viewport`,
    metrics,
  );
  assert(metrics.canvasNodeCount === 0, `${label} must not render canvas nodes behind the top-level workspace`, metrics);
  assert(metrics.legacyStudioCount === 0, `${label} unexpectedly rendered the legacy image studio`, metrics);
  assert(metrics.closeAction && metrics.closeAction.width >= 40 && metrics.closeAction.height >= 40, `${label} close action is not reachable`, metrics);
  assert(!metrics.hasViteOverlay, `${label} shows a Vite error overlay`, metrics);
}

mkdirSync(artifactsDir, { recursive: true });
const browserPath = findBrowser();
assert(browserPath, 'Chrome or Edge was not found for workspace smoke testing');
const browser = await chromium.launch({ executablePath: browserPath, headless: true });

try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 960 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  await page.route('**/api/auth/me', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({
      user: {
        id: 'workspace-smoke-user',
        email: 'workspace-smoke@example.com',
        phone: null,
        displayName: null,
        loginMethods: ['email'],
        hasPassword: true,
        role: 'customer',
        status: 'active',
        lastLoginAt: new Date().toISOString(),
        createdAt: new Date().toISOString(),
      },
    }),
  }));
  await page.route('**/api/account/summary', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({
      user: {
        id: 'workspace-smoke-user',
        email: 'workspace-smoke@example.com',
        phone: null,
        displayName: null,
        loginMethods: ['email'],
        hasPassword: true,
        role: 'customer',
        status: 'active',
        lastLoginAt: new Date().toISOString(),
        createdAt: new Date().toISOString(),
      },
      membership: {
        planId: 'operations-pro',
        planName: 'Operations Skill Pro',
        startsAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
        active: true,
        skillTaskBalance: 10,
      },
    }),
  }));
  await page.route('**/api/canvas/ai/providers', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ providers: [] }),
  }));
  const pageErrors = [];
  const consoleErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') {
      consoleErrors.push(message.text());
    }
  });

  await installSeed(page);
  await page.goto(targetUrl, { waitUntil: 'networkidle', timeout: 45_000 });
  await dismissAnnouncement(page);
  if (!(await page.locator('[data-testid="workflow-canvas"]').isVisible().catch(() => false))) {
    const canvasEntry = page.getByRole('button', { name: '无限画布', exact: true }).first();
    if (!(await canvasEntry.isVisible().catch(() => false))) {
      await page.screenshot({ path: resolve(artifactsDir, 'workspace-startup-failure.png'), fullPage: true });
      throw new Error(`Workspace entry is unavailable: ${JSON.stringify({
        body: (await page.locator('body').innerText()).slice(0, 800),
        pageErrors,
        consoleErrors,
      })}`);
    }
    await canvasEntry.click();
  }
  await page.locator('[data-testid="workflow-canvas"]').waitFor({ state: 'visible', timeout: 30_000 });
  await seedStudioResults(page);

  await clickNav(page, 'canvas-workspace-open-image', '[data-testid="image-skill-workbench"]');
  const imageDesktop = await imageSkillLayoutMetrics(page);
  assertImageSkillLayout(imageDesktop, 'Desktop image Skill workspace');
  const headerModelTrigger = page.locator('#image-skill-vision-model-trigger');
  await headerModelTrigger.waitFor({ state: 'visible', timeout: 30_000 });
  await headerModelTrigger.click();
  const generationSettingsSheet = page.locator('#image-skill-generation-settings-sheet');
  await generationSettingsSheet.waitFor({ state: 'visible', timeout: 30_000 });
  const generationSettingsMetrics = await generationSettingsSheet.evaluate((sheet) => {
    const sheetRect = sheet.getBoundingClientRect();
    return {
      fieldCount: sheet.querySelectorAll('.image-skill-generation-settings__field').length,
      selectedControlCount: sheet.querySelectorAll('[aria-pressed="true"]').length,
      hasModelPicker: Boolean(sheet.querySelector('.image-skill-image-model-picker__trigger')),
      hasCloseAction: Boolean(sheet.querySelector('.image-skill-generation-sheet__close')),
      insideViewport: sheetRect.left >= 0 && sheetRect.right <= window.innerWidth + 1 &&
        sheetRect.top >= 0 && sheetRect.bottom <= window.innerHeight + 1,
    };
  });
  assert(generationSettingsMetrics.fieldCount >= 3, 'Image Skill generation settings are incomplete', generationSettingsMetrics);
  assert(generationSettingsMetrics.selectedControlCount >= 2, 'Image Skill generation settings should expose selected options', generationSettingsMetrics);
  assert(generationSettingsMetrics.hasModelPicker, 'Image Skill generation settings must expose a model picker', generationSettingsMetrics);
  assert(generationSettingsMetrics.hasCloseAction, 'Image Skill generation settings must expose a close action', generationSettingsMetrics);
  assert(generationSettingsMetrics.insideViewport, 'Image Skill generation settings escape the viewport', generationSettingsMetrics);
  await page.screenshot({ path: resolve(artifactsDir, 'workspace-image-model-menu-desktop.png') });
  await generationSettingsSheet.locator('.image-skill-generation-sheet__close').click();
  const imagePlanBoard = page.locator('.image-skill-plan-board');
  await imagePlanBoard.waitFor({ state: 'visible', timeout: 30_000 });
  const availablePlan = imagePlanBoard.locator('button[aria-label^="Select "]').first();
  if (await availablePlan.isVisible().catch(() => false)) await availablePlan.click();
  const generateWhileRunning = await page.locator('[data-testid="run-image-skill"]').evaluate((button) => ({
    disabled: button.disabled,
    text: button.textContent?.trim(),
  }));
  assert(
    !generateWhileRunning.disabled || generateWhileRunning.text === '请先选择方案',
    'Image generation submit action has an unexplained disabled state',
    generateWhileRunning,
  );
  assert(
    imageDesktop.returnAction && imageDesktop.returnAction.display !== 'none' && imageDesktop.returnAction.visibility === 'visible',
    'Desktop image Skill workspace must expose a visible return-to-canvas action',
    imageDesktop,
  );
  await page.screenshot({ path: resolve(artifactsDir, 'workspace-image-desktop.png') });
  await page.locator('.image-skill-return-canvas').click();
  await page.locator('[data-testid="workflow-canvas"]').waitFor({ state: 'visible', timeout: 30_000 });

  await clickNav(page, 'canvas-workspace-open-video', '.studio-shell--video, .video-operations-page');
  const videoOperationsDesktop = await page.locator('.video-operations-page').isVisible();
  const videoDesktopSelector = videoOperationsDesktop ? '.video-operations-page' : '.studio-shell--video';
  const videoDesktop = await layoutMetrics(page, videoDesktopSelector);
  assert(videoDesktop.activeNavCount === (videoOperationsDesktop ? 0 : 1), 'Video workspace navigation state is inconsistent', videoDesktop);
  assert(videoDesktop.canvasNodeCount === 0, 'Fixed video workspace must not render canvas nodes', videoDesktop);
  if (videoOperationsDesktop) {
    await page.getByRole('button', { name: '返回无限画布' }).click();
    await page.locator('[data-testid="workflow-canvas"]').waitFor({ state: 'visible', timeout: 30_000 });
  } else {
    await clickNav(page, 'canvas-workspace-open-canvas', '[data-testid="workflow-canvas"]');
  }

  await clickNav(page, 'canvas-workspace-assets', '.workspace-utility-content--assets');
  await page.locator('.asset-library-embedded .asset-library-dialog').waitFor({ state: 'visible', timeout: 30_000 });

  await clickNav(page, 'canvas-workspace-knowledge', '.workspace-utility-content--knowledge');
  await page.locator('.knowledge-panel.is-embedded').waitFor({ state: 'visible', timeout: 30_000 });

  await clickNav(page, 'canvas-workspace-api-settings', '.workspace-utility-content--settings');
  await page.locator('.workspace-settings-panel .api-settings-panel').waitFor({ state: 'visible', timeout: 30_000 });
  const settingsDesktop = await layoutMetrics(page, '.workspace-utility-shell');
  assert(settingsDesktop.activeNavCount === 1, 'Settings workspace should expose one active navigation item', settingsDesktop);
  assert(
    settingsDesktop.returnAction &&
      settingsDesktop.returnAction.width >= 44 &&
      settingsDesktop.returnAction.height >= 44 &&
      settingsDesktop.returnAction.opacity >= 0.9 &&
      settingsDesktop.returnAction.visibility === 'visible' &&
      (
        settingsDesktop.returnAction.backgroundImage !== 'none' ||
        !['rgba(0, 0, 0, 0)', 'transparent'].includes(settingsDesktop.returnAction.backgroundColor)
      ),
    'Utility workspace return action is not visually prominent',
    settingsDesktop,
  );
  await page.screenshot({ path: resolve(artifactsDir, 'workspace-settings-desktop.png') });
  const cloudSettingsButton = page.getByRole('button', { name: '云端加密' });
  await cloudSettingsButton.click();
  const cloudSettings = page.locator('.canvas-cloud-provider-manager');
  if (!(await cloudSettings.isVisible().catch(() => false))) {
    await page.waitForTimeout(1_000);
  }
  if (!(await cloudSettings.isVisible().catch(() => false))) {
    await page.screenshot({ path: resolve(artifactsDir, 'workspace-cloud-provider-failure.png'), fullPage: true });
    throw new Error(`Canvas cloud provider panel did not open: ${JSON.stringify({
      settings: (await page.locator('.workspace-settings-panel').innerText()).slice(0, 1_200),
      pageErrors,
      consoleErrors,
    })}`);
  }
  assert(
    (await cloudSettings.textContent())?.includes('调用不消耗运营积分'),
    'Canvas cloud provider settings must explain the operations-points boundary',
  );
  await page.screenshot({ path: resolve(artifactsDir, 'workspace-cloud-provider-desktop.png') });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  const settingsMobile = await layoutMetrics(page, '.workspace-utility-shell');
  assertMobileLayout(settingsMobile, 'Mobile settings workspace');
  assert(
    settingsMobile.returnAction &&
      settingsMobile.returnAction.width >= 44 &&
      settingsMobile.returnAction.height >= 44,
    'Mobile utility workspace return action is not reachable',
    settingsMobile,
  );
  await page.locator('.canvas-cloud-provider-manager').waitFor({ state: 'visible', timeout: 30_000 });
  const cloudMobile = await page.locator('.api-cloud-provider-workspace').evaluate((element) => ({
    clientWidth: element.clientWidth,
    scrollWidth: element.scrollWidth,
    clientHeight: element.clientHeight,
    scrollHeight: element.scrollHeight,
  }));
  assert(
    cloudMobile.scrollWidth <= cloudMobile.clientWidth + 1,
    'Mobile canvas cloud provider settings overflow horizontally',
    cloudMobile,
  );
  await page.screenshot({ path: resolve(artifactsDir, 'workspace-settings-mobile.png') });

  await clickNav(page, 'canvas-workspace-open-canvas', '[data-testid="workflow-canvas"]');
  const canvasReturn = await layoutMetrics(page, '[data-testid="workflow-canvas"]');
  assertMobileLayout(canvasReturn, 'Mobile canvas');
  assert(canvasReturn.canvasNodeCount >= 1, 'Returning to canvas should preserve project nodes', canvasReturn);
  assert(!canvasReturn.hasViteOverlay, 'Vite error overlay is visible', canvasReturn);
  assert(pageErrors.length === 0, 'Workspace navigation raised page errors', pageErrors);
  assert(consoleErrors.length === 0, 'Workspace navigation raised console errors', consoleErrors);

  console.log(JSON.stringify({
    ok: true,
    imageDesktop,
    generationSettingsMetrics,
    generateWhileRunning,
    videoDesktop,
    settingsDesktop,
    settingsMobile,
    canvasReturn,
    screenshots: [
      'artifacts/workspace-image-desktop.png',
      'artifacts/workspace-image-model-menu-desktop.png',
      'artifacts/workspace-settings-desktop.png',
      'artifacts/workspace-cloud-provider-desktop.png',
      'artifacts/workspace-settings-mobile.png',
    ],
  }, null, 2));
  await context.close();
} finally {
  await browser.close();
}
