import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { findBrowser } from './canvas-smoke/smokeBrowser.mjs';

const targetUrl = process.env.IMAGE_SKILL_PROMPT_FLOW_URL || 'http://127.0.0.1:5175/';
const projectId = 'image-skill-prompt-flow-smoke-project';
const artifactsDir = resolve('artifacts');

function assert(condition, message, details) {
  if (!condition) throw new Error(`${message}${details ? `: ${JSON.stringify(details)}` : ''}`);
}

async function installSeed(page) {
  await page.addInitScript(({ id }) => {
    const now = Date.now();
    localStorage.setItem('dark-ai-projects-v1', JSON.stringify([{
      id,
      name: 'Prompt flow smoke project',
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
    await announcement.waitFor({ state: 'hidden', timeout: 5_000 }).catch(() => undefined);
  }
  await page.locator('[data-testid="image-skill-workbench"]').waitFor({ state: 'visible', timeout: 60_000 });
}

async function layoutMetrics(page) {
  return page.evaluate(() => {
    const bounds = (selector) => {
      const element = document.querySelector(selector);
      if (!element) return undefined;
      const rect = element.getBoundingClientRect();
      return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, width: rect.width, height: rect.height };
    };
    return {
      viewportWidth: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      navigation: bounds('.image-skill-navigation'),
      form: bounds('.image-skill-operations-task'),
      currentBatch: bounds('.image-skill-reference-a-current-batch'),
      results: bounds('.image-skill-reference-a-results'),
      queue: bounds('.image-skill-reference-a-queue'),
      history: bounds('.image-skill-reference-a-history'),
    };
  });
}

mkdirSync(artifactsDir, { recursive: true });
const browserPath = findBrowser();
assert(browserPath, 'Chrome or Edge was not found');
const browser = await chromium.launch({ executablePath: browserPath, headless: true });

try {
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await installSeed(page);
  await openWorkspace(page);

  const desktop = await layoutMetrics(page);
  assert(desktop.navigation && desktop.form && desktop.results && desktop.currentBatch && desktop.queue && desktop.history, 'Operations workbench panes are missing', desktop);
  assert(desktop.navigation.right <= desktop.form.left + 1, 'Skill navigation and task form overlap', desktop);
  assert(desktop.form.right <= desktop.results.left + 1, 'Task form and result panes overlap', desktop);
  assert(desktop.currentBatch.left >= desktop.results.left - 1, 'Current batch escapes the result pane', desktop);
  assert(desktop.queue.left >= desktop.results.left - 1, 'Queue escapes the result pane', desktop);
  assert(desktop.history.left >= desktop.results.left - 1, 'History escapes the result pane', desktop);
  assert(desktop.scrollWidth <= desktop.viewportWidth + 1, 'Desktop reference A causes horizontal overflow', desktop);

  const referenceInput = page.locator('input[type="file"][accept*="image/png"]');
  await referenceInput.setInputFiles({
    name: 'reference.png',
    mimeType: 'image/png',
    buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFElEQVR42mNkYGD4z8DAwMDAxAADAgEAH4QCAAAAAElFTkSuQmCC', 'base64'),
  });
  const removeReferenceButton = page.locator('.image-skill-reference-primary__remove');
  await removeReferenceButton.waitFor({ state: 'visible' });
  assert(await removeReferenceButton.getAttribute('aria-label') === '删除商品主体图', 'Reference image delete action is not labelled');
  await page.screenshot({ path: resolve(artifactsDir, 'image-skill-reference-delete.png'), fullPage: true });
  await removeReferenceButton.click();
  await removeReferenceButton.waitFor({ state: 'detached' });
  assert(await page.locator('.image-skill-reference-primary--empty').isVisible(), 'Reference image delete action did not clear the slot');

  const generationSettingsSummary = page.locator('.image-skill-generation-summary');
  await generationSettingsSummary.click();
  assert(await generationSettingsSummary.getAttribute('aria-expanded') === 'true', 'Generation settings dock did not expand');
  const generationSettings = page.locator('[data-image-skill-settings="true"]');
  await generationSettings.waitFor({ state: 'visible' });
  const settingsBounds = await generationSettings.boundingBox();
  const taskFooterBounds = await page.locator('.image-skill-operations-task__footer').boundingBox();
  const taskScrollBounds = await page.locator('.image-skill-operations-task__scroll').boundingBox();
  assert(
    settingsBounds && taskFooterBounds && taskScrollBounds
      && settingsBounds.y >= taskFooterBounds.y - 1
      && settingsBounds.y + settingsBounds.height <= taskFooterBounds.y + taskFooterBounds.height + 1
      && taskScrollBounds.y + taskScrollBounds.height <= taskFooterBounds.y + 1,
    'Generation settings must expand inside the footer without covering the task flow',
    { settingsBounds, taskFooterBounds, taskScrollBounds },
  );
  const settingsModelPicker = page.getByTestId('image-skill-settings-model-picker');
  const headerModelPicker = page.getByTestId('image-skill-header-model-picker');
  await settingsModelPicker.locator('.image-skill-image-model-picker__trigger').click();
  const settingsModelOptions = settingsModelPicker.locator('.image-skill-image-model-picker__menu > button');
  assert(await settingsModelOptions.count() >= 3, 'Image model card picker does not expose the expected model choices');
  await page.screenshot({ path: resolve(artifactsDir, 'image-skill-model-picker-expanded.png'), fullPage: true });
  await settingsModelPicker.locator('[data-image-model="nano-banana-pro"]').click();
  assert((await headerModelPicker.textContent())?.includes('Nano Banana Pro'), 'Header model picker did not sync from settings');
  await headerModelPicker.locator('.image-skill-image-model-picker__trigger').click();
  await headerModelPicker.locator('[data-image-model="gpt-image-2"]').click();
  assert((await settingsModelPicker.textContent())?.includes('GPT Image 2'), 'Settings model picker did not sync from header');
  await settingsModelPicker.locator('.image-skill-image-model-picker__trigger').click();
  await settingsModelPicker.locator('[data-image-model="nano-banana-pro"]').click();
  const aspectButtons = generationSettings.locator('.image-skill-generation-settings__segments').first().locator('button');
  await aspectButtons.nth(2).click();
  assert(await aspectButtons.nth(2).getAttribute('aria-pressed') === 'true', 'Aspect ratio control does not persist selection');
  const resolutionButtons = generationSettings.locator('.image-skill-generation-settings__segments--compact button');
  await resolutionButtons.last().click();
  assert(await resolutionButtons.last().getAttribute('aria-pressed') === 'true', 'Resolution control does not persist selection');
  const countValue = generationSettings.locator('.image-skill-generation-settings__stepper strong');
  const countBefore = Number.parseInt(await countValue.textContent() ?? '0', 10);
  await generationSettings.locator('.image-skill-generation-settings__stepper button').last().click();
  const countAfter = Number.parseInt(await countValue.textContent() ?? '0', 10);
  assert(countAfter === countBefore + 1, 'Generation count stepper does not update the real configuration', { countBefore, countAfter });
  const strengthInput = generationSettings.locator('input[type="range"]');
  await strengthInput.fill('65');
  assert(await strengthInput.inputValue() === '65', 'Strength control does not update the real configuration');
  assert((await settingsModelPicker.textContent())?.includes('Nano Banana Pro'), 'Image model selection did not persist in settings');
  await generationSettingsSummary.click();
  await generationSettings.waitFor({ state: 'detached' });

  await page.locator('.image-skill-operations-brief textarea').fill('deep green forest product scene with clear packaging text');
  await page.locator('[data-testid="generate-image-skill-prompts"]').click();
  await page.locator('.image-skill-plan-list').waitFor({ state: 'visible', timeout: 15_000 });
  const variants = page.locator('.image-skill-plan-list > button');
  assert(await variants.count() === 3, 'Expected three Prompt variants');
  assert(await page.locator('.image-skill-plan-list > button.is-selected').count() === 1, 'Exactly one Prompt variant should be selected by default');

  const multiSelectButton = page.locator('.image-skill-plan-multi');
  await multiSelectButton.click();
  assert(await multiSelectButton.getAttribute('aria-pressed') === 'true', 'Multi-select mode did not activate');
  await variants.nth(1).click();
  assert(await page.locator('.image-skill-plan-list > button.is-selected').count() === 2, 'Batch Prompt variant selection did not update');
  const runLabel = await page.locator('[data-testid="run-image-skill"]').textContent();
  assert(/生成\s*\d+\s*张图片|Generate/i.test(runLabel ?? '') && runLabel?.includes('2 个方案'), 'Batch action does not reflect selected plans', runLabel);

  const selectedNavigationSkill = page.locator('.image-skill-navigation__list article.is-selected');
  const originalSkillLabel = await selectedNavigationSkill.textContent();
  await page.keyboard.press('Control+K');
  const skillCommand = page.locator('[data-testid="image-skill-command-palette"]');
  await skillCommand.waitFor({ state: 'visible' });
  await skillCommand.locator('[data-skill-id="white-background"] .image-skill-command__option-main').click();
  assert(await selectedNavigationSkill.textContent() === originalSkillLabel, 'Browsing the command palette must not change the real task Skill');
  assert(await variants.count() === 3, 'Browsing the command palette must not clear Prompt variants');
  await skillCommand.locator('[data-testid="apply-image-skill"]').click();
  assert((await selectedNavigationSkill.textContent())?.includes('白底主图'), 'Explicit apply did not switch the real task Skill');

  await page.keyboard.press('Control+K');
  await skillCommand.locator('[data-skill-id="product-scene"] .image-skill-command__option-main').click();
  await skillCommand.locator('[data-testid="apply-image-skill"]').click();
  assert(await selectedNavigationSkill.textContent() === originalSkillLabel, 'Switching back did not restore the original Skill');
  assert(await variants.count() === 3, 'Switching back did not restore the original Skill Prompt draft');
  assert(await page.locator('.image-skill-plan-list > button.is-selected').count() === 2, 'Switching back did not restore batch plan selection');
  await page.screenshot({ path: resolve(artifactsDir, 'image-skill-prompt-flow-desktop.png'), fullPage: true });

  await page.setViewportSize({ width: 1365, height: 900 });
  const compact = await layoutMetrics(page);
  assert(compact.scrollWidth <= compact.viewportWidth + 1, 'Compact reference A causes horizontal overflow', compact);
  await page.screenshot({ path: resolve(artifactsDir, 'image-skill-prompt-flow-1365.png'), fullPage: true });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('[data-testid="image-skill-workbench"]').waitFor({ state: 'visible', timeout: 60_000 });
  assert(await page.locator('.image-skill-plan-list > button').count() === 3, 'Prompt variants were not restored after reload');
  const mobile = await layoutMetrics(page);
  assert(mobile.scrollWidth <= mobile.viewportWidth + 1, 'Mobile reference A causes horizontal overflow', mobile);
  await page.screenshot({ path: resolve(artifactsDir, 'image-skill-prompt-flow-mobile.png'), fullPage: true });

  const mobileEditSettings = page.locator('.image-skill-operations-footer__edit');
  await mobileEditSettings.click();
  await page.waitForTimeout(450);
  assert(
    (await page.getByTestId('image-skill-settings-model-picker').textContent())?.includes('Nano Banana Pro'),
    'Image model selection was not persisted after reload',
  );
  const mobileSettingsBox = await page.locator('[data-image-skill-settings="true"]').boundingBox();
  const mobileFormBox = await page.locator('.image-skill-operations-task').boundingBox();
  assert(
    mobileSettingsBox && mobileFormBox
      && mobileSettingsBox.y < mobileFormBox.y + mobileFormBox.height
      && mobileSettingsBox.y + mobileSettingsBox.height > mobileFormBox.y,
    'Mobile edit-parameters action does not reveal generation settings',
    { mobileSettingsBox, mobileFormBox },
  );
  const mobileModelPicker = page.getByTestId('image-skill-settings-model-picker');
  await mobileModelPicker.locator('.image-skill-image-model-picker__trigger').click();
  const mobileModelMenuBox = await mobileModelPicker.locator('.image-skill-image-model-picker__menu').boundingBox();
  assert(
    mobileModelMenuBox && mobileModelMenuBox.x >= 0 && mobileModelMenuBox.x + mobileModelMenuBox.width <= 390,
    'Mobile image model menu escapes the viewport',
    mobileModelMenuBox,
  );
  await page.screenshot({ path: resolve(artifactsDir, 'image-skill-prompt-flow-mobile-settings.png'), fullPage: true });

  assert(!pageErrors.length, 'Reference A emitted runtime errors', pageErrors);
  console.log(JSON.stringify({ desktop, compact, mobile, variants: 3 }, null, 2));
} finally {
  await browser.close();
}
