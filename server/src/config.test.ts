import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadBusinessServerConfig } from './config.js';

function stubValidProductionEnvironment() {
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('BUSINESS_ADMIN_EMAIL', 'admin@canvas-production.cn');
  vi.stubEnv('BUSINESS_ADMIN_PASSWORD', 'A-real-production-password-2026!');
  vi.stubEnv('BUSINESS_ENCRYPTION_SECRET', 'a-real-random-encryption-secret-with-48-characters-2026');
  vi.stubEnv('AUTH_EXPOSE_DEVELOPMENT_CODES', 'false');
  vi.stubEnv('BUSINESS_LOCAL_AUTO_LOGIN', 'false');
  vi.stubEnv('AUTH_EMAIL_WEBHOOK_URL', 'https://auth.canvas-production.cn/email');
  vi.stubEnv('AUTH_SMS_WEBHOOK_URL', '');
  vi.stubEnv('AUTH_DELIVERY_BEARER_TOKEN', 'delivery-token-for-production-2026');
  vi.stubEnv('CUSTOMER_SERVICE_WECHAT', 'canvas-service-2026');
  vi.stubEnv('RELAY_BASE_URL', '');
  vi.stubEnv('WECHAT_PAY_ENABLED', 'false');
  vi.stubEnv('WECHAT_PAY_NOTIFY_URL', '');
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('production business server configuration', () => {
  it('accepts explicit non-placeholder production values', () => {
    stubValidProductionEnvironment();
    expect(() => loadBusinessServerConfig()).not.toThrow();
  });

  it('falls back from the old cloud placeholders to the configured support contact', () => {
    stubValidProductionEnvironment();
    vi.stubEnv('CUSTOMER_SERVICE_WECHAT', 'pending-support-wechat');
    vi.stubEnv('CUSTOMER_SERVICE_QR_URL', '');

    expect(loadBusinessServerConfig()).toMatchObject({
      customerServiceWechat: 'Anz3748',
      customerServiceQrUrl: '/assets/customer-service-wechat.png',
    });
  });

  it.each([
    ['BUSINESS_ADMIN_EMAIL', 'owner@example.com'],
    ['BUSINESS_ADMIN_PASSWORD', 'replace-with-a-strong-password'],
    ['BUSINESS_ENCRYPTION_SECRET', 'replace-with-at-least-32-random-characters'],
    ['AUTH_EMAIL_WEBHOOK_URL', 'https://your-auth-delivery.example.com/email'],
    ['AUTH_DELIVERY_BEARER_TOKEN', 'replace-with-a-private-delivery-token'],
    ['CUSTOMER_SERVICE_WECHAT', 'your-wechat-id'],
  ])('rejects the sample value for %s', (name, value) => {
    stubValidProductionEnvironment();
    vi.stubEnv(name, value);
    expect(() => loadBusinessServerConfig()).toThrow(/示例值/);
  });
});
