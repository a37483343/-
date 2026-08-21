import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';

const artifactDir = resolve('artifacts/skill-ui-concepts');
const browserPath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const pagePath = resolve(artifactDir, 'alternative-schemes.html');
const schemes = [
  ['task', '08-task-entry'],
  ['flow', '09-process-flow'],
  ['gallery', '10-outcome-gallery'],
  ['search', '11-smart-search'],
  ['personal', '12-personal-workbench'],
  ['bundle', '13-operations-bundle'],
];

const browser = await chromium.launch({ executablePath: browserPath, headless: true });

try {
  const page = await browser.newPage({
    viewport: { width: 2560, height: 1250 },
    deviceScaleFactor: 1,
    colorScheme: 'dark',
    reducedMotion: 'reduce',
  });

  for (const [scheme, filename] of schemes) {
    const url = new URL(pathToFileURL(pagePath).href);
    url.searchParams.set('scheme', scheme);
    await page.goto(url.href, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({
      path: resolve(artifactDir, `${filename}-full.png`),
      animations: 'disabled',
    });
    await page.screenshot({
      path: resolve(artifactDir, `${filename}-detail.png`),
      clip: { x: 0, y: 450, width: 900, height: 800 },
      animations: 'disabled',
    });
  }
} finally {
  await browser.close();
}
