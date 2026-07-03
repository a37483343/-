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

async function checkCanvasNodeDragAndLoweredControls(client) {
  const initial = await evaluateOnPage(client, `(() => {
    const frame = document.querySelector('[data-testid="canvas-node"][data-node-id="smoke-model"]');
    const card = document.querySelector('[data-testid="canvas-node-card"][data-node-id="smoke-model"]');
    if (!(frame instanceof HTMLElement) || !(card instanceof HTMLElement)) {
      return { ok: false, reason: 'missing-smoke-model' };
    }
    const before = frame.getBoundingClientRect();
    const startX = before.left + Math.min(220, before.width / 2);
    const startY = before.top + Math.min(150, before.height / 2);
    const hit = frame;
    const edgePath = document.querySelector('.canvas-edge[data-edge-id="smoke-edge-generated-image"]');
    return {
      ok: true,
      role: frame.getAttribute('role'),
      roleDescription: frame.getAttribute('aria-roledescription'),
      startX,
      startY,
      hitTag: hit?.tagName,
      hitClass: hit instanceof HTMLElement ? hit.className : undefined,
      edgePathD: edgePath instanceof SVGPathElement ? edgePath.getAttribute('d') : undefined,
      before: { left: before.left, top: before.top },
    };
  })()`);
  assertSmoke(initial.ok, 'Canvas node drag smoke node missing', initial);
  assertSmoke(
    initial.role === 'button' && initial.roleDescription === 'canvas node',
    'Canvas node frame drag semantics missing',
    initial,
  );

  await client.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x: initial.startX,
    y: initial.startY,
    button: 'left',
    buttons: 1,
    clickCount: 1,
  });
  for (let step = 1; step <= 6; step += 1) {
    await client.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: initial.startX - (80 * step) / 6,
      y: initial.startY - (80 * step) / 6,
      button: 'left',
      buttons: 1,
    });
  }
  const liveEdgeState = await waitForSmokeCondition(
    client,
    `(() => {
      const frame = document.querySelector('[data-testid="canvas-node"][data-node-id="smoke-model"]');
      const edgePath = document.querySelector('.canvas-edge[data-edge-id="smoke-edge-generated-image"]');
      const d = edgePath instanceof SVGPathElement ? edgePath.getAttribute('d') : undefined;
      return {
        hasFrame: frame instanceof HTMLElement,
        hasEdgePath: edgePath instanceof SVGPathElement,
        initialPath: ${JSON.stringify(initial.edgePathD)},
        currentPath: d,
        edgeFollowedDuringDrag: Boolean(d && d !== ${JSON.stringify(initial.edgePathD)}),
        nodeDragging: frame instanceof HTMLElement ? frame.classList.contains('is-dragging') : false,
      };
    })()`,
    (value) => Boolean(value?.edgeFollowedDuringDrag),
    'Canvas edge follows node during live drag',
    { attempts: 10, intervalMs: 50 },
  );
  await client.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x: initial.startX - 80,
    y: initial.startY - 80,
    button: 'left',
    buttons: 0,
    clickCount: 1,
  });
  const movedState = await waitForSmokeCondition(
    client,
    `(() => {
      const frame = document.querySelector('[data-testid="canvas-node"][data-node-id="smoke-model"]');
      if (!(frame instanceof HTMLElement)) return { moved: false, reason: 'missing-frame' };
      const after = frame.getBoundingClientRect();
      const moved = Math.abs(after.left - ${JSON.stringify(initial.before.left)}) > 8 ||
        Math.abs(after.top - ${JSON.stringify(initial.before.top)}) > 8;
      return {
        moved,
        initial: ${JSON.stringify(initial)},
        after: { left: after.left, top: after.top },
        activeDrag: Boolean(document.querySelector('[aria-pressed="true"]')),
      };
    })()`,
    (value) => Boolean(value?.moved),
    'Canvas node drag movement',
    { attempts: 30, intervalMs: 100 },
  );
  await clickSelector(client, '[data-testid="canvas-node-card"][data-node-id="smoke-model"]', 'smoke model node');
  const state = await evaluateOnPage(client, `(() => {
    const frame = document.querySelector('[data-testid="canvas-node"][data-node-id="smoke-model"]');
    const card = document.querySelector('[data-testid="canvas-node-card"][data-node-id="smoke-model"]');
    if (!(frame instanceof HTMLElement) || !(card instanceof HTMLElement)) {
      return { ok: false, reason: 'missing-smoke-model-after-drag' };
    }
    const after = frame.getBoundingClientRect();
    const dock = card.querySelector('.node-control-dock');
    const dockRect = dock?.getBoundingClientRect();
    const dockStyle = dock ? getComputedStyle(dock) : undefined;
    const toolbar = dock?.querySelector('.generator-toolbar');
    const submit = dock?.querySelector('.generate-submit');
    const header = dock?.querySelector('.generator-control-header');
    const sourceRow = header?.querySelector('.node-source-row');
    const modeGroup = header?.querySelector('.generator-mode-group');
    const modeChips = header?.querySelector('.node-mode-chips');
    const prompt = dock?.querySelector('.node-prompt-field');
    const toolbarRect = toolbar?.getBoundingClientRect();
    const submitRect = submit?.getBoundingClientRect();
    const headerRect = header?.getBoundingClientRect();
    const sourceRect = sourceRow?.getBoundingClientRect();
    const modeGroupRect = modeGroup?.getBoundingClientRect();
    const chipsRect = modeChips?.getBoundingClientRect();
    const promptRect = prompt?.getBoundingClientRect();
    const sourceStyle = sourceRow instanceof HTMLElement ? getComputedStyle(sourceRow) : undefined;
    const probePoints = dockRect ? [
      [dockRect.left + dockRect.width / 2, dockRect.top + Math.min(dockRect.height - 8, Math.max(8, dockRect.height / 2))],
      [dockRect.left + Math.min(dockRect.width - 12, 24), dockRect.top + Math.min(dockRect.height - 8, Math.max(8, dockRect.height / 2))],
      [dockRect.right - Math.min(dockRect.width - 12, 24), dockRect.top + Math.min(dockRect.height - 8, Math.max(8, dockRect.height / 2))],
    ] : [];
    const probeElements = probePoints.map(([x, y]) => document.elementFromPoint(x, y));
    const dockTop = dockRect?.top ?? 0;
    const viewportHeight = window.innerHeight || document.documentElement.clientHeight || 0;
    return {
      ok: true,
      role: frame.getAttribute('role'),
      roleDescription: frame.getAttribute('aria-roledescription'),
      ariaPressed: frame.getAttribute('aria-pressed'),
      cardClassName: card.className,
      liveEdgeState: ${JSON.stringify(liveEdgeState)},
      before: ${JSON.stringify(initial.before)},
      after: { left: after.left, top: after.top },
      moved: Math.abs(after.left - ${JSON.stringify(initial.before.left)}) > 8 ||
        Math.abs(after.top - ${JSON.stringify(initial.before.top)}) > 8,
      selected: card.classList.contains('is-selected') || card.classList.contains('selected'),
      dock: dock ? {
        position: dockStyle.position,
        className: dock instanceof HTMLElement ? dock.className : undefined,
        headerClassName: header instanceof HTMLElement ? header.className : undefined,
        sourceClassName: sourceRow instanceof HTMLElement ? sourceRow.className : undefined,
        top: dockStyle.top,
        marginTop: dockStyle.marginTop,
        rectTop: dockRect.top,
        height: dockRect.height,
        width: dockRect.width,
        nodeBottom: after.bottom,
        gap: dockRect.top - after.bottom,
        below: dockRect.top >= after.bottom + 8,
        expanded: dockRect.height >= 120,
        probeElementClasses: probeElements.map((element) => element instanceof HTMLElement ? element.className : undefined),
        visibleInViewport: dockTop >= 0 && dockTop + Math.min(dockRect.height, 120) <= viewportHeight,
        probePointsInsideDock: probeElements.every((element) => element instanceof HTMLElement && (dock.contains(element) || element === dock)),
        toolbarVisible: toolbarRect && dockRect
          ? toolbarRect.bottom <= dockRect.bottom + 1 && toolbarRect.top >= dockRect.top - 1
          : false,
        submitVisible: submitRect && dockRect
          ? submitRect.bottom <= dockRect.bottom + 1 && submitRect.top >= dockRect.top - 1
          : false,
        toolbarStartsNearDockLeft: toolbarRect && dockRect
          ? toolbarRect.left <= dockRect.left + 20
          : false,
        submitSpansToolbarRows: submitRect && toolbarRect
          ? submitRect.height >= toolbarRect.height - 2
          : false,
        sourceRowCount: dock.querySelectorAll('.node-source-row').length,
        modeGroupCount: dock.querySelectorAll('.generator-mode-group').length,
        emptyReferencePlaceholderCount: dock.querySelectorAll('.generator-thumb--empty').length,
        inputSummaryCount: dock.querySelectorAll('.generator-input-summary').length,
        sourceTrayClassApplied: sourceRow instanceof HTMLElement
          ? sourceRow.classList.contains('generator-source-tray')
          : false,
        sourceDisplay: sourceStyle?.display,
        sourceVisible: sourceRect && sourceStyle
          ? sourceStyle.display !== 'none' && sourceRect.width >= 70 && sourceRect.height >= 30
          : false,
        sourceInsideHeader: Boolean(header && sourceRow && header.contains(sourceRow)),
        sourceSeparatedFromMode: sourceRect && chipsRect
          ? sourceRect.left >= chipsRect.right + 8
          : false,
        headerSourceAligned: sourceRect && chipsRect
          ? Math.abs((sourceRect.top + sourceRect.height / 2) - (chipsRect.top + chipsRect.height / 2)) <= 4
          : false,
        headerAbovePrompt: headerRect && promptRect
          ? headerRect.bottom <= promptRect.top - 6
          : false,
        sourceDoesNotOverlapPrompt: sourceRect && promptRect
          ? sourceRect.bottom <= promptRect.top ||
            sourceRect.top >= promptRect.bottom ||
            sourceRect.right <= promptRect.left ||
            sourceRect.left >= promptRect.right
          : false,
        headerRect: headerRect ? {
          top: headerRect.top,
          bottom: headerRect.bottom,
          height: headerRect.height,
          width: headerRect.width,
        } : null,
        sourceRect: sourceRect ? {
          top: sourceRect.top,
          bottom: sourceRect.bottom,
          left: sourceRect.left,
          right: sourceRect.right,
          height: sourceRect.height,
          width: sourceRect.width,
        } : null,
        chipsRect: chipsRect ? {
          top: chipsRect.top,
          bottom: chipsRect.bottom,
          left: chipsRect.left,
          right: chipsRect.right,
          height: chipsRect.height,
          width: chipsRect.width,
        } : null,
        modeGroupRect: modeGroupRect ? {
          top: modeGroupRect.top,
          bottom: modeGroupRect.bottom,
          left: modeGroupRect.left,
          right: modeGroupRect.right,
          height: modeGroupRect.height,
          width: modeGroupRect.width,
        } : null,
        promptRect: promptRect ? {
          top: promptRect.top,
          bottom: promptRect.bottom,
          height: promptRect.height,
          width: promptRect.width,
        } : null,
        toolbarRect: toolbarRect ? {
          top: toolbarRect.top,
          bottom: toolbarRect.bottom,
          height: toolbarRect.height,
          width: toolbarRect.width,
        } : null,
        submitRect: submitRect ? {
          top: submitRect.top,
          bottom: submitRect.bottom,
          height: submitRect.height,
        } : null,
        toolbarChildren: toolbar ? Array.from(toolbar.children).map((child) => {
          const rect = child.getBoundingClientRect();
          return {
            className: child instanceof HTMLElement ? child.className : undefined,
            tagName: child.tagName,
            display: child instanceof HTMLElement ? getComputedStyle(child).display : undefined,
            rect: { top: rect.top, bottom: rect.bottom, left: rect.left, width: rect.width, height: rect.height },
          };
        }) : [],
      } : null,
    };
  })()`);
  assertSmoke(state.ok, 'Canvas node drag smoke state missing after drag', state);
  assertSmoke(state.moved, 'Canvas node drag did not move smoke node', state);
  assertSmoke(state.selected, 'Dragged smoke node was not selected after click', state);
  assertSmoke(state.dock?.position === 'absolute', 'Selected generator controls are not positioned below the node', state);
  assertSmoke(state.dock?.below, 'Selected generator controls still overlap the node body', state);
  assertSmoke(state.dock?.expanded, 'Selected generator controls are collapsed instead of expanded below the node', state);
  assertSmoke(state.dock?.visibleInViewport, 'Selected generator controls are outside the viewport', state);
  assertSmoke(state.dock?.probePointsInsideDock, 'Selected generator controls are covered by another canvas layer', state);
  assertSmoke(
    state.dock?.sourceRowCount === 1 &&
      state.dock?.modeGroupCount === 1 &&
      state.dock?.inputSummaryCount === 1 &&
      state.dock?.sourceTrayClassApplied &&
      state.dock?.sourceVisible &&
      state.dock?.sourceInsideHeader &&
      state.dock?.sourceSeparatedFromMode &&
      state.dock?.headerSourceAligned &&
      state.dock?.headerAbovePrompt &&
      state.dock?.sourceDoesNotOverlapPrompt,
    'Selected generator source controls are not aligned in the header',
    state,
  );
  assertSmoke(
    state.dock?.toolbarVisible &&
      state.dock?.submitVisible &&
      state.dock?.toolbarStartsNearDockLeft &&
      state.dock?.submitSpansToolbarRows,
    'Selected generator toolbar is clipped or visually crowded inside the dock',
    state,
  );
  return state;
}

