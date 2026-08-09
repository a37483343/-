import { chromium } from 'playwright-core';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const htmlPath = resolve('artifacts/ui-mockups/project-workspace-pro-v1.html');
const outputPath = resolve('artifacts/ui-mockups/project-workspace-pro-v1.png');
const browser = await chromium.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
});

try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  await page.goto(pathToFileURL(htmlPath).href, { waitUntil: 'load' });
  await page.screenshot({ path: outputPath, type: 'png' });
  console.log(outputPath);
} finally {
  await browser.close();
}
