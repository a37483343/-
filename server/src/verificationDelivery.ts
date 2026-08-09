import type { BusinessServerConfig } from './config.js';

export interface VerificationDeliveryPayload {
  channel: 'email' | 'phone';
  target: string;
  code: string;
  purpose: 'login' | 'register' | 'bind';
  expiresInMinutes: number;
}

export interface VerificationDeliveryResult {
  mode: 'development' | 'webhook';
}

export async function deliverVerificationCode(
  config: BusinessServerConfig,
  payload: VerificationDeliveryPayload,
): Promise<VerificationDeliveryResult> {
  const webhookUrl = payload.channel === 'email'
    ? config.authEmailWebhookUrl
    : config.authSmsWebhookUrl;

  if (!webhookUrl) {
    if (config.authExposeDevelopmentCodes) return { mode: 'development' };
    throw new Error(
      payload.channel === 'email'
        ? 'Email verification delivery is not configured.'
        : 'SMS verification delivery is not configured.',
    );
  }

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
