import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';

const outputDir = resolve('artifacts/skill-ui-concepts');
const htmlPath = resolve(outputDir, 'concepts.html');
const browserPath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const schemes = [
  { id: 'spectrum', index: 1 },
  { id: 'preview', index: 2 },
  { id: 'flow', index: 3 },
  { id: 'family', index: 4 },
  { id: 'expand', index: 5 },
  { id: 'hybrid', index: 6 },
];
const requestedScheme = process.argv[2];
const interactionOnly = process.argv.includes('--interaction-only');
const selectedSchemes = requestedScheme
  ? schemes.filter(({ id }) => id === requestedScheme)
  : schemes;

if (selectedSchemes.length === 0) {
  throw new Error(`Unknown scheme: ${requestedScheme}`);
}

await mkdir(outputDir, { recursive: true });
const browser = await chromium.launch({ executablePath: browserPath, headless: true });

try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    colorScheme: 'dark',
    reducedMotion: 'reduce',
  });
  await page.goto(pathToFileURL(htmlPath).href, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);

  for (const scheme of selectedSchemes) {
    const locator = page.locator(`[data-scheme="${scheme.id}"]`);
    if (!interactionOnly) {
      await locator.screenshot({
        path: resolve(outputDir, `${String(scheme.index).padStart(2, '0')}-${scheme.id}.png`),
        animations: 'disabled',
      });
    }
    if (scheme.id === 'hybrid' && interactionOnly) {
      await locator.locator('[data-hybrid-index="3"]').click();
      await locator.screenshot({
        path: resolve(outputDir, '06-hybrid-selected-retouch.png'),
        animations: 'disabled',
      });
    }
  }
} finally {
  await browser.close();
}
