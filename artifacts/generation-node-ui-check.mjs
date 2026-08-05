import { mkdirSync, statSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { CdpClient } from '../scripts/canvas-smoke/cdpClient.mjs';
import {
  fetchJson,
  findBrowser,
  getFreePort,
  launchSmokeBrowser,
  removeProfileDir,
  wait,
  waitForCdp,
  waitForProcessExit,
} from '../scripts/canvas-smoke/smokeBrowser.mjs';

const repoRoot = resolve(import.meta.dirname, '..');
const artifactsDir = resolve(repoRoot, 'artifacts');
const targetUrl = 'http://127.0.0.1:5175/';
const projectId = 'generation-node-ui-check';
const resultPath = resolve(artifactsDir, 'generation-node-ui-check-result.json');

function seedStorageExpression(origin) {
  const now = Date.now();
  const isoNow = new Date(now).toISOString();
  const project = { id: projectId, name: 'Generation Node UI Check', createdAt: now, updatedAt: now };
  const workflowState = {
    viewport: { x: 260, y: 120, zoom: 0.86 },
    logs: [],
    canvasNodes: [
      {
        id: 'ui-image-generator',
        type: 'model-call',
        title: '图片生成',
        position: { x: -100, y: 80 },
        size: { width: 440, height: 300 },
        prompt: '电影感工业产品场景，冷峻金属结构，清晰主体与空间层次。',
        generationConfig: {
          mode: 'image',
          providerId: 'image-provider',
          model: 'gpt-image-2',
          aspectRatio: '16:9',
          imageSize: '2K',
          count: 4,
          strength: 40,
        },
        outputAssetIds: [],
        generationHistory: [],
        status: 'idle',
        createdAt: isoNow,
        updatedAt: isoNow,
      },
      {
        id: 'ui-video-generator',
        type: 'video',
        title: '视频生成',
        position: { x: 480, y: 80 },
        size: { width: 500, height: 300 },
        prompt: '产品在机械空间中缓慢推进，低机位跟拍，灯光扫过金属表面。',
        generationConfig: {
          mode: 'video',
          providerId: 'video-provider',
          model: 'doubao-seedance-2-0-260128',
          aspectRatio: '16:9',
          imageSize: '1K',
          count: 1,
          strength: 40,
          video: {
            version: 2,
            family: 'seedance2',
            variant: 'doubao-seedance-2-0-260128',
            operation: 'text-to-video',
            durationSeconds: 5,
            aspectRatio: '16:9',
            resolution: '720p',
            generateAudio: true,
            watermark: false,
            enhancePrompt: true,
            cameraFixed: false,
            webSearch: false,
          },
        },
        referencedAssetIds: [],
        outputAssetIds: [],
        generationHistory: [],
        status: 'idle',
        createdAt: isoNow,
        updatedAt: isoNow,
      },
    ],
    canvasEdges: [],
    selectedCanvasNodeId: undefined,
    selectedCanvasNodeIds: [],
    canvasPrefs: { compactTopbar: false, reduceTransparency: false, showMinimap: false },
  };

  return `(() => {
    if (location.origin !== ${JSON.stringify(origin)}) return;
    localStorage.setItem('dark-ai-projects-v1', JSON.stringify([${JSON.stringify(project)}]));
    localStorage.setItem('dark-ai-current-project-id-v1', JSON.stringify(${JSON.stringify(projectId)}));
    localStorage.setItem('dark-ai-current-view-v1', JSON.stringify('canvas'));
    localStorage.setItem('dark-ai-current-screen-v1', JSON.stringify('canvas'));
    localStorage.setItem('dark-ai-canvas-theme-mode-v1', JSON.stringify('dark'));
    localStorage.setItem('dark-ai-system-announcement-seen-v1', JSON.stringify('0.1.0'));
    localStorage.setItem(${JSON.stringify(`dark-ai-director-workflow-v2:${projectId}`)}, JSON.stringify(${JSON.stringify(workflowState)}));
  })();`;
}

async function evaluate(client, expression) {
  const result = await client.send('Runtime.evaluate', { expression, returnByValue: true }, 10000);
  return result.result?.value;
}

async function waitFor(client, expression, predicate, label) {
  let lastValue;
  for (let attempt = 0; attempt < 80; attempt += 1) {
    lastValue = await evaluate(client, expression).catch(() => undefined);
    if (predicate(lastValue)) return lastValue;
    await wait(150);
  }
  throw new Error(`${label} timed out: ${JSON.stringify(lastValue)}`);
}

function nodeMetricsExpression(nodeId) {
  return `(() => {
    const card = document.querySelector('[data-testid="canvas-node-card"][data-node-id="${nodeId}"]');
    if (!(card instanceof HTMLElement)) return undefined;
    const header = card.querySelector(':scope > .free-node-title');
    const media = card.querySelector(':scope > .node-media-shell');
    const dock = card.querySelector(':scope > .node-control-dock');
    const rect = card.getBoundingClientRect();
    const headerRect = header?.getBoundingClientRect();
    const mediaRect = media?.getBoundingClientRect();
    const dockRect = dock?.getBoundingClientRect();
    const visibleElements = (selector) => Array.from(card.querySelectorAll(selector)).filter((element) => {
      const style = getComputedStyle(element);
      const elementRect = element.getBoundingClientRect();
      return style.display !== 'none' && style.visibility !== 'hidden' && elementRect.width > 0 && elementRect.height > 0;
    });
    const overlapPairs = (elements) => elements.flatMap((element, index) => {
      const first = element.getBoundingClientRect();
      return elements.slice(index + 1).flatMap((candidate) => {
        const second = candidate.getBoundingClientRect();
        const overlapX = Math.min(first.right, second.right) - Math.max(first.left, second.left);
        const overlapY = Math.min(first.bottom, second.bottom) - Math.max(first.top, second.top);
        return overlapX > 1 && overlapY > 1
          ? [(element.className || element.tagName) + ' <> ' + (candidate.className || candidate.tagName)]
          : [];
      });
    });
    const headerControls = visibleElements(':scope > .node-control-dock .generator-control-header .node-mode-chips > button, :scope > .node-control-dock .generator-control-header .generator-reference-status, :scope > .node-control-dock .generator-control-header .generator-input-summary, :scope > .node-control-dock .node-dock-expand');
    const toolbarControls = visibleElements(':scope > .node-control-dock .generator-toolbar > .generator-select-shell, :scope > .node-control-dock .generator-toolbar > .generate-submit');
    const handles = Array.from(card.querySelectorAll('.connection-handle')).map((element) => {
      const handleRect = element.getBoundingClientRect();
      const parentRect = element.parentElement?.getBoundingClientRect();
      return {
        className: element.className,
        rect: { left: handleRect.left, top: handleRect.top, right: handleRect.right, bottom: handleRect.bottom, width: handleRect.width, height: handleRect.height },
        parentClassName: element.parentElement?.className,
        parentRect: parentRect ? { left: parentRect.left, top: parentRect.top, right: parentRect.right, bottom: parentRect.bottom } : undefined,
        parentOverflow: element.parentElement ? getComputedStyle(element.parentElement).overflow : undefined,
      };
    });
    return {
      selected: card.classList.contains('is-selected') || card.classList.contains('selected'),
      className: card.className,
      styleAttribute: card.getAttribute('style'),
      computed: {
        width: getComputedStyle(card).width,
        height: getComputedStyle(card).height,
        minHeight: getComputedStyle(card).minHeight,
        frameWidth: getComputedStyle(card).getPropertyValue('--generator-frame-width').trim(),
        frameHeight: getComputedStyle(card).getPropertyValue('--generator-frame-height').trim(),
      },
      rect: { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height },
      header: headerRect ? { top: headerRect.top, bottom: headerRect.bottom, width: headerRect.width, height: headerRect.height } : undefined,
      media: mediaRect ? { top: mediaRect.top, bottom: mediaRect.bottom, width: mediaRect.width, height: mediaRect.height } : undefined,
      dock: dockRect ? { top: dockRect.top, bottom: dockRect.bottom, width: dockRect.width, height: dockRect.height } : undefined,
      historyChip: Boolean(card.querySelector('.generation-node-history-chip')),
      statusChip: Boolean(card.querySelector('.generation-node-status-chip')),
      consoleOverflowX: dock instanceof HTMLElement ? dock.scrollWidth - dock.clientWidth : 0,
      primaryVideoControls: card.querySelectorAll('.generator-video-field--compact-primary').length,
      visiblePrimaryVideoControls: Array.from(card.querySelectorAll('.generator-video-field--compact-primary')).filter((element) => getComputedStyle(element).display !== 'none').length,
      allVideoControls: card.querySelectorAll('.generator-video-model-controls--compact > *').length,
      visibleVideoControls: Array.from(card.querySelectorAll('.generator-video-model-controls--compact > *')).filter((element) => getComputedStyle(element).display !== 'none').length,
      dockExpanded: dock?.classList.contains('is-expanded') ?? false,
      controlOverlaps: [...overlapPairs(headerControls), ...overlapPairs(toolbarControls)],
      handles,
    };
  })()`;
}

async function clickNode(client, nodeId) {
  await evaluate(client, `(() => {
    const card = document.querySelector('[data-testid="canvas-node-card"][data-node-id="${nodeId}"]');
    if (!(card instanceof HTMLElement)) return false;
    card.click();
    return true;
  })()`);
  return waitFor(client, nodeMetricsExpression(nodeId), (value) => value?.selected && value?.dock, `${nodeId} selection`);
}

async function capture(client, path) {
  const screenshot = await client.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }, 15000);
  writeFileSync(path, Buffer.from(screenshot.data, 'base64'));
}

