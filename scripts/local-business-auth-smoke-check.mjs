import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { findBrowser } from './canvas-smoke/smokeBrowser.mjs';

const targetUrl = process.env.LOCAL_BUSINESS_AUTH_URL
  || 'http://127.0.0.1:5175/?business=admin';
const artifactsDir = resolve('artifacts');

function assert(condition, message, details) {
  if (!condition) throw new Error(`${message}${details ? `: ${JSON.stringify(details)}` : ''}`);
}

mkdirSync(artifactsDir, { recursive: true });
const browserPath = findBrowser();
assert(browserPath, 'Chrome or Edge was not found for the local authentication check');

const browser = await chromium.launch({ executablePath: browserPath, headless: true });

try {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 960 },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  const runtimeErrors = [];

  page.on('pageerror', (error) => runtimeErrors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') runtimeErrors.push(message.text());
  });

  await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 45_000 });
  await page.locator('.business-admin').waitFor({ state: 'visible', timeout: 45_000 });

  const authPageCount = await page.locator('.business-auth-page, .business-auth-backdrop').count();
  const session = await page.evaluate(async () => {
    const response = await fetch('/api/auth/me');
    return { status: response.status, body: await response.json() };
  });

  assert(authPageCount === 0, 'The local administrator page still rendered a login form', { authPageCount });
  assert(session.status === 200, 'The local automatic session was not persisted', session);
  assert(session.body.user?.role === 'admin', 'The local session is not an administrator session', session);
  assert(runtimeErrors.length === 0, 'The local administrator page emitted runtime errors', runtimeErrors);

  const screenshot = resolve(artifactsDir, 'local-business-auto-login.png');
  await page.screenshot({ path: screenshot, fullPage: true });

  console.log(JSON.stringify({
    ok: true,
    targetUrl,
    user: session.body.user,
    screenshot,
  }, null, 2));
} finally {
  await browser.close();
}
