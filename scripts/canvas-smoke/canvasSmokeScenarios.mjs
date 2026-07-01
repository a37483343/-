import {
  assertSmoke,
  clickSelector,
  evaluateOnPage,
  waitForNoSelector,
  waitForSelector,
  waitForSmokeCondition,
} from './smokeAssertions.mjs';

const MENU_ITEM_TEST_IDS = [
  'canvas-more-menu-item-import',
  'canvas-more-menu-item-cleanup',
  'canvas-more-menu-item-minimap',
  'canvas-more-menu-item-knowledge',
  'canvas-more-menu-item-announcement',
  'canvas-more-menu-item-theme',
  'canvas-more-menu-item-compact',
  'canvas-more-menu-item-logs',
  'canvas-more-menu-item-clear',
];

const KNOWLEDGE_BASE_TEST_IDS = [
  'knowledge-panel-bind-folder',
  'knowledge-panel-export-json',
  'knowledge-panel-import-json',
  'knowledge-panel-advanced-toggle',
  'knowledge-panel-vector-rebuild',
];

const KNOWLEDGE_ADVANCED_TEST_IDS = [
  'knowledge-panel-sync-selected',
  'knowledge-panel-sync-all',
  'knowledge-panel-feed-canvas',
  'knowledge-panel-duplicate-audit',
];

const KNOWLEDGE_FEED_TEST_IDS = [
  'knowledge-panel-classify-visible',
  'knowledge-panel-classify-default',
];

const IMAGE_EDIT_TEST_IDS = [
  'image-edit-undo',
  'image-edit-redo',
  'image-edit-set-output',
  'image-edit-flatten',
  'image-edit-export-workflow',
  'image-edit-download-composition',
  'image-edit-prompt-bar',
  'image-edit-mode-whole',
  'image-edit-mode-region',
  'image-edit-mode-brush',
  'image-edit-mode-eraser',
  'image-edit-provider-select',
  'image-edit-model-select',
  'image-edit-aspect-ratio-select',
  'image-edit-size-select',
  'image-edit-prompt-input',
  'image-edit-generate',
  'image-edit-mask-manager',
  'image-edit-mask-toggle',
  'image-edit-mask-save',
  'image-edit-mask-invert',
  'image-edit-mask-clear',
  'image-edit-revision-manager',
];

function smokeStateExpression() {
  return `(() => {
    const byTestId = (id) => document.querySelector('[data-testid="' + id + '"]');
    const root = byTestId('workflow-canvas');
    const nodes = Array.from(document.querySelectorAll('[data-testid="canvas-node"]'));
    const nodeCards = Array.from(document.querySelectorAll('[data-testid="canvas-node-card"]'));
    const uiElements = Array.from(document.querySelectorAll('[data-canvas-ui-version="phase-8-ui-v1"]'));
    const surfaceElements = Array.from(document.querySelectorAll('[data-canvas-surface]'));
    const rootStyle = root ? getComputedStyle(root) : undefined;
    const state = {
      hasCanvas: Boolean(root),
      hasTopbar: Boolean(byTestId('canvas-topbar')),
      hasRunButton: Boolean(byTestId('canvas-topbar-run')),
      hasStopButton: Boolean(byTestId('canvas-topbar-stop')),
      hasStatusBar: Boolean(byTestId('canvas-status-bar')),
      hasZoomHud: Boolean(byTestId('canvas-zoom-hud')),
      hasBottomHud: Boolean(byTestId('canvas-bottom-right-hud')),
      nodeCount: nodes.length,
      edgeCount: document.querySelectorAll('.canvas-edge').length,
      nodeIds: nodes.map((node) => node.getAttribute('data-node-id')).filter(Boolean),
      nodeTypes: nodeCards.map((node) => node.getAttribute('data-node-type')).filter(Boolean),
      nodeStatuses: nodeCards.map((node) => node.getAttribute('data-canvas-node-status')).filter(Boolean),
      pluginVersionCount: nodeCards.filter((node) => node.getAttribute('data-canvas-node-plugin-version') === 'phase-9-node-plugins-v1').length,
      pluginFamilies: [...new Set(nodeCards.map((node) => node.getAttribute('data-canvas-node-family')).filter(Boolean))],
      pluginViewStatuses: [...new Set(nodeCards.map((node) => node.getAttribute('data-canvas-node-view-status')).filter(Boolean))],
      pluginExecutions: [...new Set(nodeCards.map((node) => node.getAttribute('data-canvas-node-execution')).filter(Boolean))],
      graphExecutorCount: nodeCards.filter((node) => node.getAttribute('data-canvas-node-graph-executor') === 'true').length,
      statusText: byTestId('canvas-status-bar')?.textContent?.trim() || '',
      uiVersionCount: uiElements.length,
      uiKinds: [...new Set(uiElements.map((element) => element.getAttribute('data-canvas-ui')).filter(Boolean))],
      surfaceNames: [...new Set(surfaceElements.map((element) => element.getAttribute('data-canvas-surface')).filter(Boolean))],
      cssTokens: {
        controlHeight: rootStyle?.getPropertyValue('--canvas-ui-control-height').trim() || '',
        panelRadius: rootStyle?.getPropertyValue('--canvas-ui-panel-radius').trim() || '',
        selectedRing: rootStyle?.getPropertyValue('--canvas-ui-selected-ring').trim() || '',
        accent: rootStyle?.getPropertyValue('--canvas-ui-accent').trim() || '',
      },
      hasViteOverlay: Boolean(document.querySelector('vite-error-overlay')),
    };
    return state;
  })()`;
}

