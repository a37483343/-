import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';
import { findBrowser } from '../../scripts/canvas-smoke/smokeBrowser.mjs';

const browserPath = findBrowser();
if (!browserPath) {
  throw new Error('Chrome or Edge was not found.');
}

const accentArgument = process.argv.find((argument) => argument.startsWith('--accent='));
const accent = (accentArgument?.split('=')[1] || process.env.CONCEPT_ACCENT || 'blue').trim().toLowerCase();
if (accent !== 'blue' && accent !== 'teal') {
  throw new Error(`Unsupported concept accent: ${accent}`);
}
const sourcePath = resolve('artifacts/theme-concepts/daylight-neutral-canvas-v1.html');
const outputPath = resolve(
  `artifacts/theme-concepts/${accent === 'teal' ? 'daylight-teal-canvas-v1' : 'daylight-neutral-canvas-v1'}.png`,
);
const browser = await chromium.launch({ executablePath: browserPath, headless: true });

try {
  const page = await browser.newPage({
    viewport: { width: 1600, height: 1000 },
    deviceScaleFactor: 1,
    colorScheme: 'light',
    reducedMotion: 'reduce',
  });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`${pathToFileURL(sourcePath).href}?accent=${accent}`, { waitUntil: 'load' });
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((resolveFrame) => requestAnimationFrame(() => requestAnimationFrame(resolveFrame)));
  });
  const metrics = await page.evaluate(() => ({
    width: document.documentElement.scrollWidth,
    height: document.documentElement.scrollHeight,
    failedImages: Array.from(document.images)
      .filter((image) => !image.complete || image.naturalWidth === 0)
      .map((image) => image.getAttribute('src')),
  }));
  if (metrics.width !== 1600 || metrics.height !== 1000 || metrics.failedImages.length) {
    throw new Error(`Concept layout validation failed: ${JSON.stringify(metrics)}`);
  }
  await page.screenshot({ path: outputPath, fullPage: false, animations: 'disabled' });
  if (errors.length) {
    throw new Error(`Concept render failed: ${errors.join('; ')}`);
  }
  console.log(outputPath);
} finally {
  await browser.close();
}