async function dismissAnnouncements(client) {
  let clearChecks = 0;
  for (let attempt = 0; attempt < 32; attempt += 1) {
    const hasModal = await evaluate(client, `(() => {
      const modal = document.querySelector('.system-announcement-modal');
      const close = modal?.querySelector('.system-announcement-close, .system-announcement-footer .primary-button');
      if (close instanceof HTMLElement) close.click();
      return Boolean(modal);
    })()`);
    clearChecks = hasModal ? 0 : clearChecks + 1;
    if (attempt > 16 && clearChecks >= 5) return;
    await wait(200);
  }
}

function assertLayout(before, after, label) {
  if (Math.abs(before.rect.width - after.rect.width) > 0.5 || Math.abs(before.rect.height - after.rect.height) > 0.5) {
    throw new Error(`${label} resized after selection: ${JSON.stringify({ before, after })}`);
  }
  if (!after.dock || after.dock.top < after.rect.bottom + 5) {
    throw new Error(`${label} console is not attached below the node: ${JSON.stringify(after)}`);
  }
  if (!after.header || !after.media || after.header.bottom > after.media.top + 0.5) {
    throw new Error(`${label} header overlaps preview: ${JSON.stringify(after)}`);
  }
  if (!after.historyChip || !after.statusChip) {
    throw new Error(`${label} header status metadata is missing: ${JSON.stringify(after)}`);
  }
  if (after.consoleOverflowX > 2) {
    throw new Error(`${label} console has horizontal overflow: ${JSON.stringify(after)}`);
  }
  if (after.controlOverlaps?.length) {
    throw new Error(`${label} console controls overlap: ${JSON.stringify(after.controlOverlaps)}`);
  }
}

