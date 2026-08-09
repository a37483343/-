import { chromium } from 'playwright-core';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const browser = await chromium.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
});

const page = await browser.newPage({
  viewport: { width: 1920, height: 1080 },
  deviceScaleFactor: 1,
});

await page.goto(pathToFileURL(resolve('artifacts/ui-mockups/ops-landing-workbench-b4-gradient.html')).href);
await page.screenshot({ path: resolve('artifacts/ui-mockups/ops-landing-workbench-b4-gradient.png') });
await browser.close();
