import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';

const artifactDir = resolve('artifacts/skill-ui-concepts');
const browserPath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const pagePath = resolve(artifactDir, 'real-operations-redesign.html');
const browser = await chromium.launch({ executablePath: browserPath, headless: true });

try {
  const page = await browser.newPage({
    viewport: { width: 2560, height: 1250 },
    deviceScaleFactor: 1,
    colorScheme: 'dark',
    reducedMotion: 'reduce',
  });
  await page.goto(pathToFileURL(pagePath).href, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({
    path: resolve(artifactDir, '07-real-operations-redesign.png'),
    animations: 'disabled',
  });
  await page.screenshot({
    path: resolve(artifactDir, '07-real-operations-redesign-detail.png'),
    clip: { x: 0, y: 450, width: 760, height: 800 },
    animations: 'disabled',
  });
} finally {
  await browser.close();
}
