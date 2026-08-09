import { chromium } from 'playwright-core';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const source = resolve('artifacts/ui-mockups/other-black-workspace-concepts.html');
const output = resolve('artifacts/ui-mockups');
const browser = await chromium.launch({ executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  await page.goto(pathToFileURL(source).href, { waitUntil: 'load' });
  for (const name of ['precision', 'desk', 'command']) {
    await page.locator(`[data-shot="${name}"]`).screenshot({ path: resolve(output, `${name}-black-concept.png`) });
  }
  console.log(output);
} finally {
  await browser.close();
}