async function checkBaseCanvas(client) {
  const state = await waitForSmokeCondition(
    client,
    smokeStateExpression(),
    (value) => (
      value?.hasCanvas &&
      value.hasTopbar &&
      value.hasRunButton &&
      value.hasStopButton &&
      value.hasStatusBar &&
      value.hasZoomHud &&
      value.hasBottomHud &&
      value.nodeCount >= 4 &&
      value.edgeCount >= 1 &&
      value.nodeIds.includes('smoke-image') &&
      value.nodeTypes.includes('image') &&
      !value.hasViteOverlay
    ),
    'Base canvas interaction surface',
    { attempts: 80, intervalMs: 250 },
  );
  assertSmoke(/\d+\s+nodes/.test(state.statusText), 'Canvas HUD node count missing', state);
  assertSmoke(/\d+\s+edges/.test(state.statusText), 'Canvas HUD edge count missing', state);
  assertSmoke(state.hasRunButton && state.hasStopButton, 'Canvas run/stop controls missing', state);
  assertSmoke(state.uiVersionCount >= 12, 'Canvas UI system primitives missing', state);
  assertSmoke(['button', 'panel'].every((kind) => state.uiKinds.includes(kind)), 'Base canvas UI primitive kinds missing', state);
  assertSmoke(
    ['canvas-root', 'topbar', 'zoom-hud', 'bottom-hud', 'status-bar', 'node-frame', 'node-card'].every((surface) => state.surfaceNames.includes(surface)),
    'Base canvas semantic surfaces missing',
    state,
  );
  assertSmoke(
    state.cssTokens.controlHeight && state.cssTokens.panelRadius && state.cssTokens.selectedRing && state.cssTokens.accent,
    'Canvas UI token layer missing',
    state,
  );
  assertSmoke(state.pluginVersionCount >= 4, 'Canvas node plugin metadata missing', state);
  assertSmoke(
    ['text', 'generator', 'image', 'result'].every((family) => state.pluginFamilies.includes(family)),
    'Canvas node plugin families missing',
    state,
  );
  assertSmoke(
    state.pluginViewStatuses.includes('registered') && !state.pluginViewStatuses.includes('card-fallback'),
    'Seeded canvas nodes should use registered plugin views',
    state,
  );
  assertSmoke(
    ['none', 'provider-backed'].every((execution) => state.pluginExecutions.includes(execution)),
    'Seeded canvas node execution metadata missing',
    state,
  );
  assertSmoke(state.graphExecutorCount >= 1, 'Provider-backed graph executor metadata missing', state);
  return state;
}

async function checkApiSettings(client) {
  await clickSelector(client, '[data-testid="canvas-topbar-api-settings"]', 'API settings toggle');
  await waitForSelector(client, '[data-testid="canvas-api-settings-popover"]', 'API settings popover');
  const opened = await evaluateOnPage(client, `(() => {
    const popover = document.querySelector('[data-testid="canvas-api-settings-popover"]');
    return {
      visible: Boolean(popover),
      surface: popover?.getAttribute('data-canvas-surface'),
      text: popover?.textContent?.trim().slice(0, 200) || '',
    };
  })()`);
  assertSmoke(opened.visible, 'API settings popover did not open', opened);
  assertSmoke(opened.surface === 'api-settings-popover', 'API settings popover surface marker missing', opened);
  await clickSelector(client, '[data-testid="canvas-topbar-api-settings"]', 'API settings toggle close');
  await waitForNoSelector(client, '[data-testid="canvas-api-settings-popover"]', 'API settings popover');
  return opened;
}