async function checkPanCullingDiagnostics(client) {
  await evaluateOnPage(client, `(() => {
    localStorage.setItem('dark-ai-canvas-render-diagnostics', '1');
    window.__canvasRenderDiagnostics?.reset?.();
    return true;
  })()`);
  await evaluateOnPage(
    client,
    'new Promise((resolve) => setTimeout(() => resolve(true), 650))',
    { awaitPromise: true, timeout: 2000 },
  );

  const initial = await evaluateOnPage(client, `(() => {
    const root = document.querySelector('[data-testid="workflow-canvas"]');
    if (!(root instanceof HTMLElement)) {
      return { ok: false, reason: 'missing-canvas-root' };
    }
    const rect = root.getBoundingClientRect();
    return {
      ok: true,
      startX: rect.left + Math.min(rect.width - 40, Math.max(40, rect.width / 2)),
      startY: rect.top + Math.min(rect.height - 40, Math.max(40, rect.height / 2)),
      beforeClassName: root.className,
    };
  })()`);
  assertSmoke(initial.ok, 'Pan diagnostics canvas root missing', initial);

  const panInput = await evaluateOnPage(
    client,
    `new Promise((resolve) => {
      const root = document.querySelector('[data-testid="workflow-canvas"]');
      if (!(root instanceof HTMLElement)) {
        resolve({ ok: false, reason: 'missing-canvas-root' });
        return;
      }
      const pointerId = 991;
      const startX = ${JSON.stringify(initial.startX)};
      const startY = ${JSON.stringify(initial.startY)};
      const eventBase = {
        pointerId,
        pointerType: 'mouse',
        bubbles: true,
        cancelable: true,
        button: 1,
        buttons: 4,
        clientX: startX,
        clientY: startY,
      };
      root.dispatchEvent(new PointerEvent('pointerdown', eventBase));
      let step = 0;
      const move = () => {
        step += 1;
        window.dispatchEvent(new PointerEvent('pointermove', {
          ...eventBase,
          clientX: startX + (160 * step) / 5,
          clientY: startY + (90 * step) / 5,
        }));
        if (step < 5) {
          requestAnimationFrame(move);
          return;
        }
        window.dispatchEvent(new PointerEvent('pointerup', {
          ...eventBase,
          button: 1,
          buttons: 0,
          clientX: startX + 160,
          clientY: startY + 90,
        }));
        setTimeout(() => resolve({ ok: true }), 180);
      };
      requestAnimationFrame(move);
    })`,
    { awaitPromise: true, timeout: 5000 },
  );
  assertSmoke(panInput?.ok, 'Pan diagnostics pointer event dispatch failed', panInput);

  const diagnostics = await waitForSmokeCondition(
    client,
    `(() => {
      const root = document.querySelector('[data-testid="workflow-canvas"]');
      const diagnosticsApi = window.__canvasRenderDiagnostics?.dump?.();
      const events = diagnosticsApi?.events ?? {};
      const lastDetails = diagnosticsApi?.lastDetails ?? {};
      return {
        hasDiagnosticsApi: Boolean(window.__canvasRenderDiagnostics),
        isPanning: root instanceof HTMLElement ? root.classList.contains('is-panning') : undefined,
        beginCount: events['viewport.panCulling.begin'] ?? 0,
        endCount: events['viewport.panCulling.end'] ?? 0,
        refreshCount: events['viewport.panCulling.refresh'] ?? 0,
        lastBegin: lastDetails['viewport.panCulling.begin'],
        lastRefresh: lastDetails['viewport.panCulling.refresh'],
      };
    })()`,
    (value) => Boolean(value?.hasDiagnosticsApi && value.beginCount >= 1 && value.endCount >= 1 && value.isPanning === false),
    'Pan culling diagnostics',
    { attempts: 30, intervalMs: 100 },
  );
  return diagnostics;
}

