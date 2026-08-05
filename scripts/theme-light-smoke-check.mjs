import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { findBrowser } from './canvas-smoke/smokeBrowser.mjs';

const targetUrl = process.env.THEME_LIGHT_SMOKE_URL || 'http://127.0.0.1:5175/';
const artifactsDir = resolve('artifacts/theme-light-visual');
const projectId = 'theme-light-smoke-project';

const requestedScenarios = new Set((process.env.THEME_LIGHT_SMOKE_SCENARIOS ?? '').split(',').map((value) => value.trim()).filter(Boolean));
const scenarios = [
  { name: 'projects-light-desktop', screen: 'projects', root: '.project-hub-shell', surface: '.project-hub-frame', criticalLight: ['.project-ops-launcher-action'], viewport: { width: 1440, height: 960 } },
  { name: 'canvas-light-desktop', screen: 'canvas', root: '[data-testid="workflow-canvas"]', surface: '.canvas-topbar > .canvas-brand', criticalLight: ['.canvas-run-queue'], viewport: { width: 1440, height: 960 } },
  { name: 'canvas-light-wide', screen: 'canvas', root: '[data-testid="workflow-canvas"]', surface: '.canvas-topbar > .canvas-brand', criticalLight: ['.canvas-run-queue'], viewport: { width: 2048, height: 1024 } },
  { name: 'image-light-desktop', screen: 'image', root: '[data-testid="image-skill-workbench"]', surface: '.image-skill-navigation', criticalLight: ['.image-skill-operations-header', '.image-skill-reference-a-results', '.image-skill-operations-footer'], viewport: { width: 1440, height: 960 } },
  { name: 'video-light-desktop', screen: 'video', root: '.video-pro-shell', surface: '.video-pro-input-panel', criticalLight: ['.video-pro-topbar', '.video-pro-stage', '.video-pro-player', '.video-pro-version-panel'], viewport: { width: 1440, height: 960 } },
  { name: 'assets-light-desktop', screen: 'assets', root: '.workspace-utility-shell', surface: '.asset-library-dialog', criticalLight: ['.asset-library-dialog-header'], viewport: { width: 1440, height: 960 } },
  { name: 'knowledge-light-desktop', screen: 'knowledge', root: '.workspace-utility-shell', surface: '.knowledge-panel', criticalLight: ['.knowledge-panel-header'], viewport: { width: 1440, height: 960 } },
  { name: 'settings-light-desktop', screen: 'settings', root: '.workspace-utility-shell', surface: '.workspace-settings-panel', criticalLight: ['.api-platform-workspace', '.api-platform-connection', '.api-platform-model-detail'], viewport: { width: 1440, height: 960 } },
  { name: 'skill-developer-light-desktop', screen: 'skill-developer', root: '[data-testid="skill-developer-workspace"]', surface: '.skill-dev-library', criticalLight: ['.skill-dev-editor__header'], viewport: { width: 1440, height: 960 } },
  { name: 'canvas-light-mobile', screen: 'canvas', root: '[data-testid="workflow-canvas"]', surface: '.canvas-topbar > .canvas-brand', viewport: { width: 390, height: 844 } },
  { name: 'projects-delete-dialog-light-desktop', screen: 'projects', root: 'body', surface: '.project-delete-dialog', criticalLight: ['.project-delete-dialog'], interaction: 'project-delete-dialog', viewport: { width: 1440, height: 960 } },
  { name: 'image-history-light-desktop', screen: 'image', root: '[data-testid="image-skill-workbench"]', surface: '.image-skill-history', criticalLight: ['.image-skill-history'], interaction: 'image-history', viewport: { width: 1440, height: 960 } },
  { name: 'settings-presets-light-desktop', screen: 'settings', root: '.workspace-utility-shell', surface: '.api-preset-workspace', criticalLight: ['.api-preset-card'], interaction: 'settings-presets', viewport: { width: 1440, height: 960 } },
  { name: 'video-advanced-light-desktop', screen: 'video', root: '.video-pro-shell', surface: '.video-pro-input-panel', criticalLight: ['.video-pro-stage', '.video-pro-player', '.video-pro-advanced-settings[open] .video-pro-advanced-settings__body'], interaction: 'video-advanced', viewport: { width: 1440, height: 960 } },
  { name: 'canvas-create-menu-light-desktop', screen: 'canvas', root: '[data-testid="workflow-canvas"]', surface: '.canvas-node-pie-menu__action', criticalLight: ['.canvas-node-pie-menu__action', '.canvas-node-pie-menu__center'], interaction: 'canvas-create-menu', viewport: { width: 1440, height: 960 } },
  { name: 'canvas-pan-settings-light-desktop', screen: 'canvas', root: '[data-testid="workflow-canvas"]', surface: '.canvas-pan-settings-popover', criticalLight: ['.canvas-pan-settings-popover'], interaction: 'canvas-pan-settings', viewport: { width: 1440, height: 960 } },
  { name: 'canvas-codex-ready-light-wide', screen: 'canvas', root: '[data-testid="workflow-canvas"]', surface: '.ai-assistant-sidebar', criticalLight: ['.codex-runtime-shell'], interaction: 'canvas-codex-ready', viewport: { width: 2048, height: 1024 } },
  { name: 'canvas-announcement-light-desktop', screen: 'canvas', root: 'body', surface: '.system-announcement-panel', criticalLight: ['.system-announcement-card'], interaction: 'canvas-announcement', viewport: { width: 1440, height: 960 } },
  { name: 'canvas-running-task-light-desktop', screen: 'canvas', root: '[data-testid="workflow-canvas"]', surface: '.canvas-run-queue-trigger', criticalLight: ['.canvas-run-queue-trigger'], interaction: 'canvas-running-task', viewport: { width: 1440, height: 960 } },
].filter((scenario) => requestedScenarios.size === 0 || requestedScenarios.has(scenario.name));