async function checkMoreMenu(client) {
  await clickSelector(client, '[data-testid="canvas-topbar-more"]', 'more menu toggle');
  const menu = await waitForSmokeCondition(
    client,
    `(() => {
      const missing = ${JSON.stringify(MENU_ITEM_TEST_IDS)}.filter((id) => !document.querySelector('[data-testid="' + id + '"]'));
      const menu = document.querySelector('[data-testid="canvas-more-menu"]');
      const items = Array.from(document.querySelectorAll('[data-testid^="canvas-more-menu-item-"]'));
      return {
        hasMenu: Boolean(menu),
        menuUi: menu?.getAttribute('data-canvas-ui'),
        menuVersion: menu?.getAttribute('data-canvas-ui-version'),
        menuSurface: menu?.getAttribute('data-canvas-surface'),
        itemCount: items.length,
        itemUiCount: items.filter((item) => item.getAttribute('data-canvas-ui') === 'menu-item').length,
        itemVersionCount: items.filter((item) => item.getAttribute('data-canvas-ui-version') === 'phase-8-ui-v1').length,
        missing,
      };
    })()`,
    (value) => (
      value?.hasMenu &&
      value.menuUi === 'menu' &&
      value.menuVersion === 'phase-8-ui-v1' &&
      value.menuSurface === 'topbar-more-menu' &&
      value.itemCount >= MENU_ITEM_TEST_IDS.length &&
      value.itemUiCount >= MENU_ITEM_TEST_IDS.length &&
      value.itemVersionCount >= MENU_ITEM_TEST_IDS.length &&
      Array.isArray(value.missing) &&
      value.missing.length === 0
    ),
    'Canvas more menu items',
    { attempts: 30, intervalMs: 200 },
  );
  return menu;
}

async function checkKnowledgePanel(client) {
  await clickSelector(client, '[data-testid="canvas-more-menu-item-knowledge"]', 'knowledge menu item');
  await waitForSelector(client, '[data-testid="knowledge-panel"]', 'knowledge panel', {
    attempts: 80,
    intervalMs: 250,
  });
  const panel = await evaluateOnPage(client, `(() => {
    const panel = document.querySelector('[data-testid="knowledge-panel"]');
    const required = ${JSON.stringify(KNOWLEDGE_BASE_TEST_IDS)};
    return {
      visible: Boolean(panel),
      surface: panel?.getAttribute('data-canvas-surface'),
      text: panel?.textContent?.trim().slice(0, 300) || '',
      hasClose: Boolean(document.querySelector('[data-testid="knowledge-panel-close"]')),
      missingBaseActions: required.filter((id) => !document.querySelector('[data-testid="' + id + '"]')),
    };
  })()`);
  assertSmoke(panel.visible && panel.hasClose, 'Knowledge panel did not expose expected controls', panel);
  assertSmoke(panel.surface === 'knowledge-panel', 'Knowledge panel surface marker missing', panel);
  assertSmoke(panel.text.includes('Agent') || panel.text.includes('Knowledge'), 'Knowledge panel header missing', panel);
  assertSmoke(panel.missingBaseActions.length === 0, 'Knowledge panel base release-hardening actions missing', panel);
  await clickSelector(client, '[data-testid="knowledge-panel-advanced-toggle"]', 'knowledge advanced tools toggle');
  const advanced = await waitForSmokeCondition(
    client,
    `(() => {
      const required = ${JSON.stringify(KNOWLEDGE_ADVANCED_TEST_IDS)};
      return {
        missing: required.filter((id) => !document.querySelector('[data-testid="' + id + '"]')),
      };
    })()`,
    (value) => Array.isArray(value?.missing) && value.missing.length === 0,
    'Knowledge advanced release-hardening actions',
    { attempts: 30, intervalMs: 200 },
  );
  await clickSelector(client, '[data-testid="knowledge-panel-open-feed"]', 'knowledge feed section');
  const feed = await waitForSmokeCondition(
    client,
    `(() => {
      const required = ${JSON.stringify(KNOWLEDGE_FEED_TEST_IDS)};
      return {
        missing: required.filter((id) => !document.querySelector('[data-testid="' + id + '"]')),
      };
    })()`,
    (value) => Array.isArray(value?.missing) && value.missing.length === 0,
    'Knowledge feed classification release-hardening actions',
    { attempts: 30, intervalMs: 200 },
  );
  await clickSelector(client, '[data-testid="knowledge-panel-close"]', 'knowledge panel close');
  await waitForNoSelector(client, '[data-testid="knowledge-panel"]', 'knowledge panel', {
    attempts: 40,
    intervalMs: 200,
  });
  return { ...panel, advanced, feed };
}

