import { chromium } from 'playwright-core';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
const browser = await chromium.launch({ executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
await page.goto(pathToFileURL(resolve('artifacts/ui-mockups/four-product-entry-concepts.html')).href);
for (const name of ['launcher','immersive','story','hybrid']) {
  await page.locator(`[data-shot="${name}"]`).screenshot({ path: resolve(`artifacts/ui-mockups/${name}-product-entry.png`) });
}
await browser.close();