function assert(condition, message, details) {
  if (!condition) throw new Error(`${message}${details ? `: ${JSON.stringify(details)}` : ''}`);
}

function seededData(screen) {
  const timestamp = 1_710_000_000_000;
  const isoNow = new Date(timestamp).toISOString();
  const node = (id, type, title, x, y, width, height, extra = {}) => ({
    id,
    type,
    title,
    position: { x, y },
    size: { width, height },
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
      name: 'Daylight Neutral Project',
      createdAt: timestamp,
      updatedAt: timestamp,
      revision: 1,
    },
    workflow: {
      schemaVersion: 2,
      viewport: { x: 220, y: 140, zoom: 0.74 },
      logs: [],
      canvasEdges: [{
        id: 'theme-edge-prompt-model',
        fromNodeId: 'theme-prompt',
        fromHandle: 'right',
        fromPortId: 'text',
        toNodeId: 'theme-model',
        toHandle: 'input',
        toPortId: 'prompt',
        type: 'prompt',
      }],
      selectedCanvasNodeId: 'theme-model',
      selectedCanvasNodeIds: ['theme-model'],
      canvasPrefs: { compactTopbar: false, reduceTransparency: false, showMinimap: true },
      canvasNodes: [
        node('theme-api', 'api', 'Model settings', -500, 90, 410, 250),
        node('theme-prompt', 'prompt', 'Product prompt', 20, 100, 450, 250, {
          prompt: 'Clean product photography with natural shadows.',
        }),
        node('theme-model', 'model-call', 'Image generation', 610, 90, 600, 430, {
          prompt: 'Create a clean square product image.',
          generationConfig: {
            mode: 'image',
            providerId: 'codex-sidecar',
            model: 'gpt-image-1',
            aspectRatio: '1:1',
            imageSize: '1K',
            count: 1,
            strength: 70,
            imageSkill: {
              skillId: 'product-scene',
              skillVersion: 1,
              platform: 'xiaohongshu',
              stylePreset: 'clean-studio',
              brief: 'Daylight Neutral visual smoke test',
            },
          },
        }),
        node('theme-result', 'image', 'Generated result', 1340, 110, 500, 360, { imagePreviewMode: 'thumbnail' }),
        node('theme-agent', 'agent', 'Canvas assistant', 620, 600, 460, 250, {
          prompt: 'Review this workflow and recommend the next action.',
          generationConfig: { mode: 'agent', providerId: '', model: '', aspectRatio: 'auto', imageSize: '1K', count: 1, strength: 40 },
        }),
      ],
    },
    screen,
  };
}

