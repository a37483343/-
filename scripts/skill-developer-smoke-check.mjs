import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import JSZip from 'jszip';
import { chromium } from 'playwright-core';
import { findBrowser } from './canvas-smoke/smokeBrowser.mjs';

const targetUrl = process.env.SKILL_DEVELOPER_SMOKE_URL || 'http://127.0.0.1:5175/';
const projectId = 'skill-developer-smoke-project';
const artifactsDir = resolve('artifacts');

function assert(condition, message, details) {
  if (!condition) throw new Error(`${message}${details ? `: ${JSON.stringify(details)}` : ''}`);
}

async function installSeed(page) {
  await page.addInitScript(({ id }) => {
    const now = Date.now();
    localStorage.setItem('dark-ai-projects-v1', JSON.stringify([{
      id,
      name: 'Skill 开发验收项目',
      createdAt: now,
      updatedAt: now,
      revision: 0,
    }]));
    localStorage.setItem('dark-ai-current-project-id-v1', JSON.stringify(id));
    localStorage.setItem('dark-ai-current-view-v1', JSON.stringify('projects'));
    localStorage.setItem('dark-ai-current-screen-v1', JSON.stringify('projects'));
    if (!sessionStorage.getItem('skill-developer-smoke-seeded')) {
      localStorage.removeItem('canvas-image-skill-authoring-v1');
      sessionStorage.setItem('skill-developer-smoke-seeded', 'true');
    }
  }, { id: projectId });
}

async function openDeveloperWorkspace(page) {
  await page.locator('[data-testid="nav-skill-developer"]').waitFor({ state: 'visible', timeout: 30_000 });
  await page.locator('[data-testid="nav-skill-developer"]').click();
  await page.locator('[data-testid="skill-developer-workspace"]').waitFor({ state: 'visible', timeout: 30_000 });
}

async function pageMetrics(page) {
  return page.evaluate(() => ({
    width: window.innerWidth,
    scrollWidth: document.documentElement.scrollWidth,
    shellWidth: document.querySelector('[data-testid="skill-developer-workspace"]')?.getBoundingClientRect().width,
    shellHeight: document.querySelector('[data-testid="skill-developer-workspace"]')?.getBoundingClientRect().height,
  }));
}

mkdirSync(artifactsDir, { recursive: true });
const browserPath = findBrowser();
assert(browserPath, 'Chrome or Edge was not found for Skill developer smoke testing');
const browser = await chromium.launch({ executablePath: browserPath, headless: true });

