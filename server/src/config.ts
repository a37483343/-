import fs from 'node:fs';
import path from 'node:path';

function readInteger(value: string | undefined, fallback: number) {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function readBoolean(value: string | undefined, fallback = false) {
  if (value === undefined) return fallback;
  return ['1', 'true', 'yes', 'on'].includes(value.trim().toLowerCase());
}

const DEFAULT_CUSTOMER_SERVICE_WECHAT = 'Anz3748';
const DEFAULT_CUSTOMER_SERVICE_QR_URL = '/assets/customer-service-wechat.png';

function readCustomerServiceWechat(value: string | undefined) {
  const normalized = value?.trim() ?? '';
  return normalized && !/pending[-_ ]?support[-_ ]?wechat/i.test(normalized)
    ? normalized
    : DEFAULT_CUSTOMER_SERVICE_WECHAT;
}

function readCustomerServiceQrUrl(value: string | undefined) {
  const normalized = value?.trim() ?? '';
  return normalized || DEFAULT_CUSTOMER_SERVICE_QR_URL;
}
function assertHttpsUrl(name: string, value: string) {
  if (!value) return;
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(`${name} 必须是有效的 URL。`);
  }
  if (parsed.protocol !== 'https:') throw new Error(`${name} 在生产环境必须使用 HTTPS。`);
}

function assertProductionValue(name: string, value: string) {
  if (!value.trim()) throw new Error(`${name} 在生产环境不能为空。`);
  if (/(?:replace[-_ ]?with|change[-_ ]?me|example\.com|canvas\.local|your[-_.]|请配置)/i.test(value)) {
    throw new Error(`${name} 仍是示例值，生产环境必须替换为真实配置。`);
  }
}

function assertReadableFile(name: string, value: string) {
  try {
    if (!fs.statSync(value).isFile()) throw new Error('not a file');
    fs.accessSync(value, fs.constants.R_OK);
  } catch {
    throw new Error(`${name} 指向的文件不存在或不可读取。`);
  }
}

export interface BusinessServerConfig {
  host: string;
  port: number;
  databasePath: string;
  sessionCookieName: string;
  sessionTtlDays: number;
  secureCookies: boolean;
  encryptionSecret: string;
  authCodeTtlMinutes: number;
  authCodeMaxAttempts: number;
  authExposeDevelopmentCodes: boolean;
  authPasswordRegistrationEnabled: boolean;
  authPhoneRegistrationEnabled: boolean;
  localAutoLoginEnabled: boolean;
  authEmailWebhookUrl: string;
  authSmsWebhookUrl: string;
  authDeliveryBearerToken: string;
  authDeliveryTimeoutMs: number;
  authSmtpHost: string;
  authSmtpPort: number;
  authSmtpSecure: boolean;
  authSmtpUser: string;
  authSmtpPassword: string;
  authSmtpFrom: string;
  adminEmail: string;
  adminPassword: string;
  customerServiceWechat: string;
  customerServiceQrUrl: string;
  relayBaseUrl: string;
  relayRequestTimeoutMs: number;
  staticDirectory: string;
  wechatPayEnabled: boolean;
  wechatPayMchId: string;
  wechatPayAppId: string;
  wechatPayApiV3Key: string;
  wechatPayMerchantSerialNo: string;
  wechatPayPrivateKeyPath: string;
  wechatPayPublicKeyId: string;
  wechatPayPublicKeyPath: string;
  wechatPayNotifyUrl: string;
  wechatPayRefundNotifyUrl: string;
  publishedImageSkillsSeedPath: string;
}

