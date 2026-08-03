import { chromium } from 'playwright-core';
import { pathToFileURL } from 'node:url';

const htmlPath = 'H:/画布脚本开发/artifacts/director-workbench-concept-v1.html';
const pngPath = 'H:/画布脚本开发/artifacts/director-workbench-concept-v1.png';
const browser = await chromium.launch({
  headless: true,
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
});
const page = await browser.newPage({ viewport: { width: 1920, height: 1200 }, deviceScaleFactor: 1 });
await page.goto(pathToFileURL(htmlPath).href, { waitUntil: 'load' });
await page.screenshot({ path: pngPath, fullPage: true });
await browser.close();
console.log(pngPath);