try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 960 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const pageErrors = [];
  const consoleErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });

  await installSeed(page);
  await page.goto(targetUrl, { waitUntil: 'networkidle', timeout: 45_000 });
  await openDeveloperWorkspace(page);

  const archive = new JSZip();
  archive.file('imported-skill/SKILL.md', `---
name: ZIP 导入测试 Skill
description: 验证开发台可以从 ZIP 中自动识别 Markdown Skill。
---

根据运营填写的画面要求生成可直接使用的创意图片，并保持参考素材中的主体信息准确一致。
`);
  archive.file('README.md', '# 说明\n\n这个文件应该被自动跳过。');
  const archiveBuffer = await archive.generateAsync({ type: 'nodebuffer' });
  await page.locator('[data-testid="import-skill-package-input"]').setInputFiles({
    name: 'skill-package.zip',
    mimeType: 'application/zip',
    buffer: archiveBuffer,
  });
  const importedZipSkill = page.locator('[data-testid="local-skill-list"] > button').filter({ hasText: 'ZIP 导入测试 Skill' });
  await importedZipSkill.waitFor({ state: 'visible', timeout: 10_000 });
  await importedZipSkill.getByText('草稿', { exact: true }).waitFor({ state: 'visible', timeout: 10_000 });
  await page.locator('.skill-dev-output-none-hint').waitFor({ state: 'visible', timeout: 10_000 });
  await page.screenshot({ path: resolve(artifactsDir, 'skill-developer-generic-skill.png'), fullPage: true });

  await page.getByTitle('新建 Skill').click();
  await page.locator('.skill-dev-fields label').filter({ hasText: 'Skill 名称' }).locator('input').fill('活动主视觉测试');
  await page.locator('.skill-dev-fields label').filter({ hasText: '用途说明' }).locator('input').fill('用于生成活动投放所需的统一品牌主视觉。');
  await page.locator('.skill-dev-rule-field textarea').fill('生成可以直接用于活动投放的品牌主视觉，严格保持参考商品外观、包装文字和品牌标识，不添加水印或无关文字。');
  await page.locator('[data-testid="publish-local-skill"]').click();
  await page.locator('[data-testid="local-skill-list"]').getByText('已发布', { exact: true }).waitFor({ state: 'visible', timeout: 10_000 });

  const bundledProductScene = page.locator('.skill-dev-list--bundled > button').filter({ hasText: '商品场景图' });
  await bundledProductScene.click();
  await page.locator('[data-testid="create-bundled-override"]').click();
  const overrideTitleInput = page.locator('.skill-dev-fields label').filter({ hasText: 'Skill 名称' }).locator('input');
  await overrideTitleInput.fill('商品场景图覆盖测试');
  await page.locator('[data-testid="publish-local-skill"]').click();
  await bundledProductScene.getByText('已覆盖', { exact: true }).waitFor({ state: 'visible', timeout: 10_000 });

  const desktopMetrics = await pageMetrics(page);
  assert(desktopMetrics.scrollWidth <= desktopMetrics.width + 1, 'Desktop Skill developer page has horizontal overflow', desktopMetrics);
  assert(desktopMetrics.shellWidth === desktopMetrics.width, 'Desktop Skill developer page does not fill the viewport', desktopMetrics);
  await page.screenshot({ path: resolve(artifactsDir, 'skill-developer-desktop.png'), fullPage: true });

  await page.getByRole('button', { name: '进入运营测试' }).click();
  await page.locator('[data-testid="image-skill-workbench"]').waitFor({ state: 'visible', timeout: 30_000 });
  await page.locator('.image-skill-current-selector').click();
  await page.locator('[data-testid="image-skill-library"]').getByText('活动主视觉测试', { exact: true }).waitFor({ state: 'visible', timeout: 10_000 });
  await page.locator('[data-testid="image-skill-library"]').getByText('商品场景图覆盖测试', { exact: true }).waitFor({ state: 'visible', timeout: 10_000 });

  await page.evaluate(() => {
    localStorage.setItem('dark-ai-current-view-v1', JSON.stringify('projects'));
    localStorage.setItem('dark-ai-current-screen-v1', JSON.stringify('projects'));
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload({ waitUntil: 'networkidle' });
  await openDeveloperWorkspace(page);
  const bundledOverride = page.locator('.skill-dev-list--bundled > button').filter({ hasText: '商品场景图' });
  await bundledOverride.click();
  await page.locator('[data-testid="create-bundled-override"]').click();
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: '恢复系统默认' }).click();
  await bundledOverride.getByText('系统', { exact: true }).waitFor({ state: 'visible', timeout: 10_000 });
  const mobileMetrics = await pageMetrics(page);
  assert(mobileMetrics.scrollWidth <= mobileMetrics.width + 1, 'Mobile Skill developer page has horizontal overflow', mobileMetrics);
  assert(mobileMetrics.shellWidth === mobileMetrics.width, 'Mobile Skill developer page does not fill the viewport', mobileMetrics);
  await page.screenshot({ path: resolve(artifactsDir, 'skill-developer-mobile.png'), fullPage: true });

  assert(!pageErrors.length, 'Skill developer page emitted runtime errors', pageErrors);
  assert(!consoleErrors.length, 'Skill developer page emitted console errors', consoleErrors);
  console.log(JSON.stringify({ desktopMetrics, mobileMetrics }, null, 2));
} finally {
  await browser.close();
}
