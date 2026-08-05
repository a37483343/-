import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { findBrowser } from './canvas-smoke/smokeBrowser.mjs';

const targetUrl = process.env.IMAGE_SKILL_ASSISTANT_URL || 'http://127.0.0.1:5175/';
const projectId = 'image-skill-assistant-smoke-project';
const artifactsDir = resolve('artifacts');

function assert(condition, message, details) {
  if (!condition) throw new Error(message + (details ? ': ' + JSON.stringify(details) : ''));
}

async function installSeed(page) {
  await page.addInitScript(({ id }) => {
    const now = Date.now();
    localStorage.setItem('dark-ai-projects-v1', JSON.stringify([{
      id,
      name: 'Skill assistant smoke project',
      createdAt: now,
      updatedAt: now,
      revision: 0,
    }]));
    localStorage.setItem('dark-ai-current-project-id-v1', JSON.stringify(id));
    localStorage.setItem('dark-ai-current-view-v1', JSON.stringify('canvas'));
    localStorage.setItem('dark-ai-current-screen-v1', JSON.stringify('image'));
  }, { id: projectId });
}

async function openWorkspace(page) {
  await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 90_000 });
  const announcement = page.locator('.system-announcement-modal');
  if (await announcement.isVisible().catch(() => false)) {
    await announcement.locator('.system-announcement-close').click();
  }
  await page.locator('[data-testid="image-skill-workbench"]').waitFor({ state: 'visible', timeout: 60_000 });
}

async function viewportMetrics(page) {
  return page.evaluate(() => {
    const body = document.querySelector('.image-skill-workbench__body');
    const chrome = document.querySelector('.image-skill-workbench__chrome');
    const workbench = document.querySelector('.image-skill-workbench');
    return ({
    width: window.innerWidth,
    documentWidth: document.documentElement.scrollWidth,
    assistantWidth: document.querySelector('.image-skill-conversation-panel')?.getBoundingClientRect().width,
    taskWidth: document.querySelector('.image-skill-operations-task')?.getBoundingClientRect().width,
    resultsWidth: document.querySelector('.image-skill-reference-a-results')?.getBoundingClientRect().width,
    documentHeight: document.documentElement.scrollHeight,
    appHeight: document.querySelector('#root')?.getBoundingClientRect().height,
    pageHeight: document.querySelector('.image-ops-page')?.getBoundingClientRect().height,
    workbenchHeight: workbench?.getBoundingClientRect().height,
    chromeHeight: chrome?.getBoundingClientRect().height,
    headerHeight: document.querySelector('.image-skill-operations-header')?.getBoundingClientRect().height,
    bodyHeight: body?.getBoundingClientRect().height,
    bodyDisplay: body ? getComputedStyle(body).display : undefined,
    chromeRows: chrome ? getComputedStyle(chrome).gridTemplateRows : undefined,
    workbenchPosition: workbench ? getComputedStyle(workbench).position : undefined,
    rightEdgeStack: document.elementsFromPoint(window.innerWidth - 20, Math.floor(window.innerHeight * .75))
      .slice(0, 6)
      .map((element) => {
        const style = getComputedStyle(element);
        return { tag: element.tagName, className: element.className, overflow: style.overflow, background: style.backgroundColor };
      }),
    });
  });
}

mkdirSync(artifactsDir, { recursive: true });
const browserPath = findBrowser();
assert(browserPath, 'Chrome or Edge was not found');
const browser = await chromium.launch({ executablePath: browserPath, headless: true });

