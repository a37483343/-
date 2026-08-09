import { chromium } from 'playwright-core';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const source = resolve('artifacts/ui-mockups/four-user-first-concepts.html');
const output = resolve('artifacts/ui-mockups');
const browser = await chromium.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
});

try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  await page.goto(pathToFileURL(source).href, { waitUntil: 'load' });
  for (const name of ['canvas-first', 'launchpad', 'gallery', 'production']) {
    await page.locator(`[data-shot="${name}"]`).screenshot({ path: resolve(output, `${name}-concept.png`) });
  }
  console.log(output);
} finally {
  await browser.close();
}