async function installSeed(page, screen, interaction) {
  const data = seededData(screen);
  await page.addInitScript(({ seed, id, scenarioInteraction }) => {
    const initialScreen = seed.screen === 'skill-developer' ? 'projects' : seed.screen;
    localStorage.setItem('dark-ai-projects-v1', JSON.stringify([seed.project]));
    localStorage.setItem('dark-ai-current-project-id-v1', JSON.stringify(id));
    localStorage.setItem('dark-ai-current-view-v1', JSON.stringify(initialScreen === 'projects' ? 'projects' : 'canvas'));
    localStorage.setItem('dark-ai-current-screen-v1', JSON.stringify(initialScreen));
    localStorage.setItem('dark-ai-canvas-theme-mode-v1', JSON.stringify('light'));
    localStorage.setItem(`dark-ai-director-workflow-v2:${id}`, JSON.stringify(seed.workflow));
    if (scenarioInteraction === 'canvas-codex-ready') {
      localStorage.setItem('ai-canvas-agent-engine-v1', JSON.stringify({ engine: 'codex-sidecar' }));
      localStorage.setItem('dark-ai-assistant-sidebar-collapsed-v2', JSON.stringify(false));
    }
  }, { seed: data, id: projectId, scenarioInteraction: interaction });
}

async function dismissAnnouncement(page) {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const modal = page.locator('.system-announcement-modal');
    if (await modal.isVisible().catch(() => false)) {
      await modal.locator('.system-announcement-close').click();
      await modal.waitFor({ state: 'detached', timeout: 10_000 });
      return;
    }
    await page.waitForTimeout(150);
  }
}

async function applyScenarioInteraction(page, scenario) {
  if (scenario.interaction === 'canvas-announcement') {
    await page.locator('.system-announcement-modal').waitFor({ state: 'visible' });
  }
  if (scenario.interaction === 'canvas-running-task') {
    const minimizeButton = page.locator('[data-testid="canvas-run-queue-minimize"]');
    if (await minimizeButton.isVisible().catch(() => false)) {
      await minimizeButton.click();
    }
    await page.locator('.canvas-run-queue-trigger').waitFor({ state: 'visible' });
    await page.evaluate(() => {
      const trigger = document.querySelector('.canvas-run-queue-trigger');
      trigger?.classList.add('has-running-tasks');
      const status = trigger?.querySelector('.canvas-run-queue-trigger__copy small');
      if (status) status.textContent = '\u4efb\u52a1\u8fdb\u884c\u4e2d';
    });
  }
  if (scenario.interaction === 'project-delete-dialog') {
    await page.locator('.project-delete-button').first().click();
    await page.locator('.project-delete-dialog').waitFor({ state: 'visible' });
  }
  if (scenario.interaction === 'image-history') {
    await page.locator('[data-testid="open-image-skill-history"]').click();
    await page.locator('[data-testid="image-skill-history"]').waitFor({ state: 'visible' });
  }
  if (scenario.interaction === 'settings-presets') {
    await page.locator('.api-provider-sidebar__nav button').nth(1).click();
    await page.locator('.api-preset-workspace').waitFor({ state: 'visible' });
  }
  if (scenario.interaction === 'video-advanced') {
    const details = page.locator('details.video-pro-advanced-settings');
    if (!(await details.evaluate((element) => element.hasAttribute('open')))) {
      await details.locator(':scope > summary').click();
    }
    await page.locator('.video-pro-advanced-settings[open] .video-pro-advanced-settings__body').waitFor({ state: 'visible' });
  }
  if (scenario.interaction === 'canvas-create-menu') {
    await page.mouse.click(720, 480, { button: 'right' });
    await page.locator('[data-testid="canvas-node-pie-menu"]').waitFor({ state: 'visible' });
    await page.locator('.canvas-node-pie-menu__action').first().hover();
  }
  if (scenario.interaction === 'canvas-pan-settings') {
    await page.locator('[data-testid="canvas-pan-settings-trigger"]').click();
    await page.locator('[data-testid="canvas-pan-settings-popover"]').waitFor({ state: 'visible' });
  }
  if (scenario.interaction === 'canvas-codex-ready') {
    await page.evaluate(() => {
      for (const element of document.querySelectorAll('.codex-status-pill, .codex-header-status-chip, .codex-assistant-header-icon')) {
        for (const className of [...element.classList]) {
          if (className.startsWith('is-')) element.classList.remove(className);
        }
        element.classList.add('is-ready');
      }
    });
  }
}

function rgbLuminance(rgb) {
  const values = rgb.match(/[\d.]+/g)?.slice(0, 3).map(Number) ?? [];
  const scale = rgb.startsWith('color(') && values.every((value) => value <= 1) ? 255 : 1;
  return values.length === 3 ? values.reduce((sum, value) => sum + value * scale, 0) / 3 : 0;
}

