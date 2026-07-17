import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { findBrowser } from './canvas-smoke/smokeBrowser.mjs';

const targetUrl = process.env.LAZY_FEATURE_SMOKE_URL || 'http://127.0.0.1:5175/';
const projectId = 'lazy-feature-smoke-project';
const artifactsDir = resolve('artifacts');

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

function seededState({ mobile = false } = {}) {
  const now = Date.now();
  const isoNow = new Date(now).toISOString();
  const positions = mobile
    ? {
        agent: { x: 20, y: 20 },
        video: { x: 20, y: 1120 },
      }
    : {
        agent: { x: 20, y: 20 },
        video: { x: 20, y: 360 },
      };
  const createNode = (id, type, title, position, size, extra = {}) => ({
    id,
    type,
    title,
    position,
    size,
    prompt: '',
    outputAssetIds: [],
    status: 'idle',
    createdAt: isoNow,
    updatedAt: isoNow,
    ...extra,
  });

  return {
    project: {
      id: projectId,
      name: 'Lazy Feature Smoke Project',
      createdAt: now,
      updatedAt: now,
    },
    workflow: {
      viewport: mobile ? { x: 80, y: 80, zoom: 0.55 } : { x: 120, y: 80, zoom: 0.58 },
      logs: [],
      canvasEdges: [],
      selectedCanvasNodeIds: [],
      canvasPrefs: {
        compactTopbar: false,
        reduceTransparency: false,
        showMinimap: true,
      },
      canvasNodes: [
        createNode(
          'lazy-smoke-agent',
          'agent',
          'Agent smoke',
          positions.agent,
          { width: 430, height: 236 },
          {
            prompt: 'Validate agent controls.',
            generationConfig: {
              mode: 'agent',
              providerId: '',
              model: '',
              aspectRatio: 'auto',
              imageSize: '1K',
              count: 1,
              strength: 40,
            },
          },
        ),
        createNode(
          'lazy-smoke-video',
          'video',
          'Video smoke',
          positions.video,
          { width: 520, height: 292 },
          {
            prompt: 'Validate video controls.',
            generationConfig: {
              mode: 'video',
              providerId: '',
              model: '',
              aspectRatio: '16:9',
              imageSize: '1K',
              count: 1,
              strength: 40,
              videoDurationSeconds: 5,
              videoAspectRatio: '16:9',
              videoResolution: '720p',
              videoReferenceMode: 'text',
            },
          },
        ),
      ],
    },
  };
}

async function installSeed(page, options) {
  const { project, workflow } = seededState(options);
  await page.addInitScript(({ project: nextProject, workflow: nextWorkflow, id }) => {
    localStorage.setItem('dark-ai-projects-v1', JSON.stringify([nextProject]));
    localStorage.setItem('dark-ai-current-project-id-v1', JSON.stringify(id));
    localStorage.setItem('dark-ai-current-view-v1', JSON.stringify('canvas'));
    localStorage.setItem('dark-ai-current-screen-v1', JSON.stringify('canvas'));
    localStorage.setItem(`dark-ai-director-workflow-v2:${id}`, JSON.stringify(nextWorkflow));
  }, { project, workflow, id: projectId });
}

async function dismissAnnouncement(page) {
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const announcement = page.locator('.system-announcement-modal');
    if (await announcement.isVisible().catch(() => false)) {
      await announcement.locator('.system-announcement-close').click();
      await announcement.waitFor({ state: 'detached', timeout: 5_000 });
      return;
    }
    await page.waitForTimeout(250);
  }
  assert(
    !await page.locator('.system-announcement-modal').isVisible().catch(() => false),
    'System announcement could not be dismissed.',
  );
}

async function selectNode(page, nodeId) {
  await dismissAnnouncement(page);
  const card = page.locator(`[data-testid="canvas-node-card"][data-node-id="${nodeId}"]`);
  await card.waitFor({ state: 'visible', timeout: 30_000 });
  await card.click();
}

function intersectsViewport(box, viewport) {
  return Boolean(
    box &&
      box.width > 0 &&
      box.height > 0 &&
      box.x < viewport.width &&
      box.y < viewport.height &&
      box.x + box.width > 0 &&
      box.y + box.height > 0
  );
}

