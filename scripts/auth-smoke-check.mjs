import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { findBrowser } from './canvas-smoke/smokeBrowser.mjs';

const targetUrl = process.env.AUTH_SMOKE_URL || 'http://127.0.0.1:5175/';
const artifactsDir = resolve('artifacts');

function assert(condition, message, details) {
  if (!condition) throw new Error(`${message}${details ? `: ${JSON.stringify(details)}` : ''}`);
}

async function waitForAnonymous(page) {
  await page.waitForFunction(() => document.documentElement.dataset.businessAuthState === 'anonymous', undefined, { timeout: 30_000 });
}

async function openAuthModal(page) {
  await waitForAnonymous(page);
  await page.mouse.click(180, 180);
  await page.locator('.business-auth-backdrop').waitFor({ state: 'visible', timeout: 10_000 });
  // Wait for the short modal/backdrop transition before visual and contrast checks.
  // A merely "visible" element can still be at the first translucent animation frame.
  await page.waitForTimeout(350);
}

mkdirSync(artifactsDir, { recursive: true });
const browserPath = findBrowser();
assert(browserPath, 'Chrome or Edge was not found for authentication smoke testing');
const browser = await chromium.launch({ executablePath: browserPath, headless: true });

try {
  const desktopContext = await browser.newContext({ viewport: { width: 1440, height: 960 }, deviceScaleFactor: 1 });
  const desktop = await desktopContext.newPage();
  const desktopErrors = [];
  desktop.on('pageerror', (error) => desktopErrors.push(error.message));
  desktop.on('console', (message) => {
    if (message.type() === 'error' && !message.text().includes('401 (Unauthorized)')) {
      desktopErrors.push(message.text());
    }
  });
  await desktop.goto(targetUrl, { waitUntil: 'networkidle', timeout: 45_000 });
  await openAuthModal(desktop);

  const desktopMetrics = await desktop.locator('.business-auth-panel--modal').evaluate((panel) => {
    const rect = panel.getBoundingClientRect();
    const controls = Array.from(panel.querySelectorAll('button, input')).map((element) => {
      const controlRect = element.getBoundingClientRect();
      return { width: controlRect.width, height: controlRect.height };
    });
    return {
      rect: { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height },
      documentWidth: document.documentElement.scrollWidth,
      viewportWidth: window.innerWidth,
      smallestControlHeight: Math.min(...controls.map((control) => control.height)),
      role: panel.getAttribute('role'),
      ariaModal: panel.getAttribute('aria-modal'),
    };
  });
  assert(desktopMetrics.rect.left >= 0 && desktopMetrics.rect.right <= 1440, 'Desktop auth modal is outside the viewport', desktopMetrics);
  assert(desktopMetrics.role === 'dialog' && desktopMetrics.ariaModal === 'true', 'Desktop auth modal semantics are incomplete', desktopMetrics);
  assert(desktopMetrics.smallestControlHeight >= 44, 'Desktop auth controls are below the minimum touch target', desktopMetrics);
  await desktop.screenshot({ path: resolve(artifactsDir, 'business-auth-desktop.png'), fullPage: true });

  await desktop.getByRole('tab', { name: '注册', exact: true }).click();
  await desktop.getByRole('tab', { name: '手机号', exact: true }).click();
  const phone = `139${Date.now().toString().slice(-8)}`;
  await desktop.locator('input[type="tel"]').fill(phone);
  await desktop.getByRole('button', { name: '获取验证码', exact: true }).click();
  const developmentCodeText = await desktop.locator('.business-auth-development-code').textContent();
  const developmentCode = developmentCodeText?.match(/\d{6}/)?.[0];
  assert(developmentCode, 'Development verification code was not returned by the local server');
  await desktop.locator('input[autocomplete="one-time-code"]').fill(developmentCode);
  await desktop.getByRole('button', { name: '创建账户', exact: true }).click();
  await desktop.locator('.business-auth-backdrop').waitFor({ state: 'hidden', timeout: 15_000 });
  const authenticatedUser = await desktop.evaluate(async () => {
    const response = await fetch('/api/auth/me');
    return response.json();
  });
  assert(authenticatedUser.user?.phone === `+86${phone}`, 'Phone registration did not establish the expected session', authenticatedUser);
  assert(desktopErrors.length === 0, 'Desktop authentication emitted runtime errors', desktopErrors);
  await desktopContext.close();

  const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  const mobile = await mobileContext.newPage();
  const mobileErrors = [];
  mobile.on('pageerror', (error) => mobileErrors.push(error.message));
  mobile.on('console', (message) => {
    if (message.type() === 'error' && !message.text().includes('401 (Unauthorized)')) {
      mobileErrors.push(message.text());
    }
  });
  await mobile.goto(targetUrl, { waitUntil: 'networkidle', timeout: 45_000 });
  await openAuthModal(mobile);
  const mobileMetrics = await mobile.locator('.business-auth-panel--modal').evaluate((panel) => {
    const rect = panel.getBoundingClientRect();
    return {
      rect: { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height },
      viewport: { width: window.innerWidth, height: window.innerHeight },
      documentWidth: document.documentElement.scrollWidth,
      backdropScrollHeight: panel.parentElement?.scrollHeight ?? 0,
    };
  });
  assert(mobileMetrics.documentWidth === mobileMetrics.viewport.width, 'Mobile authentication has horizontal overflow', mobileMetrics);
  assert(mobileMetrics.rect.left >= 0 && mobileMetrics.rect.right <= mobileMetrics.viewport.width, 'Mobile auth modal is outside the viewport', mobileMetrics);
  await mobile.screenshot({ path: resolve(artifactsDir, 'business-auth-mobile.png'), fullPage: true });
  assert(mobileErrors.length === 0, 'Mobile authentication emitted runtime errors', mobileErrors);
  await mobileContext.close();

  const adminContext = await browser.newContext({ viewport: { width: 1440, height: 960 }, deviceScaleFactor: 1 });
  const admin = await adminContext.newPage();
  const adminErrors = [];
  admin.on('pageerror', (error) => adminErrors.push(error.message));
  admin.on('console', (message) => {
    if (message.type() === 'error' && !message.text().includes('401 (Unauthorized)')) {
      adminErrors.push(message.text());
    }
  });
  await admin.goto(new URL('?business=admin', targetUrl).href, { waitUntil: 'networkidle', timeout: 45_000 });
  await admin.locator('.business-auth-page input[type="email"]').fill(process.env.AUTH_SMOKE_ADMIN_EMAIL || 'admin@canvas.local');
  await admin.locator('.business-auth-page input[type="password"]').fill(process.env.AUTH_SMOKE_ADMIN_PASSWORD || 'ChangeMe123!');
  await admin.locator('.business-auth-page .business-auth-submit').click();
  await admin.locator('.business-admin').waitFor({ state: 'visible', timeout: 30_000 });
  await admin.getByRole('button', { name: '登录安全', exact: true }).click();
  await admin.getByText('login.password', { exact: true }).first().waitFor({ state: 'visible', timeout: 15_000 });
  const securityRows = admin.locator('.business-admin-table-section tbody tr').filter({ has: admin.locator('td:not(.business-empty)') });
  const securityEventCount = await securityRows.count();
  assert(securityEventCount > 0, 'Administrator security view did not show authentication events');
  await admin.screenshot({ path: resolve(artifactsDir, 'business-admin-auth-security.png'), fullPage: true });
  assert(adminErrors.length === 0, 'Administrator authentication security view emitted runtime errors', adminErrors);
  await adminContext.close();

  console.log(JSON.stringify({
    ok: true,
    desktopMetrics,
    mobileMetrics,
    authenticatedUser: authenticatedUser.user,
    securityEventCount,
    screenshots: [
      'artifacts/business-auth-desktop.png',
      'artifacts/business-auth-mobile.png',
      'artifacts/business-admin-auth-security.png',
    ],
  }, null, 2));
} finally {
  await browser.close();
}
