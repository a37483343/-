import { createTransport } from 'nodemailer';
import type { BusinessServerConfig } from './config.js';

export interface VerificationDeliveryPayload {
  channel: 'email' | 'phone';
  target: string;
  code: string;
  purpose: 'login' | 'register' | 'bind';
  expiresInMinutes: number;
}

export interface VerificationDeliveryResult {
  mode: 'development' | 'webhook' | 'smtp';
}

export async function deliverVerificationCode(
  config: BusinessServerConfig,
  payload: VerificationDeliveryPayload,
): Promise<VerificationDeliveryResult> {
  const webhookUrl = payload.channel === 'email'
    ? config.authEmailWebhookUrl
    : config.authSmsWebhookUrl;

  if (webhookUrl) {
    const response = await fetch(webhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(config.authDeliveryBearerToken
          ? { Authorization: `Bearer ${config.authDeliveryBearerToken}` }
          : {}),
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(config.authDeliveryTimeoutMs),
    });
    await response.body?.cancel();
    if (!response.ok) {
      throw new Error(`Verification delivery failed with HTTP ${response.status}.`);
    }
    return { mode: 'webhook' };
  }

  if (payload.channel === 'email' && config.authSmtpHost) {
    const transporter = createTransport({
      host: config.authSmtpHost,
      port: config.authSmtpPort,
      secure: config.authSmtpSecure,
      auth: {
        user: config.authSmtpUser,
        pass: config.authSmtpPassword,
      },
      connectionTimeout: config.authDeliveryTimeoutMs,
      greetingTimeout: config.authDeliveryTimeoutMs,
      socketTimeout: config.authDeliveryTimeoutMs,
    });
    const purposeLabel = {
      login: '登录',
      register: '注册',
      bind: '绑定邮箱',
    }[payload.purpose];
    await transporter.sendMail({
      from: config.authSmtpFrom,
      to: payload.target,
      subject: `画布工作台${purposeLabel}验证码`,
      text: `你的验证码是 ${payload.code}，${payload.expiresInMinutes} 分钟内有效。如非本人操作，请忽略此邮件。`,
      html: `<p>你的验证码是 <strong>${payload.code}</strong>。</p><p>${payload.expiresInMinutes} 分钟内有效。如非本人操作，请忽略此邮件。</p>`,
    });
    transporter.close();
    return { mode: 'smtp' };
  }

  if (config.authExposeDevelopmentCodes) return { mode: 'development' };
  throw new Error(
    payload.channel === 'email'
      ? 'Email verification delivery is not configured.'
      : 'SMS verification delivery is not configured.',
  );
}
