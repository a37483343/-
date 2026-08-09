import fs from 'node:fs';
import path from 'node:path';
import {
  createDecipheriv,
  createHash,
  createSign,
  createVerify,
  randomBytes,
} from 'node:crypto';
import type { BusinessServerConfig } from './config.js';

interface WechatNotificationEnvelope {
  id: string;
  event_type: string;
  resource: {
    algorithm: string;
    ciphertext: string;
    nonce: string;
    associated_data?: string;
  };
}

export interface WechatPaymentResult {
  appid: string;
  mchid: string;
  out_trade_no: string;
  transaction_id: string;
  trade_state: string;
  success_time: string;
  amount: {
    total: number;
    payer_total?: number;
    currency: string;
    payer_currency?: string;
  };
}

export interface WechatOrderQueryResult {
  appid: string;
  mchid: string;
  out_trade_no: string;
  transaction_id?: string;
  trade_state: string;
  trade_state_desc?: string;
  success_time?: string;
  amount: WechatPaymentResult['amount'];
}

function absolutePath(value: string) {
  return path.isAbsolute(value) ? value : path.resolve(process.cwd(), value);
}

function readPem(filePath: string, label: string) {
  const resolved = absolutePath(filePath);
  if (!fs.existsSync(resolved)) throw new Error(`${label}文件不存在：${resolved}`);
  return fs.readFileSync(resolved, 'utf8');
}

export class WechatPayClient {
  private readonly privateKey: string;
  private readonly publicKey: string;

  constructor(private readonly config: BusinessServerConfig) {
    if (!config.wechatPayEnabled) throw new Error('微信支付尚未启用。');
    this.privateKey = readPem(config.wechatPayPrivateKeyPath, '微信支付商户私钥');
    this.publicKey = readPem(config.wechatPayPublicKeyPath, '微信支付公钥');
  }

  static isReady(config: BusinessServerConfig) {
    return config.wechatPayEnabled
      && Boolean(
        config.wechatPayMchId
        && config.wechatPayAppId
        && config.wechatPayApiV3Key
        && config.wechatPayMerchantSerialNo
        && config.wechatPayPrivateKeyPath
        && config.wechatPayPublicKeyId
        && config.wechatPayPublicKeyPath
        && config.wechatPayNotifyUrl,
      );
  }

  private async signedJsonRequest<T>(method: string, canonicalUrl: string, payload?: Record<string, unknown>) {
    const body = payload ? JSON.stringify(payload) : '';
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const nonce = randomBytes(16).toString('hex');
    const signer = createSign('RSA-SHA256');
    signer.update(`${method}\n${canonicalUrl}\n${timestamp}\n${nonce}\n${body}\n`);
    signer.end();
    const authorization = [
      `mchid="${this.config.wechatPayMchId}"`,
      `nonce_str="${nonce}"`,
      `signature="${signer.sign(this.privateKey, 'base64')}"`,
      `timestamp="${timestamp}"`,
      `serial_no="${this.config.wechatPayMerchantSerialNo}"`,
    ].join(',');
    const response = await fetch(`https://api.mch.weixin.qq.com${canonicalUrl}`, {
      method,
      headers: {
        Accept: 'application/json',
        ...(payload ? { 'Content-Type': 'application/json' } : {}),
        Authorization: `WECHATPAY2-SHA256-RSA2048 ${authorization}`,
        'User-Agent': 'CanvasBusiness/1.0',
      },
      ...(payload ? { body } : {}),
      signal: AbortSignal.timeout(30_000),
    });
    const result = await response.json().catch(() => ({})) as T & { code?: string; message?: string };
    if (!response.ok) throw new Error(result.message || result.code || `Wechat Pay request failed: HTTP ${response.status}`);
    return result;
  }