async function isHitTarget(locator) {
  return locator.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    return {
      hit: Boolean(hit && (hit === element || element.contains(hit))),
      tagName: hit?.tagName,
      className: typeof hit?.className === 'string' ? hit.className : undefined,
      testId: hit?.getAttribute('data-testid'),
      canvasSurface: hit?.getAttribute('data-canvas-surface'),
      targetNodeId: element.closest('[data-node-id]')?.getAttribute('data-node-id'),
      hitNodeId: hit?.closest('[data-node-id]')?.getAttribute('data-node-id'),
      targetZIndex: getComputedStyle(element).zIndex,
      hitZIndex: hit ? getComputedStyle(hit).zIndex : undefined,
    };
  });
}

async function panCanvasUp(page, distance = 240) {
  await page.mouse.move(370, 520);
  await page.mouse.down({ button: 'middle' });
  await page.mouse.move(370, 520 - distance, { steps: 8 });
  await page.mouse.up({ button: 'middle' });
  await page.waitForTimeout(250);
}

mkdirSync(artifactsDir, { recursive: true });
const browserPath = findBrowser();
assert(browserPath, 'Chrome or Edge was not found for lazy feature smoke testing.');
const browser = await chromium.launch({
  executablePath: browserPath,
  headless: true,
  args: ['--enable-webgl', '--ignore-gpu-blocklist', '--use-angle=swiftshader'],
});