function assertConnectionPorts(metrics, label) {
  for (const handle of metrics.handles ?? []) {
    if (handle.parentOverflow !== 'visible') {
      throw new Error(`${label} connection port is clipped by its parent: ${JSON.stringify(handle)}`);
    }
    const selectedHandle = handle.className.includes('is-selected-handle');
    const minimumRenderedSize = selectedHandle ? 25 : 13;
    if (handle.rect.width < minimumRenderedSize || handle.rect.height < minimumRenderedSize) {
      throw new Error(`${label} connection port is not fully rendered: ${JSON.stringify(handle)}`);
    }
  }
}

async function run() {
  mkdirSync(artifactsDir, { recursive: true });
  const browser = findBrowser();
  if (!browser) throw new Error('No Chrome or Edge browser found.');
  const profileDir = resolve(artifactsDir, `generation-node-ui-profile-${process.pid}`);
  const port = await getFreePort();
  const { browserProcess } = launchSmokeBrowser(browser, port, profileDir);
  let client;

  try {
    await waitForCdp(port);
    const tab = await fetchJson(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' });
    client = new CdpClient(tab.webSocketDebuggerUrl);
    await client.open();
    await client.send('Runtime.enable');
    await client.send('Log.enable');
    await client.send('Page.enable');
    await client.send('Page.addScriptToEvaluateOnNewDocument', { source: seedStorageExpression(new URL(targetUrl).origin) });
    await client.send('Page.navigate', { url: targetUrl }, 15000).catch(() => client.fire('Page.navigate', { url: targetUrl }));

    await waitFor(
      client,
      `(() => ({ nodes: document.querySelectorAll('[data-testid="canvas-node-card"]').length, overlay: Boolean(document.querySelector('vite-error-overlay')) }))()`,
      (value) => value?.nodes === 2 && !value.overlay,
      'generation nodes',
    );

    await dismissAnnouncements(client);

    const imageBefore = await evaluate(client, nodeMetricsExpression('ui-image-generator'));
    const videoBefore = await evaluate(client, nodeMetricsExpression('ui-video-generator'));
    assertConnectionPorts(imageBefore, 'Image node');
    assertConnectionPorts(videoBefore, 'Video node');
    const imageAfter = await clickNode(client, 'ui-image-generator');
    assertLayout(imageBefore, imageAfter, 'Image node');
    assertConnectionPorts(imageAfter, 'Image node');
    const imageScreenshot = resolve(artifactsDir, 'generation-node-image-selected.png');
    await dismissAnnouncements(client);
    await capture(client, imageScreenshot);

    const videoAfter = await clickNode(client, 'ui-video-generator');
    assertLayout(videoBefore, videoAfter, 'Video node');
    assertConnectionPorts(videoAfter, 'Video node');
    if (videoAfter.primaryVideoControls < 1 || videoAfter.visiblePrimaryVideoControls !== videoAfter.primaryVideoControls) {
      throw new Error(`Video primary controls are incomplete: ${JSON.stringify(videoAfter)}`);
    }
    await wait(500);
    const hasVideoInspector = await evaluate(client, `(() => Boolean(document.querySelector('.canvas-inspector--video')))()`);
    if (hasVideoInspector) throw new Error('Video inspector opened alongside the node console.');
    const videoScreenshot = resolve(artifactsDir, 'generation-node-video-selected.png');
    await dismissAnnouncements(client);
    await capture(client, videoScreenshot);
    await evaluate(client, `(() => {
      const button = document.querySelector('[data-node-id="ui-video-generator"] .node-dock-expand');
      if (button instanceof HTMLElement) button.click();
    })()`);
    const videoExpanded = await waitFor(
      client,
      nodeMetricsExpression('ui-video-generator'),
      (value) => value?.dockExpanded && value.visibleVideoControls > value.visiblePrimaryVideoControls,
      'expanded video controls',
    );

    const runtimeIssues = {
      consoleErrors: client.consoleMessages.filter((message) => message.type === 'error').length,
      exceptions: client.exceptions.length,
      logErrors: client.logEntries.filter((entry) => entry.level === 'error').length,
    };
    if (runtimeIssues.exceptions || runtimeIssues.logErrors) {
      throw new Error(`Runtime issues: ${JSON.stringify(runtimeIssues)}`);
    }

    const result = {
      ok: true,
      imageBefore,
      imageAfter,
      videoBefore,
      videoAfter,
      videoExpanded,
      hasVideoInspector,
      runtimeIssues,
      screenshots: [
        { path: imageScreenshot, bytes: statSync(imageScreenshot).size },
        { path: videoScreenshot, bytes: statSync(videoScreenshot).size },
      ],
    };
    writeFileSync(resultPath, JSON.stringify(result, null, 2));
    console.log(JSON.stringify(result, null, 2));
  } finally {
    client?.close();
    if (!browserProcess.killed) browserProcess.kill('SIGKILL');
    await waitForProcessExit(browserProcess);
    await removeProfileDir(profileDir, { artifactsDir, keepProfile: false });
  }
}

run().catch((error) => {
  writeFileSync(resultPath, JSON.stringify({ ok: false, error: error.stack || String(error) }, null, 2));
  console.error(error.stack || String(error));
  process.exitCode = 1;
});
