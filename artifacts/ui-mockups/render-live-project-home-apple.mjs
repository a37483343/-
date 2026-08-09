import { chromium } from 'playwright-core';
import { resolve } from 'node:path';

const browser = await chromium.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
});

const page = await browser.newPage({
  viewport: { width: 1920, height: 1080 },
  deviceScaleFactor: 1,
});

const messages = [];
page.on('console', (message) => {
  if (['error', 'warning'].includes(message.type())) {
    messages.push(`${message.type()}: ${message.text()}`);
  }
});
page.on('pageerror', (error) => {
  messages.push(`pageerror: ${error.message}`);
});

await page.goto('http://127.0.0.1:5173/', {
  waitUntil: 'networkidle',
  timeout: 60000,
});
await page.screenshot({
  path: resolve('artifacts/ui-mockups/live-project-home-apple.png'),
  fullPage: false,
  timeout: 90000,
});

await browser.close();

if (messages.length) {
  console.log(messages.slice(0, 20).join('\n'));
}
