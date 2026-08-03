import { chromium } from 'playwright-core';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const htmlPath = path.resolve(root, 'artifacts/workbench-redesign-concept.html');
const browser = await chromium.launch({
  headless: true,
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
});

for (const view of ['operations', 'video']) {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  const url = new URL(pathToFileURL(htmlPath).href);
  url.searchParams.set('view', view);
  await page.goto(url.href, { waitUntil: 'load' });
  await page.screenshot({
    path: path.resolve(root, `artifacts/workbench-redesign-${view}-v1.png`),
    fullPage: false,
  });
  await page.close();
}

await browser.close();
