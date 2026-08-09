import { chromium } from 'playwright-core';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const source = resolve('artifacts/ui-mockups/icon-led-black-workspace-concept.html');
const output = resolve('artifacts/ui-mockups/icon-led-black-workspace-concept.png');
const browser = await chromium.launch({ executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  await page.goto(pathToFileURL(source).href, { waitUntil: 'load' });
  await page.screenshot({ path: output, type: 'png' });
  console.log(output);
} finally {
  await browser.close();
}
