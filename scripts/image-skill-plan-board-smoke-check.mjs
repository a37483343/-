import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { findBrowser } from './canvas-smoke/smokeBrowser.mjs';

const targetUrl = process.env.IMAGE_SKILL_PLAN_SMOKE_URL || 'http://127.0.0.1:5175/';
const screenshotPath = resolve('artifacts/image-skill-plan-board-regeneration.png');
const projectId = 'image-skill-plan-board-smoke';

function assert(condition, message, details) {
  if (!condition) throw new Error(`${message}${details ? `: ${JSON.stringify(details)}` : ''}`);
}

mkdirSync(resolve('artifacts'), { recursive: true });
const browserPath = findBrowser();
assert(browserPath, 'Chrome or Edge was not found for plan-board smoke testing');
const browser = await chromium.launch({ executablePath: browserPath, headless: true });

try {
  const context = await browser.newContext({
    viewport: { width: 2048, height: 1080 },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.route('**/api/account/summary', (route) => route.fulfill({
    contentType: 'application/json',
    body: JSON.stringify({ user: { role: 'admin' }, membership: { active: true } }),
  }));

  await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 45_000 });
  await page.evaluate(async ({ seededProjectId }) => {
    const registry = await import('/src/canvas/imageSkills/imageSkillRegistry.ts');
    const contract = await import('/src/canvas/imageSkills/imageSkillExecutionContract.ts');
    const now = new Date().toISOString();
    const skill = registry.resolveImageSkill('product-detail');
    const brief = '根据当前商品生成完整10屏页面方案。';
    const outputSpec = {
      mode: 'sequence',
      unitLabel: '屏',
      count: 10,
      countSource: 'user',
    };
    const promptVariants = Array.from({ length: 10 }, (_, index) => ({
      id: `plan-${index + 1}`,
      title: `第${index + 1}屏｜页面任务 ${index + 1}`,
      description: `第 ${index + 1} 个页面方案`,
      prompt: `生成第 ${index + 1} 屏商品页面，保持产品结构准确。`,
      selected: true,
    }));
    const unsignedDraft = {
      ...registry.createDefaultImageSkillConfig(skill.id, brief),
      skillVersion: skill.version,
      contextSignature: registry.imageSkillContextSignature(skill),
      brief,
      outputSpec,
      desiredPromptCount: 10,
      desiredPromptCountMode: 'manual',
      generationConcurrency: 2,
      promptVariants,
    };
    const imageSkill = {
      ...unsignedDraft,
      promptPlanSignature: contract.imageSkillPlanSignature(skill, unsignedDraft, []),
    };
    const node = {
      id: 'image-skill-plan-board-node',
      type: 'model-call',
      title: '页面方案布局验收',
      prompt: brief,
      position: { x: 120, y: 120 },
      size: { width: 620, height: 430 },
      status: 'idle',
      generationConfig: {
        mode: 'image',
        providerId: 'visual-smoke-provider',
        model: 'gpt-image-1',
        aspectRatio: '1:1',
        imageSize: '1K',
        count: 1,
        strength: 0.8,
        imageSkill,
      },
      createdAt: now,
      updatedAt: now,
    };
    const provider = {
      id: 'visual-smoke-provider',
      label: 'Visual smoke provider',
      type: 'openai',
      baseUrl: 'https://example.invalid/v1',
      apiKey: 'visual-smoke-key',
      model: 'gpt-image-1',
      modelList: ['gpt-image-1'],
    };

    localStorage.setItem('dark-ai-projects-v1', JSON.stringify([{
      id: seededProjectId,
      name: '页面方案布局验收',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      revision: 0,
    }]));
    localStorage.setItem('dark-ai-current-project-id-v1', JSON.stringify(seededProjectId));
    localStorage.setItem('dark-ai-current-view-v1', JSON.stringify('image'));
    localStorage.setItem('dark-ai-current-screen-v1', JSON.stringify('image'));
    localStorage.setItem(`dark-ai-director-workflow-v2:${seededProjectId}`, JSON.stringify({
      viewport: { x: 0, y: 0, zoom: 1 },
      logs: [],
      canvasNodes: [node],
      canvasEdges: [],
      imageProviders: [provider],
      activeImageProviderId: provider.id,
      selectedCanvasNodeId: node.id,
      selectedCanvasNodeIds: [node.id],
      canvasPrefs: {},
    }));
  }, { seededProjectId: projectId });

  await page.reload({ waitUntil: 'networkidle', timeout: 45_000 });
  const announcementDismiss = page.locator('.system-announcement-modal .primary-button').first();
  await announcementDismiss.waitFor({ state: 'visible', timeout: 2_000 }).catch(() => undefined);
  if (await announcementDismiss.count()) await announcementDismiss.click({ force: true });

  const workbench = page.locator('[data-testid="image-skill-workbench"]');
  await workbench.waitFor({ state: 'visible', timeout: 30_000 });
  const assistantTitle = page.getByText('AI 任务助手', { exact: true });
  await assistantTitle.waitFor({ state: 'visible', timeout: 10_000 });
  const assistantTitleLineCount = await assistantTitle.evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    return range.getClientRects().length;
  });
  assert(assistantTitleLineCount === 1, 'AI task assistant title wrapped', { assistantTitleLineCount });

  const cards = page.locator('.image-skill-plan-card');
  assert(await cards.count() === 10, 'Expected ten plan cards', { count: await cards.count() });
  const regenerateButtons = page.locator('.image-skill-plan-card__actions .is-regenerate');
  assert(await regenerateButtons.count() === 10, 'Each plan card must expose regeneration', {
    count: await regenerateButtons.count(),
  });

  const cardBounds = await cards.evaluateAll((elements) => elements.map((element) => {
    const rect = element.getBoundingClientRect();
    return { top: rect.top, bottom: rect.bottom, height: rect.height };
  }));
  const rowTops = [...new Set(cardBounds.map((rect) => Math.round(rect.top)))].sort((a, b) => a - b);
  assert(rowTops.length >= 2, 'Expected at least two plan-card rows', { rowTops });
  const firstRowBottom = Math.max(...cardBounds
    .filter((rect) => Math.abs(rect.top - rowTops[0]) <= 2)
    .map((rect) => rect.bottom));
  const secondRowTop = Math.min(...cardBounds
    .filter((rect) => Math.abs(rect.top - rowTops[1]) <= 2)
    .map((rect) => rect.top));
  assert(firstRowBottom <= secondRowTop - 8, 'Plan-card rows overlap', {
    firstRowBottom,
    secondRowTop,
  });

  await page.screenshot({ path: screenshotPath, fullPage: true });
  assert(!pageErrors.length, 'Plan-board page emitted runtime errors', pageErrors);
  console.log(JSON.stringify({ assistantTitleLineCount, firstRowBottom, secondRowTop }, null, 2));
} finally {
  await browser.close();
}