async function checkHudSettings(client) {
  await clickSelector(client, '[data-testid="canvas-pan-settings-trigger"]', 'canvas pan settings');
  await waitForSelector(client, '[data-testid="canvas-pan-settings-popover"]', 'canvas pan settings popover');
  const settings = await evaluateOnPage(client, `(() => {
    const popover = document.querySelector('[data-testid="canvas-pan-settings-popover"]');
    return {
      visible: Boolean(popover),
      surface: popover?.getAttribute('data-canvas-surface'),
      radioCount: popover?.querySelectorAll('[role="radio"]').length || 0,
    };
  })()`);
  assertSmoke(settings.visible && settings.surface === 'pan-settings-popover' && settings.radioCount >= 2, 'HUD settings popover surface marker missing', settings);
  return settings;
}

async function checkImagePreviewNode(client) {
  await clickSelector(client, '[data-testid="canvas-node-card"][data-node-id="smoke-image"]', 'smoke image node');
  const state = await waitForSmokeCondition(
    client,
    `(() => {
      const selectedCard = document.querySelector('[data-testid="canvas-node-card"][data-node-id="smoke-image"].is-selected');
      const stage = document.querySelector('[data-testid="image-preview-stage"]');
      const toolbar = document.querySelector('[data-testid="image-preview-toolbar"]');
      const retouch = document.querySelector('[data-testid="image-preview-toolbar-retouch"]');
      const download = document.querySelector('[data-testid="image-preview-toolbar-download"]');
      const stageDownload = document.querySelector('[data-testid="image-preview-stage-download"]');
      const grid = document.querySelector('[data-testid="image-preview-toolbar-grid"]');
      const split = document.querySelector('[data-testid="image-preview-toolbar-split"]');
      const hudRetouch = document.querySelector('[data-testid="selected-image-preview-retouch"]');
      const hudDownload = document.querySelector('[data-testid="selected-image-preview-download"]');
      return {
        selected: Boolean(selectedCard),
        selectedMini: Boolean(document.querySelector('[data-testid="selected-node-mini"]')),
        selectedCardSurface: selectedCard?.getAttribute('data-canvas-surface'),
        selectedCardStatus: selectedCard?.getAttribute('data-canvas-node-status'),
        selectedPluginVersion: selectedCard?.getAttribute('data-canvas-node-plugin-version'),
        selectedPluginFamily: selectedCard?.getAttribute('data-canvas-node-family'),
        selectedPluginViewStatus: selectedCard?.getAttribute('data-canvas-node-view-status'),
        selectedPluginExecution: selectedCard?.getAttribute('data-canvas-node-execution'),
        selectedPluginGraphExecutor: selectedCard?.getAttribute('data-canvas-node-graph-executor') === 'true',
        stageSurface: stage?.getAttribute('data-canvas-surface'),
        stageAssetCount: stage?.getAttribute('data-asset-count'),
        hasToolbar: Boolean(toolbar),
        toolbarSurface: toolbar?.getAttribute('data-canvas-surface'),
        toolbarUi: toolbar?.getAttribute('data-canvas-ui'),
        toolbarVersion: toolbar?.getAttribute('data-canvas-ui-version'),
        retouchPlanned: retouch?.getAttribute('data-planned') === 'true',
        downloadPlanned: download?.getAttribute('data-planned') === 'true',
        gridPlanned: grid?.getAttribute('data-planned') === 'true',
        splitPlanned: split?.getAttribute('data-planned') === 'true',
        hasStageDownload: Boolean(stageDownload),
        downloadEntrypointCount: [
          download,
          hudDownload,
          stageDownload,
        ].filter(Boolean).length,
        hudRetouchDisabled: hudRetouch instanceof HTMLButtonElement ? hudRetouch.disabled : undefined,
        hudDownloadDisabled: hudDownload instanceof HTMLButtonElement ? hudDownload.disabled : undefined,
      };
    })()`,
    (value) => (
      value?.selected &&
      value.selectedMini &&
      value.selectedCardSurface === 'node-card' &&
      value.selectedCardStatus === 'success' &&
      value.selectedPluginVersion === 'phase-9-node-plugins-v1' &&
      value.selectedPluginFamily === 'image' &&
      value.selectedPluginViewStatus === 'registered' &&
      value.selectedPluginExecution === 'none' &&
      value.selectedPluginGraphExecutor === false &&
      value.stageSurface === 'image-preview-stage' &&
      value.stageAssetCount === '1' &&
      value.hasToolbar &&
      value.toolbarSurface === 'image-preview-toolbar' &&
      value.toolbarUi === 'toolbar' &&
      value.toolbarVersion === 'phase-8-ui-v1' &&
      value.retouchPlanned === false &&
      value.downloadPlanned === false &&
      value.gridPlanned === true &&
      value.splitPlanned === false &&
      value.hasStageDownload &&
      value.downloadEntrypointCount >= 3 &&
      value.hudRetouchDisabled === false &&
      value.hudDownloadDisabled === false
    ),
    'Image preview selected controls',
    { attempts: 60, intervalMs: 250 },
  );

  await clickSelector(client, '[data-testid="image-preview-toolbar-split"]', 'image preview grid split');
  const splitMenu = await waitForSmokeCondition(
    client,
    `(() => {
      const menu = document.querySelector('.image-preview-grid-split-menu');
      return {
        visible: Boolean(menu),
        presetCount: menu?.querySelectorAll('.image-preview-grid-split-menu-item').length || 0,
        inputCount: menu?.querySelectorAll('.image-preview-grid-split-field input').length || 0,
        hasSubmit: Boolean(menu?.querySelector('.image-preview-grid-split-submit')),
      };
    })()`,
    (value) => value?.visible && value.presetCount >= 4 && value.inputCount === 2 && value.hasSubmit,
    'Image preview grid split menu',
    { attempts: 30, intervalMs: 200 },
  );
  await clickSelector(client, '[data-testid="canvas-topbar"]', 'canvas topbar');
  await waitForNoSelector(client, '.image-preview-grid-split-menu', 'image preview grid split menu', {
    attempts: 30,
    intervalMs: 200,
  });

  await clickSelector(client, '[data-testid="image-preview-toolbar-retouch"]', 'image preview retouch');
  await waitForSelector(client, '[data-testid="image-edit-workspace"]', 'image edit workspace', {
    attempts: 60,
    intervalMs: 250,
  });
  const workspace = await evaluateOnPage(client, `(() => {
    const workspace = document.querySelector('[data-testid="image-edit-workspace"]');
    const required = ${JSON.stringify(IMAGE_EDIT_TEST_IDS)};
    return {
      visible: Boolean(workspace),
      surface: workspace?.getAttribute('data-canvas-surface'),
      role: workspace?.getAttribute('role'),
      missingControls: required.filter((id) => !document.querySelector('[data-testid="' + id + '"]')),
    };
  })()`);
  assertSmoke(
    workspace.visible &&
      workspace.surface === 'image-edit-workspace' &&
      workspace.role === 'dialog' &&
      workspace.missingControls.length === 0,
    'Image edit workspace surface marker missing',
    workspace,
  );
  await clickSelector(client, '[data-testid="image-edit-workspace-close"]', 'image edit workspace close');
  await waitForNoSelector(client, '[data-testid="image-edit-workspace"]', 'image edit workspace');
  return { ...state, splitMenu, workspace };
}

export async function runCanvasSmokeScenarios(client) {
  const baseCanvas = await checkBaseCanvas(client);
  const apiSettings = await checkApiSettings(client);
  const moreMenu = await checkMoreMenu(client);
  const knowledgePanel = await checkKnowledgePanel(client);
  const hudSettings = await checkHudSettings(client);
  const imagePreview = await checkImagePreviewNode(client);

  return {
    baseCanvas,
    apiSettings,
    moreMenu,
    knowledgePanel,
    hudSettings,
    imagePreview,
  };
}