try {
  const context = await browser.newContext({ viewport: { width: 1680, height: 947 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await installSeed(page);
  await openWorkspace(page);
  const viteOverlay = page.locator('vite-error-overlay');
  if (await viteOverlay.count()) {
    const overlayText = await viteOverlay.evaluate((element) => element.shadowRoot?.textContent ?? element.textContent);
    throw new Error('Vite overlay: ' + overlayText);
  }

  const previewLayerOrder = await page.evaluate(() => {
    const backdrop = document.createElement('div');
    backdrop.className = 'image-ops-preview-backdrop';
    document.querySelector('.image-ops-page')?.append(backdrop);
    const zIndex = Number(getComputedStyle(backdrop).zIndex);
    backdrop.remove();
    const workbench = document.querySelector('.image-skill-workbench');
    return { zIndex, workbenchZIndex: Number(workbench ? getComputedStyle(workbench).zIndex : 0) };
  });
  assert(previewLayerOrder.zIndex > previewLayerOrder.workbenchZIndex, 'Image preview is layered below the workbench', previewLayerOrder);

  const modelTrigger = page.locator('.image-skill-header-vision-model');
  assert(await modelTrigger.locator('svg').count() === 2, 'Model trigger does not use the expected SVG icons');
  const pseudoContent = await modelTrigger.evaluate((element) => getComputedStyle(element, '::after').content);
  assert(pseudoContent === 'none' || pseudoContent === 'normal', 'Legacy font chevron is still rendered', pseudoContent);
  await modelTrigger.click();
  const settings = page.locator('#image-skill-generation-settings-sheet');
  await settings.waitFor({ state: 'visible' });
  await page.waitForTimeout(220);
  const settingsAnchor = await page.evaluate(() => {
    const trigger = document.querySelector('.image-skill-header-vision-model')?.getBoundingClientRect();
    const sheet = document.querySelector('.image-skill-generation-sheet')?.getBoundingClientRect();
    return trigger && sheet
      ? { leftOffset: Math.abs(sheet.left - trigger.left), topOffset: Math.abs(sheet.top - trigger.bottom - 8) }
      : undefined;
  });
  assert(settingsAnchor && settingsAnchor.leftOffset <= 2 && settingsAnchor.topOffset <= 2, 'Generation settings are not anchored below the model trigger', settingsAnchor);
  await page.screenshot({ path: resolve(artifactsDir, 'image-skill-settings-open.png') });
  await page.keyboard.press('Escape');
  await settings.waitFor({ state: 'hidden' });
  await page.waitForFunction(() => document.activeElement?.classList.contains('image-skill-header-vision-model'));
  await modelTrigger.click();
  const scrim = page.locator('.image-skill-generation-sheet__scrim');
  await scrim.click({ position: { x: 500, y: 300 } });
  await settings.waitFor({ state: 'hidden' });

  const uploadCard = page.locator('.image-skill-reference-primary--empty');
  await uploadCard.waitFor({ state: 'visible' });
  const uploadContained = await uploadCard.evaluate((element) => {
    const bounds = element.getBoundingClientRect();
    return Array.from(element.children).every((child) => {
      const rect = child.getBoundingClientRect();
      return rect.top >= bounds.top - 1 && rect.bottom <= bounds.bottom + 1;
    });
  });

  const assistant = page.locator('.image-skill-conversation-panel');
  await assistant.waitFor({ state: 'visible' });
  const countSelect = assistant.locator('select');
  await countSelect.evaluate((element) => {
    element.value = '3';
    element.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await assistant.locator('textarea').fill('Keep the product packaging and create three clearly different campaign directions.');
  await assistant.locator('.image-skill-conversation-panel__send').click();

  const creditBalance = page.getByTestId('compute-credit-balance');
  await creditBalance.waitFor({ state: 'visible' });
  await page.waitForFunction(() => document.querySelector('[data-testid="compute-credit-balance"]')?.textContent?.trim() === '99,991');
  assert((await creditBalance.textContent())?.trim() === '99,991', 'Assistant usage did not deduct 8 compute credits');

  const cards = page.locator('.image-skill-plan-card');
  await cards.first().waitFor({ state: 'visible', timeout: 20_000 });
  assert(await cards.count() === 3, 'Skill assistant did not create three prompt cards');
  assert(await page.locator('.image-skill-plan-card.is-selected').count() === 1, 'Unexpected default prompt selection count');
  const cardLayout = await cards.first().evaluate((card) => {
    const meta = card.querySelector('.image-skill-plan-card__meta')?.getBoundingClientRect();
    const preview = card.querySelector('.image-skill-plan-card__preview')?.getBoundingClientRect();
    const actions = card.querySelector('.image-skill-plan-card__actions')?.getBoundingClientRect();
    return meta && preview && actions
      ? { metaBottom: meta.bottom, previewTop: preview.top, previewBottom: preview.bottom, actionsTop: actions.top }
      : undefined;
  });
  assert(cardLayout && cardLayout.previewTop >= cardLayout.metaBottom - 1 && cardLayout.actionsTop >= cardLayout.previewBottom - 1, 'Plan card sections are not ordered as meta, preview, actions', cardLayout);

  await page.locator('.image-skill-plan-board__header button').first().click();
  await page.waitForFunction(() => document.querySelectorAll('.image-skill-plan-card.is-selected').length === 3);
  assert(await page.locator('.image-skill-plan-card.is-selected').count() === 3, 'Prompt multi-selection did not update');

  const concurrency = page.locator('.image-skill-plan-board__selection select');
  await concurrency.selectOption('3');
  assert(await concurrency.inputValue() === '3', 'Visible concurrency selector did not persist');

  const firstEditButton = cards.first().locator('.image-skill-plan-card__actions .is-primary');
  await firstEditButton.click();
  const editorDrawer = page.locator('.image-skill-plan-editor');
  await editorDrawer.waitFor({ state: 'visible' });
  const editorLayout = await editorDrawer.evaluate((element) => {
    const drawer = element.getBoundingClientRect();
    const controls = Array.from(element.querySelectorAll('input, textarea, button'));
    return {
      drawer: { left: drawer.left, right: drawer.right, top: drawer.top, bottom: drawer.bottom },
      controlsContained: controls.every((control) => {
        const rect = control.getBoundingClientRect();
        return rect.left >= drawer.left - 1 && rect.right <= drawer.right + 1;
      }),
    };
  });
  assert(editorLayout.controlsContained, 'Plan editor controls overflow the drawer', editorLayout);
  await page.screenshot({ path: resolve(artifactsDir, 'image-skill-plan-editor.png') });
  await page.keyboard.press('Escape');
  await editorDrawer.waitFor({ state: 'hidden' });

  const productBatchSection = page.locator('.image-skill-product-batch-section');
  await productBatchSection.waitFor({ state: 'visible' });
  const initialProductBatchCount = await productBatchSection.locator('.image-skill-product-batch').count();
  await productBatchSection.locator('.image-skill-product-batch-section__toolbar button').click();
  await page.waitForFunction((count) => document.querySelectorAll('.image-skill-product-batch').length === count + 1, initialProductBatchCount);
  assert(await productBatchSection.locator('.image-skill-product-batch').count() === initialProductBatchCount + 1, 'New product batch was not created');
  await productBatchSection.locator('.image-skill-product-batch--collapsed').click();
  await page.waitForFunction(() => document.querySelectorAll('.image-skill-plan-card').length === 3);


  const desktop = await viewportMetrics(page);
  assert(desktop.documentWidth <= desktop.width + 1, 'Desktop layout has horizontal overflow', desktop);
  await page.screenshot({ path: resolve(artifactsDir, 'image-skill-assistant-desktop.png') });

  await page.setViewportSize({ width: 1365, height: 900 });
  const compact = await viewportMetrics(page);
  assert(compact.documentWidth <= compact.width + 1, 'Compact layout has horizontal overflow', compact);
  const planScroll = page.locator('.image-skill-plan-board__content');
  const planScrollMetrics = await planScroll.evaluate((element) => ({
    overflowY: getComputedStyle(element).overflowY,
    clientHeight: element.clientHeight,
    scrollHeight: element.scrollHeight,
  }));
  assert(['auto', 'scroll'].includes(planScrollMetrics.overflowY), 'Plan board is not vertically scrollable', planScrollMetrics);
  if (planScrollMetrics.scrollHeight > planScrollMetrics.clientHeight) {
    await planScroll.hover();
    const scrollBefore = await planScroll.evaluate((element) => element.scrollTop);
    await page.mouse.wheel(0, 520);
    await page.waitForTimeout(150);
    const scrollAfter = await planScroll.evaluate((element) => element.scrollTop);
    assert(scrollAfter > scrollBefore, 'Mouse wheel did not scroll the unified plan board', { scrollBefore, scrollAfter, planScrollMetrics });
  }
  await page.screenshot({ path: resolve(artifactsDir, 'image-skill-assistant-1365.png') });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('[data-testid="image-skill-workbench"]').waitFor({ state: 'visible', timeout: 60_000 });
  await page.locator('.image-skill-workbench__mobile-tabs button').first().click();
  assert((await page.getByTestId('compute-credit-balance').textContent())?.trim() === '99,991', 'Compute-credit balance was not restored after reload');
  assert(await page.locator('.image-skill-plan-card').count() === 3, 'Prompt cards were not restored after reload');
  assert(await page.locator('.image-skill-conversation-message').count() >= 2, 'Assistant conversation was not restored after reload');
  const mobile = await viewportMetrics(page);
  assert(mobile.documentWidth <= mobile.width + 1, 'Mobile layout has horizontal overflow', mobile);
  await page.screenshot({ path: resolve(artifactsDir, 'image-skill-assistant-mobile.png') });

  assert(!pageErrors.length, 'Skill assistant page emitted runtime errors', pageErrors);
  console.log(JSON.stringify({ desktop, compact, mobile, cards: 3, creditBalance: '99,991' }, null, 2));
} finally {
  await browser.close();
}

