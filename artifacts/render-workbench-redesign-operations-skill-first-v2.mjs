import { chromium } from 'playwright-core';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const htmlPath = path.resolve(root, 'artifacts/workbench-redesign-operations-skill-first-v2.html');
const browser = await chromium.launch({
  headless: true,
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
});

for (const viewport of [
  { width: 1920, height: 1080, suffix: '' },
  { width: 1365, height: 900, suffix: '-1365' },
]) {
  const page = await browser.newPage({
    viewport: { width: viewport.width, height: viewport.height },
    deviceScaleFactor: 1,
  });
  const outputPath = path.resolve(
    root,
    `artifacts/workbench-redesign-operations-skill-first-v2${viewport.suffix}.png`,
  );

  await page.goto(pathToFileURL(htmlPath).href, { waitUntil: 'load' });
  await page.screenshot({ path: outputPath, fullPage: false });
  console.log(outputPath);
  await page.close();
}

await browser.close();
