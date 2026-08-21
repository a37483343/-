import { chromium } from 'playwright';

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
await page.goto('file:///H:/画布脚本开发/artifacts/homepage-operations-first-concept.html', { waitUntil: 'load' });
await page.screenshot({ path: 'H:/画布脚本开发/artifacts/ui-mockups/homepage-operations-first-concept.png', fullPage: true });
await browser.close();
console.log('rendered');
