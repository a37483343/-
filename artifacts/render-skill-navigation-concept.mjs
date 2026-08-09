import { chromium } from 'playwright-core';
import { resolve } from 'node:path';
import { findBrowser } from '../scripts/canvas-smoke/smokeBrowser.mjs';

const browserPath = findBrowser();
if (!browserPath) throw new Error('Chrome or Edge was not found');
const browser = await chromium.launch({ executablePath: browserPath, headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1 });
  await page.goto('file:///' + resolve('artifacts/skill-navigation-concept-v2.html').replace(/\\/g, '/'));
  await page.screenshot({ path: resolve('artifacts/skill-navigation-concept-v2.png') });
} finally {
  await browser.close();
}
