import { chromium } from 'playwright-core';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const directory = path.resolve('artifacts/ui-mockups');
const browser = await chromium.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
});

const page = await browser.newPage({ viewport: { width: 980, height: 1040 }, deviceScaleFactor: 1.5 });
await page.goto(pathToFileURL(path.join(directory, 'quick-reply-multiselect-concept.html')).href);
await page.screenshot({
  path: path.join(directory, 'quick-reply-multiselect-concept.png'),
  fullPage: true,
});
await browser.close();
