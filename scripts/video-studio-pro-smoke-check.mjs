import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { findBrowser } from './canvas-smoke/smokeBrowser.mjs';

const targetUrl = process.env.VIDEO_STUDIO_SMOKE_URL || 'http://127.0.0.1:5175/';
const projectId = 'video-studio-pro-smoke-project';
const artifactsDir = resolve('artifacts');

function assert(condition, message, details) {
  if (!condition) {
    throw new Error(`${message}${details ? `: ${JSON.stringify(details)}` : ''}`);
  }
}

async function installSeed(page) {
  const now = Date.now();
  await page.addInitScript(({ id, timestamp }) => {
    localStorage.setItem('dark-ai-projects-v1', JSON.stringify([{
      id,
      name: '视频工作台验收项目',
      createdAt: timestamp,
      updatedAt: timestamp,
    }]));
    localStorage.setItem('dark-ai-current-project-id-v1', JSON.stringify(id));
    localStorage.setItem('dark-ai-current-view-v1', JSON.stringify('canvas'));
    localStorage.setItem('dark-ai-current-screen-v1', JSON.stringify('canvas'));
    localStorage.setItem(`dark-ai-director-workflow-v2:${id}`, JSON.stringify({
      viewport: { x: 0, y: 0, zoom: 1 },
      logs: [],
      canvasEdges: [],
      canvasNodes: [],
      selectedCanvasNodeIds: [],
    }));
  }, { id: projectId, timestamp: now });
}

async function dismissAnnouncement(page) {
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const modal = page.locator('.system-announcement-modal');
    if (await modal.isVisible().catch(() => false)) {
      await modal.locator('.system-announcement-close').click();
      await modal.waitFor({ state: 'detached', timeout: 10_000 });
      return;
    }
    await page.waitForTimeout(200);
  }
}

async function ensureVideoStudio(page) {
  await dismissAnnouncement(page);
  if (await page.locator('.studio-shell--video').isVisible().catch(() => false)) return;
  await page.locator('[data-testid="canvas-workspace-open-video"]').click();
  await page.locator('.studio-shell--video').waitFor({ state: 'visible', timeout: 30_000 });
}

async function collectLayout(page) {
  return page.evaluate(() => {
    const shell = document.querySelector('.studio-shell--video');
    const workspace = document.querySelector('.video-pro-workspace');
    const dock = document.querySelector('.video-pro-bottom-dock');
    const player = document.querySelector('.video-pro-player');
    const input = document.querySelector('.video-pro-input-panel');
    const advanced = document.querySelector('.video-pro-advanced-settings');
    const shellRect = shell?.getBoundingClientRect();
    const workspaceRect = workspace?.getBoundingClientRect();
    const dockRect = dock?.getBoundingClientRect();
    const playerRect = player?.getBoundingClientRect();
    const inputRect = input?.getBoundingClientRect();
    const advancedRect = advanced?.getBoundingClientRect();
    return {
      viewport: { width: window.innerWidth, height: window.innerHeight },
      documentWidth: document.documentElement.scrollWidth,
      shell: shellRect ? { width: shellRect.width, height: shellRect.height } : undefined,
      workspace: workspaceRect ? { width: workspaceRect.width, height: workspaceRect.height } : undefined,
      dock: dockRect ? { width: dockRect.width, height: dockRect.height } : undefined,
      player: playerRect ? {
        width: playerRect.width,
        height: playerRect.height,
        ratio: playerRect.width / Math.max(1, playerRect.height),
        className: player?.className,
      } : undefined,
      advancedVisibleInInput: Boolean(
        inputRect && advancedRect && advancedRect.top >= inputRect.top - 1 && advancedRect.bottom <= inputRect.bottom + 1,
      ),
      modeButtonCount: document.querySelectorAll('.video-pro-mode-switch button').length,
      selectedModeCount: document.querySelectorAll('.video-pro-mode-switch button.is-selected').length,
      preflightCount: document.querySelectorAll('.video-pro-player__preflight span').length,
      inputPrimaryCount: document.querySelectorAll('.video-pro-input-footer .video-pro-generate-button').length,
      topPrimaryCount: document.querySelectorAll('.video-pro-topbar .video-pro-generate-button').length,
      versionDetailCount: document.querySelectorAll('.video-pro-version-panel').length,
      hasViteOverlay: Boolean(document.querySelector('vite-error-overlay')),
    };
  });
}