async function visualAudit(page, scenario) {
  return page.evaluate(({ rootSelector, allowedDarkSelector }) => {
    const root = document.querySelector(rootSelector);
    if (!root) return { lowContrastText: [], unexpectedDarkSurfaces: [], unexpectedGreenStyles: [], clippedControls: [] };

    const parseColor = (value) => {
      const channels = value.match(/[\d.]+/g)?.map(Number) ?? [];
      if (channels.length < 3) return undefined;
      const scale = value.startsWith('color(') && channels.slice(0, 3).every((channel) => channel <= 1) ? 255 : 1;
      return { r: channels[0] * scale, g: channels[1] * scale, b: channels[2] * scale, a: channels[3] ?? 1 };
    };
    const solidBackground = (element) => {
      let current = element;
      while (current) {
        const parsed = parseColor(getComputedStyle(current).backgroundColor);
        if (parsed && parsed.a >= 0.95) return parsed;
        current = current.parentElement;
      }
      return { r: 255, g: 255, b: 255, a: 1 };
    };
    const relativeLuminance = ({ r, g, b }) => {
      const linear = [r, g, b].map((channel) => {
        const value = channel / 255;
        return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
    };
    const contrastRatio = (foreground, background) => {
      const alpha = foreground.a ?? 1;
      const compositedForeground = alpha >= 0.99 ? foreground : {
        r: foreground.r * alpha + background.r * (1 - alpha),
        g: foreground.g * alpha + background.g * (1 - alpha),
        b: foreground.b * alpha + background.b * (1 - alpha),
      };
      const lighter = Math.max(relativeLuminance(compositedForeground), relativeLuminance(background));
      const darker = Math.min(relativeLuminance(compositedForeground), relativeLuminance(background));
      return (lighter + 0.05) / (darker + 0.05);
    };
    const colorHue = ({ r, g, b }) => {
      const channels = [r, g, b].map((channel) => channel / 255);
      const maximum = Math.max(...channels);
      const minimum = Math.min(...channels);
      const delta = maximum - minimum;
      const lightness = (maximum + minimum) / 2;
      if (delta === 0) return { hue: 0, saturation: 0, lightness };
      const saturation = delta / (1 - Math.abs(2 * lightness - 1));
      let hue;
      if (maximum === channels[0]) hue = 60 * (((channels[1] - channels[2]) / delta) % 6);
      else if (maximum === channels[1]) hue = 60 * ((channels[2] - channels[0]) / delta + 2);
      else hue = 60 * ((channels[0] - channels[1]) / delta + 4);
      return { hue: hue < 0 ? hue + 360 : hue, saturation, lightness };
    };
    const descriptor = (element) => ({
      tag: element.tagName.toLowerCase(),
      className: typeof element.className === 'string' ? element.className.slice(0, 180) : '',
      path: Array.from({ length: 4 }).reduce((parts, _, index) => {
        const ancestor = index === 0 ? element : parts.element?.parentElement;
        if (!ancestor) return parts;
        const classes = typeof ancestor.className === 'string' ? ancestor.className.trim().split(/\s+/).filter(Boolean).slice(0, 3).join('.') : '';
        parts.items.unshift(`${ancestor.tagName.toLowerCase()}${classes ? `.${classes}` : ''}`);
        parts.element = ancestor;
        return parts;
      }, { items: [], element }).items.join(' > '),
      text: Array.from(element.childNodes)
        .filter((node) => node.nodeType === Node.TEXT_NODE)
        .map((node) => node.textContent?.trim())
        .filter(Boolean)
        .join(' ')
        .slice(0, 100),
    });
    const isVisible = (element) => {
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      return rect.width > 0 && rect.height > 0 && style.display !== 'none' && style.visibility !== 'hidden' && Number(style.opacity) > 0.15;
    };

    const lowContrastText = [];
    const unexpectedDarkSurfaces = [];
    const unexpectedGreenStyles = [];
    const clippedControls = [];
    const topEdgeControls = [];
    for (const element of root.querySelectorAll('*')) {
      if (!isVisible(element)) continue;
      const style = getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      const ownText = Array.from(element.childNodes).some((node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim());
      if (ownText && !element.matches(':disabled, [aria-disabled="true"]')) {
        const foreground = parseColor(style.color);
        const background = solidBackground(element);
        if (foreground) {
          const ratio = contrastRatio(foreground, background) * Number(style.opacity || 1);
          const isLargeText = Number.parseFloat(style.fontSize) >= 18 || (Number.parseFloat(style.fontSize) >= 14 && Number.parseInt(style.fontWeight, 10) >= 700);
          const minimumRatio = isLargeText ? 3 : 4.5;
          if (ratio < minimumRatio) lowContrastText.push({ ...descriptor(element), ratio: Number(ratio.toFixed(2)), minimumRatio, color: style.color, background });
        }
      }

      const ownBackground = parseColor(style.backgroundColor);
      const isAllowedDark = allowedDarkSelector && element.closest(allowedDarkSelector);
      if (ownBackground && ownBackground.a >= 0.95 && relativeLuminance(ownBackground) < 0.08 && rect.width * rect.height >= 300 && !isAllowedDark) {
        unexpectedDarkSurfaces.push({ ...descriptor(element), width: Math.round(rect.width), height: Math.round(rect.height), background: style.backgroundColor });
      }

      const isMediaPixelSurface = element.matches('img, video, canvas') || element.closest('.image-ops-preview-dialog, .image-skill-history__preview, .studio-reference-preview-dialog');
      if (!isMediaPixelSurface) {
        const pseudoStyles = ['::before', '::after']
          .map((pseudo) => ({ pseudo, style: getComputedStyle(element, pseudo) }))
          .filter(({ style: pseudoStyle }) => (
            pseudoStyle.content !== 'none'
            && pseudoStyle.display !== 'none'
            && pseudoStyle.visibility !== 'hidden'
            && Number(pseudoStyle.opacity) > 0.15
          ));
        const styleSources = [{ pseudo: '', style }, ...pseudoStyles];
        const greenStyle = styleSources
          .flatMap(({ pseudo, style: sourceStyle }) => (
            ['color', 'backgroundColor', 'borderTopColor', 'borderRightColor', 'borderBottomColor', 'borderLeftColor']
              .map((property) => ({ pseudo, property, value: sourceStyle[property], parsed: parseColor(sourceStyle[property]) }))
          ))
          .find(({ parsed }) => {
            if (!parsed || parsed.a < 0.06) return false;
            const { hue, saturation, lightness } = colorHue(parsed);
            return hue >= 70 && hue <= 170 && saturation >= 0.32 && lightness >= 0.16 && lightness <= 0.94;
          });
        if (greenStyle) unexpectedGreenStyles.push({ ...descriptor(element), pseudo: greenStyle.pseudo, property: greenStyle.property, value: greenStyle.value });
      }

      if (
        element.matches('button, input, select, textarea, [role="button"]')
        && !element.closest('.canvas-world')
        && (rect.top < -1 || rect.left < -1 || rect.right > window.innerWidth + 1)
      ) {
        clippedControls.push({
          ...descriptor(element),
          rect: { x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.width), height: Math.round(rect.height) },
        });
      }


      if (element.matches('button, [role="button"]') && rect.top >= -1 && rect.top < 6 && rect.bottom > 6) {
        topEdgeControls.push({
          ...descriptor(element),
          rect: { x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.width), height: Math.round(rect.height) },
        });
      }
    }

    return {
      lowContrastText: lowContrastText.slice(0, 40),
      unexpectedDarkSurfaces: unexpectedDarkSurfaces.slice(0, 30),
      unexpectedGreenStyles: unexpectedGreenStyles.slice(0, 40),
      clippedControls: clippedControls.slice(0, 30),
      topEdgeControls: topEdgeControls.slice(0, 30),
    };
  }, {
    rootSelector: scenario.root,
    allowedDarkSelector: '.studio-stage, .canvas-node-media-preview, .image-preview-dialog, .image-ops-preview-dialog, .image-skill-history__preview, .studio-reference-preview-dialog, .studio-result-media',
  });
}

async function pageMetrics(page, scenario) {
  return page.evaluate(({ rootSelector, surfaceSelector, criticalLightSelectors }) => {
    const visibleBackground = (element) => {
      let current = element;
      while (current) {
        const background = getComputedStyle(current).backgroundColor;
        if (background !== 'transparent' && !background.endsWith(', 0)')) return background;
        current = current.parentElement;
      }
      return getComputedStyle(document.body).backgroundColor;
    };
    const root = document.querySelector(rootSelector);
    const surface = document.querySelector(surfaceSelector);
    const criticalLightBackgrounds = criticalLightSelectors.map((selector) => {
      const element = document.querySelector(selector);
      return { selector, present: Boolean(element), background: element ? visibleBackground(element) : undefined };
    });
    const visibleToggle = Array.from(document.querySelectorAll('[data-testid="app-theme-toggle"], [data-testid="canvas-topbar-tool-theme"]'))
      .find((element) => {
        const rect = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        return rect.width > 0 && rect.height > 0 && style.visibility !== 'hidden';
      });
    const toggleRect = visibleToggle?.getBoundingClientRect();
    const railTypography = Array.from(document.querySelectorAll('.canvas-workspace-rail-button')).map((button) => {
      const label = button.lastElementChild;
      const style = getComputedStyle(label ?? button);
      const rect = label?.getBoundingClientRect();
      return {
        testId: button.getAttribute('data-testid'),
        fontFamily: style.fontFamily,
        fontSize: style.fontSize,
        fontWeight: style.fontWeight,
        lineHeight: style.lineHeight,
        letterSpacing: style.letterSpacing,
        labelHeight: rect?.height,
      };
    });
    const rectFor = (selector) => {
      const element = document.querySelector(selector);
      const rect = element?.getBoundingClientRect();
      return rect ? { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height } : undefined;
    };
    const railFooter = rectFor('.canvas-workspace-rail-footer');
    const railThemeToggle = rectFor('.canvas-workspace-rail-footer .canvas-workspace-theme-toggle');
    const minimap = rectFor('.canvas-minimap');
    const topbarCenter = rectFor('.canvas-topbar-center');
    const topbarTools = rectFor('.canvas-topbar-toolstrip');
    const agentControl = rectFor('.canvas-topbar-center > .agent-engine-control');
    const topbarActions = rectFor('.canvas-topbar > .canvas-topbar-actions');
    const zoomPanel = rectFor('.canvas-zoom');
    const zoomPanSettings = rectFor('.canvas-zoom > .canvas-pan-settings');
    const panPopoverElement = document.querySelector('.canvas-pan-settings-popover');
    const panPopover = rectFor('.canvas-pan-settings-popover');
    const panPopoverProbe = panPopover
      ? document.elementFromPoint(panPopover.left + 20, panPopover.top + 20)
      : null;
    const zoomChildren = Array.from(document.querySelector('.canvas-zoom')?.children ?? [])
      .map((element) => ({
        kind: element.className || element.tagName.toLowerCase(),
        rect: element.getBoundingClientRect(),
      }))
      .filter(({ rect }) => rect.width > 0 && rect.height > 0)
      .map(({ kind, rect }) => ({
        kind,
        left: rect.left,
        top: rect.top,
        right: rect.right,
        bottom: rect.bottom,
        width: rect.width,
        height: rect.height,
      }));
    const orderedZoomChildren = [...zoomChildren].sort((left, right) => left.left - right.left);
    const zoomChildOverlaps = orderedZoomChildren.slice(1).filter((item, index) => (
      item.left < orderedZoomChildren[index].right - 1
    ));
    const railControlOverflows = Array.from(document.querySelectorAll('.canvas-workspace-rail-main button, .canvas-workspace-rail-footer button'))
      .filter((element) => {
        const rect = element.getBoundingClientRect();
        const container = element.closest('.canvas-workspace-rail-main, .canvas-workspace-rail-footer')?.getBoundingClientRect();
        return container && (rect.left < container.left - 1 || rect.right > container.right + 1);
      })
      .map((element) => element.className);
    const availableToolsRight = agentControl?.left ?? topbarCenter?.right;
    const expectedToolsCenter = topbarCenter && availableToolsRight ? (topbarCenter.left + availableToolsRight) / 2 : undefined;
    const actualToolsCenter = topbarTools ? (topbarTools.left + topbarTools.right) / 2 : undefined;
    return {
      theme: document.documentElement.dataset.theme,
      canvasTheme: document.documentElement.dataset.canvasTheme,
      viewport: { width: window.innerWidth, height: window.innerHeight },
      documentWidth: document.documentElement.scrollWidth,
      rootBackground: root ? visibleBackground(root) : undefined,
      surfaceBackground: surface ? visibleBackground(surface) : undefined,
      criticalLightBackgrounds,
      toggle: toggleRect ? { width: toggleRect.width, height: toggleRect.height } : undefined,
      railTypography,
      canvasLayout: {
        railThemeContained: railFooter && railThemeToggle
          ? railThemeToggle.left >= railFooter.left - 1 && railThemeToggle.right <= railFooter.right + 1
          : undefined,
        minimapGap: minimap && railThemeToggle ? minimap.left - railThemeToggle.right : undefined,
        toolCenterDeviation: expectedToolsCenter !== undefined && actualToolsCenter !== undefined
          ? Math.abs(expectedToolsCenter - actualToolsCenter)
          : undefined,
        agentRunTopDeviation: agentControl && topbarActions
          ? Math.abs(agentControl.top - topbarActions.top)
          : undefined,
        agentRunHeightDeviation: agentControl && topbarActions
          ? Math.abs(agentControl.height - topbarActions.height)
          : undefined,
        agentControlHeight: agentControl?.height,
        topbarActionsHeight: topbarActions?.height,
        zoomChildren,
        zoomChildOverlaps,
        zoomPanContained: zoomPanel && zoomPanSettings
          ? zoomPanSettings.left >= zoomPanel.left - 1
            && zoomPanSettings.right <= zoomPanel.right + 1
            && zoomPanSettings.top >= zoomPanel.top - 1
            && zoomPanSettings.bottom <= zoomPanel.bottom + 1
          : undefined,
        panPopoverTopmost: panPopoverElement && panPopoverProbe
          ? panPopoverElement === panPopoverProbe || panPopoverElement.contains(panPopoverProbe)
          : undefined,
        panPopover,
        panPopoverProbe: panPopoverProbe
          ? `${panPopoverProbe.tagName.toLowerCase()}.${typeof panPopoverProbe.className === 'string' ? panPopoverProbe.className : ''}`
          : undefined,
        railControlOverflows,
      },
      hasViteOverlay: Boolean(document.querySelector('vite-error-overlay')),
    };
  }, {
    rootSelector: scenario.root,
    surfaceSelector: scenario.surface,
    criticalLightSelectors: scenario.criticalLight ?? [],
  });
}

async function verifyThemeToggle(page, scenario) {
  const toggle = page.locator('[data-testid="app-theme-toggle"], [data-testid="canvas-topbar-tool-theme"]').filter({ visible: true }).first();
  await toggle.click();
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
  await toggle.click();
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'light');
  assert(await page.evaluate(() => JSON.parse(localStorage.getItem('dark-ai-canvas-theme-mode-v1')) === 'light'), `${scenario.name} did not persist the restored light theme`);
}

