import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { findBrowser } from './canvas-smoke/smokeBrowser.mjs';

const targetUrl = process.env.PAYMENT_UI_URL || 'http://127.0.0.1:5175/?business=account';
const artifactsDir = resolve(process.env.PAYMENT_UI_ARTIFACTS_DIR || 'artifacts');

function assert(condition, message, details) {
  if (!condition) throw new Error(`${message}${details ? `: ${JSON.stringify(details)}` : ''}`);
}

mkdirSync(artifactsDir, { recursive: true });
const browserPath = findBrowser();
assert(browserPath, 'Chrome or Edge was not found for the payment lifecycle check');

const browser = await chromium.launch({ executablePath: browserPath, headless: true });

try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 960 } });
  const page = await context.newPage();
  const runtimeErrors = [];
  let channel = 'wechat-native';

  page.on('pageerror', (error) => runtimeErrors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().includes('502 (Bad Gateway)')) {
      runtimeErrors.push(message.text());
    }
  });

  const originalOrder = {
    id: 'mock-wechat-order',
    order_no: 'ORD-UI-WECHAT',
    user_id: 'mock-user',
    product_id: 'compute-30',
    product_name: '轻量积分包',
    product_kind: 'compute',
    amount_cents: 3000,
    payment_status: 'pending',
    fulfillment_status: 'pending',
    customer_note: '',
    admin_note: '',
    created_at: new Date().toISOString(),
    payment_expires_at: new Date(Date.now() + 15 * 60_000).toISOString(),
    checkout_channel: 'wechat-native',
    granted_ai_points_snapshot: 3000,
    refund_policy_version: 'points-v1',
  };
  const manualOrder = {
    ...originalOrder,
    id: 'mock-manual-order',
    order_no: 'ORD-UI-MANUAL',
    checkout_channel: 'manual-transfer',
    replaces_order_id: originalOrder.id,
  };

  await page.route('**/api/public/config', async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    await route.fulfill({ response, json: { ...body, checkoutMode: 'automatic', automaticPaymentReady: true } });
  });
  await page.route('**/api/account/summary', async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    await route.fulfill({
      response,
      json: {
        ...body,
        orders: channel === 'manual-transfer'
          ? [manualOrder, { ...originalOrder, payment_status: 'cancelled', replacement_order_id: manualOrder.id }]
          : [originalOrder],
      },
    });
  });
  await page.route('**/api/admin/payments/events', async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    await route.fulfill({
      response,
      json: {
        ...body,
        refunds: [{
          id: 'mock-refund',
          order_id: originalOrder.id,
          order_no: originalOrder.order_no,
          user_email: 'buyer@example.com',
          out_refund_no: 'RF-UI-FAILED',
          provider_refund_id: 'WX-REFUND-UI',
          amount_cents: originalOrder.amount_cents,
          reason: '管理员审核退款',
          status: 'failed',
          error_code: 'SYSTEM_ERROR',
          error: '微信退款服务暂时不可用',
          retry_count: 1,
          last_synced_at: new Date().toISOString(),
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          completed_at: null,
        }],
      },
    });
  });
  await page.route('**/api/payments/wechat/native/mock-wechat-order', async (route) => {
    await route.fulfill({ status: 502, contentType: 'application/json', body: JSON.stringify({ error: '模拟微信二维码创建失败' }) });
  });
  await page.route('**/api/orders/mock-wechat-order/switch-to-manual', async (route) => {
    channel = 'manual-transfer';
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        state: 'manual',
        originalOrder: { ...originalOrder, payment_status: 'cancelled' },
        order: manualOrder,
      }),
    });
  });
  await page.route('**/api/orders/mock-manual-order/cancel', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ state: 'cancelled', order: { ...manualOrder, payment_status: 'cancelled' } }) });
  });

  await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 45_000 });
  await page.locator('.business-page').waitFor({ state: 'visible', timeout: 45_000 });
  const row = page.locator('tr', { hasText: originalOrder.order_no });
  await row.getByRole('button', { name: '继续支付' }).click();
  await page.getByText('模拟微信二维码创建失败').waitFor({ state: 'visible' });
  assert(await page.locator('.business-customer-service-qr').count() === 0, 'Failed WeChat checkout incorrectly displayed the manual QR code');
  await page.screenshot({ path: resolve(artifactsDir, 'payment-wechat-failure.png'), fullPage: true });

  await page.getByRole('button', { name: '改用人工付款' }).click();
  await page.locator('.business-customer-service-qr').waitFor({ state: 'visible' });
  await page.getByText('Anz3748', { exact: true }).waitFor({ state: 'visible' });
  await page.screenshot({ path: resolve(artifactsDir, 'payment-manual-replacement.png'), fullPage: true });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.business-checkout-modal').getByRole('button', { name: '取消订单' }).click();
  await page.getByRole('heading', { name: '确认取消这笔订单？' }).waitFor({ state: 'visible' });
  const modalBox = await page.locator('.business-checkout-modal').boundingBox();
  assert(modalBox && modalBox.x >= 0 && modalBox.x + modalBox.width <= 390, 'Payment modal overflows the mobile viewport', modalBox);
  await page.screenshot({ path: resolve(artifactsDir, 'payment-cancel-mobile.png'), fullPage: true });
  await page.getByRole('button', { name: '确认取消订单' }).click();
  await page.locator('.business-checkout-modal').waitFor({ state: 'detached' });

  await page.setViewportSize({ width: 1440, height: 960 });
  await page.getByRole('button', { name: '管理后台' }).click();
  await page.locator('.business-admin').waitFor({ state: 'visible' });
  await page.getByRole('button', { name: /收款订单/ }).click();
  await page.getByRole('heading', { name: '退款管理' }).waitFor({ state: 'visible' });
  await page.getByRole('button', { name: '同步状态' }).waitFor({ state: 'visible' });
  await page.getByRole('button', { name: '重试退款' }).waitFor({ state: 'visible' });
  await page.screenshot({ path: resolve(artifactsDir, 'payment-refund-center.png'), fullPage: true });

  assert(runtimeErrors.length === 0, 'Payment lifecycle UI emitted runtime errors', runtimeErrors);
  console.log(JSON.stringify({ ok: true, artifactsDir }, null, 2));
} finally {
  await browser.close();
}