export function loadBusinessServerConfig(
  overrides: Partial<BusinessServerConfig> = {},
): BusinessServerConfig {
  const production = process.env.NODE_ENV === 'production';
  const encryptionSecret = process.env.BUSINESS_ENCRYPTION_SECRET
    ?? process.env.SESSION_SECRET
    ?? 'local-development-secret-change-before-production';

  if (production && encryptionSecret === 'local-development-secret-change-before-production') {
    throw new Error('BUSINESS_ENCRYPTION_SECRET must be configured in production.');
  }

  const adminPassword = process.env.BUSINESS_ADMIN_PASSWORD ?? 'ChangeMe123!';
  if (production && adminPassword === 'ChangeMe123!') {
    throw new Error('BUSINESS_ADMIN_PASSWORD must be configured in production.');
  }
  const secureCookies = process.env.BUSINESS_SECURE_COOKIES === undefined
    ? production
    : readBoolean(process.env.BUSINESS_SECURE_COOKIES, production);
  const allowInsecureProductionCookies = readBoolean(
    process.env.BUSINESS_ALLOW_INSECURE_COOKIES,
  );

  const config: BusinessServerConfig = {
    host: process.env.BUSINESS_HOST ?? '127.0.0.1',
    port: readInteger(process.env.BUSINESS_PORT, 8788),
    databasePath: process.env.BUSINESS_DATABASE_PATH
      ?? path.resolve(process.cwd(), 'server', 'data', 'business.sqlite'),
    sessionCookieName: process.env.BUSINESS_SESSION_COOKIE ?? 'canvas_business_session',
    sessionTtlDays: readInteger(process.env.BUSINESS_SESSION_TTL_DAYS, 30),
    secureCookies,
    encryptionSecret,
    authCodeTtlMinutes: readInteger(process.env.AUTH_CODE_TTL_MINUTES, 10),
    authCodeMaxAttempts: readInteger(process.env.AUTH_CODE_MAX_ATTEMPTS, 5),
    authExposeDevelopmentCodes: readBoolean(
      process.env.AUTH_EXPOSE_DEVELOPMENT_CODES,
      !production,
    ),
    authPasswordRegistrationEnabled: readBoolean(
      process.env.AUTH_PASSWORD_REGISTRATION_ENABLED,
      !production,
    ),
    authPhoneRegistrationEnabled: readBoolean(
      process.env.AUTH_PHONE_REGISTRATION_ENABLED,
      false,
    ),
    localAutoLoginEnabled: readBoolean(
      process.env.BUSINESS_LOCAL_AUTO_LOGIN,
      !production,
    ),
    authEmailWebhookUrl: (process.env.AUTH_EMAIL_WEBHOOK_URL ?? '').trim(),
    authSmsWebhookUrl: (process.env.AUTH_SMS_WEBHOOK_URL ?? '').trim(),
    authDeliveryBearerToken: process.env.AUTH_DELIVERY_BEARER_TOKEN ?? '',
    authDeliveryTimeoutMs: readInteger(process.env.AUTH_DELIVERY_TIMEOUT_MS, 10_000),
    authSmtpHost: (process.env.AUTH_SMTP_HOST ?? '').trim(),
    authSmtpPort: readInteger(process.env.AUTH_SMTP_PORT, 587),
    authSmtpSecure: readBoolean(process.env.AUTH_SMTP_SECURE),
    authSmtpUser: (process.env.AUTH_SMTP_USER ?? '').trim(),
    authSmtpPassword: process.env.AUTH_SMTP_PASSWORD ?? '',
    authSmtpFrom: (process.env.AUTH_SMTP_FROM ?? '').trim(),
    adminEmail: (process.env.BUSINESS_ADMIN_EMAIL ?? 'admin@canvas.local').trim().toLowerCase(),
    adminPassword,
    customerServiceWechat: readCustomerServiceWechat(process.env.CUSTOMER_SERVICE_WECHAT),
    customerServiceQrUrl: readCustomerServiceQrUrl(process.env.CUSTOMER_SERVICE_QR_URL),
    relayBaseUrl: (process.env.RELAY_BASE_URL ?? '').replace(/\/+$/, ''),
    relayRequestTimeoutMs: readInteger(process.env.RELAY_REQUEST_TIMEOUT_MS, 180_000),
    staticDirectory: process.env.BUSINESS_STATIC_DIRECTORY ?? path.resolve(process.cwd(), 'dist'),
    wechatPayEnabled: readBoolean(process.env.WECHAT_PAY_ENABLED),
    wechatPayMchId: (process.env.WECHAT_PAY_MCH_ID ?? '').trim(),
    wechatPayAppId: (process.env.WECHAT_PAY_APP_ID ?? '').trim(),
    wechatPayApiV3Key: process.env.WECHAT_PAY_API_V3_KEY ?? '',
    wechatPayMerchantSerialNo: (process.env.WECHAT_PAY_MERCHANT_SERIAL_NO ?? '').trim(),
    wechatPayPrivateKeyPath: process.env.WECHAT_PAY_PRIVATE_KEY_PATH ?? '',
    wechatPayPublicKeyId: (process.env.WECHAT_PAY_PUBLIC_KEY_ID ?? '').trim(),
    wechatPayPublicKeyPath: process.env.WECHAT_PAY_PUBLIC_KEY_PATH ?? '',
    wechatPayNotifyUrl: (process.env.WECHAT_PAY_NOTIFY_URL ?? '').trim(),
    wechatPayRefundNotifyUrl: (process.env.WECHAT_PAY_REFUND_NOTIFY_URL ?? '').trim(),
    publishedImageSkillsSeedPath: process.env.PUBLISHED_IMAGE_SKILLS_SEED_PATH
      ?? path.resolve(process.cwd(), 'config', 'published-image-skills.json'),
    ...overrides,
  };
  if (production && config.authExposeDevelopmentCodes) {
    throw new Error('AUTH_EXPOSE_DEVELOPMENT_CODES must be disabled in production.');
  }
  if (production && config.localAutoLoginEnabled) {
    throw new Error('BUSINESS_LOCAL_AUTO_LOGIN must be disabled in production.');
  }
  if (production && !config.secureCookies && !allowInsecureProductionCookies) {
    throw new Error(
      'BUSINESS_SECURE_COOKIES=false requires BUSINESS_ALLOW_INSECURE_COOKIES=true in production.',
    );
  }
  if (production && config.encryptionSecret.length < 32) {
    throw new Error('BUSINESS_ENCRYPTION_SECRET 在生产环境必须至少包含 32 个字符。');
  }
  if (production && config.adminPassword.length < 12) {
    throw new Error('BUSINESS_ADMIN_PASSWORD 在生产环境必须至少包含 12 个字符。');
  }
  if (production
    && !config.authEmailWebhookUrl
    && !config.authSmsWebhookUrl
    && !config.authSmtpHost) {
    throw new Error(
      '生产环境必须至少配置 AUTH_EMAIL_WEBHOOK_URL、AUTH_SMS_WEBHOOK_URL 或 AUTH_SMTP_HOST。',
    );
  }
  if (production) {
    assertProductionValue('BUSINESS_ADMIN_EMAIL', config.adminEmail);
    assertProductionValue('BUSINESS_ADMIN_PASSWORD', config.adminPassword);
    assertProductionValue('BUSINESS_ENCRYPTION_SECRET', config.encryptionSecret);
    if (config.authEmailWebhookUrl || config.authSmsWebhookUrl) {
      assertProductionValue('AUTH_DELIVERY_BEARER_TOKEN', config.authDeliveryBearerToken);
    }
    assertProductionValue('CUSTOMER_SERVICE_WECHAT', config.customerServiceWechat);
    if (config.authEmailWebhookUrl) assertProductionValue('AUTH_EMAIL_WEBHOOK_URL', config.authEmailWebhookUrl);
    if (config.authSmsWebhookUrl) assertProductionValue('AUTH_SMS_WEBHOOK_URL', config.authSmsWebhookUrl);
    if (config.relayBaseUrl) assertProductionValue('RELAY_BASE_URL', config.relayBaseUrl);
    assertHttpsUrl('AUTH_EMAIL_WEBHOOK_URL', config.authEmailWebhookUrl);
    assertHttpsUrl('AUTH_SMS_WEBHOOK_URL', config.authSmsWebhookUrl);
    assertHttpsUrl('WECHAT_PAY_NOTIFY_URL', config.wechatPayNotifyUrl);
    const smtpValues = [
      config.authSmtpHost,
      config.authSmtpUser,
      config.authSmtpPassword,
      config.authSmtpFrom,
    ];
    if (smtpValues.some(Boolean) && smtpValues.some((value) => !value)) {
      throw new Error(
        'SMTP 邮件配置必须同时提供 AUTH_SMTP_HOST、AUTH_SMTP_USER、AUTH_SMTP_PASSWORD 和 AUTH_SMTP_FROM。',
      );
    }
    if (config.authSmtpHost) {
      assertProductionValue('AUTH_SMTP_HOST', config.authSmtpHost);
      assertProductionValue('AUTH_SMTP_USER', config.authSmtpUser);
      assertProductionValue('AUTH_SMTP_PASSWORD', config.authSmtpPassword);
      assertProductionValue('AUTH_SMTP_FROM', config.authSmtpFrom);
    }
  }
  if (config.authSmtpPort < 1 || config.authSmtpPort > 65_535) {
    throw new Error('AUTH_SMTP_PORT must be a valid TCP port.');
  }
  if (config.authCodeTtlMinutes < 1 || config.authCodeTtlMinutes > 30) {
    throw new Error('AUTH_CODE_TTL_MINUTES must be between 1 and 30.');
  }
  if (config.authCodeMaxAttempts < 3 || config.authCodeMaxAttempts > 10) {
    throw new Error('AUTH_CODE_MAX_ATTEMPTS must be between 3 and 10.');
  }
  if (config.wechatPayEnabled) {
    const missing = [
      ['WECHAT_PAY_MCH_ID', config.wechatPayMchId],
      ['WECHAT_PAY_APP_ID', config.wechatPayAppId],
      ['WECHAT_PAY_API_V3_KEY', config.wechatPayApiV3Key],
      ['WECHAT_PAY_MERCHANT_SERIAL_NO', config.wechatPayMerchantSerialNo],
      ['WECHAT_PAY_PRIVATE_KEY_PATH', config.wechatPayPrivateKeyPath],
      ['WECHAT_PAY_PUBLIC_KEY_ID', config.wechatPayPublicKeyId],
      ['WECHAT_PAY_PUBLIC_KEY_PATH', config.wechatPayPublicKeyPath],
      ['WECHAT_PAY_NOTIFY_URL', config.wechatPayNotifyUrl],
    ].filter(([, value]) => !value).map(([name]) => name);
    if (missing.length) throw new Error(`微信支付已启用，但缺少配置：${missing.join(', ')}`);
    if (config.wechatPayApiV3Key.length !== 32) {
      throw new Error('WECHAT_PAY_API_V3_KEY 必须是 32 个字符。');
    }
    if (production) {
      assertProductionValue('WECHAT_PAY_NOTIFY_URL', config.wechatPayNotifyUrl);
      assertReadableFile('WECHAT_PAY_PRIVATE_KEY_PATH', config.wechatPayPrivateKeyPath);
      assertReadableFile('WECHAT_PAY_PUBLIC_KEY_PATH', config.wechatPayPublicKeyPath);
    }
  }
  return config;
}