mkdirSync(artifactsDir, { recursive: true });
const reachable = await fetch(targetUrl, { signal: AbortSignal.timeout(3_000) }).then((response) => response.status < 500).catch(() => false);
assert(reachable, `Theme smoke target is not reachable at ${targetUrl}`);
const browserPath = findBrowser();
assert(browserPath, 'Chrome or Edge was not found for theme smoke testing');
const browser = await chromium.launch({ executablePath: browserPath, headless: true });
const results = [];

try {
  for (const scenario of scenarios) {
    const context = await browser.newContext({
      viewport: scenario.viewport,
      deviceScaleFactor: 1,
      colorScheme: 'light',
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    const pageErrors = [];
    const consoleErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text());
    });

    await installSeed(page, scenario.screen, scenario.interaction);
    await page.goto(targetUrl, { waitUntil: 'networkidle', timeout: 45_000 });
    if (scenario.interaction !== 'canvas-announcement') {
      await dismissAnnouncement(page);
    }
    if (scenario.screen === 'skill-developer') {
      await page.locator('[data-testid="nav-skill-developer"]').click();
    }
    await page.locator(scenario.root).waitFor({ state: 'visible', timeout: 30_000 });
    await applyScenarioInteraction(page, scenario);
    await page.addStyleTag({ content: '*,*::before,*::after{animation-duration:.001ms!important;transition:none!important;caret-color:transparent!important}' });
    await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise((resolveFrame) => requestAnimationFrame(() => requestAnimationFrame(resolveFrame)));
    });
    await page.waitForTimeout(200);

    const metrics = await pageMetrics(page, scenario);
    const audit = await visualAudit(page, scenario);
    assert(metrics.theme === 'light' && metrics.canvasTheme === 'light', `${scenario.name} has the wrong theme`, metrics);
    assert(metrics.documentWidth <= metrics.viewport.width + 1, `${scenario.name} has horizontal overflow`, metrics);
    assert(rgbLuminance(metrics.rootBackground ?? '') >= 220, `${scenario.name} root is not a light surface`, metrics);
    assert(rgbLuminance(metrics.surfaceBackground ?? '') >= 220, `${scenario.name} primary surface is not light`, metrics);
    metrics.criticalLightBackgrounds.forEach((item) => {
      assert(item.present && rgbLuminance(item.background ?? '') >= 220, `${scenario.name} critical surface is not light`, item);
    });
    assert(metrics.toggle && metrics.toggle.width >= 40 && metrics.toggle.height >= 38, `${scenario.name} theme toggle is not reachable`, metrics);
    metrics.railTypography.forEach((item) => {
      assert(
        item.fontFamily.includes('Noto Sans SC')
          && item.fontSize === '10px'
          && item.fontWeight === '700'
          && item.lineHeight === '15px'
          && (item.letterSpacing === 'normal' || item.letterSpacing === '0px'),
        `${scenario.name} workspace rail typography is inconsistent`,
        item,
      );
    });
    assert(!metrics.hasViteOverlay, `${scenario.name} shows a Vite overlay`, metrics);
    assert(pageErrors.length === 0, `${scenario.name} page errors`, pageErrors);
    assert(consoleErrors.length === 0, `${scenario.name} console errors`, consoleErrors);
    assert(audit.lowContrastText.length === 0, `${scenario.name} has text below the required contrast ratio`, audit.lowContrastText);
    assert(audit.unexpectedDarkSurfaces.length === 0, `${scenario.name} has unexpected dark surfaces`, audit.unexpectedDarkSurfaces);
    assert(audit.unexpectedGreenStyles.length === 0, `${scenario.name} still contains legacy green or lime styles`, audit.unexpectedGreenStyles);
    assert(audit.clippedControls.length === 0, `${scenario.name} has controls outside the viewport`, audit.clippedControls);
    assert(audit.topEdgeControls.length === 0, `${scenario.name} has controls clipped against the top edge`, audit.topEdgeControls);

    if (scenario.screen === 'canvas' && scenario.viewport.width >= 1000) {
      assert(metrics.canvasLayout.railThemeContained === true, `${scenario.name} theme toggle overflows the workspace rail`, metrics.canvasLayout);
      assert(metrics.canvasLayout.minimapGap === undefined || metrics.canvasLayout.minimapGap >= 12, `${scenario.name} minimap overlaps the workspace rail`, metrics.canvasLayout);
      assert(metrics.canvasLayout.toolCenterDeviation === undefined || metrics.canvasLayout.toolCenterDeviation <= 6, `${scenario.name} topbar tools are not centered`, metrics.canvasLayout);
      assert(metrics.canvasLayout.agentRunTopDeviation === undefined || metrics.canvasLayout.agentRunTopDeviation <= 1, `${scenario.name} agent and run islands do not share a top edge`, metrics.canvasLayout);
      assert(metrics.canvasLayout.agentRunHeightDeviation === undefined || metrics.canvasLayout.agentRunHeightDeviation <= 1, `${scenario.name} agent and run islands use different heights`, metrics.canvasLayout);
      assert(metrics.canvasLayout.agentControlHeight === undefined || Math.abs(metrics.canvasLayout.agentControlHeight - 58) <= 1, `${scenario.name} agent island is not 58px high`, metrics.canvasLayout);
      assert(metrics.canvasLayout.topbarActionsHeight === undefined || Math.abs(metrics.canvasLayout.topbarActionsHeight - 58) <= 1, `${scenario.name} run island is not 58px high`, metrics.canvasLayout);
      assert(metrics.canvasLayout.zoomChildOverlaps.length === 0, `${scenario.name} zoom controls overlap`, metrics.canvasLayout);
      assert(metrics.canvasLayout.zoomPanContained === undefined || metrics.canvasLayout.zoomPanContained === true, `${scenario.name} pan settings escape the zoom bar`, metrics.canvasLayout);
      assert(metrics.canvasLayout.railControlOverflows.length === 0, `${scenario.name} workspace rail controls overflow`, metrics.canvasLayout);
    }

    if (scenario.name === 'projects-light-desktop') {
      await verifyThemeToggle(page, scenario);
    }

    if (scenario.interaction === 'canvas-pan-settings') {
      assert(metrics.canvasLayout.panPopoverTopmost === true, `${scenario.name} pan settings popover is visually occluded`, metrics.canvasLayout);
    }

    const screenshotPath = resolve(artifactsDir, `${scenario.name}.png`);
    await page.screenshot({ path: screenshotPath, animations: 'disabled' });
    results.push({ name: scenario.name, screenshotPath, metrics, audit });
    await context.close();
  }
} finally {
  await browser.close();
}

const outputResults = process.env.THEME_LIGHT_AUDIT_COMPACT === '1'
  ? results.map(({ name, audit }) => ({ name, audit }))
  : results;
console.log(JSON.stringify({ ok: true, targetUrl, results: outputResults }, null, 2));