mkdirSync(artifactsDir, { recursive: true });
const browserPath = findBrowser();
assert(browserPath, 'Chrome or Edge was not found for video studio smoke testing');
const browser = await chromium.launch({ executablePath: browserPath, headless: true });

try {
  const context = await browser.newContext({ viewport: { width: 2048, height: 1024 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  await page.route('**/api/auth/me', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({
      user: {
        id: 'video-studio-smoke-user',
        email: 'video-studio-smoke@example.com',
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
        id: 'video-studio-smoke-user',
        email: 'video-studio-smoke@example.com',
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
        planId: 'video-studio-pro',
        planName: 'Video Studio Pro',
        startsAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
        active: true,
        skillTaskBalance: 10,
      },
    }),
  }));
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await installSeed(page);
  await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 45_000 });
  await page.locator('[data-testid="workflow-canvas"]').waitFor({ state: 'visible', timeout: 30_000 });
  await ensureVideoStudio(page);

  const providerPicker = page.locator('.video-pro-provider-picker select');
  await providerPicker.waitFor({ state: 'visible', timeout: 30_000 });
  const providerLabels = await providerPicker.locator('option').allTextContents();
  assert(providerLabels.length === 4, 'Video provider selector must contain exactly four product providers', { providerLabels });
  for (const expectedProvider of ['Seedance', 'Kling O3', 'Grok', 'MiniMax H3']) {
    assert(providerLabels.some((label) => label.includes(expectedProvider)), 'Video provider is missing from the top-level selector', {
      expectedProvider,
      providerLabels,
    });
  }
  for (const removedProvider of ['VEO', 'Omni', 'RunningHub', '平台托管']) {
    assert(!providerLabels.some((label) => label.includes(removedProvider)), 'Removed provider is still visible', {
      removedProvider,
      providerLabels,
    });
  }

  await providerPicker.selectOption('volcengine-seedance');
  const modelPicker = page.locator('.video-pro-model-picker select');
  const seedanceModels = await modelPicker.locator('option').evaluateAll((options) => options.map((option) => ({
    value: option.value,
    disabled: option.disabled,
  })));
  assert(seedanceModels.map((item) => item.value).join(',') === [
    'doubao-seedance-2-0-260128',
    'doubao-seedance-2-0-fast-260128',
    'seedance-2.5-api-pending',
  ].join(','), 'Seedance model versions do not match the product scope', seedanceModels);
  assert(seedanceModels.find((item) => item.value === 'seedance-2.5-api-pending')?.disabled, 'Seedance 2.5 must stay disabled until an official API model ID exists');

  await providerPicker.selectOption('kling-official');
  assert((await modelPicker.locator('option').allTextContents()).length === 1, 'Kling must expose only O3');
  assert(await modelPicker.inputValue() === 'kling-o3', 'Kling O3 did not activate its model');

  await providerPicker.selectOption('grok-relay');
  const grokModels = await modelPicker.locator('option').evaluateAll((options) => options.map((option) => option.value));
  assert(grokModels.join(',') === 'grok-imagine-video-1.5,grok-imagine-video', 'Grok must expose only official product models', grokModels);

  await providerPicker.selectOption('minimax-h3');
  assert(await modelPicker.inputValue() === 'MiniMax-H3', 'MiniMax H3 did not activate its model');
  await providerPicker.selectOption('volcengine-seedance');

  const initialLayout = await collectLayout(page);
  assert(initialLayout.documentWidth <= initialLayout.viewport.width + 1, 'Video studio has horizontal overflow', initialLayout);
  assert(initialLayout.dock && initialLayout.dock.height >= 90 && initialLayout.dock.height <= 160, 'Empty version strip has an unexpected height', initialLayout);
  assert(initialLayout.modeButtonCount === 3 && initialLayout.selectedModeCount === 1, 'Top mode state is incomplete', initialLayout);
  assert(initialLayout.preflightCount === 3, 'Empty player should expose three real preflight checks', initialLayout);
  assert(initialLayout.inputPrimaryCount === 1 && initialLayout.topPrimaryCount === 0, 'Video generation should expose one primary action in the input panel', initialLayout);
  assert(initialLayout.versionDetailCount === 1, 'Persistent version detail panel is missing', initialLayout);
  assert(!initialLayout.hasViteOverlay, 'Vite error overlay is visible', initialLayout);
  await page.screenshot({ path: resolve(artifactsDir, 'video-studio-pro-final-2048.png') });

  const prompt = page.locator('.video-pro-prompt-section textarea');
  await prompt.fill('一枚银色腕表缓慢旋转，镜头平稳推进');
  await page.locator('.video-pro-style-chips button').filter({ hasText: '科技素材' }).click();
  await page.locator('.video-pro-final-prompt summary').click();
  const finalPrompt = await page.locator('.video-pro-final-prompt p').textContent();
  assert(finalPrompt?.includes('未来科技质感'), 'Final Prompt does not reveal the selected style prompt', { finalPrompt });

  await page.locator('.video-pro-segmented-options--ratio button').filter({ hasText: '9:16' }).click();
  const portraitLayout = await collectLayout(page);
  assert(portraitLayout.player?.className.includes('is-portrait'), '9:16 preview did not switch to portrait presentation', portraitLayout);
  assert(Math.abs((portraitLayout.player?.ratio ?? 0) - 9 / 16) < 0.04, '9:16 preview ratio is inaccurate', portraitLayout);

  await page.locator('.video-pro-mode-switch button').filter({ hasText: '更多模式' }).click();
  assert(await page.locator('.video-pro-advanced-settings').evaluate((details) => details.open), 'More modes did not reveal advanced settings');

  await page.reload({ waitUntil: 'domcontentloaded' });
  await ensureVideoStudio(page);
  assert(await prompt.inputValue() === '一枚银色腕表缓慢旋转，镜头平稳推进', 'Project video prompt draft was not restored');
  assert(await page.locator('.video-pro-style-chips button.is-selected').textContent().then((text) => text?.includes('科技素材')), 'Project style draft was not restored');
  assert(await page.locator('.video-pro-segmented-options--ratio button.is-selected').textContent().then((text) => text?.includes('9:16')), 'Project aspect draft was not restored');

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.locator('.video-pro-segmented-options--ratio button').filter({ hasText: '16:9' }).click();
  await page.waitForTimeout(250);
  const compactLayout = await collectLayout(page);
  assert(compactLayout.documentWidth <= compactLayout.viewport.width + 1, '1440 layout has horizontal overflow', compactLayout);
  assert(compactLayout.inputPrimaryCount === 1 && compactLayout.topPrimaryCount === 0, '1440 layout duplicated the primary generation action', compactLayout);
  await page.screenshot({ path: resolve(artifactsDir, 'video-studio-pro-final-1440.png') });

  await page.evaluate((id) => {
    const now = new Date().toISOString();
    localStorage.setItem(`dark-ai-studio-video-tasks-v1:${id}`, JSON.stringify([{
      id: 'video-studio-smoke-task',
      status: 'completed',
      prompt: '单任务多结果结构验收',
      duration: '5s',
      aspect: '9:16',
      resolution: '720p',
      referenceMode: 'text',
      operation: 'text-to-video',
      providerLabel: 'Smoke provider',
      model: 'seedance2.0',
      createdAt: now,
      finishedAt: now,
      durationMs: 5000,
      resultIds: ['result-a', 'result-b'],
    }]));
  }, projectId);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await ensureVideoStudio(page);
  await page.locator('.video-pro-bottom-collapse').click();
  const collapsedLayout = await collectLayout(page);
  assert(collapsedLayout.dock && collapsedLayout.dock.height <= 46, 'Dock collapse control did not reclaim preview space', collapsedLayout);
  assert(pageErrors.length === 0, 'Video studio raised page errors', pageErrors);

  console.log(JSON.stringify({
    ok: true,
    initialLayout,
    portraitLayout,
    compactLayout,
    collapsedLayout,
    screenshots: [
      'artifacts/video-studio-pro-final-2048.png',
      'artifacts/video-studio-pro-final-1440.png',
    ],
  }, null, 2));
  await context.close();
} finally {
  await browser.close();
}
