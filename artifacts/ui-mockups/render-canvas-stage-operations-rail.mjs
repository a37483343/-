import { chromium } from 'playwright-core';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const browser = await chromium.launch({ executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
await page.goto(pathToFileURL(resolve('artifacts/ui-mockups/canvas-stage-operations-rail.html')).href);
await page.screenshot({ path: resolve('artifacts/ui-mockups/canvas-stage-operations-rail.png') });
await browser.close();