  async createNativeOrder(order: {
    orderNo: string;
    description: string;
    amountCents: number;
    expiresAt: string;
  }) {
    const method = 'POST';
    const canonicalUrl = '/v3/pay/transactions/native';
    const body = JSON.stringify({
      appid: this.config.wechatPayAppId,
      mchid: this.config.wechatPayMchId,
      description: order.description.slice(0, 127),
      out_trade_no: order.orderNo,
      time_expire: order.expiresAt,
      notify_url: this.config.wechatPayNotifyUrl,
      amount: { total: order.amountCents, currency: 'CNY' },
    });
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const nonce = randomBytes(16).toString('hex');
    const message = `${method}\n${canonicalUrl}\n${timestamp}\n${nonce}\n${body}\n`;
    const signer = createSign('RSA-SHA256');
    signer.update(message);
    signer.end();
    const signature = signer.sign(this.privateKey, 'base64');
    const authorization = [
      `mchid="${this.config.wechatPayMchId}"`,
      `nonce_str="${nonce}"`,
      `signature="${signature}"`,
      `timestamp="${timestamp}"`,
      `serial_no="${this.config.wechatPayMerchantSerialNo}"`,
    ].join(',');
    const response = await fetch(`https://api.mch.weixin.qq.com${canonicalUrl}`, {
      method,
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `WECHATPAY2-SHA256-RSA2048 ${authorization}`,
        'User-Agent': 'CanvasBusiness/1.0',
      },
      body,
      signal: AbortSignal.timeout(30_000),
    });
    const payload = await response.json().catch(() => ({})) as {
      code_url?: string;
      code?: string;
      message?: string;
    };
    if (!response.ok || !payload.code_url) {
      throw new Error(payload.message || payload.code || `微信支付下单失败：HTTP ${response.status}`);
    }
    return { codeUrl: payload.code_url, expiresAt: order.expiresAt };
  }

  async queryNativeOrder(orderNo: string): Promise<WechatOrderQueryResult> {
    return this.signedJsonRequest('GET', `/v3/pay/transactions/out-trade-no/${encodeURIComponent(orderNo)}?mchid=${encodeURIComponent(this.config.wechatPayMchId)}`);
  }

  async closeNativeOrder(orderNo: string) {
    return this.signedJsonRequest<{ code?: string; message?: string }>(
      'POST',
      `/v3/pay/transactions/out-trade-no/${encodeURIComponent(orderNo)}/close`,
      { mchid: this.config.wechatPayMchId },
    );
  }

  async createRefund(input: {
    orderNo: string;
    refundNo: string;
    amountCents: number;
    totalCents: number;
    reason?: string;
  }) {
    return this.signedJsonRequest<{ refund_id?: string; status?: string; out_refund_no?: string }>(
      'POST',
      '/v3/refund/domestic/refunds',
      {
        out_trade_no: input.orderNo,
        out_refund_no: input.refundNo,
        reason: (input.reason || '用户退款').slice(0, 80),
        amount: { refund: input.amountCents, total: input.totalCents, currency: 'CNY' },
      },
    );
  }

  async queryRefund(refundNo: string) {
    return this.signedJsonRequest<{ refund_id?: string; status?: string; success_time?: string }>(
      'GET',
      `/v3/refund/domestic/refunds/${encodeURIComponent(refundNo)}`,
    );
  }

  verifyAndDecryptNotification(
    rawBody: Buffer,
    headers: {
      timestamp?: string;
      nonce?: string;
      signature?: string;
      serial?: string;
    },
  ) {
    if (!headers.timestamp || !headers.nonce || !headers.signature || !headers.serial) {
      throw new Error('微信支付回调缺少验签请求头。');
    }
    if (headers.serial !== this.config.wechatPayPublicKeyId) {
      throw new Error('微信支付回调公钥序列号不匹配。');
    }
    const timestamp = Number(headers.timestamp);
    if (!Number.isFinite(timestamp) || Math.abs(Date.now() / 1000 - timestamp) > 300) {
      throw new Error('微信支付回调时间戳已过期。');
    }
    const verifier = createVerify('RSA-SHA256');
    verifier.update(`${headers.timestamp}\n${headers.nonce}\n${rawBody.toString('utf8')}\n`);
    verifier.end();
    if (!verifier.verify(this.publicKey, headers.signature, 'base64')) {
      throw new Error('微信支付回调签名验证失败。');
    }
    const envelope = JSON.parse(rawBody.toString('utf8')) as WechatNotificationEnvelope;
    if (envelope.resource?.algorithm !== 'AEAD_AES_256_GCM') {
      throw new Error('微信支付回调使用了不支持的加密算法。');
    }
    const encrypted = Buffer.from(envelope.resource.ciphertext, 'base64');
    if (encrypted.length <= 16) throw new Error('微信支付回调密文无效。');
    const ciphertext = encrypted.subarray(0, encrypted.length - 16);
    const authTag = encrypted.subarray(encrypted.length - 16);
    const decipher = createDecipheriv(
      'aes-256-gcm',
      Buffer.from(this.config.wechatPayApiV3Key, 'utf8'),
      Buffer.from(envelope.resource.nonce, 'utf8'),
    );
    decipher.setAuthTag(authTag);
    if (envelope.resource.associated_data) {
      decipher.setAAD(Buffer.from(envelope.resource.associated_data, 'utf8'));
    }
    const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    const payment = JSON.parse(plaintext.toString('utf8')) as WechatPaymentResult;
    return {
      eventId: envelope.id,
      eventType: envelope.event_type,
      payloadHash: createHash('sha256').update(rawBody).digest('hex'),
      payment,
    };
  }
}