async function checkSelectionKeepsImageSurfacesVisible(client) {
  const bulkSelectionIds = [
    'smoke-image',
    'smoke-bulk-image-1',
    'smoke-bulk-image-2',
    'smoke-bulk-image-3',
    'smoke-bulk-image-4',
    'smoke-bulk-image-5',
    'smoke-bulk-image-6',
    'smoke-bulk-image-7',
    'smoke-bulk-image-8',
  ];
  const bulkSelection = await evaluateOnPage(
    client,
    `(() => {
      const api = window.__canvasPerfBenchmark;
      if (!api?.selectNodes) {
        return { ok: false, reason: 'missing-benchmark-selection-api' };
      }
      return api.selectNodes(${JSON.stringify(bulkSelectionIds)});
    })()`,
    { awaitPromise: true, timeout: 8000 },
  );
  assertSmoke(
    bulkSelection?.ok && bulkSelection.selectedNodeIds?.length > 8,
    'Bulk selection setup did not select enough nodes',
    bulkSelection,
  );

  const selectedState = await waitForSmokeCondition(
    client,
    `(() => {
      const frame = document.querySelector('[data-testid="canvas-node"][data-node-id="smoke-image"]');
      const card = document.querySelector('[data-testid="canvas-node-card"][data-node-id="smoke-image"]');
      const image = frame?.querySelector('.free-image, .free-image-placeholder');
      const stage = frame?.querySelector('.node-preview-stage, .image-preview-node-stage, .result-image-preview');
      const imageRect = image instanceof HTMLElement ? image.getBoundingClientRect() : undefined;
      const imageStyle = image instanceof HTMLElement ? getComputedStyle(image) : undefined;
      const stageStyle = stage instanceof HTMLElement ? getComputedStyle(stage) : undefined;
      return {
        ok: card instanceof HTMLElement,
        selectedCount: ${JSON.stringify(bulkSelection.selectedNodeIds?.length ?? 0)},
        selected: card instanceof HTMLElement && card.classList.contains('is-selected'),
        cardClassName: card instanceof HTMLElement ? card.className : undefined,
        compact: card instanceof HTMLElement && card.classList.contains('is-compact-image-surface'),
        hasImageElement: image instanceof HTMLElement,
        imageDisplay: imageStyle?.display,
        imageVisibility: imageStyle?.visibility,
        imageOpacity: imageStyle?.opacity,
        imageContentVisibility: imageStyle?.contentVisibility,
        stageContentVisibility: stageStyle?.contentVisibility,
        imageRect: imageRect ? { width: imageRect.width, height: imageRect.height } : undefined,
        imageVisible: Boolean(
          image instanceof HTMLElement &&
          imageRect &&
          imageRect.width > 20 &&
          imageRect.height > 20 &&
          imageStyle?.display !== 'none' &&
          imageStyle?.visibility !== 'hidden' &&
          Number(imageStyle?.opacity ?? '1') > 0.5
        ),
      };
    })()`,
    (value) => Boolean(
      value?.ok &&
        value.selectedCount > 8 &&
        value.selected &&
        !value.compact &&
        value.imageVisible &&
        value.imageContentVisibility !== 'auto' &&
        value.stageContentVisibility !== 'auto'
    ),
    'Bulk selection should keep selected image surfaces in the full visible renderer',
    { attempts: 40, intervalMs: 100, timeout: 8000 },
  );

  const selectingState = await evaluateOnPage(client, `(() => {
    const root = document.querySelector('[data-testid="workflow-canvas"]');
    const frame = document.querySelector('[data-testid="canvas-node"][data-node-id="smoke-image"]');
    const card = document.querySelector('[data-testid="canvas-node-card"][data-node-id="smoke-image"]');
    const image = frame?.querySelector('.free-image, .free-image-placeholder');
    if (!(root instanceof HTMLElement) || !(frame instanceof HTMLElement)) {
      return { ok: false, reason: 'missing-selection-image-target' };
    }
    root.classList.add('is-interacting', 'is-selecting');
    const stage = frame.querySelector('.node-preview-stage, .image-preview-node-stage, .result-image-preview');
    const imageRect = image instanceof HTMLElement ? image.getBoundingClientRect() : undefined;
    const imageStyle = image instanceof HTMLElement ? getComputedStyle(image) : undefined;
    const stageStyle = stage instanceof HTMLElement ? getComputedStyle(stage) : undefined;
    const cardStyle = card instanceof HTMLElement ? getComputedStyle(card) : undefined;
    const state = {
      ok: true,
      isSelecting: root.classList.contains('is-selecting'),
      hasImageElement: image instanceof HTMLElement,
      cardClassName: card instanceof HTMLElement ? card.className : undefined,
      cardContain: cardStyle?.contain,
      imageDisplay: imageStyle?.display,
      imageVisibility: imageStyle?.visibility,
      imageOpacity: imageStyle?.opacity,
      imageContentVisibility: imageStyle?.contentVisibility,
      imageContain: imageStyle?.contain,
      stageContentVisibility: stageStyle?.contentVisibility,
      stageContain: stageStyle?.contain,
      imageRect: imageRect ? { width: imageRect.width, height: imageRect.height } : undefined,
      imageVisible: Boolean(
        image instanceof HTMLElement &&
        imageRect &&
        imageRect.width > 20 &&
        imageRect.height > 20 &&
        imageStyle?.display !== 'none' &&
        imageStyle?.visibility !== 'hidden' &&
        Number(imageStyle?.opacity ?? '1') > 0.5
      ),
    };
    root.classList.remove('is-selecting', 'is-interacting');
    return state;
  })()`);
  assertSmoke(
    selectingState.ok &&
      selectingState.isSelecting &&
      selectingState.imageVisible &&
      selectingState.imageContentVisibility !== 'auto' &&
      selectingState.stageContentVisibility !== 'auto' &&
      selectingState.imageContain === 'none' &&
      selectingState.stageContain === 'none',
    'Selection should keep image surfaces visibly painted',
    selectingState,
  );
  return { selectedState, selectingState };
}

export async function runCanvasSmokeScenarios(client) {
  const baseCanvas = await checkBaseCanvas(client);
  const canvasNodeDrag = await checkCanvasNodeDragAndLoweredControls(client);
  const panCullingDiagnostics = await checkPanCullingDiagnostics(client);
  const selectionImageVisibility = await checkSelectionKeepsImageSurfacesVisible(client);
  const apiSettings = await checkApiSettings(client);
  const moreMenu = await checkMoreMenu(client);
  const knowledgePanel = await checkKnowledgePanel(client);
  const hudSettings = await checkHudSettings(client);
  const imagePreview = await checkImagePreviewNode(client);

  return {
    baseCanvas,
    canvasNodeDrag,
    panCullingDiagnostics,
    selectionImageVisibility,
    apiSettings,
    moreMenu,
    knowledgePanel,
    hudSettings,
    imagePreview,
  };
}