try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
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
  assert(await page.locator('vite-error-overlay').count() === 0, 'Vite error overlay is visible.');

  await selectNode(page, 'lazy-smoke-agent');
  const agentPanel = page.locator('.agent-node-panel');
  await agentPanel.waitFor({ state: 'visible', timeout: 30_000 });
  const agent = {
    panel: await agentPanel.count(),
    task: await page.locator('.agent-node-task-card').count(),
    run: await page.locator('.agent-node-run-button').count(),
  };
  assert(agent.panel && agent.task && agent.run, `Agent controls are incomplete: ${JSON.stringify(agent)}`);

  await selectNode(page, 'lazy-smoke-video');
  const videoControls = page.locator('.video-node-controls');
  await videoControls.waitFor({ state: 'visible', timeout: 30_000 });
  const video = {
    controls: await videoControls.count(),
    prompt: await page.locator('.video-node-prompt').count(),
    run: await page.locator('.video-node-run-button').count(),
  };
  assert(video.controls && video.prompt && video.run, `Video controls are incomplete: ${JSON.stringify(video)}`);
  assert(pageErrors.length === 0, `Page errors: ${JSON.stringify(pageErrors)}`);
  assert(consoleErrors.length === 0, `Console errors: ${JSON.stringify(consoleErrors)}`);

  await context.close();

  const mobileViewport = { width: 390, height: 844 };
  const mobileContext = await browser.newContext({ viewport: mobileViewport, deviceScaleFactor: 1 });
  const mobilePage = await mobileContext.newPage();
  const mobilePageErrors = [];
  const mobileConsoleErrors = [];
  mobilePage.on('pageerror', (error) => mobilePageErrors.push(error.message));
  mobilePage.on('console', (message) => {
    if (message.type() === 'error') {
      mobileConsoleErrors.push(message.text());
    }
  });

  await installSeed(mobilePage, { mobile: true });
  await mobilePage.goto(targetUrl, { waitUntil: 'networkidle', timeout: 45_000 });
  await dismissAnnouncement(mobilePage);
  assert(await mobilePage.locator('vite-error-overlay').count() === 0, 'Mobile Vite error overlay is visible.');

  await selectNode(mobilePage, 'lazy-smoke-agent');
  const mobileAgentPanel = mobilePage.locator('.agent-node-panel');
  const mobileAgentRun = mobilePage.locator('.agent-node-run-button');
  await mobileAgentPanel.waitFor({ state: 'visible', timeout: 30_000 });
  const agentMobile = {
    panel: await mobileAgentPanel.count(),
    task: await mobilePage.locator('.agent-node-task-card').count(),
    run: await mobileAgentRun.count(),
    runBox: await mobileAgentRun.boundingBox(),
    runHitTarget: await isHitTarget(mobileAgentRun),
  };
  assert(agentMobile.panel && agentMobile.task && agentMobile.run, `Mobile Agent controls are incomplete: ${JSON.stringify(agentMobile)}`);
  assert(intersectsViewport(agentMobile.runBox, mobileViewport), `Mobile Agent run control is outside the viewport: ${JSON.stringify(agentMobile)}`);
  assert(agentMobile.runHitTarget.hit, `Mobile Agent run control is covered: ${JSON.stringify(agentMobile)}`);
  await mobilePage.screenshot({ path: resolve(artifactsDir, 'agent-node-mobile-smoke.png') });

  const mobileVideoCard = mobilePage.locator('[data-testid="canvas-node-card"][data-node-id="lazy-smoke-video"]');
  let mobileVideoCardBox = await mobileVideoCard.boundingBox();
  for (let attempt = 0; attempt < 6 && !intersectsViewport(mobileVideoCardBox, mobileViewport); attempt += 1) {
    await panCanvasUp(mobilePage);
    mobileVideoCardBox = await mobileVideoCard.boundingBox();
  }
  assert(intersectsViewport(mobileVideoCardBox, mobileViewport), `Mobile Video node could not be panned into view: ${JSON.stringify(mobileVideoCardBox)}`);
  await selectNode(mobilePage, 'lazy-smoke-video');
  const mobileVideoControls = mobilePage.locator('.video-node-controls');
  const mobileVideoRun = mobilePage.locator('.video-node-run-button');
  await mobileVideoControls.waitFor({ state: 'visible', timeout: 30_000 });
  let mobileVideoRunBox = await mobileVideoRun.boundingBox();
  for (let attempt = 0; attempt < 6 && !intersectsViewport(mobileVideoRunBox, mobileViewport); attempt += 1) {
    await panCanvasUp(mobilePage);
    mobileVideoRunBox = await mobileVideoRun.boundingBox();
  }
  const mobileVideoDock = mobilePage.locator('.canvas-node.free-node--video.is-selected .node-control-dock');
  await mobileVideoDock.evaluate((dock) => {
    dock.scrollTop = dock.scrollHeight;
  });
  await mobilePage.waitForTimeout(250);
  mobileVideoRunBox = await mobileVideoRun.boundingBox();
  const videoMobile = {
    controls: await mobileVideoControls.count(),
    prompt: await mobilePage.locator('.video-node-prompt').count(),
    run: await mobileVideoRun.count(),
    runBox: mobileVideoRunBox,
    runHitTarget: await isHitTarget(mobileVideoRun),
    dock: await mobileVideoDock.evaluate((dock) => {
      const rect = dock.getBoundingClientRect();
      const style = getComputedStyle(dock);
      return {
        box: { x: rect.x, y: rect.y, width: rect.width, height: rect.height, bottom: rect.bottom },
        clientHeight: dock.clientHeight,
        scrollHeight: dock.scrollHeight,
        overflow: style.overflow,
        overflowY: style.overflowY,
      };
    }),
    previewBox: await mobilePage.locator('.canvas-node.free-node--video.is-selected .node-preview-stage').boundingBox(),
  };
  await mobilePage.screenshot({ path: resolve(artifactsDir, 'video-node-mobile-smoke.png') });
  assert(videoMobile.controls && videoMobile.prompt && videoMobile.run, `Mobile Video controls are incomplete: ${JSON.stringify(videoMobile)}`);
  assert(intersectsViewport(videoMobile.runBox, mobileViewport), `Mobile Video run control is outside the viewport: ${JSON.stringify(videoMobile)}`);
  assert(videoMobile.runHitTarget.hit, `Mobile Video run control is covered: ${JSON.stringify(videoMobile)}`);
  const mobileDocumentWidth = await mobilePage.evaluate(() => document.documentElement.scrollWidth);
  assert(mobileDocumentWidth <= mobileViewport.width + 1, `Mobile lazy-feature page has horizontal overflow: ${mobileDocumentWidth}`);

  assert(mobilePageErrors.length === 0, `Mobile page errors: ${JSON.stringify(mobilePageErrors)}`);
  assert(mobileConsoleErrors.length === 0, `Mobile console errors: ${JSON.stringify(mobileConsoleErrors)}`);
  await mobileContext.close();

  console.log(JSON.stringify({
    ok: true,
    desktop: { agent, video, pageErrors, consoleErrors },
    mobile: {
      agent: agentMobile,
      video: videoMobile,
      documentWidth: mobileDocumentWidth,
      pageErrors: mobilePageErrors,
      consoleErrors: mobileConsoleErrors,
    },
  }, null, 2));
} finally {
  await browser.close();
}
